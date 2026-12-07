// 部隊(デッキ)の組み立て: 初期部隊、CPU 用の自動編成、コスト計算。
import { DEFS, type Army, type Faction } from "./rules.ts";

export const BOARD_SLOTS = 10;
export const HAND_SLOTS = 2;
export const LEADER_SLOT = 2;
/** 同じカードは部隊に何枚まで入れられるか。 */
export const MAX_COPIES = 3;

export function armyCards(a: Army): string[] {
  return [...a.board.filter((t): t is string => !!t), ...a.hand];
}
export function armyCost(a: Army): number {
  return armyCards(a).reduce((s, t) => s + DEFS[t].cost, 0);
}
/** 将を含めた部隊の合計コスト(指揮力と比べる値)。 */
export function totalCost(a: Army): number {
  return armyCost(a) + DEFS[a.leader].cost;
}
export const canLead = (t: string) => DEFS[t].level >= 2;

const row = (back: (string | null)[], front: (string | null)[]) => [...back, ...front];

export const STARTERS: Record<"kingdom" | "undead", Army> = {
  kingdom: {
    name: "王国軍",
    leader: "lieutenant",
    leaderAt: LEADER_SLOT,
    board: row(["cavalryman", "mage", null, "bowman", "horseman"], ["spearman", null, "heavy_infantryman", null, "heavy_infantryman"]),
    hand: ["mage"],
  },
  undead: {
    name: "不死軍団",
    leader: "dark_sorcerer",
    leaderAt: LEADER_SLOT,
    board: row(["skeleton_rider", "dark_adept", null, "skeleton_archer", "ghost"], ["skeleton", null, "ghoul", null, "skeleton"]),
    hand: ["walking_corpse", "skeleton_archer"],
  },
};

/** 後ろの段に置きたい駒(射手・術士・騎兵・癒し手)か。 */
export function prefersBack(t: string): boolean {
  const d = DEFS[t];
  if (d.group === "horse") return true;
  if (d.abilities.includes("heal1") || d.abilities.includes("heal2")) return true;
  if (d.ranged && (d.ranged.dmg >= (d.melee?.dmg ?? 0))) return true;
  return false;
}

/** カードの束から部隊を自動で組む(CPU 用・おまかせ編成)。 */
export function autoArmy(opts: { name: string; pool: string[]; budget: number; leader?: string; units?: number; rnd?: () => number; limit?: (t: string) => number }): Army {
  const rnd = opts.rnd ?? Math.random;
  const pool = opts.pool.filter((t) => DEFS[t]);
  let leader = opts.leader;
  if (!leader) {
    const cands = pool.filter(canLead).sort((a, b) => score(b) - score(a));
    leader = cands[Math.floor(rnd() * Math.min(3, cands.length))] ?? "lieutenant";
  }
  const want = opts.units ?? 9;
  const picked: string[] = [];
  let left = opts.budget;
  const counts = new Map<string, number>();
  const choices = pool.filter((t) => t !== leader);
  for (let guard = 0; guard < 200 && picked.length < want; guard++) {
    const slotsLeft = want - picked.length;
    const avg = left / slotsLeft;
    const ok = choices.filter((t) => DEFS[t].cost <= left - (slotsLeft - 1) * 1 && (counts.get(t) ?? 0) < Math.min(MAX_COPIES, opts.limit?.(t) ?? MAX_COPIES));
    if (!ok.length) break;
    // 残り予算に見合うコストのカードを好む
    const w = ok.map((t) => 1 / (1 + Math.abs(DEFS[t].cost - avg)) ** 1.5 * (0.6 + rnd()));
    let r = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < ok.length - 1 && (r -= w[i]) > 0) i++;
    const t = ok[i];
    picked.push(t);
    counts.set(t, (counts.get(t) ?? 0) + 1);
    left -= DEFS[t].cost;
  }
  return arrange(opts.name, leader, picked);
}

export function score(t: string) {
  const d = DEFS[t];
  return d.level * 10 + (d.abilities.includes("leadership") ? 6 : 0) + d.hp;
}

/** 駒の並びを決める: 前衛は手前の段、射手・騎兵は奥の段。1 体は控え。 */
export function arrange(name: string, leader: string, cards: string[]): Army {
  const sorted = [...cards].sort((a, b) => DEFS[b].cost - DEFS[a].cost);
  const hand = sorted.length > 8 ? [sorted.pop()!] : [];
  const back = sorted.filter(prefersBack);
  const front = sorted.filter((t) => !prefersBack(t));
  const board: (string | null)[] = Array(10).fill(null);
  const backOrder = [1, 3, 0, 4];
  const frontOrder = [7, 5, 9, 6, 8];
  const place = (t: string, order: number[], alt: number[]) => {
    const i = order.find((k) => !board[k]) ?? alt.find((k) => !board[k]);
    if (i !== undefined) board[i] = t;
    else hand.push(t);
  };
  for (const t of back) place(t, backOrder, frontOrder);
  for (const t of front) place(t, frontOrder, backOrder);
  return { name, leader, leaderAt: LEADER_SLOT, board, hand: hand.slice(0, HAND_SLOTS) };
}

export function factionPool(f: Faction, maxLevel = 3): string[] {
  return Object.keys(DEFS).filter((t) => DEFS[t].faction === f && DEFS[t].level <= maxLevel && DEFS[t].level >= 0);
}
