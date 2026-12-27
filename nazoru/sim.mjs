// 遊び方のちがう自動プレイヤーを戦わせて、欲張り・早切り・カウンターの釣り合いを見る: node sim.mjs
import './core.js';
const { W, H, HEAL, RULE, Game } = globalThis.Nazoru;
function paths(g, cap) { // 色ごとに、見つけられたいちばん長い道
  const best = [[], [], [], []]; let budget = 6000;
  const go = p => {
    const c = g.grid[p[0]].c;
    if (p.length > best[c].length) best[c] = [...p];
    if (p.length >= cap || --budget % 170 === 0) return;
    for (let b = 0; b < W * H; b++)
      if (budget > 0 && !p.includes(b) && g.grid[b].c === c && g.near(b, p[p.length - 1])) { p.push(b); go(p); p.pop(); }
  };
  for (let s = 0; s < W * H; s++) { budget = 160; go([s]); }
  return best;
}
// cap: 狙う長さ, counter: 直前まで待つか, think: 考える秒, per: 1個なぞる秒
function play({ cap, counter, think = .8, per = .16, seenMul = .06 }) {
  const g = new Game();
  while (!g.over && g.clock < 600) {
    const b = paths(g, cap), atk = b.slice(0, 3).sort((x, y) => y.length - x.length)[0];
    const path = (g.hp < 55 && b[HEAL].length >= 4) || atk.length < 3 ? b[HEAL] : atk;
    let wait = think + path.length * seenMul, lost = false;
    const run = s => { for (; s > 0 && !g.over; s -= .02) if (g.step(.02)?.lost) lost = true; };
    run(wait); lost = false;
    for (const i of path) { if (lost || g.over) break; g.touch(i); run(per); }
    if (lost || g.over) continue;
    if (counter && path.length >= RULE.counterMin && g.time - g.t < 3)
      while (!g.danger && !lost && !g.over) run(.02);
    if (counter && g.danger) run(.25);
    if (!lost) g.release();
  }
  return g;
}
const N = 40;
for (const [name, o] of Object.entries({
  '早切り(4個まで)': { cap: 4 }, 'ほどほど(6個まで)': { cap: 6 }, '欲張り(上限なし)': { cap: 36 },
  'ほどほど+カウンター': { cap: 6, counter: true }, '欲張り+カウンター': { cap: 36, counter: true },
  '初心者(遅い・7個)': { cap: 7, think: 1.6, per: .24 },
})) {
  const r = Array.from({ length: N }, () => play(o)), w = r.filter(g => g.over === 'win');
  const avg = (a, f) => a.length ? (a.reduce((s, g) => s + f(g), 0) / a.length).toFixed(1) : '-';
  console.log(name, '| 勝率', (w.length / N * 100).toFixed(0) + '%', '| クリア秒', avg(w, g => g.clock),
    '| 到達', avg(r, g => g.stage + 1), '| カウンター', avg(r, g => g.counters), '| 被弾', avg(r, g => g.hits));
}
