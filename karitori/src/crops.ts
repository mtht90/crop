import * as THREE from 'three';
import { CROPS, MAXN, SPACING, type CropId } from './data';
import { Geo, U, leafMaterial, type Strip } from './foliage';
import type { Look } from './genes';
import { cx, cz, type Game } from './state';
import type { Assets } from './assets';

const T = Math.PI * 2, D = Math.PI / 180;
// 絵(public/tex/plants.webp)の中の葉の場所 [根元, 先, 幅0, 幅1]
const R = {
  carrot: { rect: [0.02, 0.37, 0.22, 0.37], axis: 'u' }, onion: { rect: [0.03, 0.4, 0.678, 0.7], axis: 'u' }, wheatLeaf: { rect: [0.03, 0.41, 0.625, 0.675], axis: 'u' },
  spike: { rect: [0.03, 0.482, 0.51, 0.615], axis: 'u' }, potato: { rect: [0.26, 0.57, 0.486, 0.648], axis: 'v' }, tomato: { rect: [0.045, 0.3, 0.02, 0.27], axis: 'u' },
  corn: { rect: [0.33, 0.7, 0.665, 0.712], axis: 'v' }, pumpkin: { rect: [0.465, 0.712, 0.02, 0.235], axis: 'u' },
} as const;
const leaf0 = (k: keyof typeof R, o: Omit<Strip, 'rect' | 'axis'>): Strip => ({ ...o, rect: [...R[k].rect] as Strip['rect'], axis: R[k].axis });
const at = (x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));

/** 遠くのかぼちゃ。色は、元の形の絵から1点だけ借りる */
const ball = (g: THREE.BufferGeometry, r: number) => { const b = new THREE.IcosahedronGeometry(r, 0), n = b.attributes.position.count, U = g.attributes.uv, m = Math.floor(U.count / 2); b.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [U.getX(m), U.getY(m)]).flat(), 2)); return b; };
/** 畑に生えている姿。葉を何枚も重ねて茂らせる。far: 遠くで使う、葉をへらした形。lv 3 は、いちばん遠くの形 */
function plant(id: CropId, a: Assets, lv = 0): THREE.BufferGeometry {
  const far = lv > 0, g = new Geo(), f = (n0: number, k: (i: number, az: number, odd: number) => void) => { const n = far ? Math.max(3, Math.round(n0 * (lv > 1 ? 0.22 : 0.45))) : n0; for (let i = 0; i < n; i++) k(i, i * 2.399 + 0.3, i / n); };
  const leaf = (k: keyof typeof R, o: Omit<Strip, 'rect' | 'axis'>): Strip => (far ? { ...leaf0(k, o), w: o.w * (lv > 1 ? 2.3 : 1.55), seg: lv > 1 ? 1 : 2 } : leaf0(k, o));
  const fruit = (n: string, m: THREE.Matrix4, t = [1.12, 1.0, 0.85]) => { if (lv === 3 && n === 'pumpkin') { g.mesh(ball(a.geo(n), 0.3), m, t); return; } if (!far || (lv === 1 && !['carrot', 'onion', 'potato'].includes(n)) || n === 'pumpkin') g.mesh(a.geo(n), m, t); };
  if (id === 'carrot') {
    fruit('carrot', at(0, -0.1, 0));
    f(15, (_, az, k) => g.strip(leaf('carrot', { az, len: 0.8 - k * 0.14, w: 0.42, y: 0.07, r: 0.02, t0: (4 + k * 34) * D, t1: (38 + k * 62) * D, c0: [0.75, 0.8, 0.4], c1: [2.9, 2.35, 1.2] })));
  } else if (id === 'onion') {
    fruit('onion', at(0, 0.02, 0));
    f(16, (_, az, k) => g.strip(leaf('onion', { az, len: 0.68 - k * 0.14, w: 0.075, y: 0.1, r: 0.02, t0: (3 + k * 16) * D, t1: (22 + k * 62) * D, c0: [1.6, 1.7, 1.3], c1: [2.6, 2.5, 2.1] })));
  } else if (id === 'wheat') {
    g.as(2); f(9, (i, az, k) => g.strip(leaf('spike', { az, len: 0.95 - (i % 3) * 0.1, w: 0.17, r: 0.05 + k * 0.06, t0: (1 + k * 8) * D, t1: (12 + k * 22) * D, c0: [0.85, 0.95, 0.55], c1: [1.35, 1.25, 1.05] })));
    g.as(1); f(9, (_, az, k) => g.strip(leaf('wheatLeaf', { az: az + 1, len: 0.55, w: 0.05, r: 0.05, t0: 8 * D, t1: (50 + k * 40) * D, c0: [0.8, 1.0, 0.5], c1: [1.3, 1.3, 0.8] })));
  } else if (id === 'potato') {
    fruit('potato', at(0.06, 0.0, 0.04, 1, 0, 0.6)); fruit('potato', at(-0.1, -0.02, -0.03, 0.85, 0.3, 2));
    f(17, (_, az, k) => g.strip(leaf('potato', { az, len: 0.56 - k * 0.1, w: 0.36, y: 0.04 + (1 - k) * 0.14, r: 0.02, t0: (6 + k * 42) * D, t1: (52 + k * 52) * D, c0: [0.75, 0.8, 0.55], c1: [1.5, 1.55, 1.05] })));
  } else if (id === 'tomato') {
    if (lv < 3) g.mesh(a.geo('stick'), at(0, 0, 0), [1.4, 1.4, 1.3]);
    f(18, (_, az, k) => g.strip(leaf('tomato', { az, len: 0.44 - k * 0.12, w: 0.4 - k * 0.1, y: 0.1 + k * 0.82, t0: (42 + k * 6) * D, t1: (104 - k * 30) * D, c0: [0.7, 0.78, 0.5], c1: [1.45, 1.5, 0.95] })));
    f(5, (i, az) => fruit('tomato', at(Math.sin(az) * 0.2, 0.24 + i * 0.12, Math.cos(az) * 0.2, 0.85, 0, az), [1.5, 1.2, 1.1]));
  } else if (id === 'corn') {
    if (lv < 3) g.mesh(a.geo('stick'), new THREE.Matrix4().makeScale(1.5, 1.55, 1.5), [0.95, 1.5, 0.5]);
    f(13, (_, az, k) => g.strip(leaf('corn', { az, len: 0.8 - k * 0.2, w: 0.13, y: 0.1 + k * 1.3, t0: 22 * D, t1: (128 - k * 40) * D, seg: 6, c0: [0.95, 1.05, 0.7], c1: [1.55, 1.6, 1.0] })));
    f(3, (i, az) => fruit('corn', at(Math.sin(az) * 0.09, 0.55 + i * 0.2, Math.cos(az) * 0.09, 0.75, Math.cos(az) * 0.35, 0, -Math.sin(az) * 0.35)));
  } else {
    fruit('pumpkin', at(0, 0.19, 0, 0.98));
    f(7, (_, az, k) => g.strip(leaf('pumpkin', { az, len: 0.3, w: 0.27, y: 0.2 + (1 - k) * 0.1, r: 0.12 + k * 0.05, t0: 48 * D, t1: (112 + k * 22) * D, c0: [0.8, 0.85, 0.6], c1: [1.45, 1.5, 1.0] })));
  }
  return g.build();
}
/** 抜いたあとの姿(中心が原点) */
function item(id: CropId, a: Assets): THREE.BufferGeometry {
  const g = new Geo(), t = [1.12, 1.0, 0.85], n = (k: number, f: (az: number, i: number) => void) => { for (let i = 0; i < k; i++) f(i * 2.399, i); };
  if (id === 'carrot') { g.mesh(a.geo('carrot'), at(0, -0.08, 0), t); n(7, (az, i) => g.strip(leaf0('carrot', { az, len: 0.42, w: 0.24, y: 0.1, t0: 5 * D, t1: (18 + i * 7) * D, seg: 3, c0: [0.8, 0.9, 0.6], c1: [1.9, 1.85, 1.1] }))); }
  else if (id === 'onion') { g.mesh(a.geo('onion'), at(0, -0.05, 0), t); n(8, (az, i) => g.strip(leaf0('onion', { az, len: 0.42, w: 0.06, y: 0.05, t0: 4 * D, t1: (20 + i * 5) * D, seg: 3, c0: [1.6, 1.7, 1.3], c1: [2.6, 2.5, 2.1] }))); }
  else if (id === 'wheat') g.as(2), n(8, (az, i) => g.strip(leaf0('spike', { az, len: 0.7, w: 0.14, y: -0.35, r: 0.015, t0: -6 * D, t1: (14 + i * 3) * D, seg: 3, c0: [1.0, 1.0, 0.7], c1: [1.35, 1.25, 1.05] })));
  else if (id === 'potato') { g.mesh(a.geo('potato'), at(0, 0, 0, 1.15), t); g.mesh(a.geo('potato'), at(0.14, -0.05, 0.08, 0.8, 0.5, 1), t); }
  else g.mesh(a.geo(id), at(0, 0, 0, id === 'tomato' ? 1.25 : 1), t);
  return g.build();
}

/** 品種の見た目。葉と背たけは全部の作物で、実の色は実のある作物で変わる(こむぎは穂の色) */
const TALL = [0.86, 1.18, 1.55], WIDE = [1.06, 0.98, 0.86], LEAF = [[1, 1, 1], [2.1, 1.5, 0.45], [0.3, 0.62, 3.0]], DARK: Record<CropId, number[]> = { carrot: [0.5, 0.3, 2.6], wheat: [1.0, 0.42, 0.5], onion: [0.95, 0.3, 0.75], potato: [0.42, 0.3, 0.75], tomato: [0.3, 0.3, 1.5], corn: [0.42, 0.28, 2.2], pumpkin: [0.32, 0.62, 0.9] };
/** 元の形 src に見た目をつけて dst に書く。base: 葉のつけね(土の上)の高さ */
function paint(src: THREE.BufferGeometry, dst: THREE.BufferGeometry, id: CropId, v: Look, base: number) {
  const P = src.getAttribute('position'), C = src.getAttribute('color'), p = dst.getAttribute('position') as THREE.BufferAttribute, q = dst.getAttribute('color') as THREE.BufferAttribute, K = src.userData.kind as Uint8Array, tall = ['tomato', 'corn', 'wheat'].includes(id), h = TALL[v.h], w = WIDE[v.h], leaf = LEAF[v.c], dark = DARK[id];
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), up = y > base && (tall || K[i] === 1), t = K[i] === 1 ? leaf : v.k ? dark : LEAF[0]; p.setXYZ(i, P.getX(i) * (up ? w : 1), up ? base + (y - base) * h : y, P.getZ(i) * (up ? w : 1)); q.setXYZ(i, C.getX(i) * t[0], C.getY(i) * t[1], C.getZ(i) * t[2]); } p.needsUpdate = q.needsUpdate = true;
}
const hash4 = (x: number, z: number) => { const v = Math.sin(x * 3.17 + z * 7.31) * 43758.5453; return v - Math.floor(v); };
const copy = (g: THREE.BufferGeometry) => { const n = g.clone(); n.userData.kind = g.userData.kind; return n; };
/** 畑を16株四方のかたまりに分けて描く。見えないかたまりは描かず、遠いものは葉をへらす */
/** 抜いた姿の、葉のつけねの高さ */
const ROOT = [0.12, -0.3, 0.05, 0.05, 0.05, 0.05, 0.1];
const S = 16, W = Math.ceil(MAXN / S), FAR = 15, FAR2 = 32, /** ここより遠いかたまりは、64株ぶんの板をまとめた1枚で描く */ FAR3 = 62;
type Patch = { m: THREE.InstancedMesh; own: Int16Array; grow: THREE.InstancedBufferAttribute; pull: THREE.InstancedBufferAttribute; geo: THREE.BufferGeometry[]; x: number; z: number; c: number; /** 遠くの絵で描いているか */ flat: boolean };
export class CropView {
  private patches: (Patch | undefined)[] = []; private slot = new Int16Array(MAXN * MAXN).fill(-1); private kind = new Int8Array(MAXN * MAXN).fill(-1); private shade = true; private mat: THREE.Material; private depth: THREE.Material; private shapes: THREE.BufferGeometry[][]; private eye = new THREE.Vector3(1e9, 0, 0);
  shadows(v: boolean) { this.shade = v; this.eye.x = 1e9; }
  readonly items: THREE.BufferGeometry[]; readonly itemMat: THREE.Material; /** 鮮度ごとの色 */ readonly itemMats: THREE.Material[]; readonly group = new THREE.Group();
  private o = new THREE.Object3D(); private mats: { m: THREE.InstancedMesh; grow: THREE.InstancedBufferAttribute; /** x: うまっている割合 */ pull: THREE.InstancedBufferAttribute }[] = []; private flatT = 0;
  constructor(a: Assets) {
    const { m, depth } = leafMaterial(a.tex.plants, { crop: true, wind: 0.11, glow: 0.2 }); this.mat = m; this.depth = depth;
    this.itemMats = [-1, 0, 1, 2, /* 金 */ 20].map((v) => { const q = leafMaterial(a.tex.plants, { wind: 0, glow: 0.22, tone: true }); q.tone.value = v; return q.m; }); this.itemMat = this.itemMats[1];
    this.items = CROPS.map((c) => item(c.id, a)); this.shapes = CROPS.map((c) => [0, 1, 2, 3].map((l) => plant(c.id, a, l)));
    const far = leafMaterial(a.tex.plants, { crop: true, wind: 0.11, glow: 0.2, mat: true }).m; this.mats = CROPS.map((_, c) => { const grow = new THREE.InstancedBufferAttribute(new Float32Array(W * W * 3), 3), pull = new THREE.InstancedBufferAttribute(new Float32Array(W * W * 3), 3), m = new THREE.InstancedMesh(this.carpet(c, grow, pull), far, W * W); m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = false; this.group.add(m); return { m, grow, pull }; });
  }
  /** 遠くで使う、16株四方ぶんの形。いちばん軽い株を64こ、少し大きくしてならべる */
  private carpet(c: number, grow: THREE.InstancedBufferAttribute, pull: THREE.InstancedBufferAttribute) {
    const s = this.shapes[c][3], n = s.attributes.position.count, N = 64, g = new THREE.BufferGeometry(), ix = s.index!.array, out = new Uint32Array(ix.length * N), root = new Float32Array(n * N * 2), h = (k: number) => { const v = Math.sin(k * 91.7 + c) * 43758.5453; return v - Math.floor(v); };
    for (const k of ['position', 'normal', 'uv', 'color', 'aW']) { const a = s.attributes[k], z = a.itemSize, arr = new Float32Array(n * N * z); for (let e = 0; e < N; e++) arr.set(a.array as Float32Array, e * n * z); if (k === 'position') for (let e = 0; e < N; e++) { const q = h(e) * T, co = Math.cos(q) * 1.75, si = Math.sin(q) * 1.75; for (let i = 0; i < n; i++) { const o = (e * n + i) * 3, x = arr[o], y = arr[o + 2]; arr[o] = x * co - y * si; arr[o + 2] = x * si + y * co; } } g.setAttribute(k, new THREE.BufferAttribute(arr, z)); }
    for (let e = 0; e < N; e++) { const x = ((e % 8) - 3.5 + (h(e + 100) - 0.5) * 0.7) * SPACING * 2, z = (Math.floor(e / 8) - 3.5 + (h(e + 200) - 0.5) * 0.7) * SPACING * 2; for (let i = 0; i < n; i++) { root[(e * n + i) * 2] = x; root[(e * n + i) * 2 + 1] = z; } for (let i = 0; i < ix.length; i++) out[e * ix.length + i] = ix[i] + e * n; }
    g.setAttribute('aRoot', new THREE.BufferAttribute(root, 2)); g.setAttribute('aGrow', grow); g.setAttribute('aPull', pull); g.setIndex(new THREE.BufferAttribute(out, 1)); return g;
  }
  /** 株 i と作物 c の入るかたまり。なければ作る */
  private patch(i: number, c: number) {
    const x = Math.floor((i % MAXN) / S), z = Math.floor(i / MAXN / S), k = (z * W + x) * CROPS.length + c; let p = this.patches[k]; if (p) return p;
    const grow = new THREE.InstancedBufferAttribute(new Float32Array(S * S * 3), 3), pull = new THREE.InstancedBufferAttribute(new Float32Array(S * S * 3), 3);
    const geo = this.shapes[c].slice(0, 3).map((g) => { const n = new THREE.BufferGeometry(); for (const a in g.attributes) n.setAttribute(a, g.attributes[a]); n.setIndex(g.index); n.setAttribute('aGrow', grow); n.setAttribute('aPull', pull); return n; });
    const m = new THREE.InstancedMesh(geo[0], this.mat, S * S), at = z * S * MAXN + x * S, X = cx(at) + (S / 2 - 0.5) * SPACING, Z = cz(at) - (S / 2 - 0.5) * SPACING; m.customDepthMaterial = this.depth; m.count = 0; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, 0.6, Z), S * SPACING * 0.71 + 0.9);
    this.group.add(m); p = this.patches[k] = { m, own: new Int16Array(S * S), grow, pull, geo, x: X, z: Z, c, flat: false }; m.matrixAutoUpdate = false; this.eye.x = 1e9; return p;
  }
  /** 生えている姿の形(巨大作物で使う) */
  shape(c: number) { return this.shapes[c][0]; }
  /** 元の形(品種をつけるときに、ここから作りなおす) */ private raw: { items: THREE.BufferGeometry[]; shapes: THREE.BufferGeometry[][] } | null = null; private worn = CROPS.map(() => '');
  private get base() { return (this.raw ??= { items: this.items.map(copy), shapes: this.shapes.map((l) => l.map(copy)) }); }
  /** 畑でまいている品種の見た目に変える(null なら元の姿) */
  wear(c: number, v: Look | null) { const k = v ? `${v.h}${v.c}${v.k}` : ''; if (k === this.worn[c]) return; this.worn[c] = k; this.dress(c, v); const f = this.mats[c]; f.m.geometry.dispose(); f.m.geometry = this.carpet(c, f.grow, f.pull); }
  private dress(c: number, v: Look | null) { const id = CROPS[c].id, l = v ?? { h: -1, c: 0, k: 0 }, b = this.base; if (!v) { for (const [s, d] of [[b.items[c], this.items[c]], ...b.shapes[c].map((g, i) => [g, this.shapes[c][i]])]) for (const n of ['position', 'color']) { (d.getAttribute(n) as THREE.BufferAttribute).copyArray(s.getAttribute(n).array as Float32Array); d.getAttribute(n).needsUpdate = true; } return; } paint(b.items[c], this.items[c], id, l, ROOT[c]); b.shapes[c].forEach((g, i) => paint(g, this.shapes[c][i], id, l, 0.06)); }
  /** その見た目の1株の形。grown: 畑に生えている姿 / それ以外は、抜いた姿 */
  odd(c: number, v: Look, grown: boolean) { const k = `${c}${v.h}${v.c}${v.k}${grown ? 'g' : ''}`; let g = this.kept.get(k); if (!g) { const s = grown ? this.base.shapes[c][0] : this.base.items[c]; g = copy(s); paint(s, g, CROPS[c].id, v, grown ? 0.06 : ROOT[c]); this.kept.set(k, g); } return g; } private kept = new Map<string, THREE.BufferGeometry>();
  private at(i: number) { return this.patch(i, this.kind[i]); }
  /** 株のかたまりの中での番号 */
  private spot(p: Patch, s: number) { const w = p.own[s], x = Math.floor((p.x - cx(0)) / SPACING / S), z = Math.floor((cz(0) - p.z) / SPACING / S); return (z * S + Math.floor(w / S)) * MAXN + x * S + (w % S); }
  /** 近い所は細かい形で影も落とし、遠い所は軽い形にする */
  update(eye: THREE.Vector3) {
    if (Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) < 1.5 && ++this.flatT < 40) return; this.eye.copy(eye); this.flatT = 0; for (const f of this.mats) f.m.count = 0; const M = this.o;
    for (const p of this.patches) if (p && p.m.count) {
      const d = Math.hypot(p.x - eye.x, p.z - eye.z), g = p.geo[d > FAR2 ? 2 : d > FAR ? 1 : 0]; if (p.m.geometry !== g) p.m.geometry = g; p.m.castShadow = this.shade && d < FAR + 4;
      // 遠いかたまりは、まとめて1枚で描く。抜けた所の分だけ、すかすかにする
      p.flat = d > FAR3 && p.m.count > 6; p.m.visible = !p.flat; if (!p.flat) continue;
      const f = this.mats[p.c], k = f.m.count++, G = p.grow; let t = 0, u = 0, r = 0; for (let i = 0; i < 16; i++) { const e = (i * 13) % p.m.count; t += G.getX(e); u += G.getY(e); r += G.getZ(e); }
      f.grow.setXYZ(k, t / 16, u / 16, r / 16); f.pull.setXYZ(k, p.m.count / (S * S), 0, 0); M.position.set(p.x, 0, p.z); M.rotation.set(0, Math.floor(hash4(p.x, p.z) * 4) * (Math.PI / 2), 0); M.scale.setScalar(1); M.updateMatrix(); f.m.setMatrixAt(k, M.matrix);
    }
    for (const f of this.mats) { f.m.visible = f.m.count > 0; if (f.m.visible) f.m.instanceMatrix.needsUpdate = f.grow.needsUpdate = f.pull.needsUpdate = true; }
  }
  add(i: number, g: Game) {
    this.remove(i); const c = g.crop[i]; if (c < 0) return;
    const p = this.patch(i, c), m = p.m, s = m.count++, h = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    this.slot[i] = s; this.kind[i] = c; p.own[s] = (Math.floor(i / MAXN) % S) * S + ((i % MAXN) % S);
    this.o.position.set(cx(i) + (h(1) - 0.5) * 0.14, 0, cz(i) + (h(2) - 0.5) * 0.14); this.o.rotation.set(0, h(3) * T, 0); this.o.scale.setScalar(0.92 + h(4) * 0.26); this.o.updateMatrix();
    m.setMatrixAt(s, this.o.matrix); p.grow.setXYZ(s, g.t0[i], g.dur[i], g.rate(c, i)); p.pull.setXYZ(s, 0, 0, 0); m.visible = !p.flat; m.instanceMatrix.needsUpdate = p.grow.needsUpdate = p.pull.needsUpdate = true;
  }
  remove(i: number) {
    const s = this.slot[i]; if (s < 0) return;
    const p = this.at(i), m = p.m, l = --m.count, G = p.grow, P = p.pull;
    if (l !== s) { const j = this.spot(p, l), M = new THREE.Matrix4(); m.getMatrixAt(l, M); m.setMatrixAt(s, M); G.setXYZ(s, G.getX(l), G.getY(l), G.getZ(l)); P.setXYZ(s, P.getX(l), P.getY(l), P.getZ(l)); p.own[s] = p.own[l]; this.slot[j] = s; }
    this.slot[i] = -1; this.kind[i] = -1; m.visible = m.count > 0 && !p.flat; m.instanceMatrix.needsUpdate = G.needsUpdate = P.needsUpdate = true;
  }
  /** 育つ速さが変わった */
  regrow(i: number, g: Game) { const s = this.slot[i]; if (s < 0) return; const p = this.at(i); p.grow.setXYZ(s, g.t0[i], g.dur[i], g.rate(g.crop[i], i)); p.grow.needsUpdate = true; }
  /** lift: 持ち上がり / shake: 震え / hot: ねらっているときの明るさ */
  pull(i: number, lift: number, shake: number, hot: number) { const s = this.slot[i]; if (s < 0) return; const p = this.at(i); p.pull.setXYZ(s, lift, shake, hot); p.pull.needsUpdate = true; }
}
export const time = U.time;
