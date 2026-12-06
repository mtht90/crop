import { Vector3 } from 'three';
import type { Ball } from './ball';
import { SHOT, PL, BALL_R, ROOM, type Owner } from './config';

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3();

/** ボールを打つ。curve: null=普通 / 0=落ちる球 / ±1=右か左に曲がる球。新しい速さを返す */
export function applyShot(ball: Ball, dir: Vector3, who: Owner, perfect: boolean, curve: number | null): number {
  let sp = Math.max(SHOT.base, ball.vel.length() * SHOT.mult);
  if (perfect) sp *= SHOT.perfect;
  if (curve !== null) sp *= SHOT.curveMul;
  sp = Math.min(sp, SHOT.max);
  ball.vel.copy(dir).normalize().multiplyScalar(sp);
  ball.spin.set(0, 0, 0);
  if (curve === 0) ball.spin.set(0, -SHOT.curve, 0);
  else if (curve !== null) {
    RIGHT.crossVectors(dir, UP).normalize();
    ball.spin.copy(RIGHT).multiplyScalar(SHOT.curve * curve);
  }
  ball.owner = who;
  ball.walls = 0;
  ball.floors = 0;
  ball.hover = false;
  return sp;
}

/** ボールが体(足元 feet から立つカプセル)に当たっているか */
export function hitsBody(p: Vector3, feet: Vector3): boolean {
  const y = Math.min(Math.max(p.y, feet.y + 0.25), feet.y + PL.h - 0.15);
  const dx = p.x - feet.x, dy = p.y - y, dz = p.z - feet.z;
  const rr = PL.r + BALL_R;
  return dx * dx + dy * dy + dz * dz < rr * rr;
}

/** 部屋の中の点 o から方向 d に進んで、最初に当たる壁の点 */
export function rayRoom(o: Vector3, d: Vector3, out: Vector3): Vector3 {
  let t = Infinity;
  if (d.x > 1e-6) t = Math.min(t, (ROOM.hx - o.x) / d.x); else if (d.x < -1e-6) t = Math.min(t, (-ROOM.hx - o.x) / d.x);
  if (d.y > 1e-6) t = Math.min(t, (ROOM.h - o.y) / d.y); else if (d.y < -1e-6) t = Math.min(t, (0 - o.y) / d.y);
  if (d.z > 1e-6) t = Math.min(t, (ROOM.hz - o.z) / d.z); else if (d.z < -1e-6) t = Math.min(t, (-ROOM.hz - o.z) / d.z);
  if (!isFinite(t)) t = 10;
  return out.copy(o).addScaledVector(d, t);
}
