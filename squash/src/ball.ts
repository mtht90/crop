import { Vector3 } from 'three';
import { ROOM, BALL_R, BALL_G, WALL_E, FLOOR_E, MAX_WALL_BOUNCES, MAX_FLOOR_BOUNCES, NONE, type Owner } from './config';

export type BounceKind = 'wall' | 'floor';
const N = new Vector3();

export class Ball {
  pos = new Vector3();
  vel = new Vector3();
  spin = new Vector3(); // カーブ用: 一定の横向き加速度
  owner: Owner = NONE;
  walls = 0; // 最後に打たれてから壁(天井含む)に当たった回数
  floors = 0;
  hover = false; // サーブ待ちで空中に止まっている
  onBounce: ((p: Vector3, n: Vector3, speed: number, kind: BounceKind) => void) | null = null;
  onDead: (() => void) | null = null;

  copyFrom(b: Ball): this {
    this.pos.copy(b.pos); this.vel.copy(b.vel); this.spin.copy(b.spin);
    this.owner = b.owner; this.walls = b.walls; this.floors = b.floors; this.hover = b.hover;
    return this;
  }

  step(dt: number): void {
    if (this.hover) return;
    const p = this.pos, v = this.vel;
    v.y -= BALL_G * dt;
    v.addScaledVector(this.spin, dt);
    p.addScaledVector(v, dt);
    const mx = ROOM.hx - BALL_R, mz = ROOM.hz - BALL_R, my = ROOM.h - BALL_R;
    if (p.x > mx && v.x > 0) { p.x = mx; this.wall(-1, 0, 0); }
    else if (p.x < -mx && v.x < 0) { p.x = -mx; this.wall(1, 0, 0); }
    if (p.z > mz && v.z > 0) { p.z = mz; this.wall(0, 0, -1); }
    else if (p.z < -mz && v.z < 0) { p.z = -mz; this.wall(0, 0, 1); }
    if (p.y > my && v.y > 0) { p.y = my; this.wall(0, -1, 0); }
    if (p.y < BALL_R && v.y < 0) {
      p.y = BALL_R;
      const imp = -v.y;
      if (imp < 1.2) {
        // 転がっている
        v.y = 0;
        const f = Math.max(0, 1 - 1.2 * dt);
        v.x *= f; v.z *= f;
        this.spin.set(0, 0, 0);
      } else {
        v.y = imp * FLOOR_E; v.x *= 0.97; v.z *= 0.97;
        this.spin.multiplyScalar(0.4);
        if (this.owner !== NONE) this.floors++;
        this.onBounce?.(p, N.set(0, 1, 0), imp, 'floor');
        this.checkDead();
      }
    }
  }

  private wall(nx: number, ny: number, nz: number): void {
    const v = this.vel;
    const vn = v.x * nx + v.y * ny + v.z * nz; // 壁に向かう速さ(負)
    const k = (1 + WALL_E) * vn;
    v.x -= k * nx; v.y -= k * ny; v.z -= k * nz;
    this.spin.multiplyScalar(0.4);
    if (this.owner !== NONE) this.walls++;
    this.onBounce?.(this.pos, N.set(nx, ny, nz), -vn, 'wall');
    this.checkDead();
  }

  private checkDead(): void {
    if (this.owner !== NONE && (this.walls > MAX_WALL_BOUNCES || this.floors >= MAX_FLOOR_BOUNCES)) {
      this.owner = NONE;
      this.spin.set(0, 0, 0);
      this.onDead?.();
    }
  }
}
