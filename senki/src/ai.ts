// CPU の思考: 出陣の候補(手札の種類 × 列 + 様子見)を、相手の返し手まで読んで選ぶ。
import { apply, DEFS, legalActions, relRow, siegeDamage, ROWS, CASTLE_HP, type Action, type Side, type State } from "./rules.ts";

export type Level = "easy" | "normal" | "hard";

const WIN = 100000;

export function evaluate(st: State, me: Side): number {
  if (st.winner !== null) return st.winner === -1 ? 0 : st.winner === me ? WIN : -WIN;
  let score = 0;
  for (const s of [0, 1] as Side[]) {
    const sign = s === me ? 1 : -1;
    // 城の体力は減るほど重い
    const c = st.castle[s];
    score += sign * (c * 4 + (c <= 6 ? (c - 6) * 3 : 0));
    for (const t of st.hands[s]) score += sign * DEFS[t].cost * 0.5;
    for (const w of st.waits[s]) score += sign * DEFS[w.t].cost * (0.45 - w.n * 0.05);
  }
  for (const u of st.units) {
    const sign = u.s === me ? 1 : -1;
    const def = DEFS[u.t];
    const r = relRow(u.s, u.y);
    let v = def.cost * (0.4 + 0.6 * (u.hp / u.mhp)) + u.atk * 1.2;
    // 敵陣に近いほど城を脅かす(前が空いていればなおさら)
    let open = true;
    for (let y = u.y + (u.s === 0 ? 1 : -1); y >= 0 && y < ROWS; y += u.s === 0 ? 1 : -1)
      if (st.units.some((o) => o.x === u.x && o.y === y && o.s !== u.s)) {
        open = false;
        break;
      }
    v += r * 0.35 + (open ? siegeDamage(st, u) * (0.25 + r * 0.12) : 0);
    if (u.poison) v -= 0.6;
    if (u.shield) v += 0.8;
    score += sign * v;
  }
  return score;
}

/** 読む候補を絞る(1 手先の評価の良い順)。 */
function ranked(st: State, me: Side, n: number): { a: Action; st: State; v: number }[] {
  const out = legalActions(st).map((a) => {
    const nx = apply(st, a);
    return { a, st: nx, v: evaluate(nx, me) };
  });
  out.sort((p, q) => q.v - p.v);
  return out.slice(0, n);
}

/** 相手が最善を返したあとの評価(depth が残れば自分の次の手も読む)。 */
function reply(st: State, me: Side, depth: number, width: number, ctx: Ctx): number {
  ctx.nodes++;
  if (st.winner !== null || depth <= 0) return evaluate(st, me);
  const meToMove = st.turn === me;
  const opts = ranked(st, st.turn, width);
  let best = meToMove ? -Infinity : Infinity;
  for (const o of opts) {
    if (performance.now() > ctx.deadline) break;
    const v = depth > 1 ? reply(o.st, me, depth - 1, Math.max(4, width - 4), ctx) : evaluate(o.st, me);
    best = meToMove ? Math.max(best, v) : Math.min(best, v);
  }
  return best === Infinity || best === -Infinity ? evaluate(st, me) : best;
}

interface Ctx {
  deadline: number;
  nodes: number;
}

export interface Think {
  action: Action;
  depth: number;
  score: number;
  nodes: number;
}

export function think(st: State, level: Level, _avoid?: Action | null, seed = Math.random()): Think {
  const me = st.turn;
  const rnd = mulberry(Math.floor(seed * 2 ** 31));
  const depth = level === "easy" ? 0 : level === "normal" ? 1 : 2;
  const width = level === "easy" ? 60 : level === "normal" ? 14 : 12;
  const budget = level === "easy" ? 150 : level === "normal" ? 700 : 1800;
  const ctx: Ctx = { deadline: performance.now() + budget, nodes: 0 };
  const first = ranked(st, me, width);
  let scored = first.map((o) => ({ a: o.a, v: o.v }));
  if (depth > 0) scored = first.map((o) => ({ a: o.a, v: reply(o.st, me, depth, 10, ctx) }));
  const noise = level === "easy" ? 6 : level === "normal" ? 0.8 : 0.1;
  scored = scored.map((s) => ({ a: s.a, v: s.v + (rnd() - 0.5) * noise }));
  scored.sort((p, q) => q.v - p.v);
  let pick = scored[0];
  if (level === "easy" && rnd() < 0.3) pick = scored[Math.floor(rnd() * Math.min(5, scored.length))];
  return { action: pick.a, depth: depth + 1, score: pick.v, nodes: ctx.nodes };
}

export const castleRatio = (st: State, s: Side) => st.castle[s] / CASTLE_HP;

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
