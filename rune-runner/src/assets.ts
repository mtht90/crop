// 素材の読み込み(GLB / テクスチャ / 音)
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE = import.meta.env.BASE_URL + 'assets/';

export const CHAR_FILES = { hero: 'hero', puglin: 'puglin', imp: 'imp', orc: 'orc', orc_armor: 'orc_armor' } as const;
export const PROP_FILES = [
  'wall_arch', 'wall_ruin', 'torch', 'barrel', 'flag', 'arch', 'column', 'wall_over', 'wall_broken', 'statue',
  'tree_a', 'deadtree_a', 'deadtree_b', 'bush', 'grass', 'flowers_a', 'flowers_b',
  // 村(village.glb の中にまとめてある)
  'house_a', 'house_b', 'house_c', 'crate', 'wagon', 'fence',
  // その場で作るもの(読み込まない)
  'cave', 'crystal', 'pylon',
] as const;
const VILLAGE: PropName[] = ['house_a', 'house_b', 'house_c', 'crate', 'wagon', 'fence'];
export type PropName = (typeof PROP_FILES)[number];
/** 手元にある背景素材だけを読む(無いファイルを読みに行くと、配信先によっては応答が返らず止まる) */
const PROP_AVAILABLE: PropName[] = [
  'wall_arch', 'wall_ruin', 'torch', 'barrel', 'flag', 'tree_a', 'deadtree_a', 'deadtree_b', 'bush', 'grass', 'flowers_a', 'flowers_b',
];
/** 読み込み中のファイル(止まったときに画面へ出す) */
export const pending = new Set<string>();
/** いつまでも返らない読み込みを打ち切る */
function timeout<T>(p: Promise<T>, ms: number, name: string): Promise<T> {
  pending.add(name);
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`時間切れ: ${name}`)), ms);
    p.then(
      (v) => { clearTimeout(t); pending.delete(name); res(v); },
      (e) => { clearTimeout(t); pending.delete(name); rej(new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`)); },
    );
  });
}

export const TEX_FILES = {
  paving: 'tex/paving_color.webp', pavingN: 'tex/paving_normal.webp', pavingR: 'tex/paving_rough.webp',
  grass: 'tex/grass_color.webp', grassN: 'tex/grass_normal.webp', sky: 'tex/sky_morning.webp', fx: 'fx/atlas.webp',
  puglin_green: 'tex/puglin_green.webp', puglin_red: 'tex/puglin_red.webp', puglin_blue: 'tex/puglin_blue.webp',
  imp_red: 'tex/imp_red.webp', imp_blue: 'tex/imp_blue.webp', orc_red: 'tex/orc_red.webp', orc_blue: 'tex/orc_blue.webp',
} as const;
export type TexName = keyof typeof TEX_FILES;

export const SOUND_FILES = ['bgm', 'levelup', 'boss', 'victory', 'gameover', 'start', 'click', 'confirm', 'cards'] as const;
export type SoundName = (typeof SOUND_FILES)[number];

export interface Assets {
  chars: Record<keyof typeof CHAR_FILES, GLTF>;
  anims: Map<string, THREE.AnimationClip>;
  props: Partial<Record<PropName, THREE.Object3D>>;
  tex: Record<TexName, THREE.Texture>;
  sounds: Partial<Record<SoundName, ArrayBuffer>>;
}

/**
 * アーティファクト用の .gltf.json は、データを base64 で埋め込んである。
 * data: URL の読み込みを禁じる置き場所があるので、ローダーに読ませず自前で GLB に組み直す
 */
async function loadModel(gltf: GLTFLoader, url: string) {
  if (!url.endsWith('.json')) return gltf.loadAsync(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  let bin = new Uint8Array(0);
  const b0 = json.buffers?.[0];
  if (b0?.uri?.startsWith('data:')) {
    const raw = atob(b0.uri.slice(b0.uri.indexOf(',') + 1));
    bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    delete b0.uri;
  }
  const enc = new TextEncoder().encode(JSON.stringify(json));
  const jl = (enc.length + 3) & ~3;
  const bl = (bin.length + 3) & ~3;
  const total = 12 + 8 + jl + (bin.length ? 8 + bl : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(enc, 20);
  out.fill(0x20, 20 + enc.length, 20 + jl);
  if (bin.length) {
    dv.setUint32(20 + jl, bl, true);
    dv.setUint32(24 + jl, 0x004e4942, true);
    out.set(bin, 28 + jl);
  }
  return gltf.parseAsync(out.buffer, url.slice(0, url.lastIndexOf('/') + 1));
}

export async function loadAssets(onProgress: (p: number) => void): Promise<Assets> {
  const gltf = new GLTFLoader();
  // アーティファクト用のビルドは圧縮を解いてあるので、WebAssembly の解凍器を読まない(使えない場所がある)
  if (import.meta.env.VITE_NO_MESHOPT !== '1') {
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    gltf.setMeshoptDecoder(MeshoptDecoder);
  }
  const texLoader = new THREE.TextureLoader();
  let done = 0;
  const jobs: Promise<unknown>[] = [];
  const track = <T>(p: Promise<T>) => {
    jobs.push(p);
    p.then(() => onProgress(++done / jobs.length), () => onProgress(++done / jobs.length));
    return p;
  };

  const chars = {} as Assets['chars'];
  for (const [k, f] of Object.entries(CHAR_FILES)) {
    track(timeout(loadModel(gltf, `${BASE}models/${f}.glb`), 90000, `${f}`).then((g) => (chars[k as keyof typeof CHAR_FILES] = g)));
  }
  const anims = new Map<string, THREE.AnimationClip>();
  track(timeout(loadModel(gltf, `${BASE}models/anims.glb`), 90000, 'anims').then((g) => g.animations.forEach((a) => anims.set(a.name, a))));

  // 背景: 無いファイルは飛ばす(手に入った素材だけで組む)
  const props: Assets['props'] = {};
  for (const p of PROP_AVAILABLE) {
    track(timeout(loadModel(gltf, `${BASE}props/${p}.glb`), 30000, p).then((g) => (props[p] = g.scene)).catch(() => undefined));
  }

  track(timeout(loadModel(gltf, `${BASE}props/village.glb`), 30000, 'village').then((g) => {
    for (const n of VILLAGE) {
      const o = g.scene.getObjectByName(n);
      if (o) { o.position.set(0, 0, 0); props[n] = o; }
    }
  }).catch(() => undefined));

  const tex = {} as Assets['tex'];
  for (const [k, f] of Object.entries(TEX_FILES)) {
    track(timeout(texLoader.loadAsync(BASE + f), 60000, f).then((t) => (tex[k as TexName] = t)));
  }

  const sounds: Assets['sounds'] = {};
  for (const s of SOUND_FILES) {
    track(timeout(fetch(`${BASE}audio/${s}.mp3`).then((r) => r.arrayBuffer()), 30000, `${s}.mp3`).then((b) => (sounds[s] = b)).catch(() => undefined));
  }

  // jobs は上の track で増えきっているので、ここで全部を待つ
  await Promise.all(jobs);
  return { chars, anims, props, tex, sounds };
}
