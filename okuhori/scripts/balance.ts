// ざっくりしたプレイヤーを走らせて、完済までの時間を見る
import * as D from '../src/data.ts';
const l = D.zeroLevels(); let money = 0, t = 0, hill = 0, bag = 0, bagN = 0, trips = 0; const log: string[] = [];
let row = 0, left = D.W * D.H; const RE = D.W * D.H;
const val = (r: number) => { const T = D.TIERS[D.tierOf(r)], s = D.stats(l); return T.value * (1 - D.ORE_CHANCE + D.ORE_CHANCE * D.ORE_MULT) * s.value * (1 + 9 * s.luck) * D.hillValue(hill); };
const shop = () => { for (;;) { const c = D.UPGRADES.filter((u) => l[u.id] < u.max && D.unlocked(u, l)).map((u) => ({ u, c: D.costOf(u, l[u.id]) })).filter((x) => x.u.id === 'repay' ? money >= x.c : true).sort((a, b) => a.c - b.c)[0]; if (!c || c.c > money) return; money -= c.c; l[c.u.id]++; t += 2; log.push(`${(t / 60).toFixed(1)}分 ${c.u.name}${l[c.u.id]} -${D.yen(c.c)} (列${row} 山${hill + 1})`); if (c.u.id === 'repay') return; } };
let next = 60;
while (!l.repay && t < 4 * 3600) {
  const s = D.stats(l), hp = D.TIERS[D.tierOf(row)].hp * D.hillMult(hill), per = [1, 2.6, 5, 9][l.area];
  const hits = Math.ceil(hp / (s.power * (1 + 3 * s.crit)));
  const dt = (0.18 + hits * s.interval) / per;                       // 1ブロックあたり
  const robo = (l.robot * s.robotPower * 1.1) / hp + (l.dynamite ? Math.min(1, s.boomPower / hp) * s.boomRadius ** 3 * 1.6 / s.boomWait * 0.6 : 0); // ブロック/秒
  const n = 1 + robo * dt; t += dt; left -= n; bag += val(row); bagN += 1 * (1 - D.ORE_CHANCE) + 5 * D.ORE_CHANCE; money += val(row) * robo * dt;
  if (left <= 0) { row++; left = RE; if (row >= D.ROWS) { row = 0; hill++; } }
  if (bagN >= s.bag) { if (!l.wireless) { t += (2 * (row + 4)) / s.speed + 1; } trips++; money += bag; bag = bagN = 0; shop(); }
  if (t > next) next += 60;
}
console.log(log.join('\n')); console.log('クリア', (t / 60).toFixed(1), '分 / 納品', trips, '回');
