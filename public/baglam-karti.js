// Sohbetteki bağlam yüzdesine tıklayınca açılan küçük cam kart.
// Uydurma sayı yok: yalnız ölçülen alanlar gösterilir, bilinmeyen alanlarda "veri yok" yazar.

const sayi = new Intl.NumberFormat('tr-TR');

const ALAN_TANIMLARI = [
  ['sistem', 'Sistem', 'var(--r-claude)'],
  ['araclar', 'Araçlar', 'var(--r-amber)'],
  ['sohbet', 'Sohbet', 'var(--r-mavi)'],
  ['girdi', 'Girdi', 'var(--r-mavi)'],
  ['onbellekOkuma', 'Önbellek okuma', 'var(--r-yesil)'],
  ['onbellekYazma', 'Önbellek yazma', 'var(--r-gemini)'],
  ['cikti', 'Çıktı', 'var(--r-gpt)'],
];

function pozitifSayi(deger) {
  return typeof deger === 'number' && Number.isFinite(deger) && deger > 0 ? deger : 0;
}

function sinirla(deger, alt, ust) {
  return Math.max(alt, Math.min(ust, deger));
}

function el(etiket, sinif, metin) {
  const dugum = document.createElement(etiket);
  if (sinif) dugum.className = sinif;
  if (metin !== undefined && metin !== '') dugum.textContent = metin;
  return dugum;
}

/**
 * Bağlam nesnesini cam kartın saf veri modeline dönüştürür.
 */
export function baglamVerisiHazirla(baglam) {
  const pencereTanimli = baglam?.pencere !== undefined && baglam?.pencere !== null;
  const pencere = pozitifSayi(baglam?.pencere);
  const pencereGecersiz = pencereTanimli && !pencere;
  const kullanilanHam = typeof baglam?.kullanilan === 'number' && Number.isFinite(baglam.kullanilan) && baglam.kullanilan >= 0
    ? Math.round(baglam.kullanilan)
    : null;
  if (pencereGecersiz || kullanilanHam === null || (!pencere && kullanilanHam === 0)) {
    return {
      gecerli: false,
      yuzde: null,
      kullanilan: null,
      pencere: null,
      kalan: null,
      kirilimVar: false,
      parcalar: [],
      ozetleme: null,
      baslikYazi: 'Veri yok',
    };
  }

  const kullanilan = kullanilanHam;
  const pencereBiliniyor = pencere > 0;
  const yuzde = pencereBiliniyor ? Math.round((100 * kullanilan) / pencere) : null;
  const kalan = pencereBiliniyor ? Math.max(0, pencere - kullanilan) : null;
  const alanKaynak = (baglam.alanlar && typeof baglam.alanlar === 'object') ? baglam.alanlar : baglam;
  const olculenler = [];
  let olculenToplam = 0;

  for (const [anahtar, ad, renk] of ALAN_TANIMLARI) {
    const deger = Math.round(pozitifSayi(alanKaynak[anahtar]));
    if (!deger) continue;
    olculenler.push({ anahtar, ad, deger, renk });
    olculenToplam += deger;
  }

  const payda = Math.max(pencere || 0, kullanilan, olculenToplam, 1);
  const kirilimVar = olculenler.length > 0;
  const parcalar = [];

  if (kirilimVar) {
    for (const oge of olculenler) {
      parcalar.push({
        ...oge,
        barYuzde: sinirla((100 * oge.deger) / payda, 0, 100),
        oranYuzde: pencereBiliniyor ? Math.round((100 * oge.deger) / pencere) : null,
      });
    }
    const diger = kullanilan - olculenToplam;
    if (diger > 0) {
      parcalar.push({
        anahtar: 'diger',
        ad: 'Diğer ölçülen',
        deger: diger,
        renk: 'var(--m-dolgu-3)',
        barYuzde: sinirla((100 * diger) / payda, 0, 100),
        oranYuzde: pencereBiliniyor ? Math.round((100 * diger) / pencere) : null,
      });
    }
  } else if (kullanilan > 0) {
    parcalar.push({
      anahtar: 'kullanilan',
      ad: 'Kullanılan',
      deger: kullanilan,
      renk: 'var(--r-mavi)',
      barYuzde: sinirla((100 * kullanilan) / payda, 0, 100),
      oranYuzde: yuzde,
    });
  }

  let ozetleme = null;
  const esikHam = baglam.ozetlemeEsigi;
  if (typeof esikHam === 'number' && Number.isFinite(esikHam) && esikHam > 0) {
    if (esikHam <= 1) {
      if (pencereBiliniyor) {
        const esikToken = Math.round(pencere * esikHam);
        const esikYuzde = Math.round((100 * esikToken) / pencere);
        ozetleme = {
          token: esikToken,
          yuzde: esikYuzde,
          cizgiYuzde: sinirla((100 * esikToken) / payda, 0, 100),
          metin: `%${sayi.format(esikYuzde)} (${sayi.format(esikToken)} token)`,
        };
      }
    } else {
      const esikToken = Math.round(esikHam);
      const esikYuzde = pencereBiliniyor ? Math.round((100 * esikToken) / pencere) : null;
      ozetleme = {
        token: esikToken,
        yuzde: esikYuzde,
        cizgiYuzde: pencereBiliniyor ? sinirla((100 * esikToken) / payda, 0, 100) : null,
        metin: esikYuzde !== null
          ? `%${sayi.format(esikYuzde)} (${sayi.format(esikToken)} token)`
          : `${sayi.format(esikToken)} token`,
      };
    }
  }

  return {
    gecerli: true,
    yuzde,
    kullanilan,
    pencere: pencereBiliniyor ? pencere : null,
    kalan,
    kirilimVar,
    parcalar,
    ozetleme,
    baslikYazi: pencereBiliniyor
      ? `${sayi.format(kullanilan)} / ${sayi.format(pencere)} token`
      : `${sayi.format(kullanilan)} token · pencere: veri yok`,
  };
}

/**
 * Bağlam yüzdesi düğmesi ve küçük cam kartı yönetir.
 */
export function baglamKartiKur({ tetik, kart }) {
  if (!tetik || !kart) {
    return { guncelle() {}, ac() {}, kapat() {}, acikMi: () => false };
  }

  let sonBaglam = null;
  let sonImza = '';
  let acik = false;
  let iskeletHazir = false;
  let kapatDugme = null;
  let govde = null;

  function iskeletKur() {
    if (iskeletHazir) return;
    iskeletHazir = true;
    kart.replaceChildren();
    const ust = el('header', 'baglam-kart-ust');
    const baslik = el('h3', 'baglam-kart-baslik', 'Bağlam');
    kapatDugme = el('button', 'baglam-kart-kapat', '×');
    kapatDugme.type = 'button';
    kapatDugme.setAttribute('aria-label', 'Bağlam kartını kapat');
    kapatDugme.addEventListener('click', () => kapat(true));
    ust.append(baslik, kapatDugme);
    govde = el('div', 'baglam-kart-govde');
    kart.append(ust, govde);
  }

  function konumlandir() {
    if (!acik || kart.hidden) return;
    const rect = tetik.getBoundingClientRect?.();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const bosluk = 12;
    const genislik = Math.min(340, vw - bosluk * 2);
    const sol = sinirla(rect.left, bosluk, Math.max(bosluk, vw - genislik - bosluk));
    const ustHam = rect.bottom + 8;
    const kartYukseklik = kart.offsetHeight || 220;
    const ust = Math.min(ustHam, Math.max(bosluk, vh - Math.min(kartYukseklik, vh - bosluk * 2) - bosluk));
    const originX = sinirla(Math.round(rect.left + rect.width / 2 - sol), 16, Math.round(genislik - 16));
    kart.style.left = `${Math.round(sol)}px`;
    kart.style.top = `${Math.round(ust)}px`;
    kart.style.transformOrigin = `${originX}px top`;
    const kalanYukseklik = Math.max(160, vh - ust - bosluk);
    kart.style.maxHeight = `${Math.round(kalanYukseklik)}px`;
  }

  function icerikYaz() {
    iskeletKur();
    const veri = baglamVerisiHazirla(sonBaglam);
    const imza = JSON.stringify(veri);
    if (imza === sonImza && govde.children.length > 0) return;
    sonImza = imza;

    govde.replaceChildren();

    if (!veri.gecerli) {
      govde.append(el('p', 'baglam-kart-bos', 'Bağlam bilgisi: veri yok.'));
      return;
    }

    const ozetSatir = el('div', 'baglam-kart-ozet');
    ozetSatir.append(
      el('strong', 'baglam-kart-yuzde', veri.yuzde !== null ? `%${sayi.format(veri.yuzde)}` : `${sayi.format(veri.kullanilan)} token`),
      el('span', 'baglam-kart-token', veri.baslikYazi),
    );
    govde.append(ozetSatir);

    const barKap = el('div', 'baglam-bar-kap');
    const bar = el('div', 'baglam-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', veri.yuzde !== null ? `Bağlam %${veri.yuzde}: ${veri.baslikYazi}` : `Bağlam: ${veri.baslikYazi}`);
    for (const parca of veri.parcalar) {
      const bolum = el('span', 'baglam-bar-parca');
      bolum.style.width = `${parca.barYuzde}%`;
      bolum.style.background = parca.renk;
      bolum.title = `${parca.ad}: ${sayi.format(parca.deger)} token`;
      bar.append(bolum);
    }
    barKap.append(bar);

    if (veri.ozetleme && veri.ozetleme.cizgiYuzde !== null) {
      const cizgi = el('span', 'baglam-esik-cizgi');
      cizgi.style.left = `${veri.ozetleme.cizgiYuzde}%`;
      cizgi.title = `Özetleme eşiği: ${veri.ozetleme.metin}`;
      cizgi.setAttribute('aria-hidden', 'true');
      barKap.append(cizgi);
    }
    govde.append(barKap);

    const alanListe = el('dl', 'baglam-alanlar');
    if (veri.kirilimVar) {
      for (const parca of veri.parcalar) {
        const satir = el('div', 'baglam-alan-satir');
        const dt = el('dt');
        const nokta = el('i', 'baglam-alan-nokta');
        nokta.style.background = parca.renk;
        nokta.setAttribute('aria-hidden', 'true');
        dt.append(nokta, document.createTextNode(parca.ad));
        const ddMetin = parca.oranYuzde !== null
          ? `${sayi.format(parca.deger)} · %${sayi.format(parca.oranYuzde)}`
          : `${sayi.format(parca.deger)} token`;
        const dd = el('dd', '', ddMetin);
        satir.append(dt, dd);
        alanListe.append(satir);
      }
    } else {
      const satir = el('div', 'baglam-alan-satir');
      satir.append(el('dt', '', 'Alan kırılımı'), el('dd', 'baglam-veri-yok', 'veri yok'));
      alanListe.append(satir);
    }

    const kalanSatir = el('div', 'baglam-alan-satir');
    kalanSatir.append(
      el('dt', '', 'Kalan pencere'),
      el('dd', veri.kalan !== null ? '' : 'baglam-veri-yok', veri.kalan !== null ? `${sayi.format(veri.kalan)} token` : 'veri yok'),
    );
    alanListe.append(kalanSatir);

    const esikSatir = el('div', 'baglam-alan-satir baglam-alan-esik');
    esikSatir.append(
      el('dt', '', 'Özetleme eşiği'),
      el('dd', veri.ozetleme ? '' : 'baglam-veri-yok', veri.ozetleme ? veri.ozetleme.metin : 'veri yok'),
    );
    alanListe.append(esikSatir);

    govde.append(alanListe);
  }

  function ac() {
    if (tetik.hidden) return;
    acik = true;
    icerikYaz();
    kart.hidden = false;
    tetik.setAttribute('aria-expanded', 'true');
    konumlandir();
    kapatDugme?.focus({ preventScroll: true });
  }

  function kapat(odakDondur = false) {
    if (!acik && kart.hidden) return false;
    acik = false;
    kart.hidden = true;
    tetik.setAttribute('aria-expanded', 'false');
    if (odakDondur && !tetik.hidden) tetik.focus({ preventScroll: true });
    return true;
  }

  tetik.addEventListener?.('click', (olay) => {
    olay.stopPropagation?.();
    if (acik) kapat(false);
    else ac();
  });

  globalThis.document?.addEventListener?.('click', (olay) => {
    if (!acik) return;
    const hedef = olay.target;
    if (kart.contains?.(hedef) || tetik.contains?.(hedef)) return;
    kapat(false);
  });

  globalThis.document?.addEventListener?.('keydown', (olay) => {
    if (olay.key === 'Escape' && acik) {
      olay.preventDefault?.();
      olay.stopPropagation?.();
      kapat(true);
    }
  });

  globalThis.window?.addEventListener?.('resize', konumlandir, { passive: true });
  globalThis.window?.addEventListener?.('scroll', konumlandir, { passive: true, capture: true });

  return {
    guncelle(baglam) {
      sonBaglam = baglam || null;
      const veri = baglamVerisiHazirla(sonBaglam);
      tetik.hidden = !veri.gecerli;
      if (veri.gecerli) {
        tetik.textContent = veri.yuzde !== null ? `Bağlam %${sayi.format(veri.yuzde)}` : `Bağlam ${sayi.format(veri.kullanilan)}`;
        tetik.title = veri.baslikYazi;
        if (acik) {
          icerikYaz();
          konumlandir();
        }
      } else {
        kapat(false);
      }
    },
    ac,
    kapat,
    acikMi: () => acik,
  };
}
