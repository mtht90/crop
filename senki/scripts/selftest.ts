// ルールと CPU の自己対戦テスト: node --experimental-strip-types scripts/selftest.ts [games] [level] [mode]
// mode: starter(初期部隊同士) / random(全カードからランダム編成)
import { apply, legalActions, newGame, FACTIONS, CASTLE_HP, type GameEvent, type State, type Army } from "../src/rules.ts";
import { think, type Level } from "../src/ai.ts";
import { STARTERS, autoArmy, factionPool, armyCost } from "../src/decks.ts";

const games = Number(process.argv[2] ?? 6);
const level = (process.argv[3] ?? "easy") as Level;
const mode = process.argv[4] ?? "starter";
const res: Record<string, number> = {};
const evc: Record<string, number> = {};
let plies = 0, maxThink = 0, firstWins = 0;
for (let g = 0; g < games; g++) {
  let armies: [Army, Army];
  if (mode === "random") {
    const f = [FACTIONS[g % FACTIONS.length], FACTIONS[(g * 3 + 1) % FACTIONS.length]];
    armies = [autoArmy({ name: f[0], pool: factionPool(f[0]), budget: 40 }), autoArmy({ name: f[1], pool: factionPool(f[1]), budget: 40 })];
  } else {
    armies = g % 2 ? [STARTERS.undead, STARTERS.kingdom] : [STARTERS.kingdom, STARTERS.undead];
  }
  let st: State = newGame(armies, 0);
  while (st.winner === null) {
    const t0 = performance.now();
    if (!legalActions(st).length) throw new Error("no actions");
    const r = think(st, level);
    maxThink = Math.max(maxThink, performance.now() - t0);
    const ev: GameEvent[] = [];
    st = apply(st, r.action, ev);
    for (const e of ev) {
      const k = e.e === "strike" && e.effect ? "fx:" + e.effect : e.e === "skill" ? "skill:" + e.fx : e.e;
      evc[k] = (evc[k] ?? 0) + 1;
    }
    const seen = new Set<number>();
    for (const u of st.units) {
      const k = u.y * 5 + u.x;
      if (seen.has(k)) throw new Error("two units on one cell");
      seen.add(k);
      if (u.hp <= 0 || u.hp > u.mhp) {
        console.log(JSON.stringify(r.action), JSON.stringify(ev));
        throw new Error("bad hp " + u.t + " " + u.hp + " uid " + u.uid);
      }
    }
    for (const s of [0, 1] as const) {
      const total = st.hands[s].length + st.waits[s].length + st.units.filter((u) => u.s === s && !u.token).length;
      if (total !== armies[s].board.filter(Boolean).length + armies[s].hand.length + 1) throw new Error("card count changed");
      if (st.castle[s] < 0 || st.castle[s] > CASTLE_HP) throw new Error("bad castle");
    }
  }
  plies += st.ply;
  if (st.winner === 0) firstWins++;
  const w = st.winner === -1 ? "draw" : st.names[st.winner as 0 | 1];
  res[w] = (res[w] ?? 0) + 1;
  console.log(`game ${g + 1}: ${armies[0].name}(${armyCost(armies[0])}) vs ${armies[1].name}(${armyCost(armies[1])}) -> ${w} in ${st.ply} plies, castle ${st.castle}, kills ${st.kills}`);
}
console.log(res, "first-player wins", firstWins, "avg plies", (plies / games).toFixed(1), "max think ms", maxThink.toFixed(0));
console.log(evc);
