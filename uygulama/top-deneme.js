'use strict';
// Ayrı geçici profil ve yerel sahte sunucuyla gerçek Electron pencere doğrulaması.
// Canlı Nova'ya (4545, %APPDATA%/Nova, kurulu proje klasörüne) dokunmaz; kısa sürer, yalnız kendi PID'ini kapatır.
const { app, BrowserWindow, Tray } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: bekle } = require('node:timers/promises');

const kok = path.join(__dirname, '..');
const geciciKok = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-top-deneme-'));
const profil = path.join(geciciKok, 'AppData');
fs.mkdirSync(profil, { recursive: true });

app.setName('NovaTopDeneme');
app.setAppUserModelId('Deneme.Nova.Top.' + process.pid);
app.setPath('userData', path.join(profil, 'Nova'));
app.setPath('sessionData', path.join(profil, 'Session'));
app.setPath('crashDumps', path.join(profil, 'Crash'));
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('mute-audio');

const kimlik = require('./kimlik.js');
const oz = kimlik.kimlikBelirle([], { appDataYolu: profil });
kimlik.kimlikBelirle = () => ({ ...oz, ad: 'NovaTopDeneme', appUserModelId: 'Deneme.Nova.Top.' + process.pid });
kimlik.electronKisayolunuOnle = async () => {};
fs.mkdirSync(oz.userDataYolu, { recursive: true });
fs.writeFileSync(path.join(oz.userDataYolu, 'uyandirma-tercihi.json'), JSON.stringify({ arka: true, oturum: false }), 'utf8');
fs.writeFileSync(path.join(oz.userDataYolu, 'ekran-tercihi.json'), JSON.stringify({ mode: '1024x640' }), 'utf8');
// Kullanıcının mevcut %APPDATA%/Nova/kure.json durumunu birebir benzet (eski mod: "calisirken").
fs.writeFileSync(path.join(oz.userDataYolu, 'kure.json'), JSON.stringify({ mod: 'calisirken', yerler: { 1: { x: 1, y: 0.78 } } }), 'utf8');

const onayKararlari = [];
const sunucu = http.createServer(async (req, res) => {
  const hamUrl = (req.url || '').split('?')[0];
  if (hamUrl === '/orchestra') { res.writeHead(302, { location: '/' }); return res.end(); }
  if (hamUrl === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Nova Top Deneme</title></head><body>ok</body></html>');
  }
  if (hamUrl === '/api/durum') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({
      aliceOnaylari: onayKararlari.length ? [] : [{ onayId: 'onay-canli-1', durum: 'bekliyor', ozet: 'Test derlemesini çalıştır', hedef: { proje: 'D:\\demo' } }],
      bekleyenler: [],
    }));
  }
  if (hamUrl === '/api/alice/onay' && req.method === 'POST') {
    let govde = '';
    for await (const parca of req) govde += parca;
    onayKararlari.push(JSON.parse(govde));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: true }));
  }
  const dosya = hamUrl === '/kure' ? 'kure.html' : hamUrl.slice(3);
  if (!/^(?:(?:fonts|kobalt)\/)?[a-z0-9.-]+\.(?:woff2|css|js|html|svg|webp|png)$/.test(dosya)) {
    res.writeHead(404); return res.end();
  }
  const tip = {
    js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8',
    svg: 'image/svg+xml', woff2: 'font/woff2', webp: 'image/webp', png: 'image/png',
  };
  res.setHeader('Content-Type', tip[dosya.split('.').at(-1)]);
  fs.readFile(path.join(kok, 'public', dosya), (err, veri) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.end(dosya === 'kure.html' ? veri.toString('utf8').replaceAll('__ORKESTRA_TOKEN__', 'deneme-token') : veri);
  });
});

async function bekleKosul(ad, denetle, maxMs = 6000) {
  const son = Date.now() + maxMs;
  while (Date.now() < son) {
    if (await denetle()) return;
    await bekle(50);
  }
  throw new Error('Zaman aşımı: ' + ad);
}

async function calistir() {
  await app.whenReady();
  await new Promise(coz => sunucu.listen(0, '127.0.0.1', coz));
  const port = sunucu.address().port;
  assert.notEqual(port, 4545);
  const koken = 'http://127.0.0.1:' + port;

  const servis = require('./sunucu.js');
  servis.HEDEF_KOKEN = koken;
  servis.sunucuYoneticisiOlustur = () => ({
    hazirMi: async () => true,
    baslat: async () => ({ ok: true, ortak: true, koken }),
    kapat: async () => ({}),
    acilTemizleSenkron() {},
  });

  let panel, kureWin;
  app.on('browser-window-created', (_e, win) => {
    win.webContents.on('did-finish-load', () => {
      const u = win.webContents.getURL();
      if (u === koken + '/') panel = win;
      if (u === koken + '/kure') kureWin = win;
    });
  });

  // Hazır-öncesi GPU çağrısı atlanır.
  app.disableDomainBlockingFor3DAPIs = undefined;
  require('./main.js');

  await bekleKosul('Ana pencere yüklenmedi', () => panel && !panel.isDestroyed());
  const panelJs = kod => panel.webContents.executeJavaScript(kod);
  const kureJs = kod => kureWin.webContents.executeJavaScript(kod);

  // 1. Eski "calisirken" ayarı "her" oldu
  const mod = await panelJs('window.novaKure.ayar(null)');
  assert.equal(mod, 'her');

  // 2. Pencere kapanınca (tepsiye alınınca) top kendi yerine gelir
  await panelJs('window.orkestraUyandirma.tepsiyeAl()');
  await bekleKosul('Ana pencere gizlenmedi', () => !panel.isVisible());
  await bekleKosul('Top görünmedi', () => kureWin && !kureWin.isDestroyed() && kureWin.isVisible());
  const kapatSonrasi = { panelGorunur: panel.isVisible(), topGorunur: kureWin.isVisible(), topBoyut: kureWin.getBounds() };
  assert.equal(kapatSonrasi.panelGorunur, false);
  assert.equal(kapatSonrasi.topGorunur, true);
  assert.equal(kapatSonrasi.topBoyut.width, 148);

  // 3. Hey Nova (orkestraUyandirma.goster) ana pencereyi açmaz, yalnız topu uyandırır + kısa yazı + onay kartı
  await panelJs('window.orkestraUyandirma.goster(); window.novaKure.durum("konusuyor", true); window.novaKure.yazi({ kim: "Nova", metin: "Saat on beş kırk." })');
  await bekleKosul('Kısa yazı görünmedi', () => kureJs('!document.getElementById("soz").hidden && document.getElementById("soz-metin").textContent === "Saat on beş kırk."'));
  assert.equal(panel.isVisible(), false, 'Hey Nova gizli pencereyi açmamalı');
  assert.ok(kureWin.getBounds().width > 148);

  // Sunucu onay kartı büyük pencereyi açmadan topun yanında görünür ve Onayla çalışır
  await panelJs('window.novaKure.durum("onay", false)');
  await bekleKosul('Onay kartı görünmedi', () => kureJs('!document.getElementById("onay-karti").hidden && document.getElementById("onay-baslik").textContent === "Test derlemesini çalıştır"'));
  assert.equal(panel.isVisible(), false, 'Onay kartı ana pencereyi açmamalı');
  await kureJs('document.getElementById("onay-evet").click()');
  await bekleKosul('Onay kararı sunucuya gitmedi', () => onayKararlari.length === 1);
  assert.deepEqual(onayKararlari[0], { onayId: 'onay-canli-1', karar: 'evet', kaynak: 'kart' });
  await panelJs('window.novaKure.durum("uyku", false)');

  // 4. × ile kapatınca kendiliğinden geri gelmez, Hey Nova ile gelir
  await kureJs('document.getElementById("gizle").click()');
  await bekleKosul('Top gizlenmedi', () => !kureWin.isVisible());
  await panelJs('window.novaKure.durum("calisiyor", true)');
  await bekle(150);
  assert.equal(kureWin.isVisible(), false, '× sonrası arka plan işi topu geri getirmemeli');
  await panelJs('window.orkestraUyandirma.goster()');
  await bekleKosul('Hey Nova topu geri getirmedi', () => kureWin.isVisible());
  assert.equal(panel.isVisible(), false);

  // 5. Açık istekle pencere açılır, küçültülünce top geri döner
  await panelJs('window.novaKure.pencereAc()');
  await bekleKosul('İstekle pencere açılmadı', () => panel.isVisible());
  panel.minimize();
  await bekleKosul('Küçültünce top dönmedi', () => kureWin.isVisible());
  assert.equal(panel.isMinimized(), true);

  const rapor = {
    ok: true,
    pid: process.pid,
    port,
    mod,
    kapatSonrasi,
    onayKarari: onayKararlari[0],
    kucultunceTop: kureWin.isVisible(),
  };
  console.log(JSON.stringify(rapor));
}

const zamanAsimi = setTimeout(() => {
  console.error('Zaman aşımı');
  try { sunucu.close(); } catch {}
  try { fs.rmSync(geciciKok, { recursive: true, force: true }); } catch {}
  app.exit(2);
}, 20000);

calistir().then(() => {
  clearTimeout(zamanAsimi);
  try { sunucu.close(); } catch {}
  try { fs.rmSync(geciciKok, { recursive: true, force: true }); } catch {}
  app.exit(0);
}, (err) => {
  clearTimeout(zamanAsimi);
  console.error(err);
  try { sunucu.close(); } catch {}
  try { fs.rmSync(geciciKok, { recursive: true, force: true }); } catch {}
  app.exit(1);
});
