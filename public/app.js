import { denemeKur } from './deneme.js';
import { semaKur } from './sema.js';
import { baloncukKur, gorevAnalizi, kartKaldir } from './baloncuk.js';
import {
  DURUM_ADLARI as durumAdlari, SORUNLU_DURUMLAR as sorunlar, bitenIsler, bitisBildirimi, isBitisi, isDurumu, kararListesi, kararliIsler,
  kritikPencere, sessizHariciOturum,
} from './is-durumu.js';
import { merkezKur } from './merkez.js';
import { hafizaKur } from './hafiza.js';
import { modelSor, sonrakiAdim } from './rehber.js';
import { sessizIsDurumu, soruCevabiOzeti, unutulanOnayTakipcisi } from './kurtarma.js';
import { cekirdekKur, yorungeDurumu } from './cekirdek.js';
import { MODEL_AJANLARI, ajanOzeti, ajanRenkAnahtari, ajanlariYaz, modelAdi as ajanModelAdi } from './ajanlar.js';
import { isAdi, raporOzeti, sadeBaslik, sohbetKur, tanilamaOzeti } from './sohbet.js';
import { seritBaslikTemizle, seritSonAdimiOzetle } from './serit-sade.js';
import { eforAdi } from './sohbet-tur.js';
import { hataAcikla } from './hata-sade.js';
import { kutuKur } from './kutu.js';
import { oturumlarKur } from './oturumlar.js';
import { solBolumleriKur } from './solbolum.js';
import { aliceKur, gizliDesenleriTemizle, hassasVeriTemizle, wavYap } from './alice.js';
import { hamCiktiMi, hamCiktiOzeti } from './hamcikti.js';
import { benYokkenKur } from './ben-yokken.js';
import { acilirMenuKur } from './acilir-menu.js';
import { kaynaklarKur } from './kaynaklar.js';
import { hazirAyarKur } from './hazir-ayar.js';
import { tuketimKur } from './tuketim.js';
import { aramaKaynagiEkle, aramaKur } from './arama.js';
import { sohbetAraKur } from './sohbet-ara.js';
import { TaslakDeposu } from './taslak-depo.js';
import { kaliciHassasTemizle } from './kalici-temiz.js';

const $ = (id) => document.getElementById(id);
const isKisayollari = document.createElement('div');
isKisayollari.className = 'is-kisayollar';
$('grafik-ac').before(isKisayollari);
for (const [id, cizgi] of [
  ['grafik-ac', 'M4 4v14a2 2 0 0 0 2 2h14M9 15v-4m5 4V5m5 10V8'],
  ['merkez-ac', 'M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Zm0 8 3 3 5-6'],
  ['hafiza-ac', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
]) {
  const simge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  simge.setAttribute('viewBox', '0 0 24 24');
  simge.setAttribute('aria-hidden', 'true');
  const yol = document.createElementNS(simge.namespaceURI, 'path');
  yol.setAttribute('d', cizgi);
  simge.append(yol);
  $(id).prepend(simge);
  isKisayollari.append($(id));
}
const solAyrinti = solBolumleriKur($('sol'), {
  sohbet: {
    mumkun: () => Boolean(sohbetSecimi),
    ac: () => { sekmeyiAc(true); sohbetiGoster(); $('sohbet-kaydir').focus({preventScroll:true}); },
    kapat: () => sohbetPaneKapat(),
    acik: () => sohbetAcik(),
  },
});
const ajanlar = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };
const isAjanlari = { ...ajanlar, gemini: MODEL_AJANLARI.gemini };
const TESLIM_SINIR = 8;
const teslimDurumlari = new Set(['tamam', 'kota', 'hata', 'ihlal', 'yarida', 'durduruldu']);
const filtreAdlari = { hepsi: 'Hepsi', claude: 'Claude', gpt: 'GPT', gemini: 'Gemini', sorunlu: 'Sorunlu' };
const bekleyenSimgeleri = { soru: '?', izin: '⚑', plan: '☰', harici: '◷', alice: '✦' };
const UYARI_GIZLI = 'orkestra.uyariGizli';
const UYARI_SURESI = 2 * 60 * 60000;
const DURDUR_ONAY_MS = 3000;
const saatBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const saatSaniyeBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const tarihBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
const hareket = window.orkestraHareket;
document.addEventListener('dragstart', (olay) => {
  if (olay.target?.closest?.('.alice-marka')) olay.preventDefault();
});
const demo = document.documentElement.hasAttribute('data-demo') || new URLSearchParams(location.search).get('demo') === '1';
const NOVA_GORUNUM = true;
const ASISTAN_ADI = 'Nova';
const ASISTANA_YON = 'Nova’ya';

// Sayaç öneki ve Demo eki yazılsa da ürün adı açılıştaki başlıktan gelir.
const TEMEL_BASLIK = document.title.replace(/^\(\d+\) /, '').replace(/ · Demo$/, '') || ASISTAN_ADI;
const token = document.querySelector('meta[name="orkestra-token"]').content;
const komut = $('komut');
const komutMetin = $('komut-metin');
const bildirim = $('bildirim');
const Bildirim = window.Notification;
const dikteVar = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const proje = $('proje');
const projePaneli = $('proje-panel');
const projeListeKutusu = $('proje-liste');
const projeAra = $('proje-ara');
const TUM_BILGISAYAR = 'Tüm bilgisayar';
const TUM_BILGISAYAR_IPUCU = 'Klasör seçmen gerekmez. İstersen buradan bir proje seç.';
// Proje alanı yalnız seçilir: görünen ad düzenlenemez, arama panelin içindeki ayrı kutudadır.
let projeGorunenEtiket = '';
function projeEtiketi() { return projeGorunenEtiket; }
function projeEtiketYaz(etiket) {
  projeGorunenEtiket = String(etiket || '');
  // Aynı adlı iki klasör varsa etiket tam yoldur; düğmede yalnız klasör adı, ipucunda yol görünür.
  $('proje-etiket').textContent = klasor(projeGorunenEtiket) || TUM_BILGISAYAR;
  proje.dataset.bos = String(!projeGorunenEtiket);
}
// Bölümler sunucudan (config `projeGruplari`); kullanıcı grubu yoksa yalnız "Tüm projeler".
let projeGruplari = [{ id: 'diger', ad: 'Tüm projeler' }];
const rapor = $('rapor');
const raporMetin = $('rapor-metin');
const filtreler = [...$('filtreler').querySelectorAll('button')];
const satirlar = new Map();
const gruplar = new Map();
const istekler = new WeakSet();
let aciklar = kayitliAciklar();
let seciliProje = oku('proje') || '';
let filtre = oku('filtre');
if (!filtreler.some((dugme) => dugme.dataset.filtre === filtre)) filtre = 'hepsi';
let durum;
let bagliMi = false;
let sonVeri = 0;
let rehber;
let adimImza;
// Çalışma modu (değişken başkan): Otomatik / Ekonomik / Maksimum kalite / Manuel.
// Asıl kayıt sunucuda (data/baskan.json); yerel kopya yalnız ilk çizim için.
const dagit = $('dagit');
const ucretliApi = $('ucretli-api');
const CALISMA_MODLARI = ['otomatik', 'ekonomik', 'kalite', 'manuel'];
const MOD_NOTU = {
  otomatik: `${ASISTAN_ADI} işi tartar: basit işe hafif, büyük işe güçlü model.`,
  ekonomik: 'Yeterli en hafif model, kotası bol abonelik önce.',
  kalite: 'Her işte en güçlü model; kota daha hızlı biter.',
  manuel: `Modeli sen seçersin; ${ASISTAN_ADI} önermez.`,
};
function calismaModuCoz(deger) {
  if (CALISMA_MODLARI.includes(deger)) return deger;
  return deger === 'elle' ? 'manuel' : 'otomatik'; // eski "Elle seç / Nova seçsin" ayarı
}
function calismaModunuGoster(mod, ucretli) {
  dagit.value = calismaModuCoz(mod);
  dagit.dispatchEvent(new Event('secim-yenile'));
  $('dagit-not').textContent = MOD_NOTU[dagit.value];
  havuzOzetiYaz();
  if (typeof ucretli === 'boolean') {
    ucretliApi.setAttribute('aria-checked', String(ucretli));
    ucretliApi.textContent = ucretli ? 'Açık' : 'Kapalı';
  }
}
calismaModunuGoster(oku('dagit'), oku('ucretli-api') === 'acik');
async function baskanAyariGonder(degisiklik) {
  try {
    const yanit = await istek('/api/baskan', degisiklik);
    calismaModunuGoster(yanit.ayar.mod, yanit.ayar.ucretliApi);
    yaz('dagit', yanit.ayar.mod);
    yaz('ucretli-api', yanit.ayar.ucretliApi ? 'acik' : 'kapali');
  } catch (hata) {
    // Sunucu kabul etmediyse yerel kopyadaki son ayara dön; sessizce yanlış modda kalınmaz.
    calismaModunuGoster(oku('dagit'), oku('ucretli-api') === 'acik');
    hataGoster(komutHata, 'Çalışma modu kaydedilemedi: ' + (hata?.message || 'sunucuya ulaşılamadı'));
  }
}
async function baskanAyariOku() {
  // Eski "Elle seç" ayarı sunucuya taşınır; yoksa sunucunun varsayılanı (Otomatik) onu ezerdi.
  if (oku('dagit') === 'elle') return baskanAyariGonder({ mod: 'manuel' });
  try {
    const yanit = await istek('/api/baskan');
    calismaModunuGoster(yanit.ayar.mod, yanit.ayar.ucretliApi);
    yaz('dagit', yanit.ayar.mod);
  } catch { /* Sunucu yoksa yerel kopya görünür kalır. */ }
}
dagit.addEventListener('change', () => {
  if (komutuGonder.hazirAyar) komutuGonder.hazirAyar.calismaModu = undefined; // Son seçim operatörün elle yaptığıdır.
  calismaModunuGoster(dagit.value);
  baskanAyariGonder({ mod: dagit.value });
});
ucretliApi.addEventListener('click', () => {
  const acik = ucretliApi.getAttribute('aria-checked') !== 'true';
  calismaModunuGoster(dagit.value, acik);
  baskanAyariGonder({ ucretliApi: acik });
});
setTimeout(baskanAyariOku, 0);
let projeSecenekleri = new Map();
let projeEtiketleri = new Map();
let projeListesi = [];
let projeKartlari = [];
let projeAramasi = '';
let etkinProjeSatiri;
let teslimler = [];
let tumTeslimler = false;
let raporAcici;
let raporIstegi = 0;
let demoIstek;
let demoHazir;
const demoHazirSoz = new Promise((coz) => { demoHazir = coz; });
let aktifDikte;
let bildirimAcik = oku('bildirim') === 'acik' && Bildirim?.permission === 'granted';
let sureAni = Date.now();
let limitAni = sureAni;
let detayNo = 0;
let sohbetSecimi;
let yeniIsModu = false;
const taslaklar = new TaslakDeposu({
  depo: tarayiciDeposu(),
  hassasMi: (yazi) => hassasVeriTemizle(yazi) !== yazi || kaliciHassasTemizle(yazi) !== yazi || /(?:anahtar|api[_ -]?key|token|secret)\s*[:=]\s*\S{6,}/iu.test(yazi),
});
const taslakModelleri = new Map();
let aktifTaslakAnahtari = '';
let sohbetDurdurOnay = false;
let sohbetDurdurZamanlayici;
let ayarBekleyen = new Map();
let gosterilenUyari;
let sonGizlenenUyari;
let uyariGeriAlZamanlayici;
let uyariListeAcik = false;
let gizliUyarilar = new Map();
try {
  gizliUyarilar = new Map(Object.entries(JSON.parse(localStorage.getItem(UYARI_GIZLI)) ?? {}));
} catch { /* Geçersiz veya kapalı depolama. */ }
const onayIstekleri = new Set();
const kararaBaglananOnaylar = new Map();

function tarayiciDeposu() {
  try { return demo ? undefined : localStorage; } catch { return undefined; }
}

function oku(anahtar) {
  try { return localStorage.getItem('orkestra-' + anahtar); } catch { return null; }
}

function yaz(anahtar, deger) {
  try { localStorage.setItem('orkestra-' + anahtar, deger); } catch { /* Depolama isteğe bağlıdır. */ }
}

function kayitliAciklar() {
  try {
    const ids = JSON.parse(oku('acik'));
    if (Array.isArray(ids)) return new Set(ids.filter((id) => typeof id === 'string').slice(-20));
  } catch { /* Geçersiz kayıtla başlayabilir. */ }
  return new Set();
}

function dugum(etiket, sinif, deger) {
  const el = document.createElement(etiket);
  if (sinif) el.className = sinif;
  if (deger !== undefined) el.textContent = deger;
  return el;
}

function metin(el, deger = '', baslik = false) {
  const yazi = String(deger ?? '');
  if (el.textContent !== yazi) el.textContent = yazi;
  if (baslik && el.title !== yazi) el.title = yazi;
}

function gorunur(el, deger) {
  if (el.hidden === Boolean(deger)) el.hidden = !deger;
}

function hataGoster(el, deger = '') {
  metin(el, deger);
  gorunur(el, deger);
}

function hataBagla(giris, hata) {
  if (!hata.id) hata.id = 'hata-' + ++detayNo;
  giris.setAttribute('aria-describedby', hata.id);
}

function dugmeDurumu(dugme) {
  dugme.setAttribute('aria-disabled', String(istekler.has(dugme) || dugme.dataset.iletilebilir === 'false'));
}

function zaman(el, t) {
  const damga = new Date(t);
  metin(el, Number.isFinite(damga.getTime()) ? saatBicimi.format(damga) : '—');
  if (t && el.dateTime !== t) el.dateTime = t;
}

function sure(dakika, yeni = false) {
  const dk = Math.max(0, dakika);
  if (dk >= 1440) return Math.floor(dk / 1440) + ' gün';
  if (dk >= 60) return Math.floor(dk / 60) + ' sa' + (dk % 60 ? ' ' + dk % 60 + ' dk' : '');
  return dk === 0 && yeni ? 'az önce' : dk + ' dk';
}

function gecen(baslangic, bitis = sureAni) {
  return sure(Math.floor((bitis - Date.parse(baslangic)) / 60000), true);
}

function beklemeDakikasi(t) {
  return Math.max(0, Math.floor((sureAni - new Date(t).getTime()) / 60000)) || 0;
}

function klasor(yol) {
  const deger = String(yol || '');
  return deger.split(/[\\/]/).filter(Boolean).at(-1) || deger;
}

function modelKatalogKaydi(model) {
  const aranan = model?.trim().toLowerCase();
  return kutu.modeller().find(({ id, ad }) => id.toLowerCase() === aranan || ad.toLowerCase() === aranan);
}

function modelAdi(model, ajan) {
  if (!model?.trim()) return '';
  const katalog = modelKatalogKaydi(model);
  const grup = ajan ?? katalog?.ajan;
  if (grup === 'gemini') {
    const etiket = katalog?.ad || ajanModelAdi(model);
    return /^Gemini\b/i.test(etiket) ? etiket : MODEL_AJANLARI.gemini + ' · ' + etiket;
  }
  if (grup === 'gpt') return MODEL_AJANLARI.gpt + ' · ' + (katalog?.ad || model.trim());
  return /^(?:claude-)?fable(?:[-\s]|$)/i.test(model?.trim()) ? 'Opus' : ajanModelAdi(model);
}

function aktif(is) {
  return is.durum === 'calisiyor' || is.durum === 'bekliyor';
}

function sessizOturum(is, an = sureAni) {
  return sessizHariciOturum(is, an);
}

function gorunurAktif(is, an = sureAni) {
  return (aktif(is) && !sessizOturum(is, an)) || kararBekliyorMu(is);
}

function kararBekliyorMu(is, kaynakDurum = durum) {
  return isGorunenDurum(is, kaynakDurum) === 'bekliyor';
}

// Her satır için listeyi baştan kurmamak üzere; her yeni durumda sıfırlanır.
let kararBellegi;
function kararIsleri(kaynakDurum = durum) {
  if (kararBellegi?.kaynak !== kaynakDurum) {
    kararBellegi = { kaynak: kaynakDurum, isler: kararliIsler(kararListesi(kaynakDurum)) };
  }
  return kararBellegi.isler;
}

function isGorunenDurum(is, kaynakDurum = durum, an = sureAni) {
  return isDurumu(is, kararIsleri(kaynakDurum), an);
}

function bugunBitenler() {
  return bitenIsler(durum?.isler ?? [], kararIsleri(), gunBasi(sureAni), sureAni);
}

function teslimMi(is) {
  return teslimDurumlari.has(is.durum);
}

function bitis(is) {
  return is.bitti || is.sonHareket || is.basladi;
}

function baglanti(bagli) {
  bagliMi = bagli;
  if (aktifOrkestraSekme === 'ajanlar') orkestraAjanlariYaz();
  if (durum) adimiYaz();
  const el = $('baglanti');
  if (el) {
    el.dataset.bagli = String(bagli);
    metin(el, demo ? 'Demo' : bagli ? 'bağlı' : 'bağlantı koptu, yeniden deneniyor');
    if (demo) el.title = 'Örnek verilerle çalışır. Gerçek ajanlara komut gönderilmez.';
  }
  const kapsayici = document.querySelector('.uygulama');
  if (!kapsayici) return;
  let uyari = $('baglanti-uyari');
  if (demo || bagli) {
    if (uyari) uyari.hidden = true;
    return;
  }
  if (!uyari) {
    uyari = document.createElement('div');
    uyari.id = 'baglanti-uyari';
    uyari.className = 'baglanti-uyari';
    uyari.setAttribute('role', 'status');
    uyari.setAttribute('aria-live', 'polite');
    uyari.textContent = 'Sunucu bağlantısı kesildi — yeniden bağlanılıyor…';
    kapsayici.append(uyari);
  }
  uyari.hidden = false;
}

function projeYolu() {
  return seciliProje;
}

function projeYoluGoster() {
  const yol = projeYolu();
  metin($('proje-yol'), yol, true);
  gorunur($('proje-yol'), yol && yol !== projeEtiketi());
  proje.title = yol ? yol + ' · değiştirmek için tıkla' : TUM_BILGISAYAR_IPUCU;
}

function projeleriGuncelle({ projeKartlari: kartlar, projeler = [], projeGruplari: bolumler }) {
  kartlar ??= projeler.map((yol) => ({ yol, ad: klasor(yol), grup: 'diger' }));
  const bolumDegisti = Array.isArray(bolumler) && JSON.stringify(bolumler) !== JSON.stringify(projeGruplari);
  if (bolumDegisti) projeGruplari = bolumler;
  if (!bolumDegisti && kartlar.length === projeKartlari.length && kartlar.every(({ yol, ad, grup, sonT }, i) => {
    const onceki = projeKartlari[i];
    return yol === onceki.yol && ad === onceki.ad && grup === onceki.grup && sonT === onceki.sonT;
  })) return;
  const eskiEtiket = projeEtiketleri.get(seciliProje) ?? seciliProje;
  const secimGorunuyor = projeEtiketi() === eskiEtiket || projeEtiketi() === seciliProje;
  projeKartlari = [...kartlar];
  projeListesi = kartlar.map(({ yol }) => yol);
  projeSecenekleri = new Map();
  projeEtiketleri = new Map();
  const adetler = new Map();
  for (const { ad } of kartlar) {
    const kucukAd = ad.toLocaleLowerCase('tr-TR');
    adetler.set(kucukAd, (adetler.get(kucukAd) || 0) + 1);
  }
  for (const { yol, ad } of kartlar) {
    const deger = adetler.get(ad.toLocaleLowerCase('tr-TR')) === 1 ? ad : yol;
    projeSecenekleri.set(deger.toLocaleLowerCase('tr-TR'), yol);
    projeEtiketleri.set(yol, deger);
  }
  if (secimGorunuyor) projeEtiketYaz(projeEtiketleri.get(seciliProje) ?? seciliProje);
  // localStorage'da kalan eski/silinmiş bir çalışma klasörü /api/oturumlar 403 vermesin.
  if (seciliProje && !projeListesi.includes(seciliProje)) {
    seciliProje = '';
    yaz('proje', '');
    projeEtiketYaz('');
    oturumlar.proje('');
  } else if (seciliProje) {
    oturumlar.proje(seciliProje);
  }
  projeYoluGoster();
  if (!projePaneli.hidden) projePaneliniYaz();
  orkestraAktifPanoGuncelle();
}

function projeSonKullanim(sonT, bugun) {
  if (!sonT) return '';
  const tarih = new Date(sonT);
  const gun = Math.max(0, (bugun - Date.UTC(tarih.getFullYear(), tarih.getMonth(), tarih.getDate())) / 86400000);
  if (!Number.isFinite(gun)) return '';
  if (gun === 0) return 'bugün';
  if (gun === 1) return 'dün';
  if (gun < 30) return `${gun} gün önce`;
  return `${Math.floor(gun / 30)} ay önce`;
}

function projeSatiriniVurgula(satir, kaydir = false) {
  etkinProjeSatiri?.classList.remove('etkin');
  etkinProjeSatiri = satir;
  if (!satir) {
    proje.removeAttribute('aria-activedescendant');
    return;
  }
  satir.classList.add('etkin');
  proje.setAttribute('aria-activedescendant', satir.id);
  if (kaydir) satir.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function projePaneliniYaz() {
  const sorgu = projeAramasi;
  const oncekiSatir = etkinProjeSatiri;
  const arsivAcik = sorgu || projeListeKutusu.querySelector('details')?.open;
  const eslesenler = sorgu ? projeKartlari.filter(({ ad, yol }) =>
    ad.toLocaleLowerCase('tr-TR').includes(sorgu) || yol.toLocaleLowerCase('tr-TR').includes(sorgu)) : projeKartlari;
  const bugun = new Date();
  const gun = Date.UTC(bugun.getFullYear(), bugun.getMonth(), bugun.getDate());
  const bilinen = new Set(projeGruplari.map(({ id }) => id));
  const gruplar = projeGruplari.map(({ id, ad, kapali }) => [id, ad, eslesenler.filter((kart) =>
    kart.grup === id || (id === 'diger' && !bilinen.has(kart.grup))), kapali]);
  if (!sorgu) {
    const son = projeKartlari.filter(({ sonT }) => Number.isFinite(Date.parse(sonT)))
      .sort((a, b) => Date.parse(b.sonT) - Date.parse(a.sonT)).slice(0, 5);
    gruplar.unshift(['son', 'Son kullanılanlar', son]);
  }
  const icerik = document.createDocumentFragment();
  let etkin;
  const tumEslesir = !sorgu || TUM_BILGISAYAR.toLocaleLowerCase('tr-TR').includes(sorgu);
  if (tumEslesir) {
    const secili = !seciliProje;
    const bolum = dugum('div', 'proje-bolum proje-bolum-genel');
    const satir = dugum('div', 'proje-satir');
    satir.id = 'proje-secenek-tum';
    satir.dataset.yol = '';
    satir.title = TUM_BILGISAYAR_IPUCU;
    satir.tabIndex = -1;
    satir.setAttribute('role', 'option');
    satir.setAttribute('aria-selected', String(secili));
    const ad = dugum('span', 'proje-satir-ad');
    ad.append(dugum('span', 'kes', TUM_BILGISAYAR));
    if (secili) {
      const isaret = dugum('span', 'proje-secili-isaret', ' ✓');
      isaret.setAttribute('aria-hidden', 'true');
      ad.append(isaret);
    }
    satir.append(ad);
    bolum.append(satir);
    icerik.append(bolum);
    if (oncekiSatir?.id === satir.id) etkin = satir;
  }
  for (const [grup, ad, kartlar, kapali] of gruplar) {
    if (!kartlar.length) continue;
    const arsiv = Boolean(kapali);
    const bolum = dugum(arsiv ? 'details' : 'div', 'proje-bolum');
    const baslik = dugum(arsiv ? 'summary' : 'div', 'proje-bolum-baslik');
    baslik.id = 'proje-grup-' + grup;
    baslik.append(dugum('span', '', ad), dugum('span', 'proje-bolum-adet', (arsiv ? ' · ' : '') + kartlar.length));
    const satirlar = dugum('div');
    satirlar.setAttribute('role', 'group');
    satirlar.setAttribute('aria-labelledby', baslik.id);
    if (arsiv) {
      bolum.open = Boolean(arsivAcik);
      baslik.tabIndex = -1;
    }
    for (const [i, kart] of kartlar.entries()) {
      const secili = kart.yol === seciliProje;
      const satir = dugum('div', 'proje-satir');
      satir.id = `proje-secenek-${grup}-${i}`;
      satir.dataset.yol = kart.yol;
      satir.title = kart.yol;
      satir.tabIndex = -1;
      satir.setAttribute('role', 'option');
      satir.setAttribute('aria-selected', String(secili));
      const ad = dugum('span', 'proje-satir-ad');
      ad.append(dugum('span', 'kes', kart.ad));
      if (secili) {
        const isaret = dugum('span', 'proje-secili-isaret', ' ✓');
        isaret.setAttribute('aria-hidden', 'true');
        ad.append(isaret);
      }
      satir.append(ad, dugum('span', 'proje-satir-zaman', projeSonKullanim(kart.sonT, gun)));
      satirlar.append(satir);
      if ((oncekiSatir?.dataset?.yol ?? oncekiSatir?.title) === kart.yol && oncekiSatir.closest('.proje-bolum')?.firstElementChild.id === baslik.id) etkin = satir;
    }
    bolum.append(baslik, satirlar);
    icerik.append(bolum);
  }
  if (!icerik.childElementCount) {
    icerik.append(dugum('div', 'proje-eslesme-yok', projeKartlari.length ? 'Eşleşen proje yok. Aramayı temizle ya da + ile yeni proje aç.' : 'Henüz proje yok. + ile yeni proje aç.'));
  }
  projeListeKutusu.replaceChildren(icerik);
  // Az projede arama kutusu kalabalık yapar; yazarak arama yine çalışır.
  projeAra.parentElement.hidden = projeKartlari.length < 7 && !sorgu;
  projeSatiriniVurgula(etkin);
}

function projePaneliniAc() {
  if (!projePaneli.hidden) return;
  projePaneliniYaz();
  projePaneli.hidden = false;
  projeListeKutusu.scrollTop = 0;
  proje.setAttribute('aria-expanded', 'true');
  projeSatiriniVurgula(projeSatirlari().find((s) => s.getAttribute('aria-selected') === 'true') || projeSatirlari()[0], true);
}

function projePaneliniKapat() {
  if (projePaneli.hidden) return;
  projePaneli.hidden = true;
  proje.setAttribute('aria-expanded', 'false');
  projeSatiriniVurgula(undefined);
  projeAramasi = '';
  projeAra.value = '';
  projeEtiketYaz(projeEtiketleri.get(seciliProje) ?? seciliProje);
  projeYoluGoster();
}

function projeSec(yol = '', etiket = projeEtiketleri.get(yol) ?? yol) {
  const temizYol = String(yol || '');
  seciliProje = temizYol;
  projePaneliniKapat();
  projeEtiketYaz(temizYol ? etiket : '');
  yaz('proje', temizYol);
  projeYoluGoster();
  projeDegisti(temizYol);
}

function projeSatirlari() {
  return [...projeListeKutusu.querySelectorAll('[role="option"]')].filter((satir) => !satir.closest('details:not([open])'));
}

function projeOkTusuylaGez(yon) {
  projePaneliniAc();
  let satirlar = projeSatirlari();
  const sira = satirlar.indexOf(etkinProjeSatiri);
  const arsiv = projeListeKutusu.querySelector('details:not([open])');
  // Arşiv başlığına odak vermeden son gruba klavyeyle erişilir.
  if (yon > 0 && sira === satirlar.length - 1 && arsiv) {
    arsiv.open = true;
    satirlar = projeSatirlari();
  }
  const sonraki = sira < 0 && yon < 0 ? satirlar.length - 1 : sira + yon;
  projeSatiriniVurgula(satirlar[Math.max(0, Math.min(sonraki, satirlar.length - 1))], true);
}

async function istek(yol, govde, { signal, aliceAraci = false, method } = {}) {
  const mesajId = govde && /^\/api\/is\/[^/]+\/mesaj$/.test(yol) ? mesajKimligi(yol, govde) : undefined;
  if (mesajId) govde = { ...govde, mesajId };
  if (demo) {
    if (!demoIstek) await demoHazirSoz; // demo.js yüklenmeden gelen istek beklesin
    const veri = await demoIstek(yol, govde, method);
    if (mesajId) mesajKimliginiUnut(mesajId);
    return veri;
  }
  const hamSes = govde instanceof Blob;
  const yontem = method || (govde === undefined ? 'GET' : 'POST');
  // Token her istekte başlıkta gider: okuma uçları da artık token ister (adres satırına konmaz).
  const ayarlar = govde === undefined
    ? { ...(method ? { method } : {}), headers: { 'x-orkestra-token': token } }
    : {
      method: yontem,
      headers: { 'Content-Type': hamSes ? govde.type : 'application/json', 'x-orkestra-token': token },
      body: hamSes ? govde : JSON.stringify(govde),
    };
  const yanit = await fetch(yol, { ...ayarlar, signal });
  const veri = await yanit.json().catch(() => null);
  if (!yanit.ok || veri === null || veri?.hata) {
    throw Object.assign(new Error(veri?.hata || 'İstek tamamlanamadı.'), {
      status: yanit.status, adaylar: veri?.adaylar, oneriler: veri?.oneriler,
      ...(veri && 'eslesti' in veri ? { eslesti: veri.eslesti } : {}),
      ...(veri?.kod ? { kod: veri.kod } : {}),
      ...(aliceAraci ? { oneri: veri?.oneri, izinli: veri?.izinli, ust: veri?.ust } : {}),
    });
  }
  if (mesajId) mesajKimliginiUnut(mesajId);
  return veri;
}

function dikteyiBirak(kayit) {
  aktifDikte = undefined;
  clearInterval(kayit.olcum);
  clearTimeout(kayit.zamanlayici);
  kayit.akis?.getTracks().forEach((iz) => iz.stop());
  kayit.ses?.close().catch(() => {});
  kayit.dugme.setAttribute('aria-pressed', 'false');
  kayit.seviye.hidden = true;
  kayit.seviye.style.transform = '';
  kayit.giris.placeholder = kayit.yerTutucu;
  alice.dikteDurumu(false);
}

function dikteDurdur() {
  if (!aktifDikte) return false;
  const { kaydedici } = aktifDikte;
  if (!kaydedici) dikteyiBirak(aktifDikte);
  else if (kaydedici.state !== 'inactive') kaydedici.stop();
  return true;
}

function dikteHatasi(kayit, sorun) {
  const izinYok = sorun?.name === 'NotAllowedError' || sorun?.name === 'PermissionDeniedError';
  hataGoster(kayit.hata, izinYok ? 'Mikrofon izni yok' : 'Dikte: ' + (sorun?.message || 'hata'));
}

function dikteEkle(giris, yazi) {
  const { value, selectionStart, selectionEnd } = giris;
  const sol = value.slice(0, selectionStart);
  const sag = value.slice(selectionEnd);
  const once = /[^\s(\[{]$/.test(sol) ? ' ' : '';
  const sonra = /^[^\s.,!?;:…)}\]]/.test(sag) ? ' ' : '';
  giris.setRangeText(once + yazi + sonra, selectionStart, selectionEnd, 'end');
  giris.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Tarayıcının kaydını yerel dikte servisinin okuduğu 16 kHz WAV'a çevirir. */
async function dikteWav(kayit) {
  const cozulen = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await kayit.arrayBuffer());
  return wavYap([Int16Array.from(cozulen.getChannelData(0), (ornek) => Math.max(-1, Math.min(1, ornek)) * 32767)]);
}

async function dikteyiCoz(kayit, parcalar) {
  if (aktifDikte !== kayit) return;
  dikteyiBirak(kayit);
  const { dugme, giris, kaydedici, yerTutucu } = kayit;
  const sesiCoz = async () => {
    const ses = new Blob(parcalar, { type: parcalar[0]?.type || kaydedici.mimeType });
    if (!ses.size) throw new Error('Ses kaydedilemedi');
    const { metin } = await istek(globalThis.novaDil?.kod === 'en' ? '/api/dikte?dil=en' : '/api/dikte', demo ? ses : await dikteWav(ses));
    return metin;
  };
  dugme.setAttribute('aria-busy', 'true');
  giris.placeholder = 'yazıya dökülüyor…';
  try {
    const metin = await sesiCoz();
    if (metin.trim()) dikteEkle(giris, metin.trim());
    if (giris.isConnected && !rapor.open && !giris.closest('[hidden], [inert]')) giris.focus();
  } catch (sorun) {
    dikteHatasi(kayit, sorun);
  } finally {
    dugme.removeAttribute('aria-busy');
    giris.placeholder = yerTutucu;
  }
}

function dikteyiOlc(kayit, analiz) {
  const ornekler = new Float32Array(analiz.fftSize);
  const baslangic = performance.now();
  let toplam = 0;
  let adet = 0;
  let sonSes = baslangic;
  kayit.olcum = setInterval(() => {
    analiz.getFloatTimeDomainData(ornekler);
    let kareler = 0;
    for (const ornek of ornekler) kareler += ornek * ornek;
    const rms = Math.sqrt(kareler / ornekler.length);
    kayit.seviye.style.transform = `scaleX(${Math.min(1, rms)})`;

    const an = performance.now();
    const ayarlaniyor = an - baslangic < 300;
    const esik = Math.max(0.01, 2.5 * toplam / Math.max(1, adet));
    if (ayarlaniyor) {
      toplam += rms;
      adet++;
    } else if (rms >= esik) {
      sonSes = an;
    }
    if (an - sonSes >= 3000) dikteDurdur();
  }, 40);
}

async function dikteBaslat(giris, dugme, hata, seviye) {
  istek('/api/dikte/isit', {}).catch(() => {});
  if (aktifDikte) {
    if (aktifDikte.dugme === dugme) dikteDurdur();
    return;
  }
  if (dugme.hasAttribute('aria-busy')) return;
  const kayit = { giris, dugme, hata, seviye, yerTutucu: giris.placeholder };
  aktifDikte = kayit;
  alice.dikteDurumu(true);
  hataGoster(hata);
  try {
    const SesBaglami = window.AudioContext || window.webkitAudioContext;
    if (SesBaglami) {
      kayit.ses = new SesBaglami();
      kayit.ses.resume().catch(() => {});
    }
    const akis = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (aktifDikte !== kayit) {
      akis.getTracks().forEach((iz) => iz.stop());
      return;
    }
    kayit.akis = akis;
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/wav']
      .find((tip) => MediaRecorder.isTypeSupported(tip));
    if (!mimeType && !demo) throw new Error('Tarayıcı uyumlu bir ses biçiminde kayıt yapamıyor');
    const kaydedici = new MediaRecorder(akis, mimeType ? { mimeType } : undefined);
    const parcalar = [];
    kaydedici.addEventListener('dataavailable', ({ data }) => { if (data.size) parcalar.push(data); });
    kaydedici.addEventListener('stop', () => dikteyiCoz(kayit, parcalar), { once: true });
    kaydedici.addEventListener('error', ({ error }) => {
      if (aktifDikte !== kayit) return;
      dikteyiBirak(kayit);
      dikteHatasi(kayit, error);
    });
    const analiz = kayit.ses?.createAnalyser();
    if (analiz) kayit.ses.createMediaStreamSource(akis).connect(analiz);
    kaydedici.start();
    kayit.kaydedici = kaydedici;
    dugme.setAttribute('aria-pressed', 'true');
    giris.placeholder = 'dinliyor…';
    seviye.hidden = false;
    if (analiz) dikteyiOlc(kayit, analiz);
    kayit.zamanlayici = setTimeout(dikteDurdur, 120000);
  } catch (sorun) {
    if (aktifDikte !== kayit) return;
    dikteyiBirak(kayit);
    dikteHatasi(kayit, sorun);
  }
}

function dikteBagla(form, giris, hata) {
  if (!dikteVar) return;
  const dugme = form.querySelector('.mikrofon');
  const alan = dugum('div', 'dikte-alani');
  const seviye = dugum('div', 'dikte-seviye');
  seviye.hidden = true;
  seviye.setAttribute('aria-hidden', 'true');
  giris.before(alan);
  alan.append(giris, seviye);
  hataBagla(dugme, hata);
  dugme.hidden = false;
  dugme.addEventListener('click', () => {
    dikteBaslat(giris, dugme, hata, seviye);
  });
}

async function islem(dugme, hata, eylem, sonuc, komutGonder = false) {
  if (istekler.has(dugme)) return;
  istekler.add(dugme);
  dugme.setAttribute('aria-busy', 'true');
  dugmeDurumu(dugme);
  if (komutGonder) dugme.firstChild.nodeValue = 'Gönderiliyor… ';
  hataGoster(hata);
  try {
    const veri = await eylem();
    sonuc?.(veri);
  } catch (sorun) {
    const mesaj = modelHatasi(sorun) ? hataMesaji(sorun) : sorun instanceof TypeError ? 'hata' : sorun.message || 'hata';
    hataGoster(hata, mesaj);
  } finally {
    istekler.delete(dugme);
    dugme.removeAttribute('aria-busy');
    dugmeDurumu(dugme);
    if (komutGonder) dugme.firstChild.nodeValue = 'Gönder ';
  }
}

function sirala(ebeveyn, cocuklar) {
  let konum = ebeveyn.firstElementChild;
  for (const cocuk of cocuklar) {
    if (cocuk === konum) {
      konum = konum.nextElementSibling;
    } else if (cocuk.isConnected && ebeveyn.isConnected && ebeveyn.moveBefore) {
      ebeveyn.moveBefore(cocuk, konum);
    } else {
      ebeveyn.insertBefore(cocuk, konum);
    }
  }
}

function listeyiYamala(kutu, ogeler, anahtar, olustur, kaydir = false) {
  const cocuklar = [...kutu.children];
  const onceki = new Map(cocuklar.map((el) => [el.dataset.anahtar, el]));
  const tekrar = new Map();
  const sirali = ogeler.map((oge) => {
    const temel = anahtar(oge);
    const sira = tekrar.get(temel) || 0;
    tekrar.set(temel, sira + 1);
    const kimlik = JSON.stringify([temel, sira]);
    const bulunan = onceki.get(kimlik);
    if (bulunan) {
      onceki.delete(kimlik);
      return bulunan;
    }
    const el = olustur(oge);
    el.dataset.anahtar = kimlik;
    return el;
  });
  if (sirali.length === cocuklar.length && sirali.every((el, i) => el === cocuklar[i])) return;
  const oncekiKonum = kutu.scrollTop;
  const altta = kaydir && kutu.scrollHeight - kutu.clientHeight - oncekiKonum <= 2;
  for (const el of onceki.values()) el.remove();
  sirala(kutu, sirali);
  if (kaydir && !kutu.hidden) kutu.scrollTop = altta ? kutu.scrollHeight : oncekiKonum;
}

const sadeHata = (metin) => hamCiktiMi(metin) ? hamCiktiOzeti(metin) : metin;

function etkinlikSatiri(etkinlik) {
  const el = dugum('div', 'akis-satir');
  el.dataset.tur = etkinlik.tur;
  const saat = dugum('time');
  zaman(saat, etkinlik.t);
  if (etkinlik.tur === 'metin') {
    // Başkanın cevabı: paragraf, madde ve kod biçimiyle, tam haliyle.
    const govde = dugum('div', 'akis-cevap');
    govde.append(raporBicimle(etkinlik.metin));
    el.append(saat, govde);
  } else {
    el.append(saat, dugum('p', '', etkinlik.tur === 'hata' ? sadeHata(etkinlik.metin) : etkinlik.metin));
  }
  return el;
}

function dosyaSatiri(yol) {
  const el = dugum('li');
  const ad = dugum('span', 'kes', yol);
  ad.title = yol;
  el.append(ad);
  return el;
}

function isYolu(satir, eylem) {
  return '/api/is/' + encodeURIComponent(satir.veri.id) + '/' + eylem;
}

const cevaplananSorular = new Map();

function cevaplananSoruKarti(ozet) {
  const detay = dugum('details', 'sohbet-kart-katli');
  detay.dataset.kararTur = 'soru';
  detay.dataset.ton = ozet.ton;
  const baslik = dugum('summary', 'sohbet-kart-ozet');
  const nokta = dugum('i', 'sohbet-kart-nokta');
  nokta.setAttribute('aria-hidden', 'true');
  const yazi = dugum('span', 'sohbet-kart-ozet-yazi', ozet.tekSatir);
  yazi.title = ozet.tekSatir;
  baslik.append(nokta, yazi);
  const govde = dugum('div', 'sohbet-kart-govde');
  const liste = dugum('dl', 'sohbet-soru-cevap-liste');
  for (const madde of ozet.maddeler) {
    liste.append(dugum('dt', '', madde.soru), dugum('dd', '', madde.yanit));
  }
  if (!ozet.maddeler.length) govde.append(dugum('p', 'soluk', ozet.tekSatir));
  else govde.append(liste);
  detay.append(baslik, govde);
  return detay;
}

function soruYamala(satir, bekleyen) {
  const kutu = satir.soru;
  const isId = satir.veri?.id;
  const anahtar = bekleyen?.id || (isId && cevaplananSorular.has(isId) ? 'cevap:' + cevaplananSorular.get(isId).id : undefined);
  if (satir.soruId === anahtar) return;
  satir.soruId = anahtar;
  kutu.replaceChildren();
  if (!bekleyen?.sorular.length) {
    const cevaplanan = isId ? cevaplananSorular.get(isId) : undefined;
    gorunur(kutu, Boolean(cevaplanan));
    if (cevaplanan) kutu.append(cevaplananSoruKarti(cevaplanan.ozet));
    return;
  }
  if (isId) cevaplananSorular.delete(isId);
  gorunur(kutu, true);

  const form = dugum('form', 'soru');
  const hata = dugum('p', 'hata');
  hata.setAttribute('role', 'alert');
  hata.hidden = true;
  const onay = dugum('button', '', 'Yanıtı gönder');
  onay.type = 'submit';
  const secimler = [];
  const dugmeler = [];
  let bekliyor = false;
  function gonder(dugme) {
    if (bekliyor || secimler.some(({ degerler }) => !degerler.size)) return;
    const cevaplar = Object.fromEntries(secimler.map(({ soru, degerler }) => [
      soru.question,
      soru.options.map(({ label }) => label).filter((label) => degerler.has(label)).join(', '),
    ]));
    bekliyor = true;
    islem(dugme, hata, () => istek(isYolu(satir, 'cevap'), { soruId: bekleyen.id, cevaplar }), () => {
      if (isId) {
        cevaplananSorular.set(isId, { id: bekleyen.id, ozet: soruCevabiOzeti(bekleyen, cevaplar) });
        if (cevaplananSorular.size > 40) cevaplananSorular.delete(cevaplananSorular.keys().next().value);
        soruYamala(satir, undefined);
      }
    }).finally(() => { bekliyor = false; });
  }
  for (const soru of bekleyen.sorular) {
    const grup = dugum('fieldset');
    const baslik = dugum('legend');
    baslik.tabIndex = -1;
    if (soru.header) baslik.append(dugum('small', 'soluk', soru.header));
    baslik.append(document.createTextNode(soru.question));
    grup.append(baslik);
    const degerler = new Set();
    secimler.push({ soru, degerler });
    const grupDugmeleri = [];
    for (const secenek of soru.options) {
      const ad = dugum('span', '', secenek.label);
      if (secenek.description) ad.append(dugum('small', '', secenek.description));
      const kontrol = dugum(soru.multiSelect ? 'label' : 'button', 'soru-secenek');
      if (soru.multiSelect) {
        const onayKutusu = dugum('input');
        onayKutusu.type = 'checkbox';
        onayKutusu.addEventListener('change', () => {
          if (onayKutusu.checked) degerler.add(secenek.label);
          else degerler.delete(secenek.label);
          onayDurumu();
        });
        kontrol.append(onayKutusu);
      } else {
        kontrol.type = 'button';
        kontrol.setAttribute('aria-pressed', 'false');
        kontrol.addEventListener('click', () => {
          if (bekliyor) return;
          degerler.clear();
          degerler.add(secenek.label);
          for (const dugme of grupDugmeleri) dugme.setAttribute('aria-pressed', String(dugme === kontrol));
          onayDurumu();
        });
        grupDugmeleri.push(kontrol);
      }
      kontrol.append(ad);
      grup.append(kontrol);
      dugmeler.push(kontrol);
    }
    form.append(grup);
  }
  function onayDurumu() {
    onay.disabled = secimler.some(({ degerler }) => !degerler.size);
  }
  onayDurumu();
  form.append(onay, hata);
  hataBagla(form, hata);
  for (const dugme of [...dugmeler, onay]) dugme.setAttribute('aria-describedby', hata.id);
  form.addEventListener('submit', (olay) => {
    olay.preventDefault();
    gonder(onay);
  });
  kutu.append(form);
}

function soruBaglantisiYamala(satir, bekleyen) {
  const kutu = satir.soru;
  const anahtar = bekleyen?.id;
  if (satir.soruId === anahtar) return;
  satir.soruId = anahtar;
  kutu.replaceChildren();
  gorunur(kutu, bekleyen?.sorular?.length);
  if (!bekleyen?.sorular?.length) return;
  const kart = dugum('div', 'soru-baglanti-kart');
  const metinEl = dugum('p', 'soru-baglanti-ozet', bekleyen.sorular[0]?.question || 'Yanıt bekleyen soru var.');
  const git = dugum('button', 'soru-baglanti', 'Soruyu yanıtla →');
  git.type = 'button';
  git.addEventListener('click', () => {
    bekleyeniAc(satir.veri.id, { proje: satir.veri.proje, baslik: satir.veri.gorev }, { odakTur: 'soru', olayId: bekleyen.id });
  });
  kart.append(metinEl, git);
  kutu.append(kart);
}

function acikYamala(satir, acik) {
  satir.dugme.setAttribute('aria-expanded', String(acik));
  satir.detay.dataset.acik = String(acik);
  satir.detay.inert = !acik;
}

function acikDegistir(satir, acik) {
  aciklar.delete(satir.veri.id);
  if (acik) aciklar.add(satir.veri.id);
  yaz('acik', JSON.stringify([...aciklar].slice(-20)));
  acikYamala(satir, acik);
  if (acik && gorunurAktif(satir.veri)) cekirdek.secili(satir.veri.id);
}

function durdurIkonu() {
  const ikon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ikon.setAttribute('viewBox', '0 0 12 12');
  ikon.setAttribute('width', '10');
  ikon.setAttribute('height', '10');
  ikon.setAttribute('aria-hidden', 'true');
  const kare = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  kare.setAttribute('x', '2');
  kare.setAttribute('y', '2');
  kare.setAttribute('width', '8');
  kare.setAttribute('height', '8');
  kare.setAttribute('rx', '1');
  kare.setAttribute('fill', 'currentColor');
  ikon.append(kare);
  return ikon;
}

function durdurOnaySifirla(satir) {
  if (satir.durdurZamanlayici) {
    clearTimeout(satir.durdurZamanlayici);
    satir.durdurZamanlayici = undefined;
  }
  satir.durdurOnay = false;
  delete satir.hizliDurdur.dataset.onay;
  satir.hizliDurdur.replaceChildren(durdurIkonu());
  const etiket = 'Durdur: ' + satir.veri.gorev;
  satir.hizliDurdur.setAttribute('aria-label', etiket);
  satir.hizliDurdur.title = etiket;
}

function isiSec(is) {
  if (is.tur === 'oturum') {
    const sessionId = is.sessionId || is.id.replace(/^oturum:/, '');
    sohbetiSec({ sessionId, proje: is.proje, baslik: is.gorev, is });
  } else {
    sohbetiSec({ isId: is.id, sessionId: is.sessionId, proje: is.proje, baslik: is.gorev, is, serit: is.tur === 'serit' });
  }
}

function satirOlustur(is) {
  const el = $('is-sablon').content.firstElementChild.cloneNode(true);
  const sec = (sinif) => el.querySelector('.' + sinif);
  const hizliDurdur = dugum('button', 'is-hizli-durdur');
  hizliDurdur.type = 'button';
  hizliDurdur.hidden = true;
  hizliDurdur.append(durdurIkonu());
  const claudeda = dugum('span', 'is-claudeda', "Claude'da");
  claudeda.hidden = true;
  const hizliHata = dugum('p', 'hata is-hizli-hata');
  hizliHata.setAttribute('role', 'alert');
  hizliHata.hidden = true;
  hataBagla(hizliDurdur, hizliHata);
  const satir = {
    el, veri: is, dugme: sec('is-dugme'), detay: sec('detay'), ajan: sec('is-ajan'),
    gorev: sec('is-gorev'), proje: sec('is-proje'), sure: sec('is-sure'), durum: sec('is-durum'),
    saat: sec('is-saat'), dosyaAdet: sec('is-dosya-adet'), meta: sec('is-meta'), sessiz: sec('is-sessiz'),
    soru: sec('soru-kutusu'), akis: sec('akis'), gunluk: sec('gunluk'), oturumNotu: sec('oturum-notu'),
    ozet: sec('ozet'), hata: sec('is-hata'), dosyalar: sec('dosyalar'), mesaj: sec('mesaj'),
    kontroller: sec('kontroller'), hizliDurdur, claudeda, hizliHata,
    durdurOnay: false, durdurZamanlayici: undefined,
  };
  satir.detay.before(hizliDurdur, hizliHata);
  satir.dugme.append(claudeda);
  el.dataset.id = is.id;
  satir.detay.id = 'detay-' + ++detayNo;
  satir.dugme.setAttribute('aria-controls', satir.detay.id);
  acikYamala(satir, aciklar.has(is.id));
  satir.dugme.addEventListener('click', () => {
    acikDegistir(satir, satir.detay.inert);
    isiSec(satir.veri);
    sohbetiGoster();
  });
  hizliDurdur.addEventListener('click', () => {
    if (istekler.has(hizliDurdur)) return;
    if (!satir.durdurOnay) {
      satir.durdurOnay = true;
      hizliDurdur.dataset.onay = 'true';
      hizliDurdur.textContent = 'Durdur?';
      hizliDurdur.setAttribute('aria-label', 'Durdurmayı onayla: ' + satir.veri.gorev);
      hizliDurdur.title = 'Durdurmak için tekrar tıkla';
      hataGoster(hizliHata);
      satir.durdurZamanlayici = setTimeout(() => durdurOnaySifirla(satir), DURDUR_ONAY_MS);
      return;
    }
    durdurOnaySifirla(satir);
    const seritMi = satir.veri.tur === 'serit';
    const yol = seritMi
      ? '/api/serit/' + encodeURIComponent(satir.veri.id) + '/durdur'
      : isYolu(satir, 'durdur');
    const { id } = satir.veri;
    islem(hizliDurdur, hizliHata, () => istek(yol, {}), (yanit) => {
      metin($('duyuru'), seritMi ? 'Şerit durduruldu' : 'Tur durduruldu · Oturum açık');
      siradakileriGeriKoy(id, yanit?.geriDonen);
    });
  });
  hizliDurdur.addEventListener('keydown', (olay) => {
    if (olay.key === 'Escape' && satir.durdurOnay) {
      olay.preventDefault();
      olay.stopPropagation();
      durdurOnaySifirla(satir);
    }
  });

  const mesajMetin = satir.mesaj.querySelector('textarea');
  const mesajGonder = satir.mesaj.querySelector('button[type="submit"]');
  satir.mesajGonder = mesajGonder;
  const mesajHata = satir.mesaj.querySelector('.hata');
  hataBagla(mesajMetin, mesajHata);
  hataBagla(mesajGonder, mesajHata);
  if (is.tur === 'baskan') dikteBagla(satir.mesaj, mesajMetin, mesajHata);
  satir.mesaj.addEventListener('submit', (olay) => {
    olay.preventDefault();
    const taslak = mesajMetin.value;
    if (!taslak.trim() || !satir.veri.mesajAlir) return;
    const anahtar = hedefAnahtari({ isId: satir.veri.id });
    const model = taslakModelleri.get(anahtar);
    const metin = taslak.trim();
    const govde = { metin, ...(model ? { model } : {}) };
    islem(mesajGonder, mesajHata, () => istek(isYolu(satir, 'mesaj'), govde), function gonderildi(yanit) {
      if (yanit?.onayId) {
        (komutuGonder.onayBekleyen ??= new Map()).set(yanit.onayId, () => gonderildi({}));
        aliceOnayKartinaGit(yanit.onayId);
        return;
      }
      taslakModeliniTemizle(anahtar, model);
      if (mesajMetin.value === taslak) mesajMetin.value = '';
    });
  });

  satir.eylemler = {};
  for (const dugme of satir.kontroller.querySelectorAll('button')) {
    const ad = dugme.dataset.eylem;
    const hata = dugme.nextElementSibling;
    satir.eylemler[ad] = dugme.parentElement;
    hataBagla(dugme, hata);
    if (ad === 'durdur' || ad === 'kapat') {
      const kapat = ad === 'kapat';
      const yazi = kapat ? dugme.textContent : 'Bu turu durdur';
      let onay = false;
      let zamanlayici;
      const sifirla = () => {
        clearTimeout(zamanlayici);
        zamanlayici = undefined;
        onay = false;
        delete dugme.dataset.onay;
        metin(dugme, yazi);
      };
      if (!kapat) satir.detayDurdurSifirla = sifirla;
      dugme.addEventListener('click', () => {
        if (istekler.has(dugme)) return;
        // Duran iş sorulmadan kapanır; çalışan iş yarıda kesileceği için önce sorulur.
        if (!onay && (!kapat || (gorunurAktif(satir.veri) && isGorunenDurum(satir.veri) !== 'bosta'))) {
          onay = true;
          dugme.dataset.onay = 'true';
          metin(dugme, kapat ? 'Çalışıyor, kapatılsın mı? (3 sn)' : 'Emin misin? (3 sn)');
          zamanlayici = setTimeout(sifirla, DURDUR_ONAY_MS);
          return;
        }
        sifirla();
        const { id } = satir.veri;
        islem(dugme, hata, () => istek(isYolu(satir, ad), {}), (yanit) => {
          metin($('duyuru'), kapat ? 'Oturum kapatıldı' : 'Tur durduruldu · Oturum açık');
          siradakileriGeriKoy(id, yanit?.geriDonen);
        });
      });
      dugme.addEventListener('keydown', (olay) => {
        if (olay.key === 'Escape' && onay) {
          olay.preventDefault();
          olay.stopPropagation();
          sifirla();
        }
      });
      continue;
    }
    dugme.addEventListener('click', () => {
      if (ad === 'rapor') {
        raporuIste(satir.veri, dugme, hata);
      } else if (ad === 'duzen-kaydet') {
        hazirAyarPencere.istenAc(satir.veri, dugme);
      } else {
        islem(dugme, hata, () => istek(isYolu(satir, ad), {}));
      }
    });
  }
  return satir;
}

const sonCanliOlay = new Map();

function satirZamani(satir) {
  const is = satir.veri;
  const teslim = !gorunurAktif(is);
  const sureMetni = gecen(is.basladi, teslim ? Date.parse(bitis(is)) : sureAni);
  metin(satir.sure, sureMetni);
  const metaParcalari = [modelAdi(is.model, is.ajan), eforAdi(is.efor), is.proje && klasor(is.proje)].filter(Boolean);
  metin(satir.meta, metaParcalari.join(' · '), true);
  if (satir.sessiz) {
    const sessizBilgi = !teslim ? sessizIsDurumu(is, sureAni, { sonOlayMs: sonCanliOlay.get(is.id) }) : null;
    gorunur(satir.sessiz, Boolean(sessizBilgi));
    metin(satir.sessiz, sessizBilgi?.metin || '');
    if (sessizBilgi) {
      satir.sessiz.dataset.tur = sessizBilgi.tur;
      satir.sessiz.title = sessizBilgi.aracOzet || '';
    } else {
      delete satir.sessiz.dataset.tur;
      satir.sessiz.title = '';
    }
  }
}

function satirYamala(satir, is) {
  satir.veri = is;
  const teslim = !gorunurAktif(is);
  const baskan = is.tur === 'baskan';
  const oturum = is.tur === 'oturum';
  const gorunenDurum = isGorunenDurum(is);
  const dosyaSayisi = is.degisen?.length || 0;
  satir.el.dataset.ajan = is.ajan;
  satir.el.dataset.tur = is.tur;
  satir.el.dataset.durum = gorunenDurum;
  satir.el.dataset.teslim = String(teslim);
  metin(satir.ajan, isAjanlari[is.ajan]);
  const gorunenGorev = is.tur === 'serit' ? seritBaslikTemizle(is.gorev, is.id) : is.gorev;
  metin(satir.gorev, gorunenGorev, true);
  satir.dugme.title = gorunenGorev;
  metin(satir.proje, klasor(is.proje));
  satir.proje.title = is.proje;
  metin(satir.durum, durumAdlari[gorunenDurum] || gorunenDurum);
  metin(satir.dosyaAdet, dosyaSayisi ? dosyaSayisi + ' dosya' : '');
  zaman(satir.saat, bitis(is));
  satirZamani(satir);
  gorunur(satir.saat, teslim);
  gorunur(satir.proje, teslim);
  gorunur(satir.sure, true);
  gorunur(satir.dosyaAdet, teslim && dosyaSayisi > 0);
  gorunur(satir.meta, !teslim);

  const durdurulabilir = !teslim && is.durum === 'calisiyor' && (baskan || is.tur === 'serit');
  const claudeda = !teslim && oturum;
  if (!durdurulabilir && satir.durdurOnay) durdurOnaySifirla(satir);
  gorunur(satir.hizliDurdur, durdurulabilir);
  gorunur(satir.claudeda, claudeda);
  if (!durdurulabilir) hataGoster(satir.hizliHata);
  if (durdurulabilir && !satir.durdurOnay) {
    const etiket = 'Durdur: ' + is.gorev;
    if (satir.hizliDurdur.getAttribute('aria-label') !== etiket) {
      satir.hizliDurdur.setAttribute('aria-label', etiket);
      satir.hizliDurdur.title = etiket;
    }
  }

  soruBaglantisiYamala(satir, baskan && !teslim ? is.soru : undefined);
  gorunur(satir.akis, (baskan || oturum) && is.etkinlik?.length);
  gorunur(satir.oturumNotu, oturum);
  const seritSonAdim = is.tur === 'serit' ? seritSonAdimiOzetle(is.sonSatirlar) : '';
  gorunur(satir.gunluk, is.tur === 'serit' && Boolean(seritSonAdim));
  gorunur(satir.ozet, is.ozet);
  gorunur(satir.dosyalar, is.degisen?.length);
  metin(satir.ozet, is.ozet);
  // İş listesi ham ajan çıktısını değil sade satırı gösterir; veri değişmez, ham metin sohbetin "Ham çıktı"sında kalır.
  hataGoster(satir.hata, sadeHata(is.hata));
  listeyiYamala(satir.akis, is.etkinlik || [], ({ t, tur, metin }) => JSON.stringify([t, tur, metin]), etkinlikSatiri, true);
  listeyiYamala(satir.gunluk, seritSonAdim ? [seritSonAdim] : [], (satir) => satir, (satir) => dugum('div', '', satir), true);
  listeyiYamala(satir.dosyalar, is.degisen || [], (yol) => yol, dosyaSatiri);
  gorunur(satir.mesaj, baskan);
  satir.mesajGonder.dataset.iletilebilir = String(Boolean(is.mesajAlir));
  dugmeDurumu(satir.mesajGonder);
  gorunur(satir.eylemler.durdur, baskan && is.durum === 'calisiyor');
  gorunur(satir.eylemler.kapat, baskan && !teslim);
  gorunur(satir.eylemler.rapor, is.raporVar);
  gorunur(satir.eylemler['duzen-kaydet'], teslim);
  gorunur(satir.kontroller, Object.values(satir.eylemler).some((kontrol) => !kontrol.hidden));
}

function grupOlustur(anahtar) {
  const el = dugum('div', 'grup');
  el.dataset.grup = anahtar;
  const ust = dugum('div', 'grup-ust');
  const baslik = dugum('div', 'grup-baslik');
  const ad = dugum('h3', 'kes');
  const projeAd = dugum('span', 'grup-proje kes');
  baslik.append(ad, projeAd);
  const adet = dugum('span', 'adet soluk');
  ust.append(baslik, adet);
  const anaListe = dugum('div', 'panel is-listesi grup-ana');
  const seritListe = dugum('div', 'panel is-listesi grup-seritler');
  el.append(ust, anaListe, seritListe);
  return { el, ust, ad, projeAd, adet, anaListe, seritListe };
}

function filtreyiUygula() {
  for (const dugme of filtreler) dugme.setAttribute('aria-pressed', String(dugme.dataset.filtre === filtre));
  let eslesen = 0;
  const esik = limitAni - 48 * 60 * 60000;
  for (const satir of teslimler) {
    const is = satir.veri;
    const eslesir = filtre === 'hepsi' || filtre === ajanRenkAnahtari(is.ajan) || (filtre === 'sorunlu' && sorunlar.has(is.durum));
    const uygun = eslesir && Date.parse(bitis(is)) >= esik;
    if (uygun) eslesen++;
    gorunur(satir.el, uygun && (tumTeslimler || eslesen <= TESLIM_SINIR));
  }
  const cok = eslesen > TESLIM_SINIR;
  if (!cok) tumTeslimler = false;
  const tumu = $('teslim-tumu');
  gorunur(tumu, cok);
  if (cok) {
    metin(tumu, tumTeslimler ? 'Daha az' : `Tümünü göster (${eslesen})`);
    tumu.setAttribute('aria-expanded', String(tumTeslimler));
  }
  gorunur($('teslim-listesi'), eslesen);
  const bosGoster = !eslesen && durum;
  gorunur($('teslim-bos-kutu'), bosGoster);
  if (bosGoster) {
    const filtreli = filtre !== 'hepsi';
    metin($('teslim-bos'), filtreli
      ? `Son 48 saatte ${filtreAdlari[filtre] || filtre} ile eşleşen teslim yok.`
      : 'Son 48 saatte teslim yok.');
    gorunur($('teslim-filtre-temizle'), filtreli);
  }
}

function bekleyeniAc(id, yedek, odak) {
  const satir = satirlar.get(id);
  const is = satir?.veri || durum?.isler.find((is) => is.id === id);
  if (satir) acikDegistir(satir, true);
  if (is) isiSec(is);
  else if (yedek) sohbetiSec({ isId: id, proje: yedek.proje || projeYolu(), baslik: yedek.baslik });
  else return;
  sohbetiGoster();
  if (odak?.odakTur) sohbet.kararaOdaklan(odak.odakTur, odak.olayId);
}

let beklenenAliceOnayOdak;
function aliceOnayKartinaGit(onayId) {
  const kutu = $('onay-kartlari');
  const kart = [...kutu.children].find((el) => el.dataset.onayId === onayId);
  if (!kart) { beklenenAliceOnayOdak = onayId; return; }
  beklenenAliceOnayOdak = undefined;
  window.dispatchEvent(new Event('orkestra:onay'));
  kart.scrollIntoView({ behavior: hareket?.matches ? 'auto' : 'smooth', block: 'center' });
  const baslik = kart.querySelector('h2');
  if (baslik) {
    baslik.tabIndex = -1;
    baslik.focus({ preventScroll: true });
  }
}

function bekleyenSatiriOlustur() {
  const satir = dugum('li');
  const dugme = dugum('button', 'bekleyen-satir');
  dugme.type = 'button';
  const simge = dugum('span', 'bekleyen-simge');
  simge.setAttribute('aria-hidden', 'true');
  const govde = dugum('span', 'bekleyen-govde');
  govde.append(dugum('span', 'bekleyen-is kes'), dugum('span', 'bekleyen-proje kes'));
  const not = dugum('p', 'bekleyen-not', 'Claude oturumunda bekliyor — cevabı orada ver');
  not.id = 'bekleyen-not-' + ++detayNo;
  not.hidden = true;
  dugme.append(simge, govde, dugum('span', 'bekleyen-sure'));
  dugme.addEventListener('click', () => {
    const bekleyen = satir.bekleyen;
    if (bekleyen.tur === 'alice') {
      aliceOnayKartinaGit(bekleyen.onayId);
    } else if (bekleyen.tur === 'harici') {
      not.hidden = !not.hidden;
      dugme.setAttribute('aria-expanded', String(!not.hidden));
    } else {
      bekleyeniAc(bekleyen.isId, bekleyen, { odakTur: bekleyen.tur, olayId: bekleyen.id });
    }
  });
  satir.append(dugme, not);
  return satir;
}

function birlesikBekleyenler(kaynakDurum = durum) {
  return kararListesi(kaynakDurum);
}

function bekleyenleriYaz(bekleyenler = birlesikBekleyenler()) {
  const liste = $('bekleyen-liste');
  listeyiYamala(liste, bekleyenler, ({ id }) => id, bekleyenSatiriOlustur);
  bekleyenler.forEach((bekleyen, i) => {
    const { tur, baslik, proje, ilkT } = bekleyen;
    const satir = liste.children[i];
    const [dugme, not] = satir.children;
    satir.bekleyen = bekleyen;
    metin(dugme.querySelector('.bekleyen-simge'), bekleyenSimgeleri[tur] || '•');
    metin(dugme.querySelector('.bekleyen-is'), baslik, true);
    metin(dugme.querySelector('.bekleyen-proje'), klasor(proje || ''), true);
    const dk = beklemeDakikasi(ilkT);
    metin(dugme.lastElementChild, dk === 0 ? 'şimdi' : dk < 60 ? dk + ' dk' : Math.floor(dk / 60) + ' sa');
    if (tur === 'harici') {
      dugme.setAttribute('aria-controls', not.id);
      dugme.setAttribute('aria-expanded', String(!not.hidden));
    } else {
      not.hidden = true;
      dugme.removeAttribute('aria-controls');
      dugme.removeAttribute('aria-expanded');
    }
  });
  const adet = bekleyenler.length;
  const rozet = $('bekleyen-adet');
  rozet.hidden = !adet;
  rozet.textContent = String(adet);
  $('isler-ac').setAttribute('aria-label', 'İşler ve onaylar · ' + adet + ' bekliyor');
  gorunur($('bekleyen'), Boolean(durum));
  gorunur(liste, adet > 0);
  gorunur($('bekleyen-bos'), adet === 0);
  metin($('bekleyen-baslik'), adet ? 'Senden bekleniyor · ' + adet : 'Senden bekleniyor');
  document.title = (adet ? '(' + adet + ') ' : '') + TEMEL_BASLIK + (demo ? ' · Demo' : '');
}

function gizliUyarilariYaz() {
  try { localStorage.setItem(UYARI_GIZLI, JSON.stringify(Object.fromEntries(gizliUyarilar))); }
  catch { /* Geçerli oturumda gizli kalır. */ }
}

function uyariListesiniKapat() {
  if (!uyariListeAcik) return false;
  uyariListeAcik = false;
  gorunur($('uyari-liste'), false);
  $('uyari-adet')?.setAttribute('aria-expanded', 'false');
  return true;
}

function uyariGizleId(id) {
  gizliUyarilar.set(id, Date.now() + UYARI_SURESI);
  sonGizlenenUyari = id;
  clearTimeout(uyariGeriAlZamanlayici);
  gorunur($('uyari-geri'), true);
  uyariGeriAlZamanlayici = setTimeout(() => {
    sonGizlenenUyari = undefined;
    gorunur($('uyari-geri'), false);
  }, 5000);
  uyariSeridiniYaz();
  gizliUyarilariYaz();
}

function uyariSeridiniYaz() {
  const adet = gizliUyarilar.size;
  for (const [id, bitis] of gizliUyarilar) {
    if (!Number.isFinite(bitis) || bitis <= Date.now()) gizliUyarilar.delete(id);
  }
  if (adet !== gizliUyarilar.size) gizliUyarilariYaz();
  const liste = (durum?.uyarilar ?? []).filter(({ id }) => !gizliUyarilar.has(id))
    .sort((a, b) => new Date(b.t) - new Date(a.t));
  const uyari = liste[0];
  const serit = $('uyari-seridi');
  const degisti = uyari?.id !== gosterilenUyari?.id;
  gosterilenUyari = uyari;
  if (degisti) hataGoster($('uyari-hata'));
  gorunur(serit, uyari);
  if (liste.length <= 1) uyariListeAcik = false;
  const listeEl = $('uyari-liste');
  if (uyariListeAcik && liste.length > 1) {
    listeyiYamala(listeEl, liste.slice(1), (oge) => [oge.id, oge.metin], (oge) => {
      const li = dugum('li');
      const yazi = dugum('span', '', oge.metin);
      const gizle = dugum('button', 'ust-dugme', 'Gizle');
      gizle.type = 'button';
      gizle.setAttribute('aria-label', 'Bu uyarıyı gizle (2 sa)');
      gizle.title = 'Bu uyarıyı gizle (2 sa)';
      gizle.addEventListener('click', () => kartKaldir(li, () => uyariGizleId(oge.id)));
      li.append(yazi, gizle);
      return li;
    });
  }
  gorunur(listeEl, uyariListeAcik && liste.length > 1);
  if (!uyari) return;
  serit.dataset.tur = uyari.tur;
  const basarisiz = uyari.tur === 'serit-basarisiz';
  metin($('uyari-metin'), uyari.metin, true);
  gorunur($('uyari-rapor'), basarisiz && uyari.isId);
  gorunur($('uyari-sor'), basarisiz);
  const diger = liste.length - 1;
  const adetEl = $('uyari-adet');
  metin(adetEl, diger > 0 ? `${diger} diğer uyarı` : '');
  adetEl.setAttribute('aria-expanded', String(uyariListeAcik && diger > 0));
  gorunur(adetEl, diger > 0);
}

$('uyari-gizle').addEventListener('click', () => {
  if (!gosterilenUyari) return;
  const { id } = gosterilenUyari;
  kartKaldir($('uyari-seridi'), () => {
    uyariGizleId(id);
    if (!gosterilenUyari) $('uyari-geri-al')?.focus({ preventScroll: true });
  });
});
$('uyari-geri-al').addEventListener('click', () => {
  if (!sonGizlenenUyari) return;
  gizliUyarilar.delete(sonGizlenenUyari);
  sonGizlenenUyari = undefined;
  clearTimeout(uyariGeriAlZamanlayici);
  gorunur($('uyari-geri'), false);
  uyariSeridiniYaz();
  gizliUyarilariYaz();
});
$('uyari-adet').addEventListener('click', () => {
  uyariListeAcik = !uyariListeAcik;
  uyariSeridiniYaz();
});
$('uyari-sor').addEventListener('click', () => {
  if (!gosterilenUyari) return;
  const cevir = window.novaDil?.cevir ?? String;
  komutMetin.value = cevir(gosterilenUyari.metin) + ' — ' + cevir('sebebini bul ve düzelt');
  komutMetin.focus();
  komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
});
$('uyari-rapor').addEventListener('click', (olay) => {
  const id = gosterilenUyari?.isId;
  if (!id) return;
  const uyariId = gosterilenUyari.id;
  const is = durum?.isler.find((is) => is.id === id) || { id, gorev: gosterilenUyari.metin };
  raporuIste(is, olay.currentTarget, $('uyari-hata'), () => gosterilenUyari?.id === uyariId);
});

function onayKartiOlustur(onay) {
  const kart = dugum('article', 'onay-karti');
  kart.dataset.onayId = onay.onayId;
  const baslik = dugum('h2', '', onay.islem);
  baslik.tabIndex = -1;
  const hedef = dugum('p', 'onay-hedef');
  const talimat = dugum('details');
  talimat.append(dugum('summary', '', 'Tam talimat'), dugum('p', '', onay.talimat));
  const kontrol = dugum('div', 'onay-kontrol');
  const bilgi = dugum('span', 'onay-bilgi');
  bilgi.setAttribute('role', 'status');
  const dugmeler = ['Onayla', 'Vazgeç'].map((ad, i) => {
    const dugme = dugum('button', i ? '' : 'onay-ver', ad);
    dugme.type = 'button';
    dugme.addEventListener('click', (olay) => { if (olay.isTrusted) onayiGonder(kart, i ? 'hayir' : 'evet'); });
    return dugme;
  });
  kontrol.append(...dugmeler, bilgi);
  kart.append(dugum('p', 'onay-etiket', `${ASISTAN_ADI} onay istiyor`), baslik,
    dugum('p', 'onay-ozet', onay.ozet), hedef, talimat, kontrol);
  kart.onay = { veri: onay, hedef, bilgi, dugmeler };
  return kart;
}

async function onayiGonder(kart, karar) {
  const { veri, bilgi, dugmeler } = kart.onay;
  const { onayId } = veri;
  if (veri.durum !== 'bekliyor' || onayIstekleri.has(onayId) || kararaBaglananOnaylar.has(onayId)) return;
  onayIstekleri.add(onayId);
  dugmeler.forEach((dugme) => { dugme.disabled = true; });
  metin(bilgi, 'Gönderiliyor…');
  try {
    const { isId, mesaj } = await istek('/api/alice/onay', { onayId, karar, kaynak: 'kart' });
    metin(bilgi, mesaj || '');
    // Kartı açan yazı kutuda bekliyordu; iş gerçekten gittiyse temizlenir.
    if (karar === 'evet' && isId) komutuGonder.onayBekleyen?.get(onayId)?.({ id: isId });
    komutuGonder.onayBekleyen?.delete(onayId);
    if (karar === 'evet' && isId) bekleyeniAc(isId, { proje: veri.hedef?.proje, baslik: veri.talimat.split('\n')[0] });
  } catch (sorun) {
    if (kart.onay.veri.durum === 'iletiliyor') return;
    if (sorun.status === 409) {
      kararaBaglananOnaylar.set(onayId, { veri, bitis: Date.now() + 1500 });
      onayKartlariniYaz();
      setTimeout(onayKartlariniYaz, 1500);
      return;
    }
    metin(bilgi, hataMesaji(sorun, 'Onay işlemi henüz kullanılamıyor.'));
    dugmeler.forEach((dugme) => { dugme.disabled = false; });
    dugmeler[karar === 'evet' ? 0 : 1].focus();
  } finally {
    onayIstekleri.delete(onayId);
  }
}

function onayKartlariniYaz() {
  const kutu = $('onay-kartlari');
  const bekleyenler = (durum?.aliceOnaylari ?? []).filter(({ durum }) => durum === 'bekliyor' || durum === 'iletiliyor');
  const gorunenler = new Map(bekleyenler.map((onay) => [onay.onayId, onay]));
  for (const [id, { veri, bitis }] of kararaBaglananOnaylar) {
    if (gorunenler.get(id)?.durum === 'iletiliyor') {
      kararaBaglananOnaylar.delete(id);
      continue;
    }
    if (Date.now() < bitis) gorunenler.set(id, veri);
    else if (!gorunenler.delete(id)) kararaBaglananOnaylar.delete(id);
  }
  const liste = [...gorunenler.values()];
  listeyiYamala(kutu, liste, ({ onayId }) => onayId, onayKartiOlustur);
  liste.forEach((veri, i) => {
    const kart = kutu.children[i].onay;
    const { hedef, bilgi, dugmeler } = kart;
    const oncekiDurum = kart.veri.durum;
    kart.veri = veri;
    const is = durum?.isler.find(({ id }) => id === veri.hedef?.isId);
    metin(hedef, veri.hedef?.isId ? 'İş: ' + (is?.gorev || veri.hedef.isId) : veri.hedef?.proje ? 'Proje: ' + klasor(veri.hedef.proje) : 'Nova kaydı');
    const iletiliyor = veri.durum === 'iletiliyor' || onayIstekleri.has(veri.onayId);
    const kararaBaglandi = kararaBaglananOnaylar.has(veri.onayId);
    dugmeler.forEach((dugme) => { dugme.disabled = kararaBaglandi || iletiliyor; });
    if (kararaBaglandi) metin(bilgi, 'Zaten karara bağlandı');
    else if (iletiliyor) metin(bilgi, 'Gönderiliyor…');
    else if (oncekiDurum === 'iletiliyor') metin(bilgi, '');
  });
  gorunur(kutu, liste.length);
  if (beklenenAliceOnayOdak && gorunenler.has(beklenenAliceOnayOdak)) aliceOnayKartinaGit(beklenenAliceOnayOdak);
  bekleyenleriYaz();
}

function bildirimDugmesiniYaz() {
  bildirim.setAttribute('aria-pressed', String(bildirimAcik));
  metin(bildirim, bildirimAcik ? 'Bildirim: açık' : 'Bildirim: kapalı');
  bildirim.title = bildirimAcik ? 'İş bitince ve soru gelince Windows bildirimi gösterir' : '';
}

bildirim.disabled = !Bildirim;
bildirimDugmesiniYaz();

const projeYeni = $('proje-yeni');
const projeYeniForm = $('proje-yeni-form');
const projeYeniAd = $('proje-yeni-ad');
function projeYeniGoster(ac) {
  if (ac) projePaneliniKapat();
  gorunur(projeYeniForm, ac);
  projeYeni.setAttribute('aria-expanded', String(ac));
  if (ac) projeYeniAd.focus();
  else hataGoster($('proje-yeni-hata'));
}
function projeYeniAc() {
  const ad = projeYeniAd.value.trim();
  if (!ad) { hataGoster($('proje-yeni-hata'), 'Bir ad yaz.'); projeYeniAd.focus(); return; }
  islem($('proje-yeni-ac'), $('proje-yeni-hata'), () => istek('/api/proje', { ad }), ({ yol }) => {
    projeSec(yol, yol);
    projeYeniAd.value = '';
    projeYeniGoster(false);
    metin($('duyuru'), 'Yeni proje açıldı: ' + yol);
    komutMetin.focus();
  });
}
projeYeni.addEventListener('click', () => projeYeniGoster(projeYeniForm.hidden));
$('proje-yeni-ac').addEventListener('click', projeYeniAc);
projeYeniAd.addEventListener('keydown', (olay) => {
  if (olay.key === 'Enter') { olay.preventDefault(); projeYeniAc(); }
  if (olay.key === 'Escape') { olay.preventDefault(); projeYeniGoster(false); projeYeni.focus(); }
});

bildirim.addEventListener('click', async () => {
  const kapatti = bildirimAcik;
  if (bildirimAcik) {
    bildirimAcik = false;
  } else {
    bildirim.disabled = true;
    try {
      bildirimAcik = (await Bildirim.requestPermission()) === 'granted';
    } catch {
      bildirimAcik = false;
    } finally {
      bildirim.disabled = false;
    }
  }
  const reddedildi = !bildirimAcik && !kapatti;
  yaz('bildirim', bildirimAcik ? 'acik' : 'kapali');
  bildirimDugmesiniYaz();
  if (reddedildi) {
    metin(bildirim, 'Bildirim izni verilmedi');
    bildirim.title = 'Windows ya da tarayıcı bildirime izin vermiyor. İzin verip yeniden bas.';
  } else if (bildirimAcik) bildirimGonder('deneme', 'Nova', 'Bildirimler açık. İş bitince buradan haber veririm.');
});

function bildirimGonder(id, baslik, body, secenek = {}) {
  if (!bildirimAcik || Bildirim?.permission !== 'granted') return false;
  try {
    const uyari = new Bildirim(baslik, { body, icon: '/s/ikon.svg', ...(secenek.tag ? { tag: secenek.tag } : {}) });
    uyari.onclick = () => {
      window.focus();
      if (secenek.bekleyen?.tur === 'alice') {
        aliceOnayKartinaGit(secenek.bekleyen.onayId);
      } else if (secenek.bekleyen?.tur === 'harici') {
        window.dispatchEvent(new Event('orkestra:onay'));
      } else {
        const satir = satirlar.get(id);
        if (satir?.el.hidden) {
          filtre = 'hepsi';
          tumTeslimler = true;
          yaz('filtre', filtre);
          filtreyiUygula();
        }
        bekleyeniAc(id);
      }
      uyari.close();
    };
    return true;
  } catch {
    return false;
  }
}

const unutulanOnay = unutulanOnayTakipcisi({
  depo: (() => { try { return window.localStorage; } catch { return undefined; } })(),
  gonder: (bekleyen, bilgi) => bildirimGonder(bekleyen.isId || bekleyen.id, bilgi.baslik, bilgi.govde, { tag: bilgi.tag, bekleyen }),
});

function bitisiBildir(onceki, is) {
  const baslik = bitisBildirimi(onceki, is, isGorunenDurum(is));
  // Sohbet yanıtı zaten ekrandadır; yalnız operatör başka yerdeyken haber ver.
  if (!baslik || (is.tur === 'baskan' && document.hasFocus())) return;
  bildirimGonder(is.id, isAjanlari[is.ajan] + ' · ' + baslik, is.gorev + ' — ' + klasor(is.proje), { tag: `bitti:${is.id}:${isBitisi(is)}` });
}

function odagiKoru() {
  const el = document.activeElement;
  const satir = el?.closest?.('.is');
  if (!satir) return () => {};
  const secim = typeof el.selectionStart === 'number' ? [el.selectionStart, el.selectionEnd, el.selectionDirection] : null;
  return () => {
    const kullanilabilir = (el) => el.isConnected && !el.closest('[hidden], [inert]');
    const dugme = satir.querySelector('button');
    const hedef = kullanilabilir(el) ? el : kullanilabilir(dugme) ? dugme : filtreler.find((dugme) => dugme.dataset.filtre === filtre);
    if (hedef === document.activeElement) return;
    hedef.focus({ preventScroll: true });
    if (hedef === el && secim) el.setSelectionRange(...secim);
  };
}

function durumYamala(yeni) {
  window.dispatchEvent(new Event('orkestra:render-once'));
  const odagiGeriVer = odagiKoru();
  const ilk = !durum;
  const oncekiBekleyenler = new Set(birlesikBekleyenler().map(({ id }) => id));
  sureAni = Date.now();
  if (ilk) limitAni = sureAni;
  if (durum !== yeni) sonVeri = Date.now();
  for (const is of yeni?.isler ?? []) is.gorev = isAdi(is.gorev, (isAjanlari[is.ajan] || 'Ajan') + ' işi');
  durum = yeni;
  kararBellegi = undefined;
  benYokken.durumAl(yoklukVerisi(yeni));
  adimiYaz();
  if (!demo) unutulanOnay.kontrol(birlesikBekleyenler(), sureAni);
  alice.durumAl(yeni);
  const ajanOzet = ajanOzeti(yeni, gorunurAktif, modelAdi);
  sayaclariYaz(Object.fromEntries(ajanOzet.ajanlar.map(({ ajan, sayi }) => [ajan, sayi])));
  uyariSeridiniYaz();
  onayKartlariniYaz();
  balonlar.guncelle(yeni.isler, birlesikBekleyenler());
  cekirdekIsleriniYaz();
  ajanlariYaz(yeni, gorunurAktif, modelAdi);
  projeleriGuncelle(yeni);
  hizliArama.guncelle();
  const seciliIs = sohbetSecimi && yeni.isler.find((is) => is.id === sohbetSecimi.isId);
  if (seciliIs) {
    if (seciliIs.sessionId && seciliIs.sessionId !== sohbetSecimi.sessionId) {
      sohbetSecimi.sessionId = seciliIs.sessionId;
      alice.hedefDegisti();
      oturumlar.proje(seciliIs.proje, true);
    }
    sohbetSecimi.is = seciliIs;
    for (const [ayar, id] of ayarBekleyen) if (seciliIs[ayar] === id) ayarBekleyen.delete(ayar);
    sohbet.durum(seciliIs);
    if (mesajHedefi()) kutu.ayarlariYaz(isAyarlari());
    kutuHedefiniYaz();
  }
  if (ilk && !demo) acikSohbetiGeriYukle();
  oturumlar.durum(yeni.isler, sohbetSecimi, birlesikBekleyenler());
  const BAGIMSIZ_GRUP = '__bagimsiz__';
  const anaHaritasi = new Map();
  for (const is of yeni.isler) {
    if (is.tur === 'serit') continue;
    anaHaritasi.set(is.id, is);
    if (is.sessionId && (!anaHaritasi.has(is.sessionId) || is.tur === 'baskan')) {
      anaHaritasi.set(is.sessionId, is);
    }
  }
  const grupVerileri = new Map();
  const grupAl = (id, baslik, proje, bagimsiz) => {
    let kayit = grupVerileri.get(id);
    if (!kayit) {
      kayit = { id, baslik, proje, bagimsiz, anaOgeler: [], seritOgeler: [] };
      grupVerileri.set(id, kayit);
    }
    return kayit;
  };
  const kimlikler = new Set();
  const duyuru = [];
  const yeniSatirlar = [];
  teslimler = [];
  for (const is of yeni.isler) {
    kimlikler.add(is.id);
    let satir = satirlar.get(is.id);
    const simdiAktif = gorunurAktif(is);
    if (!ilk && !simdiAktif && is.durum !== 'bosta' && !sessizOturum(is) && (!satir || gorunurAktif(satir.veri))) {
      duyuru.push(is.gorev);
    }
    if (!ilk) bitisiBildir(satir?.veri, is);
    if (!satir) {
      satir = satirOlustur(is);
      satirlar.set(is.id, satir);
      yeniSatirlar.push(satir);
    }
    satirYamala(satir, is);
    if (simdiAktif) {
      gorunur(satir.el, true);
      if (is.tur === 'serit') {
        const anaIs = is.ana ? (anaHaritasi.get(is.ana) || anaHaritasi.get('oturum:' + is.ana)) : undefined;
        if (anaIs) {
          grupAl(anaIs.id, anaIs.gorev, anaIs.proje, false).seritOgeler.push(satir.el);
        } else {
          grupAl(BAGIMSIZ_GRUP, 'Bağımsız şeritler', '', true).anaOgeler.push(satir.el);
        }
      } else {
        grupAl(is.id, is.gorev, is.proje, false).anaOgeler.push(satir.el);
      }
    } else if (teslimMi(is)) {
      teslimler.push(satir);
    } else {
      gorunur(satir.el, false);
    }
  }

  const siraliGruplar = [...grupVerileri.values()].sort((a, b) => Number(a.bagimsiz) - Number(b.bagimsiz));
  const grupSirasi = [];
  for (const veri of siraliGruplar) {
    const grup = gruplar.get(veri.id) || grupOlustur(veri.id);
    gruplar.set(veri.id, grup);
    const toplam = veri.anaOgeler.length + veri.seritOgeler.length;
    const tekIs = !veri.bagimsiz && toplam === 1;
    grup.el.dataset.bagimsiz = String(veri.bagimsiz);
    grup.el.dataset.tek = String(tekIs);
    gorunur(grup.ust, !tekIs);
    metin(grup.ad, veri.baslik, true);
    const projeAdi = veri.proje ? klasor(veri.proje) : '';
    metin(grup.projeAd, projeAdi);
    grup.projeAd.title = veri.proje || '';
    gorunur(grup.projeAd, Boolean(projeAdi));
    metin(grup.adet, toplam + ' iş');
    gorunur(grup.anaListe, veri.anaOgeler.length > 0);
    gorunur(grup.seritListe, veri.seritOgeler.length > 0);
    sirala(grup.anaListe, veri.anaOgeler);
    sirala(grup.seritListe, veri.seritOgeler);
    grupSirasi.push(grup.el);
  }
  sirala($('gruplar'), grupSirasi);
  teslimler.sort((a, b) => Date.parse(bitis(b.veri)) - Date.parse(bitis(a.veri)));
  sirala($('teslim-listesi'), teslimler.map(({ el }) => el));
  for (const [id, satir] of satirlar) {
    if (kimlikler.has(id)) continue;
    if (satir.durdurZamanlayici) clearTimeout(satir.durdurZamanlayici);
    satir.el.remove();
    satirlar.delete(id);
    if (aciklar.delete(id)) yaz('acik', JSON.stringify([...aciklar].slice(-20)));
  }
  for (const [anahtar, grup] of gruplar) {
    if (grupVerileri.has(anahtar)) continue;
    grup.el.remove();
    gruplar.delete(anahtar);
  }
  gorunur($('simdi-bos'), !grupVerileri.size);
  filtreyiUygula();
  for (const { akis, gunluk } of yeniSatirlar) {
    for (const kutu of [akis, gunluk]) if (!kutu.hidden) kutu.scrollTop = kutu.scrollHeight;
  }
  odagiGeriVer();
  const kararlar = ilk ? [] : birlesikBekleyenler().filter(({ id }) => !oncekiBekleyenler.has(id));
  const duyuruMetinleri = [
    ...kararlar.map(({ baslik }) => 'Senden bekleniyor · ' + baslik),
    ...(duyuru.length ? ['Teslimler · ' + duyuru.join(', ')] : []),
  ];
  if (duyuruMetinleri.length) metin($('duyuru'), duyuruMetinleri.join('\n'));
  limitleriGuncelle();
  ozetleriGuncelle();
  orkestraAktifPanoGuncelle();
  window.dispatchEvent(new Event('orkestra:render-sonra'));
}

const SVG = 'http://www.w3.org/2000/svg';
const KADRAN = { bes: 38, hafta: 29, yay: 0.75 };

function svg(etiket, nitelikler = {}) {
  const el = document.createElementNS(SVG, etiket);
  for (const [ad, deger] of Object.entries(nitelikler)) el.setAttribute(ad, deger);
  return el;
}

function kadranOlustur() {
  const kok = svg('svg', { class: 'kadran', viewBox: '0 0 96 96', 'aria-hidden': 'true' });
  for (let k = 0; k <= 30; k++) {
    const a = (135 + k * 9) * Math.PI / 180;
    const uzun = k % 5 === 0;
    const r1 = uzun ? 43 : 44.5;
    kok.append(svg('line', {
      class: 'tik' + (uzun ? ' uzun' : ''),
      x1: 48 + Math.cos(a) * r1, y1: 48 + Math.sin(a) * r1, x2: 48 + Math.cos(a) * 47, y2: 48 + Math.sin(a) * 47,
    }));
  }
  const yay = (r, sinif, kalinlik) => {
    const cevre = 2 * Math.PI * r;
    const el = svg('circle', {
      class: sinif, cx: 48, cy: 48, r, 'stroke-width': kalinlik, transform: 'rotate(135 48 48)',
      'stroke-dasharray': sinif === 'iz' ? `${cevre * KADRAN.yay} ${cevre}` : `0 ${cevre}`,
    });
    kok.append(el);
    return { el, cevre };
  };
  yay(KADRAN.bes, 'iz', 5);
  const bes = yay(KADRAN.bes, 'dolgu', 5);
  yay(KADRAN.hafta, 'iz', 3);
  const hafta = yay(KADRAN.hafta, 'dolgu ic', 3);
  const tempo = svg('line', { class: 'tempo' });
  const yazi = svg('text', { x: 48, y: 54, 'text-anchor': 'middle' });
  kok.append(tempo, yazi);
  return { kok, bes, hafta, tempo, yazi };
}

function limitOlcumu(ad) {
  const el = dugum('span', 'limit-olcum');
  el.setAttribute('role', 'meter');
  el.setAttribute('aria-label', ad);
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  const yuzde = dugum('b');
  el.append(document.createTextNode(ad + ' '), yuzde);
  return { el, yuzde };
}

function limitOlustur(ajan) {
  const el = dugum('div', 'limit');
  el.dataset.ajan = ajan;
  const kadran = kadranOlustur();
  const yazi = dugum('div', 'limit-yazi');
  const ust = dugum('div', 'limit-ust');
  const mod = dugum('span', 'limit-mod');
  ust.append(dugum('h3', '', ajanlar[ajan]), mod);
  const ozet = dugum('div', 'limit-ozet');
  const bes = limitOlcumu('5 saat');
  const hafta = limitOlcumu('hafta');
  const ayrac1 = dugum('span', 'limit-ayrac', ' · ');
  const ayrac2 = dugum('span', 'limit-ayrac', ' · ');
  const sifir = dugum('time', 'limit-sifir');
  ozet.append(bes.el, ayrac1, hafta.el, ayrac2, sifir);
  bes.yay = kadran.bes;
  hafta.yay = kadran.hafta;
  const bilgi = dugum('p', 'limit-bilgi');
  const not = dugum('p', 'limit-not');
  const ayrinti = dugum('dl', 'limit-pencere-ayrinti');
  const pencereler = [
    ['5 saat', 'bes'],
    ['Haftalık', 'hafta'],
  ].map(([ad, anahtar]) => {
    const el = dugum('div');
    const deger = dugum('span');
    const sifir = dugum('time');
    const dd = dugum('dd');
    dd.append(deger, sifir);
    el.append(dugum('dt', '', ad), dd);
    ayrinti.append(el);
    return { anahtar, el, deger, sifir };
  });
  const olcumAni = dugum('p', 'limit-kaynak-ani');
  yazi.append(ust, ozet, ayrinti, olcumAni, bilgi, not);
  el.append(kadran.kok, yazi);
  $('limit-listesi').append(el);
  return { mod, ozet, bes, hafta, ayrac1, ayrac2, sifir, bilgi, not, kadran, pencereler, olcumAni };
}

function yuzdeSinirla(sayi) {
  return Math.max(0, Math.min(100, sayi));
}

function limitOlcumuYamala(olcum, pencere, kadran, haftalik) {
  gorunur(olcum.el, pencere);
  const yuzde = pencere ? yuzdeSinirla(pencere.kullanilan) : 0;
  const { el: yay, cevre } = olcum.yay;
  yay.setAttribute('stroke-dasharray', `${cevre * KADRAN.yay * yuzde / 100} ${cevre}`);
  yay.dataset.seviye = yuzde >= 95 ? 'hata' : yuzde >= 80 ? 'uyari' : 'normal';
  if (haftalik) {
    const tempoVar = pencere && Number.isFinite(pencere.gecen);
    kadran.tempo.style.display = tempoVar ? '' : 'none';
    if (tempoVar) {
      const a = (135 + 270 * yuzdeSinirla(pencere.gecen) / 100) * Math.PI / 180;
      for (const [ad, r] of [['1', KADRAN.hafta - 4], ['2', KADRAN.hafta + 4]]) {
        kadran.tempo.setAttribute('x' + ad, String(48 + Math.cos(a) * r));
        kadran.tempo.setAttribute('y' + ad, String(48 + Math.sin(a) * r));
      }
    }
  } else {
    kadran.yazi.textContent = pencere ? String(Math.round(yuzde)) : '—';
  }
  if (!pencere) return;
  olcum.el.setAttribute('aria-valuenow', String(yuzde));
  metin(olcum.yuzde, '%' + Math.round(yuzde));
}

const limitler = Object.fromEntries(Object.keys(ajanlar).map((ajan) => [ajan, limitOlustur(ajan)]));

const limitSifirBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
// Ortak kota havuzu: her abonelik bir havuz; en çok kalan önce. Sunucudaki kotaHavuzu ile aynı kural.
function havuzOzetiYaz() {
  const el = $('havuz-ozet');
  if (!el) return;
  if (!durum?.limitler) { metin(el, ''); return; }
  const satirlar = Object.keys(ajanlar).map((ajan) => {
    const l = durum.limitler[ajan];
    const okunan = [l?.bes, l?.hafta].filter((p) => p && !p.okunamadi && Number.isFinite(p.kullanilan));
    if (l?.mod === 'DUR') return { ad: ajanlar[ajan], kalan: 0, yazi: 'dolu' };
    if (!l || !okunan.length) return { ad: ajanlar[ajan], kalan: -1, yazi: 'bilinmiyor' };
    const kalan = Math.round(yuzdeSinirla(100 - Math.max(...okunan.map((p) => p.kullanilan))));
    return { ad: ajanlar[ajan], kalan, yazi: kalan <= 0 ? 'dolu' : '%' + kalan + ' kaldı' + (kalan < 20 || l.mod === 'SIKI' ? ' (dar)' : '') };
  }).sort((a, b) => b.kalan - a.kalan);
  metin(el, 'Ortak havuz · ' + (dagit.selectedOptions[0]?.textContent || 'Otomatik') + ' mod: ' + satirlar.map((s) => s.ad + ' ' + s.yazi).join(' · '));
}

function limitleriGuncelle() {
  havuzOzetiYaz();
  for (const [ajan, blok] of Object.entries(limitler)) {
    const limit = durum?.limitler[ajan];
    gorunur(blok.mod, limit);
    if (limit) blok.mod.dataset.mod = limit.mod;
    metin(blok.mod, limit?.mod);
    const bes = limit?.bes?.okunamadi ? null : limit?.bes;
    const hafta = limit?.hafta?.okunamadi ? null : limit?.hafta;
    limitOlcumuYamala(blok.bes, bes, blok.kadran, false);
    limitOlcumuYamala(blok.hafta, hafta, blok.kadran, true);
    gorunur(blok.ozet, Boolean(bes || hafta));
    gorunur(blok.ayrac1, Boolean(bes && hafta));
    // İki limit de doluysa iş geç açılanı bekler.
    const sifirIso = kritikPencere(limit).dolu?.sifir || bes?.sifir || hafta?.sifir;
    const sifirMs = Date.parse(sifirIso);
    const sifirVar = Number.isFinite(sifirMs);
    gorunur(blok.ayrac2, Boolean((bes || hafta) && sifirVar));
    gorunur(blok.sifir, sifirVar);
    if (sifirVar) {
      metin(blok.sifir, sure(Math.ceil((sifirMs - limitAni) / 60000)));
      blok.sifir.dateTime = sifirIso;
      blok.sifir.title = 'sıfırlanma ' + sifirMetni(sifirIso);
    } else {
      metin(blok.sifir, '');
      blok.sifir.removeAttribute('datetime');
      blok.sifir.removeAttribute('title');
    }
    gorunur(blok.bilgi, !limit);
    metin(blok.bilgi, limit ? '' : (durum ? 'Limit okunamadı' : 'Limit bilgisi bekleniyor'));
    gorunur(blok.not, limit?.not);
    metin(blok.not, limit?.not);
    const olcumMs = Date.parse(limit?.okundu);
    const olcumVar = Number.isFinite(olcumMs);
    gorunur(blok.olcumAni, olcumVar);
    const kaynakAdi = ajan === 'gpt' ? 'Codex son yerel kaydı'
      : ajan === 'gemini' ? 'Antigravity son ölçümü' : 'Claude son ölçümü';
    metin(blok.olcumAni, olcumVar ? kaynakAdi + ': ' + limitSifirBicimi.format(olcumMs) : '');
    for (const { anahtar, el, deger, sifir } of blok.pencereler) {
      const pencere = anahtar === 'bes' ? bes : hafta;
      gorunur(el, Boolean(limit));
      const kullanilan = Number.isFinite(pencere?.kullanilan) ? Math.round(yuzdeSinirla(pencere.kullanilan)) : null;
      metin(deger, limit?.[anahtar]?.yenilendi ? 'Yenilendi, ölçüm bekleniyor' : kullanilan === null ? 'Okunamadı' : `Kullanılan %${kullanilan} · Kalan %${100 - kullanilan}`);
      const tarih = Date.parse(pencere?.sifir);
      const biliniyor = Number.isFinite(tarih);
      gorunur(sifir, biliniyor);
      if (biliniyor) {
        sifir.dateTime = pencere.sifir;
        metin(sifir, 'Sıfırlanma: ' + limitSifirBicimi.format(tarih));
      } else {
        sifir.removeAttribute('datetime');
        metin(sifir, '');
      }
    }
  }
  let enYeni = -Infinity;
  for (const limit of Object.values(durum?.limitler ?? {})) {
    const t = Date.parse(limit?.okundu);
    if (Number.isFinite(t) && t > enYeni) enYeni = t;
  }
  metin($('limit-son'), Number.isFinite(enYeni) ? 'Son okuma: ' + saatSaniyeBicimi.format(enYeni) : '');
  const okunan = Object.values(durum?.limitler ?? {}).filter((limit) => {
    return [limit?.bes, limit?.hafta].some((pencere) => !pencere?.okunamadi && Number.isFinite(pencere?.kullanilan));
  }).length;
  metin($('sol-limit-ozet'), !durum ? 'Limit bilgisi bekleniyor'
    : okunan ? `${okunan} kaynak okundu` : 'Limit bilgisi okunamadı');
  orkestraAktifPanoGuncelle();
}

function limitDurumYaz(yazi, hatali = false) {
  const el = $('limit-durum');
  if (!el) return;
  metin(el, yazi);
  el.dataset.hata = String(hatali);
  gorunur(el, Boolean(yazi));
}

$('limit-yenile')?.addEventListener('click', async ({ currentTarget: dugme }) => {
  if (dugme.disabled) return;
  dugme.disabled = true;
  metin(dugme, 'Yenileniyor…');
  limitDurumYaz('Yenileniyor…');
  try {
    const yanit = await istek('/api/limitler/yenile', {});
    const an = yanit?.okundu && Number.isFinite(Date.parse(yanit.okundu)) ? new Date(yanit.okundu) : new Date();
    const zamanMetni = saatSaniyeBicimi.format(an);
    const kaynaklar = Object.keys(ajanlar);
    const mevcut = kaynaklar.filter((ajan) => Boolean(durum?.limitler?.[ajan]));
    const eksik = kaynaklar.filter((ajan) => !durum?.limitler?.[ajan]);
    if (!eksik.length) {
      limitDurumYaz(`${mevcut.length}/${kaynaklar.length} güncellendi · ${zamanMetni}`);
    } else {
      const eksikAd = eksik.map((a) => ajanlar[a]).join(', ');
      limitDurumYaz(`${mevcut.length}/${kaynaklar.length} güncellendi · ${zamanMetni} · ${eksikAd} yenilenemedi`, true);
    }
  } catch (sorun) {
    const ileti = String(sorun?.message || '');
    const ajanHata = /gpt/i.test(ileti) && !/gemini/i.test(ileti) ? 'GPT yenilenemedi'
      : /gemini/i.test(ileti) && !/gpt/i.test(ileti) ? 'Gemini yenilenemedi'
      : /claude/i.test(ileti) ? 'Claude yenilenemedi'
      : /gpt\/gemini/i.test(ileti) ? 'GPT/Gemini yenilenemedi'
      : 'Limitler yenilenemedi';
    limitDurumYaz(ajanHata, true);
  } finally {
    dugme.disabled = false;
    metin(dugme, 'Yenile');
    orkestraAktifPanoGuncelle();
  }
});

function ozetleriGuncelle() {
  if (!durum) return;
  const { plan } = durum;
  const el = $('serit-tavani');
  gorunur(el, plan);
  if (plan) metin(el, 'Şerit tavanı GPT ' + plan.gptSerit + ' · Gemini ' + plan.geminiSerit);
}

function satirIci(ebeveyn, satir) {
  const bicimler = /\[([^\]]+)\]\((file:\/\/\/(?:[^()\n]|\([^()\n]*\))+)\)|\[([^\]]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|(https?:\/\/[^\s<>"'`)\]]*[^\s<>"'`)\].,;:!?])/g;
  let konum = 0;
  for (const eslesme of satir.matchAll(bicimler)) {
    const [tam, etiket, yol, bagAdi, bag, kod, kalin, ciplak] = eslesme;
    ebeveyn.append(document.createTextNode(satir.slice(konum, eslesme.index)));
    if (yol) {
      ebeveyn.append(document.createTextNode(etiket + ' '), dugum('span', 'rapor-yol soluk', yol));
    } else if (bag || ciplak) {
      const a = dugum('a', '', bagAdi || ciplak);
      a.href = bag || ciplak;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      ebeveyn.append(a);
    } else if (kod) {
      ebeveyn.append(dugum('code', '', kod));
    } else {
      const vurgu = dugum('strong');
      satirIci(vurgu, kalin);
      ebeveyn.append(vurgu);
    }
    konum = eslesme.index + tam.length;
  }
  ebeveyn.append(document.createTextNode(satir.slice(konum)));
}

const TABLO_AYRACI = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
function tabloHucreleri(satir) {
  return satir.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((h) => h.trim().replaceAll('\\|', '|'));
}

function tabloBicimle(baslik, satirlar) {
  const kap = dugum('div', 'sohbet-tablo');
  kap.tabIndex = 0;
  const tablo = dugum('table');
  const bas = dugum('thead');
  const govde = dugum('tbody');
  const satirYaz = (hucreler, etiket) => {
    const tr = dugum('tr');
    baslik.forEach((_, i) => {
      const h = dugum(etiket);
      satirIci(h, hucreler[i] ?? '');
      tr.append(h);
    });
    return tr;
  };
  if (baslik.some(Boolean)) bas.append(satirYaz(baslik, 'th'));
  govde.append(...satirlar.map((s) => satirYaz(s, 'td')));
  tablo.append(bas, govde);
  kap.append(tablo);
  return kap;
}

function raporBicimle(icerik) {
  const bloklar = document.createDocumentFragment();
  const satirlar = icerik.split(/\r?\n/);
  // Açık listeler, dıştan içe: { girinti, el }.
  let listeler = [];
  let paragraf;
  let alinti;
  let kod;
  for (let i = 0; i < satirlar.length; i++) {
    const satir = satirlar[i];
    if (kod) {
      if (/^\s*```\s*$/.test(satir)) {
        kod = undefined;
      } else {
        kod.append(document.createTextNode(satir + '\n'));
      }
      continue;
    }
    const baslik = satir.match(/^(#{1,6})\s+(.+)$/);
    const madde = satir.match(/^(\s*)(?:[-*•]|(\d+)[.)])\s+(.+)$/);
    const kodBasi = /^\s*```/.test(satir);
    const cizgi = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(satir);
    const alintiSatiri = satir.match(/^\s*>\s?(.*)$/);
    if (!alintiSatiri) alinti = undefined;
    if (!satir.trim() || baslik || madde || kodBasi || cizgi || alintiSatiri) paragraf = undefined;
    if (kodBasi) {
      listeler = [];
      const pre = dugum('pre');
      kod = dugum('code');
      pre.append(kod);
      bloklar.append(pre);
    } else if (cizgi) {
      listeler = [];
      bloklar.append(dugum('hr'));
    } else if (satir.includes('|') && satirlar[i + 1]?.includes('-') && satirlar[i + 1].includes('|') && TABLO_AYRACI.test(satirlar[i + 1])) {
      listeler = [];
      paragraf = undefined;
      const bas = tabloHucreleri(satir);
      const govde = [];
      i += 2;
      while (i < satirlar.length && satirlar[i].trim() && satirlar[i].includes('|')) govde.push(tabloHucreleri(satirlar[i++]));
      i--;
      bloklar.append(tabloBicimle(bas, govde));
    } else if (baslik) {
      listeler = [];
      const el = dugum('h' + Math.min(3, baslik[1].length));
      satirIci(el, baslik[2]);
      bloklar.append(el);
    } else if (alintiSatiri) {
      listeler = [];
      if (!alinti) bloklar.append(alinti = dugum('blockquote'));
      else alinti.append(dugum('br'));
      satirIci(alinti, alintiSatiri[1]);
    } else if (madde) {
      const girinti = madde[1].replaceAll('\t', '    ').length;
      const etiket = madde[2] ? 'ol' : 'ul';
      while (listeler.length && (girinti < listeler.at(-1).girinti || (girinti === listeler.at(-1).girinti && listeler.at(-1).el.localName !== etiket))) listeler.pop();
      if (!listeler.length || girinti >= listeler.at(-1).girinti + 2) {
        const el = dugum(etiket);
        if (madde[2]) el.start = Number(madde[2]);
        (listeler.at(-1)?.el.lastElementChild ?? bloklar).append(el);
        listeler.push({ girinti, el });
      }
      const el = dugum('li');
      satirIci(el, madde[3]);
      listeler.at(-1).el.append(el);
    } else if (satir.trim()) {
      if (listeler.length && /^\s{2,}/.test(satir)) {
        const li = listeler.at(-1).el.lastElementChild;
        li.append(dugum('br'));
        satirIci(li, satir.trim());
        continue;
      }
      listeler = [];
      if (!paragraf) {
        paragraf = dugum('p');
        bloklar.append(paragraf);
      } else {
        paragraf.append(dugum('br'));
      }
      satirIci(paragraf, satir.trim());
    }
  }
  return bloklar;
}

function raporuIste(is, dugme, hata, gecerli = () => true) {
  if (istekler.has(dugme)) return;
  const sira = ++raporIstegi;
  islem(dugme, hata, () => istek('/api/is/' + encodeURIComponent(is.id) + '/rapor'), ({ metin }) => {
    if (sira === raporIstegi && gecerli()) raporAc(is, dugme, metin);
  });
}

function raporAc(is, dugme, icerik) {
  if (!dugme.isConnected || dugme.closest('[hidden], [inert]')) return;
  raporAcici = { isId: is.id, dugme };
  metin($('rapor-baslik'), sadeBaslik(is.gorev) || 'Görev raporu', true);
  const ozet = raporOzeti(icerik) || tanilamaOzeti(icerik);
  if (ozet) {
    // Varsayılan ekranda okunur özet; tam çıktı yalnız kullanıcı isterse oluşturulur.
    const ayrinti = dugum('details', 'rapor-ayrinti');
    const govde = dugum('div', 'rapor-ayrinti-govde');
    ayrinti.append(dugum('summary', '', 'Tam raporu göster'), govde);
    ayrinti.addEventListener('toggle', () => {
      if (ayrinti.open && !govde.hasChildNodes()) govde.append(raporBicimle(icerik));
    });
    raporMetin.replaceChildren(raporBicimle(ozet.ozet || 'Rapor hazır.'), ayrinti);
  } else raporMetin.replaceChildren(raporBicimle(icerik));
  if (!rapor.open) rapor.showModal();
  raporMetin.scrollTop = 0;
  $('rapor-kapat').focus();
}

$('rapor-kapat').addEventListener('click', () => rapor.close());
rapor.addEventListener('close', () => {
  const acici = raporAcici;
  raporAcici = undefined;
  if (!acici) return;
  const dugme = acici.dugme.isConnected && !acici.dugme.closest('[hidden], [inert]') ? acici.dugme : satirlar.get(acici.isId)?.dugme;
  if (dugme?.isConnected && !dugme.closest('[hidden]')) dugme.focus({ preventScroll: true });
  else filtreler.find((el) => el.dataset.filtre === filtre)?.focus({ preventScroll: true });
});
rapor.addEventListener('keydown', (olay) => {
  if (olay.key !== 'Tab') return;
  const ilk = $('rapor-kapat');
  const son = raporMetin;
  if (olay.shiftKey && document.activeElement === ilk) {
    olay.preventDefault();
    son.focus();
  } else if (!olay.shiftKey && document.activeElement === son) {
    olay.preventDefault();
    ilk.focus();
  }
});

function modelHatasi(sorun) {
  if (sorun.status === 400 && sorun.message === 'model-bilinmiyor') {
    return { hata: 'model-bilinmiyor', oneriler: Array.isArray(sorun.oneriler) ? sorun.oneriler : [] };
  }
}

function hataMesaji(sorun, bulunamadi) {
  const model = modelHatasi(sorun);
  if (model) {
    const oneriler = model.oneriler.slice(0, 3);
    return oneriler.length ? 'Model bulunamadı. Şunlar var: ' + oneriler.join(', ') : 'Model bulunamadı.';
  }
  if (sorun.status === 404 || sorun.status === 501) return bulunamadi;
  return sorun instanceof TypeError ? 'Bağlantı kurulamadı.' : sorun.message;
}

const sohbet = sohbetKur({
  $, istek, bicimle: raporBicimle, soruYaz: soruYamala, hataMesaji,
  katalogAdi: (model) => modelKatalogKaydi(model)?.ad,
  limitlerAl: () => durum?.limitler,
  iletimIsAdi: (id) => durum?.isler.find((is) => is.id === id)?.gorev,
  iletimTaslagi(isId, metin) {
    if (sohbetSecimi?.isId !== isId) return;
    if (yeniIsModu) {
      yeniIsModu = false;
      taslakHedefiniGecir();
    }
    const onceki = komutMetin.value.trim();
    const ek = `Düzeltme: ${metin}`;
    if (!onceki.split('\n\n').includes(ek)) komutMetin.value = [onceki, ek].filter(Boolean).join('\n\n');
    komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
    komutMetin.focus();
    komutMetin.setSelectionRange(komutMetin.value.length, komutMetin.value.length);
  },
});

let yoklukListesi;
function yoklukVerisi(kaynak) {
  return { isler: kaynak.isler ?? [], kararlar: birlesikBekleyenler(kaynak) };
}

const benYokken = benYokkenKur({
  alan: $('ben-yokken'), ac: $('ben-yokken-ac'), kapat: $('ben-yokken-kapat'),
  oku: async () => yoklukVerisi(await istek('/api/durum')),
  git: (ozet) => {
    yoklukListesi = ozet;
    orkestraSekmeAc('ajanlar');
    const liste = $('ben-yokken-liste');
    if (liste) {
      liste.dataset.kodOdak = '1';
      liste.addEventListener('blur', () => { delete liste.dataset.kodOdak; }, { once: true });
      liste.scrollIntoView({ block: 'start' });
      liste.focus({ preventScroll: true });
    }
  },
  degisti(ozet) {
    if (!yoklukListesi) return;
    yoklukListesi = ozet;
    if (!ozet) {
      $('ben-yokken-liste')?.remove();
      if (aktifOrkestraSekme === 'ajanlar') orkestraAjanlariYaz();
    }
  },
});
aramaKaynagiEkle('İletim ve devir', () => sohbet.iletimAramaSonuclari(() => orkestraSekmeAc('sohbet')));
aramaKaynagiEkle('Ben yokken', () => $('ben-yokken').hidden ? [] : [{
  id: 'ben-yokken', baslik: 'Ben yokken', etiket: 'Ajanlar',
  anahtarlar: 'biten işler kararlar hatalar', ac: () => $('ben-yokken-ac').click(),
}]);
const sohbetAra = sohbetAraKur({
  panel: $('sohbet'),
  kaydir: $('sohbet-kaydir'),
  icerik: $('sohbet-olaylar'),
  serit: $('sohbet-serit'),
  gunluk: $('sohbet-gunluk'),
  todo: $('sohbet-todo-liste'),
  cubuk: $('sohbet-ara-cubuk'),
  tetik: $('sohbet-ara-ac'),
  acikMi: () => !$('sohbet').hidden,
});
const oturumlar = oturumlarKur({
  liste: $('oturumlar-liste'), bilgi: $('oturumlar-bilgi'), sayac: $('oturumlar-baslik').querySelector('.oturum-sayac'),
  ara: $('oturumlar-ara'), istek, klasor, modelAdi, sessizMi: sessizOturum,
  sec({ is, sessionId, proje, baslik, model }) {
    solAyrinti.kapat(false);
    if (is) isiSec(is);
    else sohbetiSec({ sessionId, proje, baslik, model });
    sohbetiGoster();
    $('sohbet-kaydir').focus({preventScroll:true});
  },
});
const komutHata = $('komut-hata');
const kutu = kutuKur({
  form: komut, giris: komutMetin, istek, projeYolu,
  yeniIsGonder: () => komutuGonder({ yeniIs: true }),
  hataGoster: (mesaj) => hataGoster(komutHata, mesaj),
  onEkDegisti: () => taslagiKaydet(),
  ekYonlendir(dosyalar) {
    if (!aliceyeGider()) return false;
    alice.dosyalariVer(dosyalar);
    return true;
  },
  modellerDegisti() {
    if (!durum) return;
    for (const satir of satirlar.values()) satirZamani(satir);
    ajanlariYaz(durum, gorunurAktif, modelAdi);
    oturumlar.durum(durum.isler, sohbetSecimi, durum.bekleyenler);
    cekirdekIsleriniYaz();
    orkestraAktifPanoGuncelle();
  },
  async ayarDegistir(ayar, id) {
    const secim = mesajHedefi();
    hataGoster(komutHata);
    if (ayar === 'model') {
      const anahtar = hedefAnahtari(secim);
      if (id === (secim?.is?.model ?? secim?.model)) taslakModelleri.delete(anahtar);
      else taslakModelleri.set(anahtar, id);
      kutu.ayarlariYaz(isAyarlari());
      return false;
    }
    if (!secim?.isId) return true;
    try {
      await istek('/api/is/' + encodeURIComponent(secim.isId) + '/ayar', { [ayar]: id });
      if (sohbetSecimi === secim) {
        if (secim.is?.[ayar] !== id) ayarBekleyen.set(ayar, id);
        kutu.ayarlariYaz(isAyarlari());
      }
    } catch (sorun) {
      hataGoster(komutHata, hataMesaji(sorun, 'Oturum ayarları henüz değiştirilemiyor.'));
    }
    return false;
  },
});

const balonlar = baloncukKur({
  kutu: $('balonlar'), temizle: gizliDesenleriTemizle,
  kararAc(id) {
    const satir = [...$('bekleyen-liste').children].find(s=>s.bekleyen.id===id);
    if (!satir) return false;
    if (satir.bekleyen.tur==='harici') {
      window.dispatchEvent(new Event('orkestra:onay'));
      if (satir.lastElementChild.hidden) satir.firstElementChild.click();
      satir.firstElementChild.focus();
    } else satir.firstElementChild.click();
  },
  isAc(id) {
    if (!durum?.isler.some(i=>i.id===id)) return false;
    bekleyeniAc(id);
  },
  raporAc(id,dugme,hata) {
    const is=durum?.isler.find(i=>i.id===id && i.raporVar);
    if (is) raporuIste(is,dugme,hata,()=>durum?.isler.some(i=>i.id===id && i.raporVar));
  },
  hedefAc(hedef) {
    if (hedef==='merkez') $('merkez-ac').click();
    if (hedef==='ayarlar') document.querySelector('[data-pano="ayarlar"]').click();
    if (hedef==='isler') window.dispatchEvent(new Event('orkestra:onay'));
  },
});
$('grafik-ac').onclick=()=>{
  window.dispatchEvent(new Event('orkestra:incele'));
  balonlar.analizAc();
};
denemeKur($,demo);
const alice = aliceKur({
  kartGoster: balonlar.goster,
  ilerlemeGoster: balonlar.ilerleme,
  gunlukOzet: () => {
    if (!durum || !bagliMi) return 'Güncel görev verisine ulaşamıyorum.';
    balonlar.analizAc();
    const [aktif,,biten,sorun] = gorevAnalizi(durum.isler, birlesikBekleyenler());
    return aktif.deger+' iş çalışıyor. '+birlesikBekleyenler().length+' karar bekliyor. Son 24 saatte '+
      biten.deger+' iş tamamlandı, '+sorun.deger+' işte sorun çıktı.';
  },
  bildirimAcik: () => bildirimAcik,
  hatirlatmaYokla: true,
  $, demo, istek, baskanaIlet: aliceIlet, panelDurumu: alicePanelDurumu,
  hataGoster: (mesaj) => hataGoster(komutHata, mesaj),
  hedefAl: () => {
    const { isId, sessionId, proje, serit, baslik } = (sohbetAcik() && sohbetSecimi) || {};
    const yol = proje || projeYolu();
    return { isId, sessionId, proje: yol, serit, baslik, projeAdi: projeEtiketleri.get(yol) };
  },
  bekleyenPlanId: () => (durum?.bekleyenler ?? []).find(({ tur }) => tur === 'plan')?.isId,
  soruBul: (id) => durum?.isler.find((is) => is.id === id)?.soru,
  mikrofonuBirak: dikteDurdur,
});
if (!demo) void alice.ekranIsiniDevral?.();
dikteBagla(komut, komutMetin, komutHata);
document.addEventListener('alice-durum', () => kutuHedefiniYaz());

function sohbetAcik() { return !$('sohbet').hidden; }

let bekleyenMesaj;
function mesajKimligi(yol, govde) {
  const onceki = bekleyenMesaj;
  if (govde.mesajId) return govde.mesajId;
  if (onceki?.yol === yol && onceki.govde.metin === govde.metin && onceki.govde.model === govde.model) {
    const ekler = govde.gorseller ?? [];
    const oncekiEkler = onceki.govde.gorseller ?? [];
    if (ekler.length === oncekiEkler.length &&
        ekler.every(({ tip, veri }, i) => tip === oncekiEkler[i].tip && veri === oncekiEkler[i].veri)) return onceki.id;
  }
  bekleyenMesaj = { id: crypto.randomUUID(), yol, govde };
  return bekleyenMesaj.id;
}

function mesajKimliginiUnut(mesajId) {
  if (bekleyenMesaj?.id === mesajId) bekleyenMesaj = undefined;
}

// Yazılan mesaj yalnız ekranda açık sohbete gider. Sohbet kapalıysa eski (ör. test) bir
// işe "selam" gitmez; yeni iş başlar.
function mesajHedefi() {
  return !yeniIsModu && sohbetAcik() && sohbetSecimi && !sohbetSecimi.serit ? sohbetSecimi : undefined;
}

function hedefAnahtari(hedef = mesajHedefi(), yol = projeYolu()) {
  if (hedef?.isId) return 'is:' + hedef.isId;
  if (hedef?.sessionId) return 'oturum:' + (hedef.proje || yol) + ':' + hedef.sessionId;
  return 'yeni:' + (yol || '');
}

function kisaBaslik(yazi, sinir = 32) {
  const temiz = String(yazi || '').replace(/\s+/g, ' ').trim();
  return temiz.length > sinir ? temiz.slice(0, sinir - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : temiz;
}

function taslagiKaydet(anahtar = aktifTaslakAnahtari || hedefAnahtari()) {
  if (!anahtar) return;
  const metinDegeri = komutMetin.value;
  const ekler = kutu.ekler();
  const baglamlar = kutu.baglamlar?.() || [];
  if (metinDegeri || ekler.length || baglamlar.length) {
    taslaklar.set(anahtar, { metin: metinDegeri, ekler, baglamlar, hedef: mesajHedefi(), proje: projeYolu() });
  } else {
    taslaklar.delete(anahtar);
  }
}

function hazirAyariSifirla() {
  const hazirAyar = komutuGonder?.hazirAyar;
  if (!hazirAyar) return;
  komutuGonder.hazirAyar = undefined;
  if (hazirAyar.oncekiMod && kutu.ayarlar().mod === hazirAyar.mod) kutu.taslakAyarSec('mod', hazirAyar.oncekiMod);
}

function taslakHedefiniGecir() {
  const yeniAnahtar = hedefAnahtari();
  if (!aktifTaslakAnahtari) {
    aktifTaslakAnahtari = yeniAnahtar;
    const kayitli = !komutMetin.value && taslaklar.get(yeniAnahtar)?.metin;
    if (kayitli) {
      komutMetin.value = kayitli;
      komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
    }
    kutuHedefiniYaz();
    return;
  }
  if (yeniAnahtar === aktifTaslakAnahtari) {
    kutuHedefiniYaz();
    return;
  }
  if (aktifTaslakAnahtari) taslagiKaydet(aktifTaslakAnahtari);
  hazirAyariSifirla();
  aktifTaslakAnahtari = yeniAnahtar;
  const kayit = taslaklar.get(yeniAnahtar);
  komutMetin.value = kayit?.metin || '';
  kutu.ekleriAyarla(kayit?.ekler || []);
  kutu.baglamlariAyarla?.(kayit?.baglamlar || []);
  kutuHedefiniYaz();
}

/** Durdurulan işin sırada bekleyen, gitmemiş mesajları kaybolmaz: o işin kutusuna (doluysa altına) döner. */
function siradakileriGeriKoy(isId, metinler) {
  if (!metinler?.length) return;
  const anahtar = 'is:' + isId;
  const altina = (yazi) => [yazi?.trimEnd(), ...metinler].filter(Boolean).join('\n\n');
  if (aktifTaslakAnahtari === anahtar) {
    komutMetin.value = altina(komutMetin.value);
    komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    const kayit = taslaklar.get(anahtar);
    taslaklar.set(anahtar, { ...kayit, metin: altina(kayit?.metin) });
  }
  if (sohbetSecimi?.isId === isId) sohbet.yenile();
  metin($('duyuru'), 'Tur durduruldu · Sıradaki mesaj kutuya geri kondu');
}

function aliceBasligi(metin) {
  const baslik = metin.split('\n')[0].replace(/^Operatör istiyor: /u, '').trim();
  return baslik.length > 60 ? baslik.slice(0, 59).replace(/[\uD800-\uDBFF]$/u, '') + '…' : baslik;
}

function aliceMesajHedefiMi(is) {
  return Boolean(is && is.tur !== 'serit' && is.mesajAlir !== false &&
    !['closed', 'error', 'kapali', 'hata'].includes(is.durum));
}

async function aliceIlet({ talimat, ham, proje: soylendigiProje, klasor, yeniIs, klasorOlustur, isId: istenenIsId, gorseller: ekler, model, onay, lider, isci, baglam, baglamPaketi }, secim, signal) {
  const modelAlani = typeof model === 'string' && model.trim() ? { model } : {};
  // Genel ekip: lider/işçi/bağlam sunucuda doğrulanır; tam klasör yolu proje yerine geçer.
  const gecerliIsci = Array.isArray(isci) ? isci.filter((s) => ['claude', 'gpt', 'gemini'].includes(s)).slice(0, 3) : [];
  const gecerliBaglam = Array.isArray(baglam) ? baglam.filter((g) => typeof g === 'string' && g.trim()).slice(0, 20) : [];
  const ekipAlani = {
    ...(['claude', 'gpt', 'gemini'].includes(lider) ? { lider } : {}),
    ...(gecerliIsci.length ? { isci: gecerliIsci } : {}),
    ...(gecerliBaglam.length ? { baglam: gecerliBaglam } : {}),
    ...(typeof baglamPaketi === 'string' && baglamPaketi.trim() ? { baglamPaketi: baglamPaketi.trim() } : {}),
  };
  const ekipVar = Object.keys(ekipAlani).length > 0;
  if (typeof klasor === 'string' && klasor.trim() && !soylendigiProje) soylendigiProje = klasor.trim();
  const aracHatasi = (sorun) => modelHatasi(sorun) ||
    (sorun.oneri || sorun.izinli ? { hata: sorun.message, oneri: sorun.oneri, izinli: sorun.izinli } : undefined);
  // Kart ve doğrudan komut aynı proje çözümünü kullanır. Kart asla komut yoluna düşmez.
  if (onay) ({ proje: soylendigiProje, isId: istenenIsId, klasorOlustur } = onay);
  const hamAd = typeof soylendigiProje === 'string' ? soylendigiProje.trim() : '';
  const ad = (klasorOlustur !== true && /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(hamAd) && /[^\\/]+\.[a-z0-9]{1,6}$/i.test(hamAd))
    ? hamAd.replace(/[\\/][^\\/]+$/, '')
    : hamAd;
  const mutlakYol = /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(ad);
  if (klasorOlustur === true && !mutlakYol) return { hata: 'Yeni klasörün tam yolu gerekli.' };
  const normYol = (yol) => {
    const duz = yol.replace(/\\/g, '/').replace(/\/+$/, '');
    return /^(?:[a-z]:\/|\/\/)/i.test(duz) ? duz.toLowerCase() : duz;
  };
  let belirtilenYol;
  if (ad) {
    const yolGibi = /[\\/]/.test(ad);
    const adAnahtari = (deger) => deger.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').replace(/[\s_-]+/gu, ' ').trim();
    let adaylar = [...new Set(projeKartlari.filter((kart) => yolGibi
      ? normYol(kart.yol) === normYol(ad)
      : kart.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr') || kart.ad.toLowerCase() === ad.toLowerCase())
      .map((kart) => kart.yol))];
    if (!adaylar.length && !yolGibi) {
      const anahtar = adAnahtari(ad);
      adaylar = [...new Set(projeKartlari.filter((kart) => anahtar && adAnahtari(kart.ad) === anahtar).map((kart) => kart.yol))];
    }
    // Tanınmayan adı sunucu bütün diskte arar; yalnız birden çok eşleşme sorulur.
    if (adaylar.length > 1 && !mutlakYol) {
      const kisaAdaylar = adaylar.slice(0, 3);
      return { hata: 'Hangi proje? Adaylar: ' + (kisaAdaylar.join(', ') || 'yok'), adaylar: kisaAdaylar };
    }
    belirtilenYol = adaylar[0] || ad;
  }

  const kayit = durum?.isler.find((is) => {
    if (istenenIsId || secim.isId) return is.id === (istenenIsId || secim.isId);
    return secim.sessionId && is.sessionId === secim.sessionId && is.proje === secim.proje;
  });
  const takip = yeniIs !== true && klasorOlustur !== true && !ekipVar;
  const ayniProje = !belirtilenYol || (kayit && normYol(kayit.proje) === normYol(belirtilenYol));
  if (takip && istenenIsId && (!kayit || !ayniProje || (!aliceMesajHedefiMi(kayit) && (onay || kayit.tur !== 'oturum')))) {
    return { hata: 'Hedef oturum bulunamadı veya projeyle eşleşmiyor.', oneri: 'bilgi_oku (konu: durum) ile açık oturumları kontrol et.' };
  }
  const hedef = takip && aliceMesajHedefiMi(kayit) && ayniProje
    ? { isId: kayit.id, sessionId: kayit.sessionId }
    : undefined;
  const yol = belirtilenYol || (yeniIs !== true && klasorOlustur !== true && kayit?.proje) || secim.proje || (demo ? projeListesi[0] : '');
  // Proje yoksa da sunucuya sorulur: tüm bilgisayar ya da bağlantı işi proje istemez.
  const projeSor = () => ({ hata: 'Hangi proje?', adaylar: projeKartlari.slice(0, 3).map(({ ad }) => ad) });
  const projeYokMu = (sorun) => !yol && sorun?.status === 400 && /proje seç|hedef gerekli/.test(sorun.message || '');
  if (onay) {
    const { islem, ozet, talimat } = onay;
    const adres = hedef ? { isId: hedef.isId } : { ...(yol ? { proje: yol } : {}), ...(klasorOlustur ? { klasorOlustur: true } : {}) };
    try {
      return await istek('/api/alice/onay-iste', { islem, ozet, talimat, ...adres, ...modelAlani }, { signal, aliceAraci: true });
    } catch (sorun) {
      if (projeYokMu(sorun)) return projeSor();
      const hata = aracHatasi(sorun);
      if (hata) return hata;
      throw sorun;
    }
  }

  const zaman = new Date().toISOString();
  const mesaj = { metin: talimat, kaynak: 'alice', ...modelAlani, ...(demo ? { aliceDemo: true } : {}) };
  if (ekler?.length) mesaj.gorseller = await kutu.gorseller(ekler);
  let isId = hedef?.isId;
  let devam = Boolean(isId);
  let ekipBilgisi;
  try {
    if (isId) {
      const yanit = await istek('/api/is/' + encodeURIComponent(isId) + '/mesaj', mesaj, { signal });
      if (yanit.onayId) { aliceOnayKartinaGit(yanit.onayId); return { ok: true, ...yanit }; }
    } else {
      const { mod } = kutu.ayarlar();
      const yanit = await istek('/api/komut', {
        ...mesaj, ...ekipAlani, mod, ...(yol ? { proje: yol } : {}), kaynak: 'alice', devam: hedef?.sessionId,
        ...(yeniIs === true || ekipVar ? { yeniIs: true } : {}),
        ...(klasorOlustur === true ? { klasorOlustur: true } : {}),
      }, { signal, aliceAraci: true });
      if (yanit.onayId) { aliceOnayKartinaGit(yanit.onayId); return { ok: true, ...yanit }; }
      isId = yanit.id;
      devam = yanit.devam === true;
      ekipBilgisi = yanit.ekip;
    }
  } catch (sorun) {
    if (projeYokMu(sorun)) return projeSor();
    const hata = aracHatasi(sorun);
    if (hata) return hata;
    throw sorun;
  }
  let is = durum?.isler.find((kayit) => kayit.id === isId);
  const katalog = modelAlani.model && modelKatalogKaydi(model);
  if (!devam && modelAlani.model && !katalog && !is) {
    // Takma adın katalogdaki kimliği yeni işin durumuyla gelir.
    try {
      const sonDurum = await istek('/api/durum', undefined, { signal });
      is = sonDurum.isler.find((kayit) => kayit.id === isId);
    } catch { /* İletim başarılı, durum daha sonra güncellenebilir. */ }
  }
  signal.throwIfAborted();
  if (mesaj.gorseller?.length && isId) {
    sohbet.gorselKaydet?.(isId, talimat, mesaj.gorseller.map((g, i) => ({
      ad: ekler?.[i]?.dosya?.name || 'görsel-' + (i + 1),
      src: `data:${g.tip};base64,${g.veri}`,
    })));
  }
  const baslik = aliceBasligi(gizliDesenleriTemizle(is?.gorev ?? talimat));
  const ajan = is?.ajan ?? katalog?.ajan;
  const ajanAdi = (typeof isAjanlari !== 'undefined' && isAjanlari[ajan]) || ({ claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' }[ajan]) || 'Claude';
  const modelEtiketi = ['gpt', 'gemini'].includes(ajan) ? modelAdi(is?.model || katalog?.id, ajan) : '';
  sohbet.sesliMesaj(isId, talimat, ham, zaman);
  // Kısa adı ya da yanlış yolu sunucu düzeltmiş olabilir.
  const isYolu = ekipBilgisi?.proje && /[\\/]/.test(ekipBilgisi.proje) ? ekipBilgisi.proje : ekipBilgisi ? is?.proje ?? '' : yol;
  const sohbetiAc = isId !== secim.isId ? () => {
    const is = durum?.isler.find((kayit) => kayit.id === isId);
    if (is) isiSec(is);
    else sohbetiSec({ isId, sessionId: hedef?.sessionId, proje: isYolu, baslik: talimat.split('\n')[0] });
    oturumlar.proje(isYolu, true);
  } : undefined;
  return { isId, mesaj: 'Asistana iletildi.', sohbetiAc, devam, baslik, ajan: ajanAdi, ...(modelEtiketi ? { model: modelEtiketi } : {}), ...(ekipBilgisi ? { ekip: ekipBilgisi } : {}), ...(yol ? { proje: yol } : {}) };
}

function alicePanelDurumu() {
  const katalog = kutu.modeller();
  const projeler = projeKartlari.slice(0, 60).map(({ ad, yol }) => ({ ad, yol }));
  const modeller = { claude: [], gpt: [], gemini: [], varsayilan: katalog.find(({ ajan = 'claude' }) => ajan === 'claude')?.ad ?? 'Opus' };
  for (const { ajan = 'claude', ad } of katalog) {
    if (modeller[ajan].length < 8) modeller[ajan].push(ad);
  }
  const bekleyenler = (durum?.bekleyenler ?? []).map(({ isId, tur, baslik, proje, ilkT }) => ({
    isId, tur, baslik, proje: klasor(proje || ''), dakika: beklemeDakikasi(ilkT),
  }));
  const uyarilar = (durum?.uyarilar ?? []).map(({ metin }) => metin);
  const onaylar = (durum?.aliceOnaylari ?? []).filter((o) => o.durum === 'bekliyor')
    .map(({ onayId, islem, ozet }) => ({ onayId, islem, ozet }));
  if (!durum) {
    return {
      bekleyenler, uyarilar, onaylar, oturumlar: [], seritler: [], teslimler: [], limitler: [],
      plan: null, sayac: null, modeller, projeler, metin: 'Panel durumu yükleniyor.',
    };
  }
  const isler = durum.isler.filter((is) => gorunurAktif(is));
  const anaIsler = isler.filter((is) => is.tur !== 'serit');
  const aktifSeritler = isler.filter((is) => is.tur === 'serit');
  const acikIsler = durum.isler.filter((is) => aliceMesajHedefiMi(is) ||
    (is.tur !== 'serit' && gorunurAktif(is)));
  const sonEtkinlik = (is) => is.sonHareket || is.basladi;
  const oturumlar = acikIsler.sort((a, b) => Date.parse(sonEtkinlik(b)) - Date.parse(sonEtkinlik(a)))
    .slice(0, 12).map((is) => ({
      ...(aliceMesajHedefiMi(is) ? { isId: is.id } : {}), proje: klasor(is.proje),
      baslik: aliceBasligi(gizliDesenleriTemizle(is.gorev)),
      model: modelAdi(is.model, is.ajan),
      durum: durumAdlari[isGorunenDurum(is)], sonEtkinlikDk: beklemeDakikasi(sonEtkinlik(is)),
    }));
  const seritler = aktifSeritler.slice(0, 12).map((is) => ({
    isId: is.id, ajan: isAjanlari[is.ajan] || is.ajan, proje: klasor(is.proje || ''),
    baslik: aliceBasligi(gizliDesenleriTemizle(is.gorev)), durum: durumAdlari[is.durum] || is.durum,
  }));
  const teslimSeti = new Set(['tamam', 'kota', 'hata', 'ihlal', 'yarida', 'durduruldu']);
  const kisa = (metin) => gizliDesenleriTemizle(String(metin)).replace(/\s+/g, ' ').slice(0, 110);
  const teslimler = durum.isler.filter((is) => teslimSeti.has(is.durum)).slice(0, 10).map((is) => ({
    isId: is.id, ajan: isAjanlari[is.ajan] || is.ajan, proje: klasor(is.proje || ''),
    baslik: aliceBasligi(gizliDesenleriTemizle(is.gorev)), durum: durumAdlari[is.durum] || is.durum,
    ...(is.ozet ? { ozet: kisa(is.ozet) } : {}),
    ...(is.degisen?.length ? { dosyaAdet: is.degisen.length } : {}),
  }));
  const limitKayitlari = Object.entries(durum.limitler ?? {}).filter(([, limit]) => limit);
  const limitYuzdesi = (pencere) => pencere && !pencere.okunamadi ? Math.round(Math.max(0, Math.min(100, pencere.kullanilan))) : null;
  const saatYazisi = (iso) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    return typeof saatBicimi !== 'undefined' ? saatBicimi.format(ms) : new Date(ms).toISOString();
  };
  const limitler = limitKayitlari.map(([ajan, limit]) => ({
    ajan: ajanlar[ajan] || ajan,
    mod: limit.mod,
    bes: limitYuzdesi(limit.bes),
    hafta: limitYuzdesi(limit.hafta),
    ...(Number.isFinite(limit.hafta?.gecen) ? { haftaGecen: Math.round(limit.hafta.gecen) } : {}),
    acilis: saatYazisi(limit.bes?.sifir),
    ...(limit.hafta?.sifir ? { haftaSifir: limit.hafta.sifir } : {}),
    ...(limit.okundu ? { okundu: saatYazisi(limit.okundu) } : {}),
    ...(limit.not ? { not: kisa(limit.not) } : {}),
  }));
  const plan = durum.plan ?? null;
  const sayac = durum.sayac ?? null;
  const ozet = (liste) => liste.slice(0, 5).map((is) =>
    `${isAjanlari[is.ajan]} · ${kisa(is.gorev)} (${durumAdlari[isGorunenDurum(is)]})`).join('; ') + (liste.length > 5 ? ` ve ${liste.length - 5} iş` : '');
  const limitOzeti = limitKayitlari.map(([ajan, limit]) => {
    const pencereler = [['5 saat', limit.bes], ['hafta', limit.hafta]].filter(([, pencere]) => pencere)
      .map(([ad, pencere]) => `${ad} %${limitYuzdesi(pencere)}`);
    const acilis = saatYazisi(limit.bes?.sifir);
    return [`${ajanlar[ajan] || ajan} ${limit.mod}`, ...pencereler, acilis && `sıfır ${acilis}`, limit.not && kisa(limit.not)].filter(Boolean).join(' · ');
  }).join('; ');
  const planOzeti = plan ? `GPT tavan ${plan.gptSerit} · Gemini tavan ${plan.geminiSerit} · ${plan.bolusum || ''}` : '';
  const sorular = durum.isler.filter((is) => is.soru?.sorular.length);
  const soruOzeti = sorular.slice(0, 5).map((is) => `${is.id} · ` + is.soru.sorular.map((soru) =>
    `${soru.question} (${soru.options.map(({ label }) => label).join(' / ')})`).join(' ')).join('\n');
  const ozetEk = typeof rehber === 'object' && rehber ? { rehber: {
    merkez: merkezPanel.ozet(), bagli: bagliMi, sonVeri: new Date(sonVeri).toISOString(),
    cakismalar: rehber.cakismalar.slice(0,10).map(({dosya,isler}) => ({
      dosya:kisa(dosya), isler:isler.map(id=>({id,baslik:kisa(durum.isler.find(i=>i.id===id)?.gorev)}))
    })),
    sessiz: rehber.takilanlar.slice(0,8).map(i=>({id:i.id,baslik:kisa(i.gorev),sonHareket:i.sonHareket}))
  }} : {};
  const acikOturumlar = oturumlar.map(({ isId, proje, baslik, durum, model }) => [isId, proje, baslik, durum, model].filter(Boolean).join(' · '));
  return { ...ozetEk, bekleyenler, uyarilar, onaylar, oturumlar, seritler, teslimler, limitler, plan, sayac, modeller, projeler, metin: [
    'Çalışan işler: ' + (ozet(anaIsler) || 'yok'),
    'Açık oturumlar: ' + (acikOturumlar.join('; ') || 'yok'),
    'GPT/Gemini şeritleri: ' + (ozet(aktifSeritler) || 'yok'),
    'Son teslimler: ' + (teslimler.slice(0, 5).map((t) => `${t.ajan} · ${t.baslik} (${t.durum})`).join('; ') || 'yok'),
    'Limitler: ' + (limitOzeti || 'henüz okunmadı — bilgi_oku (konu: limitler) çağır'),
    ...(planOzeti ? ['Bütçe planı: ' + planOzeti] : []),
    'Bekleyen sorular: ' + (soruOzeti || 'yok'),
  ].join('\n') };
}

function isAyarlari() {
  const hedef = mesajHedefi();
  return {
    ...hedef?.is, ...(hedef ? Object.fromEntries(ayarBekleyen) : {}),
    model: taslakModelleri.get(hedefAnahtari(hedef)) ?? hedef?.is?.model ?? hedef?.model,
  };
}

function taslakModeliniTemizle(anahtar, model) {
  if (!model || taslakModelleri.get(anahtar) !== model) return;
  taslakModelleri.delete(anahtar);
  kutu.ayarlariYaz(isAyarlari());
}

let sesliYeniIs = false;

function sesliHedefCanli() {
  try {
    return Boolean(alice.canliMi()) && !mesajHedefi();
  } catch {
    return false; // Nova henüz kurulmadı.
  }
}

// Sesli konuşma açıkken ve iş sohbeti seçili değilken kutu Nova'ya yazar;
// kullanıcı hedef düğmesine tıklarsa yalnız o mesaj için "Yeni iş"e geçer.
function aliceyeGider() {
  return sesliHedefCanli() && !sesliYeniIs;
}

function komutHedefElemani(dugmeOlsun) {
  let el = $('komut-hedef');
  if (!el) return null;
  const hedefTag = dugmeOlsun ? 'BUTTON' : 'SPAN';
  if (el.tagName !== hedefTag) {
    const yeni = document.createElement(dugmeOlsun ? 'button' : 'span');
    yeni.id = el.id;
    yeni.className = el.className;
    if (dugmeOlsun) {
      yeni.type = 'button';
      yeni.addEventListener('click', () => {
        if (!sesliHedefCanli()) return;
        sesliYeniIs = !sesliYeniIs;
        kutuHedefiniYaz();
      });
    } else {
      yeni.setAttribute('role', 'status');
    }
    el.replaceWith(yeni);
    el = yeni;
  }
  return el;
}

function mikrofonIkonu12() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '9');
  rect.setAttribute('y', '3');
  rect.setAttribute('width', '6');
  rect.setAttribute('height', '12');
  rect.setAttribute('rx', '3');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M5 11a7 7 0 0 0 14 0M12 18v3');
  svg.append(rect, path);
  return svg;
}

function kutuHedefiniYaz() {
  const hedef = mesajHedefi();
  const sesliCanli = sesliHedefCanli();
  if (!sesliCanli) sesliYeniIs = false;
  const aliceye = sesliCanli && !sesliYeniIs;
  komut.dataset.alice = String(aliceye);
  const ekDosya = $('gorsel-dosya');
  if (ekDosya) ekDosya.accept = aliceye ? '' : 'image/png,image/jpeg,image/webp,image/gif';
  const sesliHedefAd = "Nova'ya";
  if (aliceye) {
    if (!aktifDikte) komutMetin.placeholder = `${ASISTANA_YON} yaz; dosya, video veya bağlantı ekle`;
    const hedefEl = komutHedefElemani(true);
    if (hedefEl) {
      hedefEl.hidden = false;
      hedefEl.dataset.sesliHedef = 'true';
      hedefEl.dataset.yeni = 'false';
      hedefEl.setAttribute('aria-pressed', 'false');
      const ipucu = `Ses açık: yazdığın ${sesliHedefAd} gider. Doğrudan iş vermek için tıkla.`;
      hedefEl.title = ipucu;
      hedefEl.setAttribute('aria-label', ipucu);
      const yazi = document.createElement('span');
      yazi.textContent = sesliHedefAd;
      hedefEl.replaceChildren(mikrofonIkonu12(), yazi);
    }
    dugmeDurumu($('komut-gonder'));
    return;
  }
  const uygun = !hedef?.isId || hedef.is?.mesajAlir !== false;
  const dugme = $('komut-gonder');
  const placeholder = hedef ? 'Asistana mesaj' : 'Ne yapalım?';
  if (!aktifDikte) komutMetin.placeholder = placeholder;
  dugme.dataset.iletilebilir = String(uygun);
  dugmeDurumu(dugme);
  const hedefEl = komutHedefElemani(sesliCanli);
  const yeniIsDugme = $('komut-yeni-is');
  const yeniSecili = !hedef;
  if (hedefEl) {
    if (sesliCanli) {
      hedefEl.hidden = false;
      hedefEl.dataset.sesliHedef = 'true';
      hedefEl.dataset.yeni = 'true';
      hedefEl.setAttribute('aria-pressed', 'true');
      const projeAdi = projeYolu() ? klasor(projeYolu()) : '';
      const yazi = projeAdi ? 'Yeni iş · ' + projeAdi : 'Yeni iş';
      hedefEl.replaceChildren(document.createTextNode(yazi));
      const ipucu = `Bu mesaj yeni iş açar. ${sesliHedefAd} dönmek için tıkla.`;
      hedefEl.title = ipucu;
      hedefEl.setAttribute('aria-label', ipucu);
    } else {
      delete hedefEl.dataset.sesliHedef;
      hedefEl.removeAttribute('aria-pressed');
      hedefEl.removeAttribute('aria-label');
      hedefEl.hidden = !hedef && !projeYolu();
      if (hedef) {
        const ad = hedef.baslik || hedef.is?.gorev || 'Oturum';
        metin(hedefEl, '→ ' + kisaBaslik(ad, 32));
        hedefEl.title = ad + (hedef.proje ? ' · ' + klasor(hedef.proje) : '');
        hedefEl.dataset.yeni = 'false';
      } else {
        const projeAdi = projeYolu() ? klasor(projeYolu()) : '';
        const yazi = projeAdi ? 'Yeni iş · ' + projeAdi : 'Yeni iş';
        metin(hedefEl, yazi, true);
        hedefEl.dataset.yeni = 'true';
      }
    }
  }
  if (yeniIsDugme) {
    yeniIsDugme.hidden = !sohbetSecimi || Boolean(sohbetSecimi.serit);
    yeniIsDugme.setAttribute('aria-pressed', String(yeniSecili));
    metin(yeniIsDugme, yeniSecili ? 'Yeni iş' : '+ Yeni iş');
  }
}

const orkestraSekmePanel = $('orkestra-sekme-panel');
const tuketimPaneli = tuketimKur({ istek, simdiAl: () => Date.now() });
const ORKESTRA_SEKMELER = ['orkestra', 'ajanlar', 'projeler', 'analiz', 'sohbet'];
const ORKESTRA_SEKME_DUGME = {
  orkestra: 'sekme-cekirdek',
  ajanlar: 'sekme-ajanlar',
  projeler: 'sekme-projeler',
  analiz: 'sekme-analiz',
  sohbet: 'sekme-sohbet',
};
let aktifOrkestraSekme = 'orkestra';

function orkestraHashOku() {
  const h = (location.hash || '').replace(/^#/, '').trim().toLowerCase();
  return ORKESTRA_SEKMELER.includes(h) ? h : 'orkestra';
}

// Ajanlar / Projeler / Analiz · Yön A "sakin liste": kart yok, tek sütun satırlar, ince ayraçlar.
// Veri ve eylemler eski kartlarla aynı: satıra tıklamak "Göreve git", proje satırı projeyi seçer.
let panoAjanFiltre = 'hepsi';
let panoEskiAcik = false;
let panoProjeArama = '';
let panoProjeGrup = 'hepsi';
const PANO_ESKI_SINIR = 60;
const panoGunSaat = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const panoGunAdi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { weekday: 'short' });

// Durum her geldiğinde pano yeniden çizilir; odak ve imleç aynı öğeye geri konur.
function panoYaz(pano, parca) {
  const odak = pano.contains(document.activeElement) ? document.activeElement : null;
  const anahtar = odak?.dataset.odak;
  const kodOdak = odak?.dataset.kodOdak;
  const secim = odak?.tagName === 'INPUT' ? [odak.selectionStart, odak.selectionEnd] : null;
  pano.replaceChildren(parca);
  if (!anahtar) return;
  const yeni = pano.querySelector(`[data-odak="${CSS.escape(anahtar)}"]`);
  if (yeni && kodOdak) {
    yeni.dataset.kodOdak = kodOdak;
    yeni.addEventListener('blur', () => { delete yeni.dataset.kodOdak; }, { once: true });
  }
  yeni?.focus({ preventScroll: true });
  if (secim && yeni?.setSelectionRange) yeni.setSelectionRange(...secim);
}

function panoUst(baslik, alt, sag) {
  const ust = dugum('div', 'pano-ust');
  const sol = dugum('div');
  sol.append(dugum('h2', '', baslik), dugum('p', '', alt));
  ust.append(sol);
  if (sag) ust.append(sag);
  return ust;
}

function panoBolum(baslik, sayi) {
  const bolum = dugum('section', 'pano-bolum');
  const bas = dugum('div', 'pano-bolum-bas');
  bas.append(dugum('h3', '', baslik), dugum('span', '', sayi));
  bolum.append(bas);
  return bolum;
}

function panoDugme(yazi, sinif, odak, eylem) {
  const dugme = dugum('button', sinif, yazi);
  dugme.type = 'button';
  dugme.dataset.odak = odak;
  dugme.addEventListener('click', eylem);
  return dugme;
}

function panoNokta(ajan) {
  const nokta = dugum('span', 'pano-nokta');
  nokta.dataset.ajan = ajanRenkAnahtari(ajan);
  nokta.setAttribute('aria-hidden', 'true');
  return nokta;
}

function panoBos(yazi) {
  return dugum('p', 'pano-bos', yazi);
}

function gunBasi(ms) {
  return new Date(ms).setHours(0, 0, 0, 0);
}

function onceMetni(t) {
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return '—';
  const dk = Math.floor((sureAni - ms) / 60000);
  if (dk < 1) return 'az önce';
  if (dk < 60) return dk + ' dk önce';
  if (dk < 1440) return Math.floor(dk / 60) + ' sa önce';
  const bugun = new Date(sureAni);
  return projeSonKullanim(t, Date.UTC(bugun.getFullYear(), bugun.getMonth(), bugun.getDate())) || gecen(t);
}

function sifirMetni(t) {
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return '';
  const fark = Math.round((gunBasi(ms) - gunBasi(sureAni)) / 86400000);
  if (fark === 0) return saatBicimi.format(ms);
  if (fark === 1) return 'yarın ' + saatBicimi.format(ms);
  return panoGunSaat.format(ms);
}

function ilkSatir(yazi) {
  return String(yazi || '').split('\n').find((s) => s.trim())?.trim() || '';
}

// Limit sade dille: rahat / dikkat / dolu ve ne zaman açılacağı.
function limitDurumu(ajan) {
  const limit = durum?.limitler?.[ajan];
  if (!limit) return { seviye: 'bilinmiyor', yazi: durum ? 'limit okunamadı' : 'limit bekleniyor', oran: 0, detay: '' };
  const { pencereler, secilen, seviye } = kritikPencere(limit);
  const zaman = secilen?.sifir ? sifirMetni(secilen.sifir) : '';
  const ad = seviye === 'bilinmiyor' ? 'limit okunamadı' : seviye;
  const yazi = zaman ? `${ad} · ${seviye === 'dolu' ? 'açılış' : 'yenilenme'} ${zaman}` : ad;
  const detay = pencereler.map(({ ad: p, yuzde: y }) => `${p} %${y}`).join(' · ');
  return { seviye, yazi, oran: (secilen?.yuzde ?? 0) / 100, detay: [detay, limit.not].filter(Boolean).join(' · ') };
}

function isSatiri(is, { alt, altHata = false, ipucu, sag, sagHata = false, sakin = false } = {}) {
  const proje = is.proje ? klasor(is.proje) : '';
  const baslik = is.tur === 'serit' ? seritBaslikTemizle(is.gorev, is.id) : sadeBaslik(is.gorev) || 'Oturum';
  const satir = dugum('button', 'pano-satir' + (sakin ? ' sakin' : ''));
  satir.type = 'button';
  satir.dataset.odak = 'is:' + is.id;
  satir.title = [baslik, isAjanlari[is.ajan] || is.ajan, modelAdi(is.model, is.ajan), proje].filter(Boolean).join(' · ') + ' · göreve git';
  const icerik = dugum('span', 'pano-satir-icerik');
  icerik.append(dugum('span', 'pano-satir-baslik', baslik));
  if (alt) icerik.append(dugum('span', 'pano-satir-alt' + (altHata ? ' hata' : ''), alt));
  if (ipucu) icerik.append(dugum('span', 'pano-satir-ipucu', ipucu));
  satir.append(panoNokta(is.ajan), icerik, dugum('span', 'pano-satir-proje', proje), dugum('span', 'pano-satir-sure' + (sagHata ? ' hata' : ''), sag));
  // Panel listesinden düşmüş eski iş, başlığı ve klasörüyle kayıttan açılır.
  satir.addEventListener('click', () => bekleyeniAc(is.id, { proje: is.proje, baslik }));
  return satir;
}

function kararSatiri(bekleyen) {
  const satir = dugum('div', 'pano-karar');
  const icerik = dugum('div', 'pano-satir-icerik');
  icerik.append(dugum('span', 'pano-satir-baslik', bekleyen.baslik || 'Karar bekliyor'));
  const not = bekleyen.tur === 'harici' ? 'Claude oturumunda bekliyor — cevabı orada ver' : ilkSatir(bekleyen.ozet);
  if (not) icerik.append(dugum('span', 'pano-satir-alt', not));
  const kim = [bekleyen.proje ? klasor(bekleyen.proje) : '', isAjanlari[bekleyen.ajan] || '', onceMetni(bekleyen.ilkT)].filter(Boolean).join(' · ');
  icerik.append(dugum('span', 'pano-satir-alt', kim));
  satir.append(panoNokta(bekleyen.ajan), icerik);
  if (bekleyen.tur === 'alice') {
    satir.append(panoDugme('İncele', 'pano-dugme karar', 'karar:' + bekleyen.id, () => {
      orkestraSekmeAc('orkestra');
      aliceOnayKartinaGit(bekleyen.onayId);
    }));
  } else if (bekleyen.tur !== 'harici') {
    satir.append(panoDugme('Yanıtla', 'pano-dugme karar', 'karar:' + bekleyen.id,
      () => bekleyeniAc(bekleyen.isId, bekleyen, { odakTur: bekleyen.tur, olayId: bekleyen.id })));
  }
  return satir;
}

const sema = semaKur({
  oku, yaz, dugum, metin, svg, panoUst, panoNokta, panoDugme, listeyiYamala,
  yenile: orkestraAjanlariYaz, ac: bekleyeniAc, rapor: raporuIste,
  temizle: gizliDesenleriTemizle, sadeBaslik, klasor, gorunum: isGorunenDurum, bugunBiten: bugunBitenler,
  karar(b) {
    if (b.tur === 'alice') {
      orkestraSekmeAc('orkestra');
      aliceOnayKartinaGit(b.onayId);
    } else if (b.tur === 'harici') {
      orkestraSekmeAc('orkestra');
      window.dispatchEvent(new Event('orkestra:onay'));
      const satir = [...$('bekleyen-liste').children].find((el) => el.bekleyen?.id === b.id);
      const dugme = satir?.querySelector('button');
      if (dugme?.getAttribute('aria-expanded') !== 'true') dugme?.click();
      dugme?.focus();
    } else bekleyeniAc(b.isId, b, { odakTur: b.tur, olayId: b.id });
  },
});

function benYokkenBolumu() {
  if (!yoklukListesi) return null;
  const liste = panoBolum('Ben yokken', '');
  liste.id = 'ben-yokken-liste';
  liste.tabIndex = -1;
  liste.dataset.odak = 'ben-yokken-liste';
  liste.setAttribute('aria-label', 'Ben yokken');
  for (const is of yoklukListesi.biten) liste.append(isSatiri(is, { sag: 'Bitti', sakin: true }));
  for (const karar of yoklukListesi.karar) liste.append(kararSatiri(karar));
  for (const is of yoklukListesi.hata) liste.append(isSatiri(is, { sag: 'Hata', sagHata: true, sakin: true }));
  return liste;
}

function orkestraAjanlariYaz() {
  const pano = $('orkestra-pano-ajanlar');
  if (!pano) return;
  if (sema.goster(pano, durum, birlesikBekleyenler(), bagliMi, sohbetSecimi?.isId ?? sohbetSecimi?.is?.id, benYokkenBolumu())) return;
  const isler = Array.isArray(durum?.isler) ? durum.isler : [];
  const ozet = ajanOzeti(durum, gorunurAktif, modelAdi);
  const suz = (ajan) => panoAjanFiltre === 'hepsi' || ajanRenkAnahtari(ajan) === panoAjanFiltre;

  const bitenler = bugunBitenler().filter(({ is }) => suz(is.ajan)).map(({ is }) => is);
  const bugunBiten = new Set(bitenler);
  const calisanlar = [];
  const eskiler = [];
  for (const is of isler) {
    if (!suz(is.ajan) || bugunBiten.has(is)) continue;
    const d = isGorunenDurum(is);
    if (d === 'calisiyor') calisanlar.push(is);
    else if (d !== 'bekliyor') eskiler.push(is);
  }
  const gorunenKararlar = birlesikBekleyenler().filter((b) => suz(b.ajan));
  const yeniden = (a, b) => Date.parse(bitis(b)) - Date.parse(bitis(a));
  calisanlar.sort(yeniden);
  eskiler.sort(yeniden);

  const parca = document.createDocumentFragment();
  const ray = dugum('div', 'pano-ray');
  const filtreAd = ajanlar[panoAjanFiltre];
  const sag = filtreAd
    ? panoDugme(`Filtreyi temizle (${filtreAd})`, 'pano-filtre', 'temizle', () => { panoAjanFiltre = 'hepsi'; orkestraAjanlariYaz(); })
    : dugum('span', 'pano-ipucu', 'Ajan adına tıklayarak süz');
  ray.append(panoUst('Ajanlar', `${calisanlar.length} çalışan · ${gorunenKararlar.length} karar bekliyor · ${bitenler.length} bugün biten`, sema.secim(sag)));
  const yokluk = benYokkenBolumu();
  if (yokluk) ray.append(yokluk);

  const serit = dugum('div', 'pano-ajan-serit');
  serit.setAttribute('role', 'group');
  serit.setAttribute('aria-label', 'Ajan durumu ve limit');
  for (const ajan of ozet.ajanlar) {
    const limit = limitDurumu(ajan.ajan);
    const ad = ajanlar[ajan.ajan];
    const sayi = ajan.sayi === 0 && ajan.soru === 0 ? 'boşta'
      : [ajan.sayi ? `${ajan.sayi} çalışıyor` : '', ajan.soru ? `${ajan.soru} karar` : ''].filter(Boolean).join(' · ');
    const dugme = panoDugme('', 'pano-ajan', 'ajan:' + ajan.ajan, () => {
      panoAjanFiltre = panoAjanFiltre === ajan.ajan ? 'hepsi' : ajan.ajan;
      orkestraAjanlariYaz();
    });
    dugme.setAttribute('aria-pressed', String(panoAjanFiltre === ajan.ajan));
    dugme.title = [`Model: ${ajan.model}`, ajan.serit === null ? '' : `Şerit ${ajan.serit}/${ajan.tavan ?? '—'}`, ajan.mod ? `Mod ${ajan.mod}` : '', limit.detay].filter(Boolean).join(' · ');
    const ust = dugum('span', 'pano-ajan-ust');
    ust.append(panoNokta(ajan.ajan), dugum('span', 'pano-ajan-ad', ad), dugum('span', 'pano-ajan-sayi', sayi));
    const limitEl = dugum('span', 'pano-seviye', limit.yazi);
    limitEl.dataset.seviye = limit.seviye;
    dugme.append(ust, limitEl);
    serit.append(dugme);
  }
  ray.append(serit);

  if (gorunenKararlar.length) {
    const bolum = panoBolum('Karar bekliyor', `${gorunenKararlar.length} karar`);
    for (const bekleyen of gorunenKararlar) bolum.append(kararSatiri(bekleyen));
    ray.append(bolum);
  }

  const calisan = panoBolum('Şimdi çalışıyor', `${calisanlar.length} iş`);
  if (!calisanlar.length) calisan.append(panoBos(isler.length ? 'Şu an çalışan iş yok.' : 'Henüz oturum yok. Nova sekmesinden komut gönderebilirsin.'));
  for (const is of calisanlar) {
    // Son adım: şeritte günlük dille sade özet, oturumda ajanın son cümlesi (ham kod farkı gösterilmez).
    const sonCumle = ilkSatir(is.etkinlik?.findLast((o) => o?.tur === 'metin')?.metin).replace(/[*`#>]+/g, '');
    const alt = (is.tur === 'serit' ? seritSonAdimiOzetle(is.sonSatirlar) : '') || sonCumle || modelAdi(is.model, is.ajan);
    calisan.append(isSatiri(is, { alt, sag: gecen(is.basladi) }));
  }
  ray.append(calisan);

  const biten = panoBolum('Bugün biten', `${bitenler.length} iş`);
  if (!bitenler.length) biten.append(panoBos('Bugün biten iş yok.'));
  for (const is of bitenler) {
    const d = isGorunenDurum(is);
    const sorunlu = sorunlar.has(is.durum);
    const alt = sorunlu ? ilkSatir(is.hata) || ilkSatir(is.ozet) || durumAdlari[d] : ilkSatir(is.ozet) || durumAdlari[d] || '';
    biten.append(isSatiri(is, { alt, altHata: sorunlu, sag: sorunlu ? durumAdlari[d] || d : onceMetni(bitis(is)), sagHata: sorunlu, sakin: true }));
  }
  ray.append(biten);

  if (eskiler.length) {
    const eski = dugum('section', 'pano-bolum');
    const ac = panoDugme('', 'pano-eski-ac', 'eski', () => { panoEskiAcik = !panoEskiAcik; orkestraAjanlariYaz(); });
    ac.setAttribute('aria-expanded', String(panoEskiAcik));
    const sol = dugum('span');
    sol.append(dugum('span', 'pano-eski-ok', '▸'), document.createTextNode(`Eski oturumlar (${eskiler.length})`));
    ac.append(sol, dugum('span', '', panoEskiAcik ? 'gizle' : 'göster'));
    eski.append(ac);
    if (panoEskiAcik) {
      for (const is of eskiler.slice(0, PANO_ESKI_SINIR)) {
        const d = isGorunenDurum(is);
        eski.append(isSatiri(is, { alt: durumAdlari[d] || d, altHata: sorunlar.has(is.durum), sag: onceMetni(bitis(is)), sakin: true }));
      }
      if (eskiler.length > PANO_ESKI_SINIR) eski.append(panoBos(`En yeni ${PANO_ESKI_SINIR} oturum gösteriliyor.`));
    }
    ray.append(eski);
  }

  parca.append(ray);
  panoYaz(pano, parca);
}

function orkestraProjeleriYaz() {
  const pano = $('orkestra-pano-projeler');
  if (!pano) return;
  const isler = Array.isArray(durum?.isler) ? durum.isler : [];

  const projeBilgi = new Map();
  for (const is of isler) {
    if (!is?.proje) continue;
    const kayit = projeBilgi.get(is.proje) || { aktif: 0, sonMs: 0, sonIs: '' };
    // Cevabını verip bekleyen sohbet "aktif" değil, boştadır.
    if (['calisiyor', 'bekliyor'].includes(isGorunenDurum(is))) kayit.aktif += 1;
    const t = Date.parse(is.sonHareket || is.bitti || is.basladi);
    if (Number.isFinite(t) && t > kayit.sonMs) {
      kayit.sonMs = t;
      kayit.sonIs = sadeBaslik(is.gorev);
    }
    projeBilgi.set(is.proje, kayit);
  }

  const kartlar = projeKartlari.map((kart, sira) => {
    const bilgi = projeBilgi.get(kart.yol) || { aktif: 0, sonMs: 0, sonIs: '' };
    const kartT = Date.parse(kart.sonT);
    const sonMs = Math.max(bilgi.sonMs, Number.isFinite(kartT) ? kartT : 0);
    return { ...kart, sira, aktif: bilgi.aktif, sonIs: bilgi.sonIs, sonMs };
  }).sort((a, b) => b.aktif - a.aktif || b.sonMs - a.sonMs || a.sira - b.sira);

  // Grup düğmeleri veriden gelir; bilinen grupların görünen adı projeGruplari veya varsayılan eşlemeden alınır.
  const VARSAYILAN_GRUP_ADLARI = { kendi: 'Kendi işlerimiz', musteri: 'Müşteri siteleri', video: 'Video ve görsel', diger: 'Diğer', arsiv: 'Arşiv' };
  const grupAdlari = new Map(projeGruplari.map(({ id, ad }) => [id, ad]));
  const gruplar = [...new Set(kartlar.map((k) => k.grup).filter(Boolean))]
    .sort((a, b) => (projeGruplari.findIndex(({ id }) => id === a) + 1 || 99) - (projeGruplari.findIndex(({ id }) => id === b) + 1 || 99));
  const grupGorunenAd = (g) => {
    const ad = grupAdlari.get(g);
    if (ad && !(g === 'diger' && ad === 'Tüm projeler' && gruplar.length > 1)) return ad;
    return VARSAYILAN_GRUP_ADLARI[g] || ad || g;
  };
  if (panoProjeGrup !== 'hepsi' && !gruplar.includes(panoProjeGrup)) panoProjeGrup = 'hepsi';
  const aranan = panoProjeArama.trim().toLocaleLowerCase('tr-TR');
  const suzulen = kartlar.filter((k) => (panoProjeGrup === 'hepsi' || k.grup === panoProjeGrup)
    && (!aranan || [k.ad, k.yol, k.sonIs].some((s) => String(s || '').toLocaleLowerCase('tr-TR').includes(aranan))));

  const parca = document.createDocumentFragment();
  const ray = dugum('div', 'pano-ray');
  const projeEylemler = dugum('div', 'pano-proje-eylemler');
  const kaynakAcBtn = panoDugme('Kaynaklar', 'pano-dugme', 'kaynaklar', (olay) => kaynaklarPencere.ac(olay.currentTarget, { projeFiltre: Boolean(seciliProje) }));
  kaynakAcBtn.id = 'projeler-kaynaklar-ac';
  kaynakAcBtn.setAttribute('aria-haspopup', 'dialog');
  const hazirAyarBtn = panoDugme('Hazır ayarlar', 'pano-dugme', 'hazir-ayarlar', (olay) => hazirAyarPencere.ac(olay.currentTarget));
  hazirAyarBtn.id = 'projeler-hazir-ayar-ac';
  hazirAyarBtn.setAttribute('aria-haspopup', 'dialog');
  projeEylemler.append(kaynakAcBtn, hazirAyarBtn);
  ray.append(panoUst('Projeler', `${kartlar.length} proje · Son etkinliğe göre sıralı, tıklayınca komut kutusunda seçilir`, projeEylemler));

  const arac = dugum('div', 'pano-arama');
  const ara = dugum('label', 'pano-ara');
  ara.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const giris = dugum('input');
  giris.type = 'search';
  giris.placeholder = 'Proje veya son işlem ara…';
  giris.setAttribute('aria-label', 'Proje ara');
  giris.value = panoProjeArama;
  giris.dataset.odak = 'ara';
  giris.addEventListener('input', () => { panoProjeArama = giris.value; orkestraProjeleriYaz(); });
  ara.append(giris);
  arac.append(ara);
  if (gruplar.length > 1) {
    const grup = dugum('div', 'pano-filtre-grup');
    grup.setAttribute('role', 'group');
    grup.setAttribute('aria-label', 'Proje grubu');
    for (const [anahtar, ad] of [['hepsi', 'Tümü'], ...gruplar.map((g) => [g, grupGorunenAd(g)])]) {
      const dugme = panoDugme(ad, 'pano-filtre', 'grup:' + anahtar, () => { panoProjeGrup = anahtar; orkestraProjeleriYaz(); });
      dugme.setAttribute('aria-pressed', String(panoProjeGrup === anahtar));
      grup.append(dugme);
    }
    arac.append(grup);
  }
  ray.append(arac);

  const liste = dugum('div', 'pano-bolum');
  if (!kartlar.length) liste.append(panoBos('Henüz proje bulunamadı.'));
  else if (!suzulen.length) liste.append(panoBos('Aramaya uyan proje bulunamadı.'));
  for (const kart of suzulen) {
    const secili = kart.yol === seciliProje;
    const btn = dugum('button', 'pano-proje');
    btn.type = 'button';
    btn.dataset.odak = 'proje:' + kart.yol;
    btn.title = kart.yol + ' · komut kutusunda seç';
    if (secili) btn.setAttribute('aria-current', 'true');
    const sag = dugum('span', 'pano-proje-sag');
    const aktifYazi = kart.aktif > 0 ? `${kart.aktif} aktif` : secili ? 'Seçili' : '';
    if (aktifYazi) sag.append(dugum('span', 'pano-proje-aktif', aktifYazi));
    sag.append(dugum('span', 'pano-satir-sure', kart.sonMs > 0 ? onceMetni(new Date(kart.sonMs).toISOString()) : '—'));
    btn.append(
      dugum('span', 'pano-proje-ad', kart.ad || klasor(kart.yol)),
      dugum('span', 'pano-proje-son', kart.sonIs || 'Henüz iş yok'),
      sag,
    );
    btn.addEventListener('click', () => {
      projeSec(kart.yol);
      orkestraSekmeAc('orkestra');
      komutMetin.focus({ preventScroll: true });
    });
    liste.append(btn);
  }
  ray.append(liste);
  parca.append(ray);
  panoYaz(pano, parca);
}

// Son 7 gün, gün başına ajan ajan biten iş: yığılmış sütun. Yazılar yalnız sayı ve gün adı.
// Genişlik alanın kendisi: SVG ölçeklenmez, yazılar 12/13 px kalır.
function yediGunGrafigi(gunler, genislik) {
  const W = Math.max(300, Math.round(genislik) || 680), H = W < 560 ? 160 : 188, sol = 28, sag = 12, ust = 24, alt = 30;
  const icW = W - sol - sag, icH = H - ust - alt;
  const enCok = Math.max(...gunler.map((g) => g.claude + g.gpt + g.gemini));
  const tavan = Math.max(4, Math.ceil(enCok / 4) * 4);
  let svg = '';
  for (let v = 0; v <= tavan; v += tavan / 4) {
    const y = (ust + icH - (v / tavan) * icH).toFixed(1);
    svg += `<line x1="${sol}" y1="${y}" x2="${W - sag}" y2="${y}" stroke="rgba(154,214,255,0.12)"${v ? ' stroke-dasharray="3 4"' : ''}/>`;
    svg += `<text x="${sol - 8}" y="${(+y + 4).toFixed(1)}" text-anchor="end" fill="#a6c1e2" font-size="12">${v}</text>`;
  }
  const slot = icW / gunler.length;
  const bw = Math.min(34, slot * 0.44);
  gunler.forEach((g, i) => {
    const cx = sol + slot * i + slot / 2;
    let y = ust + icH;
    for (const [deger, dolgu, cizgi] of [[g.claude, '#5baeff', ''], [g.gpt, 'rgba(130,212,255,0.46)', '#9be0ff'], [g.gemini, '#c792ff', '']]) {
      if (!deger) continue;
      const h = (deger / tavan) * icH;
      y -= h;
      svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h - 2).toFixed(1)}" rx="4" fill="${dolgu}"${cizgi ? ` stroke="${cizgi}"` : ''}/>`;
    }
    const toplam = g.claude + g.gpt + g.gemini;
    if (toplam) svg += `<text x="${cx.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" fill="#f3f8ff" font-size="12" font-weight="500">${toplam}</text>`;
    svg += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="${g.bugun ? '#f3f8ff' : '#a6c1e2'}" font-size="13" font-weight="${g.bugun ? 600 : 400}">${g.ad}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Son 7 günde ajan başına biten iş: ${gunler.map((g) => `${g.ad} ${g.claude + g.gpt + g.gemini}`).join(', ')}">${svg}</svg>`;
}

// Son 7 günün bütün bitişleri: paneldeki işler tek tek, listeden düşenler sunucunun günlük toplamıyla.
function haftaKayitlari(kaynak, kararlar, haftaBasi) {
  return [
    ...bitenIsler(kaynak?.isler ?? [], kararliIsler(kararlar), haftaBasi, sureAni)
      .map(({ is, sonuc, t }) => ({ is, gun: gunBasi(t), ajan: ajanRenkAnahtari(is.ajan), sonuc, adet: 1 })),
    ...(kaynak?.hafta?.gunler ?? [])
      .map(({ gun, ajan, sonuc, adet }) => ({ gun: new Date(gun + 'T00:00').getTime(), ajan: ajanRenkAnahtari(ajan), sonuc, adet }))
      .filter(({ gun }) => gun >= haftaBasi),
  ];
}

function orkestraAnaliziYaz() {
  const pano = $('orkestra-pano-analiz');
  if (!pano) return;
  const isler = Array.isArray(durum?.isler) ? durum.isler : [];
  const bugun = gunBasi(sureAni);
  const haftaBasi = new Date(bugun).setDate(new Date(bugun).getDate() - 6);
  const kararlar = birlesikBekleyenler();
  // Ajanlar sekmesiyle aynı tanım: çalışmayan ve karar beklemeyen iş, bittiği/durduğu güne yazılır.
  const haftaBiten = haftaKayitlari(durum, kararlar, haftaBasi);
  const say = (uygun) => haftaBiten.reduce((toplam, k) => uygun(k) ? toplam + k.adet : toplam, 0);
  const bugunSonuc = (sonuc) => say((k) => k.gun >= bugun && k.sonuc === sonuc);
  const bugunSorun = bugunSonuc('sorunlu');
  const bugunNotu = [
    `${bugunSonuc('tamam')} tamam`, `${bugunSorun} sorunlu`,
    ...[['limit', 'limitte'], ['durduruldu', 'durduruldu'], ['diger', 'sohbet']]
      .map(([sonuc, ad]) => [bugunSonuc(sonuc), ad]).filter(([n]) => n).map(([n, ad]) => `${n} ${ad}`),
  ].join(' · ');
  const basarisizSayi = say((k) => k.sonuc === 'sorunlu');
  const basarisiz = [
    ...haftaBiten.filter((k) => k.is && k.sonuc === 'sorunlu').map((k) => k.is),
    ...(durum?.hafta?.basarisizlar ?? []).filter((is) => isBitisi(is) >= haftaBasi),
  ];
  const calisan = isler.filter((is) => isGorunenDurum(is) === 'calisiyor').length;
  const karar = kararlar.length;

  const yenileniyor = Boolean($('limit-yenile')?.disabled);
  const yenile = panoDugme(yenileniyor ? 'Yenileniyor…' : 'Limitleri yenile', 'pano-dugme', 'yenile', () => {
    $('limit-yenile')?.click();
    orkestraAnaliziYaz();
  });
  yenile.disabled = yenileniyor;
  const sonOkuma = $('limit-son')?.textContent || '';
  const ust = panoUst('Analiz', sonOkuma || 'Kullanım, token tüketimi ve paralel çalışma kazancı', yenile);

  const ekParca = document.createDocumentFragment();
  if (durum?.plan) ekParca.append(panoBos(`Limitler yetsin diye aynı anda en çok ${durum.plan.gptSerit} GPT, ${durum.plan.geminiSerit ?? durum.plan.neonSerit} Gemini işi çalışır.`));

  const metrikler = dugum('div', 'pano-metrikler');
  for (const [ad, deger, not, hata] of [
    ['Bugün biten', say((k) => k.gun >= bugun), bugunNotu],
    ['Bu hafta biten', say(() => true), Object.keys(ajanlar).map((a) => `${ajanlar[a]} ${say((k) => k.ajan === a)}`).join(' · ')],
    ['Şimdi aktif', calisan, `${karar} karar bekliyor`],
    ['Başarısız (7 gün)', basarisizSayi, `${bugunSorun} bugün · ${basarisizSayi - bugunSorun} önceki günler`, basarisizSayi > 0],
  ]) {
    const m = dugum('div', 'pano-metrik');
    m.append(dugum('span', '', ad), dugum('strong', hata ? 'hata' : '', String(deger)), dugum('span', '', not));
    metrikler.append(m);
  }
  ekParca.append(metrikler);

  const gunler = Array.from({ length: 7 }, (_, i) => {
    const bas = new Date(bugun).setDate(new Date(bugun).getDate() - 6 + i);
    const ajanda = (ajan) => say((k) => k.gun === bas && k.ajan === ajan);
    return { ad: i === 6 ? 'Bugün' : panoGunAdi.format(bas), bugun: i === 6, claude: ajanda('claude'), gpt: ajanda('gpt'), gemini: ajanda('gemini') };
  });
  const grafik = dugum('div', 'pano-grafik');
  const grafikUst = dugum('div', 'pano-grafik-ust');
  const lejant = dugum('div', 'pano-lejant');
  for (const ajan of Object.keys(ajanlar)) {
    const oge = dugum('span');
    oge.append(panoNokta(ajan), document.createTextNode(ajanlar[ajan]));
    lejant.append(oge);
  }
  grafikUst.append(dugum('h3', '', 'Son 7 gün · ajan başına biten iş'), lejant);
  const cizim = dugum('div');
  cizim.innerHTML = yediGunGrafigi(gunler, Math.min(980, pano.clientWidth));
  grafik.append(grafikUst, cizim);
  ekParca.append(grafik);

  const hataBolum = panoBolum('Başarısız işler', basarisizSayi ? `${basarisizSayi} iş · ayrıntı için tıkla` : '');
  if (!basarisiz.length) hataBolum.append(panoBos('Son 7 günde başarısız iş yok.'));
  for (const is of basarisiz.slice(0, 20)) {
    const { ne, yap } = hataAcikla(is);
    hataBolum.append(isSatiri(is, { alt: ne, altHata: true, ipucu: yap, sag: onceMetni(bitis(is)), sakin: true }));
  }
  ekParca.append(hataBolum);

  if (typeof tuketimPaneli !== 'undefined') {
    let ray = pano.querySelector('[data-analiz-ray]');
    let ustAlan = ray?.querySelector('[data-analiz-ust]');
    let ekAlan = ray?.querySelector('[data-analiz-ek]');
    if (!ray || !ustAlan || !ekAlan) {
      ray = dugum('div', 'pano-ray');
      ray.dataset.analizRay = '1';
      ustAlan = dugum('div');
      ustAlan.dataset.analizUst = '1';
      ekAlan = dugum('div', 'pano-ray');
      ekAlan.dataset.analizEk = '1';
      ray.append(ustAlan, tuketimPaneli.kok, ekAlan);
      pano.replaceChildren(ray);
    }
    panoYaz(ustAlan, ust);
    tuketimPaneli.durumGuncelle(durum);
    panoYaz(ekAlan, ekParca);
    return;
  }

  const parca = document.createDocumentFragment();
  const ray = dugum('div', 'pano-ray');
  ray.append(ust, ekParca);
  parca.append(ray);
  panoYaz(pano, parca);
}

function orkestraSekmeIceriginiYaz(sekme) {
  if (sekme === 'ajanlar') orkestraAjanlariYaz();
  else if (sekme === 'projeler') orkestraProjeleriYaz();
  else if (sekme === 'analiz') orkestraAnaliziYaz();
}

// Basılı tutulan düğme canlı çizimle değişirse tıklama kaybolur: çizim, parmak kalkana kadar bekler.
let panoBasili = false;
let panoBirakma;
const panoBirak = (gecikme = 0) => {
  if (!panoBasili) return;
  clearTimeout(panoBirakma);
  if (gecikme > 0) {
    panoBirakma = setTimeout(() => { panoBasili = false; orkestraAktifPanoGuncelle(); }, gecikme);
  } else {
    panoBasili = false;
    orkestraAktifPanoGuncelle();
  }
};
orkestraSekmePanel?.addEventListener('pointerdown', (olay) => {
  if (typeof olay?.button === 'number' && olay.button !== 0) return;
  panoBasili = true;
  clearTimeout(panoBirakma);
  panoBirakma = setTimeout(() => panoBirak(0), 2500);
});
orkestraSekmePanel?.addEventListener('click', () => { clearTimeout(panoBirakma); panoBasili = false; }, true);
for (const olay of ['pointerup', 'pointercancel', 'blur']) {
  window.addEventListener(olay, () => panoBirak(100));
}
window.addEventListener('contextmenu', () => panoBirak(0));
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => panoBirak(0));

function orkestraAktifPanoGuncelle() {
  if (!orkestraSekmePanel || orkestraSekmePanel.hidden || panoBasili) return;
  orkestraSekmeIceriginiYaz(aktifOrkestraSekme);
}

function orkestraSekmeAc(sekme, { hashYaz = true, odakla = false } = {}) {
  const hedef = ORKESTRA_SEKMELER.includes(sekme) ? sekme : 'orkestra';
  aktifOrkestraSekme = hedef;
  for (const ad of ORKESTRA_SEKMELER) {
    const dugme = $(ORKESTRA_SEKME_DUGME[ad]);
    if (!dugme) continue;
    const etkin = ad === hedef;
    dugme.setAttribute('aria-selected', String(etkin));
    dugme.tabIndex = etkin ? 0 : -1;
  }
  $('sekme-sohbet').title = sohbetSecimi ? 'Sohbete dön' : 'Sohbet görünümü';
  const panoAcik = hedef === 'ajanlar' || hedef === 'projeler' || hedef === 'analiz';
  $('cekirdek-panel').hidden = hedef !== 'orkestra';
  $('sohbet').hidden = hedef !== 'sohbet';
  orkestraSekmePanel.hidden = !panoAcik;
  for (const ad of ['ajanlar', 'projeler', 'analiz']) {
    const el = $('orkestra-pano-' + ad);
    if (el) el.hidden = hedef !== ad;
  }
  document.documentElement.toggleAttribute('data-sekme-paneli', hedef !== 'orkestra');
  window.orkestraSahneDuraklat?.(hedef !== 'orkestra');
  if (hedef === 'sohbet' && !sohbetSecimi) {
    metin($('sohbet-bilgi'), 'Açık sohbet seçili değil. Nova sekmesinden komut gönder veya Ajanlar sekmesinden bir görev aç.');
    $('sohbet-ust').hidden = true;
  }
  if (panoAcik) {
    orkestraSekmeIceriginiYaz(hedef);
    orkestraSekmePanel.scrollTop = 0;
  }
  tuketimPaneli.gorunurlukAyarla(hedef === 'analiz');
  if (hashYaz) {
    const yeniHash = '#' + hedef;
    if (location.hash !== yeniHash) {
      try { history.replaceState(null, '', location.pathname + location.search + yeniHash); } catch { /* İsteğe bağlı. */ }
    }
  }
  window.dispatchEvent(new Event('orkestra:sekme'));
  if (hedef !== 'sohbet') sohbetAra.kapat({ odakla: false });
  alice.hedefDegisti();
  sohbet.gorunur();
  kutu.ayarlariYaz(isAyarlari());
  taslakHedefiniGecir(); // Yazının hedefi sekmeyle değişir; taslak da onunla gider.
  if (odakla) $(ORKESTRA_SEKME_DUGME[hedef])?.focus({ preventScroll: true });
}

function sekmeyiAc(sohbetiAc) {
  if (orkestraSekmePanel) {
    const hedef = sohbetiAc && Boolean(sohbetSecimi) ? 'sohbet' : 'orkestra';
    orkestraSekmeAc(hedef);
    return;
  }
  const secilen = sohbetiAc && Boolean(sohbetSecimi);
  for (const [ad, aktif] of [['sohbet', secilen], ['cekirdek', !secilen]]) {
    const dugme = $('sekme-' + ad);
    dugme.setAttribute('aria-selected', String(aktif));
    dugme.tabIndex = aktif ? 0 : -1;
  }
  $('sekme-sohbet').title = sohbetSecimi ? 'Sohbete dön' : 'Oturum seç';
  $('sohbet').hidden = !secilen;
  $('cekirdek-panel').hidden = secilen;
  window.dispatchEvent(new Event('orkestra:sekme'));
  if (!secilen) sohbetAra.kapat({ odakla: false });
  alice.hedefDegisti();
  sohbet.gorunur();
  kutu.ayarlariYaz(isAyarlari());
  taslakHedefiniGecir();
}

function sohbetPaneKapat() {
  if (orkestraSekmePanel) {
    if (aktifOrkestraSekme === 'orkestra') return false;
    orkestraSekmeAc('orkestra', { odakla: true });
    return true;
  }
  if (!sohbetAcik()) return false;
  sekmeyiAc(false);
  $('sekme-cekirdek').focus({preventScroll:true});
  return true;
}

function sohbetiGoster() {
  if (matchMedia('(max-width: 1099px)').matches) $('orta-sekmeler').scrollIntoView({ block: 'start' });
}

/** Yenileme ya da yeniden açılıştan sonra son sohbeti seçer; operatör başka sekmedeyse orada bırakır. */
function acikSohbetiGeriYukle() {
  if (sohbetSecimi || (document.activeElement === komutMetin && komutMetin.value)) return;
  let kayit;
  try { kayit = JSON.parse(oku('acik-sohbet')); } catch { /* Bozuk kayıtla sohbet açılmaz. */ }
  if (!kayit) return;
  const sekme = aktifOrkestraSekme;
  const is = durum.isler.find((is) => is.id === kayit.isId && is.tur !== 'serit');
  if (is) isiSec(is);
  else if (typeof kayit.sessionId === 'string' && kayit.sessionId) {
    sohbetiSec({ sessionId: kayit.sessionId, proje: String(kayit.proje || ''), baslik: String(kayit.baslik || '') });
  } else return yaz('acik-sohbet', '');
  if (orkestraSekmePanel && sekme !== 'sohbet') orkestraSekmeAc(sekme);
}

function sohbetiSec(secim) {
  const ayni = secim && sohbetSecimi && (secim.isId
    ? secim.isId === sohbetSecimi.isId : !sohbetSecimi.isId && secim.sessionId === sohbetSecimi.sessionId && secim.proje === sohbetSecimi.proje);
  const secimProje = secim?.proje || '';
  const seritProjeDisi = Boolean(secim?.serit && secimProje && !projeListesi.includes(secimProje));
  if (secim && !seritProjeDisi && secimProje !== projeYolu()) {
    projePaneliniKapat();
    seciliProje = secimProje;
    projeEtiketYaz(projeEtiketleri.get(secimProje) ?? secimProje);
    yaz('proje', secimProje);
    projeYoluGoster();
  }
  if (secim && !secim.serit) yeniIsModu = false;
  if (!ayni) {
    sohbetDurdurOnaySifirla();
    sohbetSecimi = secim;
    if (!demo && !secim?.serit) {
      yaz('acik-sohbet', secim ? JSON.stringify({ isId: secim.isId, sessionId: secim.sessionId, proje: secim.proje, baslik: secim.baslik }) : '');
    }
    ayarBekleyen = new Map();
    sohbet.sec(secim);
  }
  if (secim && !seritProjeDisi) {
    kutu.proje(secimProje);
    oturumlar.proje(secimProje);
  }
  oturumlar.durum(durum?.isler, sohbetSecimi, durum?.bekleyenler);
  sekmeyiAc(Boolean(secim));
}

function projeDegisti(yol, zorla = false) {
  if (sohbetSecimi && (sohbetSecimi.proje || '') !== (yol || '')) sohbetiSec(undefined);
  else taslakHedefiniGecir();
  kutu.ayarlariYaz(isAyarlari());
  alice.hedefDegisti();
  kutu.proje(yol, zorla);
  if (!yol || demo || projeListesi.includes(yol)) oturumlar.proje(yol, zorla);
}

function sohbetDurdurOnaySifirla() {
  if (sohbetDurdurZamanlayici) {
    clearTimeout(sohbetDurdurZamanlayici);
    sohbetDurdurZamanlayici = undefined;
  }
  if (!sohbetDurdurOnay) return false;
  sohbetDurdurOnay = false;
  const dugme = $('sohbet-durdur');
  if (dugme) {
    delete dugme.dataset.onay;
    metin(dugme, 'Bu turu durdur');
    dugme.removeAttribute('aria-label');
  }
  return true;
}

function turuDurdur() {
  const dugme = $('sohbet-durdur');
  const id = sohbetSecimi?.isId;
  if (!sohbetAcik() || dugme.hidden || !id || istekler.has(dugme)) return false;
  if (!sohbetDurdurOnay) {
    sohbetDurdurOnay = true;
    dugme.dataset.onay = 'true';
    metin(dugme, 'Emin misin? (3 sn)');
    dugme.setAttribute('aria-label', 'Bu turu durdurmayı onayla');
    sohbetDurdurZamanlayici = setTimeout(sohbetDurdurOnaySifirla, DURDUR_ONAY_MS);
    return true;
  }
  sohbetDurdurOnaySifirla();
  const seritMi = Boolean(sohbetSecimi?.serit);
  const yol = seritMi ? '/api/serit/' + encodeURIComponent(id) + '/durdur' : '/api/is/' + encodeURIComponent(id) + '/durdur';
  islem(dugme, komutHata, () => istek(yol, {}), (yanit) => {
    const duyuruMetni = seritMi ? 'Şerit durduruldu' : 'Tur durduruldu · Oturum açık';
    metin($('sohbet-duyuru'), duyuruMetni);
    metin($('duyuru'), duyuruMetni);
    siradakileriGeriKoy(id, yanit?.geriDonen);
  });
  return true;
}

$('komut-yeni-is')?.addEventListener('click', () => {
  if (sohbetSecimi && !sohbetSecimi.serit) {
    yeniIsModu = !yeniIsModu;
    taslakHedefiniGecir();
    kutu.ayarlariYaz(isAyarlari());
  }
  komutMetin.focus();
});
komutMetin.addEventListener('input', () => {
  taslagiKaydet();
  if (!komutMetin.value.trim()) hazirAyariSifirla();
});
document.querySelectorAll('.atla-baglanti').forEach((baglantiEl) => {
  baglantiEl.addEventListener('click', (olay) => {
    const hedefId = baglantiEl.getAttribute('href')?.slice(1);
    if (hedefId === 'bekleyen') {
      olay.preventDefault();
      window.dispatchEvent(new Event('orkestra:onay'));
      const ilkKarar = $('bekleyen-liste')?.querySelector('button');
      if (ilkKarar && !$('bekleyen-liste').hidden) ilkKarar.focus();
      else $('bekleyen-baslik')?.focus();
    } else if (hedefId === 'komut-metin') {
      olay.preventDefault();
      komutMetin.focus();
    }
  });
});

if (orkestraSekmePanel) {
  for (const ad of ORKESTRA_SEKMELER) {
    $(ORKESTRA_SEKME_DUGME[ad])?.addEventListener('click', () => orkestraSekmeAc(ad));
  }
  $('orta-sekmeler').addEventListener('keydown', (olay) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(olay.key)) return;
    olay.preventDefault();
    const sira = ORKESTRA_SEKMELER.indexOf(aktifOrkestraSekme);
    const toplam = ORKESTRA_SEKMELER.length;
    const sonraki = olay.key === 'Home' ? 0
      : olay.key === 'End' ? toplam - 1
      : ((sira < 0 ? 0 : sira) + (olay.key === 'ArrowRight' ? 1 : -1) + toplam) % toplam;
    orkestraSekmeAc(ORKESTRA_SEKMELER[sonraki], { odakla: true });
  });
  window.addEventListener('hashchange', () => {
    const hedef = orkestraHashOku();
    if (hedef !== aktifOrkestraSekme) orkestraSekmeAc(hedef, { hashYaz: false });
  });
} else {
  $('sekme-sohbet').addEventListener('click', () => {
    if (sohbetSecimi) sekmeyiAc(true);
    else document.querySelector('[data-pano="sol"]').click();
  });
  $('sekme-cekirdek').addEventListener('click', () => sekmeyiAc(false));
  $('orta-sekmeler').addEventListener('keydown', (olay) => {
    if (!sohbetSecimi || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(olay.key)) return;
    olay.preventDefault();
    const sohbetiAc = olay.key === 'Home' || (olay.key !== 'End' && !sohbetAcik());
    sekmeyiAc(sohbetiAc);
    $(sohbetiAc ? 'sekme-sohbet' : 'sekme-cekirdek').focus();
  });
}
$('sohbet-durdur').addEventListener('click', turuDurdur);

// Son turu geri al: önce neyin geri döneceğini sorar, ikinci basışta yapar. 6 sn içinde basılmazsa vazgeçer.
const GERI_AL_ONAY_MS = 6000;
let geriAlOnay = null;
function geriAlSifirla() {
  const dugme = $('sohbet-geri-al');
  clearTimeout(geriAlOnay?.zaman);
  geriAlOnay = null;
  if (!dugme) return;
  delete dugme.dataset.onay;
  metin(dugme, 'Son turu geri al');
  dugme.removeAttribute('aria-label');
  dugme.title = "Claude'un son turda dosyalarda yaptığı değişiklikleri geri alır";
}
function sonTuruGeriAl() {
  const dugme = $('sohbet-geri-al');
  const id = sohbetSecimi?.isId;
  if (!dugme || dugme.hidden || !id || istekler.has(dugme)) return;
  const uc = '/api/is/' + encodeURIComponent(id) + '/geri-al';
  if (geriAlOnay?.id === id) {
    const { nokta } = geriAlOnay;
    geriAlSifirla();
    islem(dugme, komutHata, () => istek(uc, { nokta }), (sonuc) => {
      const adet = sonuc?.dosyalar?.length || 0;
      const yazi = adet ? adet + ' dosya son turdan önceki hâline döndü' : 'Son turda dosya değişmemişti';
      metin($('sohbet-duyuru'), yazi);
      metin($('duyuru'), yazi);
    });
    return;
  }
  islem(dugme, komutHata, () => istek(uc, { dene: true }), (sonuc) => {
    const dosyalar = sonuc?.dosyalar || [];
    if (!dosyalar.length) {
      metin($('sohbet-duyuru'), 'Son turda Claude dosya değiştirmemiş; geri alınacak bir şey yok');
      return;
    }
    geriAlOnay = { id, nokta: sonuc.nokta, zaman: setTimeout(geriAlSifirla, GERI_AL_ONAY_MS) };
    dugme.dataset.onay = 'true';
    metin(dugme, dosyalar.length + ' dosya geri dönsün mü? Onayla');
    dugme.setAttribute('aria-label', dosyalar.length + ' dosyayı son turdan önceki hâline döndürmeyi onayla');
    dugme.title = dosyalar.slice(0, 12).join('\n') + (dosyalar.length > 12 ? '\n…' : '') + '\n+' + (sonuc.ekleme || 0) + ' / −' + (sonuc.silme || 0) + ' satır';
    metin($('sohbet-duyuru'), 'Geri alınacak: ' + dosyalar.slice(0, 4).join(', ') + (dosyalar.length > 4 ? ' ve ' + (dosyalar.length - 4) + ' dosya daha' : ''));
  });
}
$('sohbet-geri-al')?.addEventListener('click', sonTuruGeriAl);
$('sohbet-geri-al')?.addEventListener('geri-al-sifirla', geriAlSifirla);
const sohbetDigerBtn = $('sohbet-diger');
if (sohbetDigerBtn) {
  const sohbetDigerMenu = acilirMenuKur({ kapsayici: document.querySelector('.uygulama'), id: 'sohbet-diger-menu', etiket: 'Diğer sohbet işlemleri' });
  let geriAlIzleyici = null;
  sohbetDigerMenu.bagla(sohbetDigerBtn, () => {
    geriAlIzleyici?.disconnect();
    geriAlIzleyici = null;
    const ogeler = [];
    const duzenBtn = $('sohbet-duzen-kaydet');
    if (duzenBtn && !duzenBtn.hidden) {
      ogeler.push({ ad: duzenBtn.textContent || 'Bu düzeni kaydet', tikla: () => { duzenBtn.click(); } });
    }
    const geriBtn = $('sohbet-geri-al');
    if (geriBtn && !geriBtn.hidden) {
      ogeler.push({
        ad: geriBtn.textContent || 'Son turu geri al',
        onay: geriBtn.dataset.onay === 'true',
        tikla: (ogeBtn, menuApi) => {
          const onayliydi = geriBtn.dataset.onay === 'true';
          geriBtn.click();
          if (onayliydi) return;
          geriAlIzleyici?.disconnect();
          geriAlIzleyici = new MutationObserver(() => {
            if (!menuApi.acikMi()) { geriAlIzleyici?.disconnect(); geriAlIzleyici = null; return; }
            ogeBtn.textContent = geriBtn.textContent || 'Son turu geri al';
            if (geriBtn.dataset.onay === 'true') ogeBtn.dataset.onay = 'true';
            else delete ogeBtn.dataset.onay;
          });
          geriAlIzleyici.observe(geriBtn, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-onay'] });
          return 'acik-kal';
        },
      });
    }
    return ogeler;
  });
}
$('sohbet-kapat').addEventListener('click', sohbetPaneKapat);
if (orkestraSekmePanel) orkestraSekmeAc(orkestraHashOku(), { hashYaz: false });
if (orkestraSekmePanel) addEventListener('resize', () => { if (aktifOrkestraSekme === 'analiz') orkestraAktifPanoGuncelle(); });
else sekmeyiAc(false);

projeEtiketYaz(projeEtiketleri.get(seciliProje) ?? seciliProje);
projeYoluGoster();
window.addEventListener('pagehide', () => { if (aktifDikte) dikteyiBirak(aktifDikte); });
function projeAramasiniUygula(sorgu) {
  projeAra.value = sorgu;
  projeAramasi = sorgu.trim().toLocaleLowerCase('tr-TR');
  projeSatiriniVurgula(undefined);
  if (projePaneli.hidden) projePaneliniAc();
  projePaneliniYaz();
  projeListeKutusu.scrollTop = 0;
  projeSatiriniVurgula(projeSatirlari()[0]);
}
// Ortak klavye: düğmede ve arama kutusunda aynı tuşlar listeyi gezdirir, seçer, kapatır.
function projeKlavye(olay, aramaKutusunda) {
  if (olay.isComposing) return;
  const acik = !projePaneli.hidden;
  if (olay.key === 'ArrowDown' || olay.key === 'ArrowUp') {
    olay.preventDefault();
    if (!acik) { projePaneliniAc(); return; }
    projeOkTusuylaGez(olay.key === 'ArrowDown' ? 1 : -1);
  } else if ((olay.key === 'Home' || olay.key === 'End') && acik && !aramaKutusunda) {
    olay.preventDefault();
    const satirlar = projeSatirlari();
    projeSatiriniVurgula(olay.key === 'Home' ? satirlar[0] : satirlar.at(-1), true);
  } else if (olay.key === 'Escape' && acik) {
    olay.preventDefault();
    projePaneliniKapat();
    proje.focus();
  } else if (olay.key === 'Tab' && acik && !aramaKutusunda) {
    projePaneliniKapat();
  } else if ((olay.key === 'Enter' && !olay.ctrlKey) || (olay.key === ' ' && !aramaKutusunda)) {
    olay.preventDefault();
    if (!acik) projePaneliniAc();
    else if (etkinProjeSatiri) { projeSec(etkinProjeSatiri.dataset.yol ?? etkinProjeSatiri.title); proje.focus(); }
  } else if (!aramaKutusunda && olay.key === 'Backspace' && acik) {
    // Seçili proje adı silinmez; yalnız arama harfi geri alınır.
    olay.preventDefault();
    projeAramasiniUygula(projeAra.value.slice(0, -1));
  } else if (!aramaKutusunda && olay.key.length === 1 && !olay.ctrlKey && !olay.metaKey && !olay.altKey) {
    // Düğmeye yazılan harf adı değiştirmez, listede arar.
    olay.preventDefault();
    projeAramasiniUygula((acik ? projeAra.value : '') + olay.key);
  }
}
proje.addEventListener('click', () => {
  if (projePaneli.hidden) projePaneliniAc();
  else projePaneliniKapat();
});
proje.addEventListener('keydown', (olay) => projeKlavye(olay, false));
projeAra.addEventListener('keydown', (olay) => projeKlavye(olay, true));
projeAra.addEventListener('input', (olay) => {
  if (olay.isComposing) return;
  projeAramasiniUygula(projeAra.value);
});
proje.addEventListener('blur', ({ relatedTarget }) => {
  if (relatedTarget && !projePaneli.contains(relatedTarget)) projePaneliniKapat();
});
projePaneli.addEventListener('mousedown', (olay) => {
  if (olay.target.closest('.proje-satir, summary')) olay.preventDefault();
});
projePaneli.addEventListener('pointermove', (olay) => {
  if (olay.pointerType !== 'mouse') return;
  const satir = olay.target.closest('.proje-satir');
  if (satir !== etkinProjeSatiri) projeSatiriniVurgula(satir || undefined);
});
projePaneli.addEventListener('click', (olay) => {
  const satir = olay.target.closest('.proje-satir');
  if (satir) { projeSec(satir.dataset.yol ?? satir.title); proje.focus({ preventScroll: true }); }
});
projePaneli.addEventListener('focusout', ({ relatedTarget }) => {
  if (relatedTarget !== proje && !projePaneli.contains(relatedTarget)) projePaneliniKapat();
});
projePaneli.addEventListener('toggle', ({ target }) => {
  if (!target.open && target.contains(etkinProjeSatiri)) projeSatiriniVurgula(undefined);
}, true);
document.addEventListener('click', (olay) => {
  if (!proje.contains(olay.target) && !projePaneli.contains(olay.target)) projePaneliniKapat();
  if (!projeYeniForm.hidden && !projeYeni.contains(olay.target) && !projeYeniForm.contains(olay.target)) projeYeniGoster(false);
});
komut.addEventListener('submit', (olay) => {
  olay.preventDefault();
  komutuGonder();
});
async function komutuGonder({ yeniIs = false } = {}) {
  if (komutuGonder.mesgul || (typeof istekler !== 'undefined' && istekler.has($('komut-gonder')))) return;
  const taslak = komutMetin.value;
  const yol = projeYolu();
  const ekler = kutu.ekler();
  const metin = taslak.trim();
  if (!metin && !ekler.length) {
    komutMetin.focus();
    return;
  }
  if (!yeniIs && aliceyeGider()) {
    // Sesli konuşmanın devamı: yazı ve ekler iş açmadan Nova'nın oturumuna gider.
    kutu.kapat();
    if (ekler.length) {
      alice.dosyalariVer(ekler.map(({ dosya }) => dosya));
      kutu.ekleriSil(ekler);
    }
    if (metin) alice.yaziGonder(metin);
    taslaklar.delete(aktifTaslakAnahtari || hedefAnahtari());
    komutMetin.value = '';
    komutMetin.dispatchEvent(new Event('input'));
    return;
  }
  const hedef = yeniIs ? undefined : mesajHedefi();
  const gonderilenAnahtar = aktifTaslakAnahtari || hedefAnahtari(hedef, yol);
  if (hedef?.isId && hedef.is?.mesajAlir === false) {
    hataGoster(komutHata, 'Bu oturum mesaj kabul etmiyor.');
    return;
  }
  komutuGonder.mesgul = true;
  // Hazır ayardan gelen çalışma modu yalnız bu yeni iş içindir.
  const hazirAyar = hedef ? undefined : komutuGonder.hazirAyar;
  const calismaModu = hazirAyar?.calismaModu;
  try {
    const ayarlar = kutu.ayarlar();
    const degisenModel = taslakModelleri.get(gonderilenAnahtar);
    // Tek yönlendirici (sunucu): bağlantı isteyen iş o bağlantıyı tutan ajana gider, proje gerekmez.
    let yonlendirme;
    if (!hedef && metin && !degisenModel && !demo) {
      try { yonlendirme = await istek('/api/yonlendir', { metin, ...(yol ? { proje: yol } : {}), ...(calismaModu ? { calismaModu } : {}) }); } catch { yonlendirme = undefined; }
      if (yonlendirme?.tur === 'erisim-yok') return hataGoster(komutHata, yonlendirme.mesaj);
    }
    const baglantiIsi = yonlendirme?.tur === 'baglanti';
    seciliProje = yol;
    yaz('proje', yol);
    kutu.kapat();
    const akilliSecim = !baglantiIsi && !hedef && !degisenModel && !ekler.length && (calismaModu || dagit.value) !== 'manuel' && yonlendirme;
    if (akilliSecim) {
      if (yonlendirme.tur !== 'genel') return hataGoster(komutHata, yonlendirme.mesaj || 'Uygun model yok. Limitleri veya elle seçimi kontrol et.');
      if (yonlendirme.model !== ayarlar.model) {
        const model = modelKatalogKaydi(yonlendirme.model) || { id: yonlendirme.model, ad: yonlendirme.model, ajan: yonlendirme.ajan };
        const karar = await modelSor({ model, neden: yonlendirme.neden, karar: yonlendirme.karar },modelKatalogKaydi(ayarlar.model)?.ad || 'Seçili model');
        if (!['gonder','mevcut'].includes(karar) || komutMetin.value !== taslak || projeYolu() !== yol) return;
        if (karar === 'gonder') ayarlar.model = yonlendirme.model;
      }
    }
    const modelAlani = degisenModel ? { model: degisenModel } : {};
    // Ekranda açık sohbet yoksa mesaj hiçbir zaman eski bir işe eklenmez.
    const yeniIsAlani = hedef ? {} : { yeniIs: true };
    let onizlemeler;
    return await islem($('komut-gonder'), komutHata, async () => {
      const gorseller = ekler.length ? await kutu.gorseller(ekler) : undefined;
      if (gorseller?.length) {
        onizlemeler = gorseller.map((g, i) => ({
          ad: ekler[i]?.dosya?.name || 'görsel-' + (i + 1),
          src: `data:${g.tip};base64,${g.veri}`,
        }));
      }
      const ekBaglamlar = kutu.baglamlar?.() || [];
      const baglamYollari = [];
      const mesajBaglamlari = [];
      let ilkPaket;
      for (const oge of ekBaglamlar) {
        if (oge.tur === 'paket') {
          if (Array.isArray(oge.girdiler) && oge.girdiler.length) mesajBaglamlari.push(...oge.girdiler);
          else if (oge.ad) mesajBaglamlari.push('Paket: ' + oge.ad);
          if (!ilkPaket) ilkPaket = oge.ad;
          else if (Array.isArray(oge.girdiler)) baglamYollari.push(...oge.girdiler);
        } else if (oge.yol) {
          baglamYollari.push(oge.yol);
          mesajBaglamlari.push(oge.yol);
        }
      }
      const mesajMetin = hedef?.isId && mesajBaglamlari.length
        ? [metin, 'Bağlam:\n' + [...new Set(mesajBaglamlari)].map((g) => '- ' + g).join('\n')].filter(Boolean).join('\n\n')
        : metin;
      const baglamAlani = {
        ...(baglamYollari.length ? { baglam: baglamYollari.slice(0, 20) } : {}),
        ...(ilkPaket ? { baglamPaketi: ilkPaket } : {}),
      };
      try {
        if (hedef?.isId) return await istek('/api/is/' + encodeURIComponent(hedef.isId) + '/mesaj', { metin: mesajMetin, gorseller, ...modelAlani });
        return await istek('/api/komut', { proje: yol || '', metin, ...ayarlar, gorseller, kaynak: 'panel', devam: hedef?.sessionId, ...yeniIsAlani, ...baglamAlani });
      } catch (sorun) {
        throw new Error(hataMesaji(sorun, hedef?.sessionId ? 'Oturum henüz sürdürülemiyor.' : 'Komut gönderilemedi.'));
      }
    }, function gonderildi({ id, onayId }) {
      const sesliGecis = sesliYeniIs;
      sesliYeniIs = false;
      if (onayId) {
        if (sesliGecis) kutuHedefiniYaz();
        (komutuGonder.onayBekleyen ??= new Map()).set(onayId, gonderildi);
        aliceOnayKartinaGit(onayId);
        return;
      }
      const hedefId = hedef?.isId || id;
      if (onizlemeler?.length && hedefId) sohbet.gorselKaydet(hedefId, metin, onizlemeler);
      if (taslaklar.get(gonderilenAnahtar)?.metin === taslak) taslaklar.delete(gonderilenAnahtar);
      taslakModeliniTemizle(gonderilenAnahtar, degisenModel);
      if (aktifTaslakAnahtari === gonderilenAnahtar && komutMetin.value === taslak) komutMetin.value = '';
      if (ekler.length) kutu.ekleriSil(ekler);
      if (aktifTaslakAnahtari === gonderilenAnahtar && kutu.baglamlar?.().length) kutu.baglamlariTemizle?.();
      kutu.taslakAyarSec?.('efor', '');
      if (hazirAyar && komutuGonder.hazirAyar === hazirAyar) {
        komutuGonder.hazirAyar = undefined;
        if (hazirAyar.oncekiMod && kutu.ayarlar().mod === hazirAyar.mod) kutu.taslakAyarSec('mod', hazirAyar.oncekiMod);
      }
      if (sesliGecis) kutuHedefiniYaz();
      if (hedef?.isId || !id) return;
      yeniIsModu = false;
      const is = durum?.isler.find((is) => is.id === id);
      if (is) isiSec(is);
      else sohbetiSec({ isId: id, sessionId: hedef?.sessionId, proje: yol, baslik: metin.split('\n')[0] || 'Görsel' });
      if (yol) oturumlar.proje(yol, true);
      sohbetiGoster();
    }, true);
  } finally {
    komutuGonder.mesgul = false;
  }
}
document.addEventListener('keydown', (olay) => {
  if (olay.defaultPrevented || olay.isComposing) return;
  if (olay.key === 'Escape' && !olay.repeat && solAyrinti.kapat()) {
    olay.preventDefault();
    return;
  }
  if (olay.key === 'Escape' && !olay.repeat && alice.kapat()) {
    olay.preventDefault();
    return;
  }
  if (olay.key === 'Escape' && dikteDurdur()) {
    olay.preventDefault();
    return;
  }
  if (rapor.open || $('arama-pencere')?.open) return;
  if (olay.key === 'Escape' && !olay.repeat) {
    if (sohbetAra.acikMi() && sohbetAra.kapat({ odakla: true })) {
      olay.preventDefault();
      return;
    }
    if (uyariListesiniKapat() || kutu.kapat() || sohbetDurdurOnaySifirla()) {
      olay.preventDefault();
      return;
    }
    if (!projePaneli.hidden) {
      projePaneliniKapat();
      olay.preventDefault();
      return;
    }
    if (!projeYeniForm.hidden) {
      projeYeniGoster(false);
      olay.preventDefault();
      return;
    }
    if (sohbetPaneKapat()) olay.preventDefault();
    return;
  }
  const hedef = olay.target;
  if (!(hedef instanceof Element)) return;
  if (olay.key.toLowerCase() === 'k' && !olay.ctrlKey && !olay.altKey && !olay.metaKey &&
      !hedef.matches('input, textarea, select, [role="textbox"]') && !hedef.isContentEditable) {
    olay.preventDefault();
    if (!olay.repeat) oturumlar.kapalilariDegistir();
    return;
  }
  const form = hedef.closest('.mesaj, #komut');
  if (olay.ctrlKey && olay.key === 'Enter' && form) {
    olay.preventDefault();
    if (!olay.repeat) form.requestSubmit();
  } else if (dikteVar && olay.ctrlKey && olay.key.toLowerCase() === 'm' && !olay.shiftKey && !olay.altKey && !olay.metaKey) {
    olay.preventDefault();
    if (!olay.repeat) (form || komut).querySelector('.mikrofon').click();
  } else if (olay.key === '/' && !olay.ctrlKey && !olay.altKey && !olay.metaKey &&
      !hedef.matches('input, textarea, select') && !hedef.isContentEditable) {
    olay.preventDefault();
    komutMetin.focus();
    komutMetin.setRangeText('/', komutMetin.selectionStart, komutMetin.selectionEnd, 'end');
    komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
  }
});
for (const dugme of filtreler) {
  dugme.addEventListener('click', () => {
    filtre = dugme.dataset.filtre;
    tumTeslimler = false;
    yaz('filtre', filtre);
    filtreyiUygula();
  });
}
$('teslim-tumu').addEventListener('click', () => {
  tumTeslimler = !tumTeslimler;
  filtreyiUygula();
});
$('teslim-filtre-temizle')?.addEventListener('click', () => {
  filtre = 'hepsi';
  tumTeslimler = false;
  yaz('filtre', filtre);
  filtreyiUygula();
});
function sayaclariYaz(sayac) {
  const kutu = $('sayaclar');
  const anahtar = JSON.stringify(sayac);
  if (kutu.dataset.anahtar !== anahtar) {
    kutu.dataset.anahtar = anahtar;
    kutu.replaceChildren(...Object.keys(ajanlar).map((ajan) => {
      const el = dugum('span', '', ajanlar[ajan] + ' ');
      el.dataset.ajan = ajan;
      el.append(dugum('b', '', String(sayac[ajan] ?? 0)));
      return el;
    }), dugum('span', '', 'çalışıyor'));
  }
  gorunur(kutu, true);
}

function cekirdekAltYazi(is) {
  if (kararBekliyorMu(is)) return 'Karar bekliyor · ' + gecen(is.basladi);
  return [modelAdi(is.model, is.ajan), gecen(is.basladi)].filter(Boolean).join(' · ');
}

function adimiYaz() {
  const bekleyen = birlesikBekleyenler();
  rehber = sonrakiAdim(durum,bekleyen);
  const {karar,cakismalar,takilanlar} = rehber;
  const kart = $('adim');
  $('isler-ac').toggleAttribute('data-ortak',cakismalar.length > 0);
  const yas = Math.max(0,Math.floor((Date.now()-sonVeri)/60000));
  const imza = JSON.stringify([bagliMi,yas,karar,bekleyen.length,cakismalar,takilanlar.map(i=>[i.id,i.sonHareket])]);
  if (adimImza === imza) return;
  adimImza = imza;
  kart.hidden = false;
  const baslik = dugum('h2','','Bir sonraki adım');
  kart.replaceChildren(baslik,dugum('small','', (demo?'Demo · ':bagliMi?'':'Bağlantı kesildi · ') +
    (yas ? 'Son veri '+yas+' dk önce' : 'Son veri az önce')));
  function ekle(yazi,eylem) {
    const b = dugum('button','',yazi);
    b.type='button';
    b.addEventListener('click',eylem);
    kart.append(b);
  }
  if (karar) ekle(bekleyen.length+' karar · '+karar.baslik,()=>{
    const satir = [...$('bekleyen-liste').children].find(s=>s.bekleyen.id===karar.id);
    if (!['alice','harici'].includes(karar.tur)) window.dispatchEvent(new Event('orkestra:incele'));
    satir?.firstElementChild.focus();
    satir?.firstElementChild.click();
  });
  for (const c of cakismalar.slice(0,4)) {
    kart.append(dugum('p','','Ortak dosya · '+c.dosya));
    for (const id of c.isler) {
      const is = durum.isler.find(i=>i.id===id);
      ekle(isAjanlari[is.ajan]+' · '+is.gorev,()=>{
        window.dispatchEvent(new Event('orkestra:incele'));
        bekleyeniAc(id);
      });
    }
  }
  if (cakismalar.length>4) kart.append(dugum('small','', '+'+(cakismalar.length-4)+' ortak dosya daha'));
  const sessiz = takilanlar.find((is) => Boolean(sessizIsDurumu(is, sureAni, { sonOlayMs: sonCanliOlay.get(is.id) })));
  const sessizBilgi = sessiz && sessizIsDurumu(sessiz, sureAni, { sonOlayMs: sonCanliOlay.get(sessiz.id) });
  if (sessiz && sessizBilgi) ekle(sessizBilgi.metin + ' · ' + sessiz.gorev, () => {
    window.dispatchEvent(new Event('orkestra:incele'));
    bekleyeniAc(sessiz.id);
  });
  if (!karar && !cakismalar.length && !sessiz) kart.append(dugum('p','','Bekleyen işlem yok.'));
}

function cekirdekIsleriniYaz() {
  const acik = new Map();
  for (const is of durum.isler) {
    const profilDurum = yorungeDurumu(is, { kararBekliyor: kararBekliyorMu(is), sessiz: sessizOturum(is) });
    if (!profilDurum) continue;
    const key = is.sessionId || (is.tur === 'oturum' ? is.id.replace(/^oturum:/, '') : is.id);
    if (acik.has(key)) continue;
    acik.set(key, {
      ...is,
      // Kullanıcı, ajana giden iç talimatı değil işin kısa adını görsün.
      gorev: sadeBaslik(is.gorev) || 'Oturum',
      ajan: is.ajan,
      cakisma: rehber.cakismalar.some(c=>c.isler.includes(is.id)),
      profilDurum,
    });
  }
  cekirdek.guncelle([...acik.values()]);
}

const cekirdek = cekirdekKur({
  kutu: $('cekirdek'),
  tuval: $('cekirdek-tuval'),
  katman: $('cekirdek-etiketler'),
  altYazi: cekirdekAltYazi,
  sec: (id) => { cekirdek.secili(id); bekleyeniAc(id); },
});

function saatYaz() {
  zaman($('saat'), new Date(sureAni).toISOString());
  metin($('tarih'), tarihBicimi.format(sureAni));
}

filtreyiUygula();
limitleriGuncelle();
saatYaz();
setInterval(() => {
  if (document.hidden) return;
  window.dispatchEvent(new Event('orkestra:render-once'));
  sureAni = Date.now();
  saatYaz();
  for (const satir of satirlar.values()) {
    if (gorunurAktif(satir.veri)) satirZamani(satir);
  }
  sohbet.sessizGuncelle(sureAni);
  if (durum) {
    adimiYaz();
    if (!demo) unutulanOnay.kontrol(birlesikBekleyenler(), sureAni);
    bekleyenleriYaz();
    uyariSeridiniYaz();
    let gizlenen = false;
    for (const satir of satirlar.values()) {
      if (satir.el.dataset.teslim === 'false' && !gorunurAktif(satir.veri)) { gizlenen = true; break; }
    }
    if (gizlenen) durumYamala(durum);
    else {
      balonlar.guncelle(durum.isler, birlesikBekleyenler());
      cekirdekIsleriniYaz();
      ajanlariYaz(durum, gorunurAktif, modelAdi);
      orkestraAktifPanoGuncelle();
    }
  }
  if (sureAni - limitAni >= 59900) {
    limitAni = sureAni;
    oturumlar.zaman(sureAni);
    limitleriGuncelle();
    ozetleriGuncelle();
    filtreyiUygula();
  }
  window.dispatchEvent(new Event('orkestra:render-sonra'));
}, 15000);

// Sunucu eski bir sürümle yeni token üretmişse açık sayfa 403 alır; sayfayı yenilemek tek çare.
async function tokenDegistiyseYenile() {
  try {
    const yanit = await fetch('/', { cache: 'no-store' });
    if (!yanit.ok) return;
    const yeni = (await yanit.text()).match(/name="orkestra-token" content="([^"]+)"/)?.[1];
    if (yeni && yeni !== token) location.reload();
  } catch { /* sunucu henüz ayakta değil */ }
}

const merkezPanel = merkezKur({istek, demo, projeYolu, durumAl:()=>durum,
  sec: id=>{ window.dispatchEvent(new Event('orkestra:incele')); bekleyeniAc(id); }});
hafizaKur({istek, demo});
const kaynaklarPencere = kaynaklarKur({
  istek, token, demo, klasor,
  projelerOku: () => projeKartlari,
  seciliProjeOku: () => projeYolu(),
  iseEkle: (oge) => kutu.baglamEkle(oge),
});
const hazirAyarPencere = hazirAyarKur({
  istek, klasor,
  modellerOku: () => kutu.modeller(),
  projelerOku: () => projeKartlari,
  calismaModuOku: () => dagit?.value || 'otomatik',
  kaynakVerileriOku: () => kaynaklarPencere.verileriOku(),
  kutuyaKoy: (onizleme) => {
    const { ayar, kaynaklar = [], paketler = [], proje } = onizleme;
    if (proje?.secimi === 'sabit' && proje.yol && proje.durum === 'hazir') {
      projeSec(proje.yol);
    }
    // Hazır ayar yeni iş içindir; açık sohbetin ayarına ve genel çalışma moduna dokunmaz.
    yeniIsModu = true;
    taslakHedefiniGecir();
    kutu.ayarlariYaz(isAyarlari());
    const oncekiMod = komutuGonder.hazirAyar?.oncekiMod ?? kutu.ayarlar().mod;
    const izin = ayar.izinModu === 'plan' || ayar.izinModu === 'acceptEdits' ? ayar.izinModu : oncekiMod;
    if (izin) kutu.taslakAyarSec('mod', izin);
    komutuGonder.hazirAyar = { calismaModu: ayar.calismaModu, mod: izin, oncekiMod };
    if (ayar.model && ayar.model !== 'en-uygun' && kutu.modeller().some((m) => m.id === ayar.model)) {
      taslakModelleri.set(hedefAnahtari(), ayar.model);
    } else if (ayar.model === 'en-uygun') {
      taslakModelleri.delete(hedefAnahtari());
      kutu.taslakAyarSec('model', '');
    }
    kutu.ayarlariYaz(isAyarlari());
    kutu.taslakAyarSec('efor', ayar.efor || '');
    for (const k of kaynaklar) {
      if (k.yol && k.durum !== 'yok' && k.durum !== 'kayip') kutu.baglamEkle({ tur: 'kaynak', id: k.id, ad: k.ad, yol: k.yol });
    }
    for (const p of paketler) {
      if (p.durum !== 'yok') kutu.baglamEkle({ tur: 'paket', ad: p.ad, ...(Array.isArray(p.girdiler) ? { girdiler: p.girdiler } : {}) });
    }
    if (ayar.yonerge) {
      komutMetin.value = [komutMetin.value.trimEnd(), ayar.yonerge].filter(Boolean).join('\n\n');
      komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
    }
    taslagiKaydet();
    if (typeof aktifOrkestraSekme === 'string' && aktifOrkestraSekme !== 'orkestra' && aktifOrkestraSekme !== 'sohbet') {
      orkestraSekmeAc?.('orkestra');
    }
    metin($('duyuru'), `“${ayar.ad}” yeni iş olarak komut kutusuna kondu. İnceleyip gönderebilirsin.`);
    komutMetin.focus({ preventScroll: true });
  },
});
const ekleDugmesi = $('gorsel-ekle');
const ekleMenu = acilirMenuKur({ kapsayici: document.querySelector('.uygulama'), id: 'komut-ekle-menu', etiket: 'Ekle' });
ekleMenu.bagla(ekleDugmesi, () => [
  {
    ad: komut.dataset.alice === 'true' ? 'Dosya ekle' : 'Görsel ekle',
    tikla: () => { $('gorsel-dosya').click(); return 'odak-dondur'; },
  },
  { ad: 'Kaynaklar', tikla: () => kaynaklarPencere.ac(ekleDugmesi, { projeFiltre: Boolean(projeYolu()) }) },
  { ad: 'Hazır ayarlar', tikla: () => hazirAyarPencere.ac(ekleDugmesi) },
]);
$('sohbet-duzen-kaydet')?.addEventListener('click', (olay) => {
  if (sohbetSecimi?.is) hazirAyarPencere.istenAc(sohbetSecimi.is, olay.currentTarget);
});
aramaKaynagiEkle('Kaynaklar', async () => {
  const { kaynaklar: kListe = [], paketler: pSozluk = {} } = await kaynaklarPencere.aramaVerisiOku();
  const tetik = () => $('arama-ac');
  const ogeler = [
    {
      id: 'ekran-kaynaklar',
      anahtar: 'ekran:kaynaklar',
      baslik: 'Kaynaklar',
      alt: 'Projeye bağlı dosyalar, bağlantılar ve bağlam paketleri',
      grup: 'Ekranlar',
      anahtarlar: ['asset', 'logo', 'belge', 'paket', 'kutuphane'],
      hedef: { tur: 'ekran', id: 'kaynaklar' },
      ac: () => kaynaklarPencere.ac(tetik(), { projeFiltre: false, suzgec: 'tumu', arama: '' }),
    },
  ];
  for (const k of kListe) {
    if (!k?.id || !k?.ad) continue;
    ogeler.push({
      id: k.id,
      anahtar: 'kaynak:' + k.id,
      baslik: k.ad,
      alt: [k.proje ? klasor(k.proje) : 'Genel', k.yol].filter(Boolean).join(' · '),
      grup: 'Kaynaklar',
      etiket: k.durumMetni || 'Kaynak',
      durum: k.durum === 'yok' ? 'hata' : k.durum === 'degisti' ? 'bekliyor' : '',
      anahtarlar: [k.tur, k.not, k.yol, k.proje].filter(Boolean),
      ac: () => kaynaklarPencere.ac(tetik(), { projeFiltre: false, suzgec: 'tumu', arama: k.ad }),
    });
  }
  for (const [ad, girdiler] of Object.entries(pSozluk)) {
    const liste = Array.isArray(girdiler) ? girdiler : [];
    ogeler.push({
      id: 'paket:' + ad,
      anahtar: 'paket:' + ad,
      baslik: ad,
      alt: `${liste.length} öğe · Bağlam paketi`,
      grup: 'Kaynaklar',
      etiket: 'Paket',
      anahtarlar: ['paket', 'baglam', ...liste],
      ac: () => kaynaklarPencere.ac(tetik(), { projeFiltre: false, suzgec: 'paketler', arama: ad }),
    });
  }
  return ogeler;
});
aramaKaynagiEkle('Hazır ayarlar', async () => {
  const liste = await hazirAyarPencere.aramaVerisiOku();
  const tetik = () => $('arama-ac');
  const ogeler = [
    {
      id: 'ekran-hazir-ayarlar',
      anahtar: 'ekran:hazir-ayarlar',
      baslik: 'Hazır ayarlar',
      alt: 'Kayıtlı model, efor, çalışma modu ve kaynak düzenleri',
      grup: 'Ekranlar',
      anahtarlar: ['preset', 'sablon', 'duzen'],
      hedef: { tur: 'ekran', id: 'hazir-ayarlar' },
      ac: () => hazirAyarPencere.ac(tetik()),
    },
  ];
  for (const a of liste) {
    if (!a?.id || !a?.ad) continue;
    ogeler.push({
      id: a.id,
      anahtar: 'hazir-ayar:' + a.id,
      baslik: a.ad,
      alt: a.aciklama || a.yonerge || 'Hazır ayar (önizleme ile açılır)',
      grup: 'Hazır ayarlar',
      etiket: a.ornek ? 'Örnek' : 'Ayar',
      anahtarlar: ['preset', a.model, a.calismaModu, a.proje].filter(Boolean),
      ac: () => hazirAyarPencere.onizleIdAc(a.id, tetik()),
    });
  }
  return ogeler;
});
const hizliArama = aramaKur({
  pencere: $('arama-pencere'),
  tetikDugme: $('arama-ac'),
  istek,
  durumAl: () => durum,
  projeYolu,
  klasor,
  modelAdi,
  sadeBaslik,
  oturumAc(secim) {
    solAyrinti.kapat(false);
    sohbetiSec(secim);
    sohbetiGoster();
    $('sohbet-kaydir').focus({ preventScroll: true });
  },
  isAc(is) {
    solAyrinti.kapat(false);
    bekleyeniAc(is.id);
  },
  projeAc(yol) {
    projeSec(yol);
  },
  ekranAc(id) {
    if (ORKESTRA_SEKMELER.includes(id)) { orkestraSekmeAc(id); return; }
    if (id === 'isler') { window.dispatchEvent(new Event('orkestra:onay')); return; }
    if (id === 'ayarlar') {
      const dugme = document.querySelector('.ust [data-pano="ayarlar"]');
      if (dugme && dugme.getAttribute('aria-expanded') !== 'true') dugme.click();
      return;
    }
    if (id === 'kaynaklar') { kaynaklarPencere.ac($('arama-ac'), { projeFiltre: false }); return; }
    if (id === 'hazir-ayarlar') { hazirAyarPencere.ac($('arama-ac')); return; }
    const harita = {
      oturumlar: 'sol-oturum-ac', limitler: 'sol-limit-ac', merkez: 'merkez-ac',
      hafiza: 'hafiza-ac', kurulum: 'kurulum-ac', asistan: 'asistan-ac',
      telefon: 'telefon-ac', skydive: 'skydive-ac', deneme: 'deneme-ac',
    };
    const hedefId = harita[id];
    if (hedefId) $(hedefId)?.click();
  },
  komutKoy(ad) {
    if (orkestraSekmePanel && !orkestraSekmePanel.hidden) orkestraSekmeAc('orkestra');
    const temiz = komutMetin.value.trimStart();
    const yeni = temiz && !temiz.startsWith('/') ? '/' + ad + ' ' + temiz : '/' + ad + ' ';
    komutMetin.value = yeni;
    komutMetin.focus();
    komutMetin.setSelectionRange?.(yeni.length, yeni.length);
    komutMetin.dispatchEvent(new Event('input', { bubbles: true }));
  },
});
function sunucuyaBaglan() {
  const beklemeler = [1000, 2000, 5000, 10000];
  let deneme = 0;
  let wsDurumuGeldi = false;
  let baglandi = false;
  const url = new URL('/ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('t', token);
  function baglan() {
    let ws;
    function yenidenDene() {
      baglanti(false);
      if (deneme >= 2) tokenDegistiyseYenile();
      setTimeout(baglan, beklemeler[Math.min(deneme++, beklemeler.length - 1)]);
    }
    try {
      ws = new WebSocket(url);
    } catch {
      yenidenDene();
      return;
    }
    ws.addEventListener('open', () => {
      deneme = 0;
      baglanti(true);
      if (baglandi) {
        projeDegisti(projeYolu(), true);
        sohbet.yenile();
      }
      baglandi = true;
    });
    ws.addEventListener('message', ({ data }) => {
      let mesaj;
      try { mesaj = JSON.parse(data); } catch { return; }
      if (mesaj?.tip === 'durum' && mesaj.durum) {
        wsDurumuGeldi = true;
        durumYamala(mesaj.durum);
      } else if ((mesaj?.tip === 'akis' && mesaj.etkinlik) || (mesaj?.tip === 'akis-parca' && mesaj.olayId)) {
        yayinAl(mesaj);
      }
    });
    ws.addEventListener('error', () => ws.close());
    ws.addEventListener('close', yenidenDene);
  }
  istek('/api/durum').then((ilk) => {
    if (!wsDurumuGeldi) durumYamala(ilk);
  }, () => { /* Bağlantı durumunu WebSocket gösterir. */ });
  baglan();
}

if (!demo && window.orkestraUyandirma?.tepsiyeAl) {
  const tepsi = $('pencere-tepsi');
  tepsi.hidden = false;
  tepsi.setAttribute('aria-label', 'Sistem tepsisine al');
  tepsi.title = 'Sistem tepsisine al';
  tepsi.addEventListener('click', async (olay) => {
    if (!olay.isTrusted || tepsi.disabled) return;
    tepsi.disabled = true;
    let alindi = false;
    try {
      alindi = Boolean(await window.orkestraUyandirma.tepsiyeAl());
    } catch { /* Desteklenmeyen veya kullanılamayan tepsi. */ }
    finally { tepsi.disabled = false; }
    if (!alindi) hataGoster(komutHata, 'Sistem tepsisi açılamadı; pencere açık kaldı.');
  });
}

if (/Electron\//.test(navigator.userAgent)) {
  const cikis = $('panel-kapat');
  cikis.hidden = false;
  cikis.addEventListener('click', () => window.close());
}

if (demo) {
  const { ornekDurum, demoAkis, demoEylem } = await import('./demo.js');
  const ornek = ornekDurum({ isEforlari: false });
  demoIstek = (yol, govde, method) => demoEylem(ornek, yayinAl, yol, govde, method);
  demoHazir();
  baglanti(true);
  demoAkis(yayinAl, ornek);
  alice.demoKancasiniKur();
} else {
  sunucuyaBaglan();
}
projeDegisti(projeYolu());

function yayinAl(mesaj) {
  if (mesaj.tip === 'durum') durumYamala(mesaj.durum);
  else {
    if (mesaj.isId) {
      sonCanliOlay.set(mesaj.isId, Date.now());
      if (sonCanliOlay.size > 80) sonCanliOlay.delete(sonCanliOlay.keys().next().value);
      const satir = satirlar.get(mesaj.isId);
      if (satir && gorunurAktif(satir.veri)) {
        const oncekiSessiz = !satir.sessiz?.hidden;
        sureAni = Date.now();
        satirZamani(satir);
        if (oncekiSessiz && satir.sessiz?.hidden) adimiYaz();
      }
    }
    sohbet.mesaj(mesaj);
    if (mesaj.tip === 'akis' && !mesaj.etkinlik.operatorIslenmedi) alice.akisAl(mesaj.isId, mesaj.etkinlik,
      durum?.isler.find((is) => is.id === mesaj.isId));
  }
}
