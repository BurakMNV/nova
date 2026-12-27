import { existsSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { VERI_KOKU } from './config.ts';
import type { ProjeGrubu, ProjeKarti } from '../shared/model.ts';

export const GENEL_KLASOR = path.join(VERI_KOKU, 'data', 'genel');
export const GENEL_ETIKET = 'Tüm bilgisayar';

/** Windows'ta klasör adında olamayan karakterler, ayrıca baş/son nokta ve boşluk yasak. */
const YASAK = /[<>:"/\\|?*\u0000-\u001f]/;
const AYRILMIS = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
const SESSION_ID_RE = /^[A-Za-z0-9._-]+$/;

/**
 * Panel Windows yollarıyla çalışır (`C:\...`), testler ve CI Linux'ta da koşar.
 * Sürücü harfli ya da UNC yollar her sistemde `path.win32` ile, ötekiler yerel `path` ile çözülür.
 */
const WIN_YOL = /^(?:[a-zA-Z]:[\\/]|\\\\)/;
export function yolModulu(yol: string): path.PlatformPath {
  return process.platform === 'win32' || WIN_YOL.test(yol) ? path.win32 : path;
}
export function yolCoz(yol: string): string {
  return yolModulu(yol).resolve(yol);
}
export function yolAnahtari(yol: string): string {
  const m = yolModulu(yol);
  const cozulmus = m.resolve(yol).replace(/[\\/]+$/, '');
  return m === path.win32 ? cozulmus.toLowerCase() : cozulmus;
}

export function projeAdiHatasi(ad: string): string | undefined {
  const temiz = ad.trim();
  if (!temiz) return 'proje adı boş';
  if (temiz.length > 60) return 'proje adı en çok 60 karakter';
  if (YASAK.test(temiz)) return 'proje adında \\ / : * ? " < > | olamaz';
  if (/^[._]/.test(temiz) || /[. ]$/.test(temiz)) return 'proje adı nokta, alt çizgi ile başlayamaz, nokta ile bitemez';
  if (AYRILMIS.test(temiz)) return 'bu ad Windows\'ta ayrılmış';
  return undefined;
}

/** `kok` altında yeni, boş bir proje klasörü açar ve tam yolunu döndürür. Var olanın üstüne yazmaz. */
export function projeKlasoruAc(kok: string, ad: string): string {
  const hata = projeAdiHatasi(ad);
  if (hata) throw new Error(hata);
  const yol = path.join(path.resolve(kok), ad.trim());
  if (path.dirname(yol) !== path.resolve(kok)) throw new Error('geçersiz proje adı');
  if (existsSync(yol)) throw new Error('bu adla bir klasör zaten var');
  mkdirSync(yol);
  return yol;
}

function normYol(yol: string): string {
  return yolAnahtari(yol);
}

function gercekYol(yol: string): string {
  try {
    return realpathSync(yol);
  } catch {
    return path.resolve(yol);
  }
}

function ayniYaDaAltindaMi(kok: string, hedef: string): boolean {
  const k = normYol(kok);
  const h = normYol(hedef);
  if (k === h) return true;
  const rel = path.relative(k, h);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Verilen proje yolunun `..` içermediğini ve durumdaki projeler ya da `projeKokleri`
 * altında kaldığını doğrular. Geçerliyse çözülmüş tam yolu, değilse `undefined` döner.
 */
export function projeYoluDogrula(
  proje: string,
  izinliProjeler: readonly string[],
  projeKokleri: readonly string[],
): string | undefined {
  const temiz = proje.trim();
  if (!temiz || temiz.includes('\0')) return undefined;

  // Ham yolda `..` parçası asla kabul edilmez (dışarı kaçış girişimi).
  const parcalar = temiz.split(/[\\/]+/);
  if (parcalar.some((p) => p === '..')) return undefined;

  const cozulmus = path.resolve(temiz);
  const izinliMi = (hedef: string, projeler: readonly string[], kokler: readonly string[]): boolean => {
    const h = normYol(hedef);
    for (const p of projeler) {
      if (!p) continue;
      if (normYol(p) === h) return true;
    }
    for (const k of kokler) {
      if (!k) continue;
      if (ayniYaDaAltindaMi(k, hedef)) return true;
    }
    return false;
  };

  if (!izinliMi(cozulmus, izinliProjeler, projeKokleri)) return undefined;

  // Klasör diskte varsa symlink/junction ile kök dışına çıkmadığını da doğrula.
  if (existsSync(cozulmus)) {
    const gercekHedef = gercekYol(cozulmus);
    const gercekProjeler = izinliProjeler.filter(Boolean).map(gercekYol);
    const gercekKokler = projeKokleri.filter(Boolean).map(gercekYol);
    if (!izinliMi(gercekHedef, gercekProjeler, gercekKokler)) return undefined;
  }

  return cozulmus;
}

/** Oturum kimliğinin yol kaçışı içermediğini doğrular. */
export function sessionIdGecerliMi(sessionId: string): boolean {
  const temiz = sessionId.trim();
  if (!temiz || temiz === '.' || temiz === '..' || temiz.includes('..')) return false;
  return SESSION_ID_RE.test(temiz);
}

export interface ProjeGrupTanimi {
  id: string;
  ad: string;
  kapali?: boolean;
  oncelik?: number;
  adIcerir?: string[];
  adlar?: string[];
  yolAlti?: string[];
}

export const DIGER_GRUP = 'diger';

export interface ProjeZamanGirdisi {
  proje: string;
  basladi: string;
}

export function mevcutKlasorMu(yol: string): boolean {
  try {
    return existsSync(yol) && statSync(yol).isDirectory();
  } catch {
    return false;
  }
}

function eslesmeYolu(yol: string): string {
  return yolCoz(yol).replace(/\//g, '\\').toLocaleLowerCase('tr-TR');
}

/**
 * Proje listesi süzgeci: yolunda `\AppData\Local\Temp\` ya da `\.claude\`
 * geçenler ve artık diskte olmayan klasörler listeye hiç girmez.
 */
export function projeYoluFiltredenGecerMi(
  yol: string,
  klasorVarMi: (hedef: string) => boolean = mevcutKlasorMu,
): boolean {
  const temiz = yol.trim();
  if (!temiz) return false;
  const cozulmus = yolCoz(temiz);
  const kucuk = eslesmeYolu(cozulmus);
  const sonlu = kucuk.endsWith('\\') ? kucuk : `${kucuk}\\`;

  if (sonlu.includes('\\appdata\\local\\temp\\')) return false;
  if (sonlu.includes('\\.claude\\')) return false;

  return klasorVarMi(cozulmus);
}

/** İlk eşleşen grup kazanır. Eşleşme sırası öncelik, yoksa dizi sırasıdır. */
export function projeGrubuBelirle(yol: string, ad?: string, gruplar: readonly ProjeGrupTanimi[] = []): ProjeGrubu {
  const cozulmus = yolCoz(yol);
  const sonAd = ad ?? (yolModulu(cozulmus).basename(cozulmus) || cozulmus);
  const adTr = sonAd.toLocaleLowerCase('tr-TR');
  const adEn = sonAd.toLowerCase();
  const yolTr = eslesmeYolu(cozulmus);
  const kucuk = (s: string) => [s.toLocaleLowerCase('tr-TR'), s.toLowerCase()];
  const sirali = gruplar.map((grup, i) => ({ grup, sira: grup.oncelik ?? i })).sort((a, b) => a.sira - b.sira);
  for (const { grup } of sirali) {
    if (grup.adIcerir?.some((k) => kucuk(k).some((x) => adTr.includes(x) || adEn.includes(x)))) return grup.id;
    if (grup.adlar?.some((k) => kucuk(k).some((x) => x === adTr || x === adEn))) return grup.id;
    if (grup.yolAlti?.some((k) => {
      const kok = eslesmeYolu(k).replace(/\\+$/, '');
      return yolTr === kok || yolTr.startsWith(kok + '\\');
    })) return grup.id;
  }
  return DIGER_GRUP;
}

function dahaYeniZamanMi(yeniIso: string, yeniMs: number, mevcutIso: string, mevcutMs: number): boolean {
  if (Number.isFinite(yeniMs) && Number.isFinite(mevcutMs)) {
    if (yeniMs !== mevcutMs) return yeniMs > mevcutMs;
  }
  return yeniIso.localeCompare(mevcutIso) > 0;
}

/**
 * Aday proje yollarını tekilleştirip süzgeçten geçirir, her proje için
 * `{ yol, ad, grup, sonT? }` kartını üretir ve grup içinde `sonT` (yeniden eskiye)
 * sonra ada göre (tr-TR) sıralar.
 */
export function projeKartlariOlustur(
  yollar: readonly string[],
  zamanKaynaklari: readonly ProjeZamanGirdisi[] = [],
  klasorVarMi: (hedef: string) => boolean = mevcutKlasorMu,
  acilanProjeler: readonly string[] = [],
  gruplar: readonly ProjeGrupTanimi[] = [],
): { projeler: string[]; projeKartlari: ProjeKarti[] } {
  const sonZamanlar = new Map<string, { iso: string; ms: number }>();
  for (const z of zamanKaynaklari) {
    const temizYol = z.proje.trim();
    const temizT = z.basladi.trim();
    if (!temizYol || !temizT) continue;
    const anahtar = normYol(temizYol);
    const ms = Date.parse(temizT);
    const mevcut = sonZamanlar.get(anahtar);
    if (!mevcut || dahaYeniZamanMi(temizT, ms, mevcut.iso, mevcut.ms)) {
      sonZamanlar.set(anahtar, { iso: temizT, ms });
    }
  }

  const projeler: string[] = [];
  const gorulen = new Set<string>();
  const acilanlar = new Set(acilanProjeler.map(normYol));
  for (const yol of [...yollar, ...acilanProjeler]) {
    const temiz = yol.trim();
    if (!temiz) continue;
    const cozulmus = yolCoz(temiz);
    const anahtar = normYol(cozulmus);
    if (gorulen.has(anahtar)) continue;
    if (acilanlar.has(anahtar) ? !klasorVarMi(cozulmus) : !projeYoluFiltredenGecerMi(cozulmus, klasorVarMi)) continue;
    gorulen.add(anahtar);
    projeler.push(cozulmus);
  }

  const projeKartlari: ProjeKarti[] = projeler.map((yol) => {
    const ad = normYol(yol) === normYol(GENEL_KLASOR) ? GENEL_ETIKET : yolModulu(yol).basename(yol) || yol;
    const grup = projeGrubuBelirle(yol, ad, gruplar);
    const sonT = sonZamanlar.get(normYol(yol))?.iso;
    return {
      yol,
      ad,
      grup,
      ...(sonT ? { sonT } : {}),
    };
  });

  const grupSirasi = (id: string) => {
    const i = gruplar.findIndex((g) => g.id === id);
    return i < 0 ? gruplar.length : i;
  };
  projeKartlari.sort((a, b) => {
    const grupFark = grupSirasi(a.grup) - grupSirasi(b.grup);
    if (grupFark !== 0) return grupFark;

    if (a.sonT && !b.sonT) return -1;
    if (!a.sonT && b.sonT) return 1;
    if (a.sonT && b.sonT) {
      const ta = Date.parse(a.sonT);
      const tb = Date.parse(b.sonT);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
        return tb - ta;
      }
      const tFark = b.sonT.localeCompare(a.sonT);
      if (tFark !== 0) return tFark;
    }

    const adFark = a.ad.localeCompare(b.ad, 'tr-TR');
    if (adFark !== 0) return adFark;
    return a.yol.localeCompare(b.yol, 'tr-TR');
  });

  return { projeler, projeKartlari };
}
