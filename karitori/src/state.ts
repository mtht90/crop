import { AISLE, CROPS, FIELD, FRONT, GIFT_DAYS, GOLD, MAXN, NODES, SPACING, lanes, stats, type Node, type StatId } from './data';

const KEY = 'karitori.save.v5', OLD = ['karitori.save.v4', 'karitori.save.v3', 'karitori.save.v2'];
const C = MAXN * MAXN;
export const cx = (i: number) => ((i % MAXN) - (MAXN - 1) / 2) * SPACING;
export const cz = (i: number) => FRONT - Math.floor(i / MAXN) * SPACING;
/** day: 日中 / dusk: 日が暮れて、売って帰るまで / hut: 小屋の中 */
export type Phase = 'day' | 'dusk' | 'hut';
export type View = 'own' | 'open' | 'half' | 'none';
const blank = () => ({ got: CROPS.map(() => 0), sold: CROPS.map(() => 0), coins: 0, gold: 0 });

/** お金・スキルツリー・一日の進み・畑の中身。描画のことは知らない */
export class Game {
  coins = 0; earned = 0; picked = 0; dropped = 0; sold = 0; now = 0; seed = 0; tool: 0 | 1 | 2 = 0;
  day = 1; clock = 0; phase: Phase = 'day'; best = 0; later = 0;
  /** その日の記録 */
  rec = blank();
  own = new Set<string>();
  /** 吸引機にたまっている数 */
  bag = CROPS.map(() => 0);
  /** 木箱の中身(読みこんだときだけ使う) */
  boxes: number[][] = [];
  /** つづけて入れた数と、とぎれるまでの秒 */
  streak = 0; streakT = 0;
  /** もう作物を植えてある畑の広さ。小屋で広げた分は、次の朝に植わる */
  grown = FIELD[0];
  opt = { sens: 1, se: 0.7, bgm: 0.4, quality: 1, purse: 0, font: 0 };
  crop = new Int8Array(C).fill(-1); t0 = new Float32Array(C); dur = new Float32Array(C).fill(1); tug = new Float32Array(C);
  empty: number[] = [];
  st = stats(this.own);
  /** ベルトが通っていて植えられない所 */
  private lane = new Uint8Array(C);

  get bagCount() { return this.bag.reduce((a, b) => a + b, 0); }
  /** つづけて入れているときの上乗せ(0〜) */
  get combo() { return this.st.combo * Math.min(1, this.streak / 30); }
  /** 種を持っているか */
  has(c: number) { return c === 0 || this.st[('c' + c) as StatId] > 0; }
  /** いま収穫や種まきができるか */
  get working() { return this.phase === 'day' || (this.phase === 'dusk' && this.clock < this.st.day + this.st.over); }
  get left() { return this.st.day - this.clock; }
  active(i: number, n = this.st.n) { if (this.lane[i]) return false; const a = (MAXN - n) / 2, x = i % MAXN; return x >= a && x < a + n && Math.floor(i / MAXN) < n; }
  *grid(n = this.st.n) { const a = (MAXN - n) / 2; for (let z = 0; z < n; z++) for (let x = a; x < a + n; x++) yield z * MAXN + x; }
  *cells(n = this.st.n) { for (const i of this.grid(n)) if (!this.lane[i]) yield i; }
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

  /** ツリーでの見え方。買うと隣が見える。その先は何も見えない */
  view(n: Node): View {
    if (this.own.has(n.id)) return 'own';
    const k = n.need.filter((q) => this.own.has(q)).length;
    return k === n.need.length ? 'open' : k ? 'half' : 'none';
  }
  canBuy(n: Node) { return this.view(n) === 'open' && this.coins >= n.cost; }
  buy(n: Node) { if (!this.canBuy(n)) return false; this.coins -= n.cost; this.own.add(n.id); this.st = stats(this.own); return true; }

  refresh() { this.st = stats(this.own); this.lay(); }
  /** ベルトの通り道をあける */
  lay() {
    const { main, cross } = lanes(this.st); this.lane.fill(0);
    for (let z = 0; z < main; z++) for (const x of [AISLE, AISLE + 1]) this.lane[z * MAXN + x] = 1;
    for (const r of cross) for (const z of [r, r + 1]) for (let x = 0; x < MAXN; x++) this.lane[z * MAXN + x] = 1;
    for (let i = 0; i < C; i++) if (this.lane[i]) this.crop[i] = -1;
  }
  get morning() { return this.phase === 'day' && this.clock < 30; }
  /** 穴に入って、その場で売れる。rail: レールで届いた / 入った額を返す */
  drop(c: number, n: number, rail = false) {
    this.streak += n; this.streakT = 2.5; const v = this.value(c, rail) * n; this.rec.sold[c] += n; this.sold += n; this.dropped += n; this.gain(v); return v;
  }
  /** 1個の売り値。朝市・夜市・品ぞろえ・畑の広さも効く */
  value(c: number, rail = false) {
    const s = this.st, kinds = this.rec.sold.filter(Boolean).length;
    return CROPS[c].price * s.price * s[('p' + c) as StatId] * (1 + s.variety * kinds) * (1 + s.fame * s.field) * (1 + (this.morning ? s.early : 0)) * (1 + (this.phase === 'dusk' ? s.market : 0)) * (1 + this.combo) * (1 + (rail ? s.beltP : 0));
  }
  gain(v: number) { this.coins += v; this.earned += v; this.rec.coins += v; }
  goldValue(c: number) { return CROPS[c].price * this.st.price * this.st[('p' + c) as StatId] * GOLD * this.st.goldX; }

  /** 小屋に入る。その日の売り上げが過去最高なら true */
  enter() { this.phase = 'hut'; this.later = this.rec.coins * this.st.later; const top = this.rec.coins > this.best; this.best = Math.max(this.best, this.rec.coins); return top && this.day > 1; }
  /** 寝て次の日へ。夜のうちに、植えてある物が全部育つ */
  sleep(left: number[]) {
    this.day++; this.clock = 0; this.phase = 'day'; this.rec = blank(); const late = this.later; this.later = 0; if (late) this.gain(late);
    this.lay(); this.streak = 0; let night = 0, nightN = 0; left.forEach((n, c) => { night += n * this.value(c, true); nightN += n; }); if (night) { this.gain(night); this.sold += nightN; }
    const fill = this.day <= GIFT_DAYS || this.st.night > 0; this.empty = [];
    for (const i of this.cells()) { if (this.crop[i] < 0 && fill) this.crop[i] = this.seed; if (this.crop[i] >= 0) this.plant(i, this.crop[i], 1.3); else this.empty.push(i); }
    return { late, night, nightN };
  }
  fresh() { for (const i of this.cells()) this.plant(i, 0, 1.3); }
  /** loose: 地面や空中にある分。読みなおしても失わないよう、売れたことにする / boxes: 木箱の中身 */
  save(loose: number[], boxes: number[][]) {
    let f = ''; for (const i of this.grid()) f += this.crop[i] < 0 ? '.' : this.ripe(i) ? String(this.crop[i]) : 'abcdefg'[this.crop[i]];
    const { coins, earned, picked, dropped, sold, seed, tool, day, clock, phase, best, later, rec, bag, opt, grown } = this;
    try { localStorage.setItem(KEY, JSON.stringify({ coins, earned, picked, dropped, sold, seed, tool, day, clock, phase, best, later, rec, bag, loose, boxes, opt, grown, own: [...this.own], f })); } catch { /* 保存できない環境では何もしない */ }
  }
  load() {
    try {
      const old = JSON.parse(OLD.map((k) => localStorage.getItem(k)).find(Boolean) ?? 'null'), d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (!d) { if (old?.opt) Object.assign(this.opt, old.opt); return false; }
      const num = (v: unknown) => (Number.isFinite(+(v as number)) ? Math.max(0, +(v as number)) : 0), list = (v: unknown) => CROPS.map((_, i) => num((v as number[] | undefined)?.[i]));
      Object.assign(this, { coins: num(d.coins), earned: num(d.earned), picked: num(d.picked), sold: num(d.sold), dropped: num(d.dropped), best: num(d.best), later: num(d.later), day: Math.max(1, num(d.day)), clock: num(d.clock), phase: ['day', 'dusk', 'hut'].includes(d.phase) ? d.phase : 'day' });
      this.own = new Set(NODES.map((n) => n.id).filter((k) => d.own?.includes(k))); this.refresh(); this.bag = list(d.bag); this.boxes = (Array.isArray(d.boxes) ? d.boxes : []).slice(0, 4).map(list); this.grown = FIELD.includes(d.grown) ? d.grown : this.st.n; Object.assign(this.opt, d.opt);
      this.rec = { got: list(d.rec?.got), sold: list(d.rec?.sold), coins: num(d.rec?.coins), gold: num(d.rec?.gold) };
      this.seed = this.has(d.seed | 0) ? d.seed | 0 : 0; this.tool = d.tool === 1 && this.st.fork ? 1 : d.tool === 2 && this.st.vac ? 2 : 0;
      list(d.loose).forEach((n, c) => this.gain(n * this.value(c)));
      let k = 0; const f = String(d.f ?? '');
      if (f.length !== FIELD[this.st.field] ** 2) { this.fresh(); return true; }
      for (const i of this.grid()) { const ch = f[k++], a = 'abcdefg'.indexOf(ch); if (this.lane[i]) continue; if (ch === '.') this.empty.push(i); else this.plant(i, a >= 0 ? a : Math.min(6, +ch || 0), a >= 0 ? 0.5 : 1.3); }
      return true;
    } catch { return false; }
  }
  static wipe() { try { for (const k of [KEY, ...OLD]) localStorage.removeItem(k); } catch { /* なし */ } }
}
