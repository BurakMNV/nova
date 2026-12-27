'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('orkestraEkran', {
  uygula: mode => ipcRenderer.invoke('orkestra:display', mode),
  oku: () => ipcRenderer.invoke('orkestra:display', 'read'),
});

contextBridge.exposeInMainWorld('novaGuncelleme', {
  oku: () => ipcRenderer.invoke('nova:guncelleme', 'oku'),
  kur: () => ipcRenderer.invoke('nova:guncelleme', 'kur'),
  dinle: isle => ipcRenderer.on('nova:guncelleme-durum', (_olay, durum) => isle(durum)),
});

contextBridge.exposeInMainWorld('novaKapsul', {
  ac: () => ipcRenderer.invoke('nova:kapsul', true),
  kapat: () => ipcRenderer.invoke('nova:kapsul', false),
});

contextBridge.exposeInMainWorld('orkestraUyandirma', {
  oku: () => ipcRenderer.invoke('orkestra:wake-prefs', null),
  ayarla: ayar => ipcRenderer.invoke('orkestra:wake-prefs', ayar),
  goster: () => ipcRenderer.send('orkestra:wake-show'),
  durum: durum => ipcRenderer.send('orkestra:wake-state', durum),
  tepsideDinle: isle => ipcRenderer.on('orkestra:tepside', (_olay, gizli) => isle(gizli)),
  ...(process.platform === 'win32' ? { tepsiyeAl: () => ipcRenderer.invoke('orkestra:tray-close') } : {}),
});
