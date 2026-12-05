import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// public/vrm/ に置かれた .vrm を一覧にして vrm/index.json として配信・出力する
function vrmIndex(): Plugin {
  const dir = path.resolve('public/vrm');
  const list = () =>
    fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.vrm')).sort() : [];
  return {
    name: 'vrm-index',
    configureServer(server) {
      server.middlewares.use('/vrm/index.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(list()));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'vrm/index.json', source: JSON.stringify(list()) });
    },
  };
}

// ビルド後: オフライン用に保存するファイルの一覧(sw.js が読む)。フォントの .woff(古い形式)は入れない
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
      const list = files.filter((f) => !skip(f)).map((f) => './' + f);
      fs.writeFileSync(path.join(out, 'precache.json'), JSON.stringify(list));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [vrmIndex(), precacheList()],
  build: { chunkSizeWarningLimit: 2000 },
});
