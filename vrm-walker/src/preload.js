const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('ready'),
  hit: (over) => ipcRenderer.send('hit', over),
  openGallery: () => ipcRenderer.send('open-gallery'),
  menu: (id) => ipcRenderer.send('char-menu', id),
  on: (channel, fn) => {
    if (!['cursor', 'settings', 'idle', 'add', 'remove', 'size', 'empty'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
