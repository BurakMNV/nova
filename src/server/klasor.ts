import { lstatSync, realpathSync, statSync } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { VERI_KOKU } from './config.ts';

/** Sürücü harfi tek başına yeterli değil: ağ ve çıkarılabilir diskleri dışarıda bırak. */
function sabitDiskler(): string[] {
  if (process.platform !== 'win32') return [homedir()];
  try {
    const kernel = createRequire(import.meta.url)('koffi').load('kernel32.dll');
    const maske = kernel.func('uint32_t GetLogicalDrives()')();
    const tur = kernel.func('uint32_t GetDriveTypeW(const char16_t *)');
    const kokler: string[] = [];
    for (let i = 0; i < 26; i++) {
      const kok = String.fromCharCode(65 + i) + ':\\';
      if ((maske & (1 << i)) && tur(kok) === 3 /* DRIVE_FIXED */) kokler.push(kok);
    }
    if (kokler.length) return kokler;
  } catch { /* koffi yüklenemezse ev klasörüne düş */ }
  return [homedir()];
}

export const ALICE_KLASOR_KOKLERI: readonly string[] = Object.freeze(sabitDiskler());
export const agYoluMu = (yol: string): boolean => /^[\\/]{2}/.test(yol.trim());

// Eşlenmiş sürücü yalnız açıkça verilen yolda kullanılır, genel disk taramasına girmez.
function eslenmisMi(kok: string): boolean {
  if (process.platform !== 'win32' || !/^[a-z]:\\$/i.test(kok) || ALICE_KLASOR_KOKLERI.includes(kok.toUpperCase())) return false;
  try {
    return createRequire(import.meta.url)('koffi').load('kernel32.dll').func('uint32_t GetDriveTypeW(const char16_t *)')(kok) === 4;
  } catch { return false; }
}

function gercekYoluOku(yol: string): string {
  const kok = path.parse(yol).root;
  if (!eslenmisMi(kok)) return realpathSync.native(yol);
  // realpath eşlenmiş harfi UNC'ye çevirebilir. Bağlantıları harfi kaybetmeden denetle.
  let ust = kok;
  for (const ad of yol.slice(kok.length).split(path.sep)) {
    ust = path.join(ust, ad);
    if (lstatSync(ust).isSymbolicLink()) return '';
  }
  return yol;
}
const SISTEM_KLASORU = /^(?:windows(?:\.old)?|program files(?: \(x86\))?|programdata|appdata|system volume information|\$recycle\.bin|recovery|perflogs|windowsapps)$/i;

export function sistemYolu(yol: string): boolean {
  return yol.split(/[\\/]/).some((ad) => SISTEM_KLASORU.test(ad));
}

export function izinliKokleriCoz(ekKokler?: readonly string[]): string[] {
  const gorulen = new Set<string>();
  const sonuc: string[] = [];
  for (const ham of [...ALICE_KLASOR_KOKLERI, ...(ekKokler ?? [])]) {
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
const GIZLI_DOSYA_RE = /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.pgpass|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|jks|kdbx)|.*(?:credentials|secret).*\.json|credentials|auth\.json|oauth_creds\.json|secrets?\.(?:ya?ml|toml)|.*(?:sifre|sfre|parola|password|passwrd|passwd).*)$/i;

function kokKlasoruMu(yol: string): boolean {
  return path.parse(yol).root === yol;
}

// Uzun kullanıcı adında Windows geçici ve ev klasörünü kısa adla verir (C:\Users\UZUNAD~1). Yalnız bu kök kısmı açılır:
// geri kalanındaki kısa ad gizli dosya adını saklayabileceği için reddedilmeye devam eder.
const KISA_KOKLER = process.platform !== 'win32' ? [] : [tmpdir(), homedir(), VERI_KOKU]
  .map((kok) => path.resolve(kok)).filter((kok) => /~\d/.test(kok))
  .flatMap((kok) => { try { return [[kok, realpathSync.native(kok)] as const]; } catch { return []; } });

export function uzunKok(yol: string): string {
  const tam = path.resolve(yol);
  for (const [kisa, uzun] of KISA_KOKLER) {
    if (tam.toLowerCase() === kisa.toLowerCase()) return uzun;
    if (tam.toLowerCase().startsWith(kisa.toLowerCase() + path.sep)) return uzun + tam.slice(kisa.length);
  }
  return tam;
}

function yolEsitMi(a: string, b: string): boolean {
  const na = uzunKok(a);
  const nb = uzunKok(b);
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function izinliMi(yol: string, kokIzni = false, kokler: readonly string[] = ALICE_KLASOR_KOKLERI): boolean {
  if (sistemYolu(yol)) return false;
  if (eslenmisMi(path.parse(yol).root)) return kokIzni || !kokKlasoruMu(yol);
  return kokler.some((kok) => {
    const goreli = path.relative(kok, yol);
    if (goreli === '') return kokIzni || !kokKlasoruMu(kok);
    return goreli !== '..' && !goreli.startsWith(`..${path.sep}`) && !path.isAbsolute(goreli);
  });
}

function mutlakYol(ham: string, kokIzni = false, kokler: readonly string[] = ALICE_KLASOR_KOKLERI): string | undefined {
  if (agYoluMu(ham)) return undefined;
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
    const gercek = gercekYoluOku(aday);
    if (!gercek) return undefined;
    const gercekYol = path.resolve(gercek, path.relative(aday, yol));
    if (!izinliMi(gercekYol, kokIzni, kokler) || !yolEsitMi(gercekYol, yol)) return undefined;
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
  const gercek = gercekYoluOku(yol);
  if (!gercek) return undefined;
  if (!izinliMi(gercek, false, kokler) || !yolEsitMi(gercek, yol)) return undefined;
  const bilgi = statSync(gercek);
  return { yol, var: true, gercekYol: gercek, dosya: bilgi.isFile() };
}

export function gizliKlasor(yol: string): boolean {
  return sistemYolu(yol) || yol.split(/[\\/]/).some((ad) => /^node_modules$/i.test(ad) || (ad.startsWith('.') && !/^\.(claude|codex|gemini|agents)$/i.test(ad)));
}

/** Nova'nın kendi verisi (kasadaki ekler) ve geçici klasör AppData altındadır; yalnız bu iki kökün içi serbesttir. */
export function novaAlaniMi(yol: string): boolean {
  return [path.join(VERI_KOKU, 'data'), tmpdir()].some((kok) => {
    const goreli = path.relative(uzunKok(kok), uzunKok(yol));
    return goreli !== '..' && !goreli.startsWith('..' + path.sep) && !path.isAbsolute(goreli) && !gizliKlasor(goreli);
  });
}

export function gizliDosyaMi(yol: string): boolean {
  const temiz = aramaMetni(yol).replaceAll('\\', '/').replace(/[. ]+$/, '');
  const ad = path.posix.basename(temiz);
  if (/^(?:alice-operatorler\.json|alice-rehber\.json|alice-hafiza\.json|alice-kisayollar\.json|\.claude\.json|\.mcp\.json)$/.test(ad)) return true;
  if (/(?:^|\/)(?:\.codex\/config\.toml|\.gemini\/settings\.json|\.claude\/settings[^/]*\.json)$/.test(temiz)) return true;
  if (GIZLI_DOSYA_RE.test(ad)) return true;
  return /[\\/]data[\\/]token$/i.test(yol);
}

/** Klasör seçilmemiş işte yalnız okuma ve ad arama kart sormadan geçer; gizli, sistem ve bağlantı yolları sorulur. */
export function serbestOkumaMi(arac: string, girdi: Record<string, unknown>, cwd: string): boolean {
  // Grep sonuçları dosya adıyla sınırlı olsa bile gizli içerik hakkında bilgi verir.
  if (!['Read', 'Glob'].includes(arac)) return false;
  const ham = arac === 'Read' ? girdi.file_path : girdi.path ?? cwd;
  if (typeof ham !== 'string' || !ham || agYoluMu(ham)) return false;
  if (arac === 'Glob' && typeof girdi.pattern === 'string' && (path.isAbsolute(girdi.pattern) || girdi.pattern.includes('..'))) return false;
  const tam = path.resolve(cwd, ham);
  const hedef = aliceDosyaYoluCoz(tam) ?? aliceKlasorYoluCoz(tam, true);
  return !!hedef?.var && !gizliDosyaMi(hedef.yol) && !gizliKlasor(hedef.yol);
}

/** Salt okunur uzman kendi iş klasöründe kart açmadan okur ve arar; gizli yol ve klasör dışı yine sorulur. */
export function isKlasorundeOkumaMi(arac: string, girdi: Record<string, unknown>, cwd: string): boolean {
  if (!['Read', 'Glob', 'Grep'].includes(arac)) return false;
  const ham = arac === 'Read' ? girdi.file_path : girdi.path ?? cwd;
  if (typeof ham !== 'string' || !ham || agYoluMu(ham)) return false;
  const desen = arac === 'Glob' ? girdi.pattern : arac === 'Grep' ? girdi.glob : undefined;
  if (typeof desen === 'string' && (path.isAbsolute(desen) || desen.includes('..') || gizliDosyaMi(desen))) return false;
  const tam = path.resolve(cwd, ham);
  const goreli = path.relative(cwd, tam);
  if (goreli === '..' || goreli.startsWith('..' + path.sep) || path.isAbsolute(goreli)) return false;
  return !gizliDosyaMi(tam) && !gizliKlasor(goreli) && !baglantiMi(tam);
}

/** Proje kökü gibi ikinci bir yoldan da bağlantı hedeflerine geçilmesin. */
export function baglantiMi(yol: string): boolean {
  if (agYoluMu(yol)) return true;
  try {
    const gercek = gercekYoluOku(path.resolve(yol));
    return !gercek || !yolEsitMi(gercek, yol);
  } catch { return true; }
}

function aramaMetni(metin: string): string {
  return metin.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

export async function aliceKlasorListele(yol: string, gercekYol: string, ara?: string) {
  const ogeler: { ad: string; tur: 'dosya' | 'klasor'; boyut: number; degisti: string }[] = [];
  if (gizliKlasor(yol) || gizliKlasor(gercekYol)) return { yol, ogeler };

  // Yalnız liste filtresinde eşitle. Gizli dosya denetimi gerçek ayraçları kullanır.
  const adAnahtari = (ad: string) => aramaMetni(ad).replace(/[\s_\p{Pd}]+/gu, ' ');
  const aranan = ara && adAnahtari(ara);
  for (const ad of await readdir(gercekYol)) {
    if (aranan && !adAnahtari(ad).includes(aranan)) continue;
    const ogeYolu = path.join(gercekYol, ad);
    const bilgi = await lstat(ogeYolu).catch(() => undefined);
    if (!bilgi || bilgi.isSymbolicLink() || sistemYolu(ad) || gizliDosyaMi(ogeYolu)) continue;
    const klasor = bilgi.isDirectory();
    ogeler.push({ ad, tur: klasor ? 'klasor' : 'dosya', boyut: bilgi.size, degisti: bilgi.mtime.toISOString() });
  }
  ogeler.sort((a, b) => b.degisti.localeCompare(a.degisti) || a.ad.localeCompare(b.ad, 'tr-TR'));
  return { yol, ogeler: ogeler.slice(0, aranan ? 30 : 200) };
}

export async function aliceDosyaOku(yol: string, gercekYol: string, baslangicSatir = 1, satirSayisi = 120) {
  if ([yol, gercekYol].some((p) => gizliDosyaMi(p) || gizliKlasor(path.dirname(p)))) {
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
