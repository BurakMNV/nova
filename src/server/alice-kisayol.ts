import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gizliTemizle, hassasTemizle } from './alice.ts';
import { AliceGunlukHatasi } from './alice-gunluk.ts';
import { kaliciHassasTemizle } from './kalici-temiz.ts';
import {
  coz,
  KIMLIK_ANAHTAR_DOSYA_ADI,
  sifrele,
  yerelKimlikAnahtariHazirla,
  yerelKimlikAnahtariOku,
  type SifreliVeri,
} from './kimlik.ts';
import { guvenliMuzikSorgusu, spotifyYedekKarti } from './spotify-cal.ts';

/**
 * Nova sözlü kısayolları:
 * - Kalıcı kısayollar data/alice-kisayollar.json içinde AES-256-GCM şifreli saklanır.
 * - Geçici ("şimdilik") kısayollar yalnız bellekte tutulur; süre dolunca (varsayılan 120 dk)
 *   veya Nova kapanınca silinir.
 * - Eşleştirme sunucuda deterministik yapılır: küçük yazım, noktalama ve Türkçe ek farkına
 *   dayanıklıdır ama içinde benzer söz geçen sıradan cümlelerde tetiklenmez.
 * - Kısayol hiçbir ek yetki kazandırmaz; çalıştırma her zaman mevcut onay/yetki kapılarından geçer.
 */

export type KisayolTur = 'muzik' | 'tarayici' | 'whatsapp' | 'bilgisayar' | 'komut';

export interface Kisayol {
  id: string;
  soz: string;
  tur: KisayolTur;
  is: string;
  kalici: boolean;
  olusturma: string;
  /** Yalnız geçici kısayollarda: ISO bitiş zamanı. */
  bitis?: string;
  sorgu?: string;
  site?: string;
  kisi?: string;
  mesaj?: string;
  proje?: string;
  model?: string;
  bilgisayarIstek?: Record<string, unknown>;
}

export interface KisayolEkleGirdi {
  soz: string;
  tur?: KisayolTur;
  is: string;
  kalici?: boolean;
  sureDk?: number;
  sorgu?: string;
  site?: string;
  kisi?: string;
  mesaj?: string;
  proje?: string;
  model?: string;
  bilgisayarIstek?: Record<string, unknown>;
}

export interface KisayolEkleSonuc {
  kisayol: Kisayol;
  guncellendi: boolean;
  onceki?: { id: string; soz: string; is: string; tur: KisayolTur; kalici: boolean };
  sureBilgisi: string;
}

export interface KisayolEslestirme {
  kisayol: Kisayol;
  skor: number;
}

export interface KisayolKart {
  tur: 'muzik' | 'tarayici' | 'whatsapp';
  baslik: string;
  adres: string;
  dugme: string;
  not: string;
}

export const KISAYOL_UST_SINIR = 60;
export const GECICI_KISAYOL_UST_SINIR = 30;
export const GECICI_SURE_DK_VARSAYILAN = 120;
export const GECICI_SURE_DK_EN_AZ = 1;
export const GECICI_SURE_DK_EN_COK = 720;

const HASSAS_DESEN = /şifre|sifre|parola|password|token|api ?key|anahtar|kredi kart|kart numara|iban|tc kimlik|kimlik no|cvv|doğrulama kod|dogrulama kod|gizli kod/iu;

const YASAK_TETIKLEYICILER = new Set([
  'evet', 'hayir', 'tamam', 'olur', 'peki', 'dur', 'bekle', 'sus', 'stop', 'iptal', 'vazgec',
  'merhaba', 'selam', 'gunaydin', 'tesekkurler', 'sag ol', 'hey nova', 'nova', 'nova kapan',
  'hey alice', 'alice', 'alice kapan', 'bir dakika', 'bi dk',
]);

const YONETIM_KELIMESI = /^(?:kisayol\w*|dersem|dedigimde|soylersem|soyledigimde|ogren\w*|guncelle\w*|degistir\w*|sil\w*|kaldir\w*|listele\w*|neler|hangileri)$/u;
const OLUMSUZ_KELIME = /^(?:yapma|acma|calma|iptal|vazgec\w*|demedim|baslatma|calistirma|gonderme|yazma)$/u;
const DOLGU_EDAT = new Set(['ya', 'be', 'bi', 'bir', 'lutfen', 'simdi', 'hemen']);

const EK_DESENI = /^(?:|[ymsn]?[aeiou]|[dltn]?[ae]n?|[ymsn]?[aeiou][mnz]|[lmnrsy]?[aeiu][mnrsz]?[aeiou]?|lar[aeiou]?|ler[aeiou]?|im|in|iz|um|un|uz|ci|cu|ca|ce|da|de|ta|te|ki|li|lu|si|su|yi|yu|ni|nu|ini|unu|sini|sunu|ina|una|inda|unde|indan|unden|imiz|iniz|lari|leri|larim|lerim|larin|lerin|larini|lerini|lik|luk|cik|cuk|leri|lari)$/u;

const YUMUSAMA: Record<string, string> = { k: 'g', p: 'b', t: 'd' };

const WEB_SITELERI: ReadonlyMap<string, string> = new Map([
  ['google', 'www.google.com'], ['youtube', 'www.youtube.com'], ['instagram', 'www.instagram.com'],
  ['facebook', 'www.facebook.com'], ['linkedin', 'www.linkedin.com'], ['github', 'github.com'],
  ['chatgpt', 'chatgpt.com'], ['gemini', 'gemini.google.com'], ['claude', 'claude.ai'],
  ['gmail', 'mail.google.com'], ['canva', 'www.canva.com'], ['figma', 'www.figma.com'],
  ['wikipedia', 'tr.wikipedia.org'], ['tiktok', 'www.tiktok.com'], ['reddit', 'www.reddit.com'],
  ['x', 'x.com'], ['whatsapp', 'web.whatsapp.com'], ['maps', 'maps.google.com'],
  ['drive', 'drive.google.com'], ['spotify', 'open.spotify.com'], ['pinterest', 'www.pinterest.com'],
]);

/** Türkçe sesli/sessiz, noktalama ve uzatılmış harf farklarını sadeleştirir. */
export function kisayolNormallestir(metin: string): string {
  return String(metin ?? '')
    .replace(/[İI]/gu, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/(.)\1{2,}/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return Math.max(m, n);
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i]![0] = i;
  for (let j = 0; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const maliyet = a[i - 1] === b[j - 1] ? 0 : 1;
      let enAz = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + maliyet,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        enAz = Math.min(enAz, d[i - 2]![j - 2]! + maliyet);
      }
      d[i]![j] = enAz;
    }
  }
  return d[m]![n]!;
}

function kelimeBenzerligi(hedef: string, soylenen: string, cokluKelime: boolean): number {
  if (hedef === soylenen) return 1;
  const kisa = hedef.length <= soylenen.length ? hedef : soylenen;
  const uzun = hedef.length <= soylenen.length ? soylenen : hedef;
  const fark = uzun.length - kisa.length;

  // Türkçe ek farkı ("iş" ↔ "işi", "modu" ↔ "modunu", "rutini" ↔ "rutinim")
  if (kisa.length >= 2 && fark >= 1 && fark <= 5) {
    if (uzun.startsWith(kisa) && EK_DESENI.test(uzun.slice(kisa.length))) return 0.92;
    const son = kisa[kisa.length - 1]!;
    const yumusak = YUMUSAMA[son];
    if (kisa.length >= 3 && yumusak) {
      const yumusakKok = kisa.slice(0, -1) + yumusak;
      if (uzun.startsWith(yumusakKok) && EK_DESENI.test(uzun.slice(kisa.length))) return 0.9;
    }
  }

  // Aynı kökte farklı ek ("modunu" ↔ "moduna", "işi" ↔ "işe")
  let ortak = 0;
  while (ortak < kisa.length && hedef[ortak] === soylenen[ortak]) ortak++;
  const ekA = hedef.slice(ortak);
  const ekB = soylenen.slice(ortak);
  if (
    ortak >= 2 &&
    ekA.length <= 3 &&
    ekB.length <= 3 &&
    EK_DESENI.test(ekA) &&
    EK_DESENI.test(ekB) &&
    (ortak >= 3 || (ekA.length === 1 && ekB.length === 1))
  ) {
    return 0.88;
  }

  // Küçük yazım / STT hatası
  const maxUzunluk = Math.max(hedef.length, soylenen.length);
  if (maxUzunluk <= 2) return 0;
  const mesafe = damerauLevenshtein(hedef, soylenen);
  if (maxUzunluk === 3) return cokluKelime && mesafe === 1 ? 0.78 : 0;
  if (maxUzunluk <= 6) return mesafe === 1 ? 0.85 : 0;
  return mesafe <= 2 ? Math.max(0.72, 1 - mesafe / maxUzunluk) : 0;
}

function esitBoyutSkoru(hedef: readonly string[], soylenen: readonly string[], toplamHedefKelime: number): number {
  if (hedef.length !== soylenen.length || hedef.length === 0) return 0;
  const coklu = toplamHedefKelime >= 3;
  let toplam = 0;
  for (let i = 0; i < hedef.length; i++) {
    const s = kelimeBenzerligi(hedef[i]!, soylenen[i]!, coklu);
    if (s < 0.72) return 0;
    toplam += s;
  }
  const ort = toplam / hedef.length;
  const esik = hedef.length <= 2 ? 0.85 : 0.82;
  return ort >= esik ? ort : 0;
}

function ifadeSkoru(hedefNorm: string, soylenenNorm: string): number {
  if (!hedefNorm || !soylenenNorm) return 0;
  if (hedefNorm === soylenenNorm) return 1;

  const T = hedefNorm.split(' ');
  const S = soylenenNorm.split(' ');
  const m = T.length;
  const n = S.length;

  // Bitişik STT yazımı ("çalışmamodu" ↔ "çalışma modu")
  const tBirlesik = T.join('');
  const sBirlesik = S.join('');
  if (tBirlesik === sBirlesik) return 0.96;

  // Sıradan uzun cümle koruması
  if (sBirlesik.length > tBirlesik.length * 1.45 + 4) return 0;
  if (Math.abs(n - m) > 1) return 0;
  if (m === 1 && n === 2) return 0;

  if (n === m) return esitBoyutSkoru(T, S, m);

  // STT bir kelimeyi ikiye böldüyse ("yap alım" → "yapalım") veya sonda tek dolgu edatı varsa
  if (n === m + 1) {
    let enIyi = 0;
    for (let i = 0; i < n - 1; i++) {
      const birlesik = [...S.slice(0, i), S[i]! + S[i + 1]!, ...S.slice(i + 2)];
      const skor = esitBoyutSkoru(T, birlesik, m);
      if (skor > enIyi) enIyi = skor - 0.03;
    }
    if (m >= 3) {
      for (let i = 0; i < n; i++) {
        if (!DOLGU_EDAT.has(S[i]!)) continue;
        const cikarilmis = [...S.slice(0, i), ...S.slice(i + 1)];
        const skor = esitBoyutSkoru(T, cikarilmis, m);
        if (skor > enIyi) enIyi = skor - 0.04;
      }
    }
    return enIyi >= 0.82 ? enIyi : 0;
  }

  // n === m - 1: STT iki kelimeyi birleştirdiyse veya 4+ kelimede tek kısa dolgu (<=3 harf, örn. "ya") düştüyse
  let enIyi = 0;
  for (let i = 0; i < m - 1; i++) {
    const hedefBirlesik = [...T.slice(0, i), T[i]! + T[i + 1]!, ...T.slice(i + 2)];
    const skor = esitBoyutSkoru(hedefBirlesik, S, m);
    if (skor > enIyi) enIyi = skor - 0.03;
  }
  if (m >= 4) {
    for (let i = 0; i < m; i++) {
      if (T[i]!.length > 3) continue;
      const eksik = [...T.slice(0, i), ...T.slice(i + 1)];
      const skor = esitBoyutSkoru(eksik, S, m);
      if (skor >= 0.85 && skor - 0.06 > enIyi) enIyi = skor - 0.06;
    }
  }
  return enIyi >= 0.82 ? enIyi : 0;
}

/**
 * Söylenen metni kayıtlı kısayollarla karşılaştırır.
 * İçinde benzer söz geçen uzun cümleler, olumsuz ifadeler ve kısayol yönetim sözleri eşleşmez.
 */
export function kisayolEslestir(sozHam: string, kisayollar: readonly Kisayol[]): KisayolEslestirme | undefined {
  const hamNorm = kisayolNormallestir(sozHam);
  if (!hamNorm || !kisayollar.length) return undefined;

  let enIyi: KisayolEslestirme | undefined;
  for (const k of kisayollar) {
    const hedefNorm = kisayolNormallestir(k.soz);
    if (!hedefNorm) continue;

    // Uyandırma öneki ("Hey Nova, ...") kısayolun kendisinde yoksa düşülür.
    const hedefUyandirmali = /^(?:hey|hay|hei|ey|hi|nova|alice)\b/u.test(hedefNorm);
    const adayNorm = hedefUyandirmali
      ? hamNorm
      : hamNorm.replace(/^(?:(?:hey|hay|hei|ey|hi)\s+)?(?:nova|alice)\s+/u, '').trim();
    if (!adayNorm) continue;

    // Yönetim / olumsuz söz koruması (kısayolun kendi içinde geçmiyorsa)
    const hedefSet = new Set(hedefNorm.split(' '));
    const adayKelimeler = adayNorm.split(' ');
    if (adayKelimeler.some((w) => !hedefSet.has(w) && (YONETIM_KELIMESI.test(w) || OLUMSUZ_KELIME.test(w)))) {
      continue;
    }

    const skor = ifadeSkoru(hedefNorm, adayNorm);
    if (skor <= 0) continue;
    if (
      !enIyi ||
      skor > enIyi.skor + 0.02 ||
      (Math.abs(skor - enIyi.skor) <= 0.02 && hedefNorm.length > kisayolNormallestir(enIyi.kisayol.soz).length) ||
      (Math.abs(skor - enIyi.skor) <= 0.02 &&
        hedefNorm.length === kisayolNormallestir(enIyi.kisayol.soz).length &&
        !k.kalici &&
        enIyi.kisayol.kalici)
    ) {
      enIyi = { kisayol: k, skor };
    }
  }
  return enIyi;
}

function hassasMi(metin: string): boolean {
  return HASSAS_DESEN.test(metin)
    || kaliciHassasTemizle(metin) !== metin
    || hassasTemizle(metin) !== metin
    || gizliTemizle(metin) !== metin;
}

function bilgisayarIstekTemizle(ham: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) return undefined;
  const temiz: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ham)) {
    // Kısayol içine onay/kaynak gömülmesine asla izin verilmez.
    if (k === 'onay' || k === 'onayId' || k === 'kaynak') continue;
    if (typeof v === 'string' && hassasMi(v)) {
      throw new AliceGunlukHatasi(400, 'Hassas bilgi kısayola yazılmaz.');
    }
    temiz[k] = v;
  }
  return Object.keys(temiz).length ? temiz : undefined;
}

function guvenliTarayiciAdresi(site?: string, sorgu?: string): { adres: string; baslik: string } {
  if (Boolean(site) === Boolean(sorgu)) {
    throw new AliceGunlukHatasi(400, 'Tarayıcı kısayolu için yalnız site veya yalnız arama sorgusu verilmeli.');
  }
  if (site) {
    const ad = site.trim().toLowerCase();
    const bilinen = WEB_SITELERI.get(ad);
    if (bilinen) return { adres: 'https://' + bilinen + '/', baslik: 'Siteyi aç · ' + ad };
    const alan = ad.replace(/^https:\/\//, '').replace(/\/$/, '');
    if (
      alan.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(alan) ||
      /(?:^|\.)(?:localhost|local|internal|localdomain|lan|home|corp|intranet|test|invalid|example|onion|arpa|nip\.io|sslip\.io|localtest\.me|lvh\.me)$/.test(alan) ||
      /(?:^|\.)(?:xn--|localhost\.)|(?:\d+[.-]){4}|[a-z\d-]{30,}/.test(alan) ||
      hassasMi(alan)
    ) {
      throw new AliceGunlukHatasi(400, 'Geçersiz veya güvensiz site adresi.');
    }
    return { adres: 'https://' + alan + '/', baslik: 'Siteyi aç · ' + alan };
  }
  const q = sorgu!.trim().replace(/\s+/g, ' ');
  if (!q || q.length > 140 || /[^\p{L}\p{N} ,.'’+&-]/u.test(q) || /(?:\d[ .-]*){7}|[a-z\d_-]{30,}/i.test(q) || hassasMi(q)) {
    throw new AliceGunlukHatasi(400, 'Arama sorgusu geçersiz ya da hassas bilgi içeriyor.');
  }
  return { adres: 'https://www.google.com/search?' + new URLSearchParams({ q }), baslik: 'Google’da ara · ' + q };
}

/** Kart tabanlı kısayolları (müzik yedek kartı, tarayıcı, WhatsApp) tıklanabilir güvenli karta çevirir; asla otomatik göndermez. */
export function kisayolKartiKur(
  kisayol: Kisayol,
  rehberNumara?: (ad: string) => string | undefined,
): KisayolKart {
  if (kisayol.tur === 'muzik') {
    return spotifyYedekKarti(kisayol.sorgu || kisayol.is);
  }
  if (kisayol.tur === 'tarayici') {
    const { adres, baslik } = guvenliTarayiciAdresi(kisayol.site, kisayol.sorgu);
    return {
      tur: 'tarayici',
      baslik,
      adres,
      dugme: 'Tarayıcıda aç',
      not: 'Bağlantı kartı hazır. Sayfa açılmadı veya okunmadı.',
    };
  }
  if (kisayol.tur === 'whatsapp') {
    const mesaj = (kisayol.mesaj || kisayol.is).trim().replace(/\s+/g, ' ');
    if (!mesaj || mesaj.length > 500 || hassasMi(mesaj)) {
      throw new AliceGunlukHatasi(400, 'WhatsApp mesajı geçersiz ya da hassas bilgi içeriyor.');
    }
    const kisi = kisayol.kisi?.trim().slice(0, 60) || '';
    const numara = kisi ? rehberNumara?.(kisi) : undefined;
    const temizNumara = typeof numara === 'string' ? numara.replace(/\D/g, '') : '';
    const yol = /^\d{10,15}$/.test(temizNumara) ? temizNumara : '';
    return {
      tur: 'whatsapp',
      baslik: (kisi ? kisi + ' · ' : '') + 'WhatsApp mesajı hazır',
      adres: 'https://wa.me/' + yol + '?' + new URLSearchParams({ text: mesaj }),
      dugme: 'WhatsApp’ta aç',
      not: yol
        ? 'Kart ekranda. Mesaj gönderilmedi; operatör WhatsApp’ta Gönder’e basacak.'
        : 'Kart ekranda. Kişi rehberde yok; WhatsApp kişiyi seçtirecek. Mesaj gönderilmedi.',
    };
  }
  throw new AliceGunlukHatasi(400, 'Bu kısayol türü kart üretmez.');
}

function jsonYaz(dosya: string, veri: unknown): void {
  mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.${process.pid}.tmp`;
  writeFileSync(gecici, JSON.stringify(veri, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  renameSync(gecici, dosya);
}

function jsonOku<T>(dosya: string, bos: T): T {
  try {
    return JSON.parse(readFileSync(dosya, 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return bos;
    throw new AliceGunlukHatasi(500, `${path.basename(dosya)} okunamadı.`);
  }
}

export class KisayolDeposu {
  private readonly geciciler = new Map<string, Kisayol>();
  private readonly anahtarDosyasi?: string;
  private readonly ozelAnahtarOku?: () => Buffer | undefined;

  constructor(
    private readonly dosya: string,
    private readonly simdi: () => Date = () => new Date(),
    anahtarOku?: () => Buffer | undefined,
    anahtarDosyasi?: string,
  ) {
    this.ozelAnahtarOku = anahtarOku;
    this.anahtarDosyasi = anahtarOku
      ? undefined
      : (anahtarDosyasi ?? path.join(path.dirname(dosya), KIMLIK_ANAHTAR_DOSYA_ADI));
  }

  private anahtar(olustur = false): Buffer | undefined {
    try {
      if (this.ozelAnahtarOku) return this.ozelAnahtarOku();
      if (olustur && this.anahtarDosyasi) return yerelKimlikAnahtariHazirla(this.anahtarDosyasi);
      return yerelKimlikAnahtariOku(this.anahtarDosyasi);
    } catch {
      return undefined;
    }
  }

  private okunamadi(): AliceGunlukHatasi {
    return new AliceGunlukHatasi(409, 'Kayıtlı kısayollar okunamadı: şifre anahtarı eksik ya da farklı. Kısayolların silinmedi, üstüne de yazılmadı.');
  }

  private kalicilariOku(): Kisayol[] {
    const ham = jsonOku<unknown>(this.dosya, []);
    if (Array.isArray(ham)) return ham as Kisayol[];
    const kayit = ham as Partial<SifreliVeri> | null;
    if (!kayit || typeof kayit.iv !== 'string' || typeof kayit.etiket !== 'string' || typeof kayit.veri !== 'string') {
      throw this.okunamadi();
    }
    const anahtar = this.anahtar(false);
    if (!anahtar) throw this.okunamadi();
    try {
      const liste = JSON.parse(coz(kayit as SifreliVeri, anahtar).toString('utf8')) as unknown;
      if (Array.isArray(liste)) return liste as Kisayol[];
    } catch { /* aşağıda bildirilir */ }
    throw this.okunamadi();
  }

  private kalicilariYaz(liste: Kisayol[]): void {
    const anahtar = this.anahtar(true);
    if (!anahtar) {
      throw new AliceGunlukHatasi(409, 'Kısayollar şifreli tutulur; şifreleme anahtarı okunamadı veya oluşturulamadı.');
    }
    jsonYaz(this.dosya, sifrele(Buffer.from(JSON.stringify(liste), 'utf8'), anahtar));
  }

  private gecicileriTemizle(): void {
    const an = this.simdi().getTime();
    for (const [id, k] of this.geciciler) {
      if (k.bitis && Date.parse(k.bitis) <= an) this.geciciler.delete(id);
    }
  }

  listele(): Kisayol[] {
    this.gecicileriTemizle();
    const kalici = this.kalicilariOku();
    return [...this.geciciler.values(), ...kalici].sort((a, b) =>
      b.olusturma.localeCompare(a.olusturma) || Number(a.kalici) - Number(b.kalici),
    );
  }

  ekle(girdi: KisayolEkleGirdi): KisayolEkleSonuc {
    this.gecicileriTemizle();
    const soz = girdi.soz.trim().replace(/\s+/g, ' ');
    const is = girdi.is.trim().replace(/\s+/g, ' ');
    if (soz.length < 2 || soz.length > 120) throw new AliceGunlukHatasi(400, 'Tetikleyici söz 2-120 karakter olmalı.');
    if (is.length < 1 || is.length > 300) throw new AliceGunlukHatasi(400, 'Yapılacak iş 1-300 karakter olmalı.');

    const norm = kisayolNormallestir(soz);
    if (norm.length < 2) throw new AliceGunlukHatasi(400, 'Tetikleyici söz en az iki harf veya rakam içermeli.');
    if (YASAK_TETIKLEYICILER.has(norm)) {
      throw new AliceGunlukHatasi(400, `"${soz}" temel komut sözü olduğu için kısayol yapılamaz; daha ayırt edici bir söz seç.`);
    }

    const tur: KisayolTur = girdi.tur ?? 'komut';
    const sorgu = girdi.sorgu?.trim().replace(/\s+/g, ' ') || undefined;
    const site = girdi.site?.trim() || undefined;
    const kisi = girdi.kisi?.trim().replace(/\s+/g, ' ').slice(0, 60) || undefined;
    const mesaj = girdi.mesaj?.trim().replace(/\s+/g, ' ') || undefined;
    const proje = girdi.proje?.trim().slice(0, 300) || undefined;
    const model = girdi.model?.trim().slice(0, 120) || undefined;

    for (const parca of [soz, is, sorgu, site, kisi, mesaj]) {
      if (parca && hassasMi(parca)) {
        throw new AliceGunlukHatasi(400, 'Hassas bilgi kısayola yazılmaz; şifre, kod, kart veya IBAN olmadan yeniden söyle.');
      }
    }

    const bilgisayarIstek = tur === 'bilgisayar' ? bilgisayarIstekTemizle(girdi.bilgisayarIstek) : undefined;
    if (tur === 'muzik') guvenliMuzikSorgusu(sorgu || is);
    if (tur === 'tarayici') guvenliTarayiciAdresi(site, sorgu);
    if (tur === 'whatsapp') {
      const m = mesaj || is;
      if (!m || m.length > 500 || hassasMi(m)) throw new AliceGunlukHatasi(400, 'WhatsApp mesajı 1-500 karakter olmalı ve hassas bilgi içermemeli.');
    }

    const kalici = girdi.kalici !== false;
    const an = this.simdi();
    const sureDk = kalici
      ? undefined
      : Math.max(GECICI_SURE_DK_EN_AZ, Math.min(GECICI_SURE_DK_EN_COK, Math.round(girdi.sureDk ?? GECICI_SURE_DK_VARSAYILAN)));
    const bitis = sureDk !== undefined ? new Date(an.getTime() + sureDk * 60_000).toISOString() : undefined;

    // Kalıcı dosyayı önce oku: okunamıyorsa asla üstüne yazma.
    const kaliciListe = this.kalicilariOku();
    const eskiKaliciIndeks = kaliciListe.findIndex((k) => kisayolNormallestir(k.soz) === norm);
    const eskiKalici = eskiKaliciIndeks >= 0 ? kaliciListe[eskiKaliciIndeks] : undefined;
    const eskiGecici = [...this.geciciler.values()].find((k) => kisayolNormallestir(k.soz) === norm);
    const eski = kalici ? (eskiKalici ?? eskiGecici) : (eskiGecici ?? eskiKalici);
    const ayniKapsamEski = kalici ? eskiKalici : eskiGecici;

    if (kalici && eskiKaliciIndeks < 0 && kaliciListe.length >= KISAYOL_UST_SINIR) {
      throw new AliceGunlukHatasi(409, 'Kısayol listesi dolu; önce eski bir kısayolu sil.');
    }
    if (!kalici && !eskiGecici && this.geciciler.size >= GECICI_KISAYOL_UST_SINIR) {
      throw new AliceGunlukHatasi(409, 'Çok fazla geçici kısayol var; önce birini sil.');
    }

    const kayit: Kisayol = {
      id: ayniKapsamEski?.id ?? randomUUID().slice(0, 6),
      soz,
      tur,
      is,
      kalici,
      olusturma: an.toISOString(),
      ...(bitis ? { bitis } : {}),
      ...(tur === 'muzik' ? { sorgu: sorgu || is } : {}),
      ...(tur === 'tarayici' && site ? { site } : {}),
      ...(tur === 'tarayici' && sorgu ? { sorgu } : {}),
      ...(tur === 'whatsapp' && kisi ? { kisi } : {}),
      ...(tur === 'whatsapp' ? { mesaj: mesaj || is } : {}),
      ...(tur === 'komut' && proje ? { proje } : {}),
      ...(tur === 'komut' && model ? { model } : {}),
      ...(bilgisayarIstek ? { bilgisayarIstek } : {}),
    };

    const onceki = eski
      ? { id: eski.id, soz: eski.soz, is: eski.is, tur: eski.tur, kalici: eski.kalici }
      : undefined;

    if (kalici) {
      const yeniListe = eskiKaliciIndeks >= 0
        ? kaliciListe.map((k, i) => (i === eskiKaliciIndeks ? kayit : k))
        : [...kaliciListe, kayit];
      this.kalicilariYaz(yeniListe);
      if (eskiGecici) this.geciciler.delete(eskiGecici.id);
    } else {
      // Geçici kısayol aynı sözün kalıcısını silmez; yalnız süresi boyunca öne geçer.
      if (eskiGecici) this.geciciler.delete(eskiGecici.id);
      this.geciciler.set(kayit.id, kayit);
    }

    const bitisSaat = bitis
      ? new Date(bitis).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
      : undefined;
    const kaliciKorunduNotu = !kalici && eskiKalici ? ' Kalıcı kısayolun silinmedi; süre bitince eski hâline döner.' : '';
    const sureBilgisi = kalici
      ? 'Kalıcı olarak kaydedildi; sen silene kadar durur.'
      : `Geçici: ${sureDk} dk (saat ${bitisSaat} civarına kadar) veya Nova kapanınca biter.${kaliciKorunduNotu}`;

    return { kisayol: kayit, guncellendi: Boolean(onceki), ...(onceki ? { onceki } : {}), sureBilgisi };
  }

  /** Kimlik ya da tetikleyici sözle siler; silinen kaydı döndürür. */
  sil(hedefHam: string): Kisayol | undefined {
    this.gecicileriTemizle();
    const hedef = hedefHam.trim();
    if (!hedef) return undefined;

    // 1) Önce geçicilerde kimlik veya tam/bulanık söz ara
    const geciciKimlik = this.geciciler.get(hedef);
    if (geciciKimlik) {
      this.geciciler.delete(hedef);
      return geciciKimlik;
    }

    const kaliciListe = this.kalicilariOku();
    const kaliciKimlikIndeks = kaliciListe.findIndex((k) => k.id === hedef);
    if (kaliciKimlikIndeks >= 0) {
      const silinen = kaliciListe[kaliciKimlikIndeks]!;
      this.kalicilariYaz(kaliciListe.filter((_, i) => i !== kaliciKimlikIndeks));
      return silinen;
    }

    // 2) Sözle eşleştir (önce tam normalize, yoksa bulanık)
    const norm = kisayolNormallestir(hedef);
    const tumu = [...this.geciciler.values(), ...kaliciListe];
    const bulunan = tumu.find((k) => kisayolNormallestir(k.soz) === norm)
      ?? kisayolEslestir(hedef, tumu)?.kisayol;
    if (!bulunan) return undefined;
    if (!bulunan.kalici) {
      this.geciciler.delete(bulunan.id);
      return bulunan;
    }
    this.kalicilariYaz(kaliciListe.filter((k) => k.id !== bulunan.id));
    return bulunan;
  }

  eslestir(sozHam: string): KisayolEslestirme | undefined {
    return kisayolEslestir(sozHam, this.listele());
  }

  /** Sistem talimatına eklenecek kısa özet. */
  metin(): string {
    try {
      const liste = this.listele();
      if (!liste.length) return '';
      return liste.map((k) => {
        const sure = k.kalici ? 'kalıcı' : 'geçici';
        return `- [${k.id}] "${k.soz}" → ${k.is} (${k.tur}, ${sure})`;
      }).join('\n');
    } catch {
      return '(Kayıtlı kısayollar şu an okunamıyor; sorulursa böyle söyle, "kısayol yok" deme.)';
    }
  }
}
