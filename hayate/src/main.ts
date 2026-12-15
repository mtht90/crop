// アプリの入口: 小さな操作パネル、ショートカット、設定の保存
import { app, BrowserWindow, globalShortcut, ipcMain, safeStorage, screen, Menu, Tray, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Agent, type Settings } from './agent';
import { WinInput } from './wininput';

const SHOW_KEY = 'Control+Alt+Space';
const STOP_KEY = 'Control+Alt+X';

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
const input = new WinInput();

// ---------- 設定 ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
interface Stored {
  apiKeyEnc?: string;
  model?: string;
  effort?: Settings['effort'];
  fast?: boolean;
}
function readStored(): Stored {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}
function getSettings(): Settings {
  const s = readStored();
  let apiKey = process.env.ANTHROPIC_API_KEY ?? '';
  if (s.apiKeyEnc && safeStorage.isEncryptionAvailable()) {
    try {
      apiKey = safeStorage.decryptString(Buffer.from(s.apiKeyEnc, 'base64'));
    } catch {
      /* 読めなければ空のまま */
    }
  }
  return { apiKey, model: s.model ?? 'claude-opus-5-5', effort: s.effort ?? 'medium', fast: s.fast ?? false };
}
function saveSettings(p: { apiKey?: string; model?: string; effort?: Settings['effort']; fast?: boolean }) {
  const s = readStored();
  if (p.apiKey !== undefined) {
    if (!p.apiKey) delete s.apiKeyEnc;
    else if (safeStorage.isEncryptionAvailable()) s.apiKeyEnc = safeStorage.encryptString(p.apiKey).toString('base64');
    else throw new Error('この PC ではキーを暗号化して保存できません');
  }
  if (p.model) s.model = p.model;
  if (p.effort) s.effort = p.effort;
  if (p.fast !== undefined) s.fast = p.fast;
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}

// ---------- 確認・質問の受け渡し ----------
let askSeq = 0;
const askWaiters = new Map<number, (r: { ok: boolean; answer: string }) => void>();

const agent = new Agent(
  input,
  {
    emit: (ev) => win?.webContents.send('ui-event', ev),
    ask: (kind, text) =>
      new Promise((resolve) => {
        const id = ++askSeq;
        askWaiters.set(id, resolve);
        showPanel(true);
        win?.webContents.send('ask', { id, kind, text });
      }),
    passThrough: (on) => win?.setIgnoreMouseEvents(on),
  },
  getSettings,
);

// ---------- パネル ----------
function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  const W = 440;
  const H = 520;
  win = new BrowserWindow({
    width: W,
    height: H,
    x: wa.x + wa.width - W - 16,
    y: wa.y + wa.height - H - 16,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    title: 'Hayate',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  // スクリーンショットにこのパネルを写さない(Claude がパネルを操作しないように)
  win.setContentProtection(true);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.on('closed', () => (win = null));
}

function showPanel(focus: boolean) {
  if (!win) createWindow();
  if (focus) {
    win!.show();
    win!.focus();
    win!.webContents.send('focus-input');
  } else win!.showInactive();
}

// ---------- IPC ----------
ipcMain.handle('run', (_e, text: string) => {
  void agent.run(text);
  // 打ち終わったらパネルから手を離す(操作の邪魔をしない)
  win?.blur();
  return true;
});
ipcMain.handle('stop', () => agent.stop());
ipcMain.handle('reset', () => agent.reset());
ipcMain.handle('answer', (_e, id: number, ok: boolean, answer: string) => {
  askWaiters.get(id)?.({ ok, answer });
  askWaiters.delete(id);
  win?.blur();
});
ipcMain.handle('get-settings', () => {
  const s = getSettings();
  return { hasKey: !!s.apiKey, model: s.model, effort: s.effort, fast: s.fast, showKey: SHOW_KEY, stopKey: STOP_KEY };
});
ipcMain.handle('save-settings', (_e, p) => saveSettings(p));
ipcMain.handle('dictate', async () => {
  // Windows の音声入力(Win+H)を開く。入力欄にフォーカスがある状態で呼ぶ
  try {
    await input.key('super+h');
    return true;
  } catch (e) {
    return (e as Error).message;
  }
});
ipcMain.handle('hide', () => win?.hide());
ipcMain.handle('quit', () => app.quit());

// ---------- 起動 ----------
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showPanel(true));

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  input.start().catch(() => {});
  globalShortcut.register(SHOW_KEY, () => {
    if (win?.isVisible() && win.isFocused()) win.hide();
    else showPanel(true);
  });
  globalShortcut.register(STOP_KEY, () => {
    agent.stop();
    showPanel(false);
  });
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Hayate');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `開く (${SHOW_KEY})`, click: () => showPanel(true) },
      { label: `止める (${STOP_KEY})`, click: () => agent.stop() },
      { type: 'separator' },
      { label: '終了', click: () => app.quit() },
    ]),
  );
  tray.on('click', () => showPanel(true));
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  input.stop();
});
app.on('window-all-closed', () => app.quit());
