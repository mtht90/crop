// 盤上戦記: リアルタイムの砦攻め(描画から独立した純粋ロジック。CPU 同士の試験でも使う)。
//
// 野原の両端に、それぞれ 3 つの砦(左の砦・右の砦・将が立つ本陣)がある。side 0 は手前(z+)、side 1 は奥(z-)。
// 兵糧は時間でたまり、手札のカードを自陣の好きな所に置くと兵が出る。兵は自分で動き、
// 見える範囲の敵の兵を狙い、いなければ一番近い敵の砦へ向かう。砦は近づく敵を射る。
// 左右の砦を落とすと、その側の敵陣にも兵を出せるようになる。
// 野原には地形がある: 木箱の壁と池は地上の兵が通れず(飛ぶ兵は越える)、草むらに入った兵は近づかないと見えない。本陣は傷つくか、砦が落ちると目覚めて射ち始める。
// 落とした砦の数が王冠。本陣を落とせば王冠 3 つで勝ち。3 分で並べば延長戦、先に砦を落とした方が勝つ。
// 昼と夜は 15 秒ずつ移り変わり、秩序の兵は昼に、混沌の兵は夜に強い。
import { DEFS, mainAtk, rangeOf, speedOf, type Army, type DmgType, type Side, type Special } from "./rules.ts";
import { skillsOf, tokenOf, type Skill } from "./skills.ts";

// ───────── 定数 ─────────
export const MATCH_TIME = 180;
export const OVERTIME = 60;
/** 最後の 60 秒(と延長戦)は兵糧が 2 倍の速さでたまる。 */
export const RUSH_TIME = 60;
export const MANA_MAX = 10;
export const MANA_START = 5;
export const MANA_RATE = 1 / 2.4;
export const HAND_SIZE = 4;
export const PHASE_LEN = 15;
export const FORT_HP = 380;
export const KEEP_HP = 680;
const FORT_HIT = 11;
/** 兵が砦に与えるダメージの倍率。 */
const SIEGE_K = 1.35;
const KEEP_HIT = 14;
const FORT_REACH = 3.5;
const KEEP_REACH = 3.7;
/** 兵が敵に気づく距離。 */
const SIGHT = 4.2;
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

// ───────── 戦場 ─────────
/** 戦場の半幅と半奥行き。 */
export const HALF_W = 4.1;
export const HALF_D = 7.4;
/** 砦の位置。FORTS[side] = [左の砦, 右の砦, 本陣](左右は手前から見た向き)。 */
export const FORTS: [[number, number][], [number, number][]] = [
  [[-2.7, 4.9], [2.7, 4.9], [0, 6.4]],
  [[-2.7, -4.9], [2.7, -4.9], [0, -6.4]],
];
export const FORT_R = [0.62, 0.62, 0.85];
/** 兵を出せる範囲(自陣)。z の手前側の端と、砦を落とした側に広がる先。 */
const ZONE_NEAR = 0.6;
const POCKET = 3.2;
const TELEPORT = 2.6;

export type Kind = "troop" | "fort" | "keep";

// ───────── 地形 ─────────
/** 壁(木箱)と池: 中心・幅・奥行きの長方形。草むら: 円。手前側を決めて、原点で点対称に奥側を作る。 */
export interface Rect { kind: "wall" | "water"; x: number; z: number; w: number; d: number }
export interface Bush { x: number; z: number; r: number }
const RECTS0: Rect[] = [
  { kind: "wall", x: -1.25, z: 2.55, w: 1.6, d: 0.42 },
  { kind: "wall", x: 1.85, z: 1.35, w: 0.42, d: 1.3 },
  { kind: "water", x: -3.3, z: 0.15, w: 1.2, d: 1.3 },
];
const BUSH0: Bush[] = [
  { x: 2.95, z: 2.55, r: 0.72 },
  { x: -0.95, z: 1.15, r: 0.55 },
];
export const RECTS: Rect[] = [...RECTS0, ...RECTS0.map((r) => ({ ...r, x: -r.x, z: -r.z }))];
export const BUSHES: Bush[] = [{ x: 0, z: 0, r: 0.75 }, ...BUSH0, ...BUSH0.map((b) => ({ ...b, x: -b.x, z: -b.z }))];
/** 点が壁か池の中か(m だけ太らせて判定)。 */
export function inRect(x: number, z: number, m = 0) {
  return RECTS.some((r) => Math.abs(x - r.x) <= r.w / 2 + m && Math.abs(z - r.z) <= r.d / 2 + m);
}
export function inBush(x: number, z: number) {
  return BUSHES.some((b) => Math.hypot(x - b.x, z - b.z) <= b.r);
}
/** 地上の兵の通り道の格子(0.2 刻み)。 */
const CELL = 0.2;
const GW = Math.round((HALF_W * 2) / CELL) + 1, GD = Math.round((HALF_D * 2) / CELL) + 1;
const cellOf = (x: number, z: number) => {
  const i = Math.max(0, Math.min(GW - 1, Math.round((x + HALF_W) / CELL))), j = Math.max(0, Math.min(GD - 1, Math.round((z + HALF_D) / CELL)));
  return j * GW + i;
};
const cellX = (c: number) => (c % GW) * CELL - HALF_W;
const cellZ = (c: number) => Math.floor(c / GW) * CELL - HALF_D;

// ───────── カードの数値 ─────────
const ALIGNS = new Set(["lawful", "chaotic", "neutral", "liminal"]);
export const alignOf = (t: string): Align => {
  const a = (DEFS[t] as unknown as { align?: string }).align ?? "neutral";
  return (ALIGNS.has(a) ? a : "neutral") as Align;
};
/** 1 枚で出る兵の数(Lv0 の兵は 3 体の群れ)。 */
export const groupOf = (t: string) => (DEFS[t].level === 0 ? 3 : 1);
/** 兵糧のコスト(2〜8)。 */
export const manaCost = (t: string) => Math.max(2, Math.min(8, Math.round(DEFS[t].cost / 2) + 1 + (groupOf(t) > 1 ? 1 : 0)));

export const hpOf = (t: string) => DEFS[t].hp * 12;
export const MELEE_REACH = 0.85;
export function rangedReach(t: string) {
  const r = DEFS[t].ranged;
  if (!r) return 0;
  let n = 2.2 + 0.4 * (rangeOf(t) - 2);
  if (r.sp.includes("marksman")) n += 0.4;
  return n;
}
export function speedOfT(t: string) {
  const d = DEFS[t];
  if (d.group === "horse") return 1.05;
  if (d.abilities.includes("fly")) return 0.95;
  return speedOf(t) >= 2 ? 0.85 : 0.6;
}
export const isFlying = (t: string) => DEFS[t].abilities.includes("fly");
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

/** 砦に立つ射手(陣営の一番安い射撃の兵)。 */
const GUARD_CACHE = new Map<string, string>();
export function guardOf(faction: string): string {
  let t = GUARD_CACHE.get(faction);
  if (!t) {
    const c = Object.values(DEFS).filter((d) => d.faction === faction && d.ranged && d.level >= 1 && d.level <= 2);
    c.sort((a, b) => a.level - b.level || a.cost - b.cost || a.id.localeCompare(b.id));
    t = c[0]?.id ?? (DEFS.bowman ? "bowman" : Object.keys(DEFS)[0]);
    GUARD_CACHE.set(faction, t);
  }
  return t;
}

// ───────── 状態 ─────────
export interface Ent {
  id: number;
  t: string;
  s: Side;
  kind: Kind;
  x: number;
  z: number;
  /** 砦の番号(0 左・1 右・2 本陣)。兵は -1。 */
  fort: number;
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
  turnCd: number;
  /** 本陣: 目覚めて射ち始めたか。 */
  awake: boolean;
  /** 狙っている相手。 */
  target: number | null;
  /** 攻撃中(足を止めている)。 */
  busy: boolean;
  /** 草むらの中でも、攻撃したあと少しの間は見える。 */
  reveal: number;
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
}

export type TdEvent =
  | { e: "spawn"; id: number }
  | { e: "attack"; id: number; to: number; kind: "melee" | "ranged"; flight: number }
  | { e: "hit"; id: number; by: number; dmg: number; kind: "melee" | "ranged"; type: DmgType; fx?: string; blocked?: boolean }
  | { e: "die"; id: number }
  | { e: "crown"; s: Side; fort: number; id: number }
  | { e: "wake"; s: Side; id: number }
  | { e: "skill"; id: number; s: Side; t: string; name: string; trig: Skill["trig"]; fx: Skill["fx"] }
  | { e: "zap"; from: number; to: number; dmg: number; fx: Skill["fx"] }
  | { e: "heal"; id: number; amt: number }
  | { e: "push"; id: number }
  | { e: "status"; id: number; what: "poison" | "slow" | "shield" | "buff" }
  | { e: "promote"; id: number; from: string; t: string }
  | { e: "tod"; i: number }
  | { e: "overtime" }
  | { e: "win"; s: Side | -1 };

export type Where = { x: number; z: number };
export type Level = "easy" | "normal" | "hard";

/** 乱数(試験で同じ結果を再現できるように)。 */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)), (s ^= s >>> 16) >>> 0) / 4294967296;
}

export class Battle {
  t = 0;
  ents: Ent[] = [];
  mana: [number, number] = [MANA_START, MANA_START];
  hands: [string[], string[]] = [[], []];
  queue: [string[], string[]] = [[], []];
  leaders: [string, string];
  names: [string, string];
  winner: Side | -1 | null = null;
  events: TdEvent[] = [];
  kills: [number, number] = [0, 0];
  /** 落とした砦の数(王冠)。 */
  crowns: [number, number] = [0, 0];
  /** 敵の砦に与えたダメージ。 */
  dealt: [number, number] = [0, 0];
  /** 砦の生き残り(落ちたら false)。forts[side][i]。 */
  forts: [boolean[], boolean[]] = [[true, true, true], [true, true, true]];
  cpu: (Level | null)[] = [null, null];
  private missiles: Missile[] = [];
  /** 地上の通り道: 塞がれた格子と、目的地ごとの距離の場。砦が落ちると作り直す。 */
  private blocked = new Uint8Array(GW * GD);
  private flows = new Map<number, { at: number; f: Float32Array }>();
  private nid = 1;
  private acc = 0;
  private tod = 0;
  private overtime = false;
  private ai: { next: number; push: number; lane: number }[] = [{ next: 1, push: 0, lane: 0 }, { next: 1, push: 0, lane: 0 }];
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
      const guard = guardOf(DEFS[this.leaders[s]].faction);
      FORTS[s].forEach(([x, z], i) => {
        const e = this.add(i === 2 ? this.leaders[s] : guard, s, i === 2 ? "keep" : "fort", x, z);
        e.fort = i;
        e.hp = e.mhp = i === 2 ? KEEP_HP : FORT_HP;
      });
    }
    this.buildNav();
  }

  // ───────── 通り道 ─────────
  private buildNav() {
    for (let c = 0; c < GW * GD; c++) {
      const x = cellX(c), z = cellZ(c);
      let b = inRect(x, z, 0.32);
      for (const sd of [0, 1] as Side[]) for (let i = 0; i < 3; i++) if (this.forts[sd][i] && Math.hypot(FORTS[sd][i][0] - x, FORTS[sd][i][1] - z) < FORT_R[i] + 0.2) b = true;
      this.blocked[c] = b ? 1 : 0;
    }
    this.flows.clear();
  }
  /** a から b へ地上をまっすぐ歩けるか。 */
  private clear(ax: number, az: number, bx: number, bz: number, ignore = -1) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.12);
    for (let k = 1; k < n; k++) {
      const c = cellOf(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
      if (this.blocked[c] && c !== ignore && !this.nearTarget(c, bx, bz)) return false;
    }
    return true;
  }
  private nearTarget(c: number, bx: number, bz: number) {
    return Math.hypot(cellX(c) - bx, cellZ(c) - bz) < 1.0;
  }
  /** 目的の格子までの距離の場(ダイクストラ)。目的が塞がれていても、そこから広げる。 */
  private flow(goal: number): Float32Array {
    const hit = this.flows.get(goal);
    if (hit && this.t - hit.at < 1.2) return hit.f;
    const f = new Float32Array(GW * GD).fill(Infinity);
    const heap: number[] = [];
    const push = (c: number) => {
      heap.push(c);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[heap[p]] <= f[heap[i]]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
          if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    // 目的のまわりの塞がれた格子(砦の中)も出発点にする
    const gx = cellX(goal), gz = cellZ(goal);
    for (let c = 0; c < GW * GD; c++)
      if (c === goal || (this.blocked[c] && Math.hypot(cellX(c) - gx, cellZ(c) - gz) < 1.0)) {
        f[c] = 0;
        push(c);
      }
    const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length) {
      const c = pop();
      const i = c % GW, j = Math.floor(c / GW);
      for (const [di, dj, w] of N) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= GW || nj >= GD) continue;
        const n = nj * GW + ni;
        if (this.blocked[n]) continue;
        // 斜めに角をすり抜けない
        if (di && dj && (this.blocked[j * GW + ni] || this.blocked[nj * GW + i])) continue;
        const v = f[c] + w;
        if (v < f[n]) {
          f[n] = v;
          push(n);
        }
      }
    }
    if (this.flows.size > 40) this.flows.clear();
    this.flows.set(goal, { at: this.t, f });
    return f;
  }
  /** 地上の兵が (tx, tz) へ向かうとき、次に目指す点。 */
  private waypoint(e: Ent, tx: number, tz: number): [number, number] {
    if (isFlying(e.t) || this.clear(e.x, e.z, tx, tz)) return [tx, tz];
    const goal = cellOf(tx, tz);
    const f = this.flow(goal);
    let c = cellOf(e.x, e.z);
    if (!Number.isFinite(f[c])) {
      // 塞がれた格子の上にいたら、となりの通れる格子から
      const i = c % GW, j = Math.floor(c / GW);
      let nc = c;
      for (let dj = -2; dj <= 2; dj++)
        for (let di = -2; di <= 2; di++) {
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= GW || nj >= GD) continue;
          const n = nj * GW + ni;
          if (f[n] < f[nc]) nc = n;
        }
      if (nc === c) return [tx, tz];
      return [cellX(nc), cellZ(nc)];
    }
    // 坂を下るように数歩たどり、まっすぐ行ける一番先の点を選ぶ
    let best: [number, number] = [cellX(c), cellZ(c)];
    for (let k = 0; k < 10; k++) {
      const i = c % GW, j = Math.floor(c / GW);
      let nc = c;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= GW || nj >= GD) continue;
          const n = nj * GW + ni;
          if (f[n] < f[nc]) nc = n;
        }
      if (nc === c) break;
      c = nc;
      if (this.clear(e.x, e.z, cellX(c), cellZ(c))) best = [cellX(c), cellZ(c)];
      else break;
    }
    return best;
  }

  // ───────── 参照 ─────────
  get todIndex() {
    return this.tod;
  }
  get inOvertime() {
    return this.overtime;
  }
  get timeLeft() {
    return Math.max(0, (this.overtime ? MATCH_TIME + OVERTIME : MATCH_TIME) - this.t);
  }
  get rush() {
    return this.overtime || this.timeLeft <= RUSH_TIME;
  }
  byId(id: number) {
    return this.ents.find((e) => e.id === id);
  }
  fortOf(s: Side, i: number) {
    return this.ents.find((e) => e.s === s && e.fort === i && e.hp > 0);
  }
  /** 兵を置ける範囲。side 0 から見た座標の帯をいくつか返す: [x0, x1, z0, z1]。 */
  zones(s: Side, t?: string): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    const m = (z0: number, z1: number, x0: number, x1: number) => out.push(s === 0 ? [x0, x1, z0, z1] : [-x1, -x0, -z1, -z0]);
    const W = HALF_W - 0.3, D = HALF_D - 0.3;
    m(ZONE_NEAR, D, -W, W);
    const foe = (1 - s) as Side;
    // 敵の左右の砦を落とした側には、敵陣の手前まで出せる(side 1 の左右は side 0 から見て逆)
    const leftDown = !this.forts[foe][s === 0 ? 0 : 1], rightDown = !this.forts[foe][s === 0 ? 1 : 0];
    if (t && DEFS[t].abilities.includes("teleport")) m(-TELEPORT, ZONE_NEAR, -W, W);
    else {
      if (leftDown) m(-POCKET, ZONE_NEAR, -W, 0);
      if (rightDown) m(-POCKET, ZONE_NEAR, 0, W);
    }
    return out;
  }
  inZone(s: Side, t: string, x: number, z: number) {
    if (!this.zones(s, t).some(([x0, x1, z0, z1]) => x >= x0 - 0.01 && x <= x1 + 0.01 && z >= z0 - 0.01 && z <= z1 + 0.01)) return false;
    // 壁・池・砦の上には置けない
    if (inRect(x, z, 0.15)) return false;
    for (const sd of [0, 1] as Side[]) for (let i = 0; i < 3; i++) if (this.forts[sd][i] && Math.hypot(FORTS[sd][i][0] - x, FORTS[sd][i][1] - z) < FORT_R[i] + 0.1) return false;
    return true;
  }
  /** 置きたい点を、置ける範囲の一番近い点に寄せる。遠すぎれば null。 */
  clampToZone(s: Side, t: string, x: number, z: number, slack = 1.2): Where | null {
    let best: Where | null = null, bd = Infinity;
    for (const [x0, x1, z0, z1] of this.zones(s, t)) {
      const px = Math.max(x0, Math.min(x1, x)), pz = Math.max(z0, Math.min(z1, z));
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) {
        bd = d;
        best = { x: px, z: pz };
      }
    }
    if (!best || bd > slack) return null;
    // 砦に重なったら外へ押し出す
    for (const sd of [0, 1] as Side[])
      for (let i = 0; i < 3; i++) {
        if (!this.forts[sd][i]) continue;
        const [fx, fz] = FORTS[sd][i];
        const dd = Math.hypot(best.x - fx, best.z - fz), r = FORT_R[i] + 0.15;
        if (dd < r) {
          const k = dd > 0.01 ? r / dd : 0;
          best = dd > 0.01 ? { x: fx + (best.x - fx) * k, z: fz + (best.z - fz) * k } : { x: fx, z: fz + (s === 0 ? -r : r) };
        }
      }
    if (this.inZone(s, t, best.x, best.z)) return best;
    // 壁や池にかかったら、まわりの空いた所を探す
    for (let r = 0.2; r <= 1.2; r += 0.2)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const px = best.x + Math.cos(a) * r, pz = best.z + Math.sin(a) * r;
        if (this.inZone(s, t, px, pz)) return { x: px, z: pz };
      }
    return null;
  }
  canDeploy(s: Side, t: string, w: Where): boolean {
    if (this.winner !== null || !this.hands[s].includes(t) || this.mana[s] < manaCost(t)) return false;
    return this.inZone(s, t, w.x, w.z);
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
    const n = groupOf(t);
    let first: Ent | null = null;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.5;
      const r = n > 1 ? 0.38 : 0;
      const e = this.add(t, s, "troop", w.x + Math.cos(a) * r, w.z + Math.sin(a) * r);
      if (k > 0) e.token = true;
      first ??= e;
    }
    this.trigger(first!, "deploy");
    return first;
  }

  private add(t: string, s: Side, kind: Kind, x: number, z: number, token = false): Ent {
    const hp = hpOf(t);
    const e: Ent = {
      id: this.nid++, t, s, kind, x, z, fort: -1, hp, mhp: hp, cd: 0.7 + this.rnd() * 0.4, atk: 0, buff: 0, buffUntil: 0,
      slowUntil: 0, hasteUntil: 0, poison: false, shield: false, charged: false, xp: 0, turnCd: TURN_SKILL, awake: kind === "fort", target: null, busy: false, reveal: 0,
    };
    if (token) e.token = true;
    if (DEFS[t].melee?.sp.includes("firststrike")) e.cd = 0.15;
    this.ents.push(e);
    this.events.push({ e: "spawn", id: e.id });
    return e;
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
      this.statusTick(e, dt);
      if (e.hp <= 0) continue;
      if (e.kind === "keep" && !e.awake) continue;
      e.turnCd -= dt;
      if (e.turnCd <= 0) {
        e.turnCd = TURN_SKILL;
        if (e.kind !== "fort") this.trigger(e, "turn");
      }
      e.cd -= dt * (this.t < e.slowUntil ? 0.6 : 1);
      const tg = this.findTarget(e);
      e.target = tg ? tg.id : null;
      e.busy = false;
      if (!tg) continue;
      if (this.inReach(e, tg)) {
        e.busy = true;
        if (e.cd <= 0) this.attack(e, tg);
      } else if (e.kind === "troop") this.move(e, tg, dt);
    }
    this.separate();
    this.ents = this.ents.filter((e) => e.hp > 0);
    this.checkEnd();
  }

  private checkEnd() {
    if (this.winner !== null) return;
    const end = (w: Side | -1) => {
      this.winner = w;
      this.events.push({ e: "win", s: w });
    };
    if (!this.forts[0][2] || !this.forts[1][2]) return end(!this.forts[0][2] && !this.forts[1][2] ? -1 : !this.forts[0][2] ? 1 : 0);
    if (this.t >= MATCH_TIME && !this.overtime) {
      if (this.crowns[0] !== this.crowns[1]) return end(this.crowns[0] > this.crowns[1] ? 0 : 1);
      this.overtime = true;
      this.events.push({ e: "overtime" });
      return;
    }
    if (this.overtime) {
      if (this.crowns[0] !== this.crowns[1]) return end(this.crowns[0] > this.crowns[1] ? 0 : 1);
      if (this.t >= MATCH_TIME + OVERTIME) {
        // 延長でも並んだら、一番弱った砦の体力の割合で比べる
        const low = (s: Side) => Math.min(...this.ents.filter((e) => e.s === s && e.kind !== "troop").map((e) => e.hp / e.mhp));
        const a = low(0), b = low(1);
        return end(Math.abs(a - b) < 0.005 ? -1 : a > b ? 0 : 1);
      }
    }
  }

  private statusTick(e: Ent, dt: number) {
    if (e.kind === "troop") {
      const ab = DEFS[e.t].abilities;
      const regen = ab.includes("regen2") ? 8 : ab.includes("regen1") ? 4 : 0;
      if (regen) {
        if (e.poison) e.poison = false;
        e.hp = Math.min(e.mhp, e.hp + (regen / 2) * dt);
      }
      const heal = ab.includes("heal2") ? 8 : ab.includes("cures") ? 8 : ab.includes("heal1") ? 4 : 0;
      if (heal)
        for (const o of this.ents)
          if (o !== e && o.s === e.s && o.kind === "troop" && o.hp > 0 && dist(o, e) <= 1.4) {
            o.hp = Math.min(o.mhp, o.hp + (heal / 2) * dt);
            if (o.poison && (ab.includes("cures") || ab.includes("heal2"))) o.poison = false;
          }
    }
    if (e.poison) e.hp = Math.max(1, e.hp - 3 * dt);
    if (e.buffUntil && this.t > e.buffUntil) {
      e.buff = 0;
      e.buffUntil = 0;
    }
  }

  private radius(e: Ent) {
    return e.kind === "troop" ? 0.28 : FORT_R[e.fort];
  }
  private reachOf(e: Ent, tg: Ent) {
    const d = DEFS[e.t];
    if (e.kind === "fort") return FORT_REACH;
    if (e.kind === "keep") return KEEP_REACH;
    const mr = d.melee ? MELEE_REACH : 0;
    return Math.max(mr, rangedReach(e.t)) + this.radius(tg);
  }
  private inReach(e: Ent, tg: Ent) {
    return dist(e, tg) <= this.reachOf(e, tg);
  }
  /** o が敵から見えるか: 草むらの中の兵は、近づくか攻撃した直後でないと見えない(隠密の兵は草むらの外でも)。 */
  hidden(o: Ent) {
    if (o.kind !== "troop" || this.t < o.reveal) return false;
    return inBush(o.x, o.z) || (DEFS[o.t].abilities.includes("conceal") && !o.busy);
  }
  private visible(e: Ent, o: Ent) {
    return !this.hidden(o) || dist(e, o) <= 1.3;
  }

  /** 狙う相手: 見える範囲の一番近い敵の兵。いなければ一番近い敵の砦。砦は届く範囲の一番近い兵。 */
  private findTarget(e: Ent): Ent | null {
    const cur = e.target !== null ? this.byId(e.target) : undefined;
    if (e.kind !== "troop") {
      if (cur && cur.hp > 0 && this.inReach(e, cur) && this.visible(e, cur)) return cur;
      let best: Ent | null = null, bd = Infinity;
      for (const o of this.ents) {
        if (o.s === e.s || o.hp <= 0 || o.kind !== "troop" || !this.visible(e, o)) continue;
        const dd = dist(e, o);
        if (dd <= this.reachOf(e, o) && dd < bd) {
          best = o;
          bd = dd;
        }
      }
      return best;
    }
    // 攻撃中の相手は、倒すか離れるまで変えない
    if (cur && cur.hp > 0 && e.busy && this.inReach(e, cur) && this.visible(e, cur)) return cur;
    let best: Ent | null = null, bd = Infinity;
    for (const o of this.ents) {
      if (o.s === e.s || o.hp <= 0 || o.kind !== "troop" || !this.visible(e, o)) continue;
      const dd = dist(e, o);
      if (dd <= SIGHT && dd < bd) {
        best = o;
        bd = dd;
      }
    }
    if (best) return best;
    for (const o of this.ents) {
      if (o.s === e.s || o.hp <= 0 || o.kind === "troop") continue;
      const dd = dist(e, o) - this.radius(o);
      if (dd < bd) {
        best = o;
        bd = dd;
      }
    }
    return best;
  }

  private move(e: Ent, tg: Ent, dt: number) {
    let sp = speedOfT(e.t);
    if (this.t < e.slowUntil) sp *= 0.5;
    if (this.t < e.hasteUntil) sp *= 1.8;
    const [wx, wz] = this.waypoint(e, tg.x, tg.z);
    let dx = wx - e.x, dz = wz - e.z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
    e.x = clamp(e.x + dx * sp * dt, -HALF_W + 0.2, HALF_W - 0.2);
    e.z = clamp(e.z + dz * sp * dt, -HALF_D + 0.2, HALF_D - 0.2);
  }

  /** 重なった兵を押し分け、砦の中から押し出す(飛ぶ兵は地上とぶつからない)。 */
  private separate() {
    const ts = this.ents.filter((e) => e.kind === "troop" && e.hp > 0);
    for (let i = 0; i < ts.length; i++) {
      const a = ts[i];
      for (let j = i + 1; j < ts.length; j++) {
        const b = ts[j];
        if (isFlying(a.t) !== isFlying(b.t)) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = 0.5;
        if (d >= min) continue;
        const k = d > 0.001 ? (min - d) / d / 2 : 0;
        const ux = d > 0.001 ? dx : this.rnd() - 0.5, uz = d > 0.001 ? dz : this.rnd() - 0.5;
        // 攻撃中の兵は動きにくい
        const wa = a.busy ? 0.25 : 1, wb = b.busy ? 0.25 : 1;
        const sum = wa + wb;
        a.x -= ux * k * (2 * wa / sum);
        a.z -= uz * k * (2 * wa / sum);
        b.x += ux * k * (2 * wb / sum);
        b.z += uz * k * (2 * wb / sum);
      }
      if (isFlying(a.t)) continue;
      for (const r of RECTS) {
        const hw = r.w / 2 + 0.18, hd = r.d / 2 + 0.18;
        const ox = a.x - r.x, oz = a.z - r.z;
        if (Math.abs(ox) < hw && Math.abs(oz) < hd) {
          // 一番近い辺の外へ
          if (hw - Math.abs(ox) < hd - Math.abs(oz)) a.x = r.x + Math.sign(ox || 1) * hw;
          else a.z = r.z + Math.sign(oz || 1) * hd;
        }
      }
      for (const o of this.ents) {
        if (o.kind === "troop" || o.hp <= 0) continue;
        const dx = a.x - o.x, dz = a.z - o.z;
        const d = Math.hypot(dx, dz), r = this.radius(o) + 0.22;
        if (d < r && d > 0.001) {
          a.x = o.x + (dx / d) * r;
          a.z = o.z + (dz / d) * r;
        }
      }
    }
  }

  private attack(e: Ent, tg: Ent) {
    const d = DEFS[e.t];
    const dd = dist(e, tg);
    let kind: "melee" | "ranged", type: DmgType, sp: Special[], dmg: number, interval: number;
    if (e.kind === "fort" || e.kind === "keep") {
      kind = "ranged";
      const spec = d.ranged ?? d.melee!;
      type = spec.type;
      sp = [];
      dmg = e.kind === "keep" ? KEEP_HIT : FORT_HIT;
      interval = e.kind === "keep" ? 1.0 : 0.9;
    } else {
      const useMelee = !!d.melee && (dd <= MELEE_REACH + this.radius(tg) || !d.ranged);
      kind = useMelee ? "melee" : "ranged";
      const spec = useMelee ? d.melee! : d.ranged!;
      type = spec.type;
      sp = spec.sp;
      interval = useMelee ? 1.0 : 1.25;
      if (sp.includes("berserk")) interval *= 0.6;
      dmg = hitOf(e.t, kind) + e.atk + e.buff;
      if (this.ents.some((o) => o !== e && o.s === e.s && o.kind === "troop" && o.hp > 0 && DEFS[o.t].abilities.includes("leadership") && dist(o, e) <= 1.6)) dmg *= 1.25;
      if (sp.includes("swarm")) dmg *= 0.4 + 0.6 * (e.hp / e.mhp);
      if (sp.includes("charge") && !e.charged && kind === "melee") {
        dmg *= 1.6;
        e.charged = true;
      }
    }
    dmg *= 1 + this.todFor(e.t) / 100;
    e.cd = interval * (0.92 + this.rnd() * 0.16);
    e.reveal = this.t + 1.2;
    const flight = kind === "melee" ? 0.22 : 0.18 + dd * 0.07;
    this.events.push({ e: "attack", id: e.id, to: tg.id, kind, flight });
    this.missiles.push({ from: e.id, to: tg.id, s: e.s, dmg, sp, type, left: flight, kind });
  }

  private land(m: Missile) {
    const a = this.byId(m.from);
    const d = this.byId(m.to);
    if (!d || d.hp <= 0) return;
    const kind = m.kind;
    let dmg = m.dmg;
    // 背討ち: 敵の隣に味方がいると +50%
    if (m.sp.includes("backstab") && this.ents.some((o) => o.s === m.s && o.kind === "troop" && o.id !== m.from && o.hp > 0 && dist(o, d) <= 1.0)) dmg *= 1.5;
    this.damage(d, dmg, m, a, kind);
    if (d.hp > 0 && d.kind === "troop") {
      if (m.sp.includes("poison") && !d.poison && !["undead", "spirit"].includes(DEFS[d.t].group)) {
        d.poison = true;
        this.events.push({ e: "status", id: d.id, what: "poison" });
      }
      if (m.sp.includes("slow")) {
        d.slowUntil = this.t + 2.5;
        this.events.push({ e: "status", id: d.id, what: "slow" });
      }
      if (m.sp.includes("knockback") && a) this.shove(d, a, 0.7);
    }
    // 巻き込み
    const near = (r: number) => this.ents.filter((o) => o !== d && o.s === d.s && o.kind === "troop" && o.hp > 0 && dist(o, d) <= r);
    if (m.sp.includes("cleave")) for (const o of near(0.8)) this.damage(o, m.dmg * 0.5, m, a, kind, "cleave");
    if (m.sp.includes("splash")) for (const o of near(0.9)) this.damage(o, m.dmg * 0.35, m, a, kind, "splash");
    if (m.sp.includes("pierce")) {
      const o = near(1.1).sort((p, q) => dist(p, d) - dist(q, d))[0];
      if (o) this.damage(o, m.dmg * 0.5, m, a, kind, "pierce");
    }
  }

  /** src から離れる向きに押す。 */
  private shove(d: Ent, src: Ent, k: number) {
    if (d.kind !== "troop") return;
    const dx = d.x - src.x, dz = d.z - src.z;
    const L = Math.hypot(dx, dz) || 1;
    d.x = clamp(d.x + (dx / L) * k, -HALF_W + 0.2, HALF_W - 0.2);
    d.z = clamp(d.z + (dz / L) * k, -HALF_D + 0.2, HALF_D - 0.2);
    this.events.push({ e: "push", id: d.id });
  }

  private damage(d: Ent, raw: number, m: Missile, a: Ent | undefined, kind: "melee" | "ranged", fx?: string) {
    let dmg = raw;
    if (d.kind === "troop") {
      let mod = DEFS[d.t].res[m.type] ?? 0;
      if (m.sp.includes("marksman") && mod < 0) mod = 0;
      dmg *= 1 + 0.2 * mod;
      if (this.ents.some((o) => o !== d && o.s === d.s && o.kind === "troop" && o.hp > 0 && DEFS[o.t].abilities.includes("guard") && dist(o, d) <= 1.1)) dmg *= 0.8;
    }
    // 兵は砦を攻めるのが得意(攻城)
    else if (a && a.kind === "troop") dmg *= SIEGE_K;
    dmg = Math.max(1, Math.round(dmg));
    if (d.shield) {
      d.shield = false;
      this.events.push({ e: "hit", id: d.id, by: m.from, dmg: 0, kind, type: m.type, fx, blocked: true });
      return;
    }
    this.hurt(d, dmg, a);
    this.events.push({ e: "hit", id: d.id, by: m.from, dmg, kind, type: m.type, fx });
    if (a && a.hp > 0 && a.kind === "troop" && m.sp.includes("drain") && d.kind === "troop" && !["undead", "spirit"].includes(DEFS[d.t].group)) {
      const h = Math.round(dmg * 0.4);
      a.hp = Math.min(a.mhp, a.hp + h);
      this.events.push({ e: "heal", id: a.id, amt: h });
    }
    if (d.hp <= 0) this.kill(d, a, m.sp.includes("plague"));
  }

  /** 体力を減らす(砦なら与えたダメージを数え、本陣を目覚めさせる)。 */
  private hurt(d: Ent, dmg: number, by?: Ent) {
    const before = d.hp;
    d.hp -= dmg;
    if (d.kind !== "troop") {
      this.dealt[1 - d.s] += Math.min(before, dmg);
      if (d.kind === "keep") this.wake(d);
    }
    void by;
  }

  private wake(k: Ent) {
    if (k.awake || k.hp <= 0) return;
    k.awake = true;
    this.events.push({ e: "wake", s: k.s, id: k.id });
  }

  private kill(d: Ent, by: Ent | undefined, plague = false) {
    d.hp = 0;
    this.events.push({ e: "die", id: d.id });
    if (d.kind !== "troop") {
      this.forts[d.s][d.fort] = false;
      const foe = (1 - d.s) as Side;
      this.crowns[foe] = d.kind === "keep" ? 3 : this.crowns[foe] + 1;
      this.events.push({ e: "crown", s: d.s, fort: d.fort, id: d.id });
      this.buildNav();
      const keep = this.fortOf(d.s, 2);
      if (keep) this.wake(keep);
      return;
    }
    this.kills[1 - d.s]++;
    this.trigger(d, "death", by);
    if (by && by.hp > 0 && by.kind === "troop") {
      if (DEFS[by.t].abilities.includes("feed")) {
        by.mhp += 12;
        by.hp += 12;
      }
      by.xp++;
      this.trigger(by, "kill");
      if (by.xp >= 3) this.promote(by);
      if (plague && !["undead", "spirit"].includes(DEFS[d.t].group) && DEFS.walking_corpse) this.add("walking_corpse", by.s, "troop", d.x, d.z, true);
    }
  }

  private promote(e: Ent) {
    const next = DEFS[e.t].promo.filter((p) => DEFS[p]);
    if (!next.length) return;
    const t = next[Math.floor(this.rnd() * next.length)];
    const from = e.t;
    const k = e.hp / e.mhp;
    e.t = t;
    e.mhp = hpOf(t);
    e.hp = Math.max(e.hp, Math.round(e.mhp * Math.max(k, 0.6)));
    e.xp = 0;
    e.poison = false;
    this.events.push({ e: "promote", id: e.id, from, t });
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

  private enemiesNear(e: Ent, r: number, troopsOnly = false) {
    return this.ents.filter((o) => o.s !== e.s && o.hp > 0 && (!troopsOnly || o.kind === "troop") && dist(o, e) <= r + (o.kind === "troop" ? 0 : this.radius(o))).sort((a, b) => dist(a, e) - dist(b, e));
  }
  private alliesNear(e: Ent, r: number) {
    return this.ents.filter((o) => o.s === e.s && o.kind === "troop" && o.hp > 0 && dist(o, e) <= r);
  }
  private zap(src: Ent, d: Ent, dmg: number, fx: Skill["fx"]) {
    if (d.shield) {
      d.shield = false;
      this.events.push({ e: "zap", from: src.id, to: d.id, dmg: 0, fx });
      return;
    }
    // 技は砦には半分しか効かない
    const v = Math.round(d.kind === "troop" ? dmg : dmg * 0.5);
    this.hurt(d, v, src);
    this.events.push({ e: "zap", from: src.id, to: d.id, dmg: v, fx });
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
          this.shove(o, e, 1.0);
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
          if (o.s === e.s && o.kind === "troop" && o.hp > 0) {
            const h = Math.min(o.mhp - o.hp, 10 * v);
            o.hp += h;
            if (h > 0) this.events.push({ e: "heal", id: o.id, amt: h });
          }
        break;
      case "mend": {
        // 一番傷ついた味方の砦を直す
        const f = this.ents.filter((o) => o.s === e.s && o.kind !== "troop" && o.hp > 0).sort((a, b) => a.hp / a.mhp - b.hp / b.mhp)[0];
        if (f) {
          const h = Math.min(f.mhp - f.hp, 25 * v);
          f.hp += h;
          if (h > 0) this.events.push({ e: "heal", id: f.id, amt: h });
        }
        break;
      }
      case "siege": {
        const f = this.ents.filter((o) => o.s !== e.s && o.kind !== "troop" && o.hp > 0).sort((a, b) => dist(a, e) - dist(b, e))[0];
        if (f) this.zap(e, f, 40 * v, k.fx);
        break;
      }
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
          const a = this.rnd() * Math.PI * 2;
          const x = clamp(e.x + Math.cos(a) * 0.6, -HALF_W + 0.3, HALF_W - 0.3), z = clamp(e.z + Math.sin(a) * 0.6, -HALF_D + 0.3, HALF_D - 0.3);
          this.add(tok, e.s, "troop", x, z, true);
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
    const fwd = s === 0 ? -1 : 1; // 敵陣の向き(z)
    const mine = (z: number) => (s === 0 ? z > 0 : z < 0);
    const afford = this.hands[s].filter((t) => manaCost(t) <= this.mana[s]);
    if (!afford.length) return;
    const pow = (o: Ent) => o.hp * (hitOf(o.t, DEFS[o.t].ranged ? "ranged" : "melee") + 4);
    const threats = this.ents.filter((o) => o.s !== s && o.kind === "troop" && o.hp > 0 && mine(o.z + fwd * 1.5));
    const threatPow = threats.reduce((a, o) => a + pow(o), 0);
    const defenders = this.ents.filter((o) => o.s === s && o.kind === "troop" && o.hp > 0 && mine(o.z));
    const defPow = defenders.reduce((a, o) => a + pow(o), 0) + 2500;
    const score = (t: string, vs?: Ent) => {
      const d = DEFS[t];
      let v = (hpOf(t) * groupOf(t) * (mainAtk(t) + 1)) / manaCost(t);
      if (d.group === "horse" || speedOf(t) >= 2) v *= 1.1;
      if (vs && level !== "easy") {
        // 相手の兵に強い属性を選ぶ
        const best = Math.max(d.melee ? 1 + 0.2 * (DEFS[vs.t].res[d.melee.type] ?? 0) : 0, d.ranged ? 1 + 0.2 * (DEFS[vs.t].res[d.ranged.type] ?? 0) : 0);
        v *= best;
        if (d.ranged) v *= 1.15;
      }
      if (level !== "easy") v *= 1 + todBonus(alignOf(t), this.tod) / 100;
      return v * (0.8 + this.rnd() * 0.4);
    };
    const put = (t: string, x: number, z: number) => {
      const w = this.clampToZone(s, t, x, z, 99);
      return w ? this.deploy(s, t, w) : null;
    };
    // 1) 守り: 自陣に入った敵が守りを上回れば迎え撃つ(射撃の兵は少し後ろに)
    if (threats.length && threatPow > defPow * 0.7) {
      const lead = threats.sort((a, b) => (a.z - b.z) * fwd)[0];
      const c = afford.map((t) => ({ t, v: score(t, lead) })).sort((a, b) => b.v - a.v)[0];
      const back = DEFS[c.t].ranged ? 2.2 : 1.2;
      put(c.t, lead.x * 0.85, lead.z - fwd * back);
      ai.push = 0;
      return;
    }
    // 2) 攻め: 兵糧がたまったら、弱った側の砦へ何枚か続けて送る
    const want = level === "easy" ? 7 : this.rush ? 6 : 9;
    if (ai.push > 0 || this.mana[s] >= want) {
      if (ai.push <= 0) {
        ai.push = level === "easy" ? 1 : level === "normal" ? 2 : 3;
        const foe = (1 - s) as Side;
        const hpL = this.fortOf(foe, 0)?.hp ?? 0, hpR = this.fortOf(foe, 1)?.hp ?? 0;
        // 落ちた側からは本陣を狙える
        ai.lane = hpL === 0 ? -1 : hpR === 0 ? 1 : hpL < hpR ? -1 : hpL > hpR ? 1 : this.rnd() < 0.5 ? -1 : 1;
      }
      const c = afford.map((t) => ({ t, v: score(t) })).sort((a, b) => b.v - a.v)[0];
      ai.push--;
      const lx = ai.lane * 2.4;
      const front = this.ents.filter((o) => o.s === s && o.kind === "troop" && o.hp > 0 && Math.sign(o.x) === ai.lane).sort((a, b) => (b.z - a.z) * fwd)[0];
      if (front && level !== "easy") put(c.t, front.x, front.z - fwd * 0.9);
      else put(c.t, lx, (s === 0 ? 1 : -1) * (DEFS[c.t].ranged ? 6.6 : 3.2));
      ai.next = this.t + 0.4;
    }
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
export function dist(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
