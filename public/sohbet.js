import { hamCiktiMi, hamCiktiOzeti } from './hamcikti.js';
import { seritBaslikTemizle, seritSadeYaz } from './serit-sade.js';
import { aracAdi, modelKunyesi, simdiNe, turlaraBol, turOzeti } from './sohbet-tur.js';
import { devirAyrintisi, iletimAyrintisi } from './iletim.js';
import { cevaplanmisKararOzeti, sessizIsDurumu } from './kurtarma.js';
import { baglamKartiKur } from './baglam-karti.js';

const OLAY_GRUBU = 48;
const GORSEL_TIPLERI = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const usd = new Intl.NumberFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const sayi = new Intl.NumberFormat(globalThis.novaDil?.yerel ?? 'tr-TR');

function el(etiket, sinif, metin) {
  const oge = document.createElement(etiket);
  if (sinif) oge.className = sinif;
  if (metin) oge.textContent = metin;
  return oge;
}

function kodKopyalaEkle(kok) {
  if (!kok?.querySelectorAll) return;
  for (const pre of kok.querySelectorAll('pre')) {
    if (pre.closest?.('.sohbet-kod') || pre.classList?.contains('sohbet-fark') || pre.classList?.contains('sohbet-ham')) continue;
    const kap = el('div', 'sohbet-kod');
    const dugme = el('button', 'sohbet-kod-kopyala', 'Kopyala');
    dugme.type = 'button';
    dugme.setAttribute('aria-label', 'Kodu kopyala');
    dugme.addEventListener('click', async () => {
      const yazi = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      try {
        await navigator.clipboard.writeText(yazi.replace(/\n$/, ''));
        dugme.textContent = 'Kopyalandı';
      } catch {
        dugme.textContent = 'Kopyalanamadı';
      }
      setTimeout(() => { dugme.textContent = 'Kopyala'; }, 1600);
    });
    pre.before(kap);
    kap.append(pre, dugme);
  }
}

function bosSimgeOlustur(durum) {
  if (typeof document === 'undefined' || typeof document.createElementNS !== 'function') return null;
  const ns = 'http://www.w3.org/2000/svg';
  const kap = el('span', 'sohbet-bos-simge');
  kap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const yol = document.createElementNS(ns, 'path');
  if (durum === 'hata') {
    yol.setAttribute('d', 'M12 8v5m0 3.5h.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z');
  } else {
    yol.setAttribute('d', 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z');
  }
  svg.append(yol);
  kap.append(svg);
  return kap;
}

// Sade görünüm: operatör yalnız kendi sözünü ve ajanın sade cevabını görür. Sunucunun
// durum satırları, araç kartları, düşünce ve tur süresi "Ayrıntılar" açılınca görünür.
const IC_METIN = [
  /^Model değişti: /u,
  /^\S.{0,60} ile çalışıyor \([^)]{1,80}\)\.?$/u,
  /^Claude yeniden limitte\./u,
  /yedek devir/iu,
];
export function icOlayMi(olay) {
  if (!olay || olay.plan || olay.izin || olay.devir) return false;
  if (olay.tur === 'arac' && olay.arac?.ad === 'AskUserQuestion' && olay.arac.durum !== 'calisiyor') return false;
  if (olay.ic === true) return true;
  if (['arac', 'dusunce', 'sonuc'].includes(olay.tur)) return true;
  return olay.tur === 'metin' && IC_METIN.some((desen) => desen.test((olay.metin || '').trim()));
}

// Dosya bağlantıları ve tam yollar sade metinde yalnız dosya adı olarak kalır.
export function yollariSadelestir(metin) {
  return String(metin || '')
    .replace(/\[([^\]]+)\]\((?:file:|[A-Za-z]:[\\/]|\/)[^)]*\)/gu, '$1')
    .replace(/(?:file:\/\/\/?)?(?:[A-Za-z]:[\\/]|\/(?:home|Users|mnt|tmp|var|srv|opt)\/)[^\s)"'`]*[\\/]([^\s\\/)"'`#]+)(?:#L\d+(?:-\d+)?)?/gu, '$1')
    .replace(/[ \t]{2,}/g, ' ');
}

// Ajan raporu (DURUM / YAPILAN / DEĞİŞEN DOSYALAR / KONTROLLER / SORULAR / DERS…) ham hâliyle
// gösterilmez: özet ve açık soru görünür, tam rapor kapalı "Ayrıntılı rapor"da kalır.
const RAPOR_ETIKETLERI = ['SORULAR / AÇIK SORULAR', 'ÇALIŞTIRDIĞIN KONTROLLER ve SONUÇLARI', 'ÇALIŞTIRDIĞIN KONTROLLER',
  'DEĞİŞEN DOSYALAR', 'AÇIK SORULAR', 'SIRADAKİ İŞ', 'KONTROLLER', 'TESTLER', 'SORULAR', 'YAPILAN', 'SONUÇ', 'CEVAP', 'YANIT',
  'DURUM', 'ÖZET', 'DERS', 'NOTLAR', 'RİSKLER', 'SIRADAKİ', 'ONAY GEREKİYOR'];
function raporBasligi(satir) {
  const yalin = satir.replace(/^[ \t#*>-]*/u, '').replace(/^\*\*|\*\*(?=[\s:])/gu, '');
  for (const ad of RAPOR_ETIKETLERI) {
    const kalan = yalin.slice(ad.length);
    // Başlık biçimi ("Özet:") işaretliyse doğal büyük/küçük harf kullanımını da kabul et.
    if ((yalin.startsWith(ad) && /^(?:$|[\s:：])/u.test(kalan)) ||
        (yalin.slice(0, ad.length).toLocaleUpperCase('tr-TR') === ad.toLocaleUpperCase('tr-TR') && /^\s*[:：]/u.test(kalan)))
      return { ad, kalan: kalan.replace(/^[\s:：]+/u, '').trim() };
  }
  // Bilinmeyen ama tamamı büyük harf bir satır da bölüm başlığıdır.
  const tum = yalin.replace(/[:：]\s*$/u, '').trim();
  if (tum.length >= 4 && /^[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ /&-]+$/u.test(tum)) return { ad: tum, kalan: '' };
}
export function raporOzeti(metin) {
  const bolumler = [], giris = [];
  let kod = false;
  for (const satir of String(metin || '').split('\n')) {
    const sinir = /^\s*```/u.test(satir);
    const baslik = !kod && !sinir && raporBasligi(satir);
    if (sinir) kod = !kod;
    if (baslik) bolumler.push({ ad: baslik.ad, satirlar: [baslik.kalan].filter(Boolean) });
    else if (bolumler.length) bolumler.at(-1).satirlar.push(satir.trim());
    else if (satir.trim()) giris.push(satir.trim());
  }
  const bilinen = new Set(bolumler.filter(b=>RAPOR_ETIKETLERI.includes(b.ad)).map(b=>b.ad));
  if (bilinen.size < 3 || (giris.length && !(bilinen.has('DURUM') && [...bilinen].some(ad=>/^(ÖZET|SONUÇ|YAPILAN|YANIT|CEVAP)$/u.test(ad))))) return;
  const bul = (...adlar) => bolumler.find((b) => adlar.some((a) => b.ad.startsWith(a)));
  const icerik = (b) => b?.satirlar.filter(Boolean).join('\n').trim() || '';
  const yok = (m) => !m || /^(yok|hayır|none|-)\b/iu.test(m);
  const ozet = icerik(bul('ÖZET', 'SONUÇ', 'YAPILAN', 'CEVAP', 'YANIT')) || icerik(bolumler.find((b) => !b.ad.startsWith('DURUM')));
  const soru = icerik(bul('SORU', 'AÇIK SORU'));
  const durum = icerik(bul('DURUM')).split(/\s/)[0] || '';
  // Onay isteyen adım hangi bölümde yazılırsa yazılsın özetten düşmez.
  const onayMi = (m) => /^[-*\s]*(?:\*\*)?ONAY GEREK[İI]YOR\b/u.test(m);
  const onaylar = bolumler.flatMap((b) => onayMi(b.ad) ? [`ONAY GEREKİYOR: ${icerik(b).replace(/^[-*]\s*/gmu, '')}`] : b.satirlar.filter(onayMi))
    .filter((m) => !ozet.includes(m));
  // Dosyaya dokunmayan kısa sohbet cevabında ajanın kendi iş notu tekrar edilmez; tam rapor yine açılabilir.
  const degisen = bul('DEĞİŞEN DOSYALAR');
  const yalnizSohbet = giris.length && degisen && yok(icerik(degisen));
  const parcalar = [...giris.map(yollariSadelestir), yalnizSohbet ? '' : yollariSadelestir(ozet), ...onaylar.map(yollariSadelestir)];
  if (!yok(soru)) parcalar.push('Soru: ' + yollariSadelestir(soru));
  return { ozet: parcalar.filter(Boolean).join('\n\n'), durum };
}

// Tanılama dökümleri normal cevap değildir; tamamı isteğe bağlı açılır.
export function tanilamaOzeti(metin) {
  const satirlar=String(metin || '').split(/\r?\n/u);
  if (satirlar.length<12 || !satirlar.some(s=>/^\s*\[?(?:TRACE|DEBUG|INFO|WARN|ERROR)\b|^\s*(?:PS\s+[A-Z]:|at\s+\S+\s*\()/u.test(s))) return;
  const gerekli=satirlar.filter(s=>/^\s*(?:[-*]\s*)?(?:ONAY GEREK[İI]YOR|SORU\s*[:：])/iu.test(s));
  return {ozet:['Teknik döküm hazır.', ...gerekli.map(yollariSadelestir)].join('\n\n'), durum:''};
}

// Panel başlığında ajana giden talimat değil, işin kısa adı görünür.
// Ajana giden briefin iç açılış cümleleri iş adı değildir; eski kayıtlarda başlık bunlar olabilir.
const IC_ACILIS = /\s*(?:Operatör bu işi doğrudan sana verdi\.|Claude başkan limitte;|Çalışma klasörü: |İşin klasörü: ).*$/u;
export function sadeBaslik(baslik) {
  const ilk = yollariSadelestir(String(baslik || '').split('\n')[0]).replace(/^(?:(?:Operatör istiyor|İş):\s*)+/iu, '').replace(IC_ACILIS, '').trim();
  return ilk.length > 70 ? ilk.slice(0, 69) + '…' : ilk;
}

// Sunucudan gelen iş adı iç talimatla başlıyorsa kısa ada çevrilir; düz adlar olduğu gibi kalır.
const IC_AD = /^(?:Operatör istiyor|İş):|Operatör bu işi doğrudan sana verdi\.|Claude başkan limitte;/u;
export function isAdi(gorev, yedek = 'Ajan işi') {
  const ham = String(gorev || '');
  return IC_AD.test(ham) ? sadeBaslik(ham) || yedek : ham;
}

function kimlik(olay) {
  return olay.id || JSON.stringify([olay.t, olay.tur, olay.metin]);
}

function aracGovdesi(govde, { arac, fark }) {
  govde.replaceChildren();
  for (const [ad, metin] of [['Girdi', arac.girdi], ['Çıktı', arac.cikti]]) {
    if (metin === undefined || metin === '') continue;
    govde.append(el('p', 'sohbet-arac-etiket', ad), el('pre', '', typeof metin === 'string' ? metin : JSON.stringify(metin, null, 2)));
  }
  if (fark) {
    const pre = el('pre', 'sohbet-fark');
    pre.setAttribute('aria-label', 'Dosya farkı');
    for (const satir of fark.split('\n')) {
      const isaret = satir[0];
      const parca = el('span');
      if (isaret === '+' || isaret === '-') {
        parca.className = isaret === '+' ? 'sohbet-fark-ekle' : 'sohbet-fark-sil';
        parca.append(el('b', '', isaret), document.createTextNode(satir.slice(1)));
      } else parca.textContent = satir || ' ';
      pre.append(parca);
    }
    govde.append(pre);
  }
  if (!govde.childNodes.length) govde.append(el('p', 'soluk', 'Girdi veya çıktı yok.'));
}

function araciYaz(satir, olay) {
  const { arac } = olay;
  if (!satir.firstChild) {
    const kart = el('details', 'sohbet-arac');
    const baslik = el('summary');
    baslik.append(el('i', 'sohbet-arac-nokta'), el('b'), el('span', 'kes'));
    kart.append(baslik, el('div', 'sohbet-arac-govde'));
    kart.addEventListener('toggle', () => {
      if (kart.open && !kart.lastElementChild.hasChildNodes()) aracGovdesi(kart.lastElementChild, satir.olay);
    });
    satir.append(kart);
  }
  satir.olay = olay;
  const kart = satir.firstChild;
  const [nokta, ad, ozet] = kart.firstChild.children;
  kart.dataset.durum = arac.durum;
  nokta.setAttribute('role', 'img');
  nokta.setAttribute('aria-label', { calisiyor: 'Çalışıyor', tamam: 'Tamam', hata: 'Hata' }[arac.durum] || '');
  ad.textContent = aracAdi(arac.ad);
  ad.title = arac.ad;
  ozet.textContent = arac.ozet;
  ozet.title = arac.ozet;
  if (kart.open) aracGovdesi(kart.lastElementChild, olay);
}

function planIcerigi(satir, olay, bicimle, bolumuAl) {
  const { bolumler, metin } = olay.plan;
  const imza = JSON.stringify([olay.id, olay.plan.ozet, metin, bolumler]);
  if (satir.plan?.imza === imza) return satir.plan.govde;
  const govde = el('div', 'plan-icerik');
  if (bolumler?.length) {
    const liste = el('ol', 'plan-bolumler');
    const bolumIstekleri = new Map();
    for (const { no, baslik } of bolumler) {
      const madde = el('li');
      const detay = el('details');
      const icerik = el('div', 'sohbet-baskan');
      const anahtar = JSON.stringify([olay.id, no]);
      detay.append(el('summary', '', baslik), icerik);
      detay.addEventListener('toggle', () => {
        if (!detay.open || bolumIstekleri.has(anahtar)) return;
        icerik.textContent = 'Yükleniyor…';
        const istek = bolumuAl(olay.id, no).then(({ metin }) => {
          icerik.replaceChildren(bicimle(metin || ''));
        }).catch((sorun) => {
          icerik.textContent = sorun.message;
          bolumIstekleri.delete(anahtar);
        });
        bolumIstekleri.set(anahtar, istek);
      });
      madde.append(detay);
      liste.append(madde);
    }
    govde.append(liste);
  }
  const tam = el('details', 'plan-tam');
  const icerik = el('div', 'sohbet-baskan');
  icerik.append(bicimle(metin || olay.metin || ''));
  tam.append(el('summary', '', 'Tam plan'), icerik);
  govde.append(tam);
  satir.plan = { imza, govde };
  return govde;
}

function katliKararKarti(satir, olay, ozet, icerik, acikKararlar) {
  const anahtar = kimlik(olay);
  const detay = el('details', 'sohbet-kart-katli');
  if (olay.id) detay.dataset.olayId = olay.id;
  detay.dataset.kararTur = olay.tur === 'arac' ? 'soru' : olay.tur;
  detay.dataset.ton = ozet.ton;
  if (acikKararlar?.has(anahtar)) detay.open = true;
  const baslik = el('summary', 'sohbet-kart-ozet');
  const nokta = el('i', 'sohbet-kart-nokta');
  nokta.setAttribute('aria-hidden', 'true');
  const yazi = el('span', 'sohbet-kart-ozet-yazi', ozet.tekSatir);
  yazi.title = ozet.tekSatir;
  baslik.append(nokta, yazi);
  const govde = el('div', 'sohbet-kart-govde');
  govde.append(...icerik);
  detay.append(baslik, govde);
  detay.addEventListener('toggle', () => {
    if (!acikKararlar) return;
    if (detay.open) acikKararlar.add(anahtar);
    else acikKararlar.delete(anahtar);
  });
  satir.replaceChildren(detay);
}

function kararKarti(satir, olay, bicimle, { karar, bolumuAl, karariYenile, planUyarisi, kararKapali, acikKararlar }) {
  const plan = olay.tur === 'plan';
  const veri = plan ? olay.plan : olay.izin;
  const katliOzet = cevaplanmisKararOzeti(olay, { kararKapali });
  if (katliOzet) {
    const icerik = [];
    if (plan) {
      icerik.push(planIcerigi(satir, olay, bicimle, bolumuAl));
    } else {
      icerik.push(el('p', 'sohbet-izin-ozet', [olay.arac?.ad, olay.arac?.ozet].filter(Boolean).join(' · ') || olay.metin));
      if (olay.arac?.girdi) icerik.push(el('pre', '', typeof olay.arac.girdi === 'string' ? olay.arac.girdi : JSON.stringify(olay.arac.girdi, null, 2)));
    }
    icerik.push(el('p', 'soluk', katliOzet.durumEtiket));
    if (plan && planUyarisi) {
      const uyari = el('p', 'plan-degisti', 'Plan değişti, yeniden bak');
      uyari.setAttribute('role', 'status');
      icerik.push(uyari);
    }
    katliKararKarti(satir, olay, katliOzet, icerik, acikKararlar);
    return;
  }
  const kart = el('div', 'sohbet-kart');
  if (olay.id) kart.dataset.olayId = olay.id;
  kart.dataset.kararTur = olay.tur;
  const baslik = el('h3', '', plan ? 'Plan' : 'Araç izni');
  baslik.tabIndex = -1;
  kart.append(baslik);
  if (plan) {
    kart.append(planIcerigi(satir, olay, bicimle, bolumuAl));
  } else {
    kart.append(el('p', 'sohbet-izin-ozet', [olay.arac?.ad, olay.arac?.ozet].filter(Boolean).join(' · ') || olay.metin));
    if (olay.arac?.girdi) kart.append(el('pre', '', typeof olay.arac.girdi === 'string' ? olay.arac.girdi : JSON.stringify(olay.arac.girdi, null, 2)));
  }
  const uyari = plan && el('p', 'plan-degisti', planUyarisi ? 'Plan değişti, yeniden bak' : '');
  if (uyari) uyari.setAttribute('role', 'status');
  const kontrol = el('div', 'sohbet-karar');
  const hata = el('p', 'hata');
  hata.setAttribute('role', 'alert');
  const not = plan ? el('textarea') : null;
  if (not) {
    not.rows = 2;
    not.placeholder = 'Not (isteğe bağlı)';
    not.setAttribute('aria-label', 'Plan notu');
    not.value = satir.querySelector('textarea')?.value || '';
    kart.append(not);
  }
  const dugmeler = (plan ? ['Planı onayla', 'Düzelt'] : ['İzin ver', 'Reddet']).map((ad, i) => {
    const dugme = el('button', '', ad);
    dugme.type = 'button';
    dugme.addEventListener('click', async () => {
      if (dugme.disabled) return;
      dugmeler.forEach((oge) => { oge.disabled = true; });
      hata.textContent = '';
      if (uyari) uyari.textContent = '';
      try {
        const govde = plan ? { olayId: olay.id, ozet: veri.ozet, onay: i === 0, ...(not.value.trim() && { not: not.value.trim() }) }
          : { olayId: olay.id, karar: i === 0 ? 'izin' : 'red' };
        await karar(olay.tur, govde);
      } catch (sorun) {
        if (sorun.status === 404 || sorun.status === 409) {
          if (uyari) uyari.textContent = 'Plan değişti, yeniden bak';
          await karariYenile();
          return;
        }
        hata.textContent = sorun.message;
        dugmeler.forEach((oge) => { oge.disabled = false; });
        if (dugme.isConnected) dugme.focus();
      }
    });
    return dugme;
  });
  kontrol.append(...dugmeler);
  kart.append(kontrol, hata);
  if (uyari) kart.append(uyari);
  satir.replaceChildren(kart);
}

export const GORSEL_ONIZLEME_SINIRI = 30;
export const YARDIMCI_HARITA_SINIRI = 100;

export function haritayaSinirliEkle(harita, anahtar, deger, sinir) {
  if (harita.has(anahtar)) harita.delete(anahtar);
  harita.set(anahtar, deger);
  while (harita.size > sinir) harita.delete(harita.keys().next().value);
}

export function sohbetKur({ $, istek, bicimle, soruYaz, hataMesaji, sesliOku, katalogAdi, limitlerAl, iletimIsAdi, iletimTaslagi }) {
  const kaydir = $('sohbet-kaydir');
  const panel = $('sohbet');
  const olayListesi = $('sohbet-olaylar');
  const gunluk = $('sohbet-gunluk');
  const seritAlani = typeof document !== 'undefined' && document.createElement ? el('div', 'sohbet-serit') : null;
  if (seritAlani) {
    seritAlani.id = 'sohbet-serit';
    seritAlani.hidden = true;
    gunluk?.before?.(seritAlani);
  }
  const bilgi = $('sohbet-bilgi');
  const yeni = $('sohbet-yeni');
  const todo = $('sohbet-todo');
  const soru = { soru: $('sohbet-soru') };
  const artalan = new Map();
  const sesliBekleyen = new Map();
  const hamMetinler = new Map();
  const gorselBekleyen = new Map();
  const gorselOnizlemeleri = new Map();
  let hedef;
  let bekleyenOdak;
  let olaylar = new Map();
  const islenmeyenler = new Map();
  let dizilecek = [];
  let dizilen = 0;
  let degisen = new Set();
  let akanlar = 0;
  let cerceve = 0;
  let gecmisIstegi = 0;
  let surum = 0;
  let altta = true;
  let yukleniyor = false;
  let gecmisHatasi = '';
  let akisVar = false;
  let bekleyenKarar = false;
  let duyurular = [];
  let sonTodo;
  let sonSatirlar = [];
  let seritRaporMetin = '';
  let gunlukZamani;
  let tamGunluk = false;
  let turKirli = false;
  let yenilemeZamani;
  let sonCanliOlayMs;
  const acikTurlar = new Set();
  const acikKararlar = new Set();
  const baglamKarti = baglamKartiKur({ tetik: $('sohbet-baglam'), kart: $('baglam-karti') });
  const saatBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const gunBicimi = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { day: 'numeric', month: 'short' });

  function sonunaGit() {
    altta = true;
    yeni.hidden = true;
    kaydir.scrollTop = kaydir.scrollHeight;
  }

  const ayrintiDugme = $('sohbet-ayrinti');
  let ayrintiAcik = false;
  try { ayrintiAcik = localStorage.getItem('orkestra-sohbet-ayrinti') === '1'; } catch { /* İsteğe bağlı. */ }
  function ayrintiYaz(acik) {
    ayrintiAcik = Boolean(acik);
    panel.toggleAttribute?.('data-ayrinti', ayrintiAcik);
    ayrintiDugme?.setAttribute('aria-pressed', String(ayrintiAcik));
    try { localStorage.setItem('orkestra-sohbet-ayrinti', ayrintiAcik ? '1' : ''); } catch { /* İsteğe bağlı. */ }
    turKirli = true;
    seritCiz();
    cizilecek();
  }
  ayrintiYaz(ayrintiAcik);
  ayrintiDugme?.addEventListener('click', () => ayrintiYaz(!ayrintiAcik));

  // Mesajlar yazıyor balonu: üç yumuşak nefes alan nokta.
  const dusunuyorIkon = $('sohbet-dusunuyor')?.querySelector?.('i');
  if (dusunuyorIkon && !dusunuyorIkon.childNodes?.length && typeof document !== 'undefined' && document.createElement) {
    dusunuyorIkon.append(el('b'), el('b'), el('b'));
  }

  kaydir.addEventListener('scroll', () => {
    if (panel.hidden) return;
    altta = kaydir.scrollHeight - kaydir.clientHeight - kaydir.scrollTop <= 16;
    if (altta) yeni.hidden = true;
  }, { passive: true });
  yeni.addEventListener('click', () => { sonunaGit(); kaydir.focus({ preventScroll: true }); });
  new ResizeObserver(() => { if (!panel.hidden && altta) sonunaGit(); }).observe(kaydir);

  function kartEylemi(tur, govde) {
    if (!hedef?.isId) throw new Error('Karar vermek için oturumu sürdürün.');
    return istek('/api/is/' + encodeURIComponent(hedef.isId) + '/' + tur, govde)
      .catch((sorun) => {
        throw Object.assign(new Error(hataMesaji(sorun, 'Bu işlem henüz kullanılamıyor.')), { status: sorun.status });
      });
  }

  function zamanYaz(t) {
    const an = new Date(t);
    if (!Number.isFinite(an.getTime())) return '';
    const saat = saatBicimi.format(an);
    return an.toDateString() === new Date().toDateString() ? saat : gunBicimi.format(an) + ' ' + saat;
  }

  function kunyeOgesi(kim, t) {
    const { ajan, ad, efor } = modelKunyesi(kim, katalogAdi);
    if (!ad) return;
    const kunye = el('div', 'sohbet-kunye');
    if (ajan) kunye.dataset.ajan = ajan;
    kunye.append(el('i'), el('b', '', ad));
    if (kim.yardimci) kunye.append(el('span', '', 'yardımcı ajan'));
    if (efor) kunye.append(el('span', '', efor));
    const zaman = zamanYaz(t);
    if (zaman) kunye.append(el('time', '', zaman));
    return kunye;
  }

  function turAltOgesi(tur, ozet, acik) {
    const alt = el('div', 'sohbet-tur-alt');
    if (tur.adimlar.length && ozet) {
      const ac = el('button', 'sohbet-tur-ac', ozet);
      ac.type = 'button';
      ac.title = 'Bu cevap için yapılan adımları göster ya da gizle';
      ac.setAttribute('aria-expanded', String(acik));
      ac.addEventListener('click', () => {
        if (!acikTurlar.delete(tur.anahtar)) acikTurlar.add(tur.anahtar);
        altta = false;
        turKirli = true;
        cizilecek();
      });
      alt.append(ac);
    }
    const kopyala = el('button', 'sohbet-kopyala', 'Kopyala');
    kopyala.type = 'button';
    kopyala.addEventListener('click', async () => {
      const metin = tur.cevaplar.map(({ sira }) => dizilecek[sira]?.olay.metin).filter(Boolean).join('\n\n');
      try {
        await navigator.clipboard.writeText(metin);
        kopyala.textContent = 'Kopyalandı';
      } catch { kopyala.textContent = 'Kopyalanamadı'; }
      setTimeout(() => { kopyala.textContent = 'Kopyala'; }, 1600);
    });
    alt.append(kopyala);
    return alt;
  }

  // Her cevabın üstünde kimin yazdığı, turun sonunda ne yaptığı görünür. Yalnız değişen satıra dokunulur.
  function turlariYaz() {
    if (!turKirli) return;
    turKirli = false;
    const turlar = turlaraBol(dizilecek.slice(0, dizilen).map(({ olay }) => olay), icOlayMi);
    const calisiyor = hedef?.is?.durum === 'calisiyor';
    const ekip = new Map();
    const gonderenAnahtari = new Map();
    turlar.forEach((tur, no) => {
      const acik = acikTurlar.has(tur.anahtar);
      const suruyor = calisiyor && no === turlar.length - 1;
      // İç düşünce notları (çoğu İngilizce) adımlarla açılmaz; yalnız Ayrıntılar'da görünür.
      for (const sira of tur.adimlar) dizilecek[sira].el?.toggleAttribute('data-tur-acik', acik && dizilecek[sira].olay.tur !== 'dusunce');
      let onceki;
      tur.cevaplar.forEach(({ sira, kim }, i) => {
        const kayit = dizilecek[sira];
        const { ad, efor, ajan } = modelKunyesi(kim, katalogAdi);
        if (ad) {
          const satir = ekip.get(ad) || { ad, ajan, eforlar: new Set(), adet: 0 };
          satir.adet++;
          if (efor) satir.eforlar.add(efor);
          ekip.set(ad, satir);
        }
        const anahtar = JSON.stringify([ad, efor, Boolean(kim.yardimci)]);
        gonderenAnahtari.set(sira, anahtar);
        const kunyeli = Boolean(ad) && anahtar !== onceki;
        onceki = anahtar;
        const son = i === tur.cevaplar.length - 1 && !suruyor;
        const ozet = son ? turOzeti(tur.adimlar.map((s) => dizilecek[s].olay)) : '';
        const imza = JSON.stringify([kunyeli && anahtar, son && ozet, son && acik]);
        if (kayit.turImza === imza) return;
        kayit.turImza = imza;
        kayit.kunye?.remove();
        kayit.turAlt?.remove();
        kayit.kunye = kunyeli ? kunyeOgesi(kim, kayit.olay.t) : undefined;
        kayit.turAlt = son ? turAltOgesi(tur, ozet, acik) : undefined;
        turEkleriniTak(kayit);
      });
    });
    // Ardışık mesajları grupla: dar aralık ve kuyruk köşesi yalnız grubun son balonunda.
    const ayrinti = ayrintiAcik || Boolean(panel.hasAttribute?.('data-ayrinti'));
    const gorunur = [];
    for (let sira = 0; sira < dizilen; sira++) {
      const kayit = dizilecek[sira];
      if (!kayit?.el) continue;
      const ic = icOlayMi(kayit.olay);
      if (ic && !ayrinti && !kayit.el.hasAttribute?.('data-tur-acik')) {
        if (kayit.el.dataset) delete kayit.el.dataset.grup;
        continue;
      }
      const grupAnahtari = kayit.olay.tur === 'operator' ? 'op'
        : kayit.olay.tur === 'metin' && !ic ? 'm:' + (gonderenAnahtari.get(sira) || '') : null;
      gorunur.push({ el: kayit.el, grupAnahtari });
    }
    for (let i = 0; i < gorunur.length; i++) {
      const { el: dugum, grupAnahtari } = gorunur[i];
      if (!dugum.dataset) continue;
      if (!grupAnahtari) {
        delete dugum.dataset.grup;
        continue;
      }
      const ayniOnce = i > 0 && gorunur[i - 1].grupAnahtari === grupAnahtari;
      const ayniSonra = i + 1 < gorunur.length && gorunur[i + 1].grupAnahtari === grupAnahtari;
      dugum.dataset.grup = ayniOnce && ayniSonra ? 'orta' : ayniOnce ? 'son' : ayniSonra ? 'ilk' : 'tek';
    }
    // Olaylarda model bilgisi yoksa başlıkta işin gerçek modelini göster.
    if (!ekip.size && hedef?.is) {
      const { ad, ajan, efor } = modelKunyesi({ model: hedef.is.model, ajan: hedef.is.ajan, efor: hedef.is.efor }, katalogAdi);
      if (ad) ekip.set(ad, { ad, ajan, eforlar: new Set(efor ? [efor] : []), adet: 1 });
    }
    ekibiYaz([...ekip.values()]);
  }

  function turEkleriniTak(kayit) {
    if (kayit.kunye) kayit.el.prepend(kayit.kunye);
    if (kayit.turAlt) kayit.el.append(kayit.turAlt);
  }

  function ekibiYaz(ekip) {
    const kutu = $('sohbet-ekip');
    if (!kutu) return;
    kutu.hidden = !ekip.length;
    kutu.replaceChildren(...ekip.map(({ ad, ajan, eforlar, adet }) => {
      const oge = el('span');
      if (ajan) oge.dataset.ajan = ajan;
      const guc = eforlar.size === 1 ? ' · ' + [...eforlar][0] : '';
      oge.append(el('i'), document.createTextNode(ad + guc + (ekip.length > 1 ? ` · ${adet} cevap` : '')));
      return oge;
    }));
  }

  function olayYaz(kayit) {
    const { olay } = kayit;
    const satir = kayit.el;
    const ayrintiAcik = kayit.iletimAyrintisi?.open;
    const ayrintiOdak = kayit.iletimAyrintisi?.contains(document.activeElement) ? document.activeElement.tagName : undefined;
    satir.dataset.tur = olay.tur;
    satir.toggleAttribute?.('data-akiyor', Boolean(kayit.parca));
    if (icOlayMi(olay)) satir.dataset.ic = '';
    else delete satir.dataset.ic;
    if (olay.tur === 'arac' && olay.arac) {
      const soruOzeti = cevaplanmisKararOzeti(olay);
      if (soruOzeti) {
        const icerik = [];
        if (olay.arac.girdi) icerik.push(el('p', 'sohbet-arac-etiket', 'Soru'), el('pre', '', typeof olay.arac.girdi === 'string' ? olay.arac.girdi : JSON.stringify(olay.arac.girdi, null, 2)));
        if (olay.arac.cikti) icerik.push(el('p', 'sohbet-arac-etiket', 'Yanıt'), el('pre', '', typeof olay.arac.cikti === 'string' ? olay.arac.cikti : JSON.stringify(olay.arac.cikti, null, 2)));
        if (!icerik.length) icerik.push(el('p', 'soluk', olay.arac.ozet || olay.metin || 'Yanıtlandı'));
        katliKararKarti(satir, olay, soruOzeti, icerik, acikKararlar);
      } else {
        araciYaz(satir, olay);
      }
    } else if (olay.plan || olay.izin) {
      const odak = satir.contains(document.activeElement);
      const secim = hedef;
      kararKarti(satir, olay, bicimle, {
        karar: kartEylemi,
        acikKararlar,
        bolumuAl: async (olayId, no) => {
          if (!secim?.isId) throw new Error('Plan bölümünü açmak için oturumu sürdürün.');
          if (!olayId) throw new Error('Plan kaydının kimliği bulunamadı.');
          try {
            return await istek('/api/is/' + encodeURIComponent(secim.isId) + '/plan?' + new URLSearchParams({ bolum: no, olayId }));
          } catch (sorun) {
            throw new Error(hataMesaji(sorun, 'Plan bölümü yüklenemedi.'));
          }
        },
        planUyarisi: kayit.planUyarisi,
        kararKapali: kayit.kararKapali,
        async karariYenile() {
          if (secim !== hedef) return;
          kayit.eskiKarar = { ozet: olay.plan?.ozet };
          kayit.kararYenileniyor = true;
          await gecmisiYukle();
        },
      });
      if (odak) (satir.querySelector('textarea, button') || kaydir).focus({ preventScroll: true });
    } else {
      const metin = olay.metin || '';
      const rapor = olay.tur === 'metin' && (raporOzeti(metin) || tanilamaOzeti(metin));
      if (rapor) {
        const tam = el('details', 'sohbet-rapor-tam');
        const govde = el('div', 'sohbet-baskan');
        tam.__aramaIcerik = metin;
        tam.append(el('summary', '', 'Ayrıntılı rapor'), govde);
        tam.addEventListener('toggle', () => {
          if (tam.open && !govde.hasChildNodes()) {
            govde.append(bicimle(metin));
            kodKopyalaEkle(govde);
          }
        }, { passive:true });
        satir.replaceChildren(bicimle(rapor.ozet || (rapor.durum ? 'Durum: ' + rapor.durum : 'Rapor hazır.')), tam);
        kodKopyalaEkle(satir);
        satir.dataset.belge = 'true';
      } else if (olay.tur === 'metin') {
        satir.replaceChildren(bicimle(metin));
        kodKopyalaEkle(satir);
        const yapisal = Boolean(satir.querySelector?.('pre, .sohbet-tablo, h1, h2, h3, ul, ol, blockquote'));
        satir.toggleAttribute?.('data-belge', yapisal || metin.length > 260);
      }
      else if (olay.tur === 'hata' && hamCiktiMi(metin)) {
        const ham = el('details', 'sohbet-rapor-tam');
        ham.append(el('summary', '', 'Ham çıktı'), el('pre', 'sohbet-ham', metin));
        satir.replaceChildren(el('p', '', hamCiktiOzeti(metin)), ham);
      } else {
        // Uygulamanın görsel için eklediği teknik not satırları operatörün sözü değildir.
        satir.textContent = olay.tur === 'operator' ? metin.replace(/^\s*(?:\[Image: (?:original|source)[^\]\n]*\]\s*)+$/gmu, '').trim() || 'Görsel' : metin;
        if (olay.gorsel || olay.gorselOnizleme?.length) {
          const adet = olay.gorsel || olay.gorselOnizleme.length;
          const onizlemeler = operatorGorselleri(olay);
          const gorselSatir = el('div', 'sohbet-gorsel-satir');
          gorselSatir.append(el('small', 'soluk', adet + ' görsel'));
          if (onizlemeler.length) {
            const kutu = el('div', 'sohbet-gorseller');
            for (const { src, ad } of onizlemeler) {
              const img = el('img');
              img.src = src;
              img.alt = ad || 'Ekli görsel';
              img.title = ad || 'Ekli görsel';
              kutu.append(img);
            }
            gorselSatir.append(kutu);
          }
          satir.append(gorselSatir);
        }
        if (olay.tur === 'operator') {
          // Nova'nın ajana yazdığı talimat değil, operatörün kendi sözü görünür.
          const ham = operatorHamMetni(olay);
          if (ham) {
            satir.firstChild.textContent = ham;
            const ayrinti = el('details', 'sesli-ham-baglanti');
            const ileten = 'Nova';
            ayrinti.append(el('summary', '', `${ileten} iletti · ajana giden talimat`), el('p', '', metin));
            satir.append(ayrinti);
          } else if (/^Operatör istiyor:\s*/iu.test(metin)) satir.firstChild.textContent = metin.replace(/^Operatör istiyor:\s*/iu, '');
        }
      }
    }
    if (olay.iletim || olay.devir) {
      if (olay.iletim) {
        const soz = el('div', 'iletim-soz');
        soz.append(...satir.childNodes);
        satir.append(soz);
      }
      const metin = olay.gorsel && olay.metin === '(görsel)' ? '' : olay.metin.trim();
      const detay = olay.iletim ? iletimAyrintisi(olay.iletim, {
        isAdi: iletimIsAdi,
        taslak: metin && iletimTaslagi ? () => iletimTaslagi(olay.iletim.isId, metin) : undefined,
      }) : devirAyrintisi(olay.devir);
      detay.open = Boolean(ayrintiAcik);
      kayit.iletimAyrintisi = detay;
      satir.append(detay);
      if (ayrintiOdak) detay.querySelector(ayrintiOdak.toLowerCase())?.focus({ preventScroll: true });
    }
    turEkleriniTak(kayit);
  }

  function operatorGorselleri(olay) {
    if (Array.isArray(olay.gorselOnizleme) && olay.gorselOnizleme.length) {
      return olay.gorselOnizleme
        .filter((g) => g && GORSEL_TIPLERI.has(g.tip) && typeof g.veri === 'string' && g.veri.length)
        .map((g, i) => ({ ad: g.ad || 'görsel-' + (i + 1), src: `data:${g.tip};base64,${g.veri}` }));
    }
    const id = kimlik(olay);
    if (gorselOnizlemeleri.has(id)) return gorselOnizlemeleri.get(id);
    const bekleyen = gorselBekleyen.get(hedef?.isId);
    const sira = bekleyen?.findIndex(({ metin, adet }) => metin === (olay.metin || '') && (!olay.gorsel || adet === olay.gorsel));
    if (!(sira >= 0)) return [];
    const [{ onizlemeler }] = bekleyen.splice(sira, 1);
    if (!bekleyen.length) gorselBekleyen.delete(hedef.isId);
    haritayaSinirliEkle(gorselOnizlemeleri, id, onizlemeler, GORSEL_ONIZLEME_SINIRI);
    return onizlemeler;
  }

  function kararOdaginiUygula() {
    if (panel.hidden || !bekleyenOdak) return false;
    const { tur, olayId } = bekleyenOdak;
    if (tur === 'soru') {
      if (soru.soru.hidden) return false;
      const baslik = soru.soru.querySelector('h3, legend');
      if (!baslik) return false;
      altta = false;
      soru.soru.scrollIntoView({ block: 'center' });
      baslik.tabIndex = -1;
      baslik.focus({ preventScroll: true });
      bekleyenOdak = undefined;
      return true;
    }
    const kartlar = [...olayListesi.querySelectorAll('.sohbet-kart')];
    const kart = (olayId && kartlar.find((k) => k.dataset.olayId === olayId))
      || kartlar.findLast((k) => k.dataset.kararTur === tur);
    const baslik = kart?.querySelector('h3');
    if (!kart || !baslik) return false;
    altta = false;
    kart.scrollIntoView({ block: 'center' });
    baslik.tabIndex = -1;
    baslik.focus({ preventScroll: true });
    bekleyenOdak = undefined;
    return true;
  }

  function operatorHamMetni(olay) {
    const id = kimlik(olay);
    if (hamMetinler.has(id)) return hamMetinler.get(id);
    const bekleyen = sesliBekleyen.get(hedef?.isId);
    const sira = bekleyen?.findIndex(({ metin, zaman }) => metin === olay.metin && zaman <= olay.t);
    if (!(sira >= 0)) return;
    const [{ ham }] = bekleyen.splice(sira, 1);
    if (!bekleyen.length) sesliBekleyen.delete(hedef.isId);
    haritayaSinirliEkle(hamMetinler, id, ham, YARDIMCI_HARITA_SINIRI);
    return ham;
  }

  function turSonunuOku() {
    const metinler = [];
    for (let i = dizilecek.length - 2; i >= 0; i--) {
      const { olay, parca } = dizilecek[i];
      if (olay.tur === 'operator' || olay.tur === 'sonuc') break;
      if (olay.tur === 'metin' && !parca) metinler.unshift(olay.metin);
      else if (metinler.length) break;
    }
    if (metinler.length) sesliOku?.(metinler.join('\n\n'));
  }

  function todoYaz() {
    const liste = $('sohbet-todo-liste');
    todo.hidden = !sonTodo?.length;
    liste.replaceChildren(...(sonTodo || []).map(({ metin, durum }) => {
      const oge = el('li');
      oge.dataset.durum = durum;
      const simge = el('span', '', { bekliyor: '☐', suruyor: '◐', bitti: '☑' }[durum]);
      simge.setAttribute('role', 'img');
      simge.setAttribute('aria-label', { bekliyor: 'Bekliyor', suruyor: 'Sürüyor', bitti: 'Bitti' }[durum]);
      oge.append(simge, document.createTextNode(metin));
      return oge;
    }));
  }

  function sessizYaz(simdi = Date.now()) {
    const sessizEl = $('sohbet-sessiz');
    if (!sessizEl) return;
    const is = hedef?.is;
    const bilgi = is ? sessizIsDurumu(is, simdi, {
      sonOlayMs: sonCanliOlayMs,
      etkinlik: dizilecek.length ? dizilecek.map(({ olay }) => olay) : is.etkinlik,
    }) : null;
    sessizEl.hidden = !bilgi;
    if (bilgi) {
      if (sessizEl.textContent !== bilgi.metin) sessizEl.textContent = bilgi.metin;
      sessizEl.dataset.tur = bilgi.tur;
      sessizEl.title = bilgi.aracOzet || '';
    } else {
      sessizEl.textContent = '';
      delete sessizEl.dataset.tur;
      sessizEl.title = '';
    }
  }

  function durumuYaz() {
    const is = hedef?.is;
    const kuyruk = is?.sira || 0;
    $('sohbet-sira').hidden = !kuyruk;
    $('sohbet-sira').textContent = kuyruk ? kuyruk + ' sırada' : '';
    const durdur = $('sohbet-durdur');
    durdur.hidden = !(hedef?.isId && (is?.durum === 'calisiyor' || (!hedef?.serit && (is?.soru || bekleyenKarar))));
    const duzenKaydet = $('sohbet-duzen-kaydet');
    if (duzenKaydet) duzenKaydet.hidden = !(is && is.durum !== 'calisiyor');
    sessizYaz();
    const geriAl = $('sohbet-geri-al');
    const geriAlGizli = !(!hedef?.serit && hedef?.isId && is?.geriAlinabilir);
    if (geriAl && geriAl.hidden !== geriAlGizli) {
      geriAl.hidden = geriAlGizli;
      if (geriAlGizli) geriAl.dispatchEvent(new Event('geri-al-sifirla'));
    }
    const diger = $('sohbet-diger');
    if (diger) diger.hidden = (duzenKaydet?.hidden ?? true) && (geriAl?.hidden ?? true);
    const dusunuyor = $('sohbet-dusunuyor');
    dusunuyor.hidden = hedef?.serit || is?.durum !== 'calisiyor' || akanlar > 0;
    if (!dusunuyor.hidden) {
      const surenArac = dizilecek.findLast(({ olay }) => olay.tur === 'operator' || olay.arac?.durum === 'calisiyor')?.olay.arac;
      const { ad } = modelKunyesi({ model: is?.model, ajan: is?.ajan }, katalogAdi);
      const yazi = [ad, simdiNe(surenArac)].filter(Boolean).join(' ') + '…';
      const yer = dusunuyor.querySelector?.('span');
      if (yer && yer.textContent !== yazi) yer.textContent = yazi;
    }
    const { baglam, maliyet } = is || {};
    const baglamEl = $('sohbet-baglam');
    baglamKarti.guncelle(baglam);
    if (panel.hidden) baglamKarti.kapat(false);
    const maliyetEl = $('sohbet-maliyet');
    maliyetEl.hidden = !Number.isFinite(maliyet);
    if (!maliyetEl.hidden) maliyetEl.textContent = 'Maliyet ' + usd.format(maliyet);
    $('sohbet-olcum').hidden = panel.hidden || (baglamEl.hidden && maliyetEl.hidden);
    const bosDurum = !hedef ? 'bos' : gecmisHatasi ? 'hata' : yukleniyor ? 'yukleniyor' : 'tenha';
    const mesaj = !hedef ? 'Bir iş veya oturum seçin.' : hedef.serit ? ''
      : gecmisHatasi || (!dizilecek.length && !sonTodo?.length && !is?.soru && !akanlar
        ? yukleniyor ? 'Konuşma yükleniyor…' : 'Henüz sohbet olayı yok.' : '');
    const aciklama = !hedef ? 'Soldaki oturumlardan ya da sağdaki işlerden birini açabilir, veya aşağıdan yeni bir iş başlatabilirsiniz.'
      : bosDurum === 'tenha' ? 'Yeni bir mesaj yazdığınızda konuşma burada akacak.' : '';
    const bilgiImza = mesaj ? `${bosDurum}|${mesaj}|${aciklama}` : '';
    if (bilgi.dataset.imza !== bilgiImza) {
      bilgi.dataset.imza = bilgiImza;
      bilgi.dataset.durum = bosDurum;
      if (!mesaj) bilgi.textContent = '';
      else if (bilgi.replaceChildren && typeof document !== 'undefined' && document.createElement) {
        const parcalar = [];
        if (bosDurum === 'bos' || bosDurum === 'hata' || bosDurum === 'tenha') {
          const simge = bosSimgeOlustur(bosDurum);
          if (simge) parcalar.push(simge);
        }
        parcalar.push(el('strong', 'sohbet-bos-baslik', mesaj));
        if (aciklama) parcalar.push(el('span', 'sohbet-bos-alt', aciklama));
        bilgi.replaceChildren(...parcalar);
      } else {
        bilgi.textContent = mesaj;
      }
    }
    bilgi.hidden = !mesaj;
  }

  function ciz() {
    cerceve = 0;
    const sabit = altta;
    const son = Math.min(dizilen + OLAY_GRUBU, dizilecek.length);
    while (dizilen < son) {
      const kayit = dizilecek[dizilen];
      if (!kayit.el) {
        kayit.el = el('article', 'sohbet-olay');
        kayit.el.classList.toggle('sohbet-olay-yeni', Boolean(kayit.canli));
        olayYaz(kayit);
        degisen.delete(kayit);
      }
      const onceki = dizilecek[dizilen - 1]?.el;
      const siradaki = onceki ? onceki.nextElementSibling : olayListesi.firstElementChild;
      if (siradaki !== kayit.el) olayListesi.insertBefore(kayit.el, siradaki);
      dizilen++;
      turKirli = true;
    }
    for (const kayit of degisen) if (kayit.el) olayYaz(kayit);
    degisen.clear();
    turlariYaz();
    durumuYaz();
    if (!panel.hidden) {
      const odaklandi = kararOdaginiUygula();
      if (!odaklandi) {
        if (sabit) sonunaGit();
        else if (duyurular.length || akanlar) yeni.hidden = false;
      }
      if (duyurular.length) $('sohbet-duyuru').textContent = duyurular.join('\n');
    }
    duyurular = [];
    if (typeof CustomEvent === 'function' && panel?.dispatchEvent) {
      panel.dispatchEvent(new CustomEvent('sohbet:guncellendi', { detail: { akis: akanlar > 0 } }));
    }
    if (dizilen < dizilecek.length) cizilecek();
  }

  // Pencere örtülü ya da arka plandayken tarayıcı rAF'yi durdurur; sohbet donmasın diye
  // 250 ms içinde kare gelmezse zamanlayıcıyla çizilir (başkan, 10 Ara).
  function cizilecek() {
    if (cerceve) return;
    cerceve = requestAnimationFrame(ciz);
    setTimeout(() => {
      if (!cerceve) return;
      cancelAnimationFrame(cerceve);
      ciz();
    }, 250);
  }

  function ekle(olay, { canli = false, parca = false, tarihSurumu } = {}) {
    // Ajana eklenen iç talimat gösterilmez; operatör kendi yazdığını görür.
    if (olay.gorunen !== undefined) olay = { ...olay, metin: olay.gorunen };
    const id = kimlik(olay);
    let kayit = olaylar.get(id);
    if (olay.operatorIslenmedi) {
      if (kayit) return undefined;
      const bekleyen = islenmeyenler.get(id) ?? { el: el('article', 'sohbet-olay') };
      if (tarihSurumu === undefined || !(bekleyen.surum > tarihSurumu)) {
        Object.assign(bekleyen, { olay, surum: tarihSurumu ?? ++surum });
        islenmeyenler.set(id, bekleyen);
        olayYaz(bekleyen);
        if (!bekleyen.el.parentNode) olayListesi.append(bekleyen.el);
        cizilecek();
      }
      return undefined;
    }
    if (kayit && tarihSurumu !== undefined && kayit.surum > tarihSurumu) return kayit;
    if (parca && kayit && !kayit.parca) return kayit;
    if (parca) olay = { ...olay, metin: (kayit?.olay.metin || '') + olay.metin };
    const imza = JSON.stringify(olay);
    if (kayit?.imza === imza && kayit.parca === parca && (!canli || kayit.canli)) return kayit;
    const onceki = kayit?.olay;
    if (kayit?.parca) akanlar--;
    if (parca) akanlar++;
    if (!kayit) {
      kayit = islenmeyenler.get(id) ?? {};
      islenmeyenler.delete(id);
      olaylar.set(id, kayit);
      if (olay.tur !== 'todo') dizilecek.push(kayit);
    }
    Object.assign(kayit, { olay, imza, parca, canli, surum: tarihSurumu ?? ++surum });
    if (canli && !onceki && olay.tur === 'sonuc' && /^tur bitti, \d+ sn$/.test(olay.metin)) turSonunuOku();
    if (kayit.el) degisen.add(kayit);
    if (!parca || !onceki) turKirli = true;
    if (canli && !parca && olay.arac?.durum !== 'calisiyor' && olay.tur !== 'dusunce') {
      const duyuru = olay.plan?.durum === 'bekliyor' ? 'Plan onay bekliyor.'
        : olay.izin?.durum === 'bekliyor' ? 'Araç izin bekliyor.'
        : olay.todo ? 'Yapılacaklar güncellendi.' : olay.arac ? [olay.arac.ad, olay.arac.ozet].join(' · ') : olay.metin;
      if (duyuru) duyurular.push(duyuru);
    }
    if (olay.todo || olay.plan || olay.izin || onceki?.plan || onceki?.izin) kartlariYaz();
    cizilecek();
    return kayit;
  }

  function kartlariYaz() {
    let son;
    bekleyenKarar = false;
    for (const { olay, kararKapali } of olaylar.values()) {
      if (olay.todo) son = olay.todo;
      if (!kararKapali && (olay.plan?.durum === 'bekliyor' || olay.izin?.durum === 'bekliyor')) bekleyenKarar = true;
    }
    if (sonTodo !== son) {
      sonTodo = son;
      todoYaz();
    }
  }

  function akisiAl(mesaj) {
    sonCanliOlayMs = Date.now();
    if (mesaj.tip === 'akis') ekle(mesaj.etkinlik, { canli: true });
    else ekle({ id: mesaj.olayId, tur: 'metin', metin: mesaj.metin }, { canli: true, parca: true });
  }

  function seritCiz() {
    if (!hedef?.serit) {
      if (seritAlani) seritAlani.hidden = true;
      return;
    }
    if (seritAlani) seritSadeYaz(seritAlani, {
      is: hedef.is,
      satirlar: sonSatirlar,
      raporMetin: seritRaporMetin,
      limitler: typeof limitlerAl === 'function' ? limitlerAl() : undefined,
      katalogAdi,
      raporOzetiFn: raporOzeti,
      yollariSadelestirFn: yollariSadelestir,
      bicimle,
      ayrintiAcik,
    });
    gunluk.hidden = !(ayrintiAcik && sonSatirlar.length > 0);
  }

  function gunluguYaz(satirlar) {
    const degisti = satirlar.length !== sonSatirlar.length || satirlar.some((satir, i) => satir !== sonSatirlar[i]);
    if (degisti) {
      sonSatirlar = satirlar.slice(-200);
      gunluk.textContent = sonSatirlar.join('\n');
    }
    seritCiz();
    if (degisti && !altta && !panel.hidden) yeni.hidden = false;
    cizilecek();
  }

  async function gunluguYukle() {
    clearTimeout(gunlukZamani);
    const secilen = hedef;
    if (!secilen?.serit || panel.hidden) return;
    try {
      const { etkinlik } = await istek('/api/is/' + encodeURIComponent(secilen.isId) + '/akis');
      if (secilen !== hedef) return;
      tamGunluk = true;
      gunluguYaz((etkinlik || []).map(({ metin }) => metin));
      const { is } = secilen;
      if (is?.raporVar && is.durum !== 'calisiyor' && !seritRaporMetin) {
        try {
          const { metin } = await istek('/api/is/' + encodeURIComponent(secilen.isId) + '/rapor');
          if (secilen !== hedef) return;
          if (metin?.trim()) {
            seritRaporMetin = metin;
            seritCiz();
          }
        } catch { /* Rapor henüz okunamıyorsa özet sade hâliyle kalır. */ }
      }
    } catch (sorun) {
      if (secilen !== hedef) return;
      tamGunluk = false;
      if (hedef.is?.sonSatirlar) gunluguYaz(hedef.is.sonSatirlar);
      else seritCiz();
      if (sorun.status === 404 || sorun.status === 501) return;
    }
    if (hedef.is?.durum === 'calisiyor' && !panel.hidden) gunlukZamani = setTimeout(gunluguYukle, 2500);
  }

  function kararlariUzlastir(gecmis, baslangic) {
    for (const [id, kayit] of olaylar) {
      const { olay } = kayit;
      if (!(olay.plan || olay.izin) || kayit.surum > baslangic) continue;
      const kararKapali = !gecmis.has(id) || Boolean(kayit.eskiKarar && (olay.plan || olay.izin).durum === 'bekliyor'
        && olay.plan?.ozet === kayit.eskiKarar.ozet);
      if (Boolean(kayit.kararKapali) === kararKapali && !kayit.kararYenileniyor) continue;
      kayit.kararKapali = kararKapali;
      if (kayit.el) degisen.add(kayit);
    }
    const yeniPlan = [...gecmis.values()].findLast(({ olay, kararKapali }) => olay.plan?.durum === 'bekliyor' && !kararKapali);
    for (const kayit of olaylar.values()) {
      if (!kayit.kararYenileniyor) continue;
      kayit.kararYenileniyor = false;
      if (!kayit.olay.plan) continue;
      const uyarilacak = yeniPlan || kayit;
      uyarilacak.planUyarisi = true;
      if (uyarilacak.el) degisen.add(uyarilacak);
    }
  }

  function gecmisiTazele() {
    if (yenilemeZamani) return;
    const secilen = hedef;
    yenilemeZamani = setTimeout(async () => {
      if (secilen === hedef) await gecmisiYukle();
      yenilemeZamani = undefined;
    }, 1200);
  }

  async function gecmisiYukle() {
    if (!hedef) return;
    if (hedef.serit) return gunluguYukle();
    const no = ++gecmisIstegi;
    const baslangic = surum;
    const url = hedef.isId ? '/api/is/' + encodeURIComponent(hedef.isId) + '/akis'
      : '/api/oturum/' + encodeURIComponent(hedef.sessionId) + '/akis?' + new URLSearchParams({ proje: hedef.proje });
    yukleniyor = true;
    gecmisHatasi = '';
    cizilecek();
    try {
      const { etkinlik } = await istek(url);
      if (no !== gecmisIstegi) return;
      akisVar = true;
      const gecmis = new Map();
      for (const olay of etkinlik) {
        const kayit = ekle(olay, { tarihSurumu: baslangic });
        if (kayit) gecmis.set(kimlik(olay), kayit);
      }
      // Durdurulunca sıradan düşen mesaj ekranda "gidecekmiş" gibi kalmaz.
      const gelenler = new Set(etkinlik.map(kimlik));
      for (const [id, bekleyen] of islenmeyenler) {
        if (gelenler.has(id) || bekleyen.surum > baslangic) continue;
        bekleyen.el.remove();
        islenmeyenler.delete(id);
      }
      kararlariUzlastir(gecmis, baslangic);
      olaylar = new Map([...gecmis, ...olaylar]);
      dizilecek = [...olaylar.values()].filter(({ olay }) => olay.tur !== 'todo');
      dizilen = 0;
      kartlariYaz();
    } catch (sorun) {
      if (no !== gecmisIstegi) return;
      if (sorun.status === 404 && hedef.isId) {
        kararlariUzlastir(new Map(), baslangic);
        kartlariYaz();
      }
      if (!olaylar.size || !hedef.isId) gecmisHatasi = hataMesaji(sorun, 'Konuşma geçmişi henüz yok.');
    } finally {
      if (no === gecmisIstegi) {
        yukleniyor = false;
        cizilecek();
      }
    }
  }

  function durum(is) {
    if (!hedef || !is) return;
    if (hedef.is?.durum !== is.durum) turKirli = true;
    hedef.is = is;
    if (hedef.serit) {
      if (!tamGunluk && is.sonSatirlar) gunluguYaz(is.sonSatirlar);
      else seritCiz();
      cizilecek();
      return;
    }
    soru.veri = is;
    const soruId = soru.soruId;
    soruYaz(soru, is.soru);
    if (is.soru && soruId !== soru.soruId && !yukleniyor) {
      duyurular.push(is.soru.sorular.map(({ question }) => question).join(' '));
    }
    for (const olay of is.etkinlik || []) {
      const kayit = olaylar.get(kimlik(olay));
      // Claude uygulamasındaki oturumun canlı özeti 300 harfte kesilir; yeni mesaj tam metniyle geçmişten okunur.
      if (is.tur === 'oturum' && akisVar) {
        if (!kayit || (kayit.olay.arac && olay.arac && kayit.olay.arac.durum !== olay.arac.durum)) gecmisiTazele();
        continue;
      }
      if (kayit && !kayit.parca && (akisVar || kayit.canli)) continue;
      if (kayit?.parca && akisVar) continue;
      ekle(olay, { canli: !yukleniyor && !akisVar && !kayit });
    }
    cizilecek();
  }

  return {
    iletimAramaSonuclari(sohbetAc) {
      if (!hedef?.isId) return [];
      return [...olaylar.values(), ...islenmeyenler.values()]
        .filter(({ olay }) => olay.iletim || olay.devir)
        .slice(-256).reverse().map((kayit) => {
          const { olay } = kayit;
          return {
            id: hedef.isId + ':' + olay.id,
            baslik: olay.iletim ? 'Sözüm kime ulaştı?' : 'Devir ayrıntıları',
            alt: String(olay.metin ?? '').replace(/\s+/gu, ' ').slice(0, 120),
            anahtarlar: olay.iletim ? 'düzeltme mesaj iletim' : 'aktarım kısaltıldı',
            ac() {
              if (panel.hidden) sohbetAc();
              const detay = kayit.iletimAyrintisi;
              if (!detay?.isConnected) return;
              detay.open = true;
              const ozet = detay.querySelector('summary');
              ozet.scrollIntoView({ block: 'center' });
              ozet.focus({ preventScroll: true });
            },
          };
        });
    },
    gorselKaydet(isId, metin, onizlemeler) {
      if (!isId || !onizlemeler?.length) return;
      const bekleyen = gorselBekleyen.get(isId) || [];
      bekleyen.push({ metin: metin || '', adet: onizlemeler.length, onizlemeler });
      while (bekleyen.length > GORSEL_ONIZLEME_SINIRI) bekleyen.shift();
      haritayaSinirliEkle(gorselBekleyen, isId, bekleyen, GORSEL_ONIZLEME_SINIRI);
      if (hedef?.isId !== isId) return;
      const kayit = dizilecek.find(({ olay }) => olay.tur === 'operator' && (olay.metin || '') === (metin || '')
        && olay.gorsel === onizlemeler.length && !gorselOnizlemeleri.has(kimlik(olay)));
      if (kayit?.el) {
        degisen.add(kayit);
        cizilecek();
      }
    },
    kararaOdaklan(tur, olayId) {
      bekleyenOdak = { tur, olayId };
      if (!kararOdaginiUygula()) cizilecek();
    },
    sesliMesaj(isId, metin, ham, zaman) {
      const bekleyen = sesliBekleyen.get(isId) || [];
      bekleyen.push({ metin, ham, zaman });
      while (bekleyen.length > YARDIMCI_HARITA_SINIRI) bekleyen.shift();
      haritayaSinirliEkle(sesliBekleyen, isId, bekleyen, YARDIMCI_HARITA_SINIRI);
      if (hedef?.isId !== isId) return;
      const kayit = dizilecek.find(({ olay }) => olay.tur === 'operator' && olay.metin === metin
        && zaman <= olay.t && !hamMetinler.has(kimlik(olay)));
      if (kayit?.el) {
        degisen.add(kayit);
        cizilecek();
      }
    },
    sec(yeniHedef) {
      ++gecmisIstegi;
      clearTimeout(gunlukZamani);
      clearTimeout(yenilemeZamani);
      yenilemeZamani = undefined;
      acikTurlar.clear();
      acikKararlar.clear();
      sonCanliOlayMs = undefined;
      baglamKarti.kapat(false);
      ekibiYaz([]);
      hedef = yeniHedef;
      bekleyenOdak = undefined;
      olaylar = new Map();
      islenmeyenler.clear();
      dizilecek = [];
      dizilen = 0;
      degisen.clear();
      akanlar = 0;
      akisVar = false;
      bekleyenKarar = false;
      yukleniyor = Boolean(hedef);
      gecmisHatasi = '';
      duyurular = [];
      sonTodo = undefined;
      sonSatirlar = [];
      seritRaporMetin = '';
      tamGunluk = false;
      if (seritAlani) {
        seritAlani.hidden = true;
        seritAlani.replaceChildren();
      }
      gunluk.hidden = true;
      gunluk.textContent = '';
      todo.open = true;
      todoYaz();
      soru.veri = yeniHedef?.is;
      soruYaz(soru, undefined);
      olayListesi.replaceChildren();
      $('sohbet-duyuru').textContent = '';
      $('sohbet-ust').hidden = !hedef;
      const gorunenBaslik = hedef?.serit ? seritBaslikTemizle(hedef?.baslik, hedef?.isId) : sadeBaslik(hedef?.baslik);
      $('sohbet-baslik').textContent = gorunenBaslik;
      $('sohbet-baslik').title = gorunenBaslik;
      sonunaGit();
      durum(hedef?.is);
      for (const mesaj of artalan.get(hedef?.isId) || []) akisiAl(mesaj);
      artalan.delete(hedef?.isId);
      if (hedef && !hedef.serit) gecmisiYukle();
      else cizilecek();
    },
    mesaj(mesaj) {
      if (mesaj.isId === hedef?.isId) { akisiAl(mesaj); return; }
      const olaylar = artalan.get(mesaj.isId) || [];
      olaylar.push(mesaj);
      if (olaylar.length > 100) olaylar.shift();
      artalan.set(mesaj.isId, olaylar);
      if (artalan.size > 12) artalan.delete(artalan.keys().next().value);
    },
    durum,
    gorunur() {
      durumuYaz();
      if (hedef?.serit) gunluguYukle();
      if (!panel.hidden) {
        if (!kararOdaginiUygula() && altta) requestAnimationFrame(() => { if (!bekleyenOdak && altta) sonunaGit(); });
      }
    },
    yenile: () => gecmisiYukle(),
    sessizGuncelle: (simdi) => sessizYaz(simdi),
  };
}
