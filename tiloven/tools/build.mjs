// data/ を検査して site/data/ にまとめる。  node tools/build.mjs [--force]
// --force: エラーのある記録だけ外して続ける(ほかの担当の作業中に使う)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadEntries, loadJson } from './lib.mjs';
import { Lexicon, compose, paradigm } from '../engine/morph.js';

const force = process.argv.includes('--force');
const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/check.mjs')], { encoding: 'utf8' });
if (r.status && !force) { process.stdout.write(r.stdout + r.stderr); console.log('エラーを直してから、もう一度。'); process.exit(1); }

let dropped = 0; const bad = [];
let entries = loadEntries(() => { dropped++; });
for (let again = true; again;) { // 部品が欠けた語は芋づる式に外す
  const lex = new Lexicon(entries); again = false;
  entries = entries.filter(e => { try { paradigm(lex, e.id); return true; } catch { again = true; dropped++; return false; } });
}
const lex = new Lexicon(entries);
const ok = (t, at) => { try { compose(lex, t); return true; } catch (e) { bad.push(`${at}: ${e.message}`); return false; } };
const inline = (o, at) => { // 説明文の中の [[記法]] も確かめる
  if (typeof o === 'string') for (const m of o.matchAll(/\[\[(.+?)\]\]/g)) ok(m[1], at);
  else if (o && typeof o === 'object') for (const k in o) inline(o[k], at + '/' + k);
};
const words = entries.map(({ _at, ...e }) => { if (e.ex && !ok(e.ex.t, _at)) delete e.ex; return e; });
const texts = loadJson('texts').flatMap(({ at, data }) => [].concat(data).map(x => ({ ...x, lines: x.lines.filter((l, i) => l.br || ok(l.t, `${at} ${x.id} 行${i}`)) })));
const lessons = loadJson('lessons').flatMap(({ at, data }) => { inline(data, at); return data; });
if (lessons.length > 1) for (let i = lessons.length - 1; i >= 0; i--) if (lessons[i].sample) lessons.splice(i, 1);
const gp = path.join(ROOT, 'data/grammar.json');
const grammar = existsSync(gp) ? JSON.parse(readFileSync(gp, 'utf8')).sections : [];
inline(grammar, 'data/grammar.json');
(function walk(o, p) { if (o && typeof o === 'object') { if (typeof o.t === 'string') ok(o.t, p); for (const k in o) walk(o[k], p + '/' + k); } })(grammar, 'grammar');

if (bad.length) { bad.slice(0, 40).forEach(m => console.log('✗ ' + m)); if (!force) process.exit(1); }
const out = path.join(ROOT, 'site/data'); mkdirSync(out, { recursive: true });
const put = (n, a) => writeFileSync(path.join(out, n + '.json'), '[\n' + a.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
put('lexicon', words); put('texts', texts); put('lessons', lessons); put('grammar', grammar);
const has = f => existsSync(path.join(ROOT, f));
const fonts = has('fonts') ? readdirSync(path.join(ROOT, 'fonts')).filter(f => /\.(woff2|woff|ttf)$/.test(f)).filter(f => /woff2$/.test(f)) : [];
put('manifest', [{ voice: has('engine/voice.js'), views: ['script', 'history'].filter(v => has(`site/views/${v}.js`)), font: fonts.find(f => /Regular/.test(f)) || fonts[0] || null, bold: fonts.find(f => /Bold/.test(f)) || null }]);
console.log(`site/data: 語 ${words.length} 読み物 ${texts.length} レッスン ${lessons.length} 文法の章 ${grammar.length}${dropped + bad.length ? ` / 外した記録 ${dropped + bad.length}` : ''}`);
