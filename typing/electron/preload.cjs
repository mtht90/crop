// 画面側に渡すのは「VRM をダウンロードする」と「自動更新のお知らせ」だけ(取るのは本体側なので CORS を気にしなくていい)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  download: (url) => ipcRenderer.invoke('download', url),
  version: () => ipcRenderer.invoke('version'),
  restartToUpdate: () => ipcRenderer.invoke('restart-to-update'),
  onUpdate: (fn) => ipcRenderer.on('update', (_e, msg) => fn(msg)),
});
