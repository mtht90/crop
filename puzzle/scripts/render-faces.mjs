// VRM → 顔アイコン PNG を作る
//   npm run faces            … faces.config.json に書いた VRM を全部撮る
// 出力: public/faces/<id>_<表情>.png と public/faces/index.json
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // 入っている Playwright を使う
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'faces.config.json'), 'utf8'));
const outDir = path.join(root, 'public/faces');
fs.mkdirSync(outDir, { recursive: true });

const server = await createServer({ root, configFile: false, server: { port: 5199, fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text()); });
await page.goto('http://localhost:5199/facegen.html');
await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });

const only = process.argv.slice(2);
for (const c of cfg.characters) {
  if (only.length && !only.includes(c.id)) continue;
  const abs = path.resolve(root, c.vrm);
  console.log(`撮影中: ${c.id} (${c.vrm})`);
  const shots = await page.evaluate(([u, o]) => window.shoot(u, o), [`/@fs${abs}`, c.camera ?? {}]);
  for (const [name, url] of Object.entries(shots)) {
    fs.writeFileSync(path.join(outDir, `${c.id}_${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(cfg.characters.map(({ vrm, camera, ...rest }) => rest), null, 1));
await browser.close();
await server.close();
console.log('できました → public/faces/');
