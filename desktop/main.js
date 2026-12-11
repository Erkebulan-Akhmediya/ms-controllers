'use strict';
// Главный процесс Electron: одно окно, локальный интерфейс без доступа к Node.js.
const { app, BrowserWindow, Menu, shell, screen } = require('electron');
const path = require('path');

const REPO = 'https://github.com/Erkebulan-Akhmediya/ms-controllers';

function createWindow() {
  // окно под размер экрана: не больше 1440×900 и не больше рабочей области
  const wa = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1440, wa.width),
    height: Math.min(900, wa.height),
    minWidth: 1100,
    minHeight: 640,
    backgroundColor: '#f7f7f5',
    title: 'Контроллеры и имитаторы',
    icon: path.join(__dirname, 'build', 'icon.png'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  // внешние ссылки (репозиторий) открываются в браузере, сам интерфейс остаётся локальным
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(REPO)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) {
      e.preventDefault();
      if (url.startsWith(REPO)) shell.openExternal(url);
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
