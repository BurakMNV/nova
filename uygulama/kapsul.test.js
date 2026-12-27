'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { it } = require('node:test');
const { kapsulOlustur, kapsulYeri } = require('./kapsul.js');

it('ekran karti odagi almaz, ustte durur, ekran goruntusune girmez ve tek kalir', () => {
  const pencereler = [];
  class BrowserWindow extends EventEmitter {
    constructor(ayar) {
      super();
      Object.assign(this, { ayar, cagri: [], webContents: Object.assign(new EventEmitter(), { setWindowOpenHandler() {} }) });
      pencereler.push(this);
    }
    isDestroyed() { return Boolean(this.bitti); }
    setAlwaysOnTop(...a) { this.cagri.push(['ust', ...a]); }
    setContentProtection(a) { this.cagri.push(['gizli', a]); }
    showInactive() { this.cagri.push(['goster']); }
    loadURL(u) { this.url = u; return Promise.resolve(); }
    destroy() { this.bitti = true; this.emit('closed'); }
  }
  const alan = { x: 1920, y: 0, width: 1920, height: 1040 };
  const screen = { getCursorScreenPoint: () => ({ x: 2000, y: 5 }), getDisplayNearestPoint: () => ({ workArea: alan }) };
  const k = kapsulOlustur({ BrowserWindow, screen, koken: 'http://127.0.0.1:4545' });
  k.ac(); k.ac();
  assert.equal(pencereler.length, 1);
  const w = pencereler[0];
  assert.equal(w.ayar.focusable, false);
  assert.equal(w.ayar.webPreferences.sandbox, true);
  assert.equal(w.url, 'http://127.0.0.1:4545/kapsul');
  w.emit('ready-to-show');
  assert.deepEqual(w.cagri, [['ust', true, 'screen-saver'], ['gizli', true], ['goster']]);
  k.kapat(); k.ac();
  assert.equal(pencereler.length, 2);
  assert.ok(kapsulYeri({ x: 0, y: 0, width: 400, height: 800 }).width <= 384);
});
