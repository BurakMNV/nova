'use strict';
const fs = require('node:fs');
const path = require('node:path');

const EKRAN_BOYUTLARI = new Map([
  ['1024x640',[1024,640]], ['1280x720',[1280,720]], ['1440x900',[1440,900]],
  ['1600x900',[1600,900]], ['1920x1080',[1920,1080]],
]);
const VARSAYILAN_PENCERE = '1280x720';
const pencereModuMu = (mode) => mode === 'max' || EKRAN_BOYUTLARI.has(mode);
const ekranModuMu = (mode) => mode === 'full' || pencereModuMu(mode);

function tercihiDogrula(ham) {
  const mode = ekranModuMu(ham?.mode) ? ham.mode : 'full';
  return {
    mode,
    windowed: pencereModuMu(mode) ? mode :
      (pencereModuMu(ham?.windowed) ? ham.windowed : VARSAYILAN_PENCERE),
  };
}

function ekranTercihiniOku(dosya) {
  try { return tercihiDogrula(JSON.parse(fs.readFileSync(dosya, 'utf8'))); }
  catch { return tercihiDogrula(null); }
}

function ekranTercihiniYaz(dosya, tercih) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = dosya + '.tmp';
  fs.writeFileSync(gecici, JSON.stringify(tercihiDogrula(tercih)) + '\n', 'utf8');
  fs.renameSync(gecici, dosya);
}

function ekranTercihiniDegistir(tercih, istek) {
  const onceki = tercihiDogrula(tercih);
  const mode = istek === 'windowed' ? onceki.windowed : istek;
  if (!ekranModuMu(mode)) throw new Error('Geçersiz görünüm');
  return tercihiDogrula({ ...onceki, mode });
}

module.exports = {
  EKRAN_BOYUTLARI, ekranTercihiniOku, ekranTercihiniYaz, ekranTercihiniDegistir,
};
