const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  hit: (over) => ipcRenderer.send('hit', over),
  chooseModel: () => ipcRenderer.send('choose-model'),
  menu: () => ipcRenderer.send('menu'),
  on: (channel, fn) => {
    if (!['cursor', 'model', 'no-model', 'settings', 'idle'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
