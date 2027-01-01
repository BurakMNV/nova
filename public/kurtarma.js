// Takılan iş, unutulan onay ve cevaplanmış karar kurtarma yardımcıları.
// Otomatik durdurma ya da tekrar deneme yapmaz; sakin, tek satır bilgi verir.

export const SESSIZ_ESIK_MS = 3 * 60_000;
export const UNUTULAN_ONAY_ESIK_MS = 15 * 60_000;
export const UNUTULAN_ONAY_DEPO = 'orkestra-unutulan-onay-v1';

const UZUN_KOMUT_DESEN = /\b(test|vitest|jest|pytest|build|derle|tsc|vite|webpack|cargo|gradle|npm|pnpm|yarn|playwright|puppeteer)\b/iu;

export function aracEtiketi(arac) {
  const ad = String(arac?.ad || '').trim();
  if (/^(?:Bash|PowerShell|Command|Shell|Terminal)$/i.test(ad)) return 'Komut';
  if (/^(?:Agent|Task)$/i.test(ad)) return 'Yardımcı ajan';
  if (/^(?:WebFetch|WebSearch)$/i.test(ad)) return 'Web aracı';
  if (/^(?:Read|Edit|MultiEdit|Write|NotebookEdit|NotebookRead|Grep|Glob)$/i.test(ad)) return 'Dosya işlemi';
  const metin = `${arac?.ozet || ''} ${typeof arac?.girdi === 'string' ? arac.girdi : ''}`;
  if (UZUN_KOMUT_DESEN.test(metin)) return 'Komut';
  const mcp = /^mcp__(.+?)__(.+)$/i.exec(ad);
  if (mcp) return /browser|chrome/i.test(mcp[1]) ? 'Tarayıcı' : 'Bağlı araç';
  return ad ? 'Araç' : 'Komut';
}

export function surenAracBul(etkinlik) {
  if (!Array.isArray(etkinlik) || !etkinlik.length) return null;
  for (let i = etkinlik.length - 1; i >= 0; i--) {
    const olay = etkinlik[i];
    if (!olay) continue;
    if (olay.tur === 'operator' || olay.tur === 'sonuc') return null;
    if (olay.tur === 'arac' && olay.arac?.durum === 'calisiyor') return olay;
  }
  return null;
}

export function sonEtkinlikZamani(is, ek = {}) {
  let enYeni = NaN;
  const al = (ms) => {
    if (Number.isFinite(ms) && (!Number.isFinite(enYeni) || ms > enYeni)) enYeni = ms;
  };
  if (Number.isFinite(ek.sonOlayMs)) al(ek.sonOlayMs);
  if (is?.sonHareket) al(Date.parse(is.sonHareket));
  const liste = Array.isArray(ek.etkinlik) ? ek.etkinlik : (Array.isArray(is?.etkinlik) ? is.etkinlik : []);
  for (const olay of liste) {
    if (olay?.t) al(Date.parse(olay.t));
  }
  if (!Number.isFinite(enYeni) && ek.basladiYedek && is?.basladi) al(Date.parse(is.basladi));
  return enYeni;
}

/**
 * Çalışan iş 3 dakikadır olay vermiyorsa sakin tek satır kurtarma bilgisi döndürür.
 * Olay yeni gelmişse null döner (satır kendiliğinden kalkar).
 */
export function sessizIsDurumu(is, simdi = Date.now(), ek = {}) {
  if (!is || is.durum !== 'calisiyor') return null;
  const esikMs = Number.isFinite(ek.esikMs) ? ek.esikMs : SESSIZ_ESIK_MS;
  const sonMs = sonEtkinlikZamani(is, ek);
  if (!Number.isFinite(sonMs)) return null;
  const sessizMs = simdi - sonMs;
  if (sessizMs < esikMs) return null;

  const liste = Array.isArray(ek.etkinlik) ? ek.etkinlik : (Array.isArray(is.etkinlik) ? is.etkinlik : []);
  const aracOlay = surenAracBul(liste);
  if (aracOlay?.arac) {
    const aracBasMs = aracOlay.t ? Date.parse(aracOlay.t) : sonMs;
    const refMs = Number.isFinite(aracBasMs) ? Math.min(aracBasMs, sonMs) : sonMs;
    const dk = Math.max(1, Math.floor((simdi - refMs) / 60_000));
    const etiket = aracEtiketi(aracOlay.arac);
    return {
      tur: 'arac',
      dakika: dk,
      aracAd: etiket,
      aracOzet: String(aracOlay.arac.ozet || ''),
      metin: `${etiket} ${dk} dk'dır çalışıyor`,
    };
  }

  const dk = Math.max(1, Math.floor(sessizMs / 60_000));
  return {
    tur: 'sessiz',
    dakika: dk,
    aracAd: '',
    aracOzet: '',
    metin: `${dk} dk'dır ses yok`,
  };
}

function depoOku(depo, anahtar) {
  if (!depo?.getItem) return [];
  try {
    const ham = depo.getItem(anahtar);
    const veri = ham ? JSON.parse(ham) : [];
    return Array.isArray(veri) ? veri.filter((id) => typeof id === 'string' && id) : [];
  } catch {
    return [];
  }
}

function depoYaz(depo, anahtar, kimlikler) {
  if (!depo?.setItem) return;
  try {
    depo.setItem(anahtar, JSON.stringify(kimlikler));
  } catch { /* Depo kapalıysa bellek içi izleme sürer. */ }
}

/**
 * "Senden bekleniyor" 15 dk cevapsız kalırsa BİR KEZ masaüstü bildirimi tetikler.
 * Tekrar etmez (yeniden bağlanınca ve sayfa yenilenince de), sesle okunmaz.
 */
export function unutulanOnayTakipcisi({
  gonder,
  depo,
  esikMs = UNUTULAN_ONAY_ESIK_MS,
  anahtar = UNUTULAN_ONAY_DEPO,
  enCok = 200,
} = {}) {
  const sekmeId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const bildirilen = new Set(depoOku(depo, anahtar).slice(-enCok));

  function senkronla() {
    for (const id of depoOku(depo, anahtar).slice(-enCok)) {
      bildirilen.add(id);
    }
    while (bildirilen.size > enCok) {
      bildirilen.delete(bildirilen.values().next().value);
    }
  }

  function kilitBirak(kilitAnahtar) {
    if (!depo) return;
    try {
      if (depo.getItem?.(kilitAnahtar) !== sekmeId) return;
      if (typeof depo.removeItem === 'function') depo.removeItem(kilitAnahtar);
      else depo.setItem?.(kilitAnahtar, '');
    } catch { /* yoksay */ }
  }

  function sahiplen(id) {
    senkronla();
    if (bildirilen.has(id)) return false;
    const kilitAnahtar = `${anahtar}:kilit:${id}`;
    if (depo?.getItem && depo?.setItem) {
      try {
        if (depo.getItem(kilitAnahtar)) return false;
        depo.setItem(kilitAnahtar, sekmeId);
        if (depo.getItem(kilitAnahtar) !== sekmeId) return false;
      } catch { /* Depo kapalıysa bellek içi izleme sürer. */ }
    }
    bildirilen.add(id);
    while (bildirilen.size > enCok) {
      bildirilen.delete(bildirilen.values().next().value);
    }
    depoYaz(depo, anahtar, [...bildirilen]);
    return true;
  }

  function geriAl(id) {
    bildirilen.delete(id);
    const kilitAnahtar = `${anahtar}:kilit:${id}`;
    if (depo?.setItem) {
      const kalan = depoOku(depo, anahtar).filter((x) => x !== id);
      depoYaz(depo, anahtar, kalan);
    }
    kilitBirak(kilitAnahtar);
  }

  function kontrol(bekleyenler, simdi = Date.now()) {
    senkronla();
    const gonderilen = [];
    for (const oge of bekleyenler || []) {
      const id = typeof oge?.id === 'string' ? oge.id : '';
      if (!id || bildirilen.has(id)) continue;
      const ilkMs = Date.parse(oge.ilkT);
      if (!Number.isFinite(ilkMs) || simdi - ilkMs < esikMs) continue;
      const dk = Math.max(1, Math.floor((simdi - ilkMs) / 60_000));
      const proje = String(oge.proje || '').split(/[\\/]/).filter(Boolean).at(-1) || '';
      const baslikMetin = String(oge.baslik || 'Bekleyen karar').trim();
      const govde = `${baslikMetin}${proje ? ' — ' + proje : ''} (${dk} dk'dır bekliyor)`;
      const bilgi = {
        id,
        dakika: dk,
        baslik: 'Onay bekliyor',
        govde,
        tag: 'unutulan-onay:' + id,
      };
      if (!sahiplen(id)) continue;
      let gitti = false;
      try {
        gitti = gonder ? gonder(oge, bilgi) !== false : true;
      } catch {
        gitti = false;
      }
      if (gitti) {
        kilitBirak(`${anahtar}:kilit:${id}`);
        gonderilen.push({ oge, bilgi });
      } else {
        geriAl(id);
      }
    }
    return gonderilen;
  }

  return {
    kontrol,
    bildirildiMi: (id) => {
      senkronla();
      return bildirilen.has(id);
    },
    bildirilenSayisi: () => {
      senkronla();
      return bildirilen.size;
    },
  };
}

const KARAR_SONUC = {
  onaylandi: { etiket: 'Onaylandı', ton: 'tamam' },
  duzeltildi: { etiket: 'Düzeltme istendi', ton: 'uyari' },
  verildi: { etiket: 'İzin verildi', ton: 'tamam' },
  reddedildi: { etiket: 'Reddedildi', ton: 'hata' },
  cevaplandi: { etiket: 'Yanıtlandı', ton: 'tamam' },
  tamam: { etiket: 'Yanıtlandı', ton: 'tamam' },
  hata: { etiket: 'İptal edildi', ton: 'hata' },
};

function tekSatirKisa(metin, ust = 72) {
  const temiz = String(metin || '').replace(/\s+/g, ' ').trim();
  return temiz.length > ust ? temiz.slice(0, ust - 1) + '…' : temiz;
}

/**
 * Cevaplanan plan, izin veya soru kartının tek satırlık katlı özetini üretir.
 */
export function cevaplanmisKararOzeti(olay, { kararKapali = false } = {}) {
  if (!olay) return null;
  if (olay.tur === 'plan' && olay.plan) {
    if (olay.plan.durum === 'bekliyor' && !kararKapali) return null;
    const sonuc = KARAR_SONUC[olay.plan.durum] || { etiket: 'Çözüldü', ton: 'tamam' };
    const adim = olay.plan.bolumler?.length ? `${olay.plan.bolumler.length} adım` : tekSatirKisa(olay.metin, 60);
    return {
      turEtiket: 'Plan',
      durumEtiket: sonuc.etiket,
      ton: sonuc.ton,
      detayMetin: adim,
      tekSatir: ['Plan', sonuc.etiket, adim].filter(Boolean).join(' · '),
    };
  }
  if (olay.tur === 'izin' && olay.izin) {
    if (olay.izin.durum === 'bekliyor' && !kararKapali) return null;
    const sonuc = KARAR_SONUC[olay.izin.durum] || { etiket: 'Çözüldü', ton: 'tamam' };
    const ozet = tekSatirKisa([olay.arac?.ad, olay.arac?.ozet].filter(Boolean).join(' · ') || olay.metin, 64);
    return {
      turEtiket: 'Araç izni',
      durumEtiket: sonuc.etiket,
      ton: sonuc.ton,
      detayMetin: ozet,
      tekSatir: ['Araç izni', sonuc.etiket, ozet].filter(Boolean).join(' · '),
    };
  }
  if (olay.tur === 'arac' && olay.arac?.ad === 'AskUserQuestion' && olay.arac.durum !== 'calisiyor') {
    const sonuc = KARAR_SONUC[olay.arac.durum] || { etiket: 'Yanıtlandı', ton: 'tamam' };
    const ozet = tekSatirKisa(olay.arac.cikti || olay.arac.ozet || olay.metin, 64);
    return {
      turEtiket: 'Soru',
      durumEtiket: sonuc.etiket,
      ton: sonuc.ton,
      detayMetin: ozet,
      tekSatir: ['Soru', sonuc.etiket, ozet].filter(Boolean).join(' · '),
    };
  }
  return null;
}

export function soruCevabiOzeti(bekleyen, cevaplar) {
  const maddeler = [];
  for (const soru of bekleyen?.sorular || []) {
    const yanit = cevaplar?.[soru.question] || '';
    if (!yanit) continue;
    maddeler.push({
      baslik: soru.header || '',
      soru: soru.question,
      yanit,
    });
  }
  const ilk = maddeler[0];
  const ozet = ilk
    ? tekSatirKisa(maddeler.map((m) => (m.baslik ? `${m.baslik}: ${m.yanit}` : m.yanit)).join(' · '), 72)
    : tekSatirKisa(Object.values(cevaplar || {}).filter(Boolean).join(' · '), 72);
  return {
    turEtiket: 'Soru',
    durumEtiket: 'Yanıtlandı',
    ton: 'tamam',
    maddeler,
    tekSatir: ['Soru', 'Yanıtlandı', ozet].filter(Boolean).join(' · '),
  };
}
