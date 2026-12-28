import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Panel sunucusu bir Claude oturumunun içinden başlatılırsa (ör. masaüstü
 * uygulamasının kabuğu) o oturumun değişkenlerini miras alır: masaüstü vekilinin
 * ANTHROPIC_BASE_URL'si, CLAUDE_CODE_* bayrakları... Panelin açtığı oturum bunlarla
 * "giriş yok" der ya da kendini alt oturum sanır. Bu yüzden SDK'ya temiz bir ortam
 * verilir; oturum, Claude Code'un kendi kayıtlı girişini (~/.claude/.credentials.json)
 * ve settings.json'daki env'i kullanır.
 */
const INHERITED = /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_PREVIEW_|CLAUDE_SESSION_ID$|ORKESTRA_ANA_OTURUM$|ANTHROPIC_BASE_URL$)/;
/**
 * Ses için kullanılan Google anahtarı yalnız panel sunucusunda kalır (src/server/secrets.ts onu .env'den okur,
 * process.env'e koymaz). Kullanıcının ortamında da tanımlıysa Claude/Codex alt süreçlerine yine geçmesin.
 */
const SECRET = /^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GENAI_API_KEY|GOOGLE_GEMINI_API_KEY)$/i;

/**
 * Claude masaüstü uygulaması MSIX paketidir: içinden `npm -g` ile kurulan araçlar
 * (claude, codex) gerçekte %LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\npm
 * altına yazılır. Uygulamanın içindeki kabuklar bu klasörü %APPDATA%\npm diye görür,
 * dışarıdan (masaüstü kısayolu, Windows açılışı) başlayan süreçler görmez. Panel
 * oturumlarının Bash'i codex-fleet'i çağırabilsin diye gerçek klasör PATH'e eklenir.
 */
export function packagedNpmDirs(localAppData = process.env.LOCALAPPDATA): string[] {
  if (!localAppData) return [];
  const packages = path.join(localAppData, 'Packages');
  let names: string[];
  try { names = readdirSync(packages).filter((name) => /^Claude_/i.test(name)); } catch { return []; }
  return names.map((name) => path.join(packages, name, 'LocalCache', 'Roaming', 'npm')).filter((dir) => existsSync(dir));
}

function pathKey(env: Record<string, string>): string {
  return Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
}

export function cleanEnv(
  source: NodeJS.ProcessEnv = process.env,
  extraDirs = packagedNpmDirs(),
  anaOturum?: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && !INHERITED.test(key) && !SECRET.test(key)) env[key] = value;
  }
  const key = pathKey(env);
  const parts = (env[key] ?? '').split(path.delimiter).filter(Boolean);
  const known = new Set(parts.map((part) => part.replace(/[\\/]+$/, '').toLowerCase()));
  for (const dir of extraDirs) if (!known.has(dir.toLowerCase())) parts.push(dir);
  env[key] = parts.join(path.delimiter);
  if (anaOturum) {
    env.ORKESTRA_ANA_OTURUM = anaOturum;
    env.CLAUDE_SESSION_ID = anaOturum;
  }
  return env;
}

/** Sarıcı da doğrudan CLI da yalnız kendi sağlayıcısının anahtarlarını alır. */
export function seritOrtami(ajan: 'GPT' | 'Gemini', kaynak = process.env): Record<string, string> {
  const env = cleanEnv(kaynak);
  for (const ad of Object.keys(env)) {
    if (/^ANTHROPIC_(API_KEY|AUTH_TOKEN)$/i.test(ad) ||
        (ajan !== 'GPT' && /^(OPENAI|CODEX)_API_KEY$/i.test(ad))) delete env[ad];
  }
  if (ajan === 'Gemini') {
    for (const [ad, deger] of Object.entries(kaynak)) {
      if (SECRET.test(ad) && deger !== undefined) env[ad] = deger;
    }
  }
  return env;
}

/** Panel oturumlarının PATH'te bulacağı araçlar; bulunamayan null (sağlık bilgisi için). */
export function findTools(env = cleanEnv(), names = ['codex', 'node', 'git']): Record<string, string | null> {
  const dirs = (env[pathKey(env)] ?? '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  const found: Record<string, string | null> = {};
  for (const name of names) {
    found[name] = null;
    search: for (const dir of dirs) {
      for (const ext of exts) {
        const file = path.join(dir, name + ext.toLowerCase());
        if (existsSync(file)) { found[name] = file; break search; }
      }
    }
  }
  return found;
}
