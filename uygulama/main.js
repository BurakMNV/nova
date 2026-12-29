'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { pencereyiTepsiyeGonder } = require('./tepsi.js');
const { app, BrowserWindow, dialog, Menu, Notification, Tray, session, shell, screen, ipcMain } = require('electron');
const {
  ilkWindowsTercihiniKur,
  tercihOku,
  komutDogrula,
  loginOgeleriOlustur,
  uyandirmaAyariniUygulaYordami,
} = require('./uyandirma.js');
const {
  HEDEF_KOKEN,
  sunucuHazirMi,
  sunucuYoneticisiOlustur,
} = require('./sunucu.js');
const {
  EKRAN_BOYUTLARI, ekranTercihiniOku, ekranTercihiniYaz, ekranTercihiniDegistir,
} = require('./ekran-tercihi.js');
const {
  kimlikBelirle,
  tepsiSablonu,
  tepsiIpucu,
  pidKaydet,
  pidTemizle,
  kardesSurecCanliMi,
  electronKisayolunuKaldir,
  gorevCubuguBilgisi,
} = require('./kimlik.js');
const { t } = require('./dil.js');
const { kapsulOlustur } = require('./kapsul.js');
const { sdkHazirla } = require('./sdk.js');
const { guncellemeBul, kurulumuIndir, kurulumuDogrula, kurulumuBaslat, guncellemeKarari } = require('./guncelleme.js');

const PANEL_URL = `${HEDEF_KOKEN}/`;
const YOKLAMA_ARALIK_MS = 500;
const ACILIS_GORUNUR_MS = 1150;
const YOKLAMA_SURE_MS = 60_000;
const DUMAN_ZAMAN_ASIMI_MS = 20_000;
const GUNCELLEME_ARALIK_MS = 6 * 60 * 60_000;

const IZINLI_IZINLER = new Set(['media', 'clipboard-sanitized-write', 'notifications']);
const YUKLENIYOR_YOL = path.join(__dirname, 'yukleniyor.html');
const YUKLENIYOR_URL = pathToFileURL(YUKLENIYOR_YOL).href;
const IKON_YOL = path.join(__dirname, '..', 'assets', 'nova.ico');
const NOVA_IKON_YOL = IKON_YOL;
const kimlik = kimlikBelirle(process.argv, {
  appDataYolu: process.env.NOVA_APPDATA || app.getPath('appData'), // deneme kurulumu ayrı profil kullanır
  varsayilanUserData: app.getPath('userData'),
});
app.setName(kimlik.ad);
if (kimlik.userDataYolu) {
  app.setPath('userData', kimlik.userDataYolu);
}
if (process.platform === 'win32') {
  app.setAppUserModelId(kimlik.appUserModelId);
}
const KOK = path.resolve(__dirname, '..');
// Kurulu uygulamada veri, güncellemede silinen program klasöründe değil profil klasöründe durur.
if (app.isPackaged) {
  process.env.NOVA_VERI = path.join(app.getPath('userData'), 'veri');
  fs.mkdirSync(process.env.NOVA_VERI, { recursive: true });
}
const panelAdresi = () => PANEL_URL;
const pencereIkonu = () => NOVA_IKON_YOL;
const DUMAN_MODU = process.argv.includes('--duman');
const BEKLE_MODU = process.argv.includes('--uyandirma-bekle');
const kardesAcikMi = () => kardesSurecCanliMi(kimlik.kardesPidDosyasi, {
  beklenenOrchestra: !kimlik.orchestra,
});
let uyandirmaDosyasi, tepsi, tepside = false;
let uyandirmaTercihi = { arka: false, oturum: false };
let uyandirmaDurumu = 'off';
const tepsiMetni = {
  off: t('Dinleme kapalı · Açmak için çift tıkla', 'Listening off · Double-click to open'),
  listening: t(`Hey ${kimlik.ad} bekleniyor`, `Waiting for Hey ${kimlik.ad}`),
  retrying: t('Mikrofon bekleniyor · yeniden denenecek', 'Waiting for the microphone · will retry'),
  'capture-unavailable': t('Mikrofon açılamadı', 'Could not open the microphone'),
};
function tepsiGuncelle() {
  if (!tepsi) return;
  try {
    tepsi.setToolTip(tepsiIpucu({ orchestra: kimlik.orchestra, uyandirmaDurumu, tepsiMetni }));
    tepsi.setContextMenu(Menu.buildFromTemplate(tepsiSablonu({
      orchestra: kimlik.orchestra,
      uyandirmaAcik: uyandirmaTercihi.arka && uyandirmaDurumu !== 'off',
      ortak: Boolean(sunucu?.ortakMi?.()),
      ac: () => tepsidenAc(),
      yenidenDene: () => sayfayaTepsideBildir(true),
      cik: () => void kapanisAkisi(),
    })));
  } catch {}
}
function sayfayaTepsideBildir(gizli) {
  if (anaPencere && !anaPencere.isDestroyed()) anaPencere.webContents.send('orkestra:tepside', gizli);
}
function tepsidenAc() {
  if (kapanisSuruyor || kapanisBitti) return;
  tepside = false;
  if (tepsi) { tepsi.destroy(); tepsi = undefined; }
  if (!anaPencere || anaPencere.isDestroyed()) { pencereOlustur(); return; }
  if (anaPencere.isMinimized()) anaPencere.restore();
  anaPencere.show();
  anaPencere.focus();
  sayfayaTepsideBildir(false);
  // Pencere tepsideyken sunucu kapandıysa kısayol onu yeniden başlatır.
  if (!DUMAN_MODU) sunucu.hazirMi().then((hazir) => {
    if (!hazir && !yoklamaZamanlayici && anaPencere && !anaPencere.isDestroyed()) return baglanVeYukle(anaPencere);
  }).catch(() => {});
}
function tepsiyeAl() {
  if (process.platform !== 'win32' || DUMAN_MODU || kapanisSuruyor || kapanisBitti) return false;
  try {
    tepsi = tepsi || new Tray(NOVA_IKON_YOL);
    tepsi.removeAllListeners('double-click');
    tepsi.on('double-click', () => tepsidenAc());
    tepside = true;
    if (!uyandirmaTercihi.arka) uyandirmaDurumu = 'off';
    tepsiGuncelle();
    sayfayaTepsideBildir(true);
    return true;
  } catch {
    if (tepsi) { tepsi.destroy(); tepsi = undefined; }
    tepside = false;
    return false;
  }
}
function paneliTepsiyeAl(pencere) {
  let bellekKb = 0;
  try {
    const pid = pencere?.webContents?.getOSProcessId?.();
    const metric = pid ? app.getAppMetrics?.().find((m) => m.pid === pid) : null;
    bellekKb = metric?.memory?.workingSetSize || 0;
  } catch {}
  // "Hey Nova"yı gizli sayfa bekler; dinleme açıkken pencere bellek için de olsa yok edilmez.
  return pencereyiTepsiyeGonder(pencere, tepsiyeAl, { bellekKb: uyandirmaTercihi.arka ? 0 : bellekKb });
}
function uyandirmaLoginAyarla(acik) {
  app.setLoginItemSettings(loginOgeleriOlustur({
    orchestra: kimlik.orchestra,
    uygulamaDizini: app.isPackaged ? '' : __dirname,
    execPath: process.execPath,
    openAtLogin: acik,
  }));
}
function uyandirmaAyariniUygula(istek) {
  const { tercih, yanit } = uyandirmaAyariniUygulaYordami({
    istek,
    mevcut: uyandirmaTercihi,
    dosya: uyandirmaDosyasi,
    loginAyarla: uyandirmaLoginAyarla,
    platform: process.platform,
    dumanModu: DUMAN_MODU,
    durum: uyandirmaDurumu,
  });
  uyandirmaTercihi = tercih;
  return yanit;
}
let ekranTercihiDosyasi;
let ekranTercihi;
let ekranSirasi = Promise.resolve();

let anaPencere = null;
let yoklamaZamanlayici = null;
let baglantiSurumu = 0;
let kapanisSuruyor = false;
let kapanisBitti = false;

const sunucu = DUMAN_MODU
  ? null
  : sunucuYoneticisiOlustur({
      repoKok: KOK,
      ...(app.isPackaged ? {
        dataDir: path.join(process.env.NOVA_VERI, 'data'),
        nodeYoluBulFn: () => path.join(KOK, 'node', 'node.exe'),
      } : {}),
      kardesAcikMiFn: kardesAcikMi,
    });

// Duman testi disinda tek ornek kilidi zorunludur; userData ve AppUserModelId onceden ayarlanir.
let kilitAlindi = true;
if (!DUMAN_MODU) {
  // Ekran kartı birkaç kez sıfırlanınca Chromium sayfaya 3B çizimi yasaklar; sahne geri gelebilsin.
  app.disableDomainBlockingFor3DAPIs?.();
  kilitAlindi = app.requestSingleInstanceLock();
  if (!kilitAlindi) {
    kapanisBitti = true;
    app.exit(0);
  } else {
    pidKaydet(kimlik.pidDosyasi, process.pid, kimlik.id);
    app.on('second-instance', (_event, argv) => {
      if (argv.includes('--uyandirma-bekle')) return;
      if (!app.isReady()) return;
      tepsidenAc();
    });
  }
}

function kokeneCevir(hamUrl) {
  if (typeof hamUrl !== 'string' || !hamUrl) return '';
  try {
    return new URL(hamUrl).origin;
  } catch {
    return '';
  }
}

function izinVerilsinMi(kaynakUrl, izin) {
  return kokeneCevir(kaynakUrl) === HEDEF_KOKEN && IZINLI_IZINLER.has(izin);
}

function disBaglantiAc(hamUrl) {
  try {
    const parsed = new URL(hamUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      shell.openExternal(parsed.href).catch(() => {});
    }
  } catch {
    // Gecersiz baglanti yoksayilir.
  }
}

function yoklamayiDurdur() {
  if (yoklamaZamanlayici) {
    clearTimeout(yoklamaZamanlayici);
    yoklamaZamanlayici = null;
  }
}

async function yukleniyorGoster(pencere, hata = false, neden = '') {
  if (pencere.isDestroyed()) return;
  const query = { tema: 'kobalt' };
  if (hata) query.hata = '1';
  if (neden) query.neden = neden;
  await pencere.loadFile(YUKLENIYOR_YOL, { query });
}

async function kapatmaOnayiIste(calisanSayisi) {
  const secenekler = {
    type: 'warning',
    title: kimlik.ad,
    message: t(`${calisanSayisi} panel işi çalışıyor. Claude uygulamasındaki oturumlar etkilenmez.`, `${calisanSayisi} panel jobs are running. Sessions in the Claude app are not affected.`),
    buttons: [t('Arka planda sürsün', 'Keep running in background'), t('İşleri durdur ve kapat', 'Stop jobs and close'), t('Vazgeç', 'Cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  };
  const sonuc = anaPencere && !anaPencere.isDestroyed()
    ? await dialog.showMessageBox(anaPencere, secenekler)
    : await dialog.showMessageBox(secenekler);
  if (sonuc.response === 0) return 'arka-plan';
  if (sonuc.response === 1) return 'durdur';
  return 'vazgec';
}

async function guncellemeOnayiIste(calisanSayisi) {
  return guncellemeKarari(dialog, anaPencere, {
    type: 'warning',
    title: kimlik.ad,
    message: t(`${calisanSayisi} panel işi çalışıyor. Güncelleme bu işleri durdurur.`, `${calisanSayisi} panel jobs are running. Updating stops them.`),
    buttons: [t('İşleri durdur ve güncelle', 'Stop jobs and update'), t('Vazgeç', 'Cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
}

let guncelleme = null; // { surum, sayfa, adres, ozet, durum: 'var' | 'iniyor' | 'hata', yuzde, yol }
const guncellemeKlasoru = () => path.join(app.getPath('userData'), 'guncelleme');
const guncellemeOzeti = () => guncelleme && {
  surum: guncelleme.surum, mevcut: app.getVersion(), sayfa: guncelleme.sayfa,
  durum: guncelleme.durum, yuzde: guncelleme.yuzde, kurulabilir: app.isPackaged,
};
function guncellemeDurumu(degisen) {
  Object.assign(guncelleme, degisen);
  if (anaPencere && !anaPencere.isDestroyed()) anaPencere.webContents.send('nova:guncelleme-durum', guncellemeOzeti());
}
async function guncellemeyiYokla() {
  if (guncelleme?.durum === 'iniyor') return;
  try {
    const yeni = await guncellemeBul(app.getVersion());
    if (!yeni || yeni.surum === guncelleme?.surum || guncelleme?.durum === 'iniyor') return;
    guncelleme = yeni;
    guncellemeDurumu({ durum: 'var', yuzde: 0 });
    if (tepside && Notification.isSupported()) {
      const bildirim = new Notification({ title: t('Güncelleme var', 'Update available'), body: `Nova ${yeni.surum}`, icon: IKON_YOL });
      bildirim.on('click', () => tepsidenAc());
      bildirim.show();
    }
  } catch { /* İnternet yoksa sonraki yoklamada denenir. */ }
}
async function guncellemeyiKur() {
  if (!guncelleme || guncelleme.durum === 'iniyor' || !app.isPackaged) return;
  try {
    if (!guncelleme.yol || !fs.existsSync(guncelleme.yol)) {
      guncellemeDurumu({ durum: 'iniyor', yuzde: 0 });
      const yol = await kurulumuIndir(guncelleme, guncellemeKlasoru(), (yuzde) => {
        if (yuzde !== guncelleme.yuzde) guncellemeDurumu({ yuzde });
      });
      guncelleme.yol = yol;
    } else kurulumuDogrula(guncelleme.yol, guncelleme.ozet);
    await kapanisAkisi(guncelleme.yol, guncelleme.ozet);
    guncellemeDurumu({ durum: 'var' }); // buraya yalnız kullanıcı kapanıştan vazgeçerse gelinir
  } catch (err) {
    process.stderr.write(`Güncelleme: ${err?.message || err}\n`);
    guncellemeDurumu({ durum: 'hata', yol: undefined });
  }
}

async function durmayanIsleriBildir(durmayanlar) {
  if (!Array.isArray(durmayanlar) || !durmayanlar.length) return;
  const secenekler = {
    type: 'info',
    title: kimlik.ad,
    message: t('Bazı panel işleri durdurulamadı.', 'Some panel jobs could not be stopped.'),
    detail: durmayanlar.map((is) => `• ${is.ad || is.id}`).join('\n'),
    buttons: [t('Tamam', 'OK')],
    defaultId: 0,
    noLink: true,
  };
  if (anaPencere && !anaPencere.isDestroyed()) {
    await dialog.showMessageBox(anaPencere, secenekler);
  } else {
    await dialog.showMessageBox(secenekler);
  }
}

async function kapanisAkisi(kurulumDosyasi, ozet) {
  if (DUMAN_MODU || kapanisBitti) {
    yoklamayiDurdur();
    app.exit(0);
    return;
  }
  if (kapanisSuruyor) return;
  kapanisSuruyor = true;

  try {
    const sonuc = await sunucu.kapat({ onayIste: kurulumDosyasi ? guncellemeOnayiIste : kapatmaOnayiIste, durmayanBildir: durmayanIsleriBildir });
    if (sonuc && sonuc.iptal) {
      kapanisSuruyor = false;
      return;
    }
    yoklamayiDurdur();
    if (tepsi) { tepsi.destroy(); tepsi = undefined; }
    pidTemizle(kimlik.pidDosyasi, process.pid);
    kapanisBitti = true;
    if (kurulumDosyasi) kurulumuBaslat(kurulumDosyasi, ozet);
    app.exit(0);
  } catch (hata) {
    if (kurulumDosyasi && !kapanisBitti) {
      kapanisSuruyor = false;
      throw hata;
    }
    if (sunucu) sunucu.acilTemizleSenkron();
    pidTemizle(kimlik.pidDosyasi, process.pid);
    kapanisBitti = true;
    yoklamayiDurdur();
    app.exit(0);
  }
}

async function baglanVeYukle(pencere) {
  yoklamayiDurdur();
  const surum = ++baglantiSurumu;

  // Duman modu: kendi sunucusunu baslatmaz ve kapatmaz, var olan 4545'i yukler.
  if (DUMAN_MODU) {
    if (await sunucuHazirMi()) {
      if (pencere.isDestroyed() || surum !== baglantiSurumu) return;
      await pencere.loadURL(panelAdresi());
      return;
    }
    throw new Error('Duman testi: yerel panel sunucusu hazır değil.');
  }

  if (app.isPackaged) {
    await yukleniyorGoster(pencere);
    try {
      await sdkHazirla(KOK, (yuzde) => {
        if (pencere.isDestroyed()) return;
        const metin = t(`Claude bağlantısı indiriliyor · %${yuzde} (yalnız ilk açılış)`, `Downloading the Claude connection · ${yuzde}% (first launch only)`);
        pencere.webContents.executeJavaScript(`document.getElementById('mesaj').textContent=${JSON.stringify(metin)}`).catch(() => {});
      });
    } catch (err) {
      process.stderr.write(`Claude SDK: ${err?.message || err}\n`);
      if (!pencere.isDestroyed() && surum === baglantiSurumu) await yukleniyorGoster(pencere, true, 'sdk-yok');
      return;
    }
  }

  if (pencere.isDestroyed() || surum !== baglantiSurumu) return;
  const baslatma = await sunucu.baslat();
  if (pencere.isDestroyed() || surum !== baglantiSurumu) return;
  if (!baslatma.ok) {
    await yukleniyorGoster(pencere, true, baslatma.neden || '');
    return;
  }
  // Sunucu zaten hazır / ortaksa açılış ekranında yapay 1150 ms bekletme yapma (#18).
  if (baslatma.ortak && (await sunucu.hazirMi())) {
    if (pencere.isDestroyed() || surum !== baglantiSurumu) return;
    await pencere.loadURL(panelAdresi());
    return;
  }

  await yukleniyorGoster(pencere, false);
  const enErkenGecis = baslatma.ortak ? 0 : performance.now() + ACILIS_GORUNUR_MS;

  const bitis = Date.now() + YOKLAMA_SURE_MS;

  const yokla = async () => {
    yoklamaZamanlayici = null;
    if (pencere.isDestroyed() || surum !== baglantiSurumu || kapanisSuruyor || kapanisBitti) return;

    if (await sunucu.hazirMi()) {
      if (pencere.isDestroyed() || surum !== baglantiSurumu || kapanisSuruyor || kapanisBitti) return;
      const kalan = enErkenGecis - performance.now();
      if (kalan > 0) {
        yoklamaZamanlayici = setTimeout(yokla, Math.ceil(kalan));
        return;
      }
      try {
        await pencere.loadURL(panelAdresi());
        return;
      } catch {
        // Bir sonraki yoklamada tekrar denenir.
      }
    }

    if (!sunucu.canliMi() || Date.now() >= bitis) {
      if (!pencere.isDestroyed() && surum === baglantiSurumu) {
        await yukleniyorGoster(pencere, true);
      }
      return;
    }

    yoklamaZamanlayici = setTimeout(yokla, YOKLAMA_ARALIK_MS);
  };

  yoklamaZamanlayici = setTimeout(yokla, YOKLAMA_ARALIK_MS);
}

async function yenidenYukle(pencere) {
  if (pencere.isDestroyed()) return;
  const hazir = sunucu ? await sunucu.hazirMi() : await sunucuHazirMi();
  if (kokeneCevir(pencere.webContents.getURL()) === HEDEF_KOKEN && hazir) {
    if (!pencere.isDestroyed()) pencere.webContents.reload();
    return;
  }
  await baglanVeYukle(pencere);
}

function izinleriAyarla() {
  const varsayilan = session.defaultSession;

  varsayilan.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const kaynak = (details && details.requestingUrl) || (webContents && webContents.getURL()) || '';
    callback(izinVerilsinMi(kaynak, permission));
  });

  varsayilan.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const kaynak = requestingOrigin || (webContents && webContents.getURL()) || '';
    return izinVerilsinMi(kaynak, permission);
  });
}

function ekranDurumu(win) {
  const [width, height] = win.getContentSize();
  return {
    width, height, full: win.isFullScreen(), max: win.isMaximized(),
    mode: ekranTercihi.mode, windowed: ekranTercihi.windowed,
  };
}

async function tamEkranaGec(win, full) {
  if (win.isFullScreen() === full) return;
  const event = full ? 'enter-full-screen' : 'leave-full-screen';
  await new Promise((resolve, reject) => {
    let timer;
    function cleanup() {
      clearTimeout(timer);
      win.removeListener(event, tamam);
      win.removeListener('closed', tamam);
    }
    function tamam() { cleanup(); resolve(); }
    win.once(event, tamam);
    win.once('closed', tamam);
    timer = setTimeout(tamam, 650);
    try { win.setFullScreen(full); }
    catch (err) { cleanup(); reject(err); }
  });
}

function pencereBoyutuUygula(win, mode) {
  if (mode === 'max') { win.maximize(); return; }
  const display = screen.getDisplayMatching(win.getBounds());
  if (win.isMaximized()) win.unmaximize();
  const [w, h] = EKRAN_BOYUTLARI.get(mode);
  const [outerW, outerH] = win.getSize();
  const [innerW, innerH] = win.getContentSize();
  const area = display.workArea;
  const width = Math.min(w + outerW - innerW, area.width);
  const height = Math.min(h + outerH - innerH, area.height);
  win.setBounds({
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width, height,
  });
}

function tercihiKaydet(yeni) {
  if (!DUMAN_MODU) {
    try { ekranTercihiniYaz(ekranTercihiDosyasi, yeni); }
    catch (err) { process.stderr.write('Görünüm tercihi kaydedilemedi: ' + err.code + '\n'); }
  }
  ekranTercihi = yeni;
}

function ekranUygula(win, istek) {
  if (istek === 'read') return ekranSirasi.then(() => ekranDurumu(win));
  const islem = ekranSirasi.then(async () => {
    if (win.isDestroyed()) throw new Error('Pencere kapandı');
    const hedef = istek === 'toggle' ? (win.isFullScreen() ? 'windowed' : 'full') : istek;
    const yeni = ekranTercihiniDegistir(ekranTercihi, hedef);
    await tamEkranaGec(win, yeni.mode === 'full');
    if (win.isDestroyed()) throw new Error('Pencere kapandı');
    if (yeni.mode !== 'full') pencereBoyutuUygula(win, yeni.mode);
    tercihiKaydet(yeni);
    return ekranDurumu(win);
  });
  ekranSirasi = islem.catch(() => {});
  return islem;
}

function panelIpcYetkiliMi(event, pencere) {
  return event.sender === pencere.webContents
    && event.senderFrame === pencere.webContents.mainFrame
    && kokeneCevir(event.senderFrame?.url) === HEDEF_KOKEN;
}

function pencereOlustur() {
  Menu.setApplicationMenu(null);
  izinleriAyarla();
  ekranTercihiDosyasi = path.join(app.getPath('userData'), 'ekran-tercihi.json');
  ekranTercihi = ekranTercihiniOku(ekranTercihiDosyasi);
  const [width, height] = EKRAN_BOYUTLARI.get(ekranTercihi.windowed) || [1280, 720];

  const pencere = new BrowserWindow({
    title: kimlik.pencereBaslik,
    width,
    height,
    fullscreen: !DUMAN_MODU && ekranTercihi.mode === 'full',
    useContentSize: true,
    // Windows ilk yerleşim ve ilk kompozit hazır olmadan pencereyi göstermesin.
    show: false,
    // Doğrudan tepside açılırken sayfa gizli olduğunu bilsin; yoksa görünmeyen animasyonları çizer.
    paintWhenInitiallyHidden: !tepside,
    backgroundColor: '#040c1d',
    autoHideMenuBar: true,
    icon: pencereIkonu(),
    webPreferences: {
      preload: path.join(__dirname, 'ekran.js'),
      contextIsolation: true,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: true,
    },
  });

  // Görev çubuğu simgesini kısayol aramasına bırakma: pencere kendi simgesini ve yeniden açma komutunu taşır.
  if (process.platform === 'win32') {
    pencere.setAppDetails(gorevCubuguBilgisi({
      paketli: app.isPackaged, execPath: process.execPath, uygulamaDizini: __dirname, ikonYolu: NOVA_IKON_YOL, kimlik,
    }));
  }
  anaPencere = pencere;
  if (kimlik.orchestra) {
    pencere.on('page-title-updated', (event) => { event.preventDefault(); });
  }
  ipcMain.handle('orkestra:display', (event, mode) => {
    if (!panelIpcYetkiliMi(event, pencere)) throw new Error('Yetkisiz pencere');
    // 'toggle' is reserved for the native keyboard handler.
    if (mode === 'toggle') throw new Error('Geçersiz görünüm');
    return ekranUygula(pencere, mode);
  });
  ipcMain.handle('orkestra:wake-prefs', (event, ayar) => {
    if (!panelIpcYetkiliMi(event, pencere)) throw new Error('Yetkisiz pencere');
    if (ayar === null) return { ...uyandirmaTercihi, durum: uyandirmaDurumu, tepside };
    return uyandirmaAyariniUygula(ayar);
  });
  ipcMain.handle('orkestra:tray-close', (event) => {
    if (!panelIpcYetkiliMi(event, pencere)) throw new Error('Yetkisiz pencere');
    // Let the IPC reply reach the renderer before its window is destroyed.
    if (!tepsiyeAl()) return false;
    setImmediate(() => pencereyiTepsiyeGonder(pencere, () => tepside && !kapanisSuruyor));
    return true;
  });
  ipcMain.handle('nova:guncelleme', (event, istek) => {
    if (!panelIpcYetkiliMi(event, pencere)) throw new Error('Yetkisiz pencere');
    if (istek === 'kur') void guncellemeyiKur();
    return guncellemeOzeti();
  });
  const kapsul = kapsulOlustur({ BrowserWindow, screen, koken: HEDEF_KOKEN });
  ipcMain.handle('nova:kapsul', (event, ac) => {
    if (!panelIpcYetkiliMi(event, pencere)) throw new Error('Yetkisiz pencere');
    if (ac === true) kapsul.ac(); else kapsul.kapat();
  });
  const uyandirmaGoster = (event) => {
    if (panelIpcYetkiliMi(event, pencere) && (tepside || pencere.isMinimized())) tepsidenAc();
  };
  const uyandirmaDurumuYaz = (event, durum) => {
    if (!panelIpcYetkiliMi(event, pencere) || !Object.hasOwn(tepsiMetni, durum)) return;
    uyandirmaDurumu = durum;
    tepsiGuncelle();
  };
  ipcMain.on('orkestra:wake-show', uyandirmaGoster);
  ipcMain.on('orkestra:wake-state', uyandirmaDurumuYaz);
  pencere.once('closed', () => {
    ipcMain.removeHandler('orkestra:display');
    ipcMain.removeHandler('orkestra:wake-prefs');
    ipcMain.removeHandler('nova:guncelleme');
    // Pencere tepsiye alınırsa iş sürer; onay ve Durdur kartı açık kalır, iş bitince kendini kapatır.
    ipcMain.removeHandler('nova:kapsul');
    if (!tepside) kapsul.kapat();
    ipcMain.off('orkestra:wake-show', uyandirmaGoster);
    ipcMain.off('orkestra:wake-state', uyandirmaDurumuYaz);
    ipcMain.removeHandler('orkestra:tray-close');
  });
  if (!DUMAN_MODU) pencere.once('ready-to-show', () => {
    if (!pencere.isDestroyed() && !tepside) pencere.show();
  });
  if (!DUMAN_MODU) {
    if (ekranTercihi.mode !== 'full') pencereBoyutuUygula(pencere, ekranTercihi.mode);
  }

  pencere.on('close', (event) => {
    if (DUMAN_MODU || kapanisBitti) return;
    event.preventDefault();
    if (process.platform === 'win32') {
      if (!paneliTepsiyeAl(pencere) && !kapanisSuruyor) {
        void dialog.showMessageBox(pencere, { type: 'warning', title: kimlik.ad, message: t('Sistem tepsisi açılamadı; pencere açık kaldı.', 'Could not open the system tray; the window stayed open.') });
      }
      return;
    }
    void kapanisAkisi();
  });

  pencere.on('closed', () => {
    yoklamayiDurdur();
    if (anaPencere === pencere) anaPencere = null;
  });

  // Kisayollar: F11 tam ekran, Ctrl+R yenile, Ctrl+Shift+I gelistirici araclari, Ctrl+Q cik.
  // Esc tam ekrandan cikarmaz; panel Esc'yi kendi islemleri icin kullanir.
  pencere.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const tus = (input.key || '').toLowerCase();
    const ctrl = input.control && !input.alt && !input.meta;

    if (tus === 'escape') return;

    if (tus === 'f11' && !input.control && !input.alt && !input.meta && !input.shift) {
      event.preventDefault();
      if (!input.isAutoRepeat) void ekranUygula(pencere, 'toggle').catch(() => {});
      return;
    }

    if (ctrl && !input.shift && tus === 'r') {
      event.preventDefault();
      yenidenYukle(pencere).catch(() => {});
      return;
    }

    if (ctrl && input.shift && tus === 'i') {
      event.preventDefault();
      pencere.webContents.toggleDevTools();
      return;
    }

    if (ctrl && !input.shift && tus === 'q') {
      event.preventDefault();
      void kapanisAkisi();
    }
  });

  // Dis baglantilar varsayilan tarayicida acilir; pencere icinde baska siteye gidilmez.
  pencere.webContents.setWindowOpenHandler(({ url }) => {
    disBaglantiAc(url);
    return { action: 'deny' };
  });

  pencere.webContents.on('will-navigate', (event, url) => {
    if (kokeneCevir(url) === HEDEF_KOKEN) return;
    if (url.startsWith(YUKLENIYOR_URL)) return;
    event.preventDefault();
    disBaglantiAc(url);
  });

  if (DUMAN_MODU) {
    const dumanZamanlayici = setTimeout(() => {
      process.stderr.write('Duman testi zaman asimina ugradi.\n');
      app.exit(1);
    }, DUMAN_ZAMAN_ASIMI_MS);

    pencere.webContents.once('did-finish-load', async () => {
      try {
        const baslik = await pencere.webContents.executeJavaScript('document.title');
        process.stdout.write(`${baslik}\n`);
        clearTimeout(dumanZamanlayici);
        app.exit(0);
      } catch (err) {
        process.stderr.write(`${err && err.message ? err.message : String(err)}\n`);
        clearTimeout(dumanZamanlayici);
        app.exit(1);
      }
    });

    pencere.webContents.once('did-fail-load', (_event, kod, aciklama) => {
      process.stderr.write(`Yukleme hatasi (${kod}): ${aciklama}\n`);
      clearTimeout(dumanZamanlayici);
      app.exit(1);
    });
  }

  baglanVeYukle(pencere).catch((err) => {
    if (DUMAN_MODU) {
      process.stderr.write(`${err && err.message ? err.message : String(err)}\n`);
      app.exit(1);
    }
  });
}

if (kilitAlindi) {
  app.on('before-quit', (event) => {
    if (DUMAN_MODU || kapanisBitti) return;
    event.preventDefault();
    void kapanisAkisi();
  });

  app.on('will-quit', () => {
    yoklamayiDurdur();
    if (sunucu) sunucu.acilTemizleSenkron();
    if (!DUMAN_MODU) pidTemizle(kimlik.pidDosyasi, process.pid);
  });

  process.on('exit', () => {
    if (sunucu) sunucu.acilTemizleSenkron();
    if (!DUMAN_MODU) pidTemizle(kimlik.pidDosyasi, process.pid);
  });

  app.on('window-all-closed', () => {
    yoklamayiDurdur();
    if (tepside) return;
    if (DUMAN_MODU || kapanisBitti) {
      app.quit();
      return;
    }
    void kapanisAkisi();
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32' && !DUMAN_MODU) {
      electronKisayolunuKaldir({
        programlar: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
        electronYolu: process.execPath,
        appUserModelId: kimlik.appUserModelId,
        shellMod: shell,
      });
    }
    if (!DUMAN_MODU) {
      try { fs.rmSync(guncellemeKlasoru(), { recursive: true, force: true }); } catch { /* Kurulum hâlâ açıksa sonraki açılışta silinir. */ }
      void guncellemeyiYokla();
      setInterval(() => void guncellemeyiYokla(), GUNCELLEME_ARALIK_MS);
    }
    uyandirmaDosyasi = path.join(app.getPath('userData'), 'uyandirma-tercihi.json');
    uyandirmaTercihi = DUMAN_MODU ? { arka: false, oturum: false }
      : process.platform === 'win32' && !BEKLE_MODU
        ? ilkWindowsTercihiniKur(uyandirmaDosyasi, uyandirmaLoginAyarla)
        : tercihOku(uyandirmaDosyasi);
    if (BEKLE_MODU && !DUMAN_MODU) {
      if (uyandirmaTercihi.arka && uyandirmaTercihi.oturum && tepsiyeAl()) { pencereOlustur(); return; }
      kapanisBitti = true;
      app.exit(0);
      return;
    }
    pencereOlustur();
  });
}
