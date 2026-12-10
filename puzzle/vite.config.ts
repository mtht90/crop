import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // facegen.html(顔アイコン撮影用)はビルドに入れない
  build: { rollupOptions: { input: 'index.html' } },
});
