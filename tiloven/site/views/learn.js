import { h, add, blocks, line, tide, store, prose, speaker, modeSwitch } from '../ui.js';
import { compose, ARTICLES, CLASSES } from '../../engine/morph.js';
import { kana } from '../../engine/phon.js';

// ---- 復習: 6つの箱。当たると次の箱へ、外れると最初の箱へ ----
const DAYS = [0, 1, 3, 7, 16, 35];
const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const srs = { all: () => store.get('srs', {}), addWords(ids) { const a = srs.all(); for (const i of ids) a[i] ||= { b: 0, due: day() }; store.set('srs', a); },
  due(ctx) { const t = day(); return Object.entries(srs.all()).filter(([i, c]) => c.due <= t && ctx.lex.map.has(i)).map(x => x[0]); },
  mark(id, ok) { const a = srs.all(), c = a[id] || { b: 0 }; const b = ok ? Math.min(DAYS.length - 1, c.b + 1) : 0; a[id] = { b, due: day(DAYS[b]) }; store.set('srs', a); } };
const done = { all: () => store.get('done', {}), put(id, score) { const d = done.all(); d[id] = Math.max(d[id] || 0, score); store.set('done', d); } };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const T = [['', '憩い'], ['FLOW', '満ち'], ['EBB', '引き']], E = [['', '見た'], ['HEAR', '聞き'], ['TRACE', '跡'], ['DREAM', '夢']];

// ---- 練習。それぞれ (ctx, x, finish(ok)) → 要素 ----
const pick = (opts, right, finish, cls = '') => { const box = h('div.answers', { class: cls }); let used = false;
  opts.forEach(o => box.append(h('button.ans', { type: 'button', onclick(e) { if (used) return; used = true; const ok = right(o); e.currentTarget.classList.add(ok ? 'ok' : 'ng'); [...box.children].forEach((b, i) => { b.disabled = true; if (right(opts[i])) b.classList.add('ok'); }); finish(ok); } }, o.view))); return box; };
const KIND = {
  order(ctx, x, finish) {
    const r = compose(ctx.lex, x.t), goal = r.tokens.filter(k => !k.punct).map(k => k.surface), out = h('div.slot', { 'aria-live': 'polite' }), bank = h('div.bank'), got = [];
    const chips = shuffle([...goal, ...(x.extra || []).flatMap(t => compose(ctx.lex, t).tokens.filter(k => !k.punct).map(k => k.surface))]).map(w => ({ w, on: false })); let over = false;
    const chip = c => h('button.chip', { type: 'button', disabled: over, onclick() { c.on = !c.on; if (c.on) got.push(c); else got.splice(got.indexOf(c), 1); draw(); } }, tide(c.w), h('b', null, c.w));
    const go = h('button.main', { type: 'button', onclick() { over = true; const ok = got.map(c => c.w).join(' ') === goal.join(' '); out.classList.add(ok ? 'ok' : 'ng'); draw(); go.remove(); finish(ok); } }, '答える');
    const draw = () => { out.replaceChildren(...(got.length ? got.map(chip) : [h('span.sub', null, '下の語を順にさわる')])); bank.replaceChildren(...chips.filter(c => !c.on).map(chip)); go.disabled = !got.length; };
    draw(); return ['次の意味になるように並べる', h('p.quest', null, x.ja), out, bank, go];
  },
  choice(ctx, x, finish) { return ['正しいものを選ぶ', x.q && prose(ctx, x.q, 'p'), x.t && line(ctx, x.t, null), pick(x.options.map((o, i) => ({ i, view: o.t ? line2(ctx, o.t) : o.text })), o => o.i === x.answer, finish)]; },
  listen(ctx, x, finish) {
    const all = shuffle([x.t, ...x.others]).map(t => ({ t, view: line2(ctx, t) })), say = compose(ctx.lex, x.t).text;
    return [ctx.canSpeak ? '聞こえた文を選ぶ' : 'かなの読みに合う文を選ぶ', ctx.canSpeak ? h('div.row', null, h('button.main', { type: 'button', onclick: () => ctx.speak(say) }, speaker(), '聞く'), h('button.quiet', { type: 'button', onclick: () => ctx.speak(say, { rate: .7 }) }, 'ゆっくり')) : h('p.quest', null, say.split(' ').map(kana).join(' ')), pick(all, o => o.t === x.t, finish)];
  },
  class(ctx, x, finish) {
    const e = ctx.lex.get(x.word), f = ctx.lex.form(x.word), cas = x.cas || 's', right = ARTICLES[x.shift || e.cls][cas];
    return ['前に立つ標は?', x.q && prose(ctx, x.q), h('p.quest', null, '＿ ', h('i.til', null, f), h('span.sub', null, `  ${e.ja[0]}${{ s: 'が', o: 'を', g: 'の' }[cas]}`)), pick(Object.keys(CLASSES).map(c => ({ a: ARTICLES[c][cas], view: [h('b.til', null, ARTICLES[c][cas]), h('span.sub', null, CLASSES[c])] })), o => o.a === right, finish, 'three')];
  },
  tide(ctx, x, finish) { // t の最初の動詞の潮と確かさを当てる
    const ps = x.t.split(' '), i = ps.findIndex(p => /^[a-z_0-9]+(\.[A-Z]+)*$/i.test(p) && ['v', 'adj'].includes(ctx.lex.map.get(p.split('.')[0])?.pos)), [id, ...fs] = ps[i].split('.');
    const g = m => fs.find(f => m.some(z => z[0] === f)) || ''; let a = null, b = null; const goal = [g(T), g(E)], rest = fs.filter(f => !goal.includes(f)); const out = h('div'), go = h('button.main', { type: 'button', disabled: true }, '答える');
    const show = () => { const p = [...ps]; p[i] = [id, ...rest, a, b].filter(Boolean).join('.'); out.replaceChildren(line(ctx, p.join(' '), null, { speak: false })); go.disabled = a === null || b === null; };
    const seg = (xs, set) => { const s = h('div.seg'); xs.forEach(([v, l]) => s.append(h('button', { type: 'button', 'aria-pressed': 'false', onclick(ev) { if (go.dataset.over) return; set(v); for (const q of s.children) q.setAttribute('aria-pressed', String(q === ev.currentTarget)); show(); } }, l))); return s; };
    go.onclick = () => { go.dataset.over = '1'; go.remove(); const ok = a === goal[0] && b === goal[1]; out.className = ok ? 'ok' : 'ng'; finish(ok); };
    show(); return ['潮と確かさを合わせる', h('p.quest', null, x.ja), out, h('div.row', null, seg(T, v => { a = v; }), seg(E, v => { b = v; })), go];
  },
};
const line2 = (ctx, t) => { const r = compose(ctx.lex, t); return h('span.plain', null, tide(r.text), h('b', null, r.text)); };
const answerOf = (ctx, x) => x.type === 'class' ? `${ARTICLES[x.shift || ctx.lex.get(x.word).cls][x.cas || 's']} ${ctx.lex.form(x.word)}` : ['order', 'tide', 'listen'].includes(x.type) ? compose(ctx.lex, x.t).text : '';

function practice(ctx, xs, end) {
  const box = h('div.quiz'); let i = 0, good = 0;
  const step = () => {
    if (i >= xs.length) return end(good, xs.length);
    const x = xs[i], tail = h('div', { 'aria-live': 'polite' });
    const finish = ok => { if (ok) good++; add(tail, [h('p.verdict', { class: ok ? 'ok' : 'ng' }, ok ? '合っています。' : '違います。', !ok && answerOf(ctx, x) ? `答えは ${answerOf(ctx, x)}` : ''), x.why && prose(ctx, x.why), h('button.main', { type: 'button', onclick() { i++; step(); } }, i + 1 < xs.length ? '次へ' : '終わる')]); tail.lastChild.focus({ preventScroll: true }); };
    let kids; try { kids = KIND[x.type](ctx, x, finish); } catch (e) { console.warn('練習を飛ばします', e); i++; return step(); }
    box.replaceChildren(h('progress', { max: xs.length, value: i, ariaLabel: '進みぐあい' }), h('h3', null, kids[0])); add(box, kids.slice(1)); box.append(tail);
  };
  step(); return box;
}
function review(root, ctx, ids, back) {
  const box = h('div.quiz'); ids = shuffle(ids); let i = 0, good = 0;
  const step = () => {
    if (i >= ids.length) return box.replaceChildren(h('h2', null, '復習を終えました'), h('p', null, `${ids.length} 語のうち ${good} 語を覚えていました。忘れた語は今日もう一度、覚えていた語は間をあけて出ます。`), h('button.main', { type: 'button', onclick: back }, '入門へ戻る'));
    const id = ids[i], e = ctx.lex.get(id), f = ctx.lex.form(id), flip = i % 2;
    const mark = ok => { srs.mark(id, ok); if (ok) good++; i++; step(); };
    const ans = h('div', { hidden: true }, h('p.quest', null, flip ? [h('i.til', null, f), ' ', kana(f)] : e.ja.join('、')), e.ex && line(ctx, e.ex.t, e.ex.ja), h('div.row', null, h('button.main', { type: 'button', onclick: () => mark(true) }, '覚えていた'), h('button.quiet', { type: 'button', onclick: () => mark(false) }, '忘れていた')));
    const open = h('button.main', { type: 'button', onclick() { ans.hidden = false; open.remove(); if (ctx.canSpeak) ctx.speak(f); } }, '答えを見る');
    box.replaceChildren(h('progress', { max: ids.length, value: i, ariaLabel: '進みぐあい' }), h('h3', null, flip ? 'ティロヴェンで何と言う?' : '意味は?'), flip ? h('p.card-w', null, e.ja.join('、')) : h('p.card-w', null, tide(f), h('b', null, f)), open, ans);
  };
  step(); root.replaceChildren(h('div.page', null, h('a.back', { href: '#learn', onclick: ev => { ev.preventDefault(); back(); } }, '入門へ戻る'), box));
}
function shelf(root, ctx) {
  const d = done.all(), due = srs.due(ctx), known = Object.keys(srs.all()).length;
  root.replaceChildren(h('div.page', null, h('h1', null, '入門'), known ? h('div.due', null, h('p', null, h('b', null, due.length), due.length ? ' 語が復習の時です' : ` 語。今日の復習はありません(覚えかけ ${known} 語)`), due.length ? h('button.main', { type: 'button', onclick: () => review(root, ctx, due.slice(0, 30), () => { shelf(root, ctx); scrollTo(0, 0); }) }, '復習する') : null) : h('p.sub', null, '一課ごとに短い説明と練習があります。終えた課の語は、忘れたころにまた出ます。'),
    ctx.lessons.length ? h('ol.lessons', null, ctx.lessons.map(l => h('li', null, h('a', { href: '#l-' + l.id.replace(/_/g, '-') }, h('b', null, l.title), h('span', null, l.goal), d[l.id] !== undefined && h('em', null, `練習 ${Math.round(d[l.id] * 100)}%`))))) : h('p', null, 'レッスンはまだありません。')));
}
function lesson(root, ctx, l) {
  const words = (l.words || []).filter(i => ctx.lex.map.has(i)), quiz = h('section.practice'), i = ctx.lessons.indexOf(l), nx = ctx.lessons[i + 1];
  const start = () => quiz.replaceChildren(h('h2', null, '練習'), practice(ctx, l.practice, (g, n) => { done.put(l.id, n ? g / n : 1); srs.addWords(words);
    quiz.replaceChildren(h('h2', null, `${n} 問のうち ${g} 問、合っていました`), h('p', null, words.length ? `この課の ${words.length} 語を復習に加えました。` : ''), h('div.row', null, nx && h('button.main', { type: 'button', onclick: () => ctx.go('l-' + nx.id.replace(/_/g, '-')) }, `次の課へ: ${nx.title}`), h('button.quiet', { type: 'button', onclick: start }, 'もう一度'))); }));
  if (l.practice?.length) start();
  root.replaceChildren(h('article.page.lesson', null, h('a.back', { href: '#learn' }, '入門の一覧へ'), h('h1', null, l.title), h('p.about', null, l.goal), modeSwitch(), h('div.chapters', null, blocks(ctx, l.blocks)),
    words.length ? h('section', null, h('h2', null, '新しい語'), h('ul.fam.new', null, words.map(id => { const e = ctx.lex.get(id), f = ctx.lex.form(id); return h('li', null, h('a.wl', { href: '#w-' + id.replace(/_/g, '-') }, tide(f), h('i.til', null, e.cls ? `${ARTICLES[e.cls].s} ${f}` : f), h('span', null, kana(f)), h('span', null, e.ja.join('、')))); }))) : null, quiz));
}
let show;
export default { id: 'learn', title: '入門', render(root, ctx, param) {
  show = p => { const l = p && ctx.lessons.find(l => l.id.replace(/_/g, '-') === p); if (l) lesson(root, ctx, l); else shelf(root, ctx); scrollTo(0, 0); }; show(param);
}, update(p) { show(p); } };
