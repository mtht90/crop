import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Only for the public web site (npm run build:site): home-screen icon, app manifest, link preview. Files come from site/. */
const site = (): Plugin => ({
  name: 'site',
  generateBundle() { for (const f of readdirSync('site')) if (f !== 'head.html') this.emitFile({ type: 'asset', fileName: f, source: readFileSync(`site/${f}`) }); },
  transformIndexHtml: (h) => h.replace(/\s*<meta name="claude:search"[^>]*>/, '\n' + readFileSync('site/head.html', 'utf8').trimEnd()),
});
export default defineConfig({
  base: './',
  plugins: process.env.VITE_SITE ? [site()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 },
  server: { host: true },
});
