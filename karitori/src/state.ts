import { CROPS, FIELD, FRONT, GIFT_DAYS, GOLD, MAXN, NODE, NODES, SPACING, stats, type Node, type StatId } from './data';

const KEY = 'karitori.save.v3', OLD = 'karitori.save.v2';
const C = MAXN * MAXN;
export const cx = (i: number) => ((i % MAXN) - (MAXN - 1) / 2) * SPACING;
export const cz = (i: number) => FRONT - Math.floor(i / MAXN) * SPACING;
/** day: 日中 / dusk: 日が暮れて、売って帰るまで / hut: 小屋の中 */
export type Phase = 'day' | 'dusk' | 'hut';
export type View = 'own' | 'open' | 'half' | 'shade' | 'none';
const blank = () => ({ got: CROPS.map(() => 0), sold: CROPS.map(() => 0), coins: 0, gold: 0 });

/** お金・スキルツリー・一日の進み・畑の中身。描画のことは知らない */
export class Game {
  coins = 0; earned = 0; picked = 0; sold = 0; now = 0; seed = 0; tool: 0 | 1 | 2 = 0;
  day = 1; clock = 0; phase: Phase = 'day'; best = 0; later = 0;
  /** その日の記録 */
  rec = blank();
  own = new Set(['o']);
  bag = CROPS.map(() => 0);
  opt = { sens: 1, se: 0.7, bgm: 0.4, quality: 1 };
  crop = new Int8Array(C).fill(-1); t0 = new Float32Array(C); dur = new Float32Array(C).fill(1); tug = new Float32Array(C);
  empty: number[] = [];
  st = stats(this.own);

  get bagCount() { return this.bag.reduce((a, b) => a + b, 0); }
  /** 種を持っているか */
  has(c: number) { return c === 0 || this.st[('c' + c) as StatId] > 0; }
  /** いま収穫や種まきができるか */
  get working() { return this.phase === 'day' || (this.phase === 'dusk' && this.clock < this.st.day + this.st.over); }
  get left() { return this.st.day - this.clock; }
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
    const dew = this.st.dew && this.phase === 'day' && this.clock < this.st.day / 2 ? 0.5 : 1;
    this.crop[i] = c; this.dur[i] = CROPS[c].grow * this.st.grow * dew * (0.85 + Math.random() * 0.3); this.t0[i] = this.now - this.dur[i] * done; this.tug[i] = 0;
  }
  clear(i: number) { this.crop[i] = -1; this.tug[i] = 0; this.empty.push(i); }
  /** 自動の種まきで次に植える場所(先にあいた順) */
  nextEmpty() { while (this.empty.length) { const i = this.empty.shift()!; if (this.crop[i] < 0 && this.active(i)) return i; } return -1; }

  /** ツリーでの見え方。買うと隣が開き、その先は影だけ見える */
  view(n: Node): View {
    if (this.own.has(n.id)) return 'own';
    const k = n.need.filter((q) => this.own.has(q)).length;
    if (k === n.need.length) return 'open'; if (k) return 'half';
    return n.need.some((q) => { const m = NODE.get(q)!; return m.need.every((p) => this.own.has(p)); }) ? 'shade' : 'none';
  }
  canBuy(n: Node) { return this.view(n) === 'open' && this.coins >= n.cost; }
  buy(n: Node) { if (!this.canBuy(n)) return false; this.coins -= n.cost; this.own.add(n.id); this.st = stats(this.own); return true; }

  refresh() { this.st = stats(this.own); }
  get morning() { return this.phase === 'day' && this.clock < 30; }
  /** 1個の売り値。朝市・夜市・品ぞろえ・畑の広さも効く */
  value(c: number, full = false) {
    const s = this.st, kinds = this.rec.sold.filter(Boolean).length;
    return CROPS[c].price * s.price * s[('p' + c) as StatId] * (1 + s.variety * kinds) * (1 + s.fame * s.field) * (1 + (full ? s.bulk : 0)) * (1 + (this.morning ? s.early : 0)) * (1 + (this.phase === 'dusk' ? s.market : 0));
  }
  gain(v: number) { this.coins += v; this.earned += v; this.rec.coins += v; }
  goldValue(c: number) { return CROPS[c].price * this.st.price * this.st[('p' + c) as StatId] * GOLD * this.st.goldX; }

  /** 小屋に入る。その日の売り上げが過去最高なら true */
  enter() { this.phase = 'hut'; this.later = this.rec.coins * this.st.later; const top = this.rec.coins > this.best; this.best = Math.max(this.best, this.rec.coins); return top && this.day > 1; }
  /** 寝て次の日へ。夜のうちに、植えてある物が全部育つ */
  sleep() {
    this.day++; this.clock = 0; this.phase = 'day'; this.rec = blank(); const late = this.later; this.later = 0; if (late) this.gain(late);
    const fill = this.day <= GIFT_DAYS || this.st.night > 0; this.empty = [];
    for (const i of this.cells()) { if (this.crop[i] < 0 && fill) this.crop[i] = this.seed; if (this.crop[i] >= 0) this.plant(i, this.crop[i], 1.3); else this.empty.push(i); }
    return late;
  }
  fresh() { for (const i of this.cells()) this.plant(i, 0, 1.3); }
  save() {
    let f = ''; for (const i of this.cells()) f += this.crop[i] < 0 ? '.' : this.ripe(i) ? String(this.crop[i]) : 'abcdefg'[this.crop[i]];
    const { coins, earned, picked, sold, seed, tool, day, clock, phase, best, later, rec, bag, opt } = this;
    try { localStorage.setItem(KEY, JSON.stringify({ coins, earned, picked, sold, seed, tool, day, clock, phase, best, later, rec, bag, opt, own: [...this.own], f })); } catch { /* 保存できない環境では何もしない */ }
  }
  load() {
    try {
      const old = JSON.parse(localStorage.getItem(OLD) ?? 'null'), d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (!d) { if (old?.opt) Object.assign(this.opt, old.opt); return false; }
      const num = (v: unknown) => (Number.isFinite(+(v as number)) ? Math.max(0, +(v as number)) : 0), list = (v: unknown) => CROPS.map((_, i) => num((v as number[] | undefined)?.[i]));
      Object.assign(this, { coins: num(d.coins), earned: num(d.earned), picked: num(d.picked), sold: num(d.sold), best: num(d.best), later: num(d.later), day: Math.max(1, num(d.day)), clock: num(d.clock), phase: ['day', 'dusk', 'hut'].includes(d.phase) ? d.phase : 'day' });
      this.own = new Set(['o', ...NODES.map((n) => n.id).filter((k) => d.own?.includes(k))]); this.st = stats(this.own); this.bag = list(d.bag); Object.assign(this.opt, d.opt);
      this.rec = { got: list(d.rec?.got), sold: list(d.rec?.sold), coins: num(d.rec?.coins), gold: num(d.rec?.gold) };
      this.seed = this.has(d.seed | 0) ? d.seed | 0 : 0; this.tool = d.tool === 1 && this.st.fork ? 1 : d.tool === 2 && this.st.vac ? 2 : 0;
      let k = 0; const f = String(d.f ?? '');
      if (f.length !== FIELD[this.st.field] ** 2) { this.fresh(); return true; }
      for (const i of this.cells()) { const ch = f[k++], a = 'abcdefg'.indexOf(ch); if (ch === '.') this.empty.push(i); else this.plant(i, a >= 0 ? a : Math.min(6, +ch || 0), a >= 0 ? 0.5 : 1.3); }
      return true;
    } catch { return false; }
  }
  static wipe() { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD); } catch { /* なし */ } }
}
