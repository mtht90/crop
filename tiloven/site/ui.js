// 画面の部品。外から来た値は必ず文字として入れる(innerHTML は使わない)
import { compose, CLASSES, CASE_JA, FEAT_JA } from '../engine/morph.js';

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'); const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && !['list', 'form'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids); return el;
}
export function add(el, kids) { for (const k of [kids].flat(Infinity)) if (k !== null && k !== undefined && k !== false) el.append(k); return el; }
export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return add(el, kids);
}
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('tiloven.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tiloven.' + k, JSON.stringify(v)); } catch { /* 保存できなくても動く */ } },
};
export const POS_JA = { n: '名詞', v: '動詞', adj: '形容詞', adv: '副詞', prep: '前置詞', conj: 'つなぎ', pron: '代名詞', num: '数詞', part: '小辞', intj: '間投詞', name: '固有名' };
export const FEAT_LABEL = FEAT_JA;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** ローマ字の語を潮文字で見せる */
export const tide = (s, tag = 'span') => h(tag + '.tide', { lang: 'x-tiloven', translate: 'no' }, s.toLowerCase());

// ---- 表示の切り替え(潮文字 / ローマ字 / かな)。全ページ共通 ----
const MODES = [['tide', '潮文字'], ['roman', 'ローマ字'], ['kana', 'かな']];
export const mode = { get: () => store.get('mode', 'both'), set(v) { store.set('mode', v); document.documentElement.dataset.mode = v; } };
export function modeSwitch() {
  const box = h('div.seg', { role: 'group', ariaLabel: '文字の表示' });
  for (const [v, l] of [['both', '文字とローマ字'], ...MODES]) box.append(h('button', { type: 'button', 'aria-pressed': String(mode.get() === v), onclick(e) {
    mode.set(v); for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, l));
  return box;
}

// ---- 語の吹き出し ----
let pop, popFor;
export function closePop() { if (pop) { pop.remove(); popFor?.removeAttribute('data-open'); pop = popFor = null; } }
export function openPop(anchor, content) {
  const same = popFor === anchor; closePop(); if (same) return;
  pop = h('div.pop', { role: 'dialog', ariaLabel: '語の説明' }, content); popFor = anchor; anchor.setAttribute('data-open', '');
  document.body.append(pop);
  const a = anchor.getBoundingClientRect(), p = pop.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  const below = a.bottom + 10 + p.height < innerHeight || a.top < p.height + 70;
  pop.style.left = Math.max(12, Math.min(vw - p.width - 12, a.left + a.width / 2 - p.width / 2)) + scrollX + 'px';
  pop.style.top = (below ? a.bottom + 10 : a.top - p.height - 10) + scrollY + 'px';
}
addEventListener('click', e => { if (pop && !pop.contains(e.target) && !popFor.contains(e.target)) closePop(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { const f = popFor; closePop(); f.focus(); } });

export function tokenInfo(ctx, k) {
  const box = h('div', null, h('p.pop-head', null, tide(k.surface), h('b', null, k.surface), h('span', null, k.kana)));
  if (k.article) {
    box.append(h('p', null, `標(しるべ): 「${CLASSES[k.cls]}」の類、${CASE_JA[k.cas]}格`));
    if (k.shifted) box.append(h('p.note', null, '類が移されています。ふだんとは違う標が立ち、意味がずれます。'));
    return box;
  }
  const e = ctx.lex.get(k.id);
  box.append(h('p', null, e.ja.join('、')));
  const marks = [...k.feats.map(f => FEAT_JA[f]), ...(e.pos === 'pron' && k.cas ? [CASE_JA[k.cas] + '格'] : [])];
  if (marks.length) box.append(h('p.sub', null, `${POS_JA[e.pos]}・${marks.join('・')}`)); else box.append(h('p.sub', null, POS_JA[e.pos]));
  box.append(h('div.row', null, ctx.canSpeak && h('button.quiet', { type: 'button', onclick: () => ctx.speak(k.surface) }, '聞く'),
    h('button.quiet', { type: 'button', onclick: () => { closePop(); ctx.openWord(k.id); } }, '辞書で見る')));
  return box;
}

/** 組み立て記法の文を、さわれる一文にする。opts: {size:'big', speak:false, gloss:true, mode, note} */
export function line(ctx, t, ja, opts = {}) {
  let r; try { r = compose(ctx.lex, t); } catch (e) { return h('div.line.broken', null, `(この文は表示できません: ${e.message})`); }
  const words = h('p.words', { lang: 'x-tiloven', translate: 'no' });
  let cap = true, last = null;
  r.tokens.forEach(k => {
    if (k.punct) { // 閉じる句読点は前の語につける
      if (last && !/^[“「(—\/]/.test(k.punct)) for (const s of last.querySelectorAll('.tide,.ro,.ka')) s.append(k.punct); else words.append(h('span.pu', null, k.punct));
      if (/[.?!“「]/.test(k.punct)) cap = true; return; }
    const w = cap ? k.surface[0].toUpperCase() + k.surface.slice(1) : k.surface; cap = false;
    words.append(last = h('button.w', { type: 'button', onclick(e) { openPop(e.currentTarget, tokenInfo(ctx, k)); }, class: k.shifted ? 'shifted' : '', ariaLabel: `${k.surface} ${k.gloss}` },
      tide(k.surface), h('span.ro', null, w), h('span.ka', null, k.kana), opts.gloss && h('span.gl', null, k.gloss)));
  });
  const el = h('div.line', { class: opts.size || '' }, words, ja && h('p.ja', null, ja), opts.note && h('p.note', null, opts.note));
  if (opts.mode) el.dataset.mode = opts.mode;
  if (ctx.canSpeak && opts.speak !== false) el.append(h('button.say', { type: 'button', ariaLabel: 'この文を聞く', onclick: () => ctx.speak(r.text) }, speaker()));
  el.text = r.text; return el;
}
export const speaker = () => svg('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'aria-hidden': 'true' },
  svg('path', { d: 'M4 10v4h3.5L12 18V6L7.5 10Z' }), svg('path', { d: 'M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10' }));

/** 説明文: **強め** と [[記法]] が使える */
export function prose(ctx, s, tag = 'p') {
  const el = h(tag);
  for (const p of String(s).split(/(\*\*.+?\*\*|\[\[.+?\]\])/)) {
    if (p.startsWith('**') && p.length > 4) el.append(h('strong', null, p.slice(2, -2)));
    else if (p.startsWith('[[')) { try { const c = compose(ctx.lex, p.slice(2, -2)); el.append(h('i.til', { lang: 'x-tiloven', translate: 'no' }, c.tokens.map(x => x.surface || x.punct).join(' ').replace(/ ([.,?!])/g, '$1'))); } catch { el.append(p.slice(2, -2)); } }
    else if (p) el.append(p);
  }
  return el;
}
/** 文法書とレッスン共通のかたまり */
export function blocks(ctx, list = []) {
  return list.map(b => {
    if (b.h) return h('h3', null, b.h);
    if (b.p) return prose(ctx, b.p);
    if (b.t) return line(ctx, b.t, b.ja, { note: b.note, gloss: b.gloss });
    if (b.list) return h('ul', null, b.list.map(x => typeof x === 'string' ? prose(ctx, x, 'li') : h('li', null, blocks(ctx, [x]))));
    if (b.table) return h('div.scroll', null, h('table', null, h('thead', null, h('tr', null, (b.table.head || []).map(c => h('th', { scope: 'col' }, c)))),
      h('tbody', null, b.table.rows.map(r => h('tr', null, r.map((c, i) => { const el = prose(ctx, c, i ? 'td' : 'th'); if (!i) el.scope = 'row'; return el; }))))));
    return null;
  });
}

/** 語えらび。entries から検索して一つ選ぶ。onpick(entry) */
export function picker(ctx, { id, label, entries, first = [], value, onpick, none }) {
  const list = h('div.opts', { role: 'listbox', ariaLabel: label }); let cur = value || null, wide = false;
  const input = h('input', { id, type: 'search', placeholder: '意味か綴りでさがす', autocomplete: 'off', ariaLabel: label + 'をさがす', oninput: draw });
  function draw() {
    const q = input.value.trim(); let xs;
    if (q) xs = ctx.search(q, entries); else xs = [...first.map(i => entries.find(e => e.id === i)).filter(Boolean)];
    if (!q && cur && !xs.some(e => e.id === cur)) xs.unshift(ctx.lex.get(cur));
    if (!q && wide) xs = [...new Set([...xs, ...entries])];
    list.replaceChildren(...(none && !q ? [opt(null)] : []), ...xs.slice(0, wide || q ? 60 : 12).map(opt));
    if (!q && !wide && entries.length > xs.length) list.append(h('button.more', { type: 'button', onclick() { wide = true; draw(); } }, 'もっと見る'));
    if (q && !xs.length) list.append(h('p.sub', null, '見つかりません。別の言い方でさがしてください。'));
  }
  const opt = e => h('button', { type: 'button', role: 'option', 'aria-selected': String((e?.id || null) === cur), onclick() { cur = e?.id || null; draw(); onpick(e); } },
    e ? [e.ja[0].replace(/^〜/, ''), h('i.til', null, ctx.lex.form(e.id))] : none);
  draw(); return h('div.picker', null, input, list);
}
