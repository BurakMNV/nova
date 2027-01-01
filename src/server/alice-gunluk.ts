import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { hassasTemizle } from './alice.ts';
import { kaliciHassasTemizle } from './kalici-temiz.ts';
import {
  coz,
  KIMLIK_ANAHTAR_DOSYA_ADI,
  sifrele,
  yerelKimlikAnahtariHazirla,
  yerelKimlikAnahtariOku,
  type SifreliVeri,
} from './kimlik.ts';

/**
 * Nova'nın günlük işleri: hava durumu, hatırlatma, kalıcı operatör notları ve WhatsApp rehberi.
 * Fikir kaynağı: halilozat/jarvis (get_weather, hafiza_ekle/sil, muzik_ara). Oradan kod alınmadı;
 * o depoda LICENSE dosyası yok. Bu dosya sıfırdan yazıldı.
 */

const SEHIR_DESENI = /^[\p{L} .'-]{2,60}$/u;
const HAVA_ZAMAN_ASIMI_MS = 8_000;

/** WMO hava kodlarının kısa Türkçe karşılıkları (Open-Meteo `weather_code`). */
const HAVA_KODLARI: Record<number, string> = {
  0: 'açık', 1: 'az bulutlu', 2: 'parçalı bulutlu', 3: 'kapalı',
  45: 'sisli', 48: 'kırağılı sis',
  51: 'hafif çisenti', 53: 'çisenti', 55: 'yoğun çisenti',
  61: 'hafif yağmurlu', 63: 'yağmurlu', 65: 'kuvvetli yağmurlu',
  66: 'dondurucu yağmur', 67: 'kuvvetli dondurucu yağmur',
  71: 'hafif karlı', 73: 'karlı', 75: 'yoğun karlı', 77: 'kar taneli',
  80: 'hafif sağanak', 81: 'sağanak', 82: 'şiddetli sağanak',
  85: 'hafif kar sağanağı', 86: 'kar sağanağı',
  95: 'gök gürültülü', 96: 'dolulu fırtına', 99: 'şiddetli dolulu fırtına',
};

export interface HavaSonucu {
  sehir: string;
  ulke?: string;
  sicaklik: number;
  hissedilen?: number;
  durum: string;
  enYuksek?: number;
  enDusuk?: number;
  yagisOlasiligi?: number;
  ruzgarKmS?: number;
  kaynak: 'open-meteo.com';
}

export class AliceGunlukHatasi extends Error {
  constructor(readonly durumKodu: number, mesaj: string) {
    super(mesaj);
    this.name = 'AliceGunlukHatasi';
  }
}

type Getir = (adres: string, ayar?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Open-Meteo ile anahtarsız anlık hava ve bugünün tahmini. Şehir adı dışında hiçbir veri gönderilmez. */
export async function havaDurumu(sehirHam: string, getir: Getir = fetch as unknown as Getir): Promise<HavaSonucu> {
  const sehir = sehirHam.trim().replace(/\s+/g, ' ');
  if (!SEHIR_DESENI.test(sehir)) throw new AliceGunlukHatasi(400, 'Geçerli bir şehir adı gerekli.');
  const signal = AbortSignal.timeout(HAVA_ZAMAN_ASIMI_MS);
  const konumYanit = await getir('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({
    name: sehir, count: '1', language: 'tr', format: 'json',
  }), { signal });
  if (!konumYanit.ok) throw new AliceGunlukHatasi(502, `Konum servisi yanıt vermedi (HTTP ${konumYanit.status}).`);
  const konumVeri = await konumYanit.json() as { results?: Array<{ name?: string; country?: string; latitude?: number; longitude?: number; timezone?: string }> };
  const konum = konumVeri.results?.[0];
  if (!konum || typeof konum.latitude !== 'number' || typeof konum.longitude !== 'number') {
    throw new AliceGunlukHatasi(404, `"${sehir}" bulunamadı.`);
  }
  const havaYanit = await getir('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
    latitude: String(konum.latitude),
    longitude: String(konum.longitude),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_days: '1',
    timezone: konum.timezone || 'auto',
  }), { signal });
  if (!havaYanit.ok) throw new AliceGunlukHatasi(502, `Hava servisi yanıt vermedi (HTTP ${havaYanit.status}).`);
  const veri = await havaYanit.json() as {
    current?: { temperature_2m?: number; apparent_temperature?: number; weather_code?: number; wind_speed_10m?: number };
    daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] };
  };
  const anlik = veri.current;
  if (typeof anlik?.temperature_2m !== 'number') throw new AliceGunlukHatasi(502, 'Hava verisi eksik geldi.');
  const yuvarla = (deger: unknown) => (typeof deger === 'number' && Number.isFinite(deger) ? Math.round(deger) : undefined);
  return {
    sehir: konum.name || sehir,
    ...(konum.country ? { ulke: konum.country } : {}),
    sicaklik: Math.round(anlik.temperature_2m),
    ...(yuvarla(anlik.apparent_temperature) !== undefined ? { hissedilen: yuvarla(anlik.apparent_temperature) } : {}),
    durum: HAVA_KODLARI[anlik.weather_code ?? -1] ?? 'bilinmiyor',
    ...(yuvarla(veri.daily?.temperature_2m_max?.[0]) !== undefined ? { enYuksek: yuvarla(veri.daily?.temperature_2m_max?.[0]) } : {}),
    ...(yuvarla(veri.daily?.temperature_2m_min?.[0]) !== undefined ? { enDusuk: yuvarla(veri.daily?.temperature_2m_min?.[0]) } : {}),
    ...(yuvarla(veri.daily?.precipitation_probability_max?.[0]) !== undefined ? { yagisOlasiligi: yuvarla(veri.daily?.precipitation_probability_max?.[0]) } : {}),
    ...(yuvarla(anlik.wind_speed_10m) !== undefined ? { ruzgarKmS: yuvarla(anlik.wind_speed_10m) } : {}),
    kaynak: 'open-meteo.com',
  };
}

/** JSON dosyasını atomik yazar (önce geçici dosya, sonra yeniden adlandırma). */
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

/** "18:00", "2026-12-14T18:00" veya ISO zamanı yerel saate çevirir. Saat geçtiyse ertesi gün. */
export function zamanCoz(ifade: string, simdi: Date = new Date()): Date {
  const metin = ifade.trim();
  const saat = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(metin);
  if (saat) {
    const hedef = new Date(simdi);
    hedef.setHours(Number(saat[1]), Number(saat[2]), 0, 0);
    if (hedef.getTime() <= simdi.getTime()) hedef.setDate(hedef.getDate() + 1);
    return hedef;
  }
  const yerel = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(metin);
  const zaman = yerel
    ? new Date(Number(yerel[1]), Number(yerel[2]) - 1, Number(yerel[3]), Number(yerel[4]), Number(yerel[5]), Number(yerel[6] ?? 0))
    : new Date(metin);
  if (Number.isNaN(zaman.getTime())) throw new AliceGunlukHatasi(400, 'Zaman anlaşılamadı. Örnek: 18:00 veya 2026-12-14T18:00.');
  return zaman;
}

export interface Hatirlatma {
  id: string;
  metin: string;
  zaman: string;
  olusturma: string;
  bildirildi?: string;
}

const HATIRLATMA_UST_SINIR = 200;

export class HatirlatmaDeposu {
  constructor(private readonly dosya: string, private readonly simdi: () => Date = () => new Date()) {}

  private oku(): Hatirlatma[] {
    const liste = jsonOku<Hatirlatma[]>(this.dosya, []);
    return Array.isArray(liste) ? liste : [];
  }

  ekle(metinHam: string, zamanHam: string): Hatirlatma {
    const metin = metinHam.trim().replace(/\s+/g, ' ');
    if (!metin || metin.length > 200) throw new AliceGunlukHatasi(400, 'Hatırlatma metni 1-200 karakter olmalı.');
    if (kaliciHassasTemizle(metin) !== metin || hassasTemizle(metin) !== metin) throw new AliceGunlukHatasi(400, 'Hassas bilgi hatırlatmaya yazılmaz; şifre, kod ya da kimlik numarası olmadan yeniden söyle.');
    const simdi = this.simdi();
    const zaman = zamanCoz(zamanHam, simdi);
    if (zaman.getTime() < simdi.getTime() - 60_000) throw new AliceGunlukHatasi(400, 'Geçmiş bir zamana hatırlatma kurulamaz.');
    if (zaman.getTime() > simdi.getTime() + 366 * 86_400_000) throw new AliceGunlukHatasi(400, 'Hatırlatma en fazla bir yıl sonrası için kurulabilir.');
    const liste = this.oku().filter((h) => !h.bildirildi);
    if (liste.length >= HATIRLATMA_UST_SINIR) throw new AliceGunlukHatasi(409, 'Çok fazla bekleyen hatırlatma var.');
    const kayit: Hatirlatma = { id: randomUUID().slice(0, 8), metin, zaman: zaman.toISOString(), olusturma: simdi.toISOString() };
    jsonYaz(this.dosya, [...this.oku(), kayit]);
    return kayit;
  }

  listele(): Hatirlatma[] {
    return this.oku().filter((h) => !h.bildirildi).sort((a, b) => a.zaman.localeCompare(b.zaman));
  }

  sil(id: string): boolean {
    const liste = this.oku();
    const kalan = liste.filter((h) => h.id !== id);
    if (kalan.length === liste.length) return false;
    jsonYaz(this.dosya, kalan);
    return true;
  }

  /** Vakti gelenleri bir kez döndürür ve bildirildi olarak işaretler. Bir günden eski bildirilmişleri temizler. */
  vadesiGelenler(): Hatirlatma[] {
    const simdi = this.simdi();
    const liste = this.oku();
    const gelenler: Hatirlatma[] = [];
    const sinir = simdi.getTime() - 86_400_000;
    const yeni = liste.flatMap((h) => {
      if (h.bildirildi) return Date.parse(h.bildirildi) < sinir ? [] : [h];
      if (Date.parse(h.zaman) <= simdi.getTime()) {
        const isaretli = { ...h, bildirildi: simdi.toISOString() };
        gelenler.push(isaretli);
        return [isaretli];
      }
      return [h];
    });
    if (gelenler.length || yeni.length !== liste.length) jsonYaz(this.dosya, yeni);
    return gelenler;
  }
}

export interface HafizaNotu { id: string; not: string; tarih: string }

const yerelGun = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

const HAFIZA_UST_SINIR = 60;
const HASSAS_DESEN = /şifre|sifre|parola|password|token|api ?key|anahtar|kredi kart|kart numara|iban|tc kimlik|kimlik no|cvv|doğrulama kod|dogrulama kod|gizli kod/iu;

/** Nova'nın operatör hakkında kalıcı kısa notları. Hassas bilgi kabul etmez. Notlar sonraki oturumda Nova'ya verilir. */
/**
 * Operatörün "unutma" dediği kişisel notlar. Dosya AES-256-GCM şifreli tutulur:
 * ALICE_KIMLIK_ANAHTARI varsa onu, yoksa data/alice-kimlik.key dosyasını kullanır (ilk yazmada otomatik oluşur).
 * Var olan şifreli dosya anahtarsız ya da yanlış anahtarla asla ezilmez.
 */
export class HafizaDeposu {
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

  listele(): HafizaNotu[] {
    const ham = jsonOku<unknown>(this.dosya, []);
    if (Array.isArray(ham)) return ham as HafizaNotu[];
    const kayit = ham as Partial<SifreliVeri> | null;
    if (!kayit || typeof kayit.iv !== 'string' || typeof kayit.etiket !== 'string' || typeof kayit.veri !== 'string') throw this.okunamadi();
    const anahtar = this.anahtar(false);
    if (!anahtar) throw this.okunamadi();
    try {
      const liste = JSON.parse(coz(kayit as SifreliVeri, anahtar).toString('utf8')) as unknown;
      if (Array.isArray(liste)) return liste as HafizaNotu[];
    } catch { /* aşağıda söylenir */ }
    throw this.okunamadi();
  }

  /** Boş liste dönmek "not yok" sanılır ve sonraki yazma eski notları ezerdi. */
  private okunamadi(): AliceGunlukHatasi {
    return new AliceGunlukHatasi(409, 'Kişisel hafıza okunamadı: şifre anahtarı eksik ya da farklı. Notların silinmedi, üstüne de yazılmadı.');
  }

  private yaz(liste: HafizaNotu[]): void {
    const anahtar = this.anahtar(true);
    if (!anahtar) throw new AliceGunlukHatasi(409, 'Kişisel hafıza şifreli tutulur; şifreleme anahtarı okunamadı veya oluşturulamadı.');
    jsonYaz(this.dosya, sifrele(Buffer.from(JSON.stringify(liste), 'utf8'), anahtar));
  }

  /** Dosya düz JSON ise şifreliye çevirir (anahtar yoksa otomatik oluşturur). Çevrildiyse true. */
  sifreliyeCevir(): boolean {
    const ham = jsonOku<unknown>(this.dosya, null);
    if (!Array.isArray(ham) || !this.anahtar(true)) return false;
    this.yaz(ham as HafizaNotu[]);
    return true;
  }

  ekle(notHam: string, temizle: (metin: string) => string = (m) => m): HafizaNotu {
    const not = notHam.trim().replace(/\s+/g, ' ');
    if (!not || not.length > 240) throw new AliceGunlukHatasi(400, 'Not 1-240 karakter olmalı.');
    if (HASSAS_DESEN.test(not) || kaliciHassasTemizle(not) !== not || temizle(not) !== not) throw new AliceGunlukHatasi(400, 'Hassas bilgi hafızaya yazılmaz.');
    const liste = this.listele();
    if (liste.length >= HAFIZA_UST_SINIR) throw new AliceGunlukHatasi(409, 'Hafıza dolu; önce eski bir notu sil.');
    const kayit = { id: randomUUID().slice(0, 6), not, tarih: yerelGun(this.simdi()) };
    this.yaz([...liste, kayit]);
    return kayit;
  }

  sil(id: string): boolean {
    const liste = this.listele();
    const kalan = liste.filter((n) => n.id !== id);
    if (kalan.length === liste.length) return false;
    this.yaz(kalan);
    return true;
  }

  /** Sistem talimatına eklenecek kısa metin. */
  metin(): string {
    try {
      return this.listele().map((n) => `- [${n.id}] ${n.not}`).join('\n');
    } catch {
      return '(Kişisel notlar şu an okunamıyor; sorulursa böyle söyle, "not yok" deme.)';
    }
  }
}

/** Operatörün elle doldurduğu WhatsApp rehberi: `sesli asistan dosyası` → { "Kerem": "905xxxxxxxxx" }. */
export function rehberdenNumara(dosya: string, adHam: string): string | undefined {
  const rehber = jsonOku<Record<string, unknown>>(dosya, {});
  const ad = adHam.trim().toLocaleLowerCase('tr-TR');
  if (!ad) return undefined;
  for (const [anahtar, deger] of Object.entries(rehber)) {
    if (anahtar.trim().toLocaleLowerCase('tr-TR') !== ad || typeof deger !== 'string') continue;
    const numara = deger.replace(/[^\d]/g, '');
    return /^\d{10,15}$/.test(numara) ? numara : undefined;
  }
  return undefined;
}
