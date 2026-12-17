// VRM Walker: デスクトップ全体を覆う透明ウィンドウを出し、その上で VRM を何体でも歩かせる。
// キャラの上にマウスがあるときだけクリックを受け取り、それ以外は下のアプリに素通しする。
// モデルはギャラリー(同梱のカタログ)から選ぶと、元の URL からダウンロードして手元に保存する。
const {
  app, BrowserWindow, Tray, Menu, dialog, ipcMain, screen, nativeImage, globalShortcut, powerMonitor, net, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const MAX_CHARS = 12;
const SIZES = [
  ['ミニ', 'mini'],
  ['小さめ', 'small'],
  ['ふつう', 'normal'],
  ['大きめ', 'big'],
];
const HIDE_KEY = 'CommandOrControl+Alt+H';

// ---------- 設定 ----------
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const modelsDir = () => path.join(app.getPath('userData'), 'models');
const defaults = { characters: [], walk: true, talk: 'normal', area: 'all', opened: false };
let config = { ...defaults };

function loadConfig() {
  try {
    config = { ...defaults, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) };
  } catch {
    config = { ...defaults };
  }
  // 前のバージョン(1 体だけ)の設定を引きつぐ
  if (config.modelPath) {
    if (!config.characters.length && fs.existsSync(config.modelPath)) {
      config.characters.push({ id: newId(), name: path.basename(config.modelPath, '.vrm'), file: config.modelPath, size: 'normal' });
    }
    delete config.modelPath;
    delete config.scale;
    saveConfig();
  }
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}
const newId = () => crypto.randomBytes(6).toString('hex');

// ---------- カタログ ----------
let catalog = null;
function getCatalog() {
  if (!catalog) catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalog.json'), 'utf8'));
  return catalog;
}

// ---------- ダウンロード ----------
// 公開 IPFS ゲートウェイ(dweb.link など)はファイルを直接返さなくなったので、
// 元の URL がだめなときは同じ中身(CID)を別のゲートウェイから取る。
const IPFS_GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.filebase.io/ipfs/'];
function ipfsPath(url) {
  let m = url.match(/^https?:\/\/[^/]+\/ipfs\/(.+)$/);
  if (m) return m[1];
  m = url.match(/^https?:\/\/([a-z0-9]{40,})\.ipfs\.[^/]+\/?(.*)$/i);
  if (m) return m[2] ? `${m[1]}/${m[2]}` : m[1];
  return null;
}
function candidates(url) {
  const p = ipfsPath(url);
  const list = [url];
  if (p) for (const g of IPFS_GATEWAYS) if (!url.startsWith(g)) list.push(g + p);
  return list;
}
const cachePath = (url) => path.join(modelsDir(), crypto.createHash('sha1').update(url).digest('hex') + '.vrm');
const isCached = (url) => fs.existsSync(cachePath(url));

const downloading = new Map(); // url -> Promise
function download(url, onProgress) {
  if (isCached(url)) return Promise.resolve(cachePath(url));
  if (downloading.has(url)) return downloading.get(url);
  const job = (async () => {
    let lastErr = null;
    for (const u of candidates(url)) {
      try {
        const res = await net.fetch(u);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const total = Number(res.headers.get('content-length')) || 0;
        const reader = res.body.getReader();
        const chunks = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(Buffer.from(value));
          got += value.length;
          onProgress?.(total ? got / total : -1);
        }
        const buf = Buffer.concat(chunks);
        if (buf.length < 1000 || buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('VRM ではないデータが返ってきた');
        fs.mkdirSync(modelsDir(), { recursive: true });
        const file = cachePath(url);
        fs.writeFileSync(file + '.part', buf);
        fs.renameSync(file + '.part', file);
        return file;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('ダウンロードできませんでした');
  })().finally(() => downloading.delete(url));
  downloading.set(url, job);
  return job;
}

// ---------- ウィンドウ ----------
let win = null;
let gallery = null;
let tray = null;
let ignoring = true;

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // マウスの位置を描画側に送る(素通し中でもキャラの当たり判定と視線に使う)
  const timer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 33);
  // パソコンが操作されていない秒数(長いとキャラが寝る)
  const idleTimer = setInterval(() => {
    if (win && !win.isDestroyed()) win.webContents.send('idle', powerMonitor.getSystemIdleTime());
  }, 2000);
  win.on('closed', () => {
    clearInterval(timer);
    clearInterval(idleTimer);
    win = null;
  });
  screen.on('display-metrics-changed', () => {
    if (win) win.setBounds(screen.getPrimaryDisplay().workArea);
  });
}

function openGallery() {
  if (gallery) {
    gallery.show();
    gallery.focus();
    return;
  }
  gallery = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 720,
    minHeight: 480,
    title: 'VRM Walker ギャラリー',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    backgroundColor: '#f6f4f1',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'gallery-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  gallery.loadFile(path.join(__dirname, 'gallery', 'gallery.html'));
  gallery.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  gallery.on('closed', () => (gallery = null));
}

// ---------- キャラ ----------
function sendSettings() {
  if (win) win.webContents.send('settings', { walk: config.walk, talk: config.talk, area: config.area });
}
function rosterChanged() {
  saveConfig();
  refreshTray();
  if (gallery) gallery.webContents.send('roster', publicRoster());
}
function publicRoster() {
  return config.characters.map(({ id, name, url, thumb, size, file, credit }) => ({ id, name, url, thumb, size, file: !!file, credit }));
}
const charFile = (c) => c.file || (c.url && cachePath(c.url));

// 描画側にモデルを渡す
function spawn(c, entrance = false) {
  if (!win) return;
  const file = charFile(c);
  try {
    const buf = fs.readFileSync(file);
    win.webContents.send('add', {
      id: c.id,
      name: c.name,
      size: c.size,
      entrance,
      buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    });
  } catch (e) {
    console.error('spawn failed', c.name, e.message);
  }
}

async function addCharacter({ url, name, thumb, size, credit, file }, onProgress) {
  if (config.characters.length >= MAX_CHARS) throw new Error(`一度に出せるのは ${MAX_CHARS} 体までです`);
  if (url) await download(url, onProgress);
  const c = { id: newId(), name: name || 'VRM', size: size || 'small' };
  if (url) Object.assign(c, { url, thumb: thumb || '', credit: credit || '' });
  if (file) c.file = file;
  config.characters.push(c);
  rosterChanged();
  spawn(c, true);
  return c.id;
}

function removeCharacter(id) {
  config.characters = config.characters.filter((c) => c.id !== id);
  if (win) win.webContents.send('remove', id);
  rosterChanged();
}

function setSize(id, size) {
  const c = config.characters.find((x) => x.id === id);
  if (!c) return;
  c.size = size;
  if (win) win.webContents.send('size', { id, size });
  rosterChanged();
}

async function chooseFile() {
  const r = await dialog.showOpenDialog({
    title: 'VRM ファイルを選ぶ',
    filters: [{ name: 'VRM', extensions: ['vrm'] }],
    properties: ['openFile', 'multiSelections'],
  });
  if (r.canceled) return;
  for (const f of r.filePaths) {
    try {
      await addCharacter({ file: f, name: path.basename(f, '.vrm'), size: 'normal' });
    } catch (e) {
      dialog.showErrorBox('VRM Walker', e.message);
      break;
    }
  }
}

// ---------- メニュー ----------
function radio(label, key, value) {
  return {
    label,
    type: 'radio',
    checked: config[key] === value,
    click: () => {
      config[key] = value;
      saveConfig();
      sendSettings();
    },
  };
}

function charMenuItems(c) {
  return [
    ...SIZES.map(([label, v]) => ({ label, type: 'radio', checked: c.size === v, click: () => setSize(c.id, v) })),
    { type: 'separator' },
    { label: 'しまう', click: () => removeCharacter(c.id) },
  ];
}

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
  refreshTray();
}

function buildTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('VRM Walker');
  tray.on('click', () => tray.popUpContextMenu());
  tray.on('double-click', openGallery);
  refreshTray();
}

function mainMenuTemplate() {
  const chars = config.characters;
  return [
    { label: 'ギャラリーを開く…', click: openGallery },
    { label: '手元の VRM を出す…', click: chooseFile },
    {
      label: `いるキャラ (${chars.length})`,
      enabled: chars.length > 0,
      submenu: chars.length ? chars.map((c) => ({ label: c.name, submenu: charMenuItems(c) })) : [{ label: 'なし' }],
    },
    { type: 'separator' },
    {
      label: '行動範囲',
      submenu: [
        ['画面全体', 'all'],
        ['右のほう', 'right'],
        ['左のほう', 'left'],
      ].map(([label, v]) => radio(label, 'area', v)),
    },
    {
      label: 'おしゃべり',
      submenu: [
        ['ふつう(ときどき話す)', 'normal'],
        ['ひかえめ(さわったときだけ)', 'quiet'],
        ['話さない', 'off'],
      ].map(([label, v]) => radio(label, 'talk', v)),
    },
    {
      label: '歩き回る',
      type: 'checkbox',
      checked: config.walk,
      click: (item) => {
        config.walk = item.checked;
        saveConfig();
        sendSettings();
      },
    },
    {
      label: '表示する',
      type: 'checkbox',
      accelerator: HIDE_KEY,
      checked: !!(win && win.isVisible()),
      click: () => toggleVisible(),
    },
    {
      label: 'ログイン時に起動',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: '終了', click: () => app.quit() },
  ];
}

function refreshTray() {
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(mainMenuTemplate()));
}

// ---------- 描画ウィンドウとのやりとり ----------
ipcMain.on('hit', (_e, over) => {
  if (!win) return;
  const ignore = !over;
  if (ignore !== ignoring) {
    ignoring = ignore;
    win.setIgnoreMouseEvents(ignore);
  }
});
ipcMain.on('ready', () => {
  sendSettings();
  const alive = config.characters.filter((c) => fs.existsSync(charFile(c)));
  if (!alive.length) win.webContents.send('empty');
  alive.forEach((c) => spawn(c));
  if (!config.opened) {
    config.opened = true;
    saveConfig();
    openGallery();
  }
});
ipcMain.on('open-gallery', openGallery);
ipcMain.on('char-menu', (_e, id) => {
  const c = config.characters.find((x) => x.id === id);
  const items = c
    ? [{ label: c.name, enabled: false }, ...charMenuItems(c), { type: 'separator' }, ...mainMenuTemplate()]
    : mainMenuTemplate();
  Menu.buildFromTemplate(items).popup({ window: win });
});

// ---------- ギャラリーとのやりとり ----------
ipcMain.handle('g:catalog', () => {
  const cat = getCatalog();
  const cached = cat.avatars.map((a) => (isCached(a.m) ? 1 : 0));
  return { ...cat, cached, max: MAX_CHARS };
});
ipcMain.handle('g:roster', () => publicRoster());
ipcMain.handle('g:deploy', async (e, item) => {
  const url = item.url;
  try {
    const id = await addCharacter(item, (p) => {
      if (!e.sender.isDestroyed()) e.sender.send('progress', { url, p });
    });
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
ipcMain.handle('g:remove', (_e, id) => removeCharacter(id));
ipcMain.handle('g:size', (_e, { id, size }) => setSize(id, size));
ipcMain.handle('g:file', () => chooseFile());
ipcMain.handle('g:remove-all', () => {
  for (const c of [...config.characters]) removeCharacter(c.id);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', openGallery);
  app.whenReady().then(() => {
    loadConfig();
    createWindow();
    buildTray();
    // ゲームや動画のときにさっと隠せるように
    globalShortcut.register(HIDE_KEY, toggleVisible);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
