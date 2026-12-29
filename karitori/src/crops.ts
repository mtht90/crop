import * as THREE from 'three';
import { CROPS, MAXN, type CropId } from './data';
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
const leaf = (k: keyof typeof R, o: Omit<Strip, 'rect' | 'axis'>): Strip => ({ ...o, rect: [...R[k].rect] as Strip['rect'], axis: R[k].axis });
const at = (x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));

/** 畑に生えている姿。葉を何枚も重ねて茂らせる */
function plant(id: CropId, a: Assets): THREE.BufferGeometry {
  const g = new Geo(), f = (n: number, k: (i: number, az: number, odd: number) => void) => { for (let i = 0; i < n; i++) k(i, i * 2.399 + 0.3, i / n); };
  const fruit = (n: string, m: THREE.Matrix4, t = [1.12, 1.0, 0.85]) => g.mesh(a.geo(n), m, t);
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
  if (id === 'carrot') { g.mesh(a.geo('carrot'), at(0, -0.08, 0), t); n(7, (az, i) => g.strip(leaf('carrot', { az, len: 0.42, w: 0.24, y: 0.1, t0: 5 * D, t1: (18 + i * 7) * D, seg: 3, c0: [0.8, 0.9, 0.6], c1: [1.9, 1.85, 1.1] }))); }
  else if (id === 'onion') { g.mesh(a.geo('onion'), at(0, -0.05, 0), t); n(8, (az, i) => g.strip(leaf('onion', { az, len: 0.42, w: 0.06, y: 0.05, t0: 4 * D, t1: (20 + i * 5) * D, seg: 3, c0: [1.6, 1.7, 1.3], c1: [2.6, 2.5, 2.1] }))); }
  else if (id === 'wheat') n(8, (az, i) => g.strip(leaf('spike', { az, len: 0.7, w: 0.14, y: -0.35, r: 0.015, t0: -6 * D, t1: (14 + i * 3) * D, seg: 3, c0: [1.0, 1.0, 0.7], c1: [1.35, 1.25, 1.05] })));
  else if (id === 'potato') { g.mesh(a.geo('potato'), at(0, 0, 0, 1.15), t); g.mesh(a.geo('potato'), at(0.14, -0.05, 0.08, 0.8, 0.5, 1), t); }
  else g.mesh(a.geo(id), at(0, 0, 0, id === 'tomato' ? 1.25 : 1), t);
  return g.build();
}

export class CropView {
  private meshes: THREE.InstancedMesh[] = []; private slot = new Int32Array(MAXN * MAXN).fill(-1); private kind = new Int8Array(MAXN * MAXN).fill(-1); private own: Int32Array[] = [];
  shadows(v: boolean) { for (const m of this.meshes) m.castShadow = v; }
  readonly items: THREE.BufferGeometry[]; readonly itemMat: THREE.Material; readonly group = new THREE.Group();
  private o = new THREE.Object3D();
  constructor(a: Assets) {
    const { m, depth } = leafMaterial(a.tex.plants, { crop: true, wind: 0.11, glow: 0.2 });
    this.itemMat = leafMaterial(a.tex.plants, { wind: 0, glow: 0.22 }).m;
    this.items = CROPS.map((c) => item(c.id, a));
    const N = MAXN * MAXN;
    for (const c of CROPS) {
      const g = plant(c.id, a);
      g.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2)); g.setAttribute('aPull', new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3));
      const im = new THREE.InstancedMesh(g, m, N); im.customDepthMaterial = depth; im.count = 0; im.frustumCulled = false; im.castShadow = im.receiveShadow = true;
      this.meshes.push(im); this.own.push(new Int32Array(N)); this.group.add(im);
    }
  }
  private touch(m: THREE.InstancedMesh, pull = false) { if (!pull) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aGrow.needsUpdate = true; } m.geometry.attributes.aPull.needsUpdate = true; }
  add(i: number, g: Game) {
    this.remove(i); const c = g.crop[i]; if (c < 0) return;
    const m = this.meshes[c], s = m.count++, h = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    this.slot[i] = s; this.kind[i] = c; this.own[c][s] = i;
    this.o.position.set(cx(i) + (h(1) - 0.5) * 0.14, 0, cz(i) + (h(2) - 0.5) * 0.14); this.o.rotation.set(0, h(3) * T, 0); this.o.scale.setScalar(0.92 + h(4) * 0.26); this.o.updateMatrix();
    m.setMatrixAt(s, this.o.matrix); (m.geometry.attributes.aGrow as THREE.BufferAttribute).setXY(s, g.t0[i], g.dur[i]); (m.geometry.attributes.aPull as THREE.BufferAttribute).setXYZ(s, 0, 0, 0); this.touch(m);
  }
  remove(i: number) {
    const s = this.slot[i]; if (s < 0) return;
    const c = this.kind[i], m = this.meshes[c], l = --m.count, G = m.geometry.attributes.aGrow as THREE.BufferAttribute, P = m.geometry.attributes.aPull as THREE.BufferAttribute;
    if (l !== s) { const j = this.own[c][l], M = new THREE.Matrix4(); m.getMatrixAt(l, M); m.setMatrixAt(s, M); G.setXY(s, G.getX(l), G.getY(l)); P.setXYZ(s, P.getX(l), P.getY(l), P.getZ(l)); this.own[c][s] = j; this.slot[j] = s; }
    this.slot[i] = -1; this.kind[i] = -1; this.touch(m);
  }
  /** lift: 持ち上がり / shake: 震え / hot: ねらっているときの明るさ */
  pull(i: number, lift: number, shake: number, hot: number) { const s = this.slot[i]; if (s < 0) return; const m = this.meshes[this.kind[i]]; (m.geometry.attributes.aPull as THREE.BufferAttribute).setXYZ(s, lift, shake, hot); this.touch(m, true); }
  /** 種えらびの絵。実物の形をそのまま小さく描く */
  icons(r: THREE.WebGLRenderer) {
    const S = 144, rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, colorSpace: THREE.SRGBColorSpace }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10), out: string[] = [];
    sc.add(new THREE.HemisphereLight(0xffffff, 0xb5a78a, 2.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(1, 3, 3); sc.add(d); cam.position.set(0, 0, 4);
    const px = new Uint8Array(S * S * 4), cv = document.createElement('canvas'); cv.width = cv.height = S; const c2 = cv.getContext('2d')!; const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    for (const g of this.items) {
      const m = new THREE.Mesh(g, this.itemMat); m.rotation.set(0.35, 0.5, 0.45); m.updateMatrixWorld(); const b = new THREE.Box3().setFromObject(m, true), q = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), e = Math.max(z.x, z.y) * 0.54;
      m.position.sub(q); cam.left = cam.bottom = -e; cam.right = cam.top = e; cam.updateProjectionMatrix(); sc.add(m); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, S, S, px); sc.remove(m);
      const im = c2.createImageData(S, S); for (let y = 0; y < S; y++) im.data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
      for (let k = 0; k < im.data.length; k += 4) { const A = im.data[k + 3]; if (A && A < 255) for (let j = 0; j < 3; j++) im.data[k + j] = Math.min(255, im.data[k + j] * 255 / A); if (r.outputColorSpace === THREE.SRGBColorSpace) for (let j = 0; j < 3; j++) { const v = im.data[k + j] / 255; im.data[k + j] = 255 * v; } }
      c2.putImageData(im, 0, 0); out.push(cv.toDataURL());
    }
    r.setRenderTarget(null); r.toneMapping = tm; rt.dispose(); return out;
  }
}
export const time = U.time;
