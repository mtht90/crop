// CPU の考え: どのサイコロを振るか・アイテム・お店・分かれ道
import { DICE_BY_ID, ITEM_BY_ID, DICE, ITEMS, STAR_FACE, STAR_PRICE, MAX_DICE, MAX_ITEMS, type DiceDef, type ItemId } from './defs';
import type { Board } from './board';

export type Level = 'easy' | 'normal' | 'hard';

export interface AIView {
  board: Board;
  me: number;
  node: (i: number) => number;
  coins: (i: number) => number;
  stars: (i: number) => number;
  dice: string[];
  items: string[];
  star: number;
  players: number;
  turnsLeft: number;
  level: Level;
}

// 合計の出方(確率)。★は 100 として扱う
export function distribution(d: DiceDef, extraNormal = 0): Map<number, number> {
  let dist = new Map<number, number>([[0, 1]]);
  const add = (faces: number[]) => {
    const nd = new Map<number, number>();
    for (const [s, p] of dist) for (const f of faces) {
      const v = f === STAR_FACE ? 100 : f;
      nd.set(s + v, (nd.get(s + v) ?? 0) + p / faces.length);
    }
    dist = nd;
  };
  for (let i = 0; i < (d.count ?? 1); i++) add(d.faces);
  for (let i = 0; i < extraNormal; i++) add([1, 2, 3, 4, 5, 6]);
  return dist;
}

// 後ろ向きに何歩でそのマスへ行けるか
export function stepsBack(b: Board, a: number, target: number, limit = 12): number {
  const seen = new Map<number, number>([[a, 0]]);
  const q = [a];
  while (q.length) {
    const id = q.shift()!;
    const d = seen.get(id)!;
    if (d > limit) continue;
    for (const pv of b.nodes[id].prev) {
      const nd = d + (b.nodes[pv].type ? 1 : 0);
      if (pv === target) return nd;
      if (!seen.has(pv)) { seen.set(pv, nd); q.push(pv); }
    }
  }
  return Infinity;
}

// スターを通れる確率
function passProb(v: AIView, d: DiceDef, extra: number) {
  const ahead = v.board.stepsTo(v.node(v.me), v.star);
  const behind = stepsBack(v.board, v.node(v.me), v.star);
  let p = 0;
  for (const [s, q] of distribution(d, extra)) {
    if (s >= 100) p += q; // ★ はスターの前へワープ
    else if (s > 0 && s >= ahead + 1) p += q;
    else if (s < 0 && -s >= behind + 1) p += q;
  }
  return p;
}
function mean(d: DiceDef) {
  let m = 0;
  for (const [s, q] of distribution(d)) m += Math.min(s, 12) * q;
  return m;
}

export function chooseDice(v: AIView, extra: number): string {
  const opts = ['normal', ...new Set(v.dice)];
  if (v.level === 'easy') return Math.random() < 0.35 ? opts[Math.floor(Math.random() * opts.length)] : 'normal';
  const canBuy = v.coins(v.me) >= STAR_PRICE;
  const ahead = v.board.stepsTo(v.node(v.me), v.star);
  let best = 'normal', bs = -Infinity;
  for (const id of opts) {
    const d = DICE_BY_ID.get(id)!;
    let s: number;
    if (canBuy) {
      s = passProb(v, d, extra) * 10 - d.price * 0.02;
    } else {
      // スターが買えないときは、遠いほど大きく進むダイスを。コインダイスは貯めたいとき
      s = (ahead > 10 ? mean(d) * 0.2 : 0) + (d.coinPerPip ? 1.2 : 0) - d.price * 0.06;
      if (d.id === 'back' || d.id === 'star') s -= 3; // 取っておく
      if (v.turnsLeft <= 2) s += d.price * 0.1; // 最後は使い切る
    }
    if (v.level === 'normal') s += Math.random() * 0.6;
    if (s > bs) { bs = s; best = id; }
  }
  return best;
}

export interface ItemPlan { id: ItemId; target?: number }
export function chooseItem(v: AIView, trapHere: boolean): ItemPlan | null {
  const own = v.items.filter((i) => ITEM_BY_ID.get(i as ItemId)!.when === 'before') as ItemId[];
  if (!own.length) return null;
  if (v.level === 'easy' && Math.random() < 0.5) return null;
  const rivals = Array.from({ length: v.players }, (_, i) => i).filter((i) => i !== v.me);
  const coins = v.coins(v.me);
  const ahead = v.board.stepsTo(v.node(v.me), v.star);
  const leaderBy = (f: (i: number) => number) => rivals.reduce((a, b) => (f(b) > f(a) ? b : a));
  for (const id of own) {
    if (id === 'ghost') {
      const t = leaderBy((i) => v.stars(i) * 1000 + v.coins(i));
      if (v.stars(t) > 0) return { id, target: t };
    }
    if (id === 'portal' && coins >= STAR_PRICE && ahead > 5) return { id };
    if (id === 'steal') {
      const t = leaderBy((i) => v.coins(i));
      if (v.coins(t) >= 8) return { id, target: t };
    }
    if (id === 'swap' && coins >= STAR_PRICE) {
      const t = rivals.reduce((a, b) => (v.board.stepsTo(v.node(b), v.star) < v.board.stepsTo(v.node(a), v.star) ? b : a));
      if (v.board.stepsTo(v.node(t), v.star) + 6 < ahead) return { id, target: t };
    }
    if (id === 'boost' && coins >= STAR_PRICE && ahead > 6) return { id };
    if (id === 'book' && v.dice.length <= MAX_DICE - 2) return { id };
    if (id === 'trap' && !trapHere && Math.random() < 0.5) return { id };
    if (id === 'lucky' && Math.random() < 0.35) return { id };
  }
  return null;
}

// お店で買うもの(お金が足りる範囲で、良さそうな順)
export function shopPicks(v: AIView, kind: 'dice' | 'item', lineup: string[]): string[] {
  let coins = v.coins(v.me);
  const ahead = v.board.stepsTo(v.node(v.me), v.star);
  const keep = v.level === 'hard' ? (ahead < 14 ? STAR_PRICE : 10) : 6;
  let room = kind === 'dice' ? MAX_DICE - v.dice.length : MAX_ITEMS - v.items.length;
  const score = (id: string) => {
    if (kind === 'dice') {
      const d = DICE.find((x) => x.id === id)!;
      return d.rarity * 2 + (d.id === 'star' ? 4 : 0) + Math.random() * (v.level === 'easy' ? 6 : 1.5);
    }
    const d = ITEMS.find((x) => x.id === id)!;
    let s = d.rarity * 2 + Math.random() * (v.level === 'easy' ? 6 : 1.5);
    if (d.id === 'ghost' && !Array.from({ length: v.players }, (_, i) => i).some((i) => i !== v.me && v.stars(i) > 0)) s -= 10;
    if (d.id === 'charm' && v.items.includes('charm')) s -= 10;
    return s;
  };
  const out: string[] = [];
  for (const id of [...lineup].sort((a, b) => score(b) - score(a))) {
    const price = (kind === 'dice' ? DICE_BY_ID.get(id)! : ITEM_BY_ID.get(id as ItemId)!).price;
    if (room <= 0) break;
    if (coins - price < keep && !(v.turnsLeft <= 1)) continue;
    out.push(id);
    coins -= price;
    room--;
    if (v.level !== 'hard' && out.length >= 1 && Math.random() < 0.5) break;
  }
  return out;
}

export function wantsShop(v: AIView, kind: 'dice' | 'item') {
  const room = kind === 'dice' ? MAX_DICE - v.dice.length : MAX_ITEMS - v.items.length;
  if (room <= 0) return false;
  return v.coins(v.me) >= (v.level === 'easy' ? 5 : 11);
}
