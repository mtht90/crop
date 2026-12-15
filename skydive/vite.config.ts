import { defineConfig } from 'vite';

// exe(Electron)ではファイルとして読み込むので、相対パスで出力する
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
