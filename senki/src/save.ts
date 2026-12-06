// プレイヤーの記録(所持カード・部隊・通貨・遠征の進み具合)。localStorage に保存する。
import { DEFS, type Army, type Rarity } from "./rules.ts";
import { armyCards, MAX_COPIES, STARTERS } from "./decks.ts";

export interface Save {
  v: 2;
  gold: number;
  /** 魂片: 余ったカードを砕いて貯め、欲しいカードを作る。 */
  shards: number;
  coll: Record<string, number>;
  /** 図鑑で「NEW」を出すため、まだ見ていないカード。 */
  fresh: Record<string, 1>;
  decks: Army[];
  active: number;
  xp: number;
  rank: number;
  cleared: Record<string, number>;
  freeAt: number;
  wins: number;
  losses: number;
  opened: number;
  pity: number;
  level: "easy" | "normal" | "hard";
}

const KEY = "senki-save-v2";
/** 無料の宝箱が補充される間隔。 */
export const FREE_MS = 4 * 3600 * 1000;
export const SHARD_FROM: Record<Rarity, number> = { C: 5, R: 20, E: 80, L: 300 };
export const SHARD_COST: Record<Rarity, number> = { C: 40, R: 160, E: 600, L: 2400 };

function fresh(): Save {
  const coll: Record<string, number> = {};
  for (const a of [STARTERS.kingdom, STARTERS.undead]) {
    const n = new Map<string, number>();
    for (const t of armyCards(a)) n.set(t, (n.get(t) ?? 0) + 1);
    for (const [t, c] of n) coll[t] = Math.max(coll[t] ?? 0, c);
    coll[a.leader] = Math.max(coll[a.leader] ?? 0, 1);
  }
  return {
    v: 2, gold: 300, shards: 0, coll, fresh: {},
    decks: [structuredClone(STARTERS.kingdom), structuredClone(STARTERS.undead)],
    active: 0, xp: 0, rank: 1, cleared: {}, freeAt: 0, wins: 0, losses: 0, opened: 0, pity: 0, level: "normal",
  };
}

export let save: Save = load();

function load(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...fresh(), ...JSON.parse(raw) } as Save;
      // データ更新で消えたカードを掃除
      for (const t of Object.keys(s.coll)) if (!DEFS[t]) delete s.coll[t];
      s.decks = s.decks.filter((d) => DEFS[d.leader]).map((d) => ({ ...d, board: d.board.map((t) => (t && DEFS[t] ? t : null)), hand: d.hand.filter((t) => DEFS[t]) }));
      if (!s.decks.length) s.decks = fresh().decks;
      s.active = Math.min(s.active, s.decks.length - 1);
      return s;
    }
  } catch {
    /* 壊れていたら作り直す */
  }
  return fresh();
}

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 保存できなくても続行 */
  }
}

export function resetSave() {
  save = fresh();
  persist();
}

export const owned = (t: string) => save.coll[t] ?? 0;
export const ownedKinds = () => Object.keys(save.coll).filter((t) => save.coll[t] > 0).length;

/** カードを得る。上限を超えた分は魂片になる。戻り値は魂片に変わった量。 */
export function grant(t: string): number {
  const have = owned(t);
  if (have >= MAX_COPIES) {
    const s = SHARD_FROM[DEFS[t].rarity];
    save.shards += s;
    return s;
  }
  if (have === 0) save.fresh[t] = 1;
  save.coll[t] = have + 1;
  return 0;
}

/** 指揮力(部隊に使えるコストの上限)。将のコストも含む。 */
export const command = (rank = save.rank) => Math.min(90, 42 + (rank - 1) * 3);
export const xpNeed = (rank = save.rank) => 120 + rank * 80;

/** 経験を足す。上がった階級の数を返す。 */
export function addXp(n: number): number {
  save.xp += n;
  let up = 0;
  while (save.xp >= xpNeed()) {
    save.xp -= xpNeed();
    save.rank++;
    up++;
  }
  return up;
}

export const RANK_NAME = ["見習い", "従士", "騎士", "隊長", "百人長", "千人長", "将軍", "大将軍", "元帥", "覇王"];
export const rankName = (r = save.rank) => RANK_NAME[Math.min(RANK_NAME.length - 1, Math.floor((r - 1) / 3))] + ` ${r}`;
