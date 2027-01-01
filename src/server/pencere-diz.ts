// Pencereleri ekrana dizme: gerekirse aynı şeyden yeni pencereler açar, seçilenleri çalışma alanına yerleştirir,
// gerçek yerlerini ölçüp doğrular. Son dizilim "geri al" için saklanır. Windows işi katalog betiğindedir.

export interface Dikdortgen { x: number; y: number; w: number; h: number }
export interface AcikPencere {
  /** Pencere tutamağı; ondalık metin. */
  id: string;
  surec: string;
  baslik: string;
  ekran: number;
  kucuk: boolean;
  pid?: number;
}
/** Betiğin sakladığı eski yer; içeriği yalnız betik bilir. */
type EskiYer = Record<string, unknown>;

export interface PencereEli {
  /** Üstteki pencere önce gelir. */
  oku(): Promise<{ pencereler: AcikPencere[]; ekranlar: Dikdortgen[] }>;
  /** Varsayılan tarayıcıda yeni PENCERE açar; tarayıcının süreç adını döndürür. */
  siteAc(url: string): Promise<string>;
  /** Açılışta önde olduğu doğrulanan pencere. */
  uygulamaAc(ad: string): Promise<AcikPencere>;
  /** Listede olmayan yeni pencereyi bekler; gelmezse undefined. */
  yeniPencere(once: string[], terimler: string[]): Promise<AcikPencere | undefined>;
  yerlestir(liste: ({ id: string; pid?: number } & Dikdortgen)[]): Promise<{ id: string; ok: boolean; gercek?: Dikdortgen; eski?: EskiYer }[]>;
  geriAl(liste: { id: string; eski: EskiYer }[]): Promise<{ id: string; ok: boolean }[]>;
}

export const AZAMI_PENCERE = 6;
/** Pencere kenarı ölçümünde kabul edilen sapma (piksel). */
const SAPMA = 12;

/** İsteğin yerine dizilen şekiller: 2 yan yana, 3'te bir büyük iki küçük, 4 köşe, 5-6 ızgara. Dik ekranda alt alta. */
export function yerlesim(adet: number, alan: Dikdortgen): Dikdortgen[] {
  const dik = alan.h > alan.w;
  const izgara = (sutunlar: number[]): Dikdortgen[] => sutunlar.flatMap((sira, satir) => Array.from({ length: sira }, (_, i) => {
    const x1 = Math.round((alan.w * i) / sira); const x2 = Math.round((alan.w * (i + 1)) / sira);
    const y1 = Math.round((alan.h * satir) / sutunlar.length); const y2 = Math.round((alan.h * (satir + 1)) / sutunlar.length);
    return { x: alan.x + x1, y: alan.y + y1, w: x2 - x1, h: y2 - y1 };
  }));
  if (adet <= 1) return [{ ...alan }];
  if (adet === 2) return izgara(dik ? [1, 1] : [2]);
  if (adet === 3) {
    if (dik) return izgara([1, 2]);
    const yari = Math.round(alan.w / 2); const orta = Math.round(alan.h / 2);
    return [
      { x: alan.x, y: alan.y, w: yari, h: alan.h },
      { x: alan.x + yari, y: alan.y, w: alan.w - yari, h: orta },
      { x: alan.x + yari, y: alan.y + orta, w: alan.w - yari, h: alan.h - orta },
    ];
  }
  if (adet === 4) return izgara([2, 2]);
  if (adet === 5) return izgara(dik ? [2, 2, 1] : [3, 2]);
  return izgara(dik ? [2, 2, 2] : [3, 3]);
}

const SEKIL = ['', 'ekrana', 'yan yana', 'biri büyük, ikisi yanında olacak şekilde', 'dört köşeye', 'ızgara gibi', 'ızgara gibi'];

const SOHBETLER: Record<string, { ad: string; url: string; tek?: true }> = {
  claude: { ad: 'Claude', url: 'https://claude.ai/new' },
  chatgpt: { ad: 'ChatGPT', url: 'https://chatgpt.com/' },
  gemini: { ad: 'Gemini', url: 'https://gemini.google.com/app' },
  whatsapp: { ad: 'WhatsApp', url: 'https://web.whatsapp.com/', tek: true },
};
/** Süreç adı ya da başlıkta aranan karşılıklar (sadeleştirilmiş). */
const ES_ADLAR: Record<string, string[]> = {
  'not defteri': ['notepad'], notepad: ['not defteri'], 'hesap makinesi': ['calculator'], calculator: ['hesap makinesi'],
  'dosya gezgini': ['explorer'], tarayici: ['chrome', 'msedge', 'firefox', 'brave', 'opera'], 'google chrome': ['chrome'],
  edge: ['msedge'], 'microsoft edge': ['msedge'], 'vs code': ['code'], vscode: ['code'], paint: ['mspaint'], word: ['winword'], powerpoint: ['powerpnt'],
};
const sade = (metin: string) => metin.toLocaleLowerCase('tr-TR').replace(/[ışğüöç]/g, (h) => ({ ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c' })[h]!)
  .replace(/[^a-z0-9]+/g, ' ').trim();
const terimler = (ad: string) => [...new Set([sade(ad), ...(ES_ADLAR[sade(ad)] ?? [])])].filter(Boolean);

/** Takma adda süreci, çok sözcüklü ürün adında tam başlığı tercih et. */
export function pencereBul(pencereler: readonly AcikPencere[], ad: string): AcikPencere[] {
  const aranan = terimler(ad);
  const tam = pencereler.filter((p) => aranan.includes(sade(p.baslik)));
  if (tam.length && aranan.length === 1 && aranan[0]!.includes(' ')) return tam;
  const surec = pencereler.filter((p) => aranan.includes(sade(p.surec)));
  if (surec.length) return surec;
  if (tam.length) return tam;
  return pencereler.filter((p) => aranan.some((t) => t.length >= 3 && ` ${sade(p.baslik)} `.includes(` ${t} `)));
}

export interface DizmeIstegi {
  islem?: 'diz' | 'geri_al';
  /** Yeni açılacaklar: site adresi, sohbet adı ya da uygulama; virgülle birden çok. */
  ac?: string;
  adet?: number;
  /** Zaten açık olanlar: adlar virgülle ya da "hepsi". */
  pencere?: string;
}
export interface DizmeHafizasi {
  eski: { id: string; ad: string; eski: EskiYer }[];
  /** Az önce açılan uygulamalar; ad söylenmediyse bunlar dizilir. */
  sonAcilanlar: string[];
}
export interface DizmeSonucu {
  ok: boolean;
  mesaj: string;
  soru?: true;
  dizilen?: string[];
  olmayan?: { ad: string; neden: string }[];
}

const parcala = (metin?: string) => (metin ?? '').split(/\s*(?:,|;|\s+ve\s+|\s+ile\s+)\s*/iu).map((p) => p.trim()).filter(Boolean);

export async function pencereDiz(el: PencereEli, istek: DizmeIstegi, hafiza: DizmeHafizasi, urlMi: (hedef: string) => string | undefined): Promise<DizmeSonucu> {
  if (istek.islem === 'geri_al') {
    if (!hafiza.eski.length) return { ok: false, mesaj: 'Geri alınacak bir dizilim yok.' };
    const liste = hafiza.eski;
    const sonuc = await el.geriAl(liste.map(({ id, eski }) => ({ id, eski })));
    const kalan = liste.filter(({ id }) => !sonuc.some((s) => s.id === id && s.ok));
    const olmayan = kalan.map(({ ad }) => ({ ad, neden: 'kapanmış ya da taşınamadı' }));
    hafiza.eski = kalan;
    return bitir(liste.length - olmayan.length, olmayan, (n) => `${n} pencere eski yerine döndü.`);
  }

  const olmayan: { ad: string; neden: string }[] = [];
  const secilen: { ad: string; p: AcikPencere }[] = [];
  const ekle = (ad: string, p: AcikPencere) => { if (!secilen.some((s) => s.p.id === p.id)) secilen.push({ ad, p }); };
  const acilacak = parcala(istek.ac);
  if (acilacak.some((ad) => /^(?:yeni |ayri |bos )*(?:sohbet|chat)(?:ler|i|leri)?$/.test(sade(ad)))) {
    return { ok: false, soru: true, mesaj: 'Hangi sohbeti açayım: Claude, ChatGPT, Gemini yoksa WhatsApp?' };
  }
  let { pencereler, ekranlar } = await el.oku();

  const kuyruk = acilacak.length === 1 ? Array.from({ length: istek.adet ?? 1 }, () => acilacak[0]!) : acilacak;
  if (kuyruk.length > AZAMI_PENCERE) return { ok: false, mesaj: `En çok ${AZAMI_PENCERE} pencere açıp dizebilirim.` };
  const sayac = new Map<string, number>();
  const vazgec = new Map<string, string>();
  for (const hedef of kuyruk) {
    const sohbet = SOHBETLER[sade(hedef).replace(/ (?:sohbet|chat)(?:i|leri)?$/, '').replace(/ /g, '')];
    const url = sohbet?.url ?? urlMi(hedef);
    const kisa = sohbet?.ad ?? (url ? new URL(url).hostname.replace(/^www\./, '') : hedef);
    const no = (sayac.get(kisa) ?? 0) + 1;
    sayac.set(kisa, no);
    const ad = kuyruk.filter((k) => k === hedef).length > 1 ? `${kisa} ${no}` : kisa;
    if (sohbet?.tek && no > 1) vazgec.set(kisa, `${kisa} aynı anda tek pencerede çalışır`);
    if (vazgec.has(kisa)) { olmayan.push({ ad, neden: vazgec.get(kisa)! }); continue; }
    try {
      const once = pencereler.map((p) => p.id);
      const p = url ? await el.yeniPencere(once, [sade(await el.siteAc(url))]) : await el.uygulamaAc(hedef);
      if (!p) { olmayan.push({ ad, neden: 'pencere açılmadı' }); continue; }
      if (once.includes(p.id)) {
        const neden = 'yeni pencere açmıyor, tek pencereyle çalışıyor';
        vazgec.set(kisa, neden);
        if (secilen.some(s => s.p.id === p.id)) { olmayan.push({ ad, neden }); continue; }
      } else pencereler = [p, ...pencereler];
      ekle(ad, p);
    } catch (hata) {
      if ((hata as Error)?.name === 'AbortError') throw hata;
      olmayan.push({ ad, neden: (hata as Error)?.message || 'açılamadı' });
    }
  }

  const adlar = istek.pencere ? parcala(istek.pencere) : acilacak.length ? [] : hafiza.sonAcilanlar;
  if (adlar.length === 1 && /^(?:hepsi|tumu|butun|tum|acik)(?: .*)?$/.test(sade(adlar[0]!))) {
    for (const p of pencereler.filter((x) => !x.kucuk)) if (secilen.length < AZAMI_PENCERE) ekle(p.surec, p);
  } else {
    for (const ad of adlar) {
      const bulunan = pencereBul(pencereler, ad).filter((p) => !secilen.some((s) => s.p.id === p.id));
      if (!bulunan.length) olmayan.push({ ad, neden: 'açık penceresi yok' });
      // Tek ad söylendiyse o uygulamanın bütün pencereleri, birkaç ad söylendiyse her birinin üstteki penceresi.
      for (const [i, p] of (adlar.length === 1 ? bulunan : bulunan.slice(0, 1)).entries()) {
        if (secilen.length < Math.min(AZAMI_PENCERE, istek.adet && !acilacak.length ? istek.adet : AZAMI_PENCERE)) ekle(adlar.length === 1 && bulunan.length > 1 ? `${ad} ${i + 1}` : ad, p);
      }
    }
  }
  if (!secilen.length) {
    if (olmayan.length) return bitir(0, olmayan, () => '');
    return { ok: false, soru: true, mesaj: 'Hangi pencereleri dizeyim? Adlarını söyle ya da “hepsini diz” de.' };
  }

  if (acilacak.length) ({ ekranlar } = await el.oku());
  const alan = ekranlar[secilen[0]!.p.ekran] ?? ekranlar[0];
  if (!alan) return { ok: false, mesaj: 'Ekranın çalışma alanı okunamadı; pencerelere dokunmadım.' };
  const yerler = yerlesim(secilen.length, alan);
  const sonuc = await el.yerlestir(secilen.map(({ p }, i) => ({ id: p.id, ...(p.pid ? { pid: p.pid } : {}), ...yerler[i]! })));
  const dizilen: string[] = [];
  const yeniEski: DizmeHafizasi['eski'] = [];
  secilen.forEach(({ ad, p }, i) => {
    const s = sonuc.find((x) => x.id === p.id);
    const g = s?.gercek; const y = yerler[i]!;
    if (!s?.ok || !g) { olmayan.push({ ad, neden: 'taşınamadı; yönetici olarak açılmış ya da yanıt vermiyor olabilir' }); return; }
    if (s.eski) yeniEski.push({ id: p.id, ad, eski: s.eski });
    if (g.w > y.w + SAPMA || g.h > y.h + SAPMA) { olmayan.push({ ad, neden: 'en küçük boyutu yerine sığmıyor' }); return; }
    if ((['x', 'y', 'w', 'h'] as const).some((k) => !Number.isFinite(g[k]) || Math.abs(g[k] - y[k]) > SAPMA)) { olmayan.push({ ad, neden: 'istenen yere oturmadı' }); return; }
    dizilen.push(ad);
  });
  if (yeniEski.length) hafiza.eski = yeniEski;
  return { ...bitir(dizilen.length, olmayan, (n) => (n === 1 && secilen.length === 1 ? 'Tek pencere vardı, ekrana yaydım.' : `${n} pencereyi ${SEKIL[secilen.length]} dizdim.`)), dizilen };
}

function bitir(adet: number, olmayan: { ad: string; neden: string }[], metin: (n: number) => string): DizmeSonucu {
  const kotu = olmayan.length ? `Olmayan: ${olmayan.map((o) => `${o.ad} (${o.neden})`).join(', ')}.` : '';
  return { ok: !olmayan.length, mesaj: [adet ? metin(adet) : '', kotu].filter(Boolean).join(' '), ...(olmayan.length ? { olmayan } : {}) };
}
