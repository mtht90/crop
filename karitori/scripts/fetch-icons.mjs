// スキルツリーと画面で使うアイコンを game-icons.net(CC BY 3.0)から取り、src/ui/icons.json にまとめる
// 使い方: node scripts/fetch-icons.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const UI = ['delapouite/two-coins', 'delapouite/plant-seed', 'lorc/padlock', 'delapouite/speaker', 'delapouite/speaker-off', 'lorc/sunrise', 'lorc/sun', 'lorc/moon', 'lorc/crown', 'lorc/wheat', 'delapouite/farmer', 'lorc/cog', 'lorc/trophy'];
const used = [...new Set([...fs.readFileSync('src/sim/tree.ts', 'utf8').matchAll(/'((?:lorc|delapouite|skoll)\/[\w-]+)'/g)].map((m) => m[1]).concat(UI))].sort();
const out = {};
for (const k of used) {
  const svg = execFileSync('curl', ['-sf', '-m', '20', `https://game-icons.net/icons/ffffff/transparent/1x1/${k}.svg`], { encoding: 'utf8' });
  out[k] = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join('');
  if (!out[k]) throw new Error('パスがありません: ' + k);
}
fs.writeFileSync('src/ui/icons.json', JSON.stringify(out, null, 1));
console.log(used.length, '個');
