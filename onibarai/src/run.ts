// ひとつの冒険(ラン)の状態:デッキ・HP・金・お守り・地図
import { CARD_LIST, CARDS, type Rarity } from './cards';
import { RELIC_LIST, RELICS } from './relics';
import { pick, randInt, shuffle, weighted } from './rng';

export interface CardInst { uid: number; id: string; up: boolean }

export type NodeType = 'battle' | 'elite' | 'rest' | 'shop' | 'event' | 'treasure' | 'boss';
export interface MapNode { row: number; col: number; type: NodeType; next: number[]; dx: number; dy: number }
export interface MapData { rows: (MapNode | null)[][] }

export interface Run {
  version: 1;
  act: 1 | 2;
  hp: number;
  maxHp: number;
  gold: number;
  deck: CardInst[];
  relics: string[];
  map: MapData;
  /** 今いる場所(null は出発前) */
  pos: { row: number; col: number } | null;
  visited: { row: number; col: number }[];
  bossDone: boolean;
  battles: number;
  removeCost: number;
  nextUid: number;
  stats: { kills: number; floors: number; elites: number };
}

export const MAP_ROWS = 13;
export const MAP_COLS = 5;
export const NODE_INFO: Record<NodeType, { icon: string; name: string }> = {
  battle: { icon: '⚔️', name: '妖怪' },
  elite: { icon: '👹', name: '強敵' },
  rest: { icon: '♨️', name: '休み処' },
  shop: { icon: '🏪', name: '行商人' },
  event: { icon: '❓', name: 'できごと' },
  treasure: { icon: '🎁', name: '宝箱' },
  boss: { icon: '💀', name: 'ぬし' },
};

export function newRun(): Run {
  const r: Run = {
    version: 1, act: 1, hp: 75, maxHp: 75, gold: 99, deck: [], relics: ['juzu'],
    map: genMap(), pos: null, visited: [], bossDone: false, battles: 0, removeCost: 75, nextUid: 1,
    stats: { kills: 0, floors: 0, elites: 0 },
  };
  for (const id of ['slash', 'slash', 'slash', 'slash', 'slash', 'guard', 'guard', 'guard', 'guard', 'kitsunebi']) addCard(r, id);
  return r;
}

export function addCard(r: Run, id: string, up = false) {
  const c = { uid: r.nextUid++, id, up };
  r.deck.push(c);
  return c;
}

export function addRelic(r: Run, id: string) {
  if (r.relics.includes(id)) return;
  r.relics.push(id);
  RELICS[id].onPickup?.(r);
}

export function genMap(): MapData {
  const rows: (MapNode | null)[][] = Array.from({ length: MAP_ROWS }, () => Array(MAP_COLS).fill(null));
  const get = (row: number, col: number) => {
    if (!rows[row][col]) rows[row][col] = { row, col, type: 'battle', next: [], dx: randInt(-12, 12), dy: randInt(-10, 10) };
    return rows[row][col]!;
  };
  // 下から上へ 6 本の道を引く。隣の道と交差しないようにする
  const starts = shuffle([0, 1, 2, 3, 4]);
  for (let p = 0; p < 6; p++) {
    let col = p < 5 ? starts[p] : randInt(0, MAP_COLS - 1);
    get(0, col);
    for (let row = 0; row < MAP_ROWS - 1; row++) {
      let nc = Math.min(MAP_COLS - 1, Math.max(0, col + randInt(-1, 1)));
      // 交差チェック:隣の列の線が逆向きに走っていたら真上に変える
      if (nc !== col) {
        const side = rows[row][nc];
        if (side && side.next.includes(col)) nc = col;
      }
      const n = get(row, col);
      if (!n.next.includes(nc)) n.next.push(nc);
      get(row + 1, nc);
      col = nc;
    }
  }
  // 種類を決める
  for (let row = 0; row < MAP_ROWS; row++) {
    for (const n of rows[row]) {
      if (!n) continue;
      if (row === 0) n.type = 'battle';
      else if (row === 6) n.type = 'treasure';
      else if (row === MAP_ROWS - 1) n.type = 'rest';
      else {
        const w: Partial<Record<NodeType, number>> = { battle: 45, event: 22 };
        if (row >= 3) w.shop = 9;
        if (row >= 4) w.elite = 14;
        if (row >= 4 && row !== MAP_ROWS - 2) w.rest = 11;
        n.type = weighted(w);
      }
    }
  }
  // 続けて同じ「特別な場所」が来ないようにする
  for (let row = 1; row < MAP_ROWS - 1; row++) {
    for (const n of rows[row]) {
      if (!n || !['elite', 'rest', 'shop'].includes(n.type)) continue;
      for (const nc of n.next) {
        const m = rows[row + 1][nc];
        if (m && m.type === n.type && row + 1 !== MAP_ROWS - 1) m.type = 'battle';
      }
    }
  }
  return { rows };
}

/** 今いる場所から進める場所 */
export function reachable(r: Run): MapNode[] {
  const rows = r.map.rows;
  if (!r.pos) return rows[0].filter((n): n is MapNode => !!n);
  if (r.pos.row === MAP_ROWS - 1) return [];
  const cur = rows[r.pos.row][r.pos.col]!;
  return cur.next.map((c) => rows[r.pos!.row + 1][c]!);
}

// ---- 報酬 ----
export function rollRarity(kind: 'normal' | 'elite' | 'boss' | 'shop'): Rarity {
  if (kind === 'boss') return 'rare';
  if (kind === 'elite') return weighted<Rarity>({ common: 45, uncommon: 40, rare: 15 });
  return weighted<Rarity>({ common: 60, uncommon: 33, rare: 7 });
}

export function cardChoices(r: Run, kind: 'normal' | 'elite' | 'boss', n = 3): CardInst[] {
  const out: CardInst[] = [];
  const used = new Set<string>();
  while (out.length < n) {
    const rar = rollRarity(kind);
    const pool = CARD_LIST.filter((c) => c.rarity === rar && !used.has(c.id));
    if (!pool.length) continue;
    const c = pick(pool);
    used.add(c.id);
    out.push({ uid: -1, id: c.id, up: r.act === 2 && Math.random() < 0.25 });
  }
  return out;
}

export function randomRelic(r: Run, pools: ('common' | 'shop' | 'boss')[] = ['common']): string | null {
  const pool = RELIC_LIST.filter((x) => pools.includes(x.pool as 'common') && !r.relics.includes(x.id));
  return pool.length ? pick(pool).id : null;
}

export function cardPrice(id: string) {
  const r = CARDS[id].rarity;
  const base = r === 'rare' ? 150 : r === 'uncommon' ? 75 : 50;
  return base + randInt(-5, 10);
}

// ---- 保存 ----
const SAVE_KEY = 'onibarai-save-v1';
const BEST_KEY = 'onibarai-best-v1';

export function saveRun(r: Run) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(r)); } catch { /* 容量オーバーなどは無視 */ }
}
export function loadRun(): Run | null {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    if (!s) return null;
    const r = JSON.parse(s) as Run;
    return r.version === 1 ? r : null;
  } catch { return null; }
}
export function clearRun() { localStorage.removeItem(SAVE_KEY); }

export interface Best { floors: number; wins: number; runs: number }
export function loadBest(): Best {
  try { return { floors: 0, wins: 0, runs: 0, ...JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') }; }
  catch { return { floors: 0, wins: 0, runs: 0 }; }
}
export function recordEnd(r: Run, won: boolean) {
  const b = loadBest();
  b.runs++;
  if (won) b.wins++;
  b.floors = Math.max(b.floors, r.stats.floors);
  localStorage.setItem(BEST_KEY, JSON.stringify(b));
  clearRun();
  return b;
}
