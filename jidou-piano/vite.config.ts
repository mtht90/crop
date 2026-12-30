import { defineConfig } from 'vite';

// どこに置いても動くように相対パスで出す
export default defineConfig({
  base: './',
  assetsInclude: ['**/*.mid', '**/*.glb', '**/*.bin'],
  build: { target: 'es2022', chunkSizeWarningLimit: 5000 },
});
