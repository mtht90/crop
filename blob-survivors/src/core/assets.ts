import { loadSplats } from '../game/paint';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { loadSfx } from './audio';
import { settings } from './save';
import { isTouch } from './render';

/** Asset loading. Everything under public/assets is third-party (see CREDITS). */
const A = 'assets/';
const gltfL = new GLTFLoader();
const vrmL = new GLTFLoader(); vrmL.register((p) => new VRMLoaderPlugin(p));
const texL = new THREE.TextureLoader();
/** Phones and tablets get half-size textures (tools/make_lite.py): the full set needs about 1 GB of GPU memory, which mobile Safari answers by killing the WebGL context. */
export const LITE = isTouch || settings.quality === 0 || new URLSearchParams(location.search).has('lite');
if (LITE) THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^assets\/((?:fx\/(?:cel|line)\/|fx\/ice_|nature\/)[^/]*\.webp)$/, 'assets/lite/$1'));
/** Swap an avatar's embedded images for the half-size set before parsing. */
function withImages(glb: ArrayBuffer, pack: ArrayBuffer): ArrayBuffer {
  const d = new DataView(glb), n = d.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))), bin = new Uint8Array(glb, 28 + n, d.getUint32(20 + n, true));
  const hl = new DataView(pack).getUint32(0, true), head: Record<string, [number, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(pack, 4, hl))), body = new Uint8Array(pack, 4 + hl), b0 = (bin.length + 3) & ~3;
  for (const [i, [o, l]] of Object.entries(head)) { j.images[+i] = { ...j.images[+i], bufferView: j.bufferViews.length, mimeType: 'image/webp' }; j.bufferViews.push({ buffer: 0, byteOffset: b0 + o, byteLength: l }); }
  const bl = (b0 + body.length + 3) & ~3; j.buffers[0].byteLength = bl; let js = new TextEncoder().encode(JSON.stringify(j)); const jl = (js.length + 3) & ~3;
  const out = new Uint8Array(28 + jl + bl), v = new DataView(out.buffer); v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, jl, true); v.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + jl); out.set(js, 20); v.setUint32(20 + jl, bl, true); v.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl); out.set(body, 28 + jl + b0); return out.buffer;
}

export const MODEL_NAMES = ['Book1_Closed', 'Chalice', 'Chest_Closed', 'Chest_Open', 'Coin', 'Coin_Star', 'Crown', 'Glove', 'Heart', 'Heart_Half', 'Key1', 'Necklace1', 'Pouch', 'Ring1', 'Snowflake1', 'Star', 'crystal', 'kk_arrow_bow', 'kk_bow', 'kk_axe_1handed', 'kk_dagger', 'kk_shield_round', 'kk_spellbook_open', 'kk_staff', 'kk_sword_1handed', 'kk_wand', 'potion', 'Scroll', 'Book2_Open', 'Crystal3', 'Crystal1', 'Armor_Metal', 'Sword', 'Chest_Ingots'] as const;
export const NATURE_NAMES = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5', 'Pine_2', 'Pine_3', 'TwistedTree_1', 'TwistedTree_2', 'Bush_Common', 'Flower_3_Group', 'Flower_4_Group', 'Grass_Common_Tall', 'Grass_Wispy_Tall', 'Clover_1', 'Clover_2', 'Fern_1', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Pebble_Round_1', 'Pebble_Round_2', 'Plant_1', 'Petal_1', 'Petal_2'] as const;
export const FLIPBOOKS: Record<string, [number, number]> = {
  Explosion02HD: [5, 5], FireBall01: [8, 8], SmallFlame01: [16, 4],
  Flame02: [16, 4], ElectricRing: [6, 5], impact04: [8, 8], impact07: [8, 8], impact08: [8, 8],
  FireBall01g: [8, 8], // greyscale copies of the Unity flipbooks so they can be tinted blue / violet
  v_slash_hit: [8, 8], v_crit: [8, 8], v_energy: [8, 8], v_magic: [8, 8], v_ring: [8, 8], v_arc: [8, 8], v_heavy: [8, 8], v_missile: [8, 8], v_arrow: [8, 8], v_zap: [8, 8], v_strike: [8, 8], // vinish.dev, CC BY 4.0
  slashC: [6, 5], // CC0 "Slash Effect Collection" (OpenGameArt), recoloured to white so it can be tinted
};

/** Flipbooks that also have an outlined version (fx/line), used by the skills drawn in the cel style. */
export const LINE_FX = ['slashC', 'v_slash_hit', 'impact08', 'v_crit', 'v_heavy'];

/** A monster: static attributes + one float texture holding position and normal of every vertex in every baked frame. */
export interface Mon { geo: THREE.BufferGeometry; map: THREE.Texture; frames: THREE.DataTexture; nv: number; walk: [number, number, number]; attack: [number, number, number] | null; aspect: [number, number] }
const FW = 1024;
function frameTex(nv: number, nf: number, at: (f: number, v: number, o: Float32Array) => void) {
  const h = Math.ceil(nv * nf / FW), d = new Float32Array(FW * h * 4), o = new Float32Array(6), q = (x: number) => Math.round(Math.min(1, Math.max(-1, x)) * 127 + 127);
  for (let f = 0; f < nf; f++) for (let v = 0; v < nv; v++) { at(f, v, o); const i = (f * nv + v) * 4; d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = q(o[3]) + q(o[4]) * 256 + q(o[5]) * 65536; }
  const t = new THREE.DataTexture(d, FW, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
export const assets = {
  clips: [] as THREE.AnimationClip[],
  mon: {} as Record<string, Mon>,
  models: {} as Record<string, THREE.Object3D>,
  nature: {} as Record<string, THREE.Object3D>,
  fx: {} as Record<string, THREE.Texture>,
  cells: {} as Record<string, number>,
  potionTex: {} as Record<string, { map: THREE.Texture; emi: THREE.Texture }>,
  potionNormal: null as unknown as THREE.Texture,
};

/** Some exporters write opacity 0 on opaque materials: harmless on screen, but it zeroes alpha in render targets. */
function fixOpacity(root: THREE.Object3D) { root.traverse((o: any) => { if (!o.isMesh) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.transparent && m.opacity < 1) m.opacity = 1; }); }
/** Artifact builds (VITE_PACKED=1) ship models as base64 JSON, since the host serves no .glb/.gltf/.vrm. */
const PACKED = import.meta.env.VITE_PACKED === '1';
async function loadGltf(loader: GLTFLoader, url: string): Promise<GLTF> {
  if (!PACKED) return loader.loadAsync(url);
  const b64: string = await (await fetch(url + '.json')).json();
  return loader.parseAsync(b64buf(b64), url.slice(0, url.lastIndexOf('/') + 1));
}
function b64buf(b64: string) { const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8.buffer; }
const tex = async (u: string, srgb = true) => { const t = await texL.loadAsync(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

const monCache = new Map<string, Promise<void>>(); let monInfo: Promise<any> | null = null;
/** Loads one monster (once). `baked` = OpenGameArt set made by tools/mon_bake, otherwise the Quaternius .glb with morph targets. */
export function loadMon(n: string, baked: boolean): Promise<void> {
  let p = monCache.get(n);
  if (!p) {
    p = (async () => {
      for (let t = 0; ; t++) try { assets.mon[n] = baked ? await monBaked(n) : await monGlb(n); return; } catch (e) { if (t >= 2) throw e; await new Promise((r) => setTimeout(r, 400 * (t + 1))); }
    })();
    monCache.set(n, p); p.catch(() => monCache.delete(n));
  }
  return p;
}
async function monGlb(n: string): Promise<Mon> {
  monInfo ??= fetch(A + 'mon/info.json').then((r) => r.json()); const i = (await monInfo.catch((e) => { monInfo = null; throw e; }))[n];
  const [g, map] = await Promise.all([loadGltf(gltfL, `${A}mon/${n}.glb`), tex(`${A}mon/tex/${n}.webp`)]);
  let mesh: THREE.Mesh | null = null; g.scene.traverse((o: any) => { if (o.isMesh && !mesh) mesh = o; });
  const geo = (mesh as unknown as THREE.Mesh).geometry, P = geo.attributes.position, N = geo.attributes.normal, mp = geo.morphAttributes.position ?? [], mn = geo.morphAttributes.normal ?? [], nv = P.count, nf = Math.max(1, mp.length), rel = geo.morphTargetsRelative;
  const frames = frameTex(nv, nf, (f, v, o) => {
    const a = mp[f], b = mn[f]; o[0] = P.getX(v); o[1] = P.getY(v); o[2] = P.getZ(v); o[3] = N.getX(v); o[4] = N.getY(v); o[5] = N.getZ(v);
    if (a) { o[0] = a.getX(v) + (rel ? o[0] : 0); o[1] = a.getY(v) + (rel ? o[1] : 0); o[2] = a.getZ(v) + (rel ? o[2] : 0); }
    if (b) { o[3] = b.getX(v) + (rel ? o[3] : 0); o[4] = b.getY(v) + (rel ? o[4] : 0); o[5] = b.getZ(v) + (rel ? o[5] : 0); }
  });
  geo.morphAttributes = {}; return { geo, map, frames, nv, walk: [0, nf, i?.dur ?? 1], attack: null, aspect: i?.aspect ?? [1, 1] };
}
async function monBaked(n: string): Promise<Mon> {
  const [b, map] = await Promise.all([loadBin(`${A}mon2/${n}.bin`), tex(`${A}mon2/${n}.webp`)]); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), nv: number = h.nv; let o = 4 + hl; const al = (x: number) => (x + 3) & ~3;
  const uv = new Float32Array(b, o, nv * 2); o += nv * 8; const P = new Int16Array(b, o, nv * 3 * h.nf); o = al(o + P.byteLength); const ix = new Uint16Array(b, o, h.ni); o = al(o + ix.byteLength); const N = new Int8Array(b, o, nv * 3 * h.nf), k = h.scale / 32767;
  const frames = frameTex(nv, h.nf, (f, v, q) => { const i = (f * nv + v) * 3; for (let c = 0; c < 3; c++) { q[c] = P[i + c] * k; q[3 + c] = N[i + c] / 127; } });
  const geo = new THREE.BufferGeometry(), p0 = new Float32Array(nv * 3), n0 = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) { p0[i] = P[i] * k; n0[i] = N[i] / 127; }
  geo.setAttribute('position', new THREE.BufferAttribute(p0, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n0, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(ix, 1));
  return { geo, map, frames, nv, walk: h.clips.walk, attack: h.clips.attack, aspect: h.aspect };
}
async function loadBin(url: string): Promise<ArrayBuffer> {
  if (!PACKED) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.arrayBuffer(); }
  return b64buf(await (await fetch(url + '.json')).json());
}

export async function loadAll(progress: (k: number, label: string) => void, firstChar = 'mint', mons: [string, boolean][] = []) {
  const jobs: { w: number; label: string; fn: () => Promise<void> }[] = [];
  jobs.push({ w: 8, label: 'キャラクター', fn: async () => { await loadChar(firstChar); } });
  jobs.push({ w: 2, label: 'アニメーション', fn: async () => {
    const j = (await Promise.all(['vrm_e_clips', 'moves'].map(async (f) => (await fetch(`${A}anim/${f}.json`)).json()))).flat();
    assets.clips = j.map((c: any) => THREE.AnimationClip.parse(c));
  } });
  for (const [n, baked] of mons) jobs.push({ w: 0.8, label: 'モンスター', fn: () => loadMon(n, baked) });
  for (const n of MODEL_NAMES) jobs.push({ w: 0.2, label: 'アイテム', fn: async () => { const g = await loadGltf(gltfL, `${A}models/${n}.glb`); fixOpacity(g.scene); assets.models[n] = g.scene; } });
  for (const n of NATURE_NAMES) jobs.push({ w: 0.3, label: 'しぜん', fn: async () => { const g = await loadGltf(gltfL, `${A}nature/${n}.gltf`); assets.nature[n] = g.scene; } });
  jobs.push({ w: 0.2, label: 'エフェクト', fn: async () => { await loadSplats(A + 'fx/splats.webp'); } });
  jobs.push({ w: 0.2, label: 'エフェクト', fn: async () => { assets.cells = (await (await fetch(A + 'fx/particles.json')).json()).cells; } });
  // flipbooks are tone maps (cel/, line/) tinted by the shader, plus a small soft copy for the glow; built by tools/fx_cel.py
  const fxTex = (key: string, file: string, srgb: boolean) => jobs.push({ w: 0.3, label: 'エフェクト', fn: async () => { assets.fx[key] = await tex(`${A}fx/${file}.webp`, srgb); } });
  for (const n of Object.keys(FLIPBOOKS)) { fxTex(n, 'cel/' + n, false); fxTex('soft_' + n, 'soft/' + n, true); }
  for (const n of LINE_FX) fxTex('line_' + n, 'line/' + n, false);
  for (const n of ['particles', 'spark_05', 'spark_06', 'spark_07']) fxTex(n, n, true);
  jobs.push({ w: 0.3, label: 'エフェクト', fn: async () => {
    const c = await tex(A + 'fx/ice_Color.webp'); c.wrapS = c.wrapT = THREE.RepeatWrapping; assets.fx.iceCol = c;
    const nr = await tex(A + 'fx/ice_NormalGL.webp', false); nr.wrapS = nr.wrapT = THREE.RepeatWrapping; assets.fx.iceN = nr;
  } });
  for (const c of ['Red', 'Blue', 'Purple', 'Green']) jobs.push({ w: 0.2, label: 'ポーション', fn: async () => {
    const map = await tex(`${A}potion/${c}.webp`); map.flipY = false; const emi = await tex(`${A}potion/${c}_E.webp`); emi.flipY = false; assets.potionTex[c] = { map, emi };
  } });
  jobs.push({ w: 0.2, label: 'ポーション', fn: async () => { const t = await tex(A + 'potion/normal.webp', false); t.flipY = false; assets.potionNormal = t; } });
  jobs.push({ w: 3, label: 'サウンド', fn: async () => { await loadSfx(); } });

  const total = jobs.reduce((s, j) => s + j.w, 0); let done = 0;
  // limited concurrency so the progress bar moves smoothly and mobile doesn't choke
  const queue = jobs.slice(); const N = 6;
  await Promise.all(Array.from({ length: N }, async () => {
    while (queue.length) {
      const j = queue.shift()!;
      // retry transient network/parse failures before giving up on an asset
      let err: unknown = null;
      for (let t = 0; t < 3; t++) { try { await j.fn(); err = null; break; } catch (e) { err = e; await new Promise((r) => setTimeout(r, 400 * (t + 1))); } }
      if (err) { console.error('asset failed', j.label, err); if (j.label === 'キャラクター' || j.label === 'アニメーション') throw err; }
      done += j.w; progress(done / total, j.label);
    }
  }));
}

// ------------------------------------------------------------------ characters (VRoid CC0 avatars), loaded on demand
const charCache = new Map<string, Promise<{ vrm: VRM; scale: number }>>();
/** The baked clips were retargeted onto the first heroine; other avatars need their hip height rescaled. */
const BAKED_HIPS = 0.777, TARGET_H = 1.6;
export function loadChar(id: string) {
  let p = charCache.get(id);
  if (!p) {
    p = (async () => {
      const g: GLTF = LITE ? await Promise.all([loadBin(`${A}vrm/${id}.vrm`), loadBin(`${A}lite/vrm/${id}.bin`)]).then(([m, p]) => vrmL.parseAsync(withImages(m, p), `${A}vrm/`)) : await loadGltf(vrmL, `${A}vrm/${id}.vrm`);
      const vrm = g.userData.vrm as VRM; VRMUtils.removeUnnecessaryVertices(g.scene); VRMUtils.combineSkeletons(g.scene); VRMUtils.rotateVRM0(vrm);
      vrm.scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      vrm.scene.updateMatrixWorld(true); const h = new THREE.Box3().setFromObject(vrm.scene).getSize(new THREE.Vector3()).y;
      return { vrm, scale: TARGET_H / Math.max(1, h) };
    })();
    charCache.set(id, p); p.catch(() => charCache.delete(id));
  }
  return p;
}
/** Clips with the hip translation scaled to this avatar's leg length. */
export function clipsFor(vrm: VRM) {
  const k = (vrm.humanoid.normalizedRestPose.hips?.position?.[1] ?? BAKED_HIPS) / BAKED_HIPS;
  if (Math.abs(k - 1) < 0.01) return assets.clips;
  return assets.clips.map((c) => {
    const tracks = c.tracks.map((t) => { if (!t.name.endsWith('.position')) return t; const n = t.clone(); for (let i = 0; i < n.values.length; i++) n.values[i] *= k; return n; });
    return new THREE.AnimationClip(c.name, c.duration, tracks);
  });
}

/** Extract one mesh's geometry from a model, baked to its world transform, centered on x/z with base at y=0, scaled to height h. */
export function bakeGeo(root: THREE.Object3D, h = 1, center: 'base' | 'mid' = 'base') {
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }[] = [];
  if (!root) return out; // asset failed to load: draw nothing rather than crash
  root.updateMatrixWorld(true);
  root.traverse((m: any) => { if (m.isMesh) out.push({ geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat: m.material }); });
  const box = new THREE.Box3(); for (const o of out) { o.geo.computeBoundingBox(); box.union(o.geo.boundingBox!); }
  const c = box.getCenter(new THREE.Vector3()); const s = h / Math.max(1e-6, box.max.y - box.min.y);
  for (const o of out) { o.geo.translate(-c.x, center === 'base' ? -box.min.y : -c.y, -c.z); o.geo.scale(s, s, s); o.geo.computeBoundingSphere(); }
  return out;
}

/** Clone a model as a fresh object scaled to height h and centered. */
export function modelClone(name: string, h = 1, center: 'base' | 'mid' | 'raw' = 'mid') {
  const src = assets.models[name]; const g = new THREE.Group();
  if (center === 'raw') { src.updateMatrixWorld(true); src.traverse((o: any) => { if (o.isMesh) { const m = new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material); m.castShadow = true; g.add(m); } }); return g; }
  for (const { geo, mat } of bakeGeo(src, h, center)) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); }
  return g;
}
