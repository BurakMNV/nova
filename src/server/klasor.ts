import { lstatSync, realpathSync, statSync } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export const ALICE_KLASOR_KOKLERI = [homedir()] as const;

export function izinliKokleriCoz(ekKokler?: readonly string[]): string[] {
  const gorulen = new Set<string>();
  const sonuc: string[] = [];
  for (const ham of [homedir(), ...(ekKokler ?? [])]) {
    const temiz = ham?.trim();
    if (!temiz) continue;
    const cozulmus = path.resolve(temiz);
    const anahtar = process.platform === 'win32' ? cozulmus.toLowerCase() : cozulmus;
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    sonuc.push(cozulmus);
  }
  return sonuc;
}

const AZAMI_DOSYA_BAYT = 256 * 1024;
const AZAMI_DOSYA_KARAKTER = 8000;
const GIZLI_DOSYA_RE = /^(?:\.env(?:\..+)?|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|jks)|.*(?:credentials|secret).*\.json)$/i;

function kokKlasoruMu(yol: string): boolean {
  return path.parse(yol).root === yol;
}

function izinliMi(yol: string, kokIzni = false, kokler: readonly string[] = ALICE_KLASOR_KOKLERI): boolean {
  return kokler.some((kok) => {
    const goreli = path.relative(kok, yol);
    if (goreli === '') return kokIzni || !kokKlasoruMu(kok);
    return goreli !== '..' && !goreli.startsWith(`..${path.sep}`) && !path.isAbsolute(goreli);
  });
}

function mutlakYol(ham: string, kokIzni = false, kokler: readonly string[] = ALICE_KLASOR_KOKLERI): string | undefined {
  const win = process.platform === 'win32';
  const temiz = win ? ham.trim().replaceAll('/', '\\') : ham.trim();
  if (win) {
    if (!/^[a-z]:\\/i.test(temiz)) return undefined;
    let derinlik = 0;
    for (const parca of temiz.slice(3).split('\\')) {
      if (!parca || parca === '.') continue;
      if (parca === '..') {
        if (--derinlik < 0) return undefined;
      } else {
        if (/[<>:"|?*\u0000-\u001f]|[. ]$/.test(parca)) return undefined;
        derinlik++;
      }
    }
  } else {
    if (!temiz.startsWith('/')) return undefined;
    let derinlik = 0;
    for (const parca of temiz.slice(1).split('/')) {
      if (!parca || parca === '.') continue;
      if (parca === '..') {
        if (--derinlik < 0) return undefined;
      } else {
        if (/[\u0000-\u001f]/.test(parca)) return undefined;
        derinlik++;
      }
    }
  }
  const cozulmus = path.resolve(temiz);
  return izinliMi(cozulmus, kokIzni, kokler) ? cozulmus : undefined;
}

/** Eksik yollar için de var olan en yakın üst yolun symlink/junction hedefini denetler. */
export function aliceKlasorYoluCoz(
  ham: string,
  kokIzni = false,
  ekKokler?: readonly string[],
): { yol: string; ust: string; var: boolean; gercekYol: string } | undefined {
  const kokler = izinliKokleriCoz(ekKokler);
  const yol = mutlakYol(ham, kokIzni, kokler);
  if (!yol) return undefined;
  let aday = yol;
  while (true) {
    try {
      lstatSync(aday);
    } catch (hata) {
      if (!['ENOENT', 'ENOTDIR'].includes((hata as NodeJS.ErrnoException).code ?? '')) throw hata;
      const ust = path.dirname(aday);
      if (ust === aday) return { yol, ust, var: false, gercekYol: yol };
      aday = ust;
      continue;
    }
    const gercek = realpathSync.native(aday);
    const gercekYol = path.resolve(gercek, path.relative(aday, yol));
    if (!izinliMi(gercekYol, kokIzni, kokler)) return undefined;
    const klasor = statSync(gercek).isDirectory();
    if (klasor) return { yol, ust: aday, var: aday === yol, gercekYol };
    aday = path.dirname(aday);
  }
}

export function aliceDosyaYoluCoz(
  ham: string,
  ekKokler?: readonly string[],
): { yol: string; var: boolean; gercekYol: string; dosya: boolean } | undefined {
  const kokler = izinliKokleriCoz(ekKokler);
  const yol = mutlakYol(ham, false, kokler);
  if (!yol) return undefined;
  try {
    lstatSync(yol);
  } catch (hata) {
    if (['ENOENT', 'ENOTDIR'].includes((hata as NodeJS.ErrnoException).code ?? '')) {
      return { yol, var: false, gercekYol: yol, dosya: false };
    }
    throw hata;
  }
  const gercek = realpathSync.native(yol);
  if (!izinliMi(gercek, false, kokler)) return undefined;
  const bilgi = statSync(gercek);
  return { yol, var: true, gercekYol: gercek, dosya: bilgi.isFile() };
}

function gizliKlasor(yol: string): boolean {
  return yol.split(/[\\/]/).some((ad) => /^(node_modules|system volume information|\$recycle\.bin)$/i.test(ad) || (ad.startsWith('.') && !/^\.(claude|codex|gemini|agents)$/i.test(ad)));
}

function gizliDosyaMi(yol: string): boolean {
  const ad = path.basename(yol);
  if (GIZLI_DOSYA_RE.test(ad)) return true;
  return /[\\/]data[\\/]token$/i.test(yol);
}

function aramaMetni(metin: string): string {
  return metin.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

export async function aliceKlasorListele(yol: string, gercekYol: string, ara?: string, ekKokler?: readonly string[]) {
  const ogeler: { ad: string; tur: 'dosya' | 'klasor'; boyut: number; degisti: string }[] = [];
  if (gizliKlasor(yol) || gizliKlasor(gercekYol)) return { yol, ogeler };

  const aranan = ara && aramaMetni(ara);
  for (const ad of await readdir(gercekYol)) {
    if (aranan && !aramaMetni(ad).includes(aranan)) continue;
    const ogeYolu = path.join(gercekYol, ad);
    const bilgi = await lstat(ogeYolu).catch(() => undefined);
    if (!bilgi) continue;
    let klasor = bilgi.isDirectory();
    if (bilgi.isSymbolicLink()) {
      try { klasor = aliceKlasorYoluCoz(ogeYolu, true, ekKokler)?.var === true; } catch { /* Bağlantı hedefi okunamadı. */ }
    }
    ogeler.push({ ad, tur: klasor ? 'klasor' : 'dosya', boyut: bilgi.size, degisti: bilgi.mtime.toISOString() });
  }
  ogeler.sort((a, b) => b.degisti.localeCompare(a.degisti) || a.ad.localeCompare(b.ad, 'tr-TR'));
  return { yol, ogeler: ogeler.slice(0, aranan ? 30 : 200) };
}

export async function aliceDosyaOku(yol: string, gercekYol: string, baslangicSatir = 1, satirSayisi = 120) {
  if (gizliDosyaMi(yol) || gizliDosyaMi(gercekYol)) {
    throw new Error('gizli-dosya');
  }
  const bas = Math.max(1, Math.floor(baslangicSatir));
  const adet = Math.max(1, Math.min(250, Math.floor(satirSayisi)));
  const fh = await open(gercekYol, 'r');
  try {
    const bilgi = await fh.stat();
    const okunacak = Math.min(bilgi.size, AZAMI_DOSYA_BAYT);
    const tampon = Buffer.allocUnsafe(okunacak);
    const { bytesRead } = okunacak > 0 ? await fh.read(tampon, 0, okunacak, 0) : { bytesRead: 0 };
    const veri = tampon.subarray(0, bytesRead);
    const kontrol = veri.subarray(0, Math.min(bytesRead, 4096));
    if (kontrol.includes(0)) {
      throw new Error('ikili-dosya');
    }
    const metin = veri.toString('utf8');
    const satirlar = metin.split(/\r?\n/);
    const dilim = satirlar.slice(bas - 1, bas - 1 + adet);
    let icerik = dilim.join('\n');
    let kirpildi = bilgi.size > AZAMI_DOSYA_BAYT || bas - 1 + adet < satirlar.length;
    if (icerik.length > AZAMI_DOSYA_KARAKTER) {
      icerik = icerik.slice(0, AZAMI_DOSYA_KARAKTER - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
      kirpildi = true;
    }
    return {
      yol,
      boyut: bilgi.size,
      toplamSatir: satirlar.length,
      baslangicSatir: bas,
      bitisSatir: Math.min(satirlar.length, bas - 1 + dilim.length),
      kirpildi,
      icerik,
    };
  } finally {
    await fh.close();
  }
}
