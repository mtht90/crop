// assets-src/*.zip から、使う素材だけを public/assets/ に取り出す。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import subsetFont from 'subset-font';

const OUT = 'public/assets';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function unzip(id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `nova-${id}-`));
  execFileSync('unzip', ['-q', '-o', `assets-src/${id}.zip`, '-d', dir]);
  return dir;
}
function find(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = find(p, name); if (r) return r; }
    else if (e.name === name && !p.includes('__MACOSX')) return p;
  }
  return null;
}
function copy(dir, name, to) {
  const src = find(dir, name);
  if (!src) throw new Error(`${name} が見つからない`);
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.copyFileSync(src, path.join(OUT, to));
}

// 武器・装備のアイコン(Ravenmore 無料版)
const rv = unzip('ravenmore');
for (const f of fs.readdirSync(path.dirname(find(rv, 'icon_1.png')))) copy(rv, f, `icons/${f}`);

// カード枠(MarcixLab 無料サンプル)
const mx = unzip('marcix-card');
for (const f of ['frame_gear_mech.png', 'core_3_rare.png', 'cost_mech.png', 'ufo.png', 'satellite.png', 'token_planet.png'])
  copy(mx, f, `card/${f}`);

// UI(Kawaii GUI Pack 無料版)
const kw = unzip('kawaii-gui');
copy(kw, 'Mega Panel Pack.png', 'ui/kawaii-panels.png');
for (const f of ['Pannel-Button.png', 'Panel-Button 2.png', 'Slider-Interactive.png', 'NEW Button Slider.png'])
  copy(kw, f, `ui/${f.replace(/ /g, '-').toLowerCase()}`);

// 文字(源泉丸ゴシック・OFL)。ゲームで使う文字だけに絞って woff2 にする
function collectText(dir) {
  let t = '';
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) t += collectText(p);
    else if (/\.(ts|html|css)$/.test(e.name)) t += fs.readFileSync(p, 'utf8');
  }
  return t;
}
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const kana = Array.from({ length: 0x30ff - 0x3041 + 1 }, (_, i) => String.fromCharCode(0x3041 + i)).join('');
const text = [...new Set(ascii + kana + '、。・ー→×%!?「」『』()+-' + collectText('src') + fs.readFileSync('index.html', 'utf8'))].join('');
fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
for (const w of ['H', 'B']) {
  const out = await subsetFont(fs.readFileSync(`assets-src/gensen-${w}.otf`), text, { targetFormat: 'woff2' });
  fs.writeFileSync(path.join(OUT, `fonts/gensen-${w}.woff2`), out);
}
fs.copyFileSync('assets-src/gensen-OFL.txt', path.join(OUT, 'fonts/OFL.txt'));

console.log(`${OUT} に素材を用意しました`);
