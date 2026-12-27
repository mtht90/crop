// 遊び方のちがう自動プレイヤーで釣り合いを見る: node sim.mjs [名前の一部]
import './core.js';
const { W, H, HEAL, ASH, Game, power, throwOf } = globalThis.Nazoru;
const NEAR = Array.from({ length: W * H }, (_, a) => Array.from({ length: W * H }, (_, b) => b).filter(b => Game.prototype.near(a, b)));
let looks = 0, loops = 0, bombLoops = 0;
function choose(g, o) { // ランダムに線を引いてみて、いちばん良いもの
  let best = null, bv = 0, loop = false, bl = false;
  for (let s = 0; s < W * H; s++) if (g.grid[s].c !== ASH) for (let k = 0; k < 14; k++) {
    const c = [s], col = g.grid[s].c;
    while (c.length < o.cap) {
      const nx = NEAR[c[c.length - 1]].filter(b => g.grid[b].c === col && !c.includes(b));
      if (!nx.length) break;
      c.push(nx[Math.random() * nx.length | 0]);
      if (c.length < 3) continue;
      const inner = g.inside(c), on = c.filter(i => g.grid[i].bomb), all = [...on, ...inner.filter(i => g.grid[i].bomb)];
      if (inner.length) { loop = true; if (all.length) bl = true; }
      const hurt = i => { const b = g.grid[i].bomb; return b.dmg * (b.t < 6 ? 2.5 : 1); };
      let v = col === HEAL ? (g.hp < 60 ? power(c.length) * 1.5 : 2) : power(c.length);
      if (o.bomb) v += (inner.length ? all : on).reduce((s, i) => s + hurt(i), 0);
      if (o.loop && inner.length) v += throwOf(all.length) * 1.3;
      if (v > bv) { bv = v; best = [...c]; }
    }
  }
  looks++; loops += loop; bombLoops += bl; return best;
}
function play(o) {
  const g = new Game();
  while (!g.over && g.clock < 500) {
    let lost = false; const run = s => { for (; s > 0 && !g.over; s -= .02) if (g.step(.02)?.lost) lost = true; };
    const c = choose(g, o); if (!c) { run(.3); continue; } run((o.think ?? .9) + c.length * .06);
    for (const i of c) { if (lost || g.over) break; g.touch(i); run(o.per ?? .16); }
    if (!lost) g.release();
  }
  return g;
}
const N = 30, avg = (a, f) => a.length ? (a.reduce((s, g) => s + f(g), 0) / a.length).toFixed(1) : '-';
for (const [name, o] of Object.entries({
  '短く(4個まで・爆弾優先)': { cap: 4, bomb: 1 }, '長さだけ(爆弾無視)': { cap: 36 }, '長く+爆弾を消す': { cap: 36, bomb: 1 },
  '長く+輪で返す': { cap: 36, bomb: 1, loop: 1 }, '初心者(遅い・7個まで)': { cap: 7, bomb: 1, think: 2, per: .24 },
})) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  looks = loops = bombLoops = 0;
  const r = Array.from({ length: N }, () => play(o)), w = r.filter(g => g.over === 'win');
  console.log(name, '| 勝率', (w.length / N * 100).toFixed(0) + '%', '| 秒', avg(w, g => g.clock), '| 到達', avg(r, g => g.stage + 1),
    '| 返した', avg(r, g => g.thrown), '| 被弾', avg(r, g => g.hits), `| 輪あり盤面 ${(loops / looks * 100).toFixed(0)}% 爆弾入り ${(bombLoops / looks * 100).toFixed(0)}%`);
}
