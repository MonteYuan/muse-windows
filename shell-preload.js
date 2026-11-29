// 外壳页（shell.html）的预加载脚本：只暴露安全接口，不给网页直接碰 Node。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('museShell', {
  quit: () => ipcRenderer.send('quit-app'),
  openInBrowser: () => ipcRenderer.send('open-in-browser'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  showQuick: () => ipcRenderer.send('show-quick'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
});
