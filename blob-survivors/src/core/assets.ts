import { loadSplats } from '../game/paint';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { loadSfx, allowMusic } from './audio';
import { settings } from './save';
import { isTouch } from './render';
import { PACKED, bytes, json, urlOf, imageUrl, pair, prefetch, hurry, dropPacks, tidy, half } from './files';

/** Asset loading. Everything under public/assets is third-party (see CREDITS). */
const A = 'assets/';
const gltfL = new GLTFLoader();
const vrmL = new GLTFLoader(); vrmL.register((p) => new VRMLoaderPlugin(p));
/** Small on the screen, thin dark outlines break up into black specks and deep shade colours read as holes: both move toward the lit colour. */
function softShade(root: THREE.Object3D) {
  const seen = new Set<unknown>(), lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11, plum = new THREE.Color(0x9c7480);
  root.traverse((o: any) => { if (!o.isMesh) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    if (!m?.isMToonMaterial || seen.has(m)) continue; seen.add(m);
    if (m.isOutline) { if (m.outlineWidthFactor < 0.0015) m.outlineColorFactor.lerp(plum, 0.75); }
    else if (lum(m.shadeColorFactor) < lum(m.color) * 0.7) m.shadeColorFactor.lerp(m.color, 0.4);
  } });
}
const texL = new THREE.TextureLoader();
/** Phones and tablets get half-size textures (tools/make_lite.py): the full set needs about 1 GB of GPU memory, which mobile Safari answers by killing the WebGL context. */
export const LITE = isTouch || settings.quality === 0 || new URLSearchParams(location.search).has('lite');
half.on = LITE;
// (artifact builds hold only the half-size set, to keep the download small)
THREE.DefaultLoadingManager.setURLModifier((u) => (PACKED ? urlOf(u) : LITE ? u.replace(/^assets\/((?:fx\/(?:cel|line|soft)\/|fx\/ice_|fx\/particles|nature\/)[^/]*\.webp)$/, 'assets/lite/$1') : u));
/** Swap an avatar's embedded images for the half-size set before parsing. */
function withImages(glb: ArrayBuffer, pack: ArrayBuffer): ArrayBuffer {
  const d = new DataView(glb), n = d.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))), bin = new Uint8Array(glb, 28 + n, d.getUint32(20 + n, true));
  const hl = new DataView(pack).getUint32(0, true), head: Record<string, [number, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(pack, 4, hl))), body = new Uint8Array(pack, 4 + hl), b0 = (bin.length + 3) & ~3;
  for (const [i, [o, l]] of Object.entries(head)) { j.images[+i] = { ...j.images[+i], bufferView: j.bufferViews.length, mimeType: 'image/webp' }; j.bufferViews.push({ buffer: 0, byteOffset: b0 + o, byteLength: l }); }
  const bl = (b0 + body.length + 3) & ~3; j.buffers[0].byteLength = bl; let js = new TextEncoder().encode(JSON.stringify(j)); const jl = (js.length + 3) & ~3;
  const out = new Uint8Array(28 + jl + bl), v = new DataView(out.buffer); v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, jl, true); v.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + jl); out.set(js, 20); v.setUint32(20 + jl, bl, true); v.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl); out.set(body, 28 + jl + b0); return out.buffer;
}

export const MODEL_NAMES = ['Chest_Closed', 'Chest_Open', 'Coin', 'Coin_Star', 'Crystal1', 'Scroll', 'Slime', 'Star', 'Sword', 'crystal', 'kk_axe_1handed', 'kk_bow', 'kk_dagger', 'kk_staff', 'kk_sword_1handed', 'potion'] as const;
/** Plants and rocks: `all` stands in every field, the trees depend on the theme of the chapter. */
export const NATURE: Record<string, string[]> = {
  all: ['Bush_Common', 'Flower_3_Group', 'Flower_4_Group', 'Grass_Common_Tall', 'Grass_Wispy_Tall', 'Clover_1', 'Clover_2', 'Fern_1', 'Plant_1', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Pebble_Round_1', 'Pebble_Round_2', 'Petal_1', 'Petal_2'],
  meadow: ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5'], forest: ['CommonTree_1', 'CommonTree_3', 'TwistedTree_1', 'TwistedTree_2'],
  rocky: ['TwistedTree_1', 'TwistedTree_2'], dusk: ['CommonTree_2', 'CommonTree_5', 'CommonTree_1'], pine: ['Pine_2', 'Pine_3'], bare: [],
};
export const FLIPBOOKS: Record<string, [number, number]> = {
  Explosion02HD: [5, 5], FireBall01: [8, 8], SmallFlame01: [16, 4],
  Flame02: [16, 4], ElectricRing: [6, 5], impact04: [8, 8], impact07: [8, 8], impact08: [8, 8],
  FireBall01g: [8, 8], // greyscale copies of the Unity flipbooks so they can be tinted blue / violet
  v_slash_hit: [8, 8], v_crit: [8, 8], v_energy: [8, 8], v_magic: [8, 8], v_ring: [8, 8], v_arc: [8, 8], v_heavy: [8, 8], v_missile: [8, 8], v_arrow: [8, 8], v_zap: [8, 8], v_strike: [8, 8], // vinish.dev, CC BY 4.0
  slashC: [6, 5], // CC0 "Slash Effect Collection" (OpenGameArt), recoloured to white so it can be tinted
};

/** Flipbooks that also have an outlined version (fx/line), used by the skills drawn in the cel style. */
export const LINE_FX = ['slashC', 'v_slash_hit', 'impact08', 'v_crit', 'v_heavy'];

/** A monster: rest mesh with four bone weights per vertex, and the bone matrices of every frame of every clip (kept on the CPU). */
export interface MonClip { from: number; n: number; dur: number; hit: number }
export interface Mon { geo: THREE.BufferGeometry; map: THREE.Texture; nb: number; mats: Float32Array; clips: Record<string, MonClip>; aspect: [number, number] }
export const assets = {
  clips: [] as THREE.AnimationClip[],
  mon: {} as Record<string, Mon>,
  models: {} as Record<string, THREE.Object3D>,
  nature: {} as Record<string, THREE.Object3D>,
  /** fresh green canopy, also used by the bushes */
  leaves: null as THREE.Texture | null,
  fx: {} as Record<string, THREE.Texture>,
  cells: {} as Record<string, number>,
  potionTex: {} as Record<string, { map: THREE.Texture; emi: THREE.Texture }>,
  potionNormal: null as unknown as THREE.Texture,
};

/** Some exporters write opacity 0 on opaque materials: harmless on screen, but it zeroes alpha in render targets. */
function fixOpacity(root: THREE.Object3D) { root.traverse((o: any) => { if (!o.isMesh) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.transparent && m.opacity < 1) m.opacity = 1; }); }
/** Once a model's pictures are on the graphics card, the unpacked copy beside them is given back: it takes as much memory again. */
function lean(g: GLTF): GLTF {
  const by = new Map<ImageBitmap, Set<THREE.Texture>>(), see = (t: any) => { if (t?.isTexture && typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) (by.get(t.image) ?? by.set(t.image, new Set()).get(t.image)!).add(t); };
  g.scene.traverse((o: any) => { if (o.isMesh) for (const m of [o.material].flat()) { Object.values(m).forEach(see); Object.values(m.uniforms ?? {}).forEach((u: any) => see(u?.value)); } });
  for (const [im, all] of by) for (const t of [...all]) t.onUpdate = () => { t.onUpdate = null; all.delete(t); if (!all.size) im.close(); };
  return g;
}
async function loadGltf(loader: GLTFLoader, url: string, prio = 0): Promise<GLTF> {
  if (!PACKED) return lean(await loader.loadAsync(url));
  const b = await bytes(url, prio), dir = url.slice(0, url.lastIndexOf('/') + 1), j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, new DataView(b).getUint32(12, true))));
  await Promise.all((j.images ?? []).filter((i: any) => i.uri).map((i: any) => imageUrl(dir + i.uri, prio))); // pictures it refers to by name
  return lean(await loader.parseAsync(b, dir));
}
const tex = async (u: string, srgb = true) => { const t = await texL.loadAsync(await imageUrl(u)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/** Take a model off the graphics card. Its materials stay as they are: the next model of the kind then finds its shader ready. */
export function unload(root: THREE.Object3D) {
  const pics = new Set<THREE.Texture>(), see = (v: any) => { if (v?.isTexture) pics.add(v); };
  root.traverse((o: any) => { if (!o.isMesh) return; o.geometry.dispose(); o.skeleton?.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [o.material].flat()) { Object.values(m).forEach(see); Object.values(m.uniforms ?? {}).forEach((u: any) => see(u?.value)); } });
  if (steps) pics.delete(steps); pics.forEach((t) => { t.dispose(); (t.image as any)?.close?.(); });
}
/** Forget a monster, a hero; what is needed again is read again (from the browser's copy). */
export function dropMon(n: string) { delete assets.mon[n]; monCache.delete(n); }
export function keepChars(ids: string[]) { for (const [id, p] of charCache) if (!ids.includes(id)) { charCache.delete(id); p.then(({ vrm }) => { unload(vrm.scene); vrm.scene.traverse((o: any) => { if (o.isMesh) [o.material].flat().forEach((m) => m.dispose()); }); }).catch(() => {}); } } // her shaders are mostly her own: they go too
/** Forget the weapons (`arms/`) or skill props (`sig/`) that are not in `keep`. */
export function dropToons(kind: 'arms/' | 'sig/', keep: string[]) { for (const [k, p] of armCache) if (k.startsWith(kind) && !keep.includes(k.slice(kind.length))) { armCache.delete(k); p.then(unload).catch(() => {}); } }

const monCache = new Map<string, Promise<void>>();
/** Loads one monster (once); files are made by tools/mon_bake. */
export function loadMon(n: string, prio = 1): Promise<void> {
  let p = monCache.get(n);
  if (!p) {
    p = (async () => {
      for (let t = 0; ; t++) try { assets.mon[n] = await monBaked(n, prio); return; } catch (e) { if (t >= 2) throw e; await new Promise((r) => setTimeout(r, 400 * (t + 1))); }
    })();
    monCache.set(n, p); p.catch(() => monCache.delete(n));
  }
  return p;
}
async function monBaked(n: string, prio: number): Promise<Mon> {
  const [b, url] = await pair(`${A}mon2/${n}`, prio), map = await tex(url); if (url.startsWith('blob:')) URL.revokeObjectURL(url); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), nv: number = h.nv; let o = 4 + hl;
  const take = <T extends { byteLength: number }>(C: new (b: ArrayBuffer, o: number, n: number) => T, k: number) => { const a = new C(b, o, k); o = (o + a.byteLength + 3) & ~3; return a; };
  const uv = take(Float32Array, nv * 2), P = take(Int16Array, nv * 3), N = take(Int8Array, nv * 3), ix = take(Uint16Array, h.ni), bi = take(Uint8Array, nv * 4), bw = take(Uint8Array, nv * 4), M = take(Int16Array, h.nf * h.nb * 12);
  const geo = new THREE.BufferGeometry(), p0 = new Float32Array(nv * 3), k = h.scale / 32767; for (let i = 0; i < p0.length; i++) p0[i] = P[i] * k;
  const mats = new Float32Array(M.length), l = h.ml / 32767, t = h.mt / 32767; for (let i = 0; i < M.length; i++) mats[i] = M[i] * (i % 4 === 3 ? t : l);
  geo.setAttribute('position', new THREE.BufferAttribute(p0, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N.slice(), 3, true)); geo.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2)); geo.setIndex(new THREE.BufferAttribute(ix.slice(), 1));
  geo.setAttribute('aBi', new THREE.BufferAttribute(bi.slice(), 4)); geo.setAttribute('aBw', new THREE.BufferAttribute(bw.slice(), 4, true));
  const clips: Record<string, MonClip> = {}; for (const [c, v] of Object.entries(h.clips as Record<string, number[]>)) clips[c] = { from: v[0], n: v[1], dur: v[2], hit: v[3] || 0.5 };
  return { geo, map, nb: h.nb, mats, clips, aspect: h.aspect };
}
// ------------------------------------------------------------------ loading order
// Before the first screen: the hero and what is seen around her (this field's plants, its monsters, the effects of any fight).
// Then in the background: sounds, boss, other effects, next monsters, other fields; what a menu needs jumps the queue.
// Pictures of effects start out as empty one-pixel textures and fill themselves in.
const dot = (c: string) => { const e = document.createElement('canvas'); e.width = e.height = 1; const g = e.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return e; };
/** One waiting picture; `go` fetches it (once). */
interface Later { files: string[]; go: (prio: number) => Promise<void> }
const later = new Map<string, Later>();
/** A texture that can be used at once and gets its picture later. */
function lazy(name: string, file: string, o: { srgb?: boolean; repeat?: boolean; flipY?: boolean; empty?: string } = {}) {
  const t = new THREE.Texture(dot(o.empty ?? 'rgba(0,0,0,0)')); if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = o.flipY ?? true; if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  let p: Promise<void> | null = null;
  later.set(name, { files: [file], go: (prio) => (p ??= (async () => { const n = await texL.loadAsync(await imageUrl(file, prio)); t.dispose(); t.image = n.image; t.needsUpdate = true; })().catch((e) => { p = null; throw e; })) }); return t;
}
/** What an attack looks like is part of its motion: these come before the first swing, chosen by the hero's weapon style and the equipped skills. */
const FX_ALWAYS = ['slashC', 'v_slash_hit', 'impact04', 'v_crit'];
const FX_OF: Record<string, string[]> = {
  'style:sword': ['v_heavy', 'v_arc', 'v_ring'], 'style:heavy': ['v_heavy', 'v_arc', 'v_ring'],
  star: ['v_ring'], thunder: ['ElectricRing', 'impact08', 'v_zap', 'v_strike'], slash: ['v_heavy'], ice: ['iceN', 'iceCol'], meteor: ['Explosion02HD', 'FireBall01', 'SmallFlame01'],
  book: ['FireBall01g'], bow: ['v_ring', 'v_arrow'], potion: ['FireBall01', 'SmallFlame01', 'Flame02', 'potion', 'potionE', 'potionN'], friend: ['FireBall01g'], claw: ['v_arc'], wave: ['v_arc', 'v_heavy'], heal: ['v_ring'], dash: ['v_arc'],
  quake: ['impact07', 'v_heavy'], tornado: ['v_ring'], laser: ['v_magic'], hole: ['v_energy', 'v_magic', 'v_ring'],
};
export const fxFor = (style: string, skills: string[]) => [...new Set([...FX_ALWAYS, ...(FX_OF['style:' + style] ?? []), ...skills.flatMap((s) => FX_OF[s] ?? [])])];
const parts = (names: string[]) => names.flatMap((n) => [n, 'soft_' + n, 'line_' + n]).filter((n) => later.has(n));
/** Fetch these effects now, ahead of everything that is waiting. */
export function needFx(names: string[], prio = 0) { const l = parts(names).map((n) => later.get(n)!); hurry(l.flatMap((j) => j.files), prio); return Promise.all(l.map((j) => j.go(prio))); }
const natureP = new Map<string, Promise<void>>();
/** The plants of a kind of field (once each). */
export function loadNature(set: string, prio = 1): Promise<unknown> {
  hurry(NATURE[set].map((n) => `${A}nature/${n}.gltf`), prio);
  return Promise.all(NATURE[set].map((n) => { let p = natureP.get(n); if (!p) { p = loadGltf(gltfL, `${A}nature/${n}.gltf`, prio).then((g) => { assets.nature[n] = g.scene; }); natureP.set(n, p); p.catch(() => natureP.delete(n)); } return p; }));
}
/** What the first screen needs. Without the hero nothing starts; the rest is waited for as long as the line is reasonably quick. */
export async function loadFirst(progress: (k: number) => void, hero: string, arm: string, fxNames: string[], set: string, mons: string[]) {
  const anim = ['vrm_e_clips', 'moves'].map((f) => `${A}anim/${f}.json`), models = MODEL_NAMES.map((n) => `${A}models/${n}.glb`), SHEETS = ['particles', 'spark_05', 'spark_06', 'spark_07'];
  // flipbooks are tone maps (cel/, line/) tinted by the shader, plus a small soft copy for the glow; built by tools/fx_cel.py
  for (const n of SHEETS) assets.fx[n] = lazy(n, `${A}fx/${n}.webp`, { srgb: true });
  for (const n of Object.keys(FLIPBOOKS)) { assets.fx[n] = lazy(n, `${A}fx/cel/${n}.webp`); assets.fx['soft_' + n] = lazy('soft_' + n, `${A}fx/soft/${n}.webp`, { srgb: true }); }
  for (const n of LINE_FX) assets.fx['line_' + n] = lazy('line_' + n, `${A}fx/line/${n}.webp`);
  assets.fx.iceCol = lazy('iceCol', A + 'fx/ice_Color.webp', { srgb: true, repeat: true, empty: '#fff' }); assets.fx.iceN = lazy('iceN', A + 'fx/ice_NormalGL.webp', { repeat: true, empty: '#8080ff' });
  assets.potionTex.Red = { map: lazy('potion', A + 'potion/Red.webp', { srgb: true, flipY: false, empty: '#e05030' }), emi: lazy('potionE', A + 'potion/Red_E.webp', { srgb: true, flipY: false, empty: '#000' }) };
  assets.potionNormal = lazy('potionN', A + 'potion/normal.webp', { flipY: false, empty: '#8080ff' });
  // in this order: the hero with all her motions, what her attacks look like, the monsters with theirs, the scenery
  const fx = parts([...SHEETS, ...fxNames]), order = [[`${A}vrm/${hero}.vrm`, `${A}arms/${arm}.glb`, ...anim, ...models, `${A}fx/particles.json`, `${A}fx/splats.webp`, `${A}nature/Rock_Medium_1.gltf`], fx.flatMap((n) => later.get(n)!.files),
    mons.map((n) => `${A}mon2/${n}`), [...NATURE.all, ...NATURE[set]].map((n) => `${A}nature/${n}.gltf`)];

  const work: [number, () => Promise<unknown>][] = [[1, () => loadChar(hero)], [1, () => loadArm(arm).catch((e) => console.warn('weapon', e))], [1, async () => { assets.clips = (await Promise.all(anim.map((f) => json(f, 0)))).flat().map((c: any) => THREE.AnimationClip.parse(c)); }],
    [1, async () => { assets.cells = (await json(A + 'fx/particles.json', 0)).cells; }], [1, () => loadSplats(A + 'fx/splats.webp')], [1, () => loadNature('all', 0)],
    ...MODEL_NAMES.map((n): [number, () => Promise<unknown>] => [1, async () => { const g = await loadGltf(gltfL, `${A}models/${n}.glb`, 0); fixOpacity(g.scene); assets.models[n] = g.scene; }]),
    [0, () => loadNature(set)], [0, () => tex(A + 'nature/Leaves_NormalTree_C.webp').then((t) => { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; assets.leaves = t; })], ...mons.map((n): [number, () => Promise<unknown>] => [0, () => loadMon(n)]), ...fx.map((n): [number, () => Promise<unknown>] => [1, () => later.get(n)!.go(0)])];
  let done = 0; const net = PACKED ? 0.85 : 0, step = () => progress(net + (1 - net) * (++done / work.length));
  if (PACKED) prefetch(order, (k) => progress(k * net)).catch(() => {});
  const run = (need: number) => work.filter((w) => w[0] === need).map((w) => w[1]().then(step)), must = Promise.all(run(1)), nice = Promise.all(run(0).map((p) => p.catch((e) => console.warn('asset', e))));
  await must; const t0 = performance.now();
  await Promise.race([nice, new Promise((r) => setTimeout(r, 12000))]);
  if (performance.now() - t0 > 11900) console.info('slow line: starting before everything is there');
  return { nice }; // (wrapped: a bare promise would be waited for)
}
/** Everything else, while the game is already running. A file that will not come is skipped. */
export async function loadRest(progress: (k: number) => void) {
  const ok = async (p: Promise<unknown>) => { try { await p; } catch (e) { console.warn('asset', e); } progress(++done / total); };
  const fx = [...later.values()]; let done = 0; const total = fx.length + 4;
  await Promise.all([ok(loadSfx().then(allowMusic)), ...fx.map((j) => ok(j.go(3))), ...['meadow', 'rocky', 'pine'].map((s) => ok(loadNature(s, 5)))]);
  dropPacks(); tidy();
}

// ------------------------------------------------------------------ characters (VRoid CC0 avatars), loaded on demand
const charCache = new Map<string, Promise<{ vrm: VRM; scale: number }>>();
/** The baked clips were retargeted onto the first heroine; other avatars need their hip height rescaled. */
const BAKED_HIPS = 0.777, TARGET_H = 1.6;
export function loadChar(id: string) {
  let p = charCache.get(id);
  if (!p) {
    p = (async () => {
      const g: GLTF = LITE && !PACKED ? await Promise.all([bytes(`${A}vrm/${id}.vrm`, 0), bytes(`${A}lite/vrm/${id}.bin`)]).then(([m, p]) => vrmL.parseAsync(withImages(m, p), `${A}vrm/`)).then(lean) : await loadGltf(vrmL, `${A}vrm/${id}.vrm`);
      const vrm = g.userData.vrm as VRM; VRMUtils.removeUnnecessaryVertices(g.scene); VRMUtils.combineSkeletons(g.scene); VRMUtils.rotateVRM0(vrm); nameBones(vrm); softShade(g.scene);
      vrm.scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      vrm.scene.updateMatrixWorld(true); const h = new THREE.Box3().setFromObject(vrm.scene).getSize(new THREE.Vector3()).y;
      return { vrm, scale: TARGET_H / Math.max(1, h) };
    })();
    charCache.set(id, p); p.catch(() => charCache.delete(id));
  }
  return p;
}
const J = 'Normalized_J_Bip_';
/** Humanoid bone -> the VRoid bone name the clips were baked for. */
const BONE: Record<string, string> = { hips: 'C_Hips', spine: 'C_Spine', chest: 'C_Chest', upperChest: 'C_UpperChest', neck: 'C_Neck', head: 'C_Head' };
for (const [s, S] of [['left', 'L'], ['right', 'R']]) {
  for (const [b, n] of [['UpperLeg', 'UpperLeg'], ['LowerLeg', 'LowerLeg'], ['Foot', 'Foot'], ['Toes', 'ToeBase'], ['Shoulder', 'Shoulder'], ['UpperArm', 'UpperArm'], ['LowerArm', 'LowerArm'], ['Hand', 'Hand'], ['ThumbMetacarpal', 'Thumb1'], ['ThumbProximal', 'Thumb2'], ['ThumbDistal', 'Thumb3']]) BONE[s + b] = `${S}_${n}`;
  for (const f of ['Index', 'Middle', 'Ring', 'Little']) ['Proximal', 'Intermediate', 'Distal'].forEach((q, i) => { BONE[s + f + q] = `${S}_${f}${i + 1}`; });
}
/** Models that were not made with VRoid Studio name their bones differently; the clips find them by these names. */
function nameBones(vrm: VRM) { for (const [b, n] of Object.entries(BONE)) { const o = vrm.humanoid.getNormalizedBoneNode(b as any); if (o) o.name = J + n; } }
/** Rotation of a bone the model lacks, folded into its neighbour: q = first * second. */
function fold(first: THREE.KeyframeTrack, second: THREE.KeyframeTrack, name: string) {
  const a = (first as any).createInterpolant(), b = (second as any).createInterpolant(), times = first.times.length >= second.times.length ? first.times : second.times, out: number[] = [], q = new THREE.Quaternion(), r = new THREE.Quaternion();
  for (const t of times) { q.fromArray(a.evaluate(t)); r.fromArray(b.evaluate(t)); q.multiply(r).toArray(out, out.length); }
  return new THREE.QuaternionKeyframeTrack(name, times as any, out);
}
/** Clips with the hip translation scaled to this avatar's leg length, reduced to the bones it has. */
export function clipsFor(vrm: VRM) {
  const k = (vrm.humanoid.normalizedRestPose.hips?.position?.[1] ?? BAKED_HIPS) / BAKED_HIPS, lack = Object.keys(BONE).filter((b) => !vrm.humanoid.getNormalizedBoneNode(b as any)).map((b) => J + BONE[b]);
  if (Math.abs(k - 1) < 0.01 && !lack.length) return assets.clips;
  const into: [string, string, boolean][] = [['C_UpperChest', 'C_Chest', false], ['L_Shoulder', 'L_UpperArm', true], ['R_Shoulder', 'R_UpperArm', true]];
  return assets.clips.map((c) => {
    let tracks = c.tracks.map((t) => { if (!t.name.endsWith('.position')) return t; const n = t.clone(); for (let i = 0; i < n.values.length; i++) n.values[i] *= k; return n; });
    for (const [gone, to, before] of into) {
      const g = tracks.find((t) => t.name === `${J}${gone}.quaternion`), i = tracks.findIndex((t) => t.name === `${J}${to}.quaternion`);
      if (g && i >= 0 && lack.includes(J + gone)) tracks[i] = before ? fold(g, tracks[i], tracks[i].name) : fold(tracks[i], g, tracks[i].name);
    }
    tracks = tracks.filter((t) => !lack.includes(t.name.slice(0, t.name.lastIndexOf('.'))));
    return new THREE.AnimationClip(c.name, c.duration, tracks);
  });
}

// ------------------------------------------------------------------ weapons, loaded when a hero takes them in hand
const armCache = new Map<string, Promise<THREE.Object3D>>(); let steps: THREE.DataTexture | null = null;
/** One weapon in flat, bright shades like the heroes: grip at the origin, tip along +Y, one unit tall. */
export const loadArm = (id: string, prio = 0) => loadToon(`arms/${id}`, prio);
/** A piece of scenery (assets/scene), as it is in the file. */
export const loadScene = (id: string, prio = 2): Promise<THREE.Object3D> => { const f = `${A}scene/${id}.glb`; hurry([f], prio); return loadGltf(gltfL, f, prio).then((g) => g.scene); };
/** A thing used by a signature skill (assets/sig): one unit big, centred. */
export const loadProp = (id: string, prio = 0) => loadToon(`sig/${id}`, prio);
function loadToon(id: string, prio: number): Promise<THREE.Object3D> {
  const f = `${A}${id}.glb`; hurry([f], prio); let p = armCache.get(id); if (p) return p;
  p = (async () => {
    const g = (await loadGltf(gltfL, f, prio)).scene, done = new Map<THREE.Material, THREE.Material>();
    if (!steps) { steps = new THREE.DataTexture(new Uint8Array([150, 200, 235, 255].flatMap((x) => [x, x, x, 255])), 4, 1); steps.minFilter = steps.magFilter = THREE.LinearFilter; steps.needsUpdate = true; }
    const toon = (m: THREE.MeshStandardMaterial) => { let t = done.get(m); if (!t) { t = new THREE.MeshToonMaterial({ map: m.map, color: m.color, gradientMap: steps, emissive: m.emissive, emissiveMap: m.emissiveMap, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: THREE.DoubleSide, vertexColors: m.vertexColors }); done.set(m, t); } return t; };
    g.traverse((o: any) => { if (o.isMesh) { o.material = toon(o.material); o.castShadow = true; o.frustumCulled = false; } }); return g;
  })();
  armCache.set(id, p); p.catch(() => armCache.delete(id)); return p;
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
