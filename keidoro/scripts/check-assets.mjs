// public/assets に必要な素材がそろっているかを表示する。
import fs from 'node:fs';
import path from 'node:path';

const ASSETS = path.resolve(import.meta.dirname, '../public/assets');
const cfg = JSON.parse(fs.readFileSync(path.join(ASSETS, 'config.json'), 'utf8'));
const has = (rel) => fs.existsSync(path.join(ASSETS, rel));
const rows = [];
const add = (label, files, required) => rows.push([files.some(has) ? 'OK  ' : required ? 'なし' : '(任意)', label, files.join(' または ')]);

for (const c of cfg.characters) add(`キャラ ${c.name}`, [c.vrm], true);
add('ステージ', cfg.stage.files, true);
add('アニメーション', [cfg.animations], true);
add('夜空', [cfg.sky.hdr], false);
add('フォント', cfg.font.files, false);
for (const [k, v] of Object.entries(cfg.audio)) add(`音 ${k}`, [v], false);

for (const r of rows) console.log(r.join('  '));
