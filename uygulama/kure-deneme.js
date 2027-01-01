'use strict';
// Yalnız bu çalışma alanındaki geçici profil ve yerel sabit sayfalar.
const { app, BrowserWindow, ipcMain, Menu, screen, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { setTimeout: bekle } = require('node:timers/promises');
const { kureKur, BOY, HALE, KUTU } = require('./kure.js');
const { tamEkranMi } = require('./on-plan.js');

const MERKEZ = HALE + BOY / 2; // 74
const kok = path.join(__dirname, '..');
const gercek = process.argv.includes('--gercek-fare');
const olcek = [100, 125, 150].find(n => process.argv.includes('--olcek' + n));
const kanit = path.join(kok, '.orkestra', 'kanit-kure', gercek ? 'fare-' + (olcek || 'yerel') :
  olcek ? 'denetim-' + olcek : process.argv.includes('--denetim') ? 'denetim' : '');
fs.mkdirSync(path.join(kanit, 'tmp'), { recursive: true });
const profil = fs.mkdtempSync(path.join(kanit, 'tmp', 'electron-'));

app.setName('NovaKureDeneme');
app.setAppUserModelId('Deneme.Nova.Kure.' + process.pid);
app.setPath('userData', profil);
app.setPath('sessionData', profil);
app.setPath('crashDumps', profil);
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('mute-audio');
if (olcek) app.commandLine.appendSwitch('force-device-scale-factor', String(olcek / 100));

const rapor = { electron: process.versions.electron, pid: process.pid };
const kaydet = () => fs.writeFileSync(path.join(kanit, 'olcum.json'), JSON.stringify(rapor, null, 2));
const etkiler = [];

const sunucu = http.createServer(async (req, res) => {
  if (req.url === '/orchestra') { res.writeHead(302, { location: '/' }); return res.end(); }
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(fs.readFileSync(path.join(kok, 'public/index.html'), 'utf8')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
  }
  if (req.method === 'POST') {
    let veri = '';
    for await (const parca of req) veri += parca;
    const g = JSON.parse(veri);
    if (g.islem !== 'durum') etkiler.push(g);
    return res.end(JSON.stringify({ durum: 'onay_bekliyor', mesaj: 'Örnek adım', onay: { no: 3, amac: 'Takvimi açayım mı?', tekSefer: true } }));
  }
  const hamUrl = (req.url || '').split('?')[0];
  const dosya = hamUrl === '/kure' ? 'kure.html' : hamUrl.slice(3);
  if (!/^(?:(?:fonts|kobalt)\/)?[a-z0-9.-]+\.(?:woff2|css|js|html|svg|webp|png)$/.test(dosya)) {
    res.writeHead(404); return res.end();
  }
  const tip = {
    js: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8',
    html: 'text/html; charset=utf-8',
    svg: 'image/svg+xml',
    woff2: 'font/woff2',
    webp: 'image/webp',
    png: 'image/png',
  };
  res.setHeader('Content-Type', tip[dosya.split('.').at(-1)]);
  fs.createReadStream(path.join(kok, 'public', dosya)).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
});

async function yanYanaOlustur(koken, bostaPngBuffer) {
  const bostaData = 'data:image/png;base64,' + bostaPngBuffer.toString('base64');
  const tuvalWin = new BrowserWindow({
    width: 440, height: 420, show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  try {
    await tuvalWin.loadURL(koken + '/kure');
    const sonuc = await tuvalWin.webContents.executeJavaScript(`(async () => {
      const yukle = src => new Promise((coz, red) => {
        const img = new Image();
        img.onload = () => coz(img);
        img.onerror = red;
        img.src = src;
      });
      const [kaynak, masaustu] = await Promise.all([
        yukle('/s/kobalt/nova-v2.webp'),
        yukle(${JSON.stringify(bostaData)}),
      ]);

      // DPI keskinlik kontrolü: %100, %150, %200 ölçeklerde decode boyutları
      const dpiSonuc = {};
      for (const olcek of [1, 1.5, 2]) {
        const boy = Math.round(84 * olcek);
        const bmp = await createImageBitmap(kaynak, 32, 32, 960, 960, {
          resizeWidth: boy, resizeHeight: boy, resizeQuality: 'high',
        });
        dpiSonuc[Math.round(olcek * 100) + '%'] = { w: bmp.width, h: bmp.height };
        bmp.close();
      }

      // Ana ekrandan 84px'e küçültülmüş gerçek küre
      const refBmp = await createImageBitmap(kaynak, 32, 32, 960, 960, {
        resizeWidth: 84, resizeHeight: 84, resizeQuality: 'high',
      });
      const refC = document.createElement('canvas');
      refC.width = 84; refC.height = 84;
      const rCtx = refC.getContext('2d');
      rCtx.beginPath(); rCtx.arc(42, 42, 42, 0, Math.PI * 2); rCtx.clip();
      rCtx.drawImage(refBmp, 0, 0, 84, 84);
      refBmp.close();

      // Masaüstü küresini 148x148 mantıksal boyuta normalize et
      const deskC = document.createElement('canvas');
      deskC.width = 148; deskC.height = 148;
      const dCtx = deskC.getContext('2d');
      dCtx.imageSmoothingEnabled = true;
      dCtx.imageSmoothingQuality = 'high';
      dCtx.drawImage(masaustu, 0, 0, 148, 148);

      // Pencere dış 2px kenarında kare iz / kırpılmış hale olmadığını doğrula
      const deskData = dCtx.getImageData(0, 0, 148, 148).data;
      let kenarAzamiAlfa = 0;
      for (let y = 0; y < 148; y++) {
        for (let x = 0; x < 148; x++) {
          if (x < 2 || x >= 146 || y < 2 || y >= 146) {
            const a = deskData[(y * 148 + x) * 4 + 3];
            if (a > kenarAzamiAlfa) kenarAzamiAlfa = a;
          }
        }
      }

      // Küre yüzü piksel farkı (koyu zemin üzerinde, r <= 39px iç yüzeyi karşılaştır)
      const cmp = (bg) => {
        const c1 = document.createElement('canvas'); c1.width = 84; c1.height = 84;
        const x1 = c1.getContext('2d'); x1.fillStyle = bg; x1.fillRect(0, 0, 84, 84); x1.drawImage(refC, 0, 0);
        const c2 = document.createElement('canvas'); c2.width = 84; c2.height = 84;
        const x2 = c2.getContext('2d'); x2.fillStyle = bg; x2.fillRect(0, 0, 84, 84); x2.drawImage(deskC, -32, -32);
        const d1 = x1.getImageData(0, 0, 84, 84).data;
        const d2 = x2.getImageData(0, 0, 84, 84).data;
        let toplam = 0, kareToplam = 0, adet = 0, azami = 0;
        for (let y = 0; y < 84; y++) {
          for (let x = 0; x < 84; x++) {
            const r = Math.hypot(x + 0.5 - 42, y + 0.5 - 42);
            if (r > 39) continue;
            const i = (y * 84 + x) * 4;
            for (let k = 0; k < 3; k++) {
              const f = Math.abs(d1[i + k] - d2[i + k]);
              toplam += f;
              kareToplam += f * f;
              if (f > azami) azami = f;
            }
            adet++;
          }
        }
        const kanal = adet * 3;
        return {
          piksel: adet,
          ortFark: Number((toplam / kanal).toFixed(2)),
          rmsFark: Number(Math.sqrt(kareToplam / kanal).toFixed(2)),
          yuzdeFark: Number(((toplam / kanal) / 255 * 100).toFixed(2)),
          azamiFark: azami,
        };
      };

      const farkKoyu = cmp('#080d1a');
      const farkBeyaz = cmp('#ffffff');

      // Yan-yana karşılaştırma görseli (üst: koyu zemin, alt: beyaz zemin)
      const W = 420, H = 400;
      const out = document.createElement('canvas');
      out.width = W; out.height = H;
      const ctx = out.getContext('2d');

      // Üst yarı: koyu zemin
      ctx.fillStyle = '#080d1a';
      ctx.fillRect(0, 0, W, H / 2);
      // Alt yarı: beyaz zemin
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, H / 2, W, H / 2);
      // Orta ince ayraç
      ctx.fillStyle = 'rgba(128,140,160,0.35)';
      ctx.fillRect(0, H / 2 - 1, W, 2);
      ctx.fillRect(W / 2 - 1, 0, 2, H);

      const cizHucre = (col, row, yazi, zeminKoyu, masaustuMu) => {
        const cx = col * (W / 2) + W / 4;
        const cy = row * (H / 2) + 88;
        if (masaustuMu) {
          ctx.drawImage(deskC, Math.round(cx - 74), Math.round(cy - 74));
        } else {
          ctx.drawImage(refC, Math.round(cx - 42), Math.round(cy - 42));
        }
        ctx.fillStyle = zeminKoyu ? '#dbeaff' : '#182235';
        ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(yazi, cx, row * (H / 2) + 182);
      };

      cizHucre(0, 0, 'Ana ekran küresi (84 px)', true, false);
      cizHucre(1, 0, 'Masaüstü küresi (koyu)', true, true);
      cizHucre(0, 1, 'Ana ekran küresi (84 px)', false, false);
      cizHucre(1, 1, 'Masaüstü küresi (beyaz)', false, true);

      return {
        pngBase64: out.toDataURL('image/png').split(',')[1],
        farkKoyu,
        farkBeyaz,
        kenarAzamiAlfa,
        dpiSonuc,
      };
    })()`);
    fs.writeFileSync(path.join(kanit, 'yan-yana.png'), Buffer.from(sonuc.pngBase64, 'base64'));
    return {
      farkKoyu: sonuc.farkKoyu,
      farkBeyaz: sonuc.farkBeyaz,
      kenarAzamiAlfa: sonuc.kenarAzamiAlfa,
      dpiSonuc: sonuc.dpiSonuc,
    };
  } finally {
    if (!tuvalWin.isDestroyed()) tuvalWin.destroy();
  }
}

async function dene() {
  await app.whenReady();
  session.defaultSession.setPermissionRequestHandler((_w, _p, cevap) => cevap(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  await new Promise(coz => sunucu.listen(0, '127.0.0.1', coz));
  rapor.port = sunucu.address().port;
  assert.notEqual(rapor.port, 4545);
  const koken = 'http://127.0.0.1:' + rapor.port;
  if (gercek) {
    await require('./kure-fare.js')({ koken, profil, rapor, olcek });
    return kaydet();
  }
  if (process.argv.includes('--ses')) return require('./ses-deneme.js')({ koken, profil, kanit });

  const koffi = require('koffi');
  const user = koffi.load('user32.dll');
  const nokta = koffi.struct({ x: 'int32_t', y: 'int32_t' });
  const altinda = user.func('WindowFromPoint', 'uintptr_t', [nokta]);
  const kokPencere = user.func('uintptr_t GetAncestor(uintptr_t, uint32_t)');
  const onde = user.func('uintptr_t GetForegroundWindow()');
  const imlecOku = user.func('int GetCursorPos(void *)');
  const imlecKoy = user.func('int SetCursorPos(int, int)');
  const fareTasi = user.func('void mouse_event(uint32_t, uint32_t, uint32_t, uint32_t, uintptr_t)');
  const ekranOlc = user.func('int GetSystemMetrics(int)');

  const eskiImlec = new Int32Array(2);
  imlecOku(eskiImlec);
  const sw = ekranOlc(0), sh = ekranOlc(1);
  const gercekFareTasi = async (dipX, dipY) => {
    const sp = screen.dipToScreenPoint({ x: dipX, y: dipY });
    const nx = Math.round(sp.x * 65535 / Math.max(1, sw - 1));
    const ny = Math.round(sp.y * 65535 / Math.max(1, sh - 1));
    fareTasi(0x8001, nx, ny, 0, 0);
    await bekle(160);
  };

  try {
    const alan = screen.getPrimaryDisplay().workArea;
    const yaz = new BrowserWindow({ width: 420, height: 210, show: false, title: 'Küre denemesi' });
    await yaz.loadURL('data:text/html,<input autofocus placeholder="Odak denemesi">');
    yaz.show();
    yaz.focus();
    await bekle(350);
    const ilk = String(onde());
    const yazId = yaz.getNativeWindowHandle().readUInt32LE();
    rapor.yaziPenceresi = yazId;
    const kontrol = () => {
      assert.equal(String(onde()), ilk);
      assert.ok(yaz.isFocused());
    };
    kontrol();
    rapor.ilkOdak = ilk;

    let fare, okuma = 0, iletim = 0;
    const yoksay = BrowserWindow.prototype.setIgnoreMouseEvents;
    BrowserWindow.prototype.setIgnoreMouseEvents = function(acik, secenek) {
      if (secenek?.forward) iletim++;
      return yoksay.apply(this, arguments);
    };
    let acildi = 0;
    const komutlar = [];
    const panel = {
      isDestroyed: () => false, isFocused: () => false,
      webContents: { getURL: () => koken + '/', send: (_kanal, ad) => komutlar.push(ad) },
    };
    const k = kureKur({
      BrowserWindow, ipcMain, Menu, koken, dizin: profil, panel: () => panel, ac: () => acildi++,
      tamEkran: () => tamEkranMi(yazId),
      screen: {
        getAllDisplays: () => screen.getAllDisplays(), getCursorScreenPoint: () => {
          okuma++;
          return fare ?? screen.getCursorScreenPoint();
        },
        getDisplayNearestPoint: p => screen.getDisplayNearestPoint(p), on: (...a) => screen.on(...a),
      },
    });
    assert.equal(tamEkranMi(yazId), false);
    k.durum('dinliyor', true);
    const win = BrowserWindow.getAllWindows().find(w => w !== yaz);
    assert.ok(win);
    win.webContents.on('console-message', bilgi => { if (bilgi.level === 'error') console.error(bilgi.message); });
    const js = kod => win.webContents.executeJavaScript(kod);
    for (let i = 0; i < 60 && !win.isVisible(); i++) await bekle(100);
    assert.ok(win.isVisible());
    kontrol();

    const cek = async ad => {
      await bekle(320);
      const sayfa = await win.webContents.capturePage();
      assert.ok(!sayfa.isEmpty());
      const buf = sayfa.toPNG();
      fs.writeFileSync(path.join(kanit, ad + '.png'), buf);
      return buf;
    };

    rapor.ilk = win.getBounds();
    rapor.olcek = await js('devicePixelRatio');
    if (olcek) assert.equal(rapor.olcek, olcek / 100);
    assert.equal(rapor.ilk.width, KUTU);
    assert.equal(rapor.ilk.height, KUTU);
    await cek('dinliyor');

    // Her durumun görüntüsü + ses seviyesi denemesi
    k.durum('dusunuyor', false);
    await cek('dusunuyor');
    k.durum('konusuyor', false);
    k.seviye(0.8);
    await bekle(120);
    rapor.sesSeviyesi = await js('getComputedStyle(document.querySelector("#kure")).getPropertyValue("--ses").trim()');
    assert.equal(rapor.sesSeviyesi, '0.8');
    await cek('konusuyor');
    k.durum('calisiyor', false);
    await cek('calisiyor');
    k.durum('onay', false);
    await cek('onay-kure');
    k.durum('kapali', false);
    k.ayarla('her');
    await cek('kapali');
    k.ayarla('calisirken');
    k.durum('dinliyor', true);

    // Gerçek fare ile saydam köşe, yumuşak hale ve küre merkezi tıklama geçirgenliği testi
    const wc = win.webContents;
    const tutamac = String(win.getNativeWindowHandle().readUInt32LE());
    const pencere = (x, y) => String(kokPencere(altinda(screen.dipToScreenPoint({ x: rapor.ilk.x + x, y: rapor.ilk.y + y })), 2));

    await gercekFareTasi(rapor.ilk.x + 4, rapor.ilk.y + 4);
    rapor.saydamKose = pencere(4, 4) !== tutamac;
    await gercekFareTasi(rapor.ilk.x + 12, rapor.ilk.y + MERKEZ);
    rapor.saydamHale = pencere(12, MERKEZ) !== tutamac;
    await gercekFareTasi(rapor.ilk.x + MERKEZ, rapor.ilk.y + MERKEZ);
    rapor.merkez = pencere(MERKEZ, MERKEZ) === tutamac;
    await cek('dugmeler');
    const don = js('void (function(){const son = performance.now()+750; while(performance.now()<son){}})()');
    await bekle(450);
    rapor.donuncaGeciriyor = pencere(MERKEZ, MERKEZ) !== tutamac;
    await don;
    await bekle(240);
    assert.ok(rapor.donuncaGeciriyor && pencere(MERKEZ, MERKEZ) === tutamac);

    // ↗ ve × düğmeleri kürenin yüzünü kapatmıyor ve dokunma alanı >= 44x44
    rapor.dugmeYerlesim = await js(`(() => {
      const s = document.querySelector('#ses').getBoundingClientRect();
      const ac = document.querySelector('#ac').getBoundingClientRect();
      const acIc = document.querySelector('#ac .dugme-ic').getBoundingClientRect();
      const gz = document.querySelector('#gizle').getBoundingClientRect();
      const gzIc = document.querySelector('#gizle .dugme-ic').getBoundingClientRect();
      const scx = s.left + s.width / 2, scy = s.top + s.height / 2, sr = s.width / 2;
      const dist = r => Math.hypot((r.left + r.width / 2) - scx, (r.top + r.height / 2) - scy) - sr - r.width / 2;
      return {
        kureCap: Math.round(s.width),
        acDokunma: [Math.round(ac.width), Math.round(ac.height)],
        gizleDokunma: [Math.round(gz.width), Math.round(gz.height)],
        acBosluk: Number(dist(acIc).toFixed(2)),
        gizleBosluk: Number(dist(gzIc).toFixed(2)),
      };
    })()`);
    assert.equal(rapor.dugmeYerlesim.kureCap, 84);
    assert.ok(rapor.dugmeYerlesim.acDokunma[0] >= 44 && rapor.dugmeYerlesim.acDokunma[1] >= 44);
    assert.ok(rapor.dugmeYerlesim.gizleDokunma[0] >= 44 && rapor.dugmeYerlesim.gizleDokunma[1] >= 44);
    assert.ok(rapor.dugmeYerlesim.acBosluk > 0 && rapor.dugmeYerlesim.gizleBosluk > 0);

    await gercekFareTasi(rapor.ilk.x + 12, rapor.ilk.y + MERKEZ);
    rapor.saydamDonus = pencere(12, MERKEZ) !== tutamac;
    rapor.saydam = rapor.saydamKose && rapor.saydamHale && rapor.saydamDonus;
    assert.ok(rapor.merkez && rapor.saydam);
    // İmleci küre dışına çıkar
    imlecKoy(eskiImlec[0], eskiImlec[1]);
    await bekle(100);

    // Sürükleme, kenara yapışma, tek tık, çift tık, kapatma düğmesi
    const fareOlayi = async (type, x, y, basili = false) => {
      wc.sendInputEvent({ type, x, y, globalX: fare.x, globalY: fare.y, clickCount: 1, button: 'left', modifiers: basili ? ['leftButtonDown'] : [] });
      await bekle(70);
    };
    const tik = async (x, y) => {
      await fareOlayi('mouseDown', x, y);
      await fareOlayi('mouseUp', x, y);
    };

    fare = { x: rapor.ilk.x + MERKEZ, y: rapor.ilk.y + MERKEZ };
    await fareOlayi('mouseMove', MERKEZ, MERKEZ);
    await fareOlayi('mouseDown', MERKEZ, MERKEZ);
    fare = { x: alan.x + 20 + MERKEZ, y: alan.y + 204 + MERKEZ };
    await fareOlayi('mouseMove', 40, 40, true);
    rapor.surukleme = win.getBounds();
    await fareOlayi('mouseUp', MERKEZ, MERKEZ);
    await bekle(450);
    rapor.kenar = win.getBounds();
    assert.equal(rapor.surukleme.x, alan.x + 20);
    assert.equal(rapor.kenar.x, alan.x);
    assert.equal(komutlar.length, 0);
    kontrol();

    await tik(MERKEZ, MERKEZ);
    await bekle(360);
    assert.deepEqual(komutlar, ['konus']);
    await tik(MERKEZ, MERKEZ);
    await tik(MERKEZ, MERKEZ);
    assert.equal(acildi, 1);
    assert.equal(komutlar.length, 1);

    // Kapatma (×) düğmesi (110, 23)
    fare = { x: rapor.kenar.x + MERKEZ, y: rapor.kenar.y + MERKEZ };
    await fareOlayi('mouseMove', MERKEZ, MERKEZ);
    fare = { x: rapor.kenar.x + 110, y: rapor.kenar.y + 23 };
    await fareOlayi('mouseMove', 110, 23);
    await tik(110, 23);
    k.durum('dusunuyor', false);
    rapor.kapatildi = !win.isVisible();
    assert.ok(rapor.kapatildi);
    k.durum('calisiyor', true);
    assert.ok(!win.isVisible());
    k.uyandir();
    assert.ok(win.isVisible());
    kontrol();

    // Kart açılışı (onay + Durdur)
    await fareOlayi('mouseMove', 4, 4);
    k.kart(true);
    await cek('onay');
    assert.ok(await js('!!document.querySelector(".onayla:not([hidden])")'));
    panel.isDestroyed = () => true;
    await js('document.getElementById("gizle").click()');
    await bekle(250);
    assert.ok(win.isVisible() && await js('document.getElementById("kure").hidden'));
    fare = undefined;
    for (const sinif of ['onayla', 'durdur']) {
      const [x, y] = await js(`(() => { const r = document.querySelector('.${sinif}').getBoundingClientRect();
        return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
      const r = win.getBounds();
      await gercekFareTasi(r.x + x, r.y + y);
      assert.equal(String(kokPencere(altinda(screen.dipToScreenPoint({ x: r.x + x, y: r.y + y })), 2)), tutamac);
    }
    await js('document.querySelector(".onayla").click()');
    await bekle(150);
    await js('document.querySelector(".durdur").click()');
    await bekle(150);
    assert.equal(etkiler[0]?.kabul, true);
    assert.equal(etkiler[1]?.islem, 'dur');
    rapor.kart = 'Onayla ve Durdur geçti';
    k.durum('calisiyor', true);
    kontrol();
    rapor.sonOdak = String(onde());

    // Tam ekran algılama ve sesle geri gelme
    yaz.setFullScreen(true);
    await bekle(1400);
    rapor.tamEkran = { algilandi: tamEkranMi(yazId), gizli: !win.isVisible() };
    const sayi = okuma;
    await gercekFareTasi(alan.x + 50, alan.y + 50);
    await gercekFareTasi(alan.x + 350, alan.y + 300);
    await bekle(700);
    rapor.fare = { forward: iletim, gizliOkuma: okuma - sayi };
    assert.deepEqual(rapor.fare, { forward: 0, gizliOkuma: 0 });
    k.uyandir();
    await bekle(200);
    rapor.tamEkran.sesle = win.isVisible() && yaz.isFocused();
    yaz.setFullScreen(false);
    assert.ok(Object.values(rapor.tamEkran).every(Boolean));
    await bekle(900);

    // Kenarlıksız oyun pencereyi monitörün tamamına yayar, Electron tam ekran bayrağı yoktur.
    const oyun = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, thickFrame: false, show: false });
    await oyun.loadURL('data:text/html,oyun');
    oyun.show();
    const oyunId = oyun.getNativeWindowHandle().readUInt32LE();
    // Zorlanmış DPR'de Electron kenarlıksız pencereyi ikinci kez ölçekleyebilir.
    // Testin kendi HWND'sini fiziksel monitöre oturt ve kurulumunu ayrıca doğrula.
    const yerlestir = user.func('int SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32_t)');
    assert.ok(yerlestir(oyunId, 0, 0, 0, sw, sh, 0x14));
    await bekle(400);
    const r = new Int32Array(4);
    user.func('int GetClientRect(uintptr_t, void *)')(oyunId, r);
    user.func('int ClientToScreen(uintptr_t, void *)')(oyunId, r);
    rapor.oyun = { ekran: [sw, sh], istemci: Array.from(r), cerceve: oyun.getBounds() };
    assert.deepEqual(rapor.oyun.istemci, [0, 0, sw, sh]);
    rapor.kenarliksiz = tamEkranMi(oyunId);
    oyun.destroy();
    assert.ok(rapor.kenarliksiz);

    // Boşta görünüm + yan-yana karşılaştırma + piksel farkı
    k.ayarla('her');
    k.durum('uyku', false);
    const bostaBuf = await cek('bosta');
    rapor.hareket = await js('document.getAnimations().length');
    assert.equal(rapor.hareket, 0);

    rapor.gorsel = await yanYanaOlustur(koken, bostaBuf);
    assert.equal(rapor.gorsel.kenarAzamiAlfa, 0, 'Hale pencere kenarında kesilmemeli');
    assert.ok(rapor.gorsel.farkKoyu.ortFark < 8, 'Küre yüzü ana ekran küresinden sapmamalı');
    kaydet();

    if (process.argv.includes('--kisa')) return;
    const pid = wc.getOSProcessId();
    const ornek = () => app.getAppMetrics().filter(m => [pid, process.pid].includes(m.pid))
      .map(m => ({ pid: m.pid, cpu: m.cpu, kb: m.memory.workingSetSize }));
    await bekle(1200);
    rapor.once = ornek();
    const bas = performance.now();
    await bekle(30000);
    rapor.sonra = ornek();
    rapor.sureMs = performance.now() - bas;
    assert.ok(win.isVisible());
    kaydet();
  } finally {
    imlecKoy(eskiImlec[0], eskiImlec[1]);
  }
}

setTimeout(() => app.exit(2), 95000);
dene().then(() => { console.log(rapor); app.exit(0); }, hata => {
  rapor.hata = hata.stack;
  if (!process.argv.includes('--ses')) kaydet();
  console.error(hata);
  app.exit(1);
});
