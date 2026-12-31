import { defineConfig } from 'vite';
import pack from './package.json';
export default defineConfig({ base: './', define: { __VER__: JSON.stringify(pack.version) }, build: { chunkSizeWarningLimit: 1200 } });
