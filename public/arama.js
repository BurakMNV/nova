// Nova Ctrl+K hızlı arama penceresi ve genişletilebilir arama kaynakları.
// Yeni API ucu açmaz; yalnızca mevcut /api/oturumlar, /api/yetenekler ve WS durum verisini kullanır.
// Seçim yalnız AÇAR veya komut kutusuna koyar; iş başlatmaz, durdurmaz, onaylamaz.

import { DURUM_ADLARI, SORUNLU_DURUMLAR, isDurumu, kararListesi, kararliIsler } from './is-durumu.js';

const SON_SECIM_ANAHTAR = 'nova-arama-son-v1';
const SON_SECIM_SINIR = 5;
const GORUNUR_SINIR = 80;
const BOS_GRUP_SINIR = 5;
const YAVAS_ESIK_MS = 120;

const TR_HARITA = {
  'İ': 'i', 'I': 'i', 'ı': 'i',
  'Ş': 's', 'ş': 's',
  'Ğ': 'g', 'ğ': 'g',
  'Ç': 'c', 'ç': 'c',
  'Ö': 'o', 'ö': 'o',
  'Ü': 'u', 'ü': 'u',
  'Â': 'a', 'â': 'a',
  'Î': 'i', 'î': 'i',
  'Û': 'u', 'û': 'u',
};
const TR_DESEN = /[İIıŞşĞğÇçÖöÜüÂâÎîÛû]/g;
const BIRLESIK_DESEN = /\p{M}+/gu;

const GRUP_SIRASI = [
  'Son seçimler',
  'Çalışan işler',
  'Oturumlar',
  'Projeler',
  'Ekranlar',
  'Uzmanlar',
  '/ Komutları',
  'Biten işler',
];


/** İşin aramadaki grubu, etiketi ve renk kodu. Cevabını verip duran sohbet çalışmıyordur. */
export function isAramaDurumu(is, kararlilar, an) {
  const durum = isDurumu(is, kararlilar, an);
  const grup = durum === 'calisiyor' || durum === 'bekliyor' ? 'Çalışan işler' : durum === 'bosta' ? 'Oturumlar' : 'Biten işler';
  const kod = durum === 'calisiyor' || durum === 'bekliyor' ? durum : SORUNLU_DURUMLAR.has(durum) ? 'hata' : '';
  return { grup, etiket: DURUM_ADLARI[durum] || durum || '', kod };
}

// Modül içi özel kayıt defteri: window/globalThis üzerine asla sızmaz.
const disKaynaklar = new Map();

/**
 * Türkçe harf ve büyük/küçük harf duyarsız sadeleştirme.
 * İ/I/ı/i → i, Ş/ş → s, Ğ/ğ → g, Ç/ç → c, Ö/ö → o, Ü/ü → u.
 */
export function turkceSadelestir(metin) {
  if (!metin) return '';
  let s = String(metin).replace(TR_DESEN, (ch) => TR_HARITA[ch]).toLowerCase();
  if (/[^\x00-\x7f]/.test(s)) {
    s = s.normalize('NFD').replace(BIRLESIK_DESEN, '');
  }
  return s;
}

/**
 * Bağımsız bileşenler (ör. Kaynaklar, Hazır ayarlar) için dış arama kaynağı kaydı.
 * Kayıtlar modül kapsamındadır; window nesnesine yazılmaz.
 * @param {string} ad
 * @param {(sorgu: string, baglam: object) => Array<object> | Promise<Array<object>>} islev
 * @returns {() => boolean} Kaydı kaldırma işlevi
 */
export function aramaKaynagiEkle(ad, islev) {
  const temizAd = typeof ad === 'string' ? ad.trim() : '';
  if (!temizAd) throw new TypeError('Arama kaynağı adı boş olamaz.');
  if (typeof islev !== 'function') throw new TypeError('Arama kaynağı işlevi geçerli bir fonksiyon olmalıdır.');
  disKaynaklar.set(temizAd, islev);
  return () => disKaynaklar.delete(temizAd);
}

export function aramaKaynagiKaldir(ad) {
  return disKaynaklar.delete(String(ad || '').trim());
}

export function aramaKaynaklari() {
  return [...disKaynaklar.keys()];
}

function ogeHazirla(oge, varsayilanGrup = 'Diğer') {
  if (!oge || typeof oge !== 'object') return null;
  const baslik = String(oge.baslik ?? '').trim();
  if (!baslik) return null;
  const alt = oge.alt ? String(oge.alt).trim() : '';
  const grup = String(oge.grup || varsayilanGrup).trim() || varsayilanGrup;
  const etiket = oge.etiket ? String(oge.etiket).trim() : '';
  const anahtarMetin = Array.isArray(oge.anahtarlar)
    ? oge.anahtarlar.filter(Boolean).join(' ')
    : (oge.anahtarlar ? String(oge.anahtarlar) : '');
  const id = String(oge.id ?? `${grup}:${baslik}:${alt}`);
  const anahtar = oge.anahtar ? String(oge.anahtar) : `${grup}:${id}`;
  const _baslik = oge._baslik ?? turkceSadelestir(baslik);
  const _aranir = oge._aranir ?? turkceSadelestir(`${baslik} ${alt} ${etiket} ${grup} ${anahtarMetin}`);
  return {
    id,
    anahtar,
    baslik,
    alt,
    grup,
    etiket,
    durum: oge.durum ? String(oge.durum) : '',
    hedef: oge.hedef,
    ac: typeof oge.ac === 'function' ? oge.ac : undefined,
    _baslik,
    _aranir,
  };
}

/**
 * Verilen öğe listesini Türkçe harf duyarsız olarak süzer, puanlar ve gruplar.
 * 5.000 öğede < 50 ms hedefi için tek geçişli önceden sadeleştirilmiş eşleşme kullanır.
 */
export function aramaSuz(ogeler, sorgu, { sinir = GORUNUR_SINIR, bosGrupSinir = BOS_GRUP_SINIR } = {}) {
  const temiz = turkceSadelestir(sorgu).trim();
  const parcalar = temiz ? temiz.split(/\s+/).filter(Boolean) : [];
  const eslesenler = [];

  if (!parcalar.length) {
    const grupSayac = new Map();
    for (let i = 0; i < ogeler.length; i++) {
      const oge = ogeler[i];
      if (!oge) continue;
      const g = oge.grup || 'Diğer';
      const say = grupSayac.get(g) || 0;
      const limit = g === 'Son seçimler' ? SON_SECIM_SINIR : bosGrupSinir;
      if (say >= limit) continue;
      grupSayac.set(g, say + 1);
      eslesenler.push({ oge, puan: 0, sira: i });
    }
    return {
      toplam: eslesenler.length,
      ogeler: gruplaVeSirala(eslesenler, sinir),
    };
  }

  for (let i = 0; i < ogeler.length; i++) {
    const oge = ogeler[i];
    if (!oge) continue;
    const alan = oge._aranir !== undefined ? oge._aranir : turkceSadelestir(`${oge.baslik || ''} ${oge.alt || ''} ${oge.etiket || ''} ${oge.grup || ''}`);
    let hepsiVar = true;
    for (let p = 0; p < parcalar.length; p++) {
      if (alan.indexOf(parcalar[p]) === -1) {
        hepsiVar = false;
        break;
      }
    }
    if (!hepsiVar) continue;

    const baslik = oge._baslik !== undefined ? oge._baslik : turkceSadelestir(oge.baslik || '');
    let puan = 10;
    if (baslik === temiz) puan += 120;
    else if (baslik.startsWith(temiz)) puan += 80;
    else {
      const ilkKonum = baslik.indexOf(parcalar[0]);
      if (ilkKonum === 0) puan += 65;
      else if (ilkKonum > 0) {
        const onceki = baslik[ilkKonum - 1];
        puan += (onceki === ' ' || onceki === '/' || onceki === '-' || onceki === '_') ? 45 : 30;
      }
    }
    if (parcalar.length > 1) {
      let baslikta = 0;
      for (let p = 0; p < parcalar.length; p++) {
        if (baslik.indexOf(parcalar[p]) !== -1) baslikta++;
      }
      puan += baslikta * 12;
    }
    eslesenler.push({ oge, puan, sira: i });
  }

  const toplam = eslesenler.length;
  eslesenler.sort((a, b) => b.puan - a.puan || a.sira - b.sira);
  return {
    toplam,
    ogeler: gruplaVeSirala(eslesenler.slice(0, sinir), sinir),
  };
}

function gruplaVeSirala(kayitlar, sinir) {
  const gruplar = new Map();
  for (const { oge } of kayitlar) {
    const g = oge.grup || 'Diğer';
    let liste = gruplar.get(g);
    if (!liste) {
      liste = [];
      gruplar.set(g, liste);
    }
    liste.push(oge);
  }
  const siraliAdlar = [...gruplar.keys()].sort((a, b) => {
    const ia = GRUP_SIRASI.indexOf(a);
    const ib = GRUP_SIRASI.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'tr-TR');
  });
  const sonuc = [];
  for (const ad of siraliAdlar) {
    for (const oge of gruplar.get(ad)) {
      sonuc.push(oge);
      if (sonuc.length >= sinir) return sonuc;
    }
  }
  return sonuc;
}

export function sonSecimleriOku(depo) {
  try {
    const ham = depo?.getItem?.(SON_SECIM_ANAHTAR);
    if (!ham) return [];
    const liste = JSON.parse(ham);
    if (!Array.isArray(liste)) return [];
    return liste
      .filter((k) => k && typeof k.anahtar === 'string' && typeof k.baslik === 'string')
      .slice(0, SON_SECIM_SINIR);
  } catch {
    return [];
  }
}

export function sonSecimEkle(depo, oge) {
  if (!oge?.anahtar || !oge?.baslik) return [];
  const mevcut = sonSecimleriOku(depo).filter((k) => k.anahtar !== oge.anahtar);
  const yeni = {
    anahtar: String(oge.anahtar),
    baslik: String(oge.baslik),
    alt: oge.alt ? String(oge.alt) : '',
    kaynakGrup: String(oge.kaynakGrup || oge.grup || ''),
    etiket: oge.etiket ? String(oge.etiket) : '',
    durum: oge.durum ? String(oge.durum) : '',
    hedef: oge.hedef || undefined,
  };
  const guncel = [yeni, ...mevcut].slice(0, SON_SECIM_SINIR);
  try {
    depo?.setItem?.(SON_SECIM_ANAHTAR, JSON.stringify(guncel));
  } catch {
    // Depolama kapalıysa sessizce devam et.
  }
  return guncel;
}

const VARSAYILAN_EKRANLAR = [
  { id: 'orkestra', baslik: 'Nova', alt: 'Ana ekran ve çekirdek görünümü', anahtarlar: 'ana ekran cekirdek kure' },
  { id: 'ajanlar', baslik: 'Ajanlar', alt: 'Çalışan işler, karar bekleyenler ve ajan durumu', anahtarlar: 'claude gpt gemini serit isler' },
  { id: 'projeler', baslik: 'Projeler', alt: 'Kayıtlı proje klasörleri ve son etkinlikler', anahtarlar: 'klasorler repo' },
  { id: 'analiz', baslik: 'Analiz', alt: 'Haftalık iş dağılımı ve kota limitleri', anahtarlar: 'istatistik grafik limit kota' },
  { id: 'sohbet', baslik: 'Sohbet', alt: 'Açık görev ve oturum konuşma görünümü', anahtarlar: 'mesaj konusma gecmis' },
  { id: 'isler', baslik: 'İşler ve onaylar', alt: 'Sağ paneldeki aktif işler, teslimler ve onaylar', anahtarlar: 'teslimler bekleyen karar sag panel' },
  { id: 'oturumlar', baslik: 'Oturumlar', alt: 'Açık ve geçmiş oturum listesi', anahtarlar: 'sol panel gecmis' },
  { id: 'limitler', baslik: 'Limitler', alt: 'Claude, GPT ve Gemini kota durumu', anahtarlar: 'kota butce kullanim' },
  { id: 'ayarlar', baslik: 'Ayarlar', alt: 'Görünüm, çalışma modu, animasyon ve sesli ayarlar', anahtarlar: 'tercihler mod tema oyun' },
  { id: 'merkez', baslik: 'Görev merkezi', alt: 'Sabah brifingi ve zamanlanmış incelemeler', anahtarlar: 'zamanlama brifing plan' },
  { id: 'hafiza', baslik: 'Hafıza merkezi', alt: 'Nova notları, hatırlatmalar ve iş kasası', anahtarlar: 'notlar hatirlatma kasa' },
  { id: 'kurulum', baslik: 'Kurulum', alt: 'API anahtarları ve proje kök klasörleri', anahtarlar: 'anahtar klasor koku' },
  { id: 'asistan', baslik: 'Asistan ayarları', alt: 'Ses seçimi ve canlı asistan tercihleri', anahtarlar: 'ses mikrofon live' },
  { id: 'telefon', baslik: 'Telefon bağlantısı', alt: 'QR eşleşme ve uzaktan erişim', anahtarlar: 'qr mobil uzaktan' },
  { id: 'skydive', baslik: 'Ekran kontrolü', alt: 'İzinli pencereler ve masaüstü kontrol ayarları', anahtarlar: 'bilgisayar pencere kontrol' },
  { id: 'deneme', baslik: 'Test rehberi', alt: 'Adım adım panel deneme kontrol listesi', anahtarlar: 'rehber kontrol' },
];

function pencereIceriginiKur(pencere) {
  if (pencere.querySelector('#arama-giris')) return;
  pencere.replaceChildren();

  const kutu = document.createElement('div');
  kutu.className = 'arama-kutu';

  const baslik = document.createElement('h2');
  baslik.id = 'arama-baslik';
  baslik.className = 'sr-only';
  baslik.textContent = 'Hızlı arama';

  const ust = document.createElement('div');
  ust.className = 'arama-ust';

  const simge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  simge.setAttribute('viewBox', '0 0 24 24');
  simge.setAttribute('class', 'arama-simge');
  simge.setAttribute('aria-hidden', 'true');
  const daire = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  daire.setAttribute('cx', '11');
  daire.setAttribute('cy', '11');
  daire.setAttribute('r', '7');
  const sap = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  sap.setAttribute('d', 'm20 20-3.5-3.5');
  simge.append(daire, sap);

  const giris = document.createElement('input');
  giris.id = 'arama-giris';
  giris.className = 'arama-giris';
  giris.type = 'search';
  giris.placeholder = 'Oturum, iş, proje, ekran veya /komut…';
  giris.setAttribute('role', 'combobox');
  giris.setAttribute('aria-label', 'Panelde ara');
  giris.setAttribute('aria-autocomplete', 'list');
  giris.setAttribute('aria-expanded', 'true');
  giris.setAttribute('aria-controls', 'arama-sonuclar');
  giris.autocomplete = 'off';
  giris.spellcheck = false;

  const kapat = document.createElement('button');
  kapat.id = 'arama-kapat';
  kapat.type = 'button';
  kapat.className = 'kapat arama-kapat';
  kapat.setAttribute('aria-label', 'Aramayı kapat');
  kapat.title = 'Kapat (Esc)';
  const carpi = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  carpi.setAttribute('viewBox', '0 0 16 16');
  carpi.setAttribute('aria-hidden', 'true');
  const yol = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  yol.setAttribute('d', 'M4.5 4.5l7 7m0-7-7 7');
  carpi.append(yol);
  kapat.append(carpi);

  ust.append(simge, giris, kapat);

  const durumSatir = document.createElement('div');
  durumSatir.id = 'arama-durum';
  durumSatir.className = 'arama-durum';
  durumSatir.setAttribute('role', 'status');
  durumSatir.setAttribute('aria-live', 'polite');
  durumSatir.hidden = true;

  const govde = document.createElement('div');
  govde.className = 'arama-govde';

  const liste = document.createElement('ul');
  liste.id = 'arama-sonuclar';
  liste.className = 'arama-sonuclar';
  liste.setAttribute('role', 'listbox');
  liste.setAttribute('aria-label', 'Arama sonuçları');

  const bos = document.createElement('div');
  bos.id = 'arama-bos';
  bos.className = 'arama-bos';
  bos.hidden = true;

  govde.append(liste, bos);

  const alt = document.createElement('footer');
  alt.className = 'arama-alt';
  const ipucu = document.createElement('span');
  ipucu.className = 'arama-ipucu';
  ipucu.textContent = '↑↓ gezin · Enter aç · Esc kapat';
  const sayac = document.createElement('span');
  sayac.id = 'arama-sayac';
  sayac.className = 'arama-sayac';
  alt.append(ipucu, sayac);

  kutu.append(baslik, ust, durumSatir, govde, alt);
  pencere.append(kutu);
}

/**
 * Ctrl+K arama penceresini kurar ve olayları bağlar.
 */
export function aramaKur({
  pencere,
  tetikDugme,
  istek,
  durumAl,
  projeYolu,
  klasor = (yol) => String(yol || '').split(/[\\/]/).filter(Boolean).at(-1) || '',
  modelAdi = () => '',
  sadeBaslik = (s) => String(s || '').trim(),
  oturumAc,
  isAc,
  projeAc,
  ekranAc,
  komutKoy,
  depo = typeof localStorage !== 'undefined' ? localStorage : undefined,
  belge = typeof document !== 'undefined' ? document : undefined,
} = {}) {
  if (!pencere || !belge) {
    return { ac() {}, kapat() {}, guncelle() {}, yik() {} };
  }

  pencereIceriginiKur(pencere);
  const giris = pencere.querySelector('#arama-giris');
  const kapatDugme = pencere.querySelector('#arama-kapat');
  const durumSatir = pencere.querySelector('#arama-durum');
  const liste = pencere.querySelector('#arama-sonuclar');
  const bos = pencere.querySelector('#arama-bos');
  const sayac = pencere.querySelector('#arama-sayac');

  let acikMi = false;
  let oncekiOdak = null;
  let secimOdakTasiyor = false;
  let aramaSirasi = 0;
  let yavasZamanlayici;
  let gorunenOgeler = [];
  let secenekDugumleri = [];
  let seciliSira = -1;
  let sonOturumlar = null;
  let sonYetenekler = null;
  let sonProje = undefined;
  let yerelHatalar = [];
  let bekleyenOturum = null;
  let bekleyenYetenek = null;
  let sonCizimImzasi = '';

  function bekleyenIstekAl(tur, proje, zorla) {
    const mevcut = tur === 'oturumlar' ? bekleyenOturum : bekleyenYetenek;
    if (!zorla && mevcut && mevcut.proje === proje) return mevcut.soz;
    const yol = tur === 'oturumlar'
      ? '/api/oturumlar?' + new URLSearchParams({ proje })
      : '/api/yetenekler' + (proje ? '?' + new URLSearchParams({ proje }) : '');
    const soz = Promise.resolve(istek(yol));
    const kayit = { proje, soz };
    if (tur === 'oturumlar') bekleyenOturum = kayit;
    else bekleyenYetenek = kayit;
    soz.finally(() => {
      if (tur === 'oturumlar' && bekleyenOturum === kayit) bekleyenOturum = null;
      if (tur === 'yetenekler' && bekleyenYetenek === kayit) bekleyenYetenek = null;
    });
    return soz;
  }

  function odakGeriVer() {
    if (secimOdakTasiyor) {
      secimOdakTasiyor = false;
      return;
    }
    if (oncekiOdak?.isConnected && typeof oncekiOdak.focus === 'function') {
      oncekiOdak.focus({ preventScroll: true });
    }
    oncekiOdak = null;
  }

  function hedefCalistir(hedef) {
    if (!hedef || typeof hedef !== 'object') return false;
    if (hedef.tur === 'ekran') {
      ekranAc?.(hedef.id);
      return true;
    }
    if (hedef.tur === 'proje') {
      projeAc?.(hedef.yol);
      return true;
    }
    if (hedef.tur === 'is') {
      const guncel = durumAl?.()?.isler?.find((i) => i.id === hedef.id);
      if (!guncel) return false;
      isAc?.(guncel);
      return true;
    }
    if (hedef.tur === 'oturum') {
      oturumAc?.({ sessionId: hedef.sessionId, proje: hedef.proje, baslik: hedef.baslik, model: hedef.model });
      return true;
    }
    if (hedef.tur === 'komut') {
      komutKoy?.(hedef.ad);
      return true;
    }
    return false;
  }

  function yerlesikSenkronOgeler() {
    const ogeler = [];
    const durum = durumAl?.();
    const isler = Array.isArray(durum?.isler) ? durum.isler : [];
    const isOturumIds = new Set();
    const kararlilar = kararliIsler(kararListesi(durum));

    for (const is of isler) {
      if (!is?.id) continue;
      if (is.sessionId) isOturumIds.add(is.sessionId);
      const { grup, etiket, kod } = isAramaDurumu(is, kararlilar);
      const baslik = sadeBaslik(is.gorev) || 'Oturum';
      const projeAd = is.proje ? klasor(is.proje) : '';
      const model = modelAdi(is.model, is.ajan);
      const alt = [projeAd, model, is.ozet ? String(is.ozet).split('\n')[0] : ''].filter(Boolean).join(' · ');
      const oge = ogeHazirla({
        id: is.id,
        anahtar: 'is:' + is.id,
        baslik,
        alt,
        grup,
        etiket,
        durum: kod,
        anahtarlar: [is.ajan, is.proje, is.rol, is.model, is.sessionId].filter(Boolean),
        hedef: { tur: 'is', id: is.id },
        ac: () => {
          secimOdakTasiyor = true;
          isAc?.(is);
        },
      }, grup);
      if (oge) ogeler.push(oge);
    }

    const kartlar = Array.isArray(durum?.projeKartlari) && durum.projeKartlari.length
      ? durum.projeKartlari
      : (Array.isArray(durum?.projeler) ? durum.projeler.map((yol) => ({ yol, ad: klasor(yol) })) : []);
    const aktifProje = projeYolu?.() || '';
    for (const kart of kartlar) {
      if (!kart?.yol) continue;
      const ad = kart.ad || klasor(kart.yol) || kart.yol;
      const oge = ogeHazirla({
        id: kart.yol,
        anahtar: 'proje:' + kart.yol,
        baslik: ad,
        alt: kart.yol,
        grup: 'Projeler',
        etiket: kart.yol === aktifProje ? 'Seçili' : '',
        anahtarlar: [kart.grup, klasor(kart.yol)].filter(Boolean),
        hedef: { tur: 'proje', yol: kart.yol },
        ac: () => {
          projeAc?.(kart.yol);
        },
      }, 'Projeler');
      if (oge) ogeler.push(oge);
    }

    for (const ekran of VARSAYILAN_EKRANLAR) {
      const oge = ogeHazirla({
        id: ekran.id,
        anahtar: 'ekran:' + ekran.id,
        baslik: ekran.baslik,
        alt: ekran.alt,
        grup: 'Ekranlar',
        anahtarlar: ekran.anahtarlar,
        hedef: { tur: 'ekran', id: ekran.id },
        ac: () => {
          secimOdakTasiyor = true;
          ekranAc?.(ekran.id);
        },
      }, 'Ekranlar');
      if (oge) ogeler.push(oge);
    }

    // Önbelleğe alınmış /api/oturumlar verisi varsa anında ekle.
    if (Array.isArray(sonOturumlar)) {
      const yol = sonProje || '';
      const projeAd = yol ? klasor(yol) : '';
      for (const ot of sonOturumlar) {
        if (!ot?.sessionId || isOturumIds.has(ot.sessionId)) continue;
        const baslik = sadeBaslik(ot.baslik) || 'Başlıksız oturum';
        const calisiyor = ot.durum === 'calisiyor' || Boolean(ot.calisiyor);
        // Geçmiş taramasında "bekliyor" karar değil, cevabını verip duran sohbettir.
        const durum = ot.durum === 'bekliyor' ? 'bosta' : ot.durum;
        const durumAd = durum ? (DURUM_ADLARI[durum] || durum) : (calisiyor ? 'Çalışıyor' : 'Oturum');
        const durumKod = calisiyor ? 'calisiyor' : '';
        const model = ot.model ? modelAdi(ot.model, 'claude') : '';
        const oge = ogeHazirla({
          id: ot.sessionId,
          anahtar: 'oturum:' + yol + ':' + ot.sessionId,
          baslik,
          alt: [projeAd, model, ot.mesaj ? `${ot.mesaj} mesaj` : ''].filter(Boolean).join(' · '),
          grup: 'Oturumlar',
          etiket: durumAd,
          durum: durumKod,
          anahtarlar: [yol, projeAd, ot.sessionId, ot.model, ot.kaynak].filter(Boolean),
          hedef: { tur: 'oturum', sessionId: ot.sessionId, proje: yol, baslik, model: ot.model || '' },
          ac: () => {
            secimOdakTasiyor = true;
            oturumAc?.({ sessionId: ot.sessionId, proje: yol, baslik, model: ot.model || '' });
          },
        }, 'Oturumlar');
        if (oge) ogeler.push(oge);
      }
    }

    // Önbelleğe alınmış /api/yetenekler verisi varsa anında ekle.
    const skiller = Array.isArray(sonYetenekler?.skiller) ? sonYetenekler.skiller : [];
    for (const sk of skiller) {
      if (!sk?.ad) continue;
      const uzmanMi = sk.tur === 'uzman';
      const grup = uzmanMi ? 'Uzmanlar' : '/ Komutları';
      const oge = ogeHazirla({
        id: sk.ad,
        anahtar: 'komut:' + sk.ad,
        baslik: '/' + sk.ad,
        alt: sk.aciklama || '',
        grup,
        etiket: uzmanMi ? 'Uzman' : (sk.kaynak === 'proje' ? 'Proje' : 'Komut'),
        anahtarlar: [sk.ad, sk.kaynak, sk.tur, sk.yetki].filter(Boolean),
        hedef: { tur: 'komut', ad: sk.ad },
        ac: () => {
          secimOdakTasiyor = true;
          komutKoy?.(sk.ad);
        },
      }, grup);
      if (oge) ogeler.push(oge);
    }

    return ogeler;
  }

  function sonSecimOgeleriniEkle(tumOgeler, sorgu) {
    if (String(sorgu || '').trim()) return tumOgeler;
    const kayitlar = sonSecimleriOku(depo);
    if (!kayitlar.length) return tumOgeler;
    const harita = new Map();
    for (const oge of tumOgeler) {
      if (!harita.has(oge.anahtar)) harita.set(oge.anahtar, oge);
    }
    const sonlar = [];
    for (const kayit of kayitlar) {
      const canli = harita.get(kayit.anahtar);
      if (canli) {
        sonlar.push({
          ...canli,
          grup: 'Son seçimler',
          kaynakGrup: canli.grup,
          etiket: canli.etiket || canli.grup,
        });
      } else if (kayit.hedef) {
        const oge = ogeHazirla({
          id: kayit.anahtar,
          anahtar: kayit.anahtar,
          baslik: kayit.baslik,
          alt: kayit.alt,
          grup: 'Son seçimler',
          etiket: kayit.etiket || kayit.kaynakGrup || '',
          durum: kayit.durum,
          hedef: kayit.hedef,
          ac: () => {
            if (kayit.hedef?.tur === 'ekran' || kayit.hedef?.tur === 'komut' || kayit.hedef?.tur === 'is' || kayit.hedef?.tur === 'oturum') {
              secimOdakTasiyor = true;
            }
            hedefCalistir(kayit.hedef);
          },
        }, 'Son seçimler');
        if (oge) {
          oge.kaynakGrup = kayit.kaynakGrup || '';
          sonlar.push(oge);
        }
      }
    }
    return [...sonlar, ...tumOgeler];
  }

  function durumYaz({ yukleniyor = false, hatalar = [] } = {}) {
    durumSatir.replaceChildren();
    if (!yukleniyor && !hatalar.length) {
      durumSatir.hidden = true;
      return;
    }
    durumSatir.hidden = false;
    const yazi = document.createElement('span');
    yazi.className = 'arama-durum-yazi';
    if (yukleniyor) {
      yazi.textContent = 'Kaynaklar yükleniyor…';
      durumSatir.append(yazi);
      return;
    }
    yazi.textContent = hatalar.length === 1
      ? `${hatalar[0]} okunamadı; diğer sonuçlar gösteriliyor.`
      : 'Bazı arama kaynakları okunamadı; diğer sonuçlar gösteriliyor.';
    const tekrar = document.createElement('button');
    tekrar.type = 'button';
    tekrar.className = 'pano-dugme arama-tekrar';
    tekrar.textContent = 'Tekrar dene';
    tekrar.addEventListener('click', () => {
      sonOturumlar = null;
      sonYetenekler = null;
      ara(giris.value, { zorla: true });
      giris.focus({ preventScroll: true });
    });
    durumSatir.append(yazi, tekrar);
  }

  function seciliyiAyarla(sira, { kaydir = true } = {}) {
    if (!secenekDugumleri.length) {
      seciliSira = -1;
      giris.removeAttribute('aria-activedescendant');
      return;
    }
    const hedef = ((sira % secenekDugumleri.length) + secenekDugumleri.length) % secenekDugumleri.length;
    seciliSira = hedef;
    for (let i = 0; i < secenekDugumleri.length; i++) {
      secenekDugumleri[i].setAttribute('aria-selected', String(i === hedef));
    }
    const aktif = secenekDugumleri[hedef];
    giris.setAttribute('aria-activedescendant', aktif.id);
    if (kaydir && typeof aktif.scrollIntoView === 'function') {
      aktif.scrollIntoView({ block: 'nearest' });
    }
  }

  function ogeSec(sira) {
    const oge = gorunenOgeler[sira];
    if (!oge) return;
    sonSecimEkle(depo, oge);
    const eylem = oge.ac;
    kapat();
    try {
      eylem?.();
    } catch {
      // Hatalı dış kaynak eylemi arayüzü çökertmez.
    }
  }

  function ciz(sonuclar, toplam, sorgu, { secimiKoru = false } = {}) {
    const imza = JSON.stringify({
      sorgu: sorgu.trim(),
      toplam,
      ogeler: sonuclar.map((o) => [o.anahtar, o.grup, o.baslik, o.alt, o.etiket, o.durum]),
    });
    if (sonCizimImzasi === imza && (sonuclar.length ? !liste.hidden : !bos.hidden)) {
      gorunenOgeler = sonuclar;
      if (!secimiKoru && sonuclar.length && seciliSira !== 0) seciliyiAyarla(0, { kaydir: false });
      return;
    }
    sonCizimImzasi = imza;
    const oncekiAnahtar = secimiKoru && seciliSira >= 0 ? gorunenOgeler[seciliSira]?.anahtar : null;
    gorunenOgeler = sonuclar;
    secenekDugumleri = [];
    liste.replaceChildren();

    if (!sonuclar.length) {
      liste.hidden = true;
      bos.hidden = false;
      bos.replaceChildren();
      const bas = document.createElement('strong');
      bas.textContent = sorgu.trim()
        ? `“${sorgu.trim()}” ile eşleşen sonuç yok.`
        : 'Henüz gösterilecek öğe yok.';
      const alt = document.createElement('span');
      alt.textContent = sorgu.trim()
        ? 'Ekran, proje, oturum veya /komut adını farklı yazmayı dene.'
        : 'Aramaya başlamak için bir ekran, proje veya /komut adı yaz.';
      bos.append(bas, alt);
      sayac.textContent = '0 sonuç';
      seciliyiAyarla(-1);
      return;
    }

    bos.hidden = true;
    liste.hidden = false;

    const parca = document.createDocumentFragment();
    let oncekiGrup = '';
    for (let i = 0; i < sonuclar.length; i++) {
      const oge = sonuclar[i];
      if (oge.grup !== oncekiGrup) {
        oncekiGrup = oge.grup;
        const baslikLi = document.createElement('li');
        baslikLi.className = 'arama-grup';
        baslikLi.setAttribute('role', 'presentation');
        baslikLi.textContent = oge.grup;
        parca.append(baslikLi);
      }
      const li = document.createElement('li');
      li.id = 'arama-secenek-' + i;
      li.className = 'arama-satir';
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.dataset.sira = String(i);

      if (oge.durum) {
        const nokta = document.createElement('span');
        nokta.className = 'arama-nokta';
        nokta.dataset.durum = oge.durum;
        nokta.setAttribute('aria-hidden', 'true');
        li.append(nokta);
      }

      const metinler = document.createElement('span');
      metinler.className = 'arama-metinler';
      const ana = document.createElement('span');
      ana.className = 'arama-ana';
      ana.textContent = oge.baslik;
      ana.title = oge.baslik;
      metinler.append(ana);
      if (oge.alt) {
        const altEl = document.createElement('span');
        altEl.className = 'arama-alt-metin';
        altEl.textContent = oge.alt;
        altEl.title = oge.alt;
        metinler.append(altEl);
      }
      li.append(metinler);

      if (oge.etiket) {
        const etiket = document.createElement('span');
        etiket.className = 'arama-etiket';
        etiket.textContent = oge.etiket;
        li.append(etiket);
      }

      secenekDugumleri.push(li);
      parca.append(li);
    }

    liste.append(parca);
    if (toplam > sonuclar.length) {
      sayac.textContent = `İlk ${sonuclar.length} / ${toplam} sonuç`;
    } else {
      sayac.textContent = `${toplam} sonuç`;
    }
    const korunanSira = oncekiAnahtar ? sonuclar.findIndex((o) => o.anahtar === oncekiAnahtar) : -1;
    seciliyiAyarla(korunanSira >= 0 ? korunanSira : 0, { kaydir: false });
  }

  async function ara(sorgu, { zorla = false, secimiKoru = false } = {}) {
    const sira = ++aramaSirasi;
    clearTimeout(yavasZamanlayici);

    const aktifProje = projeYolu?.() || '';
    const projeDegisti = aktifProje !== sonProje;
    if (projeDegisti) {
      sonProje = aktifProje;
      sonOturumlar = null;
      sonYetenekler = null;
    }

    const baglam = {
      sorgu,
      proje: aktifProje,
      durum: durumAl?.(),
      kapat,
    };

    // 1. Senkron yerlesik + senkron dis kaynaklari aninda ciz.
    const anlikDis = [];
    const bekleyenGorevler = [];
    const hatalar = [];

    for (const [ad, islev] of disKaynaklar.entries()) {
      try {
        const sonuc = islev(sorgu, baglam);
        if (sonuc && typeof sonuc.then === 'function') {
          bekleyenGorevler.push({ tur: 'dis', ad, soz: sonuc });
        } else if (Array.isArray(sonuc)) {
          for (const ham of sonuc) {
            const oge = ogeHazirla(ham, ad);
            if (oge) anlikDis.push(oge);
          }
        }
      } catch {
        hatalar.push(ad);
      }
    }

    if (istek && (zorla || sonOturumlar === null) && aktifProje) {
      bekleyenGorevler.push({
        tur: 'oturumlar',
        ad: 'Oturumlar',
        proje: aktifProje,
        soz: bekleyenIstekAl('oturumlar', aktifProje, zorla),
      });
    }
    if (istek && (zorla || sonYetenekler === null)) {
      bekleyenGorevler.push({
        tur: 'yetenekler',
        ad: 'Komutlar',
        proje: aktifProje,
        soz: bekleyenIstekAl('yetenekler', aktifProje, zorla),
      });
    }

    const senkronTam = sonSecimOgeleriniEkle([...yerlesikSenkronOgeler(), ...anlikDis], sorgu);
    const ilk = aramaSuz(senkronTam, sorgu);
    ciz(ilk.ogeler, ilk.toplam, sorgu, { secimiKoru });

    if (!bekleyenGorevler.length) {
      yerelHatalar = hatalar;
      durumYaz({ yukleniyor: false, hatalar });
      return;
    }

    const zamanlayici = setTimeout(() => {
      if (sira === aramaSirasi && acikMi) durumYaz({ yukleniyor: true });
    }, YAVAS_ESIK_MS);
    yavasZamanlayici = zamanlayici;

    const yanitlar = await Promise.allSettled(bekleyenGorevler.map((g) => g.soz));
    clearTimeout(zamanlayici);
    if (yavasZamanlayici === zamanlayici) yavasZamanlayici = undefined;

    // Yarış koruması: daha yeni bir arama başladıysa veya pencere kapandıysa eski yanıtı yoksay.
    if (sira !== aramaSirasi || !acikMi) return;

    const gelenDis = [...anlikDis];
    for (let i = 0; i < bekleyenGorevler.length; i++) {
      const gorev = bekleyenGorevler[i];
      const yanit = yanitlar[i];
      if (yanit.status === 'rejected') {
        hatalar.push(gorev.ad);
        continue;
      }
      const deger = yanit.value;
      if (gorev.tur === 'oturumlar') {
        if (gorev.proje === sonProje) {
          sonOturumlar = Array.isArray(deger?.oturumlar) ? deger.oturumlar : [];
        }
      } else if (gorev.tur === 'yetenekler') {
        if (gorev.proje === sonProje) {
          sonYetenekler = deger && typeof deger === 'object' ? deger : { skiller: [] };
        }
      } else if (gorev.tur === 'dis' && Array.isArray(deger)) {
        for (const ham of deger) {
          const oge = ogeHazirla(ham, gorev.ad);
          if (oge) gelenDis.push(oge);
        }
      }
    }

    yerelHatalar = hatalar;
    const tumu = sonSecimOgeleriniEkle([...yerlesikSenkronOgeler(), ...gelenDis], sorgu);
    const son = aramaSuz(tumu, sorgu);
    ciz(son.ogeler, son.toplam, sorgu, { secimiKoru: true });
    durumYaz({ yukleniyor: false, hatalar });
  }

  function ac(tetik) {
    if (acikMi || pencere.open) {
      giris.focus({ preventScroll: true });
      giris.select?.();
      return;
    }
    oncekiOdak = belge.activeElement;
    secimOdakTasiyor = false;
    acikMi = true;
    sonOturumlar = null;
    sonYetenekler = null;
    bekleyenOturum = null;
    bekleyenYetenek = null;
    sonCizimImzasi = '';
    yerelHatalar = [];
    giris.value = '';
    if (typeof pencere.showModal === 'function') {
      try { pencere.showModal(); } catch { pencere.setAttribute('open', ''); }
    } else {
      pencere.setAttribute('open', '');
    }
    if (tetik && typeof globalThis.__novaAcilis?.origin === 'function') {
      globalThis.__novaAcilis.origin(pencere, tetik);
    } else if (pencere.style) {
      pencere.style.transformOrigin = '50% 18%';
    }
    giris.focus({ preventScroll: true });
    ara('', { zorla: true });
    globalThis.__novaAcilis?.basamak?.(pencere, '.arama-satir');
  }

  function kapat() {
    clearTimeout(yavasZamanlayici);
    aramaSirasi++;
    if (!acikMi && !pencere.open) return false;
    acikMi = false;
    if (typeof pencere.close === 'function' && pencere.open) {
      pencere.close();
    } else {
      pencere.removeAttribute('open');
      odakGeriVer();
    }
    return true;
  }

  function onClose() {
    clearTimeout(yavasZamanlayici);
    aramaSirasi++;
    acikMi = false;
    odakGeriVer();
  }

  function onDialogClick(olay) {
    if (olay.target === pencere) kapat();
  }

  function onInput(olay) {
    if (olay?.isComposing) return;
    ara(giris.value);
  }

  function onKeydown(olay) {
    if (olay.isComposing) return;
    if (olay.key === 'ArrowDown') {
      olay.preventDefault();
      seciliyiAyarla(seciliSira + 1);
    } else if (olay.key === 'ArrowUp') {
      olay.preventDefault();
      seciliyiAyarla(seciliSira - 1);
    } else if (olay.key === 'Home' && !olay.shiftKey && secenekDugumleri.length) {
      olay.preventDefault();
      seciliyiAyarla(0);
    } else if (olay.key === 'End' && !olay.shiftKey && secenekDugumleri.length) {
      olay.preventDefault();
      seciliyiAyarla(secenekDugumleri.length - 1);
    } else if (olay.key === 'Enter' && !olay.shiftKey && !olay.ctrlKey && !olay.altKey) {
      if (seciliSira >= 0 && gorunenOgeler[seciliSira]) {
        olay.preventDefault();
        ogeSec(seciliSira);
      }
    } else if (olay.key === 'Escape') {
      olay.preventDefault();
      olay.stopPropagation();
      kapat();
    }
  }

  function onListeClick(olay) {
    const satir = olay.target?.closest?.('[role="option"]');
    if (!satir) return;
    const sira = Number(satir.dataset.sira);
    if (Number.isInteger(sira) && sira >= 0) ogeSec(sira);
  }

  function onListeMove(olay) {
    if (olay.pointerType && olay.pointerType !== 'mouse') return;
    const satir = olay.target?.closest?.('[role="option"]');
    if (!satir) return;
    const sira = Number(satir.dataset.sira);
    if (Number.isInteger(sira) && sira !== seciliSira) seciliyiAyarla(sira, { kaydir: false });
  }

  function onGlobalKeydown(olay) {
    if (olay.defaultPrevented || olay.isComposing) return;
    const kTusu = olay.key?.toLowerCase() === 'k';
    if (kTusu && (olay.ctrlKey || olay.metaKey) && !olay.altKey && !olay.shiftKey) {
      olay.preventDefault();
      olay.stopPropagation();
      if (acikMi || pencere.open) kapat();
      else ac();
    }
  }

  function onTetikClick() {
    ac(tetikDugme);
  }

  kapatDugme.addEventListener('click', kapat);
  pencere.addEventListener('close', onClose);
  pencere.addEventListener('click', onDialogClick);
  giris.addEventListener('input', onInput);
  giris.addEventListener('keydown', onKeydown);
  liste.addEventListener('click', onListeClick);
  liste.addEventListener('pointermove', onListeMove);
  tetikDugme?.addEventListener('click', onTetikClick);
  belge.addEventListener('keydown', onGlobalKeydown);

  return {
    ac,
    kapat,
    acikMi: () => acikMi || Boolean(pencere.open),
    guncelle: () => { if (acikMi || pencere.open) ara(giris.value, { secimiKoru: true }); },
    hatalar: () => [...yerelHatalar],
    yik() {
      clearTimeout(yavasZamanlayici);
      kapatDugme.removeEventListener('click', kapat);
      pencere.removeEventListener('close', onClose);
      pencere.removeEventListener('click', onDialogClick);
      giris.removeEventListener('input', onInput);
      giris.removeEventListener('keydown', onKeydown);
      liste.removeEventListener('click', onListeClick);
      liste.removeEventListener('pointermove', onListeMove);
      tetikDugme?.removeEventListener('click', onTetikClick);
      belge.removeEventListener('keydown', onGlobalKeydown);
    },
  };
}
