import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// キャラクター(VRM)・サムネ・モーションは、バレーゲーム(../volley/public)と同じファイルを使う。
// 開発中はそこから配信し、ビルド時は dist にコピーする(リポジトリに同じ大きなファイルを2つ置かない)
const SHARED = path.resolve('../volley/public');
const SHARED_FILES = ['vrm/free5.vrm', 'vrm/kitsune.vrm', 'vrm/ki.vrm', 'vrm/neon-neko.vrm',
  'vrm/thumbs/free5.jpg', 'vrm/thumbs/kitsune.jpg', 'vrm/thumbs/ki.jpg', 'vrm/thumbs/neon-neko.jpg',
  'assets/anim/motions.json'];

function shared(): Plugin {
  return {
    name: 'shared-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const u = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!SHARED_FILES.includes(u)) return next();
        const f = path.join(SHARED, u);
        const ext = path.extname(f);
        res.setHeader('Content-Type', ext === '.json' ? 'application/json' : ext === '.jpg' ? 'image/jpeg' : 'application/octet-stream');
        fs.createReadStream(f).pipe(res);
      });
    },
    generateBundle() {
      for (const f of SHARED_FILES) this.emitFile({ type: 'asset', fileName: f, source: fs.readFileSync(path.join(SHARED, f)) });
    },
  };
}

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

// --mode artifact … claude.ai のアーティファクトとして公開する版(dist-artifact へ。フォントは Google Fonts、オフライン用ファイルなし)
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    plugins: artifact ? [shared()] : [shared(), precacheList()],
    resolve: artifact ? { alias: [{ find: /^\.\/fonts$/, replacement: path.resolve('src/fonts-cdn.ts') }] } : {},
    build: { chunkSizeWarningLimit: 2000, outDir: artifact ? 'dist-artifact' : 'dist' },
  };
});
