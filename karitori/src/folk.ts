import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from './assets';
import type { Belts } from './belts';
import { wounded, type Wound } from './blood';
import type { Sfx } from './audio';
import { BH, BW, CELL, CROPS, DIR, OI, OJ, PIT, WAGES, aged, bi, bj, bkey, bx, bz, goldOut } from './data';
import ICONS from './icons.json';
import { toss, type Items } from './items';
import type { Cage } from './robots';
import { cx, cz, type Game } from './state';
import { DOOR } from './world';

export type FolkHooks = { pluck(i: number, cage: Cage): void; plant(i: number): void; ground(x: number, z: number): number; /** 農夫に頭突きされた */ ram(dx: number, dz: number): void; /** なぐられた所から、血がとぶ。teeth: とれた歯の数 */ bleed(x: number, y: number, z: number, dx: number, dz: number, n: number, pow: number, teeth: number): void; /** 1つぶたれる / たおれた頭の下にひろがる */ drip(x: number, y: number, z: number): void; pool(x: number, z: number): void; sfx(n: Sfx, vol: number, rate: number, x: number, z: number): void };
/** ぶたれたり、飛ばされたりしたあとの動き。reel: ぶたれてよろける / drop: なぐりたおされて、その場にたおれていく / fly: 飛んでいる / down: のびている / pit: 穴の底 / up: 起きあがる / mad: 怒って追いかけてくる */
type Hit = { s: 'reel' | 'drop' | 'fly' | 'down' | 'pit' | 'up' | 'mad'; t: number; y: number; vx: number; vy: number; vz: number; /** 体のかたむき */ a: number; /** 1秒に回る角度 */ w: number; /** 飛びおわりのかたむき */ end: number; /** -1 あおむけ / 1 うつぶせ */ face: number; /** どちらの手でなぐられたか(1 右 / -1 左) */ side: number };
type Pose = 'run' | 'dig' | 'idle' | 'bag';
type Man = { n: number; o: THREE.Group; mix: THREE.AnimationMixer; act: Record<Pose, THREE.AnimationAction>; cur: Pose; mesh: THREE.SkinnedMesh[]; hand: THREE.Object3D; sack: THREE.Object3D; mark: THREE.Sprite; cage: Cage; look: number; x: number; z: number; yaw: number; v: number; path: [number, number][]; to: 'work' | 'dump' | 'post' | 'home' | ''; goal: number; think: number; /** 腕の動きの残りと、その長さ */ dig: number; len: number; did: boolean; pour: { k: number; n: number; x: number; y: number; z: number } | null; away: boolean; hit: Hit | null; /** 今日飛ばされた回数 */ hits: number; head: THREE.Object3D; hat: THREE.Object3D; nose: THREE.Object3D; /** 動きをつける前の、頭と帽子 */ rest: { q: THREE.Quaternion; h: THREE.Vector3 } | null; /** 顔の傷 */ wound: Wound; skin: THREE.Material[]; mad: THREE.Material[]; /** つづけてなぐられた数と、最後からの秒 */ combo: number; ago: number; /** 鼻血がたれる残りの秒と、次の1つぶまで */ leak: number; next: number };
/** 飛ばされたときの重力 */
const FALL = 13;
const bone = (o: THREE.Object3D, n: string) => { let r = o; o.traverse((b) => { if (b.name.startsWith(n + '_')) r = b; }); return r; };
const N = BW * BH, sum = (l: number[]) => l.reduce((a, b) => a + b, 0), turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), cell = (x: number, z: number) => bkey(Math.round(x / CELL), Math.round((z - bz(0)) / CELL));
const TALL = 1.35 / 230;
/** 仕事の内容ごとの、走る速さ・一度に抜く数・手の届く広さ・腕ひと振りの秒 */
const V = [2.2, 2.9, 3.8, 5.4], GRAB = [0, 11, 26, 64], WIDE = [0.7, 1, 1.35, 1.95], SWING = [0.8, 0.8, 0.62, 0.48];
/** 1日に行ったり来たりする回数 */
const TRIPS = 6;
/** 何回飛ばされるごとに、怒って追いかけてくるか */
const TEMPER = 3;
/** つづけて何発でたおれるか */
const DOWN = 3;
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
/** 服の色。仕事の内容ごとに、緑の色あいをずらす */
const HUE = [0, 0, 112, -86, 165];

/** 雇った農夫 */
export class Folk {
  readonly group = new THREE.Group(); men: Man[] = []; private a: Assets; private open = new Uint8Array(N); private lane: number[] = []; /** 流れているコンベアのとなり */ private beside = new Set<number>(); private prev = new Int32Array(N); private queue = new Int32Array(N); private mats: THREE.MeshLambertMaterial[]; private badge: THREE.SpriteMaterial; private red: THREE.MeshLambertMaterial[]; private dizzy: THREE.Group[] = []; private spin: THREE.Mesh;
  /** spin: のびているとき、頭の上を回る物 */
  constructor(a: Assets, spin: THREE.Mesh) {
    this.a = a; this.spin = spin; let map: THREE.Texture | null = null; a.folk.scene.traverse((o) => { if (o instanceof THREE.Mesh) map = (o.material as THREE.MeshLambertMaterial).map; }); this.mats = HUE.map((h) => new THREE.MeshLambertMaterial({ map: h ? dye(map!, h) : map })); this.red = this.mats.map((m) => { const k = m.clone(); k.color.set('#ff8a70'); return k; });
    const c = document.createElement('canvas'); c.width = c.height = 96; const k = c.getContext('2d')!; k.fillStyle = '#0f192c'; k.beginPath(); k.arc(48, 48, 46, 0, 7); k.fill(); k.fillStyle = '#ffd36b'; k.beginPath(); k.arc(48, 48, 38, 0, 7); k.fill(); k.translate(18, 18); k.scale(60 / 512, 60 / 512); k.fillStyle = '#0f192c'; k.fill(new Path2D((ICONS as Record<string, string>).coins)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.badge = new THREE.SpriteMaterial({ map: t });
  }
  /** 1人ぶんの体。job: 仕事の内容(服の色が変わる) */
  body(job = -1, pose: Pose = 'idle', at = 0.4) { const o = clone(this.a.folk.scene) as THREE.Group; o.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = this.mats[job + 1]; m.frustumCulled = false; m.castShadow = true; } }); const mix = new THREE.AnimationMixer(o); mix.clipAction(this.clip(pose)).play(); mix.update(at); o.scale.setScalar(TALL); o.updateMatrixWorld(true); return o; }
  private clip(p: Pose) { const n = { run: 'Run_01', dig: 'Digging', idle: 'Idle_01', bag: 'RunWithBag_01' }[p]; return this.a.folk.animations.find((c) => c.name.endsWith('|' + n))!; }
  get cages() { return this.men.map((m) => m.cage); }
  bags() { return this.men.map((m) => [...m.cage.bag]); }
  empty() { for (const m of this.men) { m.cage.bag = CROPS.map(() => 0); m.cage.coming = 0; m.pour = null; } }
  /** 人数をそろえる */
  set(n: number) {
    while (this.men.length > n) this.group.remove(this.men[this.men.length - 1].o, this.men[this.men.length - 1].sack, this.dizzy.pop()!, this.men.pop()!.mark);
    while (this.men.length < n) {
      const k = this.men.length, o = new THREE.Group(), b = this.body(), mesh: THREE.SkinnedMesh[] = [], mix = new THREE.AnimationMixer(b), act = {} as Man['act'], sack = this.a.make('sack'), mark = new THREE.Sprite(this.badge), wound: Wound = { value: new THREE.Vector4() }; o.add(b); b.traverse((m) => { if (m instanceof THREE.SkinnedMesh) mesh.push(m); }); for (const p of ['run', 'dig', 'idle', 'bag'] as Pose[]) act[p] = mix.clipAction(this.clip(p)); act.idle.play(); act.idle.time = k * 1.3; mark.scale.setScalar(0.36); mark.visible = sack.visible = false; this.group.add(o, sack, mark);
      const ring = new THREE.Group(); for (let i = 0; i < 3; i++) { const c = this.spin.clone(); c.scale.setScalar(0.62); c.position.set(Math.cos(i * 2.094) * 0.4, 0, Math.sin(i * 2.094) * 0.4); c.rotation.set(0.5, -i * 2.094, 1.2); ring.add(c); } ring.visible = false; this.group.add(ring); this.dizzy.push(ring);
      this.men.push({ n: k, o, mix, act, cur: 'idle', mesh, hand: b.getObjectByName('HandR_018') ?? b.getObjectByName('Hand.R_018') ?? b, sack, mark, cage: { p: new THREE.Vector3(), bag: CROPS.map(() => 0), age: aged(), coming: 0, cap: 0, on: false, hide: true, wide: 1.35, m: new THREE.Matrix4() }, look: -2, x: 0, z: 0, yaw: 0, v: 0, path: [], to: '', goal: -1, think: 0.5, dig: 0, len: 1, did: true, pour: null, away: false, hit: null, hits: 0, head: bone(b, 'HeadC'), hat: bone(b, 'HatC'), nose: bone(b, 'NoseC'), rest: null, wound, skin: this.mats.map((e) => wounded(e, this.a.tex.blood, wound)), mad: this.red.map((e) => wounded(e, this.a.tex.blood, wound)), combo: 0, ago: 9, leak: 0, next: 0 });
    }
    this.line();
  }
  /** 小屋の前の、立つ場所 */
  private post(n: number): [number, number] { return [DOOR.x + 2.5 + n * 1.05, DOOR.z - 1.5 + n * 0.35]; }
  /** 朝、小屋の前にならぶ */
  line() { for (const m of this.men) { this.loose(m); [m.x, m.z] = this.post(m.n); m.yaw = -0.35; m.path = []; m.to = ''; m.goal = -1; m.think = 1 + m.n * 0.5; m.dig = 0; m.did = true; m.pour = null; m.away = false; m.hit = null; m.hits = m.combo = m.leak = 0; m.wound.value.set(0, 0, 0, 0); m.o.rotation.set(0, m.yaw, 0); this.dizzy[m.n].visible = false; m.v = 0; m.o.visible = true; } }
  /** 通れるます目。コンベアは、またいで通る。flow: 穴まで流れるコンベア */
  lay(walk: (i: number, j: number) => boolean, flow: number[]) { for (let k = 0; k < N; k++) this.open[k] = walk(bi(k), bj(k)) ? 1 : 0; this.lane = flow; this.beside = new Set(flow.flatMap((e) => DIR.map(([x, z]) => bkey(bi(e) + x, bj(e) + z)))); for (const m of this.men) { m.path = []; if (m.to !== 'home') { m.to = ''; m.goal = -1; } } }
  /** 見ている農夫 */
  look(eye: THREE.Vector3, fwd: THREE.Vector3) { let r = -1, best = 0.9; for (const m of this.men) { if (m.away || m.hit) continue; const x = m.x - eye.x, y = 0.75 - eye.y, z = m.z - eye.z, d = Math.hypot(x, y, z), c = (x * fwd.x + y * fwd.y + z * fwd.z) / d; if (d < 2.9 && c > best) { best = c; r = m.n; } } return r; }
  /** なぐって届く農夫。視線が体に当たっているか */
  reach(eye: THREE.Vector3, f: THREE.Vector3, far = 2.3) {
    let r = -1, best = far; for (const m of this.men) {
      if (m.away || (m.hit && m.hit.s !== 'reel' && m.hit.s !== 'mad')) continue; const x = m.x - eye.x, z = m.z - eye.z, h = Math.hypot(f.x, f.z) || 1, a = (x * f.x + z * f.z) / h; if (a <= 0 || a > best) continue;
      const side = Math.abs(x * f.z - z * f.x) / h, y = eye.y + (f.y / h) * a, gy = m.o.position.y; if (side < 0.42 && y > gy - 0.25 && y < gy + 2) { best = a; r = m.n; }
    } return r;
  }
  /** なぐる。頭がふられてよろける。つづけて3発で、その場にたおれる。side: 右手 1 / 左手 -1。たおれたら 2 を返す */
  slap(n: number, dx: number, dz: number, h: FolkHooks, side = 1) {
    const m = this.men[n]; if (!m || m.away || (m.hit && m.hit.s !== 'reel' && m.hit.s !== 'mad')) return 0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; m.combo = m.ago < 1.7 ? m.combo + 1 : 1; m.ago = 0; const down = m.combo >= DOWN, back = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw) > 0.25 ? 1 : -1;
    this.loose(m); m.hit = { s: down ? 'drop' : 'reel', t: 0, y: m.o.position.y, vx: dx, vy: 0, vz: dz, a: 0, w: 0, end: 0, face: back, side }; m.v = 0; m.dig = 0; m.did = true; m.pour = null; this.hurt(m, side, down ? 1.5 : 1); m.nose.getWorldPosition(v0);
    // しぶきは、なぐった手の反対がわへ飛ぶ
    const sx = dz * side * 0.7 + dx, sz = -dx * side * 0.7 + dz, r = Math.hypot(sx, sz); h.bleed(v0.x, v0.y, v0.z, sx / r, sz / r, down ? 60 : 24, down ? 4.6 : 3, down ? 2 : 0);
    if (down) { m.combo = 0; m.hits++; m.path = []; m.to = ''; m.goal = -1; h.sfx('crack', 1, 0.95 + Math.random() * 0.08, m.x, m.z); h.sfx('ouch3', 0.75, 0.92, m.x, m.z); } else { h.sfx(m.combo % 2 ? 'sock1' : 'sock2', 1, 0.94 + Math.random() * 0.12, m.x, m.z); h.sfx((['ouch1', 'ouch2', 'ouch4'] as const)[Math.floor(Math.random() * 3)], 0.6, 0.94 + Math.random() * 0.12, m.x, m.z); } return down ? 2 : 1;
  }
  /** 血を見せるか */ gore = true;
  /** 顔に傷をつける */
  private hurt(m: Man, side: number, k: number) { if (!this.gore) return; const w = m.wound.value, up = (v: number, a: number) => Math.min(1, v + a * k); w.x = up(w.x, 0.34); if (side > 0) w.z = up(w.z, 0.5); else w.y = up(w.y, 0.5); if (k > 1) w.w = up(w.w, 0.45); m.leak = 9 * k; }
  /** 骨を、世界の向きで回す */
  private tip(b: THREE.Object3D, axis: THREE.Vector3, a: number) { b.parent!.getWorldQuaternion(q0); q1.setFromAxisAngle(axis, a); q2.copy(q0).invert().multiply(q1).multiply(q0); b.quaternion.premultiply(q2); }
  /** 頭のふれ。1コマごとに、もとの形へもどしてから足す */
  private loose(m: Man) { if (!m.rest) return; m.head.quaternion.copy(m.rest.q); m.hat.position.copy(m.rest.h); m.head.scale.setScalar(1); m.rest = null; }
  private whip(m: Man, q: Hit, k: number) {
    m.rest = { q: m.head.quaternion.clone(), h: m.hat.position.clone() }; const t = q.t, a = k * Math.min(1, t / 0.035) * Math.exp(-4.6 * t) * Math.cos(8.5 * t), sq = Math.exp(-16 * t) * k; m.o.updateMatrixWorld(true);
    this.tip(m.head, v1.set(0, 1, 0), 0.95 * a * q.side); this.tip(m.head, v1.set(q.vz, 0, -q.vx).normalize(), 0.75 * a); m.head.scale.set(1 + 0.16 * sq, 1 - 0.13 * sq, 1 + 0.05 * sq); // なぐられたしゅんかん、頭がつぶれる
    if (t < 0.45) { const up = Math.sin((t / 0.45) * Math.PI) * 0.26 * k; m.hat.position.addScaledVector(v0.copy(m.rest.h).normalize(), up * m.rest.h.length()); } m.o.updateMatrixWorld(true);
  }
  /** 吹き飛ばす。(dx, dz): 向き / power: 1.4 ハンマー 〜 3 爆弾 / flip: 宙返りの数。袋の中身は、その場にこぼれる */
  knock(n: number, dx: number, dz: number, power: number, flip: number, items: Items, h: FolkHooks) {
    const m = this.men[n]; if (!m || m.away || m.hit?.s === 'pit') return; const l = Math.hypot(dx, dz) || 1, c = m.cage, y = m.hit?.y ?? m.o.position.y; dx /= l; dz /= l;
    const up = 2.6 + power * 1.5, go = 2.4 + power * 1.7; m.hits++; m.hit = { s: 'fly', t: 0, y: y + 0.02, vx: dx * go, vy: up, vz: dz * go, a: 0, w: 0, end: -Math.PI / 2 - flip * Math.PI * 2, face: -1, side: 1 }; this.loose(m); this.hurt(m, Math.random() < 0.5 ? 1 : -1, power / 1.6); h.bleed(m.x, y + 1, m.z, dx, dz, Math.round(14 * power), 1.6 + power, 0); m.hit.w = m.hit.end / Math.max(0.35, (2 * up) / FALL); if (this.dizzy[n]) this.dizzy[n].visible = false;
    m.yaw = Math.atan2(-dx, -dz); m.path = []; m.to = ''; m.goal = -1; m.dig = 0; m.did = true; m.pour = null; m.v = 0; c.on = false;
    c.bag.forEach((k, e) => { const q = Math.max(1, Math.ceil(k / 8)); for (let i = k; i > 0; i -= q) { const a = Math.random() * 6.283, v = 1 + Math.random() * 1.6; items.spawn(e, m.x, y + 0.7, m.z, new THREE.Vector3(Math.cos(a) * v + dx * 1.5, 2 + Math.random() * 2, Math.sin(a) * v + dz * 1.5), 0, Math.min(q, i), false, c.age[e], goldOut(c.bag, e, Math.min(q, i), i)); } c.bag[e] = 0; });
    h.sfx('punch', 1, 0.85, m.x, m.z);
  }
  /** まわりの農夫をまとめて吹き飛ばす。dir があればその向き、なければ外へ */
  blast(x: number, z: number, r: number, power: number, items: Items, h: FolkHooks, dir?: { x: number; z: number }) { let n = 0; for (const m of this.men) { const dx = m.x - x, dz = m.z - z, d = Math.hypot(dx, dz); if (d > r || m.away) continue; this.knock(m.n, dir ? dir.x : dx || 0.01, dir ? dir.z : dz, power * (1 - (0.35 * d) / r), 1, items, h); n++; } return n; }
  /** 飛ばされてから、仕事にもどるまで */
  private tumble(m: Man, dt: number, you: THREE.Vector3, h: FolkHooks, belts: Belts) {
    this.loose(m); const q = m.hit!, gy = belts.at(m.x, m.z) >= 0 ? 0.3 : h.ground(m.x, m.z), wet = belts.inPit(m.x, m.z); q.t += dt;
    if (q.s === 'reel') { // 打たれた向きへ体がのけぞって、ゆれながらもどる
      if (q.t < 0.2) this.nudge(m, q.vx * dt * 1.7, q.vz * dt * 1.7); this.play(m, 'idle'); m.mix.update(dt); this.show(m, h, q.t, belts); const a = 0.5 * Math.min(1, q.t / 0.05) * Math.exp(-4.2 * q.t) * Math.cos(9 * q.t), f = q.vx * Math.sin(m.yaw) + q.vz * Math.cos(m.yaw), r = q.vx * Math.cos(m.yaw) - q.vz * Math.sin(m.yaw);
      m.o.rotation.order = 'YXZ'; m.o.rotation.set(a * f, m.yaw, -a * r); this.whip(m, q, 1); if (q.t > 0.8) { this.loose(m); m.hit = null; } return;
    }
    if (q.s === 'drop') { // 足を軸に、棒のようにたおれる
      const T = 0.52, was = Math.abs(Math.sin(q.a)); m.yaw += turn(Math.atan2(q.vx * q.face, q.vz * q.face) - m.yaw) * Math.min(1, dt * 16); q.y = gy; const e = Math.min(1, q.t / T); q.a = (Math.PI / 2) * q.face * e ** 2.2; const go = 0.72 * (Math.abs(Math.sin(q.a)) - was) + dt * 1.5 * (1 - e); this.nudge(m, q.vx * go, q.vz * go); this.play(m, 'idle'); m.mix.update(dt * 0.3); this.lie(m, q); this.whip(m, q, 1.5);
      if (e >= 1) { q.s = 'down'; q.t = -0.9; q.a = (Math.PI / 2) * q.face; h.sfx('thud', 1, 0.7, m.x, m.z); m.nose.getWorldPosition(v0); h.pool(v0.x, v0.z); h.bleed(v0.x, gy + 0.15, v0.z, q.vx, q.vz, 10, 1.8, 0); this.fell(m.x, m.z); } return;
    }
    if (q.s === 'fly') {
      q.vy -= FALL * dt; q.y += q.vy * dt; q.a = Math.max(q.end, q.a + q.w * dt); const x = m.x + q.vx * dt, z = m.z + q.vz * dt, free = (a: number, b: number) => this.open[cell(a, b)] || belts.inPit(a, b, 0.5);
      if (free(x, z) || !free(m.x, m.z)) { m.x = x; m.z = z; } else { q.vx *= -0.45; q.vz *= -0.45; }
      if (q.y < (wet ? -4 : -0.5)) { q.s = 'pit'; q.t = 0; h.sfx('poof', 0.9, 0.5, m.x, m.z); }
      else if (!wet && q.y <= gy && q.vy < 0) { q.y = gy; if (q.vy < -3.4) { q.vy *= -0.32; q.vx *= 0.5; q.vz *= 0.5; q.a = q.end; h.sfx('thud', 0.7, 0.8, m.x, m.z); } else { q.s = 'down'; q.t = 0; q.a = -Math.PI / 2; h.sfx('thud', 0.45, 0.75, m.x, m.z); } }
    } else if (q.s === 'pit') { // 穴に落ちたら、しばらくして投げ返される
      if (q.t > 0.9 || !belts.open) { const s = Math.random() < 0.5 ? -1 : 1, a = s * (0.5 + Math.random() * 0.5); m.x = PIT.x; m.z = PIT.z; Object.assign(q, { s: 'fly', t: 0, y: 0.2, vx: Math.sin(a) * 3.4, vy: 8.6, vz: -Math.cos(a) * 3.4, a: 0, end: -Math.PI * 4.5, w: (-Math.PI * 4.5 * FALL) / 17.2 }); m.yaw = Math.atan2(-q.vx, -q.vz); h.sfx('poof', 1, 0.9, m.x, m.z); h.sfx('wind', 0.6, 1.2, m.x, m.z); }
    } else if (q.s === 'down') { q.y = gy; if (q.t > 1.7) { q.s = 'up'; q.t = 0; } }
    else if (q.s === 'up') { q.y = gy; q.a = (Math.PI / 2) * q.face * (1 - Math.min(1, q.t / 0.45)) ** 2; if (q.t > 0.45) m.yaw += turn(Math.atan2(you.x - m.x, you.z - m.z) - m.yaw) * Math.min(1, dt * 9); if (q.t > 1.25) { if (m.hits % TEMPER === 0) { q.s = 'mad'; q.t = 0; h.sfx('wind', 0.7, 0.8, m.x, m.z); } else { m.hit = null; m.think = 0.1; } } }
    else { // 怒って走ってきて、頭突き
      q.y = gy; const dx = you.x - m.x, dz = you.z - m.z, d = Math.hypot(dx, dz) || 1; m.yaw += turn(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * 10); const k = Math.min(5.6 * dt, d), x = m.x + Math.sin(m.yaw) * k, z = m.z + Math.cos(m.yaw) * k; if (this.open[cell(x, z)]) { m.x = x; m.z = z; } else if (this.open[cell(x, m.z)]) m.x = x; else if (this.open[cell(m.x, z)]) m.z = z;
      if (d < 0.85) { h.ram(dx / d, dz / d); m.hit = null; m.think = 0.8; } else if (q.t > 7) { m.hit = null; m.think = 0.2; }
    }
    this.play(m, m.hit && (q.s === 'fly' || q.s === 'mad') ? 'run' : 'idle', q.s === 'fly' ? 3 : q.s === 'mad' ? 1.9 : q.s === 'down' ? 0.25 : 1); m.mix.update(dt); this.lie(m, q);
  }
  /** 人がたおれて、地面がゆれた */ fell: (x: number, z: number) => void = () => {};
  /** 体のまんなかを軸に、たおれた形にする */
  private lie(m: Man, q: Hit) {
    const mid = 0.72 - 0.5 * Math.abs(Math.sin(q.a)) * (q.s === 'fly' && q.y > 0.6 ? 0 : 1), sin = Math.sin(q.a), cos = Math.cos(q.a); m.o.rotation.order = 'YXZ'; m.o.rotation.set(q.a, m.yaw, 0); m.o.position.set(m.x - Math.sin(m.yaw) * sin * 0.72, q.y + mid - cos * 0.72, m.z - Math.cos(m.yaw) * sin * 0.72); m.o.visible = q.s !== 'pit'; m.sack.visible = false; m.mark.visible = false; m.cage.p.set(m.x, 0.6, m.z);
    const r = this.dizzy[m.n]; r.visible = q.s === 'down' || (q.s === 'up' && q.t < 0.5); if (r.visible) { r.position.set(m.x + Math.sin(m.yaw) * sin * 0.85, q.y + 0.55 + cos * 0.95, m.z + Math.cos(m.yaw) * sin * 0.85); r.rotation.y += 0.09; } m.o.updateMatrixWorld(true);
  }
  /** つまずかないように、わきへどく */
  shove(x: number, z: number, r: number) { for (const m of this.men) { const dx = m.x - x, dz = m.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) this.nudge(m, (dx / d) * (r - d), (dz / d) * (r - d)); } }
  private nudge(m: Man, dx: number, dz: number) { if (this.open[cell(m.x + dx, m.z + dz)]) { m.x += dx; m.z += dz; } }

  /** 近いほうから探して、hit に当たるます目までの道 */
  private find(m: Man, hit: (k: number) => boolean, max = N) {
    const P = this.prev, Q = this.queue, s = cell(m.x, m.z); P.fill(-1); let h = 0, t = 0; Q[t++] = s; P[s] = s;
    while (h < t && h < max) {
      const k = Q[h++]; if (hit(k)) { const l: number[] = []; for (let e = k; e !== s; e = P[e]) l.push(e); return { k, path: this.straight(m, l.reverse()) }; }
      for (let d = 0; d < 4; d++) { const a = bi(k) + DIR[d][0], c = bj(k) + DIR[d][1]; if (Math.abs(a) > OI - 2 || c < 2 - OJ || c > BH - OJ - 2) continue; const n = bkey(a, c); if (P[n] >= 0 || !this.open[n]) continue; P[n] = k; Q[t++] = n; }
    }
    return null;
  }
  /** まっすぐ行ける所は、角をはぶく */
  private straight(m: Man, l: number[]) { const r: [number, number][] = []; let x = m.x, z = m.z; for (let i = 0; i < l.length; ) { let j = i; for (let e = Math.min(l.length - 1, i + 24); e > i; e--) if (this.clear(x, z, bx(bi(l[e])), bz(bj(l[e])))) { j = e; break; } x = bx(bi(l[j])); z = bz(bj(l[j])); r.push([x, z]); i = j + 1; } return r; }
  private clear(x0: number, z0: number, x1: number, z1: number) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.3), ux = (-(z1 - z0) / (d || 1)) * 0.28, uz = ((x1 - x0) / (d || 1)) * 0.28; for (let i = 1; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; if (!this.open[cell(x + ux, z + uz)] || !this.open[cell(x - ux, z - uz)]) return false; } return true; }
  private go(m: Man, to: Man['to'], hit: (k: number) => boolean, max = N) { const r = this.find(m, hit, max); if (!r) return false; m.path = r.path; m.to = to; m.goal = r.k; return true; }
  /** 次にすることを決める */
  private plan(m: Man, g: Game, items: Items, belts: Belts) {
    const q = g.hands[m.n], w = WAGES[q?.paid ?? 0], job = w.job, near = (x: number, z: number, r: number) => (k: number) => Math.hypot(bx(bi(k)) - x, bz(bj(k)) - z) < r; m.think = 0.3 + Math.random() * 0.2;
    if (!g.open) { if (!this.go(m, 'home', near(DOOR.x, DOOR.z, 1.7))) m.away = true; return; }
    const [px, pz] = this.post(m.n), idle = () => { if (Math.hypot(m.x - px, m.z - pz) > 0.8) this.go(m, 'post', near(px, pz, 0.7)); else m.think = 1; }; if (job < 0) return idle();
    const c = m.cage, load = sum(c.bag), have = load + c.coming, day = g.st.day + g.st.over - g.clock; c.cap = Math.min(Math.ceil(w.n / TRIPS), w.n - q.done);
    const way = Math.hypot(PIT.x - m.x, PIT.z - m.z), dump = () => { if (c.coming) return; const R = PIT.r * belts.mouth + 1.15; this.go(m, 'dump', (k) => near(PIT.x, PIT.z, R)(k) || this.beside.has(k)); };
    if (have && (have >= c.cap || day < way / V[job] + 6)) return dump(); if (c.cap <= 0 || day < 8) return idle();
    const busy = this.men.filter((o) => o !== m && o.to === 'work').map((o) => o.goal), taken = (k: number) => busy.some((e) => Math.abs(bi(e) - bi(k)) + Math.abs(bj(e) - bj(k)) < 3);
    // 落ちている物は、傷みそうな順に
    let best: { x: number; z: number } | null = null, s = 1e9; for (const e of items.list) if (e.mode === 0 && e.rest && !e.aimed && Math.hypot(e.p.x - PIT.x, e.p.z - PIT.z) > 2.4) { const d = Math.hypot(e.p.x - m.x, e.p.z - m.z); if (job > 0 && d > 7) continue; const v = d - Math.min(60, e.a) * 0.12; if (v < s && !taken(cell(e.p.x, e.p.z))) { s = v; best = { x: e.p.x, z: e.p.z }; } }
    if (best && this.go(m, 'work', near(best.x, best.z, 0.66))) return;
    if (job > 0) { const ripe = (fresh: boolean) => { const ok = (i: number) => g.active(i) && g.ripe(i) && (!fresh || !g.stage(i)); return (k: number) => bj(k) <= 0 && g.any(k, ok) && !taken(k); }; if ((job > 2 && this.go(m, 'work', ripe(true), 6000)) || this.go(m, 'work', ripe(false))) return; }
    if (have) return dump(); m.think = 0.8;
  }
  private play(m: Man, p: Pose, speed = 1) { const n = m.act[p]; n.timeScale = speed; if (m.cur === p) return; n.reset().play(); n.crossFadeFrom(m.act[m.cur], 0.16, false); m.cur = p; }
  /** still: 時間が止まっている(話しかけている人だけ、こちらを向く) */
  update(dt: number, g: Game, you: THREE.Vector3, belts: Belts, items: Items, h: FolkHooks, still = false, talk = -1) {
    for (const m of this.men) {
      const q = g.hands[m.n], job = WAGES[q?.paid ?? 0].job, c = m.cage; const mad = m.hit?.s === 'mad' || (m.hit?.s === 'up' && m.hits % TEMPER === 0 && m.hit.t > 0.45), look = job + (mad ? 100 : 0); if (m.look !== look) { m.look = look; for (const e of m.mesh) e.material = (mad ? m.mad : m.skin)[job + 1]; }
      if (!still) { m.ago += dt; if (m.leak > 0 && !m.away && m.hit?.s !== 'pit') { m.leak -= dt; if ((m.next -= dt) < 0) { m.next = 0.28 + Math.random() * 0.5; m.nose.getWorldPosition(v0); h.drip(v0.x + Math.sin(m.yaw) * 0.05, v0.y - 0.06, v0.z + Math.cos(m.yaw) * 0.05); } } }
      m.o.visible = !m.away; m.mark.visible = !m.away && !q?.w; if (m.away) { m.sack.visible = this.dizzy[m.n].visible = false; continue; }
      if (still) { if (m.hit?.s === 'reel') continue; if (m.hit) { this.lie(m, m.hit); continue; } if (talk === m.n) { m.yaw += turn(Math.atan2(you.x - m.x, you.z - m.z) - m.yaw) * Math.min(1, dt * 8); this.play(m, 'idle'); m.mix.update(dt); } this.show(m, h, g.now, belts); continue; }
      if (m.hit) { this.tumble(m, dt, you, h, belts); if (!m.hit) { m.o.rotation.set(0, m.yaw, 0); this.dizzy[m.n].visible = false; } continue; }
      m.think -= dt; c.on = false;
      if (m.pour) this.empties(m, dt, items, h);
      else if (m.dig > 0) {
        m.dig -= dt; const t = 1 - m.dig / m.len; if (t > 0.35) c.on = sum(c.bag) + c.coming < c.cap;
        if (!m.did && t > 0.45) { m.did = true; this.pull(m, g, Math.max(0, job), h); } if (m.dig <= 0) m.think = 0;
      } else if (!m.path.length && m.to && m.think > -5) { // 着いた
        const to = m.to; m.to = ''; m.think = 0.05;
        if (to === 'home') { m.away = true; h.sfx('poof', 0.3, 0.8, m.x, m.z); continue; }
        if (to === 'work') { m.len = m.dig = SWING[Math.max(0, job)]; m.did = false; }
        else if (to === 'dump' && g.power) { const l = this.lane.find((e) => Math.hypot(bx(bi(e)) - m.x, bz(bj(e)) - m.z) < CELL * 1.3), pit = Math.hypot(PIT.x - m.x, PIT.z - m.z) < PIT.r * belts.mouth + 1.9 || l === undefined; m.pour = pit ? { k: 0, n: 0, x: PIT.x, y: 0, z: PIT.z } : { k: 0, n: 0, x: bx(bi(l!)), y: 0.5, z: bz(bj(l!)) }; }
        else if (to === 'post') m.yaw += turn(-0.35 - m.yaw);
      } else if (!m.path.length && m.think <= 0) this.plan(m, g, items, belts);
      // 日が暮れたら、手を止めて小屋へ帰る
      if (!g.open && m.to !== 'home' && (m.path.length || m.dig > 0 || m.pour)) { m.path = []; m.to = ''; m.dig = 0; m.pour = null; m.think = 0.3 + m.n * 0.3; }
      let want = 0, face = m.yaw; if (m.path.length) { const [x, z] = m.path[0], d = Math.hypot(x - m.x, z - m.z); if (d < 0.22) { m.path.shift(); } else { face = Math.atan2(x - m.x, z - m.z); want = m.to === 'home' ? 2.6 : V[Math.max(0, job)] * (m.path.length === 1 && d < 0.8 ? 0.6 : 1); } }
      if (m.pour) face = Math.atan2(m.pour.x - m.x, m.pour.z - m.z); const dy = turn(face - m.yaw); m.yaw += dy * Math.min(1, dt * 9); if (Math.abs(dy) > 0.9) want *= 0.25; m.v += (want - m.v) * Math.min(1, dt * 8);
      if (m.path.length) { const k = Math.min(m.v * dt, 0.3); m.x += Math.sin(face) * k; m.z += Math.cos(face) * k; }
      const push = (x: number, z: number, r: number) => { const dx = m.x - x, dz = m.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) { const s = (r - d) * Math.min(1, dt * 10); this.nudge(m, (dx / d - (dz / d) * 0.6) * s, (dz / d + (dx / d) * 0.6) * s); } }; push(you.x, you.z, 0.62); for (const o of this.men) if (o !== m && !o.away) push(o.x, o.z, 0.6);
      const load = sum(c.bag); if (m.dig > 0 || m.pour) this.play(m, 'dig', 0.6 / (m.pour ? 0.7 : m.len)); else if (m.v > 0.25) this.play(m, load ? 'bag' : 'run', Math.max(0.55, m.v / 2.9)); else this.play(m, 'idle'); m.mix.update(dt); this.show(m, h, g.now, belts);
    }
  }
  private show(m: Man, h: FolkHooks, t: number, belts: Belts) {
    const y = belts.at(m.x, m.z) >= 0 ? 0.3 : h.ground(m.x, m.z); m.o.position.set(m.x, m.o.position.y + (y - m.o.position.y) * 0.3, m.z); m.o.rotation.y = m.yaw; m.o.updateMatrixWorld(true); const load = sum(m.cage.bag), s = 0.3 + 0.25 * Math.min(1, load / Math.max(1, m.cage.cap)); m.sack.visible = load > 0; m.sack.scale.setScalar(s);
    if (m.dig > 0 || m.pour) m.sack.position.set(m.x + Math.cos(m.yaw) * 0.55, y, m.z - Math.sin(m.yaw) * 0.55); else { m.hand.getWorldPosition(m.sack.position); m.sack.position.x -= Math.sin(m.yaw) * 0.3; m.sack.position.z -= Math.cos(m.yaw) * 0.3; m.sack.position.y -= s * 0.7; } m.sack.rotation.set(0, m.yaw, 0);
    m.cage.p.copy(m.sack.position); m.cage.p.y += s; if (!load) m.cage.p.set(m.x, 0.6, m.z); m.mark.position.set(m.x, 1.75 + Math.sin(t * 4) * 0.05, m.z);
  }
  /** 手の届く所の、熟した株を抜く */
  private pull(m: Man, g: Game, job: number, h: FolkHooks) {
    h.sfx('cut', 0.5, 0.9 + Math.random() * 0.2, m.x, m.z); if (!job || !g.working) return; const c = m.cage, l: [number, number][] = []; let room = c.cap - sum(c.bag) - c.coming; const x = m.x + Math.sin(m.yaw) * 0.25, z = m.z + Math.cos(m.yaw) * 0.25;
    g.near(x, z, WIDE[job], (i, d) => { if (g.ripe(i)) l.push([d, i]); }); l.sort((a, b) => a[0] - b[0]); let n = 0; for (const [, i] of l.slice(0, GRAB[job])) { if (room <= 0) break; const was = c.coming; h.pluck(i, c); room -= c.coming - was; n++; if (job > 1) h.plant(i); } if (n) h.sfx('pop', 0.6, 0.85 + Math.random() * 0.3, m.x, m.z);
  }
  /** 袋の中身を、少しずつあける */
  private empties(m: Man, dt: number, items: Items, h: FolkHooks) {
    const p = m.pour!, c = m.cage, all = sum(c.bag); if (!p.n) p.n = Math.max(1, Math.ceil(all / 22)); p.k += dt * 26; const y = 0.75;
    for (; p.k >= 1; p.k--) { const e = c.bag.findIndex((n) => n > 0); if (e < 0) { m.pour = null; m.think = 0.1; return; } const n = Math.min(p.n, c.bag[e]), x = m.x + Math.sin(m.yaw) * 0.3, z = m.z + Math.cos(m.yaw) * 0.3, w = p.y ? 0.35 : 0.8; const au = goldOut(c.bag, e, n); c.bag[e] -= n; this.sold(m.n, n); items.spawn(e, x, y, z, toss(new THREE.Vector3(x, y, z), p.x + (Math.random() - 0.5) * w, p.y, p.z + (Math.random() - 0.5) * w, 0.42), 0, n, true, c.age[e], au); if (Math.random() < 0.4) h.sfx('pop', 0.35, 0.9 + Math.random() * 0.3, m.x, m.z); }
  }
  /** 運びおえた数を知らせる */
  sold: (n: number, k: number) => void = () => {};
  /** その場所のます目に、いま熟した株があるか(検査用) */
  at(i: number) { return cell(cx(i), cz(i)); }
}
/** 緑の服だけ、色あいをずらした絵を作る */
function dye(t: THREE.Texture, hue: number) {
  const im = t.image as HTMLImageElement, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const k = c.getContext('2d', { willReadFrequently: true })!; k.drawImage(im, 0, 0); const d = k.getImageData(0, 0, c.width, c.height), p = d.data, q = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < p.length; i += 4) { if (p[i + 1] <= p[i] * 1.12 || p[i + 1] <= p[i + 2] * 1.12) continue; q.setRGB(p[i] / 255, p[i + 1] / 255, p[i + 2] / 255).getHSL(hsl); q.setHSL((hsl.h + hue / 360 + 1) % 1, Math.min(1, hsl.s * 1.05), Math.min(1, hsl.l * 1.15)); p[i] = q.r * 255; p[i + 1] = q.g * 255; p[i + 2] = q.b * 255; }
  k.putImageData(d, 0, 0); const r = new THREE.CanvasTexture(c); r.flipY = t.flipY; r.colorSpace = t.colorSpace; r.wrapS = t.wrapS; r.wrapT = t.wrapT; r.anisotropy = 8; return r;
}
