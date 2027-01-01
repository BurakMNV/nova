// Analiz ekranının üç ana bölümü: Kullanım, Tüketim ve Kazanç.
// Sözleşme: GET /api/tuketim?aralik=bugun|7|30 ve WS durum.limitler.
// Sunucu verisi yoksa veya null ise "veri yok" yazar, asla 0 uydurmaz. Dolar sayacı yok.

export const SAGLAYICI_SIRASI = ['claude', 'gpt', 'gemini'];
export const SAGLAYICI_ADLARI = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini', neon: 'Gemini' };
export const ARALIKLAR = [
  { id: 'bugun', ad: 'Bugün' },
  { id: '7', ad: '7 gün' },
  { id: '30', ad: '30 gün' },
];

/** Haftalık dolgu haftanın geçen oranını bu puan kadar aşarsa amber tempo uyarısı verilir. */
export const TEMPO_ASIM_ESIGI = 8;
/** Herhangi bir kullanım barı bu yüzdeye ulaşınca amber uyarı rengi alır. */
export const DOLULUK_AMBER_ESIGI = 95;

const TAM_SAYI_BICIMI = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const TEK_ONDALIK_BICIMI = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const IKI_ONDALIK_BICIMI = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const GUN_KISA_BICIMI = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const GUN_ADLI_BICIMI = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
const SAAT_BICIMI = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const SVG_NS = 'http://www.w3.org/2000/svg';

export function saglayiciAnahtari(ajan) {
  const k = String(ajan || '').toLowerCase();
  if (k === 'neon' || k === 'gemini') return 'gemini';
  if (k === 'gpt' || k === 'codex') return 'gpt';
  return 'claude';
}

export function limitAnahtari(saglayici) {
  return saglayici === 'gemini' ? 'neon' : saglayici;
}

export function yuzdeSinirla(deger) {
  if (!Number.isFinite(deger)) return 0;
  return Math.max(0, Math.min(100, deger));
}

export function sayiBicimle(deger) {
  if (deger === null || deger === undefined || !Number.isFinite(deger)) return 'veri yok';
  const mutlak = Math.abs(deger);
  const isaret = deger < 0 ? '-' : '';
  if (mutlak < 1000) return isaret + TAM_SAYI_BICIMI.format(Math.round(mutlak));
  if (mutlak < 1_000_000) {
    const bin = mutlak / 1000;
    const metin = bin >= 100 ? TAM_SAYI_BICIMI.format(Math.round(bin)) : TEK_ONDALIK_BICIMI.format(bin);
    return `${isaret}${metin} bin`;
  }
  if (mutlak < 1_000_000_000) {
    const milyon = mutlak / 1_000_000;
    const metin = milyon >= 100
      ? TAM_SAYI_BICIMI.format(Math.round(milyon))
      : milyon >= 10
        ? TEK_ONDALIK_BICIMI.format(milyon)
        : IKI_ONDALIK_BICIMI.format(milyon);
    return `${isaret}${metin} milyon`;
  }
  const milyar = mutlak / 1_000_000_000;
  const metin = milyar >= 10 ? TEK_ONDALIK_BICIMI.format(milyar) : IKI_ONDALIK_BICIMI.format(milyar);
  return `${isaret}${metin} milyar`;
}

/** Grafik ekseni için kısa biçim: 480 mn, 1,55 mlr (sol eksen kesilmesin). */
export function eksenSayiBicimle(deger) {
  if (deger === null || deger === undefined || !Number.isFinite(deger)) return '';
  const mutlak = Math.abs(deger);
  const isaret = deger < 0 ? '-' : '';
  if (mutlak < 1000) return isaret + TAM_SAYI_BICIMI.format(Math.round(mutlak));
  if (mutlak < 1_000_000) {
    const bin = mutlak / 1000;
    const metin = bin >= 100 ? TAM_SAYI_BICIMI.format(Math.round(bin)) : TEK_ONDALIK_BICIMI.format(bin);
    return `${isaret}${metin} bin`;
  }
  if (mutlak < 1_000_000_000) {
    const milyon = mutlak / 1_000_000;
    const metin = milyon >= 100
      ? TAM_SAYI_BICIMI.format(Math.round(milyon))
      : milyon >= 10
        ? TEK_ONDALIK_BICIMI.format(milyon)
        : IKI_ONDALIK_BICIMI.format(milyon);
    return `${isaret}${metin} mn`;
  }
  const milyar = mutlak / 1_000_000_000;
  const metin = milyar >= 10 ? TEK_ONDALIK_BICIMI.format(milyar) : IKI_ONDALIK_BICIMI.format(milyar);
  return `${isaret}${metin} mlr`;
}

export function tamSayiBicimle(deger) {
  if (deger === null || deger === undefined || !Number.isFinite(deger)) return 'veri yok';
  return TAM_SAYI_BICIMI.format(Math.round(deger));
}

export function sureBicimle(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return 'veri yok';
  if (ms === 0) return '0 dk';
  if (ms < 60_000) {
    const sn = Math.max(1, Math.round(ms / 1000));
    return `${sn} sn`;
  }
  const toplamDk = Math.round(ms / 60_000);
  const sa = Math.floor(toplamDk / 60);
  const dk = toplamDk % 60;
  if (sa === 0) return `${dk} dk`;
  if (dk === 0) return `${sa} sa`;
  return `${sa} sa ${dk} dk`;
}

export function kalanSureBicimle(iso, simdi = Date.now()) {
  if (!iso) return '';
  const hedef = Date.parse(iso);
  if (!Number.isFinite(hedef)) return '';
  const farkMs = hedef - simdi;
  if (farkMs <= 0) return 'şimdi';
  const toplamDk = Math.ceil(farkMs / 60_000);
  if (toplamDk < 60) return `${toplamDk} dk`;
  const toplamSa = Math.floor(toplamDk / 60);
  const dk = toplamDk % 60;
  if (toplamSa < 24) return dk > 0 ? `${toplamSa} sa ${dk} dk` : `${toplamSa} sa`;
  const gun = Math.floor(toplamSa / 24);
  const sa = toplamSa % 24;
  return sa > 0 ? `${gun} gün ${sa} sa` : `${gun} gün`;
}

export function yerelGunTarihi(gunStr) {
  const parca = String(gunStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!parca) return null;
  return new Date(Number(parca[1]), Number(parca[2]) - 1, Number(parca[3]));
}

export function gunKisaEtiketi(gunStr, bugunStr) {
  if (gunStr && bugunStr && gunStr === bugunStr) return 'Bugün';
  const tarih = yerelGunTarihi(gunStr);
  if (!tarih) return String(gunStr || '');
  return GUN_KISA_BICIMI.format(tarih);
}

export function gunUzunEtiketi(gunStr, bugunStr) {
  const tarih = yerelGunTarihi(gunStr);
  if (!tarih) return String(gunStr || '');
  const ad = GUN_ADLI_BICIMI.format(tarih);
  return gunStr === bugunStr ? `Bugün · ${ad}` : ad;
}

export function tempoAsimiMi(kullanilan, gecen) {
  if (!Number.isFinite(kullanilan) || !Number.isFinite(gecen)) return false;
  return yuzdeSinirla(kullanilan) - yuzdeSinirla(gecen) >= TEMPO_ASIM_ESIGI;
}

/**
 * "Şimdi" ve "Sonraki yenilenme" görünümleri için deterministik kullanım modeli çıkarır.
 * Gelecek tüketim tahmini yapılmaz; yalnızca bilinen en yakın yenilenme zamanı uygulanır.
 */
export function kullanimModeliKur(limitler, { mod = 'simdi', simdi = Date.now() } = {}) {
  const kaynak = limitler && typeof limitler === 'object' ? limitler : {};
  const saglayicilar = [];
  const yenilenmeAdaylari = [];

  for (const saglayici of SAGLAYICI_SIRASI) {
    const anahtar = limitAnahtari(saglayici);
    const kayit = kaynak[anahtar] ?? kaynak[saglayici];
    if (!kayit || typeof kayit !== 'object') continue;

    const pencereler = [
      { id: 'bes', ad: '5 saat', kisaAd: '5 saatlik', veri: kayit.bes },
      { id: 'hafta', ad: 'Haftalık', kisaAd: 'haftalık', veri: kayit.hafta },
    ].map(({ id, ad, kisaAd, veri }) => {
      const sifirIso = typeof veri?.sifir === 'string' ? veri.sifir : null;
      const sifirMs = sifirIso ? Date.parse(sifirIso) : NaN;
      const olculdu = Boolean(veri && !veri.okunamadi && Number.isFinite(veri.kullanilan));
      // Saati geçen yüzde eski dönemindir; yeni ölçüm gelene kadar sayı gösterilmez.
      const olcumBekliyor = Boolean(veri?.yenilendi) || (olculdu && sifirMs <= simdi);
      const okunabilir = olculdu && !olcumBekliyor;
      const kullanilan = okunabilir ? Math.round(yuzdeSinirla(veri.kullanilan)) : null;
      const gecen = id === 'hafta' && okunabilir && Number.isFinite(veri.gecen) ? Math.round(yuzdeSinirla(veri.gecen)) : null;
      const bilinenGelecek = Number.isFinite(sifirMs) && sifirMs > simdi;
      if (bilinenGelecek) {
        yenilenmeAdaylari.push({ saglayici, saglayiciAd: SAGLAYICI_ADLARI[saglayici], id, kisaAd, sifirIso, sifirMs });
      }
      return {
        id,
        ad,
        kisaAd,
        okunabilir,
        olcumBekliyor,
        kullanilan,
        gecen,
        sifirIso,
        sifirMs: Number.isFinite(sifirMs) ? sifirMs : null,
        kalanMetin: sifirIso ? kalanSureBicimle(sifirIso, simdi) : '',
      };
    });

    const bilinenGelecekVar = pencereler.some((p) => p.sifirMs !== null && p.sifirMs > simdi);
    let temizNot = typeof kayit.not === 'string' ? kayit.not.trim() : '';
    // Bilinen yenilenme saati varsa çelişen "60 dk sonra açılır" tahminini gösterme.
    if (bilinenGelecekVar && temizNot) {
      temizNot = temizNot.replace(/,?\s*\d+\s*dk\s*sonra\s*açılır/iu, '').trim();
    }

    // "Kotası doldu" notu yenilenen pencereye aitse eskidir; hâlâ dolu bir pencere varsa kalır.
    if (pencereler.some((p) => p.olcumBekliyor) && !pencereler.some((p) => p.kullanilan >= 95)) temizNot = '';

    saglayicilar.push({
      id: saglayici,
      ad: SAGLAYICI_ADLARI[saglayici],
      not: temizNot,
      pencereler,
    });
  }

  let enYakinMs = null;
  let enYakinIso = null;
  for (const aday of yenilenmeAdaylari) {
    if (enYakinMs === null || aday.sifirMs < enYakinMs) {
      enYakinMs = aday.sifirMs;
      enYakinIso = aday.sifirIso;
    }
  }

  const yenilenenAdlar = [];
  const surenLimitler = [];

  for (const s of saglayicilar) {
    for (const p of s.pencereler) {
      const yenilenir = mod === 'sonraki' && enYakinMs !== null && p.sifirMs !== null && p.sifirMs > simdi && p.sifirMs <= enYakinMs + 60_000;
      p.yenilenir = yenilenir;
      p.gorunenYuzde = !p.okunabilir ? null : yenilenir ? 0 : p.kullanilan;
      p.amber = p.gorunenYuzde !== null && !yenilenir && (
        p.gorunenYuzde >= DOLULUK_AMBER_ESIGI
        || (p.id === 'hafta' && tempoAsimiMi(p.gorunenYuzde, p.gecen))
      );
      if (yenilenir) {
        yenilenenAdlar.push(`${s.ad} ${p.kisaAd}`);
      } else if (p.okunabilir && p.kullanilan !== null && p.kullanilan > 0) {
        surenLimitler.push({ etiket: `${s.ad} ${p.kisaAd} (%${p.kullanilan})`, yuzde: p.kullanilan });
      }
    }
  }

  let yenilenmeCumlesi = '';
  if (mod === 'sonraki') {
    if (enYakinMs === null || !yenilenenAdlar.length) {
      yenilenmeCumlesi = 'Bilinen bir sonraki yenilenme zamanı yok; mevcut limitler gösteriliyor.';
    } else {
      const sureMetni = kalanSureBicimle(enYakinIso, simdi);
      const yenilenen = yenilenenAdlar.join(' ve ');
      surenLimitler.sort((a, b) => b.yuzde - a.yuzde);
      const oneCikan = surenLimitler.slice(0, 2).map((x) => x.etiket).join(' ve ');
      const surenKisim = oneCikan
        ? `${oneCikan}${surenLimitler.length > 2 ? ' ile diğer limitler' : ''} sürüyor.`
        : 'diğer limitler mevcut hâliyle sürüyor.';
      yenilenmeCumlesi = `${sureMetni} sonra ${yenilenen} yenilenir; ${surenKisim}`;
    }
  }

  return {
    saglayicilar,
    mod,
    enYakinIso,
    yenilenmeCumlesi,
  };
}

/**
 * Tüketim API verisini güvenli özet alanlarına dönüştürür.
 * null değerler asla 0 sayılmaz; tüm sağlayıcılar null ise toplam da null kalır.
 */
export function tuketimOzetiKur(veri) {
  const sag = veri?.saglayicilar && typeof veri.saglayicilar === 'object' ? veri.saglayicilar : {};
  let olculenSaglayiciSayisi = 0;
  let toplam = 0;
  let girdi = 0;
  let cikti = 0;
  let onbellekOkuma = 0;
  let onbellekYazma = 0;
  let istek = 0;

  const kalemler = SAGLAYICI_SIRASI.map((id) => {
    const k = sag[id];
    const varMi = Boolean(k && typeof k === 'object' && Number.isFinite(k.toplam));
    if (varMi) {
      olculenSaglayiciSayisi += 1;
      toplam += k.toplam;
      girdi += Number.isFinite(k.girdi) ? k.girdi : 0;
      cikti += Number.isFinite(k.cikti) ? k.cikti : 0;
      onbellekOkuma += Number.isFinite(k.onbellekOkuma) ? k.onbellekOkuma : 0;
      onbellekYazma += Number.isFinite(k.onbellekYazma) ? k.onbellekYazma : 0;
      istek += Number.isFinite(k.istek) ? k.istek : 0;
    }
    return {
      id,
      ad: SAGLAYICI_ADLARI[id],
      veri: varMi ? k : null,
      toplam: varMi ? k.toplam : null,
      pay: null,
    };
  });

  const toplamDeger = olculenSaglayiciSayisi > 0 ? toplam : null;
  for (const k of kalemler) {
    if (k.toplam !== null && toplamDeger !== null && toplamDeger > 0) {
      k.pay = (k.toplam / toplamDeger) * 100;
    } else if (k.toplam === 0 && toplamDeger === 0) {
      k.pay = 0;
    }
  }

  const yeniIslenen = olculenSaglayiciSayisi > 0 ? girdi + cikti + onbellekYazma : null;
  const onbellekToplam = olculenSaglayiciSayisi > 0 ? onbellekOkuma : null;
  const kirilimToplam = (yeniIslenen ?? 0) + (onbellekToplam ?? 0);
  const onbellekPayi = kirilimToplam > 0 ? (onbellekOkuma / kirilimToplam) * 100 : null;
  const yeniPayi = kirilimToplam > 0 ? (yeniIslenen / kirilimToplam) * 100 : null;

  return {
    olculenSaglayiciSayisi,
    toplam: toplamDeger,
    girdi: olculenSaglayiciSayisi > 0 ? girdi : null,
    cikti: olculenSaglayiciSayisi > 0 ? cikti : null,
    onbellekOkuma: onbellekToplam,
    onbellekYazma: olculenSaglayiciSayisi > 0 ? onbellekYazma : null,
    yeniIslenen,
    onbellekPayi,
    yeniPayi,
    istek: olculenSaglayiciSayisi > 0 ? istek : null,
    saglayicilar: kalemler,
  };
}

export function gunToplami(gun) {
  if (!gun || typeof gun !== 'object') return null;
  let olculdu = false;
  let toplam = 0;
  for (const id of SAGLAYICI_SIRASI) {
    const v = gun[id];
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      olculdu = true;
      toplam += v;
    }
  }
  return olculdu ? toplam : null;
}

export function xEksenEtiketIndeksleri(gunSayisi, genislik) {
  if (gunSayisi <= 0) return new Set();
  if (gunSayisi === 1) return new Set([0]);
  if (gunSayisi <= 7) {
    if (genislik < 420) return new Set([0, 2, 4, gunSayisi - 1]);
    return new Set(Array.from({ length: gunSayisi }, (_, i) => i));
  }
  const adet = genislik < 440 ? 3 : genislik < 640 ? 5 : 7;
  const secilen = new Set([0, gunSayisi - 1]);
  for (let k = 1; k < adet - 1; k++) {
    secilen.add(Math.round((k * (gunSayisi - 1)) / (adet - 1)));
  }
  return secilen;
}

function el(etiket, sinif = '', metin = '') {
  const d = document.createElement(etiket);
  if (sinif) d.className = sinif;
  if (metin !== '') d.textContent = metin;
  return d;
}

function svgEl(etiket, ozellikler = {}) {
  const d = document.createElementNS(SVG_NS, etiket);
  for (const [k, v] of Object.entries(ozellikler)) {
    if (v !== undefined && v !== null) d.setAttribute(k, String(v));
  }
  return d;
}

function nokta(saglayici) {
  const n = el('span', 'tuketim-nokta');
  n.dataset.saglayici = saglayiciAnahtari(saglayici);
  n.setAttribute('aria-hidden', 'true');
  return n;
}

function oranSinirla(deger) {
  if (!Number.isFinite(deger)) return 0;
  return Math.max(0, Math.min(1, deger));
}

function barOraniYaz(dolguEl, oran, ilkCizim) {
  const hedef = oranSinirla(oran);
  if (ilkCizim && !dolguEl.dataset.animHazir) {
    dolguEl.dataset.animHazir = '1';
    dolguEl.style.setProperty('--oran', '0');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        dolguEl.style.setProperty('--oran', String(hedef));
      });
    } else {
      dolguEl.style.setProperty('--oran', String(hedef));
    }
  } else {
    dolguEl.dataset.animHazir = '1';
    dolguEl.style.setProperty('--oran', String(hedef));
  }
}

function isZamanAraligi(basladi, bitti) {
  const b = Date.parse(basladi);
  const s = Date.parse(bitti);
  if (!Number.isFinite(b) || !Number.isFinite(s)) return 'süre bilinmiyor';
  const sure = sureBicimle(Math.max(0, s - b));
  return `${SAAT_BICIMI.format(b)}–${SAAT_BICIMI.format(s)} · ${sure}`;
}

/**
 * Analiz ekranındaki Kullanım, Tüketim ve Kazanç bölümlerinin kalıcı DOM denetleyicisi.
 * Her WS güncellemesinde DOM'u sökmeden yerinde günceller; bar dolumu yalnız ilk açılışta yumuşak oynar.
 */
export function tuketimKur({ istek, simdiAl = () => Date.now(), taramaAralikMs = 3500 } = {}) {
  const kok = el('div', 'tuketim-kok');
  kok.id = 'tuketim-kok';

  // Durum
  let kullanimMod = 'simdi'; // 'simdi' | 'sonraki'
  let seciliAralik = '7'; // 'bugun' | '7' | '30'
  let tuketimGorunum = 'yeni'; // 'yeni' | 'tumu'
  let sonDurum = null;
  let tuketimVeri = null;
  let yukleniyor = false;
  let hataMesaji = '';
  let aktifIstekNo = 0;
  let acikProjeler = new Set();
  let kirilimAcik = false;
  let kapsamAcik = false;
  let kazancIslerAcik = false;
  let seciliGun = null;
  let grafikGenislik = 0;
  let ilkBarOynadi = false;
  let gorunur = false;
  let taramaZamanlayici = null;
  let geceZamanlayici = null;
  let yuklenenGun = '';
  let boyutIzleyici = null;

  function veriAralikId(veri) {
    const ham = veri?.aralik?.ad;
    if (typeof ham !== 'string') return null;
    const temiz = ham.trim();
    const bulunan = ARALIKLAR.find((a) => a.id === temiz || a.ad === temiz);
    return bulunan ? bulunan.id : temiz;
  }

  function gecerliVeri() {
    if (!tuketimVeri) return null;
    const ad = veriAralikId(tuketimVeri);
    if (ad && ad !== seciliAralik) return null;
    return tuketimVeri;
  }

  // ------------------------------------------------------------------ 1. KULLANIM
  const kullanimBolum = el('section', 'tuketim-bolum');
  kullanimBolum.setAttribute('aria-labelledby', 'tuketim-kullanim-baslik');
  const kullanimBas = el('div', 'tuketim-bolum-bas');
  const kullanimBaslik = el('h3', '', 'Kullanım');
  kullanimBaslik.id = 'tuketim-kullanim-baslik';
  const kullanimSecim = el('div', 'tuketim-secim');
  kullanimSecim.setAttribute('role', 'group');
  kullanimSecim.setAttribute('aria-label', 'Kullanım zamanı');

  const kullanimDugmeleri = new Map();
  for (const [id, ad] of [['simdi', 'Şimdi'], ['sonraki', 'Sonraki yenilenme']]) {
    const dugme = el('button', 'pano-filtre', ad);
    dugme.type = 'button';
    dugme.dataset.kullanimMod = id;
    dugme.setAttribute('aria-pressed', String(id === kullanimMod));
    dugme.addEventListener('click', () => {
      if (kullanimMod === id) return;
      kullanimMod = id;
      for (const [k, d] of kullanimDugmeleri) d.setAttribute('aria-pressed', String(k === kullanimMod));
      kullanimCiz();
    });
    kullanimDugmeleri.set(id, dugme);
    kullanimSecim.append(dugme);
  }
  kullanimBas.append(kullanimBaslik, kullanimSecim);
  const kullanimYuzey = el('div', 'tuketim-yuzey tuketim-kullanim-liste');
  const kullanimNot = el('p', 'tuketim-not');
  kullanimNot.hidden = true;
  kullanimBolum.append(kullanimBas, kullanimYuzey, kullanimNot);

  // Kalıcı kullanım satır önbelleği (barlar her yenilemede sıfırdan oynamaz)
  const kullanimSatirlar = new Map();

  function kullanimSatiriAl(saglayiciId, saglayiciAd) {
    let kayit = kullanimSatirlar.get(saglayiciId);
    if (kayit) return kayit;

    const blok = el('div', 'tuketim-saglayici');
    blok.dataset.saglayici = saglayiciId;
    const baslik = el('div', 'tuketim-saglayici-bas');
    const kim = el('span', 'tuketim-saglayici-ad');
    kim.append(nokta(saglayiciId), el('strong', '', saglayiciAd));
    const altNot = el('span', 'tuketim-saglayici-not');
    baslik.append(kim, altNot);

    const pencereler = {};
    const liste = el('div', 'tuketim-pencere-liste');
    for (const [id, ad] of [['bes', '5 saat'], ['hafta', 'Haftalık']]) {
      const satir = el('div', 'tuketim-bar-satir');
      const etiket = el('span', 'tuketim-bar-etiket', ad);
      const ray = el('div', 'tuketim-bar-ray');
      ray.setAttribute('role', 'meter');
      ray.setAttribute('aria-valuemin', '0');
      ray.setAttribute('aria-valuemax', '100');
      const dolgu = el('span', 'tuketim-bar-dolgu');
      ray.append(dolgu);
      let tempo = null;
      if (id === 'hafta') {
        tempo = el('span', 'tuketim-tempo-cizgi');
        tempo.setAttribute('aria-hidden', 'true');
        tempo.hidden = true;
        ray.append(tempo);
      }
      const deger = el('span', 'tuketim-bar-deger');
      satir.append(etiket, ray, deger);
      liste.append(satir);
      pencereler[id] = { satir, ray, dolgu, tempo, deger };
    }

    blok.append(baslik, liste);
    kayit = { blok, altNot, pencereler };
    kullanimSatirlar.set(saglayiciId, kayit);
    return kayit;
  }

  function kullanimCiz() {
    const model = kullanimModeliKur(sonDurum?.limitler, { mod: kullanimMod, simdi: simdiAl() });
    if (!model.saglayicilar.length) {
      const bosMesaj = sonDurum ? 'Limit verisi yok.' : 'Limit bilgisi bekleniyor.';
      let bosEl = kullanimYuzey.querySelector('.tuketim-bos-satir');
      if (!bosEl || kullanimYuzey.children.length !== 1) {
        bosEl = el('p', 'tuketim-bos-satir', bosMesaj);
        kullanimYuzey.replaceChildren(bosEl);
      } else {
        bosEl.textContent = bosMesaj;
      }
      kullanimNot.hidden = true;
      return;
    }

    const aktifBloklar = [];
    for (const s of model.saglayicilar) {
      const kayit = kullanimSatiriAl(s.id, s.ad);
      kayit.altNot.textContent = s.not;
      kayit.altNot.hidden = !s.not;

      for (const p of s.pencereler) {
        const ui = kayit.pencereler[p.id];
        const oran = p.gorunenYuzde === null ? 0 : p.gorunenYuzde / 100;
        barOraniYaz(ui.dolgu, oran, !ilkBarOynadi);
        ui.dolgu.dataset.amber = String(Boolean(p.amber));
        ui.dolgu.dataset.yenilenir = String(Boolean(p.yenilenir));

        if (ui.tempo) {
          const tempoVar = p.gecen !== null;
          ui.tempo.hidden = !tempoVar;
          if (tempoVar) ui.tempo.style.left = `${yuzdeSinirla(p.gecen)}%`;
        }

        let sagMetin = p.olcumBekliyor ? 'yenilendi, ölçüm bekleniyor' : 'veri yok';
        if (p.gorunenYuzde !== null) {
          if (p.yenilenir) {
            sagMetin = '%0 · yenilenir';
          } else {
            sagMetin = p.kalanMetin ? `%${p.gorunenYuzde} · ${p.kalanMetin}` : `%${p.gorunenYuzde}`;
          }
        }
        ui.deger.textContent = sagMetin;
        ui.deger.dataset.amber = String(Boolean(p.amber));

        ui.ray.setAttribute('aria-valuenow', p.gorunenYuzde === null ? '0' : String(p.gorunenYuzde));
        const tempoEk = p.id === 'hafta' && p.gecen !== null
          ? `, haftanın %${p.gecen}’i geçti${tempoAsimiMi(p.gorunenYuzde, p.gecen) ? ', tempo aşıldı' : ''}`
          : '';
        const dolulukEk = p.gorunenYuzde !== null && p.gorunenYuzde >= DOLULUK_AMBER_ESIGI
          ? (p.gorunenYuzde >= 100 ? ', limit doldu' : ', limite yakın')
          : '';
        ui.ray.setAttribute('aria-label', `${s.ad} ${p.ad} kullanımı`);
        ui.ray.setAttribute('aria-valuetext', `${sagMetin}${dolulukEk}${tempoEk}`);
      }
      aktifBloklar.push(kayit.blok);
    }

    // Yalnızca sırası ya da üyeleri değiştiyse DOM çocuklarını eşitle; aynı düğümleri söküp takma.
    const ayni = kullanimYuzey.children.length === aktifBloklar.length
      && aktifBloklar.every((b, i) => kullanimYuzey.children[i] === b);
    if (!ayni) kullanimYuzey.replaceChildren(...aktifBloklar);

    kullanimNot.textContent = model.yenilenmeCumlesi;
    kullanimNot.hidden = !model.yenilenmeCumlesi;
  }

  // ------------------------------------------------------------------ 2. TÜKETİM
  const tuketimBolum = el('section', 'tuketim-bolum');
  tuketimBolum.setAttribute('aria-labelledby', 'tuketim-token-baslik');
  const tuketimBas = el('div', 'tuketim-bolum-bas');
  const tuketimBaslik = el('h3', '', 'Tüketim');
  tuketimBaslik.id = 'tuketim-token-baslik';
  const aralikSecim = el('div', 'tuketim-secim');
  aralikSecim.setAttribute('role', 'group');
  aralikSecim.setAttribute('aria-label', 'Tüketim zaman aralığı');

  const aralikDugmeleri = new Map();
  for (const { id, ad } of ARALIKLAR) {
    const dugme = el('button', 'pano-filtre', ad);
    dugme.type = 'button';
    dugme.dataset.aralik = id;
    dugme.setAttribute('aria-pressed', String(id === seciliAralik));
    dugme.addEventListener('click', () => {
      if (seciliAralik === id) return;
      seciliAralik = id;
      seciliGun = null;
      for (const [k, d] of aralikDugmeleri) d.setAttribute('aria-pressed', String(k === seciliAralik));
      yukle();
    });
    aralikDugmeleri.set(id, dugme);
    aralikSecim.append(dugme);
  }
  tuketimBas.append(tuketimBaslik, aralikSecim);

  // Tarama çizgisi
  const taramaSeridi = el('div', 'tuketim-tarama');
  taramaSeridi.setAttribute('role', 'status');
  taramaSeridi.setAttribute('aria-live', 'polite');
  taramaSeridi.hidden = true;
  const taramaMetin = el('span', 'tuketim-tarama-metin');
  const taramaRay = el('span', 'tuketim-tarama-ray');
  const taramaDolgu = el('span', 'tuketim-tarama-dolgu');
  taramaRay.append(taramaDolgu);
  taramaSeridi.append(taramaMetin, taramaRay);

  // Tüketim ana yüzeyi
  const tuketimYuzey = el('div', 'tuketim-yuzey tuketim-icerik');
  tuketimBolum.append(tuketimBas, taramaSeridi, tuketimYuzey);

  // ------------------------------------------------------------------ 3. KAZANÇ
  const kazancBolum = el('section', 'tuketim-bolum');
  kazancBolum.setAttribute('aria-labelledby', 'tuketim-kazanc-baslik');
  const kazancBas = el('div', 'tuketim-bolum-bas');
  const kazancBaslik = el('h3', '', 'Kazanç');
  kazancBaslik.id = 'tuketim-kazanc-baslik';
  const kazancKapsam = el('span', 'tuketim-kapsam');
  kazancBas.append(kazancBaslik, kazancKapsam);
  const kazancYuzey = el('div', 'tuketim-yuzey tuketim-kazanc');
  kazancBolum.append(kazancBas, kazancYuzey);

  kok.append(kullanimBolum, tuketimBolum, kazancBolum);

  // ------------------------------------------------------------------ TÜKETİM ÇİZİMİ
  function gunAyrintiYaz(hedef, gun, bugunStr) {
    hedef.replaceChildren();
    if (!gun) {
      hedef.append(el('span', 'tuketim-grafik-ipucu', 'Günün sayılarını görmek için bir çubuğa dokun ya da üstüne gel.'));
      return;
    }
    const toplam = gunToplami(gun);
    hedef.append(
      el('strong', 'tuketim-grafik-tarih', gunUzunEtiketi(gun.gun, bugunStr)),
      el('span', 'tuketim-grafik-toplam', toplam === null ? 'veri yok' : sayiBicimle(toplam)),
    );
    const detay = el('span', 'tuketim-grafik-saglayicilar');
    for (const id of SAGLAYICI_SIRASI) {
      const oge = el('span', 'tuketim-grafik-kalem');
      oge.append(nokta(id), document.createTextNode(`${SAGLAYICI_ADLARI[id]} ${sayiBicimle(gun[id])}`));
      detay.append(oge);
    }
    hedef.append(detay);
  }

  function gunlukGrafikOlustur(gunler, bugunStr, { baslikEk = '', yeniSecili = false, gorunumSecici = null } = {}) {
    const sarma = el('div', 'tuketim-grafik-bolum');
    const ust = el('div', 'tuketim-grafik-ust');
    ust.append(el('h4', '', baslikEk ? `Günlük tüketim · ${baslikEk}` : 'Günlük tüketim'));
    const sagArac = el('div', 'tuketim-grafik-arac');
    if (gorunumSecici) sagArac.append(gorunumSecici);
    const lejant = el('div', 'tuketim-lejant');
    for (const id of SAGLAYICI_SIRASI) {
      const oge = el('span');
      oge.append(nokta(id), document.createTextNode(SAGLAYICI_ADLARI[id]));
      lejant.append(oge);
    }
    sagArac.append(lejant);
    ust.append(sagArac);
    sarma.append(ust);

    const ayrinti = el('div', 'tuketim-grafik-ayrinti');
    ayrinti.setAttribute('role', 'status');
    ayrinti.setAttribute('aria-live', 'polite');

    if (!Array.isArray(gunler) || !gunler.length) {
      sarma.append(el('p', 'tuketim-bos-ic', 'Bu aralıkta günlük ölçüm yok.'));
      return sarma;
    }

    const genislik = Math.max(280, Math.round(grafikGenislik || tuketimYuzey.clientWidth - 36 || 680));
    const yukseklik = genislik < 480 ? 168 : 186;
    const gunToplamlari = gunler.map((g) => gunToplami(g));
    const enYuksek = Math.max(0, ...gunToplamlari.map((v) => v ?? 0));
    const tavan = enYuksek > 0 ? enYuksek * 1.12 : 1;
    const adimlar = enYuksek > 0 ? [0, 0.5, 1] : [0];
    const eksenEtiketleri = adimlar.map((oran) => (oran === 0 ? '0' : eksenSayiBicimle(oran * tavan)));
    const enUzunEtiket = Math.max(1, ...eksenEtiketleri.map((m) => m.length));
    // Sol eksen yazısı kaç haneli olursa olsun (480 mn, 1,55 mlr) kesilmeyecek kadar pay bırak.
    const sol = Math.max(58, Math.ceil(enUzunEtiket * 8.6) + 16);
    const sag = 12;
    const ustBos = 16;
    const altBos = 30;
    const icW = Math.max(120, genislik - sol - sag);
    const icH = yukseklik - ustBos - altBos;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${genislik} ${yukseklik}`,
      class: 'tuketim-svg',
      role: 'img',
      'aria-label': `Günlük token tüketimi (${yeniSecili ? 'yeni işlenen' : 'önbellek dahil'}), ${gunler.length} gün`,
    });

    // Yatay kılavuz çizgileri ve Y ekseni (en az 13px)
    adimlar.forEach((oran, idx) => {
      const y = ustBos + icH - oran * icH;
      svg.append(svgEl('line', {
        x1: sol,
        y1: y.toFixed(1),
        x2: genislik - sag,
        y2: y.toFixed(1),
        class: oran === 0 ? 'tuketim-eksen-taban' : 'tuketim-eksen-cizgi',
      }));
      const etiket = svgEl('text', {
        x: sol - 8,
        y: (y + 4.5).toFixed(1),
        'text-anchor': 'end',
        class: 'tuketim-eksen-yazi',
      });
      etiket.textContent = eksenEtiketleri[idx];
      svg.append(etiket);
    });

    const slot = icW / gunler.length;
    const cubukW = gunler.length === 1
      ? Math.min(28, slot * 0.22)
      : gunler.length <= 7
        ? Math.max(8, Math.min(18, slot * 0.34))
        : Math.max(4, Math.min(11, slot * 0.56));
    const etiketIndeksleri = xEksenEtiketIndeksleri(gunler.length, genislik);
    const aktifGunBul = () => {
      if (seciliGun) {
        const bulunan = gunler.find((g) => g.gun === seciliGun);
        if (bulunan) return bulunan;
      }
      for (let i = gunler.length - 1; i >= 0; i--) {
        if ((gunToplamlari[i] ?? 0) > 0) return gunler[i];
      }
      return gunler[gunler.length - 1];
    };

    const sutunGruplari = [];
    const vurgula = (gun) => {
      seciliGun = gun?.gun ?? null;
      for (const { gun: g, arka } of sutunGruplari) {
        arka.setAttribute('data-secili', String(g.gun === seciliGun));
      }
      gunAyrintiYaz(ayrinti, gun, bugunStr);
    };

    gunler.forEach((g, i) => {
      const cx = sol + slot * i + slot / 2;
      const grup = svgEl('g', {
        class: 'tuketim-gun-sutun',
        tabindex: '0',
        role: 'button',
        'aria-label': `${gunUzunEtiketi(g.gun, bugunStr)}: ${gunToplamlari[i] === null ? 'veri yok' : sayiBicimle(gunToplamlari[i])}, Claude ${sayiBicimle(g.claude)}, GPT ${sayiBicimle(g.gpt)}, Gemini ${sayiBicimle(g.gemini)}`,
      });

      const arka = svgEl('rect', {
        x: (sol + slot * i + 1).toFixed(1),
        y: ustBos,
        width: Math.max(4, slot - 2).toFixed(1),
        height: icH,
        rx: '6',
        class: 'tuketim-gun-arka',
        'data-secili': 'false',
      });
      grup.append(arka);

      const toplam = gunToplamlari[i];
      if (toplam && toplam > 0 && enYuksek > 0) {
        let tabanY = ustBos + icH;
        const doluParcalar = SAGLAYICI_SIRASI
          .map((id) => ({ id, deger: Number.isFinite(g[id]) && g[id] > 0 ? g[id] : 0 }))
          .filter((p) => p.deger > 0);

        doluParcalar.forEach((p, idx) => {
          const hamH = (p.deger / tavan) * icH;
          const h = Math.max(3, hamH);
          tabanY -= h;
          const ustParca = idx === doluParcalar.length - 1;
          grup.append(svgEl('rect', {
            x: (cx - cubukW / 2).toFixed(1),
            y: Math.max(ustBos, tabanY).toFixed(1),
            width: cubukW.toFixed(1),
            height: Math.max(2, ustParca ? h : h - 1).toFixed(1),
            rx: ustParca ? '3' : '1.5',
            class: 'tuketim-gun-bar',
            'data-saglayici': p.id,
          }));
        });
      } else {
        // Boş ya da veri yok günler: tabanda sakin ince iz
        grup.append(svgEl('rect', {
          x: (cx - Math.min(cubukW, 6) / 2).toFixed(1),
          y: (ustBos + icH - 2).toFixed(1),
          width: Math.min(cubukW, 6).toFixed(1),
          height: '2',
          rx: '1',
          class: 'tuketim-gun-bos-iz',
        }));
      }

      if (etiketIndeksleri.has(i)) {
        const anchor = i === 0 && gunler.length > 7 ? 'start' : i === gunler.length - 1 && gunler.length > 7 ? 'end' : 'middle';
        const xKonum = anchor === 'start' ? sol : anchor === 'end' ? genislik - sag : cx;
        const xYazi = svgEl('text', {
          x: xKonum.toFixed(1),
          y: (yukseklik - 8).toFixed(1),
          'text-anchor': anchor,
          class: g.gun === bugunStr ? 'tuketim-eksen-yazi bugun' : 'tuketim-eksen-yazi',
        });
        xYazi.textContent = gunKisaEtiketi(g.gun, bugunStr);
        svg.append(xYazi);
      }

      grup.addEventListener('pointerenter', () => vurgula(g));
      grup.addEventListener('click', () => vurgula(g));
      grup.addEventListener('focus', () => vurgula(g));
      grup.addEventListener('keydown', (olay) => {
        if (olay.key === 'Enter' || olay.key === ' ') {
          olay.preventDefault();
          vurgula(g);
        } else if (olay.key === 'ArrowRight' && sutunGruplari[i + 1]) {
          olay.preventDefault();
          sutunGruplari[i + 1].grup.focus();
        } else if (olay.key === 'ArrowLeft' && sutunGruplari[i - 1]) {
          olay.preventDefault();
          sutunGruplari[i - 1].grup.focus();
        }
      });

      sutunGruplari.push({ gun: g, grup, arka });
      svg.append(grup);
    });

    const baslangic = aktifGunBul();
    vurgula(baslangic);

    const grafikKutu = el('div', 'tuketim-grafik-kutu');
    grafikKutu.append(svg);
    sarma.append(ayrinti, grafikKutu);
    return sarma;
  }

  function kirilimIcerigiOlustur(ozet, modeller) {
    const ic = el('div', 'tuketim-kirilim-ic');

    // Girdi / çıktı / önbelleğe yazılan (yeni işlenen) ve önbellekten okunan (ayrı ton)
    const dortlu = el('div', 'tuketim-dortlu');
    const kalemler = [
      { ad: 'Girdi (önbelleksiz)', deger: ozet.girdi, ton: 'yeni' },
      { ad: 'Çıktı', deger: ozet.cikti, ton: 'yeni' },
      { ad: 'Önbelleğe yazılan', deger: ozet.onbellekYazma, ton: 'yeni' },
      { ad: 'Önbellekten okunan', deger: ozet.onbellekOkuma, ton: 'onbellek' },
    ];
    for (const k of kalemler) {
      const satir = el('div', 'tuketim-kirilim-kalem');
      satir.dataset.ton = k.ton;
      const ust = el('span', 'tuketim-kirilim-ad');
      const iz = el('span', 'tuketim-ton-iz');
      iz.dataset.ton = k.ton;
      iz.setAttribute('aria-hidden', 'true');
      ust.append(iz, document.createTextNode(k.ad));
      const deger = el('strong', 'tuketim-kirilim-deger', sayiBicimle(k.deger));
      if (k.deger !== null) deger.title = `${tamSayiBicimle(k.deger)} token`;
      satir.append(ust, deger);
      dortlu.append(satir);
    }
    ic.append(dortlu);

    // Modeller listesi
    const modelBaslik = el('h5', 'tuketim-alt-baslik', 'Modeller');
    ic.append(modelBaslik);

    if (!Array.isArray(modeller) || !modeller.length) {
      ic.append(el('p', 'tuketim-bos-ic', 'Model kırılımı verisi yok.'));
      return ic;
    }

    const modelListe = el('div', 'tuketim-model-liste');
    const enBuyukModel = Math.max(1, ...modeller.map((m) => (Number.isFinite(m.toplam) ? m.toplam : 0)));
    for (const m of modeller) {
      const satir = el('div', 'tuketim-model-satir');
      const ust = el('div', 'tuketim-model-ust');
      const kim = el('span', 'tuketim-model-ad');
      const sAnahtar = saglayiciAnahtari(m.saglayici);
      const adEl = el('span', 'tuketim-kes', m.model || 'Bilinmeyen model');
      adEl.title = m.model || '';
      kim.append(nokta(sAnahtar), adEl);
      const toplamEl = el('span', 'tuketim-model-toplam', sayiBicimle(m.toplam));
      if (Number.isFinite(m.toplam)) toplamEl.title = `${tamSayiBicimle(m.toplam)} token`;
      ust.append(kim, toplamEl);

      // İki tonlu çubuk: yeni işlenen vs önbellekten okunan
      const yeni = (Number.isFinite(m.girdi) ? m.girdi : 0)
        + (Number.isFinite(m.cikti) ? m.cikti : 0)
        + (Number.isFinite(m.onbellekYazma) ? m.onbellekYazma : 0);
      const onb = Number.isFinite(m.onbellekOkuma) ? m.onbellekOkuma : 0;
      const bar = el('div', 'tuketim-iki-ton-bar');
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', `${m.model}: yeni işlenen ${sayiBicimle(yeni)}, önbellekten okunan ${sayiBicimle(onb)}`);
      const yeniParca = el('span', 'tuketim-ton-parca');
      yeniParca.dataset.ton = 'yeni';
      yeniParca.style.width = `${(yeni / enBuyukModel) * 100}%`;
      const onbParca = el('span', 'tuketim-ton-parca');
      onbParca.dataset.ton = 'onbellek';
      onbParca.style.width = `${(onb / enBuyukModel) * 100}%`;
      bar.append(yeniParca, onbParca);

      const alt = el('div', 'tuketim-model-alt');
      alt.textContent = `Girdi ${sayiBicimle(m.girdi)} · Çıktı ${sayiBicimle(m.cikti)} · Önb. okuma ${sayiBicimle(m.onbellekOkuma)} · Önb. yazma ${sayiBicimle(m.onbellekYazma)}`;
      satir.append(ust, bar, alt);
      modelListe.append(satir);
    }
    ic.append(modelListe);
    return ic;
  }

  function tuketimCiz() {
    const veri = gecerliVeri();
    // Tarama durumu şeridi
    const tarama = veri?.tarama;
    if (tarama?.durum === 'taraniyor') {
      const islenen = Number.isFinite(tarama.islenen) ? tarama.islenen : 0;
      const toplam = Number.isFinite(tarama.toplam) ? tarama.toplam : 0;
      taramaMetin.textContent = toplam > 0
        ? `Geçmiş okunuyor · ${islenen}/${toplam} dosya`
        : 'Geçmiş okunuyor…';
      barOraniYaz(taramaDolgu, toplam > 0 ? islenen / toplam : 0.12, false);
      taramaSeridi.hidden = false;
    } else {
      taramaSeridi.hidden = true;
    }

    // Hata durumu (hiç veri yoksa)
    if (hataMesaji && !veri) {
      const kutu = el('div', 'tuketim-hata-kutu');
      kutu.append(el('p', 'tuketim-hata-metin', hataMesaji));
      const yeniden = el('button', 'pano-dugme', 'Yeniden dene');
      yeniden.type = 'button';
      yeniden.addEventListener('click', () => yukle());
      kutu.append(yeniden);
      tuketimYuzey.replaceChildren(kutu);
      return;
    }

    // İlk yüklenme
    if (yukleniyor && !veri) {
      tuketimYuzey.replaceChildren(el('p', 'tuketim-bos-satir', 'Tüketim verisi okunuyor…'));
      return;
    }

    if (!veri) {
      tuketimYuzey.replaceChildren(el('p', 'tuketim-bos-satir', 'Bu aralık için tüketim verisi yok.'));
      return;
    }

    const parca = document.createDocumentFragment();

    // Kısmi tarama hatası varsa sakin uyarı satırı
    if (tarama?.durum === 'hata' || hataMesaji) {
      const uyari = el('div', 'tuketim-uyari-satir');
      uyari.append(el('span', '', hataMesaji || 'Bazı geçmiş dosyaları okunamadı; okunan kadarı gösteriliyor.'));
      const dene = el('button', 'pano-dugme', 'Yeniden dene');
      dene.type = 'button';
      dene.addEventListener('click', () => yukle());
      uyari.append(dene);
      parca.append(uyari);
    }

    const ozet = tuketimOzetiKur(veri);

    // Üst özet: büyük sayı "Yeni işlenen", yanında "Önbellekten okunan", toplam küçük
    const ozetBlok = el('div', 'tuketim-ozet');
    const toplamSatir = el('div', 'tuketim-toplam-satir');
    const toplamSol = el('div', 'tuketim-toplam-sol');
    const yeniBas = el('span', 'tuketim-ton-bas');
    const yeniIz = el('span', 'tuketim-ton-iz');
    yeniIz.dataset.ton = 'yeni';
    yeniIz.setAttribute('aria-hidden', 'true');
    yeniBas.append(yeniIz, document.createTextNode('Yeni işlenen'));
    const buyuk = el('strong', 'tuketim-buyuk', sayiBicimle(ozet.yeniIslenen));
    if (ozet.yeniIslenen !== null) buyuk.title = `${tamSayiBicimle(ozet.yeniIslenen)} token`;
    toplamSol.append(yeniBas, buyuk);
    toplamSatir.append(toplamSol);

    // İkinci sayı: Önbellekten okunan · küçük bilgi: Toplam
    const tonOzet = el('div', 'tuketim-ton-ozet');
    const onbKalem = el('div', 'tuketim-ton-kalem');
    const onbBas = el('span', 'tuketim-ton-bas');
    const onbIz = el('span', 'tuketim-ton-iz');
    onbIz.dataset.ton = 'onbellek';
    onbIz.setAttribute('aria-hidden', 'true');
    onbBas.append(onbIz, document.createTextNode('Önbellekten okunan'));
    const onbMetin = ozet.onbellekOkuma === null
      ? 'veri yok'
      : ozet.onbellekPayi !== null
        ? `${sayiBicimle(ozet.onbellekOkuma)} (%${Math.round(ozet.onbellekPayi)})`
        : sayiBicimle(ozet.onbellekOkuma);
    const onbDeger = el('strong', 'tuketim-ton-ikinci', onbMetin);
    if (ozet.onbellekOkuma !== null) onbDeger.title = `${tamSayiBicimle(ozet.onbellekOkuma)} token`;
    onbKalem.append(onbBas, onbDeger);
    tonOzet.append(onbKalem);

    if (ozet.toplam !== null) {
      const toplamKucuk = el('div', 'tuketim-ton-kalem');
      const toplamDegerEl = el('span', 'tuketim-toplam-kucuk', sayiBicimle(ozet.toplam));
      toplamDegerEl.title = `${tamSayiBicimle(ozet.toplam)} token`;
      toplamKucuk.append(
        el('span', 'tuketim-ton-bas', 'Toplam (önbellek dahil)'),
        toplamDegerEl,
      );
      tonOzet.append(toplamKucuk);
    }
    toplamSatir.append(tonOzet);
    ozetBlok.append(toplamSatir);

    // Yeni işlenen / Önbellekten okunan iki tonlu ince bar
    if (ozet.toplam !== null && ozet.toplam > 0) {
      const ayrimRay = el('div', 'tuketim-iki-ton-bar buyuk');
      ayrimRay.setAttribute('role', 'img');
      ayrimRay.setAttribute('aria-label', `Yeni işlenen %${Math.round(ozet.yeniPayi ?? 0)}, önbellekten okunan %${Math.round(ozet.onbellekPayi ?? 0)}`);
      const yParca = el('span', 'tuketim-ton-parca');
      yParca.dataset.ton = 'yeni';
      yParca.style.width = `${ozet.yeniPayi ?? 0}%`;
      const oParca = el('span', 'tuketim-ton-parca');
      oParca.dataset.ton = 'onbellek';
      oParca.style.width = `${ozet.onbellekPayi ?? 0}%`;
      ayrimRay.append(yParca, oParca);
      ozetBlok.append(ayrimRay);
    }

    // Sağlayıcı pay barı + 3 sağlayıcı sütunu
    const payRay = el('div', 'tuketim-pay-ray');
    payRay.setAttribute('role', 'img');
    payRay.setAttribute('aria-label', ozet.saglayicilar.map((s) => `${s.ad} ${s.toplam === null ? 'veri yok' : sayiBicimle(s.toplam)}`).join(', '));
    for (const s of ozet.saglayicilar) {
      if (!s.pay || s.pay <= 0) continue;
      const dilim = el('span', 'tuketim-pay-dilim');
      dilim.dataset.saglayici = s.id;
      dilim.style.width = `${s.pay}%`;
      payRay.append(dilim);
    }
    ozetBlok.append(payRay);

    const sagGrid = el('div', 'tuketim-saglayici-paylar');
    for (const s of ozet.saglayicilar) {
      const kutu = el('div', 'tuketim-pay-kalem');
      if (s.toplam === null) kutu.dataset.bos = 'true';
      const bas = el('span', 'tuketim-pay-ad');
      bas.append(nokta(s.id), document.createTextNode(s.ad));
      const deger = el('strong', 'tuketim-pay-sayi', sayiBicimle(s.toplam));
      if (s.toplam !== null) deger.title = `${tamSayiBicimle(s.toplam)} token`;
      const payYazi = s.pay === null ? '' : `%${Math.round(s.pay)}`;
      const birim = s.id === 'gemini' ? 'şerit' : 'istek';
      const istekYazi = s.veri && Number.isFinite(s.veri.istek) ? `${tamSayiBicimle(s.veri.istek)} ${birim}` : '';
      const alt = el('span', 'tuketim-pay-alt', [payYazi, istekYazi].filter(Boolean).join(' · ') || (s.toplam === null ? 'ölçüm yok' : ''));
      kutu.append(bas, deger, alt);
      sagGrid.append(kutu);
    }
    ozetBlok.append(sagGrid);
    parca.append(ozetBlok);

    // Yeni işlenen / Önbellek dahil görünüm seçici (günlük grafik ve projeler için)
    const yeniVeriVar = Array.isArray(veri.gunlerYeni) && Array.isArray(veri.projelerYeni);
    const yeniSecili = yeniVeriVar && tuketimGorunum === 'yeni';
    let gorunumSecici = null;
    if (yeniVeriVar) {
      gorunumSecici = el('div', 'tuketim-secim');
      gorunumSecici.setAttribute('role', 'group');
      gorunumSecici.setAttribute('aria-label', 'Grafik ve proje ölçümü');
      for (const [id, ad] of [['yeni', 'Yeni işlenen'], ['tumu', 'Önbellek dahil']]) {
        const d = el('button', 'pano-filtre', ad);
        d.type = 'button';
        d.dataset.tuketimGorunum = id;
        d.setAttribute('aria-pressed', String(tuketimGorunum === id));
        d.addEventListener('click', () => {
          if (tuketimGorunum === id) return;
          tuketimGorunum = id;
          tuketimCiz();
        });
        gorunumSecici.append(d);
      }
    }

    // Gün gün yığılmış ince çubuk grafik (SVG)
    const bugunStr = veri?.aralik?.bit ? String(veri.aralik.bit).slice(0, 10) : '';
    const gosterilenGunler = yeniSecili ? veri.gunlerYeni : veri.gunler;
    parca.append(gunlukGrafikOlustur(gosterilenGunler, bugunStr, {
      baslikEk: yeniVeriVar ? (yeniSecili ? 'yeni işlenen' : 'önbellek dahil') : '',
      yeniSecili,
      gorunumSecici,
    }));

    // Proje listesi (yatay barlar + açılır ayrıntı)
    const projeBolum = el('div', 'tuketim-alt-bolum');
    projeBolum.append(el('h4', '', yeniVeriVar ? (yeniSecili ? 'Projeler · yeni işlenen' : 'Projeler · önbellek dahil') : 'Projeler'));
    const projeler = Array.isArray(yeniSecili ? veri.projelerYeni : veri.projeler)
      ? (yeniSecili ? veri.projelerYeni : veri.projeler)
      : [];
    if (!projeler.length) {
      projeBolum.append(el('p', 'tuketim-bos-ic', 'Bu aralıkta proje tüketimi yok.'));
    } else {
      const enYuksekProje = Math.max(1, ...projeler.map((p) => (Number.isFinite(p.toplam) ? p.toplam : 0)));
      const projeListe = el('div', 'tuketim-proje-liste');
      for (const p of projeler) {
        const acik = acikProjeler.has(p.ad);
        const sarmal = el('div', 'tuketim-proje-oge');
        const dugme = el('button', 'tuketim-proje-satir');
        dugme.type = 'button';
        dugme.setAttribute('aria-expanded', String(acik));
        dugme.title = p.ad;

        const adKutu = el('span', 'tuketim-proje-ad');
        const ok = el('span', 'tuketim-ok', '▸');
        ok.setAttribute('aria-hidden', 'true');
        const adMetin = el('span', 'tuketim-kes', p.ad);
        adKutu.append(ok, adMetin);

        const ray = el('span', 'tuketim-proje-ray');
        ray.setAttribute('role', 'meter');
        ray.setAttribute('aria-valuemin', '0');
        ray.setAttribute('aria-valuemax', String(enYuksekProje));
        ray.setAttribute('aria-valuenow', String(Number.isFinite(p.toplam) ? p.toplam : 0));
        ray.setAttribute('aria-label', `${p.ad} tüketimi`);
        ray.setAttribute('aria-valuetext', sayiBicimle(p.toplam));

        const projeToplam = Number.isFinite(p.toplam) ? p.toplam : 0;
        const dolguSar = el('span', 'tuketim-proje-dolgu');
        barOraniYaz(dolguSar, enYuksekProje > 0 ? projeToplam / enYuksekProje : 0, !ilkBarOynadi);
        if (projeToplam > 0) {
          for (const id of SAGLAYICI_SIRASI) {
            const pay = Number.isFinite(p[id]) && p[id] > 0 ? (p[id] / projeToplam) * 100 : 0;
            if (pay <= 0) continue;
            const dilim = el('span', 'tuketim-proje-dilim');
            dilim.dataset.saglayici = id;
            dilim.style.width = `${pay}%`;
            dolguSar.append(dilim);
          }
        }
        ray.append(dolguSar);

        const sayi = el('span', 'tuketim-proje-sayi', sayiBicimle(p.toplam));
        if (Number.isFinite(p.toplam)) sayi.title = `${tamSayiBicimle(p.toplam)} token`;
        dugme.append(adKutu, ray, sayi);

        const ayrintiSar = el('div', 'tuketim-acilir');
        ayrintiSar.dataset.acik = String(acik);
        const ayrintiIc = el('div', 'tuketim-acilir-ic');
        const projeDetay = el('div', 'tuketim-proje-detay');
        for (const id of SAGLAYICI_SIRASI) {
          const olculdu = Boolean(veri.saglayicilar?.[id]);
          const deger = p[id];
          if (!olculdu || deger === null || deger === undefined) {
            const satir = el('span', 'tuketim-proje-detay-kalem');
            satir.append(nokta(id), document.createTextNode(`${SAGLAYICI_ADLARI[id]}: veri yok`));
            projeDetay.append(satir);
            continue;
          }
          // 0 olan sağlayıcı ayrıntıda yazılmaz.
          if (!Number.isFinite(deger) || deger <= 0) continue;
          const satir = el('span', 'tuketim-proje-detay-kalem');
          satir.append(nokta(id), document.createTextNode(`${SAGLAYICI_ADLARI[id]}: ${sayiBicimle(deger)}`));
          projeDetay.append(satir);
        }
        if (p.girdi !== undefined || p.cikti !== undefined || p.onbellekOkuma !== undefined || p.onbellekYazma !== undefined) {
          const tipSatir = el('div', 'tuketim-proje-tip-satir');
          tipSatir.textContent = `Girdi ${sayiBicimle(p.girdi)} · Çıktı ${sayiBicimle(p.cikti)} · Önbellekten okunan ${sayiBicimle(p.onbellekOkuma)} · Önbelleğe yazılan ${sayiBicimle(p.onbellekYazma)}`;
          projeDetay.append(tipSatir);
        }
        ayrintiIc.append(projeDetay);
        ayrintiSar.append(ayrintiIc);

        dugme.addEventListener('click', () => {
          const yeni = !acikProjeler.has(p.ad);
          if (yeni) acikProjeler.add(p.ad);
          else acikProjeler.delete(p.ad);
          dugme.setAttribute('aria-expanded', String(yeni));
          ayrintiSar.dataset.acik = String(yeni);
        });

        sarmal.append(dugme, ayrintiSar);
        projeListe.append(sarmal);
      }
      projeBolum.append(projeListe);
    }
    parca.append(projeBolum);

    // Açılır ayrıntı: girdi / çıktı / önbellekten okunan / önbelleğe yazılan ve modeller
    const kirilimBolum = el('div', 'tuketim-alt-bolum');
    const kirilimTetik = el('button', 'tuketim-acilir-tetik');
    kirilimTetik.type = 'button';
    kirilimTetik.setAttribute('aria-expanded', String(kirilimAcik));
    const tetikSol = el('span', 'tuketim-tetik-sol');
    const tetikOk = el('span', 'tuketim-ok', '▸');
    tetikOk.setAttribute('aria-hidden', 'true');
    const modelSayisi = Array.isArray(veri.modeller) ? veri.modeller.length : 0;
    tetikSol.append(tetikOk, document.createTextNode('Girdi, çıktı, önbellek ve modeller'));
    const tetikSag = el('span', 'tuketim-tetik-sag', modelSayisi ? `${modelSayisi} model` : (kirilimAcik ? 'gizle' : 'göster'));
    kirilimTetik.append(tetikSol, tetikSag);

    const kirilimSar = el('div', 'tuketim-acilir');
    kirilimSar.dataset.acik = String(kirilimAcik);
    const kirilimIc = el('div', 'tuketim-acilir-ic');
    kirilimIc.append(kirilimIcerigiOlustur(ozet, veri.modeller));
    kirilimSar.append(kirilimIc);

    kirilimTetik.addEventListener('click', () => {
      kirilimAcik = !kirilimAcik;
      kirilimTetik.setAttribute('aria-expanded', String(kirilimAcik));
      kirilimSar.dataset.acik = String(kirilimAcik);
    });

    kirilimBolum.append(kirilimTetik, kirilimSar);
    parca.append(kirilimBolum);

    // Kapsam notları: uzun tek satır yerine açılır "Neleri sayıyor?" madde listesi
    const notlar = Array.isArray(veri.notlar) ? veri.notlar.filter(Boolean) : [];
    if (notlar.length) {
      const kapsamBolum = el('div', 'tuketim-alt-bolum');
      const kapsamTetik = el('button', 'tuketim-acilir-tetik');
      kapsamTetik.type = 'button';
      kapsamTetik.dataset.kapsamTetik = 'true';
      kapsamTetik.setAttribute('aria-expanded', String(kapsamAcik));
      const kSol = el('span', 'tuketim-tetik-sol');
      const kOk = el('span', 'tuketim-ok', '▸');
      kOk.setAttribute('aria-hidden', 'true');
      kSol.append(kOk, document.createTextNode('Neleri sayıyor?'));
      const kSag = el('span', 'tuketim-tetik-sag', `${notlar.length} not`);
      kapsamTetik.append(kSol, kSag);

      const kapsamSar = el('div', 'tuketim-acilir');
      kapsamSar.dataset.acik = String(kapsamAcik);
      const kapsamIc = el('div', 'tuketim-acilir-ic');
      const liste = el('ul', 'tuketim-not-liste');
      for (const madde of notlar) liste.append(el('li', '', madde));
      kapsamIc.append(liste);
      kapsamSar.append(kapsamIc);

      kapsamTetik.addEventListener('click', () => {
        kapsamAcik = !kapsamAcik;
        kapsamTetik.setAttribute('aria-expanded', String(kapsamAcik));
        kapsamSar.dataset.acik = String(kapsamAcik);
      });

      kapsamBolum.append(kapsamTetik, kapsamSar);
      parca.append(kapsamBolum);
    }

    tuketimYuzey.replaceChildren(parca);
  }

  // ------------------------------------------------------------------ KAZANÇ ÇİZİMİ
  function kazancCiz() {
    const aralikAd = ARALIKLAR.find((a) => a.id === seciliAralik)?.ad || seciliAralik;
    const veri = gecerliVeri();
    const kazanc = veri?.kazanc;

    if (hataMesaji && !veri) {
      kazancKapsam.textContent = aralikAd;
      kazancYuzey.replaceChildren(el('p', 'tuketim-bos-satir', 'Kazanç hesabı için veri alınamadı.'));
      return;
    }

    if (yukleniyor && !veri) {
      kazancKapsam.textContent = aralikAd;
      kazancYuzey.replaceChildren(el('p', 'tuketim-bos-satir', 'Paralel çalışma süresi hesaplanıyor…'));
      return;
    }

    if (!kazanc || typeof kazanc !== 'object') {
      kazancKapsam.textContent = aralikAd;
      kazancYuzey.replaceChildren(el('p', 'tuketim-bos-satir', 'Bu aralık için kazanç verisi yok.'));
      return;
    }

    const isSayisi = Number.isFinite(kazanc.isSayisi) ? kazanc.isSayisi : 0;
    const bilinmeyen = Number.isFinite(kazanc.sureyiBilinmeyen) ? kazanc.sureyiBilinmeyen : 0;
    kazancKapsam.textContent = [
      aralikAd,
      `${isSayisi} iş`,
      bilinmeyen > 0 ? `${bilinmeyen} işin süresi bilinmiyor` : '',
    ].filter(Boolean).join(' · ');

    const parca = document.createDocumentFragment();

    // Büyük başlık: Örtüşen çalışma süresi + tek cümle açıklama
    const kahraman = el('div', 'tuketim-kazanc-ust');
    kahraman.append(
      el('span', 'tuketim-etiket', 'Örtüşen çalışma süresi'),
      el('strong', 'tuketim-buyuk', sureBicimle(kazanc.ortusenMs)),
      el('p', 'tuketim-kazanc-aciklama', 'Aynı anda çalışan ajanların bekletmediği süre.'),
    );
    parca.append(kahraman);

    // İki üst üste ince bar: toplam iş süresi ve gerçekte geçen süre
    const toplamMs = Number.isFinite(kazanc.toplamIsMs) ? Math.max(0, kazanc.toplamIsMs) : null;
    const kaplananMs = Number.isFinite(kazanc.kaplananMs) ? Math.max(0, kazanc.kaplananMs) : null;
    const referans = Math.max(toplamMs ?? 0, kaplananMs ?? 0, 1);

    const karsilastirma = el('div', 'tuketim-kazanc-barlar');
    for (const [ad, ms, tur] of [
      ['Toplam iş süresi', toplamMs, 'toplam'],
      ['Gerçekte geçen süre', kaplananMs, 'gercek'],
    ]) {
      const satir = el('div', 'tuketim-bar-satir kazanc');
      const etiket = el('span', 'tuketim-bar-etiket', ad);
      const ray = el('div', 'tuketim-bar-ray');
      ray.setAttribute('role', 'meter');
      ray.setAttribute('aria-valuemin', '0');
      ray.setAttribute('aria-valuemax', String(referans));
      ray.setAttribute('aria-valuenow', String(ms ?? 0));
      ray.setAttribute('aria-label', ad);
      ray.setAttribute('aria-valuetext', sureBicimle(ms));
      const dolgu = el('span', 'tuketim-bar-dolgu');
      dolgu.dataset.kazanc = tur;
      barOraniYaz(dolgu, ms && ms > 0 ? ms / referans : 0, !ilkBarOynadi);
      ray.append(dolgu);
      const deger = el('span', 'tuketim-bar-deger', sureBicimle(ms));
      satir.append(etiket, ray, deger);
      karsilastirma.append(satir);
    }
    parca.append(karsilastirma);

    // Arka ajanlara giden token
    const arkaSatir = el('div', 'tuketim-kazanc-arka');
    const arkaSol = el('div', 'tuketim-kazanc-arka-sol');
    arkaSol.append(
      el('span', 'tuketim-kazanc-arka-ad', 'Arka ajanlara giden token'),
      el('span', 'tuketim-kazanc-arka-alt', 'GPT ve Gemini şeritleri'),
    );
    const arkaSayi = el('strong', 'tuketim-kazanc-arka-deger', sayiBicimle(kazanc.arkaToken));
    if (Number.isFinite(kazanc.arkaToken)) arkaSayi.title = `${tamSayiBicimle(kazanc.arkaToken)} token`;
    arkaSatir.append(arkaSol, arkaSayi);
    parca.append(arkaSatir);

    // Hesaba giren işlerin açılır listesi
    const isler = Array.isArray(kazanc.isler) ? kazanc.isler : [];
    const listeBolum = el('div', 'tuketim-kazanc-isler-bolum');
    const tetik = el('button', 'tuketim-acilir-tetik');
    tetik.type = 'button';
    tetik.setAttribute('aria-expanded', String(kazancIslerAcik));
    const tSol = el('span', 'tuketim-tetik-sol');
    const tOk = el('span', 'tuketim-ok', '▸');
    tOk.setAttribute('aria-hidden', 'true');
    tSol.append(tOk, document.createTextNode(`Hesaba giren işler (${isler.length})`));
    const tSag = el('span', 'tuketim-tetik-sag', kazancIslerAcik ? 'gizle' : 'göster');
    tetik.append(tSol, tSag);

    const acilir = el('div', 'tuketim-acilir');
    acilir.dataset.acik = String(kazancIslerAcik);
    const acilirIc = el('div', 'tuketim-acilir-ic');
    if (!isler.length) {
      acilirIc.append(el('p', 'tuketim-bos-ic', 'Bu aralıkta süre hesabına giren tamamlanmış iş yok.'));
    } else {
      const liste = el('ul', 'tuketim-is-liste');
      for (const is of isler) {
        const li = el('li', 'tuketim-is-satir');
        const sol = el('span', 'tuketim-is-sol');
        const gorev = el('span', 'tuketim-kes', is.gorev || is.id || 'İş');
        gorev.title = is.gorev || '';
        sol.append(nokta(is.ajan), gorev);
        const sag = el('span', 'tuketim-is-sure', isZamanAraligi(is.basladi, is.bitti));
        li.append(sol, sag);
        liste.append(li);
      }
      acilirIc.append(liste);
    }
    acilir.append(acilirIc);

    tetik.addEventListener('click', () => {
      kazancIslerAcik = !kazancIslerAcik;
      tetik.setAttribute('aria-expanded', String(kazancIslerAcik));
      acilir.dataset.acik = String(kazancIslerAcik);
      tSag.textContent = kazancIslerAcik ? 'gizle' : 'göster';
    });

    listeBolum.append(tetik, acilir);
    parca.append(listeBolum);

    kazancYuzey.replaceChildren(parca);
  }

  // ------------------------------------------------------------------ VERİ YÜKLEME
  function taramaTakibiniDurdur() {
    if (taramaZamanlayici) {
      clearTimeout(taramaZamanlayici);
      taramaZamanlayici = null;
    }
  }

  function taramaTakibiniPlanla() {
    taramaTakibiniDurdur();
    if (!gorunur || gecerliVeri()?.tarama?.durum !== 'taraniyor') return;
    taramaZamanlayici = setTimeout(() => {
      taramaZamanlayici = null;
      if (gorunur) yukle({ sessiz: true });
    }, taramaAralikMs);
  }

  const gunAnahtari = () => new Date(simdiAl()).toDateString();

  /** Açık ekran yerel gece yarısında kendini yeniler; gizli sayfa görünür olunca bakar. */
  function geceyiPlanla() {
    clearTimeout(geceZamanlayici);
    geceZamanlayici = null;
    if (!gorunur) return;
    const simdi = new Date(simdiAl());
    const geceYarisi = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + 1).getTime();
    geceZamanlayici = setTimeout(gunuDenetle, Math.max(1, geceYarisi - simdi.getTime()));
  }

  function gunuDenetle() {
    if (gorunur && !document.hidden && yuklenenGun && yuklenenGun !== gunAnahtari()) yukle({ sessiz: true });
    geceyiPlanla();
  }

  const gorunurlukDegisti = () => { if (!document.hidden) gunuDenetle(); };
  document.addEventListener?.('visibilitychange', gorunurlukDegisti);

  async function yukle({ sessiz = false } = {}) {
    if (typeof istek !== 'function') return;
    yuklenenGun = gunAnahtari();
    const istekNo = ++aktifIstekNo;
    if (!sessiz) {
      yukleniyor = true;
      hataMesaji = '';
      tuketimCiz();
      kazancCiz();
    }
    try {
      const yanit = await istek(`/api/tuketim?aralik=${encodeURIComponent(seciliAralik)}`);
      if (istekNo !== aktifIstekNo) return;
      const yanitAraligi = veriAralikId(yanit);
      if (yanitAraligi && yanitAraligi !== seciliAralik) return;
      tuketimVeri = yanit;
      hataMesaji = '';
      yukleniyor = false;
      tuketimCiz();
      kazancCiz();
      ilkBarOynadi = true;
      taramaTakibiniPlanla();
    } catch (sorun) {
      if (istekNo !== aktifIstekNo) return;
      yukleniyor = false;
      hataMesaji = sorun?.message ? `Tüketim verisi alınamadı: ${sorun.message}` : 'Tüketim verisi alınamadı.';
      tuketimCiz();
      kazancCiz();
      taramaTakibiniDurdur();
    }
  }

  function boyutIzleyiciKur() {
    if (boyutIzleyici || typeof ResizeObserver !== 'function') return;
    boyutIzleyici = new ResizeObserver((girdiler) => {
      const icGen = Math.round((girdiler[0]?.contentRect?.width || 0) - 36);
      if (icGen > 100 && Math.abs(icGen - grafikGenislik) >= 16) {
        grafikGenislik = icGen;
        if (gecerliVeri()) tuketimCiz();
      }
    });
    boyutIzleyici.observe(tuketimYuzey);
  }

  function durumGuncelle(durum) {
    sonDurum = durum || null;
    kullanimCiz();
    if (sonDurum?.limitler) ilkBarOynadi = true;
  }

  function gorunurlukAyarla(acik) {
    const sonraki = Boolean(acik);
    if (sonraki === gorunur) return;
    gorunur = sonraki;
    if (gorunur) {
      boyutIzleyiciKur();
      kullanimCiz();
      if (!yukleniyor) {
        if (!gecerliVeri()) yukle();
        else yukle({ sessiz: true });
      }
    } else {
      taramaTakibiniDurdur();
    }
    geceyiPlanla();
  }

  /** Test ve hata ayıklama için doğrudan veri enjekte eder. */
  function veriUygula({ durum, tuketim, hata } = {}) {
    if (durum !== undefined) sonDurum = durum;
    if (tuketim !== undefined) {
      tuketimVeri = tuketim;
      const ad = veriAralikId(tuketim);
      if (ad && aralikDugmeleri.has(ad)) {
        seciliAralik = ad;
        for (const [k, d] of aralikDugmeleri) d.setAttribute('aria-pressed', String(k === seciliAralik));
      }
    }
    if (hata !== undefined) hataMesaji = hata;
    yukleniyor = false;
    kullanimCiz();
    tuketimCiz();
    kazancCiz();
    ilkBarOynadi = true;
  }

  function yokEt() {
    taramaTakibiniDurdur();
    clearTimeout(geceZamanlayici);
    document.removeEventListener?.('visibilitychange', gorunurlukDegisti);
    boyutIzleyici?.disconnect();
    boyutIzleyici = null;
  }

  return {
    kok,
    durumGuncelle,
    gorunurlukAyarla,
    yukle,
    veriUygula,
    yokEt,
    get aralik() { return seciliAralik; },
    get kullanimMod() { return kullanimMod; },
  };
}
