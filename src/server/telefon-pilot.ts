import Fastify, { type FastifyReply } from 'fastify';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Etkinlik, ModelAjani, Soru } from '../shared/model.ts';
import { gizliTemizle, hassasTemizle } from './alice.ts';
import { ROOT } from './config.ts';
import { mevcutKlasorMu, projeYoluDogrula } from './proje.ts';
import { PlanDegistiHatasi, type JobState, type TelefonBekleyen } from './runner/jobs.ts';
import { telefonHtml, telefonJs } from './telefon-pilot-ui.ts';
import { sade } from './yonlendirici.ts';

export const TELEFON_TAM_SINIR = 100_000;
export const TELEFON_CIHAZ_AZAMI = 10;
export const TELEFON_CIHAZ_SURE_MS = 30 * 86_400_000;
export const TELEFON_KOD_SURE_MS = 5 * 60_000;
export const TELEFON_KOD_DENEME = 8;
export const TELEFON_PIN_KILIT_DENEME = 5;
export const TELEFON_PIN_KILIT_SURE_MS = 15 * 60_000;
export const TELEFON_PIN_IPTAL_DENEME = 15;
export const TELEFON_ISTEK_SAKLAMA_MS = 7 * 86_400_000;
export const TELEFON_GUNLUK_AZAMI_BAYT = 1024 * 1024;
const GOVDE_SINIRI_BAYT = 32 * 1024;
const ISTEK_BEKLEME_MS = 8_000;
const AKIS_SINIRI = 100;
const GUNLUK_SON_ADET = 20;

const CSP_BASLIGI =
  "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export class TelefonHata extends Error {
  constructor(
    readonly durumKodu: number,
    readonly kod: string,
    mesaj: string,
  ) {
    super(mesaj);
    this.name = 'TelefonHata';
  }
}

export interface TelefonProje {
  yol: string;
  ad: string;
}

export interface TelefonIs {
  id: string;
  baslik: string;
  projeAd: string;
  ajan: ModelAjani;
  durum: JobState;
  mod: string;
  guncellendi: string;
}

export interface TelefonBag {
  projeler: () => readonly TelefonProje[];
  isler: () => readonly TelefonIs[];
  isOku?: (id: string) => TelefonIs | undefined;
  bekleyenler: (isId?: string) => readonly TelefonBekleyen[];
  akis: (id: string) => readonly Etkinlik[] | undefined;
  baslat: (istek: {
    id: string;
    projeYolu: string;
    metin: string;
    mod: 'plan' | 'acceptEdits';
  }) => Promise<{ id: string }> | { id: string };
  mesaj: (istek: { id: string; isId: string; metin: string }) => Promise<void> | void;
  durdur: (isId: string) => Promise<unknown> | void;
  soruCevapla: (isId: string, soruId: string, cevaplar: Record<string, string>) => Promise<void> | void;
  izinCevapla: (isId: string, olayId: string, karar: 'izin' | 'red') => Promise<void> | void;
  planCevapla: (isId: string, olayId: string, onay: boolean, not?: string) => Promise<void> | void;
}

export interface TelefonAyar {
  acik: boolean;
  koken: string;
  pinVar: boolean;
  pinTuz: string | null;
  pinOzet: string | null;
  guncellendi: number;
}

export interface TelefonCihazOzet {
  id: string;
  ad: string;
  eklendi: number;
  sonGorulme: number;
  kilitli?: true;
}

export interface TelefonGunlukKaydi {
  t: string;
  cihaz: string;
  cihazId: string;
  islem: string;
  is: string;
  arac?: string;
  sonuc: string;
}

export interface TelefonGunlukOzet {
  t: string;
  cihaz: string;
  islem: string;
  sonuc: string;
}

type DurumBekleyen =
  | { tur: 'soru'; id: string; sorular: Soru[] }
  | { tur: 'izin'; id: string; arac: string; tam: string; pcden?: true }
  | { tur: 'plan'; id: string; tam: string; pcden?: true };

interface CihazSatiri {
  id: string;
  ad: string;
  token_iz: string;
  eklendi: number;
  son_gorulme: number;
  iptal: number | null;
  pin_yanlis: number;
  pin_toplam_yanlis: number;
  kilit_bitis: number | null;
}

interface IstekSatiri {
  id: string;
  cihaz: string;
  iz: string;
  durum: string;
  sonuc: string | null;
  t: number;
}

interface IstekSonuc {
  status: number;
  body: Record<string, unknown>;
}

const sha256Hex = (deger: string): string => createHash('sha256').update(deger).digest('hex');

const ayniMetin = (a: string, b: string): boolean => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
};

export function projeIdHesapla(yol: string): string {
  return sha256Hex(path.resolve(yol)).slice(0, 24);
}

/** Tailscale HTTPS (.ts.net, portsuz) ya da test için yerel loopback kökeni. */
export function telefonKokeni(ham: string): URL {
  const u = new URL(ham);
  const yerel = u.protocol === 'http:' && u.hostname === '127.0.0.1' && Boolean(u.port);
  const tailnet =
    u.protocol === 'https:' &&
    u.hostname.endsWith('.ts.net') &&
    u.hostname.length > '.ts.net'.length &&
    !u.hostname.startsWith('.') &&
    !u.port;
  if (u.origin !== ham || (!yerel && !tailnet)) {
    throw new Error('Telefon için HTTPS .ts.net adresi veya yerel test adresi gerekli.');
  }
  return u;
}

/** 6-12 rakam; tümü aynı ya da ardışık (123456, 654321 gibi) PIN kabul edilmez. */
export function pinPolitikasiKontrol(pin: string): string | undefined {
  if (!/^\d{6,12}$/.test(pin)) {
    return 'PIN 6 ile 12 rakam arasında olmalı.';
  }
  if (/^(\d)\1+$/.test(pin)) {
    return 'PIN tümü aynı rakamlardan oluşamaz.';
  }
  let artan = true;
  let azalan = true;
  for (let i = 1; i < pin.length; i++) {
    const fark = (pin.charCodeAt(i) - pin.charCodeAt(i - 1) + 10) % 10;
    if (fark !== 1) artan = false;
    if (fark !== 9) azalan = false;
  }
  if (artan || azalan) {
    return 'PIN ardışık rakamlardan (123456 gibi) oluşamaz.';
  }
  return undefined;
}

function scryptAsync(pin: string, tuz: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(pin.normalize('NFKC'), tuz, 32, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function pinOzetle(pin: string): Promise<{ tuz: string; ozet: string }> {
  const tuz = randomBytes(16);
  const ozet = await scryptAsync(pin, tuz);
  return { tuz: tuz.toString('hex'), ozet: ozet.toString('hex') };
}

export async function pinDogrulaAsync(pin: string, tuzHex: string, ozetHex: string): Promise<boolean> {
  const tuz = Buffer.from(tuzHex, 'hex');
  const beklenen = Buffer.from(ozetHex, 'hex');
  const aday = await scryptAsync(pin, tuz);
  return beklenen.length === aday.length && timingSafeEqual(beklenen, aday);
}

/** Kritik eylem kalıpları (api.ts ile aynı kurallar): mesajda geçerse PIN gerekir. */
export function kritikIs(metin: string): boolean {
  const kalan = sade(metin)
    .replace(/\b(?:claude|gpt|codex|gemini)\w*(?:\s+(?:ekib|ekip|ajan|serid|tarafin)\w*)?\s+gonder\w*\b/g, ' ')
    .replace(/\b(?:ajan|ekib|ekip|baskan|serid)\w*\s+gonder\w*\b/g, ' ')
    .replace(/\b(?:css|stil\w*|satir\w*|bosluk\w*|yorum\s+satir\w*|buton\w*|ikon\w*|class\w*|sinif\w*|uyari\w*|log\w*)\s+sil\w*\b/g, ' ');
  return /\b(?:sil\w*|delete\w*|drop\s+(?:table|database)|rm\s+\w+|formatla\w*|yayinla\w*|yayina\s+al\w*|publish\w*|deploy\w*|git\s+push|reklam\s+(?:cik\w*|ver\w*|baslat\w*)|harca\w*|satin\s+al\w*|odeme\w*|pay\s+\w+|gonder\w*|send\s+\w+|izin\s+degistir\w*|yetki\s+(?:ver\w*|kaldir\w*)|hesab\w*\s+(?:kapat\w*|degistir\w*)|dns\s+(?:guncelle\w*|degistir\w*)|butce\w*\s+(?:artir\w*|belirle\w*|degistir\w*))\b/.test(kalan);
}

function kanonikJson(deger: unknown): string {
  if (deger === null || typeof deger !== 'object') return JSON.stringify(deger);
  if (Array.isArray(deger)) return '[' + deger.map(kanonikJson).join(',') + ']';
  const nesne = deger as Record<string, unknown>;
  const anahtarlar = Object.keys(nesne)
    .filter((k) => nesne[k] !== undefined)
    .sort();
  return '{' + anahtarlar.map((k) => JSON.stringify(k) + ':' + kanonikJson(nesne[k])).join(',') + '}';
}

const idAlani = z.string().uuid();
const isIdAlani = z.string().trim().min(1).max(200);
const onayIdAlani = z.string().trim().min(1).max(200);
const pinAlani = z.string().max(32).optional();
const metinAlani = z
  .string()
  .refine((s) => s.trim().length >= 1, 'boş')
  .refine((s) => s.length <= 8000, 'uzun');

/** İzin verilen altı telefon işlemi; fazladan her alan reddedilir. */
export const islemSemasi = z.discriminatedUnion('islem', [
  z
    .object({
      id: idAlani,
      islem: z.literal('baslat'),
      proje: z.string().regex(/^[a-f0-9]{24}$/),
      metin: metinAlani,
      mod: z.enum(['plan', 'acceptEdits']),
      pin: pinAlani,
    })
    .strict(),
  z
    .object({
      id: idAlani,
      islem: z.literal('mesaj'),
      is: isIdAlani,
      metin: metinAlani,
      pin: pinAlani,
    })
    .strict(),
  z
    .object({
      id: idAlani,
      islem: z.literal('durdur'),
      is: isIdAlani,
    })
    .strict(),
  z
    .object({
      id: idAlani,
      islem: z.literal('soru'),
      is: isIdAlani,
      onay: onayIdAlani,
      cevaplar: z.record(z.string().min(1).max(1000), z.string().max(4000)),
    })
    .strict(),
  z
    .object({
      id: idAlani,
      islem: z.literal('izin'),
      is: isIdAlani,
      onay: onayIdAlani,
      karar: z.enum(['izin', 'red']),
      pin: pinAlani,
    })
    .strict(),
  z
    .object({
      id: idAlani,
      islem: z.literal('plan'),
      is: isIdAlani,
      onay: onayIdAlani,
      karar: z.enum(['onay', 'duzelt']),
      not: z.string().max(4000).optional(),
      pin: pinAlani,
    })
    .strict(),
]);

const esleSekilSemasi = z
  .object({
    kod: z.string(),
    ad: z.string().trim().min(1).max(40),
  })
  .strict();

/** Telefon denetim günlüğü (`telefon-gunluk.jsonl`). PIN, token, kod ve mesaj metni asla yazılmaz. */
export class TelefonGunluk {
  private readonly bellek: TelefonGunlukKaydi[] = [];

  constructor(
    private readonly dosya: string | undefined,
    private readonly saat: () => number = Date.now,
    private readonly azamiBayt: number = TELEFON_GUNLUK_AZAMI_BAYT,
  ) {}

  yaz(kayit: Omit<TelefonGunlukKaydi, 't'>): void {
    const satir: TelefonGunlukKaydi = {
      t: new Date(this.saat()).toISOString(),
      cihaz: kayit.cihaz.slice(0, 60),
      cihazId: kayit.cihazId.slice(0, 80),
      islem: kayit.islem.slice(0, 40),
      is: kayit.is.slice(0, 80),
      ...(kayit.arac ? { arac: kayit.arac.slice(0, 60) } : {}),
      sonuc: kayit.sonuc.slice(0, 80),
    };
    this.bellek.push(satir);
    if (this.bellek.length > GUNLUK_SON_ADET) this.bellek.shift();
    if (!this.dosya) return;
    try {
      mkdirSync(path.dirname(this.dosya), { recursive: true });
      if (existsSync(this.dosya) && statSync(this.dosya).size >= this.azamiBayt) {
        const yedek = this.dosya + '.1';
        try {
          rmSync(yedek, { force: true });
        } catch {
          // Eski yedek silinemezse yeniden adlandırmayı yine dene.
        }
        renameSync(this.dosya, yedek);
      }
      appendFileSync(this.dosya, JSON.stringify(satir) + '\n', { encoding: 'utf8' });
    } catch {
      // Günlük yazım hatası isteği düşürmez.
    }
  }

  sonKayitlar(adet = GUNLUK_SON_ADET): TelefonGunlukOzet[] {
    if (!this.dosya) {
      return this.bellek
        .slice(-adet)
        .reverse()
        .map(({ t, cihaz, islem, sonuc }) => ({ t, cihaz, islem, sonuc }));
    }
    const satirlar: TelefonGunlukKaydi[] = [];
    const oku = (yol: string) => {
      if (!existsSync(yol)) return;
      try {
        const metin = readFileSync(yol, 'utf8');
        for (const ham of metin.split('\n')) {
          if (!ham.trim()) continue;
          try {
            const p = JSON.parse(ham) as Partial<TelefonGunlukKaydi>;
            if (typeof p.t === 'string' && typeof p.islem === 'string' && typeof p.sonuc === 'string') {
              satirlar.push({
                t: p.t,
                cihaz: typeof p.cihaz === 'string' ? p.cihaz : '',
                cihazId: typeof p.cihazId === 'string' ? p.cihazId : '',
                islem: p.islem,
                is: typeof p.is === 'string' ? p.is : '',
                ...(typeof p.arac === 'string' ? { arac: p.arac } : {}),
                sonuc: p.sonuc,
              });
            }
          } catch {
            // Bozuk satırı atla.
          }
        }
      } catch {
        // Dosya okunamazsa devam et.
      }
    };
    const onceki = this.dosya + '.1';
    if (existsSync(onceki)) oku(onceki);
    oku(this.dosya);
    return satirlar
      .slice(-adet)
      .reverse()
      .map(({ t, cihaz, islem, sonuc }) => ({ t, cihaz, islem, sonuc }));
  }
}

export type PinDenemeSonuc =
  | { ok: true; yanlis: number; toplam: number; kilitBitis: number | null; tuz: string; ozet: string }
  | { ok: false; durum: 401; kod: 'esleme'; hata: string }
  | { ok: false; durum: 423; kod: 'pin-kilit'; hata: string; saniye: number }
  | { ok: false; durum: 403; kod: 'pin-gerekli'; hata: string };

/** Ayar, cihaz, PIN sayaçları ve istek tekilleştirme için SQLite deposu. Eski pilot_* tablolarına dokunmaz. */
export class TelefonDepo {
  private readonly db: DatabaseSync;
  private kapali = false;

  constructor(dosya: string, saat: () => number = Date.now) {
    if (dosya !== ':memory:') {
      mkdirSync(path.dirname(dosya), { recursive: true });
    }
    this.db = new DatabaseSync(dosya);
    this.db.exec(`PRAGMA busy_timeout = 2500;
      CREATE TABLE IF NOT EXISTS telefon_ayar (
        id INTEGER PRIMARY KEY CHECK(id=1),
        acik INTEGER NOT NULL DEFAULT 0,
        koken TEXT NOT NULL DEFAULT '',
        pin_tuz TEXT,
        pin_ozet TEXT,
        guncellendi INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS telefon_cihaz (
        id TEXT PRIMARY KEY,
        ad TEXT NOT NULL,
        token_iz TEXT NOT NULL UNIQUE,
        eklendi INTEGER NOT NULL,
        son_gorulme INTEGER NOT NULL,
        iptal INTEGER,
        pin_yanlis INTEGER NOT NULL DEFAULT 0,
        pin_toplam_yanlis INTEGER NOT NULL DEFAULT 0,
        kilit_bitis INTEGER
      );
      CREATE TABLE IF NOT EXISTS telefon_istek (
        id TEXT PRIMARY KEY,
        cihaz TEXT NOT NULL,
        iz TEXT NOT NULL,
        durum TEXT NOT NULL,
        sonuc TEXT,
        t INTEGER NOT NULL
      );
      INSERT OR IGNORE INTO telefon_ayar (id, acik, koken, pin_tuz, pin_ozet, guncellendi)
      VALUES (1, 0, '', NULL, NULL, 0);`);
    this.db.prepare('DELETE FROM telefon_istek WHERE t < ?').run(saat() - TELEFON_ISTEK_SAKLAMA_MS);
  }

  kapat(): void {
    if (this.kapali) return;
    this.kapali = true;
    this.db.close();
  }

  ayarOku(): TelefonAyar {
    const r = this.db
      .prepare('SELECT acik, koken, pin_tuz, pin_ozet, guncellendi FROM telefon_ayar WHERE id = 1')
      .get() as
      | { acik: number; koken: string; pin_tuz: string | null; pin_ozet: string | null; guncellendi: number }
      | undefined;
    if (!r) {
      return { acik: false, koken: '', pinVar: false, pinTuz: null, pinOzet: null, guncellendi: 0 };
    }
    return {
      acik: r.acik === 1,
      koken: r.koken,
      pinVar: Boolean(r.pin_tuz && r.pin_ozet),
      pinTuz: r.pin_tuz,
      pinOzet: r.pin_ozet,
      guncellendi: r.guncellendi,
    };
  }

  ayarKaydet(guncel: {
    acik: boolean;
    koken: string;
    pinTuz: string | null;
    pinOzet: string | null;
    guncellendi: number;
  }): void {
    this.db
      .prepare('UPDATE telefon_ayar SET acik = ?, koken = ?, pin_tuz = ?, pin_ozet = ?, guncellendi = ? WHERE id = 1')
      .run(guncel.acik ? 1 : 0, guncel.koken, guncel.pinTuz, guncel.pinOzet, guncel.guncellendi);
  }

  suresiDolanCihazlariTemizle(simdi: number): void {
    this.db
      .prepare('UPDATE telefon_cihaz SET iptal = ? WHERE iptal IS NULL AND son_gorulme <= ?')
      .run(simdi, simdi - TELEFON_CIHAZ_SURE_MS);
  }

  aktifCihazSayisi(simdi: number): number {
    this.suresiDolanCihazlariTemizle(simdi);
    const r = this.db.prepare('SELECT COUNT(*) AS adet FROM telefon_cihaz WHERE iptal IS NULL').get() as {
      adet: number;
    };
    return Number(r.adet);
  }

  cihazEkle(kayit: { id: string; ad: string; tokenIz: string; simdi: number }): void {
    this.db
      .prepare(
        'INSERT INTO telefon_cihaz (id, ad, token_iz, eklendi, son_gorulme, iptal, pin_yanlis, pin_toplam_yanlis, kilit_bitis) VALUES (?, ?, ?, ?, ?, NULL, 0, 0, NULL)',
      )
      .run(kayit.id, kayit.ad, kayit.tokenIz, kayit.simdi, kayit.simdi);
  }

  cihazListele(simdi: number): TelefonCihazOzet[] {
    this.suresiDolanCihazlariTemizle(simdi);
    const satirlar = this.db
      .prepare(
        'SELECT id, ad, eklendi, son_gorulme, kilit_bitis FROM telefon_cihaz WHERE iptal IS NULL ORDER BY eklendi DESC',
      )
      .all() as Array<{
      id: string;
      ad: string;
      eklendi: number;
      son_gorulme: number;
      kilit_bitis: number | null;
    }>;
    return satirlar.map((c) => ({
      id: c.id,
      ad: c.ad,
      eklendi: c.eklendi,
      sonGorulme: c.son_gorulme,
      ...(c.kilit_bitis !== null && c.kilit_bitis > simdi ? { kilitli: true as const } : {}),
    }));
  }

  cihazBul(tokenIz: string, simdi: number): { id: string; ad: string } | null {
    const kayit = this.db
      .prepare('SELECT id, ad, token_iz, son_gorulme, iptal FROM telefon_cihaz WHERE token_iz = ? AND iptal IS NULL')
      .get(tokenIz) as Pick<CihazSatiri, 'id' | 'ad' | 'token_iz' | 'son_gorulme' | 'iptal'> | undefined;
    if (!kayit || !ayniMetin(kayit.token_iz, tokenIz)) return null;
    if (simdi - kayit.son_gorulme >= TELEFON_CIHAZ_SURE_MS) {
      this.db.prepare('UPDATE telefon_cihaz SET iptal = ? WHERE id = ? AND iptal IS NULL').run(simdi, kayit.id);
      return null;
    }
    this.db.prepare('UPDATE telefon_cihaz SET son_gorulme = ? WHERE id = ?').run(simdi, kayit.id);
    return { id: kayit.id, ad: kayit.ad };
  }

  cihazAktifMi(cihazId: string, simdi: number): boolean {
    const kayit = this.db
      .prepare('SELECT id, son_gorulme, iptal FROM telefon_cihaz WHERE id = ?')
      .get(cihazId) as Pick<CihazSatiri, 'id' | 'son_gorulme' | 'iptal'> | undefined;
    if (!kayit || kayit.iptal !== null) return false;
    return simdi - kayit.son_gorulme < TELEFON_CIHAZ_SURE_MS;
  }

  cihazIptalEt(cihazId: string, simdi: number): { id: string; ad: string } | null {
    const kayit = this.db
      .prepare('SELECT id, ad FROM telefon_cihaz WHERE id = ? AND iptal IS NULL')
      .get(cihazId) as { id: string; ad: string } | undefined;
    if (!kayit) return null;
    this.db.prepare('UPDATE telefon_cihaz SET iptal = ? WHERE id = ? AND iptal IS NULL').run(simdi, cihazId);
    return kayit;
  }

  tumCihazlariIptalEt(simdi: number): number {
    const res = this.db.prepare('UPDATE telefon_cihaz SET iptal = ? WHERE iptal IS NULL').run(simdi);
    return Number(res.changes);
  }

  /** PIN istemeden önce cihazın kilitli veya iptal olup olmadığını denetler. */
  pinKilitKontrol(
    cihazId: string,
    simdi: number,
  ):
    | { durum: 401; kod: 'esleme'; hata: string }
    | { durum: 423; kod: 'pin-kilit'; hata: string; saniye: number }
    | null {
    const c = this.db
      .prepare('SELECT iptal, son_gorulme, pin_toplam_yanlis, kilit_bitis FROM telefon_cihaz WHERE id = ?')
      .get(cihazId) as Pick<CihazSatiri, 'iptal' | 'son_gorulme' | 'pin_toplam_yanlis' | 'kilit_bitis'> | undefined;
    if (!c || c.iptal !== null || simdi - c.son_gorulme >= TELEFON_CIHAZ_SURE_MS) {
      return { durum: 401, kod: 'esleme', hata: 'Eşleştirme gerekli.' };
    }
    if (c.pin_toplam_yanlis >= TELEFON_PIN_IPTAL_DENEME && (c.kilit_bitis === null || c.kilit_bitis <= simdi)) {
      this.db.prepare('UPDATE telefon_cihaz SET iptal = ? WHERE id = ? AND iptal IS NULL').run(simdi, cihazId);
      return {
        durum: 401,
        kod: 'esleme',
        hata: "Çok fazla yanlış PIN denemesi nedeniyle cihaz iptal edildi. PC'den yeniden eşleştirin.",
      };
    }
    if (c.kilit_bitis !== null && c.kilit_bitis > simdi) {
      const saniye = Math.max(1, Math.ceil((c.kilit_bitis - simdi) / 1000));
      return {
        durum: 423,
        kod: 'pin-kilit',
        hata: 'Çok fazla yanlış PIN denemesi. Bir süre sonra tekrar deneyin.',
        saniye,
      };
    }
    return null;
  }

  /** Deneme sayacını scrypt doğrulamasından ÖNCE senkron artırır (paralel tahmin koruması). */
  pinDenemeBaslat(cihazId: string, simdi: number): PinDenemeSonuc {
    const ayar = this.ayarOku();
    if (!ayar.pinTuz || !ayar.pinOzet) {
      return { ok: false, durum: 403, kod: 'pin-gerekli', hata: "PC'de telefon PIN'i ayarlı değil." };
    }
    const c = this.db
      .prepare('SELECT iptal, son_gorulme, pin_yanlis, pin_toplam_yanlis, kilit_bitis FROM telefon_cihaz WHERE id = ?')
      .get(cihazId) as
      | Pick<CihazSatiri, 'iptal' | 'son_gorulme' | 'pin_yanlis' | 'pin_toplam_yanlis' | 'kilit_bitis'>
      | undefined;
    if (!c || c.iptal !== null || simdi - c.son_gorulme >= TELEFON_CIHAZ_SURE_MS) {
      return { ok: false, durum: 401, kod: 'esleme', hata: 'Eşleştirme gerekli.' };
    }
    if (c.kilit_bitis !== null && c.kilit_bitis > simdi) {
      const saniye = Math.max(1, Math.ceil((c.kilit_bitis - simdi) / 1000));
      return {
        ok: false,
        durum: 423,
        kod: 'pin-kilit',
        hata: 'Çok fazla yanlış PIN denemesi. Bir süre sonra tekrar deneyin.',
        saniye,
      };
    }
    if (c.pin_toplam_yanlis >= TELEFON_PIN_IPTAL_DENEME) {
      this.db.prepare('UPDATE telefon_cihaz SET iptal = ? WHERE id = ? AND iptal IS NULL').run(simdi, cihazId);
      return {
        ok: false,
        durum: 401,
        kod: 'esleme',
        hata: "Çok fazla yanlış PIN denemesi nedeniyle cihaz iptal edildi. PC'den yeniden eşleştirin.",
      };
    }

    const mevcutYanlis = c.kilit_bitis !== null && c.kilit_bitis <= simdi ? 0 : c.pin_yanlis;
    const yeniYanlis = mevcutYanlis + 1;
    const yeniToplam = c.pin_toplam_yanlis + 1;
    const yeniKilit = yeniYanlis >= TELEFON_PIN_KILIT_DENEME ? simdi + TELEFON_PIN_KILIT_SURE_MS : null;

    this.db
      .prepare('UPDATE telefon_cihaz SET pin_yanlis = ?, pin_toplam_yanlis = ?, kilit_bitis = ? WHERE id = ?')
      .run(yeniYanlis, yeniToplam, yeniKilit, cihazId);

    return {
      ok: true,
      yanlis: yeniYanlis,
      toplam: yeniToplam,
      kilitBitis: yeniKilit,
      tuz: ayar.pinTuz,
      ozet: ayar.pinOzet,
    };
  }

  pinBasarili(cihazId: string): void {
    this.db
      .prepare(
        'UPDATE telefon_cihaz SET pin_yanlis = 0, pin_toplam_yanlis = 0, kilit_bitis = NULL WHERE id = ? AND iptal IS NULL',
      )
      .run(cihazId);
  }

  istekOku(id: string): IstekSatiri | undefined {
    return this.db
      .prepare('SELECT id, cihaz, iz, durum, sonuc, t FROM telefon_istek WHERE id = ?')
      .get(id) as IstekSatiri | undefined;
  }

  istekSahiplen(id: string, cihazId: string, istekIz: string, simdi: number): boolean {
    const res = this.db
      .prepare("INSERT OR IGNORE INTO telefon_istek (id, cihaz, iz, durum, sonuc, t) VALUES (?, ?, ?, 'calisiyor', NULL, ?)")
      .run(id, cihazId, istekIz, simdi);
    return Number(res.changes) > 0;
  }

  /** İşlem hiç çalışmadıysa kimlik serbest kalır; telefon aynı isteği PIN ile yeniden yollar. */
  istekBirak(id: string): void {
    this.db.prepare('DELETE FROM telefon_istek WHERE id = ?').run(id);
  }

  istekTamamla(id: string, sonuc: IstekSonuc): void {
    this.db
      .prepare("UPDATE telefon_istek SET durum = 'bitti', sonuc = ? WHERE id = ?")
      .run(JSON.stringify(sonuc), id);
  }
}

export interface TelefonPilotSecenek {
  dosya?: string;
  depo?: TelefonDepo;
  gunluk?: TelefonGunluk;
  gunlukDosyasi?: string;
  koken: string;
  cihazAdi: string;
  bag: TelefonBag;
  saat?: () => number;
  publicDir?: string;
}

export interface EslemeKodu {
  kod: string;
  bitis: number;
}

/** Telefona giden her metin sohbetle aynı süzgeçten geçer. */
function telefonMetni(metin: string): string {
  return gizliTemizle(hassasTemizle(metin), [process.env.GEMINI_API_KEY, process.env.ALICE_KIMLIK_ANAHTARI]);
}

/** Gizlenince aynı görünen metinler numarayla ayrılır; seçilen seçenek karışmasın. */
function ayirt(metinler: string[]): string[] {
  const gorulen = new Set<string>();
  return metinler.map((metin) => {
    let ad = metin;
    for (let no = 2; gorulen.has(ad); no++) ad = `${metin} (${no})`;
    gorulen.add(ad);
    return ad;
  });
}

function telefonSorulari(sorular: Soru[]): Soru[] {
  const basliklar = ayirt(sorular.map((s) => telefonMetni(s.question)));
  return sorular.map((s, sira) => ({
    ...s,
    question: basliklar[sira]!,
    ...(s.header ? { header: telefonMetni(s.header) } : {}),
    options: s.options.map((o, i, hepsi) => ({
      ...o,
      label: ayirt(hepsi.map((x) => telefonMetni(x.label)))[i]!,
      ...(o.description ? { description: telefonMetni(o.description) } : {}),
    })),
  }));
}

/** Süzülmüş soru ve seçenekle gelen yanıtı ajanın beklediği asıl metne çevirir. */
function telefonCevaplari(sorular: Soru[], cevaplar: Record<string, string>): Record<string, string> {
  const gorunen = telefonSorulari(sorular);
  return Object.fromEntries(Object.entries(cevaplar).map(([soru, cevap]) => {
    const i = gorunen.findIndex((s) => s.question === soru);
    if (i < 0) return [soru, cevap];
    const { options: asil, multiSelect, question } = sorular[i]!;
    const secenekler = gorunen[i]!.options;
    if (!multiSelect) return [question, asil[secenekler.findIndex((o) => o.label === cevap)]?.label ?? cevap];
    // Telefon seçilenleri seçenek sırasıyla, serbest metni sonda yollar; serbest metnin içine gizli değer yazılmaz.
    const parcalar: string[] = [];
    let kalan = cevap;
    secenekler.forEach((o, n) => {
      if (kalan !== o.label && !kalan.startsWith(o.label + ', ')) return;
      parcalar.push(asil[n]!.label);
      kalan = kalan.slice(o.label.length + 2);
    });
    if (kalan) parcalar.push(kalan);
    return [question, parcalar.join(', ')];
  }));
}

function bekleyenBicimle(b: TelefonBekleyen): DurumBekleyen {
  if (b.tur === 'soru') {
    return { tur: 'soru', id: b.id, sorular: telefonSorulari(b.sorular) };
  }
  const uzun = b.tam.length > TELEFON_TAM_SINIR;
  // Önce süz, sonra kes: kesik yerinde kalan yarım anahtar süzgeçten kaçmasın.
  const temiz = telefonMetni(b.tam);
  const tam = uzun ? temiz.slice(0, TELEFON_TAM_SINIR) : temiz;
  if (b.tur === 'izin') {
    return { tur: 'izin', id: b.id, arac: b.arac, tam, ...(uzun ? { pcden: true as const } : {}) };
  }
  return { tur: 'plan', id: b.id, tam, ...(uzun ? { pcden: true as const } : {}) };
}

function hatayiSonucaCevir(err: unknown): IstekSonuc {
  if (err instanceof TelefonHata) {
    return { status: err.durumKodu, body: { hata: err.message, kod: err.kod } };
  }
  if (err instanceof PlanDegistiHatasi) {
    return { status: 409, body: { hata: 'Bu plan başka bir yerden zaten cevaplandı.', kod: 'cevaplandi' } };
  }
  const mesaj = String((err as Error)?.message ?? '').trim();
  if (
    mesaj.includes('bekleyen izin isteği yok') ||
    mesaj.includes('bekleyen plan onayı yok') ||
    mesaj.includes('zaten cevaplandı') ||
    mesaj.includes('plan değişti')
  ) {
    return { status: 409, body: { hata: 'Bu istek başka bir yerden zaten cevaplandı.', kod: 'cevaplandi' } };
  }
  if (mesaj.includes('iş bulunamadı')) {
    return { status: 404, body: { hata: 'İş bulunamadı.', kod: 'yok' } };
  }
  if (mesaj.includes('oturumu henüz oluşmadı') || mesaj.includes('mesaj boş')) {
    return { status: 400, body: { hata: mesaj, kod: 'gecersiz' } };
  }
  return { status: 500, body: { hata: 'İşlem tamamlanamadı.', kod: 'hata' } };
}

function zamanAsimiIleBekle<T>(soz: Promise<T>, sureMs: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const zamanlayici = setTimeout(() => resolve(undefined), sureMs);
    zamanlayici.unref();
    soz.then(
      (deger) => {
        clearTimeout(zamanlayici);
        resolve(deger);
      },
      () => {
        clearTimeout(zamanlayici);
        resolve(undefined);
      },
    );
  });
}

export function telefonPilotKur(opts: TelefonPilotSecenek) {
  const u = telefonKokeni(opts.koken);
  const saat = opts.saat ?? Date.now;
  const depoSahibi = !opts.depo;
  const depo = opts.depo ?? new TelefonDepo(opts.dosya ?? ':memory:', saat);
  const gunluk = opts.gunluk ?? new TelefonGunluk(opts.gunlukDosyasi, saat);
  const publicDir = opts.publicDir ?? path.join(ROOT, 'public');
  const calisanIstekler = new Map<string, Promise<IstekSonuc>>();

  const app = Fastify({
    logger: false,
    bodyLimit: GOVDE_SINIRI_BAYT,
    requestTimeout: 10_000,
    keepAliveTimeout: 4_000,
  });

  let esleme: { iz: string; bitis: number; kalan: number } | null = null;

  function kodUret(): EslemeKodu {
    const kod = randomBytes(12).toString('hex');
    const bitis = saat() + TELEFON_KOD_SURE_MS;
    esleme = { iz: sha256Hex(kod), bitis, kalan: TELEFON_KOD_DENEME };
    return { kod, bitis };
  }

  function kodKapat(): void {
    esleme = null;
  }

  async function pinAyarla(pin: string): Promise<void> {
    const hata = pinPolitikasiKontrol(pin);
    if (hata) throw new TelefonHata(400, 'gecersiz', hata);
    const { tuz, ozet } = await pinOzetle(pin);
    const mevcut = depo.ayarOku();
    depo.ayarKaydet({
      acik: mevcut.acik,
      koken: mevcut.koken || u.origin,
      pinTuz: tuz,
      pinOzet: ozet,
      guncellendi: saat(),
    });
  }

  function cihazIptal(id: string): boolean {
    const silinen = depo.cihazIptalEt(id, saat());
    if (!silinen) return false;
    gunluk.yaz({ cihaz: silinen.ad, cihazId: silinen.id, islem: 'iptal', is: '', sonuc: 'tamam' });
    return true;
  }

  function bagKes(): void {
    depo.tumCihazlariIptalEt(saat());
    esleme = null;
    gunluk.yaz({ cihaz: 'PC', cihazId: '', islem: 'iptal', is: '', sonuc: 'hepsi' });
  }

  function isOku(id: string): TelefonIs | undefined {
    if (opts.bag.isOku) return opts.bag.isOku(id);
    return opts.bag.isler().find((i) => i.id === id);
  }

  function cihazDogrula(auth: string | undefined): { id: string; ad: string } | null {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(auth ?? '')?.[1];
    if (!token) return null;
    return depo.cihazBul(sha256Hex(token), saat());
  }

  app.addHook('onClose', async () => {
    esleme = null;
    if (depoSahibi) depo.kapat();
  });

  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Content-Type-Options', 'nosniff')
      .header('X-Frame-Options', 'DENY')
      .header('Content-Security-Policy', CSP_BASLIGI);

    if (req.headers['tailscale-funnel-request'] !== undefined) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'istek', is: '', sonuc: 'red:funnel' });
      return reply.code(403).send({
        hata: 'Tailscale Funnel desteklenmez. Yalnız özel Tailnet erişimi kullanın.',
        kod: 'funnel',
      });
    }
    if (req.headers.host?.toLowerCase() !== u.host) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'istek', is: '', sonuc: 'red:koken' });
      return reply.code(421).send({ hata: 'Geçersiz adres.', kod: 'gecersiz' });
    }
    const origin = req.headers.origin;
    if ((req.method !== 'GET' && req.method !== 'HEAD' && origin !== u.origin) || (origin && origin !== u.origin)) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'istek', is: '', sonuc: 'red:koken' });
      return reply.code(403).send({ hata: 'Bu istek telefon sayfasından gelmedi.', kod: 'gecersiz' });
    }
  });

  app.setNotFoundHandler(async (_req, reply) => {
    return reply.code(404).send({ hata: 'Bulunamadı.', kod: 'yok' });
  });

  app.setErrorHandler(async (err, _req, reply) => {
    const kod = (err as { statusCode?: number }).statusCode;
    if (kod === 413) {
      return reply.code(413).send({ hata: 'İstek gövdesi çok büyük.', kod: 'gecersiz' });
    }
    if (kod === 400 || kod === 415) {
      return reply.code(kod).send({ hata: 'Geçersiz istek gövdesi.', kod: 'gecersiz' });
    }
    return reply.code(500).send({ hata: 'İşlem tamamlanamadı.', kod: 'hata' });
  });

  app.get('/', async (_req, reply) => reply.type('text/html; charset=utf-8').send(telefonHtml));
  app.get('/telefon.js', async (_req, reply) => reply.type('text/javascript; charset=utf-8').send(telefonJs));
  for (const dosyaAdi of ['dil.js', 'dil-en.js'] as const) {
    app.get('/' + dosyaAdi, async (_req, reply) => {
      const tamYol = path.join(publicDir, dosyaAdi);
      if (!existsSync(tamYol)) return reply.code(404).send({ hata: 'Bulunamadı.', kod: 'yok' });
      return reply.type('text/javascript; charset=utf-8').send(readFileSync(tamYol, 'utf8'));
    });
  }

  app.post('/esle', async (req, reply) => {
    const an = saat();
    const es = esleme;
    if (!es || es.bitis <= an || es.kalan <= 0) {
      esleme = null;
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'esle', is: '', sonuc: 'red:kod-kapali' });
      return reply.code(429).send({ hata: "Kod kapalı veya süresi doldu. PC'den yeni kod alın.", kod: 'kod-kapali' });
    }
    const sekil = esleSekilSemasi.safeParse(req.body);
    if (!sekil.success) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'esle', is: '', sonuc: 'red:gecersiz' });
      return reply.code(400).send({ hata: 'Geçersiz eşleştirme isteği.', kod: 'gecersiz' });
    }
    const kodHam = sekil.data.kod.trim().toLowerCase();
    const ad = sekil.data.ad;
    if (!/^[a-f0-9]{24}$/.test(kodHam) || !ayniMetin(es.iz, sha256Hex(kodHam))) {
      es.kalan--;
      if (es.kalan <= 0) esleme = null;
      gunluk.yaz({ cihaz: ad, cihazId: '', islem: 'esle', is: '', sonuc: 'red:kod-yanlis' });
      return reply.code(403).send({ hata: 'Kod yanlış.', kod: 'kod-yanlis' });
    }
    if (depo.aktifCihazSayisi(an) >= TELEFON_CIHAZ_AZAMI) {
      gunluk.yaz({ cihaz: ad, cihazId: '', islem: 'esle', is: '', sonuc: 'red:cihaz-limiti' });
      return reply.code(409).send({
        hata: "En çok 10 cihaz eşleştirilebilir. Önce PC'den bir cihazı iptal edin.",
        kod: 'cihaz-limiti',
      });
    }
    esleme = null;
    const token = randomBytes(32).toString('hex');
    const cihazId = randomUUID();
    depo.cihazEkle({ id: cihazId, ad, tokenIz: sha256Hex(token), simdi: an });
    gunluk.yaz({ cihaz: ad, cihazId, islem: 'esle', is: '', sonuc: 'tamam' });
    return { token, pc: opts.cihazAdi, ad };
  });

  app.get('/durum', async (req, reply) => {
    const cihaz = cihazDogrula(req.headers.authorization);
    if (!cihaz) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'durum', is: '', sonuc: 'red:esleme' });
      return reply.code(401).send({ hata: 'Eşleştirme gerekli.', kod: 'esleme' });
    }
    const projeler = opts.bag.projeler().map((p) => ({
      id: projeIdHesapla(p.yol),
      ad: p.ad,
    }));
    const tumBekleyenler = opts.bag.bekleyenler();
    const bekleyenHarita = new Map<string, DurumBekleyen[]>();
    for (const b of tumBekleyenler) {
      const liste = bekleyenHarita.get(b.isId) ?? [];
      liste.push(bekleyenBicimle(b));
      bekleyenHarita.set(b.isId, liste);
    }
    const isler = opts.bag.isler().map((is) => ({
      id: is.id,
      baslik: hassasTemizle(is.baslik),
      proje: is.projeAd,
      ajan: is.ajan,
      durum: is.durum,
      mod: is.mod,
      guncellendi: is.guncellendi,
      ...(is.mod === 'bypassPermissions'
        ? { mesajEngeli: 'Tam yetkili işe telefondan mesaj gönderilemez.' }
        : is.ajan !== 'claude'
          ? { pinliMesaj: true as const }
          : {}),
      bekleyen: bekleyenHarita.get(is.id) ?? [],
    }));
    return {
      pc: opts.cihazAdi,
      cihaz: { ad: cihaz.ad },
      projeler,
      isler,
    };
  });

  app.get<{ Params: { id: string } }>('/is/:id/akis', async (req, reply) => {
    const cihaz = cihazDogrula(req.headers.authorization);
    if (!cihaz) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'akis', is: '', sonuc: 'red:esleme' });
      return reply.code(401).send({ hata: 'Eşleştirme gerekli.', kod: 'esleme' });
    }
    const etkinlik = opts.bag.akis(req.params.id);
    if (etkinlik === undefined) {
      return reply.code(404).send({ hata: 'İş bulunamadı.', kod: 'yok' });
    }
    const olaylar = etkinlik.slice(-AKIS_SINIRI).map((o) => ({
      id: o.id,
      t: o.t,
      tur: o.tur,
      metin: telefonMetni(o.gorunen ?? o.metin),
    }));
    return { olaylar };
  });

  async function mevcutIstegiYanitla(
    id: string,
    cihaz: { id: string; ad: string },
    istekIz: string,
    islemAdi: string,
    isHedef: string,
    reply: FastifyReply,
  ) {
    const mevcut = depo.istekOku(id);
    if (!mevcut) {
      return reply.code(409).send({
        hata: "Önceki deneme yarıda kesildi; işlem tekrar çalıştırılmaz. PC'den kontrol edin.",
        kod: 'belirsiz',
      });
    }
    if (mevcut.cihaz !== cihaz.id || !ayniMetin(mevcut.iz, istekIz)) {
      gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: islemAdi, is: isHedef, sonuc: 'red:kimlik' });
      return reply.code(409).send({ hata: 'Bu istek kimliği başka bir işlem için kullanıldı.', kod: 'kimlik' });
    }
    if (mevcut.durum === 'bitti' && mevcut.sonuc) {
      try {
        const kayitli = JSON.parse(mevcut.sonuc) as IstekSonuc;
        return reply.code(kayitli.status).send(kayitli.body);
      } catch {
        // Bozuk kayıt durumunda tekrar çalıştırma.
      }
    }
    const suren = calisanIstekler.get(id);
    if (suren) {
      const sonuc = await zamanAsimiIleBekle(suren, ISTEK_BEKLEME_MS);
      if (sonuc) return reply.code(sonuc.status).send(sonuc.body);
    }
    gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: islemAdi, is: isHedef, sonuc: 'red:belirsiz' });
    return reply.code(409).send({
      hata: "Önceki deneme yarıda kesildi; işlem tekrar çalıştırılmaz. PC'den kontrol edin.",
      kod: 'belirsiz',
    });
  }

  app.post('/islem', async (req, reply) => {
    const cihaz = cihazDogrula(req.headers.authorization);
    if (!cihaz) {
      gunluk.yaz({ cihaz: '', cihazId: '', islem: 'islem', is: '', sonuc: 'red:esleme' });
      return reply.code(401).send({ hata: 'Eşleştirme gerekli.', kod: 'esleme' });
    }

    const parsed = islemSemasi.safeParse(req.body);
    if (!parsed.success) {
      gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: 'islem', is: '', sonuc: 'red:gecersiz' });
      return reply.code(400).send({ hata: 'Geçersiz işlem isteği.', kod: 'gecersiz' });
    }
    const veri = parsed.data;
    const isHedef = veri.islem === 'baslat' ? '' : veri.is;

    // İstek parmak izi PIN HARİÇ gövdeden hesaplanır; PIN asla saklanmaz.
    const pinsizGovde = { ...veri } as Record<string, unknown>;
    delete pinsizGovde.pin;
    const istekIz = sha256Hex(kanonikJson(pinsizGovde));

    // 1. Aynı istek kimliği zaten varsa PIN sormadan kayıtlı/bekleyen sonucu döndür.
    if (depo.istekOku(veri.id)) {
      return await mevcutIstegiYanitla(veri.id, cihaz, istekIz, veri.islem, isHedef, reply);
    }

    // 2. PIN gerekip gerekmediğini belirle (ve açık engelleri deneme tüketmeden durdur).
    let pinGerekli = false;
    if (veri.islem === 'baslat') {
      pinGerekli = true;
    } else if (veri.islem === 'izin') {
      pinGerekli = veri.karar === 'izin';
    } else if (veri.islem === 'plan') {
      pinGerekli = veri.karar === 'onay';
    } else if (veri.islem === 'mesaj') {
      const is = isOku(veri.is);
      if (!is) {
        gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: 'mesaj', is: veri.is, sonuc: 'red:yok' });
        return reply.code(404).send({ hata: 'İş bulunamadı.', kod: 'yok' });
      }
      if (is.mod === 'bypassPermissions') {
        gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: 'mesaj', is: veri.is, sonuc: 'red:tam-yetki' });
        return reply.code(403).send({
          hata: "Tam yetkili işe telefondan mesaj gönderilemez. PC'den yazın ya da yetkiyi düşürün.",
          kod: 'tam-yetki',
        });
      }
      pinGerekli = is.ajan !== 'claude' || kritikIs(veri.metin);
    }

    // 3. PIN doğrulaması (yanlış PIN id'yi tüketmez; sayaç scrypt'ten ÖNCE artar).
    let pinDogrulandi = false;
    if (pinGerekli) {
      const an = saat();
      const kilit = depo.pinKilitKontrol(cihaz.id, an);
      if (kilit) {
        gunluk.yaz({
          cihaz: cihaz.ad,
          cihazId: cihaz.id,
          islem: veri.islem,
          is: isHedef,
          sonuc: kilit.kod === 'esleme' ? 'iptal:pin-sinir' : 'red:pin-kilit',
        });
        return reply.code(kilit.durum).send(
          kilit.durum === 423
            ? { hata: kilit.hata, kod: kilit.kod, saniye: kilit.saniye }
            : { hata: kilit.hata, kod: kilit.kod },
        );
      }
      const gelenPin = 'pin' in veri ? veri.pin : undefined;
      if (!gelenPin) {
        gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: veri.islem, is: isHedef, sonuc: 'red:pin-gerekli' });
        return reply.code(403).send({ hata: 'Bu işlem için PIN gerekli.', kod: 'pin-gerekli' });
      }
      const deneme = depo.pinDenemeBaslat(cihaz.id, an);
      if (!deneme.ok) {
        gunluk.yaz({
          cihaz: cihaz.ad,
          cihazId: cihaz.id,
          islem: veri.islem,
          is: isHedef,
          sonuc: deneme.kod === 'pin-kilit' ? 'red:pin-kilit' : deneme.kod === 'esleme' ? 'iptal:pin-sinir' : 'red:pin-gerekli',
        });
        return reply.code(deneme.durum).send(
          deneme.durum === 423
            ? { hata: deneme.hata, kod: deneme.kod, saniye: deneme.saniye }
            : { hata: deneme.hata, kod: deneme.kod },
        );
      }
      const dogru = await pinDogrulaAsync(gelenPin, deneme.tuz, deneme.ozet);
      const simdi = saat();
      if (!depo.cihazAktifMi(cihaz.id, simdi)) {
        gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: veri.islem, is: isHedef, sonuc: 'red:esleme' });
        return reply.code(401).send({ hata: 'Eşleştirme gerekli.', kod: 'esleme' });
      }
      if (!dogru) {
        if (deneme.toplam >= TELEFON_PIN_IPTAL_DENEME) {
          depo.cihazIptalEt(cihaz.id, simdi);
          gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: 'iptal', is: isHedef, sonuc: 'iptal:pin-sinir' });
          return reply.code(401).send({
            hata: "Çok fazla yanlış PIN denemesi nedeniyle cihaz iptal edildi. PC'den yeniden eşleştirin.",
            kod: 'esleme',
          });
        }
        if (deneme.kilitBitis !== null) {
          const saniye = Math.max(1, Math.ceil((deneme.kilitBitis - simdi) / 1000));
          gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: veri.islem, is: isHedef, sonuc: 'red:pin-kilit' });
          return reply.code(423).send({
            hata: 'Çok fazla yanlış PIN denemesi. 15 dakika kilitlendi.',
            kod: 'pin-kilit',
            saniye,
          });
        }
        const kalan = Math.max(0, TELEFON_PIN_KILIT_DENEME - deneme.yanlis);
        gunluk.yaz({ cihaz: cihaz.ad, cihazId: cihaz.id, islem: veri.islem, is: isHedef, sonuc: 'red:pin' });
        return reply.code(403).send({ hata: 'PIN yanlış.', kod: 'pin', kalan });
      }
      depo.pinBasarili(cihaz.id);
      pinDogrulandi = true;
    }

    // 4. Önce SQLite'ta sahiplen; yarışan aynı id ikincisi çalıştırmaz.
    if (!depo.istekSahiplen(veri.id, cihaz.id, istekIz, saat())) {
      return await mevcutIstegiYanitla(veri.id, cihaz, istekIz, veri.islem, isHedef, reply);
    }

    let bitir!: (sonuc: IstekSonuc) => void;
    const soz = new Promise<IstekSonuc>((resolve) => {
      bitir = resolve;
    });
    calisanIstekler.set(veri.id, soz);

    let sonuc: IstekSonuc = { status: 500, body: { hata: 'İşlem tamamlanamadı.', kod: 'hata' } };
    let aracAdi: string | undefined;
    let sonIsId = isHedef;

    try {
      if (veri.islem === 'baslat') {
        const kayitliProjeler = opts.bag.projeler();
        const bulunan = kayitliProjeler.find((p) => projeIdHesapla(p.yol) === veri.proje);
        if (!bulunan) {
          throw new TelefonHata(404, 'yok', 'Proje bulunamadı.');
        }
        const dogruYol = projeYoluDogrula(
          bulunan.yol,
          kayitliProjeler.map((p) => p.yol),
          [],
        );
        if (!dogruYol || !mevcutKlasorMu(dogruYol)) {
          throw new TelefonHata(404, 'yok', 'Proje klasörü bulunamadı.');
        }
        const baslatilan = await opts.bag.baslat({
          id: veri.id,
          projeYolu: dogruYol,
          metin: veri.metin,
          mod: veri.mod,
        });
        sonIsId = baslatilan.id;
        sonuc = { status: 200, body: { durum: 'tamam', is: baslatilan.id } };
      } else if (veri.islem === 'mesaj') {
        // Mod, isteğin çalıştığı anda yeniden okunur.
        const guncelIs = isOku(veri.is);
        if (!guncelIs) {
          throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        }
        if (guncelIs.mod === 'bypassPermissions') {
          throw new TelefonHata(
            403,
            'tam-yetki',
            "Tam yetkili işe telefondan mesaj gönderilemez. PC'den yazın ya da yetkiyi düşürün.",
          );
        }
        if (!pinDogrulandi && guncelIs.ajan !== 'claude') {
          throw new TelefonHata(403, 'pin-gerekli', 'Bu işlem için PIN gerekli.');
        }
        await opts.bag.mesaj({ id: veri.id, isId: veri.is, metin: veri.metin });
        sonuc = { status: 200, body: { durum: 'tamam', is: veri.is } };
      } else if (veri.islem === 'durdur') {
        if (!isOku(veri.is)) {
          throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        }
        await opts.bag.durdur(veri.is);
        sonuc = { status: 200, body: { durum: 'tamam', is: veri.is } };
      } else if (veri.islem === 'soru') {
        if (!isOku(veri.is)) {
          throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        }
        const bekleyen = opts.bag
          .bekleyenler(veri.is)
          .find((b) => b.tur === 'soru' && b.isId === veri.is && b.id === veri.onay);
        if (!bekleyen || bekleyen.tur !== 'soru') {
          throw new TelefonHata(409, 'cevaplandi', 'Bu soru başka bir yerden zaten cevaplandı.');
        }
        await opts.bag.soruCevapla(veri.is, veri.onay, telefonCevaplari(bekleyen.sorular, veri.cevaplar));
        sonuc = { status: 200, body: { durum: 'tamam', is: veri.is } };
      } else if (veri.islem === 'izin') {
        if (!isOku(veri.is)) {
          throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        }
        const bekleyen = opts.bag
          .bekleyenler(veri.is)
          .find((b) => b.tur === 'izin' && b.isId === veri.is && b.id === veri.onay);
        if (!bekleyen || bekleyen.tur !== 'izin') {
          throw new TelefonHata(409, 'cevaplandi', 'Bu izin isteği başka bir yerden zaten cevaplandı.');
        }
        aracAdi = bekleyen.arac;
        if (veri.karar === 'izin' && bekleyen.tam.length > TELEFON_TAM_SINIR) {
          throw new TelefonHata(
            409,
            'pcden',
            "Bu komut 100.000 karakteri aştığı için telefondan onaylanamaz. PC'den inceleyin.",
          );
        }
        await opts.bag.izinCevapla(veri.is, bekleyen.id, veri.karar);
        sonuc = { status: 200, body: { durum: 'tamam', is: veri.is } };
      } else if (veri.islem === 'plan') {
        if (!isOku(veri.is)) {
          throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        }
        const bekleyen = opts.bag
          .bekleyenler(veri.is)
          .find((b) => b.tur === 'plan' && b.isId === veri.is && b.id === veri.onay);
        if (!bekleyen || bekleyen.tur !== 'plan') {
          throw new TelefonHata(409, 'cevaplandi', 'Bu plan başka bir yerden zaten cevaplandı.');
        }
        if (veri.karar === 'onay' && bekleyen.tam.length > TELEFON_TAM_SINIR) {
          throw new TelefonHata(
            409,
            'pcden',
            "Bu plan 100.000 karakteri aştığı için telefondan onaylanamaz. PC'den inceleyin.",
          );
        }
        await opts.bag.planCevapla(veri.is, bekleyen.id, veri.karar === 'onay', veri.not);
        sonuc = { status: 200, body: { durum: 'tamam', is: veri.is } };
      }
    } catch (err) {
      sonuc = hatayiSonucaCevir(err);
    } finally {
      if (sonuc.body.kod === 'pin-gerekli') depo.istekBirak(veri.id);
      else depo.istekTamamla(veri.id, sonuc);
      calisanIstekler.delete(veri.id);
      bitir(sonuc);
      const gunlukSonuc =
        sonuc.status === 200
          ? 'tamam'
          : typeof sonuc.body.kod === 'string'
            ? 'red:' + sonuc.body.kod
            : 'hata';
      gunluk.yaz({
        cihaz: cihaz.ad,
        cihazId: cihaz.id,
        islem: veri.islem,
        is: sonIsId,
        ...(aracAdi ? { arac: aracAdi } : {}),
        sonuc: gunlukSonuc,
      });
    }

    return reply.code(sonuc.status).send(sonuc.body);
  });

  return { app, depo, gunluk, kodUret, kodKapat, pinAyarla, cihazIptal, bagKes };
}
