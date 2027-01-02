'use strict';
process.env.NOVA_DIL = 'tr';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const path = require('node:path');
const bekle = () => new Promise(resolve => setImmediate(resolve));

// Gerçek main.js olaylarını çalıştır, işletim sistemi ve sunucuya çıkma.
async function masaustu({ mikrofon = true, tam = false, arka = true, kureMod = 'her', ilkBaslatma, cikis, koken, en = false } = {}) {
  const pencereler = [];
  const handlers = new Map();
  const ipcMain = Object.assign(new EventEmitter(), {
    handle(kanal, fn) { handlers.set(kanal, fn); },
    removeHandler(kanal) { handlers.delete(kanal); },
  });
  let sunucuHazir = true;
  let sunucuBaslatSayisi = 0;
  const yuklenen = [], sorular = [];
  let secenekler;
  class Pencere extends EventEmitter {
    constructor() {
      super();
      pencereler.push(this);
      this.mesajlar = [];
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: 'http://127.0.0.1:49591/orchestra' },
        send: (kanal, veri) => { this.mesajlar.push({ kanal, veri }); },
        setWindowOpenHandler() {},
        getURL() { return this.mainFrame.url; },
      });
    }
    setAppDetails(ayar) { assert.ok(!('appIconPath' in ayar)); }
    async loadURL(url) { yuklenen.push(url); }
    async loadFile(_yol, ayar) { yuklenen.push(ayar?.query?.hata ? 'hata' : 'yukleniyor'); }
    isDestroyed() { return !!this.bitti; }
    isMinimized() { return !!this.kucuk; }
    isFocused() { return !!this.onde; }
    isVisible() { return !this.gizli; }
    show() { this.gizli = false; }
    restore() { this.kucuk = false; }
    hide() { this.gizli = true; this.onde = false; }
    focus() { this.onde = !this.kilit; }
    moveTop() { this.uste = true; }
    destroy() { this.bitti = true; this.emit('closed'); }
  }
  const powerMonitor = new EventEmitter();
  const app = Object.assign(new EventEmitter(), {
    getPath: () => __dirname, setPath() {}, setName() {}, setAppUserModelId() {},
    requestSingleInstanceLock: () => true, whenReady: async () => {}, isReady: () => true, exit() {},
  });
  const electron = {
    app, dialog: { showMessageBox: async (...a) => { sorular.push(a.at(-1)); return { response: 0 }; } }, BrowserWindow: Pencere, ipcMain, screen: new EventEmitter(), powerMonitor,
    Menu: { setApplicationMenu() {}, buildFromTemplate() {} },
    Tray: class extends EventEmitter { destroy() {} setToolTip() {} setContextMenu() {} },
    session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
  };
  const kayitlar = [], kartlar = [];
  let sesle = 0;
  const sahte = {
    electron,
    './dil.js': { EN: en, t: (tr, ing) => (en ? ing : tr) },
    './kimlik.js': { ...require('./kimlik.js'), pidKaydet() {}, async electronKisayolunuOnle() {} },
    './uyandirma.js': {
      ilkWindowsTercihiniKur: () => ({ arka, mikrofon }),
      tercihYaz: (_dosya, ayar) => kayitlar.push(ayar),
    },
    './kure.js': { kureKur: () => ({
      guncelle() {},
      uyandir() { if (kureMod === 'hic') return false; sesle++; return true; },
      kart(ac) { kartlar.push(ac); },
      durum() {}, seviye() {}, yazi() {}, ozelKart() {},
      etkinMi: () => false, gizliMi: () => false, goster: () => true,
    }) },
    './sunucu.js': { HEDEF_KOKEN: 'http://127.0.0.1:49591', sunucuYoneticisiOlustur: (s) => (secenekler = s, {
      baslat: async () => {
        if (++sunucuBaslatSayisi === 1 && ilkBaslatma) { sunucuHazir = false; return ilkBaslatma; }
        const seciliKoken = typeof koken === 'function' ? koken(sunucuBaslatSayisi) : koken;
        sunucuHazir = true; return { ok: true, ortak: true, ...(seciliKoken && { koken: seciliKoken }) };
      },
      kapat: async ({ onayIste }) => ({ iptal: true, secim: await onayIste(cikis.length, cikis) }),
      hazirMi: async () => sunucuHazir,
    }) },
    './on-plan.js': { tamEkranMi: () => tam },
  };
  runInNewContext(readFileSync(path.join(__dirname, 'main.js'), 'utf8'), {
    require: id => sahte[id] || require(id), __dirname, URL, setImmediate, setTimeout, clearTimeout,
    process: { argv: [], platform: 'win32', on() {} },
  });
  await bekle();
  const ilk = pencereler[0];
  return {
    ilk, app, yuklenen, sorular, secenekler,
    kayitlar, kartlar, sesle: () => sesle,
    sustur() {
      ipcMain.emit('orkestra:wake-mic', { sender: ilk.webContents, senderFrame: ilk.webContents.mainFrame }, false);
    },
    pencereler,
    powerMonitor,
    sunucuyuUyut() { sunucuHazir = false; },
    sunucuBaslatSayisi: () => sunucuBaslatSayisi,
    async invoke(kanal, win, ...args) {
      const fn = handlers.get(kanal);
      assert.ok(fn, 'IPC handler yok: ' + kanal);
      return fn({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, ...args);
    },
    uyandir(win) {
      ipcMain.emit('orkestra:wake-show', { sender: win.webContents, senderFrame: win.webContents.mainFrame });
    },
  };
}

test('mikrofon kapatma kaydedilir, yeni süreçte ses pencereyi açmaz', async () => {
  const a = await masaustu();
  a.sustur();
  assert.equal(a.kayitlar.at(-1)?.mikrofon, false);
  const b = await masaustu({ mikrofon: false });
  b.uyandir(b.ilk);
  assert.equal(b.ilk.isFocused(), false);
  assert.equal((await b.invoke('orkestra:wake-prefs', b.ilk, null)).mikrofon, false);
});

test('sunucu sonradan hazır olunca hata ekranı panele geçer', async () => {
  const a = await masaustu({ ilkBaslatma: { ok: false, neden: 'node-yok' } });
  assert.deepEqual(a.yuklenen, ['hata']);
  a.app.emit('second-instance', {}, []);
  await bekle(); await bekle();
  assert.deepEqual(a.yuklenen, ['hata', 'http://127.0.0.1:49591/']);
  // Panel açıkken yeniden yüklenmez: yazılan ve süren konuşma kaybolmasın.
  a.app.emit('second-instance', {}, []);
  await bekle(); await bekle();
  assert.equal(a.yuklenen.length, 2);
});

test('hata ekranından Ctrl+R ile hızlı yoldan panele geçince hataEkrani sıfırlanır (bulgu 19a)', async () => {
  const a = await masaustu({ ilkBaslatma: { ok: false, neden: 'node-yok' } });
  assert.deepEqual(a.yuklenen, ['hata']);
  a.ilk.webContents.mainFrame.url = 'file:///yukleniyor.html?hata=1';
  a.ilk.webContents.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'r', control: true, alt: false, meta: false });
  await bekle(); await bekle();
  assert.deepEqual(a.yuklenen, ['hata', 'http://127.0.0.1:49591/']);
  // Hızlı yoldan panele geçildikten sonra kısayol tıkı veya uyku dönüşü paneli zorla yenilememeli.
  a.app.emit('second-instance', {}, []);
  await bekle(); await bekle();
  a.powerMonitor.emit('resume');
  await bekle(); await bekle();
  assert.equal(a.yuklenen.length, 2);
});

test('uykudan dönünce arka dinleme kapalı olsa da çökmüş sunucu yeniden başlar', async () => {
  for (const ayar of [{ arka: false }, { mikrofon: false }]) {
    const a = await masaustu(ayar);
    const once = a.sunucuBaslatSayisi();
    a.sunucuyuUyut();
    a.powerMonitor.emit('resume');
    await bekle();
    assert.equal(a.sunucuBaslatSayisi(), once + 1);
    assert.ok(!a.ilk.mesajlar.some(m => m.kanal === 'orkestra:resume'));
  }
});

test('çıkış sorusu ekran işinin süremeyeceğini söyler', async () => {
  const ekran = { id: 'e', ad: 'Form', ekran: true };
  const tek = await masaustu({ cikis: [ekran] });
  tek.app.emit('before-quit', { preventDefault() {} });
  await bekle();
  assert.match(tek.sorular[0].message, /Ekranda bir iş sürüyor/);
  assert.ok(!tek.sorular[0].buttons.includes('Arka planda sürsün'));
  const iki = await masaustu({ cikis: [{ id: 'p' }, ekran] });
  iki.app.emit('before-quit', { preventDefault() {} });
  await bekle();
  assert.match(iki.sorular[0].message, /^1 panel işi/);
  assert.match(iki.sorular[0].detail, /durdurulur/);
  const ing = await masaustu({ cikis: [ekran], en: true });
  ing.app.emit('before-quit', { preventDefault() {} });
  await bekle();
  assert.equal(ing.sorular[0].message, 'A screen task is running.');
  assert.deepEqual([...ing.sorular[0].buttons], ['Stop task and close', 'Cancel']);
});

test('eski sürümde iş sürerken varsayılan cevap işi sürdürür', async () => {
  const a = await masaustu();
  assert.equal(await a.secenekler.eskiSurumSorFn([{ id: 'p', ad: 'Menü' }]), 'surdur');
  assert.match(a.sorular[0].detail, /Menü/);
  assert.deepEqual([a.sorular[0].defaultId, a.sorular[0].cancelId], [0, 0]);
  assert.equal(await a.secenekler.eskiSurumSorFn(null), 'surdur');
});

test('ana pencerenin yok edilmesi açık onay kartını kapatmaz', async () => {
  const a = await masaustu();
  await a.invoke('nova:kapsul', a.ilk, true);
  a.ilk.destroy();
  assert.deepEqual(a.kartlar, [true]);
});

test('tam ekranda ses yalnız küreyi uyandırır', async () => {
  const a = await masaustu({ tam: true });
  a.ilk.emit('close', { preventDefault() {} });
  a.uyandir(a.ilk);
  assert.equal(a.sesle(), 1);
  assert.ok(!a.ilk.isFocused() && !a.ilk.isVisible());
});

test('yabancı sayfa uyandıramaz; küre kapalıyken Windows odağı vermiyorsa panel yalnız üste çıkar', async () => {
  const { ilk, uyandir, sesle } = await masaustu({ kureMod: 'hic' });
  ilk.kilit = true;
  for (const url of ['http://127.0.0.1:49591/kure', 'https://example.invalid/']) {
    ilk.webContents.mainFrame.url = url;
    uyandir(ilk);
    assert.ok(!ilk.uste && sesle() === 0);
  }
  ilk.webContents.mainFrame.url = 'http://127.0.0.1:49591/';
  uyandir(ilk);
  assert.ok(ilk.uste && !ilk.isFocused());
});

for (const hal of ['tepsi', 'küçük', 'arkada', 'oturum yeni kapanmış', 'yok edilmiş', 'uykudan dönmüş']) {
  test('Hey Nova topu uyandırır, pencereyi öne fırlatmaz / ' + hal, async () => {
    const { ilk, pencereler, powerMonitor, sunucuyuUyut, sunucuBaslatSayisi, invoke, uyandir, sesle } = await masaustu();
    if (hal === 'tepsi' || hal === 'yok edilmiş' || hal === 'uykudan dönmüş') {
      ilk.emit('close', { preventDefault() {} });
    }
    if (hal === 'oturum yeni kapanmış') {
      const ok = await invoke('orkestra:tray-close', ilk);
      assert.equal(ok, true);
      await bekle();
      assert.equal(ilk.isVisible(), false);
    }
    // Electron Windows'ta küçültülmüşken de isFocused() true dönebildi.
    if (hal === 'küçük') { ilk.kucuk = true; ilk.onde = true; }
    if (hal === 'arkada') { ilk.onde = false; }
    if (hal === 'yok edilmiş') {
      ilk.destroy();
      await bekle();
      assert.equal(pencereler.length, 2);
      assert.equal(pencereler[1].isFocused(), false);
    }
    if (hal === 'uykudan dönmüş') {
      const once = sunucuBaslatSayisi();
      sunucuyuUyut();
      powerMonitor.emit('resume');
      await bekle();
      assert.ok(ilk.mesajlar.some(m => m.kanal === 'orkestra:resume'));
      assert.ok(sunucuBaslatSayisi() > once);
      const hazir = await invoke('orkestra:wake-server', ilk);
      assert.equal(hazir, true);
    }
    const win = pencereler.at(-1);
    const onceGorunur = win.isVisible();
    const onceKucuk = win.isMinimized();
    uyandir(win);
    assert.equal(sesle(), 1);
    assert.equal(win.isVisible(), onceGorunur);
    assert.equal(win.isMinimized(), onceKucuk);
    if (!onceGorunur || onceKucuk) assert.equal(win.isFocused(), hal === 'küçük');
  });
}

test('eski portta süren sunucuya bağlanınca panel o adresten açılır ve yetkili sayılır', async () => {
  const { ilk, invoke, yuklenen } = await masaustu({ koken: 'http://127.0.0.1:49777' });
  assert.deepEqual(yuklenen, ['http://127.0.0.1:49777/']);
  await assert.rejects(invoke('orkestra:tray-close', ilk), /Yetkisiz/);
  ilk.webContents.mainFrame.url = yuklenen[0];
  assert.equal(await invoke('orkestra:tray-close', ilk), true);
});

test('G12 · eski porttaki sunucu kapanıp yeni portta açılınca açık pencere yeni adrese geçer', async () => {
  const { ilk, powerMonitor, sunucuyuUyut, yuklenen, invoke } = await masaustu({
    koken: (n) => (n === 1 ? 'http://127.0.0.1:49777' : undefined),
  });
  assert.deepEqual(yuklenen, ['http://127.0.0.1:49777/']);
  ilk.webContents.mainFrame.url = yuklenen[0];
  sunucuyuUyut();
  powerMonitor.emit('resume');
  await bekle();
  await bekle();
  assert.deepEqual(yuklenen, ['http://127.0.0.1:49777/', 'http://127.0.0.1:49591/']);
  await assert.rejects(invoke('orkestra:tray-close', ilk), /Yetkisiz/);
  ilk.webContents.mainFrame.url = yuklenen[1];
  assert.equal(await invoke('orkestra:tray-close', ilk), true);
});
