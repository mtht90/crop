const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  hit: (over) => ipcRenderer.send('hit', over),
  menu: () => ipcRenderer.send('menu'),
  panel: (tab) => ipcRenderer.send('panel', tab),
  open: (url) => ipcRenderer.send('open', url),
  alive: () => ipcRenderer.send('alive'),
  glLost: () => ipcRenderer.send('gl-lost'),
  on: (channel, fn) => {
    if (!['cursor', 'settings', 'idle', 'model', 'timer', 'event', 'world', 'resume'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
