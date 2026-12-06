// 盤上戦記: ゲームルール(描画から独立した純粋ロジック。CPU 思考でも共用)
//
// 盤は 5 列 × 6 行。side 0 は手前(y=0 側)、side 1 は奥(y=5 側)。
// 1 手番で「移動」「攻撃」「出陣(持ち駒を置く)」のどれか 1 つを行う。
// 敵の将を倒したら勝ち。倒した敵は自分の持ち駒になる(将棋の持ち駒)。
// 敵陣の奥 2 段に入った駒は昇格する(将棋の成り = Wesnoth のレベルアップ。昇格先が複数あれば選ぶ)。
// 兵種のデータは src/cards.json(scripts/build_cards.py が Wesnoth から生成)。
import data from "./cards.json" with { type: "json" };

export const COLS = 5;
export const ROWS = 6;
export type Side = 0 | 1;
export type Faction = "kingdom" | "sylvan" | "horde" | "undead" | "mountain" | "dragon" | "dune" | "beast";
export type AttackKind = "melee" | "ranged";
export type DmgType = "blade" | "pierce" | "impact" | "fire" | "cold" | "arcane";
export type Rarity = "C" | "R" | "E" | "L";

export type Special =
  | "firststrike" | "charge" | "drain" | "poison" | "slow" | "backstab" | "berserk" | "plague"
  | "marksman" | "swarm" | "knockback" | "cleave" | "pierce" | "splash";
export type Ability =
  | "leadership" | "skirmish" | "fly" | "steadfast" | "cures" | "heal1" | "heal2" | "regen1" | "regen2"
  | "conceal" | "feed" | "guard" | "teleport";

/** dx, dy は「自分から見た」向き。dy>0 が前方。 */
export interface Step {
  dx: number;
  dy: number;
  /** 何マスまで滑れるか(1 なら 1 歩)。 */
  n: number;
  /** 桂馬のように間を飛び越える。 */
  jump?: boolean;
}

export interface AttackSpec {
  dmg: number;
  type: DmgType;
  name: string;
  sp: Special[];
}
export interface MeleeSpec extends AttackSpec {
  cells: [number, number][];
}
export interface RangedSpec extends AttackSpec {
  /** line: 方向と射程(間に駒がいると止まる)。cells: 届くマスの一覧(間の駒は関係ない)。 */
  kind: "line" | "cells";
  dirs?: Step[];
  cells?: [number, number][];
  /** 炎の息: 直線上の敵をまとめて焼く。 */
  breath?: boolean;
  magic: boolean;
}

export interface Sprite {
  fw: number;
  fh: number;
  n: number;
  frames: { stand: number[]; melee: number[]; ranged: number[] };
  foot: number;
}

export interface UnitDef {
  id: string;
  name: string;
  en: string;
  faction: Faction;
  level: number;
  rarity: Rarity;
  hp: number;
  cost: number;
  move: Step[];
  abilities: Ability[];
  title: string;
  flavor: string;
  desc: string;
  res: Partial<Record<DmgType, number>>;
  sfx: { melee?: string; ranged?: string; hit: string; die: string };
  sprite: Sprite;
  group: string;
  promo: string[];
  from?: string[];
  base: string;
  melee?: MeleeSpec;
  ranged?: RangedSpec;
}

export const DEFS = data.cards as unknown as Record<string, UnitDef>;
export const CARD_IDS = Object.keys(DEFS);
export const FACTION_NAME = data.factions as Record<Faction, string>;
export const FACTIONS = Object.keys(FACTION_NAME) as Faction[];

export const ABILITY_TEXT: Record<Ability | Special, [string, string]> = {
  leadership: ["統率", "隣の味方(将以外)の攻撃 +1"],
  skirmish: ["身軽", "駒の間をすり抜けて移動できる"],
  fly: ["飛行", "駒を飛び越えて移動できる"],
  steadfast: ["不屈", "攻撃されたときに受けるダメージ -1"],
  cures: ["治療", "隣の味方の毒を治す"],
  heal1: ["癒し", "手番の始めに隣の味方の体力 +1(毒の進行も止める)"],
  heal2: ["大いなる癒し", "手番の始めに隣の味方の体力 +2"],
  regen1: ["自然治癒", "手番の始めに自分の体力 +1、毒を治す"],
  regen2: ["再生", "手番の始めに自分の体力 +2、毒を治す"],
  conceal: ["隠密", "隣にいない敵の射撃・魔法では狙われない"],
  feed: ["捕食", "敵を倒すと体力 +2"],
  guard: ["守護", "隣の味方が受けるダメージ -1"],
  teleport: ["転移", "味方の隣の空きマスならどこへでも移動できる"],
  firststrike: ["先制", "近接で攻撃されても先に反撃する"],
  charge: ["突撃", "近接攻撃のダメージ 2 倍。ただし受ける反撃も 2 倍"],
  drain: ["吸収", "与えたダメージの半分だけ体力を回復"],
  poison: ["毒", "毎ターン体力 -1(1 未満にはならない)。癒しや治療で治る"],
  slow: ["減速", "当てた敵の攻撃力を次の手番の終わりまで半分にする"],
  backstab: ["背討ち", "敵の向こう側に味方がいると +2"],
  berserk: ["狂戦", "近接戦をどちらかが倒れるまで(最大 4 合)続ける"],
  plague: ["疫病", "倒した敵を歩く死体に変えて味方にする"],
  marksman: ["狙撃", "耐性を無視する。射撃は間の駒を越えて届く"],
  swarm: ["群れ", "体力が減るほど攻撃力が下がる"],
  knockback: ["強打", "敵を 1 マス押し出す。押せなければ +1"],
  cleave: ["薙ぎ払い", "正面の敵の両脇の敵にも同じだけ当たる"],
  pierce: ["貫通", "正面の敵の後ろの敵にも同じだけ当たる"],
  splash: ["爆炎", "当てた敵の上下左右の敵にも 1 ダメージ"],
};

export const DMG_NAME: Record<DmgType, string> = { blade: "斬", pierce: "突", impact: "打", fire: "火", cold: "冷", arcane: "秘" };
export const RARITY_NAME: Record<Rarity, string> = { C: "コモン", R: "レア", E: "エピック", L: "レジェンド" };
export const LEADER_BONUS = 3;

export interface Unit {
  uid: number;
  t: string;
  s: Side;
  x: number;
  y: number;
  hp: number;
  poison: boolean;
  slow?: boolean;
  leader?: boolean;
}

/** 部隊: 将 1 体 + 盤の手前 2 段(自分から見て左→右、奥の段 5 マス → 手前の段 5 マス)+ 控え。 */
export interface Army {
  name: string;
  leader: string;
  /** 10 マス。0〜4 が自陣の一番奥の段、5〜9 がその前の段。leaderAt の位置は将が入る。 */
  board: (string | null)[];
  leaderAt: number;
  hand: string[];
}

export interface State {
  units: Unit[];
  hands: [string[], string[]];
  names: [string, string];
  leaders: [string, string];
  turn: Side;
  ply: number;
  nextUid: number;
  winner: Side | -1 | null;
  kills: [number, number];
}

export type Action =
  | { k: "move"; uid: number; x: number; y: number; promo?: string }
  | { k: "attack"; uid: number; x: number; y: number; kind: AttackKind; promo?: string }
  | { k: "deploy"; t: string; x: number; y: number };

export type Effect = "pierce" | "cleave" | "splash" | "breath" | "backstab" | "crash";

export type GameEvent =
  | { e: "move"; uid: number; path: [number, number][]; jump?: boolean; fly?: boolean; tele?: boolean }
  | { e: "strike"; from: number; to: number; dmg: number; kind: AttackKind; magic: boolean; retaliate: boolean; hpAfter: number; drained?: number; effect?: Effect; secondary?: boolean; round?: number }
  | { e: "push"; uid: number; by: number; from: [number, number]; to: [number, number] | null; dmg: number; hpAfter: number }
  | { e: "poisoned"; uid: number }
  | { e: "slowed"; uid: number }
  | { e: "die"; uid: number; by: Side; toHand: string | null }
  | { e: "plague"; uid: number; victim: number; x: number; y: number; side: Side }
  | { e: "promote"; uid: number; from: string; to: string }
  | { e: "deploy"; uid: number; t: string; side: Side; x: number; y: number }
  | { e: "tick"; uid: number; dmg: number; hpAfter: number }
  | { e: "heal"; uid: number; by: number; amount: number; cured: boolean; hpAfter: number; self?: boolean }
  | { e: "win"; side: Side | -1 };

export const MAX_PLY = 240;

export function newGame(armies: [Army, Army], first: Side = 0): State {
  const st: State = {
    units: [], hands: [[], []], names: [armies[0].name, armies[1].name], leaders: [armies[0].leader, armies[1].leader],
    turn: first, ply: 0, nextUid: 1, winner: null, kills: [0, 0],
  };
  ([0, 1] as Side[]).forEach((s) => {
    const a = armies[s];
    for (let i = 0; i < 10; i++) {
      const row = i < 5 ? 0 : 1;
      const col = i % 5;
      const x = s === 0 ? col : COLS - 1 - col;
      const y = s === 0 ? row : ROWS - 1 - row;
      if (i === a.leaderAt) {
        const u = addUnit(st, a.leader, s, x, y);
        u.leader = true;
        u.hp = maxHp(u);
      } else if (a.board[i]) addUnit(st, a.board[i]!, s, x, y);
    }
    st.hands[s] = [...a.hand];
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
    names: st.names,
    leaders: st.leaders,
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
export const maxHp = (u: Unit) => DEFS[u.t].hp + (u.leader ? LEADER_BONUS : 0);
const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

export function unitAt(st: State, x: number, y: number): Unit | undefined {
  for (const u of st.units) if (u.x === x && u.y === y) return u;
  return undefined;
}
export const byUid = (st: State, uid: number) => st.units.find((u) => u.uid === uid);
export const leaderOf = (st: State, s: Side) => st.units.find((u) => u.s === s && u.leader);
export const has = (u: Unit, a: Ability) => DEFS[u.t].abilities.includes(a);
export const living = (t: string) => !["undead", "spirit"].includes(DEFS[t].group) && !["walking_corpse", "soulless", "skeletal_dragon"].includes(t);
export const spOf = (u: Unit, kind: AttackKind): Special[] => (kind === "melee" ? DEFS[u.t].melee?.sp : DEFS[u.t].ranged?.sp) ?? [];
export const hasSp = (u: Unit, kind: AttackKind, s: Special) => spOf(u, kind).includes(s);
export const mainAtk = (t: string) => Math.max(DEFS[t].melee?.dmg ?? 0, DEFS[t].ranged?.dmg ?? 0);

// ───────── 移動 ─────────
export interface MoveOpt {
  x: number;
  y: number;
  path: [number, number][];
  jump?: boolean;
  tele?: boolean;
}

export function moveOptions(st: State, u: Unit): MoveOpt[] {
  const def = DEFS[u.t];
  const f = fwd(u.s);
  const pass = has(u, "skirmish") || has(u, "fly");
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
        if (s.jump || pass) continue;
        break;
      }
      const key = y * COLS + x;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ x, y, path: path.slice(), jump: s.jump });
      }
    }
  }
  if (has(u, "teleport")) {
    for (const o of st.units) {
      if (o.s !== u.s || o === u) continue;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = o.x + dx, y = o.y + dy;
          const key = y * COLS + x;
          if (!inside(x, y) || seen.has(key) || unitAt(st, x, y)) continue;
          seen.add(key);
          out.push({ x, y, path: [[u.x, u.y], [x, y]], tele: true });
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
  const m = DEFS[u.t].melee;
  if (!m) return [];
  const f = fwd(u.s);
  const ox = at ? at.x : u.x, oy = at ? at.y : u.y;
  const out: Unit[] = [];
  for (const [dx, dy] of m.cells) {
    // 2 マス先に届く長柄は、間に駒がいると届かない
    if (Math.abs(dy) === 2 && dx === 0 && unitAt(st, ox, oy + f)) continue;
    const t = unitAt(st, ox + dx, oy + dy * f);
    if (t && t.s !== u.s) out.push(t);
  }
  return out;
}

const hidden = (u: Unit, t: Unit) => has(t, "conceal") && cheb(u.x, u.y, t.x, t.y) > 1;

export function rangedTargets(st: State, u: Unit): Unit[] {
  const r = DEFS[u.t].ranged;
  if (!r) return [];
  const f = fwd(u.s);
  const out: Unit[] = [];
  if (r.kind === "cells") {
    for (const [dx, dy] of r.cells!) {
      const t = unitAt(st, u.x + dx, u.y + dy * f);
      if (t && t.s !== u.s && !hidden(u, t)) out.push(t);
    }
  } else {
    const over = r.sp.includes("marksman") || r.breath;
    for (const d of r.dirs!) {
      let x = u.x, y = u.y;
      for (let i = 0; i < d.n; i++) {
        x += d.dx;
        y += d.dy * f;
        if (!inside(x, y)) break;
        const t = unitAt(st, x, y);
        if (!t) continue;
        if (t.s !== u.s && !hidden(u, t)) {
          out.push(t);
          if (!over) break;
          continue;
        }
        if (!over) break;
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
  if (def.melee) for (const [dx, dy] of def.melee.cells) if (inside(u.x + dx, u.y + dy * f)) melee.push([u.x + dx, u.y + dy * f]);
  const ranged: [number, number][] = [];
  const r = def.ranged;
  if (r?.kind === "cells") {
    for (const [dx, dy] of r.cells!) if (inside(u.x + dx, u.y + dy * f)) ranged.push([u.x + dx, u.y + dy * f]);
  } else if (r) {
    const over = r.sp.includes("marksman") || r.breath;
    for (const d of r.dirs!) {
      let x = u.x, y = u.y;
      for (let i = 0; i < d.n; i++) {
        x += d.dx;
        y += d.dy * f;
        if (!inside(x, y)) break;
        ranged.push([x, y]);
        if (unitAt(st, x, y) && !over) break;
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
  if (u.leader) return 0;
  for (const o of st.units)
    if (o.s === u.s && o !== u && has(o, "leadership") && cheb(o.x, o.y, u.x, u.y) <= 1) return 1;
  return 0;
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** 背討ち: 攻撃側から見て、対象の向こう側に攻撃側の味方がいるか。 */
function backstabbed(st: State, a: Unit, d: Unit): boolean {
  const bx = d.x + sign(d.x - a.x), by = d.y + sign(d.y - a.y);
  const o = unitAt(st, bx, by);
  return !!o && o.s === a.s;
}

export interface DmgCtx {
  /** 自分から仕掛けた攻撃か(反撃なら false)。 */
  offense: boolean;
  /** 群れ・減速を考えない素の値が欲しいとき。 */
  raw?: boolean;
}

/** a が d を kind で攻撃したときの 1 回分のダメージ(突撃の 2 倍は含まない)。 */
export function damage(st: State, a: Unit, d: Unit, kind: AttackKind, ctx: DmgCtx = { offense: true }): number {
  const spec = kind === "melee" ? DEFS[a.t].melee : DEFS[a.t].ranged;
  if (!spec) return 0;
  let dmg = spec.dmg + leadershipBonus(st, a);
  if (ctx.offense && kind === "melee" && spec.sp.includes("backstab") && backstabbed(st, a, d)) dmg += 2;
  if (spec.sp.includes("swarm")) dmg = Math.ceil((dmg * a.hp) / maxHp(a));
  let mod = DEFS[d.t].res[spec.type] ?? 0;
  if (spec.sp.includes("marksman") && mod < 0) mod = 0;
  dmg += mod;
  if (ctx.offense && has(d, "steadfast")) dmg -= 1;
  for (const o of st.units) {
    if (o.s === d.s && o !== d && has(o, "guard") && cheb(o.x, o.y, d.x, d.y) <= 1) {
      dmg -= 1;
      break;
    }
  }
  if (a.slow) dmg = Math.floor(dmg / 2);
  return Math.max(1, dmg);
}

function canRetaliate(st: State, d: Unit, a: Unit, kind: AttackKind): boolean {
  if (kind === "melee") return meleeTargets(st, d).includes(a);
  return rangedTargets(st, d).includes(a);
}

/** 攻撃の見込み(プレビュー表示用)。主な対象への 1 往復分。 */
export function forecast(st: State, a: Unit, d: Unit, kind: AttackKind) {
  const charge = kind === "melee" && hasSp(a, "melee", "charge") ? 2 : 1;
  const dealt = damage(st, a, d, kind, { offense: true }) * charge;
  const canRet = canRetaliate(st, d, a, kind);
  const ret = canRet ? damage(st, d, a, kind, { offense: false }) * charge : 0;
  const first = kind === "melee" && ret > 0 && hasSp(d, "melee", "firststrike") && !hasSp(a, "melee", "firststrike");
  const berserk = kind === "melee" && (hasSp(a, "melee", "berserk") || (canRet && hasSp(d, "melee", "berserk")));
  const extra = [...spOf(a, kind)].filter((s) => ["pierce", "cleave", "splash", "knockback", "slow", "poison", "drain", "backstab", "plague"].includes(s));
  if (kind === "ranged" && DEFS[a.t].ranged?.breath) extra.push("breath" as Special);
  return { dealt, ret, first, berserk, extra, kills: dealt >= d.hp && !(first && ret >= a.hp) };
}

// ───────── 手の生成と適用 ─────────
function promoOptions(u: Unit, y: number): string[] {
  const def = DEFS[u.t];
  if (!def.promo.length || relRow(u.s, y) < ROWS - 2) return [];
  return def.promo;
}

export function legalActions(st: State): Action[] {
  const s = st.turn;
  const out: Action[] = [];
  if (st.winner !== null) return out;
  for (const u of st.units) {
    if (u.s !== s) continue;
    for (const a of attackOptions(st, u)) {
      // 近接で倒しきれそうなら、踏み込んだ先での昇格先を選ぶ
      const promos = a.kind === "melee" ? promoOptions(u, a.y) : [];
      if (promos.length > 1) for (const p of promos) out.push({ k: "attack", uid: u.uid, x: a.x, y: a.y, kind: a.kind, promo: p });
      else out.push({ k: "attack", uid: u.uid, x: a.x, y: a.y, kind: a.kind });
    }
    for (const m of moveOptions(st, u)) {
      const promos = promoOptions(u, m.y);
      if (promos.length > 1) for (const p of promos) out.push({ k: "move", uid: u.uid, x: m.x, y: m.y, promo: p });
      else out.push({ k: "move", uid: u.uid, x: m.x, y: m.y });
    }
  }
  const types = [...new Set(st.hands[s])];
  if (types.length) {
    const cells = deployCells(st, s);
    for (const t of types) for (const [x, y] of cells) out.push({ k: "deploy", t, x, y });
  }
  return out;
}

function promoteIfNeeded(u: Unit, choice: string | undefined, ev: GameEvent[] | null) {
  const opts = promoOptions(u, u.y);
  if (!opts.length) return;
  const from = u.t;
  u.t = choice && opts.includes(choice) ? choice : opts[0];
  u.hp = maxHp(u);
  u.poison = false;
  u.slow = false;
  ev?.push({ e: "promote", uid: u.uid, from, to: u.t });
}

function kill(st: State, dead: Unit, by: Side, ev: GameEvent[] | null, plagueBy?: Unit) {
  if (!st.units.includes(dead)) return;
  st.units = st.units.filter((u) => u !== dead);
  st.kills[by]++;
  if (dead.leader) {
    ev?.push({ e: "die", uid: dead.uid, by, toHand: null });
    st.winner = by;
    ev?.push({ e: "win", side: by });
    return;
  }
  if (plagueBy && living(dead.t)) {
    ev?.push({ e: "die", uid: dead.uid, by, toHand: null });
    const z = addUnit(st, "walking_corpse", plagueBy.s, dead.x, dead.y);
    ev?.push({ e: "plague", uid: z.uid, victim: dead.uid, x: dead.x, y: dead.y, side: plagueBy.s });
    return;
  }
  const baseT = DEFS[dead.t].base ?? dead.t;
  st.hands[by].push(baseT);
  ev?.push({ e: "die", uid: dead.uid, by, toHand: baseT });
}

/** 1 回の打撃。戻り値は対象が倒れたか。 */
function hit(st: State, a: Unit, d: Unit, kind: AttackKind, mult: number, ctx: DmgCtx, ev: GameEvent[] | null, extra: { effect?: Effect; secondary?: boolean; round?: number; retaliate?: boolean } = {}): boolean {
  const dmg = damage(st, a, d, kind, ctx) * mult;
  d.hp -= dmg;
  let drained = 0;
  const sp = spOf(a, kind);
  if (sp.includes("drain") && living(d.t) && !extra.secondary) {
    const before = a.hp;
    a.hp = Math.min(maxHp(a), a.hp + Math.ceil(Math.min(dmg, dmg + Math.min(0, d.hp)) / 2));
    drained = a.hp - before;
  }
  const magic = kind === "ranged" && !!DEFS[a.t].ranged?.magic;
  const effect = extra.effect ?? (ctx.offense && kind === "melee" && sp.includes("backstab") && backstabbed(st, a, d) ? "backstab" : undefined);
  ev?.push({ e: "strike", from: a.uid, to: d.uid, dmg, kind, magic, retaliate: !!extra.retaliate, hpAfter: Math.max(0, d.hp), drained: drained || undefined, effect, secondary: extra.secondary, round: extra.round });
  if (d.hp > 0 && sp.includes("poison") && !d.poison && living(d.t)) {
    d.poison = true;
    ev?.push({ e: "poisoned", uid: d.uid });
  }
  if (d.hp > 0 && sp.includes("slow") && !d.slow) {
    d.slow = true;
    ev?.push({ e: "slowed", uid: d.uid });
  }
  return d.hp <= 0;
}

/** 押し出し。押せなければ 1 ダメージ。戻り値は倒れたか。 */
function knock(st: State, a: Unit, d: Unit, ev: GameEvent[] | null): boolean {
  const dx = sign(d.x - a.x), dy = sign(d.y - a.y);
  const nx = d.x + dx, ny = d.y + dy;
  const from: [number, number] = [d.x, d.y];
  if (inside(nx, ny) && !unitAt(st, nx, ny)) {
    d.x = nx;
    d.y = ny;
    ev?.push({ e: "push", uid: d.uid, by: a.uid, from, to: [nx, ny], dmg: 0, hpAfter: d.hp });
    return false;
  }
  d.hp -= 1;
  ev?.push({ e: "push", uid: d.uid, by: a.uid, from, to: null, dmg: 1, hpAfter: Math.max(0, d.hp) });
  return d.hp <= 0;
}

/** 薙ぎ払い・貫通・炎の息・爆炎で巻き込まれる相手。 */
function sweepTargets(st: State, a: Unit, d: Unit, kind: AttackKind): { u: Unit; effect: Effect }[] {
  const sp = spOf(a, kind);
  const out: { u: Unit; effect: Effect }[] = [];
  const dx = sign(d.x - a.x), dy = sign(d.y - a.y);
  const enemy = (x: number, y: number) => {
    const t = unitAt(st, x, y);
    return t && t.s !== a.s && t !== d ? t : undefined;
  };
  if (kind === "melee" && sp.includes("pierce")) {
    const t = enemy(d.x + dx, d.y + dy);
    if (t) out.push({ u: t, effect: "pierce" });
  }
  if (kind === "melee" && sp.includes("cleave")) {
    for (const [cx, cy] of [[d.x + 1, d.y], [d.x - 1, d.y], [d.x, d.y + 1], [d.x, d.y - 1]]) {
      if (cheb(cx, cy, a.x, a.y) !== 1) continue;
      const t = enemy(cx, cy);
      if (t) out.push({ u: t, effect: "cleave" });
    }
  }
  if (kind === "ranged" && DEFS[a.t].ranged?.breath) {
    // 同じ直線上で、対象より手前・奥にいる敵(射程内)
    const r = DEFS[a.t].ranged!;
    const n = Math.max(...r.dirs!.map((s) => s.n));
    for (let i = 1; i <= n; i++) {
      const x = a.x + dx * i, y = a.y + dy * i;
      if (!inside(x, y)) break;
      const t = enemy(x, y);
      if (t) out.push({ u: t, effect: "breath" });
    }
  }
  return out;
}

function startTurn(st: State, ev: GameEvent[] | null) {
  const s = st.turn;
  const mine = st.units.filter((u) => u.s === s);
  for (const u of mine) {
    const max = maxHp(u);
    const regen = has(u, "regen2") ? 2 : has(u, "regen1") ? 1 : 0;
    if (regen) {
      const amount = Math.min(regen, max - u.hp);
      const cured = u.poison;
      if (amount > 0 || cured) {
        u.hp += amount;
        u.poison = false;
        ev?.push({ e: "heal", uid: u.uid, by: u.uid, amount, cured, hpAfter: u.hp, self: true });
      }
      continue;
    }
    let heal = 0, healer: Unit | null = null, cure = false;
    for (const h of mine) {
      if (h === u || cheb(h.x, h.y, u.x, u.y) > 1) continue;
      const v = has(h, "heal2") ? 2 : has(h, "heal1") ? 1 : 0;
      if (v > heal) {
        heal = v;
        healer = h;
      }
      if (has(h, "cures")) cure = true;
    }
    if (healer || cure) {
      const amount = u.poison && !cure ? 0 : Math.min(heal, max - u.hp);
      const cured = u.poison && cure;
      if (amount > 0 || cured) {
        u.hp += amount;
        if (cured) u.poison = false;
        ev?.push({ e: "heal", uid: u.uid, by: (healer ?? mine.find((h) => h !== u && has(h, "cures") && cheb(h.x, h.y, u.x, u.y) <= 1))!.uid, amount, cured, hpAfter: u.hp });
      }
      if (heal > 0) continue; // 癒しの隣なら毒は進まない
    }
    if (u.poison && u.hp > 1) {
      u.hp -= 1;
      ev?.push({ e: "tick", uid: u.uid, dmg: 1, hpAfter: u.hp });
    }
  }
}

/** 将が討たれて決着したとき、同時に倒れていた駒を片付ける。 */
function sweepDead(st: State, a: Unit, ev: GameEvent[] | null) {
  for (const u of [...st.units]) if (u.hp <= 0) kill(st, u, u.s === a.s ? ((1 - a.s) as Side) : a.s, ev);
}

function resolveAttack(st: State, a: Unit, d: Unit, kind: AttackKind, promo: string | undefined, ev: GameEvent[] | null) {
  const sp = spOf(a, kind);
  const charge = kind === "melee" && sp.includes("charge") ? 2 : 1;
  const firstD = kind === "melee" && canRetaliate(st, d, a, kind) && hasSp(d, "melee", "firststrike") && !sp.includes("firststrike");
  const berserk = kind === "melee" && (sp.includes("berserk") || (canRetaliate(st, d, a, kind) && hasSp(d, "melee", "berserk")));
  const rounds = berserk ? 4 : 1;
  let aDead = false, dDead = false;
  const sweep = sweepTargets(st, a, d, kind);
  for (let r = 0; r < rounds && !aDead && !dDead; r++) {
    const round = berserk ? r + 1 : undefined;
    const ret = () => {
      if (!aDead && !dDead && canRetaliate(st, d, a, kind)) aDead = hit(st, d, a, kind, charge, { offense: false }, ev, { round, retaliate: true });
    };
    if (firstD) ret();
    if (!aDead) {
      dDead = hit(st, a, d, kind, charge, { offense: true }, ev, { round });
      if (r === 0) {
        // 巻き込み(最初の 1 合だけ)
        for (const s of sweep) {
          if (!st.units.includes(s.u)) continue;
          if (hit(st, a, s.u, kind, charge, { offense: true }, ev, { effect: s.effect, secondary: true })) kill(st, s.u, a.s, ev);
          if (st.winner !== null) return sweepDead(st, a, ev);
        }
        if (kind === "ranged" && sp.includes("splash")) {
          for (const [cx, cy] of [[d.x + 1, d.y], [d.x - 1, d.y], [d.x, d.y + 1], [d.x, d.y - 1]]) {
            const t = unitAt(st, cx, cy);
            if (!t || t.s === a.s) continue;
            t.hp -= 1;
            ev?.push({ e: "strike", from: a.uid, to: t.uid, dmg: 1, kind, magic: true, retaliate: false, hpAfter: Math.max(0, t.hp), effect: "splash", secondary: true });
            if (t.hp <= 0) kill(st, t, a.s, ev);
            if (st.winner !== null) return sweepDead(st, a, ev);
          }
        }
        if (!dDead && sp.includes("knockback")) dDead = knock(st, a, d, ev);
      }
    }
    if (!firstD) ret();
  }
  if (aDead) kill(st, a, d.s, ev);
  if (dDead) {
    const plague = sp.includes("plague") && !aDead && !d.leader && living(d.t);
    kill(st, d, a.s, ev, plague ? a : undefined);
    if (!aDead && st.winner === null && has(a, "feed")) {
      const amount = Math.min(2, maxHp(a) - a.hp);
      if (amount > 0) {
        a.hp += amount;
        ev?.push({ e: "heal", uid: a.uid, by: a.uid, amount, cured: false, hpAfter: a.hp, self: true });
      }
    }
    // 近接で倒したら、そのマスへ踏み込む(押し出した後なら元の位置ではなく今の位置へ)
    if (!aDead && kind === "melee" && !plague && st.winner === null && cheb(a.x, a.y, d.x, d.y) <= 2 && !unitAt(st, d.x, d.y)) {
      const from: [number, number] = [a.x, a.y];
      a.x = d.x;
      a.y = d.y;
      ev?.push({ e: "move", uid: a.uid, path: [from, [a.x, a.y]] });
      promoteIfNeeded(a, promo, ev);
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
    ev?.push({ e: "move", uid: u.uid, path: opt.path, jump: opt.jump, fly: has(u, "fly") || has(u, "skirmish"), tele: opt.tele });
    promoteIfNeeded(u, act.promo, ev);
  } else {
    const a = byUid(st, act.uid)!;
    const d = unitAt(st, act.x, act.y)!;
    resolveAttack(st, a, d, act.kind, act.promo, ev);
  }
  if (st.winner === null) {
    // 減速は、かかった側の手番の終わりまで
    for (const u of st.units) if (u.s === s && u.slow) u.slow = false;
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
  if (a.k === "move" && b.k === "move") return a.uid === b.uid && (a.promo ?? "") === (b.promo ?? "");
  if (a.k === "attack" && b.k === "attack") return a.uid === b.uid && a.kind === b.kind && (a.promo ?? "") === (b.promo ?? "");
  return false;
}
