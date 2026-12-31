import type RAPIER from '@dimforge/rapier3d-compat';
import type { Quaternion, Vector3 } from 'three';
import { LAND, PIT } from './data';
import { HALF, TOP, type Belts } from './belts';
import { height } from './world';

type R = typeof RAPIER;
/** 物体として動く物。p, v, q は、動かすたびに物体の値で上書きされる */
export type Phys = { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; body?: RAPIER.RigidBody; pin?: RAPIER.RigidBody; /** 離れた所へ向かって飛んでいる。地面のほかには当たらない */ aimed: boolean; /** 人が歩いて当たっても動かない */ firm?: boolean; /** 止まってからの時間。負なら眠っている */ calm?: number };
export type Shape = { kind: 'ball'; r: number } | { kind: 'hull'; pts: [number, number, number][] } | { kind: 'box'; h: [number, number, number]; y: number };
export const G = 13;
// 当たる相手の組み合わせ
const GROUND = 1, WALL = 2, THING = 4, YOU = 8, FLY = 16, grp = (me: number, to: number) => ((me << 16) | to) >>> 0;
const FREE = grp(THING, GROUND | WALL | THING | YOU), FIRM = grp(THING, GROUND | WALL | THING), HELD = grp(THING, GROUND | WALL | THING), AIR = grp(FLY, GROUND);
/** 物理演算(Rapier)。地面・コンベア・小屋・木は動かない物、作物と木箱は重さのある物 */
export class Physics {
  private land: RAPIER.Collider[] = []; private still: RAPIER.RigidBody;
  private w: RAPIER.World; private you: RAPIER.RigidBody; private walls: RAPIER.RigidBody | null = null; private by = new Map<number, Phys>(); private r: R; private goal = new Map<Phys, { x: number; y: number; z: number }>(); /** 1こまの間に動いた数 */ active = 0;
  private constructor(r: R) {
    this.r = r; const w = (this.w = new r.World({ x: 0, y: -G, z: 0 }));
    this.still = w.createRigidBody(r.RigidBodyDesc.fixed()); this.ground();
    this.you = w.createRigidBody(r.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1, 0)); w.createCollider(r.ColliderDesc.capsule(0.55, 0.24).setTranslation(0, 0.8, 0).setCollisionGroups(grp(YOU, THING)).setFriction(0.3), this.you);
  }
  /** 平らな所は厚い板、まわりの丘は高さの地図。土地が広がるたびに作りなおす */
  ground() {
    const { r, w, still } = this, g = grp(GROUND, 0xffff); for (const c of this.land) w.removeCollider(c, true);
    this.land = [w.createCollider(r.ColliderDesc.cuboid(LAND.w - 3, 1, LAND.d - 3).setTranslation(0, -1, LAND.z).setCollisionGroups(g).setFriction(0.9), still)];
    const X = Math.ceil(LAND.w * 2 + 32), Z = Math.ceil(LAND.d * 2 + 32), h = new Float32Array((X + 1) * (Z + 1)); for (let i = 0; i <= X; i++) for (let j = 0; j <= Z; j++) h[i * (Z + 1) + j] = height(i - X / 2, j - Z / 2 + LAND.z);
    this.land.push(w.createCollider(r.ColliderDesc.heightfield(Z, X, h, { x: X, y: 1, z: Z }).setTranslation(0, 0, LAND.z).setCollisionGroups(g).setFriction(0.9), still));
  }
  /** 読みこめない環境では null。そのときは、かんたんな動きで代わりをする */
  static async load() { try { const r = (await import('@dimforge/rapier3d-compat')).default; await r.init(); return new Physics(r); } catch (e) { console.warn('物理演算を読みこめませんでした', e); return null; } }
  /** 動かない物を置きなおす。posts: 小屋・木・柱など [x, z, 半径, 高さ] */
  lay(B: Belts, posts: ([number, number, number] | [number, number, number, number])[], X: number, back: number, front: number) {
    const { r, w } = this, g = grp(WALL, 0xffff); if (this.walls) w.removeRigidBody(this.walls); const b = (this.walls = w.createRigidBody(r.RigidBodyDesc.fixed()));
    for (const l of B.lines) { const m = l.len / 2, x = l.x + l.dx * m, z = l.z + l.dz * m; w.createCollider(r.ColliderDesc.cuboid(l.dx ? m : HALF, TOP / 2, l.dx ? HALF : m).setTranslation(x, TOP / 2, z).setCollisionGroups(g).setFriction(0.9), b); }
    for (const [x, z, R, h = 6] of posts) w.createCollider(r.ColliderDesc.cylinder(h / 2, R).setTranslation(x, h / 2, z).setCollisionGroups(g).setFriction(0.4), b);
    // 柵。左右と奥の三方
    const rail = (x: number, z: number, hx: number, hz: number) => w.createCollider(r.ColliderDesc.cuboid(hx, 0.46, hz).setTranslation(x, 0.46, z).setCollisionGroups(g).setFriction(0.5), b); for (const e of [-X, X]) rail(e, (front + back) / 2, 0.07, (front - back) / 2); rail(0, back, X, 0.07);
    // 穴のふち。内側へかたむいていて、のった物はすべり落ちる
    const k = 20, rr = PIT.r * B.mouth * 1.25, half = PIT.r * B.mouth * 0.25; for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2, c = Math.cos(a / 2), s = Math.sin(a / 2), S = Math.sin(0.17), C = Math.cos(0.17), q = { x: s * S, y: s * C, z: c * S, w: c * C }; w.createCollider(r.ColliderDesc.cuboid(half, 0.09, (Math.PI * rr) / k + 0.03).setTranslation(PIT.x + Math.cos(a) * rr, 0.08, PIT.z - Math.sin(a) * rr).setRotation(q).setCollisionGroups(g).setFriction(0.15), b); }
    for (const q of this.by.values()) q.body!.wakeUp();
  }
  has(q: Phys) { return !!q.body; }
  add(q: Phys, s: Shape, mass: number, spin = 1.4, firm = false) {
    q.firm = firm;
    const { r, w } = this, b = w.createRigidBody(r.RigidBodyDesc.dynamic().setTranslation(q.p.x, q.p.y, q.p.z).setRotation(q.q).setLinvel(q.v.x, q.v.y, q.v.z).setAngvel(q.w).setAngularDamping(spin).setLinearDamping(0));
    let d = s.kind === 'ball' ? r.ColliderDesc.ball(s.r) : s.kind === 'box' ? r.ColliderDesc.cuboid(...s.h).setTranslation(0, s.y, 0) : r.ColliderDesc.convexHull(new Float32Array(s.pts.flat())); d ??= r.ColliderDesc.ball(0.1);
    w.createCollider(d.setMass(mass).setFriction(0.75).setRestitution(firm ? 0.03 : 0.16).setCollisionGroups(q.aimed ? AIR : firm ? FIRM : FREE), b); q.body = b; this.by.set(b.handle, q);
  }
  drop(q: Phys) { if (!q.body) return; this.unpin(q); this.by.delete(q.body.handle); this.w.removeRigidBody(q.body); q.body = undefined; }
  /** q.v と q.aimed を、物体へうつす */
  push(q: Phys) { const b = q.body; if (!b) return; b.setLinvel(q.v, true); b.setAngvel(q.w, true); this.sort(q); }
  sort(q: Phys) { q.body?.collider(0).setCollisionGroups(q.pin ? HELD : q.aimed ? AIR : q.firm ? FIRM : FREE); }
  /** (0, y, 0) の所をつまむ。あとは carry で、つまんだ所を動かす */
  pin(q: Phys, y: number, calm = 7) {
    if (!q.body) return; const { r, w } = this; if (q.pin) w.removeRigidBody(q.pin); const at = q.p.clone().set(0, y, 0).applyQuaternion(q.q).add(q.p), n = (q.pin = w.createRigidBody(r.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z)));
    w.createImpulseJoint(r.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y, z: 0 }), n, q.body, true); q.body.setAngularDamping(calm); this.sort(q);
  }
  unpin(q: Phys, spin = 1.4) { if (!q.pin) return; this.w.removeRigidBody(q.pin); q.pin = undefined; this.goal.delete(q); q.body?.setAngularDamping(spin); this.sort(q); }
  /** つまんだ所を (x, y, z) へ。k: 近づく割合 */
  carry(q: Phys, x: number, y: number, z: number, k: number) { if (!q.pin) return; const t = q.pin.translation(); this.goal.set(q, { x: t.x + (x - t.x) * k, y: t.y + (y - t.y) * k, z: t.z + (z - t.z) * k }); q.body!.wakeUp(); }
  /** 重い箱を、まっすぐに戻す。pow: 戻る速さ。yaw があれば、その向きへも回す */
  level(q: Phys, dt: number, pow: number, yaw?: number) {
    const b = q.body; if (!b || b.isSleeping()) return; const { x, y, z, w } = q.q, ux = 2 * (x * y - w * z), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + w * x), a = b.angvel(), e = uy < -0.9 ? 1 : 0, k = 1 - Math.exp(-dt * 24); a.x += ((-uz + e) * pow - a.x) * k; a.z += (ux * pow - a.z) * k;
    if (yaw !== undefined) { let d = (yaw - Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; a.y += (d * 9 - a.y) * Math.min(1, dt * 12); } b.setAngvel(a, false);
  }
  /** 進める。hit: 落ちてきて、何かに当たった */
  step(dt: number, x: number, y: number, z: number, hit: (q: Phys, v: number) => void) {
    const w = this.w, n = Math.max(1, Math.min(4, Math.ceil(dt / 0.0175))), t = this.you.translation(); if (Math.hypot(t.x - x, t.z - z) > 1.5) this.you.setTranslation({ x, y, z }, false); this.active = 0;
    w.timestep = Math.min(dt, 0.08) / n; const go = [...this.goal].map(([q, to]) => ({ q, a: q.pin!.translation(), to })); this.goal.clear(); for (let i = 1; i <= n; i++) { this.you.setNextKinematicTranslation({ x: t.x + ((x - t.x) * i) / n, y: t.y + ((y - t.y) * i) / n, z: t.z + ((z - t.z) * i) / n }); for (const { q, a, to } of go) q.pin?.setNextKinematicTranslation({ x: a.x + ((to.x - a.x) * i) / n, y: a.y + ((to.y - a.y) * i) / n, z: a.z + ((to.z - a.z) * i) / n }); w.step(); }
    w.forEachActiveRigidBody((b) => { const q = this.by.get(b.handle); if (!q) return; this.active++; if (q.calm! < 0) q.calm = 0; const p = b.translation(), r = b.rotation(), v = b.linvel(), was = q.v.y; q.p.set(p.x, p.y, p.z); q.q.set(r.x, r.y, r.z, r.w); q.v.set(v.x, v.y, v.z); if (was < -1.2 && v.y > was * 0.6) hit(q, -was); });
  }
  rest(q: Phys) { q.body?.sleep(); q.v.set(0, 0, 0); }
}
