// 1日ぶんの畑。描画には触らず、起きたことを events に積む
import { CROPS, FIELDS, SIZES, type Boss, type Field } from './fields.ts';
import type { State } from './state.ts';
import type { Stats } from './tree.ts';

export type Src = 'blade' | 'pop' | 'bolt' | 'pet' | 'tornado' | 'tractor';
export type Ev =
  | { t: 'hit'; i: number; src: Src; crit: boolean }
  | { t: 'cut'; i: number; crop: number; x: number; z: number; gold: boolean; coin: number; src: Src }
  | { t: 'burst'; x: number; z: number; r: number }
  | { t: 'bolt'; pts: [number, number][] }
  | { t: 'rain' }
  | { t: 'tractor' }
  | { t: 'seed'; x: number; z: number; n: number }
  | { t: 'bossIn' }
  | { t: 'bossHit'; dmg: number; crit: boolean }
  | { t: 'bossDown'; first: boolean; coin: number; seeds: number };

export interface Pet { x: number; z: number; dir: number; target: number; dog: boolean; cd: number; run: number }
export interface Tornado { x: number; z: number; vx: number; vz: number; life: number }

export const SPACE = 0.82;
const REGROW = 8;

export class Run {
  field: Field; w: number; d: number; n: number;
  x: Float32Array; z: Float32Array; hp: Float64Array; grow: Float32Array; next: Float32Array; rank: Float32Array; rot: Float32Array;
  crop: Uint8Array; gold: Uint8Array;
  time = 0; coins = 0; seeds = 0; combo = 0; comboT = 0; cutCount = 0;
  dayCounts: number[] = CROPS.map(() => 0);
  events: Ev[] = [];
  bx = 0; bz = 0; orbit = 0; active = false;
  boss: Boss | null = null; bossHp = 0; bossNext = 0; bossDead = false;
  pets: Pet[] = []; tornados: Tornado[] = [];
  tractor: { x: number; z: number; dir: number; hit: Uint8Array; boss: boolean } | null = null;
  tractorT: number; rainT: number; raining = 0;
  private bursts: { x: number; z: number; at: number }[] = [];
  s: State; st: Stats; rnd: () => number;

  constructor(s: State, st: Stats, rnd: () => number = Math.random) {
    this.s = s; this.st = st; this.rnd = rnd;
    this.field = FIELDS[s.field];
    [this.w, this.d] = SIZES[st.size];
    const cx = Math.floor(this.w / SPACE), cz = Math.floor(this.d / SPACE);
    this.n = cx * cz;
    const f = () => new Float32Array(this.n);
    this.x = f(); this.z = f(); this.grow = f(); this.next = f(); this.rank = f(); this.rot = f();
    this.hp = new Float64Array(this.n); this.crop = new Uint8Array(this.n); this.gold = new Uint8Array(this.n);
    for (let j = 0, i = 0; j < cz; j++) for (let k = 0; k < cx; k++, i++) {
      this.x[i] = (k + 0.5 - cx / 2) * SPACE + (rnd() - 0.5) * 0.3;
      this.z[i] = (j + 0.5 - cz / 2) * SPACE + (rnd() - 0.5) * 0.3;
      this.rank[i] = rnd(); this.rot[i] = rnd() * 6.283;
      this.plant(i); this.grow[i] = this.rank[i] < st.density ? 1 : -1;
    }
    for (let i = 0; i < st.cats + (st.dog ? 1 : 0); i++)
      this.pets.push({ x: (rnd() - 0.5) * this.w, z: (rnd() - 0.5) * this.d, dir: 0, target: -1, dog: i >= st.cats, cd: 0, run: 0 });
    this.tractorT = st.tractor * 0.4; this.rainT = st.rain * 0.6;
    if (s.gauge[s.field] >= this.field.gauge) this.bossIn();
  }

  get left() { return Math.max(0, this.st.day - this.time); }
  get over() { return this.time >= this.st.day; }
  get dusk() { return this.left <= 5; }

  private plant(i: number) {
    let t = 0; for (const c of this.field.crops) t += c[1];
    let r = this.rnd() * t, k = 0;
    while ((r -= this.field.crops[k][1]) > 0 && k < this.field.crops.length - 1) k++;
    this.crop[i] = this.field.crops[k][0];
    this.gold[i] = this.rnd() < this.st.gold ? 1 : 0;
    this.hp[i] = CROPS[this.crop[i]].hp;
  }

  private bossIn() {
    this.boss = this.field.boss; this.bossHp = this.boss.hp; this.bossDead = false;
    const r = this.boss.radius + 0.35;
    for (let i = 0; i < this.n; i++) if (this.x[i] ** 2 + this.z[i] ** 2 < r * r) this.grow[i] = -1;
    this.events.push({ t: 'bossIn' });
  }

  private hurtBoss(dmg: number, crit: boolean) {
    if (!this.boss || this.bossDead) return;
    this.bossHp -= dmg;
    this.events.push({ t: 'bossHit', dmg, crit });
    if (this.bossHp > 0) return;
    const f = this.s.field, first = this.s.kills[f] === 0, b = this.boss;
    this.bossDead = true;
    this.s.kills[f]++; this.s.gauge[f] = 0;
    const coin = Math.round(b.value * this.st.value * (first ? 1 : 0.5)), seeds = first ? b.seeds : Math.ceil(b.seeds / 4);
    this.coins += coin; this.seeds += seeds; this.s.coins += coin; this.s.earned += coin; this.s.seeds += seeds;
    if (first && this.s.unlocked < FIELDS.length) this.s.unlocked = Math.max(this.s.unlocked, f + 2);
    this.events.push({ t: 'bossDown', first, coin, seeds });
  }

  private hit(i: number, mult: number, src: Src) {
    const st = this.st, crit = this.rnd() < st.crit;
    this.hp[i] -= st.power * mult * (crit ? st.critMult : 1);
    if (this.hp[i] > 0) this.events.push({ t: 'hit', i, src, crit });
    else this.cut(i, src);
    if (src !== 'bolt' && st.bolt && this.rnd() < st.bolt) this.lightning(this.x[i], this.z[i]);
  }

  private cut(i: number, src: Src) {
    const st = this.st, s = this.s, c = CROPS[this.crop[i]], gold = !!this.gold[i];
    this.combo++; this.comboT = 1.3;
    const bonus = 1 + st.combo * Math.min(1, this.combo / 120);
    const coin = Math.max(1, Math.round(c.value * st.value * bonus * (gold ? st.goldMult : 1) * (this.dusk ? st.sunset : 1)));
    this.coins += coin; s.coins += coin; s.earned += coin;
    this.cutCount++; s.counts[this.crop[i]]++; this.dayCounts[this.crop[i]]++;
    this.events.push({ t: 'cut', i, crop: this.crop[i], x: this.x[i], z: this.z[i], gold, coin, src });
    if (gold && this.rnd() < st.seedChance) { s.seeds++; this.seeds++; this.events.push({ t: 'seed', x: this.x[i], z: this.z[i], n: 1 }); }
    if (st.pop && this.rnd() < st.pop * (src === 'pop' ? 0.3 : 1)) this.bursts.push({ x: this.x[i], z: this.z[i], at: this.time + 0.14 });
    this.grow[i] = 0; this.plant(i);
    if (!this.boss) {
      const f = s.field;
      if (++s.gauge[f] >= this.field.gauge) { s.gauge[f] = this.field.gauge; this.bossIn(); }
    }
  }

  private lightning(x: number, z: number) {
    const pts: [number, number][] = [[x, z]], used = new Set<number>();
    for (let k = 0; k < this.st.boltChain; k++) {
      let best = -1, bd = 9;
      for (let i = 0; i < this.n; i++) {
        if (this.grow[i] < 1 || used.has(i)) continue;
        const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) break;
      used.add(best); x = this.x[best]; z = this.z[best]; pts.push([x, z]);
    }
    if (pts.length < 2) return;
    this.events.push({ t: 'bolt', pts });
    for (const i of used) this.hit(i, 3, 'bolt');
    if (this.boss && x * x + z * z < 9) this.hurtBoss(this.st.power * 3, false);
  }

  /** 丸い範囲を切る。segment(前の位置→今の位置)で、速く動かしてもすり抜けない */
  private sweep(ax: number, az: number, bx: number, bz: number, r: number, mult: number, rate: number, src: Src) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, rr = (r + 0.22) ** 2;
    for (let i = 0; i < this.n; i++) {
      if (this.grow[i] < 1 || this.next[i] > this.time) continue;
      const px = this.x[i] - ax, pz = this.z[i] - az;
      const k = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l2)) : 0;
      if ((px - dx * k) ** 2 + (pz - dz * k) ** 2 > rr) continue;
      this.next[i] = this.time + 1 / rate;
      this.hit(i, mult, src);
    }
  }
  private touchBoss(x: number, z: number, r: number, mult: number) {
    if (!this.boss || this.bossDead || x * x + z * z > (r + this.boss.radius) ** 2) return false;
    const crit = this.rnd() < this.st.crit;
    this.hurtBoss(this.st.power * mult * (crit ? this.st.critMult : 1), crit);
    return true;
  }

  update(dt: number, tx: number, tz: number, active: boolean) {
    if (this.over) return;
    const st = this.st, rnd = this.rnd;
    this.time += dt;
    if (this.combo && (this.comboT -= dt) <= 0) this.combo = 0;

    // 刃:少しだけ遅れてカーソルについてくる
    const ox = this.bx, oz = this.bz, k = 1 - Math.exp(-dt * 22);
    const lim = 34 * dt; let mx = (tx - ox) * k, mz = (tz - oz) * k; const ml = Math.hypot(mx, mz);
    if (ml > lim) { mx *= lim / ml; mz *= lim / ml; }
    this.bx += mx; this.bz += mz; this.active = active;
    const oa = this.orbit; this.orbit += dt * 5.2;
    if (active) {
      this.sweep(ox, oz, this.bx, this.bz, st.radius, 1, st.rate, 'blade');
      const R = st.radius * 1.75;
      if (st.twin) this.sweep(ox + Math.cos(oa) * R, oz + Math.sin(oa) * R, this.bx + Math.cos(this.orbit) * R, this.bz + Math.sin(this.orbit) * R, st.radius * 0.75, 1, st.rate, 'blade');
      if (this.time >= this.bossNext) {
        let h = this.touchBoss(this.bx, this.bz, st.radius, 1);
        if (st.twin) h = this.touchBoss(this.bx + Math.cos(this.orbit) * R, this.bz + Math.sin(this.orbit) * R, st.radius * 0.75, 1) || h;
        if (h) this.bossNext = this.time + 1 / st.rate;
      }
    }

    // 育つ
    const g = dt * st.grow / REGROW;
    for (let i = 0; i < this.n; i++) if (this.grow[i] >= 0 && this.grow[i] < 1) this.grow[i] = Math.min(1, this.grow[i] + g);
    if (st.rain) {
      if (this.raining > 0) this.raining -= dt;
      if ((this.rainT -= dt) <= 0) {
        this.rainT = st.rain; this.raining = 1.6; this.events.push({ t: 'rain' });
        for (let i = 0; i < this.n; i++) if (this.grow[i] >= 0) this.grow[i] = Math.min(1, this.grow[i] + 0.65);
      }
    }

    // はじける
    for (let b = 0; b < this.bursts.length; b++) {
      const q = this.bursts[b];
      if (q.at > this.time) continue;
      this.bursts.splice(b--, 1);
      this.events.push({ t: 'burst', x: q.x, z: q.z, r: st.popRadius });
      for (let i = 0; i < this.n; i++) if (this.grow[i] >= 1 && (this.x[i] - q.x) ** 2 + (this.z[i] - q.z) ** 2 < st.popRadius ** 2) this.hit(i, st.popPower, 'pop');
      this.touchBoss(q.x, q.z, st.popRadius, st.popPower);
    }

    // どうぶつ
    for (const p of this.pets) {
      if ((p.cd -= dt) <= 0) {
        p.cd = p.dog ? 0.9 : 0.6;
        if (this.boss && !this.bossDead && rnd() < 0.5) p.target = -2;
        else {
          let best = -1, bd = 1e9;
          for (let q = 0; q < 24; q++) {
            const i = (rnd() * this.n) | 0;
            if (this.grow[i] < 1) continue;
            const d = (this.x[i] - p.x) ** 2 + (this.z[i] - p.z) ** 2 + (p.dog ? -2 : 1) * rnd() * 12;
            if (p.dog ? d > (best < 0 ? -1e9 : bd) || best < 0 : d < bd) { bd = d; best = i; }
          }
          p.target = best;
        }
      }
      const gx = p.target === -2 ? 0 : p.target >= 0 ? this.x[p.target] : p.x, gz = p.target === -2 ? 0 : p.target >= 0 ? this.z[p.target] : p.z;
      const dx = gx - p.x, dz = gz - p.z, l = Math.hypot(dx, dz), v = (p.dog ? 8 : 3.4) * (1 + 0.1 * (Math.log(st.petPower) / Math.log(1.5)));
      const ax = p.x, az = p.z;
      p.run = l > 0.3 ? 1 : 0;
      if (l > 0.3) { const m = Math.min(l, v * dt) / l; p.x += dx * m; p.z += dz * m; p.dir = Math.atan2(dx, dz); }
      this.sweep(ax, az, p.x, p.z, p.dog ? 0.95 : 0.7, st.petPower * (p.dog ? 1.2 : 0.7), 4, 'pet');
      if (p.target === -2 && rnd() < dt * 4) this.touchBoss(p.x, p.z, 0.8, st.petPower * (p.dog ? 1.2 : 0.7));
    }

    // つむじ風
    while (this.tornados.length < st.tornado) { const a = rnd() * 6.283; this.tornados.push({ x: (rnd() - 0.5) * this.w, z: (rnd() - 0.5) * this.d, vx: Math.cos(a) * 3.6, vz: Math.sin(a) * 3.6, life: 1 }); }
    for (const w of this.tornados) {
      const ax = w.x, az = w.z, t = (rnd() - 0.5) * 6 * dt, cs = Math.cos(t), sn = Math.sin(t);
      [w.vx, w.vz] = [w.vx * cs - w.vz * sn, w.vx * sn + w.vz * cs];
      w.x += w.vx * dt; w.z += w.vz * dt;
      if (Math.abs(w.x) > this.w / 2) { w.vx = -Math.sign(w.x) * Math.abs(w.vx); }
      if (Math.abs(w.z) > this.d / 2) { w.vz = -Math.sign(w.z) * Math.abs(w.vz); }
      this.sweep(ax, az, w.x, w.z, 1.15, 1.2, 4, 'tornado');
      if (rnd() < dt * 4) this.touchBoss(w.x, w.z, 1.15, 1.2);
    }

    // トラクター
    if (st.tractor) {
      if (!this.tractor && (this.tractorT -= dt) <= 0) {
        this.tractorT = st.tractor;
        const dir = rnd() < 0.5 ? 1 : -1;
        this.tractor = { x: -dir * (this.w / 2 + 3), z: (rnd() - 0.5) * (this.d - 2.4), dir, hit: new Uint8Array(this.n), boss: false };
        this.events.push({ t: 'tractor' });
      }
      const t = this.tractor;
      if (t) {
        t.x += t.dir * 10 * dt;
        for (let i = 0; i < this.n; i++) if (!t.hit[i] && this.grow[i] >= 1 && Math.abs(this.z[i] - t.z) < 1.35 && Math.abs(this.x[i] - t.x) < 1) { t.hit[i] = 1; this.hit(i, 6 * st.tractorPower, 'tractor'); }
        if (!t.boss && Math.abs(t.x) < 1 && this.boss && Math.abs(t.z) < 1.35 + this.boss.radius) { t.boss = true; this.hurtBoss(st.power * 12 * st.tractorPower, true); }
        if (Math.abs(t.x) > this.w / 2 + 4) this.tractor = null;
      }
    }
  }

  /** 日が暮れたときに1回だけ呼ぶ */
  finish() {
    this.s.days++; this.s.bestDay = Math.max(this.s.bestDay, this.coins);
  }
}
