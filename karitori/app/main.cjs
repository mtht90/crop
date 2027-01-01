// PC版。ゲームの画面を、ブラウザなしで1つの窓に出す
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path'), { pathToFileURL } = require('node:url');
const ROOT = path.join(__dirname, 'game'), HOME = 'game://crop/index.html';

app.commandLine.appendSwitch('force_high_performance_gpu'); // ノートPCでも、強いほうのGPUを使う
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
app.on('second-instance', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); });
app.on('window-all-closed', () => app.quit());
app.whenReady().then(() => {
  protocol.handle('game', (q) => {
    const f = path.normalize(path.join(ROOT, decodeURIComponent(new URL(q.url).pathname)));
    return f.startsWith(ROOT + path.sep) ? net.fetch(pathToFileURL(f).href) : new Response('', { status: 403 });
  });
  const ok = new Set(['pointerLock', 'fullscreen', 'keyboardLock']);
  session.defaultSession.setPermissionRequestHandler((_, p, done) => done(ok.has(p)));
  session.defaultSession.setPermissionCheckHandler((_, p) => ok.has(p));
  Menu.setApplicationMenu(null); // Ctrl+W や Ctrl+R で、しゃがみながら閉じたりしない
  win = new BrowserWindow({ width: 1280, height: 720, minWidth: 960, minHeight: 540, fullscreen: !process.argv.includes('--window'), show: false, backgroundColor: '#0a3520', title: "Crop 'Til You Drop", icon: path.join(__dirname, 'icon.png'), webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  win.once('ready-to-show', () => win.show());
  // 全画面の切りかえ
  win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && !k.isAutoRepeat && (k.key === 'F11' || (k.alt && k.key === 'Enter'))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  // 素材の作者のページなどは、いつものブラウザで開く
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('game://crop/')) e.preventDefault(); });
  win.loadURL(HOME);
});
