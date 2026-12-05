// 開発用: 人の操作を自動でやる(?auto で有効)。Input と同じ形で、ゲームの入力だけを作る
import * as THREE from 'three';
import type { Ctl, Game } from './game';
import type { Btn } from './input';
import { rand } from './rules';

export class Autopilot implements Ctl {
  move = { x: 0, y: 0 };
  sprint = false;
  touchMode = false;
  private down = new Set<Btn>();
  private pq = new Set<Btn>();
  private rq = new Set<Btn>();
  private until: Partial<Record<Btn, number>> = {};
  private once = new Set<string>();
  private jit = 0;
  private plan: { k: Btn; at: number; hold: number; tag: string } | null = null;
  // 押す時刻を決めておく(ずれ = noise)
  private schedule(k: Btn, inT: number, hold: number, tag: string) {
    if (this.plan?.tag === tag) return;
    this.plan = { k, at: this.g.now + inT + rand(-1, 1) * this.noise, hold, tag };
  }
  constructor(private g: Game, public noise = 0.04) {}

  pressed(k: Btn) { if (this.pq.has(k)) { this.pq.delete(k); return true; } return false; }
  released(k: Btn) { if (this.rq.has(k)) { this.rq.delete(k); return true; } return false; }
  held(k: Btn) { return this.down.has(k); }
  takeAimDelta() { return { x: 0, y: 0 }; }
  clear() { this.pq.clear(); this.rq.clear(); }

  private press(k: Btn, hold: number) {
    if (this.down.has(k)) return;
    this.down.add(k);
    this.pq.add(k);
    this.until[k] = this.g.now + hold;
  }

  poll() {
    const g = this.g;
    if (this.plan && g.now >= this.plan.at) { this.press(this.plan.k, this.plan.hold); this.plan = { ...this.plan, at: 1e9 }; }
    for (const k of [...this.down]) {
      if (g.now >= (this.until[k] ?? 0)) { this.down.delete(k); this.rq.add(k); }
    }
    this.think();
  }

  private goTo(x: number, z: number) {
    const h = this.g.human.pos;
    const dx = x - h.x, dz = z - h.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) { this.move = { x: 0, y: 0 }; this.sprint = false; return d; }
    const s = Math.min(1, d * 2.5);
    this.move = { x: (dz / d) * s, y: (dx / d) * s };
    this.sprint = d > 2.5;
    return d;
  }

  private think() {
    const g = this.g, h = g.human, hs = g.hs, b = g.ball;
    const key = `${g.score[0]}-${g.score[1]}`;
    if (g.phase === 'serve' && g.server === h) {
      this.goTo(-9.8, h.pos.z);
      if (g.phaseT > 0.6 && !this.once.has('toss' + key)) { this.once.add('toss' + key); this.press('hit', 0.05); }
      return;
    }
    if (g.phase === 'toss' && g.server === h) {
      if (!this.once.has('aim' + key)) {
        this.once.add('aim' + key);
        g.aimAttack.set(rand(5, 8), 0, rand(-3, 3));
        this.jit = rand(-1, 1) * this.noise;
      }
      if (!h.airborne && b.vel.y < 0 && b.pos.y < 2.5 + this.jit * 4 && !this.once.has('srv' + key)) { this.once.add('srv' + key); this.press('hit', 0.05); }
      this.move = { x: 0, y: 0 };
      return;
    }
    if (g.phase !== 'rally') { this.goTo(h.pos.x, h.pos.z); return; }

    const a = g.assign;
    const ourT = g.lastTeam === 0 && g.lastKind !== 'serve' && g.lastKind !== 'block' ? g.touches : 0;
    const mine = a && a.p === h;
    if ((mine && a.kind === 'spike') || g.attacker === h) {
      // スパイク: 打点の少し手前に入って、頂点で打てるように跳ぶ
      const pr = g.predict(2.85);
      if (pr && !h.airborne) {
        this.goTo(pr.p.x - 0.35, pr.p.z);
        const jumpV = Math.sqrt(2 * 15 * 0.6);
        const tj = pr.t - jumpV / 15;
        if (tj <= 0.4 && hs.charge === null) {
          this.schedule('jump', tj, 0.02, 'jmp' + g.touches + key);
          g.aimAttack.set(rand(4, 8.5), 0, rand(-3.8, 3.8));
        }
      }
      if (h.airborne && !hs.swung && hs.spikeHold === null && hs.spikeCommit === null) this.press('hit', 0.8);
      return;
    }
    if (mine) {
      if (ourT === 1 && g.lastToucher !== h) {
        // 2回目: トス
        const pr = g.predict(2.15);
        if (pr) {
          this.goTo(pr.p.x - 0.1, pr.p.z);
          if (pr.t < 0.45) this.schedule('set', pr.t - 0.06, 0.05, 'set' + g.touches + g.lastToucher?.id + key);
        }
        return;
      }
      const dc = g.diveChance();
      if (dc) { this.schedule('hit', dc.t, 0.05, 'adive' + g.lastKind + g.lastToucher?.id + key); return; }
      const pr = g.predict(0.95);
      if (pr) {
        const d = this.goTo(pr.p.x - 0.15, pr.p.z);
        if (pr.t < 0.45 && d < 1.3) this.schedule('hit', pr.t - 0.06, 0.05, 'rcv' + g.lastKind + g.lastToucher?.id + key);
        else if (pr.t < 0.38 && d > 1.4 && d < 3.5 && hs.diveT <= 0 && hs.lieT <= 0) this.press('dive', 0.05);
      }
      return;
    }
    // 自分が触った後で、味方が上げたトスが来るまで: 攻撃の位置へ
    if (g.lastToucher === h && b.pos.x < 0) {
      this.goTo(-3.2, h.pos.z > 0 ? 2 : -2);
      return;
    }
    // ブロック: 相手が跳んだら、ネット前で跳んで手を出す
    const at = g.attacker;
    if (at && at.team === 1 && Math.abs(h.pos.x) < 3) {
      this.goTo(-0.55, THREE.MathUtils.clamp(at.pos.z, -4, 4));
      if (at.airborne && at.vel.y < 2.2 && !h.airborne && Math.abs(h.pos.x) < 1) { this.press('jump', 0.02); }
      if (h.airborne) this.press('dive', 0.6);
      return;
    }
    // ふだんの位置
    const m = g.mate(h);
    this.goTo(b.pos.x > 0 ? -5 : -4.5, m.pos.z > 0 ? -2 : 2);
  }
}
