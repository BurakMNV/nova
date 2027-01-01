'use strict';
process.env.NOVA_DIL = 'tr';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { konum, yerlesim, kureKur, BOY, HALE, KUTU } = require('./kure.js');

const sol = { id: 1, workArea: { x: -1920, y: -200, width: 1920, height: 1040 } };
const sag = { id: 2, workArea: { x: 0, y: 0, width: 1024, height: 600 } };

test('eksi koordinat, DPI değişimi, hale payı ve kart açılınca taşmama', () => {
  assert.equal(BOY, 84);
  assert.equal(KUTU, BOY + 2 * HALE);
  const eski = konum(sol.workArea, null, { x: -1000, y: 500 });
  const yeni = konum(sag.workArea, eski.oran);
  assert.ok(Math.abs(yeni.oran.x - eski.oran.x) < .002 && Math.abs(yeni.oran.y - eski.oran.y) < .002);
  for (const a of [sol.workArea, sag.workArea, { x: 0, y: 0, width: 390, height: 844 },
    { x: 48, y: 40, width: 1232, height: 680 }]) {
    for (const x of [-1, .25, .5, .8, 2]) {
      const yer = konum(a, { x, y: x });
      const dTek = yerlesim(a, yer, true, false);
      assert.equal(dTek.cerceve.width, KUTU);
      assert.equal(dTek.cerceve.height, KUTU);
      assert.ok(dTek.cerceve.x >= a.x && dTek.cerceve.x + dTek.cerceve.width <= a.x + a.width);
      assert.ok(dTek.cerceve.y >= a.y && dTek.cerceve.y + dTek.cerceve.height <= a.y + a.height);
      const d = yerlesim(a, yer, true, true);
      assert.ok(d.cerceve.x >= a.x && d.cerceve.x + d.cerceve.width <= a.x + a.width);
      assert.ok(d.cerceve.y >= a.y && d.cerceve.y + d.cerceve.height <= a.y + a.height);
      assert.ok(d.sol >= 0 && d.sol + KUTU <= d.cerceve.width);
    }
  }
});

function deneme(t, ayar = '{bozuk') {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const dizin = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'kure-'));
  fs.writeFileSync(path.join(dizin, 'kure.json'), ayar);
  t.after(() => fs.rmSync(dizin, { recursive: true, force: true }));
  const koken = 'http://127.0.0.1:48921';
  const ipcMain = new EventEmitter();
  const screen = new EventEmitter();
  let ekranlar = [sol, sag], win, onde = false, acildi = 0, son, sonSes, sonUstunde = false, nokta, tam = false;
  let fare = { x: 50, y: 50 }, menu, sustu = 0, tus = false;
  screen.getAllDisplays = () => ekranlar;
  screen.getDisplayNearestPoint = () => ekranlar[0];
  screen.getCursorScreenPoint = () => fare;
  class Cam extends EventEmitter {
    constructor(ayar) {
      super();
      assert.ok(ayar.webPreferences.sandbox && ayar.webPreferences.contextIsolation && !ayar.focusable);
      win = this;
      this.ignore = [];
      this.boyutlar = [];
      this.shapeCagrildi = false;
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: koken + '/kure' }, setWindowOpenHandler() {},
        send: (ad, veri) => {
          if (ad === 'nova:kure-ciz') son = veri;
          if (ad === 'nova:kure-ses') sonSes = veri;
          if (ad === 'nova:kure-ustunde') sonUstunde = veri;
          if (ad === 'nova:kure-imlec') nokta = veri;
        },
      });
    }
    isDestroyed() { return !!this.bitti; }
    destroy() { this.bitti = true; this.emit('closed'); }
    setContentProtection(ac) { assert.equal(ac, true); }
    setAlwaysOnTop() {}
    setBounds(alan) { this.alan = alan; this.boyutlar.push({ ...alan }); }
    setShape() { this.shapeCagrildi = true; }
    setIgnoreMouseEvents(yoksay, secenek) { this.ignore.push({ yoksay, forward: Boolean(secenek?.forward) }); }
    async loadURL() {}
    showInactive() { this.acik = true; }
    isVisible() { return !!this.acik; }
    hide() { this.acik = false; }
  }
  let panelAdresi = 'about:blank';
  const paneleGiden = [];
  const k = kureKur({ BrowserWindow: Cam, screen, ipcMain, koken, dizin, panel: () => ({
    webContents: { getURL: () => panelAdresi, send: (_kanal, ad) => paneleGiden.push(ad) },
    isFocused: () => onde, isDestroyed: () => false, isVisible: () => true, isMinimized: () => false }),
    Menu: { buildFromTemplate(liste) { menu = liste; return { popup() {} }; } },
    sustur: () => sustu++, basili: () => tus, ac: () => acildi++, tamEkran: () => tam });
  const gonder = (ad, frame = win.webContents.mainFrame, ...ek) => ipcMain.emit('nova:kure', { sender: win.webContents, senderFrame: frame }, ad, ...ek);
  return {
    k, dizin, koken, ipcMain, screen, gonder, paneleGiden, panelAc() { panelAdresi = koken + '/'; }, get win() { return win; }, get son() { return son; },
    get ustunde() { return sonUstunde; },
    basili(v) { tus = v; },
    imlec(x, y) { fare = { x: win.alan.x + x, y: win.alan.y + y }; },
    get sustu() { return sustu; }, sustur() { menu.find(m => m.label === 'Sustur').click(); },
    get acildi() { return acildi; }, get sonSes() { return sonSes; },
    odak(v) { onde = v; }, tam(v) { tam = v; }, cikar() { ekranlar = [sag]; screen.emit('display-removed'); },
    tasi(x, y) { this.imlec(x, y); t.mock.timers.tick(32); return nokta; },
    yanit(n) { assert.ok(n); gonder('isabet', undefined, n.sira, true); },
  };
}

test('küre × ile gizlenince paneldeki canlı dinleme de kapanır', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', false);
  d.gonder('hazir');
  d.panelAc();
  d.gonder('gizle');
  assert.equal(d.win.isVisible(), false);
  assert.deepEqual(d.paneleGiden, ['gizlendi']);
});

test('küre setShape kullanmaz, hale tıklamayı altta bırakır, ses seviyesini iletir ve yalnız kendi sayfasından yönetilir', t => {
  const d = deneme(t);
  const { k, gonder, koken, dizin } = d;
  assert.equal(k.ayarla(null), 'her');
  k.ayarla('calisirken');
  assert.equal(k.ayarla(null), 'calisirken');
  k.guncelle();
  assert.equal(d.win, undefined);
  k.durum('dinliyor', true);
  const { win } = d;
  assert.equal(win.shapeCagrildi, false);
  assert.deepEqual(win.ignore.at(-1), { yoksay: true, forward: false });
  gonder('hazir');
  assert.ok(win.isVisible() && win.alan.x < 0);

  // Etkileşim aç/kapat tıklamayı dinamik olarak geçirir.
  d.yanit(d.tasi(74, 74));
  assert.deepEqual(win.ignore.at(-1), { yoksay: false, forward: false });
  d.tasi(400, 400);
  assert.deepEqual(win.ignore.at(-1), { yoksay: true, forward: false });

  // Ses seviyesi 0..1 aralığında iletilir.
  k.seviye(0.62);
  assert.equal(d.sonSes, 0.62);
  k.seviye(4);
  assert.equal(d.sonSes, 1);

  d.cikar();
  assert.ok(win.alan.x >= 0);

  gonder('ac', { url: koken + '/kure' });
  win.webContents.mainFrame.url = koken + '/';
  gonder('ac');
  assert.equal(d.acildi, 0);
  win.webContents.mainFrame.url = koken + '/kure';
  gonder('ac');
  assert.equal(d.acildi, 1);

  gonder('gizle');
  k.durum('konusuyor', false);
  assert.ok(!win.isVisible());
  assert.deepEqual(win.ignore.at(-1), { yoksay: true, forward: false });

  // × sonrası yeni durum onu inatla geri getirmez; Hey Nova (uyandir) getirir.
  k.durum('dinliyor', true);
  assert.ok(!win.isVisible());
  k.uyandir();
  assert.ok(win.isVisible());
  k.kart(true);
  gonder('gizle');
  assert.ok(win.isVisible() && d.son.kart && d.son.sol === null);
  // Küre gizliyken yalnız kart açıkken de etkileşim açılabilir.
  d.yanit(d.tasi(74, 44));
  assert.deepEqual(win.ignore.at(-1), { yoksay: false, forward: false });
  k.kart(false);

  k.ayarla('her');
  k.durum('uyku', false);
  assert.ok(win.isVisible());
  d.odak(true);
  k.guncelle();
  assert.ok(!win.isVisible());
  d.odak(false);
  k.ayarla('hic');
  k.durum('calisiyor', true);
  assert.ok(!win.isVisible());
  assert.equal(JSON.parse(fs.readFileSync(path.join(dizin, 'kure.json'))).mod, 'hic');
  assert.equal(win.shapeCagrildi, false);
});

for (const hal of ['hızlı geçiş', 'sürükleme iptali', 'donma', 'kartı genişlet', 'ekran çıkar', 'tam ekran', 'kart donması', 'kart kapandı']) {
  test('fare emniyeti / ' + hal, t => {
    const d = deneme(t);
    const { k, gonder } = d;
    k.durum('dinliyor', true);
    gonder('hazir');
    const { win } = d;
    if (hal === 'kart donması' || hal === 'kart kapandı') k.kart(true);
    const ilk = d.tasi(74, 74);
    d.yanit(ilk);
    assert.equal(win.ignore.at(-1).yoksay, false);
    if (hal === 'hızlı geçiş') { d.tasi(5, 5); d.yanit(ilk); }
    if (hal === 'sürükleme iptali') { gonder('tut'); gonder('vazgec'); }
    if (hal === 'donma' || hal === 'kart donması') { gonder('tut'); t.mock.timers.tick(400); }
    if (hal === 'kartı genişlet') k.kart(true);
    if (hal === 'kart kapandı') gonder('bitti');
    if (hal === 'ekran çıkar') { gonder('tut'); d.cikar(); }
    if (hal === 'tam ekran') { d.tam(true); t.mock.timers.tick(700); assert.ok(!win.isVisible()); }
    assert.equal(win.ignore.at(-1).yoksay, true);
    assert.equal(win.ignore.at(-1).forward, false);
    if (hal === 'kart donması') {
      t.mock.timers.tick(3500);
      t.mock.timers.tick(500);
      assert.notEqual(d.win, win);
      gonder('hazir');
      assert.ok(d.win.isVisible() && d.son.kart);
    }
  });
}

test('kart penceresi beklenmeden kapanınca tekrar oluşturulur', t => {
  const d = deneme(t);
  d.k.kart(true);
  d.gonder('hazir');
  const eski = d.win;
  eski.destroy();
  t.mock.timers.tick(1500);
  assert.notEqual(d.win, eski);
  d.gonder('hazir');
  assert.ok(d.win.isVisible() && d.son.kart);
});

test('sayfa çalışsa da fare bırakma olayı kaybolursa tutuş biter', t => {
  const d = deneme(t);
  d.k.durum('calisiyor', true);
  d.gonder('hazir');
  d.yanit(d.tasi(74, 74));
  d.gonder('tut');
  for (let i = 0; i < 12; i++) {
    const p = d.tasi(3, 3);
    d.gonder('isabet', undefined, p.sira, false);
  }
  assert.equal(d.win.ignore.at(-1).yoksay, true);
});

test('eski tam ekrandaki Hey Nova izni yeni oyuna taşınmaz', t => {
  const d = deneme(t);
  d.tam(true);
  d.k.uyandir();
  d.gonder('hazir');
  d.k.durum('calisiyor', true);
  d.tam(false);
  d.k.guncelle();
  d.tam(true);
  d.k.guncelle();
  assert.ok(!d.win.isVisible());
});

test('panel sayfası hazır değilken de Sustur uygulanır', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', true);
  d.gonder('hazir');
  d.gonder('menu');
  d.sustur();
  assert.equal(d.sustu, 1);
});

test('IPC yanıtı gelirken imleç haleye geçmişse tıklama açılmaz', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', true);
  d.gonder('hazir');
  const p = d.tasi(74, 74);
  d.imlec(12, 74);
  d.yanit(p);
  assert.equal(d.win.ignore.at(-1).yoksay, true);
});

test('%150 ekranda pencere görev çubuğuna taşmadan tam pikselden başlar', t => {
  const d = deneme(t);
  const ekran = { id: 3, scaleFactor: 1.5, bounds: { x: -1280, y: 0 },
    workArea: { x: -1239, y: 41, width: 1239, height: 673 } };
  d.k.durum('calisiyor', true);
  d.gonder('hazir');
  d.screen.getAllDisplays = () => [ekran];
  d.screen.getDisplayNearestPoint = () => ekran;
  d.screen.emit('display-metrics-changed');
  for (const kart of [false, true]) {
    d.k.kart(kart);
    const r = d.win.alan;
    assert.ok(r.x >= -1239 && r.y >= 41 && r.x + r.width <= 0 && r.y + r.height <= 714);
    assert.ok(Number.isInteger((r.x + 1280) * 1.5) && Number.isInteger(r.y * 1.5));
  }
});

test('aynı adresli alt çerçeve veya farklı pencere kartı kapatamaz, fareyi açamaz', t => {
  const d = deneme(t);
  d.k.kart(true);
  d.gonder('hazir');
  const sender = d.win.webContents;
  const p = d.tasi(74, 74);
  for (const event of [
    { sender, senderFrame: { url: sender.mainFrame.url } },
    { sender: {}, senderFrame: sender.mainFrame },
    { sender, senderFrame: null },
  ]) {
    d.ipcMain.emit('nova:kure', event, 'bitti');
    d.ipcMain.emit('nova:kure', event, 'isabet', p.sira, true);
    assert.ok(d.son.kart && d.win.ignore.at(-1).yoksay);
  }
});

test('küre ve × içinde 1px hareket ignore titretmez; yol açık kalır, ayrılınca >=400ms sonra kapanır', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', true);
  d.gonder('hazir');
  d.yanit(d.tasi(74, 74));
  const onceSayi = d.win.ignore.length;
  assert.equal(d.win.ignore.at(-1).yoksay, false);
  assert.equal(d.ustunde, true);

  // Küre içinde küçük hareketler setIgnoreMouseEvents(true) çağırmaz
  for (const [x, y] of [[75, 74], [78, 72], [82, 66]]) {
    d.tasi(x, y);
  }
  assert.equal(d.win.ignore.length, onceSayi);

  // Küreden × düğmesine kavisli yol boyunca açık kalır ve × üstünde tıklamayı alır
  for (const [x, y] of [[90, 46], [98, 36], [106, 28], [110, 23], [112, 24]]) {
    d.tasi(x, y);
    assert.equal(d.ustunde, true);
  }
  assert.equal(d.win.ignore.at(-1).yoksay, false);

  // Saydam köşeye ayrılınca tıklama hemen altta kalır, × >=400ms açık kalır sonra kapanır
  d.tasi(6, 6);
  assert.equal(d.win.ignore.at(-1).yoksay, true);
  assert.equal(d.ustunde, true);
  t.mock.timers.tick(380);
  assert.equal(d.ustunde, true);
  t.mock.timers.tick(100);
  assert.equal(d.ustunde, false);
});

test('200ms üstü gerçek sürüklemede tuş bırakılınca konum kaydedilir ve yeniden gizlenip açılışta boyut tazelenir', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', true);
  d.gonder('hazir');
  d.yanit(d.tasi(74, 74));
  const basX = d.win.alan.x;

  // Gerçek tuş basılıyken sürükleme 300ms sürer, sonra tuş bırakılır (pointerup gelmeden önce bile kaydedilir)
  d.basili(true);
  d.gonder('tut');
  for (let i = 1; i <= 10; i++) {
    const p = d.tasi(74 - 12, 74);
    if (p) d.yanit(p);
  }
  assert.ok(d.win.alan.x < basX - 80);
  const sonX = d.win.alan.x;
  d.basili(false);
  t.mock.timers.tick(32);
  const kayit = JSON.parse(fs.readFileSync(path.join(d.dizin, 'kure.json'), 'utf8'));
  assert.ok(Number.isFinite(kayit.yerler[sol.id].x));
  assert.ok(Math.abs(sol.workArea.x + kayit.yerler[sol.id].x * (sol.workArea.width - KUTU) - sonX) <= 2);

  // Gizlenip tekrar açılınca Electron hide->showInactive pointerdown tazelemesi 1 DIP yapılıp geri döner
  d.gonder('gizle');
  assert.equal(d.win.isVisible(), false);
  const onceBoyut = d.win.boyutlar.length;
  d.k.uyandir();
  assert.equal(d.win.isVisible(), true);
  const yeniBoyutlar = d.win.boyutlar.slice(onceBoyut);
  assert.ok(yeniBoyutlar.some(b => b.width === KUTU + 1));
  assert.equal(yeniBoyutlar.at(-1).width, KUTU);
});

test('tek tık bırakışı (sal) imleç küredeyken tıklamayı kapatmaz', t => {
  const d = deneme(t);
  d.k.durum('dinliyor', true);
  d.gonder('hazir');
  d.yanit(d.tasi(74, 74));
  d.gonder('tut');
  const once = d.win.ignore.length;
  d.gonder('sal');
  assert.equal(d.win.ignore.length, once);
  assert.equal(d.win.ignore.at(-1).yoksay, false);
});
