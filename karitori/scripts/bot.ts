// 人の代わりに刃を動かす
import type { Run } from '../src/sim/run.ts';

export const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** 1日ぶん動かす。skill は 0(ゆっくり)〜1(手早い) */
export function drive(r: Run, R: () => number, skill: number) {
  let tx = 0, tz = 0, think = 0; const dt = 1 / 30;
  while (!r.over) {
    if ((think -= dt) <= 0) {
      think = 0.35 - 0.2 * skill;
      if (r.boss && !r.bossDead) { const a = r.time * 3; tx = Math.cos(a) * 0.8; tz = Math.sin(a) * 0.8; }
      else { // いちばん混んでいて近い場所へ
        let best = -1e9;
        for (let q = 0; q < 10; q++) {
          const x = (R() - 0.5) * r.w, z = (R() - 0.5) * r.d; let v = 0;
          for (let i = 0; i < r.n; i++) if (r.grow[i] >= 1 && (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2 < 2.6) v += 1 + r.gold[i] * 5;
          v -= Math.hypot(x - r.bx, z - r.bz) * 0.6;
          if (v > best) { best = v; tx = x; tz = z; }
        }
      }
    }
    // 人の手の速さ(おおよそ 7〜13 マス/秒)に合わせる
    const mx = tx - r.bx, mz = tz - r.bz, l = Math.hypot(mx, mz) || 1, v = Math.min(l, (7 + 6 * skill) * dt * 2);
    r.update(dt, r.bx + mx / l * v, r.bz + mz / l * v, true); r.events.length = 0;
  }
  r.finish();
}
