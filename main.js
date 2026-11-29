// Muse for Windows v1.1 — 非官方客户端
// 思路和 Mac 客户端一样：里面是网页版 https://muse.ai，
// 外面加一层原生壳。v1.1 改动（针对 v1.0 反馈）：
//  1. 空白页：主窗口改成本地外壳 shell.html（左侧栏+顶栏一直可见），muse.ai 放在 <webview> 里，
//     加 Chrome UA（有些站会拦 Electron 默认 UA）、加载中转圈、加载失败重试页，慢/失败不再是白屏。
//  2. 没法操作：加了真正的菜单栏（文件/查看/窗口/帮助：新对话、刷新、退出、开发者工具），
//     左侧栏仿 Claude/DeepSeek/Codex：新对话、搜索、聊天/动态/想法/目标/资料库。
//  3. 关不掉：右上角 × 默认就是真正退出（Windows 习惯），底栏有红色“退出 Muse”按钮，
//     托盘菜单和设置里都能退出；想收到托盘的去设置里勾“关闭窗口时收到托盘”，默认不勾。
// Muse 本身归 Meta 所有，本项目只是一个打开 muse.ai 的桌面壳，不含任何官方代码。
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const MUSE_URL = 'https://muse.ai';
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const APP_VERSION = app.getVersion ? app.getVersion() : '1.1.0';

let mainWindow = null;
let quickWindow = null;
let floatingWindow = null;
let tray = null;
let isQuitting = false;

const userDataDir = app.getPath('userData');
const settingsPath = path.join(userDataDir, 'settings.json');
const statePath = path.join(userDataDir, 'window-state.json');

const defaultSettings = {
  launchAtLogin: false,
  showFloatingButton: false,
  startMinimized: false,
  closeToTray: false, // v1.1：默认 false，点 × 就是真正退出；true 才收到托盘
};

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      return { ...defaultSettings, ...JSON.parse(fs.readFileSync(settingsPath, 'utf8')) };
    }
  } catch (e) { /* 用默认值 */ }
  return { ...defaultSettings };
}

function saveSettings(s) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2), 'utf8');
  } catch (e) { /* 忽略写入失败 */ }
}

let settings = loadSettings();

function loadWindowState() {
  try {
    if (fs.existsSync(statePath)) return JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch (e) {}
  return null;
}

function saveWindowState() {
  if (!mainWindow) return;
  try {
    const b = mainWindow.getBounds();
    fs.writeFileSync(statePath, JSON.stringify(b), 'utf8');
  } catch (e) {}
}

function isMuseUrl(url) {
  try {
    const u = new URL(url);
    return u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai') || u.hostname === 'www.muse.ai';
  } catch (e) { return false; }
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

// 外链在默认浏览器打开，muse.ai 内部链接留在窗口里（快速聊天窗口用）
function attachWebHandlers(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isMuseUrl(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isMuseUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
}

function buildAppMenu() {
  const template = [
    { label: '文件', submenu: [
      { label: '新对话', accelerator: 'Ctrl+N', click: () => { showMainWindow(); if (mainWindow) mainWindow.reload(); } },
      { label: '重新加载', accelerator: 'Ctrl+R', click: () => { if (mainWindow) mainWindow.reload(); } },
      { type: 'separator' },
      { label: '退出', accelerator: 'Ctrl+Q', click: quitApp },
    ]},
    { label: '查看', submenu: [
      { label: '重新加载', accelerator: 'Ctrl+R', click: () => { if (mainWindow) mainWindow.reload(); } },
      { label: '放大', accelerator: 'Ctrl+Plus', click: () => { if (mainWindow) { const c = mainWindow.webContents; c.setZoomLevel(c.getZoomLevel() + 0.5); } } },
      { label: '缩小', accelerator: 'Ctrl+-', click: () => { if (mainWindow) { const c = mainWindow.webContents; c.setZoomLevel(c.getZoomLevel() - 0.5); } } },
      { label: '实际大小', accelerator: 'Ctrl+0', click: () => { if (mainWindow) mainWindow.webContents.setZoomLevel(0); } },
      { type: 'separator' },
      { label: '开发者工具', accelerator: 'Ctrl+Shift+I', click: () => { if (mainWindow) mainWindow.webContents.openDevTools(); } },
    ]},
    { label: '窗口', submenu: [
      { label: '快速聊天 (Alt+空格 / Ctrl+Alt+M)', click: toggleQuickWindow },
      { label: '显示主窗口', click: showMainWindow },
      { label: '最小化', click: () => { if (mainWindow) mainWindow.minimize(); } },
    ]},
    { label: '帮助', submenu: [
      { label: '用浏览器打开 muse.ai', click: () => shell.openExternal(MUSE_URL) },
      { label: '检查更新', click: () => shell.openExternal('https://github.com/MonteYuan/muse-windows/releases') },
      { label: `关于 Muse Windows v${APP_VERSION}`, click: () => {
        dialog.showMessageBox({
          type: 'info',
          title: '关于 Muse Windows',
          message: `Muse Windows v${APP_VERSION}`,
          detail: '非官方桌面客户端：网页版 muse.ai + 原生壳。\nMuse 归 Meta 所有。\n\n点右上角 × 默认就是真正退出；底栏有红色“退出 Muse”按钮。\nAlt+空格 / Ctrl+Alt+M = 快速聊天',
          buttons: ['好'],
        });
      }},
    ]},
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const saved = loadWindowState();
  mainWindow = new BrowserWindow({
    width: (saved && saved.width) || 1280,
    height: (saved && saved.height) || 800,
    x: saved && saved.x,
    y: saved && saved.y,
    title: 'Muse',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  // v1.1：加载本地外壳，muse.ai 在外壳的 <webview> 里，外壳一直可见，不会白屏
  mainWindow.loadFile(path.join(__dirname, 'shell.html'));

  mainWindow.once('ready-to-show', () => {
    if (!settings.startMinimized) mainWindow.show();
  });

  // v1.1：默认点 × 就是真正退出；只有设置里勾了“关闭时收到托盘”，× 才隐藏到托盘
  mainWindow.on('close', (event) => {
    saveWindowState();
    if (!isQuitting && settings.closeToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!settings.closeToTray) quitApp();
  });
}

function createQuickWindow() {
  if (quickWindow) return quickWindow;
  quickWindow = new BrowserWindow({
    width: 480,
    height: 640,
    title: 'Muse 快速聊天',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
    alwaysOnTop: true,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  // Chrome UA：有些站会拦 Electron 默认 UA
  quickWindow.webContents.setUserAgent(CHROME_UA);
  quickWindow.loadURL(MUSE_URL);
  attachWebHandlers(quickWindow);
  quickWindow.on('close', (event) => {
    event.preventDefault();
    quickWindow.hide();
  });
  quickWindow.on('closed', () => { quickWindow = null; });
  return quickWindow;
}

function toggleQuickWindow() {
  const win = createQuickWindow();
  if (win.isVisible()) {
    win.hide();
  } else {
    win.center();
    win.show();
    win.focus();
  }
}

function showMainWindow() {
  if (!mainWindow) { createMainWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createFloatingWindow() {
  if (floatingWindow) return floatingWindow;
  floatingWindow = new BrowserWindow({
    width: 64,
    height: 64,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  floatingWindow.loadFile(path.join(__dirname, 'floating.html'));
  floatingWindow.setPosition(Math.round(require('electron').screen.getPrimaryDisplay().workArea.width - 90), 120);
  floatingWindow.on('closed', () => { floatingWindow = null; });
  return floatingWindow;
}

function applyFloatingButton() {
  if (settings.showFloatingButton) {
    const win = createFloatingWindow();
    win.show();
  } else if (floatingWindow) {
    floatingWindow.close();
    floatingWindow = null;
  }
}

function applyLaunchAtLogin() {
  try {
    app.setLoginItemSettings({ openAtLogin: !!settings.launchAtLogin });
  } catch (e) {}
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: '打开 Muse', click: showMainWindow },
    { label: '快速聊天 (Alt+空格 / Ctrl+Alt+M)', click: toggleQuickWindow },
    { type: 'separator' },
    { label: '开机启动', type: 'checkbox', checked: !!settings.launchAtLogin, click: (item) => {
      settings.launchAtLogin = item.checked;
      saveSettings(settings);
      applyLaunchAtLogin();
    }},
    { label: '显示悬浮按钮', type: 'checkbox', checked: !!settings.showFloatingButton, click: (item) => {
      settings.showFloatingButton = item.checked;
      saveSettings(settings);
      applyFloatingButton();
      buildTray();
    }},
    { label: '关闭窗口时收到托盘（默认关，× 就是退出）', type: 'checkbox', checked: !!settings.closeToTray, click: (item) => {
      settings.closeToTray = item.checked;
      saveSettings(settings);
      buildTray();
    }},
    { type: 'separator' },
    { label: '检查更新', click: () => shell.openExternal('https://github.com/MonteYuan/muse-windows/releases') },
    { label: `关于 Muse Windows v${APP_VERSION}`, click: () => {
      dialog.showMessageBox({
        type: 'info',
        title: '关于 Muse Windows',
        message: `Muse Windows v${APP_VERSION}`,
        detail: '非官方桌面客户端：网页版 muse.ai + 原生壳。\nMuse 归 Meta 所有。\n\n点右上角 × 默认就是真正退出；底栏有红色“退出 Muse”按钮。\nAlt+空格 / Ctrl+Alt+M = 快速聊天',
        buttons: ['好'],
      });
    }},
    { type: 'separator' },
    { label: '退出', click: quitApp },
  ]);
}

function buildTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  if (!tray) {
    tray = new Tray(icon);
    tray.setToolTip('Muse');
    tray.on('click', showMainWindow);
    tray.on('double-click', showMainWindow);
  }
  tray.setContextMenu(buildTrayMenu());
}

function registerShortcuts() {
  const candidates = ['Alt+Space', 'Control+Alt+M'];
  for (const key of candidates) {
    try {
      const ok = globalShortcut.register(key, toggleQuickWindow);
      if (!ok) console.log('快捷键注册失败:', key);
    } catch (e) { console.log('快捷键注册失败:', key, e.message); }
  }
}

app.whenReady().then(() => {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); return; }
  app.on('second-instance', showMainWindow);

  const ses = require('electron').session.defaultSession;
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['notifications', 'media', 'clipboard-read'];
    callback(allowed.includes(permission));
  });
  // webview 也用 Chrome UA，避免被拦
  ses.setUserAgent(CHROME_UA);

  buildAppMenu();
  applyLaunchAtLogin();
  createMainWindow();
  createQuickWindow();
  buildTray();
  applyFloatingButton();
  registerShortcuts();

  ipcMain.on('show-main', showMainWindow);
  ipcMain.on('hide-quick', () => { if (quickWindow) quickWindow.hide(); });
  ipcMain.on('toggle-quick', toggleQuickWindow);
  ipcMain.on('quit-app', quitApp);
  ipcMain.on('open-in-browser', () => shell.openExternal(MUSE_URL));
  ipcMain.on('open-external', (e, url) => { if (typeof url === 'string' && url.startsWith('http')) shell.openExternal(url); });
  ipcMain.handle('get-settings', () => ({ ...settings }));
  ipcMain.handle('set-settings', (e, patch) => {
    if (patch && typeof patch === 'object') {
      settings = { ...settings, ...patch };
      saveSettings(settings);
      applyLaunchAtLogin();
      applyFloatingButton();
      buildTray();
    }
    return { ...settings };
  });

  app.on('activate', showMainWindow);
});

app.on('window-all-closed', () => {
  if (!settings.closeToTray) app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('before-quit', () => { isQuitting = true; });
