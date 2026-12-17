const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  state: () => ipcRenderer.invoke('panel:state'),
  timer: (cmd) => ipcRenderer.send('panel:timer', cmd),
  set: (key, value) => ipcRenderer.send('panel:set', { key, value }),
  action: (a) => ipcRenderer.send('panel:action', a),
  on: (channel, fn) => {
    if (!['state', 'tab', 'closing'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
