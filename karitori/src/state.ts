import { GOALS, NODE, tier, GRIDS, TRACKS, BOMB, WAGES, AGE, BH, BW, CROPS, DEBT, DIR, FIELD, FRESH, FRONT, GOLD, LAST, MAXN, NODES, POINTS, SOIL, SPACING, bi, bj, bkey, chain, aged, pointsFor, stageOf, stats, type Node, type StatId, type WareId, WARES, WARE, WAS, GIFT, noBuys, FARM, PACK, SEEDS0, seedCost, RICH, NIGHT, START, BASE } from './data';

import { ENGLISH } from './lang';
import { MAIL } from './mail';
import { LAST as KEEP, QUICK, POTS, check, child, count, look, newLab, pure, result, wild, type Breed, type Gene, type Lab, type Look, type Mark, type Plant } from './genes';

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
/** テストモードの段階。選んで開きなおしたときだけ 0 以上。保存も読みこみもしない */
export const TRY = (() => { if (__SITE__) return -1; try { const v = sessionStorage.getItem('karitori.try'); sessionStorage.removeItem('karitori.try'); return v === null || !sessionStorage.getItem('karitori.go') ? -1 : Math.max(0, Math.floor(+v) || 0); } catch { return -1; } })();
/** 農場は3つまで。いま開いている番号と、保存の名前 */
export const SLOTS = 3, SLOT = Math.min(SLOTS - 1, Math.max(0, Math.floor(+(read('karitori.slot') ?? 0)) || 0));
const keyOf = (n: number) => 'karitori.save.v5' + (n ? `.${n + 1}` : ''), KEY = keyOf(SLOT), OLD = SLOT ? [] : ['karitori.save.v4', 'karitori.save.v3', 'karitori.save.v2'];
export type Peek = { day: number; farm: number; coins: number; own: number[]; paid: boolean };
export const OPT = { sens: 1, all: 1, se: 0.7, bgm: 0.4, quality: 1, fov: 72, bright: 1, bob: 1, flip: 0, duck: 0, fps: 0, /** 血を見せる */ gore: 1, /** 0 日本語 / 1 英語 */ lang: ENGLISH ? 1 : 0 };
const C = MAXN * MAXN, SOILS = TRACKS[1].nodes;
export const cx = (i: number) => ((i % MAXN) - (MAXN - 1) / 2) * SPACING;
export const cz = (i: number) => FRONT - Math.floor(i / MAXN) * SPACING;
/** day: 日中 / dusk: 日が暮れて、売って帰るまで / hut: 小屋の中 */
export type Phase = 'day' | 'dusk' | 'hut';
export type Tool = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** コンポスター。k: ます目 / raw: くさる前の作物の数 / done: 堆肥になった作物の数 */
export type Bin = { k: number; raw: number; done: number };
/** 1ますに1つ置く道具 */
export type Single = 'spr' | 'bin' | 'sort';
/** 玄関に届く荷物。k: 中身 / n: 数 */
export type Parcel = { k: WareId; n: number };
/** 充電台。k: 台のます目 / d: パネルのある向き */
export type Dock = { k: number; d: number };
/** 畑に生えている巨大作物。k: まんなかのます目 / hp: のこりの引く回数 */
export type Giant = { k: number; c: number; hp: number };
/** 巨大作物を抜くのに要る力 */
export const TOUGH = 30;
/** 置いたコンベア1本。k: 始まりのます目 / d: 向き / n: ますの数 */
export type Belt = { k: number; d: number; n: number };
export const along = (b: Belt) => Array.from({ length: b.n }, (_, m) => bkey(bi(b.k) + DIR[b.d][0] * m, bj(b.k) + DIR[b.d][1] * m));
const square = (k: number) => { const l: number[] = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) l.push(bkey(bi(k) + a, bj(k) + b)); return l; };
/** 充電台がふさぐます目。台と、うしろのパネル */
export const base = (q: Dock) => [q.k, bkey(bi(q.k) + DIR[q.d][0], bj(q.k) + DIR[q.d][1])];
/** 品評会。はじめの日(通算)と、何日ごとか */
export const FAIR0 = 100, FAIRN = 5;
/** 品評会に出す作物1つの重さ(g)。ふつうの大きさのとき */
export const GRAMS = [180, 90, 240, 210, 160, 320, 5200];
/** 1日にかけられる、黒板の線の数 */
export const LINES = 2;
export type View = 'own' | 'open' | 'half' | 'none';
/** 記録に書く字。種類と、熟してからの鮮度 */
const RIPE = '0123456ABCDEFGHIJKLMNOPQRSTU';
const blank = () => ({ got: CROPS.map(() => 0), sold: CROPS.map(() => 0), coins: 0, gold: 0, /** 一晩でだめになった数 */ lost: 0, /** とれたてで売れた数 */ fresh: 0, /** 農夫がはこんだ数と、はらった日当 */ hauled: 0, pay: 0, /** 品評会の順位(1〜4。0 は出していない)と、もらった額 */ rank: 0, prize: 0 });

/** お金・スキルツリー・一日の進み・畑の中身。描画のことは知らない */
export class Game {
  coins = 0; earned = 0; picked = 0; dropped = 0; sold = 0; now = 0; seed = 0; /** 0 手 / 1 フォーク / 2 掃除機 / 3 コンベアを置く / 4 ハンマー / 5 ボマー / 6 ホース */ tool: Tool = 0;
  day = 1; clock = 0; phase: Phase = 'day'; best = 0; later = 0;
  /** その日の記録 */
  rec = blank();
  own = new Set<string>();
  /** 手持ちの種の数(作物ごと) */
  seeds: number[] = CROPS.map((_, i) => (i ? 0 : SEEDS0));
  /** 農場を売ったポイントと、それで買った強化。どちらも農場を売っても残る */
  points = 0; pts = new Set<string>();
  /** いくつめの農場か / この農場でかせいだ額 / 前の農場までの日数 / 売ったあと、次の農場へ行く前か / 借金を返したか */
  farm = 1; lap = 0; past = 0; moving = false; paid = false;
  /** 届いたメール [名前, 通算の日]。null は、メールがなかった前の版の記録 / もう届けないもの / きょう起きたこと / きのうだめにした数 */
  mail: [string, number][] | null = null; told: string[] = []; marks: string[] = []; spilt = 0;
  /** 置いたコンベアと、手元の本数 */
  belts: Belt[] = []; stock = 0;
  /** 置いたアームのます目と、手元の数 / 走っているルンバの数と、かごの中身 */
  arms: number[] = []; stockA = 0; bots = 0; /** 届いて使っている、2つめからの木箱 */ extraBox = 0; /** 店で買い足した数 */ buys = noBuys(); cages: number[][] = [];
  /** 置いた充電台と、手元の数 / 畑の巨大作物と、抜いたあとの置き場所 [作物, x, z] / 草刈り機の場所と荷台 / 手元の爆弾 */
  docks: Dock[] = []; stockD = 0; giant: Giant | null = null; big: [number, number, number][] = []; mower: { x: number; z: number; yaw: number; bag: number[] } | null = null; bombs = 0;
  /** 置いたスプリンクラー・コンポスターと、選別機(のせたコンベアのます目) / 手元の数 / しまったコンポスターに残っていた作物 */
  sprs: number[] = []; bins: Bin[] = []; sorts: number[] = []; spare: Record<Single, number> = { spr: 0, bin: 0, sort: 0 }; mash = 0;
  /** 持っている堆肥(何株分か) / 右クリックで、種のかわりに堆肥をまく */ muck = 0; spread = false;
  /** ぬれた土が乾く時刻 / 堆肥のききめが残っている収穫の回数 / 育っている株に、1 水 2 堆肥 がきいたか */
  /** じょうろの水。出せる秒 */ can = BASE.can;
  wet = new Float32Array(C); rich = new Uint8Array(C); private fed = new Uint8Array(C);
  /** 雇った農夫。w: 決めた日当(WAGES の番号) / paid: 今日はらった日当 / done: 今日はこんだ数 */
  hands: { w: number; paid: number; done: number }[] = []; /** 日当が払えなかった人数 */ owed = 0;
  /** ます目 → 流れる向きと、どの1本か */
  tiles = new Map<number, number>(); owner = new Map<number, Belt>();
  /** 注文した物(次の朝に届く)と、玄関に届いている荷物 */
  order: Parcel[] = []; parcels: Parcel[] = [];
  /** 掃除機にたまっている数と、その鮮度 */
  bag = CROPS.map(() => 0); age = aged();
  /** 木箱の中身(読みこんだときだけ使う) */
  boxes: number[][] = [];
  /** つづけて入れた数と、とぎれるまでの秒 */
  streak = 0; streakT = 0;
  /** もう作物を植えてある畑の広さ。小屋で広げた分は、次の朝に植わる */
  grown = FIELD[0];
  opt = { ...OPT };
  /** 温室と品種改良 / 株ごとの長もち(0〜5) */ lab: Lab = newLab(CROPS.length); private hardy = new Uint8Array(C);
  /** 品評会。c: きょうの作物 / foes: 相手の重さ / mine: 自分が出した重さ(0 はまだ) / 開いた回数 / 作物ごとの1位の数 / とったトロフィー(農場を売っても残る) */
  fair: { c: number; foes: number[]; mine: number } | null = null; fairs = 0; wins = CROPS.map(() => 0); cups = 0;
  crop = new Int8Array(C).fill(-1); t0 = new Float32Array(C); dur = new Float32Array(C).fill(1); tug = new Float32Array(C);
  empty: number[] = []; private head = 0;
  st = stats(this.own);
  /** コンベアが通っていて植えられない所 */
  private lane = new Uint8Array(C);

  get bagCount() { return this.bag.reduce((a, b) => a + b, 0); }
  /** つづけて入れているときの上乗せ(0〜) */
  get combo() { return this.st.combo * Math.min(1, this.streak / 30); }
  /** 種を持っているか */
  has(c: number) { return c === 0 || this.st[('c' + c) as StatId] > 0; }
  /** いま収穫や種まきができるか */
  /** 畑の仕事ができるか。夜もできる */
  get working() { return this.phase !== 'hut'; }
  /** 穴が動いているか。日が暮れると止まる。残業を買うと、しばらく動きつづける */
  get open() { return this.phase === 'day' || (this.phase === 'dusk' && this.clock < this.st.day + this.st.over); }
  /** 機械が動く時間か。夜は全部止まる */
  get power() { return this.open; }
  /** 残業の時間(夕方)か / 終業して真っ暗か */
  get evening() { return this.phase === 'dusk' && this.open; }
  get dark() { return this.phase === 'dusk' && !this.open; }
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
  /** 抜けるか。変わり株は、手でそっと抜くときだけ(道具や機械は、よけて通る) */
  ripe(i: number) { return this.full(i) && !this.lab.odd.has(i); }
  private full(i: number) { return this.crop[i] >= 0 && this.now - this.t0[i] >= this.dur[i]; }
  /** 植わったままで傷む速さ。i: 株の番号(長もちする品種なら、おそい) */
  rate(c: number, i = -1) { return Math.max(0.6, CROPS[c].rot) / this.st.keepG / (i < 0 ? 1 : KEEP[this.hardy[i]]); }
  /** 抜いたあとの作物が、何倍長もちするか */
  last(c: number) { const b = this.lab.breed[c]; return b ? KEEP[result(b.g, this.lab.at[c])[1]] : 1; }
  /** 植わっている株の鮮度。0 とれたて 〜 3 傷んだ */
  stage(i: number) { return stageOf((this.now - this.t0[i] - this.dur[i]) * this.rate(this.crop[i], i), SOIL); }
  /** old: 熟してからの秒 */
  plant(i: number, c: number, done = 0, old = 0) {
    const dew = this.st.dew && this.phase === 'day' && this.clock < this.st.day / 2 ? 0.5 : 1;
    // 株ごとの育つ速さ。やせた土ほど、早い株と遅い株の差が大きい
    this.fed[i] = (this.wet[i] > this.now ? 1 : 0) | (this.rich[i] ? 2 : 0); const quick = (this.fed[i] & 1 ? this.st.wetK : this.st.dryK) * (this.fed[i] & 2 ? RICH : 1);
    // 品種。粒がそろっていれば、どの株も同じ。そろっていなければ、1株ずつちがう子になる
    const b = this.lab.breed[c], [fast, hard] = b ? result(pure(b.g) ? b.g : child(b.g, b.g), this.lab.at[c]) : [0, 0]; this.hardy[i] = hard;
    this.crop[i] = c; this.dur[i] = CROPS[c].grow * this.st.grow * QUICK[fast] * quick * dew * 2 ** ((Math.random() + Math.random() - 1) * this.st.vary * 1.5); this.t0[i] = this.now - this.dur[i] * done - old / this.rate(c, i); this.tug[i] = 0;
  }
  /** 育っているとちゅうの株を早める。同じ株には、水と堆肥が1回ずつだけきく */
  private hasten(i: number, bit: number, k: number) { const e = this.now - this.t0[i], d = this.dur[i]; if (this.crop[i] < 0 || this.fed[i] & bit || e >= d) return false; this.fed[i] |= bit; this.dur[i] = d * k; this.t0[i] = this.now - (e / d) * this.dur[i]; return true; }
  /** 水がきいて、育っているところか(土が黒いままになる) */
  moist(i: number) { return (this.fed[i] & 1) > 0 && this.crop[i] >= 0 && !this.full(i); }
  /** 土をぬらす。株の育ちが変わったら true */
  water(i: number) { this.wet[i] = this.now + this.st.wetT; return this.hasten(i, 1, this.st.wetK / this.st.dryK); }
  /** 堆肥をまく。まけたら 1、株の育ちも変わったら 2 */
  dress(i: number): 0 | 1 | 2 { if (this.muck < 1 || this.rich[i] >= this.st.richN) return 0; this.muck--; this.rich[i] = this.st.richN; return this.hasten(i, 2, RICH) ? 2 : 1; }
  /** 堆肥を使える(コンポスターを持っている)か */
  get dung() { return this.own.has('co1'); }
  /** コンポスターから、できた堆肥を全部とる。何株分とれたか */
  scoop(b: Bin) { const n = Math.floor(b.done * this.st.binX); b.done = 0; this.muck += n; return n; }
  /** 作物がくさって、堆肥になっていく */
  rot(dt: number) { for (const b of this.bins) if (b.raw > 0) { const n = Math.min(b.raw, dt * this.st.binV * Math.max(1, b.raw / 150)); b.raw -= n; b.done += n; if (b.raw < 0.01) { b.done = Math.round(b.done + b.raw); b.raw = 0; } } }
  /** 1ますの道具を置く / しまう。選別機はコンベアにのせる */
  putOne(t: Single, k: number) { if (this.spare[t] < 1) return false; this.spare[t]--; if (t === 'spr') this.sprs.push(k); else if (t === 'sort') this.sorts.push(k); else { this.bins.push({ k, raw: this.mash, done: 0 }); this.mash = 0; } this.lay(); return true; }
  takeOne(t: Single, k: number) {
    if (t === 'bin') { const b = this.bins.find((q) => q.k === k); if (!b) return; this.scoop(b); this.mash += Math.round(b.raw); this.bins = this.bins.filter((q) => q !== b); }
    else if (t === 'spr') { if (!this.sprs.includes(k)) return; this.sprs = this.sprs.filter((q) => q !== k); } else { if (!this.sorts.includes(k)) return; this.sorts = this.sorts.filter((q) => q !== k); }
    this.spare[t]++; this.lay(); if (t !== 'sort') this.free([k]);
  }
  one(t: Single, k: number) { return t === 'spr' ? this.sprs.includes(k) : t === 'sort' ? this.sorts.includes(k) : this.bins.some((b) => b.k === k); }
  /** 種を1つぶ使って植える。なければ植わらない */
  sow(i: number, c = this.seed) {
    if (this.seeds[c] < 1) return false;
    this.seeds[c]--; this.plant(i, c); return true;
  }
  /** 畑いっぱいにまける種の数(袋の数にそろえる) */
  get plot() { return Math.ceil(this.st.n ** 2 / PACK) * PACK; }
  /** 種の値段。にんじんだけは、お金も種もないとき1袋もらえる */
  seedPrice(c: number, n: number) { return c === 0 && n === PACK && this.seeds[0] < 1 && this.coins < seedCost(0) * PACK ? 0 : seedCost(c) * n; }
  buySeeds(c: number, n: number) { const v = this.seedPrice(c, n); if (!this.has(c) || n < 1 || this.coins < v) return false; this.coins -= v; this.seeds[c] += n; return true; }
  /** ボマー1個の値段と、買えるか */
  get bombPrice() { return BOMB[(this.own.has('bm2') ? 1 : 0) + (this.own.has('bm4') ? 1 : 0)]; }
  buyBomb() { if (this.bombs >= this.st.bombN || this.coins < this.bombPrice) return false; this.coins -= this.bombPrice; this.bombs++; return true; }
  /** 雇った人数をそろえる */
  hire() { while (this.hands.length < this.st.farm) this.hands.push({ w: 0, paid: 0, done: 0 }); this.hands.length = this.st.farm; }
  /** 朝、日当をはらう。足りない人は、その日は休む */
  private payday() { this.owed = 0; for (const q of this.hands) { const v = WAGES[q.w].pay; q.done = 0; q.paid = this.coins >= v ? q.w : 0; if (q.paid) { this.coins -= v; this.rec.pay += v; } else if (q.w) this.owed++; } }
  /** 日当を決めたときに、いまはらう額。上げた分だけ(下げた分は次の朝から) */
  extra(i: number, w: number) { return this.phase === 'day' ? Math.max(0, WAGES[w].pay - WAGES[this.hands[i].paid].pay) : 0; }
  setWage(i: number, w: number) { const q = this.hands[i], v = this.extra(i, w); if (v > this.coins) return false; q.w = w; if (v) { this.coins -= v; this.rec.pay += v; q.paid = w; } return true; }
  /** 店に並んでいるか / いくつ持っているか(まだ届いていない分も) / 次の1つの値段(1ドル単位) / 買う。次の朝に届く */
  sells(k: WareId) { return this.own.has(WARE[k].need); }
  count(k: WareId) { return this.sells(k) ? this.st[WARE[k].stat] : 0; }
  coming(k: WareId) { return this.order.reduce((a, p) => a + (p.k === k ? p.n : 0), 0); }
  price(k: WareId) { return Math.round(WARE[k].cost * WARE[k].up ** this.buys[k]); }
  buyWare(k: WareId) { const v = this.price(k); if (!this.sells(k) || this.count(k) >= WARE[k].max || this.coins < v) return false; this.coins -= v; this.buys[k]++; this.st = this.calc(); this.send(k, 1); return true; }
  private send(k: WareId, n: number) { const p = this.order.find((q) => q.k === k); if (p) p.n += n; else this.order.push({ k, n }); }
  clear(i: number) { this.lab.odd.delete(i); this.crop[i] = -1; this.tug[i] = 0; this.empty.push(i); }
  /** 自動の種まきで次に植える場所(先にあいた順) */
  nextEmpty() { const l = this.empty; while (this.head < l.length) { const i = l[this.head++]; if (this.crop[i] < 0 && this.active(i)) { if (this.head > 4096) { l.splice(0, this.head); this.head = 0; } return i; } } l.length = this.head = 0; return -1; }

  /** ツリーでの見え方。買うと隣が見える。その先は何も見えない */
  view(n: Node): View {
    const own = n.pt ? this.pts : this.own; if (own.has(n.id)) return 'own';
    const k = n.need.filter((q) => own.has(q)).length;
    if (!n.pt && tier(n.id) > this.step) return 'none'; if (n.id === GOALS[this.step] && k < n.need.length) return 'half'; // 次の目標は、買えなくても見えている
    return k === n.need.length ? 'open' : k || n.pt ? 'half' : 'none';
  }
  private stepAt = [-1, 0];
  /** いくつ目の目標まで来たか。先の物を持っていれば(ポイントの強化や、前の版の記録)、そこまで進んでいることにする */
  get step() { if (this.stepAt[0] !== this.own.size) this.stepAt = [this.own.size, [...this.own].reduce((a, id) => Math.max(a, tier(id) + (GOALS.includes(id) ? 1 : 0)), 0)]; return this.stepAt[1]; }
  /** いま目ざしている、大きな目標 */
  get goal(): Node | undefined { return NODE.get(GOALS[this.step]); }
  canBuy(n: Node) { return this.view(n) === 'open' && (n.pt ? this.points : this.coins) >= n.cost; }
  buy(n: Node) { if (!this.canBuy(n)) return false; if (n.pt) { this.points -= n.cost; this.pts.add(n.id); this.st = this.calc(); return true; } this.coins -= n.cost; this.own.add(n.id); this.st = this.calc(); for (const w of WARES) if (n.fx[w.stat]) this.send(w.id, +n.fx[w.stat]!); return true; }

  /** いまの強さ。skip をはずした場合や、extra を足した場合も見られる */
  calc(skip = '', extra = '') { const s = stats([...this.own, ...this.pts].filter((k) => k !== skip), extra); for (const w of WARES) s[w.stat] += this.buys[w.id]; return s; }
  refresh() { this.st = this.calc(); this.lay(); }
  get canSell() { return this.own.has(LAST) && !this.moving; }
  get canPay() { return !this.paid && this.coins >= DEBT; }
  /** いま農場を売るともらえるポイント */
  get offer() { return pointsFor(this.lap, this.pts.has('@m1')); }
  /** 農場を売る。ポイントとその強化のほかは、なにも残らない */
  sell() {
    if (!this.canSell) return false; this.points += this.offer; this.past += this.day; this.moving = true; this.phase = 'hut';
    Object.assign(this, { coins: 0, seeds: CROPS.map((_, i) => (i ? 0 : SEEDS0)), lap: 0, best: 0, later: 0, clock: 0, day: 1, seed: 0, tool: 0, stock: 0, stockA: 0, bots: 0, streak: 0, belts: [], arms: [], docks: [], stockD: 0, giant: null, big: [], mower: null, bombs: 0, hands: [], cages: [], order: [], parcels: [], boxes: [], extraBox: 0, buys: noBuys(), sprs: [], bins: [], sorts: [], spare: { spr: 0, bin: 0, sort: 0 }, mash: 0, muck: 0, can: BASE.can, spread: false, bag: CROPS.map(() => 0), own: new Set(), stepAt: [-1, 0], rec: blank(), fair: null, wins: CROPS.map(() => 0) }); this.uproots();
    this.wet.fill(0); this.rich.fill(0); this.crop.fill(-1); this.tug.fill(0); this.empty = []; this.head = 0; this.refresh(); return true;
  }
  /** 温室をなくす。粒の並びも変わる。「苗を1つ持って」があれば、いちばんよい苗と、その作物の並びだけ残る */
  private uproots() {
    const o = this.lab, n = newLab(CROPS.length), best = this.pts.has('@h1') ? this.plants.sort((a, b) => this.fruit(b.c, b.g).reduce((x, y) => x + y) - this.fruit(a.c, a.g).reduce((x, y) => x + y))[0] ?? o.carry : null;
    if (best) { n.carry = best; n.at[best.c] = o.at[best.c]; n.log[best.c] = o.log[best.c]; } this.lab = n; this.hardy.fill(0);
  }
  /** 次の農場の1日目を始める */
  settleIn() {
    this.moving = false; this.farm++; this.phase = 'day'; for (const n of POINTS) if (n.start && this.pts.has(n.id)) { for (const k of chain(n.start)) this.own.add(k); const e = GIFT[n.id]; if (e) this.buys[e[0]] += e[1]; }
    this.refresh(); this.settle(); this.hire(); this.grown = this.st.n; this.tool = this.st.vac ? 2 : this.st.fork ? 1 : 0; this.fresh();
  }
  pay() { if (!this.canPay) return false; this.coins -= DEBT; this.paid = true; return true; }
  /** コンベアの下には植えられない */
  under(k: number) { const i = bi(k), j = bj(k), l: number[] = []; for (const z of [-2 * j, -2 * j + 1]) for (const x of [2 * i + MAXN / 2 - 1, 2 * i + MAXN / 2]) if (z >= 0 && z < MAXN && x >= 0 && x < MAXN) l.push(z * MAXN + x); return l; }
  /** under のうち、どれかが ok か(道をさがすときに何万回も呼ばれるので、配列を作らない) */
  any(k: number, ok: (i: number) => boolean) { const i = bi(k), j = bj(k); for (let z = -2 * j; z <= -2 * j + 1; z++) for (let x = 2 * i + MAXN / 2 - 1; x <= 2 * i + MAXN / 2; x++) if (z >= 0 && z < MAXN && x >= 0 && x < MAXN && ok(z * MAXN + x)) return true; return false; }
  lay() {
    this.tiles.clear(); this.owner.clear(); this.lane.fill(0); for (const b of this.belts) for (const k of along(b)) { this.tiles.set(k, b.d); this.owner.set(k, b); }
    for (const k of [...this.tiles.keys(), ...this.arms, ...this.sprs, ...this.bins.map((b) => b.k), ...this.docks.flatMap(base), ...(this.giant ? square(this.giant.k) : [])]) for (const i of this.under(k)) { this.lane[i] = 1; this.crop[i] = -1; this.lab.odd.delete(i); }
  }
  /** 1本置く / しまう */
  put(b: Belt) { if (this.stock < 1) return false; this.stock--; this.belts.push(b); this.lay(); return true; }
  take(b: Belt) { const i = this.belts.indexOf(b); if (i < 0) return; this.belts.splice(i, 1); this.stock++; for (const k of along(b)) if (this.sorts.includes(k)) this.takeOne('sort', k); this.lay(); for (const k of along(b)) for (const c of this.under(k)) this.empty.push(c); }
  putArm(k: number) { if (this.stockA < 1) return false; this.stockA--; this.arms.push(k); this.lay(); return true; }
  takeArm(k: number) { if (!this.arms.includes(k)) return; this.arms = this.arms.filter((q) => q !== k); this.stockA++; this.lay(); for (const c of this.under(k)) this.empty.push(c); }
  /** 買った本数と、手元・畑・箱の中の本数をそろえる(前の版の記録も、ここで箱になって届く) */
  /** 玄関に並ぶのは6箱まで。あふれる分は、同じ物の箱へまとめる */
  private stack(l: Parcel[]) { for (const { k, n } of l) { const p = this.parcels.length >= 6 ? this.parcels.find((q) => q.k === k) : null; if (p) p.n += n; else this.parcels.push({ k, n }); } }
  private settle() {
    const gap = (k: Parcel['k'], own: number, here: number) => own - here - [...this.order, ...this.parcels].reduce((a, p) => a + (p.k === k ? p.n : 0), 0), st = this.st;
    const x = gap('crate', st.crates - 1, this.extraBox); if (x > 0) this.stack([{ k: 'crate', n: x }]); else if (x < 0) this.extraBox = Math.max(0, this.extraBox + x);
    const d = gap('belt', st.belts, this.stock + this.belts.length); if (d > 0) this.stack([{ k: 'belt', n: d }]); else if (d < 0) this.stock = Math.max(0, this.stock + d);
    const b = gap('bot', st.bots, this.bots), a = gap('arm', st.arms, this.stockA + this.arms.length), q = gap('dock', st.docks, this.stockD + this.docks.length); if (q > 0) this.stack([{ k: 'dock', n: q }]); else if (q < 0) this.stockD = Math.max(0, this.stockD + q); if (b > 0) this.stack([{ k: 'bot', n: b }]); else if (b < 0) this.bots = Math.max(0, this.bots + b); if (a > 0) this.stack([{ k: 'arm', n: a }]); else if (a < 0) this.stockA = Math.max(0, this.stockA + a);
    for (const [t, own, here] of [['spr', st.sprs, this.sprs.length], ['bin', st.bins, this.bins.length], ['sort', st.sorts, this.sorts.length]] as const) { const e = gap(t, own, this.spare[t] + here); if (e > 0) this.stack([{ k: t, n: e }]); else if (e < 0) this.spare[t] = Math.max(0, this.spare[t] + e); }
  }
  putDock(q: Dock) { if (this.stockD < 1) return false; this.stockD--; this.docks.push(q); this.lay(); return true; }
  takeDock(q: Dock) { const i = this.docks.indexOf(q); if (i < 0) return; this.docks.splice(i, 1); this.stockD++; this.lay(); this.free(base(q)); }
  private free(l: number[]) { for (const k of l) for (const c of this.under(k)) if (this.active(c)) this.empty.push(c); }
  /** 充電台・コンベア・アームのどれかがあるます目か */
  busy(k: number) { return this.tiles.has(k) || this.arms.includes(k) || this.one('spr', k) || this.one('bin', k) || this.docks.some((q) => base(q).includes(k)); }
  /** 朝、たまに巨大作物が見つかる */
  sprout() {
    if (this.giant || Math.random() >= this.st.giant) return; const h = Math.min(22, Math.floor(this.st.n / 4) - 2), e = Math.min(44, Math.floor(this.st.n / 2) - 2); // 広い畑でも、見つけられる所に生える
    for (let t = 0; t < 40; t++) { const k = bkey(Math.round((Math.random() * 2 - 1) * h), -2 - Math.floor(Math.random() * (e - 2))); if (square(k).some((q) => this.busy(q))) continue; this.giant = { k, c: this.seed, hp: TOUGH }; this.lay(); return; }
  }
  /** 巨大作物が抜けた */
  uproot() { const q = this.giant; if (!q) return; this.giant = null; this.lay(); this.free(square(q.k)); }
  giantValue(c: number) { return (this.value(c) * 1500 + this.best * 0.6) * this.st.giantX; }
  /** 置く物があるか */
  /** 手元にある、置ける物の数 */
  stockOf(t: WareId) { return t === 'belt' ? this.stock : t === 'arm' ? this.stockA : t === 'dock' ? this.stockD : t === 'bot' || t === 'crate' ? 0 : this.spare[t]; }
  get gear() { return this.stockOf('spr') + this.stockOf('bin') + this.stockOf('sort') + this.sprs.length + this.bins.length + this.stock + this.belts.length + this.stockA + this.arms.length + this.stockD + this.docks.length > 0; }
  get morning() { return this.phase === 'day' && this.clock < 60; }
  /** 穴に入って、その場で売れる。rail: コンベアで届いた / 入った額を返す */
  drop(c: number, n: number, rail = false, age = AGE[1], /** 選別機を通った */ graded = 0) {
    this.streak += n; this.streakT = 2.5; const s = stageOf(age), v = this.value(c, rail) * n * ((graded && this.st.sortF && s === 2 ? 1 : FRESH[s]) + (s ? 0 : this.st.fresh)) * (1 + graded * this.st.sortP); if (!s) this.rec.fresh += n; if (s === 3) this.rec.lost += n; this.rec.sold[c] += n; this.sold += n; this.dropped += n; this.gain(v); return v;
  }
  /** 1個の売り値。朝市・夜市・品ぞろえ・畑の広さも効く */
  value(c: number, rail = false) {
    const s = this.st, kinds = this.rec.sold.filter(Boolean).length;
    return CROPS[c].price * s.price * s[('p' + c) as StatId] * (1 + s.variety * kinds) * (1 + s.fame * s.field) * (1 + (this.morning ? s.early : 0)) * (1 + (this.phase === 'dusk' ? s.market : 0)) * (1 + this.combo) * (1 + (rail ? s.beltP : 0)) * this.fame(c);
  }
  /** 黒板で解いた決まり(1つ5%)と、品評会の1位(1回10%)の上乗せ */
  fame(c: number) { return (1 + 0.05 * this.lab.mark[c].filter((m) => m === 2).length) * (1 + 0.1 * this.wins[c]); }
  gain(v: number) { this.coins += v; this.earned += v; this.lap += v; this.rec.coins += v; }
  /** 金の作物が n 個、穴に入った。傷んでいると安い */
  golden(c: number, n: number, age: number) { const v = this.goldValue(c) * n * FRESH[stageOf(age)]; this.rec.gold += n; this.gain(v); return v; }
  goldValue(c: number) { return CROPS[c].price * this.st.price * this.st[('p' + c) as StatId] * GOLD * this.st.goldX; }

  // ---- 温室 ----
  /** 温室が使えるか / 使える鉢の数 */
  get house() { return this.st.lab > 0; }
  get potN() { return Math.min(POTS, this.st.labP); }
  /** 温室にある株(鉢と花だん) */
  get plants(): Plant[] { return [...this.lab.pots.filter((q): q is Plant => !!q), ...this.lab.bed]; }
  private seedling(c: number, g: Gene, t = -1): Plant { return { id: this.lab.id++, c, g, seen: false, t }; }
  /** 見た目 / 早さと長もち */
  lookOf(c: number, g: Gene): Look { return look(g, this.lab.at[c]); }
  fruit(c: number, g: Gene) { return result(g, this.lab.at[c]); }
  /** 花だんで育つのにかかる秒。早い株ほど、先に育つ */
  ripening(q: Plant) { return 34 * QUICK[this.fruit(q.c, q.g)[0]]; }
  /** 育ちぐあい(0〜1)。育ちきると、早さと長もちがわかる */
  grownUp(q: Plant) { return q.t < 0 ? 1 : Math.min(1, Math.max(0, (this.now - q.t) / this.ripening(q))); }
  known(q: Plant) { return this.grownUp(q) >= 1; }
  /** 顕微鏡で見て、育ちきった株は、黒板の答え合わせに使える */
  study() { const L = this.lab; let n = 0; for (const q of this.plants) if (q.seen && !L.done.has(q.id) && this.known(q)) { L.done.add(q.id); L.log[q.c].push(q.g); if (L.log[q.c].length > 240) L.log[q.c].shift(); n++; } return n; }
  /** 畑の変わり株を、手で抜いた */
  dig(i: number): Plant | null { const g = this.lab.odd.get(i); if (g === undefined) return null; const c = this.crop[i]; this.clear(i); return this.seedling(c, g); }
  /** きょう、もうかけ合わせられないか */
  get brushed() { return this.lab.pairs.length >= this.st.labJ; }
  cross(a: Plant, b: Plant) { if (a.c !== b.c || this.brushed) return false; this.lab.pairs.push([a.c, a.g, b.g]); return true; }
  /** 黒板に線を引く。role が -1 なら消す。その日に引いた線を消したときは、もう1本引ける */
  line(c: number, i: number, role: number) {
    const L = this.lab, G = L.guess[c], M = L.mark[c]; if (M[i] === 2) return false; if (role < 0) { if (M[i] === 1) L.drawn = Math.max(0, L.drawn - 1); G[i] = -1; M[i] = 0; return true; }
    if (G[i] === role && M[i] !== 3) return false; const j = G.indexOf(role); if (j >= 0 && M[j] === 2) return false; const back = (M[i] === 1 ? 1 : 0) + (j >= 0 && j !== i && M[j] === 1 ? 1 : 0); if (L.drawn - back >= LINES) return false;
    L.drawn += 1 - back; if (j >= 0) { G[j] = -1; M[j] = 0; } G[i] = role; M[i] = 1; return true;
  }
  /** あすの朝から、この株の種をまく */
  choose(q: Plant, name = '') { this.lab.next[q.c] = { g: q.g, name }; }
  /** 温室の夜。子ができ、黒板の答えが出る。解けた決まりの数を返す */
  private nursery() {
    const L = this.lab; let won = 0; L.odd.clear(); if (!this.house) return 0; for (const q of this.plants) if (q.t >= 0) q.t = -1; this.study();
    if (L.carry) { const k = L.pots.indexOf(null); if (k >= 0) { L.pots[k] = { ...L.carry, id: L.id++, t: -1 }; } L.carry = null; }
    L.mark.forEach((m, c) => m.forEach((v, i) => { if (v !== 1 && v !== 4) return; m[i] = check(L.log[c], i, L.guess[c][i], L.at[c]); if (m[i] === 2) won++; })); L.drawn = 0;
    if (L.pairs.length) { L.first = L.id; L.bed = L.pairs.flatMap(([c, a, b]) => Array.from({ length: this.st.labK }, () => this.seedling(c, child(a, b), this.now))); L.beds = L.bed.length; } L.pairs = [];
    L.next.forEach((b, c) => { if (b) { L.breed[c] = b; L.next[c] = null; } }); return won;
  }
  /** 朝の畑に、花の咲いた変わり株がまじる。見つけられるように、手前のほうに生える */
  strays() {
    if (!this.house) return; const L = this.lab, mid = (MAXN - 1) / 2, spot = [...this.cells()].filter((i) => this.full(i) && Math.floor(i / MAXN) < 20 && Math.abs((i % MAXN) - mid) < 26);
    for (let n = 0; n < this.st.labW && spot.length; n++) { const i = spot.splice(Math.floor(Math.random() * spot.length), 1)[0], c = this.crop[i], own = this.plants.filter((q) => q.c === c); L.odd.set(i, wild([0, 1, 2, 3, 4, 5].filter((k) => own.filter((q) => count(q.g, k)).length < 2))); }
  }
  // ---- 品評会 ----
  /** 通算の日数 */
  get days() { return this.past + this.day; }
  private open5() {
    this.fair = null; const d = this.days - FAIR0; if (d < 0 || d % FAIRN) return; const l = CROPS.map((_, i) => i).filter((i) => this.has(i)), c = l[Math.floor(Math.random() * l.length)], n = this.fairs++, top = Math.min(2.9, 1.7 + n * 0.1);
    this.fair = { c, foes: [1, 0.84, 0.7].map((k) => Math.round(GRAMS[c] * top * k * (0.96 + Math.random() * 0.08))), mine: 0 };
  }
  /** 株の大きさ(1 がふつう)。畑で見える大きさと同じ */
  size(i: number) { const v = Math.sin(i * 12.9898 + 4 * 78.233) * 43758.5453; return 0.92 + (v - Math.floor(v)) * 0.26; }
  /** いま抜いたら何グラムか。大きさ、土、水、堆肥で決まる(鮮度は、台に置くときに引く) */
  grams(i: number) { const c = this.crop[i], k = this.size(i) / 1.05; return Math.round(GRAMS[c] * k ** 3 * (1 + (0.5 * SOILS.filter((n) => this.own.has(n.id)).length) / SOILS.length) * (this.fed[i] & 1 || this.wet[i] > this.now ? 1.2 : 1) * (this.fed[i] & 2 || this.rich[i] ? 1.3 : 1)); }
  /** 台に置く。順位を返す(1〜4) */
  show(g: number) { const f = this.fair; if (!f || f.mine) return 0; f.mine = g; const k = 1 + f.foes.filter((v) => v > g).length; this.rec.rank = k; if (k === 1) { this.wins[f.c]++; this.cups++; } return k; }

  /** 小屋に入る。その日の売り上げが過去最高なら true */
  enter() { this.phase = 'hut'; const e = [0, 1, 0.5, 0.25, 0][this.rec.rank] * this.rec.coins; if (e) { this.gain(e); this.rec.prize = e; } this.later = this.rec.coins * this.st.later; const top = this.rec.coins > this.best; this.best = Math.max(this.best, this.rec.coins); this.fair = null; return top && this.day > 1; }
  /** けさ、黒板で解けた決まりの数 */ solved = 0;
  /** 朝の熟れぐあい。夜つゆで元気にもどるが、株ごとにばらつく */
  private dawn() { return 0.5 + Math.random() * 120; }
  /** 寝て次の日へ。夜のうちに、水をかけた物は育ちきる。かけていない物は、やせた土だと少ししか育たない */
  sleep() {
    this.day++; this.clock = 0; this.stack(this.order); this.order = []; this.phase = 'day'; this.spilt = this.rec.lost; this.rec = blank(); const late = this.later; this.later = 0; if (late) this.gain(late); this.solved = this.nursery(); this.open5();
    this.sprout(); this.lay(); this.streak = 0;
    this.wet.fill(0); this.rot(1e6); // コンポスターの中は、朝までに全部堆肥になる
    this.hire(); this.payday(); const fill = this.st.night > 0; this.empty = []; this.head = 0;
    for (const i of this.cells()) { const fed = this.moist(i) || this.full(i); if (this.crop[i] < 0 && fill) this.crop[i] = this.seed; else if (this.crop[i] >= 0 && !fed) { this.t0[i] -= NIGHT * (BASE.dryK / this.st.dryK) ** 2; if (!this.full(i)) continue; } if (this.crop[i] >= 0) { this.plant(i, this.crop[i], 1, this.dawn()); const slow = this.dur[i] / (CROPS[this.crop[i]].grow * this.st.grow * this.st.dryK) - 1.25; /* 育ちの遅い株は、朝になってもまだ小さい */ if (slow > 0) this.wetting(i, 1 - Math.min(0.5, 0.05 + slow * 0.6)); } else this.empty.push(i); }
    this.strays(); return late;
  }
  /** 水がきいている株として、育ちぐあいを決める */
  private wetting(i: number, done: number) { if (!(this.fed[i] & 1)) { this.fed[i] |= 1; this.dur[i] *= this.st.wetK / this.st.dryK; } this.t0[i] = this.now - this.dur[i] * done; }
  /** 畑の始まり。1つめの農場では、手前のまんなかだけが熟れていて、あとは水を待つ小さな芽 */
  fresh() {
    const l = [...this.cells()], far = (i: number) => Math.hypot(cx(i), (cz(i) - FRONT) * 1.3) + Math.random() * 0.5, ripe = new Set(this.farm > 1 ? l : l.map((i): [number, number] => [far(i), i]).sort((a, b) => a[0] - b[0]).slice(0, START).map((e) => e[1]));
    for (const i of l) if (ripe.has(i)) this.plant(i, 0, 1, this.dawn()); else this.plant(i, 0, 0.04 + Math.random() * 0.22);
  }
  /** loose: 地面や空中にある分。読みなおしても失わないよう、売れたことにする / boxes: 木箱の中身 */
  save(loose: number[], boxes: number[][], cages: number[][], au: number[] = []) {
    if (TRY >= 0) return;
    // 26万株でも一瞬で終わるよう、文字の番号を直接ならべる
    const n = this.st.n, F = new Uint8Array(n * n), S = new Uint8Array(n * n), M = new Uint8Array(n * n); let k = 0, any = 0;
    for (const i of this.grid()) {
      const c = this.crop[i], e = this.now - this.t0[i], d = this.dur[i]; M[k] = 48 + this.rich[i]; any |= this.rich[i];
      if (c < 0) F[k] = S[k] = 46; else if (e >= d) { F[k] = RIPE.charCodeAt(c + 7 * this.stage(i)); S[k] = 46; } else { F[k] = 97 + c; S[k] = (this.fed[i] & 1 ? 65 : 97) + Math.max(0, Math.floor((e / d) * 25.9)); } k++;
    }
    const text = (a: Uint8Array) => new TextDecoder('latin1').decode(a), f = text(F), sap = text(S);
    const { coins, earned, picked, dropped, sold, seed, tool, day, clock, phase, best, later, rec, bag, opt, grown, stock, order, parcels, points, farm, lap, past, moving, paid } = this;
    try { localStorage.setItem(KEY, JSON.stringify({ seeds: this.seeds, coins, earned, picked, dropped, sold, seed, tool, day, clock, phase, best, later, rec, bag, loose, au, boxes, opt, grown, stock, order, parcels, belts: this.belts, arms: this.arms, stockA: this.stockA, grid: BW, docks: this.docks, stockD: this.stockD, extraBox: this.extraBox, buys: this.buys, giant: this.giant, big: this.big, mower: this.mower, bombs: this.bombs, hands: this.hands, bots: this.bots, cages, own: [...this.own], points, pts: [...this.pts], farm, lap, past, moving, paid, f, sprs: this.sprs, bins: this.bins, sorts: this.sorts, spare: this.spare, mash: this.mash, muck: this.muck, lab: this.labOut(), fair: this.fair, fairs: this.fairs, wins: this.wins, cups: this.cups, can: this.can, mail: this.mail, told: this.told, marks: this.marks, sap, rich: any ? text(M) : '', side: MAXN })); } catch { /* 保存できない環境では何もしない */ }
  }
  private labOut() { const L = this.lab; return { ...L, odd: [...L.odd], done: [...L.done].slice(-400), now: this.now }; }
  private labIn(d: Record<string, unknown>) {
    const n = newLab(CROPS.length), arr = (v: unknown) => (Array.isArray(v) ? v : []), int = (v: unknown, m: number) => Math.min(m, Math.max(0, Math.floor(+(v as number) || 0))), now = +(d.now as number) || 0;
    const plant = (q: Partial<Plant> | null): Plant | null => (q && Number.isFinite(q.g) ? { id: int(q.id, 1e9), c: int(q.c, 6), g: int(q.g, 4095), seen: q.seen === true, t: (q.t ?? -1) < 0 ? -1 : Math.min(0, q.t! - now) + this.now + 1e-3 } : null), breed = (b: Partial<Breed> | null) => (b && Number.isFinite(b.g) ? { g: int(b.g, 4095), name: String(b.name ?? '').slice(0, 12) } : null);
    n.at = n.at.map((v, c) => { const l = arr(arr(d.at)[c]).map((k) => int(k, 5)); return new Set(l).size === 6 ? l : v; }); n.pots = n.pots.map((_, i) => plant(arr(d.pots)[i])); n.bed = arr(d.bed).map(plant).filter((q): q is Plant => !!q).slice(0, 40); n.first = int(d.first, 1e9); n.beds = Math.max(n.bed.length, int(d.beds, 40)); n.pairs = arr(d.pairs).slice(0, 3).map((q) => [int(q?.[0], 6), int(q?.[1], 4095), int(q?.[2], 4095)]);
    n.log = n.log.map((_, c) => arr(arr(d.log)[c]).map((g) => int(g, 4095))); n.guess = n.guess.map((l, c) => l.map((_, i) => { const v = arr(arr(d.guess)[c])[i]; return v >= 0 ? int(v, 5) : -1; })); n.mark = n.mark.map((l, c) => l.map((_, i) => (n.guess[c][i] < 0 ? 0 : int(arr(arr(d.mark)[c])[i], 4)) as Mark)); n.drawn = int(d.drawn, 9);
    n.breed = n.breed.map((_, c) => breed(arr(d.breed)[c])); n.next = n.next.map((_, c) => breed(arr(d.next)[c])); n.odd = new Map(arr(d.odd).map((q): [number, number] => [int(q?.[0], C - 1), int(q?.[1], 4095)])); n.id = Math.max(1, int(d.id, 1e9)); n.done = new Set(arr(d.done).map((v) => int(v, 1e9))); n.carry = plant(d.carry as Partial<Plant> | null); this.lab = n;
  }
  /** 株がない所の、変わり株を消す */
  private prune() { for (const i of [...this.lab.odd.keys()]) if (this.crop[i] < 0) this.lab.odd.delete(i); }
  load() {
    if (TRY >= 0) return false;
    try {
      const old = JSON.parse(OLD.map((k) => localStorage.getItem(k)).find(Boolean) ?? 'null'), d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (!d) { if (old?.opt) Object.assign(this.opt, old.opt); return false; }
      const num = (v: unknown) => (Number.isFinite(+(v as number)) ? Math.max(0, +(v as number)) : 0), list = (v: unknown) => CROPS.map((_, i) => num((v as number[] | undefined)?.[i]));
      Object.assign(this, { coins: num(d.coins), earned: num(d.earned), picked: num(d.picked), sold: num(d.sold), dropped: num(d.dropped), best: num(d.best), later: num(d.later), day: Math.max(1, num(d.day)), clock: num(d.clock), phase: ['day', 'dusk', 'hut'].includes(d.phase) ? d.phase : 'day' });
      this.own = new Set([...NODES, ...FARM].map((n) => n.id).filter((k) => d.own?.includes(k)));
      if (d.buys) for (const w of WARES) this.buys[w.id] = Math.min(w.max - 1, Math.floor(num(d.buys[w.id]))); else for (const [k, [w, n]] of Object.entries(WAS)) if (d.own?.includes(k)) this.buys[w] += n; // 前の版は、ツリーで1つずつ買っていた
      this.extraBox = d.buys ? Math.floor(num(d.extraBox)) : this.buys.crate; if (d.own?.includes('ml1')) this.coins += 260; if (d.own?.includes('ml2')) this.coins += 26000; // やめた「種の定期便」の代金は返す
      this.pts = new Set(POINTS.map((n) => n.id).filter((k) => d.pts?.includes(k))); this.points = Math.floor(num(d.points)); this.farm = Math.max(1, Math.floor(num(d.farm))); this.lap = d.lap === undefined ? num(d.earned) : num(d.lap); this.past = num(d.past); this.moving = d.moving === true; this.paid = d.paid === true;
      if (Array.isArray(d.mail)) this.mail = d.mail.filter((q: unknown[]) => MAIL.has(String(q?.[0]))).map((q: unknown[]) => [String(q[0]), Math.max(1, Math.floor(num(q[1])))]); for (const k of ['told', 'marks'] as const) if (Array.isArray(d[k])) this[k] = d[k].map(String).slice(0, 99);
      const box = (v: unknown) => (Array.isArray(v) ? v : []).map((p) => ({ k: (['bot', 'arm', 'dock', 'crate', 'spr', 'bin', 'sort'].includes(p?.k) ? p.k : 'belt') as Parcel['k'], n: Math.floor(num(p?.n)) })).filter((p) => p.n > 0); // 前の版は、ます目の番号のふり方がちがう
      const was = GRIDS[d.grid] ?? GRIDS[64], cell = (v: unknown) => { const k = Math.floor(num(v)); return d.grid === BW ? k : bkey((k % was[0]) - was[1], Math.floor(k / was[0]) - was[2]); };
      if (Array.isArray(d.belts)) for (const b of d.belts) { const p = { k: cell(b?.k), d: Math.floor(num(b?.d)) % 4, n: Math.floor(num(b?.n)) }; if (p.k < BW * BH && p.n >= 1 && p.n <= 8) this.belts.push(p); }
      this.stock = Array.isArray(d.belts) ? Math.floor(num(d.stock)) : 0; if (Array.isArray(d.belts)) { this.order = box(d.order); this.parcels = box(d.parcels); } this.bots = Math.min(4, Math.floor(num(d.bots))); this.cages = (Array.isArray(d.cages) ? d.cages : []).slice(0, 4).map(list); this.stockA = Math.floor(num(d.stockA)); this.arms = (Array.isArray(d.arms) ? d.arms : []).map(cell).filter((k: number) => k < BW * BH).slice(0, WARE.arm.max);
      this.docks = (Array.isArray(d.docks) ? d.docks : []).map((q: Dock) => ({ k: cell(q?.k), d: Math.floor(num(q?.d)) % 4 })).filter((q: Dock) => q.k < BW * BH).slice(0, 4); this.stockD = Math.floor(num(d.stockD)); this.bombs = Math.floor(num(d.bombs)); if (d.own?.includes('bm1')) this.coins += 9000; if (d.giant && cell(d.giant.k) < BW * BH) this.giant = { k: cell(d.giant.k), c: Math.min(6, Math.floor(num(d.giant.c))), hp: num(d.giant.hp) };
      const keys = (v: unknown, n: number) => [...new Set((Array.isArray(v) ? v : []).map(cell).filter((k) => k < BW * BH))].slice(0, n); this.sprs = keys(d.sprs, WARE.spr.max); this.bins = (Array.isArray(d.bins) ? d.bins : []).slice(0, WARE.bin.max).map((b: Bin) => ({ k: cell(b?.k), raw: num(b?.raw), done: num(b?.done) })).filter((b: Bin) => b.k < BW * BH); for (const t of ['spr', 'bin', 'sort'] as const) this.spare[t] = Math.floor(num(d.spare?.[t])); this.mash = num(d.mash); this.muck = Math.floor(num(d.muck));
      const spot = (v: unknown) => (Number.isFinite(+(v as number)) ? +(v as number) : 0); this.big = (Array.isArray(d.big) ? d.big : []).slice(0, 6).map((q: number[]) => [Math.min(6, Math.floor(num(q?.[0]))), spot(q?.[1]), spot(q?.[2])]); if (d.mower) this.mower = { x: spot(d.mower.x), z: spot(d.mower.z), yaw: spot(d.mower.yaw), bag: list(d.mower.bag) };
      this.refresh(); this.sorts = keys(d.sorts, WARE.sort.max).filter((k) => this.tiles.has(k)); this.settle(); const pay = (v: unknown) => Math.min(WAGES.length - 1, Math.floor(num(v))); this.hands = (Array.isArray(d.hands) ? d.hands : []).map((q: { w: number; paid: number; done: number }) => ({ w: pay(q?.w), paid: pay(q?.paid), done: num(q?.done) })); this.hire(); this.bag = list(d.bag); this.boxes = (Array.isArray(d.boxes) ? d.boxes : []).slice(0, WARE.crate.max).map(list); this.grown = this.st.n; this.seeds = Array.isArray(d.seeds) ? list(d.seeds).map(Math.floor) : CROPS.map((_, i) => (this.has(i) ? 100 : 0)); Object.assign(this.opt, d.opt);
      this.rec = { got: list(d.rec?.got), sold: list(d.rec?.sold), coins: num(d.rec?.coins), gold: num(d.rec?.gold), lost: num(d.rec?.lost), fresh: num(d.rec?.fresh), hauled: num(d.rec?.hauled), pay: num(d.rec?.pay), rank: Math.min(4, Math.floor(num(d.rec?.rank))), prize: num(d.rec?.prize) };
      this.seed = this.has(d.seed | 0) ? d.seed | 0 : 0; this.tool = d.tool === 1 && this.st.fork ? 1 : d.tool === 2 && this.st.vac ? 2 : d.tool === 4 && this.st.ham ? 4 : d.tool === 5 && this.bombs ? 5 : d.tool === 6 ? 6 : 0; this.can = Number.isFinite(d.can) ? Math.min(this.st.can, num(d.can)) : this.st.can;
      if (d.lab && typeof d.lab === 'object') { const old = Math.floor(num(d.side)) || 144; if (old !== MAXN && Array.isArray(d.lab.odd)) d.lab.odd = d.lab.odd.map((q: [number, number]) => { const i = Math.floor(num(q?.[0])); return [Math.floor(i / old) * MAXN + (i % old) + (MAXN - old) / 2, q?.[1]]; }); this.labIn(d.lab); } this.wins = list(d.wins).map(Math.floor); this.cups = Math.floor(num(d.cups)); this.fairs = Math.floor(num(d.fairs)); if (d.fair && this.phase !== 'hut') this.fair = { c: Math.min(6, Math.floor(num(d.fair.c))), foes: [0, 1, 2].map((k) => num(d.fair.foes?.[k])), mine: num(d.fair.mine) };
      if (this.open) list(d.loose).forEach((n, c) => this.gain(n * this.value(c))); if (this.open) list(d.au).forEach((n, c) => this.gain(n * this.goldValue(c)));
      let k = 0; const f = String(d.f ?? ''), sap = String(d.sap ?? '');
      if (f.length !== FIELD[this.st.field] ** 2) { this.fresh(); this.prune(); return true; }
      { const m = String(d.rich ?? ''); let j = 0; if (m.length === f.length) for (const i of this.grid()) this.rich[i] = +m[j++] || 0; }
      for (const i of this.grid()) { const ch = f[k++], a = 'abcdefg'.indexOf(ch), r = Math.max(0, RIPE.indexOf(ch)); if (this.lane[i]) continue; if (ch === '.') this.empty.push(i); else if (a < 0) this.plant(i, r % 7, 1, SOIL[Math.floor(r / 7)] + Math.random() * 20); else { const w = sap.length === f.length ? sap[k - 1] : 'm', wet = w < 'a', done = Math.min(0.98, Math.max(0, w.toLowerCase().charCodeAt(0) - 97) / 26 + 0.02); this.plant(i, a, done); if (wet) this.wetting(i, done); } }
      for (let i = 0; i < C; i++) { const b = this.crop[i] < 0 ? null : this.lab.breed[this.crop[i]]; if (b) this.hardy[i] = result(b.g, this.lab.at[this.crop[i]])[1]; }
      this.prune(); return true;
    } catch { return false; }
  }
  /** 農場を消す */
  static wipe(n = SLOT) { if (TRY < 0) try { for (const k of [keyOf(n), ...(n === SLOT ? OLD : [])]) localStorage.removeItem(k); } catch { /* なし */ } }
  /** 次に開く農場を決める */
  static pick(n: number) { try { localStorage.setItem('karitori.slot', String(n)); } catch { /* なし */ } }
  /** 開かずに、中身のあらましだけ見る */
  static peek(n: number): Peek | null {
    try { const d = JSON.parse(read(keyOf(n)) ?? 'null'); if (!d) return null; const num = (v: unknown) => (Number.isFinite(+(v as number)) ? Math.max(0, +(v as number)) : 0), own = Array.isArray(d.own) ? d.own : []; return { day: num(d.past) + Math.max(1, num(d.day)), farm: Math.max(1, Math.floor(num(d.farm))), coins: num(d.coins), own: CROPS.map((_, i) => i).filter((i) => !i || own.includes('c' + i)), paid: d.paid === true }; } catch { return null; }
  }
  /** 設定は、どの農場でも同じものを使う */
  readOpt() { try { const d = JSON.parse(read('karitori.opt') ?? 'null'); for (const k of Object.keys(OPT) as (keyof typeof OPT)[]) { const v = d && k in d ? d[k] : this.opt[k]; this.opt[k] = Number.isFinite(v) ? v : OPT[k]; } return d?.keys; } catch { return null; } }
  writeOpt(keys: unknown) { try { localStorage.setItem('karitori.opt', JSON.stringify({ ...this.opt, keys })); } catch { /* なし */ } }
}
