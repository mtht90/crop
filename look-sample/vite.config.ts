import { defineConfig, type Plugin } from 'vite';

// 画像・音・コードを全部 index.html 1枚に入れる(どこに置いても動く)
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_o, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      let src = String(html.source);
      for (const [name, f] of Object.entries(bundle)) {
        if (f.type === 'chunk') {
          src = src.replace(/<script type="module"[^>]*><\/script>/, '');
          const code = f.code.replace(/<\/script/g, '<\\/script');
          src = src.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          src = src.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`);
          delete bundle[name];
        }
      }
      html.source = src;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [singleFile()],
  build: { assetsInlineLimit: 1e8, cssCodeSplit: false, chunkSizeWarningLimit: 6000, modulePreload: false },
});
