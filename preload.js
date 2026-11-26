// 预加载脚本：只给本地悬浮按钮 / 快速聊天窗口用，
// 在 muse.ai 页面里也会注入，但只暴露这几个安全接口，不影响网页本身。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('museApp', {
  showMain: () => ipcRenderer.send('show-main'),
  hideQuick: () => ipcRenderer.send('hide-quick'),
  toggleQuick: () => ipcRenderer.send('toggle-quick'),
});

// Esc 隐藏快速聊天窗口
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    ipcRenderer.send('hide-quick');
  }
});
