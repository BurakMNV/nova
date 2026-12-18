'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  ekranTercihiniOku, ekranTercihiniYaz, ekranTercihiniDegistir,
} = require('./ekran-tercihi.js');

test('ilk açılış tam ekran, bozuk tercih güvenli varsayılana döner', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkestra-ekran-'));
  t.after(() => {
    for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
    fs.rmdirSync(dir);
  });
  const file = path.join(dir, 'ekran-tercihi.json');
  const expected = { mode:'full', windowed:'1280x720' };
  assert.deepEqual(ekranTercihiniOku(file), expected);
  fs.writeFileSync(file, '{"mode":');
  assert.deepEqual(ekranTercihiniOku(file), expected);
  fs.writeFileSync(file, '{"mode":"keyfi","windowed":"geçersiz"}');
  assert.deepEqual(ekranTercihiniOku(file), expected);
});

test('pencere boyutu, tam ekran ve hareket tercihi yeniden açılışta korunur', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkestra-ekran-'));
  t.after(() => {
    for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
    fs.rmdirSync(dir);
  });
  const file = path.join(dir, 'ekran-tercihi.json');
  const boyut = ekranTercihiniDegistir({}, '1440x900');
  ekranTercihiniYaz(file, boyut);
  assert.deepEqual(ekranTercihiniOku(file), { mode:'1440x900', windowed:'1440x900' });
  ekranTercihiniYaz(file, ekranTercihiniDegistir(boyut, 'full'));
  const tam = ekranTercihiniOku(file);
  assert.deepEqual(tam, { mode:'full', windowed:'1440x900' });
  assert.equal(ekranTercihiniDegistir(tam, 'windowed').mode, '1440x900');
  assert.equal(ekranTercihiniDegistir(tam, 'max').windowed, 'max');
  assert.throws(() => ekranTercihiniDegistir(tam, 'read'), /Geçersiz/);
});
