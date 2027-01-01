import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Durum, ModelAjani, ModelKatalogu } from '../shared/model.ts';
import { CALISMA_MODLARI, kotaHavuzu, type CalismaModu } from './baskan.ts';
import type { KaynakKutuphane } from './kaynak-kutuphane.ts';
import { mevcutKlasorMu } from './proje.ts';

export const HAZIR_EFORLAR = ['', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type HazirEfor = (typeof HAZIR_EFORLAR)[number];
export type ProjeSecimi = 'sor' | 'sabit';
export type HazirIzinModu = 'plan' | 'acceptEdits';

export interface HazirAyar {
  id: string;
  ad: string;
  aciklama?: string;
  /** 'en-uygun' belirli şirkete zorlamaz; o anki en uygun modeli seçer. */
  model: string;
  efor: HazirEfor;
  calismaModu: CalismaModu;
  izinModu?: HazirIzinModu;
  yonerge: string;
  kaynakIds: string[];
  paketAdlari: string[];
  projeSecimi: ProjeSecimi;
  proje?: string;
  ornek?: boolean;
  olusturuldu: string;
  guncellendi: string;
}

interface HazirAyarDepoDosya {
  surum: 1;
  revizyon: number;
  guncellendi: string;
  kayitlar: HazirAyar[];
  /** Biçimi bozuk kayıtlar listelenmez ama sonraki yazmada kaybolmasın diye dosyada saklanır. */
  okunamayan?: unknown[];
}

export interface HazirAyarOnizleme {
  ayar: HazirAyar;
  model: {
    istenen: string;
    ad: string;
    ajan?: ModelAjani;
    durum: 'en-uygun' | 'uygun' | 'dar' | 'limit-dolu' | 'yok' | 'bilinmiyor';
    mesaj: string;
    yenilenme?: string;
    kalanYuzde?: number;
  };
  kaynaklar: Array<{
    id: string;
    ad: string;
    yol?: string;
    durum: 'hazir' | 'degisti' | 'yok' | 'kayip';
    mesaj: string;
  }>;
  paketler: Array<{
    ad: string;
    girdiSayisi: number;
    kayipSayisi: number;
    durum: 'hazir' | 'eksik' | 'yok';
    mesaj: string;
    girdiler?: string[];
  }>;
  proje: {
    secimi: ProjeSecimi;
    yol?: string;
    durum: 'sor' | 'hazir' | 'yok';
    mesaj: string;
  };
  uyarilar: string[];
  hazirBaglamYollari: string[];
}

export class HazirAyarHatasi extends Error {
  constructor(
    public readonly durumKodu: number,
    message: string,
    public readonly kod?: string,
    public readonly ek?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface HazirAyarDepoSecenek {
  simdi?: () => Date;
  baslangicOrnekleri?: boolean;
}

const GERI_AL_SURESI_MS = 60_000;
const GERI_AL_AZAMI = 12;

export function baslangicOrnekleriOlustur(simdiIso: string): HazirAyar[] {
  const ortak = {
    model: 'en-uygun',
    efor: '' as HazirEfor,
    kaynakIds: [] as string[],
    paketAdlari: [] as string[],
    projeSecimi: 'sor' as ProjeSecimi,
    ornek: true,
    olusturuldu: simdiIso,
    guncellendi: simdiIso,
  };
  return [
    {
      ...ortak,
      id: 'ornek-site-incelemesi',
      ad: 'Site incelemesi',
      aciklama: 'Masaüstü ve mobil yerleşim, taşma, metin ve erişilebilirlik kontrolü.',
      calismaModu: 'otomatik',
      izinModu: 'plan',
      yonerge: 'Siteyi masaüstü ve dar ekranda incele; kırık düzen, yatay taşma, eksik metin ve erişilebilirlik sorunlarını öncelik sırasıyla raporla.',
    },
    {
      ...ortak,
      id: 'ornek-hata-avi',
      ad: 'Hata avı',
      aciklama: 'Hatayı yeniden üret, kök nedeni bul ve en küçük düzeltmeyle doğrula.',
      calismaModu: 'kalite',
      izinModu: 'acceptEdits',
      yonerge: 'Bildirilen hatayı önce yeniden üret, kök nedeni dosya ve satır referansıyla bul, en küçük düzeltmeyi uygula ve testle doğrula.',
    },
    {
      ...ortak,
      id: 'ornek-arastirma-ozet',
      ad: 'Araştırma ve özet',
      aciklama: 'Belgeler ve kaynaklar üzerinden kısa karar özeti ve risk listesi.',
      calismaModu: 'ekonomik',
      izinModu: 'plan',
      yonerge: 'Konuyu ilgili belgeler ve kaynaklar üzerinden araştır; kısa karar özeti, seçenek karşılaştırması ve açık riskleri çıkar.',
    },
    {
      ...ortak,
      id: 'ornek-metin-duzeltme',
      ad: 'Metin düzeltme',
      aciklama: 'Sade, günlük Türkçe düzenleme ve tutarlılık kontrolü.',
      calismaModu: 'ekonomik',
      izinModu: 'acceptEdits',
      yonerge: 'Metni sade, günlük ve akıcı Türkçeye çevir; yazım ve tutarlılık hatalarını düzelt, anlamı bozmadan kısalt.',
    },
    {
      ...ortak,
      id: 'ornek-test-turu',
      ad: 'Test turu',
      aciklama: 'Kenar durumları, birim/entegrasyon testleri ve kırmızı-yeşil kanıt.',
      calismaModu: 'otomatik',
      izinModu: 'acceptEdits',
      yonerge: 'Değişen akışlar için eksik kenar durumlarını listele, birim ve entegrasyon testlerini çalıştır ve sonucu raporla.',
    },
  ];
}

/**
 * Biten bir işin gerçek ayarlarından hazır ayar taslağı çıkarır.
 * Konuşma geçmişi, izin kararları, onaylar ve tam yetki (bypassPermissions) ASLA taşınmaz.
 */
export function istenHazirAyarTaslagi(
  is: {
    gorev?: string;
    model?: string;
    efor?: string;
    mod?: string;
    proje?: string;
  },
  calismaModu: CalismaModu = 'otomatik',
): Omit<HazirAyar, 'id' | 'olusturuldu' | 'guncellendi'> {
  const hamAd = String(is.gorev ?? '').split(/\r?\n/)[0]?.trim() || 'Kayıtlı düzen';
  const efor = HAZIR_EFORLAR.includes((is.efor ?? '') as HazirEfor) ? (is.efor as HazirEfor) : '';
  const izinModu: HazirIzinModu = is.mod === 'acceptEdits' ? 'acceptEdits' : 'plan';
  return {
    ad: hamAd.slice(0, 80),
    model: is.model?.trim() ? is.model.trim() : 'en-uygun',
    efor,
    calismaModu: CALISMA_MODLARI.includes(calismaModu) ? calismaModu : 'otomatik',
    izinModu,
    yonerge: '',
    kaynakIds: [],
    paketAdlari: [],
    projeSecimi: 'sor',
    ...(is.proje?.trim() ? { proje: is.proje.trim() } : {}),
  };
}

function bekle(ms: number): Promise<void> {
  return new Promise((coz) => setTimeout(coz, ms));
}

async function atomikJsonYaz(dosya: string, veri: unknown): Promise<void> {
  const dizin = path.dirname(dosya);
  await mkdir(dizin, { recursive: true });
  const gecici = `${dosya}.${process.pid}.${randomUUID()}.tmp`;
  const icerik = JSON.stringify(veri, null, 2) + '\n';
  await writeFile(gecici, icerik, 'utf8');
  let sonHata: unknown;
  for (let deneme = 0; deneme < 4; deneme++) {
    try {
      await rename(gecici, dosya);
      return;
    } catch (err) {
      sonHata = err;
      const kod = (err as NodeJS.ErrnoException)?.code;
      if (kod !== 'EPERM' && kod !== 'EBUSY' && kod !== 'EACCES') break;
      await bekle(15 * (deneme + 1));
    }
  }
  await unlink(gecici).catch(() => {});
  throw sonHata;
}

function adAnahtari(ad: string): string {
  return ad.trim().toLocaleLowerCase('tr-TR');
}

function saatBicimle(iso: string, simdiMs: number): string {
  const hedefMs = Date.parse(iso);
  if (!Number.isFinite(hedefMs)) return '';
  const saat = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(hedefMs);
  const farkDk = Math.round((hedefMs - simdiMs) / 60_000);
  if (farkDk <= 0) return saat;
  if (farkDk < 60) return `${saat} (${farkDk} dk sonra)`;
  const sa = Math.floor(farkDk / 60);
  const dk = farkDk % 60;
  return dk ? `${saat} (${sa} sa ${dk} dk sonra)` : `${saat} (${sa} sa sonra)`;
}

function tekilDizi(girdi: readonly string[] | undefined, sinir: number): string[] {
  if (!Array.isArray(girdi)) return [];
  const gorulen = new Set<string>();
  const sonuc: string[] = [];
  for (const ham of girdi) {
    const temiz = String(ham ?? '').trim();
    if (!temiz || gorulen.has(temiz)) continue;
    gorulen.add(temiz);
    sonuc.push(temiz);
    if (sonuc.length >= sinir) break;
  }
  return sonuc;
}

/** Eski ya da elle düzenlenmiş kaydın eksik alanlarını tamamlar; türü yanlış alan varsa undefined döner. */
function kaydiTamamla(ham: unknown, zaman: string): HazirAyar | undefined {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) return undefined;
  const k = ham as Record<string, unknown>;
  if (typeof k.id !== 'string' || !k.id || typeof k.ad !== 'string' || !k.ad.trim()) return undefined;
  const metinMi = (v: unknown) => v === undefined || typeof v === 'string';
  const diziMi = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
  if (![k.aciklama, k.model, k.yonerge, k.proje, k.olusturuldu, k.guncellendi].every(metinMi)) return undefined;
  if (!diziMi(k.kaynakIds) || !diziMi(k.paketAdlari)) return undefined;
  const { izinModu, ...kalan } = k as unknown as HazirAyar;
  return {
    ...kalan,
    model: kalan.model?.trim() || 'en-uygun',
    efor: HAZIR_EFORLAR.includes(kalan.efor) ? kalan.efor : '',
    calismaModu: CALISMA_MODLARI.includes(kalan.calismaModu) ? kalan.calismaModu : 'otomatik',
    ...(izinModu === 'plan' || izinModu === 'acceptEdits' ? { izinModu } : {}),
    yonerge: kalan.yonerge ?? '',
    kaynakIds: kalan.kaynakIds ?? [],
    paketAdlari: kalan.paketAdlari ?? [],
    projeSecimi: kalan.projeSecimi === 'sabit' && kalan.proje?.trim() ? 'sabit' : 'sor',
    olusturuldu: kalan.olusturuldu ?? zaman,
    guncellendi: kalan.guncellendi ?? zaman,
  };
}

export class HazirAyarDeposu {
  private kilit: Promise<void> = Promise.resolve();
  private readonly simdi: () => Date;
  private readonly baslangicOrnekleri: boolean;
  private readonly geriAlKuyrugu = new Map<string, { ayar: HazirAyar; sira: number; bitis: number }>();

  constructor(
    private readonly dosya: string,
    secenek: HazirAyarDepoSecenek = {},
  ) {
    this.simdi = secenek.simdi ?? (() => new Date());
    this.baslangicOrnekleri = secenek.baslangicOrnekleri !== false;
  }

  private sirali<T>(is: () => Promise<T>): Promise<T> {
    const sonuc = this.kilit.then(is, is);
    this.kilit = sonuc.then(() => undefined, () => undefined);
    return sonuc;
  }

  private geriAlTemizle(): void {
    const an = this.simdi().getTime();
    for (const [id, kayit] of this.geriAlKuyrugu) {
      if (kayit.bitis <= an || this.geriAlKuyrugu.size > GERI_AL_AZAMI) {
        this.geriAlKuyrugu.delete(id);
      }
    }
  }

  private async depoOku(): Promise<{ depo: HazirAyarDepoDosya; kurtarildi: boolean; yedekDosya?: string }> {
    let hamMetin: string;
    try {
      hamMetin = await readFile(this.dosya, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        const simdiIso = this.simdi().toISOString();
        const depo: HazirAyarDepoDosya = {
          surum: 1,
          revizyon: 0,
          guncellendi: simdiIso,
          kayitlar: this.baslangicOrnekleri ? baslangicOrnekleriOlustur(simdiIso) : [],
        };
        if (this.baslangicOrnekleri) {
          await atomikJsonYaz(this.dosya, depo);
        }
        return { depo, kurtarildi: false };
      }
      throw err;
    }
    try {
      const ayr = JSON.parse(hamMetin) as Partial<HazirAyarDepoDosya>;
      if (
        !ayr ||
        typeof ayr !== 'object' ||
        Array.isArray(ayr) ||
        typeof ayr.surum !== 'number' ||
        typeof ayr.revizyon !== 'number' ||
        !Number.isInteger(ayr.revizyon) ||
        ayr.revizyon < 0 ||
        !Array.isArray(ayr.kayitlar)
      ) {
        throw new Error('gecersiz-sema');
      }
      const guncellendi = typeof ayr.guncellendi === 'string' ? ayr.guncellendi : this.simdi().toISOString();
      const kayitlar: HazirAyar[] = [];
      const okunamayan: unknown[] = Array.isArray(ayr.okunamayan) ? [...ayr.okunamayan] : [];
      for (const ham of ayr.kayitlar as unknown[]) {
        const kayit = kaydiTamamla(ham, guncellendi);
        if (kayit) kayitlar.push(kayit);
        else okunamayan.push(ham);
      }
      return {
        depo: { surum: 1, revizyon: ayr.revizyon, guncellendi, kayitlar, ...(okunamayan.length ? { okunamayan } : {}) },
        kurtarildi: false,
      };
    } catch {
      const yedek = `${this.dosya}.bozuk-${Date.now()}.bak`;
      try {
        await rename(this.dosya, yedek);
      } catch {
        await copyFile(this.dosya, yedek).catch(() => {});
        await unlink(this.dosya).catch(() => {});
      }
      return {
        depo: { surum: 1, revizyon: 0, guncellendi: this.simdi().toISOString(), kayitlar: [] },
        kurtarildi: true,
        yedekDosya: yedek,
      };
    }
  }

  private revizyonDenetle(depo: HazirAyarDepoDosya, beklenenRevizyon?: number): void {
    if (beklenenRevizyon !== undefined && beklenenRevizyon !== depo.revizyon) {
      throw new HazirAyarHatasi(
        409,
        'Hazır ayarlar başka bir sekmede güncellendi. Önce yenileyip tekrar dene.',
        'revizyon-cakismasi',
        { revizyon: depo.revizyon },
      );
    }
  }

  async listele(): Promise<{ surum: 1; revizyon: number; ayarlar: HazirAyar[]; kurtarildi?: boolean }> {
    const { depo, kurtarildi } = await this.sirali(() => this.depoOku());
    return {
      surum: 1,
      revizyon: depo.revizyon,
      ayarlar: depo.kayitlar,
      ...(kurtarildi ? { kurtarildi: true } : {}),
    };
  }

  async getir(id: string): Promise<HazirAyar | undefined> {
    const { depo } = await this.sirali(() => this.depoOku());
    return depo.kayitlar.find((k) => k.id === id);
  }

  async ekle(girdi: {
    ad: string;
    aciklama?: string;
    model?: string;
    efor?: HazirEfor;
    calismaModu?: CalismaModu;
    izinModu?: HazirIzinModu;
    yonerge?: string;
    kaynakIds?: string[];
    paketAdlari?: string[];
    projeSecimi?: ProjeSecimi;
    proje?: string;
    beklenenRevizyon?: number;
  }): Promise<{ revizyon: number; ayar: HazirAyar }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, girdi.beklenenRevizyon);

      const ad = girdi.ad.trim();
      if (!ad) throw new HazirAyarHatasi(400, 'Hazır ayar adı gerekli.');
      const mevcut = depo.kayitlar.find((k) => adAnahtari(k.ad) === adAnahtari(ad));
      if (mevcut) {
        throw new HazirAyarHatasi(409, 'Bu adda bir hazır ayar zaten var.', 'cift-kayit', { mevcut });
      }
      const projeSecimi: ProjeSecimi = girdi.projeSecimi === 'sabit' ? 'sabit' : 'sor';
      const proje = girdi.proje?.trim() || undefined;
      if (projeSecimi === 'sabit' && !proje) {
        throw new HazirAyarHatasi(400, 'Sabit proje seçildiğinde bir proje belirtilmeli.');
      }

      const simdiIso = this.simdi().toISOString();
      const ayar: HazirAyar = {
        id: randomUUID(),
        ad: ad.slice(0, 80),
        ...(girdi.aciklama?.trim() ? { aciklama: girdi.aciklama.trim().slice(0, 200) } : {}),
        model: girdi.model?.trim() ? girdi.model.trim().slice(0, 120) : 'en-uygun',
        efor: HAZIR_EFORLAR.includes((girdi.efor ?? '') as HazirEfor) ? (girdi.efor as HazirEfor) : '',
        calismaModu: CALISMA_MODLARI.includes((girdi.calismaModu ?? 'otomatik') as CalismaModu)
          ? (girdi.calismaModu as CalismaModu)
          : 'otomatik',
        ...(girdi.izinModu === 'plan' || girdi.izinModu === 'acceptEdits' ? { izinModu: girdi.izinModu } : {}),
        yonerge: String(girdi.yonerge ?? '').trim().slice(0, 4000),
        kaynakIds: tekilDizi(girdi.kaynakIds, 20),
        paketAdlari: tekilDizi(girdi.paketAdlari, 10),
        projeSecimi,
        ...(proje ? { proje: proje.slice(0, 1000) } : {}),
        olusturuldu: simdiIso,
        guncellendi: simdiIso,
      };
      depo.kayitlar.unshift(ayar);
      depo.revizyon += 1;
      depo.guncellendi = simdiIso;
      await atomikJsonYaz(this.dosya, depo);
      return { revizyon: depo.revizyon, ayar };
    });
  }

  async guncelle(
    id: string,
    girdi: {
      ad?: string;
      aciklama?: string;
      model?: string;
      efor?: HazirEfor;
      calismaModu?: CalismaModu;
      izinModu?: HazirIzinModu;
      yonerge?: string;
      kaynakIds?: string[];
      paketAdlari?: string[];
      projeSecimi?: ProjeSecimi;
      proje?: string;
      beklenenRevizyon?: number;
    },
  ): Promise<{ revizyon: number; ayar: HazirAyar }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, girdi.beklenenRevizyon);
      const kayit = depo.kayitlar.find((k) => k.id === id);
      if (!kayit) throw new HazirAyarHatasi(404, 'Hazır ayar bulunamadı.', 'bulunamadi');

      if (girdi.ad !== undefined) {
        const ad = girdi.ad.trim();
        if (!ad) throw new HazirAyarHatasi(400, 'Hazır ayar adı boş olamaz.');
        const cakisan = depo.kayitlar.find((k) => k.id !== id && adAnahtari(k.ad) === adAnahtari(ad));
        if (cakisan) throw new HazirAyarHatasi(409, 'Bu adda başka bir hazır ayar zaten var.', 'cift-kayit', { mevcut: cakisan });
        kayit.ad = ad.slice(0, 80);
      }
      if (girdi.aciklama !== undefined) {
        const ac = girdi.aciklama.trim();
        if (ac) kayit.aciklama = ac.slice(0, 200);
        else delete kayit.aciklama;
      }
      if (girdi.model !== undefined) {
        kayit.model = girdi.model.trim() ? girdi.model.trim().slice(0, 120) : 'en-uygun';
      }
      if (girdi.efor !== undefined && HAZIR_EFORLAR.includes(girdi.efor)) {
        kayit.efor = girdi.efor;
      }
      if (girdi.calismaModu !== undefined && CALISMA_MODLARI.includes(girdi.calismaModu)) {
        kayit.calismaModu = girdi.calismaModu;
      }
      if (girdi.izinModu === 'plan' || girdi.izinModu === 'acceptEdits') {
        kayit.izinModu = girdi.izinModu;
      }
      if (girdi.yonerge !== undefined) {
        kayit.yonerge = girdi.yonerge.trim().slice(0, 4000);
      }
      if (girdi.kaynakIds !== undefined) {
        kayit.kaynakIds = tekilDizi(girdi.kaynakIds, 20);
      }
      if (girdi.paketAdlari !== undefined) {
        kayit.paketAdlari = tekilDizi(girdi.paketAdlari, 10);
      }
      if (girdi.projeSecimi !== undefined) {
        kayit.projeSecimi = girdi.projeSecimi === 'sabit' ? 'sabit' : 'sor';
      }
      if (girdi.proje !== undefined) {
        const p = girdi.proje.trim();
        if (p) kayit.proje = p.slice(0, 1000);
        else delete kayit.proje;
      }
      if (kayit.projeSecimi === 'sabit' && !kayit.proje) {
        throw new HazirAyarHatasi(400, 'Sabit proje seçildiğinde bir proje belirtilmeli.');
      }

      const simdiIso = this.simdi().toISOString();
      kayit.guncellendi = simdiIso;
      depo.revizyon += 1;
      depo.guncellendi = simdiIso;
      await atomikJsonYaz(this.dosya, depo);
      return { revizyon: depo.revizyon, ayar: kayit };
    });
  }

  async cogalt(id: string, beklenenRevizyon?: number): Promise<{ revizyon: number; ayar: HazirAyar }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, beklenenRevizyon);
      const kaynak = depo.kayitlar.find((k) => k.id === id);
      if (!kaynak) throw new HazirAyarHatasi(404, 'Hazır ayar bulunamadı.', 'bulunamadi');

      const adlar = new Set(depo.kayitlar.map((k) => adAnahtari(k.ad)));
      const temel = kaynak.ad.replace(/\s*\(kopya(?:\s+\d+)?\)$/u, '').trim() || kaynak.ad;
      const ekle = (ek: string) => temel.slice(0, 80 - ek.length).trimEnd() + ek;
      let yeniAd = ekle(' (kopya)');
      let no = 2;
      while (adlar.has(adAnahtari(yeniAd))) {
        yeniAd = ekle(` (kopya ${no++})`);
      }

      const simdiIso = this.simdi().toISOString();
      const kopya: HazirAyar = {
        ...kaynak,
        id: randomUUID(),
        ad: yeniAd,
        kaynakIds: [...kaynak.kaynakIds],
        paketAdlari: [...kaynak.paketAdlari],
        ornek: false,
        olusturuldu: simdiIso,
        guncellendi: simdiIso,
      };
      depo.kayitlar.unshift(kopya);
      depo.revizyon += 1;
      depo.guncellendi = simdiIso;
      await atomikJsonYaz(this.dosya, depo);
      return { revizyon: depo.revizyon, ayar: kopya };
    });
  }

  async sil(id: string, beklenenRevizyon?: number): Promise<{ revizyon: number; geriAlId: string; silinen: HazirAyar }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, beklenenRevizyon);
      const sira = depo.kayitlar.findIndex((k) => k.id === id);
      if (sira < 0) throw new HazirAyarHatasi(404, 'Hazır ayar bulunamadı.', 'bulunamadi');
      const [silinen] = depo.kayitlar.splice(sira, 1);
      depo.revizyon += 1;
      depo.guncellendi = this.simdi().toISOString();
      await atomikJsonYaz(this.dosya, depo);

      this.geriAlTemizle();
      const geriAlId = randomUUID();
      this.geriAlKuyrugu.set(geriAlId, {
        ayar: structuredClone(silinen!),
        sira,
        bitis: this.simdi().getTime() + GERI_AL_SURESI_MS,
      });
      return { revizyon: depo.revizyon, geriAlId, silinen: silinen! };
    });
  }

  async geriAl(geriAlId: string): Promise<{ revizyon: number; ayar: HazirAyar }> {
    return this.sirali(async () => {
      this.geriAlTemizle();
      const kayit = this.geriAlKuyrugu.get(geriAlId);
      if (!kayit) throw new HazirAyarHatasi(404, 'Geri alınacak silme kaydı bulunamadı veya süresi doldu.', 'geri-al-yok');
      const { depo } = await this.depoOku();
      const adlar = new Set(depo.kayitlar.map((k) => adAnahtari(k.ad)));
      const ayar = structuredClone(kayit.ayar);
      if (adlar.has(adAnahtari(ayar.ad))) {
        // Önce eke yer açılır, sonra adın son hâli denetlenir.
        const ekle = (ek: string) => ayar.ad.slice(0, 80 - ek.length).trimEnd() + ek;
        let yeniAd = ekle(' (geri alındı)');
        let no = 2;
        while (adlar.has(adAnahtari(yeniAd))) yeniAd = ekle(` (geri alındı ${no++})`);
        ayar.ad = yeniAd;
      }
      const hedef = Math.max(0, Math.min(kayit.sira, depo.kayitlar.length));
      depo.kayitlar.splice(hedef, 0, ayar);
      depo.revizyon += 1;
      depo.guncellendi = this.simdi().toISOString();
      await atomikJsonYaz(this.dosya, depo);
      this.geriAlKuyrugu.delete(geriAlId);
      return { revizyon: depo.revizyon, ayar };
    });
  }
}

export interface HazirAyarOnizlemeBag {
  modellerOku: () => Promise<ModelKatalogu>;
  limitlerOku: () => Durum['limitler'] | undefined;
  kaynaklar: KaynakKutuphane;
  paketlerOku: () => Promise<Record<string, string[]>>;
  simdi?: () => Date;
}

export async function hazirAyarOnizle(ayar: HazirAyar, bag: HazirAyarOnizlemeBag): Promise<HazirAyarOnizleme> {
  const simdiMs = (bag.simdi ?? (() => new Date()))().getTime();
  const [katalog, paketSozluk] = await Promise.all([
    bag.modellerOku().catch(() => ({ varsayilan: '', gruplar: [], guncellendi: '' })),
    bag.paketlerOku().catch(() => ({} as Record<string, string[]>)),
  ]);
  const limitler = bag.limitlerOku() ?? {};
  const havuz = kotaHavuzu(limitler);
  const havuzMap = new Map(havuz.map((h) => [h.ajan, h]));
  const uyarilar: string[] = [];

  // 1. Model ve kota kontrolü
  let modelBilgi: HazirAyarOnizleme['model'];
  if (!ayar.model || ayar.model === 'en-uygun') {
    const uygunlar = havuz.filter((h) => h.durum !== 'dolu');
    if (!uygunlar.length && havuz.length) {
      const enYakin = havuz
        .map((h) => ({ h, ms: Date.parse(h.yenilenme ?? '') }))
        .filter((x) => Number.isFinite(x.ms))
        .sort((a, b) => a.ms - b.ms)[0];
      const yenilenmeNotu = enYakin ? ` En erken yenilenme: ${saatBicimle(enYakin.h.yenilenme!, simdiMs)}.` : '';
      const mesaj = `Tüm aboneliklerin limiti şu an dolu.${yenilenmeNotu}`;
      uyarilar.push(mesaj);
      modelBilgi = {
        istenen: 'en-uygun',
        ad: 'En uygun (otomatik)',
        durum: 'limit-dolu',
        mesaj,
        ...(enYakin?.h.yenilenme ? { yenilenme: enYakin.h.yenilenme } : {}),
        kalanYuzde: 0,
      };
    } else {
      modelBilgi = {
        istenen: 'en-uygun',
        ad: 'En uygun (otomatik)',
        durum: 'en-uygun',
        mesaj: 'Belirli şirkete bağlı değil; gönderirken uygun model seçilir.',
      };
    }
  } else {
    let bulunanGrup: ModelAjani | undefined;
    let bulunanAd: string | undefined;
    for (const grup of katalog.gruplar) {
      const m = grup.modeller.find((x) => x.id.toLowerCase() === ayar.model.toLowerCase());
      if (m) {
        bulunanGrup = grup.ajan;
        bulunanAd = m.ad;
        break;
      }
      if (grup.varsayilan.toLowerCase() === ayar.model.toLowerCase()) {
        bulunanGrup = grup.ajan;
        bulunanAd = grup.varsayilan;
        break;
      }
    }
    if (!bulunanGrup) {
      const mesaj = `"${ayar.model}" bugün kullanılabilir modeller arasında yok. Kutuya koyduktan sonra başka bir model seçebilirsin.`;
      uyarilar.push(mesaj);
      modelBilgi = {
        istenen: ayar.model,
        ad: ayar.model,
        durum: 'yok',
        mesaj,
      };
    } else {
      const h = havuzMap.get(bulunanGrup);
      const ad = bulunanAd || ayar.model;
      if (h?.durum === 'dolu') {
        const saat = h.yenilenme ? saatBicimle(h.yenilenme, simdiMs) : '';
        const mesaj = saat
          ? `${ad} (${h.ad}) limiti dolu. Yenilenme: ${saat}.`
          : `${ad} (${h.ad}) limiti şu an dolu.`;
        uyarilar.push(mesaj);
        modelBilgi = {
          istenen: ayar.model,
          ad,
          ajan: bulunanGrup,
          durum: 'limit-dolu',
          mesaj,
          ...(h.yenilenme ? { yenilenme: h.yenilenme } : {}),
          kalanYuzde: 0,
        };
      } else if (h?.durum === 'dar') {
        const saat = h.yenilenme ? ` · yenilenme ${saatBicimle(h.yenilenme, simdiMs)}` : '';
        const mesaj = `${ad} (${h.ad}) kotası dar (%${h.kalan ?? 0} kaldı${saat}).`;
        uyarilar.push(mesaj);
        modelBilgi = {
          istenen: ayar.model,
          ad,
          ajan: bulunanGrup,
          durum: 'dar',
          mesaj,
          ...(h.yenilenme ? { yenilenme: h.yenilenme } : {}),
          ...(h.kalan !== undefined ? { kalanYuzde: h.kalan } : {}),
        };
      } else if (h?.durum === 'uygun') {
        modelBilgi = {
          istenen: ayar.model,
          ad,
          ajan: bulunanGrup,
          durum: 'uygun',
          mesaj: `${ad} (${h.ad}) kullanıma hazır (%${h.kalan ?? 100} kaldı).`,
          ...(h.yenilenme ? { yenilenme: h.yenilenme } : {}),
          ...(h.kalan !== undefined ? { kalanYuzde: h.kalan } : {}),
        };
      } else {
        modelBilgi = {
          istenen: ayar.model,
          ad,
          ajan: bulunanGrup,
          durum: 'bilinmiyor',
          mesaj: `${ad} listede mevcut; güncel kota bilgisi okunamadı.`,
        };
      }
    }
  }

  // 2. Kaynakların kontrolü
  const hazirBaglamYollari: string[] = [];
  const kaynaklar: HazirAyarOnizleme['kaynaklar'] = [];
  for (const id of ayar.kaynakIds) {
    const k = await bag.kaynaklar.getir(id);
    if (!k) {
      const mesaj = 'Kaynak kütüphaneden çıkarılmış.';
      uyarilar.push(`Kayıp kaynak: ${id} (${mesaj})`);
      kaynaklar.push({ id, ad: id, durum: 'kayip', mesaj });
      continue;
    }
    if (k.durum === 'yok') {
      const mesaj = `${k.durumMetni}.`;
      uyarilar.push(`Kayıp dosya: ${k.ad} (${mesaj})`);
      kaynaklar.push({ id: k.id, ad: k.ad, yol: k.yol, durum: 'yok', mesaj });
      continue;
    }
    if (k.durum === 'degisti') {
      const mesaj = 'Dosya eklendikten sonra değişti.';
      uyarilar.push(`Değişen kaynak: ${k.ad}`);
      kaynaklar.push({ id: k.id, ad: k.ad, yol: k.yol, durum: 'degisti', mesaj });
      hazirBaglamYollari.push(k.yol);
      continue;
    }
    kaynaklar.push({ id: k.id, ad: k.ad, yol: k.yol, durum: 'hazir', mesaj: k.durumMetni });
    hazirBaglamYollari.push(k.yol);
  }

  // 3. Paketlerin kontrolü
  const paketler: HazirAyarOnizleme['paketler'] = [];
  for (const ad of ayar.paketAdlari) {
    const girdiler = paketSozluk[ad];
    if (!girdiler) {
      const mesaj = 'Bağlam paketi bulunamadı.';
      uyarilar.push(`Kayıp paket: ${ad}`);
      paketler.push({ ad, girdiSayisi: 0, kayipSayisi: 0, durum: 'yok', mesaj });
      continue;
    }
    let kayipSayisi = 0;
    const hazirGirdiler: string[] = [];
    for (const g of girdiler) {
      if (/^https?:\/\//i.test(g)) { hazirGirdiler.push(g); continue; }
      if (!existsSync(g)) kayipSayisi += 1;
      else hazirGirdiler.push(g);
    }
    if (kayipSayisi > 0) {
      const mesaj = `${girdiler.length} öğeden ${kayipSayisi} tanesi diskte yok.`;
      uyarilar.push(`Eksik paket içeriği: ${ad} (${mesaj})`);
      paketler.push({ ad, girdiSayisi: girdiler.length, kayipSayisi, durum: 'eksik', mesaj, girdiler: hazirGirdiler });
    } else {
      paketler.push({ ad, girdiSayisi: girdiler.length, kayipSayisi: 0, durum: 'hazir', mesaj: `${girdiler.length} öğe hazır.`, girdiler: hazirGirdiler });
    }
  }

  // 4. Proje kontrolü
  let projeBilgi: HazirAyarOnizleme['proje'];
  if (ayar.projeSecimi === 'sabit') {
    if (ayar.proje && mevcutKlasorMu(ayar.proje)) {
      projeBilgi = { secimi: 'sabit', yol: ayar.proje, durum: 'hazir', mesaj: `Sabit proje: ${path.basename(ayar.proje) || ayar.proje}` };
    } else {
      const mesaj = 'Sabit proje klasörü yerinde yok; komut kutusundan başka proje seçebilirsin.';
      uyarilar.push(mesaj);
      projeBilgi = { secimi: 'sabit', ...(ayar.proje ? { yol: ayar.proje } : {}), durum: 'yok', mesaj };
    }
  } else {
    projeBilgi = { secimi: 'sor', durum: 'sor', mesaj: 'Her seferinde komut kutusundaki seçili proje kullanılır.' };
  }

  return {
    ayar,
    model: modelBilgi,
    kaynaklar,
    paketler,
    proje: projeBilgi,
    uyarilar,
    hazirBaglamYollari,
  };
}

const HazirAyarGovde = z.object({
  ad: z.string().trim().min(1).max(80),
  aciklama: z.string().max(200).optional(),
  model: z.string().trim().max(120).optional(),
  efor: z.enum(HAZIR_EFORLAR).optional(),
  calismaModu: z.enum(CALISMA_MODLARI).optional(),
  izinModu: z.enum(['plan', 'acceptEdits']).optional(),
  yonerge: z.string().max(4000).optional(),
  kaynakIds: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  paketAdlari: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  projeSecimi: z.enum(['sor', 'sabit']).optional(),
  proje: z.string().trim().max(1000).optional(),
  beklenenRevizyon: z.number().int().min(0).optional(),
}).strict();

const HazirAyarGuncelleGovde = HazirAyarGovde.partial().strict();
const GeriAlGovde = z.object({ geriAlId: z.string().trim().min(1).max(120) }).strict();

function revizyonOku(req: { headers: Record<string, unknown>; query?: unknown; body?: unknown }): number | undefined {
  const govde = req.body as { beklenenRevizyon?: unknown } | undefined;
  if (typeof govde?.beklenenRevizyon === 'number' && Number.isInteger(govde.beklenenRevizyon) && govde.beklenenRevizyon >= 0) {
    return govde.beklenenRevizyon;
  }
  const sorgu = req.query as { revizyon?: unknown } | undefined;
  if (typeof sorgu?.revizyon === 'string' && /^\d+$/.test(sorgu.revizyon)) return Number(sorgu.revizyon);
  const ifMatch = req.headers['if-match'];
  if (typeof ifMatch === 'string' && /^\d+$/.test(ifMatch.replace(/^"|"$/g, ''))) {
    return Number(ifMatch.replace(/^"|"$/g, ''));
  }
  return undefined;
}

export function hazirAyarApiKaydet(
  app: FastifyInstance,
  depo: HazirAyarDeposu,
  onizlemeBag: HazirAyarOnizlemeBag,
): void {
  app.get('/api/hazir-ayarlar', async () => await depo.listele());

  app.post('/api/hazir-ayarlar', async (req, reply) => {
    const ayr = HazirAyarGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Hazır ayar alanlarını kontrol et (konuşma ve tam yetki taşınmaz).' });
    try {
      const beklenenRevizyon = ayr.data.beklenenRevizyon ?? revizyonOku(req);
      const sonuc = await depo.ekle({ ...ayr.data, beklenenRevizyon });
      return reply.code(201).send({ ok: true, ...sonuc });
    } catch (err) {
      if (err instanceof HazirAyarHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Hazır ayar kaydedilemedi.' });
    }
  });

  app.put?.<{ Params: { id: string } }>('/api/hazir-ayarlar/:id', async (req, reply) => {
    const ayr = HazirAyarGuncelleGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Geçersiz hazır ayar güncellemesi.' });
    try {
      const beklenenRevizyon = ayr.data.beklenenRevizyon ?? revizyonOku(req);
      const sonuc = await depo.guncelle(req.params.id, { ...ayr.data, beklenenRevizyon });
      return { ok: true, ...sonuc };
    } catch (err) {
      if (err instanceof HazirAyarHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Hazır ayar güncellenemedi.' });
    }
  });

  app.post<{ Params: { id: string } }>('/api/hazir-ayarlar/:id/cogalt', async (req, reply) => {
    try {
      const sonuc = await depo.cogalt(req.params.id, revizyonOku(req));
      return reply.code(201).send({ ok: true, ...sonuc });
    } catch (err) {
      if (err instanceof HazirAyarHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Hazır ayar çoğaltılamadı.' });
    }
  });

  app.delete?.<{ Params: { id: string } }>('/api/hazir-ayarlar/:id', async (req, reply) => {
    try {
      const sonuc = await depo.sil(req.params.id, revizyonOku(req));
      return { ok: true, ...sonuc };
    } catch (err) {
      if (err instanceof HazirAyarHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Hazır ayar silinemedi.' });
    }
  });

  app.post('/api/hazir-ayarlar/geri-al', async (req, reply) => {
    const ayr = GeriAlGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Geri alma kimliği gerekli.' });
    try {
      const sonuc = await depo.geriAl(ayr.data.geriAlId);
      return { ok: true, ...sonuc };
    } catch (err) {
      if (err instanceof HazirAyarHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}) });
      }
      return reply.code(500).send({ hata: 'Silme geri alınamadı.' });
    }
  });

  app.post<{ Params: { id: string } }>('/api/hazir-ayarlar/:id/onizle', async (req, reply) => {
    const ayar = await depo.getir(req.params.id);
    if (!ayar) return reply.code(404).send({ hata: 'Hazır ayar bulunamadı.' });
    return await hazirAyarOnizle(ayar, onizlemeBag);
  });
}
