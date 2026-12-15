// 画面側に「VRM をダウンロードする」だけを渡す(CORS を気にせず取れるように、取るのは本体側)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  download: (url) => ipcRenderer.invoke('download', url),
});
