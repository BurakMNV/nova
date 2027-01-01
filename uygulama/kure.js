'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { camPencere, kapsulYeri } = require('./kapsul.js');
const { t } = require('./dil.js');
const { tamEkranMi, fareBasiliMi } = require('./on-plan.js');
const MODLAR = ['her', 'calisirken', 'hic'];
const DURUMLAR = ['uyku', 'kapali', 'baglaniyor', 'dinliyor', 'dusunuyor', 'konusuyor', 'calisiyor', 'onay'];
const BOY = 84, HALE = 32, KUTU = BOY + 2 * HALE; // 148px pencere, 84px küre + 32px yumuşak hale payı
const MERKEZ = HALE + BOY / 2; // 74
const KURE_YARICAP = BOY / 2; // 42
const DUGMELER = [[38, 23], [110, 23]]; // ↗ ve × merkezleri (44x44 dokunma alanı, r=22)
const DUGME_YARICAP = 22;
const KOPRU_PAY = 4;
const AYRILMA_MS = 450; // ayrılınca en az 400 ms açık kalır
const KART_ARALIK = 14, KART_PAY = 8;
const KART_OFSET = HALE + BOY + KART_ARALIK; // 130px: küre yüzü ile kart arası 14px
const KART_AZAMI_EN = 520, YAZI_AZAMI_EN = 340;
const YAZI_SURE_VARSAYILAN = 6500;
const sinirla = (n, en) => Math.round(Math.min(Math.max(0, n), Math.max(0, en)));

function toptaMi(lx, ly) {
  return Math.hypot(lx - MERKEZ, ly - MERKEZ) <= KURE_YARICAP;
}
function dugmedeMi(lx, ly) {
  return DUGMELER.some(([bx, by]) => Math.hypot(lx - bx, ly - by) <= DUGME_YARICAP);
}
function koprudeMi(lx, ly) {
  return DUGMELER.some(([bx, by]) => {
    const vx = bx - MERKEZ, vy = by - MERKEZ;
    const len2 = vx * vx + vy * vy;
    const t = Math.max(0, Math.min(1, ((lx - MERKEZ) * vx + (ly - MERKEZ) * vy) / len2));
    const px = MERKEZ + t * vx, py = MERKEZ + t * vy;
    const r = KURE_YARICAP * (1 - t) + DUGME_YARICAP * t + KOPRU_PAY;
    return Math.hypot(lx - px, ly - py) <= r;
  });
}
function karttaMi(x, y, d) {
  if (!d?.kart || d.etkilesimliKart === false) return false;
  const r = d.cerceve;
  if (d.sol === null) return x >= 6 && x < r.width - 6 && y >= 6 && y < r.height - 6;
  const solKenar = d.sol ? KART_PAY : KART_OFSET;
  const sagKenar = d.sol ? r.width - KART_OFSET : r.width - KART_PAY;
  return x >= solKenar && x < sagKenar && y >= HALE && y < r.height - HALE;
}

// Tüm konumlar Electron DIP. Ekran düzeni veya ölçeği değişince kesirden yeniden kurulur.
function konum(alan, oran, nokta, yasla = false) {
  function eksen(bas, boy, k, varsayilan) {
    const uzunluk = Math.max(0, boy - KUTU);
    const ilk = bas;
    const kesir = Number.isFinite(oran?.[k]) ? oran[k] : varsayilan;
    let n = sinirla(nokta ? nokta[k] - ilk : kesir * uzunluk, uzunluk);
    if (yasla && Math.min(n, uzunluk - n) < 28) n = n < uzunluk / 2 ? 0 : uzunluk;
    return [ilk + n, uzunluk ? n / uzunluk : 0];
  }
  const [x, ox] = eksen(alan.x, alan.width, 'x', 1);
  const [y, oy] = eksen(alan.y, alan.height, 'y', .78);
  return { x, y, oran: { x: ox, y: oy } };
}

function yerlesim(alan, yer, top, kart, { azamiEn = KART_AZAMI_EN, etkilesimliKart = Boolean(kart) } = {}) {
  if (!top) return { cerceve: kapsulYeri(alan), sol: null, kart, etkilesimliKart };
  if (!kart) {
    const x = alan.x + sinirla(yer.x - alan.x, alan.width - KUTU);
    const y = alan.y + sinirla(yer.y - alan.y, alan.height - KUTU);
    return { cerceve: { x, y, width: KUTU, height: KUTU }, sol: 0, kart: false, etkilesimliKart: false };
  }
  const kartEn = Math.max(180, Math.min(azamiEn, alan.width - KART_OFSET - KART_PAY));
  const width = Math.min(alan.width, KART_OFSET + kartEn + KART_PAY);
  const sagda = yer.x + KUTU / 2 > alan.x + alan.width / 2;
  const sol = sagda ? Math.max(0, width - KUTU) : 0;
  const x = alan.x + sinirla(yer.x - sol - alan.x, alan.width - width);
  const y = alan.y + sinirla(yer.y - alan.y, alan.height - KUTU);
  return { cerceve: { x, y, width, height: KUTU }, sol, kart: true, etkilesimliKart };
}

function guvenliAdres(ham) {
  if (typeof ham !== 'string' || !ham.trim()) return undefined;
  try {
    const u = new URL(ham.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : undefined;
  } catch { return undefined; }
}

function metinTemizle(ham, sinir) {
  if (typeof ham !== 'string') return '';
  return ham.replace(/\s+/gu, ' ').trim().slice(0, sinir);
}

function kureKur({ BrowserWindow, screen, ipcMain, Menu, koken, dizin, panel, ac, hazirla, sustur,
  disBaglanti, durumDegisti, tamEkran = tamEkranMi, basili = fareBasiliMi }) {
  const dosya = path.join(dizin, 'kure.json');
  let ayar = {};
  try { ayar = JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch {}
  let modSecildi = ayar?.modSecildi === true || ayar?.mod === 'hic';
  let mod;
  if (ayar?.mod === 'hic') {
    mod = 'hic';
  } else if (ayar?.mod === 'calisirken') {
    // Eski sürüm sürüklemede varsayılan 'calisirken' yazıyordu; yalnız açık seçim korunur.
    mod = modSecildi ? 'calisirken' : 'her';
  } else if (ayar?.mod === 'her') {
    mod = 'her';
  } else {
    mod = 'her';
  }
  const yerler = { ...ayar?.yerler };
  let ekranId = ayar?.ekranId, yer, duzen, win, hazir, takip, tutus, yay;
  let etkilesimli = false, canli = false, ustunde = false, gizlendi = false, ayrilmaSaati;
  let fareSaati, nokta, sira = 0, sonYanit, yukleme, yeniden, yaziSaati;
  let durum = 'uyku', gizli = false, kart = false, sesle = false, tamIzni = false, bekleyen;
  let ozelKart = null, sunucuOnay = false, yazi = null;
  // Panel eski porttaki sunucuya bağlanabilir; adres her seferinde sorulur.
  const kokenAl = typeof koken === 'function' ? koken : () => koken;
  const adres = () => kokenAl() + '/kure';
  let acilanAdres;
  function kaydet() {
    fs.writeFileSync(dosya + '.tmp', JSON.stringify({ mod, modSecildi, yerler, ekranId }));
    fs.renameSync(dosya + '.tmp', dosya);
  }
  if (ayar?.mod === 'calisirken' && !modSecildi) {
    try { kaydet(); } catch {}
  }
  function ekranSec() {
    return screen.getAllDisplays().find(d => d.id === ekranId) ||
      screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  }
  function pencereCercevesi() {
    if (win && !win.isDestroyed() && typeof win.getBounds === 'function') return win.getBounds();
    return duzen.cerceve;
  }
  // Windows fare kancasına gerek yok. İmleç isabeti ve üstünde durumu ana süreçte
  // eşzamanlı hesaplanır; sayfa yalnız donma koruması için canlılık yanıtı verir.
  function fareyiAyarla(acik) {
    if (!win || win.isDestroyed() || etkilesimli === acik) return;
    etkilesimli = acik;
    win.setIgnoreMouseEvents(!acik);
  }
  function ustundeAyarla(acik) {
    if (acik) { clearTimeout(ayrilmaSaati); ayrilmaSaati = undefined; }
    if (ustunde === acik) return;
    ustunde = acik;
    if (hazir && win && !win.isDestroyed()) win.webContents.send('nova:kure-ustunde', acik);
  }
  function ayrilmaBaslat() {
    if (!ustunde || ayrilmaSaati) return;
    ayrilmaSaati = setTimeout(() => {
      ayrilmaSaati = undefined;
      ustundeAyarla(false);
    }, AYRILMA_MS);
  }
  function hedefteMi(x, y, icerde) {
    if (!icerde) return false;
    if (duzen.sol !== null) {
      const lx = x - duzen.sol;
      if (toptaMi(lx, y) || (ustunde && dugmedeMi(lx, y))) return true;
    }
    return karttaMi(x, y, duzen);
  }
  function canlilikSor(x, y, icerde, simdi) {
    nokta = { x, y, icerde, an: simdi, sira: ++sira };
    if (hazir && win && !win.isDestroyed()) win.webContents.send('nova:kure-imlec', nokta);
  }
  function birak(bildirSayfa = true) {
    if (bildirSayfa && tutus && win && !win.isDestroyed()) win.webContents.send('nova:kure-birak');
    tutus = nokta = undefined;
    fareyiAyarla(false);
  }
  function fareyiDenetle() {
    const simdi = Date.now();
    if (simdi - sonYanit > 300 || simdi < sonYanit) {
      canli = false;
      birak();
      if (simdi - sonYanit > 2000 || simdi < sonYanit) { win.destroy(); return; }
    }
    const p = screen.getCursorScreenPoint(), r = pencereCercevesi();
    let x = p.x - r.x, y = p.y - r.y;
    const icerde = x >= 0 && y >= 0 && x < r.width && y < r.height;
    if (!icerde) x = y = -1;
    if (tutus) {
      const tusBasili = basili();
      if (tusBasili) {
        tutus.basiliGoruldu = true;
        tutus.birakildiAn = 0;
        if (!tutus.tasindi && Math.hypot(p.x - tutus.basX, p.y - tutus.basY) >= 5) {
          tutus.tasindi = true;
        }
        if (tutus.tasindi) tasi(false);
      } else if (tutus.basiliGoruldu && tutus.tasindi) {
        tasi(true);
        return;
      } else {
        if (!tutus.birakildiAn) tutus.birakildiAn = simdi;
        const esik = tutus.basiliGoruldu ? 80 : 200;
        if (simdi - tutus.birakildiAn >= esik) birak();
      }
    }
    if (duzen.sol !== null && !tutus?.tasindi) {
      const lx = x - duzen.sol;
      const topta = icerde && toptaMi(lx, y);
      const ustte = topta || (ustunde && icerde && (dugmedeMi(lx, y) || koprudeMi(lx, y)));
      if (ustte) ustundeAyarla(true);
      else if (ustunde) ayrilmaBaslat();
    } else if (ustunde) {
      clearTimeout(ayrilmaSaati);
      ayrilmaSaati = undefined;
      ustundeAyarla(false);
    }
    fareyiAyarla(canli && (Boolean(tutus) || hedefteMi(x, y, icerde)));
    if (!icerde && !tutus && !kart && !nokta?.icerde) {
      nokta = undefined;
      if (canli) sonYanit = simdi;
      return;
    }
    if (nokta && simdi - nokta.an < 100 && canli) return;
    canlilikSor(x, y, icerde, simdi);
  }
  function yaziTemizle() {
    clearTimeout(yaziSaati);
    yaziSaati = undefined;
    yazi = null;
  }
  function panelOndeMi() {
    const p = panel();
    return Boolean(p && !p.isDestroyed() && p.isFocused() && p.isVisible() && !p.isMinimized());
  }
  function bildir() {
    if (!hazir || !win || win.isDestroyed()) return;
    const onde = panelOndeMi();
    const aktifOzel = !onde && !kart ? ozelKart : null;
    const aktifYazi = duzen?.sol !== null && !kart && !aktifOzel && !sunucuOnay ? yazi : null;
    win.webContents.send('nova:kure-ciz', {
      sol: duzen.sol,
      kart,
      durum,
      ...(aktifOzel ? {
        ozelKart: {
          id: aktifOzel.id,
          baslik: aktifOzel.baslik,
          ozet: aktifOzel.ozet,
          onayMetni: aktifOzel.onayMetni,
          redMetni: aktifOzel.redMetni,
          baglanti: Boolean(aktifOzel.adres),
        },
      } : {}),
      ...(aktifYazi ? { yazi: aktifYazi } : {}),
    });
  }
  function ekranDuzeni(ekran, top, { yan, etkilesimliKart, azamiEn }) {
    const alan = ekran.workArea;
    const yeni = yerlesim(alan, yer, top, yan, { azamiEn, etkilesimliKart });
    // %150'de tek DIP, fiziksel pikselin ortasına düşer. Windows iki
    // kenarı dışa yuvarlayınca fare ve pencere bir DIP ayrılabilir.
    if (ekran.scaleFactor % 1 === .5) {
      const r = yeni.cerceve;
      for (const eksen of ['x', 'y']) {
        if ((r[eksen] - ekran.bounds[eksen]) % 2) {
          const boy = eksen === 'x' ? 'width' : 'height';
          if (r[eksen] > alan[eksen]) r[eksen]--;
          else if (r[boy] < alan[boy]) r[eksen]++;
        }
      }
    }
    return yeni;
  }
  function yerlestir(ekran, top, yanSecenek) {
    const yeni = ekranDuzeni(ekran, top, yanSecenek);
    const degisti = !duzen || yeni.sol !== duzen.sol || yeni.kart !== duzen.kart ||
      yeni.etkilesimliKart !== duzen.etkilesimliKart ||
      yeni.cerceve.width !== duzen.cerceve.width || yeni.cerceve.height !== duzen.cerceve.height;
    if (degisti && !tutus) birak();
    win.setBounds(yeni.cerceve);
    duzen = yeni;
    if (degisti) bildir();
  }
  function guncelle() {
    if (win && !win.isDestroyed() && acilanAdres !== adres()) { win.destroy(); return; } // Sunucu başka porta geçti; yenisi açılır.
    const onde = panelOndeMi();
    const is = !['uyku', 'kapali'].includes(durum);
    const ozelAcik = Boolean(!onde && ozelKart);
    const onayAcik = Boolean(!onde && !kart && !ozelAcik && sunucuOnay && durum === 'onay');
    const aday = !onde && !gizli && mod !== 'hic' && (mod === 'her' || is || kart || ozelAcik || sesle);
    const tamTakip = aday || kart || ozelAcik || onayAcik;
    if (tamTakip && !takip) takip = setInterval(() => {
      if (tamEkran() !== sonTam) guncelle();
    }, 150);
    if (!tamTakip) { clearInterval(takip); takip = undefined; }
    sonTam = tamTakip && tamEkran();
    if (!sonTam) tamIzni = false;
    const top = aday && (!sonTam || tamIzni);
    const etkilesimliKart = Boolean(kart || ozelAcik || onayAcik);
    const yaziAcik = Boolean(top && !etkilesimliKart && yazi);
    const yanSecenek = {
      yan: etkilesimliKart || yaziAcik,
      etkilesimliKart,
      azamiEn: etkilesimliKart ? KART_AZAMI_EN : YAZI_AZAMI_EN,
    };
    if (!top) {
      birak();
      clearTimeout(ayrilmaSaati);
      ayrilmaSaati = undefined;
      ustundeAyarla(false);
      clearInterval(yay);
    }
    if (!top && !etkilesimliKart) {
      if (win) {
        if (hazir && win.isVisible()) win.webContents.send('nova:kure-ciz', { sol: null, kart: false, durum: 'uyku' });
        clearInterval(fareSaati);
        fareSaati = undefined;
        canli = false;
        gizlendi = true;
        win.hide();
      }
      return;
    }
    const ekran = ekranSec();
    if (!yer || ekran.id !== ekranId) yer = konum(ekran.workArea, yerler[ekran.id]);
    ekranId = ekran.id;
    if (!win) {
      clearTimeout(yeniden);
      duzen = ekranDuzeni(ekran, top, yanSecenek);
      const w = win = camPencere(BrowserWindow, duzen.cerceve, path.join(__dirname, 'kure-kopru.js'));
      etkilesimli = false;
      w.setIgnoreMouseEvents(true);
      yukleme = setTimeout(() => w.destroy(), 10000);
      w.once('closed', () => {
        clearTimeout(yukleme);
        clearTimeout(ayrilmaSaati);
        clearInterval(fareSaati);
        clearInterval(yay);
        ayrilmaSaati = fareSaati = nokta = tutus = win = undefined;
        etkilesimli = canli = ustunde = gizlendi = hazir = false;
        if (kart || ozelKart || takip) yeniden = setTimeout(guncelle, (kart || ozelKart) ? 500 : 3000);
      });
      w.webContents.on('render-process-gone', () => { if (!w.isDestroyed()) w.destroy(); });
      acilanAdres = adres();
      w.loadURL(acilanAdres).catch(() => { if (!w.isDestroyed()) w.destroy(); });
    } else yerlestir(ekran, top, yanSecenek);
    if (hazir) {
      bildir();
      if (!win.isVisible()) {
        win.showInactive();
        // Electron 45 / Windows'ta focusable:false saydam pencere hide()->showInactive()
        // sonrası pointerdown olaylarını yutar; 1 DIP boyut tazelemesi geri açar.
        if (gizlendi) {
          gizlendi = false;
          const r = duzen.cerceve;
          win.setBounds({ ...r, width: r.width + 1 });
          win.setBounds(r);
        }
      }
      if (!fareSaati) {
        sonYanit = Date.now();
        canlilikSor(-1, -1, false, sonYanit);
        fareSaati = setInterval(fareyiDenetle, 16);
      }
    }
  }
  let sonTam = false;
  function tasi(bitti, bildirSayfa = true) {
    if (!tutus) return;
    const p = screen.getCursorScreenPoint();
    const ekran = screen.getDisplayNearestPoint(p);
    ekranId = ekran.id;
    const hedef = konum(ekran.workArea, null, { x: p.x - tutus.x, y: p.y - tutus.y }, bitti);
    const yanSecenek = {
      yan: Boolean(duzen?.kart),
      etkilesimliKart: Boolean(duzen?.etkilesimliKart),
      azamiEn: duzen?.etkilesimliKart ? KART_AZAMI_EN : YAZI_AZAMI_EN,
    };
    if (!bitti) {
      yer = hedef;
      yerlestir(ekran, true, yanSecenek);
      return;
    }
    birak(bildirSayfa);
    yerler[ekranId] = hedef.oran;
    try { kaydet(); } catch {}
    const ilk = yer;
    if (ilk.x === hedef.x && ilk.y === hedef.y) return;
    const bas = performance.now();
    yay = setInterval(() => {
      const t = Math.min(1, (performance.now() - bas) / 160);
      const fark = (1 - t) ** 3;
      yer = { x: Math.round(hedef.x + (ilk.x - hedef.x) * fark), y: Math.round(hedef.y + (ilk.y - hedef.y) * fark) };
      yerlestir(ekran, true, {
        yan: Boolean(duzen?.kart),
        etkilesimliKart: Boolean(duzen?.etkilesimliKart),
        azamiEn: duzen?.etkilesimliKart ? KART_AZAMI_EN : YAZI_AZAMI_EN,
      });
      if (t === 1) clearInterval(yay);
    }, 16);
  }
  function gizle() {
    gizli = true;
    sesle = false;
    tamIzni = false;
    yaziTemizle();
    guncelle();
    durumDegisti?.();
    komut('gizlendi'); // Görünmeyen Nova dinlemeyi sürdürmez.
  }
  function panelHazirUrl(u) {
    try {
      const parsed = new URL(u);
      return parsed.origin === kokenAl() && (parsed.pathname === '/' || parsed.pathname === '/orchestra');
    } catch { return false; }
  }
  function komut(ad, veri) {
    if (ad === 'sustur') { bekleyen = undefined; sustur?.(); }
    const p = panel();
    if (p && !p.isDestroyed() && panelHazirUrl(p.webContents.getURL())) {
      if (veri !== undefined) p.webContents.send('nova:kure-komut', ad, veri);
      else p.webContents.send('nova:kure-komut', ad);
    } else if (ad === 'konus') {
      bekleyen = ad;
      if (hazirla) hazirla();
      else ac();
    }
  }
  ipcMain.on('nova:kure', (event, ad, no) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame?.url !== adres()) return;
    if (ad === 'hazir') { clearTimeout(yukleme); hazir = true; guncelle(); return; }
    if (ad === 'bitti') { kart = false; guncelle(); return; }
    if (ad === 'onay-var') { if (!sunucuOnay) { sunucuOnay = true; guncelle(); } return; }
    if (ad === 'onay-yok') { if (sunucuOnay) { sunucuOnay = false; guncelle(); } return; }
    if (!win.isVisible()) return;
    if (ad === 'isabet') {
      if (!nokta || no !== nokta.sira || Date.now() - nokta.an > 300) return;
      sonYanit = Date.now();
      canli = true;
      if (tutus) return;
      const p = screen.getCursorScreenPoint(), r = pencereCercevesi();
      const x = p.x - r.x, y = p.y - r.y;
      fareyiAyarla(hedefteMi(x, y, x >= 0 && y >= 0 && x < r.width && y < r.height));
      return;
    }
    if (ad === 'ac') { ac(); return; }
    if (ad === 'kart-onay' || ad === 'kart-iptal') {
      if (!ozelKart || no !== ozelKart.id) return;
      const id = ozelKart.id;
      ozelKart = null;
      guncelle();
      komut(ad, id);
      return;
    }
    if (ad === 'kart-baglanti') {
      if (!ozelKart || no !== ozelKart.id || !ozelKart.adres) return;
      const hedefUrl = ozelKart.adres;
      const id = ozelKart.id;
      ozelKart = null;
      guncelle();
      disBaglanti?.(hedefUrl);
      komut('kart-onay', id);
      return;
    }
    if (duzen.sol === null) return;
    switch (ad) {
      case 'tut': {
        clearInterval(yay);
        fareyiAyarla(true);
        const p = screen.getCursorScreenPoint(), r = pencereCercevesi();
        tutus = {
          x: p.x - r.x - duzen.sol, y: p.y - r.y,
          basX: p.x, basY: p.y, an: Date.now(),
          tasindi: false, basiliGoruldu: basili(), birakildiAn: 0,
        };
        break;
      }
      case 'tasi': if (tutus) { tutus.tasindi = true; tasi(false); } break;
      case 'birak': tasi(true, false); break;
      case 'sal': {
        tutus = undefined;
        const p = screen.getCursorScreenPoint(), r = pencereCercevesi();
        const x = p.x - r.x, y = p.y - r.y;
        fareyiAyarla(canli && hedefteMi(x, y, x >= 0 && y >= 0 && x < r.width && y < r.height));
        break;
      }
      case 'vazgec': birak(); break;
      case 'gizle': gizle(); break;
      case 'konus': komut(ad); break;
      case 'menu': Menu.buildFromTemplate([
        { label: t('Nova’yı aç', 'Open Nova'), click: ac },
        { label: t('Sustur', 'Mute'), click: () => komut('sustur') },
        { label: t('Küreyi gizle', 'Hide orb'), click: gizle },
      ]).popup({ window: win }); break;
    }
  });
  for (const olay of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(olay, () => {
      clearInterval(yay);
      birak();
      yer = undefined;
      guncelle();
    });
  }
  return {
    guncelle,
    ayarla(deger) {
      if (deger === null) return mod;
      if (!MODLAR.includes(deger)) throw new Error('Geçersiz küre ayarı');
      const eski = mod, eskiSecim = modSecildi;
      mod = deger;
      modSecildi = true;
      try { kaydet(); } catch (e) { mod = eski; modSecildi = eskiSecim; throw e; }
      gizli = false;
      guncelle();
      durumDegisti?.();
      return mod;
    },
    kart(acik) {
      kart = Boolean(acik);
      guncelle();
    },
    ozelKart(veri) {
      if (!veri || typeof veri !== 'object') {
        if (!ozelKart) return;
        ozelKart = null;
        guncelle();
        return;
      }
      const id = metinTemizle(veri.id, 80);
      const baslik = metinTemizle(veri.baslik, 160);
      if (!id || !baslik) return;
      ozelKart = {
        id,
        baslik,
        ozet: metinTemizle(veri.ozet, 280),
        onayMetni: metinTemizle(veri.onayMetni, 32),
        redMetni: metinTemizle(veri.redMetni, 32),
        adres: guvenliAdres(veri.adres),
      };
      guncelle();
    },
    yazi(veri) {
      if (!veri) {
        if (!yazi) return;
        yaziTemizle();
        guncelle();
        return;
      }
      const ham = typeof veri === 'string' ? { metin: veri } : veri;
      const metin = metinTemizle(ham?.metin, 220);
      if (!metin) {
        yaziTemizle();
        guncelle();
        return;
      }
      const kim = metinTemizle(ham?.kim, 24);
      const sureMs = Number.isFinite(ham?.sureMs)
        ? (ham.sureMs === 0 ? 0 : Math.min(15000, Math.max(2000, Math.round(ham.sureMs))))
        : YAZI_SURE_VARSAYILAN;
      clearTimeout(yaziSaati);
      yaziSaati = undefined;
      yazi = { metin, ...(kim ? { kim } : {}) };
      if (sureMs > 0) {
        yaziSaati = setTimeout(() => {
          yaziSaati = undefined;
          yazi = null;
          guncelle();
        }, sureMs);
      }
      guncelle();
    },
    durum(kod, _yeni) {
      if (!DURUMLAR.includes(kod)) return;
      if (kod === 'uyku' || kod === 'kapali') {
        sesle = false;
        tamIzni = false;
      }
      if (kod !== 'onay') sunucuOnay = false;
      durum = kod;
      guncelle();
    },
    seviye(deger) {
      if (!hazir || !win || win.isDestroyed() || !win.isVisible() || duzen?.sol === null) return;
      const n = Number.isFinite(deger) ? Math.min(1, Math.max(0, deger)) : 0;
      win.webContents.send('nova:kure-ses', n);
    },
    uyandir() {
      if (mod === 'hic') return false;
      sesle = true;
      if (tamEkran()) tamIzni = true;
      gizli = false;
      guncelle();
      durumDegisti?.();
      return true;
    },
    goster() {
      if (mod === 'hic') return false;
      gizli = false;
      guncelle();
      durumDegisti?.();
      return true;
    },
    gizliMi() { return gizli && mod !== 'hic'; },
    etkinMi() { return Boolean(sesle || kart || ozelKart || !['uyku', 'kapali'].includes(durum)); },
    hazir() { if (bekleyen) { komut(bekleyen); bekleyen = undefined; } },
  };
}

module.exports = { kureKur, konum, yerlesim, BOY, HALE, KUTU };
