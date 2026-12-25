import { h, line, modeSwitch, store } from '../ui.js';
import { compose } from '../../engine/morph.js';
const KINDS = ['昔話', '詩', '歌', '手紙', '日記', '会話', 'ラジオ', '記事', '作り方', 'ことわざ'];
let show, kind = '';
const slug = t => encodeURIComponent(t.id.replace(/_/g, '-'));
const title = (ctx, t) => { try { return compose(ctx.lex, t.title.t).text.replace(/[ .]+$/, ''); } catch { return ''; } };

function shelf(root, ctx) {
  const list = h('div.shelf'), seg = h('div.seg', { role: 'group', ariaLabel: '種類' });
  const kinds = [...new Set([...KINDS, ...ctx.texts.map(t => t.kind)])].filter(k => ctx.texts.some(t => t.kind === k));
  const draw = () => {
    seg.replaceChildren(...['', ...kinds].map(k => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick() { kind = k; draw(); } }, k || 'すべて')));
    list.replaceChildren(...ctx.texts.filter(t => !kind || t.kind === kind).map(t => h('a', { href: '#r-' + slug(t) }, h('span.tide', { lang: 'x-tiloven' }, title(ctx, t).toLowerCase()), h('b', null, t.title.ja), h('span.sub', null, [t.kind, t.by].filter(Boolean).join('・')))));
  };
  draw();
  root.append(h('div.page', null, h('h1', null, '読み物'), ctx.texts.length ? [h('p.sub', null, '語をさわると、意味と形が出ます。'), h('div.scroll', null, seg), list] : h('p', null, '読み物はまだありません。')));
}
function text(root, ctx, t) {
  const ja = h('input', { type: 'checkbox', id: 'read-ja', checked: store.get('ja', true), onchange() { store.set('ja', ja.checked); body.classList.toggle('no-ja', !ja.checked); } });
  const gl = h('input', { type: 'checkbox', id: 'read-gl', checked: store.get('gl', false), onchange() { store.set('gl', gl.checked); body.classList.toggle('no-gl', !gl.checked); } });
  const body = h('div.body', { class: (ja.checked ? '' : 'no-ja ') + (gl.checked ? '' : 'no-gl') });
  const parts = []; let group = h('div.para'); body.append(group);
  for (const l of t.lines) {
    if (l.br) { group = h('div.para'); body.append(group); continue; }
    if (l.who) group.append(h('p.who', null, l.who));
    const el = line(ctx, l.t, l.ja, { note: l.note, gloss: true }); parts.push(el); group.append(el);
  }
  let token = 0; const play = ctx.canSpeak && h('button.main', { type: 'button', async onclick() {
    if (play.dataset.on) return stop();
    const me = ++token; play.dataset.on = '1'; play.textContent = '止める';
    for (const p of parts) { if (me !== token) return; parts.forEach(x => x.classList.toggle('now', x === p)); p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); await ctx.speak(p.text); await new Promise(r => setTimeout(r, 350)); }
    if (me === token) stop();
  } }, '通して聞く');
  const stop = () => { token++; ctx.hush(); if (play) { delete play.dataset.on; play.textContent = '通して聞く'; } parts.forEach(x => x.classList.remove('now')); };
  const i = ctx.texts.indexOf(t), nx = ctx.texts[(i + 1) % ctx.texts.length];
  root.append(h('article.page.text', null, h('a.back', { href: '#read' }, '読み物の一覧へ'), h('p.big.tide', { lang: 'x-tiloven' }, title(ctx, t).toLowerCase()), h('h1', null, t.title.ja), h('p.sub', null, [title(ctx, t), t.kind, t.by].filter(Boolean).join('・')), t.about && h('p.about', null, t.about),
    h('div.tools', null, modeSwitch(), h('label.check', { htmlFor: 'read-ja' }, ja, '訳'), h('label.check', { htmlFor: 'read-gl' }, gl, '行間の注'), play), body,
    nx !== t && h('a.next', { href: '#r-' + slug(nx) }, h('span', null, '次を読む'), h('b', null, nx.title.ja))));
  return stop;
}
export default { id: 'read', title: '読み物', render(root, ctx, param) {
  let stop; show = p => { stop?.(); stop = null; root.replaceChildren(); const t = p && ctx.texts.find(t => t.id.replace(/_/g, '-') === p); if (t) stop = text(root, ctx, t); else shelf(root, ctx); scrollTo(0, 0); };
  show(param); return () => stop?.();
}, update(p) { show(p); } };
