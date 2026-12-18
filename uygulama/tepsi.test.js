'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pencereyiTepsiyeGonder } = require('./tepsi.js');

test('tepsi hazırlandıktan sonra pencere gizlenir (hide), bellek sınırı aşılırsa kapatılır (destroy)', () => {
  const olaylar = [];
  const win = { isDestroyed: () => false, hide: () => olaylar.push('gizle'), destroy: () => olaylar.push('pencere') };
  assert.equal(pencereyiTepsiyeGonder(win, () => (olaylar.push('tepsi'), true), () => olaylar.push('dinleyici')), true);
  assert.deepEqual(olaylar, ['tepsi', 'gizle', 'dinleyici']);

  const olaylar2 = [];
  const winAgir = { isDestroyed: () => false, hide: () => olaylar2.push('gizle'), destroy: () => olaylar2.push('pencere') };
  assert.equal(pencereyiTepsiyeGonder(winAgir, () => (olaylar2.push('tepsi'), true), () => olaylar2.push('dinleyici'), { bellekKb: 600 * 1024 }), true);
  assert.deepEqual(olaylar2, ['tepsi', 'pencere', 'dinleyici']);
});

test('tepsi açılamazsa pencere ve dinleyiciye dokunulmaz', () => {
  const win = { isDestroyed: () => false, destroy: () => assert.fail() };
  assert.equal(pencereyiTepsiyeGonder(win, () => false, () => assert.fail()), false);
});

test('pencere kapanışı sunucuyu durdurmaz, arka plan mikrofonu izne bağlıdır', () => {
  const m = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, 'ekran.js'), 'utf8');
  assert.match(m, /ipcMain\.handle\('orkestra:tray-close',[^\n]*\n\s*if \(!panelIpcYetkiliMi/);
  assert.match(m, /function paneliTepsiyeAl[\s\S]{0,420}if \(uyandirmaTercihi\.arka\) dinleyici\?\.baslat/);
  assert.match(m, /pencere\.on\('close',[\s\S]{0,240}paneliTepsiyeAl\(pencere\)/);
  assert.match(preload, /process\.platform === 'win32'[^\n]+orkestra:tray-close/);
});
