// 盤上戦記: ゲームルール（描画から独立した純粋ロジック。CPU 思考でも共用）
//
// 盤は 5 列 × 6 行。side 0 は手前(y=0 側)、side 1 は奥(y=5 側)。
// 1 手番で「移動」「攻撃」「出陣(持ち駒を置く)」のどれか 1 つを行う。
// 敵の将(大将)を倒したら勝ち。倒した敵は自分の持ち駒になる(将棋の持ち駒)。
// 敵陣の奥 2 段に入った駒は昇格する(将棋の成り = Wesnoth のレベルアップ)。

export const COLS = 5;
export const ROWS = 6;
export type Side = 0 | 1;
export type Faction = "kingdom" | "undead";
export type AttackKind = "melee" | "ranged";

export type Ability =
  | "leadership" // 統率
  | "firststrike" // 先制
  | "charge" // 突撃
  | "armor" // 重装
  | "bones" // 骨の体
  | "spirit" // 霊体
  | "drain" // 吸収
  | "poison" // 毒
  | "plague" // 疫病
  | "heal" // 癒し
  | "holy" // 聖光
  | "skirmish" // 身軽
  | "arc"; // 曲射

/** dx, dy は「自分から見た」向き。dy>0 が前方。 */
export interface Step {
  dx: number;
  dy: number;
  /** 何マスまで滑れるか(1 なら 1 歩)。 */
  n: number;
  /** 桂馬のように間を飛び越える。 */
  jump?: boolean;
}

export interface RangedSpec {
  kind: "line" | "magic";
  dmg: number;
  /** line: 方向と射程。magic: 対象マスの相対座標の一覧。 */
  dirs?: Step[];
  cells?: [number, number][];
}

export interface UnitDef {
  id: string;
  name: string;
  faction: Faction;
  hp: number;
  melee: number;
  meleeCells: [number, number][];
  ranged?: RangedSpec;
  move: Step[];
  abilities: Ability[];
  value: number;
  leader?: boolean;
  promo?: string;
  base?: string;
  title: string;
  flavor: string;
  sfx: { melee: string; ranged?: string; hit: string; die: string };
}

const F: [number, number] = [0, 1];
const B: [number, number] = [0, -1];
const L: [number, number] = [-1, 0];
const R: [number, number] = [1, 0];
const FL: [number, number] = [-1, 1];
const FR: [number, number] = [1, 1];
const BL: [number, number] = [-1, -1];
const BR: [number, number] = [1, -1];
const ALL8 = [F, B, L, R, FL, FR, BL, BR];
const steps = (cells: [number, number][], n = 1): Step[] => cells.map(([dx, dy]) => ({ dx, dy, n }));
const KING = steps(ALL8);
const GOLD = steps([F, FL, FR, L, R, B]);
const SILVER = steps([F, FL, FR, BL, BR]);
/** 魔法の届く範囲: 前方と左右、距離 2 以内(後ろには撃てない)。 */
const MAGIC2: [number, number][] = [];
for (let dy = 0; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) MAGIC2.push([dx, dy]);

const KNIGHT: Step[] = [
  { dx: -1, dy: 2, n: 1, jump: true },
  { dx: 1, dy: 2, n: 1, jump: true },
];

type Def = Omit<UnitDef, "id">;
const D: Record<string, Def> = {
  // ───────── 王国軍 ─────────
  lieutenant: {
    name: "副官", faction: "kingdom", hp: 10, melee: 3, meleeCells: ALL8, leader: true,
    ranged: { kind: "line", dmg: 2, dirs: [{ dx: 0, dy: 1, n: 2 }] },
    move: KING, abilities: ["leadership"], value: 0,
    title: "王国軍の将", flavor: "前線で兵を束ねる若き指揮官。倒されれば軍は総崩れになる。",
    sfx: { melee: "sword", ranged: "crossbow", hit: "hit_human", die: "die_human" },
  },
  spearman: {
    name: "槍兵", faction: "kingdom", hp: 5, melee: 2, meleeCells: [F, FL, FR],
    move: steps([F, L, R]), abilities: ["firststrike"], value: 3, promo: "pikeman",
    title: "歩", flavor: "長槍で敵の突進を受け止める、王国軍の屋台骨。",
    sfx: { melee: "spear", hit: "hit_human", die: "die_human" },
  },
  pikeman: {
    name: "長槍兵", faction: "kingdom", hp: 7, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: steps([F, FL, FR, L, R]), abilities: ["firststrike"], value: 5, base: "spearman",
    title: "昇格", flavor: "より長い槍を持つ熟練兵。騎兵の天敵。",
    sfx: { melee: "spear", hit: "hit_human", die: "die_human" },
  },
  bowman: {
    name: "弓兵", faction: "kingdom", hp: 4, melee: 1, meleeCells: [F],
    ranged: { kind: "line", dmg: 2, dirs: [{ dx: 0, dy: 1, n: 3 }] },
    move: steps([F, B, L, R]), abilities: [], value: 4, promo: "longbowman",
    title: "香", flavor: "まっすぐ前へ矢を放つ。間に駒がいると届かない。",
    sfx: { melee: "sword", ranged: "bow", hit: "hit_human", die: "die_human" },
  },
  longbowman: {
    name: "長弓兵", faction: "kingdom", hp: 6, melee: 2, meleeCells: [F],
    ranged: { kind: "line", dmg: 3, dirs: [{ dx: 0, dy: 1, n: 5 }] },
    move: steps([F, B, L, R]), abilities: ["arc"], value: 6, base: "bowman",
    title: "昇格", flavor: "大弓で味方の頭越しに矢を射る。",
    sfx: { melee: "sword", ranged: "bow", hit: "hit_human", die: "die_human" },
  },
  cavalryman: {
    name: "騎兵", faction: "kingdom", hp: 7, melee: 2, meleeCells: [F, L, R, B],
    move: [...KNIGHT, ...steps([L, R, B])], abilities: [], value: 5, promo: "dragoon",
    title: "桂", flavor: "馬で前方に跳び込む。間の駒は関係ない。",
    sfx: { melee: "sword", hit: "horse_hit", die: "die_human" },
  },
  dragoon: {
    name: "竜騎兵", faction: "kingdom", hp: 9, melee: 3, meleeCells: [F, L, R, B],
    ranged: { kind: "line", dmg: 2, dirs: [{ dx: 0, dy: 1, n: 2 }] },
    move: [...KNIGHT, ...steps([F, L, R, B])], abilities: [], value: 7, base: "cavalryman",
    title: "昇格", flavor: "クロスボウを携えた重騎兵。",
    sfx: { melee: "sword", ranged: "crossbow", hit: "horse_hit", die: "die_human" },
  },
  heavyinfantry: {
    name: "重装歩兵", faction: "kingdom", hp: 8, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: GOLD, abilities: ["armor"], value: 6, promo: "shocktrooper",
    title: "金", flavor: "分厚い鎧で矢も剣も弾く。足は遅い。",
    sfx: { melee: "mace", hit: "hit_human", die: "die_human" },
  },
  shocktrooper: {
    name: "突撃重装兵", faction: "kingdom", hp: 10, melee: 4, meleeCells: [F, FL, FR, L, R],
    move: GOLD, abilities: ["armor"], value: 8, base: "heavyinfantry",
    title: "昇格", flavor: "巨大な鉄槌で敵陣をこじ開ける。",
    sfx: { melee: "mace", hit: "hit_human", die: "die_human" },
  },
  mage: {
    name: "魔術師", faction: "kingdom", hp: 4, melee: 1, meleeCells: [F],
    ranged: { kind: "magic", dmg: 3, cells: MAGIC2 },
    move: SILVER, abilities: [], value: 6, promo: "whitemage",
    title: "銀", flavor: "魔法の矢は間の駒を無視して届き、鎧も骨も関係ない。",
    sfx: { melee: "staff", ranged: "magic", hit: "hit_human", die: "die_human" },
  },
  whitemage: {
    name: "白魔導士", faction: "kingdom", hp: 6, melee: 2, meleeCells: [F],
    ranged: { kind: "magic", dmg: 3, cells: MAGIC2 },
    move: SILVER, abilities: ["heal", "holy"], value: 8, base: "mage",
    title: "昇格", flavor: "聖なる光で味方を癒し、不死の者を焼く。",
    sfx: { melee: "staff", ranged: "holy", hit: "hit_human", die: "die_human" },
  },
  fencer: {
    name: "剣士", faction: "kingdom", hp: 5, melee: 2, meleeCells: ALL8,
    move: [...steps([FL, FR, BL, BR], 2), ...steps([F])], abilities: ["skirmish"], value: 5, promo: "duelist",
    title: "角", flavor: "身軽に駒の間をすり抜け、斜めに走る細剣使い。",
    sfx: { melee: "sword", hit: "hit_human", die: "die_human" },
  },
  duelist: {
    name: "決闘士", faction: "kingdom", hp: 7, melee: 3, meleeCells: ALL8,
    ranged: { kind: "line", dmg: 2, dirs: [{ dx: 0, dy: 1, n: 2 }] },
    move: [...steps([FL, FR, BL, BR], 3), ...steps([F, L, R])], abilities: ["skirmish"], value: 7, base: "fencer",
    title: "昇格", flavor: "細剣と短銃を使いこなす達人。",
    sfx: { melee: "sword", ranged: "crossbow", hit: "hit_human", die: "die_human" },
  },
  horseman: {
    name: "槍騎兵", faction: "kingdom", hp: 6, melee: 2, meleeCells: [F],
    move: [{ dx: 0, dy: 1, n: 5 }, ...steps([B])], abilities: ["charge"], value: 5, promo: "knight",
    title: "香", flavor: "まっすぐ突進する。突撃は与えるダメージも受ける反撃も 2 倍。",
    sfx: { melee: "spear", hit: "horse_hit", die: "die_human" },
  },
  knight: {
    name: "聖騎士", faction: "kingdom", hp: 9, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: [{ dx: 0, dy: 1, n: 5 }, ...steps([L, R, B])], abilities: ["charge"], value: 8, base: "horseman",
    title: "昇格", flavor: "重い突撃槍で敵陣を貫く騎士。",
    sfx: { melee: "spear", hit: "horse_hit", die: "die_human" },
  },
  // ───────── 不死軍団 ─────────
  lich: {
    name: "リッチ", faction: "undead", hp: 10, melee: 2, meleeCells: ALL8, leader: true,
    ranged: { kind: "magic", dmg: 3, cells: MAGIC2 },
    move: KING, abilities: ["drain"], value: 0,
    title: "不死軍団の将", flavor: "死を超えた魔導士。冷たい魔法と命を吸う手で戦う。",
    sfx: { melee: "claws", ranged: "dark", hit: "hit_skel", die: "lich_die" },
  },
  skeleton: {
    name: "骸骨兵", faction: "undead", hp: 6, melee: 2, meleeCells: [F, FL, FR],
    move: steps([F, L, R]), abilities: ["bones"], value: 3, promo: "revenant",
    title: "歩", flavor: "矢は骨の隙間を抜けていく。",
    sfx: { melee: "sword", hit: "hit_skel", die: "die_skel" },
  },
  revenant: {
    name: "亡霊戦士", faction: "undead", hp: 8, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: steps([F, FL, FR, L, R]), abilities: ["bones"], value: 5, base: "skeleton",
    title: "昇格", flavor: "大斧を振るう重武装の骸骨。",
    sfx: { melee: "sword", hit: "hit_skel", die: "die_skel" },
  },
  skelarcher: {
    name: "骸骨弓兵", faction: "undead", hp: 4, melee: 1, meleeCells: [F],
    ranged: { kind: "line", dmg: 2, dirs: [{ dx: 0, dy: 1, n: 3 }] },
    move: steps([F, B, L, R]), abilities: ["bones"], value: 4, promo: "boneshooter",
    title: "香", flavor: "骨の弓で前方を射抜く。",
    sfx: { melee: "fist", ranged: "bow", hit: "hit_skel", die: "die_skel" },
  },
  boneshooter: {
    name: "骨射手", faction: "undead", hp: 6, melee: 2, meleeCells: [F],
    ranged: { kind: "line", dmg: 3, dirs: [{ dx: 0, dy: 1, n: 5 }] },
    move: steps([F, B, L, R]), abilities: ["bones", "arc"], value: 6, base: "skelarcher",
    title: "昇格", flavor: "味方の頭越しに骨の矢を放つ。",
    sfx: { melee: "fist", ranged: "bow", hit: "hit_skel", die: "die_skel" },
  },
  chocobone: {
    name: "骸骨騎兵", faction: "undead", hp: 5, melee: 2, meleeCells: [F],
    move: [{ dx: 0, dy: 1, n: 5 }, ...steps([B])], abilities: ["charge"], value: 5, promo: "boneknight",
    title: "香", flavor: "骨の馬で一直線に駆け抜ける。",
    sfx: { melee: "spear", hit: "hit_skel", die: "die_skel" },
  },
  boneknight: {
    name: "骸骨騎士", faction: "undead", hp: 8, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: [{ dx: 0, dy: 1, n: 5 }, ...steps([L, R, B])], abilities: ["charge"], value: 8, base: "chocobone",
    title: "昇格", flavor: "黒い鎧をまとった骸骨の騎士。",
    sfx: { melee: "spear", hit: "hit_skel", die: "die_skel" },
  },
  ghoul: {
    name: "グール", faction: "undead", hp: 7, melee: 1, meleeCells: [F, FL, FR, L, R, B],
    move: GOLD, abilities: ["poison"], value: 5, promo: "necrophage",
    title: "金", flavor: "爪の毒が獲物をじわじわ弱らせる。",
    sfx: { melee: "claws", hit: "ghoul", die: "hit_zombie" },
  },
  necrophage: {
    name: "屍食鬼", faction: "undead", hp: 9, melee: 2, meleeCells: [F, FL, FR, L, R, B],
    move: GOLD, abilities: ["poison", "drain"], value: 7, base: "ghoul",
    title: "昇格", flavor: "毒爪で傷つけ、その血肉で自らを癒す。",
    sfx: { melee: "bite", hit: "ghoul", die: "hit_zombie" },
  },
  adept: {
    name: "闇の術士", faction: "undead", hp: 4, melee: 0, meleeCells: [],
    ranged: { kind: "magic", dmg: 4, cells: MAGIC2 },
    move: SILVER, abilities: [], value: 6, promo: "darksorcerer",
    title: "銀", flavor: "強力な闇の魔法を操るが、近づかれると反撃できない。",
    sfx: { melee: "staff", ranged: "dark", hit: "hit_human", die: "die_human" },
  },
  darksorcerer: {
    name: "闇の魔導士", faction: "undead", hp: 6, melee: 2, meleeCells: [F, L, R],
    ranged: { kind: "magic", dmg: 4, cells: MAGIC2 },
    move: SILVER, abilities: [], value: 8, base: "adept",
    title: "昇格", flavor: "杖での打撃も覚えた闇の魔導士。",
    sfx: { melee: "staff", ranged: "dark", hit: "hit_human", die: "die_human" },
  },
  ghost: {
    name: "ゴースト", faction: "undead", hp: 5, melee: 2, meleeCells: ALL8,
    move: [...steps([FL, FR, BL, BR]), ...steps([F, B, L, R], 2)],
    abilities: ["spirit", "drain", "skirmish"], value: 6, promo: "wraith",
    title: "飛", flavor: "壁も駒もすり抜ける怨霊。物理の攻撃が効きにくい。",
    sfx: { melee: "wail", hit: "wail", die: "die_ghost" },
  },
  wraith: {
    name: "レイス", faction: "undead", hp: 7, melee: 3, meleeCells: ALL8,
    move: [...steps(ALL8), ...steps([F, B, L, R], 3)],
    abilities: ["spirit", "drain", "skirmish"], value: 8, base: "ghost",
    title: "昇格", flavor: "生者の命を吸う、強大な怨霊。",
    sfx: { melee: "wail", hit: "wail", die: "die_ghost" },
  },
  zombie: {
    name: "歩く屍", faction: "undead", hp: 4, melee: 2, meleeCells: [F, FL, FR],
    move: steps([F, L, R]), abilities: ["plague"], value: 2, promo: "soulless",
    title: "歩", flavor: "噛み殺した者を仲間の屍に変える。",
    sfx: { melee: "bite", hit: "hit_zombie", die: "hit_zombie" },
  },
  soulless: {
    name: "魂なき者", faction: "undead", hp: 6, melee: 3, meleeCells: [F, FL, FR, L, R],
    move: steps([F, FL, FR, L, R]), abilities: ["plague"], value: 4, base: "zombie",
    title: "昇格", flavor: "疫病を振りまく屍の兵。",
    sfx: { melee: "bite", hit: "hit_zombie", die: "hit_zombie" },
  },
};

export const DEFS: Record<string, UnitDef> = Object.fromEntries(
  Object.entries(D).map(([id, d]) => [id, { id, ...d }]),
);

export const ABILITY_TEXT: Record<Ability, [string, string]> = {
  leadership: ["統率", "隣の味方の攻撃 +1"],
  firststrike: ["先制", "近接攻撃を受けたとき、先に反撃する"],
  charge: ["突撃", "近接攻撃のダメージが 2 倍。ただし受ける反撃も 2 倍"],
  armor: ["重装", "近接・射撃で受けるダメージ -1(魔法は防げない)"],
  bones: ["骨の体", "射撃で受けるダメージ -1"],
  spirit: ["霊体", "魔法以外で受けるダメージ -1"],
  drain: ["吸収", "近接攻撃で与えたダメージの半分だけ回復する"],
  poison: ["毒", "近接攻撃で毒を与える。毒は毎ターン 1 ずつ体力を削る"],
  plague: ["疫病", "近接で倒した敵を、その場で味方の「歩く屍」に変える"],
  heal: ["癒し", "自分の番のはじめ、隣の味方を 2 回復し毒を治す"],
  holy: ["聖光", "不死の敵への攻撃 +1"],
  skirmish: ["身軽", "移動中に他の駒の上をすり抜けられる"],
  arc: ["曲射", "射撃が味方を飛び越える(最初の敵に当たる)"],
};

export const FACTION_NAME: Record<Faction, string> = { kingdom: "王国軍", undead: "不死軍団" };
export const LEADER_OF: Record<Faction, string> = { kingdom: "lieutenant", undead: "lich" };

// ───────── 状態 ─────────
export interface Unit {
  uid: number;
  t: string;
  s: Side;
  x: number;
  y: number;
  hp: number;
  poison: boolean;
}

export interface State {
  units: Unit[];
  hands: [string[], string[]];
  factions: [Faction, Faction];
  turn: Side;
  ply: number;
  nextUid: number;
  winner: Side | -1 | null; // -1 = 引き分け
  kills: [number, number];
}

export type Action =
  | { k: "move"; uid: number; x: number; y: number }
  | { k: "attack"; uid: number; x: number; y: number; kind: AttackKind }
  | { k: "deploy"; t: string; x: number; y: number };

export type GameEvent =
  | { e: "move"; uid: number; path: [number, number][]; jump?: boolean; fly?: boolean }
  | { e: "strike"; from: number; to: number; dmg: number; kind: AttackKind; magic: boolean; retaliate: boolean; hpAfter: number; drained?: number }
  | { e: "poisoned"; uid: number }
  | { e: "die"; uid: number; by: Side; toHand: string | null }
  | { e: "plague"; uid: number; victim: number; x: number; y: number; side: Side }
  | { e: "promote"; uid: number; from: string; to: string }
  | { e: "deploy"; uid: number; t: string; side: Side; x: number; y: number }
  | { e: "tick"; uid: number; dmg: number; hpAfter: number }
  | { e: "heal"; uid: number; by: number; amount: number; cured: boolean; hpAfter: number }
  | { e: "win"; side: Side | -1 };

export const MAX_PLY = 240;

/** 初期配置(手前 2 段、自分側から見た並び)と持ち駒。 */
const SETUP: Record<Faction, { back: string[]; front: (string | null)[]; hand: string[] }> = {
  kingdom: {
    back: ["cavalryman", "mage", "lieutenant", "bowman", "horseman"],
    front: ["spearman", null, "heavyinfantry", null, "spearman"],
    hand: ["fencer"],
  },
  undead: {
    back: ["chocobone", "adept", "lich", "skelarcher", "ghost"],
    front: ["skeleton", null, "ghoul", null, "skeleton"],
    hand: ["zombie"],
  },
};

export function newGame(f0: Faction, f1: Faction, first: Side = 0): State {
  const st: State = { units: [], hands: [[], []], factions: [f0, f1], turn: first, ply: 0, nextUid: 1, winner: null, kills: [0, 0] };
  ([0, 1] as Side[]).forEach((s) => {
    const set = SETUP[st.factions[s]];
    const by = s === 0 ? 0 : ROWS - 1;
    const fy = s === 0 ? 1 : ROWS - 2;
    set.back.forEach((t, i) => addUnit(st, t, s, s === 0 ? i : COLS - 1 - i, by));
    set.front.forEach((t, i) => t && addUnit(st, t, s, s === 0 ? i : COLS - 1 - i, fy));
    st.hands[s] = [...set.hand];
  });
  return st;
}

function addUnit(st: State, t: string, s: Side, x: number, y: number): Unit {
  const u: Unit = { uid: st.nextUid++, t, s, x, y, hp: DEFS[t].hp, poison: false };
  st.units.push(u);
  return u;
}

export function clone(st: State): State {
  return {
    units: st.units.map((u) => ({ ...u })),
    hands: [st.hands[0].slice(), st.hands[1].slice()],
    factions: st.factions,
    turn: st.turn,
    ply: st.ply,
    nextUid: st.nextUid,
    winner: st.winner,
    kills: [st.kills[0], st.kills[1]],
  };
}

export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const fwd = (s: Side) => (s === 0 ? 1 : -1);
/** 自分から見た段(0 = 自陣の一番奥)。 */
export const relRow = (s: Side, y: number) => (s === 0 ? y : ROWS - 1 - y);

export function unitAt(st: State, x: number, y: number): Unit | undefined {
  for (const u of st.units) if (u.x === x && u.y === y) return u;
  return undefined;
}
export const byUid = (st: State, uid: number) => st.units.find((u) => u.uid === uid);
export const leaderOf = (st: State, s: Side) => st.units.find((u) => u.s === s && DEFS[u.t].leader);
export const has = (u: Unit, a: Ability) => DEFS[u.t].abilities.includes(a);

// ───────── 移動 ─────────
export interface MoveOpt {
  x: number;
  y: number;
  path: [number, number][];
  jump?: boolean;
}

export function moveOptions(st: State, u: Unit): MoveOpt[] {
  const def = DEFS[u.t];
  const f = fwd(u.s);
  const fly = has(u, "skirmish");
  const out: MoveOpt[] = [];
  const seen = new Set<number>();
  for (const s of def.move) {
    let x = u.x, y = u.y;
    const path: [number, number][] = [[u.x, u.y]];
    for (let i = 0; i < s.n; i++) {
      x += s.dx;
      y += s.dy * f;
      if (!inside(x, y)) break;
      const occ = unitAt(st, x, y);
      path.push([x, y]);
      if (occ) {
        if (s.jump || fly) continue;
        break;
      }
      const key = y * COLS + x;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ x, y, path: path.slice(), jump: s.jump });
      }
    }
  }
  return out;
}

// ───────── 攻撃 ─────────
export interface AttackOpt {
  x: number;
  y: number;
  kind: AttackKind;
  target: Unit;
}

export function meleeTargets(st: State, u: Unit, at?: { x: number; y: number }): Unit[] {
  const def = DEFS[u.t];
  const f = fwd(u.s);
  const ox = at ? at.x : u.x, oy = at ? at.y : u.y;
  const out: Unit[] = [];
  if (def.melee <= 0) return out;
  for (const [dx, dy] of def.meleeCells) {
    const t = unitAt(st, ox + dx, oy + dy * f);
    if (t && t.s !== u.s) out.push(t);
  }
  return out;
}

export function rangedTargets(st: State, u: Unit): Unit[] {
  const r = DEFS[u.t].ranged;
  if (!r) return [];
  const f = fwd(u.s);
  const out: Unit[] = [];
  if (r.kind === "magic") {
    for (const [dx, dy] of r.cells!) {
      const t = unitAt(st, u.x + dx, u.y + dy * f);
      if (t && t.s !== u.s) out.push(t);
    }
  } else {
    const arc = has(u, "arc");
    for (const d of r.dirs!) {
      let x = u.x, y = u.y;
      for (let i = 0; i < d.n; i++) {
        x += d.dx;
        y += d.dy * f;
        if (!inside(x, y)) break;
        const t = unitAt(st, x, y);
        if (!t) continue;
        if (t.s !== u.s) {
          out.push(t);
          break;
        }
        if (!arc) break;
      }
    }
  }
  return out;
}

/** 攻撃範囲の表示用: 射程に入っているマス(敵がいなくても)。 */
export function threatCells(st: State, u: Unit): { melee: [number, number][]; ranged: [number, number][] } {
  const def = DEFS[u.t];
  const f = fwd(u.s);
  const melee: [number, number][] = [];
  if (def.melee > 0) for (const [dx, dy] of def.meleeCells) if (inside(u.x + dx, u.y + dy * f)) melee.push([u.x + dx, u.y + dy * f]);
  const ranged: [number, number][] = [];
  const r = def.ranged;
  if (r?.kind === "magic") {
    for (const [dx, dy] of r.cells!) if (inside(u.x + dx, u.y + dy * f)) ranged.push([u.x + dx, u.y + dy * f]);
  } else if (r) {
    const arc = has(u, "arc");
    for (const d of r.dirs!) {
      let x = u.x, y = u.y;
      for (let i = 0; i < d.n; i++) {
        x += d.dx;
        y += d.dy * f;
        if (!inside(x, y)) break;
        ranged.push([x, y]);
        const t = unitAt(st, x, y);
        if (t && (t.s !== u.s || !arc)) break;
      }
    }
  }
  return { melee, ranged };
}

export function attackOptions(st: State, u: Unit): AttackOpt[] {
  const out: AttackOpt[] = [];
  for (const t of meleeTargets(st, u)) out.push({ x: t.x, y: t.y, kind: "melee", target: t });
  for (const t of rangedTargets(st, u)) out.push({ x: t.x, y: t.y, kind: "ranged", target: t });
  return out;
}

export function deployCells(st: State, s: Side): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < ROWS; y++) {
    if (relRow(s, y) > 2) continue;
    for (let x = 0; x < COLS; x++) if (!unitAt(st, x, y)) out.push([x, y]);
  }
  return out;
}

export function leadershipBonus(st: State, u: Unit): number {
  if (DEFS[u.t].leader) return 0;
  for (const o of st.units)
    if (o.s === u.s && o !== u && has(o, "leadership") && Math.abs(o.x - u.x) <= 1 && Math.abs(o.y - u.y) <= 1) return 1;
  return 0;
}

/** a が d を kind で攻撃したときのダメージ。 */
export function damage(st: State, a: Unit, d: Unit, kind: AttackKind): number {
  const def = DEFS[a.t];
  const magic = kind === "ranged" && def.ranged?.kind === "magic";
  let dmg = (kind === "melee" ? def.melee : def.ranged?.dmg ?? 0) + leadershipBonus(st, a);
  if (has(a, "holy") && DEFS[d.t].faction === "undead") dmg += 1;
  if (!magic) {
    if (has(d, "armor")) dmg -= 1;
    if (has(d, "spirit")) dmg -= 1;
    if (kind === "ranged" && has(d, "bones")) dmg -= 1;
  }
  dmg = Math.max(1, dmg);
  return dmg;
}

function canRetaliate(st: State, d: Unit, a: Unit, kind: AttackKind): boolean {
  if (kind === "melee") return meleeTargets(st, d).includes(a);
  return rangedTargets(st, d).includes(a);
}

/** 攻撃の見込み(プレビュー表示用)。 */
export function forecast(st: State, a: Unit, d: Unit, kind: AttackKind) {
  const charge = kind === "melee" && has(a, "charge") ? 2 : 1;
  const dealt = damage(st, a, d, kind) * charge;
  const ret = canRetaliate(st, d, a, kind) ? damage(st, d, a, kind) * charge : 0;
  const first = kind === "melee" && ret > 0 && has(d, "firststrike") && !has(a, "firststrike");
  return { dealt, ret, first, kills: dealt >= d.hp && !(first && ret >= a.hp) };
}

// ───────── 手の生成と適用 ─────────
export function legalActions(st: State): Action[] {
  const s = st.turn;
  const out: Action[] = [];
  if (st.winner !== null) return out;
  for (const u of st.units) {
    if (u.s !== s) continue;
    for (const a of attackOptions(st, u)) out.push({ k: "attack", uid: u.uid, x: a.x, y: a.y, kind: a.kind });
    for (const m of moveOptions(st, u)) out.push({ k: "move", uid: u.uid, x: m.x, y: m.y });
  }
  const types = [...new Set(st.hands[s])];
  if (types.length) {
    const cells = deployCells(st, s);
    for (const t of types) for (const [x, y] of cells) out.push({ k: "deploy", t, x, y });
  }
  return out;
}

function promoteIfNeeded(u: Unit, ev: GameEvent[] | null) {
  const def = DEFS[u.t];
  if (!def.promo || relRow(u.s, u.y) < ROWS - 2) return;
  const from = u.t;
  u.t = def.promo;
  u.hp = DEFS[u.t].hp;
  u.poison = false;
  ev?.push({ e: "promote", uid: u.uid, from, to: u.t });
}

function kill(st: State, dead: Unit, by: Side, ev: GameEvent[] | null, plagueBy?: Unit) {
  st.units = st.units.filter((u) => u !== dead);
  st.kills[by]++;
  if (DEFS[dead.t].leader) {
    ev?.push({ e: "die", uid: dead.uid, by, toHand: null });
    st.winner = by;
    ev?.push({ e: "win", side: by });
    return;
  }
  if (plagueBy) {
    ev?.push({ e: "die", uid: dead.uid, by, toHand: null });
    const z = addUnit(st, "zombie", plagueBy.s, dead.x, dead.y);
    ev?.push({ e: "plague", uid: z.uid, victim: dead.uid, x: dead.x, y: dead.y, side: plagueBy.s });
    return;
  }
  const baseT = DEFS[dead.t].base ?? dead.t;
  st.hands[by].push(baseT);
  ev?.push({ e: "die", uid: dead.uid, by, toHand: baseT });
}

function strike(st: State, a: Unit, d: Unit, kind: AttackKind, mult: number, retaliate: boolean, ev: GameEvent[] | null): boolean {
  const dmg = damage(st, a, d, kind) * mult;
  d.hp -= dmg;
  let drained = 0;
  if (kind === "melee" && has(a, "drain")) {
    const before = a.hp;
    a.hp = Math.min(DEFS[a.t].hp, a.hp + Math.ceil(Math.min(dmg, dmg + d.hp) / 2));
    drained = a.hp - before;
  }
  const magic = kind === "ranged" && DEFS[a.t].ranged?.kind === "magic";
  ev?.push({ e: "strike", from: a.uid, to: d.uid, dmg, kind, magic, retaliate, hpAfter: Math.max(0, d.hp), drained: drained || undefined });
  if (d.hp > 0 && kind === "melee" && has(a, "poison") && !d.poison && DEFS[d.t].faction !== "undead") {
    d.poison = true;
    ev?.push({ e: "poisoned", uid: d.uid });
  }
  return d.hp <= 0;
}

function startTurn(st: State, ev: GameEvent[] | null) {
  const s = st.turn;
  const mine = st.units.filter((u) => u.s === s);
  for (const u of mine) {
    const healer = mine.find((h) => h !== u && has(h, "heal") && Math.abs(h.x - u.x) <= 1 && Math.abs(h.y - u.y) <= 1);
    if (healer) {
      const max = DEFS[u.t].hp;
      const amount = Math.min(2, max - u.hp);
      const cured = u.poison;
      if (amount > 0 || cured) {
        u.hp += amount;
        u.poison = false;
        ev?.push({ e: "heal", uid: u.uid, by: healer.uid, amount, cured, hpAfter: u.hp });
      }
    } else if (u.poison && u.hp > 1) {
      u.hp -= 1;
      ev?.push({ e: "tick", uid: u.uid, dmg: 1, hpAfter: u.hp });
    }
  }
}

/** 手を適用する。ev を渡すと演出用のイベントを記録する。 */
export function apply(st0: State, act: Action, ev: GameEvent[] | null = null): State {
  const st = clone(st0);
  const s = st.turn;
  if (act.k === "deploy") {
    const i = st.hands[s].indexOf(act.t);
    if (i < 0) throw new Error("持ち駒がない");
    st.hands[s].splice(i, 1);
    const u = addUnit(st, act.t, s, act.x, act.y);
    ev?.push({ e: "deploy", uid: u.uid, t: act.t, side: s, x: act.x, y: act.y });
  } else if (act.k === "move") {
    const u = byUid(st, act.uid)!;
    const opt = moveOptions(st, u).find((m) => m.x === act.x && m.y === act.y);
    if (!opt) throw new Error("動けない");
    u.x = act.x;
    u.y = act.y;
    ev?.push({ e: "move", uid: u.uid, path: opt.path, jump: opt.jump, fly: has(u, "skirmish") });
    promoteIfNeeded(u, ev);
  } else {
    const a = byUid(st, act.uid)!;
    const d = unitAt(st, act.x, act.y)!;
    const kind = act.kind;
    const charge = kind === "melee" && has(a, "charge") ? 2 : 1;
    const canRet = canRetaliate(st, d, a, kind);
    const firstD = kind === "melee" && canRet && has(d, "firststrike") && !has(a, "firststrike");
    let aDead = false, dDead = false;
    if (firstD) {
      aDead = strike(st, d, a, kind, charge, true, ev);
      if (!aDead) dDead = strike(st, a, d, kind, charge, false, ev);
    } else {
      dDead = strike(st, a, d, kind, charge, false, ev);
      if (!dDead && canRet) aDead = strike(st, d, a, kind, charge, true, ev);
    }
    if (aDead) kill(st, a, d.s, ev);
    if (dDead) {
      const plague = kind === "melee" && has(a, "plague") && !aDead && !DEFS[d.t].leader;
      kill(st, d, a.s, ev, plague ? a : undefined);
      if (!aDead && kind === "melee" && !plague && st.winner === null) {
        const from: [number, number] = [a.x, a.y];
        a.x = d.x;
        a.y = d.y;
        ev?.push({ e: "move", uid: a.uid, path: [from, [a.x, a.y]] });
        promoteIfNeeded(a, ev);
      }
    }
  }
  if (st.winner === null) {
    st.ply++;
    st.turn = (1 - s) as Side;
    if (st.ply >= MAX_PLY) {
      st.winner = -1;
      ev?.push({ e: "win", side: -1 });
    } else {
      startTurn(st, ev);
      if (legalActions(st).length === 0) {
        st.winner = s;
        ev?.push({ e: "win", side: s });
      }
    }
  }
  return st;
}

export function sameAction(a: Action, b: Action): boolean {
  if (a.k !== b.k || a.x !== b.x || a.y !== b.y) return false;
  if (a.k === "deploy" && b.k === "deploy") return a.t === b.t;
  if (a.k === "move" && b.k === "move") return a.uid === b.uid;
  if (a.k === "attack" && b.k === "attack") return a.uid === b.uid && a.kind === b.kind;
  return false;
}
