import { defineConfig } from 'vite';

// Electron から file:// で開くので相対パスで出力する
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
