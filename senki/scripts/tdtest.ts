// タワーディフェンスの CPU 同士の試験: node --experimental-strip-types scripts/tdtest.ts [games] [level]
import { Battle, MATCH_TIME, OVERTIME, type Level } from "../src/td.ts";
import { FACTIONS, DEFS } from "../src/rules.ts";
import { autoArmy, factionPool } from "../src/decks.ts";

const games = Number(process.argv[2] ?? 20);
const level = (process.argv[3] ?? "normal") as Level;
let w = [0, 0, 0], time = 0, ot = 0, crowns = 0, three = 0, towers = 0, troops = 0, promos = 0, skills = 0, castleEnd = 0, maxMs = 0;
const byFac: Record<string, [number, number]> = {};
for (let g = 0; g < games; g++) {
  const f = [FACTIONS[g % 8], FACTIONS[(g * 3 + 1) % 8]];
  const armies = [autoArmy({ name: f[0], pool: factionPool(f[0]), budget: 40 }), autoArmy({ name: f[1], pool: factionPool(f[1]), budget: 40 })] as const;
  const b = new Battle([armies[0], armies[1]], { seed: g + 1, cpu: [level, level] });
  while (b.winner === null) {
    const t0 = performance.now();
    b.step(0.1);
    maxMs = Math.max(maxMs, performance.now() - t0);
    for (const e of b.events) {
      if (e.e === "spawn") { const u = b.byId(e.id); if (u?.kind === "troop") troops++; }
      if (e.e === "promote") promos++;
      if (e.e === "crown") towers++;
      if (e.e === "overtime") ot++;
      if (e.e === "skill") skills++;
    }
    b.events.length = 0;
    for (const u of b.ents) if (!Number.isFinite(u.hp) || !Number.isFinite(u.x) || !Number.isFinite(u.z)) throw new Error("NaN " + u.t);
    if (b.t > MATCH_TIME + OVERTIME + 5) throw new Error("no end");
  }
  w[b.winner === -1 ? 2 : b.winner]++;
  time += b.t;
  crowns += b.crowns[0] + b.crowns[1];
  if (Math.max(...b.crowns) === 3) three++;
  for (const s of [0, 1]) { byFac[f[s]] ??= [0, 0]; byFac[f[s]][1]++; if (b.winner === s) byFac[f[s]][0]++; }
}
console.log(`games ${games} level ${level}: side0 ${w[0]} side1 ${w[1]} draw ${w[2]} avgTime ${(time / games).toFixed(0)}s overtime ${ot} crowns/game ${(crowns / games).toFixed(1)} 3crown ${three}`);
console.log(`per game: fortsFallen ${(towers / games).toFixed(1)} troops ${(troops / games).toFixed(1)} promotions ${(promos / games).toFixed(1)} skills ${(skills / games).toFixed(1)} maxStepMs ${maxMs.toFixed(1)}`);
console.log(Object.entries(byFac).map(([k, [a, n]]) => `${k} ${a}/${n}`).join("  "));
void DEFS;
