// 注意: data.js の値段は、A案を入れる前のもの(並べる順番の元になる)。書き出し直すと順番が変わるので、作り直すときだけ使う
// src/data.ts から、決めるページ用の数字とアイコンを書き出す: node design/decide/data.mjs
import { build } from 'esbuild'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '../../src');
const r = await build({ entryPoints: [path.join(src, 'data.ts')], bundle: true, format: 'esm', write: false }), m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
fs.writeFileSync(path.join(here, 'data.js'), 'self.KARI = {\nCROPS: ' + JSON.stringify(m.CROPS) + ',\nFIELD: ' + JSON.stringify(m.FIELD) + ', GOLD: ' + m.GOLD + ',\nBASE: ' + JSON.stringify(m.BASE) + ',\nNODES: [\n' + m.NODES.map((n) => JSON.stringify(n)).join(',\n') + '\n]};\n');
const ic = JSON.parse(fs.readFileSync(path.join(src, 'icons.json'), 'utf8')), use = new Set([...m.NODES.map((n) => n.icon), 'basket', 'coins', 'sun', 'eye', 'hut']);
fs.writeFileSync(path.join(here, 'icons.js'), '// game-icons.net (CC BY 3.0)\nself.ICONS = {\n' + [...use].filter((k) => ic[k]).map((k) => JSON.stringify(k) + ': ' + JSON.stringify(ic[k])).join(',\n') + '\n};\n');
