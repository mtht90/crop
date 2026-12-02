// dist/ からアーティファクト用のページ(doctype/head なしの本文)と付属ファイル一覧を作る。
// 使い方: node scripts/make-artifact.mjs <出力先ディレクトリ>
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('出力先を指定してください');
const dist = path.resolve('dist');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(dist, out, { recursive: true });
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
const keep = head.match(/<(link|script)[^>]*>(<\/script>)?/g).filter((t) => !/preconnect/.test(t)).join('\n');
const page = `<title>COINFALL Rogue Pusher</title>
<meta name="theme-color" content="#170c30">
${keep}
${body.trim()}
`;
fs.writeFileSync(path.join(out, 'index.html'), page);
const files = {};
for (const dir of ['assets', 'sfx']) {
  for (const f of fs.readdirSync(path.join(out, dir))) files[`${dir}/${f}`] = `${dir}/${f}`;
}
fs.writeFileSync(path.join(out, 'files.json'), JSON.stringify(files, null, 1));
console.log(Object.keys(files).length, 'files');
