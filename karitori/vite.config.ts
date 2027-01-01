import { defineConfig } from 'vite';
import pack from './package.json';
export default defineConfig({ base: './', define: { __VER__: JSON.stringify(pack.version), __SITE__: JSON.stringify(process.env.SITE === '1') }, build: { chunkSizeWarningLimit: 1200 } });
