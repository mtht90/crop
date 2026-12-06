// ルールと CPU の自己対戦テスト: node --experimental-strip-types scripts/selftest.ts [games] [level]
import { apply, newGame, legalActions, DEFS, type Faction, type GameEvent, type State, type Action } from "../src/rules.ts";
import { think, type Level } from "../src/ai.ts";

const games = Number(process.argv[2] ?? 6);
const level = (process.argv[3] ?? "easy") as Level;
const res: Record<string, number> = {};
let plies = 0, maxThink = 0, promos = 0, plagues = 0, deploys = 0;
for (let g = 0; g < games; g++) {
  const f: [Faction, Faction] = g % 2 ? ["undead", "kingdom"] : ["kingdom", "undead"];
  let st: State = newGame(f[0], f[1], 0);
  const last: (Action | null)[] = [null, null];
  while (st.winner === null) {
    const t0 = performance.now();
    const acts = legalActions(st);
    if (!acts.length) throw new Error("no actions");
    const r = think(st, level, last[st.turn]);
    maxThink = Math.max(maxThink, performance.now() - t0);
    const ev: GameEvent[] = [];
    const mover = st.turn;
    st = apply(st, r.action, ev);
    last[mover] = r.action;
    for (const e of ev) {
      if (e.e === "promote") promos++;
      if (e.e === "plague") plagues++;
      if (e.e === "deploy") deploys++;
    }
    // 整合性チェック
    const seen = new Set<number>();
    for (const u of st.units) {
      const k = u.y * 5 + u.x;
      if (seen.has(k)) throw new Error("two units on one cell");
      seen.add(k);
      if (u.hp <= 0 || u.hp > DEFS[u.t].hp) throw new Error("bad hp " + u.t + " " + u.hp);
    }
  }
  plies += st.ply;
  const w = st.winner === -1 ? "draw" : st.factions[st.winner as 0 | 1];
  res[w] = (res[w] ?? 0) + 1;
  console.log(`game ${g + 1}: ${f.join(" vs ")} -> ${w} in ${st.ply} plies (kills ${st.kills})`);
}
console.log(res, "avg plies", (plies / games).toFixed(1), "max think ms", maxThink.toFixed(0), { promos, plagues, deploys });
