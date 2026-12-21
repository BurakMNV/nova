'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pencereyiTepsiyeGonder } = require('./tepsi.js');

test('tepsi hazırlandıktan sonra pencere gizlenir (hide), bellek sınırı aşılırsa kapatılır (destroy)', () => {
  const olaylar = [];
  const win = { isDestroyed: () => false, hide: () => olaylar.push('gizle'), destroy: () => olaylar.push('pencere') };
  assert.equal(pencereyiTepsiyeGonder(win, () => (olaylar.push('tepsi'), true)), true);
  assert.deepEqual(olaylar, ['tepsi', 'gizle']);

  const olaylar2 = [];
  const winAgir = { isDestroyed: () => false, hide: () => olaylar2.push('gizle'), destroy: () => olaylar2.push('pencere') };
  assert.equal(pencereyiTepsiyeGonder(winAgir, () => (olaylar2.push('tepsi'), true), { bellekKb: 600 * 1024 }), true);
  assert.deepEqual(olaylar2, ['tepsi', 'pencere']);
});

test('tepsi açılamazsa pencereye dokunulmaz', () => {
  const win = { isDestroyed: () => false, destroy: () => assert.fail() };
  assert.equal(pencereyiTepsiyeGonder(win, () => false), false);
});

test('pencere kapanışı sunucuyu durdurmaz, arka plan mikrofonu izne bağlıdır', () => {
  const m = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, 'ekran.js'), 'utf8');
  assert.match(m, /ipcMain\.handle\('orkestra:tray-close',[^\n]*\n\s*if \(!panelIpcYetkiliMi/);
  assert.match(m, /bellekKb: uyandirmaTercihi\.arka \? 0 : bellekKb/);
  assert.match(m, /pencere\.on\('close',[\s\S]{0,240}paneliTepsiyeAl\(pencere\)/);
  assert.match(preload, /process\.platform === 'win32'[^\n]+orkestra:tray-close/);
});
