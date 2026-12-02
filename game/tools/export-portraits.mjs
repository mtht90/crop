// Renders the select-screen portraits of the VRoid characters with the game's own
// portrait code (dev server, ?liveportraits) and saves them as WebP:
//   public/assets/portraits/<id>-{face,bust,eyes}.webp
// Usage: (npm run dev in another shell) node tools/export-portraits.mjs [url]
import fs from 'node:fs';
// PLAYWRIGHT=<path to playwright/index.mjs> when it isn't installed in this project.
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/?liveportraits';
const out = new URL('../public/assets/portraits/', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(url);
await page.waitForFunction(() => window.__app && window.__portraits, null, { timeout: 180000 });
const ids = await page.evaluate(async () => {
  const ids = ['ameri', 'arrow', 'blaze', 'don', 'kagetsu', 'lala', 'piko', 'rei', 'star', 'trick', 'zip'];
  window.__app.menus.select(() => {}, () => {});
  return ids;
});
// Wait until every VRoid portrait has been rendered, then save them.
const dump = await page.evaluate(async (ids) => {
  await window.__portraits.allDone;
  return window.__portraits.dumpPortraits(ids);
}, ids);
for (const id of ids) for (const k of ['face', 'bust', 'eyes']) await sharp(Buffer.from(dump[id][k].split(',')[1], 'base64')).webp({ quality: 88, alphaQuality: 90 }).toFile(`${out}${id}-${k}.webp`);
console.log('exported', fs.readdirSync(out).length, 'files');
await browser.close();
