// VRM Walker: デスクトップ全体を覆う透明ウィンドウを出し、その上で 1 体のキャラを歩かせる。
// キャラの上にマウスがあるときだけクリックを受け取り、それ以外は下のアプリに素通しする。
// キャラは同梱の VRM(VRoid の CC0 サンプル)。手元の VRM に変えることもできる。
const { app, BrowserWindow, Tray, Menu, dialog, ipcMain, screen, nativeImage, globalShortcut, powerMonitor, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { Focus } = require('./focus');
const { World } = require('./world');
const { autoUpdater } = require('electron-updater');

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
const defaults = {
  modelPath: null,
  size: 'small',
  walk: true,
  talk: 'normal',
  area: 'all',
  sound: true,
  breakEvery: 60, // 分。0 でおしらせしない
  pomoWork: 25,
  pomoBreak: 5,
  lastTimer: 3,
  worldTalk: true, // 天気やニュースの話をする(ネットにつなぐ)
  city: '', // 空なら IP アドレスからおおまかに決める
  stats: { day: '', pomos: 0, focusMin: 0, timers: 0 },
};
const SETTABLE = ['size', 'walk', 'talk', 'area', 'sound', 'breakEvery', 'pomoWork', 'pomoBreak', 'worldTalk', 'city'];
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
  config.stats = { ...defaults.stats, ...config.stats };
}
// 今日の記録(日付が変わったらリセット)
function today() {
  const d = new Date();
  const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  if (config.stats.day !== day) config.stats = { ...defaults.stats, day };
  return config.stats;
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

let win = null;
let panel = null;
let tray = null;
let focus = null;
let world = null;

// ---------- 天気・ニュース ----------
function setupWorld() {
  world = new World();
  world.configure({ enabled: config.worldTalk, city: config.city });
  world.on('change', (w) => {
    if (win && !win.isDestroyed()) win.webContents.send('world', w);
    sendPanel();
  });
  world.on('error', () => {});
  world.start(); // 無効のときは何も取りに行かない
}
// ニュースのリンクだけ開ける
function openLink(url) {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return;
  if (!world?.news.some((n) => n.link === url)) return;
  shell.openExternal(url);
}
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
    const idle = powerMonitor.getSystemIdleTime();
    focus?.pollIdle(idle);
    if (win && !win.isDestroyed()) win.webContents.send('idle', { idle, workMin: Math.floor((focus?.active || 0) / 60000), stats: today() });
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
  if (win) win.webContents.send('settings', { walk: config.walk, talk: config.talk, area: config.area, size: config.size, sound: config.sound, worldTalk: config.worldTalk });
  sendPanel();
}

// ---------- タイマー ----------
function setupFocus() {
  focus = new Focus({ pomoWork: config.pomoWork, pomoBreak: config.pomoBreak, breakEvery: config.breakEvery });
  focus.on('change', (t, why) => {
    if (win && !win.isDestroyed()) win.webContents.send('timer', { t, why });
    sendPanel();
    refreshTray();
  });
  focus.on('event', (ev) => {
    const st = today();
    if (ev.kind === 'pomo-work-done') {
      st.pomos += 1;
      st.focusMin += ev.minutes;
    }
    if (ev.kind === 'timer-done') st.timers += 1;
    saveConfig();
    if (win && !win.isDestroyed()) {
      // 隠していても、終わったら出てきて知らせる
      if (!win.isVisible() && ev.kind !== 'break-remind') win.showInactive();
      win.webContents.send('event', { ...ev, sound: config.sound });
    }
    sendPanel();
  });
}
function timerCommand(c) {
  switch (c.type) {
    case 'start':
      config.lastTimer = c.minutes;
      saveConfig();
      focus.start(c.minutes, c.label || '');
      break;
    case 'pomo':
      focus.startPomo();
      break;
    case 'pause':
      focus.pause();
      break;
    case 'resume':
      focus.resume();
      break;
    case 'stop':
      focus.stop();
      break;
    case 'skip':
      focus.skip();
      break;
    case 'add':
      focus.addMinutes(c.minutes);
      break;
  }
}
function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- 自動更新 ----------
// GitHub Releases に新しい版があれば裏でダウンロードし、次に終了したとき(またはメニューから)入れ替える
let update = { state: 'idle', version: null }; // idle | checking | downloading | ready | latest | error
function setupUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  // ファイル名を毎回同じにしているので、差分ダウンロードはしない
  autoUpdater.disableDifferentialDownload = true;
  const set = (state, version = update.version) => {
    update = { state, version };
    refreshTray();
    sendPanel();
  };
  autoUpdater.on('checking-for-update', () => set('checking'));
  autoUpdater.on('update-available', (i) => set('downloading', i.version));
  autoUpdater.on('update-not-available', () => set('latest'));
  autoUpdater.on('error', () => set('error'));
  autoUpdater.on('update-downloaded', (i) => {
    set('ready', i.version);
    if (win && !win.isDestroyed()) win.webContents.send('event', { kind: 'update-ready', version: i.version });
  });
  const check = () => autoUpdater.checkForUpdates().catch(() => set('error'));
  setTimeout(check, 10 * 1000);
  setInterval(check, 60 * 60 * 1000); // 1 時間ごと
}
function checkUpdateNow() {
  if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {});
}
function installUpdate() {
  if (update.state === 'ready') autoUpdater.quitAndInstall(true, true);
}

// ---------- パネル ----------
const PANEL_W = 360;
const PANEL_H = 580;
function panelState() {
  return {
    config: { ...config, stats: today() },
    timer: focus.snapshot(),
    visible: !!(win && win.isVisible()),
    openAtLogin: app.getLoginItemSettings().openAtLogin,
    hideKey: 'Ctrl+Alt+H',
    update,
    world: world?.snapshot() || { enabled: false },
    version: app.getVersion(),
  };
}
function sendPanel() {
  if (panel && !panel.isDestroyed()) panel.webContents.send('state', panelState());
}
function placePanel() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  panel.setPosition(area.x + area.width - PANEL_W - 14, area.y + area.height - PANEL_H - 14);
}
function openPanel(tab) {
  if (!panel || panel.isDestroyed()) {
    panel = new BrowserWindow({
      width: PANEL_W,
      height: PANEL_H,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: path.join(__dirname, 'panel-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    panel.loadFile(path.join(__dirname, 'panel', 'index.html'));
    panel.on('blur', () => {
      if (!panel.webContents.isDevToolsOpened() && !panel.keepOpen) panel.webContents.send('closing');
    });
    panel.on('closed', () => (panel = null));
    panel.once('ready-to-show', () => {
      placePanel();
      panel.show();
    });
  } else {
    placePanel();
    panel.show();
    panel.focus();
  }
  if (tab) panel.webContents.once('did-finish-load', () => panel?.webContents.send('tab', tab));
  if (tab && !panel.webContents.isLoading()) panel.webContents.send('tab', tab);
}
function togglePanel() {
  if (panel && !panel.isDestroyed() && panel.isVisible()) panel.webContents.send('closing');
  else openPanel();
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
  sendPanel();
}
function timerMenu() {
  const t = focus?.snapshot();
  if (t) {
    const left = t.paused ? t.remain : t.endAt - Date.now();
    return [
      { label: `${t.kind === 'pomo' ? `ポモドーロ ${t.round} 回目・${t.label}` : t.label || 'タイマー'}  のこり ${fmt(left)}`, enabled: false },
      t.paused ? { label: '再開', click: () => timerCommand({ type: 'resume' }) } : { label: '一時停止', click: () => timerCommand({ type: 'pause' }) },
      { label: '止める', click: () => timerCommand({ type: 'stop' }) },
    ];
  }
  return [
    ...[1, 3, 5, 10, 30].map((m) => ({ label: `${m} 分`, click: () => timerCommand({ type: 'start', minutes: m }) })),
    { type: 'separator' },
    { label: `ポモドーロ(${config.pomoWork} 分集中 + ${config.pomoBreak} 分休憩)`, click: () => timerCommand({ type: 'pomo' }) },
  ];
}
function menuTemplate() {
  return [
    ...(update.state === 'ready' ? [{ label: `新しい版 v${update.version} に更新して再起動`, click: installUpdate }, { type: 'separator' }] : []),
    { label: 'パネルを開く', click: () => openPanel() },
    { label: 'タイマー', submenu: timerMenu() },
    { type: 'separator' },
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
  tray.on('click', () => togglePanel());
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
  if (world) win.webContents.send('world', world.snapshot());
  sendModel(true);
});
ipcMain.on('menu', () => Menu.buildFromTemplate(menuTemplate()).popup({ window: win }));
ipcMain.on('panel', (_e, tab) => openPanel(tab));
ipcMain.on('open', (_e, url) => openLink(url));

// パネルから
ipcMain.handle('panel:state', () => panelState());
ipcMain.on('panel:timer', (_e, c) => timerCommand(c));
ipcMain.on('panel:set', (_e, { key, value }) => {
  if (key === 'openAtLogin') {
    app.setLoginItemSettings({ openAtLogin: !!value });
    sendPanel();
    return;
  }
  if (!SETTABLE.includes(key)) return;
  config[key] = value;
  saveConfig();
  if (key === 'city') config.city = String(value || '').slice(0, 40).trim();
  focus.setOptions({ pomoWork: config.pomoWork, pomoBreak: config.pomoBreak, breakEvery: config.breakEvery });
  world.configure({ enabled: config.worldTalk, city: config.city });
  sendSettings();
  refreshTray();
});
ipcMain.on('panel:action', async (_e, a) => {
  if (a === 'hide') panel?.webContents.send('closing');
  else if (a === 'close') panel?.hide();
  else if (a === 'toggle-visible') toggleVisible();
  else if (a === 'install-update') installUpdate();
  else if (a?.type === 'open') openLink(a.url);
  else if (a === 'refresh-world') world.refreshAll();
  else if (a === 'check-update') checkUpdateNow();
  else if (a === 'choose-model') {
    if (panel) panel.keepOpen = true;
    await chooseModel();
    if (panel) panel.keepOpen = false;
    sendPanel();
  } else if (a === 'default-model') {
    useDefaultModel();
    sendPanel();
  } else if (a === 'quit') app.quit();
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    loadConfig();
    setupFocus();
    setupWorld();
    createWindow();
    buildTray();
    setupUpdater();
    // ゲームや動画のときにさっと隠せるように
    globalShortcut.register(HIDE_KEY, toggleVisible);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
