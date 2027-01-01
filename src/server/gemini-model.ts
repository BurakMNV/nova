import type { GoogleGenAI } from '@google/genai';

/** Liste okunamazsa kullanılacak, 31 Aralık 2026'da çalıştığı ölçülen adlar. */
const YEDEK = { lite: 'gemini-3.5-flash-lite', helium: 'gemini-helium', flash: 'gemini-3.8-flash' };
type Boy = keyof typeof YEDEK;
const DESEN: Record<Boy, RegExp> = {
  lite: /^gemini-(\d+)(?:\.(\d+))?-flash-lite$/,
  helium: /^gemini-(\d+)(?:\.(\d+))?-helium$/,
  flash: /^gemini-(\d+)(?:\.(\d+))?-flash$/,
};
const LISTE_OMRU_MS = 24 * 60 * 60_000;
const LISTE_BEKLEME_MS = 5000;
const YANIT_BEKLEME_MS = 180_000;

/** Ailenin en yenisi; sürümsüz "gemini-helium" adı zaten hep en yeniyi gösterir. */
export function enYeniler(adlar: readonly string[]): Record<Boy, string> {
  const sec = (boy: Boy) => adlar.flatMap((ad) => {
    const surum = DESEN[boy].exec(ad);
    return surum ? [{ ad, ana: Number(surum[1]), alt: Number(surum[2] ?? 0) }] : [];
  }).sort((a, b) => b.ana - a.ana || b.alt - a.alt)[0]?.ad ?? YEDEK[boy];
  return { lite: sec('lite'), helium: adlar.includes(YEDEK.helium) ? YEDEK.helium : sec('helium'), flash: sec('flash') };
}

let onbellek: { an: number; anahtar: string; modeller: Record<Boy, string> } | undefined;
export async function geminiModelleri(ai: Pick<GoogleGenAI, 'models'>, anahtar: string, sira: readonly Boy[], secilen?: string): Promise<string[]> {
  if (onbellek && onbellek.anahtar !== anahtar) dinlenen.clear();
  if (!onbellek || onbellek.anahtar !== anahtar || Date.now() - onbellek.an > LISTE_OMRU_MS) {
    const iptal = new AbortController();
    let saat: ReturnType<typeof setTimeout> | undefined;
    try {
      const oku = async () => {
        const adlar: string[] = [];
        const liste = await ai.models.list({ config: { pageSize: 200, abortSignal: iptal.signal } });
        iptal.signal.throwIfAborted();
        for await (const m of liste) {
          iptal.signal.throwIfAborted();
          if (m.name && m.supportedActions?.includes('generateContent')) adlar.push(m.name.replace(/^models\//, ''));
        }
        return adlar;
      };
      const sure = new Promise<never>((_coz, red) => {
        saat = setTimeout(() => { iptal.abort(); red(iptal.signal.reason); }, LISTE_BEKLEME_MS);
      });
      const adlar = await Promise.race([oku(), sure]);
      onbellek = { an: Date.now(), anahtar, modeller: enYeniler(adlar) };
    } catch { /* Liste okunamadı: bilinen adlarla devam edilir, sonraki işte yeniden denenir. */ }
    finally { clearTimeout(saat); }
  }
  const modeller = onbellek?.anahtar === anahtar ? onbellek.modeller : YEDEK;
  return [...new Set([secilen?.replace(/^models\//, ''), ...sira.map((boy) => modeller[boy])].filter((m): m is string => Boolean(m)))];
}

/** Dakikalık kota dolduysa ne kadar sonra yeniden denenebileceği; günlük kotada ya da başka hatada undefined. */
export function kotaBekleme(hata: unknown): number | undefined {
  const m = String((hata as Error)?.message ?? hata);
  if (!/RESOURCE_EXHAUSTED|\b429\b/.test(m) || /PerDay|limit: 0\b/.test(m)) return undefined;
  const sn = Number(/retry in (\d+(?:\.\d+)?)s/i.exec(m)?.[1] ?? /"retryDelay":\s*"(\d+(?:\.\d+)?)/.exec(m)?.[1]);
  return Number.isFinite(sn) ? Math.ceil(sn * 1000) + 300 : undefined;
}

/** Kotası dolan modeller boşuna sorulmaz: dakikalık kota süresi kadar, günlük kota yarım saat dinlenir. */
const dinlenen = new Map<string, { bitis: number; gunluk: boolean }>();
export function kotaGor(model: string, hata: unknown, simdi = Date.now()): void {
  const ms = kotaBekleme(hata);
  if (ms !== undefined) dinlenen.set(model, { bitis: simdi + ms, gunluk: false });
  else if (/PerDay|limit: 0\b/.test(String((hata as Error)?.message ?? hata))) dinlenen.set(model, { bitis: simdi + 30 * 60_000, gunluk: true });
}
export function dinlenenleriAyir(modeller: readonly string[], simdi = Date.now()): { uygun: string[]; bekleMs?: number } {
  const uygun: string[] = [];
  let bekleMs: number | undefined;
  for (const m of modeller) {
    const d = dinlenen.get(m);
    if (!d || d.bitis <= simdi) { dinlenen.delete(m); uygun.push(m); } else if (!d.gunluk) bekleMs = Math.min(bekleMs ?? Infinity, d.bitis - simdi);
  }
  return { uygun, bekleMs };
}

function hataOnceligi(hata: unknown): number {
  const durum = typeof hata === 'object' && hata !== null && 'status' in hata ? hata.status : undefined;
  if (typeof durum === 'number') return durum === 429 ? 2 : durum === 404 ? 0 : 1;
  const mesaj = hata instanceof Error ? hata.message : String(hata);
  if (/^(?:429|RESOURCE_EXHAUSTED)\b/i.test(mesaj)) return 2;
  return /^(?:404|NOT_FOUND)\b/i.test(mesaj) ? 0 : 1;
}

/**
 * Sıradaki modele sorar; hata verirse hemen, `gecikmeMs` içinde yanıt gelmezse öncekini beklerken bir sonrakini de dener.
 * İlk geçerli yanıt kazanır, öbür istekler iptal edilir. `oncekiniBekleMs` verilirse sıradaki modelin yanıtı elde tutulur:
 * daha önce sorulan (güçlü) model o süre içinde yanıtlarsa onunki geçer.
 */
export function ilkYanit<T>(modeller: readonly string[], gecikmeMs: number, sor: (model: string, signal: AbortSignal) => Promise<T>, signal?: AbortSignal, oncekiniBekleMs = 0): Promise<T> {
  return new Promise<T>((coz, red) => {
    if (signal?.aborted) { red(signal.reason); return; }
    if (!modeller.length) { red(new Error('Gemini modeli bulunamadı.')); return; }
    const iptal = new AbortController();
    let siradaki = 0;
    const suren = new Set<number>();
    let eldeki: { sira: number; yanit: T } | undefined;
    let eldeSaat: ReturnType<typeof setTimeout> | undefined;
    let bitti = false;
    let saat: ReturnType<typeof setTimeout> | undefined;
    let asilHata: unknown;
    let oncelik = -1;
    const kapat = () => {
      bitti = true;
      clearTimeout(saat);
      clearTimeout(sure);
      clearTimeout(eldeSaat);
      signal?.removeEventListener('abort', dur);
      iptal.abort();
    };
    const eldekiniVer = () => { const { yanit } = eldeki!; kapat(); coz(yanit); };
    const dur = () => {
      if (bitti) return;
      // Süre dolduysa elde bekleyen yanıt boşa gitmez; operatör durdurduysa gider.
      if (eldeki && (signal?.reason as Error | undefined)?.name === 'TimeoutError') { eldekiniVer(); return; }
      kapat();
      red(signal?.reason);
    };
    const gucluSuruyor = () => [...suren].some((s) => s < eldeki!.sira);
    const baslat = () => {
      clearTimeout(saat);
      const sira = siradaki++;
      const model = modeller[sira];
      if (!model) return;
      suren.add(sira);
      if (siradaki < modeller.length) saat = setTimeout(baslat, gecikmeMs);
      Promise.resolve().then(() => {
        iptal.signal.throwIfAborted();
        return sor(model, iptal.signal);
      }).then((yanit) => {
        if (bitti) return;
        suren.delete(sira);
        if (!eldeki || sira < eldeki.sira) eldeki = { sira, yanit };
        if (!oncekiniBekleMs || !gucluSuruyor()) { eldekiniVer(); return; }
        clearTimeout(saat);
        eldeSaat ??= setTimeout(eldekiniVer, oncekiniBekleMs);
      }, (hata: unknown) => {
        if (bitti) return;
        suren.delete(sira);
        if (eldeki) { if (!gucluSuruyor()) eldekiniVer(); return; }
        const puan = hataOnceligi(hata);
        if (puan > oncelik) { asilHata = hata; oncelik = puan; }
        if (siradaki < modeller.length) baslat();
        else if (!suren.size) { kapat(); red(asilHata); }
      });
    };
    const sure = setTimeout(() => {
      if (eldeki) { eldekiniVer(); return; }
      kapat();
      red(new DOMException('Gemini yanıtı zaman aşımına uğradı.', 'TimeoutError'));
    }, YANIT_BEKLEME_MS);
    signal?.addEventListener('abort', dur, { once: true });
    baslat();
  });
}
