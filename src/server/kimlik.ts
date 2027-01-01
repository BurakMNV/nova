import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Nova kimlik iskeleti: operatör listesi, gizli kod ve ses izi.
 *
 * - Gizli kod düz metin saklanmaz (scrypt + tuz). Kod ekrandaki karttan girilir, sesle istenmez;
 *   böylece kod Gemini'ye gitmez.
 * - Ses izi KVKK'ya göre biyometrik veridir: açık rıza tarihi olmadan ve şifreleme anahtarı
 *   (sesli asistan dosyası, 32 bayt hex/base64) olmadan kaydedilmez. AES-256-GCM ile şifrelenir,
 *   yalnız bu bilgisayarda (`sesli asistan dosyası`) durur.
 * - İsteğe bağlı yerel uyandırma eşlemesi WeSpeaker modelini kullanır.
 */

export class KimlikHatasi extends Error {
  constructor(readonly durumKodu: number, mesaj: string) {
    super(mesaj);
    this.name = 'KimlikHatasi';
  }
}

export interface SifreliVeri { iv: string; etiket: string; veri: string }

export interface Operator {
  id: string;
  ad: string;
  rol: string;
  kod?: { tuz: string; ozet: string };
  sesIzi?: SifreliVeri & { rizaTarihi: string; boyut: number; model?: string };
}

interface DepoDosyasi { operatorler: Operator[] }

/** Ses örneğinden sabit boyutlu vektör üretir. Yerel model uygulamaları bu sözleşmeyi kullanabilir. */
export interface SesIziCikarici {
  cikar(ses: Buffer, ornekleme: number): Promise<number[]>;
}

export const KOD_EN_AZ = 4;
export const KOD_EN_COK = 12;
export const HATALI_DENEME_SINIRI = 5;
export const KILIT_SURE_MS = 10 * 60_000;
/**
 * İş asistanı modunda kod bir kez girilir; oturum sunucu yeniden başlayana dek ya da
 * 12 saat hiç kullanılmayana dek sürer. Her izinli kullanım süreyi yeniler (günde bir kez kod).
 */
export const KOD_OTURUM_BOSTA_MS = 12 * 60 * 60 * 1000;

/**
 * yerel: Orkestra herkesin kendi bilgisayarında; cihaz sahibine güvenilir, kod kapısı yok.
 * is: yapay zekâ iş asistanı (şirket, birden çok kişi); Nova'dan iş ve tam yetki kodla açılır.
 */
export type CalismaModu = 'yerel' | 'is';
export const SES_ESIK_VARSAYILAN = 0.75;
export const SES_MODELI = 'wespeaker-voxceleb-resnet34-LM-v1';
export const KIMLIK_ANAHTAR_DOSYA_ADI = 'alice-kimlik.key';

const kodOzet = (kod: string, tuz: Buffer) => scryptSync(kod.normalize('NFKC'), tuz, 32);

/** sesli asistan dosyası ortam değişkenini 32 baytlık anahtara çevirir. Yoksa undefined. */
export function kimlikAnahtariOku(deger = process.env.ALICE_KIMLIK_ANAHTARI): Buffer | undefined {
  const ham = deger?.trim();
  if (!ham) return undefined;
  const hex = /^[0-9a-f]{64}$/i.test(ham) ? Buffer.from(ham, 'hex') : Buffer.from(ham, 'base64');
  if (hex.length !== 32) throw new KimlikHatasi(500, 'ALICE_KIMLIK_ANAHTARI 32 bayt olmalı (64 hex veya base64).');
  return hex;
}

/**
 * Yerel şifreleme anahtarını okur: önce ALICE_KIMLIK_ANAHTARI ortam değişkeni,
 * yoksa data/alice-kimlik.key dosyası. Bozuk anahtar varsa sessizce düşmez, KimlikHatasi fırlatır.
 */
export function yerelKimlikAnahtariOku(
  anahtarDosyasi?: string,
  envDeger = process.env.ALICE_KIMLIK_ANAHTARI,
): Buffer | undefined {
  if (envDeger?.trim()) return kimlikAnahtariOku(envDeger);
  if (!anahtarDosyasi) return undefined;
  let ham: string;
  try {
    ham = readFileSync(anahtarDosyasi, 'utf8').trim();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new KimlikHatasi(500, 'Yerel şifreleme anahtarı okunamadı.');
  }
  if (!ham) throw new KimlikHatasi(500, 'Yerel şifreleme anahtarı boş veya bozuk.');
  return kimlikAnahtariOku(ham);
}

/**
 * Yerel şifreleme anahtarını döndürür; ne ortamda ne dosyada yoksa atomik (wx, 0600) oluşturur.
 * Var olan ortam değişkeni veya dosya asla ezilmez; anahtar process.env'e ya da loga yazılmaz.
 */
export function yerelKimlikAnahtariHazirla(
  anahtarDosyasi: string,
  envDeger = process.env.ALICE_KIMLIK_ANAHTARI,
): Buffer {
  const mevcut = yerelKimlikAnahtariOku(anahtarDosyasi, envDeger);
  if (mevcut) return mevcut;
  mkdirSync(path.dirname(anahtarDosyasi), { recursive: true });
  const yeni = randomBytes(32);
  try {
    writeFileSync(anahtarDosyasi, yeni.toString('hex') + '\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    return yeni;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      const esZamanli = yerelKimlikAnahtariOku(anahtarDosyasi, envDeger);
      if (esZamanli) return esZamanli;
    }
    throw new KimlikHatasi(500, 'Yerel şifreleme anahtarı oluşturulamadı.');
  }
}

export function sifrele(acik: Buffer, anahtar: Buffer): SifreliVeri {
  const iv = randomBytes(12);
  const sifreci = createCipheriv('aes-256-gcm', anahtar, iv);
  const veri = Buffer.concat([sifreci.update(acik), sifreci.final()]);
  return { iv: iv.toString('base64'), etiket: sifreci.getAuthTag().toString('base64'), veri: veri.toString('base64') };
}

export function coz(kayit: SifreliVeri, anahtar: Buffer): Buffer {
  const cozucu = createDecipheriv('aes-256-gcm', anahtar, Buffer.from(kayit.iv, 'base64'));
  cozucu.setAuthTag(Buffer.from(kayit.etiket, 'base64'));
  return Buffer.concat([cozucu.update(Buffer.from(kayit.veri, 'base64')), cozucu.final()]);
}

export function kosinusBenzerligi(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let carpim = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    carpim += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? carpim / Math.sqrt(na * nb) : 0;
}

const adAnahtari = (ad: string) => ad.trim().toLocaleLowerCase('tr-TR');

export class KimlikDeposu {
  private readonly hatalar = new Map<string, { sayi: number; kilit?: number }>();
  /** Son başarılı kod doğrulaması (yalnız bellekte; sunucu yeniden başlayınca sıfırlanır). */
  private sonDogrulama?: { id: string; ad: string; an: number };

  constructor(
    private readonly dosya: string,
    private readonly simdi: () => number = Date.now,
    /** Sınıfın varsayılanı sıkı moddur; uygulama config'teki modu verir (varsayılan yerel). */
    readonly mod: CalismaModu = 'is',
  ) {}

  private oku(): DepoDosyasi {
    try {
      const veri = JSON.parse(readFileSync(this.dosya, 'utf8')) as DepoDosyasi;
      return { operatorler: Array.isArray(veri?.operatorler) ? veri.operatorler : [] };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { operatorler: [] };
      throw new KimlikHatasi(500, 'Operatör dosyası okunamadı.');
    }
  }

  private yaz(veri: DepoDosyasi): void {
    mkdirSync(path.dirname(this.dosya), { recursive: true });
    const gecici = `${this.dosya}.${process.pid}.tmp`;
    writeFileSync(gecici, JSON.stringify(veri, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    renameSync(gecici, this.dosya);
  }

  private bul(veri: DepoDosyasi, ad: string): Operator | undefined {
    const anahtar = adAnahtari(ad);
    return veri.operatorler.find((o) => adAnahtari(o.ad) === anahtar || o.id === ad);
  }

  operatorEkle(adHam: string, rolHam: string): Operator {
    const ad = adHam.trim().replace(/\s+/g, ' ');
    const rol = rolHam.trim().replace(/\s+/g, ' ');
    if (!/^[\p{L} .'-]{2,40}$/u.test(ad)) throw new KimlikHatasi(400, 'Ad 2-40 harf olmalı.');
    if (!rol || rol.length > 80) throw new KimlikHatasi(400, 'Rol 1-80 karakter olmalı.');
    const veri = this.oku();
    if (this.bul(veri, ad)) throw new KimlikHatasi(409, `${ad} zaten kayıtlı.`);
    const operator: Operator = { id: randomBytes(4).toString('hex'), ad, rol };
    this.yaz({ operatorler: [...veri.operatorler, operator] });
    return operator;
  }

  operatorSil(ad: string): boolean {
    const veri = this.oku();
    const hedef = this.bul(veri, ad);
    if (!hedef) return false;
    this.yaz({ operatorler: veri.operatorler.filter((o) => o !== hedef) });
    return true;
  }

  /** Nova'ya verilecek liste: ad, rol ve neyin kurulu olduğu. Kod ve ses izi asla dönmez. */
  liste(): Array<{ ad: string; rol: string; kodVar: boolean; sesIziVar: boolean }> {
    return this.oku().operatorler.map((o) => ({ ad: o.ad, rol: o.rol, kodVar: Boolean(o.kod), sesIziVar: Boolean(o.sesIzi) }));
  }

  sesModeliVar(model: string): boolean {
    return this.oku().operatorler.some((o) => o.sesIzi?.model === model);
  }

  kodBelirle(ad: string, kod: string): void {
    if (!/^\d+$/.test(kod) && !/^[\p{L}\p{N}]+$/u.test(kod)) throw new KimlikHatasi(400, 'Kod yalnız harf ve rakam içerebilir.');
    if (kod.length < KOD_EN_AZ || kod.length > KOD_EN_COK) throw new KimlikHatasi(400, `Kod ${KOD_EN_AZ}-${KOD_EN_COK} karakter olmalı.`);
    const veri = this.oku();
    const operator = this.bul(veri, ad);
    if (!operator) throw new KimlikHatasi(404, 'Operatör bulunamadı.');
    const tuz = randomBytes(16);
    operator.kod = { tuz: tuz.toString('base64'), ozet: kodOzet(kod, tuz).toString('base64') };
    this.yaz(veri);
  }

  /** Kodu doğrular. 5 hatalı denemeden sonra 10 dakika kilitlenir. Yanıt kimin kodu olduğunu sızdırmaz. */
  kodDogrula(ad: string, kod: string): { dogrulandi: boolean; ad?: string; kilitli?: boolean } {
    const veri = this.oku();
    const operator = this.bul(veri, ad);
    const anahtar = operator?.id ?? `?${adAnahtari(ad)}`;
    const durum = this.hatalar.get(anahtar) ?? { sayi: 0 };
    if (durum.kilit && durum.kilit > this.simdi()) return { dogrulandi: false, kilitli: true };
    let dogru = false;
    if (operator?.kod && typeof kod === 'string' && kod.length <= KOD_EN_COK) {
      const beklenen = Buffer.from(operator.kod.ozet, 'base64');
      const gelen = kodOzet(kod, Buffer.from(operator.kod.tuz, 'base64'));
      dogru = beklenen.length === gelen.length && timingSafeEqual(beklenen, gelen);
    }
    if (dogru) {
      this.hatalar.delete(anahtar);
      this.sonDogrulama = { id: operator!.id, ad: operator!.ad, an: this.simdi() };
      return { dogrulandi: true, ad: operator!.ad };
    }
    const sayi = durum.sayi + 1;
    this.hatalar.set(anahtar, sayi >= HATALI_DENEME_SINIRI ? { sayi: 0, kilit: this.simdi() + KILIT_SURE_MS } : { sayi });
    return { dogrulandi: false, ...(sayi >= HATALI_DENEME_SINIRI ? { kilitli: true } : {}) };
  }

  /**
   * Nova üzerinden ajanlara iş (kod çalıştırma) verilebilir mi?
   * Yerel modda her zaman evet: bilgisayarın sahibi kendisi kullanır.
   * İş asistanı modunda kapı kapalı başlar: kodu olan operatör yoksa `kurulum: true`;
   * varsa biri kimlik_dogrula ile bir kez doğrulanmış olmalı (oturum boyunca, 12 saat boşta kalınca biter).
   */
  kodIzni(): { izin: boolean; ad?: string; kurulum?: true } {
    if (this.mod === 'yerel') return { izin: true };
    const kodlular = this.oku().operatorler.filter((o) => o.kod);
    if (!kodlular.length) return { izin: false, kurulum: true };
    const son = this.sonDogrulama;
    if (!son || this.simdi() - son.an > KOD_OTURUM_BOSTA_MS) return { izin: false };
    const operator = kodlular.find((o) => o.id === son.id);
    if (!operator) return { izin: false };
    son.an = this.simdi();
    return { izin: true, ad: operator.ad };
  }

  /** Ses izini kaydeder. Açık rıza ve şifreleme anahtarı olmadan reddeder. */
  sesIziKaydet(ad: string, vektor: readonly number[], secenek: { rizaTarihi?: string; anahtar?: Buffer; model?: string }): void {
    if (!secenek.rizaTarihi || Number.isNaN(Date.parse(secenek.rizaTarihi))) {
      throw new KimlikHatasi(400, 'Ses izi için operatörün açık rıza tarihi gerekli (KVKK, biyometrik veri).');
    }
    if (!secenek.anahtar || secenek.anahtar.length !== 32) {
      throw new KimlikHatasi(400, 'Ses izi şifrelenmeden kaydedilmez: ALICE_KIMLIK_ANAHTARI tanımlı değil.');
    }
    if (vektor.length < 16 || vektor.length > 4096 || vektor.some((x) => !Number.isFinite(x))) {
      throw new KimlikHatasi(400, 'Ses izi vektörü geçersiz.');
    }
    const veri = this.oku();
    const operator = this.bul(veri, ad);
    if (!operator) throw new KimlikHatasi(404, 'Operatör bulunamadı.');
    const acik = Buffer.from(new Float32Array(vektor).buffer);
    operator.sesIzi = { ...sifrele(acik, secenek.anahtar), rizaTarihi: secenek.rizaTarihi, boyut: vektor.length, ...(secenek.model ? { model: secenek.model } : {}) };
    this.yaz(veri);
  }

  sesIziSil(ad: string): boolean {
    const veri = this.oku();
    const operator = this.bul(veri, ad);
    if (!operator?.sesIzi) return false;
    delete operator.sesIzi;
    this.yaz(veri);
    return true;
  }

  /** Konuşanı kayıtlı ses izleriyle karşılaştırır. Eşik altında "bilinmiyor" döner. */
  konusaniTani(vektor: readonly number[], anahtar: Buffer, esik = SES_ESIK_VARSAYILAN, model?: string): { ad?: string; skor: number } {
    let enIyi: { ad?: string; skor: number } = { skor: 0 };
    for (const operator of this.oku().operatorler) {
      if (!operator.sesIzi || operator.sesIzi.boyut !== vektor.length || (model !== undefined && operator.sesIzi.model !== model)) continue;
      const acik = coz(operator.sesIzi, anahtar);
      const kayitli = Array.from(new Float32Array(Uint8Array.from(acik).buffer));
      const skor = kosinusBenzerligi(vektor, kayitli);
      if (skor > enIyi.skor) enIyi = { ad: operator.ad, skor };
    }
    return enIyi.skor >= esik ? enIyi : { skor: enIyi.skor };
  }

  /** Sistem talimatına eklenecek operatör ve kimlik bölümü. Operatör yoksa boş. */
  talimatMetni(): string {
    const liste = this.liste();
    if (!liste.length) return '';
    if (this.mod === 'yerel') return ['Operatörler (kim kimdir):', ...liste.map((o) => `- ${o.ad}: ${o.rol}`)].join('\n');
    const kodlu = liste.some((o) => o.kodVar);
    return [
      'Operatörler (kim kimdir):',
      ...liste.map((o) => `- ${o.ad}: ${o.rol}`),
      'Kimlik kuralı: Konuşanın kim olduğundan emin değilsen ve istek para, silme, yayın, dış mesaj, onay veya ayar içeriyorsa önce "Kiminle konuşuyorum?" diye sor.'
        + (kodlu
          ? ' Sonra `kimlik_dogrula` ile ekrana gizli kod kartı aç; kodu sesle isteme, söylenirse tekrar etme. Doğrulama olmadan bu işleri başlatma.'
          : ' Kod kurulu olmadığı için bu işleri yalnız ekrandaki onay kartıyla yürüt.')
        + ' Günlük sorularda (hava, müzik, hatırlatma) kimlik sorma.',
    ].join('\n');
  }
}
