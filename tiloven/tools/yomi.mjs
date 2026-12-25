// 訳語の読み(data/yomi.json)の手入れ。辞書をひらがなで引くために使う。
//   node tools/yomi.mjs                    読みのない訳語と、もう使われていない読みを数える
//   node tools/yomi.mjs --draft            足りない読みの下書きを「訳語<TAB>読み」で出す(要: pip install pykakasi)
//   node tools/yomi.mjs --add < 直した.tsv  目で見て直した「訳語<TAB>読み」を加える。前からある読みは上書き
//   node tools/yomi.mjs --prune            もう使われていない読みを消す
// 読みはひらがな。二通りあるときは「りく/おか」。訳語の(かっこ)と頭の「〜」は読まない。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEntries } from './lib.mjs';

const FILE = path.join(ROOT, 'data/yomi.json');
export const loadYomi = () => existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
export const needsYomi = j => /[一-龥々]/.test(j);
export const missingYomi = (entries, y = loadYomi()) => [...new Set(entries.flatMap(e => e.ja).filter(j => needsYomi(j) && !y[j]))];
const OK = /^[ぁ-ゖー]+(\/[ぁ-ゖー]+)*$/;
const save = y => writeFileSync(FILE, '{\n' + Object.keys(y).sort().map(k => `${JSON.stringify(k)}: ${JSON.stringify(y[k])}`).join(',\n') + '\n}\n');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const y = loadYomi(), entries = loadEntries(() => {}), miss = missingYomi(entries, y), used = new Set(entries.flatMap(e => e.ja)), old = Object.keys(y).filter(k => !used.has(k));
  if (process.argv.includes('--draft')) {
    const py = 'import sys,json,re,pykakasi\nk=pykakasi.kakasi()\nfor w in json.load(sys.stdin):\n  s=re.sub(r"[((].*?[))]","",w).replace("〜","")\n  r="".join(x["hira"] for x in k.convert(s))\n'
      + '  if re.search(r"[ぁ-ん]人$",s) or s=="人": r=re.sub("にん$","ひと",r)\n  if re.search("の日$",s): r=re.sub("にち$","ひ",r)\n  if re.search("の月$",s): r=re.sub("がつ$","つき",r)\n'
      + '  r=re.sub("[・、 ]","",r).replace("ちーさ","ちいさ")\n  r="".join(chr(ord(c)-96) if "ァ"<=c<="ヶ" else c for c in r)\n  print(w+"\\t"+r)';
    const r = spawnSync('python3', ['-c', py], { input: JSON.stringify(miss), encoding: 'utf8' });
    if (r.status) { console.error(r.stderr); process.exit(1); } process.stdout.write(r.stdout);
  } else if (process.argv.includes('--add')) {
    let n = 0, ng = 0;
    for (const l of readFileSync(0, 'utf8').split('\n')) { if (!l.trim()) continue; const [k, v] = l.split('\t'); if (!v || !OK.test(v)) { console.log('✗ 読みはひらがなで: ' + l); ng++; continue; } if (!used.has(k)) { console.log('✗ 辞書にない訳語: ' + k); ng++; continue; } y[k] = v; n++; }
    save(y); console.log(`${n} 件を加えました${ng ? `。${ng} 件は加えていません` : ''}`); process.exit(ng ? 1 : 0);
  } else if (process.argv.includes('--prune')) { for (const k of old) delete y[k]; save(y); console.log(`${old.length} 件を消しました`); }
  else { console.log(`読み ${Object.keys(y).length} 件 / 足りない ${miss.length} 件 / 使われていない ${old.length} 件`); if (miss.length) console.log(miss.slice(0, 40).join('、') + '\n→ --draft で下書き、目で直して --add'); }
}
