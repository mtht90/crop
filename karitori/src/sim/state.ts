import { CROPS, FIELDS } from './fields.ts';
import { NODE, NODES, computeStats, costOf, type Levels, type Node } from './tree.ts';

export interface State {
  coins: number;
  seeds: number;
  levels: Levels;
  field: number;
  unlocked: number; // 行ける畑の数
  gauge: number[];
  kills: number[];
  counts: number[]; // 作物ごとに刈った数
  days: number;
  earned: number;
  playSec: number;
  bestDay: number;
  ended: boolean;
  seenIntro: boolean;
}

export const newState = (): State => ({
  coins: 0, seeds: 0, levels: { root: 1 }, field: 0, unlocked: 1,
  gauge: FIELDS.map(() => 0), kills: FIELDS.map(() => 0), counts: CROPS.map(() => 0),
  days: 0, earned: 0, playSec: 0, bestDay: 0, ended: false, seenIntro: false,
});

export const levelOf = (s: State, id: string) => s.levels[id] ?? 0;
export const isOpen = (s: State, n: Node) => n.parent === null || levelOf(s, n.parent) > 0;

/** 買えるなら 'ok'、買えないなら理由 */
export function canBuy(s: State, n: Node): 'ok' | 'max' | 'locked' | 'poor' {
  const lv = levelOf(s, n.id);
  if (lv >= n.max) return 'max';
  if (!isOpen(s, n)) return 'locked';
  return (n.seed ? s.seeds : s.coins) >= costOf(n, lv) ? 'ok' : 'poor';
}

export function buy(s: State, id: string): boolean {
  const n = NODE.get(id)!;
  if (canBuy(s, n) !== 'ok') return false;
  const c = costOf(n, levelOf(s, id));
  if (n.seed) s.seeds -= c; else s.coins -= c;
  s.levels[id] = levelOf(s, id) + 1;
  return true;
}

export const statsOf = (s: State) => computeStats(s.levels);
export const buyable = (s: State) => NODES.filter((n) => canBuy(s, n) === 'ok');

const KEY = 'karitori.save.v1';
export function save(s: State) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できない環境ではそのまま遊ぶ */ }
}
export function load(): State {
  const s = newState();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      for (const k of Object.keys(s) as (keyof State)[]) if (typeof raw[k] === typeof s[k]) (s as any)[k] = raw[k];
      for (const k of ['gauge', 'kills', 'counts'] as const) s[k] = newState()[k].map((_, i) => +s[k][i] || 0);
      for (const id of Object.keys(s.levels)) { const n = NODE.get(id); if (!n) delete s.levels[id]; else s.levels[id] = Math.min(n.max, s.levels[id]); }
      s.levels.root = 1;
      s.unlocked = Math.min(FIELDS.length, Math.max(1, s.unlocked));
      s.field = Math.min(s.unlocked - 1, Math.max(0, s.field));
    }
  } catch { /* 壊れた保存は使わない */ }
  return s;
}
export const wipe = () => { try { localStorage.removeItem(KEY); } catch { /* なし */ } };

/** 1.23万 のような表示 */
export function fmt(n: number): string {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('ja-JP');
  const U = ['', '万', '億', '兆', '京', '垓'];
  let i = 0;
  while (n >= 10000 && i < U.length - 1) { n /= 10000; i++; }
  const f = Math.floor(n * 100) / 100;
  return (n >= 1000 ? Math.floor(n).toLocaleString('ja-JP') : n >= 100 ? Math.floor(n * 10) / 10 : f) + U[i];
}
