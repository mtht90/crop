// ルールと CPU の自己対戦テスト: node --experimental-strip-types scripts/selftest.ts [games] [level] [mode]
// mode: starter(初期部隊同士) / random(全カードからランダム編成)
import { apply, legalActions, maxHp, FACTIONS, type GameEvent, type State, type Action, type Army } from "../src/rules.ts";
import { think, type Level } from "../src/ai.ts";
import { STARTERS, autoArmy, factionPool, armyCost } from "../src/decks.ts";

const games = Number(process.argv[2] ?? 6);
const level = (process.argv[3] ?? "easy") as Level;
const mode = process.argv[4] ?? "starter";
const res: Record<string, number> = {};
const evc: Record<string, number> = {};
let plies = 0, maxThink = 0;
for (let g = 0; g < games; g++) {
  let armies: [Army, Army];
  if (mode === "random") {
    const f = [FACTIONS[g % FACTIONS.length], FACTIONS[(g * 3 + 1) % FACTIONS.length]];
    armies = [autoArmy({ name: f[0], pool: factionPool(f[0]), budget: 40 }), autoArmy({ name: f[1], pool: factionPool(f[1]), budget: 40 })];
  } else {
    armies = g % 2 ? [STARTERS.undead, STARTERS.kingdom] : [STARTERS.kingdom, STARTERS.undead];
  }
  let st: State = (await import("../src/rules.ts")).newGame(armies, 0);
  const last: (Action | null)[] = [null, null];
  while (st.winner === null) {
    const t0 = performance.now();
    if (!legalActions(st).length) throw new Error("no actions");
    const r = think(st, level, last[st.turn]);
    maxThink = Math.max(maxThink, performance.now() - t0);
    const ev: GameEvent[] = [];
    const mover = st.turn;
    st = apply(st, r.action, ev);
    last[mover] = r.action;
    for (const e of ev) {
      const k = e.e === "strike" && e.effect ? "fx:" + e.effect : e.e;
      evc[k] = (evc[k] ?? 0) + 1;
    }
    const seen = new Set<number>();
    for (const u of st.units) {
      const k = u.y * 5 + u.x;
      if (seen.has(k)) throw new Error("two units on one cell");
      seen.add(k);
      if (u.hp <= 0 || u.hp > maxHp(u)) {
        console.log(JSON.stringify(r.action), JSON.stringify(ev));
        throw new Error("bad hp " + u.t + " " + u.hp + " uid " + u.uid);
      }
    }
  }
  plies += st.ply;
  const w = st.winner === -1 ? "draw" : st.names[st.winner as 0 | 1];
  res[w] = (res[w] ?? 0) + 1;
  console.log(`game ${g + 1}: ${armies[0].name}(${armyCost(armies[0])}) vs ${armies[1].name}(${armyCost(armies[1])}) -> ${w} in ${st.ply} plies (kills ${st.kills})`);
}
console.log(res, "avg plies", (plies / games).toFixed(1), "max think ms", maxThink.toFixed(0));
console.log(evc);
