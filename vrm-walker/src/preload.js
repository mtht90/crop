const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  hit: (over) => ipcRenderer.send('hit', over),
  menu: () => ipcRenderer.send('menu'),
  on: (channel, fn) => {
    if (!['cursor', 'settings', 'idle', 'model'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
