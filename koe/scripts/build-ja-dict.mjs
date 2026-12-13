// 日本語の辞書(NAIST Japanese Dictionary、Open JTalk 1.11 版)を、ブラウザで読める形にする。
//
//   node scripts/build-ja-dict.mjs <naist-jdic.csv> [unidic-csj.csv ...] <matrix.def> [出力先 public/dict]
//
// 元のファイルは Open JTalk 1.11(https://open-jtalk.sourceforge.net/)の mecab-naist-jdic/ にある
// naist-jdic.csv と unidic-csj.csv(Open JTalk の辞書はこの 2 つから作る)と matrix.def。
// (CSV は UTF-8 か EUC-JP。各語の読み・発音・アクセント型「核の位置/拍の数」・アクセント結合の規則つき)。
// 出力の ja-dict.json は、表(品詞・規則)と、gzip して base64 にした語の一覧・読みの索引・連接コスト表。
// 人名・地名・組織名のうち、使われにくい(コストの大きい)ものは除いて小さくする。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const csvPaths = args.filter((a) => a.endsWith('.csv'));
const matrixPath = args.find((a) => a.endsWith('.def'));
const outDir = args.find((a) => !a.endsWith('.csv') && !a.endsWith('.def')) ?? 'public/dict';
if (!csvPaths.length || !matrixPath) {
  console.error('使い方: node scripts/build-ja-dict.mjs <naist-jdic.csv> [unidic-csj.csv ...] <matrix.def> [出力先]');
  process.exit(1);
}

const decode = (buf) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('euc-jp').decode(buf); }
};
const text = csvPaths.map((p) => decode(fs.readFileSync(p))).join('\n');
const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

// CSV の 1 行(引用符つきの欄もある)
function splitCsv(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

// 元の辞書の明らかな誤り(「食べに行く」が「ショクベニ」と読まれる、など)
const BAD = new Set(['食べに,ショクベニ']);

const posOf = new Map(); // 文脈 ID → 品詞
const rules = [];
const ruleIdx = new Map();
const seen = new Map();
let dropped = 0;
for (const line of text.split('\n')) {
  if (!line) continue;
  const f = splitCsv(line);
  if (f.length < 15) continue;
  const [surface, id, , cost, pos, pos1, pos2, pos3, ctype, cform, , reading, pron0, acc, rule] = f;
  if (surface.includes('\t') || surface.includes('\n')) continue;
  if (pos1 === '固有名詞' && +cost > 6000) { dropped++; continue; }
  if (BAD.has(`${surface},${reading}`)) { dropped++; continue; }
  posOf.set(+id, [pos, pos1, pos2, pos3, ctype, cform].join(','));
  if (!ruleIdx.has(rule)) { ruleIdx.set(rule, rules.length); rules.push(rule); }
  // 発音の ’ は Open JTalk の無声化の印。無声化はこちらで決めるので外す
  const pron = pron0.replace(/’/g, '');
  const key = [surface, id, reading, pron, acc, rule].join('\t');
  const prev = seen.get(key);
  if (prev === undefined || +cost < prev) seen.set(key, +cost);
}

const entries = [];
for (const [key, cost] of seen) {
  const [surface, id, reading, pron, acc, rule] = key.split('\t');
  entries.push({ surface, id: +id, cost, reading, pron, acc, rule: ruleIdx.get(rule) });
}
// 表記の順に並べる(ブラウザでは二分探索で引く。比べ方は JS の文字列比較と同じ)
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
entries.sort((a, b) => cmp(a.surface, b.surface) || a.cost - b.cost);
const lines = entries.map((e) => [e.surface, e.id, e.cost, e.reading, e.pron === e.reading ? '' : e.pron, e.acc, e.rule].join('\t'));
// 読み(ひらがな)の順の索引: かなだけで書いた文も引けるように
const order = entries.map((_, i) => i);
const rkey = entries.map((e) => toHira(e.reading));
order.sort((a, b) => cmp(rkey[a], rkey[b]) || entries[a].cost - entries[b].cost);

// 連接コスト(前の語の右文脈 ID × 次の語の左文脈 ID)
const mlines = fs.readFileSync(matrixPath, 'utf8').split('\n');
const [nR, nL] = mlines[0].trim().split(/\s+/).map(Number);
const matrix = new Int16Array(nR * nL);
for (let i = 1; i < mlines.length; i++) {
  const p = mlines[i].trim().split(/\s+/);
  if (p.length < 3) continue;
  matrix[+p[0] * nL + +p[1]] = Math.max(-32768, Math.min(32767, +p[2]));
}

const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).toString('base64');
const maxPos = Math.max(...posOf.keys());
const pos = Array.from({ length: maxPos + 1 }, (_, i) => posOf.get(i) ?? '');
const out = {
  format: 1,
  source: 'NAIST Japanese Dictionary (Open JTalk mecab-naist-jdic), BSD license',
  count: lines.length,
  pos,
  rules,
  entries: gz(Buffer.from(lines.join('\n'), 'utf8')),
  readingIndex: gz(Buffer.from(new Int32Array(order).buffer)),
  matrix: { nR, nL, data: gz(Buffer.from(matrix.buffer)) },
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'ja-dict.json'), JSON.stringify(out));
console.log(`語 ${lines.length}(除いた固有名詞 ${dropped})、規則 ${rules.length}、連接表 ${nR}×${nL} → ${(fs.statSync(path.join(outDir, 'ja-dict.json')).size / 1e6).toFixed(1)} MB`);
