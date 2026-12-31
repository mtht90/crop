// テストモード: 目標を1つ買うごとの段階から、その場で農場を作って始める。保存も実績も残さない
import { CROPS, FARM, GOALS, MAXN, NODE, NODES, STEPS, WARE, WARES, bkey, type WareId } from './data';
import { tr } from './lang';
import { along, base, type Game } from './state';

/** 段階の数(はじめ + 目標 + ぜんぶ) */
export const TRIALS = GOALS.length + 2;
/** その段階の名前と絵。目標を買った次の朝から始まる */
export const trials = (): { name: string; icon: string }[] => [{ name: tr('はじめ'), icon: 'fist' }, ...GOALS.map((id) => { const n = NODE.get(id)!; return { name: n.name, icon: n.icon }; }), { name: tr('ぜんぶ'), icon: 'sparkles' }];
const DAYS = [1, 5, 10, 14, 19, 24, 29, 33, 38, 43, 48, 53, 57, 99];
/** 店で買い足してある数。目標をいくつ買ったかで変わる */
const MORE: Record<WareId, number[]> = { crate: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2], belt: [0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 4, 5, 6, 12], bin: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2], bot: [0, 0, 0, 0, 0, 1, 1, 2, 3, 3, 3, 3, 3, 3], dock: [0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 3, 3, 3, 3], arm: [0, 0, 0, 0, 0, 0, 0, 1, 2, 4, 5, 5, 5, 7], spr: [0, 0, 0, 0, 0, 0, 0, 0, 0, 6, 12, 14, 18, 21], sort: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1] };

/** n 段階めの農場にする */
export function setup(g: Game, n: number) {
  if (n <= 0) return g.fresh(); const all = n > GOALS.length, st = () => g.st;
  g.own = new Set(all ? [...NODES, ...FARM].map((q) => q.id) : STEPS.slice(0, n).flatMap(([id, l]) => [id, ...l.split(' ')])); g.refresh();
  for (const w of WARES) if (g.own.has(w.need)) g.buys[w.id] = Math.max(0, Math.min(MORE[w.id][n], w.max - st()[w.stat])); g.refresh();
  g.day = DAYS[n]; g.picked = g.sold = g.dropped = 5000; g.extraBox = g.buys.crate; g.bots = Math.min(WARE.bot.max, st().bots); g.cages = Array.from({ length: g.bots }, () => CROPS.map(() => 0));
  // コンベアは穴から畑の奥へまっすぐ。アームはその横、充電台は畑の手前
  const deep = st().n / 2, far = Math.floor(deep / 6), lines = Math.min(st().belts, 3 + Math.max(0, far)); for (let m = 0; m < lines; m++) g.belts.push({ k: bkey(2, 13 - m * 6), d: 1, n: 6 }); g.stock = st().belts - lines;
  if (st().arms) { for (let m = 0; m < st().arms; m++) { const j = 3 - Math.floor(m / 2) * 5; if (j < -deep + 2 || j < 13 - lines * 6 + 7) break; g.arms.push(bkey(m % 2 ? 1 : 3, j)); } g.stockA = st().arms - g.arms.length; }
  for (let m = 0; m < Math.min(4, st().docks); m++) g.docks.push({ k: bkey([7, 9, 11, -8][m], 4), d: 3 }); if (st().bins) g.bins = Array.from({ length: Math.min(2, st().bins) }, (_, m) => ({ k: bkey(5 + m * 2, 8), raw: 0, done: 60 }));
  g.spare.bin = Math.max(0, st().bins - g.bins.length); g.refresh(); if (st().sorts) { g.sorts = [bkey(2, 9)]; g.spare.sort = st().sorts - 1; }
  // スプリンクラーは、ぬれる丸がすき間なくならぶように
  { const s = Math.max(3, Math.round((st().sprR * 1.55) / 0.9)), l: number[] = [], used = new Set([...g.arms, ...g.docks.flatMap(base), ...g.belts.flatMap(along)]); for (let b = -Math.round(s / 2); b > -deep && l.length < st().sprs; b -= s) for (let q = 0; q < deep / s && l.length < st().sprs; q++) for (const e of [1, -1]) { const i = 2 + e * (Math.round(s / 2) + 1 + q * s), k = bkey(i, b); if (Math.abs(i) < deep / 2 && !used.has(k) && l.length < st().sprs) l.push(k); } g.sprs = l; g.spare.spr = st().sprs - l.length; }
  g.hire(); const w = all ? 12 : n > 11 ? 9 : 6; for (const q of g.hands) q.w = q.paid = w; g.refresh();
  // 種。持っている中で高いほうから3つを、帯に分けて植える
  const have = CROPS.map((_, c) => c).filter((c) => g.has(c)), top = have.slice(-3); g.seed = top[top.length - 1]; g.seeds = CROPS.map((_, c) => (g.has(c) ? 300 + st().n * 10 : 0));
  g.crop.fill(-1); g.empty = []; for (const i of g.cells()) { const c = top[top.length - 1 - (Math.floor(Math.floor(i / MAXN) / 8) % top.length)]; if (Math.random() < 0.72) g.plant(i, c, 1, Math.random() * 25); else g.plant(i, c, 0.1 + Math.random() * 0.8); }
  g.tool = st().vac ? 2 : st().fork ? 1 : 0; if (st().mow) g.tool = 0; g.can = st().can; g.bombs = st().bombN; g.muck = st().bins ? 80 : 0; g.grown = st().n; g.coins = Math.round((g.goal?.cost ?? 1e12) * 0.3); g.strays();
}
