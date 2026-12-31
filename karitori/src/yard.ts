import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { DIR, FRONT, MAXN, SPACING, WELL, bi, bj, bx, bz } from './data';
import { U } from './foliage';
import { cx, cz, type Bin, type Game, type Single } from './state';
import { height } from './world';

type V = THREE.Vector3;
type Drop = { p: V; v: V; t: number; /** 着いた所をぬらす */ wet: boolean; s: number };
type Spr = { k: number; x: number; z: number; o: THREE.Group; arm: THREE.Object3D; a: number; /** まわりの株を、向きの順にならべた物 */ ring: [number, number][]; at: number; sum: number; lap: number; pop: number; owe: number };
type Tub = { b: Bin; x: number; z: number; o: THREE.Group; soil: THREE.Object3D; mats: THREE.MeshLambertMaterial[]; load: THREE.Mesh[]; pop: number; lv: number; dark: number };
type Gate = { k: number; x: number; z: number; o: THREE.Group; head: THREE.Object3D; pop: number; t: number };
const DROPS = 1500, G = 13, /** 上下する箱の高さ */ HEAD = 0.74, SCALE = 1.45, LINKS = 26, RINGS = 130, SIDES = 7, RAD = 0.024;
/** 水がつながって見えるよう、飛ぶ向きへのばす */
const Y = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), q1 = new THREE.Quaternion();
/** コンポスターの口の高さ */
export const RIM = 1.02;

/** 井戸とホース・スプリンクラー・コンポスター・選別機。絵と、水の動き */
export class Yard {
  readonly group = new THREE.Group(); private a: Assets; private view: CropView; sprs: Spr[] = []; bins: Tub[] = []; gates: Gate[] = []; private ghosts = {} as Record<Single, THREE.Group>; private tint = new THREE.MeshLambertMaterial({ color: '#8dffb0', emissive: '#1f7a3c', transparent: true, opacity: 0.6, depthWrite: false });
  private drops: Drop[] = []; private im: THREE.InstancedMesh; private o = new THREE.Object3D(); private coil: THREE.Group; private rope: THREE.Mesh; private link: V[] = []; private curve: THREE.CatmullRomCurve3; private show = 0; private texT = 0; private owe = 0;
  /** 草の生えていない所か。草むらでは、ホースが草の上にのる */ bare: (x: number, z: number) => boolean = () => true;
  /** ホースが通れない所(小屋や店) [x, z, 半径] */ solid: () => [number, number, number][] = () => [];
  /** 株がぬれた。育ちが変わったら、絵も合わせる */ onWet: (i: number) => void = () => {};
  constructor(a: Assets, view: CropView) {
    this.a = a; this.view = view; const well = a.make('well'); well.position.set(WELL.x, height(WELL.x, WELL.z), WELL.z); well.rotation.y = WELL.ry; this.group.add(well);
    this.coil = a.make('hoseCoil'); this.coil.position.set(-1.02, 0.86, 0.1); this.coil.rotation.y = -Math.PI / 2; this.coil.visible = false; well.add(this.coil);
    const wm = new THREE.MeshLambertMaterial({ color: '#d8f2ff', emissive: '#5fa9cf', emissiveIntensity: 0.35, transparent: true, opacity: 0.72, depthWrite: false }); this.im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), wm, DROPS); this.im.count = 0; this.im.frustumCulled = false; this.group.add(this.im);
    // 地面をはうホース
    const g = new THREE.BufferGeometry(), n = RINGS * SIDES, ix: number[] = []; for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) { const k = i * SIDES + j, l = i * SIDES + ((j + 1) % SIDES); ix.push(k, l, k + SIDES, l, l + SIDES, k + SIDES); } for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(ix);
    this.rope = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#c9462a', side: THREE.DoubleSide })); this.rope.castShadow = true; this.rope.frustumCulled = false; this.rope.visible = false; this.group.add(this.rope); this.curve = new THREE.CatmullRomCurve3(Array.from({ length: LINKS + 3 }, () => new THREE.Vector3()));
    for (const t of ['spr', 'bin', 'sort'] as const) { const o = this.model(t).o; o.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = this.tint; m.castShadow = false; } }); o.visible = false; this.ghosts[t] = o; this.group.add(o); }
  }
  /** 1つ分の形。絵を撮るときにも使う */
  model(t: Single) {
    const { a } = this, o = new THREE.Group(); if (t === 'spr') { const b = a.make('sprBase'), arm = a.make('sprArm'), w = new THREE.Group(); arm.position.y = 0.246; w.add(b, arm); w.scale.setScalar(SCALE); w.position.y = 0.06; o.add(w); return { o, part: arm as THREE.Object3D }; }
    if (t === 'bin') { const s = a.make('binSoil'); o.add(a.make('binBox'), s); return { o, part: s as THREE.Object3D }; }
    const h = a.make('sortHead'); h.position.y = HEAD; o.add(a.make('sortBody'), h); return { o, part: h as THREE.Object3D };
  }
  /** 置いてある物に合わせて、絵を作りなおす */
  lay(g: Game) {
    const gone = <T extends { o: THREE.Object3D }>(l: T[], keep: (q: T) => boolean) => l.filter((q) => { if (keep(q)) return true; this.group.remove(q.o); return false; });
    this.sprs = gone(this.sprs, (q) => g.sprs.includes(q.k)); this.bins = gone(this.bins, (q) => g.bins.includes(q.b)); this.gates = gone(this.gates, (q) => g.sorts.includes(q.k));
    const at = (k: number, o: THREE.Object3D) => { const x = bx(bi(k)), z = bz(bj(k)); o.position.set(x, height(x, z), z); this.group.add(o); return { x, z }; };
    for (const k of g.sprs) if (!this.sprs.some((q) => q.k === k)) { const { o, part } = this.model('spr'); this.sprs.push({ k, o, arm: part, ...at(k, o), a: Math.random() * 6, ring: [], at: 0, sum: 0, lap: 0, pop: 0, owe: 0 }); }
    for (const b of g.bins) if (!this.bins.some((q) => q.b === b)) {
      const { o, part } = this.model('bin'), mats: THREE.MeshLambertMaterial[] = [], load: THREE.Mesh[] = []; part.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); mats.push(m.material as THREE.MeshLambertMaterial); } });
      for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(this.view.items[0], this.view.itemMats[3]), r = 0.24 * Math.sqrt((i + 0.4) / 9); m.position.set(Math.cos(i * 2.4) * r, 0, Math.sin(i * 2.4) * r); m.rotation.set(1.2 + ((i * 7) % 5) * 0.12, i * 2.1, 0.3); m.scale.setScalar(0.72); m.visible = false; m.castShadow = true; load.push(m); o.add(m); } this.bins.push({ b, o, soil: part, mats, load, ...at(b.k, o), pop: 0, lv: -1, dark: 1 });
    }
    for (const k of g.sorts) if (!this.gates.some((q) => q.k === k)) { const { o, part } = this.model('sort'); this.gates.push({ k, o, head: part, ...at(k, o), pop: 0, t: 0 }); }
    for (const q of this.gates) { const d = DIR[g.tiles.get(q.k) ?? 0]; q.o.rotation.y = Math.atan2(d[0], d[1]); }
    for (const q of this.sprs) { q.ring = []; g.near(q.x, q.z, g.st.sprR, (i) => { q.ring.push([(Math.atan2(cz(i) - q.z, cx(i) - q.x) + Math.PI * 2) % Math.PI, i]); }); q.ring.sort((x, y) => x[0] - y[0]); q.lap = Math.floor(q.sum / Math.PI); q.at = Math.max(0, q.ring.findIndex((e) => e[0] + q.lap * Math.PI > q.sum)); }
    this.coil.visible = g.st.hose > 0;
  }
  /** 置く前のすけた見本 */
  aim(t: Single | null, k = 0, ok = true, d = 0) {
    for (const n of ['spr', 'bin', 'sort'] as const) this.ghosts[n].visible = n === t; if (!t) return; const o = this.ghosts[t]; o.position.set(bx(bi(k)), 0.01, bz(bj(k))); if (t === 'sort') o.rotation.y = Math.atan2(DIR[d][0], DIR[d][1]); this.tint.color.set(ok ? '#8dffb0' : '#ff6a5a'); this.tint.emissive.set(ok ? '#1f7a3c' : '#8a1a10');
  }
  thump(k: number) { for (const q of [...this.sprs, ...this.gates]) if (q.k === k) q.pop = 1; for (const q of this.bins) if (q.b.k === k) q.pop = 1; }
  pops(dt: number) { for (const q of [...this.sprs, ...this.bins, ...this.gates]) { q.pop = Math.max(0, q.pop - dt * 4); q.o.scale.setScalar(1 + Math.sin(q.pop * Math.PI) * 0.16); } }
  /** 作物が入った */
  feed(i: number, c: number, n: number) { const q = this.bins[i]; if (!q) return; q.b.raw += n; q.pop = Math.max(q.pop, 0.55); const m = q.load[Math.floor(Math.random() * q.load.length)]; m.geometry = this.view.items[c]; }
  /** 箱が下りて、印を押す */
  stamp(k: number) { const q = this.gates.find((e) => e.k === k); if (q && q.t < 0.35) q.t = 1; }
  /** 見ているコンポスター */
  look(eye: V, f: V, max: number) { let best = max, r = -1; this.bins.forEach((q, i) => { v1.set(q.x, 0.75, q.z).sub(eye); const a = v1.dot(f); if (a > 0.2 && a < best && v1.addScaledVector(f, -a).length() < 0.62) { best = a; r = i; } }); return r; }
  /** 体や物が入れない所 [x, z, 半径] */
  posts(): [number, number, number][] { return [...this.bins.map((q): [number, number, number] => [q.x, q.z, 0.72]), ...this.sprs.map((q): [number, number, number] => [q.x, q.z, 0.5]), ...this.gates.map((q): [number, number, number] => [q.x, q.z, 0.75])]; }
  /** 水を1つぶ飛ばす */
  private spray(p: V, x: number, y: number, z: number, wet: boolean, s: number) { if (this.drops.length < DROPS) this.drops.push({ p: p.clone(), v: new THREE.Vector3(x, y, z), t: 0, wet, s }); }
  /** ホースから水を出す */
  jet(dt: number, g: Game, tip: V, f: V, vx: number, vz: number) {
    this.owe += dt * 230; const st = g.st, j = () => (Math.random() + Math.random() - 1) * (0.06 + Math.max(0, st.hoseW - 0.42) * 1.1); while (this.owe >= 1) { this.owe--; const s = st.hoseV * (0.94 + Math.random() * 0.1); v1.copy(tip).addScaledVector(f, Math.random() * s * dt); this.spray(v1, f.x * s + j() + vx, f.y * s + j() * 0.6 + 0.6, f.z * s + j() + vz, Math.random() < 0.14, 0.0075 + Math.random() * 0.0055); }
  }
  /** じょうろから水をこぼす。口から、広がって落ちる */
  pour(dt: number, tip: V, f: V, vx: number, vz: number) {
    this.owe += dt * 190; const n = Math.hypot(f.x, f.z) || 1, X = f.x / n, Z = f.z / n; while (this.owe >= 1) { this.owe--; const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()), side = Math.cos(a) * r, up = Math.sin(a) * r, s = 1.7 + up * 0.55; v1.copy(tip); v1.x += -Z * side * 0.05; v1.z += X * side * 0.05; v1.y += up * 0.05; this.spray(v1, X * s - Z * side * 0.75 + vx, 0.35 + up * 0.5, Z * s + X * side * 0.75 + vz, Math.random() < 0.16, 0.0095 + Math.random() * 0.007); }
  }
  /** 井戸に手がとどくか */
  atWell(eye: V, f: V) { const x = WELL.x - eye.x, z = WELL.z - eye.z, d = Math.hypot(x, z); return d < 3 && (x * f.x + z * f.z) / (d * (Math.hypot(f.x, f.z) || 1)) > 0.6; }
  /** run: 機械が動く時間か / hold: ホースを持っているときの、口の根もと(なければ null) */
  update(dt: number, g: Game, eye: V, run: boolean, hold: V | null, you: V, yaw: number) {
    this.pops(dt); const o = this.o;
    for (const q of this.sprs) {
      if (!run) continue; const w = 1.7, R = g.st.sprR; q.a = q.sum + w * dt; q.arm.rotation.y = -q.a; const far = Math.hypot(q.x - eye.x, q.z - eye.z);
      // 向いている2方向の株をぬらす。at は次にぬらす株、lap は半回転した回数
      q.sum += w * dt; for (let n = q.ring.length; n--; ) { const e = q.ring[q.at]; if (e[0] + q.lap * Math.PI > q.sum) break; if (g.water(e[1])) this.onWet(e[1]); if (++q.at >= q.ring.length) { q.at = 0; q.lap++; } }
      if (far > 34) continue; q.owe += dt * (far > 16 ? 34 : 80) * Math.min(2, R / 2.4); while (q.owe >= 1) { q.owe--; const s = Math.random() < 0.5 ? 0 : Math.PI, a = q.a + s + (Math.random() - 0.5) * 0.12, d = R * (0.25 + 0.75 * Math.sqrt(Math.random())), T = 0.42 + d * 0.075, X = Math.cos(a), Z = Math.sin(a); v1.set(q.x + X * 0.24, 0.52, q.z + Z * 0.24); this.spray(v1, (X * d) / T, (0.5 * G * T * T - 0.5) / T, (Z * d) / T, false, 0.013 + Math.random() * 0.01); }
    }
    for (const q of this.bins) {
      const { raw, done } = q.b, all = raw + done, lv = Math.min(1, Math.sqrt(all / 90)), dark = all ? done / all : 1; q.lv += (lv - q.lv) * (q.lv < 0 ? 1 : Math.min(1, dt * 5)); q.dark += (dark - q.dark) * Math.min(1, dt * 3); q.soil.scale.set(1, 0.2 + q.lv * 0.86, 1); for (const m of q.mats) m.color.setRGB(1.7 - 1.05 * q.dark, 1.45 - 0.95 * q.dark, 1.15 - 0.72 * q.dark);
      const n = raw < 0.5 ? 0 : Math.min(q.load.length, Math.ceil(Math.sqrt(raw) * 1.4)), y = (0.2 + q.lv * 0.86) * 0.86 + 0.03; q.load.forEach((m, i) => { m.visible = i < n; m.position.y = y + (i % 3) * 0.035; });
    }
    for (const q of this.gates) { q.t = Math.max(0, q.t - dt * 4.5); q.head.position.y = HEAD - Math.sin(Math.min(1, q.t) * Math.PI) * 0.27; }
    // 水のつぶ
    let k = 0; const D = this.drops; for (let i = D.length - 1; i >= 0; i--) {
      const d = D[i]; d.t += dt; d.v.y -= G * dt; d.p.addScaledVector(d.v, dt); const gy = height(d.p.x, d.p.z) + 0.02;
      if (d.p.y < gy || d.t > 3) { if (d.wet) g.near(d.p.x, d.p.z, g.st.hoseW, (c) => { if (g.water(c)) this.onWet(c); }); if (d.s > 0.0065 && Math.random() < 0.4 && d.t < 3) { d.p.y = gy + 0.01; d.v.set((Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 1.1, (Math.random() - 0.5) * 1.6); d.s = 0.006; d.wet = false; d.t = 0; } else { D[i] = D[D.length - 1]; D.pop(); } continue; }
      const l = d.v.length(); o.position.copy(d.p); o.quaternion.copy(q1.setFromUnitVectors(Y, v1.copy(d.v).divideScalar(l || 1))); const w = d.s * Math.min(1, 0.4 + d.t * 2.2); o.scale.set(w, w * (1 + l * 0.8), w); o.updateMatrix(); this.im.setMatrixAt(k++, o.matrix);
    } this.im.count = k; if (k) this.im.instanceMatrix.needsUpdate = true;
    this.trail(dt, hold, you, yaw); this.soak(dt, g);
  }
  /** 井戸から手もとまで、地面にのびるホース */
  private trail(dt: number, hold: V | null, you: V, yaw: number) {
    const L = this.link; this.show += ((hold ? 1 : 0) - this.show) * Math.min(1, dt * 12); this.coil.scale.setScalar(1 - this.show * 0.25); const on = !!hold && this.show > 0.05; this.rope.visible = on; if (!on || !hold) { L.length = 0; return; }
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), c = Math.cos(WELL.ry), s = Math.sin(WELL.ry), wx = WELL.x - 1.02 * c, wz = WELL.z + 1.02 * s, ex = you.x - fx * 0.35 - fz * 0.35, ez = you.z - fz * 0.35 + fx * 0.35;
    if (!L.length) for (let i = 0; i < LINKS; i++) { const k = i / (LINKS - 1); L.push(new THREE.Vector3(wx + (ex - wx) * k + Math.sin(k * 9) * 0.5 * (1 - k) * k * 3, 0, wz + (ez - wz) * k + Math.cos(k * 7) * 0.5 * (1 - k) * k * 3)); }
    const far = Math.hypot(ex - wx, ez - wz), seg = Math.max(3.5, far * 1.04) / (LINKS - 1); const wall = this.solid().filter(([x, z]) => Math.hypot(x - WELL.x, z - WELL.z) > 0.5); for (let n = 0; n < 8; n++) { L[0].set(wx, 0, wz); L[LINKS - 1].set(ex, 0, ez); for (let i = 1; i < LINKS; i++) { const a = L[i - 1], b = L[i], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3, m = Math.max(0, d - seg) / d / 2, u = i === 1 ? 0 : m, w = i === LINKS - 1 ? 0 : i === 1 ? m * 2 : m; a.x += dx * u; a.z += dz * u; b.x -= dx * w; b.z -= dz * w; } for (let i = 2; i < LINKS - 1; i++) for (const [x, z, r] of wall) { const b = L[i], dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 1e-3; if (d < r + 0.12) { b.x = x + (dx / d) * (r + 0.12); b.z = z + (dz / d) * (r + 0.12); } } }
    const P = this.curve.points; P[0].set(wx, 0.95, wz); for (let i = 0; i < LINKS; i++) P[i + 1].set(L[i].x, height(L[i].x, L[i].z) + RAD + (this.bare(L[i].x, L[i].z) ? 0 : 0.15), L[i].z); P[LINKS].y += 0.12; P[LINKS + 1].set(hold.x + (ex - hold.x) * 0.35 - fx * 0.12, hold.y - 0.42, hold.z + (ez - hold.z) * 0.35 - fz * 0.12); P[LINKS + 2].copy(hold);
    const pa = this.rope.geometry.getAttribute('position') as THREE.BufferAttribute, na = this.rope.geometry.getAttribute('normal') as THREE.BufferAttribute, p = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < RINGS; i++) { const k = i / (RINGS - 1); this.curve.getPoint(k, p); this.curve.getTangent(k, d); a.set(0, 1, 0).cross(d); if (a.lengthSq() < 0.001) a.set(1, 0, 0); a.normalize(); b.crossVectors(d, a); for (let e = 0; e < SIDES; e++) { const t = (e / SIDES) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), n = i * SIDES + e, X = a.x * x + b.x * y, Yy = a.y * x + b.y * y, Z = a.z * x + b.z * y; pa.setXYZ(n, p.x + X * RAD, p.y + Yy * RAD, p.z + Z * RAD); na.setXYZ(n, X, Yy, Z); } } pa.needsUpdate = na.needsUpdate = true;
  }
  /** 土の色の地図(ぬれぐあいと、堆肥)を書きなおす */
  private row = 0;
  soak(dt: number, g: Game, now = false) {
    if ((this.texT -= dt) > 0 && !now) return; this.texT = 0.12; const D = U.dirt.value.image.data as Uint8Array, top = g.st.richN; let ch = false;
    // 広い畑では、人のまわりだけ毎回見て、ほかは帯に分けて順番に見る
    const n = g.st.n, x0 = (MAXN - n) / 2, big = n > 150 && !now, rows = big ? Math.ceil(24000 / n) : n; if (this.row >= n) this.row = 0; const put = (i: number) => { const w = Math.max(g.moist(i) ? 0.72 : 0, Math.min(1, (g.wet[i] - g.now) / 9)) * 255, r = g.rich[i] ? 110 + (145 * g.rich[i]) / top : 0, o = i * 2; let a = D[o]; a = w > a ? Math.min(w, a + 95) : w; if (Math.abs(a - D[o]) > 1 || D[o + 1] !== Math.round(r)) { D[o] = a; D[o + 1] = Math.round(r); ch = true; } };
    const r0 = big ? this.row : 0, r1 = Math.min(n, r0 + rows); this.row = r1; for (let z = r0; z < r1; z++) for (let x = x0; x < x0 + n; x++) put(z * MAXN + x);
    if (big) { const px = Math.round(U.you.value.x / SPACING + (MAXN - 1) / 2), pz = Math.round((FRONT - U.you.value.z) / SPACING); for (let z = Math.max(0, pz - 22); z < Math.min(n, pz + 22); z++) if (z < r0 || z >= r1) for (let x = Math.max(x0, px - 22); x < Math.min(x0 + n, px + 22); x++) put(z * MAXN + x); }
    if (ch) U.dirt.value.needsUpdate = true;
  }
  /** 朝になった。土は乾いている */
  dry() { (U.dirt.value.image.data as Uint8Array).fill(0); U.dirt.value.needsUpdate = true; this.drops = []; this.texT = 0; }
}
