import { h, svg, tide, line, tokenInfo, openPop, calm } from '../ui.js';
import { compose as put } from '../../engine/morph.js';
import { kana } from '../../engine/phon.js';

const LINES = [
  ['rise tide:s , sink word.PL:s .', '潮が満ち、ことばは沈む。'],
  ['return tide:s , open road:s .', '潮が帰れば、道がひらく。'],
  ['see.EBB I:s light:o on flat:g .', '干潟の上に、光を見た。'],
  ['write.EBB they_dry:s story:o in sand:g .', '先祖たちは、砂に物語を書いた。'],
  ['wait.FLOW I:s you:o until return tide:s .', '潮が戻るまで、あなたを待っている。'],
].map((x, i) => i === 3 ? ['write.EBB.HEAR they_dry:s story:o in sand:g .', '先祖たちは、砂に物語を書いたという。'] : x);

const TIDES = [['', '憩い', '潮止まり。いつものこと'], ['FLOW', '満ち', '寄せてくる。いま、これから'], ['EBB', '引き', '去っていった。もう起きた']];
const EVIDS = [['', '見た', 'この目で'], ['HEAR', '聞いた', '人の口から'], ['TRACE', '跡', 'のこった跡から'], ['DREAM', '夢', '思い、願い']];
const JA = {
  '': { '': '舟は帰る。', HEAR: '舟は帰るそうだ。', TRACE: '舟は帰るらしい。', DREAM: '舟が帰るなら。' },
  FLOW: { '': '舟が帰ってくる。', HEAR: '舟が帰ってくるそうだ。', TRACE: '舟が帰ってくるらしい。', DREAM: '舟が帰ってきますように。' },
  EBB: { '': '舟は帰った。', HEAR: '舟は帰ったそうだ。', TRACE: '舟は帰ったらしい。', DREAM: '舟が帰っていたなら。' },
};

function scene() { // 地平線の高床の家と、伏せた舟
  const hut = (x, s, w = 1) => svg('g', { transform: `translate(${x} 200) scale(${s})` },
    svg('path', { d: `M${-26 * w} -34H${26 * w}L${21 * w} -62H${-21 * w}Z`, class: 'hut' }), svg('path', { d: `M${-33 * w} -60Q0 -92 ${33 * w} -60Z`, class: 'roof' }),
    svg('path', { d: `M${-22 * w} -34V0M${-7 * w} -34V0M${8 * w} -34V0M${22 * w} -34V0M${-22 * w} -4L${8 * w} -32`, class: 'leg' }), svg('path', { d: `M${-5 * w} -54h9v10h-9Z`, class: 'lamp' }));
  return svg('svg', { viewBox: '0 0 1200 200', preserveAspectRatio: 'xMidYMax slice', class: 'scene', 'aria-hidden': 'true' },
    svg('circle', { cx: 905, cy: 118, r: 38, class: 'orb' }),
    svg('path', { d: 'M0 200V176Q90 150 190 168T400 182Q520 160 640 184T880 178Q1010 150 1110 170T1200 164V200Z', class: 'far' }),
    svg('path', { d: 'M700 200V192Q800 178 900 190T1200 184V200Z', class: 'mid' }),
    hut(660, .72), hut(716, .9, 1.25), hut(784, .66), hut(842, .5), hut(452, .42),
    svg('path', { d: 'M684 160H748M744 154L792 166', class: 'leg' }),
    svg('path', { d: 'M560 188Q592 204 630 186L622 198Q592 208 568 198Z', class: 'roof' }));
}
const wave = () => svg('svg', { viewBox: '0 0 2400 40', preserveAspectRatio: 'none', class: 'wave', 'aria-hidden': 'true' },
  svg('path', { d: 'M0 40V20' + Array.from({ length: 8 }, () => 'q75 -20 150 0t150 0').join('') + 'V40Z', class: 'body' }),
  svg('path', { d: 'M0 20' + Array.from({ length: 8 }, () => 'q75 -20 150 0t150 0').join(''), class: 'foam' }));

function hero(ctx) {
  const words = h('div.carved', { lang: 'x-tiloven', translate: 'no' }), sea = h('div.sea', { 'aria-hidden': 'true' }, wave());
  const ro = h('p.ro'), ja = h('p.ja'); let n = 0;
  function show() {
    const r = put(ctx.lex, LINES[n][0]);
    words.replaceChildren(...r.tokens.filter(k => !k.punct).map(k => h('button', { type: 'button', ariaLabel: `${k.surface} ${k.gloss}`, onclick(e) { openPop(e.currentTarget, tokenInfo(ctx, k)); } }, tide(k.surface))));
    ro.textContent = r.text; ja.textContent = LINES[n][1];
  }
  const next = () => { n = (n + 1) % LINES.length; show(); };
  show();
  const LOW = 7000, UP = 5200, TOP = 900, DOWN = 5600, ALL = LOW + UP + TOP + DOWN;
  const ease = x => x * x * (3 - 2 * x); let t = 0, last = 0, raf = 0, turned = false, run = !calm(), seen = true;
  const level = y => { sea.style.transform = `translateY(${(1 - y) * 100}%)`; };
  level(.1);
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(60, now - last); last = now;
    if (!run || !seen || document.querySelector('.carved [data-open]')) return;
    t = (t + dt) % ALL; let y = .1;
    if (t < LOW) turned = false;
    else if (t < LOW + UP) y = .1 + .95 * ease((t - LOW) / UP);
    else if (t < LOW + UP + TOP) { y = 1.05; if (!turned) { turned = true; next(); } }
    else y = .1 + .95 * (1 - ease((t - LOW - UP - TOP) / DOWN));
    level(y);
  }
  raf = requestAnimationFrame(tick);
  const btn = h('button.quiet', { type: 'button', onclick() { if (calm()) return next(); if (t < LOW) t = LOW; else if (t > LOW + UP) t = 0; run = true; hold.textContent = '潮を止める'; } }, '次の潮を呼ぶ');
  const hold = h('button.quiet', { type: 'button', hidden: calm(), onclick() { run = !run; hold.textContent = run ? '潮を止める' : '潮を動かす'; } }, '潮を止める');
  const el = h('section.shore', null,
    h('div.sky', null, scene(), h('div.say-title', null, h('h1', null, '日に二度、陸が沈む国のことば'), h('p', null, '砂の文字にさわると、読みと意味が出ます。'))),
    h('div.flat', null, words, sea),
    h('div.reading', null, h('div', null, ro, ja), h('div.row', null, ctx.canSpeak && h('button.quiet', { type: 'button', onclick: () => ctx.speak(ro.textContent) }, '聞く'), btn, hold)));
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); io.observe(el);
  return [el, () => { cancelAnimationFrame(raf); io.disconnect(); }];
}

function tideDemo(ctx) {
  let a = 'EBB', b = ''; const out = h('div', { 'aria-live': 'polite' }), g1 = h('div.pick3'), g2 = h('div.pick4');
  const draw = () => {
    const f = ['return', a, b].filter(Boolean).join('.');
    out.replaceChildren(line(ctx, `${f} boat:s .`, JA[a][b], { size: 'big' }));
    g1.replaceChildren(...TIDES.map(([v, l, d]) => card(v === a, l, d, () => { a = v; draw(); })));
    g2.replaceChildren(...EVIDS.map(([v, l, d]) => card(v === b, l, d, () => { b = v; draw(); })));
  };
  const card = (on, l, d, f) => h('button.choice', { type: 'button', 'aria-pressed': String(on), onclick: f }, h('b', null, l), h('span', null, d));
  draw();
  return h('section.band.b-tide', null, h('div.wrap.two', null, h('div.lead', null, h('h2', null, '過去も未来もない。あるのは潮だけ'),
    h('p', null, '動詞は時制のかわりに、満ち・引き・憩いで語ります。そのあとに、どうしてそれを知っているのかを必ず添えます。見たのか、聞いたのか、跡から分かったのか、思っているだけなのか。')),
  h('div.demo', null, out, h('p.lab', null, '潮'), g1, h('p.lab', null, '確かさ'), g2)));
}
function classDemo(ctx) {
  let dead = false; const out = h('div', { 'aria-live': 'polite' }), btn = h('button.main', { type: 'button', onclick() { dead = !dead; draw(); } });
  function draw() {
    out.replaceChildren(line(ctx, `sing grandmother:s${dead ? '!dry' : ''} I:g song:o .`, dead ? '祖母は歌を歌う。(祖母はもういない)' : '祖母は歌を歌う。', { size: 'big' }));
    btn.textContent = dead ? 'na に戻す' : 'na を te に移す';
  }
  draw();
  return h('section.band.b-class', null, h('div.wrap.two', null, h('div.lead', null, h('h2', null, '亡くなった人は、「息」から「乾」へ移る'),
    h('p', null, '名詞はみな、息・濡・乾のどれかに属し、前に立つ小さな標がそれを示します。人は「息」。亡くなると、残るものの類「乾」になります。葬儀の日、家族がはじめて te と声に出します。')),
  h('div.demo', null, out, btn)));
}
function sunk(ctx) {
  const rows = ['water', 'boat', 'child', 'hand', 'road', 'fire'].filter(i => ctx.lex.map.has(i)).map(id => { const one = ctx.lex.form(id), pl = ctx.lex.form(id, ['PL']), st = ctx.lex.stem(id); const lost = /[ptk]$/.test(st) ? st.at(-1) : ''; return { id, one, pl, lost, ja: ctx.lex.get(id).ja[0] }; }).filter(r => r.lost).slice(0, 4);
  return h('section.band.b-sunk', null, h('div.wrap', null, h('div.lead', null, h('h2', null, '沈んでいる音がある'),
    h('p', null, 'ひとりでいるとき、語のおわりの音は水の下に隠れています。語尾がつくと浮かび上がり、その途中で姿を変えます。')),
  h('div.sunks', null, rows.map(r => h('button.sunkw', { type: 'button', onclick: () => ctx.openWord(r.id) }, h('span.one', null, r.one, h('i', null, r.lost)), h('span.pl', null, r.pl), h('span.sub', null, `${r.ja}(${kana(r.one)} → ${kana(r.pl)})`))))));
}
function doors(ctx) {
  const d = [['learn', '入門', 'はじめの一文から', `${ctx.lessons.length} 課`], ['dictionary', '辞書', '日本語からも、かなからも', `${ctx.words.length.toLocaleString()} 語`], ['read', '読み物', '昔話、手紙、ラジオ、歌', `${ctx.texts.length} 篇`],
    ['compose', '組み立て', '語を選ぶと文になる', ''], ['grammar', '文法書', '決まりを順に読む', ctx.grammar.length ? `${ctx.grammar.length} 章` : '']];
  return h('section.band.b-doors', null, h('div.wrap', null, h('h2', null, 'どこから入りますか'), h('div.doors', null, d.map(([v, t, s, n]) => h('a', { href: '#' + v }, h('b', null, t), h('span', null, s), h('em', null, n))))));
}
export default { id: 'home', title: '入口', render(root, ctx) {
  const [el, stop] = hero(ctx); root.append(el, tideDemo(ctx), classDemo(ctx), sunk(ctx), doors(ctx)); return stop;
} };
