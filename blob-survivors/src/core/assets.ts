import { loadSplats } from '../game/paint';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { loadSfx } from './audio';

/** Asset loading. Everything under public/assets is third-party (see CREDITS). */
const A = 'assets/';
const gltfL = new GLTFLoader();
const vrmL = new GLTFLoader(); vrmL.register((p) => new VRMLoaderPlugin(p));
const texL = new THREE.TextureLoader();

export const MON_NAMES = ['Mushroom', 'Chicken', 'Pig', 'Bee', 'Penguin', 'Crab', 'Cactus', 'Ghost', 'Bat', 'Panda', 'Alien', 'Skull', 'Deer', 'GreenDemon', 'Alien_Tall', 'Yeti', 'Cyclops', 'Demon', 'Cthulhu', 'Tree', 'YellowDragon'] as const;
export type MonName = (typeof MON_NAMES)[number];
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

export const assets = {
  clips: [] as THREE.AnimationClip[],
  mon: {} as Record<string, { geo: THREE.BufferGeometry; map: THREE.Texture; dur: number; aspect: [number, number] }>,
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
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return loader.parseAsync(u8.buffer, url.slice(0, url.lastIndexOf('/') + 1));
}
const tex = async (u: string, srgb = true) => { const t = await texL.loadAsync(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

export async function loadAll(progress: (k: number, label: string) => void, firstChar = 'mint') {
  const jobs: { w: number; label: string; fn: () => Promise<void> }[] = [];
  jobs.push({ w: 8, label: 'キャラクター', fn: async () => { await loadChar(firstChar); } });
  jobs.push({ w: 2, label: 'アニメーション', fn: async () => {
    const j = (await Promise.all(['vrm_e_clips', 'moves'].map(async (f) => (await fetch(`${A}anim/${f}.json`)).json()))).flat();
    assets.clips = j.map((c: any) => THREE.AnimationClip.parse(c));
  } });
  const info = { json: null as any };
  jobs.push({ w: 0.2, label: 'モンスター', fn: async () => { info.json = await (await fetch(A + 'mon/info.json')).json(); } });
  for (const n of MON_NAMES) jobs.push({ w: 0.4, label: 'モンスター', fn: async () => {
    const g = await loadGltf(gltfL, `${A}mon/${n}.glb`); let mesh: THREE.Mesh | null = null; g.scene.traverse((o: any) => { if (o.isMesh && !mesh) mesh = o; });
    const map = await tex(`${A}mon/tex/${n}.webp`);
    const i = info.json?.[n];
    assets.mon[n] = { geo: (mesh as unknown as THREE.Mesh).geometry, map, dur: i?.dur ?? 1, aspect: i?.aspect ?? [1, 1] };
  } });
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
      const g: GLTF = await loadGltf(vrmL, `${A}vrm/${id}.vrm`);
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
