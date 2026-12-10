import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// ビルド後: オフライン用に保存するファイルの一覧(sw.js が読む)
function precacheList(): Plugin {
  return {
    name: 'precache-list',
    apply: 'build',
    closeBundle() {
      const out = path.resolve('dist');
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of fs.readdirSync(d)) {
          const full = path.join(d, f);
          if (fs.statSync(full).isDirectory()) walk(full);
          else files.push(path.relative(out, full).split(path.sep).join('/'));
        }
      };
      walk(out);
      const skip = (f: string) => f.endsWith('.woff') || f === 'sw.js' || f === '_headers' || f.endsWith('.md') || f === 'precache.json';
      fs.writeFileSync(path.join(out, 'precache.json'), JSON.stringify(files.filter((f) => !skip(f)).map((f) => './' + f)));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [precacheList()],
  build: { chunkSizeWarningLimit: 2000 },
  server: { host: true },
});
