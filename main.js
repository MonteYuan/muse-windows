// Muse for Windows — 非官方客户端
// 思路和 Mac 客户端一样：里面是网页版 https://muse.ai，
// 外面加一层原生壳：托盘图标、全局快捷键快速聊天、开机启动、悬浮按钮、记住窗口。
// Muse 本身归 Meta 所有，本项目只是一个打开 muse.ai 的桌面壳，不含任何官方代码。
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const MUSE_URL = 'https://muse.ai';
const APP_VERSION = app.getVersion ? app.getVersion() : '1.0.0';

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

// 外链在默认浏览器打开，muse.ai 内部链接留在窗口里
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
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL(MUSE_URL);
  attachWebHandlers(mainWindow);

  mainWindow.once('ready-to-show', () => {
    if (!settings.startMinimized) mainWindow.show();
  });

  // 和 Mac 版一样：点右上角关闭不是退出，只是收到托盘里，托盘菜单选退出才是真退出
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      saveWindowState();
      mainWindow.hide();
    }
  });
  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('closed', () => { mainWindow = null; });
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
  quickWindow.loadURL(MUSE_URL);
  attachWebHandlers(quickWindow);
  // Esc 隐藏，点关闭也是隐藏，不销毁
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
    // 居中显示在当前屏幕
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
    x: undefined,
    y: undefined,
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
  floatingWindow.setPosition( Math.round((require('electron').screen.getPrimaryDisplay().workArea.width) - 90), 120 );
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
    { type: 'separator' },
    { label: '检查更新', click: () => shell.openExternal('https://github.com/MonteYuan/muse-windows/releases') },
    { label: `关于 Muse Windows v${APP_VERSION}`, click: () => {
      dialog.showMessageBox({
        type: 'info',
        title: '关于 Muse Windows',
        message: `Muse Windows v${APP_VERSION}`,
        detail: '非官方桌面客户端，和 Mac 客户端一样的思路：网页版 muse.ai + 原生壳。\nMuse 归 Meta 所有。\n\n托盘图标 = Mac 的菜单栏图标\nAlt+空格 / Ctrl+Alt+M = Mac 的 Option+空格快速聊天',
        buttons: ['好'],
      });
    }},
    { type: 'separator' },
    { label: '退出', click: () => { isQuitting = true; app.quit(); } },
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
  // Mac 是 Option+空格，Windows 上 Alt+空格会被系统菜单抢，先试 Alt+空格，失败就用 Ctrl+Alt+M，
  // 两个都注册，哪个能用用哪个。
  const candidates = ['Alt+Space', 'Control+Alt+M'];
  for (const key of candidates) {
    try {
      const ok = globalShortcut.register(key, toggleQuickWindow);
      if (!ok) console.log('快捷键注册失败:', key);
    } catch (e) { console.log('快捷键注册失败:', key, e.message); }
  }
}

app.whenReady().then(() => {
  // 单实例：再打开一次就聚焦已有窗口
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); return; }
  app.on('second-instance', showMainWindow);

  // 通知、麦克风等权限：muse.ai 一律放行，其余拒绝
  const ses = require('electron').session.defaultSession;
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['notifications', 'media', 'clipboard-read'];
    callback(allowed.includes(permission));
  });

  applyLaunchAtLogin();
  createMainWindow();
  createQuickWindow();
  buildTray();
  applyFloatingButton();
  registerShortcuts();

  ipcMain.on('show-main', showMainWindow);
  ipcMain.on('hide-quick', () => { if (quickWindow) quickWindow.hide(); });
  ipcMain.on('toggle-quick', toggleQuickWindow);

  app.on('activate', showMainWindow);
});

app.on('window-all-closed', (e) => {
  // Windows 上默认全部关了就退出，但我们有托盘，留着托盘继续跑，和 Mac 版行为一致
  e.preventDefault();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('before-quit', () => { isQuitting = true; });
