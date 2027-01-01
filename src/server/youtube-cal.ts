// YouTube'da arama sayfası bırakmak yerine ytInitialData'dan organik video sonuçlarını çıkarır,
// operatörün isteğine göre en uygun videoyu seçer ve doğrudan watch adresini üretir.

export interface YoutubeVideo {
  id: string;
  baslik: string;
  kanal: string;
  sureSn?: number;
  adres: string;
}

export interface YoutubeAraSecenek {
  getir?: typeof fetch;
  signal?: AbortSignal;
  sureMs?: number;
}

export interface YoutubeSecSecenek {
  atla?: ReadonlySet<string>;
  muzik?: boolean;
  sira?: number;
}

export interface YoutubeIstek {
  sorgu: string;
  muzik: boolean;
  sira?: number;
}

const YOUTUBE_HOST = 'www.youtube.com';
const MAX_YANIT_BAYT = 6 * 1024 * 1024; // 6 MB
const VARSAYILAN_SURE_MS = 6_000;
const MAX_YONLENDIRME = 3;

const VIDEO_ID_RE = /^[\w-]{11}$/;
const SURE_METIN_RE = /^(\d{1,3}):(\d{2})(?::(\d{2}))?$/;

const TARAYICI_BASLIKLARI: Readonly<Record<string, string>> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

// Reklam, Shorts, oynatma listesi/mix ve yan panel düğümlerini kesin dışlar.
const DISLANAN_DUGUMLER = new Set([
  'adSlotRenderer',
  'promotedVideoRenderer',
  'searchPyvRenderer',
  'promotedSparklesWebRenderer',
  'promotedSparklesTextSearchRenderer',
  'inFeedAdLayoutRenderer',
  'displayAdRenderer',
  'compactPromotedVideoRenderer',
  'bannerPromoRenderer',
  'statementBannerRenderer',
  'reelShelfRenderer',
  'reelItemRenderer',
  'shortsLockupViewModel',
  'gridShelfViewModel',
  'playlistRenderer',
  'radioRenderer',
  'playlistVideoListRenderer',
  'lockupViewModel',
  'channelRenderer',
  'secondaryContents',
  'secondaryResults',
  'shelfRenderer',
]);

const DISLANAN_ANAHTAR_RE = /(?:adslot|promoted|sparkles|reelShelf|shortsLockup)/i;

const TR_FOLD: Readonly<Record<string, string>> = {
  İ: 'i',
  I: 'i',
  ı: 'i',
  Ç: 'c',
  ç: 'c',
  Ğ: 'g',
  ğ: 'g',
  Ö: 'o',
  ö: 'o',
  Ş: 's',
  ş: 's',
  Ü: 'u',
  ü: 'u',
};

/** 1'e 1 karakter uzunluğunu koruyarak Türkçe harfleri sadeleştirir; dilim indeksleri bozulmaz. */
function esIndeksNorm(metin: string): string {
  let sonuc = '';
  for (let i = 0; i < metin.length; i++) {
    const ch = metin[i]!;
    const donus = TR_FOLD[ch] ?? ch.toLowerCase();
    sonuc += donus.length === 1 ? donus : ch;
  }
  return sonuc;
}

function arananNorm(metin: string): string {
  return esIndeksNorm(metin.normalize('NFC'))
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9/ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function duzMetinTemizle(metin: string): string {
  return metin
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function izinliYoutubeAdresiMi(adres: string): boolean {
  try {
    const u = new URL(adres);
    return u.protocol === 'https:' && u.hostname === YOUTUBE_HOST && u.port === '';
  } catch {
    return false;
  }
}

function metinAlaniOku(deger: unknown): string {
  if (!deger || typeof deger !== 'object') return '';
  const nesne = deger as Record<string, unknown>;
  if (typeof nesne.simpleText === 'string') return duzMetinTemizle(nesne.simpleText);
  if (Array.isArray(nesne.runs)) {
    const parcalar: string[] = [];
    for (const run of nesne.runs) {
      if (run && typeof run === 'object' && typeof (run as Record<string, unknown>).text === 'string') {
        parcalar.push((run as Record<string, unknown>).text as string);
      }
    }
    return duzMetinTemizle(parcalar.join(''));
  }
  return '';
}

function sureSnCoz(metin: string): number | undefined {
  const m = SURE_METIN_RE.exec(metin.trim());
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = m[3] !== undefined ? Number(m[3]) : undefined;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b >= 60) return undefined;
  if (c !== undefined) {
    if (!Number.isFinite(c) || c >= 60) return undefined;
    return a * 3600 + b * 60 + c;
  }
  return a * 60 + b;
}

function nesneIcindeShortsVeyaReklamMi(vr: Record<string, unknown>): boolean {
  const nav = vr.navigationEndpoint as Record<string, unknown> | undefined;
  if (nav && typeof nav === 'object') {
    if ('reelWatchEndpoint' in nav) return true;
    const webMeta = (nav.commandMetadata as Record<string, unknown> | undefined)?.webCommandMetadata as
      | Record<string, unknown>
      | undefined;
    if (typeof webMeta?.url === 'string' && webMeta.url.startsWith('/shorts/')) return true;
  }

  if (Array.isArray(vr.thumbnailOverlays)) {
    for (const ov of vr.thumbnailOverlays) {
      const ts = (ov as Record<string, unknown> | undefined)?.thumbnailOverlayTimeStatusRenderer as
        | Record<string, unknown>
        | undefined;
      if (ts?.style === 'SHORTS') return true;
    }
  }

  if (Array.isArray(vr.badges)) {
    for (const b of vr.badges) {
      const mbr = (b as Record<string, unknown> | undefined)?.metadataBadgeRenderer as
        | Record<string, unknown>
        | undefined;
      const stil = typeof mbr?.style === 'string' ? mbr.style : '';
      const etiket = typeof mbr?.label === 'string' ? arananNorm(mbr.label) : '';
      if (stil === 'BADGE_STYLE_TYPE_AD' || etiket === 'reklam' || etiket === 'sponsorlu' || etiket === 'sponsored' || etiket === 'ad') {
        return true;
      }
    }
  }

  return false;
}

function videoSureCikar(vr: Record<string, unknown>): number | undefined {
  const uzunluk = sureSnCoz(metinAlaniOku(vr.lengthText));
  if (uzunluk !== undefined) return uzunluk;
  if (Array.isArray(vr.thumbnailOverlays)) {
    for (const ov of vr.thumbnailOverlays) {
      const ts = (ov as Record<string, unknown> | undefined)?.thumbnailOverlayTimeStatusRenderer as
        | Record<string, unknown>
        | undefined;
      if (!ts || ts.style === 'LIVE' || ts.style === 'SHORTS') continue;
      const aday = sureSnCoz(metinAlaniOku(ts.text));
      if (aday !== undefined) return aday;
    }
  }
  return undefined;
}

function videoRendererCoz(vrHam: unknown): YoutubeVideo | undefined {
  if (!vrHam || typeof vrHam !== 'object') return undefined;
  const vr = vrHam as Record<string, unknown>;
  const id = typeof vr.videoId === 'string' ? vr.videoId.trim() : '';
  if (!VIDEO_ID_RE.test(id)) return undefined;
  if (nesneIcindeShortsVeyaReklamMi(vr)) return undefined;

  const baslik = metinAlaniOku(vr.title);
  if (!baslik) return undefined;

  const kanal =
    metinAlaniOku(vr.ownerText) ||
    metinAlaniOku(vr.longBylineText) ||
    metinAlaniOku(vr.shortBylineText);

  const sureSn = videoSureCikar(vr);
  return {
    id,
    baslik,
    kanal,
    ...(sureSn !== undefined ? { sureSn } : {}),
    adres: `https://${YOUTUBE_HOST}/watch?v=${id}`,
  };
}

/** HTML içinden `ytInitialData = {...}` JSON nesnesini dize kaçışlarını gözeterek çıkarır. */
function ytInitialDataCikar(html: string): unknown {
  const atamaRe = /(?:var\s+ytInitialData|window\[(?:"|')ytInitialData(?:"|')\]|ytInitialData)\s*=\s*/g;
  let es: RegExpExecArray | null;
  while ((es = atamaRe.exec(html)) !== null) {
    let bas = es.index + es[0].length;
    while (bas < html.length && /\s/.test(html[bas]!)) bas++;
    if (html[bas] !== '{') continue;

    let derinlik = 0;
    let dizede = false;
    let kacis = false;
    let bitis = -1;
    for (let i = bas; i < html.length; i++) {
      const ch = html[i]!;
      if (dizede) {
        if (kacis) {
          kacis = false;
        } else if (ch === '\\') {
          kacis = true;
        } else if (ch === '"') {
          dizede = false;
        }
        continue;
      }
      if (ch === '"') {
        dizede = true;
      } else if (ch === '{') {
        derinlik++;
      } else if (ch === '}') {
        derinlik--;
        if (derinlik === 0) {
          bitis = i + 1;
          break;
        }
      }
    }
    if (bitis === -1) continue;
    try {
      return JSON.parse(html.slice(bas, bitis)) as unknown;
    } catch {
      /* sonraki eşleşmeyi dene */
    }
  }
  return undefined;
}

function videolariTopla(kok: unknown): YoutubeVideo[] {
  const sonuclar: YoutubeVideo[] = [];
  const gorulen = new Set<string>();

  const gez = (dugum: unknown, derinlik: number): void => {
    if (!dugum || typeof dugum !== 'object' || derinlik > 40) return;
    if (Array.isArray(dugum)) {
      for (const oge of dugum) gez(oge, derinlik + 1);
      return;
    }
    const nesne = dugum as Record<string, unknown>;
    for (const [anahtar, deger] of Object.entries(nesne)) {
      if (DISLANAN_DUGUMLER.has(anahtar) || DISLANAN_ANAHTAR_RE.test(anahtar)) continue;
      if (anahtar === 'videoRenderer') {
        const video = videoRendererCoz(deger);
        if (video && !gorulen.has(video.id)) {
          gorulen.add(video.id);
          sonuclar.push(video);
        }
        continue;
      }
      gez(deger, derinlik + 1);
    }
  };

  gez(kok, 0);
  return sonuclar;
}

async function govdeyiSinirliOku(yanit: Response, iptal: AbortController): Promise<string | undefined> {
  const uzunlukBaslik = yanit.headers?.get?.('content-length');
  if (uzunlukBaslik) {
    const beklenen = Number(uzunlukBaslik);
    if (Number.isFinite(beklenen) && beklenen > MAX_YANIT_BAYT) {
      await yanit.body?.cancel().catch(() => {});
      return undefined;
    }
  }

  if (yanit.body && typeof yanit.body.getReader === 'function') {
    const okuyucu = yanit.body.getReader();
    const cozu = new TextDecoder('utf-8');
    let toplam = 0;
    const parcalar: string[] = [];
    try {
      for (;;) {
        const { done, value } = await okuyucu.read();
        if (done) break;
        if (!value) continue;
        toplam += value.byteLength;
        if (toplam > MAX_YANIT_BAYT) {
          await okuyucu.cancel().catch(() => {});
          iptal.abort();
          return undefined;
        }
        parcalar.push(cozu.decode(value, { stream: true }));
      }
      parcalar.push(cozu.decode());
      return parcalar.join('');
    } catch {
      await okuyucu.cancel().catch(() => {});
      return undefined;
    }
  }

  try {
    const metin = await yanit.text();
    if (Buffer.byteLength(metin, 'utf8') > MAX_YANIT_BAYT) return undefined;
    return metin;
  } catch {
    return undefined;
  }
}

/**
 * YouTube arama sayfasından organik video sonuçlarını sırasıyla çeker.
 * Reklam, Shorts ve liste kayıtları karışmaz; yalnız `https://www.youtube.com` üzerinde kalır.
 */
export async function youtubeAra(
  sorgu: string,
  sec?: YoutubeAraSecenek,
): Promise<YoutubeVideo[]> {
  const temizSorgu = duzMetinTemizle(sorgu);
  if (!temizSorgu) return [];

  const sureMs = sec?.sureMs ?? VARSAYILAN_SURE_MS;
  if (!Number.isFinite(sureMs) || sureMs <= 0) return [];
  if (sec?.signal?.aborted) return [];

  const getir = sec?.getir ?? fetch;
  const ac = new AbortController();
  const disIptal = () => ac.abort();
  sec?.signal?.addEventListener('abort', disIptal, { once: true });
  const zamanlayici = setTimeout(() => ac.abort(), sureMs);

  try {
    const baslangic = new URL('/results', `https://${YOUTUBE_HOST}`);
    baslangic.searchParams.set('search_query', temizSorgu);
    let mevcutAdres = baslangic.toString();

    for (let adim = 0; adim <= MAX_YONLENDIRME; adim++) {
      if (!izinliYoutubeAdresiMi(mevcutAdres)) return [];
      const yanit = await getir(mevcutAdres, {
        method: 'GET',
        headers: TARAYICI_BASLIKLARI,
        redirect: 'manual',
        signal: ac.signal,
      });

      if (yanit.url && !izinliYoutubeAdresiMi(yanit.url)) {
        await yanit.body?.cancel().catch(() => {});
        return [];
      }

      if (yanit.status >= 300 && yanit.status < 400) {
        const konum = yanit.headers?.get?.('location');
        await yanit.body?.cancel().catch(() => {});
        if (!konum || adim === MAX_YONLENDIRME) return [];
        let sonraki: string;
        try {
          sonraki = new URL(konum, mevcutAdres).toString();
        } catch {
          return [];
        }
        if (!izinliYoutubeAdresiMi(sonraki)) return [];
        mevcutAdres = sonraki;
        continue;
      }

      if (yanit.status !== 200) {
        await yanit.body?.cancel().catch(() => {});
        return [];
      }

      const html = await govdeyiSinirliOku(yanit, ac);
      if (!html) return [];

      const veri = ytInitialDataCikar(html);
      if (!veri) return [];
      return videolariTopla(veri);
    }
    return [];
  } catch {
    return [];
  } finally {
    clearTimeout(zamanlayici);
    sec?.signal?.removeEventListener('abort', disIptal);
  }
}

const DERLEME_ISTEK_RE =
  /\b(?:mix|miks|karisik|liste|listesi|playlist|saatlik|saat|hour|hr|uzun|derleme|full\s+album|album|megamix|potpori|nonstop|kesintisiz|mashup|secki|secme|dj\s+set|top\s+\d+|en\s+iyi\s+\d+)\b|\b\d+\s*(?:saat|saatlik|hour|hr)\b/u;

const DERLEME_BASLIK_RE =
  /\b(?:mix|miks|karisik|playlist|derleme|saatlik|nonstop|kesintisiz|megamix|potpori|compilation|best\s+of|full\s+album|en\s+guzel\s+sarkilar|en\s+iyi\s+sarkilar|en\s+kederli\s+sarkilar|damar\s+sarkilar|slow\s+sarkilar|top\s+\d+|\d+\s+sarki|\d+\s+songs|\d+\s*(?:saat|saatlik|hour|hr))\b/u;

const CANLI_ISTEK_RE = /\b(?:canli|live|yayin|livestream|radyo|radio|7\s*\/\s*24|24\s*\/\s*7)\b/u;

const CANLI_BASLIK_RE =
  /\b(?:canli\s+yayin|live\s+stream|livestream|7\s*\/\s*24|24\s*\/\s*7|canli\s+radyo|live\s+radio)\b/u;

const TEK_SARKI_EN_AZ_SN = 90; // 1,5 dk
const TEK_SARKI_EN_COK_SN = 600; // 10 dk

function canliYayinMi(video: YoutubeVideo, sureBilgisiVar: boolean): boolean {
  if (sureBilgisiVar && (video.sureSn === undefined || video.sureSn <= 0)) return true;
  const baslikNorm = arananNorm(video.baslik);
  if (CANLI_BASLIK_RE.test(baslikNorm)) return true;
  if (video.sureSn === undefined && /\b(?:canli|live)\b/u.test(baslikNorm)) return true;
  return false;
}

/**
 * Arama sonuçlarından en uygun videoyu seçer.
 * `sira` verildiyse o sıradakini döner; yoksa sonuç sırasına saygılı en uygun kaydı seçer.
 */
export function youtubeSec(
  videolar: YoutubeVideo[],
  sorgu: string,
  sec?: YoutubeSecSecenek,
): YoutubeVideo | undefined {
  const gecerli = videolar.filter((v) => v && VIDEO_ID_RE.test(v.id));
  if (gecerli.length === 0) return undefined;

  const atla = sec?.atla;
  const kalan = atla && atla.size > 0 ? gecerli.filter((v) => !atla.has(v.id)) : gecerli;
  if (kalan.length === 0) return undefined;

  if (sec?.sira !== undefined) {
    if (!Number.isInteger(sec.sira) || sec.sira < 1) return undefined;
    const indeks = sec.sira - 1;
    const siradaki = gecerli[indeks];
    if (siradaki && (!atla || !atla.has(siradaki.id))) return siradaki;
    return kalan[indeks];
  }

  const sorguNorm = arananNorm(sorgu);
  const canliIsteniyor = CANLI_ISTEK_RE.test(sorguNorm);
  const derlemeIsteniyor = DERLEME_ISTEK_RE.test(sorguNorm);
  const muzik = sec?.muzik === true;
  const sureBilgisiVar = kalan.some((v) => v.sureSn !== undefined && v.sureSn > 0);

  const kademe = (video: YoutubeVideo): number => {
    const canli = canliYayinMi(video, sureBilgisiVar);
    if (canli) return canliIsteniyor ? 0 : 90;

    if (!muzik) return 0;

    const sure = video.sureSn;
    const baslikNorm = arananNorm(video.baslik);
    const derlemeBaslik = DERLEME_BASLIK_RE.test(baslikNorm);

    if (derlemeIsteniyor) {
      if ((sure !== undefined && sure >= TEK_SARKI_EN_COK_SN) || derlemeBaslik) return 0;
      if (sure === undefined || sure >= TEK_SARKI_EN_AZ_SN) return 10;
      return 20;
    }

    if (sure === undefined) {
      return derlemeBaslik ? 30 : 0;
    }

    // Müzikte 1,5–10 dk'lık tek şarkı uzun derlemenin önüne geçer.
    if (sure >= TEK_SARKI_EN_AZ_SN && sure <= TEK_SARKI_EN_COK_SN && !derlemeBaslik) return 0;
    if (sure >= 60 && sure <= 900 && !derlemeBaslik) return 10;
    if (sure >= TEK_SARKI_EN_AZ_SN && sure <= TEK_SARKI_EN_COK_SN && derlemeBaslik) return 20;
    if (sure > TEK_SARKI_EN_COK_SN) return 30;
    return 40; // 60 sn altı çok kısa klip / teaser
  };

  let enIyi = kalan[0]!;
  let enIyiKademe = kademe(enIyi);
  for (let i = 1; i < kalan.length; i++) {
    const aday = kalan[i]!;
    const k = kademe(aday);
    if (k < enIyiKademe) {
      enIyi = aday;
      enIyiKademe = k;
    }
  }
  return enIyi;
}

const YOUTUBE_EKLI_RE =
  /(?:^|[\s,;])(?:you\s*tube|yutup)(?:\s*['’`]?\s*(?:da|de|ta|te|dan|den|tan|ten|daki|deki|taki|teki))(?=$|[\s,;])/u;

const YOUTUBE_NESNE_RE =
  /(?:^|[\s,;])(?:you\s*tube|yutup)(?:\s*['’`]?\s*(?:u|yu|i|yi|a|ya|un|yun))(?=$|[\s,;])/u;

const YOUTUBE_YALIN_RE = /(?:^|[\s,;])(?:you\s*tube|yutup)(?=$|[\s,;])/u;

const EYLEM_SONU_RE =
  /(?:^|\s)(ac(?:sana|ar\s*misin|abilir\s*misin|alim|iver)?|cal(?:sana|ar\s*misin|abilir\s*misin|alim|iver)?|oynat(?:sana|ir\s*misin|abilir\s*misin|alim)?|koy(?:sana|ar\s*misin|abilir\s*misin|alim)?|izle(?:yelim|mek\s+istiyorum|t|tsene|tir\s*misin|tabilir\s*misin)?|dinle(?:yelim|mek\s+istiyorum|t|tsene|tir\s*misin|tabilir\s*misin)?)(?:\s+(?:lutfen|hemen|simdi|ya|nova|alice))*$/u;

const SIRA_SOZLER: Readonly<Record<string, number>> = {
  ilk: 1,
  birinci: 1,
  ikinci: 2,
  ucuncu: 3,
  dorduncu: 4,
  besinci: 5,
  altinci: 6,
  yedinci: 7,
  sekizinci: 8,
  dokuzuncu: 9,
  onuncu: 10,
};

const SIRA_ADLI_RE =
  /(?:^|\s)(?:(\d{1,2})\s*\.|(ilk|birinci|ikinci|ucuncu|dorduncu|besinci|altinci|yedinci|sekizinci|dokuzuncu|onuncu))\s+(?:video\w*|sonuc\w*|sira\w*|sarki\w*|parca\w*|klip\w*|klib\w*|secene\w*)(?=$|\s)/u;

const SIRA_ZAMIR_RE =
  /(?:^|\s)(ilkini|(birinci|ikinci|ucuncu|dorduncu|besinci|altinci|yedinci|sekizinci|dokuzuncu|onuncu)(?:yi|yu|sini|sunu))(?=$|\s)/u;

const BAS_DOLGU_RE =
  /^(?:(?:nova|alice|hey|merhaba|selam|lutfen|bana|bize|hemen|simdi|soyle|ya|bi|bir)(?:[\s,;]+|$))+/u;

const SON_DOLGU_RE = /(?:[\s,;]+(?:lutfen|bana|bize|hemen|simdi|ya))+$/u;

const MEDYA_AD_ONCESI_BIR_RE =
  /(?:^|\s)(?:bir|bi)\s+(?=(?:sarki|muzik|muzig|parca|turku|video|klip|klib|fragman|belgesel|film|podcast|ders|mix|miks|liste|derleme|sey))/gu;

// Belirli nesne tek başına geldiğinde mevcut oynatmayı sürdürme isteğidir ("YouTube'da videoyu oynat").
const YALNIZ_DEVAM_NESNESI_RE =
  /^(?:video|videoyu|sarki|sarkiyi|muzik|muzigi|parca|parcayi|yayin|yayini|film|filmi|dizi|diziyi|bolum|bolumu|medya|medyayi|bunu|onu|sunu)$/u;

// Tek başına "şarkı" / "müzik" gibi belirsiz istekleri koru; yalnız belirtili (videoyu/şarkıyı/müziği/bunu) reddet.
const BELIRTILI_DEVAM_RE =
  /^(?:videoyu|sarkiyi|muzigi|parcayi|yayini|filmi|diziyi|bolumu|medyayi|bunu|onu|sunu)$/u;

const MUZIK_IPUCU_RE =
  /\b(?:sarki\w*|muzik\w*|muzig\w*|parca\w*|turku\w*|klip|klib\w*|album\w*|akustik|arabesk|damar|pop|rock|rap|hip\s*hop|caz|jazz|lofi|lo-fi|chill|remix|cover|karaoke|enstrumantal|instrumental|piyano|gitar|keman|baglama|saz|ney|ilahi|mars|ninni|fon\s+muzigi|soundtrack|ost|playlist|calma\s+listesi|mix|miks|beat|beats|song\w*|music|track\w*)\b/u;

const VIDEO_DISI_MUZIK_RE =
  /\b(?:fragman\w*|trailer\w*|teaser\w*|video\w*|belgesel\w*|film\w*|dizi\w*|bolum\w*|ozet\w*|mac\w*|gol\w*|ders\w*|egitim\w*|tutorial\w*|kursu|inceleme\w*|review\w*|vlog\w*|haber\w*|roportaj\w*|podcast\w*|yayin\w*|gameplay|oynanis|rehber\w*|nasil\s+yapilir|tarif\w*|sohbet\w*|sesli\s+kitap|konusma\w*|stand\s*up|skec)\b/u;

// Son kelimedeki iyelik+belirtme ekini (-ını/-ini/-unu/-ünü → -ı/-i/-u/-ü) yalnız bilinen içerik adlarında temizler.
const IYELIK_BELIRTME_KOKLER = new Set([
  'fragman',
  'video',
  'sarki',
  'parca',
  'muzik',
  'muzig',
  'klip',
  'klib',
  'ozet',
  'bolum',
  'belgesel',
  'ders',
  'konser',
  'album',
  'yayin',
  'liste',
  'inceleme',
  'roportaj',
  'performans',
  'tanitim',
  'tekrar',
  'turku',
  'film',
  'dizi',
  'podcast',
  'program',
  'tarif',
  'gol',
  'oynanis',
  'ses',
  'mars',
]);

const YALIN_BELIRTME_HARITA: Readonly<Record<string, string>> = {
  sarkiyi: 'şarkı',
  videoyu: 'video',
  parcayi: 'parça',
  muzigi: 'müzik',
  turkuyu: 'türkü',
  listeyi: 'liste',
};

function parcaCikar(metin: string, bas: number, uzunluk: number): string {
  return (metin.slice(0, bas) + ' ' + metin.slice(bas + uzunluk)).replace(/\s+/g, ' ').trim();
}

function sonKelimeEkiniTemizle(sorgu: string): string {
  // 1) Kesme işaretli belirtme eki: "Tarkan'ı" → "Tarkan", "GTA 6'yı" → "GTA 6"
  const kesmeli = sorgu.replace(/['’`](?:y[iıuü]|n[iıuü]|[iıuü])$/iu, '');
  if (kesmeli !== sorgu && kesmeli.trim()) return kesmeli.trim();

  const sonBosluk = sorgu.lastIndexOf(' ');
  const on = sonBosluk === -1 ? '' : sorgu.slice(0, sonBosluk + 1);
  const son = sonBosluk === -1 ? sorgu : sorgu.slice(sonBosluk + 1);
  const sonNorm = esIndeksNorm(son);

  // 2) Bilinen içerik adında iyelik + belirtme: "fragmanını" → "fragmanı", "videolarını" → "videoları"
  const cokluIyelik = /^([a-z]+)(l[ae]r[iı])(n[iı])$/.exec(sonNorm);
  if (cokluIyelik && IYELIK_BELIRTME_KOKLER.has(cokluIyelik[1]!)) {
    return on + son.slice(0, son.length - 2);
  }
  const sIyelik = /^([a-z]+)s[iu]n[iu]$/.exec(sonNorm);
  if (sIyelik && IYELIK_BELIRTME_KOKLER.has(sIyelik[1]!)) {
    return on + son.slice(0, son.length - 2);
  }
  const tekilIyelik = /^([a-z]+)[iu]n[iu]$/.exec(sonNorm);
  if (tekilIyelik && IYELIK_BELIRTME_KOKLER.has(tekilIyelik[1]!)) {
    return on + son.slice(0, son.length - 2);
  }

  // 3) Bilinen içerik adında yalın belirtme: "kederli şarkıyı" → "kederli şarkı"
  const yalin = YALIN_BELIRTME_HARITA[sonNorm];
  if (yalin && sonBosluk !== -1) {
    return on + yalin;
  }

  return sorgu;
}

/**
 * Operatörün sözünden yalnız "YouTube'da/YouTube'dan ... aç/çal/oynat/koy/izle/dinle" isteğini çıkarır.
 * "YouTube'u aç", "YouTube'u kapat" veya "YouTube'da ... ara" gibi isteklerde `undefined` döner.
 */
export function youtubeIstegi(soz?: string): YoutubeIstek | undefined {
  if (typeof soz !== 'string') return undefined;
  let metin = duzMetinTemizle(soz.normalize('NFC')).replace(/[?!.;:,]+$/g, '').trim();
  if (!metin || metin.length > 240) return undefined;

  let norm = esIndeksNorm(metin);

  // 1) YouTube platform ifadesini ayıkla; "YouTube'u aç" gibi doğrudan uygulama nesnesini reddet.
  const ekliEs = YOUTUBE_EKLI_RE.exec(norm);
  if (ekliEs) {
    metin = parcaCikar(metin, ekliEs.index, ekliEs[0].length);
  } else {
    if (YOUTUBE_NESNE_RE.test(norm)) return undefined;
    const yalinEs = YOUTUBE_YALIN_RE.exec(norm);
    if (!yalinEs) return undefined;
    metin = parcaCikar(metin, yalinEs.index, yalinEs[0].length);
  }

  metin = metin.replace(/^[,;\s]+|[,;\s]+$/g, '').trim();
  if (!metin) return undefined;
  norm = esIndeksNorm(metin);

  // 2) Yalnız aç/çal/oynat/koy/izle/dinle isteklerini kabul et (ara/kapat/durdur dışlanır).
  const eylemEs = EYLEM_SONU_RE.exec(norm);
  if (!eylemEs) return undefined;
  const eylem = eylemEs[1]!;
  metin = metin.slice(0, eylemEs.index).replace(/[,;\s]+$/g, '').trim();
  if (!metin) return undefined;

  norm = esIndeksNorm(metin);

  // 3) İsteğe bağlı sıra ("2. videoyu", "ikinci sonucu", "üçüncüsünü").
  let sira: number | undefined;
  let siraMuzikIpucu = false;
  const siraAdli = SIRA_ADLI_RE.exec(norm);
  if (siraAdli) {
    const sayi = siraAdli[1] ? Number(siraAdli[1]) : SIRA_SOZLER[siraAdli[2]!];
    if (sayi !== undefined && sayi >= 1 && sayi <= 20) {
      sira = sayi;
      siraMuzikIpucu = /\b(?:sarki\w*|parca\w*|klip\w*|klib\w*)\b/u.test(siraAdli[0]);
      metin = parcaCikar(metin, siraAdli.index, siraAdli[0].length);
      norm = esIndeksNorm(metin);
    }
  } else {
    const siraZamir = SIRA_ZAMIR_RE.exec(norm);
    if (siraZamir) {
      const sayi = siraZamir[1] === 'ilkini' ? 1 : SIRA_SOZLER[siraZamir[2]!];
      if (sayi !== undefined) {
        sira = sayi;
        metin = parcaCikar(metin, siraZamir.index, siraZamir[0].length);
        norm = esIndeksNorm(metin);
      }
    }
  }

  // 4) Baştaki/sondaki hitap ve dolgu sözcüklerini temizle; özgün yazımı koru.
  const basDolgu = BAS_DOLGU_RE.exec(norm);
  if (basDolgu) {
    metin = metin.slice(basDolgu[0].length).trim();
    norm = esIndeksNorm(metin);
  }
  const sonDolgu = SON_DOLGU_RE.exec(norm);
  if (sonDolgu) {
    metin = metin.slice(0, sonDolgu.index).trim();
    norm = esIndeksNorm(metin);
  }

  // "kederli bir şarkı" → "kederli şarkı" (şarkı adındaki "Bir Kadın Çizeceksin" korunur).
  const birEslesmeler: Array<{ bas: number; son: number }> = [];
  let bEs: RegExpExecArray | null;
  MEDYA_AD_ONCESI_BIR_RE.lastIndex = 0;
  while ((bEs = MEDYA_AD_ONCESI_BIR_RE.exec(norm)) !== null) {
    birEslesmeler.push({ bas: bEs.index, son: bEs.index + bEs[0].length });
  }
  for (let i = birEslesmeler.length - 1; i >= 0; i--) {
    const aralik = birEslesmeler[i]!;
    metin = (metin.slice(0, aralik.bas) + ' ' + metin.slice(aralik.son)).replace(/\s+/g, ' ').trim();
  }

  metin = metin.replace(/^[,;\s]+|[,;\s]+$/g, '').trim();
  if (!metin) return undefined;

  // "YouTube'da videoyu oynat" gibi tek başına belirtili devam komutu arama isteği değildir.
  const hamNorm = esIndeksNorm(metin);
  if (BELIRTILI_DEVAM_RE.test(hamNorm)) return undefined;
  if (YALNIZ_DEVAM_NESNESI_RE.test(hamNorm) && /^(?:oynat|izle)/u.test(eylem)) return undefined;

  const sorgu = sonKelimeEkiniTemizle(metin).trim();
  if (!sorgu) return undefined;

  const sorguNorm = arananNorm(sorgu);
  const muzikIpucu = siraMuzikIpucu || MUZIK_IPUCU_RE.test(sorguNorm);
  const videoIpucu = VIDEO_DISI_MUZIK_RE.test(sorguNorm);
  const calVeyaDinle = /^(?:cal|dinle)/u.test(eylem);
  const muzik = muzikIpucu || (calVeyaDinle && !videoIpucu);

  return {
    sorgu,
    muzik,
    ...(sira !== undefined ? { sira } : {}),
  };
}
