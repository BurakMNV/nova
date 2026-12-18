'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('orkestraEkran', {
  uygula: mode => ipcRenderer.invoke('orkestra:display', mode),
  oku: () => ipcRenderer.invoke('orkestra:display', 'read'),
});

contextBridge.exposeInMainWorld('orkestraUyandirma', {
  oku: () => ipcRenderer.invoke('orkestra:wake-prefs', null),
  ayarla: ayar => ipcRenderer.invoke('orkestra:wake-prefs', ayar),
  uyanmaAl: () => ipcRenderer.invoke('orkestra:wake-consume'),
  ...(process.platform === 'win32' ? { tepsiyeAl: () => ipcRenderer.invoke('orkestra:tray-close') } : {}),
});
