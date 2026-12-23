import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Kullanıcının verisi (data/, config.json, .env). Kurulu uygulamada program klasörü güncellemede silinir; kabuk NOVA_VERI ile ayrı yer verir. */
export const VERI_KOKU = process.env.NOVA_VERI || ROOT;
export const VARSAYILAN_BASH = process.platform === 'win32'
  ? 'C:/Program Files/Git/bin/bash.exe'
  : '/bin/bash';
export const VARSAYILAN_BEYIN_KASA = '';
export const VARSAYILAN_BEYIN_PYTHON = '';
export const VARSAYILAN_BEYIN_PROJELER: Readonly<Record<string, string>> = {};

/** Windows, Claude içinden yapılan npm kurulumlarını uygulamanın özel dizinine yönlendirebilir. */
export function windowsAracYolu(mevcut: string, ev = homedir()): string {
  // execFile('codex') cannot launch an npm .cmd shim on Windows. Prefer the
  // user-installed native CLI over the bundled desktop (possibly preview) executable.
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const codexPaket = path.join(ev, 'AppData', 'Roaming', 'npm', 'node_modules', '@openai', 'codex',
    'node_modules', '@openai', 'codex-win32-' + process.arch, 'vendor', triple, 'bin');
  if (!codexPaket.includes(';') && existsSync(path.join(codexPaket, 'codex.exe'))) {
    const diger = mevcut.split(';').filter((d) => d && d.toLowerCase() !== codexPaket.toLowerCase());
    mevcut = [codexPaket, ...diger].join(';');
  }
  const npm = path.join(ev, 'AppData', 'Local', 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'npm');
  if (npm.includes(';') || mevcut.split(';').some((d) => d.toLowerCase() === npm.toLowerCase())) return mevcut;
  if (!['codex.cmd', 'claude.cmd'].some((ad) => existsSync(path.join(npm, ad)))) return mevcut;
  return mevcut ? `${mevcut};${npm}` : npm;
}

/** Ayarlarda varsa özel Bash yolunu, yoksa platform varsayılanını döndürür. */
export function bashYolu(config?: Pick<Config, 'bashYolu'>): string {
  return config?.bashYolu || VARSAYILAN_BASH;
}

/** "~" ve %USERPROFILE% ile başlayan yolları kullanıcının ev klasörüne çevirir; böylece config başka makinede de geçerli. */
export function yolAc(yol: string): string {
  if (!yol) return '';
  if (yol === '~' || yol.startsWith('~/') || yol.startsWith('~\\')) return path.join(homedir(), yol.slice(1));
  return yol.replace(/%USERPROFILE%/gi, homedir());
}

const Yol = z.string().transform(yolAc);
const OpsiyonelYol = z.string().transform((v) => {
  const temiz = v.trim();
  return temiz ? yolAc(temiz) : '';
});

const ConfigSchema = z.object({
  port: z.number().int().min(1024).max(65535).default(4545),
  /** ~/.claude — projects/ (Claude Code oturum dökümleri) ve orkestra/defter.jsonl burada */
  claudeHome: Yol.default(() => path.join(homedir(), '.claude')),
  /** Komut kutusundaki proje listesi: bu köklerin bir alt klasörleri */
  projeKokleri: z.array(Yol).default([]),
  /** Asistanın dosya aracının ek olarak erişebileceği kök klasörler (kullanıcı ev klasörü her zaman izinlidir). */
  allowedRoots: z.array(Yol).default([]),
  /** İsteğe bağlı bütçe betiği (GPT + Gemini limitleri, plan); boşsa kapalı. */
  budgetScript: OpsiyonelYol.default(''),
  /** İsteğe bağlı Codex şerit sarıcı betiği; boşsa doğrudan `codex exec` kullanılır. */
  codexWrapperScript: OpsiyonelYol.default(''),
  /** İsteğe bağlı Gemini/Antigravity şerit sarıcı betiği; boşsa kapalı. */
  geminiWrapperScript: OpsiyonelYol.default(''),
  /** Yedek şeritleri başlatan Bash yolu. */
  bashYolu: OpsiyonelYol.optional().transform((v) => v || undefined),
  /** PATH'te agy yoksa model kataloğu için kullanılacak konum. */
  agyYolu: OpsiyonelYol.optional().transform((v) => v || undefined),
  /** Masaüstü Claude Code oturumu bu kadar dakika yazmazsa listeden düşer */
  oturumPencereDk: z.number().positive().default(30),
  /** Biten işler bu kadar saat listede kalır */
  bitenSaat: z.number().positive().default(48),
  /** İsteğe bağlı Notes vault klasör yolu; boşsa kapalı */
  beyinKasa: OpsiyonelYol.default(VARSAYILAN_BEYIN_KASA),
  /** Notes vault CLI (beyin.py) için isteğe bağlı Python yolu */
  beyinPython: OpsiyonelYol.default(VARSAYILAN_BEYIN_PYTHON),
  /**
   * yerel (varsayılan): Panel kişinin kendi bilgisayarında, kod sorulmaz.
   * is: yapay zekâ iş asistanı; Nova'dan iş ve tam yetki için bir kez kod girilir.
   */
  calismaModu: z.enum(['yerel', 'is']).default('yerel'),
  /** Boşsa panel Son kullanılanlar ve Tüm projeler bölümlerini gösterir. */
  projeGruplari: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]{1,32}$/).refine((id) => id !== 'diger' && id !== 'son'),
    ad: z.string().trim().min(1).max(60),
    kapali: z.boolean().optional(),
    oncelik: z.number().optional(),
    adIcerir: z.array(z.string().trim().min(1)).optional(),
    adlar: z.array(z.string().trim().min(1)).optional(),
    yolAlti: z.array(z.string().trim().min(1).transform(yolAc)).optional(),
  })).default([]).refine((gruplar) => new Set(gruplar.map(({ id }) => id)).size === gruplar.length, 'Proje grubu kimlikleri benzersiz olmalı.'),
  /** Klasör adından kasa proje adına isteğe bağlı eşleme tablosu */
  beyinProjeler: z.record(z.string(), z.string()).optional().transform((tablo) => ({
    ...VARSAYILAN_BEYIN_PROJELER,
    ...tablo,
  })),
});

export type Config = z.infer<typeof ConfigSchema>;

export function yerelDosyaYaz(dosya: string, metin: string): void {
  const gecici = dosya + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(gecici, metin, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    renameSync(gecici, dosya);
  } finally {
    if (existsSync(gecici)) unlinkSync(gecici);
  }
}

export function configGuncelle<T>(dosya: string, degistir: (ayar: Record<string, unknown>) => T): T {
  const kaynak = existsSync(dosya) ? dosya : path.join(path.dirname(dosya), 'config.example.json');
  const ayar = existsSync(kaynak) ? JSON.parse(readFileSync(kaynak, 'utf8')) : {};
  if (!ayar || typeof ayar !== 'object' || Array.isArray(ayar)) throw new Error('Geçersiz config.json.');
  const sonuc = degistir(ayar);
  yerelDosyaYaz(dosya, JSON.stringify(ayar, null, 2) + '\n');
  return sonuc;
}

/** config.json yoksa güvenli varsayılanlarla çalışır (otomatik dosya kopyalamaz). */
export function loadConfig(file = path.join(VERI_KOKU, 'config.json')): Config {
  const ham = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return ConfigSchema.parse(ham);
}
