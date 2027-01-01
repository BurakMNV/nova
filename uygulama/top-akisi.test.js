'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { kureKur } = require('./kure.js');

const bekle = () => new Promise(resolve => setImmediate(resolve));

function kureOrtam(t, ayarIcerik, { sahteSaat = true } = {}) {
  if (sahteSaat) t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const dizin = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-top-'));
  if (ayarIcerik !== undefined) {
    fs.writeFileSync(path.join(dizin, 'kure.json'), ayarIcerik, 'utf8');
  }
  t.after(() => fs.rmSync(dizin, { recursive: true, force: true }));
  const koken = 'http://127.0.0.1:48999';
  const ipcMain = new EventEmitter();
  const screen = new EventEmitter();
  const ekran = { id: 1, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  screen.getAllDisplays = () => [ekran];
  screen.getDisplayNearestPoint = () => ekran;
  screen.getCursorScreenPoint = () => ({ x: 50, y: 50 });

  let win, onde = false, gorunur = false, kucuk = false, yok = false;
  let acildi = 0, hazirlandi = 0, sonCiz, sonImlec, tam = false, durumDegistiSayisi = 0;
  let fare = { x: 50, y: 50 };
  const komutlar = [], acilanLinkler = [];
  screen.getCursorScreenPoint = () => fare;

  class Cam extends EventEmitter {
    constructor() {
      super();
      win = this;
      this.ignore = [];
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: koken + '/kure' },
        setWindowOpenHandler() {},
        send: (kanal, veri) => {
          if (kanal === 'nova:kure-ciz') sonCiz = veri;
          if (kanal === 'nova:kure-imlec') sonImlec = veri;
        },
      });
    }
    isDestroyed() { return !!this.bitti; }
    destroy() { this.bitti = true; this.emit('closed'); }
    setContentProtection() {}
    setAlwaysOnTop() {}
    setBounds(alan) { this.alan = alan; }
    setIgnoreMouseEvents(yoksay) { this.ignore.push(yoksay); }
    async loadURL() {}
    showInactive() { this.acik = true; }
    isVisible() { return !!this.acik; }
    hide() { this.acik = false; }
  }

  const panel = () => ({
    webContents: {
      getURL: () => koken + '/',
      send: (_kanal, ad, veri) => komutlar.push([ad, veri]),
    },
    isFocused: () => onde,
    isDestroyed: () => yok,
    isVisible: () => gorunur,
    isMinimized: () => kucuk,
  });

  const k = kureKur({
    BrowserWindow: Cam,
    screen,
    ipcMain,
    Menu: { buildFromTemplate: () => ({ popup() {} }) },
    koken,
    dizin,
    panel,
    ac: () => acildi++,
    hazirla: () => hazirlandi++,
    disBaglanti: (u) => acilanLinkler.push(u),
    durumDegisti: () => durumDegistiSayisi++,
    tamEkran: () => tam,
    basili: () => false,
  });

  const gonder = (ad, ...ek) => ipcMain.emit('nova:kure', { sender: win.webContents, senderFrame: win.webContents.mainFrame }, ad, ...ek);

  return {
    k, dizin, gonder, komutlar, acilanLinkler,
    get win() { return win; },
    get sonCiz() { return sonCiz; },
    get sonImlec() { return sonImlec; },
    imlec(x, y) { fare = { x: win.alan.x + x, y: win.alan.y + y }; },
    get acildi() { return acildi; },
    get hazirlandi() { return hazirlandi; },
    get durumDegistiSayisi() { return durumDegistiSayisi; },
    panelDurum(d) {
      if ('onde' in d) onde = d.onde;
      if ('gorunur' in d) gorunur = d.gorunur;
      if ('kucuk' in d) kucuk = d.kucuk;
      if ('yok' in d) yok = d.yok;
    },
    tam(v) { tam = v; },
  };
}

async function mainOrtam({ tam = false, arka = true, kureMod = 'her' } = {}) {
  const pencereler = [];
  const handlers = new Map();
  const ipcMain = Object.assign(new EventEmitter(), {
    handle(kanal, fn) { handlers.set(kanal, fn); },
    removeHandler(kanal) { handlers.delete(kanal); },
  });
  let uyandirmaSayisi = 0;

  class Pencere extends EventEmitter {
    constructor(secenek) {
      super();
      this.secenek = secenek;
      pencereler.push(this);
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: 'http://127.0.0.1:49591/orchestra' },
        send() {},
        setWindowOpenHandler() {},
        getURL() { return this.mainFrame.url; },
      });
    }
    setAppDetails() {}
    async loadURL() {}
    async loadFile() {}
    isDestroyed() { return !!this.bitti; }
    isMinimized() { return !!this.kucuk; }
    isFocused() { return !!this.onde; }
    isVisible() { return !this.gizli; }
    show() { this.gizli = false; }
    restore() { this.kucuk = false; }
    hide() { this.gizli = true; this.onde = false; }
    focus() { this.onde = true; }
    moveTop() { this.uste = true; }
    destroy() { this.bitti = true; this.emit('closed'); }
  }

  const app = Object.assign(new EventEmitter(), {
    getPath: () => __dirname,
    setPath() {},
    setName() {},
    setAppUserModelId() {},
    requestSingleInstanceLock: () => true,
    whenReady: async () => {},
    isReady: () => true,
    exit() {},
  });

  const electron = {
    app,
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    BrowserWindow: Pencere,
    ipcMain,
    screen: new EventEmitter(),
    powerMonitor: new EventEmitter(),
    Menu: { setApplicationMenu() {}, buildFromTemplate() {} },
    Tray: class extends EventEmitter { destroy() {} setToolTip() {} setContextMenu() {} },
    session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
  };

  const sahte = {
    electron,
    './kimlik.js': { ...require('./kimlik.js'), pidKaydet() {}, async electronKisayolunuOnle() {} },
    './uyandirma.js': {
      ilkWindowsTercihiniKur: () => ({ arka, mikrofon: true }),
      tercihYaz() {},
    },
    './kure.js': {
      kureKur: () => ({
        guncelle() {},
        uyandir() {
          if (kureMod === 'hic') return false;
          uyandirmaSayisi++;
          return true;
        },
        kart() {},
        durum() {},
        seviye() {},
        ayarla: (v) => (v === null ? kureMod : (kureMod = v)),
        hazir() {},
        yazi() {},
        ozelKart() {},
        etkinMi: () => false,
        gizliMi: () => false,
        goster: () => true,
      }),
    },
    './sunucu.js': {
      HEDEF_KOKEN: 'http://127.0.0.1:49591',
      sunucuYoneticisiOlustur: () => ({
        baslat: async () => ({ ok: true, ortak: true }),
        kapat: async () => ({}),
        hazirMi: async () => true,
      }),
    },
    './on-plan.js': { tamEkranMi: () => tam },
  };

  runInNewContext(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), {
    require: id => sahte[id] || require(id),
    __dirname,
    URL,
    setImmediate,
    setTimeout,
    clearTimeout,
    process: { argv: [], platform: 'win32', on() {} },
  });
  await bekle();
  const win = pencereler[0];
  return {
    win,
    ipcMain,
    uyandirmaSayisi: () => uyandirmaSayisi,
    uyandir() {
      ipcMain.emit('orkestra:wake-show', { sender: win.webContents, senderFrame: win.webContents.mainFrame });
    },
  };
}

test('HATA-1: Hey Nova tam ekran oyun yokken de ana pencereyi açmaz, yalnız topu uyandırır', async () => {
  const m = await mainOrtam({ tam: false, arka: true });
  m.win.emit('close', { preventDefault() {} });
  assert.equal(m.win.isVisible(), false);

  m.uyandir();
  assert.equal(m.uyandirmaSayisi(), 1);
  assert.equal(m.win.isVisible(), false, 'Ana pencere gizliyken Hey Nova onu öne getirmemeli');
  assert.equal(m.win.isFocused(), false);
});

test('HATA-2: Ana pencere arka planda kısılma yapmaz (backgroundThrottling: false)', async () => {
  const m = await mainOrtam();
  assert.equal(m.win.secenek.webPreferences.backgroundThrottling, false);
});

test('HATA-3: Eski calisirken ayarı yeni varsayılana geçer, pencere kapanınca top görünür; açık seçim ezilmez', t => {
  const eski = kureOrtam(t, JSON.stringify({ mod: 'calisirken', yerler: { 1: { x: 0.9, y: 0.6 } }, ekranId: 1 }));
  assert.equal(eski.k.ayarla(null), 'her');
  eski.panelDurum({ onde: false, gorunur: false });
  eski.k.guncelle();
  assert.ok(eski.win, 'Pencere kapanınca top oluşturulmalı');
  eski.gonder('hazir');
  assert.equal(eski.win.isVisible(), true);

  // Operatör açıkça 'calisirken' seçtiyse korunur
  const acikSecim = kureOrtam(t, JSON.stringify({ mod: 'calisirken', modSecildi: true }), { sahteSaat: false });
  assert.equal(acikSecim.k.ayarla(null), 'calisirken');
  acikSecim.panelDurum({ onde: false, gorunur: false });
  acikSecim.k.guncelle();
  assert.equal(acikSecim.win, undefined);

  // Eski 'hic' ayarı asla ezilmez
  const hic = kureOrtam(t, JSON.stringify({ mod: 'hic' }), { sahteSaat: false });
  assert.equal(hic.k.ayarla(null), 'hic');
});

test('HATA-4: Top × ile kapatıldıysa yeni iş/durum onu inatla geri getirmez, yalnız Hey Nova veya açık gösterme getirir', t => {
  const d = kureOrtam(t);
  d.panelDurum({ onde: false, gorunur: false });
  d.k.guncelle();
  d.gonder('hazir');
  assert.equal(d.win.isVisible(), true);

  d.gonder('gizle');
  assert.equal(d.win.isVisible(), false);
  assert.equal(d.k.gizliMi(), true);

  // Arka planda iş başlasa da inatla geri gelmez
  d.k.durum('calisiyor', true);
  assert.equal(d.win.isVisible(), false, '× sonrası durum(yeni=true) topu geri getirmemeli');

  // Hey Nova ile geri gelir
  assert.equal(d.k.uyandir(), true);
  assert.equal(d.win.isVisible(), true);
  assert.equal(d.k.gizliMi(), false);

  // Tekrar gizle, tepsi "Küreyi göster" (goster) ile geri gelir
  d.gonder('gizle');
  assert.equal(d.win.isVisible(), false);
  assert.equal(d.k.goster(), true);
  assert.equal(d.win.isVisible(), true);
});

test('HATA-5: Ana pencere yokken topa tek tık büyük pencereyi fırlatmaz, arka planda hazırlar', t => {
  const d = kureOrtam(t);
  d.panelDurum({ onde: false, gorunur: false, yok: true });
  d.k.guncelle();
  d.gonder('hazir');
  d.gonder('konus');
  assert.equal(d.acildi, 0, 'Tek tık konuşma büyük pencereyi açmamalı');
  assert.equal(d.hazirlandi, 1, 'Arka planda hazırlamalı');
});

test('Pencere zaten açık ve öndeyse Hey Nova onu kapatmaz ve topu açmaz', async () => {
  const m = await mainOrtam({ tam: false, arka: true });
  m.win.show();
  m.win.focus();
  m.uyandir();
  assert.equal(m.win.isVisible(), true);
  assert.equal(m.win.isFocused(), true);
  assert.equal(m.uyandirmaSayisi(), 0);
});

test('nova:pencere-ac yalnız yetkili panelden ana pencereyi öne getirir', async () => {
  const m = await mainOrtam();
  m.win.emit('close', { preventDefault() {} });
  assert.equal(m.win.isVisible(), false);

  m.ipcMain.emit('nova:pencere-ac', { sender: m.win.webContents, senderFrame: { url: 'https://example.invalid/' } });
  assert.equal(m.win.isVisible(), false);

  m.ipcMain.emit('nova:pencere-ac', { sender: m.win.webContents, senderFrame: m.win.webContents.mainFrame });
  assert.equal(m.win.isVisible(), true);
  assert.equal(m.win.isFocused(), true);
});

test('Kısa konuşma yazısı topun yanında açılır, tıklamayı geçirir ve süre dolunca kapanır', t => {
  const d = kureOrtam(t);
  d.panelDurum({ onde: false, gorunur: false });
  d.k.guncelle();
  d.gonder('hazir');
  assert.equal(d.win.alan.width, 148);

  d.k.yazi({ kim: 'Nova', metin: 'Saat on beş kırk.', sureMs: 2500 });
  assert.ok(d.win.alan.width > 148 && d.win.alan.width <= 148 + 340);
  assert.deepEqual(d.sonCiz.yazi, { kim: 'Nova', metin: 'Saat on beş kırk.' });

  // İmleç yazı balonunun üstündeyken tıklama altta kalır (click-through)
  d.imlec(20, 74);
  t.mock.timers.tick(120);
  d.gonder('isabet', d.sonImlec.sira, false);
  assert.equal(d.win.ignore.at(-1), true);

  // Süre dolunca yazı temizlenir ve pencere 148px topa döner
  t.mock.timers.tick(1200);
  d.gonder('isabet', d.sonImlec.sira, false);
  t.mock.timers.tick(1300);
  assert.equal(d.win.alan.width, 148);
  assert.equal(d.sonCiz.yazi, undefined);
});

test('Özel onay/bağlantı kartı büyük pencereyi açmadan karar alır ve × ile gizli topta da kapsül olarak açılır', t => {
  const d = kureOrtam(t);
  d.panelDurum({ onde: false, gorunur: false });
  d.k.guncelle();
  d.gonder('hazir');

  // Top × ile kapalıyken onay kartı gelirse topu diriltmeden üstte tek başına açılır
  d.gonder('gizle');
  assert.equal(d.win.isVisible(), false);
  d.k.ozelKart({ id: 'onay-1', baslik: 'Dosyayı sil?', ozet: 'temp.txt', onayMetni: 'Sil' });
  assert.equal(d.win.isVisible(), true);
  assert.equal(d.sonCiz.sol, null);
  assert.equal(d.sonCiz.ozelKart.id, 'onay-1');

  d.gonder('kart-onay', 'onay-1');
  assert.deepEqual(d.komutlar.at(-1), ['kart-onay', 'onay-1']);
  assert.equal(d.win.isVisible(), false);

  // Bağlantı kartı yalnız geçerli http/https adresini açar
  d.k.uyandir();
  d.k.ozelKart({ id: 'link-1', baslik: 'Siteyi aç', adres: 'https://example.com/rapor' });
  assert.equal(d.sonCiz.ozelKart.baglanti, true);
  d.gonder('kart-baglanti', 'link-1');
  assert.deepEqual(d.acilanLinkler, ['https://example.com/rapor']);
  assert.deepEqual(d.komutlar.at(-1), ['kart-onay', 'link-1']);
});
