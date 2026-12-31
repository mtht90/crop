import * as THREE from 'three';
import { CELL, CROPS, PIT, aged, bkey, bz, edge, goldIn, goldOut, mood, pack, stageOf, toneOf, type Load, type Stats } from './data';
import type { Assets } from './assets';
import { DEEP, TOP, type Belts, type Line } from './belts';
import type { CropView } from './crops';
import type { Cage } from './robots';
import { G, type Phys, type Physics, type Shape } from './physics';
import { height } from './world';

/** 0 落ちている・飛んでいる / 1 掃除機へ飛んでくる / 3 コンベアの上 / 5 つかんでいる / 6 木箱へ飛びこむ */
type Mode = 0 | 1 | 3 | 5 | 6;
/** 品種ごとの、もち(1 がふつう) */
export const HARDY = CROPS.map(() => 1);
export type Item = Phys & { /** 品評会に出せる重さ */ gr?: number; c: number; n: number; /** 抜いてからの秒(作物と強化で、進む速さが変わる) */ a: number; mode: Mode; t: number; rest: boolean; line: number; rail: boolean; box: Crate | Cage | null; /** 選別機を通ったか(まとめた物は、その割合) / 最後に通った選別機 */ s: number; sk: number; /** このうち、金の作物の数 */ au: number };
/** 作物を入れられるコンポスター / コンベアにかぶさっている選別機(k: ます目、(dx, dz): 流れる向き) */
export type Tub = { x: number; z: number }; export type Gate = { k: number; x: number; z: number; dx: number; dz: number };
type Crate = Phys & { o: THREE.Group; load: THREE.Mesh[]; bag: number[]; age: number[]; coming: number; state: 'rest' | 'held' | 'fly' | 'belt' | 'wait' | 'back'; t: number; line: number; rail: boolean; yaw: number; from: THREE.Vector3; seen: string; /** 抜いた巨大作物なら、その種類 */ big?: number; s: number; sk: number; /** 穴からではなく、置いた所から飛んで帰る */ hop?: boolean };
type Bit = { p: THREE.Vector3; v: THREE.Vector3; r: number; s: number; t: number; life: number; k: number };
export type Hooks = {
  /** 掃除機に入った数を返す。n が 0 なら、空きがあるかだけ(なければ -1) */ take(c: number, n: number, a?: number, au?: number): number;
  /** 穴に入った。rail: コンベアで届いた */ pit(c: number, n: number, rail: boolean, a: number, s: number, au: number): void; crate(l: Load, full: boolean, rail: boolean, s: number): void; /** コンポスター i に入った / 選別機を通った(bad: 傷んでいて、はじいた) */ bin(i: number, c: number, n: number): void; gate(k: number, bad: boolean): void; /** 木箱に1つ入った */ boxed(): void; land(crate: boolean): void; /** 巨大作物が入った */ giant(c: number, rail: boolean): void;
};
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 木箱を朝に置いておく場所 */
const HOME = [[-0.6, -0.9], [-2.2, -0.9], [1, -0.9], [-3.8, -0.9], [2.6, -0.9], [-5.4, -0.9]];
/** 抜いた巨大作物の大きさ(ふつうの何倍か) */
const BIG = [3.8, 3.8, 3.2, 3.8, 3.8, 3.8, 2.3];
/** 持っている木箱が、すくいとる広さ(箱の大きさくらい) */
const SCOOP = 0.55;
const CAP = 2600, BITS = 700, /** 同時に物理演算で動かす数と、きょり。こえた分は、かんたんな動きで落とす */ AWAKE = 420, /** 穴の口で、ここより下は落ちるだけ */ SINK = 0.75, NEAR = 26;
// 地面に落ち着いたときの高さ
const LIE = [0.1, 0.07, 0.11, 0.1, 0.1, 0.08, 0.19];
/** まわりに k 個の点をならべた輪 [高さ, 半径] を重ねた形 */
const hull = (k: number, ...l: [number, number][]): Shape => ({ kind: 'hull', pts: l.flatMap(([y, r]) => Array.from({ length: k }, (_, i): [number, number, number] => [Math.cos((i / k) * 6.283) * r, y, Math.sin((i / k) * 6.283) * r])) });
/** ぶつかるときの形。葉は、少し細く見る */
const SHAPE: Shape[] = [hull(7, [-0.29, 0.015], [-0.03, 0.07], [0.1, 0.07], [0.44, 0.1]), hull(7, [-0.35, 0.05], [0.05, 0.075], [0.33, 0.1]), hull(8, [-0.17, 0.05], [-0.06, 0.13], [0.04, 0.09], [0.4, 0.08]), hull(7, [-0.1, 0.1], [0, 0.16], [0.09, 0.09]), { kind: 'ball', r: 0.125 }, hull(6, [-0.2, 0.035], [-0.05, 0.06], [0.08, 0.06], [0.2, 0.025]), hull(10, [-0.19, 0.2], [-0.02, 0.3], [0.17, 0.2])];
/** つまむ所の高さ(葉のつけね) / ころがりにくさ */
const GRIP = [0.34, 0.2, 0.28, 0.1, 0.09, 0.17, 0.2], SPIN = [1.6, 2, 1.6, 2, 2.4, 1.6, 2.2];
/** 長い作物は横に寝かせる。丸い物は、そのままの向き */
const LONGISH = [true, true, true, false, false, true, false], UP = new THREE.Vector3(0, 1, 0), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();
/** 頭の向きを変えずに、平らな所へ寝かせる */
function settle(q: Phys & { c: number }, e: number) { t1.set(0, 1, 0).applyQuaternion(q.q); if (LONGISH[q.c]) { t2.set(t1.x, 0, t1.z); if (t2.lengthSq() < 1e-4) t2.set(Math.random() - 0.5, 0, Math.random() - 0.5); } else if (q.c === 6) t2.copy(UP); else return; tq.setFromUnitVectors(t1, t2.normalize()); q.q.premultiply(t3.identity().slerp(tq, Math.min(1, e))); }
const q0 = new THREE.Vector3(), rj = (k: number) => (Math.random() - 0.5) * k;
const sq = {} as Phys & { c: number }, t3 = new THREE.Quaternion(), scaled = (s: Shape, k: number): Shape => (s.kind === 'hull' ? { kind: 'hull', pts: s.pts.map(([x, y, z]) => [x * k, y * k, z * k]) } : s.kind === 'ball' ? { kind: 'ball', r: s.r * k } : s);
/** 物理演算が使えないときの、回り方 */
const turn = (q: Phys, dt: number) => q.q.premultiply(t3.setFromEuler(te.set(q.w.x * dt, q.w.y * dt, q.w.z * dt)));
/** from から to へ、T 秒で届く投げ方 */
export const toss = (f: THREE.Vector3, x: number, y: number, z: number, T: number) => new THREE.Vector3((x - f.x) / T, (y - f.y + 0.5 * G * T * T) / T, (z - f.z) / T);
/** 作物の山を、箱の中に見せる */
export function pile(v: CropView, n = 15) {
  const l: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(v.items[0], v.itemMat); m.visible = false; m.position.set(((i % 5) - 2) * 0.155, 0.27 + Math.floor(i / 5) * 0.075 + (i % 2) * 0.03, (((i * 7) % 3) - 1) * 0.17); m.rotation.set(1.35 + ((i * 13) % 7) * 0.05, ((i * 29) % 11) * 0.5, ((i * 5) % 5) * 0.12 - 0.2); l.push(m); } return l;
}
/** 入れ物の中身が、dt 秒ぶん傷む */
export function spoil(l: Load, dt: number, st: Stats) { for (let c = 0; c < l.bag.length; c++) if (l.bag[c]) l.age[c] += (dt * CROPS[c].rot) / (st.keep * st.keepB * HARDY[c]); }
export function fill(l: THREE.Mesh[], v: CropView, { bag, age }: Load, cap: number) {
  const tot = bag.reduce((a, b) => a + b, 0), n = tot === 0 ? 0 : Math.max(1, Math.min(l.length, Math.ceil((tot / cap) * l.length))), pick: number[] = [];
  bag.forEach((b, c) => { if (b) for (let i = 0; i < Math.max(1, Math.round((b / tot) * n)); i++) pick.push(c); });
  const au = goldIn(bag).flatMap((k, c) => (k ? [c, ...(k > 3 ? [c] : [])] : []));
  l.forEach((m, i) => { m.visible = i < n; if (i >= n) return; const g = au[n - 1 - i]; if (g !== undefined) { m.geometry = v.items[g]; m.material = v.itemMats[4]; m.scale.setScalar(g === 6 ? 0.55 : 0.8); return; } const c = pick[(i * 4 + (i % 3)) % pick.length]; m.geometry = v.items[c]; m.material = v.itemMats[stageOf(age[c])]; m.scale.setScalar(c === 6 ? 0.55 : 0.8); });
}

/** 線のまんなかへ寄せる。lim: まんなかからの、ゆるす幅 */
function center(p: THREE.Vector3, l: Line, lim: number, s: number) { const side = l.dx ? p.z - l.z : p.x - l.x, over = Math.abs(side) - lim; if (over > 0) { const m = Math.sign(side) * Math.min(over, s); if (l.dx) p.z -= m; else p.x -= m; } }
/** 抜けて落ちた作物、木箱、コンベアの上の荷物と、土・葉・コインのかけら */
export class Items {
  tubs: Tub[] = []; gates = new Map<number, Gate>(); /** コンベアを置くあいだは、傷まない */ still = false; list: Item[] = []; crates: Crate[] = []; bigs: Crate[] = []; /** ルンバのかご */ cages: Cage[] = []; /** ねらっている物(少し大きく見せる) */ hot: Item | Crate | null = null;
  private im: THREE.InstancedMesh[]; private bits: Bit[] = []; private bm: THREE.InstancedMesh[]; private o = new THREE.Object3D(); readonly group = new THREE.Group(); private a: Assets; private view: CropView; private you = new THREE.Vector3(); private onBelt = 0; private lastOn = new Map<number, Item>(); private held: Item[] = []; private carry: Crate | null = null; private at = new THREE.Vector3(); private cap = 10; /** 物理演算。読みこめなければ null */ phys: Physics | null = null;
  constructor(a: Assets, view: CropView) {
    this.a = a; this.view = view;
    this.im = CROPS.map((_, i) => { const s = view.items[i], e = new THREE.BufferGeometry(); for (const k in s.attributes) e.setAttribute(k, s.attributes[k]); e.setIndex(s.index); e.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1)); const m = new THREE.InstancedMesh(e, view.itemMat, CAP); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); return m; });
    const clod = new THREE.MeshLambertMaterial({ color: '#6b3a1c' }), coin = a.part('coin')[0];
    this.bm = [new THREE.InstancedMesh(a.geo('rock5'), clod, BITS), new THREE.InstancedMesh(coin.geometry, coin.material, BITS), /* 花粉 */ new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshBasicMaterial({ color: '#ffd84a' }), BITS)];
    for (const m of this.bm) { m.count = 0; m.castShadow = true; m.frustumCulled = false; this.group.add(m); }
  }
  /** aimed: 穴やコンベアへ向かっている。着くまで集めない */
  spawn(c: number, x: number, y: number, z: number, v: THREE.Vector3, mode: Mode = 0, n = 1, aimed = false, a0 = 0, au = 0) {
    if (this.list.length >= CAP) { const q = this.list.find((k) => (k.mode === 0 || k.mode === 3) && k.c === c); if (q) { q.a = (q.a * q.n + a0 * n) / (q.n + n); q.n += n; q.au += au; return q; } }
    const R = () => (Math.random() - 0.5) * 2, a = Math.random() * 6.283, tip = Math.random() * 0.7;
    const q: Item = { c, n, a: a0, mode, t: 0, p: new THREE.Vector3(x, y, z), v: v.clone(), q: new THREE.Quaternion().setFromEuler(te.set(Math.cos(a) * tip, R() * 3.14, Math.sin(a) * tip)), w: new THREE.Vector3(R() * 6, R() * 3, R() * 6), rest: false, aimed, line: -1, rail: false, box: null, s: 0, sk: -1, au }; this.list.push(q); return q;
  }
  /** 木箱を持っている数だけ用意する。朝は畑の前にそろえる */
  setCrates(n: number, bags: number[][] = [], tidy = false) {
    while (this.crates.length > n) { const k = this.crates.pop()!; this.phys?.drop(k); this.group.remove(k.o); } // 農場を売ったとき
    while (this.crates.length < n) { const i = this.crates.length, o = this.a.make('box'), load = pile(this.view), [x, z] = HOME[i % HOME.length]; o.add(...load); for (const m of load) m.castShadow = false; o.scale.setScalar(0.72); this.group.add(o); this.crates.push({ o, load, big: undefined, s: 0, sk: -1, p: new THREE.Vector3(x, 0, z), v: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(UP, 0.25 - i * 0.6), w: new THREE.Vector3(), aimed: false, bag: bags[i] ?? CROPS.map(() => 0), age: aged(), coming: 0, state: 'rest', t: 0, line: -1, rail: false, yaw: 0.25 - i * 0.6, from: new THREE.Vector3(x, 0, z), seen: '' }); }
    if (tidy) this.crates.forEach((k, i) => { const [x, z] = HOME[i % HOME.length]; if (k.state !== 'rest' || Math.hypot(k.p.x, k.p.z) > 0) { this.phys?.drop(k); k.p.set(x, 0, z); k.v.set(0, 0, 0); k.w.set(0, 0, 0); k.yaw = 0.25 - i * 0.6; k.q.setFromAxisAngle(UP, k.yaw); k.from.copy(k.p); k.state = 'rest'; k.rail = false; } });
  }
  /** 巨大作物を地面に出す */
  addBig(c: number, x: number, z: number, v?: THREE.Vector3) { const o = new THREE.Group(), m = new THREE.Mesh(this.view.items[c], this.view.itemMat); m.scale.setScalar(BIG[c]); m.castShadow = m.receiveShadow = true; o.add(m); this.group.add(o); this.bigs.push({ o, load: [], p: new THREE.Vector3(x, (v ? 0.9 : 0.02) + LIE[c] * BIG[c], z), v: v ?? new THREE.Vector3(), q: new THREE.Quaternion().setFromEuler(te.set(0, Math.random() * 6.28, c === 6 ? 0 : 1.45)), w: new THREE.Vector3(v ? 1.5 : 0, 0, v ? 2 : 0), aimed: false, bag: CROPS.map(() => 0), age: aged(), coming: 0, state: v ? 'fly' : 'rest', t: 0, line: -1, rail: false, yaw: Math.random() * 6, from: new THREE.Vector3(x, 0, z), seen: '', big: c, s: 0, sk: -1 }); }
  setBigs(l: [number, number, number][]) { for (const k of this.bigs) { this.phys?.drop(k); this.group.remove(k.o); } this.bigs = []; for (const [c, x, z] of l) this.addBig(c, x, z); }
  bigList() { return this.bigs.map((k): [number, number, number] => [k.big!, +k.p.x.toFixed(2), +k.p.z.toFixed(2)]); }
  /** 落ちている作物を吹き飛ばす。f は行き先の速さを返す */
  blow(x: number, z: number, r: number, f: (q: Item) => void) { for (const q of this.list) if (q.mode === 0 && !q.aimed && q.p.y < 1 && Math.hypot(q.p.x - x, q.p.z - z) < r) { f(q); q.rest = false; q.t = 0; q.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14); this.phys?.push(q); } for (const k of this.bigs) if (k.state === 'rest' && Math.hypot(k.p.x - x, k.p.z - z) < r) { const v = new THREE.Vector3(k.p.x - x, 0, k.p.z - z).normalize().multiplyScalar(1.6); v.y = 2.6; k.v.copy(v); k.w.set(v.z, 0, -v.x); k.state = 'fly'; k.t = 0; this.phys?.push(k); } }
  /** つかんでいる数 / つかんでいる木箱 */
  get holding() { return this.held.length; }
  get box() { return this.carry; }
  get grabbing() { return this.held.length > 0 || !!this.carry; }
  /** まだ売れていない数(穴に落ちるところまで行っていない分) */
  get left() { let n = 0; for (const q of this.list) n += q.n; for (const k of this.crates) n += sum(k.bag); return n; }
  grab(q: Item, max: number) { this.held = [q]; q.mode = 5; q.t = 0; q.aimed = false; q.s = 0; q.sk = -1; this.pinch(q); if (max > 1) this.gather(q.p.x, q.p.z, max, 1.0); }
  /** 近くの物も、持てる数までいっしょにつかむ */
  gather(x: number, z: number, max: number, r: number) { let k = 0; while (this.held.length < max) { const q = this.pickAt(x, z, r); if (!q) break; q.mode = 5; q.t = 0; this.pinch(q); this.held.push(q); k++; } return k; }
  /** つかんでいる作物から、いちばん重い1つを品評会に出す。グラムを返す(なければ 0) */
  offer(c: number, keep = true) { const w = (q: Item) => (q.c === c && q.gr ? Math.round(q.gr * [1, 0.94, 0.8, 0.5][stageOf(q.a)]) : 0), b = this.held.reduce<Item | null>((p, q) => (w(q) > (p ? w(p) : 0) ? q : p), null); if (!b) return 0; const g = w(b); if (keep) return g; this.phys?.drop(b); this.held = this.held.filter((q) => q !== b); this.list = this.list.filter((q) => q !== b); return g; }
  grabBox(k: Crate) { this.carry = k; k.state = 'held'; k.t = 0; k.rail = false; k.s = 0; k.sk = -1; k.from.copy(k.p); k.from.y = 0; k.aimed = false; if (this.phys) { if (!k.body) this.embody(k); this.phys.pin(k, k.big === undefined ? 0.1 : 0.08 * BIG[k.big], k.big === undefined ? 14 : 7); } }
  /** 離す。to: 放りこむ先(穴かコンベア)。なければ、その場に落ちる */
  release(to: { x: number; y: number; z: number } | null, push: THREE.Vector3) {
    const j = () => (Math.random() - 0.5) * 0.35;
    for (const q of this.held) { q.mode = 0; q.t = 0; q.rest = false; if (to) { const T = 0.3 + Math.hypot(to.x - q.p.x, to.z - q.p.z) * 0.06; q.v.copy(toss(q.p, to.x + j(), to.y, to.z + j(), T)); q.aimed = true; } else { q.v.copy(push); if (this.phys) q.v.multiplyScalar(0.92 + Math.random() * 0.16); } if (q.body) { const a = q.body.angvel(); q.w.set(a.x + j() * 8, a.y, a.z + j() * 8); this.phys!.unpin(q, SPIN[q.c]); this.phys!.push(q); } }
    this.held = [];
    const k = this.carry; if (k) { k.state = 'fly'; k.t = 0; if (to) k.v.copy(toss(k.p, to.x, to.y, to.z, 0.36 + Math.hypot(to.x - k.p.x, to.z - k.p.z) * 0.06)); else k.v.copy(push); k.aimed = !!to; if (k.body) { const a = k.body.angvel(); k.w.set(a.x, a.y, a.z); if (k.big === undefined) k.w.multiplyScalar(0.25); this.phys!.unpin(k, k.big === undefined ? 9 : 1.8); this.phys!.push(k); } this.carry = null; }
  }
  /** 木箱の中身を、コンポスターへあける */
  /** 木箱の中身を、コンベアの上へあける。x, z はねらった所で、流れる向きに広げてのせる */
  tip(k: Crate, line: number, x: number, z: number, B: Belts) {
    const l = B.lines[line], all = sum(k.bag); if (!l) return; const n = Math.min(14, all), step = all / n; let i = 0;
    k.bag.forEach((m, c) => { while (m > 0) { const e = Math.min(m, Math.ceil(step)), s = (i++ / n - 0.5) * 2.6, a = Math.max(-1.3, Math.min(1.3, s)); m -= e; let X = x + l.dx * a, Z = z + l.dz * a; const u = (X - l.x) * l.dx + (Z - l.z) * l.dz, w = Math.max(0.15, Math.min(l.len - 0.15, u)) - u; X += l.dx * w; Z += l.dz * w; q0.set(k.p.x + rj(0.3), k.p.y + 0.3, k.p.z + rj(0.3)); this.spawn(c, q0.x, q0.y, q0.z, toss(q0, X + rj(0.16), 0.35, Z + rj(0.16), 0.3 + (i / n) * 0.28), 0, e, true, k.age[c], goldOut(k.bag, c, e, m + e)); } });
    k.bag = CROPS.map(() => 0); this.last = k;
  }
  private last: Crate | null = null;
  /** あけたばかりの空箱が、畑へ帰る */
  fetch(st: Stats) { const k = this.last; this.last = null; if (!k || !st.home || k.from.distanceTo(k.p) < 2.5) return; this.phys?.drop(k); k.state = 'back'; k.hop = true; k.t = 0; }
  pour(k: Crate, t: Tub) { const y = k.p.y + 0.35; k.bag.forEach((n, c) => { for (let m = Math.min(5, n); m > 0 && n > 0; m--) { const e = Math.ceil(n / m); n -= e; q0.set(k.p.x + rj(0.4), y + Math.random() * 0.2, k.p.z + rj(0.4)); this.spawn(c, q0.x, q0.y, q0.z, toss(q0, t.x + rj(0.4), 1, t.z + rj(0.4), 0.34 + Math.random() * 0.16), 0, e, true, k.age[c], goldOut(k.bag, c, e, n + e)); } }); k.bag = CROPS.map(() => 0); }
  /** この場所の、近くのコンポスター */
  tubAt(x: number, z: number, r: number) { return this.tubs.findIndex((t) => Math.hypot(t.x - x, t.z - z) < r); }
  /** 傷んだ作物を、コンベアの横へはじく。横にコンポスターか別のコンベアがあれば、そこへ */
  private kick(q: Item, e: Gate, B: Belts) {
    const s0 = Math.random() < 0.5 ? 1 : -1, side = [s0, -s0].map((s) => ({ x: e.x - e.dz * s * CELL, z: e.z + e.dx * s * CELL, s })), tub = side.find((p) => this.tubAt(p.x, p.z, 0.5) >= 0), belt = side.find((p) => B.at(p.x, p.z) >= 0), to = tub ?? belt; q.mode = 0; q.t = 0; q.rest = q.rail = false; q.s = 0; q.w.set(rj(12), rj(6), rj(12));
    if (to) { q.aimed = true; q.v.copy(toss(q.p, to.x + rj(0.25), tub ? 1 : 0.35, to.z + rj(0.25), tub ? 0.5 : 0.42)); } else { q.aimed = false; const s = side[0].s, v = 1.9 + Math.random() * 0.8; q.v.set(-e.dz * s * v + rj(0.6), 2.7, e.dx * s * v + rj(0.6)); }
  }
  burst(kind: 0 | 1 | 2, x: number, y: number, z: number, n: number, pow = 1) {
    for (let i = 0; i < n && this.bits.length < BITS; i++) { const a = Math.random() * 6.3, s = Math.random() * 1.7 * pow; this.bits.push({ k: kind, p: new THREE.Vector3(x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08), v: new THREE.Vector3(Math.cos(a) * s, (1.6 + Math.random() * 2.6) * Math.sqrt(pow), Math.sin(a) * s), r: a, s: kind === 1 ? 1 : 0.025 + Math.random() * 0.055, t: 0, life: kind ? 0.8 : 0.7 + Math.random() * 0.7 }); }
  }
  /** ねらった所の近くに落ちている作物 */
  pickAt(x: number, z: number, r: number) { let b: Item | null = null; for (const q of this.list) if (q.mode === 0 && q.t > 0.2 && !q.aimed && q.p.y < 0.8) { const d = Math.hypot(q.p.x - x, q.p.z - z); if (d < r) { r = d; b = q; } } return b; }
  /** ねらった所の木箱 */
  /** big: 巨大作物も選ぶ */
  crateAt(x: number, z: number, r: number, big = true) { let b: Crate | null = null; for (const k of big ? [...this.crates, ...this.bigs] : this.crates) if (k.state === 'rest' || k.state === 'belt') { const d = Math.hypot(k.p.x - x, k.p.z - z) - (k.big === undefined ? 0 : 0.35); if (d < r) { r = d; b = k; } } return b; }
  /** 掃除機へ引きよせる */
  /** 掃除機の吸い口。あれば、呼んだ物はここへ吸いこまれる */
  nozzle: THREE.Vector3 | null = null;
  call(q: Item) { q.mode = 1; q.t = 0; q.v.set(0, 2, 0); }
  /** まだ売れていない金の作物(手もとと地面と木箱) */
  golds() { const l = CROPS.map(() => 0); for (const q of this.list) l[q.c] += q.au; for (const k of this.crates) goldIn(k.bag).forEach((n, c) => { l[c] += n; }); return l; }
  /** 種類ごとの、まだ売れていない数。木箱の中は boxes() */
  loose() { const l = CROPS.map(() => 0); for (const q of this.list) l[q.c] += q.n; return l; }
  boxes() { return this.crates.map((k) => [...k.bag]); }
  /** コンベアを置きなおしたあと、のっていた物をのせなおす */
  relay(B: Belts) { for (const q of this.list) if (q.mode === 3) { q.line = B.at(q.p.x, q.p.z, 0.05); if (q.line < 0) { q.mode = 0; q.t = 0; q.rest = false; q.v.set(0, 0.6, 0); q.w.set(0, 0, 0); } } for (const k of [...this.crates, ...this.bigs]) if (k.state === 'belt') { k.line = B.at(k.p.x, k.p.z, 0.05); if (k.line < 0) { k.state = 'fly'; k.t = 0; k.v.set(0, 0.4, 0); } } this.lastOn.clear(); }
  /** 夜のうちに、のこらず売れた */
  sweep() { for (const q of this.list) this.phys?.drop(q); if (this.carry) this.phys?.unpin(this.carry); this.list = []; this.held = []; this.carry = null; for (const k of this.crates) { k.bag = CROPS.map(() => 0); k.coming = 0; } }

  private pinch(q: Item) { const P = this.phys; if (!P) return; q.rest = false; if (!q.body) P.add(q, SHAPE[q.c], 1, SPIN[q.c]); P.pin(q, GRIP[q.c]); }
  /** 木箱と巨大作物に、重さと形をつける */
  private embody(k: Crate) { k.p.y = Math.max(k.p.y, height(k.p.x, k.p.z) + this.up(k) + 0.01); this.phys!.add(k, k.big === undefined ? { kind: 'box', h: [0.35, 0.17, 0.29], y: 0.17 } : scaled(SHAPE[k.big], BIG[k.big]), k.big === undefined ? 26 : 30, k.big === undefined ? 9 : 1.8, k.big === undefined); }
  /** 物体を進めて、場所を受けとる */
  private simulate(dt: number, you: THREE.Vector3, hold: THREE.Vector3, side: number[], pull: number, face: number, h: Hooks) {
    const P = this.phys!, n = this.held.length; let room = AWAKE - P.active;
    for (const q of this.list) { if (q.mode === 0) { if (!q.body && !q.rest && room > 0 && Math.abs(q.p.x - you.x) < NEAR && Math.abs(q.p.z - you.z) < NEAR && !(q.p.y < SINK && Math.hypot(q.p.x - PIT.x, q.p.z - PIT.z) < PIT.r * this.mouth)) { P.add(q, SHAPE[q.c], 1, SPIN[q.c]); room--; } } else if (q.body && !q.pin) P.drop(q); }
    // 束でつかむと、少しずつずれた所をつまむ
    this.held.forEach((q, i) => { if (!q.body) this.pinch(q); const a = i * 2.4, r = n > 1 ? 0.075 * Math.sqrt(i + 0.5) : 0; P.carry(q, hold.x + side[0] * Math.cos(a) * r, hold.y + 0.2 + Math.sin(a) * r * 0.4, hold.z + side[1] * Math.cos(a) * r, pull); });
    for (const k of [...this.crates, ...this.bigs]) {
      const on = k.state === 'rest' || k.state === 'fly' || k.state === 'held', big = k.big !== undefined; if (on && !k.body && !(k.state === 'fly' && this.sinks(k))) this.embody(k); else if (!on && k.body) P.drop(k);
      if (k.state === 'held') { const y = big ? Math.max(0.5, hold.y - 0.1) : Math.max(0.5, hold.y - 0.04); P.carry(k, hold.x, y, hold.z, pull * 0.9); } if (!big) P.level(k, dt, k.state === 'held' ? 16 : 9, k.state === 'held' ? face : undefined); if (k.body && k.state !== 'held') this.fence(k);
    }
    P.step(dt, you.x, you.y - 1.62, you.z, (q, v) => { if (q.aimed) { q.aimed = false; P.sort(q); } if (v > 2.6) h.land('o' in q); });
    for (const q of this.list) if (q.body && !q.pin && !(q.rest && (q.calm ?? 0) < 0)) { const s = q.v.lengthSq(); if (s > 0.03) q.calm = 0; else if ((q.calm = (q.calm ?? 0) + dt) > (P.active > 200 ? 0.12 : 0.3)) { P.rest(q); q.rest = true; q.calm = -1; } else q.rest = q.t > 0.35 && s < 0.06; if (q.rest && q.aimed) { q.aimed = false; P.sort(q); } this.fence(q); if (q.p.y < height(q.p.x, q.p.z) - 0.5) { P.drop(q); q.p.y = height(q.p.x, q.p.z) + 0.4; q.v.set(0, 0, 0); } }
  }
  private mouth = 1;
  /** 歩いて行けない所まで、ころがり出ないようにはね返す */
  private fence(q: Phys) { const e = edge(q.p.x, q.p.z) - 3.4; if (e < 0) return; const h = 0.05, gx = edge(q.p.x + h, q.p.z) - edge(q.p.x - h, q.p.z), gz = edge(q.p.x, q.p.z + h) - edge(q.p.x, q.p.z - h), l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l, out = q.v.x * nx + q.v.z * nz; if (out > -0.6) { const d = out * 1.3 + 0.9; q.v.x -= nx * d; q.v.z -= nz * d; this.phys!.push(q); } }
  private sinks(k: Crate) { return this.mouth > 0 && k.p.y < (k.big === undefined ? 0.35 : 1.3) && Math.hypot(k.p.x - PIT.x, k.p.z - PIT.z) < PIT.r * this.mouth + 0.2; }
  /** 地面にあるときの、まんなかの高さ */
  private up(k: Crate) { return k.big === undefined ? 0 : LIE[k.big] * BIG[k.big]; }

  /** hold: つかんでいる物の行き先(目の前) */
  update(dt: number, you: THREE.Vector3, hold: THREE.Vector3, face: number, st: Stats, B: Belts, h: Hooks, suck?: (x: number, z: number) => boolean) {
    const L = this.list, tmp = new THREE.Vector3(), drop = (i: number) => { this.phys?.drop(L[i]); L[i] = L[L.length - 1]; L.pop(); }; this.you.copy(you); this.at.copy(hold); this.cap = st.bag; this.onBelt = 0;
    for (const q of L) if (q.mode === 3) this.onBelt++;
    // ついてくる。重さが出るよう、少し遅れる
    const pull = 1 - Math.exp(-dt * 15), side = [Math.cos(face), -Math.sin(face)];
    this.mouth = B.gap ? B.mouth : 0; const phys = this.phys;
    if (phys) { if (dt > 0) this.simulate(dt, you, hold, side, pull, face, h); }
    else this.held.forEach((q, i) => { const n = this.held.length, a = n > 1 ? (i - (n - 1) / 2) * 0.2 : 0; q.p.x += (hold.x + side[0] * a - q.p.x) * pull; q.p.y += (hold.y + (i % 2) * 0.06 - q.p.y) * pull; q.p.z += (hold.z + side[1] * a - q.p.z) * pull; });
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.t += dt; if (!this.still) q.a += (dt * CROPS[q.c].rot) / (st.keep * HARDY[q.c] * (q.mode === 3 ? st.keepL : 1)); if (q.mode === 5) continue;
      if (q.mode === 6) {
        const k = q.box!; tmp.copy(k.p); tmp.y += 0.4; const e = Math.min(1, dt * (7 + q.t * 26)); q.p.lerp(tmp, e); q.p.y += Math.max(0, 0.35 - q.t) * dt * 9; turn(q, dt); if (q.p.distanceToSquared(tmp) < 0.05 || q.t > 0.8) { k.coming -= q.n; pack(k, q.c, q.n, q.a, q.au); if ('state' in k) h.boxed(); drop(i); } continue;
      }
      if (q.mode === 3) {
        const l = B.lines[q.line]; if (!l) { q.mode = 0; q.rest = false; continue; } const s = B.run ? st.beltV * dt : 0; q.p.x += l.dx * s; q.p.z += l.dz * s; q.p.y += (TOP + LIE[q.c] - q.p.y) * Math.min(1, dt * 14); center(q.p, l, 0.22, s * 1.4); settle(q, dt * 9);
        if (this.gates.size) { const e = this.gates.get(bkey(Math.round(q.p.x / CELL), Math.round((q.p.z - bz(0)) / CELL))); if (e && q.sk !== e.k && (q.p.x - e.x) * e.dx + (q.p.z - e.z) * e.dz >= 0) { q.sk = e.k; const bad = stageOf(q.a) === 3; h.gate(e.k, bad); if (bad) { this.kick(q, e, B); continue; } q.s = 1; } }
        if ((q.p.x - l.x) * l.dx + (q.p.z - l.z) * l.dz >= l.len) { const tub = l.next < 0 && !l.pit && this.tubs.length ? this.tubAt(q.p.x + l.dx * CELL * 0.5, q.p.z + l.dz * CELL * 0.5, 0.5) : -1; if (l.next >= 0) q.line = l.next; else if (tub >= 0) { const t = this.tubs[tub]; q.mode = 0; q.rest = q.rail = false; q.aimed = true; q.t = 0; q.v.copy(toss(q.p, t.x + rj(0.3), 1, t.z + rj(0.3), 0.55)); } else { q.mode = 0; q.rest = false; q.aimed = q.rail = l.pit; q.t = 0; if (l.pit) q.v.copy(toss(q.p, PIT.x + (Math.random() - 0.5) * 0.6, 0, PIT.z + (Math.random() - 0.5) * 0.6, 0.42)); else { const f = Math.min(3, st.beltV * 0.45) + 0.5 + Math.random() * 0.4; q.v.set(l.dx * f + (Math.random() - 0.5) * 0.5, 1.1, l.dz * f + (Math.random() - 0.5) * 0.5); } } } continue;
      }
      if (q.mode === 1) {
        if (this.nozzle) tmp.copy(this.nozzle).setY(Math.max(0.12, this.nozzle.y)).sub(q.p); else tmp.set(you.x, you.y - 0.55, you.z).sub(q.p); const d = tmp.length(); q.v.multiplyScalar(Math.exp(-dt * 7)).addScaledVector(tmp, (dt * (55 + q.t * 40)) / Math.max(d, 0.2)); q.p.addScaledVector(q.v, dt); turn(q, dt);
        if (d < (this.nozzle ? 0.26 : 0.6) || q.t > 1.6) { const got = h.take(q.c, q.n, q.a, q.au); if (got >= q.n) drop(i); else { if (got > 0) q.au = 0; q.n -= got; q.mode = 0; q.t = 0; q.v.set((Math.random() - 0.5) * 2, 2.2, (Math.random() - 0.5) * 2 - 1); q.rest = false; } }
        continue;
      }
      if (this.tubs.length && q.p.y > 0.3 && q.p.y < 1.3 && (q.rest || q.v.y < 0.3)) { const t = this.tubAt(q.p.x, q.p.z, 0.47); if (t >= 0) { h.bin(t, q.c, q.n); drop(i); continue; } }
      const inside = B.inPit(q.p.x, q.p.z);
      if (!q.rest || inside) {
        if (inside && q.p.y < SINK && q.body) phys!.drop(q);
        if (!q.body) { q.rest = false; q.v.y -= G * dt; q.p.addScaledVector(q.v, dt); turn(q, dt); }
        if (q.p.y < 0.25 && inside) {
          // 口の内側から出さない
          const dx = q.p.x - PIT.x, dz = q.p.z - PIT.z, d = Math.hypot(dx, dz), m = PIT.r * B.mouth * 0.72; if (d > m) { const e = Math.min(1, dt * 18); q.p.x -= dx * (1 - m / d) * e; q.p.z -= dz * (1 - m / d) * e; } q.v.x *= 1 - dt * 9; q.v.z *= 1 - dt * 9; if (q.p.y < B.floor) { h.pit(q.c, q.n, q.rail, q.a, q.s, q.au); if (this.sunk.length < 300) this.sunk.push(q); drop(i); }
        }
        if (inside) continue;
        const on = q.p.y < 0.75 && (q.body ? q.v.y < 0.5 && q.t > 0.12 : q.v.y < 0) ? B.at(q.p.x, q.p.z) : -1;
        if (on >= 0 && q.p.y < TOP + LIE[q.c] + (q.body && !q.aimed ? 0.1 : 0.03)) {
          // コンベアに乗る。混みすぎたら、すぐ前の同じ作物とまとめる
          const key = on * 10 + q.c, e = this.lastOn.get(key); if (this.onBelt > 500 && e && e.mode === 3 && e.line === on && e.p.distanceToSquared(q.p) < 2) { e.a = (e.a * e.n + q.a * q.n) / (e.n + q.n); e.s = (e.s * e.n + q.s * q.n) / (e.n + q.n); e.n += q.n; e.au += q.au; drop(i); continue; }
          q.mode = 3; q.line = on; q.aimed = false; phys?.drop(q); this.onBelt++; this.lastOn.set(key, q); continue;
        }
        if (q.body) { if (q.aimed && q.t > 2.5) { q.aimed = false; phys!.sort(q); } } else { const g = height(q.p.x, q.p.z) + LIE[q.c];
        if (q.p.y < g && q.v.y < 0) { q.p.y = g; q.aimed = false; if (q.v.y < -3) h.land(false); if (q.v.y > -1.6) { q.rest = true; settle(q, 1); } else { q.v.y *= -0.32; q.v.x *= 0.5; q.v.z *= 0.5; q.w.multiplyScalar(0.5); } } }
      }
      // 吸いこむ穴
      if (st.suck && B.open && q.rest && q.t > 0.5 && Math.hypot(q.p.x - PIT.x, q.p.z - PIT.z) < st.suck + PIT.r * B.mouth) { q.rest = false; q.aimed = true; q.t = 0; q.v.copy(toss(q.p, PIT.x + (Math.random() - 0.5), 0, PIT.z + (Math.random() - 0.5), 0.65)); phys?.push(q); continue; }
      if (q.aimed || q.t < 0.45) continue;
      if (suck?.(q.p.x, q.p.z)) { if (h.take(q.c, 0) >= 0) this.call(q); continue; }
      // 木箱: 持って上を通った分だけ入る。拾いじょうずを買うと、近くからも集まる
      for (const k of this.crates) if ((k.state === 'rest' || k.state === 'held') && Math.hypot(q.p.x - k.p.x, q.p.z - k.p.z) < Math.max(st.reach, k.state === 'held' ? SCOOP : 0) && sum(k.bag) + k.coming + q.n <= st.bag) { q.mode = 6; q.t = 0; q.box = k; k.coming += q.n; break; }
      if (q.mode === 0 && q.rest) for (const k of this.cages) if (k.on && Math.hypot(q.p.x - k.p.x, q.p.z - k.p.z) < (k.wide ?? 0.75) && sum(k.bag) + k.coming + q.n <= k.cap) { q.mode = 6; q.t = 0; q.box = k; k.coming += q.n; break; }
    }
    if (!this.still) for (const k of [...this.crates, ...this.cages]) spoil(k, 'hide' in k && k.hide ? dt * 0.25 : dt, st); this.moveCrates(dt, face, st, B, h); this.sink(dt, PIT.r * B.mouth); this.draw();
    this.fleck(dt);
  }
  private moveCrates(dt: number, face: number, st: Stats, B: Belts, h: Hooks) {
    for (const k of [...this.crates, ...this.bigs]) {
      k.t += dt; const big = k.big !== undefined, up = this.up(k), P = this.phys;
      if (k.body && k.state !== 'held' && this.sinks(k)) { P!.drop(k); k.state = 'fly'; }
      if (k.body) {
        const { x, y, z, w } = k.q; k.yaw = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
        if (k.state !== 'held') { const on = k.t > 0.15 && k.v.y < 0.5 && k.p.y < TOP + up + 0.12 ? B.at(k.p.x, k.p.z, 0.05) : -1; if (on >= 0) { P!.drop(k); k.aimed = false; k.state = 'belt'; k.line = on; } else if (k.state === 'fly' && k.t > 0.3 && !k.aimed && k.v.lengthSq() < 1.5) { k.state = 'rest'; k.t = 0; } if (k.aimed && k.t > 2.5) { k.aimed = false; P!.sort(k); } }
      } else if (k.state === 'held') { const e = 1 - Math.exp(-dt * 13); k.p.x += (this.at.x - k.p.x) * e; k.p.y += (Math.max(0.12, this.at.y - 0.42) + up - k.p.y) * e; k.p.z += (this.at.z - k.p.z) * e; if (!big) k.q.slerp(tq.setFromAxisAngle(UP, face), e); }
      else if (k.state === 'fly') {
        k.v.y -= G * dt; k.p.addScaledVector(k.v, dt);
        if (this.sinks(k)) { const e = Math.min(1, dt * 9); k.p.x += (PIT.x - k.p.x) * e; k.p.z += (PIT.z - k.p.z) * e; k.v.x *= 1 - e; k.v.z *= 1 - e; if (k.p.y - up < Math.min(-0.25, B.floor)) { if (big) { h.giant(k.big!, k.rail); this.gone.push(k); this.bigs = this.bigs.filter((q) => q !== k); continue; } const n = sum(k.bag); h.crate(k, n >= st.bag, k.rail, k.s); k.s = 0; k.sk = -1; k.bag = CROPS.map(() => 0); k.state = 'wait'; k.t = 0; } }
        else if (k.v.y < 0) { const on = B.at(k.p.x, k.p.z, 0.1); if (on >= 0 && k.p.y < TOP + up) { k.state = 'belt'; k.line = on; h.land(true); } else { const g = height(k.p.x, k.p.z) + up; if (k.p.y < g) { k.p.y = g; k.state = 'rest'; k.t = 0; h.land(true); } } }
      } else if (k.state === 'belt') {
        const l = B.lines[k.line]; if (!l) { k.state = 'fly'; continue; } const s = B.run ? st.beltV * dt : 0; k.p.x += l.dx * s; k.p.z += l.dz * s; k.p.y += (TOP + up - k.p.y) * Math.min(1, dt * 14); center(k.p, l, 0, s * 1.2);
        if (big) settle(Object.assign(sq, { q: k.q, c: k.big! }), dt * 7); else k.q.slerp(tq.setFromAxisAngle(UP, k.yaw), Math.min(1, dt * 9));
        if (this.gates.size && !big) { const e = this.gates.get(bkey(Math.round(k.p.x / CELL), Math.round((k.p.z - bz(0)) / CELL))); if (e && k.sk !== e.k && (k.p.x - e.x) * e.dx + (k.p.z - e.z) * e.dz >= 0) { k.sk = e.k; k.s = 1; let bad = false; k.bag.forEach((n, c) => { if (!n || stageOf(k.age[c]) !== 3) return; bad = true; for (let m = Math.min(4, n); m > 0 && n > 0; m--) { const g = Math.ceil(n / m); n -= g; this.kick(this.spawn(c, k.p.x, 0.75, k.p.z, q0.set(0, 0, 0), 0, g, false, k.age[c], goldOut(k.bag, c, g, n + g)), e, B); } k.bag[c] = 0; }); h.gate(e.k, bad); } }
        if ((k.p.x - l.x) * l.dx + (k.p.z - l.z) * l.dz >= l.len) { if (l.next >= 0) k.line = l.next; else { const tub = l.pit || big ? -1 : this.tubAt(k.p.x + l.dx * CELL * 0.5, k.p.z + l.dz * CELL * 0.5, 0.5); if (tub >= 0) this.pour(k, this.tubs[tub]); k.state = 'fly'; k.t = 0; k.rail = k.aimed = l.pit; if (big) k.w.set(l.dz * 1.5, 0, -l.dx * 1.5); else k.w.set(0, 0, 0); if (l.pit) k.v.copy(toss(k.p, PIT.x, 0, PIT.z, 0.5)); else if (tub >= 0) { const o = [1, -1].find((e) => { const x = k.p.x + l.dz * e * CELL * 1.7, z = k.p.z - l.dx * e * CELL * 1.7; return B.at(x, z) < 0 && this.tubAt(x, z, 1) < 0; }) ?? 1; k.v.copy(toss(k.p, k.p.x + l.dz * o * CELL * 1.7 - l.dx * 0.4, 0.05, k.p.z - l.dx * o * CELL * 1.7 - l.dz * 0.4, 0.5)); } else k.v.set(l.dx * 1.8, 1.4, l.dz * 1.8); } }
      } else if (k.state === 'wait') { k.v.y -= G * dt; k.p.y += k.v.y * dt; if (k.t > 0.6) { k.state = 'back'; k.t = 0; k.p.set(PIT.x, 0, PIT.z); if (!st.home || Math.hypot(k.from.x - PIT.x, k.from.z - PIT.z) < 2.6) k.from.set(PIT.x - 2.5, 0, PIT.z - 1.5); for (let i = 0; i < 4; i++) { const on = B.at(k.from.x, k.from.z, 0.42); if (on < 0) break; const l = B.lines[on], a = l.dx ? k.from.z - l.z : k.from.x - l.x, to = (a < 0 ? -0.95 : 0.95) - a; if (l.dx) k.from.z += to; else k.from.x += to; } k.rail = k.aimed = false; } }
      else if (k.state === 'back') { const T = 0.55 + k.from.distanceTo(k.p) * 0.03, e = Math.min(1, k.t / T); k.o.position.lerpVectors(k.p, k.from, e); k.o.position.y = Math.sin(e * Math.PI) * (1.6 + T) + (k.hop ? k.p.y * (1 - e) : -((1 - e) ** 3) * 3); k.o.rotation.set(0, k.yaw + e * 6.28, 0); k.o.visible = true; if (e >= 1) { k.p.copy(k.from); k.v.set(0, 0, 0); k.w.set(0, 0, 0); k.q.setFromAxisAngle(UP, k.yaw); k.state = 'rest'; k.t = 0; k.hop = false; h.land(true); } continue; }
      if (!big && k.state !== 'wait') { const key = k.bag.join() + this.cap + mood(k); if (key !== k.seen) { k.seen = key; fill(k.load, this.view, k, this.cap); } }
      k.o.visible = true; k.o.position.copy(k.p); k.o.quaternion.copy(k.q); const s = big ? (this.hot === k ? 1.05 : 1) * (k.state === 'held' ? 0.8 : 1) : this.hot === k ? 0.76 : 0.72; k.o.scale.setScalar(k.o.scale.x + (s - k.o.scale.x) * Math.min(1, dt * 18));
    }
  }
  /** 売れて、穴の底へ落ちていく物。見た目だけ */
  private sunk: Item[] = []; private gone: Crate[] = [];
  private sink(dt: number, r: number) {
    const go = (q: { p: THREE.Vector3; v: THREE.Vector3 }, m: number) => { q.v.y -= G * dt; q.p.addScaledVector(q.v, dt); const dx = q.p.x - PIT.x, dz = q.p.z - PIT.z, d = Math.hypot(dx, dz); if (d > m) { q.p.x = PIT.x + (dx * m) / d; q.p.z = PIT.z + (dz * m) / d; q.v.x *= -0.4; q.v.z *= -0.4; } return q.p.y > DEEP; };
    this.sunk = this.sunk.filter((q) => { turn(q, dt); return go(q, r * 0.85); });
    this.gone = this.gone.filter((k) => { const on = go(k, 0.1); k.o.position.copy(k.p); if (!on) this.group.remove(k.o); return on; });
  }
  private draw() {
    const tone = (m: THREE.InstancedMesh, a: number, au = 0) => { (m.geometry.attributes.aTone.array as Float32Array)[m.count] = au ? 20 : toneOf(a); };
    for (const m of this.im) m.count = 0;
    for (const q of this.sunk) { const m = this.im[q.c]; if (m.count >= CAP) continue; this.o.position.copy(q.p); this.o.quaternion.copy(q.q); this.o.scale.setScalar(1); this.o.updateMatrix(); tone(m, q.a, q.au); m.setMatrixAt(m.count++, this.o.matrix); }
    for (const q of this.list) {
      const m = this.im[q.c]; if (m.count >= CAP) continue; this.o.position.copy(q.p); this.o.quaternion.copy(q.q); let s = 1;
      if (q.mode === 1) { const y = this.nozzle ?? this.you; s = Math.max(0.2, Math.min(1, (Math.hypot(q.p.x - y.x, q.p.y - y.y, q.p.z - y.z) - (this.nozzle ? 0 : 0.35)) / (this.nozzle ? 0.7 : 1.3))); } else if (q.mode === 5) s = 0.8; else if (q.mode === 6) s = 0.85; else if (this.hot === q) s = 1.22;
      this.o.scale.setScalar(s); this.o.updateMatrix(); tone(m, q.a, q.au); m.setMatrixAt(m.count++, this.o.matrix);
    }
    // ルンバのかごの中身
    for (const k of this.cages) { const all = sum(k.bag); if (!all || k.hide) continue; const n = Math.max(1, Math.min(11, Math.round((all / k.cap) * 11))), step = all / n; let c = 0, acc = k.bag[0]; for (let i = 0; i < n; i++) { while (acc <= step * i && c < 6) acc += k.bag[++c]; const m = this.im[c], a = i * 2.4; if (m.count >= CAP) continue; this.o.position.set(Math.cos(a) * 0.1 * Math.min(1, i / 2), -0.33 + i * 0.013, Math.sin(a) * 0.1 * Math.min(1, i / 2)); this.o.rotation.set(1.2 + Math.sin(i * 5) * 0.3, a, 0.3); this.o.scale.setScalar(c === 6 ? 0.42 : 0.62); this.o.updateMatrix(); tone(m, k.age[c]); m.setMatrixAt(m.count++, this.mat.multiplyMatrices(k.m, this.o.matrix)); } }
    for (const m of this.im) if (m.count) m.instanceMatrix.needsUpdate = m.geometry.attributes.aTone.needsUpdate = true;
  }
  private mat = new THREE.Matrix4();
  private fleck(dt: number) {
    for (const m of this.bm) m.count = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.t += dt; if (b.t > b.life) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.y -= 11 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.multiplyScalar(0.3); b.v.y = 0; }
      const m = this.bm[b.k]; this.o.position.copy(b.p); this.o.rotation.set(b.r + b.t * 9, b.r, b.t * 7); this.o.scale.setScalar(b.s * Math.min(1, (b.life - b.t) * 5)); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix);
    }
    for (const m of this.bm) if (m.count) m.instanceMatrix.needsUpdate = true;
  }
}
