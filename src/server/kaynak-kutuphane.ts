import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { agYoluMu, gizliDosyaMi, gizliKlasor } from './klasor.ts';
import { yolAnahtari } from './proje.ts';

export const KAYNAK_TURLERI = ['logo', 'gorsel', 'belge', 'video', 'baglanti', 'klasor'] as const;
export type KaynakTuru = (typeof KAYNAK_TURLERI)[number];
export type KaynakDurumKodu = 'guncel' | 'degisti' | 'yok' | 'baglanti';

export const ONIZLEME_AZAMI_BAYT = 5 * 1024 * 1024;
export const SVG_ONIZLEME_AZAMI_BAYT = 512 * 1024;

const GORSEL_UZANTILARI: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
};

const VIDEO_UZANTILARI = new Set(['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v']);
const GERI_AL_SURESI_MS = 60_000;
const EK_GIZLI_KLASOR_RE = /^(?:\.ssh|\.gnupg|\.aws|\.git|\.kube|\.docker)$/i;
const EK_GIZLI_DOSYA_RE = /(?:credentials|secret|token|apikey|api[_-]?key|private[_-]?key|\.env(?:\.|$)|\.(?:pem|key|p12|pfx|jks|kdbx)$)/i;

export interface KaynakKaydi {
  id: string;
  proje: string;
  ad: string;
  tur: KaynakTuru;
  yol: string;
  not?: string;
  eklendi: string;
  guncellendi: string;
  kayitBoyut?: number;
  kayitMtimeMs?: number;
  kullanimSayisi: number;
  sonKullanim?: string;
}

export interface KaynakGorunum extends KaynakKaydi {
  durum: KaynakDurumKodu;
  durumMetni: string;
  mevcutBoyut?: number;
  mevcutMtimeMs?: number;
  onizlemeVar: boolean;
}

interface KaynakDepoDosya {
  surum: 1;
  revizyon: number;
  guncellendi: string;
  kayitlar: KaynakKaydi[];
}

export class KaynakHatasi extends Error {
  constructor(
    public readonly durumKodu: number,
    message: string,
    public readonly kod?: string,
    public readonly ek?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface KaynakKutuphaneSecenek {
  izinliKoklerOku: () => readonly string[];
  simdi?: () => Date;
}

function gercekYolCoz(yol: string): string | undefined {
  try {
    return realpathSync.native(yol);
  } catch {
    try {
      return realpathSync(yol);
    } catch {
      return undefined;
    }
  }
}

function altindaMi(kok: string, hedef: string): boolean {
  const k = yolAnahtari(kok);
  const h = yolAnahtari(hedef);
  if (k === h) return true;
  const rel = path.relative(k, h);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function eslesenKokBul(hedef: string, kokler: readonly string[]): string | undefined {
  return kokler.find((kok) => Boolean(kok) && altindaMi(kok, hedef));
}

export function kaynakGizliMi(yol: string, kok?: string): boolean {
  const cozulmus = path.resolve(yol);
  if (gizliDosyaMi(cozulmus)) return true;
  const ad = path.basename(cozulmus);
  if (EK_GIZLI_DOSYA_RE.test(ad)) return true;
  const parcalar = cozulmus.split(/[\\/]+/);
  if (parcalar.some((p) => EK_GIZLI_KLASOR_RE.test(p))) return true;
  const kontrolYolu = kok ? path.relative(path.resolve(kok), cozulmus) : cozulmus;
  if (kontrolYolu && gizliKlasor(kontrolYolu)) return true;
  return false;
}

export function svgTemizle(ham: string): string {
  return ham
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject\b[^>]*\/?>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<iframe\b[^>]*\/?>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<object\b[^>]*\/?>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:text\/html|data:image\/svg\+xml|https?:)[^"]*"|'\s*(?:javascript:|data:text\/html|data:image\/svg\+xml|https?:)[^']*')/gi, '')
    .replace(/javascript\s*:/gi, '');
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

function normUrl(ham: string): string {
  const url = new URL(ham.trim());
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new KaynakHatasi(400, 'Yalnız http veya https bağlantıları eklenebilir.', 'gecersiz-url');
  }
  return url.toString();
}

function turCikar(yol: string, klasor: boolean, baglanti: boolean, istenen?: KaynakTuru): KaynakTuru {
  if (baglanti) return 'baglanti';
  if (klasor) return 'klasor';
  const uzanti = path.extname(yol).toLowerCase();
  if (uzanti in GORSEL_UZANTILARI) return istenen === 'logo' ? 'logo' : 'gorsel';
  if (VIDEO_UZANTILARI.has(uzanti)) return 'video';
  if (istenen === 'logo') return 'logo';
  return 'belge';
}

function varsayilanAd(yol: string, baglanti: boolean): string {
  if (baglanti) {
    try {
      const u = new URL(yol);
      const son = u.pathname.split('/').filter(Boolean).at(-1);
      return (son ? `${u.hostname} · ${decodeURIComponent(son)}` : u.hostname).slice(0, 120);
    } catch {
      return yol.slice(0, 120);
    }
  }
  return (path.basename(yol) || yol).slice(0, 120);
}

export class KaynakKutuphane {
  private kilit: Promise<void> = Promise.resolve();
  private readonly cikarilanlar = new Map<string, { kaynak: KaynakKaydi; sira: number; bitis: number }>();
  private readonly simdi: () => Date;

  constructor(
    private readonly dosya: string,
    private readonly secenek: KaynakKutuphaneSecenek,
  ) {
    this.simdi = secenek.simdi ?? (() => new Date());
  }

  private sirali<T>(is: () => Promise<T>): Promise<T> {
    const sonuc = this.kilit.then(is, is);
    this.kilit = sonuc.then(() => undefined, () => undefined);
    return sonuc;
  }

  private izinliKokler(): { ham: string[]; gercek: string[] } {
    const ham: string[] = [];
    const gercek: string[] = [];
    const gorulen = new Set<string>();
    for (const k of this.secenek.izinliKoklerOku()) {
      const temiz = String(k ?? '').trim();
      if (!temiz) continue;
      const cozulmus = path.resolve(temiz);
      const anahtar = yolAnahtari(cozulmus);
      if (gorulen.has(anahtar)) continue;
      gorulen.add(anahtar);
      ham.push(cozulmus);
      gercek.push(gercekYolCoz(cozulmus) ?? cozulmus);
    }
    return { ham, gercek };
  }

  private async depoOku(): Promise<{ depo: KaynakDepoDosya; kurtarildi: boolean; yedekDosya?: string }> {
    let hamMetin: string;
    try {
      hamMetin = await readFile(this.dosya, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return {
          depo: { surum: 1, revizyon: 0, guncellendi: this.simdi().toISOString(), kayitlar: [] },
          kurtarildi: false,
        };
      }
      throw err;
    }
    try {
      const ayr = JSON.parse(hamMetin) as Partial<KaynakDepoDosya>;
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
      return {
        depo: {
          surum: 1,
          revizyon: ayr.revizyon,
          guncellendi: typeof ayr.guncellendi === 'string' ? ayr.guncellendi : this.simdi().toISOString(),
          kayitlar: ayr.kayitlar.filter((k): k is KaynakKaydi => Boolean(k && typeof k === 'object' && typeof k.id === 'string' && typeof k.yol === 'string')),
        },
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

  private yerelYolDogrula(ham: string, varOlmaZorunlu: boolean): {
    cozulmus: string;
    gercek?: string;
    var: boolean;
    klasor: boolean;
    boyut?: number;
    mtimeMs?: number;
  } {
    const temiz = ham.trim();
    if (!temiz || temiz.includes('\0')) {
      throw new KaynakHatasi(400, 'Geçersiz dosya yolu.', 'gecersiz-yol');
    }
    if (agYoluMu(temiz)) {
      throw new KaynakHatasi(403, 'Ağ yolları kaynak olarak eklenemez.', 'ag-yolu');
    }
    if (temiz.split(/[\\/]+/).some((p) => p === '..')) {
      throw new KaynakHatasi(403, 'Yol kaçışı (..) içeren yollar reddedilir.', 'yol-kacisi');
    }
    if (!path.isAbsolute(temiz)) {
      throw new KaynakHatasi(400, 'Tam dosya veya klasör yolu gerekli.', 'goreli-yol');
    }
    const cozulmus = path.resolve(temiz);
    const { ham: hamKokler, gercek: gercekKokler } = this.izinliKokler();
    const hamKok = eslesenKokBul(cozulmus, hamKokler);
    if (!hamKok) {
      throw new KaynakHatasi(403, 'Yalnız izinli proje kökleri içindeki dosyalar eklenebilir.', 'kok-disi');
    }
    if (kaynakGizliMi(cozulmus, hamKok)) {
      throw new KaynakHatasi(403, 'Gizli bilgi içeren dosyalar (.env, anahtar, credentials) eklenemez.', 'gizli-dosya');
    }
    if (!existsSync(cozulmus)) {
      if (varOlmaZorunlu) {
        throw new KaynakHatasi(404, 'Dosya veya klasör bulunamadı.', 'bulunamadi');
      }
      return { cozulmus, var: false, klasor: false };
    }
    const gercek = gercekYolCoz(cozulmus);
    const gercekKok = gercek ? eslesenKokBul(gercek, gercekKokler) : undefined;
    if (!gercek || !gercekKok) {
      throw new KaynakHatasi(403, 'Sembolik bağlantı izinli proje kökleri dışına çıkamaz.', 'sembolik-kacis');
    }
    if (kaynakGizliMi(gercek, gercekKok)) {
      throw new KaynakHatasi(403, 'Gizli bilgi içeren dosyalara bağlantı verilemez.', 'gizli-dosya');
    }
    let lst;
    try {
      lst = lstatSync(cozulmus);
    } catch {
      throw new KaynakHatasi(404, 'Dosya veya klasör okunamadı.', 'bulunamadi');
    }
    if (lst.isSymbolicLink() && !eslesenKokBul(gercek, gercekKokler)) {
      throw new KaynakHatasi(403, 'Sembolik bağlantı izinli proje kökleri dışına çıkamaz.', 'sembolik-kacis');
    }
    const st = statSync(gercek);
    return {
      cozulmus,
      gercek,
      var: true,
      klasor: st.isDirectory(),
      boyut: st.isFile() ? st.size : undefined,
      mtimeMs: Math.trunc(st.mtimeMs),
    };
  }

  private projeYolunuTemizle(proje?: string): string {
    const temiz = String(proje ?? '').trim();
    if (!temiz) return '';
    if (temiz.includes('\0') || agYoluMu(temiz) || temiz.split(/[\\/]+/).some((p) => p === '..') || !path.isAbsolute(temiz)) {
      throw new KaynakHatasi(400, 'Geçersiz proje yolu.', 'gecersiz-proje');
    }
    const cozulmus = path.resolve(temiz);
    const { ham: hamKokler, gercek: gercekKokler } = this.izinliKokler();
    if (!eslesenKokBul(cozulmus, hamKokler)) {
      throw new KaynakHatasi(403, 'Bu proje klasörüne erişim izni yok.', 'proje-izinsiz');
    }
    if (existsSync(cozulmus)) {
      const gercek = gercekYolCoz(cozulmus);
      if (!gercek || !eslesenKokBul(gercek, gercekKokler)) {
        throw new KaynakHatasi(403, 'Proje yolu izinli köklerin dışına çıkamaz.', 'sembolik-kacis');
      }
    }
    return cozulmus;
  }

  private gorunumeCevir(kayit: KaynakKaydi): KaynakGorunum {
    const projeYok = kayit.proje && !existsSync(kayit.proje);
    if (projeYok && kayit.tur === 'baglanti') {
      return { ...kayit, durum: 'yok', durumMetni: 'Bağlı proje klasörü yerinde yok', onizlemeVar: false };
    }
    if (kayit.tur === 'baglanti') {
      return {
        ...kayit,
        durum: 'baglanti',
        durumMetni: 'Bağlantı',
        onizlemeVar: false,
      };
    }
    try {
      const bilgi = this.yerelYolDogrula(kayit.yol, false);
      if (!bilgi.var) {
        return {
          ...kayit,
          durum: 'yok',
          durumMetni: 'Dosya yerinde yok',
          onizlemeVar: false,
        };
      }
      const degisti = bilgi.klasor
        ? kayit.kayitMtimeMs !== undefined && bilgi.mtimeMs !== kayit.kayitMtimeMs
        : (kayit.kayitBoyut !== undefined && bilgi.boyut !== kayit.kayitBoyut) ||
          (kayit.kayitMtimeMs !== undefined && bilgi.mtimeMs !== kayit.kayitMtimeMs);
      const uzanti = path.extname(kayit.yol).toLowerCase();
      const sinir = uzanti === '.svg' ? SVG_ONIZLEME_AZAMI_BAYT : ONIZLEME_AZAMI_BAYT;
      const onizlemeVar = !bilgi.klasor && uzanti in GORSEL_UZANTILARI && (bilgi.boyut ?? 0) <= sinir;
      return {
        ...kayit,
        durum: degisti ? 'degisti' : 'guncel',
        durumMetni: projeYok ? 'Dosya yerinde, bağlı proje klasörü yok' : degisti ? 'Değişti' : 'Güncel',
        ...(bilgi.boyut !== undefined ? { mevcutBoyut: bilgi.boyut } : {}),
        ...(bilgi.mtimeMs !== undefined ? { mevcutMtimeMs: bilgi.mtimeMs } : {}),
        onizlemeVar,
      };
    } catch {
      return {
        ...kayit,
        durum: 'yok',
        durumMetni: 'Dosya yerinde yok',
        onizlemeVar: false,
      };
    }
  }

  private revizyonDenetle(depo: KaynakDepoDosya, beklenenRevizyon?: number): void {
    if (beklenenRevizyon !== undefined && beklenenRevizyon !== depo.revizyon) {
      throw new KaynakHatasi(
        409,
        'Kaynak listesi başka bir sekmede güncellendi. Önce yenileyip tekrar dene.',
        'revizyon-cakismasi',
        { revizyon: depo.revizyon },
      );
    }
  }

  async listele(filtre?: { proje?: string; tur?: string; ara?: string }): Promise<{
    surum: 1;
    revizyon: number;
    kaynaklar: KaynakGorunum[];
    kurtarildi?: boolean;
  }> {
    const { depo, kurtarildi } = await this.sirali(() => this.depoOku());
    const projeAnahtar = filtre?.proje?.trim() ? yolAnahtari(filtre.proje.trim()) : '';
    const tur = filtre?.tur?.trim().toLowerCase() || '';
    const aranan = filtre?.ara?.trim().toLocaleLowerCase('tr-TR') || '';

    let sonuc = depo.kayitlar.map((k) => this.gorunumeCevir(k));
    if (projeAnahtar) {
      sonuc = sonuc.filter((k) => !k.proje || yolAnahtari(k.proje) === projeAnahtar);
    }
    if (tur && tur !== 'tumu') {
      if (tur === 'gorseller') sonuc = sonuc.filter((k) => k.tur === 'logo' || k.tur === 'gorsel' || k.tur === 'video');
      else if (tur === 'belgeler') sonuc = sonuc.filter((k) => k.tur === 'belge' || k.tur === 'klasor');
      else if (tur === 'baglantilar') sonuc = sonuc.filter((k) => k.tur === 'baglanti');
      else sonuc = sonuc.filter((k) => k.tur === tur);
    }
    if (aranan) {
      sonuc = sonuc.filter((k) =>
        [k.ad, k.yol, k.not, k.proje].some((s) => String(s ?? '').toLocaleLowerCase('tr-TR').includes(aranan)),
      );
    }
    return {
      surum: 1,
      revizyon: depo.revizyon,
      kaynaklar: sonuc,
      ...(kurtarildi ? { kurtarildi: true } : {}),
    };
  }

  async getir(id: string): Promise<KaynakGorunum | undefined> {
    const { depo } = await this.sirali(() => this.depoOku());
    const kayit = depo.kayitlar.find((k) => k.id === id);
    return kayit ? this.gorunumeCevir(kayit) : undefined;
  }

  async ekle(girdi: {
    yol: string;
    ad?: string;
    proje?: string;
    tur?: KaynakTuru;
    not?: string;
    beklenenRevizyon?: number;
  }): Promise<{ revizyon: number; kaynak: KaynakGorunum }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, girdi.beklenenRevizyon);

      const hamYol = String(girdi.yol ?? '').trim();
      if (!hamYol) throw new KaynakHatasi(400, 'Dosya yolu veya bağlantı gerekli.', 'yol-bos');

      const baglanti = /^https?:\/\//i.test(hamYol);
      if (/^[a-z][a-z0-9+.-]*:/i.test(hamYol) && !baglanti && !/^[a-z]:[\\/]/i.test(hamYol)) {
        throw new KaynakHatasi(400, 'Yalnız yerel dosya yolu veya http(s) bağlantısı eklenebilir.', 'gecersiz-sema');
      }

      const proje = this.projeYolunuTemizle(girdi.proje);
      let sonYol: string;
      let tur: KaynakTuru;
      let kayitBoyut: number | undefined;
      let kayitMtimeMs: number | undefined;

      if (baglanti) {
        sonYol = normUrl(hamYol);
        tur = 'baglanti';
      } else {
        const bilgi = this.yerelYolDogrula(hamYol, true);
        sonYol = bilgi.cozulmus;
        tur = turCikar(sonYol, bilgi.klasor, false, girdi.tur);
        kayitBoyut = bilgi.boyut;
        kayitMtimeMs = bilgi.mtimeMs;
      }

      this.ciftKaydiDenetle(depo, { proje, yol: sonYol, tur });

      const simdiIso = this.simdi().toISOString();
      const ad = (girdi.ad?.trim() || varsayilanAd(sonYol, baglanti)).slice(0, 120);
      const not = girdi.not?.trim() ? girdi.not.trim().slice(0, 240) : undefined;
      const kayit: KaynakKaydi = {
        id: randomUUID(),
        proje,
        ad,
        tur,
        yol: sonYol,
        ...(not ? { not } : {}),
        eklendi: simdiIso,
        guncellendi: simdiIso,
        ...(kayitBoyut !== undefined ? { kayitBoyut } : {}),
        ...(kayitMtimeMs !== undefined ? { kayitMtimeMs } : {}),
        kullanimSayisi: 0,
      };
      depo.kayitlar.unshift(kayit);
      depo.revizyon += 1;
      depo.guncellendi = simdiIso;
      await atomikJsonYaz(this.dosya, depo);
      return { revizyon: depo.revizyon, kaynak: this.gorunumeCevir(kayit) };
    });
  }

  async guncelle(
    id: string,
    girdi: {
      ad?: string;
      not?: string;
      tur?: KaynakTuru;
      surumuGuncelle?: boolean;
      kullanimArtir?: boolean;
      beklenenRevizyon?: number;
    },
  ): Promise<{ revizyon: number; kaynak: KaynakGorunum }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, girdi.beklenenRevizyon);
      const kayit = depo.kayitlar.find((k) => k.id === id);
      if (!kayit) throw new KaynakHatasi(404, 'Kaynak bulunamadı.', 'bulunamadi');

      const simdiIso = this.simdi().toISOString();
      if (girdi.ad !== undefined) {
        const ad = girdi.ad.trim();
        if (!ad) throw new KaynakHatasi(400, 'Kaynak adı boş olamaz.');
        kayit.ad = ad.slice(0, 120);
      }
      if (girdi.not !== undefined) {
        const not = girdi.not.trim();
        if (not) kayit.not = not.slice(0, 240);
        else delete kayit.not;
      }
      if (girdi.tur && kayit.tur !== 'baglanti' && kayit.tur !== 'klasor') {
        kayit.tur = girdi.tur;
      }
      if (girdi.surumuGuncelle && kayit.tur !== 'baglanti') {
        const bilgi = this.yerelYolDogrula(kayit.yol, true);
        if (bilgi.boyut !== undefined) kayit.kayitBoyut = bilgi.boyut;
        if (bilgi.mtimeMs !== undefined) kayit.kayitMtimeMs = bilgi.mtimeMs;
      }
      if (girdi.kullanimArtir) {
        kayit.kullanimSayisi = (kayit.kullanimSayisi ?? 0) + 1;
        kayit.sonKullanim = simdiIso;
      }
      kayit.guncellendi = simdiIso;
      depo.revizyon += 1;
      depo.guncellendi = simdiIso;
      await atomikJsonYaz(this.dosya, depo);
      return { revizyon: depo.revizyon, kaynak: this.gorunumeCevir(kayit) };
    });
  }

  private ciftKaydiDenetle(depo: KaynakDepoDosya, hedef: Pick<KaynakKaydi, 'proje' | 'yol' | 'tur'>): void {
    const kaynakAnahtari = (kaynak: typeof hedef) => kaynak.tur === 'baglanti' ? kaynak.yol.toLowerCase() : yolAnahtari(kaynak.yol);
    const hedefYol = kaynakAnahtari(hedef);
    const hedefProje = hedef.proje ? yolAnahtari(hedef.proje) : '';
    const mevcut = depo.kayitlar.find((k) => (k.proje ? yolAnahtari(k.proje) : '') === hedefProje && kaynakAnahtari(k) === hedefYol);
    if (mevcut) {
      throw new KaynakHatasi(409, 'Bu kaynak bu projede zaten kayıtlı.', 'cift-kayit', { mevcut: this.gorunumeCevir(mevcut) });
    }
  }

  private geriAlTemizle(an: number): void {
    for (const [id, { bitis }] of this.cikarilanlar) {
      if (bitis <= an) this.cikarilanlar.delete(id);
    }
  }

  async cikar(id: string, beklenenRevizyon?: number): Promise<{ revizyon: number; not: string; geriAlId: string }> {
    return this.sirali(async () => {
      const { depo } = await this.depoOku();
      this.revizyonDenetle(depo, beklenenRevizyon);
      const i = depo.kayitlar.findIndex((k) => k.id === id);
      if (i < 0) throw new KaynakHatasi(404, 'Kaynak bulunamadı.', 'bulunamadi');
      const kaynak = depo.kayitlar[i]!;
      depo.kayitlar.splice(i, 1);
      depo.revizyon += 1;
      const an = this.simdi();
      depo.guncellendi = an.toISOString();
      await atomikJsonYaz(this.dosya, depo);
      this.geriAlTemizle(an.getTime());
      const geriAlId = randomUUID();
      this.cikarilanlar.set(geriAlId, { kaynak, sira: i, bitis: an.getTime() + GERI_AL_SURESI_MS });
      return { revizyon: depo.revizyon, geriAlId, not: 'Kütüphaneden çıkarıldı. Diskteki dosya silinmedi.' };
    });
  }

  async geriAl(id: string): Promise<{ revizyon: number; kaynak: KaynakGorunum }> {
    return this.sirali(async () => {
      const an = this.simdi();
      this.geriAlTemizle(an.getTime());
      const kayit = this.cikarilanlar.get(id);
      if (!kayit) throw new KaynakHatasi(404, 'Geri alma kaydı bulunamadı veya süresi doldu.', 'geri-al-yok');
      const { depo } = await this.depoOku();
      this.ciftKaydiDenetle(depo, kayit.kaynak);
      depo.kayitlar.splice(kayit.sira, 0, kayit.kaynak);
      depo.revizyon += 1;
      depo.guncellendi = an.toISOString();
      await atomikJsonYaz(this.dosya, depo);
      this.cikarilanlar.delete(id);
      return { revizyon: depo.revizyon, kaynak: this.gorunumeCevir(kayit.kaynak) };
    });
  }

  async onizlemeOku(id: string): Promise<{ icerik: Buffer; contentType: string }> {
    const { depo } = await this.sirali(() => this.depoOku());
    const kayit = depo.kayitlar.find((k) => k.id === id);
    if (!kayit) throw new KaynakHatasi(404, 'Kaynak bulunamadı.', 'bulunamadi');
    if (kayit.tur === 'baglanti' || kayit.tur === 'klasor') {
      throw new KaynakHatasi(400, 'Bu kaynak türü için görsel önizleme yok.', 'onizleme-yok');
    }
    const bilgi = this.yerelYolDogrula(kayit.yol, true);
    if (bilgi.klasor || !bilgi.gercek) {
      throw new KaynakHatasi(400, 'Klasör için görsel önizleme yok.', 'onizleme-yok');
    }
    const uzanti = path.extname(bilgi.gercek).toLowerCase();
    const contentType = GORSEL_UZANTILARI[uzanti];
    if (!contentType) {
      throw new KaynakHatasi(415, 'Bu dosya biçimi görsel önizlemeyi desteklemiyor.', 'desteklenmeyen-tur');
    }
    const sinir = uzanti === '.svg' ? SVG_ONIZLEME_AZAMI_BAYT : ONIZLEME_AZAMI_BAYT;
    if ((bilgi.boyut ?? 0) > sinir) {
      throw new KaynakHatasi(413, 'Dosya önizleme boyut sınırını aşıyor.', 'boyut-asimi');
    }
    const ham = await readFile(bilgi.gercek);
    if (ham.length > sinir) {
      throw new KaynakHatasi(413, 'Dosya önizleme boyut sınırını aşıyor.', 'boyut-asimi');
    }
    if (uzanti === '.svg') {
      const temiz = svgTemizle(ham.toString('utf8'));
      return { icerik: Buffer.from(temiz, 'utf8'), contentType };
    }
    return { icerik: ham, contentType };
  }
}

const EkleGovde = z.object({
  yol: z.string().trim().min(1).max(2000),
  ad: z.string().trim().max(120).optional(),
  proje: z.string().trim().max(1000).optional(),
  tur: z.enum(KAYNAK_TURLERI).optional(),
  not: z.string().trim().max(240).optional(),
  beklenenRevizyon: z.number().int().min(0).optional(),
}).strict();

const GuncelleGovde = z.object({
  ad: z.string().trim().min(1).max(120).optional(),
  not: z.string().max(240).optional(),
  tur: z.enum(KAYNAK_TURLERI).optional(),
  surumuGuncelle: z.boolean().optional(),
  kullanimArtir: z.boolean().optional(),
  beklenenRevizyon: z.number().int().min(0).optional(),
}).strict();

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

export function kaynakApiKaydet(app: FastifyInstance, kutuphane: KaynakKutuphane): void {
  app.get<{ Querystring: { proje?: string; tur?: string; ara?: string } }>('/api/kaynaklar', async (req) => {
    return await kutuphane.listele({
      proje: req.query.proje,
      tur: req.query.tur,
      ara: req.query.ara,
    });
  });

  app.post('/api/kaynaklar', async (req, reply) => {
    const ayr = EkleGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Geçerli bir yol veya bağlantı gerekli.' });
    try {
      const beklenenRevizyon = ayr.data.beklenenRevizyon ?? revizyonOku(req);
      const sonuc = await kutuphane.ekle({ ...ayr.data, beklenenRevizyon });
      return reply.code(201).send({ ok: true, ...sonuc });
    } catch (err) {
      if (err instanceof KaynakHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Kaynak kaydedilemedi.' });
    }
  });

  app.post('/api/kaynaklar/geri-al', async (req, reply) => {
    const ayr = z.object({ geriAlId: z.uuid() }).strict().safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Geçerli bir geri alma kaydı gerekli.' });
    try {
      return { ok: true, ...await kutuphane.geriAl(ayr.data.geriAlId) };
    } catch (err) {
      if (err instanceof KaynakHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}) });
      }
      return reply.code(500).send({ hata: 'Kaynak geri alınamadı.' });
    }
  });

  app.put?.<{ Params: { id: string } }>('/api/kaynaklar/:id', async (req, reply) => {
    const ayr = GuncelleGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Geçersiz kaynak güncelleme gövdesi.' });
    try {
      const beklenenRevizyon = ayr.data.beklenenRevizyon ?? revizyonOku(req);
      const sonuc = await kutuphane.guncelle(req.params.id, { ...ayr.data, beklenenRevizyon });
      return { ok: true, ...sonuc };
    } catch (err) {
      if (err instanceof KaynakHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Kaynak güncellenemedi.' });
    }
  });

  app.delete?.<{ Params: { id: string } }>('/api/kaynaklar/:id', async (req, reply) => {
    try {
      const sonuc = await kutuphane.cikar(req.params.id, revizyonOku(req));
      return { ok: true, ...sonuc };
    } catch (err) {
      if (err instanceof KaynakHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}), ...(err.ek ?? {}) });
      }
      return reply.code(500).send({ hata: 'Kaynak çıkarılamadı.' });
    }
  });

  app.get<{ Params: { id: string } }>('/api/kaynaklar/:id/onizleme', async (req, reply) => {
    try {
      const { icerik, contentType } = await kutuphane.onizlemeOku(req.params.id);
      return reply
        .header('content-type', contentType)
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'no-store')
        .header('content-security-policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox")
        .send(icerik);
    } catch (err) {
      if (err instanceof KaynakHatasi) {
        return reply.code(err.durumKodu).send({ hata: err.message, ...(err.kod ? { kod: err.kod } : {}) });
      }
      return reply.code(500).send({ hata: 'Önizleme okunamadı.' });
    }
  });
}
