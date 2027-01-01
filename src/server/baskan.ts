// Değişken başkan, ortak kota havuzu ve 4 çalışma modu.
// Saf fonksiyonlar: dosya okumaz, iş başlatmaz. Kalıcı ayar ve başarı sayıları BaskanKaynagi'nda.
//
// Akış (LiteLLM yönlendiricisindeki gibi önce eleme, sonra sıralama):
// 1) Eleme: istenen ajan, kotası dolu havuz, panelde olmayan model, ek ücretli model (kapalıysa).
// 2) Sıralama moda göre:
//    otomatik  → işi yapabilecek modeller arasında fayda önce; faydası yakın olanlardan ucuzu
//                (RouteLLM/EquiRouter'daki "pahalı modele gereksiz kayma" sorununa karşı).
//    ekonomik  → işi yapabilecek en ucuz model; kotası bol havuz önce.
//    kalite    → en güçlü model; eşitlikte kotası bol havuz.
//    manuel    → Nova seçmez, panelde seçili model kullanılır.
// Başarı oranı (ajan × iş türü) puana küçük bir pay olarak girer; az veride etkisi küçük kalır.
import type { ModelAjani, ModelGrubu } from '../shared/model.ts';

export const CALISMA_MODLARI = ['otomatik', 'ekonomik', 'kalite', 'manuel'] as const;
export type CalismaModu = (typeof CALISMA_MODLARI)[number];
export const MOD_ADI: Record<CalismaModu, string> = {
  otomatik: 'Otomatik', ekonomik: 'Ekonomik', kalite: 'Maksimum kalite', manuel: 'Manuel',
};

export interface BaskanAyari {
  mod: CalismaModu;
  /** Ek ücretli API modelleri; varsayılan kapalı. */
  ucretliApi: boolean;
  /** Abonelik dışında para ödenen modeller (id ya da id başı, ör. "gemini-api-"). */
  ucretliModeller: string[];
}
export const BASKAN_VARSAYILAN: BaskanAyari = { mod: 'otomatik', ucretliApi: false, ucretliModeller: [] };

export type IsTuru = 'kod' | 'arastirma' | 'plan' | 'yazi';
export type Karmasiklik = 'basit' | 'orta' | 'buyuk';
/** 1 hafif (mini, haiku, flash-lite) · 2 orta (sonnet, flash) · 3 güçlü (opus, pro, high). */
export type Seviye = 1 | 2 | 3;

const AJAN_ADI: Record<ModelAjani, string> = { claude: 'Claude', gpt: 'Codex', gemini: 'Gemini' };
const LIMIT_ANAHTARI: Record<ModelAjani, string> = { claude: 'claude', gpt: 'gpt', gemini: 'gemini' };
/** Göreli kota tüketimi: güçlü model aynı işte hafif modelin kabaca 8 katını yer. */
const MALIYET: Record<Seviye, number> = { 1: 1, 2: 3, 3: 8 };
const GEREKLI: Record<Karmasiklik, Seviye> = { basit: 1, orta: 2, buyuk: 3 };
const TUR_USTASI: Record<IsTuru, ModelAjani> = { kod: 'gpt', arastirma: 'gemini', plan: 'claude', yazi: 'claude' };

/** Türkçe karakterleri ve işaretleri atar. yonlendirici.ts'deki sade() ile aynı. */
function sade(metin: string): string {
  return String(metin ?? '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function modelSeviyesi(id: string): Seviye {
  const m = id.toLowerCase();
  if (/(?:^|[-_.])(?:nano|mini|lite|haiku|small|low|tiny)(?:$|[-_.\d])/.test(m) || /flash-?lite/.test(m)) return 1;
  if (/(?:^|[-_.])(?:sonnet|flash|medium|mid)(?:$|[-_.\d])/.test(m)) return 2;
  return 3;
}

export function isTuruBul(metin: string): IsTuru {
  const q = sade(metin);
  if (/\b(?:kodla\w*|kodu\w*|hata\w*|debug\w*|bug\w*|test\w*|refactor\w*|typescript|javascript|python|api|bilesen\w*|fonksiyon\w*|derle\w*|build|commit\w*|endpoint\w*)\b/.test(q)) return 'kod';
  if (/\b(?:arastir\w*|karsilastir\w*|kaynaklari|literatur\w*|pazar analiz\w*|gorsel analiz\w*|rakip\w*|incele\w* ve raporla)\b/.test(q)) return 'arastirma';
  if (/\b(?:yaz\w*|metin\w*|slogan\w*|senaryo\w*|cevir\w*|ozetle\w*|e ?posta taslag\w*)\b/.test(q) && !/\b(?:plan\w*|mimari\w*)\b/.test(q)) return 'yazi';
  return 'plan';
}

export function karmasiklikBul(metin: string): Karmasiklik {
  const q = sade(metin);
  const kelime = q ? q.split(' ').length : 0;
  if (/\b(?:mimari\w*|tum (?:proje|sistem|uygulama)\w*|sistemi\w* (?:kur|tasarla)\w*|bastan (?:yaz|kur|tasarla)\w*|refactor\w*|yeniden yapilandir\w*|guvenlik denetim\w*|goc\w*|migration|olceklen\w*|cok adimli|paralel ajan\w*|altyapi\w*)\b/.test(q) || kelime > 120) {
    return 'buyuk';
  }
  if (/\b(?:duzelt\w*|degistir\w*|ekle\w*|kontrol et\w*|ozetle\w*|cevir\w*|yeniden adlandir\w*|bak|soyle\w*|nedir|nasil|kac|listele\w*|kisa\w*|tek satir\w*|yazim\w*)\b/.test(q) && kelime <= 25) {
    return 'basit';
  }
  return 'orta';
}

type LimitOzeti = { mod?: string; bes?: { kullanilan?: number; okunamadi?: boolean; sifir?: string; yenilendi?: boolean } | null; hafta?: { kullanilan?: number; okunamadi?: boolean; sifir?: string; yenilendi?: boolean } | null; okundu?: string };
export type Limitler = Partial<Record<string, LimitOzeti | undefined>>;

export interface HavuzKaydi {
  ajan: ModelAjani;
  ad: string;
  /** Kalan yüzde (5 saatlik ve haftalık pencerenin dar olanı). Okunamadıysa undefined: "bilinmiyor". */
  kalan?: number;
  /** En yakın yenilenme anı (ISO). */
  yenilenme?: string;
  durum: 'uygun' | 'dar' | 'dolu' | 'bilinmiyor';
}

/**
 * Ortak kota havuzu. Kotalar ajanlar arasında aktarılamaz; ama tek havuz gibi okunur.
 * Aynı aboneliği paylaşan modeller (ör. Opus ve Sonnet) ayrı sayılmaz: havuz ajan başına tektir.
 */
export function kotaHavuzu(limitler: Limitler | undefined): HavuzKaydi[] {
  return (['claude', 'gpt', 'gemini'] as const).map((ajan) => {
    const l = limitler?.[LIMIT_ANAHTARI[ajan]];
    const pencereler = [l?.bes, l?.hafta].filter((p): p is NonNullable<typeof p> => Boolean(p));
    const okunan = pencereler.filter((p) => !p.okunamadi && Number.isFinite(p.kullanilan));
    const ad = AJAN_ADI[ajan];
    if (l?.mod === 'DUR') return { ajan, ad, kalan: 0, durum: 'dolu', ...yenilenme(pencereler) };
    if (!l || !okunan.length) return { ajan, ad, durum: 'bilinmiyor', ...yenilenme(pencereler) };
    const kalan = Math.max(0, Math.min(100, 100 - Math.max(...okunan.map((p) => p.kullanilan ?? 0))));
    const durum = kalan <= 0 ? 'dolu' : kalan < 20 || l.mod === 'SIKI' ? 'dar' : 'uygun';
    return { ajan, ad, kalan: Math.round(kalan), durum, ...yenilenme(pencereler) };
  });
}

function yenilenme(pencereler: Array<{ kullanilan?: number; okunamadi?: boolean; sifir?: string; yenilendi?: boolean }>): { yenilenme?: string } {
  const aktif = pencereler.filter((p) => !p.yenilendi);
  const dolu = aktif.filter((p) => !p.okunamadi && Number.isFinite(p.kullanilan) && (p.kullanilan ?? 0) >= 95);
  if (dolu.length) {
    const anlar = dolu.map((p) => Date.parse(p.sifir ?? '')).filter(Number.isFinite);
    return anlar.length ? { yenilenme: new Date(Math.max(...anlar)).toISOString() } : {};
  }
  const anlar = aktif.map((p) => Date.parse(p.sifir ?? '')).filter(Number.isFinite);
  return anlar.length ? { yenilenme: new Date(Math.min(...anlar)).toISOString() } : {};
}

/** Ajan × iş türü başarı sayıları. */
export type BasariIstatistigi = Partial<Record<ModelAjani, Partial<Record<IsTuru, { basari: number; hata: number }>>>>;

/** Laplace düzeltmeli başarı oranı: veri yokken 0,5; az veride uçlara kaymaz. */
export function basariOrani(ist: BasariIstatistigi | undefined, ajan: ModelAjani, tur: IsTuru): number {
  const k = ist?.[ajan]?.[tur];
  return ((k?.basari ?? 0) + 1) / ((k?.basari ?? 0) + (k?.hata ?? 0) + 2);
}

export function ucretliMi(model: string, ayar: Pick<BaskanAyari, 'ucretliModeller'>): boolean {
  return ayar.ucretliModeller.some((on) => on && model.toLowerCase().startsWith(on.toLowerCase()));
}

export interface BaskanGirdisi {
  metin: string;
  gruplar: readonly ModelGrubu[];
  limitler?: Limitler;
  yuk?: Partial<Record<ModelAjani, number>>;
  ayar?: Partial<BaskanAyari>;
  istatistik?: BasariIstatistigi;
  /** Operatör bir model ajanı söylediyse yalnız o ajanın modelleri. */
  istenen?: ModelAjani;
}

export interface Aday {
  ajan: ModelAjani;
  model: string;
  ad: string;
  seviye: Seviye;
  puan: number;
  not: string;
}

export type BaskanKarari =
  | {
    tur: 'secim'; ajan: ModelAjani; model: string; mod: CalismaModu; isTuru: IsTuru;
    karmasiklik: Karmasiklik; seviye: Seviye; neden: string; adaylar: Aday[];
    /** Basit işte ayrı bir başkan oturumu açılmaz; iş doğrudan seçilen modele gider. */
    baskanGerekli: boolean;
  }
  | { tur: 'manuel'; mod: 'manuel'; isTuru: IsTuru; karmasiklik: Karmasiklik; neden: string }
  | { tur: 'model-yok'; mesaj: string; havuz: HavuzKaydi[] };

const KARMASIKLIK_ADI: Record<Karmasiklik, string> = { basit: 'basit iş', orta: 'orta iş', buyuk: 'büyük iş' };
const TUR_ADI: Record<IsTuru, string> = { kod: 'kod ve test', arastirma: 'araştırma', plan: 'planlama', yazi: 'yazı' };

export function ayarCoz(ham: Partial<BaskanAyari> | undefined): BaskanAyari {
  const mod = CALISMA_MODLARI.includes(ham?.mod as CalismaModu) ? ham!.mod! : BASKAN_VARSAYILAN.mod;
  return {
    mod,
    ucretliApi: ham?.ucretliApi === true,
    ucretliModeller: Array.isArray(ham?.ucretliModeller)
      ? ham!.ucretliModeller!.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()).slice(0, 40) : [],
  };
}

/** Görevi kimin yöneteceğini ve hangi modelin yapacağını seçer. */
export function baskanSec(g: BaskanGirdisi): BaskanKarari {
  const ayar = ayarCoz(g.ayar);
  const isTuru = isTuruBul(g.metin);
  const karmasiklik = karmasiklikBul(g.metin);
  const havuz = kotaHavuzu(g.limitler);
  if (ayar.mod === 'manuel' && !g.istenen) {
    return { tur: 'manuel', mod: 'manuel', isTuru, karmasiklik, neden: 'Manuel mod: panelde seçili model kullanılır' };
  }
  const gerekli = GEREKLI[karmasiklik];
  const havuzu = new Map(havuz.map((h) => [h.ajan, h]));
  const adaylar: Aday[] = [];
  for (const grup of g.gruplar) {
    if (g.istenen && grup.ajan !== g.istenen) continue;
    const h = havuzu.get(grup.ajan)!;
    if (h.durum === 'dolu') continue;
    const modeller = grup.modeller.length ? grup.modeller : [{ id: grup.varsayilan, ad: grup.varsayilan }];
    for (const m of modeller) {
      if (!ayar.ucretliApi && ucretliMi(m.id, ayar)) continue;
      const seviye = modelSeviyesi(m.id);
      const yeterli = seviye >= gerekli;
      // Fayda: seviye yeterliliği, iş türü ustalığı, geçmiş başarı. Bilinmeyen kota hafif cezalı.
      const fayda = (yeterli ? 10 : -6 * (gerekli - seviye))
        + (TUR_USTASI[isTuru] === grup.ajan ? 3 : 0)
        + (m.id === grup.varsayilan ? 0.5 : 0)
        + (basariOrani(g.istatistik, grup.ajan, isTuru) - 0.5) * 4;
      const kotaPayi = h.kalan === undefined ? 0 : (h.kalan - 50) / 25; // -2 … +2
      const yukCezasi = (g.yuk?.[grup.ajan] ?? 0) * 0.8 + (h.durum === 'dar' ? 2 : 0) + (h.durum === 'bilinmiyor' ? 0.5 : 0);
      let puan: number;
      if (ayar.mod === 'ekonomik') puan = (yeterli ? 20 : fayda) - MALIYET[seviye] * 1.5 + kotaPayi * 1.5 - yukCezasi + fayda * 0.1;
      else if (ayar.mod === 'kalite') puan = seviye * 10 + fayda + kotaPayi * 0.5 - yukCezasi;
      else puan = fayda + kotaPayi - yukCezasi; // otomatik: maliyet eşitlik bozucuda
      adaylar.push({
        ajan: grup.ajan, model: m.id, ad: m.ad, seviye, puan: Math.round(puan * 100) / 100,
        not: `${AJAN_ADI[grup.ajan]} · ${['', 'hafif', 'orta', 'güçlü'][seviye]} · kota ${h.kalan === undefined ? 'bilinmiyor' : '%' + h.kalan}`,
      });
    }
  }
  if (!adaylar.length) {
    return { tur: 'model-yok', havuz, mesaj: g.istenen
      ? `${AJAN_ADI[g.istenen]} kotası dolu ya da modeli yok.`
      : 'Uygun model yok: tüm kotalar dolu ya da ek ücretli modeller kapalı.' };
  }
  adaylar.sort((a, b) => b.puan - a.puan);
  const enIyi = adaylar[0]!;
  let secilen = enIyi;
  if (ayar.mod === 'otomatik') {
    // Faydası en iyiye 1,5 puan yakın olanlar eşdeğer sayılır; aralarında ucuz olan kazanır.
    const esdeger = adaylar.filter((a) => enIyi.puan - a.puan <= 1.5 && a.seviye >= gerekli);
    secilen = esdeger.sort((a, b) => MALIYET[a.seviye] - MALIYET[b.seviye] || b.puan - a.puan)[0] ?? enIyi;
  }
  const nedenler = [`${MOD_ADI[ayar.mod]} mod`, `${KARMASIKLIK_ADI[karmasiklik]}, ${TUR_ADI[isTuru]}`];
  if (karmasiklik === 'buyuk' && !g.istenen) {
    // Büyük işte başkan Claude olur: /orkestra ile işi alt görevlere böler, bağımsız parçaları
    // Codex ve Gemini şeritlerine paralel dağıtır. Kod işi de olsa kodu şeritler yazar, Claude yönetir.
    const baskan = adaylar.find((a) => a.ajan === 'claude' && a.seviye >= gerekli);
    if (baskan) {
      secilen = baskan;
      nedenler.push('başkan Claude: alt görevlere böler, şeritlere paralel dağıtır');
    } else {
      nedenler.push('Claude kotası dolu: paralel şerit yok, iş tek modelde');
    }
  }
  const h = havuzu.get(secilen.ajan)!;
  nedenler.push(h.kalan === undefined ? 'kota bilinmiyor' : `kota %${h.kalan}`);
  return {
    tur: 'secim', ajan: secilen.ajan, model: secilen.model, mod: ayar.mod, isTuru, karmasiklik,
    seviye: secilen.seviye, neden: nedenler.join(' · '), adaylar: adaylar.slice(0, 5),
    baskanGerekli: karmasiklik === 'buyuk',
  };
}

/** Bir işin sonucunu istatistiğe ekler (değiştirmeden yeni nesne döner). */
export function basariEkle(ist: BasariIstatistigi, ajan: ModelAjani, tur: IsTuru, basarili: boolean): BasariIstatistigi {
  const onceki = ist[ajan]?.[tur] ?? { basari: 0, hata: 0 };
  // Çok eski veriler kararı dondurmasın: toplam 200'ü geçince yarıya indir.
  let { basari, hata } = onceki;
  if (basarili) basari++; else hata++;
  if (basari + hata > 200) { basari = Math.round(basari / 2); hata = Math.round(hata / 2); }
  return { ...ist, [ajan]: { ...ist[ajan], [tur]: { basari, hata } } };
}
