import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// ビルド後: オフライン用に保存するファイルの一覧(precache.json)を作り、
// sw.js の __VERSION__ を全ファイルの中身から作った値に置きかえる(中身が変われば新しい版として入る)
function pwa(): Plugin {
  return {
    name: 'pwa-precache',
    apply: 'build',
    closeBundle() {
      const out = path.resolve('dist');
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of fs.readdirSync(d).sort()) {
          const full = path.join(d, f);
          if (fs.statSync(full).isDirectory()) walk(full);
          else files.push(path.relative(out, full).split(path.sep).join('/'));
        }
      };
      walk(out);
      const skip = (f: string) => f === 'sw.js' || f === 'precache.json' || f.endsWith('.md');
      const list = files.filter((f) => !skip(f));
      const hash = crypto.createHash('sha256');
      for (const f of list) hash.update(f).update(fs.readFileSync(path.join(out, f)));
      fs.writeFileSync(path.join(out, 'precache.json'), JSON.stringify(list.map((f) => './' + f)));
      const sw = path.join(out, 'sw.js');
      fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [pwa()],
  build: { chunkSizeWarningLimit: 2000 },
});
