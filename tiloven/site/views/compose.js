import { h, line, picker, store, tide, POS_JA } from '../ui.js';
import { compose, CLASSES, CASE_JA, FEAT_JA } from '../../engine/morph.js';

// ---- 日本語の活用(訳を見せるため) ----
const A = { う: 'わ', つ: 'た', る: 'ら', む: 'ま', ぶ: 'ば', ぬ: 'な', く: 'か', ぐ: 'が', す: 'さ' };
const TA = { う: 'った', つ: 'った', る: 'った', む: 'んだ', ぶ: 'んだ', ぬ: 'んだ', く: 'いた', ぐ: 'いだ', す: 'した' };
const GODAN = /(しゃべ|すべ|かえ|はい|はし|にぎ|いじ|混じ|交じ|けず|しげ|茂|め)る$/, ONE = /[見着寝出得煮似経診観射干居]る$/;
const ichidan = v => !GODAN.test(v) && (ONE.test(v) || /[いきぎしじちにびみりえけげせぜてでねべめれ]る$/.test(v));
export const clean = s => s.replace(/^〜/, '').replace(/[((].*?[))]/g, '');
export function verb(v) { // → {dict, ta, te, nai, sase}
  const cut = (n, x) => v.slice(0, -n) + x; let ta, nai, sase;
  if (/い$/.test(v)) return { dict: v, ta: cut(1, 'かった'), te: null, nai: cut(1, 'くない'), adj: true };
  if (/である$/.test(v)) return { dict: v, ta: cut(1, 'った'), te: null, nai: cut(2, 'はない'), adj: true };
  if (/する$/.test(v)) { ta = cut(2, 'した'); nai = cut(2, 'しない'); sase = cut(2, 'させる'); }
  else if (/来る$/.test(v)) { ta = cut(1, 'た'); nai = cut(1, 'ない'); sase = cut(1, 'させる'); }
  else if (v === 'ある') { ta = 'あった'; nai = 'ない'; }
  else if (/[行い]く$/.test(v) && /行く$/.test(v)) { ta = cut(1, 'った'); nai = cut(1, 'かない'); sase = cut(1, 'かせる'); }
  else if (/る$/.test(v) && ichidan(v)) { ta = cut(1, 'た'); nai = cut(1, 'ない'); sase = cut(1, 'させる'); }
  else if (TA[v.at(-1)]) { ta = cut(1, TA[v.at(-1)]); nai = cut(1, A[v.at(-1)] + 'ない'); sase = cut(1, A[v.at(-1)] + 'せる'); }
  else return { dict: v + 'する', ta: v + 'した', te: v + 'して', nai: v + 'しない', sase: v + 'させる' };
  if (/^(いる|ある)$/.test(v)) return { dict: v, ta, te: null, flow: v + 'ようになる', nai, sase };
  return { dict: v, ta, te: ta.replace(/た$/, 'て').replace(/だ$/, 'で'), nai, sase };
}
function adjForms(a) {
  if (/い$/.test(a)) return { dict: a, ta: a.slice(0, -1) + 'かった', flow: a.slice(0, -1) + 'くなっていく', nai: a.slice(0, -1) + 'くない' };
  if (/な$/.test(a)) { const s = a.slice(0, -1); return { dict: s + 'だ', ta: s + 'だった', flow: s + 'になっていく', nai: s + 'ではない' }; }
  if (/[ただ]$/.test(a)) { const s = a.replace(/た$/, 'て').replace(/だ$/, 'で'); return { dict: s + 'いる', ta: s + 'いた', flow: s + 'いく', nai: s + 'いない' }; }
  const s = a.replace(/の$/, ''); return { dict: s + 'だ', ta: s + 'だった', flow: s + 'になっていく', nai: s + 'ではない' };
}
const naiTa = s => s.replace(/い$/, 'かった');
export function predicate(e, { tide: t, evid: x, voice: v, not, bare }) {
  const base = clean(e.ja[0]); let f = e.pos === 'adj' ? adjForms(base) : verb(base);
  if (v === 'CAUS') f = verb(f.sase || (e.pos === 'adj' && /い$/.test(base) ? base.slice(0, -1) + 'くする' : f.dict.replace(/だ$/, 'に') + 'させる'));
  if (bare && t === 'FLOW' && f.te) return not ? (x === 'DREAM' ? `${f.nai}でくれませんか` : `${f.dict}な`) : x === 'DREAM' ? `${f.te}くれませんか` : `${f.te}ごらん。さあ、${f.dict}んだ`.replace('ごらん。さあ、' + f.dict + 'んだ', 'ください');
  let s;
  if (not) s = t === 'EBB' ? naiTa(f.nai) : t === 'FLOW' ? (f.te ? f.te + 'いない' : f.nai) : f.nai;
  else s = t === 'EBB' ? f.ta : t === 'FLOW' ? (f.flow || (f.te ? f.te + 'いる' : /い$/.test(f.dict) ? f.dict.slice(0, -1) + 'くなってきた' : f.dict)) : f.dict;
  if (v === 'MID') s = 'おのずと' + s;
  const plain = s.replace(/だ$/, m => (t === 'EBB' || /んだ$/.test(s)) ? m : '');
  return x === 'HEAR' ? s + 'そうだ' : x === 'TRACE' ? (t === 'EBB' ? s : plain) + 'らしい' : x === 'DREAM' ? (t === 'EBB' ? s.replace(/い$/, 'かった') + 'らなあ' : s + 'といいな') : s;
}
const PREP = { in: 'の中で', on: 'の上で', under: 'の下で', to: 'へ', from: 'から', with: 'といっしょに', without: 'なしで', for: 'のために', about: 'について', like: 'のように', over: 'を越えて', near: 'の近くで', by: 'で' };
const TIDES = [['', '憩い', 'いつも、そうである'], ['FLOW', '満ち', 'いま、これから'], ['EBB', '引き', 'もう起きた']];
const EVIDS = [['', '見た', '自分で知っている'], ['HEAR', '聞き', '人から聞いた'], ['TRACE', '跡', '跡から分かる'], ['DREAM', '夢', '願い、もしも']];
const VOICES = [['', 'そのまま', '〜する'], ['CAUS', 'させる', '人やものに'], ['MID', 'おのずと', 'ひとりでに、自分を']];
const START = { v: 'read', tide: 'EBB', evid: '', voice: '', s: { id: 'child' }, o: { id: 'letter', adj: 'old' }, prep: '', p: { id: 'sea' }, time: '', not: false, q: false };

function builder(ctx) {
  let c = { ...START, ...store.get('compose', {}) };
  const okId = i => !i || ctx.lex.map.has(i); if (![c.v, c.s.id, c.o.id, c.p.id, c.time, c.s.adj, c.o.adj].every(okId)) c = structuredClone(START);
  const by = p => ctx.words.filter(e => p.includes(e.pos));
  const verbs = by(['v', 'adj']), nouns = by(['pron', 'n', 'name']).filter(e => e.id !== 'who' && e.id !== 'what'), adjs = by(['adj']), pure = nouns.filter(e => e.pos !== 'pron');
  const times = ['now', 'today', 'yesterday', 'tomorrow', 'slowly', 'quickly', 'together', 'again', 'here', 'there'].filter(okId);
  const out = h('div.result', { 'aria-live': 'polite' }), form = h('div.steps-form');
  const np = (x, cas) => { const e = ctx.lex.get(x.id); return `${x.id}${e.pos !== 'pron' && x.num ? '.' + x.num : ''}:${cas}${e.pos !== 'pron' && x.adj ? ' ' + x.adj : ''}`; };
  const npJa = x => { const e = ctx.lex.get(x.id), n = clean(e.ja[0]).replace(/、.*/, ''); if (e.pos === 'pron') return n; const a = x.adj ? clean(ctx.lex.get(x.adj).ja[0]) : ''; return a + n + ({ PL: e.cls === 'breath' && !/ども$/.test(n) ? 'たち' : '', DU: 'ふたつ' }[x.num] === 'ふたつ' ? '一対' : x.num === 'PL' && e.cls === 'breath' && !/ども$/.test(n) ? 'たち' : ''); };
  function text() {
    const w = [c.v, c.voice, c.tide, c.evid].filter(Boolean).join('.');
    const p = c.q ? ['q'] : []; if (c.not) p.push('not'); p.push(w); if (c.s.id) p.push(np(c.s, 's')); if (c.o.id) p.push(np(c.o, 'o')); if (c.prep) p.push(c.prep, np(c.p, 'g')); if (c.time) p.push(c.time); p.push(c.q ? '?' : c.tide === 'FLOW' && !c.s.id && !c.evid ? '!' : '.');
    return p.join(' ');
  }
  function ja(o = {}) {
    const d = { ...c, ...o }, e = ctx.lex.get(d.v); let s = '';
    if (d.time) s += ctx.lex.get(d.time).ja[0] + '、';
    if (d.s.id) s += npJa(d.s) + 'が'; if (d.prep) s += npJa(d.p) + PREP[d.prep]; if (d.o.id) s += npJa(d.o) + (e.pos === 'adj' || /^(ほしい|できる)/.test(clean(e.ja[0])) ? 'が' : 'を');
    return s + predicate(e, { ...d, bare: !d.s.id }) + (d.q ? 'か?' : '。');
  }
  const seg = (id, key, xs) => h('div.' + (xs.length === 3 ? 'pick3' : 'pick4'), { role: 'group', ariaLabel: id }, xs.map(([v, l, d]) => h('button.choice', { type: 'button', 'aria-pressed': String(c[key] === v), onclick(e) { c[key] = v; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); show(); } }, h('b', null, l), h('span', null, d))));
  function show() {
    store.set('compose', c); const t = text();
    const grid = h('table.forms.shift', null, h('thead', null, h('tr', null, h('th'), TIDES.map(x => h('th', { scope: 'col' }, x[1])))), h('tbody', null, EVIDS.map(([ev, l]) => h('tr', null, h('th', { scope: 'row' }, l), TIDES.map(([ti]) => h('td', { class: ti === c.tide && ev === c.evid ? 'on' : '' }, h('i.til', null, ctx.lex.form(c.v, [c.voice, ti, ev].filter(Boolean))), h('span', null, predicate(ctx.lex.get(c.v), { ...c, tide: ti, evid: ev, bare: !c.s.id }))))))));
    out.replaceChildren(line(ctx, t, ja(), { size: 'big', gloss: true }), h('h3', null, '潮と確かさを変えると'), h('div.scroll', null, grid));
  }
  const step = (n, title, ...k) => h('fieldset', null, h('legend', null, title), ...k);
  const noun = (key, label, none, first, pool = nouns) => {
    const extra = h('div.row'); const draw = () => { const e = c[key].id && ctx.lex.get(c[key].id); extra.replaceChildren(...(!e || e.pos === 'pron' ? [] : [
      h('label', { htmlFor: `cp-${key}-num` }, '数', h('select', { id: `cp-${key}-num`, onchange(ev) { c[key].num = ev.target.value; show(); } }, [['', 'ひとつ'], ['DU', '一対'], ['PL', '複数']].map(([v, l]) => h('option', { value: v, selected: (c[key].num || '') === v }, l)))),
      h('label', { htmlFor: `cp-${key}-adj` }, 'どんな', h('select', { id: `cp-${key}-adj`, onchange(ev) { c[key].adj = ev.target.value; show(); } }, h('option', { value: '' }, '(なし)'), adjs.map(a => h('option', { value: a.id, selected: c[key].adj === a.id }, clean(a.ja[0]))))) ])); };
    draw(); return [picker(ctx, { id: `cp-${key}`, label, entries: pool, first, value: c[key].id, none, onpick(e) { c[key] = { ...c[key], id: e?.id || '' }; draw(); show(); } }), extra];
  };
  const pbox = h('div'); const drawP = () => pbox.replaceChildren(...(c.prep ? noun('p', '場所や相手', null, ['sea', 'house', 'boat', 'friend', 'school', 'town', 'flat', 'I'], nouns) : []));
  form.append(
    step(1, '動詞', picker(ctx, { id: 'cp-v', label: '動詞', entries: verbs, first: ['read', 'see', 'go', 'eat', 'write', 'sing', 'wait', 'love', 'find', 'lose', 'beautiful'], value: c.v, onpick(e) { c.v = e.id; show(); } })),
    step(2, '潮', seg('潮', 'tide', TIDES)), step(3, '確かさ', seg('確かさ', 'evid', EVIDS)),
    step(4, '主語(だれが)', noun('s', '主語', '言わない(頼む、命じる)', ['I', 'you', 'he_she', 'child', 'mother', 'friend', 'dog', 'wind', 'tide'])),
    step(5, '目的語(なにを)', noun('o', '目的語', 'なし', ['letter', 'book', 'boat', 'song', 'fish', 'sea', 'you', 'moon'])),
    h('details', null, h('summary', null, 'もっと足す(場所、時、打ち消し、問い)'),
      step(6, '場所や相手', h('label', { htmlFor: 'cp-prep' }, 'つなぎ方', h('select', { id: 'cp-prep', onchange(e) { c.prep = e.target.value; drawP(); show(); } }, h('option', { value: '' }, '(なし)'), Object.entries(PREP).filter(([k]) => okId(k)).map(([k, l]) => h('option', { value: k, selected: c.prep === k }, '〜' + l)))), pbox),
      step(7, '時やようす', h('select', { id: 'cp-time', ariaLabel: '時やようす', onchange(e) { c.time = e.target.value; show(); } }, h('option', { value: '' }, '(なし)'), times.map(i => h('option', { value: i, selected: c.time === i }, ctx.lex.get(i).ja[0])))),
      step(8, '態', seg('態', 'voice', VOICES)),
      h('div.row', null, h('label.check', { htmlFor: 'cp-not' }, h('input', { id: 'cp-not', type: 'checkbox', checked: c.not, onchange(e) { c.not = e.target.checked; show(); } }), '打ち消す'), h('label.check', { htmlFor: 'cp-q' }, h('input', { id: 'cp-q', type: 'checkbox', checked: c.q, onchange(e) { c.q = e.target.checked; show(); } }), 'たずねる'))),
    h('button.quiet', { type: 'button', onclick() { store.set('compose', START); root2.replaceWith(builder(ctx)); } }, 'はじめからやり直す'));
  drawP(); show(); const root2 = h('div.composer', null, form, out); return root2;
}

function reader(ctx) {
  const out = h('div', { 'aria-live': 'polite' }); const sample = (() => { try { return compose(ctx.lex, 'lose.EBB I:s boat:o that give.EBB father:s I:g .').text; } catch { return ''; } })();
  const input = h('textarea', { id: 'cp-parse', rows: 2, spellcheck: false, value: store.get('parse', sample), oninput: draw, ariaLabel: 'ティロヴェンの文' });
  function draw() {
    store.set('parse', input.value); const xs = ctx.parser.analyze(input.value).filter(x => !x.punct);
    // 直前の標と合う名詞、文のなかで動詞らしい位置を手がかりに、候補を並べかえる
    let prev = null; out.replaceChildren(h('ol.parse', null, xs.map((x, i) => {
      const art = prev?.analyses.find(a => a.article); const sc = a => a.article ? 3 : ((e => (art && (e.pos === 'n' || e.pos === 'name') ? 4 : 0) + (i === 0 && e.pos === 'v' ? 2 : 0) + (e.fixed ? 2 : 0) - a.feats.length * .1)(ctx.lex.get(a.id)));
      const as = [...x.analyses].sort((a, b) => sc(b) - sc(a)); prev = x;
      const say = a => a.article ? [`標: ${CLASSES[a.cls]}・${CASE_JA[a.cas]}`] : [ctx.lex.get(a.id).ja.slice(0, 2).join('、'), h('span.sub', null, ' ' + [POS_JA[ctx.lex.get(a.id).pos], ...a.feats.map(f => FEAT_JA[f]), ...(a.cas ? [CASE_JA[a.cas]] : [])].join('・'))];
      return h('li', null, tide(x.surface), h('b', null, x.surface), as.length ? [h('p', null, say(as[0])), !as[0].article && h('a', { href: '#w-' + as[0].id.replace(/_/g, '-') }, '辞書'), as.length > 1 && h('details', null, h('summary', null, `ほかの読み ${as.length - 1}`), as.slice(1, 6).map(a => h('p', null, say(a))))] : h('p.sub', null, '辞書にありません'));
    })));
  }
  setTimeout(draw, 30);
  return h('section.parsebox', null, h('h2', null, '文を読み解く'), h('p.sub', null, 'ティロヴェンの文を打つと、一語ずつほどきます。'), input, out);
}
export default { id: 'compose', title: '組み立て', render(root, ctx) { root.append(h('div.page', null, h('h1', null, '文を組み立てる'), builder(ctx), reader(ctx))); } };
