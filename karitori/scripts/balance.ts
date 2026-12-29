// 進み具合を測るボット。人の代わりに畑を刈り、買えるものを買って、エンディングまでの時間を出す
// 使い方: node scripts/balance.ts [回数] [腕前 0..1]
import { newState, statsOf, canBuy, buy } from '../src/sim/state.ts';
import { NODES, costOf } from '../src/sim/tree.ts';
import { Run } from '../src/sim/run.ts';
import { drive, rng } from './bot.ts';
import { FIELDS } from '../src/sim/fields.ts';

const NIGHT = 12; // 夜の買い物にかかる時間(秒)
const LIMIT = 6 * 3600;
const EVERY = +(process.env.EVERY ?? 10);

function play(seed: number, skill: number, log: boolean) {
  const s = newState(), R = rng(seed); let sec = 0, dry = 0, maxDry = 0; const marks: string[] = [];
  while (!s.kills[4] && sec < LIMIT) {
    const r = new Run(s, statsOf(s), R); const kills = [...s.kills];
    drive(r, R, skill); sec += r.st.day + NIGHT;
    const st = r.st;
    let bought = 0;
    for (;;) { // 種は貯まり次第、コインは安いものから
      const o = NODES.filter((n) => canBuy(s, n) === 'ok').sort((a, b) => (a.seed ? 0 : costOf(a, s.levels[a.id] ?? 0)) - (b.seed ? 0 : costOf(b, s.levels[b.id] ?? 0)));
      if (!o.length) break; buy(s, o[0].id); bought++;
    }
    dry = bought ? 0 : dry + 1; maxDry = Math.max(maxDry, dry);
    for (let f = 0; f < 5; f++) if (!kills[f] && s.kills[f]) marks.push(`${FIELDS[f].name} ${(sec / 60).toFixed(0)}分(${s.days}日目)`);
    // 倒せる見込みのある、いちばん先の畑へ
    s.field = s.unlocked - 1;
    if (st.power * 8 < [1, 9, 70, 2600, 50000][s.field] && s.field > 0) s.field--;
    if (log && s.days % EVERY === 0) console.log(`${(sec / 60).toFixed(1).padStart(5)}分 ${String(s.days).padStart(3)}日 畑${s.field + 1} 日銭${r.coins.toExponential(1)} 刈${r.cutCount} 切${st.power.toExponential(1)} 値×${st.value.toFixed(1)} 日${st.day}s 種${s.seeds} ぬし${s.gauge.map((g, i) => s.kills[i] ? '済' : (g / FIELDS[i].gauge * 100 | 0) + '%').join(' ')}`);
  }
  const bought = NODES.filter((n) => (s.levels[n.id] ?? 0) >= n.max).length;
  return { min: sec / 60, days: s.days, marks, maxDry, full: bought + '/' + NODES.length, done: !!s.kills[4] };
}
const n = +(process.argv[2] ?? 3), skill = +(process.argv[3] ?? 0.5);
for (let i = 0; i < n; i++) { const r = play(100 + i, skill, i === 0 && n < 3); console.log(`${r.done ? 'クリア' : '時間切れ'} ${r.min.toFixed(0)}分 / ${r.days}日 / 買えない日が最長${r.maxDry}連続 / 最大まで${r.full}\n   ${r.marks.join(' → ')}`); }
