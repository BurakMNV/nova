'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('Nova kobalt açılış ekranı sözleşmesi', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  const yukleniyorHtml = fs.readFileSync(path.join(__dirname, 'yukleniyor.html'), 'utf8');
  const yukleniyorJs = fs.readFileSync(path.join(__dirname, 'yukleniyor.js'), 'utf8');
  const yukleniyorCss = fs.readFileSync(path.join(__dirname, 'yukleniyor.css'), 'utf8');

  it('main.js kobalt tema ve #040c1d pencere zemini kullanır', () => {
    assert.match(mainJs, /IZINLI_IZINLER = new Set\(\[[^\]]*'notifications'/);
    assert.match(mainJs, /tema:\s*'kobalt'/);
    assert.match(mainJs, /backgroundColor:\s*'#040c1d'/);
  });

  it('yukleniyor.js html[data-tema=kobalt], Nova başlığı, Personal AI Assistant ve nova-v2.webp uygular', () => {
    assert.match(yukleniyorJs, /document\.documentElement\.dataset\.tema\s*=\s*'kobalt'/);
    assert.match(yukleniyorJs, /'Nova'/);
    assert.match(yukleniyorJs, /Personal AI Assistant/);
    assert.match(yukleniyorJs, /\.\.\/public\/kobalt\/nova-v2\.webp/);
    assert.match(yukleniyorHtml, /id="alt-imza"[^>]*>Personal AI Assistant</);
  });

  it('yukleniyor.css kobalt palet renklerini (#040c1d, #4f8dff, #9fd4ff, #ffd9a0) tanımlar', () => {
    assert.match(yukleniyorCss, /:root\[data-tema=kobalt\]/);
    assert.ok(yukleniyorCss.includes('#040c1d'));
    assert.ok(yukleniyorCss.includes('#4f8dff'));
    assert.ok(yukleniyorCss.includes('#9fd4ff'));
    assert.ok(yukleniyorCss.includes('#ffd9a0'));
    assert.ok(yukleniyorCss.includes('Nova Sans'));
    assert.ok(yukleniyorCss.includes(':root[data-gizli]'));
    assert.ok(yukleniyorJs.includes('visibilitychange'));
  });
});
