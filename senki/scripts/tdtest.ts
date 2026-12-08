// タワーディフェンスの CPU 同士の試験: node --experimental-strip-types scripts/tdtest.ts [games] [level]
import { Battle, MATCH_TIME, OVERTIME, type Level } from "../src/td.ts";
import { FACTIONS, DEFS } from "../src/rules.ts";
import { autoArmy, factionPool } from "../src/decks.ts";

const games = Number(process.argv[2] ?? 20);
const level = (process.argv[3] ?? "normal") as Level;
let w = [0, 0, 0], time = 0, ot = 0, crowns = 0, three = 0, towers = 0, troops = 0, promos = 0, skills = 0, castleEnd = 0, maxMs = 0;
const byFac: Record<string, [number, number]> = {};
// マップごと: [試合数, 王冠, 延長, 村を押さえていた秒数, 動けなくなった兵]
const byMap: Record<string, number[]> = {};
let stuck = 0;
for (let g = 0; g < games; g++) {
  const f = [FACTIONS[g % 8], FACTIONS[(g * 3 + 1) % 8]];
  const armies = [autoArmy({ name: f[0], pool: factionPool(f[0]), budget: 40 }), autoArmy({ name: f[1], pool: factionPool(f[1]), budget: 40 })] as const;
  const b = new Battle([armies[0], armies[1]], { seed: g + 1, cpu: [level, level], map: process.env.MAP });
  const mp = (byMap[b.ter.def.id] ??= [0, 0, 0, 0, 0]);
  mp[0]++;
  const last = new Map<number, [number, number, number]>();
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
    if (b.vilOwner !== -1) mp[3] += 0.1;
    // 攻撃していないのに 4 秒動かない兵を数える
    for (const u of b.ents) {
      if (u.kind !== "troop") continue;
      const l = last.get(u.id);
      if (!l || Math.hypot(l[0] - u.x, l[1] - u.z) > 0.05 || u.busy) last.set(u.id, [u.x, u.z, b.t]);
      else if (b.t - l[2] > 4) { stuck++; mp[4]++; last.set(u.id, [u.x, u.z, b.t]); if (process.env.STUCK) console.log("stuck", b.ter.def.id, u.t, u.x.toFixed(2), u.z.toFixed(2)); }
    }
    for (const u of b.ents) if (!Number.isFinite(u.hp) || !Number.isFinite(u.x) || !Number.isFinite(u.z)) throw new Error("NaN " + u.t);
    if (b.t > MATCH_TIME + OVERTIME + 5) throw new Error("no end");
  }
  w[b.winner === -1 ? 2 : b.winner]++;
  time += b.t;
  crowns += b.crowns[0] + b.crowns[1];
  mp[1] += b.crowns[0] + b.crowns[1];
  if (b.t > MATCH_TIME) mp[2]++;
  if (Math.max(...b.crowns) === 3) three++;
  for (const s of [0, 1]) { byFac[f[s]] ??= [0, 0]; byFac[f[s]][1]++; if (b.winner === s) byFac[f[s]][0]++; }
}
console.log(`games ${games} level ${level}: side0 ${w[0]} side1 ${w[1]} draw ${w[2]} avgTime ${(time / games).toFixed(0)}s overtime ${ot} crowns/game ${(crowns / games).toFixed(1)} 3crown ${three}`);
console.log(`per game: fortsFallen ${(towers / games).toFixed(1)} troops ${(troops / games).toFixed(1)} promotions ${(promos / games).toFixed(1)} skills ${(skills / games).toFixed(1)} maxStepMs ${maxMs.toFixed(1)}`);
console.log(`stuck ${stuck}  ` + Object.entries(byMap).map(([k, [n, c, o, v, st]]) => `${k}: ${n} games crowns/g ${(c / n).toFixed(1)} ot ${o} vilHeld ${(v / n).toFixed(0)}s stuck ${st}`).join("  |  "));
console.log(Object.entries(byFac).map(([k, [a, n]]) => `${k} ${a}/${n}`).join("  "));
void DEFS;
