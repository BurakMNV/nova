import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, type ModelInfo } from '@anthropic-ai/claude-agent-sdk';
import { cleanEnv, findTools } from './runner/env.ts';

const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;
const SURUM_RE = /\bv?(\d+\.\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)\b/;
const BOZUK_ONBELLEK_MS = 60_000;
const ONBELLEK_SINIRI = 32;

export interface ClaudeProgrami {
  kaynak: 'kurulu' | 'sdk';
  /** Yalnız kaynak 'kurulu' iken; SDK'nın kendi programı için verilmez. */
  yol?: string;
  surum: string;
  /** SDK'ya dönüş nedeni; kaynak 'kurulu' iken yok. */
  neden?: 'yok' | 'bozuk' | 'eski' | 'uyumsuz';
  kuruluSurum?: string;
}

export interface ClaudeProgramSecenek {
  yol?: string;
  sdkSurumu?: string;
  surumOku?: (yol: string) => string;
  tazele?: boolean;
}

let onbellekSdkSurumu: string | undefined;
const programOnbellegi = new Map<string, { sonuc: ClaudeProgrami; zaman: number }>();

function sdkPackageJsonOku(girisYolu: string): string | undefined {
  const pkg = JSON.parse(readFileSync(path.join(path.dirname(girisYolu), 'package.json'), 'utf8')) as {
    claudeCodeVersion?: unknown;
  };
  return typeof pkg.claudeCodeVersion === 'string' && pkg.claudeCodeVersion.trim()
    ? pkg.claudeCodeVersion.trim()
    : undefined;
}

/** Agent SDK'nın kendi paketindeki Claude Code sürümünü bir kez okur. */
function sdkSurumuOku(): string {
  if (onbellekSdkSurumu !== undefined) return onbellekSdkSurumu;
  try {
    const giris = createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk');
    const surum = sdkPackageJsonOku(giris);
    if (surum) {
      onbellekSdkSurumu = surum;
      return surum;
    }
  } catch {
    try {
      const giris = fileURLToPath(import.meta.resolve('@anthropic-ai/claude-agent-sdk'));
      const surum = sdkPackageJsonOku(giris);
      if (surum) {
        onbellekSdkSurumu = surum;
        return surum;
      }
    } catch {
      // Paket okunamazsa boş sürümle devam et.
    }
  }
  onbellekSdkSurumu = '';
  return onbellekSdkSurumu;
}

function surumAyikla(cikti: string): string | undefined {
  const esles = SURUM_RE.exec(cikti.replace(ANSI_RE, ''));
  return esles?.[1];
}

function surumSayilari(surum: string): [number, number, number] | undefined {
  const cekirdek = surum.trim().replace(/^v/i, '').split('-')[0] ?? '';
  const parcalar = cekirdek.split('.');
  if (parcalar.length < 2) return undefined;
  const sayilar = parcalar.slice(0, 3).map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (sayilar.some((n) => !Number.isFinite(n))) return undefined;
  return [sayilar[0]!, sayilar[1]!, sayilar[2] ?? 0];
}

function surumKarsilastir(
  kurulu: [number, number, number],
  sdk: [number, number, number],
): 'kurulu' | 'eski' | 'uyumsuz' {
  if (kurulu[0] > sdk[0]) return 'uyumsuz';
  if (kurulu[0] < sdk[0]) return 'eski';
  if (kurulu[1] !== sdk[1]) return kurulu[1] > sdk[1] ? 'kurulu' : 'eski';
  return kurulu[2] >= sdk[2] ? 'kurulu' : 'eski';
}

function varsayilanSurumOku(yol: string): string {
  return execFileSync(yol, ['--version'], {
    env: cleanEnv(),
    windowsHide: true,
    timeout: 5000,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function onbellegeYaz(anahtar: string, sonuc: ClaudeProgrami, zaman: number): void {
  if (programOnbellegi.size >= ONBELLEK_SINIRI && !programOnbellegi.has(anahtar)) {
    const ilk = programOnbellegi.keys().next().value;
    if (ilk !== undefined) programOnbellegi.delete(ilk);
  }
  programOnbellegi.set(anahtar, { sonuc: { ...sonuc }, zaman });
}

/** The user's own Claude Code; on Windows the npm shim (.cmd) cannot be spawned, so return the program behind it. */
export function kuruluClaude(yol = findTools(undefined, ['claude']).claude): string | undefined {
  if (!yol || !/\.(?:cmd|bat)$/i.test(yol)) return yol ?? undefined;
  const exe = path.join(path.dirname(yol), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  return existsSync(exe) ? exe : undefined;
}

/**
 * Claude işleri, limit okuma ve katalog için çalışacak programı seçer: bilgisayarda kurulu Claude Code
 * uyumlu ve en az SDK sürümündeyse onu, değilse SDK'nın içindeki programı döndürür. Asla fırlatmaz.
 */
export function claudeProgrami(secenek?: ClaudeProgramSecenek): ClaudeProgrami {
  const sdkSurumu = secenek?.sdkSurumu ?? sdkSurumuOku();
  try {
    const hamYol = secenek && 'yol' in secenek
      ? secenek.yol
      : findTools(undefined, ['claude']).claude;
    if (!hamYol) return { kaynak: 'sdk', surum: sdkSurumu, neden: 'yok' };

    const yol = kuruluClaude(hamYol);
    if (!yol) return { kaynak: 'sdk', surum: sdkSurumu, neden: 'bozuk' };

    let anahtar: string | undefined;
    try {
      const st = statSync(yol);
      anahtar = `${yol}\0${st.mtimeMs}\0${st.size}\0${sdkSurumu}`;
    } catch {
      anahtar = undefined;
    }

    const simdi = Date.now();
    if (anahtar && !secenek?.tazele) {
      const kayit = programOnbellegi.get(anahtar);
      if (kayit && (kayit.sonuc.neden !== 'bozuk' || simdi - kayit.zaman < BOZUK_ONBELLEK_MS)) {
        return { ...kayit.sonuc };
      }
    }

    let cikti = '';
    try {
      cikti = (secenek?.surumOku ?? varsayilanSurumOku)(yol);
    } catch {
      const bozuk: ClaudeProgrami = { kaynak: 'sdk', surum: sdkSurumu, neden: 'bozuk' };
      if (anahtar) onbellegeYaz(anahtar, bozuk, simdi);
      return bozuk;
    }

    const kuruluSurum = typeof cikti === 'string' ? surumAyikla(cikti) : undefined;
    const kuruluSayi = kuruluSurum ? surumSayilari(kuruluSurum) : undefined;
    const sdkSayi = surumSayilari(sdkSurumu);
    if (!kuruluSurum || !kuruluSayi || !sdkSayi) {
      const bozuk: ClaudeProgrami = { kaynak: 'sdk', surum: sdkSurumu, neden: 'bozuk' };
      if (anahtar) onbellegeYaz(anahtar, bozuk, simdi);
      return bozuk;
    }

    const karar = surumKarsilastir(kuruluSayi, sdkSayi);
    const sonuc: ClaudeProgrami = karar === 'kurulu'
      ? { kaynak: 'kurulu', yol, surum: kuruluSurum, kuruluSurum }
      : { kaynak: 'sdk', surum: sdkSurumu, neden: karar, kuruluSurum };
    if (anahtar) onbellegeYaz(anahtar, sonuc, simdi);
    return sonuc;
  } catch {
    return { kaynak: 'sdk', surum: sdkSurumu, neden: 'bozuk' };
  }
}

/** Sağlık ve Kurulum penceresinde gösterilecek tek ortak durum metni (dosya yolu içermez). */
export function claudeProgramMetni(p: ClaudeProgrami): string {
  if (p.kaynak === 'kurulu') {
    return `Claude işleri bilgisayarda kurulu Claude Code ${p.surum} ile çalışıyor.`;
  }
  if (p.neden === 'eski') {
    return `Kurulu Claude Code ${p.kuruluSurum} eski; Nova'nın içindeki ${p.surum} kullanılıyor.`;
  }
  if (p.neden === 'uyumsuz') {
    return `Kurulu Claude Code ${p.kuruluSurum} bu Nova ile uyumlu değil; Nova'nın içindeki ${p.surum} kullanılıyor.`;
  }
  if (p.neden === 'bozuk') {
    return `Kurulu Claude Code açılmadı; Nova'nın içindeki ${p.surum} kullanılıyor.`;
  }
  return `Bilgisayarda Claude Code bulunamadı; Nova'nın içindeki ${p.surum} kullanılıyor.`;
}

/** Read one Claude Code program's model catalogue without submitting a user turn. */
async function katalogSor(program?: string): Promise<ModelInfo[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  const prompt = (async function* () {
    await new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
  })();
  const session = query({
    prompt,
    options: {
      abortController: controller, env: cleanEnv(), persistSession: false, tools: [], settingSources: [], maxTurns: 1,
      ...(program ? { pathToClaudeCodeExecutable: program } : {}),
    },
  });
  try {
    return await session.supportedModels();
  } finally {
    clearTimeout(timer);
    controller.abort();
    session.close();
  }
}

/**
 * The catalogue is baked into each Claude Code build. The one bundled with Nova is as old as the Nova
 * release; the user's own copy updates itself. Ask both, so a new model appears without a Nova update.
 */
export async function claudeKatalogOku(program = claudeProgrami()): Promise<ModelInfo[]> {
  const sonuclar = await Promise.allSettled([katalogSor(), ...(program.yol ? [katalogSor(program.yol)] : [])]);
  return sonuclar.flatMap((s) => s.status === 'fulfilled' ? s.value : []);
}
