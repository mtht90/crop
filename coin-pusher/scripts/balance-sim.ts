// ヘッドレスでステージを回して、1 投下あたりの得点と処理時間を測る。
// 使い方: npm run sim -- [stages] [dropInterval]
import { initRapier } from '../src/sim/physics.ts';
import { Game } from '../src/sim/game.ts';
import type { CoinId } from '../src/sim/coins.ts';
import type { CharmId } from '../src/sim/charms.ts';

const stages = Number(process.argv[2] ?? 3);
const interval = Number(process.argv[3] ?? 0.45);
const build = process.argv[4] ?? 'starter';

const R = await initRapier();
const g = new Game(R, new Set(['stage4', 'stage7', 'win']), 1234);
g.newRun(0, 42);
if (build === 'mid') {
  const add: CoinId[] = ['gold', 'gold', 'fever', 'lucky', 'magnet', 'split', 'silver', 'silver'];
  g.run.bag.push(...add);
  g.run.levels.silver = 2;
  g.run.charms.push(...(['sideWall', 'bronzePride'] as CharmId[]));
}
g.fillField();
let t0 = performance.now();
g.warmupSteps(420);
console.log(`warmup ${(performance.now() - t0).toFixed(0)}ms, coins=${g.coins.size}`);

for (let s = 0; s < stages; s++) {
  g.startStage();
  let tDrop = 0;
  let steps = 0;
  let scored = 0, lost = 0, checker = 0, slotWins = 0;
  t0 = performance.now();
  while (g.phase === 'play' || g.phase === 'settle') {
    g.update(1 / 60);
    steps++;
    tDrop += 1 / 60;
    if (g.phase === 'play' && tDrop >= interval) {
      tDrop = 0;
      g.drop((Math.random() - 0.5) * 7.5);
    }
    for (const e of g.events) {
      if (e.t === 'score') scored++;
      if (e.t === 'lost') lost++;
      if (e.t === 'checker') checker++;
      if (e.t === 'slotEnd' && e.spin.win) slotWins++;
    }
    g.events.length = 0;
    if (steps > 60 * 120) break;
  }
  const ms = performance.now() - t0;
  const st = g.stage;
  console.log(
    `stage ${g.run.stage}: score ${st.score}/${st.quota} drops ${st.dropsUsed} scored ${scored} lost ${lost} checker ${checker} slotWins ${slotWins} ` +
      `field ${g.coins.size} | ${(ms / steps).toFixed(2)}ms/step  phase=${g.phase}`,
  );
  g.enterShop();
}
