import { yerelGruplar } from './modeller.ts';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { ModelAjani } from '../shared/model.ts';
import { aracKomutu, cleanEnv, findTools } from './runner/env.ts';
import { yerelDosyaYaz } from './config.ts';
import { agYoluMu, baglantiMi, gizliDosyaMi, gizliKlasor, novaAlaniMi } from './klasor.ts';

/**
 * Genel ekip: bağlı her sağlayıcı (Claude, GPT, Gemini) lider ya da işçi olabilir.
 * Bağlantı = CLI kurulu ve giriş yapılmış (abonelik) ya da API anahtarı tanımlı.
 */
export type Saglayici = ModelAjani;
export const SAGLAYICILAR: readonly Saglayici[] = ['claude', 'gpt', 'gemini'];
export const SAGLAYICI_ADI: Record<Saglayici, string> = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };
export const ANAHTAR_ADI: Record<Saglayici, string> = {
  claude: 'ANTHROPIC_API_KEY', gpt: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY',
};

export interface SaglayiciDurumu {
  /** CLI yolu bulundu mu (Gemini'de `gemini` ya da `agy`). */
  cli: boolean;
  /** CLI'da abonelikle giriş yapılmış mı. */
  giris: boolean;
  /** API anahtarı ortamda tanımlı mı (değeri asla dönmez). */
  anahtar: boolean;
  bagli: boolean;
  /** Gemini: hangi CLI (gemini | agy). */
  arac?: string;
}

export type EkipDurumu = Record<Saglayici, SaglayiciDurumu> & { ses: boolean };

export interface TespitSecenek {
  env?: NodeJS.ProcessEnv;
  ev?: string;
  /** Test için: araç adı → yol. */
  araclar?: Record<string, string | null>;
  agyYolu?: string;
  /** Test için: `codex login status` çıkış kodu. */
  codexGiris?: () => Promise<boolean>;
}

const codexGirisVarsayilan = (yol: string) => () => new Promise<boolean>((resolve) => {
  const komut = aracKomutu(yol, ['login', 'status']);
  execFile(komut.yol, komut.args, { env: cleanEnv(), windowsHide: true, timeout: 5000, ...komut.secenek }, (hata) => resolve(!hata));
});

/** Sağlayıcıların bağlantı durumu; hiçbir içerik okunmaz, yalnız dosya varlığı ve çıkış kodu. */
export async function ekipDurumu(secenek: TespitSecenek = {}): Promise<EkipDurumu> {
  const env = secenek.env ?? process.env;
  const ev = secenek.ev ?? homedir();
  const araclar = secenek.araclar ?? findTools(cleanEnv(env), ['claude', 'codex', 'gemini', 'agy']);
  const var_ = (ad: keyof typeof ANAHTAR_ADI) => Boolean(env[ANAHTAR_ADI[ad]]?.trim())
    || (ad === 'gemini' && Boolean(env.GOOGLE_API_KEY?.trim()));
  const codexYol = araclar.codex;
  const [codexGiris] = await Promise.all([
    codexYol ? (secenek.codexGiris ?? codexGirisVarsayilan(codexYol))().catch(() => false) : Promise.resolve(false),
  ]);
  const claudeGiris = existsSync(path.join(ev, '.claude', '.credentials.json'));
  const geminiGiris = existsSync(path.join(ev, '.gemini', 'oauth_creds.json'));
  const satir = (cli: boolean, giris: boolean, anahtar: boolean, arac?: string): SaglayiciDurumu => ({
    cli, giris: cli && giris, anahtar, bagli: (cli && giris) || anahtar, ...(arac ? { arac } : {}),
  });
  const ozelAgy = secenek.agyYolu;
  // Gemini güncel model kataloğu Antigravity üzerinden alındığı için, kuruluysa aynı araç kullanılmalı.
  const geminiArac = araclar.agy || (ozelAgy && existsSync(ozelAgy)) ? 'agy' : araclar.gemini ? 'gemini' : undefined;
  const ses = Boolean(env.GEMINI_API_KEY?.trim() || env.SES_API_KEY?.trim());
  return {
    // Claude Agent SDK kendi CLI'sını paketler; abonelik girişi ya da API anahtarı yeter.
    claude: { ...satir(true, claudeGiris, var_('claude')), cli: Boolean(araclar.claude) },
    gpt: { ...satir(Boolean(codexYol), codexGiris, var_('gpt')), bagli: Boolean(codexYol && (codexGiris || var_('gpt') || env.CODEX_API_KEY?.trim())) },
    // agy kendi Google girişini yönetir: kuruluysa bağlı sayılır.
    gemini: { ...satir(Boolean(geminiArac), geminiArac === 'agy' || geminiGiris, var_('gemini'), geminiArac), bagli: Boolean(geminiArac && (geminiArac === 'agy' || geminiGiris || var_('gemini'))) },
    ses,
  };
}

let onbellek: { t: number; agyYolu?: string; durum: Promise<EkipDurumu> } | undefined;
/** 30 sn önbellekli durum (sihirbaz ve devir aynı sonucu görür). */
export function ekipDurumuOku(tazele = false, agyYolu?: string): Promise<EkipDurumu> {
  if (tazele || !onbellek || onbellek.agyYolu !== agyYolu || Date.now() - onbellek.t > 30_000) {
    onbellek = { t: Date.now(), agyYolu, durum: ekipDurumu({ agyYolu }) };
  }
  return onbellek.durum;
}

/** Eksik bağlantıda tek cümle ve en yakın bağlı sağlayıcı (Claude ↔ GPT ↔ Gemini sırası). */
export function eksikBaglanti(istenen: Saglayici, durum: EkipDurumu, rol: 'lider' | 'işçi' = 'lider'): { hata: string; oneri?: Saglayici } | undefined {
  if (durum[istenen].bagli) return undefined;
  const yakinlik: Record<Saglayici, Saglayici[]> = { claude: ['gpt', 'gemini'], gpt: ['claude', 'gemini'], gemini: ['gpt', 'claude'] };
  const oneri = yakinlik[istenen].find((s) => durum[s].bagli);
  const ad = SAGLAYICI_ADI[istenen];
  return {
    hata: oneri
      ? `${ad} bağlı değil; ${rol} olarak ${SAGLAYICI_ADI[oneri]} kullanılabilir (Ayarlar → Kurulum'dan ${ad}'yı bağlayabilirsin).`
      : `Bağlı ajan yok; Ayarlar → Kurulum'dan Claude, GPT ya da Gemini'yi bağla.`,
    ...(oneri ? { oneri } : {}),
  };
}

/** Liderin briefine eklenen işçi bloğu: operatörün betikleri varsa onlar, yoksa doğrudan CLI. */
export function isciBlogu(isciler: readonly Saglayici[], klasor: string, claudeHome = path.join(homedir(), '.claude'), durum?: EkipDurumu): string {
  if (!isciler.length) return '';
  const codexBetik = path.join(claudeHome, 'skills/codex-fleet/scripts/run-codex-lane.sh');
  const geminiBetik = path.join(claudeHome, 'skills/orkestra/scripts/run-gemini-lane.sh');
  const gruplar = yerelGruplar();
  const gptModel = gruplar.find((g) => g.ajan === 'gpt')?.varsayilan;
  const geminiModel = gruplar.find((g) => g.ajan === 'gemini')?.varsayilan;
  const satirlar = isciler.map((s) => {
    if (s === 'gpt') {
      return existsSync(codexBetik)
        ? `- GPT işçisi: bash "${codexBetik}" --lane <ad> --dir "${klasor}" --brief-file <brief.md>`
        : `- GPT işçisi: codex exec --skip-git-repo-check --sandbox workspace-write -m "${gptModel}" --cd "${klasor}" -  (brief stdin'den)`;
    }
    if (s === 'gemini') {
      if (existsSync(geminiBetik)) return `- Gemini işçisi: bash "${geminiBetik}" --lane <ad> --dir "${klasor}" --rol kod --owns "<dosyalar>" --brief-file <brief.md>`;
      return durum?.gemini.arac === 'agy'
        ? `- Gemini işçisi: agy -p "<brief>" ${geminiModel && geminiModel !== 'auto' ? '--model "' + geminiModel + '" ' : ''}--sandbox  (klasör: ${klasor})`
        : `- Gemini işçisi: gemini --approval-mode auto_edit  (brief stdin'den, klasör: ${klasor})`;
    }
    return `- Claude işçisi: claude -p "<brief>" --model opus --permission-mode acceptEdits  (klasör: ${klasor})`;
  });
  return [
    'Ekip: sen lidersin; ağır işi aşağıdaki işçilere kesin brief ile ver (amaç, dosyalar, kontrol, bitti tanımı), sonucu denetle ve test et.',
    'Bir dosyaya iki işçi yazmaz. İşçi bağlı değilse işi kendin yap ve raporda belirt.',
    ...satirlar,
  ].join('\n');
}

export interface BaglamSonucu {
  gecerli: string[];
  reddedilen: { girdi: string; neden: string }[];
}

/** Bağlam girdilerini doğrular: var olan yol/klasör ya da http(s) URL; gizli dosyalar reddedilir. */
export function baglamDogrula(girdiler: readonly string[], varMi: (yol: string) => boolean = existsSync): BaglamSonucu {
  const gecerli: string[] = [];
  const reddedilen: BaglamSonucu['reddedilen'] = [];
  for (const ham of girdiler.slice(0, 20)) {
    const girdi = String(ham ?? '').trim();
    if (!girdi) continue;
    if (/^https?:\/\//i.test(girdi)) {
      try { new URL(girdi); gecerli.push(girdi); } catch { reddedilen.push({ girdi, neden: 'geçersiz URL' }); }
      continue;
    }
    if (agYoluMu(girdi)) { reddedilen.push({ girdi, neden: 'ağ yolu kabul edilmez' }); continue; }
    if (!path.isAbsolute(girdi)) { reddedilen.push({ girdi, neden: 'tam yol gerekli' }); continue; }
    if (gizliDosyaMi(path.resolve(girdi)) || (gizliKlasor(path.resolve(girdi)) && !novaAlaniMi(girdi))) { reddedilen.push({ girdi, neden: 'gizli bilgi içerebilir' }); continue; }
    if (!varMi(girdi)) { reddedilen.push({ girdi, neden: 'bulunamadı' }); continue; }
    if (varMi === existsSync && baglantiMi(girdi)) { reddedilen.push({ girdi, neden: 'bağlantı yolu' }); continue; }
    if (!gecerli.includes(girdi)) gecerli.push(girdi);
  }
  return { gecerli, reddedilen };
}

export function baglamBlogu(gecerli: readonly string[]): string {
  return gecerli.length ? ['Bağlam: önce bunları oku', ...gecerli.map((g) => `- ${g}`)].join('\n') : '';
}

/** Adlı bağlam paketleri `data/baglam-paketleri.json` içinde: { ad: girdiler[] }. */
export class BaglamPaketleri {
  constructor(private readonly dosya: string) {}

  async oku(): Promise<Record<string, string[]>> {
    try {
      const ham = JSON.parse(await readFile(this.dosya, 'utf8'));
      return ham && typeof ham === 'object' && !Array.isArray(ham) ? ham : {};
    } catch { return {}; }
  }

  kaydet(ad: string, girdiler: readonly string[]): Promise<BaglamSonucu> {
    return dosyaSirasi(() => this.paketKaydet(ad, girdiler));
  }

  sil(ad: string): Promise<boolean> {
    return dosyaSirasi(() => this.paketSil(ad));
  }

  private async paketKaydet(ad: string, girdiler: readonly string[]): Promise<BaglamSonucu> {
    if (!/^[\p{L}\p{N} _.-]{1,40}$/u.test(ad)) throw new Error('Paket adı 1–40 harf/rakam olmalı.');
    const sonuc = baglamDogrula(girdiler);
    if (sonuc.reddedilen.length) return sonuc;
    const tum = await this.oku();
    tum[ad] = sonuc.gecerli;
    await mkdir(path.dirname(this.dosya), { recursive: true });
    await dosyaDegistir(this.dosya, JSON.stringify(tum, null, 2));
    return sonuc;
  }

  private async paketSil(ad: string): Promise<boolean> {
    const tum = await this.oku();
    if (!(ad in tum)) return false;
    delete tum[ad];
    await dosyaDegistir(this.dosya, JSON.stringify(tum, null, 2));
    return true;
  }
}

let sira: Promise<unknown> = Promise.resolve();
/** Oku–değiştir–yaz işleri sırayla yürür: aynı anda gelen iki kayıttan biri kaybolmaz. */
function dosyaSirasi<T>(is: () => Promise<T>): Promise<T> {
  const sonuc = sira.then(is, is);
  sira = sonuc.catch(() => {});
  return sonuc;
}

/** Yarım yazılmış dosya kalmasın: önce geçici dosya, sonra ad değişimi. */
async function dosyaDegistir(dosya: string, metin: string): Promise<void> {
  const gecici = `${dosya}.${process.pid}.tmp`;
  await writeFile(gecici, metin, { encoding: 'utf8', mode: 0o600 });
  await rename(gecici, dosya);
}

/** Kullanıcının seçtiği yolun klasör olduğunu doğrular (klasor alanı için). */
export function klasorMu(yol: string): boolean {
  try { return statSync(yol).isDirectory(); } catch { return false; }
}

/** `.env` içinde tek anahtarı yazar/günceller; diğer satırlar korunur. Değer hiçbir yere yazdırılmaz. */
export function envAnahtarYaz(dosya: string, ad: string, deger: string): Promise<void> {
  return dosyaSirasi(() => envYaz(dosya, ad, deger));
}

async function envYaz(dosya: string, ad: string, deger: string): Promise<void> {
  if (!/^[A-Z][A-Z0-9_]*$/.test(ad) || /[\r\n]/.test(deger)) throw new Error('Geçersiz anahtar.');
  let metin = '';
  try { metin = readFileSync(dosya, 'utf8'); } catch { /* dosya yok, oluşturulur */ }
  const satirlar = metin.split(/\r?\n/);
  while (satirlar.length && satirlar[satirlar.length - 1] === '') satirlar.pop();
  const yeni = `${ad}=${deger}`;
  const i = satirlar.findIndex((s) => s.replace(/^\s*(?:export\s+)?/, '').startsWith(`${ad}=`));
  if (i >= 0) satirlar[i] = yeni;
  else satirlar.push(yeni);
  yerelDosyaYaz(dosya, satirlar.join('\n') + '\n');
}

/** Sağlayıcıya göre anahtar biçimi (yalnız kaba biçim; asıl doğrulama ağ isteğiyle). */
export function anahtarBicimiGecerli(s: Saglayici, anahtar: string): boolean {
  if (s === 'claude') return /^sk-(?:ant)-[A-Za-z0-9_-]{20,200}$/.test(anahtar);
  if (s === 'gpt') return /^sk-[A-Za-z0-9_-]{20,200}$/.test(anahtar);
  return /^AIza[0-9A-Za-z_-]{35}$/.test(anahtar) || /^[A-Za-z0-9_-]{30,60}$/.test(anahtar);
}

/** Anahtarı en ucuz liste isteğiyle doğrular; yalnız true/false döner. */
export async function anahtarDogrula(s: Saglayici, anahtar: string, getir: typeof fetch = fetch): Promise<boolean> {
  const [url, basliklar]: [string, Record<string, string>] = s === 'claude'
    ? ['https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': anahtar, 'anthropic-version': '2023-06-01' }]
    : s === 'gpt'
      ? ['https://api.openai.com/v1/models', { authorization: `Bearer ${anahtar}` }]
      : ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': anahtar }];
  try {
    const yanit = await getir(url, { headers: basliklar, signal: AbortSignal.timeout(8000) });
    return yanit.ok;
  } catch { return false; }
}
