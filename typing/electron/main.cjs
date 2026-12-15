// Electron の入り口。ビルドした dist/ を app:// で配って窓に表示する。
const { app, BrowserWindow, Menu, shell, protocol, net, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// GPU が使えない PC でも 3D が出るように、ソフトウェア描画への切りかえを許す
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const DIST = path.join(__dirname, '..', 'dist');

// IPFS の公開ゲートウェイは混むことがあるので、順に試す
const IPFS_GATEWAYS = ['https://dweb.link/ipfs/', 'https://ipfs.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://w3s.link/ipfs/'];
function candidates(url) {
  const m = url.match(/\/ipfs\/(.+)$/);
  if (!m) return [url];
  return [url, ...IPFS_GATEWAYS.map((g) => g + m[1]).filter((u) => u !== url)];
}

ipcMain.handle('download', async (_e, url) => {
  if (!/^https:\/\//.test(url)) throw new Error('https だけ');
  let last;
  for (const u of candidates(url)) {
    try {
      const r = await net.fetch(u);
      if (!r.ok) throw new Error(`${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (err) {
      last = err;
    }
  }
  throw last ?? new Error('ダウンロードできませんでした');
});

// 自動更新: インストーラー版だけ。GitHub Releases の新しい版を裏で落として、次に閉じたときに入れかえる
let mainWin = null;
function tell(msg) {
  mainWin?.webContents.send('update', msg);
}
function setupAutoUpdate() {
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_DIR) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch {
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => tell({ state: 'downloading', version: i.version }));
  autoUpdater.on('update-downloaded', (i) => tell({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => console.warn('update:', e?.message ?? e));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 4000);
  setInterval(check, 3 * 60 * 60 * 1000);
}
ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('restart-to-update', () => {
  try {
    require('electron-updater').autoUpdater.quitAndInstall(true, true);
  } catch {}
});

function createWindow() {
  const win = (mainWin = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'うちこみステージ',
    backgroundColor: '#1a1626',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  }));
  Menu.setApplicationMenu(null);
  win.loadURL('app://bundle/index.html');

  // F11 で全画面、Ctrl+Shift+I で開発者ツール
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    } else if (input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  setupAutoUpdate();
});
app.on('window-all-closed', () => app.quit());
