// 3D のサイコロ: 形(d4〜d20)のモデルから面を見つけ、面ごとに目(数字・ピップ)を貼る
import * as THREE from 'three';
import { firstMesh, model } from './assets';
import { STAR_FACE, type DiceDef, type Shape } from './defs';
import DIE_MODELS from './dice-models.json';

// Blender で作ったサイコロ(scripts/make_dice.py)。ゲームのサイコロ → モデル
export const DIE_MODEL: Record<string, string> = {
  normal: 'normal', steady: 'pita', gamble: 'gamble', double: 'double', triple: 'double', icosa: 'icosa', star: 'star',
};
export const DIE_MODEL_NAMES = [...new Set(Object.values(DIE_MODEL))].map((k) => 'die_' + k);
type ModelFace = { v: number | string; n: number[]; u: number[] };
const SYMBOL: Record<string, number> = { star: STAR_FACE };

const FACE_COUNT: Record<Shape, number> = { d4: 4, d6: 6, d8: 8, d12: 12, d20: 20 };
const DECAL: Record<Shape, number> = { d4: 0.36, d6: 0.66, d8: 0.4, d12: 0.36, d20: 0.27 };

interface Face { n: THREE.Vector3; u: THREE.Vector3; c: THREE.Vector3 }
const faceCache = new Map<Shape, { geo: THREE.BufferGeometry; faces: Face[] }>();

// 三角形の法線で面をまとめ、大きい順に面の数だけとる
function analyze(shape: Shape) {
  const hit = faceCache.get(shape);
  if (hit) return hit;
  const root = model(shape);
  root.updateMatrixWorld(true);
  const mesh = firstMesh(root);
  if (!mesh) throw new Error('dice model ' + shape);
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const tri = idx ? idx.count / 3 : pos.count / 3;
  const clusters: { n: THREE.Vector3; area: number; c: THREE.Vector3; verts: THREE.Vector3[] }[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (let i = 0; i < tri; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3, i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1, i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a); ac.subVectors(c, a);
    const cr = new THREE.Vector3().crossVectors(ab, ac);
    const area = cr.length() / 2;
    if (area < 1e-6) continue;
    const n = cr.normalize();
    const cen = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
    let cl = clusters.find((k) => k.n.dot(n) > 0.985);
    if (!cl) { cl = { n: n.clone(), area: 0, c: new THREE.Vector3(), verts: [] }; clusters.push(cl); }
    cl.c.addScaledVector(cen, area);
    cl.area += area;
    cl.verts.push(a.clone(), b.clone(), c.clone());
  }
  clusters.sort((p, q) => q.area - p.area);
  const N = FACE_COUNT[shape];
  const faces: Face[] = clusters.slice(0, N).map((k) => {
    const cen = k.c.multiplyScalar(1 / k.area);
    const n = k.n.clone().normalize();
    // 面の「上」: 一番遠い頂点の方向(d4・d8・d20 の三角の面は頂点が上になる)
    let far = k.verts[0], fd = -1;
    for (const v of k.verts) { const d = v.distanceToSquared(cen); if (d > fd) { fd = d; far = v; } }
    let u = far.clone().sub(cen);
    if (shape === 'd6') {
      // 四角い面は辺に平行な向きを「上」に
      const ref = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
      u = ref;
    }
    u.addScaledVector(n, -u.dot(n)).normalize();
    // 面の中心を、面の平面上へ(ベベルのぶん内側にずれるのを直す)
    return { n, u, c: cen };
  });
  // 向かい合う面どうしの目の合計をそろえたいので、面の順番を「向かい合う面が対」になるよう並べる
  const ordered: Face[] = [];
  const left = [...faces];
  while (left.length) {
    const f = left.shift()!;
    ordered.push(f);
    let oi = -1, od = 1;
    left.forEach((g, i) => { const d = g.n.dot(f.n); if (d < od) { od = d; oi = i; } });
    if (oi >= 0 && od < -0.9) ordered.push(left.splice(oi, 1)[0]);
  }
  const res = { geo, faces: ordered.length === N ? ordered : faces };
  faceCache.set(shape, res);
  return res;
}

// 目の画像
const texCache = new Map<string, THREE.CanvasTexture>();
function faceTexture(v: number, ink: number, pips: boolean): THREE.CanvasTexture {
  const key = `${v}/${ink}/${pips}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const col = '#' + ink.toString(16).padStart(6, '0');
  g.fillStyle = col;
  if (pips && v >= 1 && v <= 6) {
    const P: Record<number, [number, number][]> = {
      1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
      4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
      5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
      6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
    };
    const r = v === 1 ? 0.15 : 0.1;
    if (v === 1) g.fillStyle = '#e8343f';
    for (const [x, y] of P[v]) { g.beginPath(); g.arc(x * S, y * S, r * S, 0, Math.PI * 2); g.fill(); }
  } else {
    const txt = v === STAR_FACE ? '★' : v < 0 ? `−${-v}` : String(v);
    g.font = `900 ${txt.length >= 3 ? 56 : txt.length === 2 ? 74 : 96}px "Dela Gothic One", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(txt, S / 2, S / 2 + 6);
    if (v === 6 || v === 9) g.fillRect(S * 0.32, S * 0.86, S * 0.36, S * 0.06);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

const UP = new THREE.Vector3(0, 1, 0);
// 面 f をカメラ方向 to に向け、目の上を世界の上にそろえる回転
function faceToward(f: Face, to: THREE.Vector3, out: THREE.Quaternion) {
  const zL = f.n, yL = f.u, xL = new THREE.Vector3().crossVectors(yL, zL);
  const Z = to.clone().normalize();
  const Y = UP.clone().addScaledVector(Z, -UP.dot(Z)).normalize();
  const X = new THREE.Vector3().crossVectors(Y, Z);
  const mL = new THREE.Matrix4().makeBasis(xL, yL, zL);
  const mT = new THREE.Matrix4().makeBasis(X, Y, Z);
  out.setFromRotationMatrix(mT.multiply(mL.transpose()));
  return out;
}

export type DieState = 'spin' | 'hit' | 'show' | 'gone';
// 1つのサイコロ(頭の上で回り、たたくと目が決まる)
export class DieView {
  root = new THREE.Group();
  body: THREE.Group = new THREE.Group();
  state: DieState = 'spin';
  private faces: Face[];
  private values: number[];
  private axis = new THREE.Vector3(1, 1, 0).normalize();
  private spinRate = 9;
  private t = 0;
  private vy = 0;
  private y = 0;
  private from = new THREE.Quaternion();
  private target = new THREE.Quaternion();
  private hitT = 0;
  private scaleT = 1;
  result = 0;
  constructor(public def: DiceDef, size = 0.9) {
    const key = DIE_MODEL[def.id];
    const meta = key ? (DIE_MODELS as Record<string, { faces: ModelFace[] }>)[key] : undefined;
    const mdl = key ? model('die_' + key) : undefined;
    if (meta && mdl && mdl.children.length) {
      // 作り込んだモデル: 面の向きと目は dice-models.json から
      this.faces = meta.faces.map((f) => {
        const n = new THREE.Vector3().fromArray(f.n), u = new THREE.Vector3().fromArray(f.u);
        return { n, u, c: n.clone().multiplyScalar(0.5) };
      });
      this.values = meta.faces.map((f) => (typeof f.v === 'number' ? f.v : SYMBOL[f.v] ?? 0));
      mdl.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      this.body.add(mdl);
      // モデルは本体の一番長い所が 1。いままでの形とだいたい同じ大きさに
      const k = size * 0.8;
      this.body.scale.setScalar(k);
      this.body.userData.base = k;
      this.root.add(this.body);
      this.body.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      return;
    }
    const { geo, faces } = analyze(def.shape);
    this.faces = faces;
    // 面に目を割りふる(向かい合う面が並んでいる順番)
    this.values = def.faces.slice();
    const mat = new THREE.MeshPhysicalMaterial({
      color: def.color, roughness: 0.32, metalness: 0.0, clearcoat: 0.8, clearcoatRoughness: 0.2,
      emissive: def.color, emissiveIntensity: 0.08,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.body.add(mesh);
    const pips = def.shape === 'd6' && def.faces.every((v) => v >= 1 && v <= 6) && def.id !== 'steady';
    const s = DECAL[def.shape];
    const plane = new THREE.PlaneGeometry(s, s);
    faces.forEach((f, i) => {
      const v = this.values[i];
      const m = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({
        map: faceTexture(v, def.ink, pips), transparent: true, depthWrite: false, roughness: 0.4,
        polygonOffset: true, polygonOffsetFactor: -2,
      }));
      // 面の上に少し浮かせて貼る(向きは面の法線・上)
      const q = new THREE.Quaternion();
      const xL = new THREE.Vector3().crossVectors(f.u, f.n);
      q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xL, f.u, f.n));
      m.quaternion.copy(q);
      m.position.copy(f.c).addScaledVector(f.n, 0.012);
      this.body.add(m);
    });
    this.body.scale.setScalar(size);
    this.body.userData.base = size;
    this.root.add(this.body);
    this.body.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    this.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  }

  // たたいた: 目を決めて、その面がカメラを向くように止まる
  hit(camDir: THREE.Vector3, want?: number): number {
    let i = Math.floor(Math.random() * this.values.length);
    if (want !== undefined && this.values.includes(want)) i = this.values.indexOf(want);
    this.result = this.values[i];
    this.state = 'hit';
    this.vy = 5.2;
    this.hitT = 0;
    this.spinRate = 26;
    faceToward(this.faces[i], camDir, this.target);
    return this.result;
  }
  // 決まった目にする(セーブの再現・演出用)
  get faceCount() { return this.values.length; }

  vanish() { this.state = 'gone'; }

  update(dt: number) {
    this.t += dt;
    if (this.state === 'spin') {
      this.body.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(this.axis, this.spinRate * dt));
      // 軸もゆっくり変える
      this.axis.applyAxisAngle(UP, dt * 1.3).normalize();
      this.y = Math.sin(this.t * 3) * 0.08;
    } else if (this.state === 'hit') {
      this.hitT += dt;
      this.vy -= 22 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.hitT < 0.42) {
        this.spinRate *= Math.exp(-2.2 * dt);
        this.body.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(this.axis, this.spinRate * dt));
        this.from.copy(this.body.quaternion);
      } else {
        const k = Math.min(1, (this.hitT - 0.42) / 0.3);
        const e = 1 - Math.pow(1 - k, 3);
        this.body.quaternion.slerpQuaternions(this.from, this.target, e);
        if (k >= 1 && this.y <= 0) this.state = 'show';
      }
    } else if (this.state === 'show') {
      this.y += (0 - this.y) * Math.min(1, dt * 10);
      // ぽよん
      const w = Math.sin(this.t * 6) * 0.04;
      this.body.scale.setScalar(this.body.scale.x + (this.baseScale * (1 + w) - this.body.scale.x) * Math.min(1, dt * 8));
    } else if (this.state === 'gone') {
      this.scaleT = Math.max(0, this.scaleT - dt * 4);
      this.body.scale.setScalar(this.baseScale * this.scaleT);
      this.root.visible = this.scaleT > 0;
    }
    this.body.position.y = this.y;
  }
  private get baseScale(): number { return this.body.userData.base; }
}

// ショップや手持ちの一覧に出す小さなサイコロ(ゆっくり回るだけ)
export function diePreview(def: DiceDef) {
  const d = new DieView(def, 1);
  d.state = 'spin';
  return d;
}
