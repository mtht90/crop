// design/page/index.html を作る。数字は、本物の値段で遊んだ計算(eco/)から
import fs from 'fs'; import { load } from './eco/model.mjs'; import { play } from './eco/now.mjs';
const D = await load(), all = [...D.NODES, ...D.FARM], C = Object.fromEntries(all.map((n) => [n.id, n.cost])), W = Object.fromEntries(D.WARES.map((w) => [w.id, [w.cost, w.up]])), { R } = play(D, C, W, { max: 160 });
const T = [
  ['素手で1つずつ', '抜いて、17m歩いて、穴へ。1日に15個ほど。じょうろの水で、次の朝の実りを育てる。'],
  ['箱で運ぶ', '遠い穴まで、まとめて運べる。抜くのはまだ1株ずつ。'],
  ['まとめて掘る', 'ひと振りで何株も抜ける。今度は、運ぶのが追いつかない。'],
  ['畑から穴までつながる', '木箱の中身をコンベアへあけるだけ。箱は手元に残り、もう穴まで歩かない。'],
  ['はじめての自動', 'ゆっくり1列ずつ抜くだけ。拾うのは自分。'],
  ['吸って、吹く', '抜くのも拾うのも、これ1つ。種まきが追いつかなくなる。'],
  ['種まきがいらない', '抜いた跡に、ひとりでに種が植わる。'],
  ['手をはなしても売れる', 'ルンバのかごを、アームがコンベアへのせる。抜くところから売るところまで、初めて全部が自動になる。'],
  ['乗って刈る', '広くなった畑を、走りながら刈りとる。'],
  ['水やりがいらない', '回りながら、まわりをぬらし続ける。'],
  ['仕事をまかせる', '日当を払って、抜く、拾う、まくをやってもらう。'],
  ['品種改良', '温室で株をかけ合わせて、もっとよい種を作る。'],
  ['農場を売る', '全部売って、ポイントを持って次の農場へ。'],
];
const G = D.GOALS, at = G.map((g) => R.findIndex((q) => q.got.includes(g))); if (at.includes(-1) || T.length !== G.length + 1) throw new Error('目標が足りない');
const rows = T.map((t, i) => { const a = i ? at[i - 1] + 1 : 0, b = i < G.length ? at[i] : R.length - 1, q = R[Math.min(a, R.length - 1)], next = G[i] && D.NODE.get(G[i]), s = q.s; return { d: q.d, t, T: Math.round(q.r.T), n: s.n, crop: D.CROPS[q.r.c].name, sold: Math.round(q.r.sold), auto: Math.round(q.r.auto * 100), inc: Math.round(q.r.inc), wait: next ? R[b].d - q.d + 1 : 0, next: next ? [next.name, next.cost] : null, tiles: s.belts * 6, robo: s.bots, arm: s.arms > 0 && s.cage > 0 }; });
fs.writeFileSync(new URL('./page/index.html', import.meta.url), fs.readFileSync(new URL('./page.src.html', import.meta.url), 'utf8').replace('/*ROWS*/', () => 'const D=[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n];'));
for (const r of rows) console.log(r.d + '日', r.t[0], '$' + r.inc, r.next?.join(' $'), r.wait + '日かかる', 'n' + r.n, 'コンベア' + r.tiles / 6, 'ルンバ' + r.robo, r.arm);
