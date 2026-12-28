import { execFile } from 'node:child_process';
import { cleanEnv } from './runner/env.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  loadConfig,
  VARSAYILAN_BEYIN_KASA,
  VARSAYILAN_BEYIN_PROJELER,
  VARSAYILAN_BEYIN_PYTHON,
} from './config.ts';

export type BeyinHarness = 'codex' | 'antigravity';

export interface BeyinExecSecenek {
  windowsHide: true;
  timeout: number;
  encoding: 'utf8';
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
}

export type BeyinExec = (
  komut: string,
  args: readonly string[],
  secenek: BeyinExecSecenek,
) => Promise<{ stdout: string; stderr?: string }>;

export interface BeyinSecenek {
  kasa?: string;
  python?: string;
  node?: string;
  projeler?: Readonly<Record<string, string>>;
  exec?: BeyinExec;
  zamanAsimiMs?: number;
}

export interface BeyinDersGirdi {
  alan: string;
  baslik: string;
  belirti: string;
  sebep: string;
  cozum: string;
  onlem: string;
  proje: string;
}

export interface BeyinDersYazSonuc {
  ok: boolean;
  dosya?: string;
}

export interface BeyinMakbuzGirdi {
  harness: BeyinHarness;
  session: string;
  eventId: string;
  summary: string;
  ref: string;
}

export interface CikarilanDers {
  baslik: string;
  belirti: string;
  sebep: string;
  cozum: string;
  onlem: string;
}

const ZAMAN_ASIMI_MS = 20_000;
const AZAMI_TAMPON = 2 * 1024 * 1024;
const ISTANBUL = 'Europe/Istanbul';

/** Notes vault `araclar/ders.mjs` tarafından kabul edilen sabit alan listesi. */
export const DERS_ALANLARI = new Set<string>([
  'windows', 'git', 'codex', 'antigravity', 'claude-code', 'orkestra', 'deploy', 'web', 'seo',
  'php', 'e-posta', 'tarayici', 'guvenlik', 'veri', 'video', 'ses', 'gorsel', 'sosyal-medya', 'marka', 'reklam', 'genel',
]);

const varsayilanExec: BeyinExec = (komut, args, secenek) =>
  new Promise((resolve, reject) => {
    execFile(komut, [...args], secenek, (hata, stdout, stderr) => {
      if (hata) reject(hata);
      else resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });

function turkceNorm(metin: string): string {
  return metin
    .trim()
    .replaceAll('İ', 'i')
    .replaceAll('I', 'i')
    .replaceAll('ı', 'i')
    .toLocaleLowerCase('tr')
    .replaceAll('ç', 'c')
    .replaceAll('ğ', 'g')
    .replaceAll('ö', 'o')
    .replaceAll('ş', 's')
    .replaceAll('ü', 'u');
}

function turkceSlug(metin: string): string {
  return turkceNorm(metin).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function ayarCoz(secenek?: BeyinSecenek) {
  let cfg: ReturnType<typeof loadConfig> | undefined;
  if (!secenek?.kasa || !secenek?.python || !secenek?.projeler) {
    try {
      cfg = loadConfig();
    } catch {
      cfg = undefined;
    }
  }
  return {
    kasa: (secenek?.kasa ?? cfg?.beyinKasa ?? VARSAYILAN_BEYIN_KASA).trim(),
    python: (secenek?.python ?? cfg?.beyinPython ?? VARSAYILAN_BEYIN_PYTHON).trim() || 'python',
    node: secenek?.node ?? process.execPath,
    projeler: {
      ...VARSAYILAN_BEYIN_PROJELER,
      ...cfg?.beyinProjeler,
      ...secenek?.projeler,
    },
    exec: secenek?.exec ?? varsayilanExec,
    ozelExec: Boolean(secenek?.exec),
    zamanAsimiMs: secenek?.zamanAsimiMs ?? ZAMAN_ASIMI_MS,
  };
}

function execSecenekleri(zamanAsimiMs: number): BeyinExecSecenek {
  return {
    windowsHide: true,
    timeout: zamanAsimiMs,
    encoding: 'utf8',
    maxBuffer: AZAMI_TAMPON,
    env: { ...cleanEnv(), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  };
}

/** İstanbul takvimine göre `YYYY-MM-DD` bugünün tarihini döndürür. */
export function bugunTarihi(simdi = new Date()): string {
  return simdi.toLocaleDateString('sv-SE', { timeZone: ISTANBUL });
}

/** Klasör yolunun veya kısa adın kasadaki proje adını Türkçe-duyarsız çözer; eşleşme yoksa `genel`. */
export function beyinProjeAdi(yolVeyaAd: string | undefined, secenek?: BeyinSecenek): string {
  const temiz = (yolVeyaAd ?? '').trim().replace(/[\\/]+$/, '');
  if (!temiz) return 'genel';
  const sonParca = temiz.split(/[\\/]/).pop()?.trim() ?? '';
  if (!sonParca) return 'genel';

  const { kasa, projeler } = ayarCoz(secenek);
  const arananNorm = turkceNorm(sonParca);
  for (const [anahtar, deger] of Object.entries(projeler)) {
    if (turkceNorm(anahtar) === arananNorm && deger.trim()) {
      return deger.trim();
    }
  }

  if (!kasa) return 'genel';

  let klasorler: string[] = [];
  try {
    klasorler = readdirSync(path.join(kasa, 'projects'), { withFileTypes: true })
      .filter((girdi) => girdi.isDirectory())
      .map((girdi) => girdi.name);
  } catch {
    klasorler = [];
  }

  const tamEslesen = klasorler.find((ad) => turkceNorm(ad) === arananNorm);
  if (tamEslesen) return tamEslesen;

  const arananSlug = turkceSlug(sonParca);
  if (arananSlug) {
    const slugEslesen = klasorler.find((ad) => turkceSlug(ad) === arananSlug);
    if (slugEslesen) return slugEslesen;
  }

  return 'genel';
}

/** Kasa proje adını `ders.mjs` tarafından kabul edilen izinli `--alan` değerine eşler. */
export function dersAlaniCoz(proje: string): string {
  const norm = turkceSlug(proje);
  if (DERS_ALANLARI.has(norm)) return norm;
  for (const parca of norm.split('-')) {
    if (DERS_ALANLARI.has(parca)) return parca;
  }
  return 'genel';
}

/** `projects/<proje>/Durum.md` kasada varsa kasaya göre yolunu döndürür. */
export function beyinDurumRef(proje: string, secenek?: BeyinSecenek): string | undefined {
  const { kasa } = ayarCoz(secenek);
  if (!kasa) return undefined;
  const tamYol = path.join(kasa, 'projects', proje, 'Durum.md');
  return existsSync(tamYol) ? `projects/${proje}/Durum.md` : undefined;
}

function durumDosyasiOku(kasa: string, proje: string): string {
  if (!kasa) return '';
  const tamYol = path.join(kasa, 'projects', proje, 'Durum.md');
  if (!existsSync(tamYol)) return '';
  try {
    return readFileSync(tamYol, 'utf8').trim();
  } catch (hata) {
    console.warn(`[beyin] Durum.md okunamadı (${tamYol}):`, hata);
    return '';
  }
}

/** `beyin.py context` ile kasa bağlamını getirir; hata/zaman aşımı asla fırlatmaz. */
export async function beyinBaglam(
  sorgu: string,
  harness: BeyinHarness,
  secenek?: BeyinSecenek,
  butceKarakter = 3000,
): Promise<string> {
  const temizSorgu = sorgu.trim();
  if (!temizSorgu) return '';
  const { kasa, python, exec, ozelExec, zamanAsimiMs } = ayarCoz(secenek);
  if (!kasa || (!ozelExec && !existsSync(kasa))) return '';

  const args = [
    path.join(kasa, 'beyin.py'),
    '--vault', kasa,
    'context', temizSorgu,
    '--harness', harness,
    '--budget-chars', String(butceKarakter),
    '--no-sync',
  ];
  try {
    const { stdout } = await exec(python, args, execSecenekleri(zamanAsimiMs));
    return stdout.trim();
  } catch (hata) {
    console.warn('[beyin] bağlam okunamadı:', hata);
    return '';
  }
}

/** `ders.mjs ara` ile ilgili dersleri arar (ilk 1500 karakter); hata fırlatmaz. */
export async function beyinDersAra(sorgu: string, secenek?: BeyinSecenek): Promise<string> {
  const temizSorgu = sorgu.trim();
  if (!temizSorgu) return '';
  const { kasa, node, exec, ozelExec, zamanAsimiMs } = ayarCoz(secenek);
  if (!kasa || (!ozelExec && !existsSync(kasa))) return '';

  const args = [
    path.join(kasa, 'araclar', 'ders.mjs'),
    'ara',
    temizSorgu,
  ];
  try {
    const { stdout } = await exec(node, args, execSecenekleri(zamanAsimiMs));
    return stdout.trim().slice(0, 1500);
  } catch (hata) {
    console.warn('[beyin] ders aranamadı:', hata);
    return '';
  }
}

/** `ders.mjs yaz` ile hata defterine ders kaydı düşer; hata fırlatmaz. */
export async function beyinDersYaz(
  girdi: BeyinDersGirdi,
  secenek?: BeyinSecenek,
): Promise<BeyinDersYazSonuc> {
  const { kasa, node, exec, ozelExec, zamanAsimiMs } = ayarCoz(secenek);
  if (!kasa || (!ozelExec && !existsSync(kasa))) return { ok: false };

  const args = [
    path.join(kasa, 'araclar', 'ders.mjs'),
    'yaz',
    '--alan', girdi.alan,
    '--baslik', girdi.baslik,
    '--belirti', girdi.belirti,
    '--sebep', girdi.sebep,
    '--cozum', girdi.cozum,
    '--onlem', girdi.onlem,
    '--proje', girdi.proje,
  ];
  try {
    const { stdout } = await exec(node, args, execSecenekleri(zamanAsimiMs));
    const dosya = /(notes\/[^\s]+\.md)/i.exec(stdout)?.[1];
    return { ok: true, ...(dosya ? { dosya } : {}) };
  } catch (hata) {
    console.warn('[beyin] ders yazılamadı:', hata);
    return { ok: false };
  }
}

/** `beyin.py receipt` ile iş turu makbuzu yazar; hata fırlatmaz. */
export async function beyinMakbuz(
  girdi: BeyinMakbuzGirdi,
  secenek?: BeyinSecenek,
): Promise<boolean> {
  if (!girdi.ref.trim() || !girdi.summary.trim()) return false;
  const { kasa, python, exec, ozelExec, zamanAsimiMs } = ayarCoz(secenek);
  if (!kasa || (!ozelExec && !existsSync(kasa))) return false;

  const args = [
    path.join(kasa, 'beyin.py'),
    '--vault', kasa,
    'receipt',
    '--harness', girdi.harness,
    '--session', girdi.session,
    '--event-id', girdi.eventId,
    '--summary', girdi.summary,
    '--ref', girdi.ref,
    '--json',
  ];
  try {
    await exec(python, args, execSecenekleri(zamanAsimiMs));
    return true;
  } catch (hata) {
    console.warn('[beyin] makbuz yazılamadı:', hata);
    return false;
  }
}

/** Doğrudan iş brief'i için `## Notes vault` bölümünü üretir (en çok 5000 karakter). */
export async function beyinBriefEki(
  cwd: string,
  mesaj: string,
  harness: BeyinHarness,
  secenek?: BeyinSecenek,
): Promise<string> {
  const { kasa } = ayarCoz(secenek);
  if (!kasa) return '';
  const proje = beyinProjeAdi(cwd, secenek);
  const durum = durumDosyasiOku(kasa, proje).slice(0, 2500).trim();
  const baglam = await beyinBaglam(mesaj.trim().slice(0, 200), harness, secenek);
  const parcalar = [durum, baglam].filter(Boolean);
  if (!parcalar.length) return '';
  const tam = `## Notes vault\n${parcalar.join('\n\n')}`;
  return tam.length > 5000 ? tam.slice(0, 5000) : tam;
}

const ALICE_DURUM_BASLIKLARI = new Set([
  turkceNorm('Şu an nerede kaldık'),
  turkceNorm('Açık işler'),
]);

/** `Durum.md` içinden "Şu an nerede kaldık" ve "Açık işler" bölümlerini çıkarır; yoksa ilk 1500 karakter. */
export function durumBolumleriCikar(metin: string): string {
  const temiz = metin.trim();
  if (!temiz) return '';
  const bolumler: string[] = [];
  let aktif: string[] | undefined;

  for (const satir of temiz.split(/\r?\n/)) {
    const altBaslik = /^##\s+(.+?)\s*$/.exec(satir);
    if (altBaslik) {
      if (aktif?.length) bolumler.push(aktif.join('\n').trim());
      aktif = ALICE_DURUM_BASLIKLARI.has(turkceNorm(altBaslik[1]!)) ? [satir] : undefined;
      continue;
    }
    if (/^#\s+/.test(satir)) {
      if (aktif?.length) bolumler.push(aktif.join('\n').trim());
      aktif = undefined;
      continue;
    }
    if (aktif) aktif.push(satir);
  }
  if (aktif?.length) bolumler.push(aktif.join('\n').trim());

  const secilen = bolumler.filter(Boolean).join('\n\n').trim();
  return secilen || temiz.slice(0, 1500);
}

/** Nova için kasadan proje durumu + bağlam okur (en çok 2500 karakter). */
export async function beyinOku(
  soru: string,
  proje?: string,
  secenek?: BeyinSecenek,
): Promise<string> {
  const { kasa } = ayarCoz(secenek);
  if (!kasa) return '';
  const durumMetni = proje?.trim()
    ? durumBolumleriCikar(durumDosyasiOku(kasa, beyinProjeAdi(proje, secenek)))
    : '';
  const baglam = await beyinBaglam(soru.trim().slice(0, 200), 'antigravity', secenek);
  if (!durumMetni && !baglam) return '';
  if (durumMetni && baglam) {
    const durumKisaltilmis = durumMetni.length > 1500 ? durumMetni.slice(0, 1500) : durumMetni;
    return `${durumKisaltilmis}\n\n${baglam}`.slice(0, 2500);
  }
  return (durumMetni || baglam).slice(0, 2500);
}

/** Rapor metninde `^DERS:` ile başlayan her satırı ayrıştırır. */
export function rapordanDersleriCikar(rapor: string): CikarilanDers[] {
  const sonuc: CikarilanDers[] = [];
  for (const satir of rapor.split(/\r?\n/)) {
    if (!satir.startsWith('DERS:')) continue;
    const icerik = satir.slice('DERS:'.length).trim();
    if (!icerik) continue;
    const baslik = icerik.replace(/\s+/g, ' ').slice(0, 70).trim();
    if (!baslik) continue;
    const parcalar = icerik.split('|').map((parca) => parca.trim());
    const belirti = parcalar[0] || icerik;
    const sebep = parcalar[1] || 'rapordan';
    const cozum = parcalar.slice(2).join(' | ').trim() || 'rapordan';
    sonuc.push({
      baslik,
      belirti,
      sebep,
      cozum,
      onlem: 'rapordan',
    });
  }
  return sonuc;
}
