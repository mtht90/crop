import { CROPS, FIELD, FRONT, MAXN, SPACING, UPS, costOf, stats, type Levels, type Up } from './data';

const KEY = 'karitori.save.v2';
const C = MAXN * MAXN;
export const cx = (i: number) => ((i % MAXN) - (MAXN - 1) / 2) * SPACING;
export const cz = (i: number) => FRONT - Math.floor(i / MAXN) * SPACING;

/** お金・強化・畑の中身。描画のことは知らない */
export class Game {
  coins = 0; earned = 0; picked = 0; sold = 0; now = 0; seed = 0; tool: 0 | 1 = 0;
  lv = Object.fromEntries(UPS.map((u) => [u.id, 0])) as Levels;
  seeds = CROPS.map((c) => c.unlock === 0);
  bag = CROPS.map(() => 0);
  opt = { sens: 1, se: 0.7, bgm: 0.4, quality: 1 };
  crop = new Int8Array(C).fill(-1); t0 = new Float32Array(C); dur = new Float32Array(C).fill(1); tug = new Float32Array(C);
  empty: number[] = [];
  st = stats(this.lv);

  get bagCount() { return this.bag.reduce((a, b) => a + b, 0); }
  active(i: number, n = this.st.n) { const a = (MAXN - n) / 2, x = i % MAXN; return x >= a && x < a + n && Math.floor(i / MAXN) < n; }
  *cells(n = this.st.n) { const a = (MAXN - n) / 2; for (let z = 0; z < n; z++) for (let x = a; x < a + n; x++) yield z * MAXN + x; }
  /** 座標のまわりの株 */
  near(x: number, z: number, r: number, f: (i: number, d: number) => void) {
    const h = (MAXN - 1) / 2, X = x / SPACING + h, Z = (FRONT - z) / SPACING, q = r / SPACING;
    for (let j = Math.max(0, Math.ceil(Z - q)); j <= Math.min(MAXN - 1, Z + q); j++) for (let i = Math.max(0, Math.ceil(X - q)); i <= Math.min(MAXN - 1, X + q); i++) {
      const k = j * MAXN + i, d = Math.hypot(i - X, j - Z) * SPACING; if (d <= r && this.active(k)) f(k, d);
    }
  }
  ripe(i: number) { return this.crop[i] >= 0 && this.now - this.t0[i] >= this.dur[i]; }
  plant(i: number, c: number, done = 0) {
    this.crop[i] = c; this.dur[i] = CROPS[c].grow * this.st.grow * (0.85 + Math.random() * 0.3); this.t0[i] = this.now - this.dur[i] * done; this.tug[i] = 0;
  }
  clear(i: number) { this.crop[i] = -1; this.tug[i] = 0; this.empty.push(i); }
  /** 自動の種まきで次に植える場所(先にあいた順) */
  nextEmpty() { while (this.empty.length) { const i = this.empty.shift()!; if (this.crop[i] < 0 && this.active(i)) return i; } return -1; }

  open(u: Up) { return !u.need || this.lv[u.need] > 0; }
  cost(u: Up) { return costOf(u, this.lv[u.id]); }
  buy(u: Up) {
    const c = this.cost(u); if (this.lv[u.id] >= u.max || !this.open(u) || this.coins < c) return false;
    this.coins -= c; this.lv[u.id]++; this.st = stats(this.lv); return true;
  }
  buySeed(c: number) { if (this.seeds[c] || this.coins < CROPS[c].unlock) return false; this.coins -= CROPS[c].unlock; this.seeds[c] = true; return true; }
  value(c: number) { return CROPS[c].price * this.st.price; }

  fresh() { for (const i of this.cells()) this.plant(i, 0, 1.2); }
  save() {
    let f = ''; for (const i of this.cells()) f += this.crop[i] < 0 ? '.' : this.crop[i] + (this.ripe(i) ? 0 : 10) < 10 ? String(this.crop[i]) : 'abcdefg'[this.crop[i]];
    const { coins, earned, picked, sold, seed, tool, lv, seeds, bag, opt } = this;
    try { localStorage.setItem(KEY, JSON.stringify({ coins, earned, picked, sold, seed, tool, lv, seeds, bag, opt, f })); } catch { /* 保存できない環境では何もしない */ }
  }
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (!d) return false;
      Object.assign(this, { coins: +d.coins || 0, earned: +d.earned || 0, picked: +d.picked || 0, sold: +d.sold || 0, seed: d.seed | 0, tool: d.tool ? 1 : 0 });
      for (const u of UPS) this.lv[u.id] = Math.max(0, Math.min(u.max, d.lv?.[u.id] | 0));
      this.seeds = CROPS.map((c, i) => c.unlock === 0 || !!d.seeds?.[i]); this.bag = CROPS.map((_, i) => d.bag?.[i] | 0); Object.assign(this.opt, d.opt); this.st = stats(this.lv);
      if (!this.seeds[this.seed]) this.seed = 0;
      let k = 0; const f = String(d.f ?? '');
      if (f.length !== FIELD[this.lv.field] ** 2) { this.fresh(); return true; }
      for (const i of this.cells()) { const ch = f[k++], a = 'abcdefg'.indexOf(ch); if (ch === '.') this.empty.push(i); else this.plant(i, a >= 0 ? a : Math.min(6, +ch || 0), a >= 0 ? 0.5 : 1.2); }
      return true;
    } catch { return false; }
  }
  static wipe() { try { localStorage.removeItem(KEY); } catch { /* なし */ } }
}
