// パネル(画面側)から使える機能だけを渡す
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('hayate', {
  run: (text: string) => ipcRenderer.invoke('run', text),
  stop: () => ipcRenderer.invoke('stop'),
  reset: () => ipcRenderer.invoke('reset'),
  answer: (id: number, ok: boolean, answer: string) => ipcRenderer.invoke('answer', id, ok, answer),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (p: unknown) => ipcRenderer.invoke('save-settings', p),
  dictate: () => ipcRenderer.invoke('dictate'),
  hide: () => ipcRenderer.invoke('hide'),
  quit: () => ipcRenderer.invoke('quit'),
  onEvent: (f: (ev: unknown) => void) => ipcRenderer.on('ui-event', (_e, ev) => f(ev)),
  onAsk: (f: (q: unknown) => void) => ipcRenderer.on('ask', (_e, q) => f(q)),
  onFocus: (f: () => void) => ipcRenderer.on('focus-input', () => f()),
});
