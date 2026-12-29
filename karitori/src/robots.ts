import * as THREE from 'three';
import type { Assets } from './assets';
import { TOP, type Belts } from './belts';
import { BH, BW, CELL, CROPS, DIR, bi, bj, bkey, bx, bz, type Stats } from './data';
import type { Items } from './items';
import type { Game } from './state';

/** ルンバの背中のかご。p は中身が飛びこむ所 / m は絵の場所 */
export type Cage = { p: THREE.Vector3; bag: number[]; coming: number; cap: number; /** 集めているか */ on: boolean; m: THREE.Matrix4 };
type Pose = { y: number; r: number; h: number; p: number; w: number };
type Bot = { n: number; o: THREE.Object3D; wheels: THREE.Object3D[]; basket: THREE.Object3D; mark: THREE.Sprite; cage: Cage; x: number; z: number; yaw: number; v: number; path: number[]; to: 'work' | 'dock' | 'park' | ''; arm: Arm | null; held: boolean; think: number; block: number; tries: number; ghost: number; lost: number; bob: number; tug: Set<number>; up: number };
type Arm = { k: number; x: number; z: number; belt: number; dock: number; dx: number; dz: number; o: THREE.Object3D; parts: THREE.Object3D[]; pose: Pose; from: Pose; step: number; t: number; line: Bot[]; pop: number; spill: number };
export type RobotHooks = { /** 1株抜く。cage があれば、その中へ */ pluck(i: number, vx: number, vz: number, cage: Cage | null): void; pull(i: number, lift: number, shake: number): void; plant(i: number): void; sfx(n: 'cut' | 'pop' | 'poof' | 'wind', vol: number, rate: number, x: number, z: number): void };

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), N = BW * BH, SEAT = 0.475, HANG = 0.486;
// アームの寸法(build-robots.mjs が出す数字)と、ルンバがとまる距離
const HIP = 0.272, L1 = 0.631, L2 = 0.749, L3 = 0.568, DOCK = 1.18, D = Math.PI / 180;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (t: number) => t * t * (3 - 2 * t), cell = (x: number, z: number) => bkey(Math.round(x / CELL), Math.round((z - bz(0)) / CELL));
const BUSY: Pose = { y: 0, r: 0.85, h: 1.0, p: -40 * D, w: 0 };

/** 畑を走るルンバと、かごをコンベアへあけるアーム */
export class Robots {
  readonly group = new THREE.Group(); bots: Bot[] = []; arms: Arm[] = []; private a: Assets; private open = new Uint8Array(N); private prev = new Int32Array(N); private queue = new Int32Array(N); private ghost: THREE.Object3D; private tint: THREE.MeshLambertMaterial; private badge: THREE.SpriteMaterial;
  constructor(a: Assets) {
    this.a = a; this.tint = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.6, depthWrite: false });
    this.ghost = a.rig('arm'); this.ghost.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = this.tint; m.castShadow = false; } }); this.bend(this.joints(this.ghost), BUSY); this.ghost.visible = false; this.group.add(this.ghost);
    const c = document.createElement('canvas'); c.width = c.height = 96; const k = c.getContext('2d')!; k.fillStyle = '#0f192c'; k.beginPath(); k.arc(48, 48, 46, 0, 7); k.fill(); k.fillStyle = '#ff9a1f'; k.beginPath(); k.arc(48, 48, 38, 0, 7); k.fill(); k.fillStyle = '#0f192c'; k.font = '64px seed'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('?', 48, 52);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.badge = new THREE.SpriteMaterial({ map: t });
  }
  get cages() { return this.bots.map((b) => b.cage); }
  get left() { return this.bots.reduce((a, b) => a + sum(b.cage.bag), 0); }
  /** 全部いなくなる(農場を売ったとき) */
  clear() { for (const b of this.bots) { this.drop(b); this.group.remove(b.o, b.basket, b.mark); } this.bots.length = 0; }
  bags() { return this.bots.map((b) => [...b.cage.bag]); }
  /** 1台ふやす */
  add(x: number, z: number, yaw: number, bag?: number[]) {
    const n = this.bots.length, o = this.a.rig('bot' + (n % 4)), basket = this.a.rig('basket'), mark = new THREE.Sprite(this.badge), wheels = o.children.filter((c) => /^(rear|front)/.test(c.name)); mark.scale.setScalar(0.34); mark.visible = false; for (const m of [o, basket]) m.traverse((q) => { if (q instanceof THREE.Mesh) { const k = (q.material as THREE.MeshLambertMaterial).clone(); k.color.multiplyScalar(1.25); q.material = k; } }); this.group.add(o, basket, mark);
    this.bots.push({ n, o, wheels, basket, mark, cage: { p: new THREE.Vector3(x, 0, z), bag: bag ?? CROPS.map(() => 0), coming: 0, cap: 0, on: false, m: basket.matrix }, x, z, yaw, v: 0, path: [], to: '', arm: null, held: false, think: 0.5, block: 0, tries: 0, ghost: 0, lost: 0, bob: n, tug: new Set(), up: 0 });
  }
  /** 朝、畑の前にならべる */
  line(z: number) { let n = 0; for (const b of this.bots) { this.drop(b); for (; n < 14; n++) { const i = (n % 2 ? 1 : -1) * Math.ceil(n / 2) - 1; if (!this.open[bkey(i, 1)]) continue; b.x = bx(i); b.z = z; b.yaw = Math.PI; n++; break; } b.path = []; b.to = ''; b.think = 0.2 + b.n * 0.3; b.cage.coming = 0; } }
  /** 通れる所と、アームの場所を合わせる */
  lay(cells: number[], walk: (i: number, j: number) => boolean, tiles: Map<number, number>) {
    for (let k = 0; k < N; k++) this.open[k] = walk(bi(k), bj(k)) ? 1 : 0;
    for (const a of this.arms.filter((q) => !cells.includes(q.k))) { for (const b of a.line) this.drop(b); this.group.remove(a.o); } this.arms = this.arms.filter((q) => cells.includes(q.k));
    for (const k of cells) {
      let a = this.arms.find((q) => q.k === k); if (!a) { const o = this.a.rig('arm'), x = bx(bi(k)), z = bz(bj(k)); o.position.set(x, 0, z); this.group.add(o); a = { k, x, z, belt: -1, dock: -1, dx: 0, dz: 0, o, parts: this.joints(o), pose: { ...BUSY }, from: { ...BUSY }, step: -1, t: 0, line: [], pop: 0, spill: 0 }; this.arms.push(a); }
      const s = this.site(k, tiles); if (a.step >= 0 && s && (s.belt !== a.belt || s.dock !== a.dock)) this.reset(a); if (!s) { for (const b of [...a.line]) this.drop(b); this.reset(a); } a.belt = s?.belt ?? -1; a.dock = s?.dock ?? -1; if (s) { const [ux, uz] = DIR[s.side]; a.dx = ux; a.dz = uz; if (a.step < 0) a.pose.y = a.from.y = this.face(ux, uz); } this.bend(a.parts, a.pose);
    }
    for (const b of this.bots) { b.path = []; if (b.to !== 'dock') b.to = ''; b.think = Math.min(b.think, 0.1); }
  }
  /** このます目にアームを置いたときの、コンベアの向きと、ルンバがとまるます目 */
  site(k: number, tiles: Map<number, number>) {
    const at = (d: number, n = 1) => bkey(bi(k) + DIR[d][0] * n, bj(k) + DIR[d][1] * n); let best: { belt: number; dock: number; side: number } | null = null, s = -1;
    for (let d = 0; d < 4; d++) { const t = tiles.get(at(d)); if (t === undefined || t % 2 === d % 2) continue; for (const [e, w] of [[(d + 2) % 4, 2], [(d + 1) % 4, 1], [(d + 3) % 4, 1]]) if (this.open[at(e)] && w > s) { s = w; best = { belt: d, dock: at(e), side: e }; } } return best;
  }
  /** 置く前の見本 */
  aim(k: number, ok: boolean) { this.ghost.visible = k >= 0; if (k < 0) return; this.ghost.position.set(bx(bi(k)), 0.01, bz(bj(k))); this.tint.color.set(ok ? '#8dffb0' : '#ff6a5a'); this.tint.emissive.set(ok ? '#1f7a3c' : '#8a1a10'); }
  thump(k: number) { const a = this.arms.find((q) => q.k === k); if (a) a.pop = 1; }
  /** 置いたときの、ぽんとふくらむ動き */
  pops(dt: number) { for (const a of this.arms) { a.pop = Math.max(0, a.pop - dt * 4); a.o.scale.setScalar(1 + Math.sin(a.pop * Math.PI) * 0.2); } }
  /** ぶつかったら、押しもどす */
  push(p: THREE.Vector3) { for (const [x, z, r] of [...this.bots.map((b) => [b.x, b.z, 0.62]), ...this.arms.map((a) => [a.x, a.z, 0.6])]) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) { p.x = x + (dx / d) * r; p.z = z + (dz / d) * r; } } }

  private joints(o: THREE.Object3D) { return ['armTurn', 'armJ0', 'armJ1', 'armJ2'].map((n) => o.getObjectByName(n)!); }
  private face(ux: number, uz: number) { return Math.atan2(-uz, ux); }
  /** 手先が r(横の距離)と h(高さ)に来るように、節を曲げる */
  private bend(j: THREE.Object3D[], s: Pose) {
    const wx = s.r - L3 * Math.cos(s.p), wy = s.h - L3 * Math.sin(s.p) - HIP, d = Math.min(L1 + L2 - 0.002, Math.max(L2 - L1 + 0.002, Math.hypot(wx, wy))), up = Math.atan2(wy, wx), A = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)), a = up + A, b = Math.atan2(d * Math.sin(up) - L1 * Math.sin(a), d * Math.cos(up) - L1 * Math.cos(a));
    j[0].rotation.y = s.y; j[1].rotation.z = a; j[2].rotation.z = b - a; j[3].rotation.set(s.w, 0, s.p - b, 'ZYX');
  }
  private reset(a: Arm) { const b = a.line[0]; if (a.step >= 0 && b) b.held = false; a.step = -1; a.t = 0; a.from = { ...a.pose }; a.pose.w = 0; }
  private drop(b: Bot) { const a = b.arm; if (a) { if (a.line[0] === b) this.reset(a); a.line = a.line.filter((q) => q !== b); } b.arm = null; b.held = false; if (b.to === 'dock') { b.to = ''; b.path = []; } }
  /** 近いほうから探して、hit に当たるます目までの道を返す。まっすぐ進む道を先に選ぶ */
  private find(b: Bot, hit: (k: number) => boolean, you: THREE.Vector3) {
    const P = this.prev, Q = this.queue, s = cell(b.x, b.z), stop = new Set<number>(); P.fill(-1); if (!b.ghost) { for (const o of this.bots) if (o !== b) stop.add(cell(o.x, o.z)); stop.add(cell(you.x, you.z)); }
    let h = 0, t = 0; Q[t++] = s; P[s] = s; const d0 = [0, 1, 2, 3].sort((p, q) => DIR[q][0] * Math.sin(b.yaw) + DIR[q][1] * Math.cos(b.yaw) - DIR[p][0] * Math.sin(b.yaw) - DIR[p][1] * Math.cos(b.yaw))[0];
    while (h < t) {
      const k = Q[h++]; if (hit(k) && (k === s || !stop.has(k))) { const path: number[] = []; for (let e = k; e !== s; e = P[e]) path.unshift(e); return path.length ? path : [k]; }
      const from = P[k] === k ? -1 : P[k], d = from < 0 ? d0 : DIR.findIndex(([x, z]) => bi(from) + x === bi(k) && bj(from) + z === bj(k)), i = bi(k), j = bj(k);
      for (const e of [d, (d + 1) % 4, (d + 3) % 4, (d + 2) % 4]) { const a = i + DIR[e][0], c = j + DIR[e][1]; if (Math.abs(a) > 30 || c < -45 || c > 32) continue; const n = bkey(a, c); if (P[n] >= 0 || !this.open[n] || (stop.has(n) && Math.abs(a - bi(s)) + Math.abs(c - bj(s)) < 5)) continue; P[n] = k; Q[t++] = n; }
    }
    return null;
  }
  /** 次にすることを決める */
  private plan(b: Bot, g: Game, work: boolean, you: THREE.Vector3) {
    const st = g.st, load = sum(b.cage.bag), use = st.cage ? this.arms.filter((a) => a.dock >= 0) : [], taken = new Set(this.bots.filter((o) => o !== b && o.to === 'work').map((o) => o.path[o.path.length - 1])); b.think = 0.35 + Math.random() * 0.2;
    if (b.arm && b.arm.line[0] !== b) {
      // 順番待ち。とまる所のすぐ手前まで来ておく
      const a = b.arm, X = bx(bi(a.dock)), Z = bz(bj(a.dock)), m = Math.hypot(b.x - X, b.z - Z); if (m > 3 || m < 1.4) { const p = this.find(b, (k) => { const d = Math.hypot(bx(bi(k)) - X, bz(bj(k)) - Z); return d > 1.6 && d < 2.9 && Math.hypot(bx(bi(k)) - a.x, bz(bj(k)) - a.z) > 1.9; }, you); if (p) { b.path = p; b.to = 'park'; } } return;
    }
    if (b.arm) { const a = b.arm, p = this.find(b, (k) => k === a.dock, you); if (p) { b.path = p; b.to = 'dock'; b.lost = 0; } else b.lost += b.think; return; }
    const full = load + b.cage.coming >= b.cage.cap; if (use.length && load && full) return this.join(b, use);
    if (work) {
      const ripe = (k: number) => !taken.has(k) && g.under(k).some((i) => g.active(i) && g.ripe(i)), bare = (k: number) => !taken.has(k) && g.under(k).some((i) => g.active(i) && g.crop[i] < 0), p = this.find(b, ripe, you) ?? (st.botSow ? this.find(b, bare, you) : null); if (p) { b.path = p; b.to = 'work'; b.lost = 0; return; }
    }
    if (use.length && load) return this.join(b, use);
    if (this.arms.some((a) => a.dock >= 0 && Math.hypot(bx(bi(a.dock)) - b.x, bz(bj(a.dock)) - b.z) < 1.3)) { const p = this.find(b, (k) => this.arms.every((a) => Math.hypot(bx(bi(k)) - a.x, bz(bj(k)) - a.z) > 2.6), you); if (p) { b.path = p; b.to = 'park'; } } else if (work) { let any = false; for (const i of g.cells()) if (g.ripe(i)) { any = true; break; } b.lost = any && !this.open[cell(b.x, b.z)] ? b.lost + b.think : 0; }
  }
  private join(b: Bot, use: Arm[]) { const f = (a: Arm) => Math.hypot(a.x - b.x, a.z - b.z) + a.line.length * 7; b.arm = use.reduce((p, a) => (f(a) < f(p) ? a : p)); b.arm.line.push(b); b.think = 0; }

  update(dt: number, g: Game, work: boolean, you: THREE.Vector3, belts: Belts, items: Items, h: RobotHooks) {
    this.pops(dt); for (const b of this.bots) this.drive(b, dt, g, work, you, h); for (const a of this.arms) this.serve(a, dt, g.st, belts, items, h);
    for (const b of this.bots) {
      const st = g.st, s = 1 + Math.sin(Math.max(0, b.up) * Math.PI) * 0.25; b.up = Math.max(0, b.up - dt * 3); b.o.position.set(b.x, Math.abs(Math.sin(b.bob)) * 0.016 + (b.tug.size ? Math.sin(g.now * 55) * 0.008 : 0), b.z); b.o.rotation.set(b.tug.size ? -0.05 : 0, b.yaw, Math.sin(b.bob * 0.7) * 0.012); b.o.scale.set(1 / s, s, 1 / s);
      b.basket.visible = st.cage > 0; b.cage.cap = st.cage; if (!b.held) { b.basket.position.set(b.x, SEAT + HANG + b.o.position.y, b.z); b.basket.rotation.set(0, b.yaw + Math.PI / 2, 0); } b.basket.updateMatrix(); b.cage.p.set(b.x, SEAT - 0.25, b.z);
      b.mark.visible = b.lost > 2; b.mark.position.set(b.x, 1.25 + Math.sin(g.now * 4) * 0.05, b.z);
    }
    items.cages = g.st.cage ? this.cages : [];
  }
  private drive(b: Bot, dt: number, g: Game, work: boolean, you: THREE.Vector3, h: RobotHooks) {
    const st = g.st; b.think -= dt; b.ghost = Math.max(0, b.ghost - dt); if (b.held) { b.v = 0; return; }
    const usable = st.cage > 0 && this.arms.some((a) => a.dock >= 0); b.cage.on = usable && !b.arm && sum(b.cage.bag) + b.cage.coming < st.cage;
    if (!b.path.length && b.think <= 0 && !(b.arm && b.to === 'dock')) this.plan(b, g, work, you);
    // 前の刃に当たった株を、2つずつ引く
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), now = new Set<number>(); let bare = -1;
    if (work && b.to === 'work') g.near(b.x + fx * 0.2, b.z + fz * 0.2, 0.52, (i) => { if (now.size < 2 && g.ripe(i)) now.add(i); else if (g.crop[i] < 0) bare = i; });
    for (const i of b.tug) if (!now.has(i)) h.pull(i, 0, 0); b.tug = now; const full = usable && !b.cage.on;
    if (full && now.size) { b.path = []; b.to = ''; b.think = Math.min(b.think, 0); b.tug = new Set(); for (const i of now) h.pull(i, 0, 0); }
    else for (const i of now) {
      const need = CROPS[g.crop[i]].tug; g.tug[i] += st.botP * dt * (0.8 + Math.random() * 0.4); if (Math.random() < dt * 5) h.sfx('cut', 0.3, 1.1, b.x, b.z);
      if (g.tug[i] >= need) { now.delete(i); b.up = Math.max(b.up, 0.5); h.pluck(i, -fx * 1.3 + (Math.random() - 0.5) * 0.8, -fz * 1.3 + (Math.random() - 0.5) * 0.8, b.cage.on ? b.cage : null); h.sfx('pop', 0.5, 0.95 + Math.random() * 0.3, b.x, b.z); if (st.botSow) h.plant(i); } else h.pull(i, Math.min(1, g.tug[i] / need) * 0.2, 0.55);
    }
    if (st.botSow && bare >= 0 && work) h.plant(bare);
    // 道をたどる
    let tx = b.x, tz = b.z, go = false; if (b.path.length) { const k = b.path[0]; tx = bx(bi(k)); tz = bz(bj(k)); go = true; const d = Math.hypot(tx - b.x, tz - b.z); if (d < 0.14 || (d < 0.4 && b.path.length > 1 && (tx - b.x) * fx + (tz - b.z) * fz < 0)) { b.path.shift(); b.tries = 0; go = b.path.length > 0; if (go) { tx = bx(bi(b.path[0])); tz = bz(bj(b.path[0])); } else if (b.to !== 'dock') { b.think = Math.min(b.think, 0.02); if (b.to === 'park') { b.to = ''; b.think = b.arm ? 0.1 : 1; } } } }
    const a = b.arm; if (!go && a && b.to === 'dock') {
      // アームの前に、正面を向けてぴったりとまる
      const px = a.x + a.dx * DOCK, pz = a.z + a.dz * DOCK, e = 1 - Math.exp(-dt * 6), dy = turn(Math.atan2(-a.dx, -a.dz) - b.yaw); b.x += (px - b.x) * e; b.z += (pz - b.z) * e; b.yaw += Math.max(-dt * 5, Math.min(dt * 5, dy)); b.v = 0; if (Math.hypot(px - b.x, pz - b.z) < 0.03 && Math.abs(dy) < 0.03 && a.step < 0 && a.line[0] === b && !b.cage.coming) { a.step = 0; a.t = 0; a.from = { ...a.pose }; } return;
    }
    let want = 0; if (go) {
      const dy = turn(Math.atan2(tx - b.x, tz - b.z) - b.yaw), r = dt * 4.5 * Math.max(1, st.botV); b.yaw += Math.max(-r, Math.min(r, dy)); want = Math.abs(dy) < 0.5 ? st.botV * (b.to === 'work' && b.path.length < 3 ? 1 : 2.3) : 0; if (now.size) want = 0;
      // 前に人や仲間がいたら待って、道を選びなおす
      const near = (x: number, z: number, m: number) => { const ox = x - b.x, oz = z - b.z, d = Math.hypot(ox, oz); return d < m && ox * fx + oz * fz > d * 0.55; };
      if (!b.ghost && (near(you.x, you.z, 1.05) || this.bots.some((o) => o !== b && near(o.x, o.z, 1.25)))) { want = 0; b.block += dt; if (b.block > 0.5 + b.n * 0.3) { b.block = 0; b.path = []; b.think = 0; if (b.to !== 'dock') b.to = ''; if (++b.tries > 4) { b.ghost = 1.6; b.tries = 0; } } } else b.block = Math.max(0, b.block - dt);
    }
    b.v += (want - b.v) * Math.min(1, dt * 9); b.x += Math.sin(b.yaw) * b.v * dt; b.z += Math.cos(b.yaw) * b.v * dt; b.bob += b.v * dt * 9; for (const w of b.wheels) w.rotation.x += (b.v / (w.name.startsWith('rear') ? 0.135 : 0.106)) * dt;
  }
  /** アームの1回分。かごをつかむ → 持ち上げる → コンベアの上でひっくり返す → もどす */
  private serve(a: Arm, dt: number, st: Stats, belts: Belts, items: Items, h: RobotHooks) {
    const b = a.line[0], grab = SEAT + HANG, home = this.face(a.dx, a.dz), over = a.belt < 0 ? home : home + turn(this.face(DIR[a.belt][0], DIR[a.belt][1]) - home);
    const S: [number, Pose][] = [[0.55, { y: home, r: DOCK, h: grab, p: -35 * D, w: 0 }], [0.4, { y: home, r: 0.92, h: 1.24, p: -30 * D, w: 0 }], [0.65, { y: over, r: 0.92, h: 1.2, p: -14 * D, w: 0 }], [0.4, { y: over, r: 0.92, h: 1.04, p: -8 * D, w: 2.35 }], [0.55, { y: over, r: 0.92, h: 1.06, p: -8 * D, w: 2.5 }], [0.3, { y: over, r: 0.92, h: 1.2, p: -14 * D, w: 0 }], [0.6, { y: home, r: 0.92, h: 1.24, p: -30 * D, w: 0 }], [0.4, { y: home, r: DOCK, h: grab, p: -35 * D, w: 0 }]];
    a.t += dt * st.armV; let to: Pose = { ...BUSY, y: home }, T = 0.6; if (a.step >= 0) [T, to] = S[a.step]; const e = ease(Math.min(1, a.t / T)), L = (k: keyof Pose) => a.from[k] + (to[k] - a.from[k]) * e; a.pose = { y: L('y'), r: L('r'), h: L('h'), p: L('p'), w: L('w') }; this.bend(a.parts, a.pose);
    if (a.step < 0 || !b) return;
    const p = a.pose, ux = Math.cos(p.y), uz = -Math.sin(p.y), x = a.x + ux * p.r, z = a.z + uz * p.r;
    if (b.held) { b.basket.position.set(x, p.h, z); b.basket.quaternion.setFromAxisAngle(new THREE.Vector3(ux * Math.cos(p.p), Math.sin(p.p), uz * Math.cos(p.p)), p.w).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.y)); }
    // ひっくり返っているあいだ、少しずつこぼれる
    if ((a.step === 3 && p.w > 1.5) || a.step === 4) {
      const [bx0, bz0] = [Math.abs(DIR[a.belt][1]), Math.abs(DIR[a.belt][0])], one = Math.max(1, Math.ceil(st.cage / 26)); a.spill += dt * st.armV * (st.cage / one) * 1.5; if (a.step === 4 && a.t >= T) a.spill = 99;
      for (; a.spill >= 1; a.spill--) { const c = b.cage.bag.findIndex((n) => n > 0); if (c < 0) { a.spill = 0; break; } const n = Math.min(one, b.cage.bag[c]), s = (Math.random() - 0.5) * 0.7, w = (Math.random() - 0.5) * 0.3, cxx = a.x + DIR[a.belt][0] * CELL, czz = a.z + DIR[a.belt][1] * CELL; b.cage.bag[c] -= n; items.spawn(c, cxx + bx0 * s + bz0 * w, TOP + 0.42 + Math.random() * 0.15, czz + bz0 * s + bx0 * w, new THREE.Vector3(0, -0.4, 0), 0, n, true); if (Math.random() < 0.5) h.sfx('pop', 0.35, 0.8 + Math.random() * 0.3, a.x, a.z); }
    }
    if (a.t < T) return; a.t = 0; a.from = { ...a.pose };
    if (a.step === 0) { b.held = true; h.sfx('cut', 0.6, 0.6, a.x, a.z); } if (a.step === 2) { a.spill = 1; h.sfx('poof', 0.4, 1.2, a.x, a.z); } if (a.step === 1 || a.step === 5) h.sfx('wind', 0.35, 0.8, a.x, a.z);
    if (++a.step >= S.length) { a.step = -1; b.held = false; b.up = 0.6; h.sfx('cut', 0.5, 0.75, a.x, a.z); a.line.shift(); b.arm = null; b.to = ''; b.path = []; b.think = 0; }
  }
}
