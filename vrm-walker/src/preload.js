const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  hit: (over) => ipcRenderer.send('hit', over),
  menu: () => ipcRenderer.send('menu'),
  panel: (tab) => ipcRenderer.send('panel', tab),
  on: (channel, fn) => {
    if (!['cursor', 'settings', 'idle', 'model', 'timer', 'event'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
