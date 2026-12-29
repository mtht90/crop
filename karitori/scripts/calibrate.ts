// 「何日目に何を買うか」の予定表から、値段・ぬしの体力・必要な刈り数を逆算する
// 使い方: node scripts/calibrate.ts  (結果を src/sim/tree.ts と src/sim/fields.ts に書きこむ)
import fs from 'node:fs';
import { newState, statsOf } from '../src/sim/state.ts';
import { NODE } from '../src/sim/tree.ts';
import { Run } from '../src/sim/run.ts';
import { drive, rng } from './bot.ts';

const PHASE = [1, 12, 30, 52, 78, 108]; // 畑ごとの始まりの日と、エンディングの日
const PLAN: Record<string, [number, number]> = {
  power1: [1, 9], value1: [1, 11], radius1: [2, 14], rate1: [3, 14], field1: [3, 11], day1: [3, 15], grow1: [4, 16], pop: [5, 18], combo: [7, 25], sunset: [8, 26],
  dens1: [9, 28], power2: [11, 29], crit: [12, 30], value2: [12, 29], gold: [14, 36], radius2: [16, 40], day2: [17, 42], grow2: [18, 40], cats: [18, 44], popPower: [18, 42], bolt: [20, 44], critMult: [22, 46], petPower: [22, 60],
  field2: [28, 46], value3: [30, 53], power3: [31, 60], rate2: [32, 60], radius3: [34, 70], rain: [34, 66], goldMult: [36, 76], chain: [36, 64],
  value4: [52, 82], tractor2: [54, 92], tornado2: [56, 90], grow3: [56, 88], field3: [58, 84], day3: [58, 90], power5: [76, 107], value5: [78, 107],
};
const SEED: [number, string][] = [[12, 'cat'], [30, 'saw'], [30, 'twin'], [52, 'tractor'], [52, 'seeds'], [78, 'power4'], [78, 'tornado'], [88, 'dog']];

const buys: { day: number; id: string; k: number }[] = [];
for (const [id, [a, b]] of Object.entries(PLAN)) { const m = NODE.get(id)!.max; for (let k = 0; k < m; k++) buys.push({ day: a + (b - a) * (m > 1 ? k / (m - 1) : 0), id, k }); }
const s = newState(), R = rng(7);
const price: Record<string, number[]> = {}; const bossHp: number[] = [], gauge: number[] = [], bossVal: number[] = [];
let cuts = 0;
for (let day = 1; day <= PHASE[5]; day++) {
  const f = PHASE.findLastIndex((p, i) => i < 5 && day >= p);
  if (f !== s.field) { s.field = f; cuts = 0; }
  s.gauge.fill(-1e9);
  const r = new Run(s, statsOf(s), R); drive(r, R, 0.5); cuts += r.cutCount;
  if (day === PHASE[f + 1] - 2) { // ぬしにつける体力 = この日の刃の力で 7 割ほど当て続けて倒せる量
    const st = r.st, dps = st.power * st.rate * (1 + st.crit * (st.critMult - 1)) * (st.twin ? 1.8 : 1);
    bossHp[f] = dps * st.day * 0.62; gauge[f] = cuts * 0.72; bossVal[f] = r.coins * 2.5;
  }
  const near = buys.filter((b) => Math.abs(b.day - day) <= 3).length / Math.min(7, day + 3);
  for (const b of buys.filter((b) => Math.floor(b.day) === day)) { (price[b.id] ??= [])[b.k] = r.coins / Math.max(0.5, near); s.levels[b.id] = b.k + 1; }
  for (const [d, id] of SEED) if (d === day) s.levels[id] = 1;
}
const nice = (v: number) => { const e = 10 ** Math.floor(Math.log10(v) - 1); return Math.round(v / e) * e; };
let tree = fs.readFileSync('src/sim/tree.ts', 'utf8');
for (const [id, p] of Object.entries(price)) {
  // log(値段) = a + b*k の最小二乗
  const n = p.length, ys = p.map(Math.log), mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b) / n;
  const b = n > 1 ? ys.reduce((a, y, k) => a + (y - my) * (k - mx), 0) / ys.reduce((a, _, k) => a + (k - mx) ** 2, 0) : 0;
  const g = Math.max(1.25, +Math.exp(b).toFixed(2)), base = nice(Math.exp(my - Math.log(g) * mx));
  tree = tree.replace(new RegExp(`(\\['${id}', .*?(?:null|'\\w+'), \\d+, )[\\d.]+, [\\d.]+,`), `$1${base}, ${g},`);
  console.log(id.padEnd(9), String(base).padStart(14), '×' + g, ' 最後', nice(base * g ** (n - 1)).toExponential(1));
}
fs.writeFileSync('src/sim/tree.ts', tree);
let i = 0; const F = fs.readFileSync('src/sim/fields.ts', 'utf8').replace(/gauge: \d+,/g, () => `gauge: ${nice(gauge[i++])},`);
let j = 0; fs.writeFileSync('src/sim/fields.ts', F.replace(/hp: \d+, value: \d+, seeds/g, () => `hp: ${nice(bossHp[j])}, value: ${nice(bossVal[j++])}, seeds`));
console.log('ぬし', bossHp.map((v) => v.toExponential(1)), '必要数', gauge.map(Math.round));
