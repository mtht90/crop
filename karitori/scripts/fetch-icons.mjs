// 強化画面で使うアイコンを game-icons.net(CC BY 3.0)から取り、src/icons.json にまとめる
// 使い方: node scripts/fetch-icons.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const USE = {
  fist: 'lorc/fist', hold: 'lorc/hand', bag: 'delapouite/basket', boot: 'lorc/boots', magnet: 'lorc/magnet', fork: 'delapouite/pitchfork', width: 'delapouite/rake', swing: 'lorc/quick-slash',
  field: 'delapouite/expand', auto: 'delapouite/seedling', sow: 'delapouite/plant-seed', grow: 'delapouite/fertilizer-bag', price: 'delapouite/price-tag', coin: 'delapouite/two-coins', lock: 'lorc/padlock', gear: 'lorc/cog',
};
const out = {};
for (const [k, n] of Object.entries(USE)) {
  const svg = execFileSync('curl', ['-sf', '-m', '20', `https://game-icons.net/icons/ffffff/transparent/1x1/${n}.svg`], { encoding: 'utf8' });
  out[k] = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join('');
  if (!out[k]) throw new Error('パスがありません: ' + n);
}
fs.writeFileSync('src/icons.json', JSON.stringify(out, null, 1));
