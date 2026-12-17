// VRM Walker: デスクトップ全体を覆う透明ウィンドウを出し、その上で 1 体のキャラを歩かせる。
// キャラの上にマウスがあるときだけクリックを受け取り、それ以外は下のアプリに素通しする。
// キャラは同梱の VRM(VRoid の CC0 サンプル)。手元の VRM に変えることもできる。
const { app, BrowserWindow, Tray, Menu, dialog, ipcMain, screen, nativeImage, globalShortcut, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');

const HIDE_KEY = 'CommandOrControl+Alt+H';
const SIZES = [
  ['ミニ', 'mini'],
  ['小さめ', 'small'],
  ['ふつう', 'normal'],
  ['大きめ', 'big'],
];
const DEFAULT_MODEL = path.join(__dirname, '..', 'assets', 'default.vrm');

// ---------- 設定 ----------
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const defaults = { modelPath: null, size: 'small', walk: true, talk: 'normal', area: 'all' };
let config = { ...defaults };
function loadConfig() {
  try {
    config = { ...defaults, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) };
  } catch {
    config = { ...defaults };
  }
  // 前のバージョンの設定は使わない
  delete config.characters;
  delete config.scale;
  delete config.opened;
  if (!SIZES.some(([, v]) => v === config.size)) config.size = 'small';
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

let win = null;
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

  // マウスの位置(素通し中でもキャラの当たり判定と視線に使う)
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

// ---------- キャラ ----------
function modelFile() {
  if (config.modelPath && fs.existsSync(config.modelPath)) return config.modelPath;
  return DEFAULT_MODEL;
}
function sendModel(entrance) {
  if (!win) return;
  try {
    const buf = fs.readFileSync(modelFile());
    win.webContents.send('model', {
      size: config.size,
      entrance,
      buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    });
  } catch (e) {
    dialog.showErrorBox('VRM Walker', `VRM を読み込めませんでした:\n${e.message}`);
  }
}
async function chooseModel() {
  const r = await dialog.showOpenDialog({
    title: 'VRM ファイルを選ぶ',
    filters: [{ name: 'VRM', extensions: ['vrm'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return;
  config.modelPath = r.filePaths[0];
  saveConfig();
  sendModel(true);
  refreshTray();
}
function useDefaultModel() {
  config.modelPath = null;
  saveConfig();
  sendModel(true);
  refreshTray();
}
function sendSettings() {
  if (win) win.webContents.send('settings', { walk: config.walk, talk: config.talk, area: config.area, size: config.size });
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
function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
  refreshTray();
}
function menuTemplate() {
  return [
    { label: '大きさ', submenu: SIZES.map(([label, v]) => radio(label, 'size', v)) },
    {
      label: 'キャラ',
      submenu: [
        { label: 'いつもの子', type: 'radio', checked: !config.modelPath, click: useDefaultModel },
        { label: '手元の VRM に変える…', type: 'radio', checked: !!config.modelPath, click: chooseModel },
      ],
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
function buildTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('VRM Walker');
  tray.on('click', () => tray.popUpContextMenu());
  refreshTray();
}
function refreshTray() {
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()));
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
  sendModel(true);
});
ipcMain.on('menu', () => Menu.buildFromTemplate(menuTemplate()).popup({ window: win }));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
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
