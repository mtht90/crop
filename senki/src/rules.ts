// 盤上戦記: ゲームルール(描画から独立した純粋ロジック。CPU 思考でも共用)
//
// 縦列の攻城戦。盤は 5 列 × 6 行で、1 列が 1 本の戦線。side 0 は手前(y=0 側)、side 1 は奥(y=5 側)。
// 手番では手札から 1 枚を自陣の一番手前の段(好きな列)に出す(出さなくてもよい)。
// そのあと自分の駒が前から順に自動で動く: 届く敵がいれば攻撃、いなければ前進。
// 敵陣の端を越えた駒は城に攻撃力ぶんのダメージを与えて手札に戻る。倒れた駒は 2 手番後に手札に戻る。
// 敵の城の体力を 0 にしたら勝ち。カードの技(skills.ts)は出陣時・倒れた時・撃破時・毎ターンに起きる。
// 兵種のデータは src/cards.json(scripts/build_cards.py が Wesnoth から生成)。
import data from "./cards.json" with { type: "json" };
import { skillsOf, tokenOf, type Skill } from "./skills.ts";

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
  leadership: ["統率", "隣の味方の攻撃 +1"],
  skirmish: ["身軽", "2 マスずつ前進する"],
  fly: ["飛行", "前の駒を飛び越えて 2 マスずつ進む"],
  steadfast: ["不屈", "受けるダメージ -1"],
  cures: ["治療", "毎ターン、隣の味方の毒を治す"],
  heal1: ["癒し", "毎ターン、隣の味方の体力 +1"],
  heal2: ["大いなる癒し", "毎ターン、隣の味方の体力 +2"],
  regen1: ["自然治癒", "毎ターン、自分の体力 +1、毒を治す"],
  regen2: ["再生", "毎ターン、自分の体力 +2、毒を治す"],
  conceal: ["隠密", "隣にいない敵の射撃・魔法の的にならない"],
  feed: ["捕食", "敵を倒すと体力の上限と体力 +1"],
  guard: ["守護", "隣の味方が受けるダメージ -1"],
  teleport: ["転移", "自陣の手前 3 段のどこにでも出せる"],
  firststrike: ["先制", "近接で攻撃されても先に反撃する"],
  charge: ["突撃", "近接攻撃のダメージ 2 倍。ただし受ける反撃も 2 倍"],
  drain: ["吸収", "与えたダメージの半分だけ体力を回復"],
  poison: ["毒", "毎ターン体力 -1(1 未満にはならない)。癒しや治療で治る"],
  slow: ["足止め", "当てた敵は次の手番に前進できない"],
  backstab: ["背討ち", "攻撃した敵の左右の列に味方がいると +2"],
  berserk: ["狂戦", "近接戦をどちらかが倒れるまで(最大 4 合)続ける"],
  plague: ["疫病", "倒した敵を歩く死体に変えて味方にする"],
  marksman: ["狙撃", "射程 +1。敵の耐性を無視する"],
  swarm: ["群れ", "体力が減るほど攻撃力が下がる"],
  knockback: ["強打", "当てた敵を 1 マス押し戻す。押せなければ +1"],
  cleave: ["薙ぎ払い", "左右の列の同じ段の敵にも当たる"],
  pierce: ["貫通", "正面の敵の後ろの敵にも当たる"],
  splash: ["爆炎", "当てた敵の周り(上下左右)の敵にも 1 ダメージ"],
};

export const DMG_NAME: Record<DmgType, string> = { blade: "斬", pierce: "突", impact: "打", fire: "火", cold: "冷", arcane: "秘" };
export const RARITY_NAME: Record<Rarity, string> = { C: "コモン", R: "レア", E: "エピック", L: "レジェンド" };

/** 城の体力。 */
export const CASTLE_HP = 15;
/** 何手番で打ち切るか(両者 20 手番ずつ)。打ち切りは城の体力の多い方の勝ち。 */
export const MAX_PLY = 40;
/** 倒れた駒が手札に戻るまでの手番数。城へ突入した駒は次の手番に戻る。 */
export const DEAD_WAIT = 3;
export const BREAK_WAIT = 1;

export interface Unit {
  uid: number;
  t: string;
  s: Side;
  x: number;
  y: number;
  hp: number;
  /** 体力の上限(捕食で増える)。 */
  mhp: number;
  /** 技で上がった攻撃力。 */
  atk: number;
  poison: boolean;
  /** 足止め: 次の手番は前進しない。 */
  slow?: boolean;
  /** 盾: 次に受けるダメージを 0 にする。 */
  shield?: boolean;
  /** 技で呼ばれた兵(倒れても手札に戻らない)。 */
  token?: boolean;
}

/** 部隊: 将 1 体 + カード。将も board と hand のカードもすべて手札になる(並びは使わない)。 */
export interface Army {
  name: string;
  leader: string;
  board: (string | null)[];
  leaderAt: number;
  hand: string[];
}

export interface Wait {
  t: string;
  n: number;
}

export interface State {
  units: Unit[];
  hands: [string[], string[]];
  /** 手札に戻るのを待っているカード。 */
  waits: [Wait[], Wait[]];
  castle: [number, number];
  names: [string, string];
  leaders: [string, string];
  turn: Side;
  ply: number;
  nextUid: number;
  winner: Side | -1 | null;
  kills: [number, number];
}

export type Action = { k: "deploy"; t: string; x: number; y: number } | { k: "pass" };

export type Effect = "pierce" | "cleave" | "splash" | "breath" | "backstab" | "crash";

export type GameEvent =
  | { e: "turn"; side: Side }
  | { e: "move"; uid: number; path: [number, number][]; fly?: boolean }
  | { e: "strike"; from: number; to: number; dmg: number; kind: AttackKind; magic: boolean; retaliate: boolean; hpAfter: number; drained?: number; effect?: Effect; secondary?: boolean; round?: number; blocked?: boolean }
  | { e: "push"; uid: number; by: number; from: [number, number]; to: [number, number] | null; dmg: number; hpAfter: number }
  | { e: "poisoned"; uid: number }
  | { e: "slowed"; uid: number }
  | { e: "die"; uid: number; by: Side; toHand: null }
  | { e: "plague"; uid: number; victim: number; x: number; y: number; side: Side }
  | { e: "deploy"; uid: number; t: string; side: Side; x: number; y: number; token?: boolean }
  | { e: "tick"; uid: number; dmg: number; hpAfter: number }
  | { e: "heal"; uid: number; by: number; amount: number; cured: boolean; hpAfter: number; self?: boolean }
  | { e: "skill"; uid: number; side: Side; t: string; name: string; trig: Skill["trig"]; fx: Skill["fx"]; x: number; y: number }
  | { e: "zap"; from: number; to: number; dmg: number; hpAfter: number; fx: Skill["fx"]; blocked?: boolean }
  | { e: "buff"; uid: number; by: number; atk: number }
  | { e: "shield"; uid: number }
  | { e: "castle"; uid: number; side: Side; dmg: number; hpAfter: number; skill?: boolean }
  | { e: "leave"; uid: number; side: Side }
  | { e: "mend"; side: Side; amount: number; hpAfter: number }
  | { e: "return"; side: Side; t: string }
  | { e: "win"; side: Side | -1 };

// ───────── 基本 ─────────
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const fwd = (s: Side) => (s === 0 ? 1 : -1);
/** 自分から見た段(0 = 自陣の一番手前)。 */
export const relRow = (s: Side, y: number) => (s === 0 ? y : ROWS - 1 - y);
export const homeRow = (s: Side) => (s === 0 ? 0 : ROWS - 1);
export const maxHp = (u: Unit) => u.mhp;
const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const other = (s: Side) => (1 - s) as Side;

export function unitAt(st: State, x: number, y: number): Unit | undefined {
  for (const u of st.units) if (u.x === x && u.y === y) return u;
  return undefined;
}
export const byUid = (st: State, uid: number) => st.units.find((u) => u.uid === uid);
export const has = (u: Unit | string, a: Ability) => DEFS[typeof u === "string" ? u : u.t].abilities.includes(a);
export const living = (t: string) => !["undead", "spirit"].includes(DEFS[t].group) && !["walking_corpse", "soulless", "skeletal_dragon"].includes(t);
export const spOf = (u: Unit, kind: AttackKind): Special[] => (kind === "melee" ? DEFS[u.t].melee?.sp : DEFS[u.t].ranged?.sp) ?? [];
export const hasSp = (u: Unit, kind: AttackKind, s: Special) => spOf(u, kind).includes(s);
export const mainAtk = (t: string) => Math.max(DEFS[t].melee?.dmg ?? 0, DEFS[t].ranged?.dmg ?? 0);

/** 前進の足(1 か 2)。 */
export function speedOf(t: string): number {
  const d = DEFS[t];
  if (d.abilities.includes("fly") || d.abilities.includes("skirmish")) return 2;
  const f = d.move.filter((m) => m.dx === 0 && m.dy > 0);
  return f.some((m) => m.n >= 2 || m.dy >= 2) ? 2 : 1;
}

/** 射程(遠隔攻撃のない兵は 0)。 */
export function rangeOf(t: string): number {
  const r = DEFS[t].ranged;
  if (!r) return 0;
  let n = 2;
  if (r.kind === "line") {
    const straight = r.dirs!.filter((d) => d.dx === 0 && d.dy > 0);
    n = Math.max(...(straight.length ? straight : r.dirs!).map((d) => d.n * Math.max(1, Math.abs(d.dy))));
  } else {
    const ys = r.cells!.filter(([dx, dy]) => dx === 0 && dy > 0).map(([, dy]) => dy);
    if (ys.length) n = Math.max(...ys);
  }
  n = Math.min(3, Math.max(2, n));
  if (r.magic || r.sp.includes("marksman")) n++;
  return Math.min(4, n);
}

/** カードの技(レア度に応じて 0〜2 個)。 */
export const skills = (t: string) => skillsOf(t);

/** 手札: 将と部隊のカードすべて。 */
export function armyHand(a: Army): string[] {
  return [a.leader, ...a.board.filter((t): t is string => !!t), ...a.hand];
}

export function newGame(armies: [Army, Army], first: Side = 0): State {
  return {
    units: [], hands: [armyHand(armies[0]), armyHand(armies[1])], waits: [[], []], castle: [CASTLE_HP, CASTLE_HP],
    names: [armies[0].name, armies[1].name], leaders: [armies[0].leader, armies[1].leader],
    turn: first, ply: 0, nextUid: 1, winner: null, kills: [0, 0],
  };
}

function addUnit(st: State, t: string, s: Side, x: number, y: number, token = false): Unit {
  const u: Unit = { uid: st.nextUid++, t, s, x, y, hp: DEFS[t].hp, mhp: DEFS[t].hp, atk: 0, poison: false };
  if (token) u.token = true;
  st.units.push(u);
  return u;
}

export function clone(st: State): State {
  return {
    units: st.units.map((u) => ({ ...u })),
    hands: [st.hands[0].slice(), st.hands[1].slice()],
    waits: [st.waits[0].map((w) => ({ ...w })), st.waits[1].map((w) => ({ ...w }))],
    castle: [st.castle[0], st.castle[1]],
    names: st.names,
    leaders: st.leaders,
    turn: st.turn,
    ply: st.ply,
    nextUid: st.nextUid,
    winner: st.winner,
    kills: [st.kills[0], st.kills[1]],
  };
}

// ───────── 攻撃の届く相手 ─────────
export function leadershipBonus(st: State, u: Unit): number {
  for (const o of st.units) if (o.s === u.s && o !== u && has(o, "leadership") && cheb(o.x, o.y, u.x, u.y) <= 1) return 1;
  return 0;
}

/** 正面のマスの敵(近接の相手)。 */
export function meleeTarget(st: State, u: Unit): Unit | undefined {
  if (!DEFS[u.t].melee) return undefined;
  const t = unitAt(st, u.x, u.y + fwd(u.s));
  return t && t.s !== u.s ? t : undefined;
}

/** 射程内でこの列の一番近い敵(味方は越えて撃てる。隠密の敵は隣でないと狙えない)。 */
export function rangedTarget(st: State, u: Unit): Unit | undefined {
  const n = rangeOf(u.t);
  for (let i = 1; i <= n; i++) {
    const t = unitAt(st, u.x, u.y + fwd(u.s) * i);
    if (!t || t.s === u.s) continue;
    if (i > 1 && has(t, "conceal")) continue;
    return t;
  }
  return undefined;
}

/** 今この駒が攻撃するなら、相手と攻撃の種類。 */
export function attackOf(st: State, u: Unit): { target: Unit; kind: AttackKind } | null {
  const m = meleeTarget(st, u);
  if (m) return { target: m, kind: "melee" };
  const r = DEFS[u.t].ranged ? rangedTarget(st, u) : undefined;
  if (r) return { target: r, kind: "ranged" };
  return null;
}

/** 攻撃の届くマス(表示用): 近接は正面、遠隔は射程内の列。 */
export function threatCells(_st: State, u: Unit): [number, number][] {
  const out: [number, number][] = [];
  const n = Math.max(DEFS[u.t].melee ? 1 : 0, rangeOf(u.t));
  for (let i = 1; i <= n; i++) {
    const y = u.y + fwd(u.s) * i;
    if (inside(u.x, y)) out.push([u.x, y]);
  }
  return out;
}

/** 出陣できるマス: 自陣の一番手前の段の空いた列(転移持ちは手前 3 段のどこでも)。 */
export function deployCells(st: State, s: Side, t?: string): [number, number][] {
  const out: [number, number][] = [];
  const deep = t && has(t, "teleport") ? 2 : 0;
  for (let y = 0; y < ROWS; y++) {
    if (relRow(s, y) > deep) continue;
    for (let x = 0; x < COLS; x++) if (!unitAt(st, x, y)) out.push([x, y]);
  }
  return out;
}

// ───────── ダメージ ─────────

function backstabbed(st: State, a: Unit, d: Unit): boolean {
  for (const dx of [-1, 1]) {
    const o = unitAt(st, d.x + dx, d.y);
    if (o && o.s === a.s) return true;
  }
  return false;
}

/** a が d を kind で攻撃したときの 1 回分のダメージ(突撃の 2 倍は含まない)。 */
export function damage(st: State, a: Unit, d: Unit, kind: AttackKind, offense = true): number {
  const spec = kind === "melee" ? DEFS[a.t].melee : DEFS[a.t].ranged;
  if (!spec) return 0;
  let dmg = spec.dmg + a.atk + leadershipBonus(st, a);
  if (offense && spec.sp.includes("backstab") && backstabbed(st, a, d)) dmg += 2;
  if (spec.sp.includes("swarm")) dmg = Math.ceil((dmg * a.hp) / a.mhp);
  let mod = DEFS[d.t].res[spec.type] ?? 0;
  if (spec.sp.includes("marksman") && mod < 0) mod = 0;
  dmg += mod;
  if (has(d, "steadfast")) dmg -= 1;
  for (const o of st.units)
    if (o.s === d.s && o !== d && has(o, "guard") && cheb(o.x, o.y, d.x, d.y) <= 1) {
      dmg -= 1;
      break;
    }
  return Math.max(1, dmg);
}

/** 城に突入したときのダメージ。 */
export const siegeDamage = (st: State, u: Unit) => Math.max(2, mainAtk(u.t) + 1 + u.atk + leadershipBonus(st, u));

/** 攻撃の見込み(情報表示用)。 */
export function forecast(st: State, a: Unit, d: Unit, kind: AttackKind) {
  const charge = kind === "melee" && hasSp(a, "melee", "charge") ? 2 : 1;
  const dealt = damage(st, a, d, kind) * charge;
  const ret = kind === "melee" && DEFS[d.t].melee ? damage(st, d, a, "melee", false) * charge : 0;
  return { dealt, ret, kills: dealt >= d.hp };
}

// ───────── 手の生成 ─────────
export function legalActions(st: State): Action[] {
  if (st.winner !== null) return [];
  const s = st.turn;
  const out: Action[] = [{ k: "pass" }];
  for (const t of new Set(st.hands[s])) for (const [x, y] of deployCells(st, s, t)) out.push({ k: "deploy", t, x, y });
  return out;
}

export function sameAction(a: Action, b: Action): boolean {
  if (a.k === "pass" || b.k === "pass") return a.k === b.k;
  return a.t === b.t && a.x === b.x && a.y === b.y;
}

// ───────── 解決 ─────────
type Ev = GameEvent[] | null;

function setWinner(st: State, w: Side | -1, ev: Ev) {
  if (st.winner !== null) return;
  st.winner = w;
  ev?.push({ e: "win", side: w });
}

function hitCastle(st: State, u: Unit, side: Side, dmg: number, ev: Ev, skill = false) {
  st.castle[side] = Math.max(0, st.castle[side] - dmg);
  ev?.push({ e: "castle", uid: u.uid, side, dmg, hpAfter: st.castle[side], skill });
  if (st.castle[side] <= 0) setWinner(st, other(side), ev);
}

function kill(st: State, dead: Unit, by: Side, ev: Ev, killer?: Unit, plagueBy?: Unit) {
  if (!st.units.includes(dead)) return;
  st.units = st.units.filter((u) => u !== dead);
  st.kills[by]++;
  ev?.push({ e: "die", uid: dead.uid, by, toHand: null });
  if (!dead.token) st.waits[dead.s].push({ t: DEFS[dead.t].base ?? dead.t, n: DEAD_WAIT });
  if (plagueBy && living(dead.t) && !unitAt(st, dead.x, dead.y)) {
    const z = addUnit(st, "walking_corpse", plagueBy.s, dead.x, dead.y, true);
    ev?.push({ e: "plague", uid: z.uid, victim: dead.uid, x: dead.x, y: dead.y, side: plagueBy.s });
  }
  for (const k of skills(dead.t)) if (k.trig === "death" && st.winner === null) runSkill(st, dead, k, ev, killer);
}

/** 技のダメージ(盾で防げる。耐性・不屈は効かない)。 */
function zap(st: State, src: Unit, d: Unit, dmg: number, fx: Skill["fx"], ev: Ev) {
  if (!st.units.includes(d)) return;
  if (d.shield) {
    d.shield = false;
    ev?.push({ e: "zap", from: src.uid, to: d.uid, dmg: 0, hpAfter: d.hp, fx, blocked: true });
    return;
  }
  d.hp -= dmg;
  ev?.push({ e: "zap", from: src.uid, to: d.uid, dmg, hpAfter: Math.max(0, d.hp), fx });
  if (d.hp <= 0) kill(st, d, src.s, ev, st.units.includes(src) ? src : undefined);
}

/** u から見てこの列の前方で一番近い敵。 */
function nearestEnemyAhead(st: State, s: Side, x: number, y: number): Unit | undefined {
  for (let i = 0; i < ROWS; i++) {
    const t = unitAt(st, x, y + fwd(s) * i);
    if (t && t.s !== s) return t;
  }
  return undefined;
}

function runSkill(st: State, u: Unit, k: Skill, ev: Ev, killer?: Unit) {
  ev?.push({ e: "skill", uid: u.uid, side: u.s, t: u.t, name: k.name, trig: k.trig, fx: k.fx, x: u.x, y: u.y });
  const allies = () => st.units.filter((o) => o.s === u.s && o !== u && cheb(o.x, o.y, u.x, u.y) <= 1);
  switch (k.fx) {
    case "volley": {
      const t = nearestEnemyAhead(st, u.s, u.x, u.y);
      if (t) zap(st, u, t, k.v, k.fx, ev);
      break;
    }
    case "quake":
      for (const dx of [-1, 1]) {
        const t = inside(u.x + dx, u.y) ? nearestEnemyAhead(st, u.s, u.x + dx, homeRow(u.s)) : undefined;
        if (t) zap(st, u, t, k.v, k.fx, ev);
      }
      break;
    case "rally":
    case "inspire":
      for (const o of allies()) {
        o.atk += k.v;
        ev?.push({ e: "buff", uid: o.uid, by: u.uid, atk: k.v });
      }
      break;
    case "grow":
      if (st.units.includes(u)) {
        u.atk += k.v;
        ev?.push({ e: "buff", uid: u.uid, by: u.uid, atk: k.v });
      }
      break;
    case "bless":
      for (const o of st.units) {
        if (o.s !== u.s) continue;
        const amount = Math.min(k.v, o.mhp - o.hp);
        if (amount > 0) {
          o.hp += amount;
          ev?.push({ e: "heal", uid: o.uid, by: u.uid, amount, cured: false, hpAfter: o.hp });
        }
      }
      break;
    case "mend": {
      const amount = Math.min(k.v, CASTLE_HP - st.castle[u.s]);
      if (amount > 0) {
        st.castle[u.s] += amount;
        ev?.push({ e: "mend", side: u.s, amount, hpAfter: st.castle[u.s] });
      }
      break;
    }
    case "summon": {
      let n = k.v;
      const y = homeRow(u.s);
      for (const dx of [-1, 1, -2, 2]) {
        if (n <= 0) break;
        const x = u.x + dx;
        if (!inside(x, y) || unitAt(st, x, y)) continue;
        const tk = tokenOf(DEFS[u.t].faction);
        const z = addUnit(st, tk, u.s, x, y, true);
        ev?.push({ e: "deploy", uid: z.uid, t: tk, side: u.s, x, y, token: true });
        n--;
      }
      break;
    }
    case "gust": {
      // 遠い敵から押し戻す(手前の敵が詰まらないように)
      const foes = st.units.filter((o) => o.s !== u.s && o.x === u.x).sort((a, b) => relRow(u.s, b.y) - relRow(u.s, a.y));
      for (const o of foes) {
        if (!st.units.includes(o)) continue;
        const ny = o.y + fwd(u.s);
        if (inside(o.x, ny) && !unitAt(st, o.x, ny)) {
          const from: [number, number] = [o.x, o.y];
          o.y = ny;
          ev?.push({ e: "push", uid: o.uid, by: u.uid, from, to: [o.x, o.y], dmg: 0, hpAfter: o.hp });
        }
        zap(st, u, o, k.v, k.fx, ev);
      }
      break;
    }
    case "shield":
      for (const o of [u, ...allies()]) {
        if (!st.units.includes(o) || o.shield) continue;
        o.shield = true;
        ev?.push({ e: "shield", uid: o.uid });
      }
      break;
    case "haste":
      if (st.units.includes(u)) advance(st, u, k.v, ev);
      break;
    case "curse":
      if (killer && st.units.includes(killer)) zap(st, u, killer, k.v, k.fx, ev);
      break;
    case "blast":
      for (const o of st.units.filter((o) => o.s !== u.s && cheb(o.x, o.y, u.x, u.y) <= 1)) zap(st, u, o, k.v, k.fx, ev);
      break;
    case "surge":
      if (st.units.includes(u)) unitTurn(st, u, ev, true);
      break;
    case "siege":
      hitCastle(st, u, other(u.s), k.v, ev, true);
      break;
  }
}

/** 1 回の打撃。戻り値は対象が倒れたか。 */
function hit(st: State, a: Unit, d: Unit, kind: AttackKind, mult: number, offense: boolean, ev: Ev, extra: { effect?: Effect; secondary?: boolean; round?: number; retaliate?: boolean } = {}): boolean {
  const magic = kind === "ranged" && !!DEFS[a.t].ranged?.magic;
  if (d.shield) {
    d.shield = false;
    ev?.push({ e: "strike", from: a.uid, to: d.uid, dmg: 0, kind, magic, retaliate: !!extra.retaliate, hpAfter: d.hp, blocked: true, secondary: extra.secondary, round: extra.round });
    return false;
  }
  const dmg = damage(st, a, d, kind, offense) * mult;
  d.hp -= dmg;
  let drained = 0;
  const sp = spOf(a, kind);
  if (sp.includes("drain") && living(d.t) && !extra.secondary) {
    const before = a.hp;
    a.hp = Math.min(a.mhp, a.hp + Math.ceil(Math.min(dmg, dmg + Math.min(0, d.hp)) / 2));
    drained = a.hp - before;
  }
  const effect = extra.effect ?? (offense && sp.includes("backstab") && backstabbed(st, a, d) ? "backstab" : undefined);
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

/** 押し戻し。押せなければ 1 ダメージ。戻り値は倒れたか。 */
function knock(st: State, a: Unit, d: Unit, ev: Ev): boolean {
  const ny = d.y + fwd(a.s);
  const from: [number, number] = [d.x, d.y];
  if (inside(d.x, ny) && !unitAt(st, d.x, ny)) {
    d.y = ny;
    ev?.push({ e: "push", uid: d.uid, by: a.uid, from, to: [d.x, ny], dmg: 0, hpAfter: d.hp });
    return false;
  }
  d.hp -= 1;
  ev?.push({ e: "push", uid: d.uid, by: a.uid, from, to: null, dmg: 1, hpAfter: Math.max(0, d.hp) });
  return d.hp <= 0;
}

/** 巻き込まれる相手(貫通・薙ぎ払い・炎の息)。 */
function sweepTargets(st: State, a: Unit, d: Unit, kind: AttackKind): { u: Unit; effect: Effect }[] {
  const sp = spOf(a, kind);
  const out: { u: Unit; effect: Effect }[] = [];
  const enemy = (x: number, y: number) => {
    const t = unitAt(st, x, y);
    return t && t.s !== a.s && t !== d ? t : undefined;
  };
  if (kind === "melee" && sp.includes("pierce")) {
    const t = enemy(d.x, d.y + fwd(a.s));
    if (t) out.push({ u: t, effect: "pierce" });
  }
  if (kind === "melee" && sp.includes("cleave"))
    for (const dx of [-1, 1]) {
      const t = enemy(d.x + dx, d.y);
      if (t) out.push({ u: t, effect: "cleave" });
    }
  if (kind === "ranged" && DEFS[a.t].ranged?.breath) {
    const n = rangeOf(a.t);
    for (let i = 1; i <= n; i++) {
      const t = enemy(a.x, a.y + fwd(a.s) * i);
      if (t) out.push({ u: t, effect: "breath" });
    }
  }
  return out;
}

function resolveAttack(st: State, a: Unit, d: Unit, kind: AttackKind, ev: Ev) {
  const sp = spOf(a, kind);
  const canRet = kind === "melee" && !!DEFS[d.t].melee;
  const charge = kind === "melee" && sp.includes("charge") ? 2 : 1;
  const firstD = canRet && hasSp(d, "melee", "firststrike") && !sp.includes("firststrike");
  const berserk = kind === "melee" && (sp.includes("berserk") || (canRet && hasSp(d, "melee", "berserk")));
  const rounds = berserk ? 4 : 1;
  let aDead = false, dDead = false;
  const sweep = sweepTargets(st, a, d, kind);
  for (let r = 0; r < rounds && !aDead && !dDead; r++) {
    const round = berserk ? r + 1 : undefined;
    const ret = () => {
      if (!aDead && !dDead && canRet) aDead = hit(st, d, a, kind, charge, false, ev, { round, retaliate: true });
    };
    if (firstD) ret();
    if (!aDead) {
      dDead = hit(st, a, d, kind, charge, true, ev, { round });
      if (r === 0) {
        for (const s of sweep) {
          if (!st.units.includes(s.u)) continue;
          if (hit(st, a, s.u, kind, charge, true, ev, { effect: s.effect, secondary: true })) kill(st, s.u, a.s, ev, a);
          if (st.winner !== null) return;
        }
        if (kind === "ranged" && sp.includes("splash"))
          for (const [cx, cy] of [[d.x + 1, d.y], [d.x - 1, d.y], [d.x, d.y + 1], [d.x, d.y - 1]]) {
            const t = unitAt(st, cx, cy);
            if (!t || t.s === a.s || t === d) continue;
            t.hp -= 1;
            ev?.push({ e: "strike", from: a.uid, to: t.uid, dmg: 1, kind, magic: true, retaliate: false, hpAfter: Math.max(0, t.hp), effect: "splash", secondary: true });
            if (t.hp <= 0) kill(st, t, a.s, ev, a);
            if (st.winner !== null) return;
          }
        if (!dDead && sp.includes("knockback")) dDead = knock(st, a, d, ev);
      }
    }
    if (!firstD) ret();
  }
  if (aDead) kill(st, a, d.s, ev, d);
  if (st.winner !== null) return;
  if (dDead) {
    const plague = sp.includes("plague") && !aDead && living(d.t);
    kill(st, d, a.s, ev, aDead ? undefined : a, plague ? a : undefined);
    if (!aDead && st.winner === null) {
      if (has(a, "feed")) {
        a.mhp += 1;
        a.hp += 1;
        ev?.push({ e: "heal", uid: a.uid, by: a.uid, amount: 1, cured: false, hpAfter: a.hp, self: true });
      }
      for (const k of skills(a.t)) if (k.trig === "kill" && st.units.includes(a) && st.winner === null) runSkill(st, a, k, ev);
    }
  }
}

/** n マス前進する(飛行は 1 体を飛び越えられる)。敵陣の端を越えたら城へ突入。途中で敵が届けば止まる。戻り値は盤に残っているか。 */
function advance(st: State, u: Unit, n: number, ev: Ev): boolean {
  const f = fwd(u.s);
  const path: [number, number][] = [[u.x, u.y]];
  const fly = has(u, "fly");
  let steps = n;
  while (steps > 0) {
    if (attackOf(st, u)) break;
    let ny = u.y + f;
    if (inside(u.x, ny) && unitAt(st, u.x, ny)) {
      // 飛行: 前の駒を飛び越える
      if (!fly || steps < 2) break;
      ny += f;
      if (inside(u.x, ny) && unitAt(st, u.x, ny)) break;
      steps--;
    }
    if (!inside(u.x, ny)) {
      // 敵陣の端を越えた: 城へ突入して手札へ戻る
      if (path.length > 1) ev?.push({ e: "move", uid: u.uid, path, fly });
      hitCastle(st, u, other(u.s), siegeDamage(st, u), ev);
      st.units = st.units.filter((o) => o !== u);
      ev?.push({ e: "leave", uid: u.uid, side: u.s });
      if (!u.token) st.waits[u.s].push({ t: DEFS[u.t].base ?? u.t, n: BREAK_WAIT });
      return false;
    }
    u.y = ny;
    path.push([u.x, u.y]);
    steps--;
  }
  if (path.length > 1) ev?.push({ e: "move", uid: u.uid, path, fly });
  return true;
}

/** 駒 1 体の行動: 届く敵がいれば攻撃、いなければ前進して、届けば攻撃。 */
function unitTurn(st: State, u: Unit, ev: Ev, again = false) {
  let a = attackOf(st, u);
  if (!a) {
    if (u.slow && !again) {
      u.slow = false;
      return;
    }
    if (!advance(st, u, speedOf(u.t), ev) || st.winner !== null) return;
    a = attackOf(st, u);
  }
  u.slow = false;
  if (a) resolveAttack(st, u, a.target, a.kind, ev);
}

function startTurn(st: State, ev: Ev) {
  const s = st.turn;
  ev?.push({ e: "turn", side: s });
  // 手札に戻るカード
  const keep: Wait[] = [];
  for (const w of st.waits[s]) {
    if (--w.n <= 0) {
      st.hands[s].push(w.t);
      ev?.push({ e: "return", side: s, t: w.t });
    } else keep.push(w);
  }
  st.waits[s] = keep;
  const mine = st.units.filter((u) => u.s === s);
  for (const u of mine) {
    const regen = has(u, "regen2") ? 2 : has(u, "regen1") ? 1 : 0;
    if (regen) {
      const amount = Math.min(regen, u.mhp - u.hp);
      const cured = u.poison;
      if (amount > 0 || cured) {
        u.hp += amount;
        u.poison = false;
        ev?.push({ e: "heal", uid: u.uid, by: u.uid, amount, cured, hpAfter: u.hp, self: true });
      }
      continue;
    }
    let heal = 0, healer: Unit | null = null, curer: Unit | null = null;
    for (const h of mine) {
      if (h === u || cheb(h.x, h.y, u.x, u.y) > 1) continue;
      const v = has(h, "heal2") ? 2 : has(h, "heal1") ? 1 : 0;
      if (v > heal) {
        heal = v;
        healer = h;
      }
      if (has(h, "cures")) curer = h;
    }
    if (healer || curer) {
      const amount = u.poison && !curer ? 0 : Math.min(heal, u.mhp - u.hp);
      const cured = u.poison && !!curer;
      if (amount > 0 || cured) {
        u.hp += amount;
        if (cured) u.poison = false;
        ev?.push({ e: "heal", uid: u.uid, by: (healer ?? curer)!.uid, amount, cured, hpAfter: u.hp });
      }
      if (heal > 0) continue;
    }
    if (u.poison && u.hp > 1) {
      u.hp -= 1;
      ev?.push({ e: "tick", uid: u.uid, dmg: 1, hpAfter: u.hp });
    }
  }
  for (const u of mine)
    for (const k of skills(u.t)) if (k.trig === "turn" && st.units.includes(u) && st.winner === null) runSkill(st, u, k, ev);
}

/** 自分の駒が前にいるものから順に行動する。 */
function march(st: State, s: Side, ev: Ev) {
  const order = st.units.filter((u) => u.s === s).sort((a, b) => relRow(s, b.y) - relRow(s, a.y) || a.x - b.x).map((u) => u.uid);
  for (const uid of order) {
    if (st.winner !== null) return;
    const u = byUid(st, uid);
    if (u) unitTurn(st, u, ev);
  }
}

/** 手を適用する(出陣 → 進軍 → 相手の手番の始まり)。ev を渡すと演出用のイベントを記録する。 */
export function apply(st0: State, act: Action, ev: Ev = null): State {
  const st = clone(st0);
  const s = st.turn;
  if (act.k === "deploy") {
    const i = st.hands[s].indexOf(act.t);
    if (i < 0) throw new Error("手札にない");
    if (unitAt(st, act.x, act.y)) throw new Error("マスが埋まっている");
    st.hands[s].splice(i, 1);
    const u = addUnit(st, act.t, s, act.x, act.y);
    ev?.push({ e: "deploy", uid: u.uid, t: act.t, side: s, x: act.x, y: act.y });
    for (const k of skills(u.t)) if (k.trig === "deploy" && st.winner === null) runSkill(st, u, k, ev);
  }
  if (st.winner === null) march(st, s, ev);
  if (st.winner === null) {
    st.ply++;
    st.turn = other(s);
    if (st.ply >= MAX_PLY) setWinner(st, st.castle[0] === st.castle[1] ? -1 : st.castle[0] > st.castle[1] ? 0 : 1, ev);
    else startTurn(st, ev);
  }
  return st;
}
