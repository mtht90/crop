// CPU の思考: 反復深化つきの αβ 探索(ネガマックス)+ 取り合いだけを読み足す静止探索。
import { apply, DEFS, leaderOf, legalActions, maxHp, relRow, type Action, type Side, type State } from "./rules.ts";

export type Level = "easy" | "normal" | "hard";

const WIN = 100000;

export function evaluate(st: State, me: Side): number {
  if (st.winner !== null) return st.winner === -1 ? 0 : st.winner === me ? WIN : -WIN;
  let score = 0;
  for (const u of st.units) {
    const def = DEFS[u.t];
    const sign = u.s === me ? 1 : -1;
    let v: number;
    if (u.leader) {
      v = 12 + u.hp * 2.2;
    } else {
      v = def.cost * (0.55 + 0.45 * (u.hp / maxHp(u))) + relRow(u.s, u.y) * 0.12;
      if (def.promo.length) v += relRow(u.s, u.y) * 0.08;
      if (u.poison) v -= 0.6;
      if (u.slow) v -= 0.3;
    }
    score += sign * v;
  }
  for (const s of [0, 1] as Side[]) {
    const sign = s === me ? 1 : -1;
    for (const t of st.hands[s]) score += sign * DEFS[t].cost * 0.8;
    // 将のまわりに敵が多いほど危険
    const L = leaderOf(st, s);
    if (L) {
      let near = 0;
      for (const u of st.units) if (u.s !== s && Math.max(Math.abs(u.x - L.x), Math.abs(u.y - L.y)) <= 2) near++;
      score -= sign * near * 0.7;
    }
  }
  // 手番を持っている側に少しだけ有利
  score += st.turn === me ? 0.3 : -0.3;
  return score;
}

function order(st: State, acts: Action[]): Action[] {
  const pri = (a: Action) => {
    if (a.k === "attack") {
      const t = st.units.find((u) => u.x === a.x && u.y === a.y)!;
      return 100 + (t.leader ? 50 : DEFS[t.t].cost) - t.hp;
    }
    if (a.k === "move") {
      const u = st.units.find((x) => x.uid === a.uid)!;
      return DEFS[u.t].promo.length && relRow(u.s, a.y) >= 4 ? 60 : 0;
    }
    return 5;
  };
  return acts.map((a) => [pri(a), a] as const).sort((p, q) => q[0] - p[0]).map((p) => p[1]);
}

class Timeout extends Error {}

interface Ctx {
  deadline: number;
  nodes: number;
}

function quiesce(st: State, alpha: number, beta: number, ctx: Ctx, qd: number): number {
  const stand = evaluate(st, st.turn);
  if (st.winner !== null || qd <= 0) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const caps = order(st, legalActions(st).filter((a) => a.k === "attack"));
  for (const a of caps) {
    const nx = apply(st, a);
    // 取れない攻撃は静止探索では読まない
    if (nx.units.length === st.units.length && nx.winner === null) continue;
    const v = -quiesce(nx, -beta, -alpha, ctx, qd - 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(st: State, depth: number, alpha: number, beta: number, ctx: Ctx): number {
  if ((++ctx.nodes & 255) === 0 && performance.now() > ctx.deadline) throw new Timeout();
  if (st.winner !== null) {
    const e = evaluate(st, st.turn);
    return e > 0 ? e + depth : e - depth; // 早い勝ち・遅い負けを好む
  }
  if (depth === 0) return quiesce(st, alpha, beta, ctx, 3);
  let best = -Infinity;
  for (const a of order(st, legalActions(st))) {
    const v = -negamax(apply(st, a), depth - 1, -beta, -alpha, ctx);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

export interface Think {
  action: Action;
  depth: number;
  score: number;
  nodes: number;
}

/** avoid: 直前の自分の手を打ち消す手(行ったり来たり)を少し嫌う。 */
export function think(st: State, level: Level, avoid?: Action | null, seed = Math.random()): Think {
  const me = st.turn;
  const acts = order(st, legalActions(st));
  if (acts.length === 1) return { action: acts[0], depth: 0, score: 0, nodes: 0 };
  const rnd = mulberry(Math.floor(seed * 2 ** 31));
  const maxDepth = level === "easy" ? 1 : level === "normal" ? 3 : 5;
  const budget = level === "easy" ? 200 : level === "normal" ? 900 : 2400;
  const ctx: Ctx = { deadline: performance.now() + budget, nodes: 0 };
  const penalty = (a: Action) =>
    avoid && a.k === "move" && avoid.k === "move" && a.uid === avoid.uid && a.x === avoid.x && a.y === avoid.y ? 0.8 : 0;

  let scored = acts.map((a) => ({ a, v: evaluate(apply(st, a), me) - penalty(a) }));
  let reached = 1;
  for (let d = 2; d <= maxDepth; d++) {
    try {
      const next: { a: Action; v: number }[] = [];
      let alpha = -Infinity;
      // 前回の結果の良い順に読む(枝刈りが効く)
      for (const { a } of [...scored].sort((p, q) => q.v - p.v)) {
        const v = -negamax(apply(st, a), d - 1, -Infinity, -alpha + 0.001, ctx) - penalty(a);
        next.push({ a, v });
        if (v > alpha) alpha = v;
      }
      scored = next;
      reached = d;
      if (scored.some((s) => s.v > WIN / 2)) break;
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      break;
    }
  }
  const noise = level === "easy" ? 3.5 : level === "normal" ? 0.35 : 0.05;
  scored = scored.map((s) => ({ a: s.a, v: s.v + (rnd() - 0.5) * noise }));
  scored.sort((p, q) => q.v - p.v);
  let pick = scored[0];
  if (level === "easy" && rnd() < 0.25) pick = scored[Math.floor(rnd() * Math.min(4, scored.length))];
  return { action: pick.a, depth: reached, score: pick.v, nodes: ctx.nodes };
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
