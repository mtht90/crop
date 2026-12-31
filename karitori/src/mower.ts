import * as THREE from 'three';
import type { Assets } from './assets';
import { TOP, type Belts } from './belts';
import { CROPS, PIT, aged, goldOut, mood } from './data';
import type { CropView } from './crops';
import { fill, pile, spoil, toss, type Items } from './items';
import type { Cage } from './robots';
import { cx, cz, type Game } from './state';

export type MowerHooks = { pluck(i: number, vx: number, vy: number, vz: number, cage: Cage | null): void; pull(i: number, lift: number, shake: number): void; plant(i: number): void; sfx(n: 'cut' | 'pop' | 'poof' | 'wind' | 'punch' | 'thud', vol: number, rate: number): void; ground(x: number, z: number): number; /** 柵や小屋や木から押しもどす */ block(p: THREE.Vector3, ox: number, oz: number, r: number): void };
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), AHEAD = 1.5, HITCH = 1.05, POLE = 2.79, S = 0.62;
/** 朝に停めておく場所 */
const GARAGE = { x: -3.1, z: 2.2, yaw: Math.PI };

/** 乗れる草刈り機と、引いて走る荷車。前は (sin yaw, cos yaw) */
export class Mower {
  readonly group = new THREE.Group(); pos = new THREE.Vector3(GARAGE.x, 0, GARAGE.z); yaw = GARAGE.yaw; v = 0; /** 乗っているか */ on = false; /** この一コマで向きが変わった分 */ turn = 0; /** 荷台をあけているか */ dump = false;
  load: Cage = { p: new THREE.Vector3(), bag: CROPS.map(() => 0), age: aged(), coming: 0, cap: 0, on: false, m: new THREE.Matrix4() };
  private o: THREE.Object3D; private reel: THREE.Object3D; private head: THREE.Object3D; private wheels: THREE.Object3D[]; private cart: THREE.Object3D; private cartWheels: THREE.Object3D[]; private bed: THREE.Object3D; private heap: THREE.Mesh[]; private view: CropView; private seen = '';
  private cx = 0; private cz = 0; private cyaw = 0; private steer = 0; private tip = 0; private pour = 0; private spin = 0; private tug = new Set<number>(); private slow = 1; /** 刃を開いているぐあい。停めているあいだは、たたむ */ private open = 0;
  constructor(a: Assets, view: CropView) {
    this.view = view; this.o = a.rig('mower'); this.reel = a.rig('mowerReel'); this.head = a.rig('mowerHead'); this.wheels = this.o.children.filter((c) => c.name.startsWith('wheel')); this.o.add(this.reel, this.head);
    this.cart = a.rig('cart'); this.cartWheels = this.cart.children.filter((c) => c.name.startsWith('cartWheel')); this.bed = this.cart.getObjectByName('cartBed')!; this.heap = pile(view, 34); this.heap.forEach((m, i) => { m.position.set(((i % 4) - 1.5) * 0.3 + (i % 3) * 0.04, 0.22 + Math.floor(i / 16) * 0.16 + (i % 2) * 0.05, 0.25 + (Math.floor(i / 4) % 4) * 0.36); m.castShadow = false; }); this.bed.add(...this.heap); this.group.add(this.o, this.cart); this.group.visible = false; this.trail(true);
  }
  get left() { return sum(this.load.bag) + this.load.coming; }
  /** 朝、小屋の前にもどす */
  park(at?: { x: number; z: number; yaw: number }) { const g = at ?? GARAGE; this.pos.set(g.x, 0, g.z); this.yaw = g.yaw; this.v = this.steer = this.tip = 0; this.on = this.dump = false; this.load.coming = 0; this.trail(true); }
  /** 座席の、目の高さ */
  eye(v: THREE.Vector3) { return v.set(this.pos.x - Math.sin(this.yaw) * 0.6, this.pos.y + 1.88, this.pos.z - Math.cos(this.yaw) * 0.6); }
  near(p: THREE.Vector3) { return this.group.visible && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 2.3; }
  /** 歩いている人がぶつかったら、押しもどす */
  push(p: THREE.Vector3) { if (!this.group.visible || this.on) return; for (const [x, z, r] of [[this.pos.x + Math.sin(this.yaw) * 0.6, this.pos.z + Math.cos(this.yaw) * 0.6, 0.85], [this.pos.x - Math.sin(this.yaw) * 0.6, this.pos.z - Math.cos(this.yaw) * 0.6, 0.85], ...(this.cart.visible ? [[this.cx, this.cz, 1.0]] : [])]) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) { p.x = x + (dx / d) * r; p.z = z + (dz / d) * r; } } }
  /** 荷車を引き棒の先へついて来させる */
  private trail(set = false) { const hx = this.pos.x - Math.sin(this.yaw) * HITCH, hz = this.pos.z - Math.cos(this.yaw) * HITCH, L = POLE * S; if (set) { this.cyaw = this.yaw; } else this.cyaw = Math.atan2(hx - this.cx, hz - this.cz); this.cx = hx - Math.sin(this.cyaw) * L; this.cz = hz - Math.cos(this.cyaw) * L; }
  /** f: 前後 / s: 左右 / tipping: 荷台をあけるボタン。あけられる所のそばなら、その場所を返す */
  update(dt: number, g: Game, f: number, s: number, tipping: boolean, belts: Belts, items: Items, h: MowerHooks) {
    const st = g.st; this.group.visible = st.mow > 0; this.turn = 0; if (!st.mow) return null; const cart = st.cart > 0; this.cart.visible = cart; this.load.cap = st.cart; this.load.on = false;
    if (!this.on) { f = s = 0; tipping = false; }
    // 走る
    const want = f * st.mowV * (f < 0 ? 0.5 : 1) * this.slow; this.v += (want - this.v) * Math.min(1, dt * (f ? 2.6 : 4)); this.steer += (s - this.steer) * Math.min(1, dt * 6); const w = -this.steer * (this.v / 2.1) * Math.min(1, 3.4 / Math.max(3.4, Math.abs(this.v))); this.turn = w * dt; this.yaw += this.turn;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ox = this.pos.x, oz = this.pos.z; this.pos.x += fx * this.v * dt; this.pos.z += fz * this.v * dt;
    if (this.on) { const p = new THREE.Vector3(this.pos.x, 0, this.pos.z); h.block(p, ox, oz, 0.75); const n = new THREE.Vector3(p.x + fx * 1.1, 0, p.z + fz * 1.1), nx = n.x, nz = n.z; h.block(n, nx - fx * this.v * dt, nz - fz * this.v * dt, 0.55); const gone = Math.hypot(p.x + n.x - nx - this.pos.x, p.z + n.z - nz - this.pos.z); this.pos.x = p.x + n.x - nx; this.pos.z = p.z + n.z - nz; if (gone > dt) this.v *= Math.max(0, 1 - dt * 6); }
    const lvl = (d: number) => { const x = this.pos.x + fx * d, z = this.pos.z + fz * d; return belts.at(x, z, 0.1) >= 0 ? TOP : h.ground(x, z); }, a = lvl(0.7), b = lvl(-0.75); this.pos.y += ((a + b) / 2 - this.pos.y) * Math.min(1, dt * 9); const lean = Math.atan2(a - b, 1.45);
    if (this.on || Math.abs(this.v) > 0.01) this.trail();
    // 刃に当たった株を抜く
    const now = new Set<number>(); let left = 0, got = 0; const W = st.mowW, room = () => cart && this.left < st.cart;
    if (this.on && g.working && this.v > 0.12) { const X = this.pos.x + fx * AHEAD, Z = this.pos.z + fz * AHEAD; g.near(X, Z, W / 2 + 0.5, (i) => {
      const dx = cx(i) - X, dz = cz(i) - Z, al = dx * fx + dz * fz, sd = dx * fz - dz * fx; if (Math.abs(al) > 0.42 || Math.abs(sd) > W / 2) return; if (g.crop[i] < 0) { if (st.mowSow) h.plant(i); return; } if (!g.ripe(i)) return;
      const need = CROPS[g.crop[i]].tug; g.tug[i] += st.mowP * dt * (0.8 + Math.random() * 0.4); if (g.tug[i] < need) { now.add(i); left++; h.pull(i, (g.tug[i] / need) * 0.2, 0.6); return; }
      got++; const o = Math.sign(sd || 1) * (0.6 + Math.random() * 1.1); if (room()) h.pluck(i, 0, 0, 0, this.load); else h.pluck(i, fz * o - fx * 0.4, 2.4 + Math.random() * 1.4, -fx * o - fz * 0.4, null); if (st.mowSow) h.plant(i);
    }); }
    for (const i of this.tug) if (!now.has(i)) h.pull(i, 0, 0); this.tug = now; this.slow += (Math.max(0.3, 1 - left * 0.07) - this.slow) * Math.min(1, dt * 7); if (got) { h.sfx('pop', 0.5, 0.8 + Math.random() * 0.4); if (Math.random() < 0.4) h.sfx('cut', 0.4, 0.9); }
    // 荷台をかたむけて、穴かコンベアへあける
    const rx = this.cx - Math.sin(this.cyaw) * 0.75, rz = this.cz - Math.cos(this.cyaw) * 0.75, full = sum(this.load.bag); let to: { x: number; z: number; pit: boolean; y?: number } | null = null;
    if (cart && full > 0) { if (belts.open && Math.hypot(rx - PIT.x, rz - PIT.z) < 2.9 + PIT.r * belts.mouth * 0.5) to = { x: PIT.x, z: PIT.z, pit: true }; else { const n = belts.near(rx, rz, 1.9); if (n) to = { x: n.x, z: n.z, pit: false }; } }
    // 穴もコンベアもなければ、押しているあいだだけ、うしろの地面へあける
    const near = !!to; if (!to && cart && full > 0 && tipping) { const x = rx - Math.sin(this.cyaw) * 0.9, z = rz - Math.cos(this.cyaw) * 0.9; to = { x, z, pit: false, y: h.ground(x, z) + 0.1 }; }
    this.dump = !!to && (tipping || (near && this.dump && full > 0)); this.tip += ((this.dump ? 1 : 0) - this.tip) * Math.min(1, dt * (this.dump ? 4 : 6));
    if (this.dump && to && this.tip > 0.55) { this.pour += Math.max(70, st.cart / 2.2) * dt; const one = Math.max(1, Math.ceil(this.pour / 3)); for (let k = 0; k < 3 && this.pour >= 1; k++) { const c = this.load.bag.findIndex((n) => n > 0); if (c < 0) { this.pour = 0; break; } const n = Math.min(one, this.load.bag[c]), au = goldOut(this.load.bag, c, n); this.load.bag[c] -= n; this.pour -= n; const sx = rx + (Math.random() - 0.5) * 0.8, sz = rz + (Math.random() - 0.5) * 0.8, j = to.pit ? 1 : to.y !== undefined ? 1.2 : 0.35, p = new THREE.Vector3(sx, 0.95, sz); items.spawn(c, sx, 0.95, sz, toss(p, to.x + (Math.random() - 0.5) * j, to.pit ? 0 : to.y ?? TOP + 0.1, to.z + (Math.random() - 0.5) * j, 0.5 + Math.random() * 0.12), 0, n, true, this.load.age[c], au); } if (Math.random() < 0.5) h.sfx('pop', 0.4, 0.8 + Math.random() * 0.4); } else this.pour = 0;
    // 絵
    const dist = this.v * dt; this.spin += this.on ? dt * (3 + Math.abs(this.v) * 3) : 0; this.o.position.copy(this.pos); if (this.on) this.o.position.y += Math.sin(g.now * 47) * 0.004; this.o.rotation.set(-lean, this.yaw, 0, 'YXZ'); for (const q of this.wheels) { const front = q.name[5] === 'F'; q.rotation.order = 'YXZ'; q.rotation.x += dist / (front ? 0.29 : 0.37); if (front) q.rotation.y = -this.steer * 0.45; }
    this.open += ((this.on ? 1 : 0) - this.open) * Math.min(1, dt * 3); const k = Math.min(W, 1.9) + Math.max(0, W - 1.9) * this.open, thin = 1.6; this.reel.position.set(0, 0.32, AHEAD); this.reel.scale.set(k, thin, thin); this.reel.rotation.x = this.spin; this.head.position.set(0, 0, AHEAD); this.head.scale.set(k, thin, thin);
    this.cart.position.set(this.cx, belts.at(this.cx, this.cz, 0.1) >= 0 ? TOP : h.ground(this.cx, this.cz), this.cz); this.cart.rotation.y = this.cyaw; this.cart.scale.setScalar(S); for (const q of this.cartWheels) q.rotation.x += dist / 0.33; this.bed.rotation.x = -this.tip * 0.85;
    this.load.p.set(this.cx, this.cart.position.y + 0.35, this.cz); spoil(this.load, dt, st); const key = this.load.bag.join() + st.cart + mood(this.load); if (key !== this.seen) { this.seen = key; fill(this.heap, this.view, this.load, Math.max(1, st.cart)); for (const m of this.heap) m.scale.multiplyScalar(1.5); }
    return to;
  }
}
