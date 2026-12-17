const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gallery', {
  catalog: () => ipcRenderer.invoke('g:catalog'),
  roster: () => ipcRenderer.invoke('g:roster'),
  deploy: (item) => ipcRenderer.invoke('g:deploy', item),
  remove: (id) => ipcRenderer.invoke('g:remove', id),
  removeAll: () => ipcRenderer.invoke('g:remove-all'),
  setSize: (id, size) => ipcRenderer.invoke('g:size', { id, size }),
  openFile: () => ipcRenderer.invoke('g:file'),
  onProgress: (fn) => ipcRenderer.on('progress', (_e, d) => fn(d)),
  onRoster: (fn) => ipcRenderer.on('roster', (_e, d) => fn(d)),
});
