'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kure', {
  gonder: (ad, veri) => ipcRenderer.send('nova:kure', ad, veri),
  imlec: (fn, birak) => {
    ipcRenderer.on('nova:kure-birak', () => birak());
    ipcRenderer.on('nova:kure-imlec', (_olay, { x, y, sira }) => {
      ipcRenderer.send('nova:kure', 'isabet', sira, fn(x, y));
    });
  },
  ustundeDinle: fn => {
    ipcRenderer.on('nova:kure-ustunde', (_olay, acik) => fn(acik));
  },
  dinle: fn => {
    ipcRenderer.on('nova:kure-ciz', (_olay, veri) => fn(veri));
    ipcRenderer.send('nova:kure', 'hazir');
  },
  sesDinle: fn => {
    ipcRenderer.on('nova:kure-ses', (_olay, seviye) => fn(seviye));
  },
});
