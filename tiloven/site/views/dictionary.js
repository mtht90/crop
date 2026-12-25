import { h, line, tide, prose, store, speaker, POS_JA } from '../ui.js';
import { ARTICLES, AFFIXES, CLASSES } from '../../engine/morph.js';
import { trace, spell, kana, ipa } from '../../engine/phon.js';

const st = { q: '', pos: '', cls: '', n: 60 };
const STEP = { cluster: '子音どうしが出会う', umlaut: '次の i に引かれて a が e に', voicing: '母音にはさまれて濁る', weakening: 'w と h が弱まる', palatal: '舌が前に出る', syncope: '弱い母音が落ちる', sinking: '語末の音が沈む', spelling: '今の綴り' };
const TIDES = [['憩い', []], ['満ち', ['FLOW']], ['引き', ['EBB']]], EVIDS = [['見た', []], ['聞き', ['HEAR']], ['跡', ['TRACE']], ['夢', ['DREAM']]];
let api;

const kids = ctx => ctx.kids ||= ctx.words.reduce((m, e) => { for (const p of e.from || []) if (!AFFIXES[p]) (m.get(p) || m.set(p, []).get(p)).push(e); return m; }, new Map());
const link = (ctx, e) => h('a.wl', { href: '#w-' + e.id.replace(/_/g, '-') }, h('i.til', null, ctx.lex.form(e.id)), ' ', e.ja[0]);

function tree(ctx, id) {
  const e = ctx.lex.get(id);
  if (e.fixed) return h('li', null, link(ctx, e));
  return h('li', null, link(ctx, e), e.proto ? h('span.sub', null, ` 古い形 *${e.proto}`) : null,
    e.from && h('ul', null, e.from.map(p => AFFIXES[p] ? h('li', null, h('i.til', null, AFFIXES[p].prefix ? AFFIXES[p].proto + '-' : '-' + AFFIXES[p].proto), ' ', AFFIXES[p].ja) : tree(ctx, p))));
}
function forms(ctx, e) {
  const f = x => ctx.lex.form(e.id, x);
  if (e.fixed && e.pos === 'pron') return table(['主(〜が)', '対(〜を)', '属(〜の)'], [['', e.fixed, e.fixed + 'r', e.fixed + 's']]);
  if (e.fixed) return null;
  if (e.pos === 'n' || e.pos === 'name') { const a = ARTICLES[e.cls]; return table(['主', '対', '属'], [['ひとつ', f([])], ['一対', f(['DU'])], ['複数', f(['PL'])]].map(([l, w]) => [l, ...'sog'.split('').map(c => `${a[c]} ${w}`)])); }
  if (e.pos === 'v' || e.pos === 'adj') {
    const box = h('div'); const V = [['もとのまま', []], ['させる', ['CAUS']], ['おのずと', ['MID']]];
    const draw = i => box.replaceChildren(h('div.seg', { role: 'group', ariaLabel: '態' }, V.map(([l], j) => h('button', { type: 'button', 'aria-pressed': String(i === j), onclick: () => draw(j) }, l))),
      table(TIDES.map(t => t[0]), EVIDS.map(([l, x]) => [l, ...TIDES.map(t => f([...V[i][1], ...t[1], ...x]))])));
    draw(0); return box;
  }
  return null;
}
const table = (head, rows) => h('div.scroll', null, h('table.forms', null, h('thead', null, h('tr', null, h('th'), head.map(x => h('th', { scope: 'col' }, x)))), h('tbody', null, rows.map(([l, ...c]) => h('tr', null, h('th', { scope: 'row' }, l), c.map(x => h('td', { lang: 'x-tiloven' }, x)))))));

function sunken(ctx, e) {
  if (e.fixed) return null; const s = ctx.lex.stem(e.id).replace(/-/g, ''); if (!/[ptk]$/.test(s)) return null;
  const feat = { n: ['PL', '複数で'], name: ['PL', '複数で'], v: ['EBB', '引きで'], adj: ['EBB', '引きで'] }[e.pos]; if (!feat) return null;
  return h('section', null, h('h3', null, '沈んでいる音'), h('div.sunkline', null, h('span.one', null, ctx.lex.form(e.id), h('i', null, s.at(-1))), h('span.pl', null, ctx.lex.form(e.id, [feat[0]])), h('p.sub', null, `ふだんは *${s} の ${s.at(-1)} が水の下にあります。${feat[1]}浮かび上がります。`)));
}
function detail(ctx, id) {
  const e = ctx.lex.get(id), f = ctx.lex.form(id), k = kids(ctx), box = h('article.entry');
  box.append(h('a.back', { href: '#dictionary' }, '一覧へ'), h('p.big', null, tide(f)), h('header', null, h('h2', { lang: 'x-tiloven' }, f), h('p.yomi', null, `${kana(f)} [${ipa(f)}]`), ctx.canSpeak && h('button.say', { type: 'button', ariaLabel: '発音を聞く', onclick: () => ctx.speak(f) }, speaker())),
    h('p.mean', null, e.ja.join('、')), h('p.tags', null, h('span', null, POS_JA[e.pos]), e.cls && h('span', { class: 'c-' + e.cls }, CLASSES[e.cls])));
  if (e.note) box.append(prose(ctx, e.note)); if (e.sem) box.append(h('p.sub', null, e.sem));
  if (e.ex) box.append(line(ctx, e.ex.t, e.ex.ja, { gloss: true }));
  const s = sunken(ctx, e); if (s) box.append(s);
  const t = forms(ctx, e); if (t) box.append(h('section', null, h('h3', null, 'かたち'), t));
  if (!e.fixed) {
    const log = trace(ctx.lex.stem(id));
    box.append(h('section', null, h('h3', null, 'どこから来たか'), h('ul.tree', null, tree(ctx, id)),
      log.length > 1 ? h('ol.steps', null, log.map(x => h('li', null, h('i.til', null, x.step === 'proto' ? '*' + x.form : spell(x.form)), h('span', null, x.step === 'proto' ? '古い形' : STEP[x.step])))) : h('p.sub', null, '古い形のまま、今まで変わっていません。')));
  }
  const own = k.get(id) || [], sib = [...new Set((e.from || []).filter(p => !AFFIXES[p]).flatMap(p => k.get(p) || []))].filter(x => x !== e && !own.includes(x));
  const fam = (l, xs) => xs.length ? h('section', null, h('h3', null, l), h('ul.fam', null, xs.slice(0, 40).map(x => h('li', null, link(ctx, x))))) : null;
  for (const x of [fam('この語から生まれた語', own), fam('同じ根の仲間', sib)]) if (x) box.append(x);
  return box;
}

function render(root, ctx, param) {
  Object.assign(st, store.get('dict', {}), { n: 60 });
  const count = h('p.sub', { 'aria-live': 'polite' }), list = h('ul.words-list'), more = h('button.quiet', { type: 'button', onclick() { st.n += 120; draw(); } }, '続きを見る'), side = h('div.side');
  const save = () => { st.n = 60; store.set('dict', { q: st.q, pos: st.pos, cls: st.cls }); draw(); };
  const sel = (id, label, opts, key) => h('label', { htmlFor: id }, label, h('select', { id, onchange(e) { st[key] = e.target.value; save(); } }, opts.map(([v, l]) => h('option', { value: v, selected: st[key] === v }, l))));
  const input = h('input', { id: 'dict-q', type: 'search', value: st.q, placeholder: '舟、nava、ナヴァ', autocomplete: 'off', ariaLabel: '辞書をひく', oninput() { st.q = input.value; save(); } });
  const sorted = [...ctx.words].sort((a, b) => ctx.lex.form(a.id).localeCompare(ctx.lex.form(b.id)));
  let cur = param;
  function draw() {
    let xs = st.q.trim() ? ctx.search(st.q) : sorted; xs = xs.filter(e => (!st.pos || e.pos === st.pos) && (!st.cls || e.cls === st.cls));
    count.textContent = xs.length ? `${xs.length.toLocaleString()} 語` : '見つかりません。日本語は漢字まじりで、短く引いてみてください。';
    list.replaceChildren(...xs.slice(0, st.n).map(e => { const f = ctx.lex.form(e.id); return h('li', null, h('a', { href: '#w-' + e.id.replace(/_/g, '-'), 'aria-current': e.id === cur ? 'true' : undefined }, tide(f), h('b', null, f), h('span.k', null, kana(f)), h('span.m', null, e.ja.join('、')), e.cls && h('span', { class: 'cls c-' + e.cls, title: CLASSES[e.cls] + 'の類' }, CLASSES[e.cls]))); }));
    more.hidden = xs.length <= st.n;
  }
  function pick(id) {
    const wide = matchMedia('(min-width:900px)').matches, was = cur; cur = id; grid.classList.toggle('open', !!id);
    side.replaceChildren(detail(ctx, id || (ctx.lex.map.has('tide') ? 'tide' : ctx.words.at(-1).id)));
    for (const a of list.querySelectorAll('a')) a.toggleAttribute('aria-current', !!id && a.hash === '#w-' + id.replace(/_/g, '-'));
    if (wide) side.scrollTop = 0; else if (id) { if (!was) y = scrollY; scrollTo(0, 0); } else scrollTo(0, y);
  }
  let y = 0;
  const grid = h('div.dict', null, h('div.find', null, h('h1', null, '辞書'), input,
    h('div.filters', null, sel('dict-pos', '品詞', [['', 'すべて'], ...Object.entries(POS_JA)], 'pos'), sel('dict-cls', '類', [['', 'すべて'], ...Object.entries(CLASSES)], 'cls')), count, list, more), side);
  root.append(grid); draw(); pick(param); api = pick;
}
export default { id: 'dictionary', title: '辞書', render, update(p) { api(p); } };
