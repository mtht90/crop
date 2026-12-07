// 盤上戦記: リアルタイムの攻守一体タワーディフェンス(描画から独立した純粋ロジック。CPU 同士の試験でも使う)。
//
// 2 つの城を 1 本のうねる道が結ぶ。side 0 は手前(z+)、side 1 は奥(z-)。
// 兵糧は時間でたまり、手札のカードを
//   ・道に置けば「兵」: 道を敵の城へ進み、届く敵を攻撃する。城に着けば城を攻める。
//   ・道ばたの陣地に置けば「塔」: その場で動かず、近くを通る敵を攻撃する。
// 同じカードでも置き方で役目が変わる(射撃の兵は塔向き、騎兵は兵向き)。
// 昼と夜は 15 秒ずつ移り変わり、秩序の兵は昼に、混沌の兵は夜に強い。
// 将は城門を守り、倒れても少しすると戻ってくる。敵の城の体力を 0 にすれば勝ち。
import { DEFS, mainAtk, rangeOf, speedOf, type Army, type DmgType, type Side, type Special } from "./rules.ts";
import { skillsOf, tokenOf, type Skill } from "./skills.ts";

// ───────── 定数 ─────────
export const MATCH_TIME = 180;
/** 最後の 60 秒は兵糧が 2 倍の速さでたまる。 */
export const RUSH_TIME = 60;
export const CASTLE_HP = 800;
export const MANA_MAX = 10;
export const MANA_START = 5;
export const MANA_RATE = 1 / 2.0;
export const HAND_SIZE = 4;
export const PHASE_LEN = 15;
const LEADER_RESPAWN = 20;
/** 塔は時間とともに崩れていく(この秒数で体力が尽きる)。 */
export const TOWER_LIFE = 35;
const TURN_SKILL = 10;
const DT = 1 / 30;

export type Align = "lawful" | "chaotic" | "neutral" | "liminal";
export const TOD = [
  { id: "dawn", name: "夜明け", lawful: 0, img: "schedule-dawn" },
  { id: "morning", name: "朝", lawful: 25, img: "schedule-morning" },
  { id: "afternoon", name: "昼", lawful: 25, img: "schedule-afternoon" },
  { id: "dusk", name: "夕暮れ", lawful: 0, img: "schedule-dusk" },
  { id: "firstwatch", name: "宵", lawful: -25, img: "schedule-firstwatch" },
  { id: "secondwatch", name: "深夜", lawful: -25, img: "schedule-secondwatch" },
] as const;
export const ALIGN_NAME: Record<Align, string> = { lawful: "秩序", chaotic: "混沌", neutral: "中立", liminal: "境界" };

// ───────── 道と陣地 ─────────
/** 道の形を決める点(手前の城門 → 奥の城門)。原点で点対称なので、奥の陣地は手前の陣地を 180 度回したもの。 */
export const PATH_CTRL: [number, number][] = [
  [0, 6.6], [0, 5.4], [-2.4, 3.8], [-2.2, 1.4], [2.2, -1.4], [2.4, -3.8], [0, -5.4], [0, -6.6],
];
/** 制御点を滑らかな曲線(Catmull-Rom)でつないだ折れ線。兵はこの上を歩く。 */
export const PATH: [number, number][] = (() => {
  const P = PATH_CTRL, out: [number, number][] = [];
  const N = 10;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let j = 0; j < N; j++) {
      const t = j / N, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
})();
const SEG = PATH.slice(1).map((p, i) => Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1]));
export const PATH_LEN = SEG.reduce((a, b) => a + b, 0);
/** 城門の外側(城そのもの)の位置。 */
export const CASTLE_POS: [[number, number], [number, number]] = [[0, 7.4], [0, -7.4]];

export function pathPoint(d: number): { x: number; z: number; dx: number; dz: number } {
  d = Math.max(0, Math.min(PATH_LEN, d));
  for (let i = 0; i < SEG.length; i++) {
    if (d <= SEG[i] || i === SEG.length - 1) {
      const k = SEG[i] ? Math.min(1, d / SEG[i]) : 0;
      const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1];
      return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, dx: (bx - ax) / SEG[i], dz: (bz - az) / SEG[i] };
    }
    d -= SEG[i];
  }
  return { x: 0, z: 0, dx: 0, dz: -1 };
}

/** 点から道までの距離と、一番近い道の位置 d。 */
export function nearestOnPath(x: number, z: number): { dist: number; d: number } {
  let best = { dist: Infinity, d: 0 }, acc = 0;
  for (let i = 0; i < SEG.length; i++) {
    const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1];
    const vx = bx - ax, vz = bz - az;
    const k = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (SEG[i] * SEG[i])));
    const px = ax + vx * k, pz = az + vz * k;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < best.dist) best = { dist, d: acc + SEG[i] * k };
    acc += SEG[i];
  }
  return best;
}

/** 陣地(塔を置ける場所)。PLOTS[side] は 5 か所。道から 1.0〜1.3 離れ、道に沿って散らばり、互いに 1.6 以上離れた点を選ぶ。 */
export const PLOTS: [[number, number][], [number, number][]] = (() => {
  const cands: { x: number; z: number; d: number; side: number }[] = [];
  for (let x = -3.6; x <= 3.6; x += 0.1)
    for (let z = 0.4; z <= 6.4; z += 0.1) {
      const n = nearestOnPath(x, z);
      if (n.dist < 1.0 || n.dist > 1.3) continue;
      const p = pathPoint(n.d);
      cands.push({ x, z, d: n.d, side: Math.sign(p.dx * (z - p.z) - p.dz * (x - p.x)) });
    }
  const mine: [number, number][] = [];
  [0.07, 0.17, 0.27, 0.37, 0.46].forEach((f, i) => {
    const want = PATH_LEN * f;
    const ok = cands.filter((c) => mine.every(([x, z]) => Math.hypot(x - c.x, z - c.z) >= 1.6));
    ok.sort((a, b) => Math.abs(a.d - want) + (a.side === (i % 2 ? 1 : -1) ? 0 : 0.6) - (Math.abs(b.d - want) + (b.side === (i % 2 ? 1 : -1) ? 0 : 0.6)));
    if (ok[0]) mine.push([+ok[0].x.toFixed(2), +ok[0].z.toFixed(2)]);
  });
  return [mine, mine.map(([x, z]) => [-x, -z] as [number, number])];
})();
/** 将が立つ城門の前。 */
export const LEADER_POS: [[number, number], [number, number]] = [[0, 6.3], [0, -6.3]];

// ───────── カードの数値 ─────────
const ALIGNS = new Set(["lawful", "chaotic", "neutral", "liminal"]);
export const alignOf = (t: string): Align => {
  const a = (DEFS[t] as unknown as { align?: string }).align ?? "neutral";
  return (ALIGNS.has(a) ? a : "neutral") as Align;
};
/** 兵糧のコスト(2〜8)。 */
export const manaCost = (t: string) => Math.max(2, Math.min(8, Math.round(DEFS[t].cost / 2) + 1));

export type Kind = "troop" | "tower" | "leader";
const HP_K: Record<Kind, number> = { troop: 12, tower: 13, leader: 18 };
export const hpOf = (t: string, kind: Kind) => DEFS[t].hp * HP_K[kind];
export function meleeReach(kind: Kind) {
  return kind === "troop" ? 1.0 : 1.35;
}
export function rangedReach(t: string, kind: Kind) {
  const r = DEFS[t].ranged;
  if (!r) return 0;
  let n = 1.7 + 0.35 * (rangeOf(t) - 2);
  if (r.sp.includes("marksman")) n += 0.4;
  if (kind !== "troop") n += 0.5;
  return n;
}
export function speedOfT(t: string) {
  const d = DEFS[t];
  if (d.group === "horse") return 0.95;
  if (d.abilities.includes("fly")) return 0.85;
  return speedOf(t) >= 2 ? 0.8 : 0.55;
}
/** 1 回の攻撃の基本ダメージ。 */
export const hitOf = (t: string, kind: "melee" | "ranged") => ((kind === "melee" ? DEFS[t].melee?.dmg : DEFS[t].ranged?.dmg) ?? 0) * 4;

/** 時間帯による攻撃の倍率(%)。 */
export function todBonus(align: Align, tod: number): number {
  const l = TOD[tod].lawful;
  if (align === "lawful") return l;
  if (align === "chaotic") return -l;
  if (align === "liminal") return l === 0 ? 25 : 0;
  return 0;
}

// ───────── 状態 ─────────
export interface Ent {
  id: number;
  t: string;
  s: Side;
  kind: Kind;
  x: number;
  z: number;
  /** 兵: 道の上の位置(0 = 手前の城門)。 */
  d: number;
  /** 兵: 道の中心からの横のずれ(見た目の重なりよけ)。 */
  lane: number;
  hp: number;
  mhp: number;
  cd: number;
  /** 技で上がった攻撃(足し算)。 */
  atk: number;
  buff: number;
  buffUntil: number;
  slowUntil: number;
  hasteUntil: number;
  poison: boolean;
  shield: boolean;
  charged: boolean;
  xp: number;
  plot: number;
  turnCd: number;
  /** 攻撃中の相手(描画で向きを合わせる)。-1 は城。 */
  target: number | null;
  /** 将が倒れて戻るまでの秒数。 */
  down: number;
  token?: boolean;
}

interface Missile {
  from: number;
  to: number;
  s: Side;
  dmg: number;
  sp: Special[];
  type: DmgType;
  left: number;
  kind: "melee" | "ranged";
  castle?: Side;
}

export type TdEvent =
  | { e: "spawn"; id: number }
  | { e: "attack"; id: number; to: number; kind: "melee" | "ranged"; flight: number; castle?: Side }
  | { e: "hit"; id: number; by: number; dmg: number; kind: "melee" | "ranged"; type: DmgType; fx?: string; blocked?: boolean }
  | { e: "die"; id: number }
  | { e: "castle"; s: Side; dmg: number; by: number }
  | { e: "skill"; id: number; s: Side; t: string; name: string; trig: Skill["trig"]; fx: Skill["fx"] }
  | { e: "zap"; from: number; to: number; dmg: number; fx: Skill["fx"] }
  | { e: "heal"; id: number; amt: number }
  | { e: "push"; id: number }
  | { e: "status"; id: number; what: "poison" | "slow" | "shield" | "buff" }
  | { e: "promote"; id: number; from: string; t: string }
  | { e: "leader"; s: Side; up: boolean }
  | { e: "tod"; i: number }
  | { e: "mend"; s: Side; amt: number }
  | { e: "win"; s: Side | -1 };

export type Where = { kind: "troop"; d: number } | { kind: "tower"; plot: number };
export type Level = "easy" | "normal" | "hard";

/** 乱数(試験で同じ結果を再現できるように)。 */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)), (s ^= s >>> 16) >>> 0) / 4294967296;
}

export class Battle {
  t = 0;
  ents: Ent[] = [];
  castle: [number, number] = [CASTLE_HP, CASTLE_HP];
  mana: [number, number] = [MANA_START, MANA_START];
  hands: [string[], string[]] = [[], []];
  queue: [string[], string[]] = [[], []];
  leaders: [string, string];
  names: [string, string];
  winner: Side | -1 | null = null;
  events: TdEvent[] = [];
  kills: [number, number] = [0, 0];
  /** 敵の城に与えたダメージ。 */
  dealt: [number, number] = [0, 0];
  cpu: (Level | null)[] = [null, null];
  private missiles: Missile[] = [];
  private nid = 1;
  private acc = 0;
  private tod = 0;
  private ai: { next: number; push: number }[] = [{ next: 1, push: 0 }, { next: 1, push: 0 }];
  rnd: () => number;

  constructor(armies: [Army, Army], opts: { seed?: number; cpu?: (Level | null)[] } = {}) {
    this.rnd = rng(opts.seed ?? Math.floor(Math.random() * 1e9));
    if (opts.cpu) this.cpu = opts.cpu;
    this.leaders = [armies[0].leader, armies[1].leader];
    this.names = [armies[0].name, armies[1].name];
    for (const s of [0, 1] as Side[]) {
      const cards = [...armies[s].board.filter((x): x is string => !!x), ...armies[s].hand].filter((t) => DEFS[t]);
      // 山札をよく混ぜる
      for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(this.rnd() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      this.hands[s] = cards.slice(0, HAND_SIZE);
      this.queue[s] = cards.slice(HAND_SIZE);
      const [x, z] = LEADER_POS[s];
      this.add(this.leaders[s], s, "leader", x, z, 0);
    }
  }

  // ───────── 参照 ─────────
  get todIndex() {
    return this.tod;
  }
  get timeLeft() {
    return Math.max(0, MATCH_TIME - this.t);
  }
  get rush() {
    return this.timeLeft <= RUSH_TIME;
  }
  byId(id: number) {
    return this.ents.find((e) => e.id === id);
  }
  leaderOf(s: Side) {
    return this.ents.find((e) => e.s === s && e.kind === "leader")!;
  }
  plotFree(s: Side, i: number) {
    return !this.ents.some((e) => e.kind === "tower" && e.s === s && e.plot === i);
  }
  /** 兵を置ける道の範囲(自陣の半分。転移の兵は敵陣の手前まで)。 */
  troopRange(s: Side, t: string): [number, number] {
    const far = DEFS[t].abilities.includes("teleport") ? 0.8 : 0.5;
    const near = 0.04;
    return s === 0 ? [PATH_LEN * near, PATH_LEN * far] : [PATH_LEN * (1 - far), PATH_LEN * (1 - near)];
  }
  canDeploy(s: Side, t: string, w: Where): boolean {
    if (this.winner !== null || !this.hands[s].includes(t) || this.mana[s] < manaCost(t)) return false;
    if (w.kind === "tower") return w.plot >= 0 && w.plot < PLOTS[s].length && this.plotFree(s, w.plot);
    const [a, b] = this.troopRange(s, t);
    return w.d >= a - 0.01 && w.d <= b + 0.01;
  }
  /** 攻撃の倍率に効く時間帯のボーナス(%)。 */
  todFor(t: string) {
    return todBonus(alignOf(t), this.tod);
  }

  // ───────── 出陣 ─────────
  deploy(s: Side, t: string, w: Where): Ent | null {
    if (!this.canDeploy(s, t, w)) return null;
    this.mana[s] -= manaCost(t);
    const i = this.hands[s].indexOf(t);
    this.hands[s].splice(i, 1);
    this.queue[s].push(t);
    const nx = this.queue[s].shift();
    if (nx) this.hands[s].splice(i, 0, nx);
    let e: Ent;
    if (w.kind === "tower") {
      const [x, z] = PLOTS[s][w.plot];
      e = this.add(t, s, "tower", x, z, 0);
      e.plot = w.plot;
    } else {
      const p = pathPoint(w.d);
      e = this.add(t, s, "troop", p.x, p.z, w.d);
      this.placeTroop(e);
    }
    this.trigger(e, "deploy");
    return e;
  }

  private add(t: string, s: Side, kind: Kind, x: number, z: number, d: number, token = false): Ent {
    const hp = hpOf(t, kind);
    const e: Ent = {
      id: this.nid++, t, s, kind, x, z, d, lane: (this.rnd() - 0.5) * 0.5, hp, mhp: hp, cd: 0.6 + this.rnd() * 0.4, atk: 0, buff: 0, buffUntil: 0,
      slowUntil: 0, hasteUntil: 0, poison: false, shield: false, charged: false, xp: 0, plot: -1, turnCd: TURN_SKILL, target: null, down: 0,
    };
    if (token) e.token = true;
    if (DEFS[t].melee?.sp.includes("firststrike")) e.cd = 0.1;
    this.ents.push(e);
    this.events.push({ e: "spawn", id: e.id });
    return e;
  }

  private placeTroop(e: Ent) {
    const p = pathPoint(e.d);
    e.x = p.x - p.dz * e.lane;
    e.z = p.z + p.dx * e.lane;
  }

  // ───────── 進行 ─────────
  step(dt: number) {
    if (this.winner !== null) return;
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= DT && this.winner === null) {
      this.acc -= DT;
      this.tick(DT);
    }
  }

  private tick(dt: number) {
    this.t += dt;
    const tod = Math.floor(this.t / PHASE_LEN) % TOD.length;
    if (tod !== this.tod) {
      this.tod = tod;
      this.events.push({ e: "tod", i: tod });
    }
    const rate = MANA_RATE * (this.rush ? 2 : 1);
    for (const s of [0, 1] as Side[]) this.mana[s] = Math.min(MANA_MAX, this.mana[s] + rate * dt);
    for (const s of [0, 1] as Side[]) if (this.cpu[s]) this.think(s, this.cpu[s]!);
    // 飛んでいる矢・魔法
    for (const m of this.missiles) m.left -= dt;
    const landed = this.missiles.filter((m) => m.left <= 0);
    this.missiles = this.missiles.filter((m) => m.left > 0);
    for (const m of landed) this.land(m);
    for (const e of [...this.ents]) {
      if (e.hp <= 0) continue;
      if (e.kind === "leader" && e.down > 0) {
        e.down -= dt;
        if (e.down <= 0) {
          e.hp = e.mhp;
          e.poison = false;
          this.events.push({ e: "leader", s: e.s, up: true });
        }
        continue;
      }
      this.statusTick(e, dt);
      if (e.hp <= 0) continue;
      e.turnCd -= dt;
      if (e.turnCd <= 0) {
        e.turnCd = TURN_SKILL;
        this.trigger(e, "turn");
      }
      e.cd -= dt * (this.t < e.slowUntil ? 0.6 : 1);
      const tg = this.findTarget(e);
      e.target = tg ? (tg === "castle" ? -1 : tg.id) : null;
      if (tg) {
        if (e.cd <= 0) this.attack(e, tg);
      } else if (e.kind === "troop") this.march(e, dt);
    }
    // 倒れた者を片付ける(将は倒れても残る)
    this.ents = this.ents.filter((e) => e.hp > 0 || (e.kind === "leader"));
    if (this.castle[0] <= 0 || this.castle[1] <= 0) {
      this.winner = this.castle[0] <= 0 && this.castle[1] <= 0 ? -1 : this.castle[0] <= 0 ? 1 : 0;
      this.events.push({ e: "win", s: this.winner });
    } else if (this.t >= MATCH_TIME) {
      const a = this.castle[0], b = this.castle[1];
      this.winner = a === b ? -1 : a > b ? 0 : 1;
      this.events.push({ e: "win", s: this.winner });
    }
  }

  private statusTick(e: Ent, dt: number) {
    const ab = DEFS[e.t].abilities;
    // 2 秒ごとの回復(毎フレームに割って少しずつ)
    const regen = ab.includes("regen2") ? 8 : ab.includes("regen1") ? 4 : 0;
    if (regen) {
      if (e.poison) e.poison = false;
      e.hp = Math.min(e.mhp, e.hp + (regen / 2) * dt);
    }
    const heal = ab.includes("heal2") ? 8 : ab.includes("cures") ? 8 : ab.includes("heal1") ? 4 : 0;
    if (heal)
      for (const o of this.ents)
        if (o !== e && o.s === e.s && o.hp > 0 && o.down <= 0 && dist(o, e) <= 1.4) {
          o.hp = Math.min(o.mhp, o.hp + (heal / 2) * dt);
          if (o.poison && (ab.includes("cures") || ab.includes("heal2"))) o.poison = false;
        }
    if (e.poison) e.hp = Math.max(1, e.hp - 3 * dt);
    if (e.kind === "tower") {
      e.hp -= (e.mhp / TOWER_LIFE) * dt;
      if (e.hp <= 0) this.kill(e, undefined);
    }
    if (e.buffUntil && this.t > e.buffUntil) {
      e.buff = 0;
      e.buffUntil = 0;
    }
  }

  private march(e: Ent, dt: number) {
    const dir = e.s === 0 ? 1 : -1;
    // 前の敵の兵にぶつかったら止まる(身軽・飛行の兵はすり抜ける)
    const ab = DEFS[e.t].abilities;
    if (!ab.includes("skirmish") && !ab.includes("fly"))
      for (const o of this.ents)
        if (o.kind === "troop" && o.s !== e.s && o.hp > 0 && (o.d - e.d) * dir > 0 && Math.abs(o.d - e.d) < 0.55) return;
    let sp = speedOfT(e.t);
    if (this.t < e.slowUntil) sp *= 0.5;
    if (this.t < e.hasteUntil) sp *= 1.8;
    e.d = Math.max(0, Math.min(PATH_LEN, e.d + dir * sp * dt));
    this.placeTroop(e);
  }

  /** 攻撃する相手: 届く敵のうち一番近いもの。兵は城門まで来たら城を攻める。 */
  private findTarget(e: Ent): Ent | "castle" | null {
    const d = DEFS[e.t];
    const rr = rangedReach(e.t, e.kind);
    let best: Ent | null = null, bd = Infinity;
    for (const o of this.ents) {
      if (o.s === e.s || o.hp <= 0 || o.down > 0) continue;
      const dd = dist(e, o);
      const mr = d.melee ? meleeReach(e.kind) + (o.kind === "troop" ? 0 : 0.3) : 0;
      let reach = Math.max(mr, rr);
      if (DEFS[o.t].abilities.includes("conceal") && dd > 1.1 && o.cd > 0.3) reach = mr;
      if (dd <= reach && dd < bd) {
        best = o;
        bd = dd;
      }
    }
    if (best) return best;
    if (e.kind === "troop") {
      const atGate = e.s === 0 ? e.d >= PATH_LEN - 0.25 : e.d <= 0.25;
      if (atGate) return "castle";
    }
    return null;
  }

  private attack(e: Ent, tg: Ent | "castle") {
    const d = DEFS[e.t];
    const tx = tg === "castle" ? CASTLE_POS[1 - e.s][0] : tg.x, tz = tg === "castle" ? CASTLE_POS[1 - e.s][1] : tg.z;
    const dd = Math.hypot(tx - e.x, tz - e.z);
    const useMelee = !!d.melee && (tg === "castle" || dd <= meleeReach(e.kind) + (tg.kind === "troop" ? 0 : 0.3) || !d.ranged);
    const kind: "melee" | "ranged" = useMelee ? "melee" : "ranged";
    const spec = useMelee ? d.melee! : d.ranged!;
    let interval = useMelee ? 1.0 : 1.25;
    if (spec.sp.includes("berserk")) interval *= 0.6;
    e.cd = interval * (0.92 + this.rnd() * 0.16);
    let dmg = hitOf(e.t, kind) + e.atk + e.buff;
    dmg *= 1 + this.todFor(e.t) / 100;
    // 統率: 近くに統率の味方がいると +25%
    if (this.ents.some((o) => o !== e && o.s === e.s && o.hp > 0 && DEFS[o.t].abilities.includes("leadership") && dist(o, e) <= 1.6)) dmg *= 1.25;
    if (spec.sp.includes("swarm")) dmg *= 0.4 + 0.6 * (e.hp / e.mhp);
    if (spec.sp.includes("charge") && !e.charged && kind === "melee") {
      dmg *= 1.6;
      e.charged = true;
    }
    const flight = kind === "melee" ? 0.22 : 0.18 + dd * 0.07;
    this.events.push({ e: "attack", id: e.id, to: tg === "castle" ? -1 : tg.id, kind, flight, castle: tg === "castle" ? ((1 - e.s) as Side) : undefined });
    this.missiles.push({ from: e.id, to: tg === "castle" ? -1 : tg.id, s: e.s, dmg, sp: spec.sp, type: spec.type, left: flight, kind, castle: tg === "castle" ? ((1 - e.s) as Side) : undefined });
  }

  private land(m: Missile) {
    const a = this.byId(m.from);
    if (m.castle !== undefined) {
      this.hitCastle(m.castle, m.dmg * 1.5, m.from);
      return;
    }
    const d = this.byId(m.to);
    if (!d || d.hp <= 0 || d.down > 0) return;
    const kind = m.kind;
    let dmg = m.dmg;
    // 背討ち: 敵の隣に味方がいると +50%
    if (m.sp.includes("backstab") && this.ents.some((o) => o.s === m.s && o.id !== m.from && o.hp > 0 && dist(o, d) <= 1.0)) dmg *= 1.5;
    this.damage(d, dmg, m, a, kind);
    if (d.hp > 0) {
      if (m.sp.includes("poison") && !d.poison && !["undead", "spirit"].includes(DEFS[d.t].group)) {
        d.poison = true;
        this.events.push({ e: "status", id: d.id, what: "poison" });
      }
      if (m.sp.includes("slow")) {
        d.slowUntil = this.t + 2.5;
        this.events.push({ e: "status", id: d.id, what: "slow" });
      }
      if (m.sp.includes("knockback") && d.kind === "troop") {
        d.d = Math.max(0, Math.min(PATH_LEN, d.d + (d.s === 0 ? -0.7 : 0.7)));
        this.placeTroop(d);
        this.events.push({ e: "push", id: d.id });
      }
    }
    // 巻き込み
    const near = (r: number) => this.ents.filter((o) => o !== d && o.s === d.s && o.hp > 0 && o.down <= 0 && dist(o, d) <= r);
    if (m.sp.includes("cleave")) for (const o of near(0.8)) this.damage(o, m.dmg * 0.5, m, a, kind, "cleave");
    if (m.sp.includes("splash")) for (const o of near(0.9)) this.damage(o, m.dmg * 0.35, m, a, kind, "splash");
    if (m.sp.includes("pierce")) {
      const o = near(1.1).sort((p, q) => dist(p, d) - dist(q, d))[0];
      if (o) this.damage(o, m.dmg * 0.5, m, a, kind, "pierce");
    }
  }

  private damage(d: Ent, raw: number, m: Missile, a: Ent | undefined, kind: "melee" | "ranged", fx?: string) {
    let mod = DEFS[d.t].res[m.type] ?? 0;
    if (m.sp.includes("marksman") && mod < 0) mod = 0;
    let dmg = raw * (1 + 0.2 * mod);
    // 兵は塔と将を攻めるのが得意(攻城)
    if (a && a.kind === "troop" && d.kind !== "troop") dmg *= 1.4;
    if (d.kind !== "troop" && DEFS[d.t].abilities.includes("steadfast")) dmg *= 0.75;
    if (this.ents.some((o) => o !== d && o.s === d.s && o.hp > 0 && DEFS[o.t].abilities.includes("guard") && dist(o, d) <= 1.1)) dmg *= 0.8;
    dmg = Math.max(1, Math.round(dmg));
    if (d.shield) {
      d.shield = false;
      this.events.push({ e: "hit", id: d.id, by: m.from, dmg: 0, kind, type: m.type, fx, blocked: true });
      return;
    }
    d.hp -= dmg;
    this.events.push({ e: "hit", id: d.id, by: m.from, dmg, kind, type: m.type, fx });
    if (a && a.hp > 0 && m.sp.includes("drain") && !["undead", "spirit"].includes(DEFS[d.t].group)) {
      const h = Math.round(dmg * 0.4);
      a.hp = Math.min(a.mhp, a.hp + h);
      this.events.push({ e: "heal", id: a.id, amt: h });
    }
    if (d.hp <= 0) this.kill(d, a, m.sp.includes("plague"));
  }

  private kill(d: Ent, by: Ent | undefined, plague = false) {
    d.hp = 0;
    this.events.push({ e: "die", id: d.id });
    this.kills[1 - d.s]++;
    if (d.kind === "leader") {
      d.down = LEADER_RESPAWN;
      d.target = null;
      this.events.push({ e: "leader", s: d.s, up: false });
    }
    this.trigger(d, "death", by);
    if (by && by.hp > 0) {
      if (DEFS[by.t].abilities.includes("feed")) {
        by.mhp += 12;
        by.hp += 12;
      }
      by.xp++;
      this.trigger(by, "kill");
      if (by.xp >= 3 && by.kind !== "leader") this.promote(by);
      if (plague && d.kind === "troop" && !["undead", "spirit"].includes(DEFS[d.t].group) && DEFS.walking_corpse) {
        const z = this.add("walking_corpse", by.s, "troop", d.x, d.z, d.d, true);
        this.placeTroop(z);
      }
    }
  }

  private promote(e: Ent) {
    const next = DEFS[e.t].promo.filter((p) => DEFS[p]);
    if (!next.length) return;
    const t = next[Math.floor(this.rnd() * next.length)];
    const from = e.t;
    const k = e.hp / e.mhp;
    e.t = t;
    e.mhp = hpOf(t, e.kind);
    e.hp = Math.max(e.hp, Math.round(e.mhp * Math.max(k, 0.6)));
    e.xp = 0;
    e.poison = false;
    this.events.push({ e: "promote", id: e.id, from, t });
  }

  private hitCastle(s: Side, dmg: number, by: number) {
    const v = Math.max(1, Math.round(dmg));
    this.castle[s] = Math.max(0, this.castle[s] - v);
    this.dealt[1 - s] += v;
    this.events.push({ e: "castle", s, dmg: v, by });
  }

  // ───────── 技 ─────────
  private trigger(e: Ent, trig: Skill["trig"], killer?: Ent) {
    if (e.token) return;
    for (const k of skillsOf(e.t)) {
      if (k.trig !== trig) continue;
      this.events.push({ e: "skill", id: e.id, s: e.s, t: e.t, name: k.name, trig, fx: k.fx });
      this.runSkill(e, k, killer);
    }
  }

  private enemiesNear(e: Ent, r: number) {
    return this.ents.filter((o) => o.s !== e.s && o.hp > 0 && o.down <= 0 && dist(o, e) <= r).sort((a, b) => dist(a, e) - dist(b, e));
  }
  private alliesNear(e: Ent, r: number) {
    return this.ents.filter((o) => o.s === e.s && o.hp > 0 && o.down <= 0 && dist(o, e) <= r);
  }
  private zap(src: Ent, d: Ent, dmg: number, fx: Skill["fx"]) {
    if (d.shield) {
      d.shield = false;
      this.events.push({ e: "zap", from: src.id, to: d.id, dmg: 0, fx });
      return;
    }
    d.hp -= dmg;
    this.events.push({ e: "zap", from: src.id, to: d.id, dmg, fx });
    if (d.hp <= 0) this.kill(d, src.hp > 0 ? src : undefined);
  }

  private runSkill(e: Ent, k: Skill, killer?: Ent) {
    const v = k.v;
    switch (k.fx) {
      case "volley": {
        const o = this.enemiesNear(e, 3.5)[0];
        if (o) this.zap(e, o, 12 * v, k.fx);
        break;
      }
      case "quake":
        for (const o of this.enemiesNear(e, 3.5).slice(0, 2)) this.zap(e, o, 10 * v, k.fx);
        break;
      case "blast":
        for (const o of this.enemiesNear(e, 1.5)) this.zap(e, o, 12 * v, k.fx);
        break;
      case "gust":
        for (const o of this.enemiesNear(e, 1.8)) {
          if (o.kind === "troop") {
            o.d = Math.max(0, Math.min(PATH_LEN, o.d + (o.s === 0 ? -1 : 1)));
            this.placeTroop(o);
            this.events.push({ e: "push", id: o.id });
          }
          this.zap(e, o, 6 * v, k.fx);
        }
        break;
      case "curse":
        if (killer && killer.hp > 0) this.zap(e, killer, 12 * v, k.fx);
        break;
      case "rally":
        for (const o of this.alliesNear(e, 1.6))
          if (o !== e) {
            o.buff = 3 * v;
            o.buffUntil = this.t + 10;
            this.events.push({ e: "status", id: o.id, what: "buff" });
          }
        break;
      case "inspire":
        for (const o of this.alliesNear(e, 1.6))
          if (o !== e) {
            o.atk += 2 * v;
            this.events.push({ e: "status", id: o.id, what: "buff" });
          }
        break;
      case "grow":
        e.atk += 3 * v;
        this.events.push({ e: "status", id: e.id, what: "buff" });
        break;
      case "bless":
        for (const o of this.ents)
          if (o.s === e.s && o.hp > 0 && o.down <= 0) {
            const h = Math.min(o.mhp - o.hp, 10 * v);
            o.hp += h;
            if (h > 0) this.events.push({ e: "heal", id: o.id, amt: h });
          }
        break;
      case "mend": {
        const h = Math.min(CASTLE_HP - this.castle[e.s], 25 * v);
        this.castle[e.s] += h;
        this.events.push({ e: "mend", s: e.s, amt: h });
        break;
      }
      case "siege":
        this.hitCastle((1 - e.s) as Side, 20 * v, e.id);
        break;
      case "shield":
        for (const o of this.alliesNear(e, 1.3)) {
          o.shield = true;
          this.events.push({ e: "status", id: o.id, what: "shield" });
        }
        break;
      case "haste":
        e.hasteUntil = this.t + 3 + v;
        break;
      case "surge":
        e.cd = 0;
        e.hp = Math.min(e.mhp, e.hp + 10);
        break;
      case "summon": {
        const tok = tokenOf(DEFS[e.t].faction);
        if (!DEFS[tok]) break;
        for (let i = 0; i < v; i++) {
          const near = e.kind === "troop" ? e.d : nearestOnPath(e.x, e.z).d;
          const [a, b] = this.troopRange(e.s, tok);
          const d0 = Math.max(a, Math.min(e.kind === "troop" ? PATH_LEN : b, near + (i ? 0.4 : -0.4) * (e.s === 0 ? 1 : -1)));
          const u = this.add(tok, e.s, "troop", 0, 0, d0, true);
          this.placeTroop(u);
        }
        break;
      }
    }
  }

  // ───────── CPU ─────────
  /** 守るか攻めるかを決めて出陣させる。レベルで反応の速さと読みの深さが変わる。 */
  private think(s: Side, level: Level) {
    const ai = this.ai[s];
    if (this.t < ai.next) return;
    const react = level === "easy" ? 1.6 : level === "normal" ? 0.9 : 0.45;
    ai.next = this.t + react * (0.7 + this.rnd() * 0.6);
    const dir = s === 0 ? 1 : -1;
    const home = s === 0 ? 0 : PATH_LEN;
    const my = this.hands[s];
    const afford = my.filter((t) => manaCost(t) <= this.mana[s]);
    // 自陣に攻め込んでいる敵
    const threats = this.ents.filter((o) => o.s !== s && o.kind === "troop" && o.hp > 0 && Math.abs(o.d - home) < PATH_LEN * 0.55);
    const threatPow = threats.reduce((a, o) => a + o.hp * hitOf(o.t, DEFS[o.t].ranged ? "ranged" : "melee"), 0);
    const defenders = this.ents.filter((o) => o.s === s && o.hp > 0 && (o.kind !== "troop" || Math.abs(o.d - home) < PATH_LEN * 0.5));
    const defPow = defenders.reduce((a, o) => a + o.hp * hitOf(o.t, DEFS[o.t].ranged ? "ranged" : "melee"), 0);
    const score = (t: string, asTower: boolean) => {
      const d = DEFS[t];
      let v = hpOf(t, asTower ? "tower" : "troop") * (mainAtk(t) + 1) / manaCost(t);
      if (asTower) v *= d.ranged ? 1.3 : 0.6;
      else v *= d.group === "horse" || speedOf(t) >= 2 ? 1.2 : 1;
      if (level !== "easy") v *= 1 + todBonus(alignOf(t), this.tod) / 100;
      return v * (0.8 + this.rnd() * 0.4);
    };
    const freePlots = PLOTS[s].map((_, i) => i).filter((i) => this.plotFree(s, i));
    // 1) 守り: 脅威が守りを上回っていれば、すぐに迎え撃つ
    if (threats.length && threatPow > defPow * 0.8 && afford.length) {
      const lead = threats.sort((a, b) => Math.abs(a.d - home) - Math.abs(b.d - home))[0];
      const cand = afford.map((t) => ({ t, v: score(t, false) })).sort((a, b) => b.v - a.v)[0];
      const [lo, hi] = this.troopRange(s, cand.t);
      const d = Math.max(lo, Math.min(hi, lead.d - dir * 1.2));
      // 射撃のカードは塔にして、敵に近い陣地へ
      if (DEFS[cand.t].ranged && freePlots.length) {
        const plot = freePlots.sort((a, b) => Math.hypot(PLOTS[s][a][0] - lead.x, PLOTS[s][a][1] - lead.z) - Math.hypot(PLOTS[s][b][0] - lead.x, PLOTS[s][b][1] - lead.z))[0];
        this.deploy(s, cand.t, { kind: "tower", plot });
      } else this.deploy(s, cand.t, { kind: "troop", d });
      return;
    }
    // 2) 序盤は塔を 2 つまで建てる
    const towers = this.ents.filter((o) => o.s === s && o.kind === "tower").length;
    if (towers < 2 && freePlots.length && this.t > 3) {
      const c = afford.filter((t) => DEFS[t].ranged).map((t) => ({ t, v: score(t, true) })).sort((a, b) => b.v - a.v)[0];
      if (c) {
        // 道の真ん中寄りの陣地から
        const plot = freePlots.sort((a, b) => b - a)[0];
        this.deploy(s, c.t, { kind: "tower", plot });
        return;
      }
    }
    // 3) 攻め: 兵糧がたまったら、何枚かを続けて送り出す(1 体ずつだと各個撃破される)
    const want = level === "easy" ? 7 : this.rush ? 6 : 9;
    if (ai.push > 0 || this.mana[s] >= want) {
      if (ai.push <= 0) ai.push = level === "easy" ? 1 : level === "normal" ? 2 : 3;
      const c = afford.map((t) => ({ t, v: score(t, false) })).sort((a, b) => b.v - a.v)[0];
      if (!c) {
        if (this.mana[s] < 2) ai.push = 0;
        return;
      }
      ai.push--;
      const [lo, hi] = this.troopRange(s, c.t);
      // 前を行く味方の兵のすぐ後ろへ。いなければ城門の前へ
      const front = this.ents.filter((o) => o.s === s && o.kind === "troop" && o.hp > 0).sort((a, b) => (b.d - a.d) * dir)[0];
      const d = front && level !== "easy" ? Math.max(lo, Math.min(hi, front.d - dir * 0.5)) : s === 0 ? lo + 0.4 : hi - 0.4;
      this.deploy(s, c.t, { kind: "troop", d });
      ai.next = this.t + 0.4;
    }
  }
}

export function dist(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
