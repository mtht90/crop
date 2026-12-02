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

export default defineConfig({
  base: './',
  plugins: [vrmIndex()],
  build: { chunkSizeWarningLimit: 2000 },
});
