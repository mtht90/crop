// Render 256px thumbnails for local 3D models that have none.
// usage: (in assets-library/) python3 -m http.server 8765 &  node tools/make_thumbs.js
// needs playwright. Writes <model dir>/_thumbs/<file>.jpg, then run build_catalog.py again.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const models = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog/models.json')));
const todo = models.filter((m) => m.local && !m.thumb && m.local.file).map((m) => m.local.file);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 256, height: 256 } });
  await p.goto('http://localhost:8765/tools/thumbs.html');
  await p.waitForFunction(() => window.ready);
  let ok = 0;
  for (const f of todo) {
    const out = path.join(ROOT, path.dirname(f), '_thumbs', path.basename(f) + '.jpg');
    if (fs.existsSync(out)) continue;
    const r = await p.evaluate((u) => window.renderThumb(u), f);
    if (r.startsWith('data:')) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(r.split(',')[1], 'base64'));
      ok++;
    } else console.log(f, r);
  }
  console.log('thumbs', ok, '/', todo.length);
  await b.close();
})();
