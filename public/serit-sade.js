// Arka plan şerit işlerinin (GPT / Gemini) sade, günlük dil görünümü.
// Ham günlük yalnız "Ayrıntılar" açıkken gösterilir; bilinmeyen hiçbir veri uydurulmaz.
import { modelKunyesi } from './sohbet-tur.js';
import { kritikPencere } from './is-durumu.js';

const SAAT_BICIMI = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const AJAN_ADLARI = { claude: 'Claude', gpt: 'GPT', neon: 'Gemini', gemini: 'Gemini' };

const SERIT_SOZLUK = {
  sema: 'şema', tuketim: 'tüketim', ui: 'arayüzü', sunucu: 'sunucusu',
  kaynak: 'kaynak', iletim: 'iletim', arama: 'arama', kurtarma: 'kurtarma',
  sade: 'sade görünüm', simge: 'simge', fikir: 'fikir', veri: 'verisi',
  analiz: 'analiz', panel: 'panel', arayuz: 'arayüz', gorunum: 'görünüm',
  guvenlik: 'güvenlik', duzelt: 'düzeltme', oturum: 'oturum', sohbet: 'sohbet',
  gorev: 'görev', proje: 'proje', kurulum: 'kurulum', hafiza: 'hafıza',
  ses: 'ses', motor: 'motor', urun: 'ürün', baskan: 'başkan', serit: 'şerit',
  denetim: 'denetim', temizlik: 'temizlik', test: 'test', hiz: 'hız',
  icerik: 'içerik', baslik: 'başlık', yuzey: 'yüzey', dugme: 'düğme',
  bilgi: 'bilgi', rapor: 'rapor', acik: 'açık', dikte: 'dikte', devam: 'devam',
};

const TALIMAT_RE = /^(?:(?:Önce|Once)\b.*\boku\b|GOAL\s*[:：]|HEDEF\s*[:：]|TASK\s*[:：]|GÖREV\s*[:：]|OWNS\s*[:：]|ŞERİT SÖZLEŞMESİ|Operatör istiyor\s*:|İş\s*:|Brief\s*[:：])/iu;
const YOL_RE = /(?:^|[\s,("'`])(?:\.orkestra|\.neon-lanes|\.codex-lanes|docs|src|public|test|scripts)[\\/][\w.-]+|[A-Za-z]:[\\/]\S+/u;
const HEDEF_RE = /^(?:#+\s*|\*\*)?(?:HEDEF|GOAL|TASK|GÖREV)\s*[:：]\s*(.+)$/iu;

function el(etiket, sinif = '', metin = '') {
  const d = document.createElement(etiket);
  if (sinif) d.className = sinif;
  if (metin !== '') d.textContent = metin;
  return d;
}

function dosyaAdi(yol) {
  return String(yol || '').split(/[\\/]/).filter(Boolean).at(-1) || String(yol || '');
}

/** Türkçe saat ekini son rakama göre seçer: 00:14'te, 00:20'de, 00:30'da, 00:05'te. */
export function saatBulunmaEki(saatMetni) {
  const m = String(saatMetni || '').match(/(\d{2})$/);
  if (!m) return "'de";
  const dk = Number(m[1]);
  if (dk === 0) return "'da";
  const birler = dk % 10;
  if (birler === 0) {
    const onlar = Math.floor(dk / 10);
    if (onlar === 1 || onlar === 3) return "'da";
    if (onlar === 4) return "'ta";
    return "'de";
  }
  const sert = birler === 3 || birler === 4 || birler === 5;
  const kalin = birler === 6 || birler === 9;
  if (kalin) return "'da";
  return sert ? "'te" : "'de";
}

function sureMetni(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const dk = Math.floor(ms / 60_000);
  if (dk < 1) return 'az önce';
  if (dk < 60) return `${dk} dk`;
  const sa = Math.floor(dk / 60);
  const kalan = dk % 60;
  return kalan > 0 ? `${sa} sa ${kalan} dk` : `${sa} sa`;
}

/** Talimat gibi duran eski/ham başlıkları istemci tarafında da insan diline çevirir. */
export function seritBaslikTemizle(baslik, id) {
  const ham = String(baslik || '').split('\n')[0].trim();
  const onek = HEDEF_RE.exec(ham);
  if (onek?.[1]) {
    const temiz = onek[1].replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
    const cumleSonu = temiz.search(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9"“])/u);
    const kisa = (cumleSonu > 8 ? temiz.slice(0, cumleSonu) : temiz).replace(/[.:\s]+$/u, '');
    if (kisa && !TALIMAT_RE.test(kisa) && !YOL_RE.test(kisa)) {
      return kisa.length > 70 ? kisa.slice(0, 69).trimEnd() + '…' : kisa;
    }
  }
  if (ham && ham !== id && !TALIMAT_RE.test(ham) && !YOL_RE.test(ham) && !/\b(?:Önce|Once)\b.{1,160}\boku\b/iu.test(ham)) {
    return ham.length > 70 ? ham.slice(0, 69).trimEnd() + '…' : ham;
  }
  if (id) {
    const parca = String(id).trim().replace(/^(?:gpt|neon|gemini|claude)-/i, '').replace(/-\d{2,}$/, '');
    const kelimeler = parca.split(/[-_.]+/).filter(Boolean)
      .filter((k, i, dizi) => !(i === dizi.length - 1 && /^\d+$/.test(k) && dizi.length > 1));
    if (kelimeler.length) {
      const birlesik = kelimeler.map((k) => SERIT_SOZLUK[k.toLowerCase()] ?? k.toLowerCase()).join(' ').trim();
      if (birlesik) return birlesik[0].toLocaleUpperCase('tr-TR') + birlesik.slice(1);
    }
  }
  return 'Arka iş';
}

export function seritKotaMi(is) {
  return Boolean(is && (is.durum === 'kota' || is.cikis === 9));
}

function limitAcilisSaati(ajan, limitler, simdi) {
  if (!limitler || typeof limitler !== 'object') return '';
  const anahtar = ajan === 'gemini' ? 'neon' : ajan;
  const lim = limitler[anahtar] ?? limitler[ajan];
  if (!lim || typeof lim !== 'object') return '';
  const dolu = kritikPencere(lim).dolu;
  const adaylar = dolu ? [dolu] : [lim.bes, lim.hafta];
  for (const pencere of adaylar) {
    if (typeof pencere?.sifir !== 'string') continue;
    const ms = Date.parse(pencere.sifir);
    if (Number.isFinite(ms) && ms > simdi) {
      const saat = SAAT_BICIMI.format(ms);
      return `${saat}${saatBulunmaEki(saat)}`;
    }
  }
  return '';
}

/** Tek cümlelik durum özeti: bilinmeyen bilgi uydurulmaz. */
export function seritDurumCumlesi(is, limitler, simdi = Date.now()) {
  if (!is) return '';
  if (seritKotaMi(is)) {
    const acilis = limitAcilisSaati(is.ajan, limitler, simdi);
    return acilis ? `Limit doldu, ${acilis} açılıyor` : 'Limit doldu';
  }
  const basMs = Date.parse(is.basladi);
  if (is.durum === 'calisiyor') {
    const gecen = Number.isFinite(basMs) ? sureMetni(Math.max(0, simdi - basMs)) : '';
    return gecen ? `Çalışıyor, ${gecen}` : 'Çalışıyor';
  }
  if (is.durum === 'tamam') {
    const bitMs = Date.parse(is.bitti || '');
    const sure = Number.isFinite(basMs) && Number.isFinite(bitMs) && bitMs >= basMs
      ? sureMetni(bitMs - basMs)
      : '';
    return sure && sure !== 'az önce' ? `Bitti · ${sure}` : 'Bitti';
  }
  if (is.durum === 'ihlal') return 'Yetki alanı dışına yazdı';
  if (is.durum === 'durduruldu') return 'Durduruldu';
  if (is.durum === 'yarida') return 'Yarıda kaldı';
  if (is.durum === 'hata') return 'Hata ile durdu';
  if (is.durum === 'kapali') return 'Kapandı';
  return 'Beklemede';
}

export function seritDurumTonu(is) {
  if (!is) return 'notr';
  if (seritKotaMi(is) || is.durum === 'ihlal' || is.durum === 'yarida') return 'amber';
  if (is.durum === 'tamam') return 'tamam';
  if (is.durum === 'hata') return 'hata';
  if (is.durum === 'calisiyor') return 'calisiyor';
  return 'notr';
}

/** Ham günlük satırlarını günlük Türkçe tek bir özet cümlesine çevirir; tanınmazsa boş döner. */
export function seritSonAdimiOzetle(satirlar, secenek = {}) {
  if (!Array.isArray(satirlar) || !satirlar.length) return '';
  const dogrulanmisBos = Array.isArray(secenek?.degisen) && secenek.degisen.length === 0;

  const degisenDosyalar = [];
  const dosyaEkle = (ham) => {
    const ad = dosyaAdi(String(ham || '').replace(/^["'`]|["'`]$/g, ''));
    if (ad && ad.length <= 60 && !degisenDosyalar.includes(ad)) degisenDosyalar.push(ad);
  };

  let sonTest = '';
  let sonTurKontrol = '';
  let sonDuzenleme = false;
  let sonOkuma = false;
  let kotaGordu = false;

  for (let i = satirlar.length - 1; i >= 0; i--) {
    const s = String(satirlar[i] || '').trim();
    if (!s) continue;

    if (!kotaGordu && /usage limit|rate limit|quota exceeded|RESOURCE_EXHAUSTED|CODEX USAGE LIMIT|429 Too Many/i.test(s)) {
      kotaGordu = true;
    }

    // Vitest / test sonuç satırı
    if (!sonTest) {
      const mTest = /\bTests?\s+(?:(\d+)\s+failed\s*\|\s*)?(\d+)\s+passed/i.exec(s);
      if (mTest) {
        const kalan = Number(mTest[1] || 0);
        const gecen = Number(mTest[2] || 0);
        sonTest = kalan > 0
          ? `Test çalıştırdı: ${kalan} test kaldı, ${gecen} test geçti`
          : `Test çalıştırdı: ${gecen} test geçti`;
        continue;
      }
      const mFail = /\bTests?\s+(\d+)\s+failed/i.exec(s);
      if (mFail) {
        sonTest = `Test çalıştırdı: ${mFail[1]} test kaldı`;
        continue;
      }
      const mFiles = /\bTest Files\s+(?:(\d+)\s+failed\s*\|\s*)?(\d+)\s+passed/i.exec(s);
      if (mFiles) {
        const kalan = Number(mFiles[1] || 0);
        const gecen = Number(mFiles[2] || 0);
        sonTest = kalan > 0
          ? `Test çalıştırdı: ${kalan} dosya kaldı, ${gecen} dosya geçti`
          : `Test çalıştırdı: ${gecen} test dosyası geçti`;
        continue;
      }
    }

    if (!sonTurKontrol) {
      if (/error TS\d+/i.test(s)) {
        sonTurKontrol = 'Tür denetimi çalıştırdı: hata bulundu';
        continue;
      }
      if (/\btsc\b.*--noEmit/i.test(s)) {
        sonTurKontrol = 'Tür denetimi çalıştırdı';
        continue;
      }
    }

    // Dosya değişikliği
    const mPatch = /^(?:\*\*\*\s+(?:Update|Add|Delete)\s+File:\s+|apply_patch\s+|(?:Edit|Write|edit_file|write_file)\s*[·:]?\s+)([^\s]+)/i.exec(s);
    if (mPatch?.[1]) {
      dosyaEkle(mPatch[1]);
      sonDuzenleme = true;
      continue;
    }
    if (/^diff --git a\/\S+\s+b\/\S+/.test(s)) {
      sonOkuma = true;
      continue;
    }

    if (!sonTest && /\b(?:vitest|npm (?:run )?(?:test|verify))\b/i.test(s)) {
      sonTest = 'Test çalıştırdı';
      continue;
    }
    if (!sonOkuma && /\b(?:read_file|Get-Content|Select-String|rg\s|grep\s|Read\s·|Glob\s·|git\s+diff)\b/i.test(s)) {
      sonOkuma = true;
    }
  }

  const adimlar = [];
  if (sonDuzenleme && !dogrulanmisBos) {
    adimlar.push(degisenDosyalar.length
      ? `Dosya değiştirdi (${degisenDosyalar.slice(0, 3).join(', ')}${degisenDosyalar.length > 3 ? ` +${degisenDosyalar.length - 3}` : ''})`
      : 'Dosya değiştirdi');
  }
  if (sonTest) adimlar.push(sonTest);
  else if (sonTurKontrol) adimlar.push(sonTurKontrol);
  if (!adimlar.length && kotaGordu) return 'Kullanım limiti doldu, çalışma durdu';
  if (!adimlar.length && sonOkuma) return 'Proje dosyalarını inceledi';
  return adimlar.join(' · ');
}

function kimYapiyorBilgisi(is, katalogAdi) {
  const kunye = modelKunyesi({ model: is?.model, ajan: is?.ajan, efor: is?.efor }, katalogAdi);
  const saglayici = AJAN_ADLARI[is?.ajan] || 'Ajan';
  const ajan = kunye.ajan || (is?.ajan === 'neon' ? 'gemini' : is?.ajan);
  const ad = kunye.ad
    ? (kunye.ad.toLowerCase().includes(saglayici.toLowerCase()) ? kunye.ad : `${saglayici} · ${kunye.ad}`)
    : saglayici;
  return { ajan, ad, efor: kunye.efor || '' };
}

const seritDurum = new WeakMap();

/**
 * Şerit işi için sade özet görünümünü `hedefEl` içine yazar.
 * Tüm kullanıcı/sunucu metinleri `textContent` ile basılır.
 */
export function seritSadeYaz(hedefEl, {
  is,
  satirlar = [],
  raporMetin = '',
  limitler,
  katalogAdi,
  raporOzetiFn,
  yollariSadelestirFn,
  bicimle,
  ayrintiAcik = false,
  simdi = Date.now(),
}) {
  if (!hedefEl) return;
  if (!is) {
    seritDurum.delete(hedefEl);
    hedefEl.hidden = true;
    hedefEl.replaceChildren();
    return;
  }

  const kim = kimYapiyorBilgisi(is, katalogAdi);
  const ton = seritDurumTonu(is);
  const durumMetin = seritDurumCumlesi(is, limitler, simdi);
  const sonAdim = seritSonAdimiOzetle(satirlar, { degisen: is.degisen });
  const degisen = Array.isArray(is.degisen) ? is.degisen.filter(Boolean) : [];
  const temizle = typeof yollariSadelestirFn === 'function' ? yollariSadelestirFn : (m) => String(m || '');
  const raporParca = raporMetin && typeof raporOzetiFn === 'function' ? raporOzetiFn(raporMetin) : undefined;
  const ozetMetin = raporParca?.ozet
    || (raporMetin ? temizle(raporMetin) : '')
    || (is.ozet ? temizle(is.ozet) : '');
  const raporVar = Boolean(ozetMetin && raporMetin && raporParca);
  const ipucuVar = !ozetMetin && !sonAdim && !degisen.length && is.durum === 'calisiyor';
  const notVar = satirlar.length > 0 && !ayrintiAcik;

  const imza = JSON.stringify({
    id: is.id ?? '',
    kim,
    ton,
    durumMetin,
    sonAdim,
    degisen,
    ozetMetin,
    raporMetin: raporVar ? raporMetin : '',
    ipucuVar,
    notVar,
  });

  const onceki = seritDurum.get(hedefEl);
  if (onceki && onceki.imza === imza && !hedefEl.hidden && hedefEl.firstElementChild) {
    return;
  }

  hedefEl.hidden = false;

  const kart = el('section', 'serit-ozet-yuzey');
  kart.setAttribute('aria-label', 'Arka iş özeti');

  // 1) Kim yapıyor + tek cümle durum
  const ust = el('div', 'serit-ozet-ust');
  const kimEl = el('div', 'serit-ozet-kim');
  const nokta = el('span', 'serit-nokta');
  if (kim.ajan) nokta.dataset.ajan = kim.ajan;
  nokta.setAttribute('aria-hidden', 'true');
  kimEl.append(nokta, el('strong', 'serit-ozet-ajan', kim.ad));
  if (kim.efor) kimEl.append(el('span', 'serit-ozet-efor', kim.efor));

  const durumSatir = el('p', 'serit-ozet-durum');
  durumSatir.dataset.ton = ton;
  const durumNokta = el('span', 'serit-durum-nokta');
  durumNokta.dataset.ton = ton;
  durumNokta.setAttribute('aria-hidden', 'true');
  durumSatir.append(durumNokta, document.createTextNode(durumMetin));

  ust.append(kimEl, durumSatir);
  kart.append(ust);

  // 2) Kısa bilgi satırları: son yapılan + değişen dosya sayısı
  const bilgiListe = el('dl', 'serit-ozet-bilgi');
  const satirEkle = (etiket, deger) => {
    if (!deger) return;
    const grup = el('div', 'serit-ozet-satir');
    grup.append(el('dt', '', etiket), el('dd', '', deger));
    bilgiListe.append(grup);
  };

  satirEkle('Son yapılan', sonAdim);

  if (degisen.length > 0) {
    const adlar = degisen.slice(0, 4).map(dosyaAdi).join(', ');
    const ek = degisen.length > 4 ? ` ve ${degisen.length - 4} dosya daha` : '';
    satirEkle('Değişen dosyalar', `${degisen.length} dosya (${adlar}${ek})`);
  }

  if (bilgiListe.children.length > 0) kart.append(bilgiListe);

  // 3) Rapor varsa sade özet (yoksa defterdeki kısa özet)
  let yeniKayit = { isId: is.id ?? '', imza, tam: null, tamIc: null, raporMetin: '', bicimle };
  if (ozetMetin) {
    const ozetBolum = el('div', 'serit-ozet-rapor');
    ozetBolum.append(el('h3', 'serit-ozet-baslik', 'Özet'));
    const govde = el('div', 'serit-ozet-metin');
    if (typeof bicimle === 'function') govde.append(bicimle(ozetMetin));
    else govde.append(el('p', '', ozetMetin));
    ozetBolum.append(govde);

    if (raporVar) {
      let tam;
      let ic;
      if (onceki && onceki.isId === (is.id ?? '') && onceki.tam && onceki.tamIc) {
        tam = onceki.tam;
        ic = onceki.tamIc;
        const raporDegisti = onceki.raporMetin !== raporMetin;
        onceki.isId = is.id ?? '';
        onceki.imza = imza;
        onceki.raporMetin = raporMetin;
        onceki.bicimle = bicimle;
        tam.__aramaIcerik = raporMetin;
        yeniKayit = onceki;
        if (raporDegisti) {
          ic.replaceChildren();
          if (tam.open) {
            if (typeof bicimle === 'function') ic.append(bicimle(raporMetin));
            else ic.append(el('p', '', raporMetin));
          }
        }
      } else {
        tam = el('details', 'sohbet-rapor-tam');
        ic = el('div', 'sohbet-baskan');
        tam.__aramaIcerik = raporMetin;
        tam.append(el('summary', '', 'Ayrıntılı rapor'), ic);
        yeniKayit = { isId: is.id ?? '', imza, tam, tamIc: ic, raporMetin, bicimle };
        tam.addEventListener('toggle', () => {
          if (tam.open && !ic.hasChildNodes()) {
            const fn = yeniKayit.bicimle;
            const metin = yeniKayit.raporMetin;
            if (typeof fn === 'function') ic.append(fn(metin));
            else ic.append(el('p', '', metin));
          }
        });
      }
      ozetBolum.append(tam);
    }
    kart.append(ozetBolum);
  } else if (ipucuVar) {
    kart.append(el('p', 'serit-ozet-ipucu', 'İş çalışıyor; adımlar geldikçe burada sade özeti görünür.'));
  }

  // 4) Ham günlük yalnız "Ayrıntılar" açıkken görünür — kullanıcıya sakin bilgi notu
  if (notVar) {
    kart.append(el('p', 'serit-ozet-not', 'Teknik günlük gizli. Görmek için üstteki Ayrıntılar düğmesini açabilirsin.'));
  }

  hedefEl.replaceChildren(kart);
  seritDurum.set(hedefEl, yeniKayit);
}
