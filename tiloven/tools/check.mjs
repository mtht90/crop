import { loadEntries, loadJson } from './lib.mjs';
import { Lexicon, compose, ARTICLES, AFFIXES, CLASSES } from '../engine/morph.js';
import { validProto } from '../engine/phon.js';
const only = process.argv.slice(2); const errs = [], warns = [];
const err = m => errs.push(m), warn = m => warns.push(m);
const entries = loadEntries(err), lex = new Lexicon(entries);
const POS = 'n v adj adv prep conj pron num part intj name'.split(' ');
const KEYS = new Set('id proto from fixed pos cls ja gloss note sem ex tags _at'.split(' '));
const forms = new Map(), func = new Map();
for (const c of Object.values(ARTICLES)) for (const f of Object.values(c)) func.set(f, '標');
for (const e of entries) if (e.fixed) { if (e.pos === 'pron') for (const x of ['', 'r', 's']) func.set(e.fixed + x, e.id); else func.set(e.fixed, e.id); }
const use = (t, at) => { try { return compose(lex, t); } catch (x) { err(`${at} 「${t}」: ${x.message}`); } };
for (const e of entries) {
  const at = `${e._at} ${e.id}`;
  for (const k of Object.keys(e)) if (!KEYS.has(k)) err(`${at}: 知らない項目 ${k}`);
  if (!/^(I|[a-z][a-z0-9_]*)$/.test(e.id)) err(`${at}: id の形`);
  if (!POS.includes(e.pos)) err(`${at}: pos ${e.pos}`);
  if (['n', 'name'].includes(e.pos) ? !CLASSES[e.cls] : e.cls) err(`${at}: cls ${e.cls}`);
  if (!Array.isArray(e.ja) || !e.ja.length || e.ja.some(j => !j || typeof j !== 'string')) err(`${at}: ja は文字列の配列`);
  if (e.fixed && !e._at.includes('00_core')) err(`${at}: fixed は使えない`);
  if (e.proto && !validProto(e.proto)) err(`${at}: 祖語形 ${e.proto} は音の決まりに合わない`);
  if (e.proto && (e.proto.match(/[aeiou]/g) || []).length > 4) err(`${at}: 語根が長すぎる ${e.proto}`);
  if (e.from) for (const p of e.from) if (!AFFIXES[p] && !lex.map.has(p)) err(`${at}: 部品 ${p} がない`); else if (lex.map.get(p)?.fixed) err(`${at}: 部品 ${p} は fixed の語なので音がつかない`);
  try {
    const f = lex.form(e.id); if (!e.fixed && func.has(f)) err(`${at}: 今の形「${f}」が機能語(${func.get(f)})と同じ`);
    if (e.from && !validProto(lex.stem(e.id))) err(`${at}: 組み立てた形 ${lex.stem(e.id)} が音の決まりに合わない`);
    if (f.length > 14) warn(`${at}: 長い語 ${f}`);
    (forms.get(f) || forms.set(f, []).get(f)).push(e);
  } catch (x) { err(`${at}: ${x.message}`); }
  if (e.ex) { if (!e.ex.t || !e.ex.ja) err(`${at}: ex は {t, ja}`); else use(e.ex.t, at + ' 例文'); }
}
let homo = 0;
for (const [f, es] of forms) if (es.length > 1) { homo++; const m = `同じ形「${f}」: ${es.map(e => `${e.id}(${e._at})`).join(' / ')}`; (es.length > 2 || new Set(es.map(e => e.pos)).size < es.length ? err : warn)(m); }
let lines = 0;
for (const { at, data } of loadJson('texts')) for (const x of [].concat(data)) {
  if (x.title?.t) use(x.title.t, `${at} ${x.id} 題`);
  (x.lines || []).forEach((l, i) => { if (l.br) return; lines++; if (!l.t || !l.ja) err(`${at} ${x.id} 行${i}: t と ja が要る`); else use(l.t, `${at} ${x.id} 行${i}`); });
}
// レッスンなど: どこにあっても {t:"..."} は記法とみなす
let lessonLines = 0;
for (const { at, data } of loadJson('lessons')) (function walk(o, p) { if (o && typeof o === 'object') { if (typeof o.t === 'string') { lessonLines++; use(o.t, `${at} ${p}`); } for (const k in o) walk(o[k], p + '/' + k); } })(data, '');
import { readFileSync, existsSync } from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs';
let gLines = 0; const gp = path.join(ROOT, 'data/grammar.json');
if (existsSync(gp)) JSON.parse(readFileSync(gp, 'utf8')).sections.forEach(s => s.blocks.forEach((b, i) => { if (typeof b.t === 'string') { gLines++; use(b.t, `data/grammar.json ${s.id}/${i}`); } }));
const show = a => only.length ? a.filter(m => only.some(o => m.includes(o.replace(/^.*tiloven\//, '')))) : a;
const E = show(errs), W = show(warns);
W.slice(0, 40).forEach(m => console.log('注意 ' + m)); E.slice(0, 120).forEach(m => console.log('✗ ' + m));
console.log(`語 ${entries.length}(根 ${entries.filter(e => e.proto).length} / 派生・合成 ${entries.filter(e => e.from).length})例文 ${entries.filter(e => e.ex).length} 読み物の行 ${lines} 教材の文 ${lessonLines} 文法書の文 ${gLines} 同形 ${homo} / エラー ${E.length} 注意 ${W.length}`);
process.exit(E.length ? 1 : 0);
