// node script/shot.mjs 出力.png [html]
import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright');
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 800 } });
await p.goto('file://' + (process.argv[3] || new URL('specimen.html', import.meta.url).pathname)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
await p.screenshot({ path: process.argv[2], fullPage: true }); await b.close();
