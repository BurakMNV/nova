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

contextBridge.exposeInMainWorld('novaKure', {
  ayar: mod => ipcRenderer.invoke('nova:kure-ayar', mod),
  durum: (kod, yeni) => ipcRenderer.send('nova:kure-durum', kod, yeni),
  seviye: deger => ipcRenderer.send('nova:kure-seviye', deger),
  yazi: veri => ipcRenderer.send('nova:kure-yazi', veri),
  kart: veri => ipcRenderer.send('nova:kure-kart', veri),
  pencereAc: () => ipcRenderer.send('nova:pencere-ac'),
  dinle: fn => {
    ipcRenderer.on('nova:kure-komut', (_olay, ad, veri) => fn(ad, veri));
    ipcRenderer.send('nova:kure-durum', 'hazir');
  },
});

contextBridge.exposeInMainWorld('orkestraUyandirma', {
  oku: () => ipcRenderer.invoke('orkestra:wake-prefs', null),
  ayarla: ayar => ipcRenderer.invoke('orkestra:wake-prefs', ayar),
  goster: () => ipcRenderer.send('orkestra:wake-show'),
  mikrofon: acik => ipcRenderer.send('orkestra:wake-mic', acik),
  sunucuHazirla: () => ipcRenderer.invoke('orkestra:wake-server'),
  donuste: fn => ipcRenderer.on('orkestra:resume', () => fn()),
  durum: durum => ipcRenderer.send('orkestra:wake-state', durum),
  tepsideDinle: isle => ipcRenderer.on('orkestra:tepside', (_olay, gizli) => isle(gizli)),
  ...(process.platform === 'win32' ? { tepsiyeAl: () => ipcRenderer.invoke('orkestra:tray-close') } : {}),
});
