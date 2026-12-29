import * as THREE from 'three';
import { CROPS, MAXN, SPACING, type CropId } from './data';
import { Geo, U, leafMaterial, type Strip } from './foliage';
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

/** 畑に生えている姿。葉を何枚も重ねて茂らせる。far: 遠くで使う、葉をへらした形 */
function plant(id: CropId, a: Assets, lv = 0): THREE.BufferGeometry {
  const far = lv > 0, g = new Geo(), f = (n0: number, k: (i: number, az: number, odd: number) => void) => { const n = far ? Math.max(3, Math.round(n0 * (lv > 1 ? 0.22 : 0.45))) : n0; for (let i = 0; i < n; i++) k(i, i * 2.399 + 0.3, i / n); };
  const leaf = (k: keyof typeof R, o: Omit<Strip, 'rect' | 'axis'>): Strip => (far ? { ...leaf0(k, o), w: o.w * (lv > 1 ? 2.3 : 1.55), seg: lv > 1 ? 1 : 2 } : leaf0(k, o));
  const fruit = (n: string, m: THREE.Matrix4, t = [1.12, 1.0, 0.85]) => { if (!far || (lv === 1 && !['carrot', 'onion', 'potato'].includes(n)) || n === 'pumpkin') g.mesh(a.geo(n), m, t); };
  if (id === 'carrot') {
    fruit('carrot', at(0, -0.1, 0));
    f(15, (_, az, k) => g.strip(leaf('carrot', { az, len: 0.8 - k * 0.14, w: 0.42, y: 0.07, r: 0.02, t0: (4 + k * 34) * D, t1: (38 + k * 62) * D, c0: [0.75, 0.8, 0.4], c1: [2.9, 2.35, 1.2] })));
  } else if (id === 'onion') {
    fruit('onion', at(0, 0.02, 0));
    f(16, (_, az, k) => g.strip(leaf('onion', { az, len: 0.68 - k * 0.14, w: 0.075, y: 0.1, r: 0.02, t0: (3 + k * 16) * D, t1: (22 + k * 62) * D, c0: [1.6, 1.7, 1.3], c1: [2.6, 2.5, 2.1] })));
  } else if (id === 'wheat') {
    f(9, (i, az, k) => g.strip(leaf('spike', { az, len: 0.95 - (i % 3) * 0.1, w: 0.17, r: 0.05 + k * 0.06, t0: (1 + k * 8) * D, t1: (12 + k * 22) * D, c0: [0.85, 0.95, 0.55], c1: [1.35, 1.25, 1.05] })));
    f(9, (_, az, k) => g.strip(leaf('wheatLeaf', { az: az + 1, len: 0.55, w: 0.05, r: 0.05, t0: 8 * D, t1: (50 + k * 40) * D, c0: [0.8, 1.0, 0.5], c1: [1.3, 1.3, 0.8] })));
  } else if (id === 'potato') {
    fruit('potato', at(0.06, 0.0, 0.04, 1, 0, 0.6)); fruit('potato', at(-0.1, -0.02, -0.03, 0.85, 0.3, 2));
    f(17, (_, az, k) => g.strip(leaf('potato', { az, len: 0.56 - k * 0.1, w: 0.36, y: 0.04 + (1 - k) * 0.14, r: 0.02, t0: (6 + k * 42) * D, t1: (52 + k * 52) * D, c0: [0.75, 0.8, 0.55], c1: [1.5, 1.55, 1.05] })));
  } else if (id === 'tomato') {
    g.mesh(a.geo('stick'), at(0, 0, 0), [1.4, 1.4, 1.3]);
    f(18, (_, az, k) => g.strip(leaf('tomato', { az, len: 0.44 - k * 0.12, w: 0.4 - k * 0.1, y: 0.1 + k * 0.82, t0: (42 + k * 6) * D, t1: (104 - k * 30) * D, c0: [0.7, 0.78, 0.5], c1: [1.45, 1.5, 0.95] })));
    f(5, (i, az) => fruit('tomato', at(Math.sin(az) * 0.2, 0.24 + i * 0.12, Math.cos(az) * 0.2, 0.85, 0, az), [1.5, 1.2, 1.1]));
  } else if (id === 'corn') {
    g.mesh(a.geo('stick'), new THREE.Matrix4().makeScale(1.5, 1.55, 1.5), [0.95, 1.5, 0.5]);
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
  else if (id === 'wheat') n(8, (az, i) => g.strip(leaf0('spike', { az, len: 0.7, w: 0.14, y: -0.35, r: 0.015, t0: -6 * D, t1: (14 + i * 3) * D, seg: 3, c0: [1.0, 1.0, 0.7], c1: [1.35, 1.25, 1.05] })));
  else if (id === 'potato') { g.mesh(a.geo('potato'), at(0, 0, 0, 1.15), t); g.mesh(a.geo('potato'), at(0.14, -0.05, 0.08, 0.8, 0.5, 1), t); }
  else g.mesh(a.geo(id), at(0, 0, 0, id === 'tomato' ? 1.25 : 1), t);
  return g.build();
}

/** 畑を16株四方のかたまりに分けて描く。見えないかたまりは描かず、遠いものは葉をへらす */
const S = 16, W = Math.ceil(MAXN / S), FAR = 15, FAR2 = 32;
type Patch = { m: THREE.InstancedMesh; own: Int16Array; grow: THREE.InstancedBufferAttribute; pull: THREE.InstancedBufferAttribute; geo: THREE.BufferGeometry[]; x: number; z: number };
export class CropView {
  private patches: (Patch | undefined)[] = []; private slot = new Int16Array(MAXN * MAXN).fill(-1); private kind = new Int8Array(MAXN * MAXN).fill(-1); private shade = true; private mat: THREE.Material; private depth: THREE.Material; private shapes: THREE.BufferGeometry[][]; private eye = new THREE.Vector3(1e9, 0, 0);
  shadows(v: boolean) { this.shade = v; this.eye.x = 1e9; }
  readonly items: THREE.BufferGeometry[]; readonly itemMat: THREE.Material; /** 鮮度ごとの色 */ readonly itemMats: THREE.Material[]; readonly group = new THREE.Group();
  private o = new THREE.Object3D();
  constructor(a: Assets) {
    const { m, depth } = leafMaterial(a.tex.plants, { crop: true, wind: 0.11, glow: 0.2 }); this.mat = m; this.depth = depth;
    this.itemMats = [-1, 0, 1, 2].map((v) => { const q = leafMaterial(a.tex.plants, { wind: 0, glow: 0.22, tone: true }); q.tone.value = v; return q.m; }); this.itemMat = this.itemMats[1];
    this.items = CROPS.map((c) => item(c.id, a)); this.shapes = CROPS.map((c) => [0, 1, 2].map((l) => plant(c.id, a, l)));
  }
  /** 株 i と作物 c の入るかたまり。なければ作る */
  private patch(i: number, c: number) {
    const x = Math.floor((i % MAXN) / S), z = Math.floor(i / MAXN / S), k = (z * W + x) * CROPS.length + c; let p = this.patches[k]; if (p) return p;
    const grow = new THREE.InstancedBufferAttribute(new Float32Array(S * S * 3), 3), pull = new THREE.InstancedBufferAttribute(new Float32Array(S * S * 3), 3);
    const geo = this.shapes[c].map((g) => { const n = new THREE.BufferGeometry(); for (const a in g.attributes) n.setAttribute(a, g.attributes[a]); n.setIndex(g.index); n.setAttribute('aGrow', grow); n.setAttribute('aPull', pull); return n; });
    const m = new THREE.InstancedMesh(geo[0], this.mat, S * S), at = z * S * MAXN + x * S, X = cx(at) + (S / 2 - 0.5) * SPACING, Z = cz(at) - (S / 2 - 0.5) * SPACING; m.customDepthMaterial = this.depth; m.count = 0; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, 0.6, Z), S * SPACING * 0.71 + 0.9);
    this.group.add(m); p = this.patches[k] = { m, own: new Int16Array(S * S), grow, pull, geo, x: X, z: Z }; this.eye.x = 1e9; return p;
  }
  /** 生えている姿の形(巨大作物で使う) */
  shape(c: number) { return this.shapes[c][0]; }
  private at(i: number) { return this.patch(i, this.kind[i]); }
  /** 株のかたまりの中での番号 */
  private spot(p: Patch, s: number) { const w = p.own[s], x = Math.floor((p.x - cx(0)) / SPACING / S), z = Math.floor((cz(0) - p.z) / SPACING / S); return (z * S + Math.floor(w / S)) * MAXN + x * S + (w % S); }
  /** 近い所は細かい形で影も落とし、遠い所は軽い形にする */
  update(eye: THREE.Vector3) {
    if (Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) < 1.5) return; this.eye.copy(eye);
    for (const p of this.patches) if (p) { const d = Math.hypot(p.x - eye.x, p.z - eye.z), g = p.geo[d > FAR2 ? 2 : d > FAR ? 1 : 0]; if (p.m.geometry !== g) p.m.geometry = g; p.m.castShadow = this.shade && d < FAR + 4; }
  }
  add(i: number, g: Game) {
    this.remove(i); const c = g.crop[i]; if (c < 0) return;
    const p = this.patch(i, c), m = p.m, s = m.count++, h = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    this.slot[i] = s; this.kind[i] = c; p.own[s] = (Math.floor(i / MAXN) % S) * S + ((i % MAXN) % S);
    this.o.position.set(cx(i) + (h(1) - 0.5) * 0.14, 0, cz(i) + (h(2) - 0.5) * 0.14); this.o.rotation.set(0, h(3) * T, 0); this.o.scale.setScalar(0.92 + h(4) * 0.26); this.o.updateMatrix();
    m.setMatrixAt(s, this.o.matrix); p.grow.setXYZ(s, g.t0[i], g.dur[i], g.rate(c)); p.pull.setXYZ(s, 0, 0, 0); m.visible = true; m.instanceMatrix.needsUpdate = p.grow.needsUpdate = p.pull.needsUpdate = true;
  }
  remove(i: number) {
    const s = this.slot[i]; if (s < 0) return;
    const p = this.at(i), m = p.m, l = --m.count, G = p.grow, P = p.pull;
    if (l !== s) { const j = this.spot(p, l), M = new THREE.Matrix4(); m.getMatrixAt(l, M); m.setMatrixAt(s, M); G.setXYZ(s, G.getX(l), G.getY(l), G.getZ(l)); P.setXYZ(s, P.getX(l), P.getY(l), P.getZ(l)); p.own[s] = p.own[l]; this.slot[j] = s; }
    this.slot[i] = -1; this.kind[i] = -1; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = G.needsUpdate = P.needsUpdate = true;
  }
  /** lift: 持ち上がり / shake: 震え / hot: ねらっているときの明るさ */
  pull(i: number, lift: number, shake: number, hot: number) { const s = this.slot[i]; if (s < 0) return; const p = this.at(i); p.pull.setXYZ(s, lift, shake, hot); p.pull.needsUpdate = true; }
  /** 種えらびの絵。実物の形をそのまま小さく描く */
  icons(r: THREE.WebGLRenderer) {
    const Q = 144, rt = new THREE.WebGLRenderTarget(Q, Q, { samples: 4, colorSpace: THREE.SRGBColorSpace }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10), out: string[] = [];
    sc.add(new THREE.HemisphereLight(0xffffff, 0xb5a78a, 2.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(1, 3, 3); sc.add(d); cam.position.set(0, 0, 4);
    const px = new Uint8Array(Q * Q * 4), cv = document.createElement('canvas'); cv.width = cv.height = Q; const c2 = cv.getContext('2d')!; const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    for (const g of this.items) {
      const m = new THREE.Mesh(g, this.itemMat); m.rotation.set(0.35, 0.5, 0.45); m.updateMatrixWorld(); const b = new THREE.Box3().setFromObject(m, true), q = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), e = Math.max(z.x, z.y) * 0.54;
      m.position.sub(q); cam.left = cam.bottom = -e; cam.right = cam.top = e; cam.updateProjectionMatrix(); sc.add(m); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, Q, Q, px); sc.remove(m);
      const im = c2.createImageData(Q, Q); for (let y = 0; y < Q; y++) im.data.set(px.subarray((Q - 1 - y) * Q * 4, (Q - y) * Q * 4), y * Q * 4);
      for (let k = 0; k < im.data.length; k += 4) { const A = im.data[k + 3]; if (A && A < 255) for (let j = 0; j < 3; j++) im.data[k + j] = Math.min(255, im.data[k + j] * 255 / A); if (r.outputColorSpace === THREE.SRGBColorSpace) for (let j = 0; j < 3; j++) { const v = im.data[k + j] / 255; im.data[k + j] = 255 * v; } }
      c2.putImageData(im, 0, 0); out.push(cv.toDataURL());
    }
    r.setRenderTarget(null); r.toneMapping = tm; rt.dispose(); return out;
  }
}
export const time = U.time;
