import * as THREE from 'three';
import { Ball } from './ball';
import { ROOM, PL, SWING, SHOT, BALL_G, BALL_R, CPU, YOU } from './config';
import { applyShot } from './shot';
import { makeRacket } from './fx';

export type DiffKey = 'easy' | 'normal' | 'hard';
type Cfg = {
  speed: number; // 走る速さ
  reaction: number; // 相手が打ってから動き出すまで(秒)
  miss: number; // 空振りの確率
  err: number; // 狙いのぶれ
  bank: number; // 壁を使って当てに来る確率
  trigMin: number; trigMax: number; // 打つ距離(近いほど速い球)
  lead: number; // 相手の動きを読む度合い
  dodge: number; // よける確率
};
export const DIFF: Record<DiffKey, Cfg> = {
  easy: { speed: 5.6, reaction: 0.3, miss: 0.22, err: 0.1, bank: 0.15, trigMin: 2.2, trigMax: 2.9, lead: 0.2, dodge: 0.2 },
  normal: { speed: 6.8, reaction: 0.2, miss: 0.1, err: 0.05, bank: 0.35, trigMin: 1.7, trigMax: 2.8, lead: 0.6, dodge: 0.5 },
  hard: { speed: 8.0, reaction: 0.12, miss: 0.04, err: 0.025, bank: 0.55, trigMin: 1.3, trigMax: 2.5, lead: 0.9, dodge: 0.85 },
};
export type BotEvent = { hit: boolean; perfect: boolean };
type Body = { pos: THREE.Vector3; vel: THREE.Vector3 };

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
}

export class Bot {
  pos = new THREE.Vector3(0, 0, -6);
  vel = new THREE.Vector3();
  yaw = 0;
  cfg = DIFF.normal;
  swingCd = 0;
  anim = 0;
  private react = 0;
  private trig = 2.2;
  private planT = 0;
  private willDodge = false;
  private target = new THREE.Vector3(0, 0, -6);
  private sim = new Ball();
  private root = new THREE.Group();
  private pivot = new THREE.Group();

  constructor(scene: THREE.Scene) {
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 0.9, 6, 16),
      new THREE.MeshStandardMaterial({ color: 0xff7a2e, emissive: 0x3a1200, roughness: 0.45 }),
    );
    body.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), new THREE.MeshStandardMaterial({ color: 0x20242e, roughness: 0.3 }));
    head.position.y = 1.6;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.12), new THREE.MeshBasicMaterial({ color: 0xffb070 }));
    visor.position.set(0, 1.63, 0.2);
    const foot = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.62, 40),
      new THREE.MeshBasicMaterial({ color: 0xff7a2e, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
    );
    foot.rotation.x = -Math.PI / 2;
    foot.position.y = 0.02;
    this.pivot.position.set(-0.42, 1.2, 0.05); // 右手(前が +z なので右は -x)
    const racket = makeRacket(0xff7a2e);
    racket.rotation.x = 1.2;
    racket.scale.setScalar(1.4);
    this.pivot.add(racket);
    this.root.add(body, head, visor, foot, this.pivot);
    scene.add(this.root);
  }

  setDiff(k: DiffKey): void { this.cfg = DIFF[k]; }

  reset(): void {
    this.pos.set(0, 0, -6); this.vel.set(0, 0, 0); this.target.copy(this.pos);
    this.swingCd = 0; this.react = 0; this.planT = 0; this.yaw = 0; this.anim = 0;
  }

  /** 相手(プレイヤー)が打った */
  notifyShot(): void {
    this.react = this.cfg.reaction * rand(0.7, 1.3);
    this.planT = 0;
    this.willDodge = Math.random() < this.cfg.dodge;
  }

  update(dt: number, ball: Ball, pl: Body, serving: boolean, serveT: number): BotEvent | null {
    const c = this.cfg;
    this.swingCd = Math.max(0, this.swingCd - dt);
    this.react = Math.max(0, this.react - dt);
    this.yaw = lerpAngle(this.yaw, Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z), Math.min(1, dt * 12));

    this.planT -= dt;
    if (this.planT <= 0 && this.react <= 0) { this.plan(ball, pl); this.planT = 0.08; }

    // 移動(相手の球が迫っていて打てないなら横へよける)
    let tx = this.target.x, tz = this.target.z;
    if (this.willDodge && ball.owner === YOU && (this.swingCd > 0.1 || this.react > 0)) {
      const d = this.dodgeDir(ball);
      if (d) { tx = this.pos.x + d.x * 3; tz = this.pos.z + d.z * 3; }
    }
    const dx = tx - this.pos.x, dz = tz - this.pos.z, dist = Math.hypot(dx, dz);
    const sp = dist > 0.1 ? Math.min(c.speed, dist * 5) : 0;
    const wx = dist > 0.1 ? (dx / dist) * sp : 0, wz = dist > 0.1 ? (dz / dist) * sp : 0;
    const ax = wx - this.vel.x, az = wz - this.vel.z, al = Math.hypot(ax, az), step = 45 * dt;
    if (al <= step) { this.vel.x = wx; this.vel.z = wz; } else { this.vel.x += (ax / al) * step; this.vel.z += (az / al) * step; }
    this.pos.addScaledVector(this.vel, dt);
    this.pos.x = clamp(this.pos.x, -ROOM.hx + PL.r, ROOM.hx - PL.r);
    this.pos.z = clamp(this.pos.z, -ROOM.hz + PL.r, ROOM.hz - PL.r);

    // スイング
    if (serving) {
      if (serveT > 0.9 && this.swingCd <= 0) return this.hit(ball, pl, false, true);
      return null;
    }
    if (ball.owner !== CPU && !ball.hover && this.swingCd <= 0 && this.react <= 0) {
      const eye = v1.set(this.pos.x, this.pos.y + 1.6, this.pos.z);
      const d = eye.distanceTo(ball.pos);
      const approaching = ball.vel.dot(v2.subVectors(eye, ball.pos)) > 0;
      if (d < SWING.reach && (d < this.trig || !approaching)) return this.hit(ball, pl, d < SWING.perfect, false);
    }
    return null;
  }

  /** 球に届く場所を先読みして、そこへ向かう */
  private plan(ball: Ball, pl: Body): void {
    if (ball.hover) { this.target.set(clamp(-pl.pos.x * 0.3, -3, 3), 0, -5.8); return; }
    if (ball.owner === CPU) {
      // 自分の球が飛んでいる間は、相手のいない側へ下がる
      const s = pl.pos.z >= 0 ? -1 : 1;
      this.target.set(clamp(-pl.pos.x * 0.5, -3.5, 3.5), 0, s * 5.5);
      return;
    }
    const sim = this.sim.copyFrom(ball);
    const st = 1 / 60;
    for (let t = st; t < 1.6; t += st) {
      sim.step(st);
      const dy = sim.pos.y - 1.6;
      if (Math.abs(dy) > 2.5) continue;
      const reachH = Math.sqrt(Math.max(0, 2.3 * 2.3 - dy * dy));
      const dx = sim.pos.x - this.pos.x, dz = sim.pos.z - this.pos.z, hd = Math.hypot(dx, dz);
      if (hd - reachH <= this.cfg.speed * t * 0.9) {
        const k = hd > 0.01 ? 1.3 / hd : 0; // 球が自分の1.3m前を通る位置
        this.target.set(sim.pos.x - dx * k, 0, sim.pos.z - dz * k);
        return;
      }
    }
    this.target.set(ball.pos.x, 0, ball.pos.z);
  }

  private dodgeDir(ball: Ball): THREE.Vector3 | null {
    const rel = v3.set(this.pos.x - ball.pos.x, 1.1 - ball.pos.y, this.pos.z - ball.pos.z);
    const vl = ball.vel.length();
    if (vl < 1) return null;
    const vd = v2.copy(ball.vel).divideScalar(vl);
    const closing = rel.dot(vd);
    if (closing <= 0 || closing / vl > 0.6) return null;
    rel.addScaledVector(vd, -closing);
    rel.y = 0;
    if (rel.lengthSq() < 1e-4) rel.set(vd.z, 0, -vd.x);
    return rel.normalize();
  }

  private hit(ball: Ball, pl: Body, perfect: boolean, serve: boolean): BotEvent {
    this.swingCd = SWING.cd + 0.05;
    this.anim = 0.26;
    this.trig = rand(this.cfg.trigMin, this.cfg.trigMax);
    if (!serve && Math.random() < this.cfg.miss) return { hit: false, perfect: false };
    applyShot(ball, this.aim(ball, pl, perfect), CPU, perfect, null);
    return { hit: true, perfect };
  }

  /** 相手の体を狙う。ときどき壁(左右・相手の背後)で跳ね返して当てに行く */
  private aim(ball: Ball, pl: Body, perfect: boolean): THREE.Vector3 {
    const c = this.cfg;
    const est = Math.min(SHOT.max, Math.max(SHOT.base, ball.vel.length() * SHOT.mult) * (perfect ? SHOT.perfect : 1));
    const tgt = v1.set(pl.pos.x, pl.pos.y + 1.0, pl.pos.z);
    let t = tgt.distanceTo(ball.pos) / est;
    tgt.x = clamp(tgt.x + pl.vel.x * t * c.lead, -ROOM.hx + 0.5, ROOM.hx - 0.5);
    tgt.z = clamp(tgt.z + pl.vel.z * t * c.lead, -ROOM.hz + 0.5, ROOM.hz - 0.5);
    if (Math.random() < c.bank) {
      const m = Math.floor(Math.random() * 3);
      if (m === 0) tgt.x = 2 * (-ROOM.hx + BALL_R) - tgt.x;
      else if (m === 1) tgt.x = 2 * (ROOM.hx - BALL_R) - tgt.x;
      else { const s = Math.sign(pl.pos.z - this.pos.z) || 1; tgt.z = 2 * s * (ROOM.hz - BALL_R) - tgt.z; }
    }
    t = tgt.distanceTo(ball.pos) / est;
    tgt.y += 0.5 * BALL_G * t * t; // 重力で落ちるぶん上を狙う
    const dir = v2.subVectors(tgt, ball.pos).normalize();
    dir.x += rand(-1, 1) * c.err; dir.y += rand(-1, 1) * c.err * 0.6; dir.z += rand(-1, 1) * c.err;
    return dir.normalize();
  }

  render(dt: number): void {
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    if (this.anim > 0) this.anim = Math.max(0, this.anim - dt);
    const k = this.anim > 0 ? 1 - this.anim / 0.26 : 1;
    this.pivot.rotation.y = -(k < 0.35 ? 0.9 - 2.4 * (k / 0.35) : -1.5 + 2.4 * ((k - 0.35) / 0.65));
  }
}
