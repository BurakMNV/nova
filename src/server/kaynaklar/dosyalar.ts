import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const YOKSAYILAN_KLASORLER = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'data',
]);

const AZAMI_SONUC = 40;
const AZAMI_TARANAN_DOSYA = 25_000;
const GIT_ZAMAN_ASIMI_MS = 3_000;
const GIT_ONBELLEK_MS = 30_000;
const GIT_AZAMI_TAMPON = 16 * 1024 * 1024;
const ONBELLEK_AZAMI_GIRDI = 64;

interface GitOnbellekGirdisi {
  dosyalar: string[];
  sureSonu: number;
}

const gitOnbellek = new Map<string, GitOnbellekGirdisi>();

/** Testler için git dosya listesi önbelleğini sıfırlar. */
export function dosyaOnbellegiTemizle(): void {
  gitOnbellek.clear();
}

function onbellekAnahtari(kok: string): string {
  return process.platform === 'win32' ? kok.toLowerCase() : kok;
}

function gitDeposuIcindeMi(kok: string): boolean {
  let mevcut = kok;
  while (true) {
    if (existsSync(path.join(mevcut, '.git'))) return true;
    const ust = path.dirname(mevcut);
    if (ust === mevcut) return false;
    mevcut = ust;
  }
}

function gitDosyalariniListele(kok: string, simdi = Date.now()): string[] | undefined {
  const anahtar = onbellekAnahtari(kok);
  const mevcut = gitOnbellek.get(anahtar);
  if (mevcut && simdi < mevcut.sureSonu) {
    return mevcut.dosyalar;
  }

  if (!gitDeposuIcindeMi(kok)) {
    gitOnbellek.delete(anahtar);
    return undefined;
  }

  try {
    const cikti = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      {
        cwd: kok,
        encoding: 'utf8',
        timeout: GIT_ZAMAN_ASIMI_MS,
        maxBuffer: GIT_AZAMI_TAMPON,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );

    const dosyalar = [
      ...new Set(
        cikti
          .split('\0')
          .filter(Boolean)
          .map((p) => p.replace(/\\/g, '/')),
      ),
    ];

    if (gitOnbellek.size >= ONBELLEK_AZAMI_GIRDI) {
      for (const [k, v] of gitOnbellek) {
        if (simdi >= v.sureSonu) gitOnbellek.delete(k);
      }
      if (gitOnbellek.size >= ONBELLEK_AZAMI_GIRDI) {
        const ilk = gitOnbellek.keys().next().value;
        if (ilk !== undefined) gitOnbellek.delete(ilk);
      }
    }
    gitOnbellek.set(anahtar, { dosyalar, sureSonu: simdi + GIT_ONBELLEK_MS });
    return dosyalar;
  } catch {
    gitOnbellek.delete(anahtar);
    return undefined;
  }
}

function klasorYuru(kok: string): string[] {
  const dosyalar: string[] = [];
  const yigin: string[] = [''];

  while (yigin.length > 0 && dosyalar.length < AZAMI_TARANAN_DOSYA) {
    const goreli = yigin.pop()!;
    const tam = goreli ? path.join(kok, goreli) : kok;
    let girdiler;
    try {
      girdiler = readdirSync(tam, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const g of girdiler) {
      if (g.isSymbolicLink()) continue;
      if (g.isDirectory()) {
        if (g.name.startsWith('.') || YOKSAYILAN_KLASORLER.has(g.name)) continue;
        yigin.push(goreli ? `${goreli}/${g.name}` : g.name);
      } else if (g.isFile()) {
        dosyalar.push(goreli ? `${goreli}/${g.name}` : g.name);
        if (dosyalar.length >= AZAMI_TARANAN_DOSYA) break;
      }
    }
  }

  return dosyalar;
}

/**
 * Bulanık harf sırası (subsequence) eşleşmesi; eşleşmezse `undefined`, eşleşirse düşük=daha iyi puan döner.
 * Dosya adındaki tüm eşleşmeler yoldaki eşleşmelerden kesin olarak önce gelir.
 */
export function bulanikPuan(yol: string, sorgu: string): number | undefined {
  const q = sorgu.trim().toLowerCase();
  if (!q) return 0;

  const y = yol.toLowerCase();
  const sonSlas = y.lastIndexOf('/');
  const dosyaAdi = sonSlas >= 0 ? y.slice(sonSlas + 1) : y;

  if (dosyaAdi === q) return 0;
  if (dosyaAdi.startsWith(q)) return 10_000 + dosyaAdi.length;
  const adIdx = dosyaAdi.indexOf(q);
  if (adIdx >= 0) return 20_000 + adIdx * 2 + dosyaAdi.length;

  // Dosya adında harf sırası eşleşmesi
  const adPuan = altDiziPuani(dosyaAdi, q);
  if (adPuan !== undefined) return 30_000 + adPuan + dosyaAdi.length;

  // Tüm göreli yolda alt dize veya harf sırası eşleşmesi
  const yolIdx = y.indexOf(q);
  if (yolIdx >= 0) return 40_000 + yolIdx + y.length;
  const yolPuan = altDiziPuani(y, q);
  if (yolPuan !== undefined) return 50_000 + yolPuan + y.length;

  return undefined;
}

function altDiziPuani(metin: string, aranan: string): number | undefined {
  let qi = 0;
  let ilk = -1;
  let son = -1;
  let bosluklar = 0;
  for (let i = 0; i < metin.length && qi < aranan.length; i++) {
    if (metin[i] === aranan[qi]) {
      if (ilk < 0) ilk = i;
      if (son >= 0 && i - son > 1) bosluklar += i - son - 1;
      son = i;
      qi++;
    }
  }
  if (qi < aranan.length) return undefined;
  return ilk + bosluklar * 2;
}

/**
 * Proje klasörü altındaki dosyaları (git deposuysa `git ls-files`, değilse nokta klasörleri ve
 * yok sayılanları atlayarak yürüyüşle) tarar ve `q` sorgusuyla bulanık eşleşen en çok 40 göreli yolu döndürür.
 */
export function projeDosyalariAra(proje: string, q = '', sinir = AZAMI_SONUC): string[] {
  const kok = path.resolve(proje);
  const dosyalar = gitDosyalariniListele(kok) ?? klasorYuru(kok);

  const sorgu = q.trim();
  if (!sorgu) {
    return [...dosyalar].sort((a, b) => a.localeCompare(b)).slice(0, sinir);
  }

  const eslesen: { yol: string; puan: number }[] = [];
  for (const yol of dosyalar) {
    const puan = bulanikPuan(yol, sorgu);
    if (puan !== undefined) eslesen.push({ yol, puan });
  }
  eslesen.sort((a, b) => (a.puan !== b.puan ? a.puan - b.puan : a.yol.localeCompare(b.yol)));
  return eslesen.slice(0, sinir).map((e) => e.yol);
}
