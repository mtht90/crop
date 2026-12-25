import { h, blocks } from '../ui.js';
export default { id: 'grammar', title: '文法', render(root, ctx) {
  const S = ctx.grammar;
  if (!S.length) return void root.append(h('div.page', null, h('h1', null, '文法書'), h('p', null, 'まだ書かれていません。先に入門をどうぞ。')));
  const secs = S.map(s => h('section', { id: 'g-' + s.id }, h('h2', null, s.title), blocks(ctx, s.blocks)));
  const toc = h('nav.toc', { ariaLabel: '章' }, S.map((s, i) => h('button', { type: 'button', onclick() { secs[i].scrollIntoView({ block: 'start' }); } }, s.title)));
  root.append(h('div.page.book', null, h('h1', null, '文法書'), toc, h('div.chapters', null, secs)));
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const i = secs.indexOf(e.target); [...toc.children].forEach((b, j) => b.toggleAttribute('data-now', i === j)); } }, { rootMargin: '-20% 0px -70% 0px' });
  secs.forEach(s => io.observe(s)); return () => io.disconnect();
} };
