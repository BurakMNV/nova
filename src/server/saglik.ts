import { execFile, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { constants, homedir, setPriority } from 'node:os';
import path from 'node:path';
import {
  bashYolu as varsayilanBashYolu,
  VARSAYILAN_BEYIN_KASA,
  VARSAYILAN_BEYIN_PYTHON,
} from './config.ts';
import { claudeProgramMetni, type ClaudeProgrami } from './claude-model-katalog.ts';
import type { ModelKaynagi } from './modeller.ts';

export const ILK_GECIKME_MS = 15_000;
export const PERIYOT_MS = 6 * 3_600_000;
export const SURUM_UYARI_SURESI_MS = 24 * 3_600_000;
export const KOMUT_ZAMAN_ASIMI_MS = 30_000;
export const SELFTEST_ZAMAN_ASIMI_MS = 10 * 60_000;

const AZAMI_TAMPON = 4 * 1024 * 1024;
const SELFTEST_AYRINTI_SATIR = 15;
const BEYIN_BEKLEYEN_ESIK = 100;
const SAGLIK_DOSYA_ADI = 'saglik.json';
const GEMINI_ONBELLEK_DOSYASI = 'modeller-gemini.json';
const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;

export type SaglikArac = 'codex' | 'claude' | 'agy';
export type SaglikKontrolDurum = 'tamam' | 'uyari' | 'hata';

export interface SaglikKontrol {
  ad: string;
  durum: SaglikKontrolDurum;
  metin: string;
  ayrinti?: string;
}

export interface SaglikSurumler {
  codex: string | null;
  claude: string | null;
  agy: string | null;
}

export interface SaglikSonuc {
  zaman: string;
  surumler: SaglikSurumler;
  kontroller: SaglikKontrol[];
}

export interface SaglikDurumKontrol extends SaglikKontrol {
  tespitZamani?: string;
}

export interface SaglikDurumKaydi {
  zaman: string;
  kontroller: SaglikDurumKontrol[];
}

export interface SaglikExecSecenek {
  windowsHide: true;
  timeout: number;
  encoding: 'utf8';
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
  dusukOncelik?: boolean;
}

export type SaglikExec = (
  komut: string,
  args: readonly string[],
  secenek: SaglikExecSecenek,
) => Promise<{ stdout: string; stderr?: string }>;

export interface KapiHedef {
  ad: string;
  yol: string;
}

export interface KapiIsaretleri {
  bas: string;
  son: string;
  araSatir?: string;
}

export interface SaglikSecenek {
  dataDir: string;
  claudeHome?: string;
  bashYolu?: string;
  agyYolu?: string;
  beyinKasa?: string;
  beyinPython?: string;
  nodeYolu?: string;
  evKlasoru?: string;
  modelKaynagi?: ModelKaynagi;
  claudeProgrami?: () => ClaudeProgrami;
  geminiOnbellekYenile?: () => Promise<number>;
  kapiHedefleri?: readonly KapiHedef[];
  exec?: SaglikExec;
  simdi?: () => number;
  ilkGecikmeMs?: number;
  periyotMs?: number;
  onChange?: () => void;
}

interface SurumDegisimKaydi {
  eski: string;
  yeni: string;
  zaman: string;
}

interface CodexSelftestKaydi {
  surum: string;
  durum: 'tamam' | 'hata';
  metin: string;
  ayrinti?: string;
  zaman: string;
}

interface KaliciSaglikKaydi extends SaglikSonuc {
  bilinenSurumler: Partial<Record<SaglikArac, string>>;
  surumDegisiklikleri: Partial<Record<SaglikArac, SurumDegisimKaydi>>;
  codexSelftest?: CodexSelftestKaydi;
}

const ARAC_GORUNEN_AD: Record<SaglikArac, string> = {
  codex: 'Codex',
  claude: 'Claude',
  agy: 'Antigravity',
};

const BEYIN_AJANLARI = [
  { anahtar: 'claude', ad: 'Claude' },
  { anahtar: 'codex', ad: 'Codex' },
  { anahtar: 'antigravity', ad: 'Antigravity' },
] as const;

function bosKayit(): KaliciSaglikKaydi {
  return {
    zaman: '',
    surumler: { codex: null, claude: null, agy: null },
    kontroller: [],
    bilinenSurumler: {},
    surumDegisiklikleri: {},
  };
}

function hataMesaji(err: unknown): string {
  const metin = String((err as Error)?.message ?? err).replace(ANSI_RE, '').trim();
  return metin || 'komut başarısız';
}

function komutCiktisiBirlestir(err: unknown): string {
  const nesne = err as { stdout?: unknown; stderr?: unknown; message?: unknown } | null;
  const parcalar = [
    typeof nesne?.stdout === 'string' ? nesne.stdout : '',
    typeof nesne?.stderr === 'string' ? nesne.stderr : '',
  ]
    .map((p) => p.replace(ANSI_RE, '').trim())
    .filter(Boolean);
  if (parcalar.length > 0) return parcalar.join('\n');
  return hataMesaji(err);
}

/** ANSI kaçışlarını temizleyip metnin son `adet` satırını döndürür. */
export function sonSatirlariAl(metin: string, adet = SELFTEST_AYRINTI_SATIR): string {
  const satirlar = metin
    .replace(ANSI_RE, '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  while (satirlar.length > 0 && satirlar[satirlar.length - 1]?.trim() === '') {
    satirlar.pop();
  }
  return satirlar.slice(-adet).join('\n').trim();
}

/** CLI `--version` çıktısından sürüm numarasını (ör. `0.177.1`, `2.1.308`, `1.5.30`) ayıklar. */
export function surumAyikla(cikti: string): string | null {
  const temiz = cikti.replace(ANSI_RE, '');
  const esles = /\bv?(\d+\.\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)\b/.exec(temiz);
  return esles?.[1] ?? null;
}

/** `kapi-esitle.mjs` kaynağından `BAS`/`SON` işaretlerini ve isteğe bağlı ara açıklama satırını okur. */
export function kapiIsaretleriniOku(betikMetni: string): KapiIsaretleri | undefined {
  const bas = /\bconst\s+BAS\s*=\s*(['"`])(.+?)\1/.exec(betikMetni)?.[2];
  const son = /\bconst\s+SON\s*=\s*(['"`])(.+?)\1/.exec(betikMetni)?.[2];
  if (!bas || !son) return undefined;
  const araEsles = /\bconst\s+blok\s*=\s*`\$\{BAS\}(?:\\n|\r?\n)([\s\S]*?)(?:\\n|\r?\n)\$\{kaynak\}(?:\\n|\r?\n)\$\{SON\}`/.exec(betikMetni);
  const araSatir = araEsles?.[1]?.replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
  return araSatir !== undefined ? { bas, son, araSatir } : { bas, son };
}

/** `BASLA.md` içeriği ve `kapi-esitle.mjs` işaretlerinden beklenen bloğu kurar. */
export function kapiBeklenenBlok(baslaMetni: string, isaretler: KapiIsaretleri): string {
  const kaynak = baslaMetni.replace(/\r\n/g, '\n').trim();
  return isaretler.araSatir !== undefined
    ? `${isaretler.bas}\n${isaretler.araSatir}\n${kaynak}\n${isaretler.son}`
    : `${isaretler.bas}\n${kaynak}\n${isaretler.son}`;
}

/** Dosya içindeki `BAS`..`SON` bloğunu satır sonlarını `\n`'e indirgeyerek beklenen blokla karşılaştırır. */
export function kapiBlokEsitMi(
  dosyaMetni: string,
  isaretler: Pick<KapiIsaretleri, 'bas' | 'son'>,
  beklenenBlok: string,
): boolean {
  const norm = dosyaMetni.replace(/\r\n/g, '\n');
  const i = norm.indexOf(isaretler.bas);
  const j = norm.indexOf(isaretler.son);
  if (i < 0 || j <= i) return false;
  return norm.slice(i, j + isaretler.son.length) === beklenenBlok;
}

function windowsCmdBul(komut: string): string | undefined {
  if (/\.(?:cmd|bat)$/i.test(komut) && existsSync(komut)) return komut;
  if (path.isAbsolute(komut) || /[\\/]/.test(komut)) {
    for (const ext of ['.cmd', '.bat']) {
      const aday = `${komut}${ext}`;
      if (existsSync(aday)) return aday;
    }
    return undefined;
  }
  for (const dizin of (process.env.PATH ?? '').split(path.delimiter)) {
    const mutlak = dizin.replace(/^"|"$/g, '').trim();
    if (!mutlak) continue;
    for (const ext of ['.cmd', '.bat']) {
      const aday = path.join(mutlak, `${komut}${ext}`);
      if (existsSync(aday)) return aday;
    }
  }
  return undefined;
}

function varsayilanExecOlustur(aktifCocuklar: Set<ChildProcess>): SaglikExec {
  const calistir = (komut: string, args: readonly string[], secenek: SaglikExecSecenek) =>
    new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const { dusukOncelik, ...execOpts } = secenek;
      const cocuk = execFile(komut, [...args], execOpts, (hata, stdout, stderr) => {
        aktifCocuklar.delete(cocuk);
        const out = String(stdout ?? '');
        const err = String(stderr ?? '');
        if (hata) {
          const zengin = hata as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
          if (zengin.stdout === undefined) zengin.stdout = out;
          if (zengin.stderr === undefined) zengin.stderr = err;
          reject(zengin);
        } else {
          resolve({ stdout: out, stderr: err });
        }
      });
      aktifCocuklar.add(cocuk);
      if (dusukOncelik && cocuk.pid !== undefined) {
        try {
          setPriority(cocuk.pid, constants.priority.PRIORITY_BELOW_NORMAL);
        } catch {
          // Süreç çoktan çıkmış veya öncelik ayarlanamamış olabilir.
        }
      }
    });

  return async (komut, args, secenek) => {
    try {
      return await calistir(komut, args, secenek);
    } catch (hata) {
      const kod = (hata as NodeJS.ErrnoException)?.code;
      if (process.platform === 'win32' && (kod === 'ENOENT' || kod === 'EINVAL')) {
        const cmdYolu = windowsCmdBul(komut);
        if (cmdYolu) {
          return await calistir(
            process.env.ComSpec || 'cmd.exe',
            ['/d', '/s', '/c', cmdYolu, ...args],
            secenek,
          );
        }
      }
      throw hata;
    }
  };
}

function sayiCoz(deger: unknown): number {
  if (typeof deger === 'number' && Number.isFinite(deger)) return deger;
  if (Array.isArray(deger)) return deger.length;
  return 0;
}

function kayitYukle(dosyaYolu: string): KaliciSaglikKaydi {
  try {
    const ham = JSON.parse(readFileSync(dosyaYolu, 'utf8')) as Record<string, unknown>;
    if (!ham || typeof ham !== 'object') return bosKayit();
    const zaman = typeof ham.zaman === 'string' ? ham.zaman : '';
    const hamSurumler = (ham.surumler && typeof ham.surumler === 'object'
      ? ham.surumler
      : {}) as Record<string, unknown>;
    const surumler: SaglikSurumler = {
      codex: typeof hamSurumler.codex === 'string' ? hamSurumler.codex : null,
      claude: typeof hamSurumler.claude === 'string' ? hamSurumler.claude : null,
      agy: typeof hamSurumler.agy === 'string' ? hamSurumler.agy : null,
    };

    const kontroller: SaglikKontrol[] = Array.isArray(ham.kontroller)
      ? ham.kontroller.flatMap((k) => {
          if (!k || typeof k !== 'object') return [];
          const o = k as Record<string, unknown>;
          if (
            typeof o.ad !== 'string'
            || typeof o.metin !== 'string'
            || (o.durum !== 'tamam' && o.durum !== 'uyari' && o.durum !== 'hata')
          ) {
            return [];
          }
          return [{
            ad: o.ad,
            durum: o.durum,
            metin: o.metin,
            ...(typeof o.ayrinti === 'string' && o.ayrinti ? { ayrinti: o.ayrinti } : {}),
          }];
        })
      : [];

    const bilinenSurumler: Partial<Record<SaglikArac, string>> = {};
    const hamBilinen = (ham.bilinenSurumler && typeof ham.bilinenSurumler === 'object'
      ? ham.bilinenSurumler
      : {}) as Record<string, unknown>;
    for (const arac of ['codex', 'claude', 'agy'] as const) {
      const v = typeof hamBilinen[arac] === 'string' ? hamBilinen[arac] : surumler[arac];
      if (typeof v === 'string' && v) bilinenSurumler[arac] = v;
    }

    const surumDegisiklikleri: Partial<Record<SaglikArac, SurumDegisimKaydi>> = {};
    const hamDegisim = (ham.surumDegisiklikleri && typeof ham.surumDegisiklikleri === 'object'
      ? ham.surumDegisiklikleri
      : {}) as Record<string, unknown>;
    for (const arac of ['codex', 'claude', 'agy'] as const) {
      const d = hamDegisim[arac] as Record<string, unknown> | undefined;
      if (
        d
        && typeof d.eski === 'string'
        && typeof d.yeni === 'string'
        && typeof d.zaman === 'string'
      ) {
        surumDegisiklikleri[arac] = { eski: d.eski, yeni: d.yeni, zaman: d.zaman };
      }
    }

    let codexSelftest: CodexSelftestKaydi | undefined;
    const hamSelf = ham.codexSelftest as Record<string, unknown> | undefined;
    if (
      hamSelf
      && typeof hamSelf.surum === 'string'
      && (hamSelf.durum === 'tamam' || hamSelf.durum === 'hata')
      && typeof hamSelf.metin === 'string'
      && typeof hamSelf.zaman === 'string'
    ) {
      codexSelftest = {
        surum: hamSelf.surum,
        durum: hamSelf.durum,
        metin: hamSelf.metin,
        ...(typeof hamSelf.ayrinti === 'string' && hamSelf.ayrinti ? { ayrinti: hamSelf.ayrinti } : {}),
        zaman: hamSelf.zaman,
      };
    }

    return {
      zaman,
      surumler,
      kontroller,
      bilinenSurumler,
      surumDegisiklikleri,
      ...(codexSelftest ? { codexSelftest } : {}),
    };
  } catch {
    return bosKayit();
  }
}

/**
 * Panel açılışında ve 6 saatte bir CLI sürümlerini, Codex şerit korumalarını,
 * Antigravity model önbelleğini ve yapılandırılmışsa Notes vault köprüsünü denetler.
 */
export class SaglikServisi {
  private readonly saglikDosyasi: string;
  private readonly claudeHome: string;
  private readonly bash: string;
  private readonly beyinKasa: string;
  private readonly beyinPython: string;
  private readonly nodeYolu: string;
  private readonly kapiHedefleri: readonly KapiHedef[];
  private readonly aktifCocuklar = new Set<ChildProcess>();
  private readonly exec: SaglikExec;
  private readonly simdi: () => number;
  private readonly ilkGecikmeMs: number;
  private readonly periyotMs: number;
  private kayit: KaliciSaglikKaydi;
  private calisan?: Promise<SaglikSonuc>;
  private ilkZamanlayici?: ReturnType<typeof setTimeout>;
  private periyotZamanlayici?: ReturnType<typeof setInterval>;
  private basladi = false;
  private kapali = false;

  constructor(private readonly secenek: SaglikSecenek) {
    const ev = secenek.evKlasoru ?? homedir();
    this.saglikDosyasi = path.join(secenek.dataDir, SAGLIK_DOSYA_ADI);
    this.claudeHome = secenek.claudeHome ?? path.join(ev, '.claude');
    this.bash = secenek.bashYolu ?? varsayilanBashYolu();
    this.beyinKasa = secenek.beyinKasa ?? VARSAYILAN_BEYIN_KASA;
    this.beyinPython = secenek.beyinPython ?? VARSAYILAN_BEYIN_PYTHON;
    this.nodeYolu = secenek.nodeYolu ?? process.execPath;
    this.kapiHedefleri = secenek.kapiHedefleri ?? [
      { ad: 'CLAUDE.md', yol: path.join(ev, '.claude', 'CLAUDE.md') },
      { ad: 'AGENTS.md', yol: path.join(ev, '.codex', 'AGENTS.md') },
      { ad: 'GEMINI.md', yol: path.join(ev, '.gemini', 'config', 'GEMINI.md') },
    ];
    this.exec = secenek.exec ?? varsayilanExecOlustur(this.aktifCocuklar);
    this.simdi = secenek.simdi ?? (() => Date.now());
    this.ilkGecikmeMs = secenek.ilkGecikmeMs ?? ILK_GECIKME_MS;
    this.periyotMs = secenek.periyotMs ?? PERIYOT_MS;
    this.kayit = kayitYukle(this.saglikDosyasi);
  }

  /** Açılıştan 15 sn sonra ilk kontrolü, ardından 6 saatte bir periyodik kontrolü planlar. */
  baslat(): void {
    if (this.kapali || this.basladi) return;
    this.basladi = true;
    this.ilkZamanlayici = setTimeout(() => {
      this.ilkZamanlayici = undefined;
      if (this.kapali) return;
      void this.yenile();
      this.periyotZamanlayici = setInterval(() => {
        if (this.kapali) return;
        void this.yenile();
      }, this.periyotMs);
      this.periyotZamanlayici.unref();
    }, this.kayit.kontroller.some((k) => k.ad.startsWith('surum-oku:')) ? 0 : this.ilkGecikmeMs);
    this.ilkZamanlayici.unref();
  }

  kapat(): void {
    this.kapali = true;
    if (this.ilkZamanlayici !== undefined) {
      clearTimeout(this.ilkZamanlayici);
      this.ilkZamanlayici = undefined;
    }
    if (this.periyotZamanlayici !== undefined) {
      clearInterval(this.periyotZamanlayici);
      this.periyotZamanlayici = undefined;
    }
    for (const cocuk of this.aktifCocuklar) {
      try {
        cocuk.kill();
      } catch {
        // Süreç zaten kapanmış olabilir.
      }
    }
    this.aktifCocuklar.clear();
  }

  /** GET /api/saglik için son sağlık kontrolü sonucunu döndürür. */
  sonuc(): SaglikSonuc {
    return {
      zaman: this.kayit.zaman,
      surumler: { ...this.kayit.surumler },
      kontroller: this.kayit.kontroller.map((k) => ({ ...k })),
    };
  }

  /** DurumMerkezi uyarı şeridi için sürüm değişim tespit zamanlarıyla birlikte son durumu döndürür. */
  durumKaydi(): SaglikDurumKaydi | undefined {
    if (!this.kayit.zaman && this.kayit.kontroller.length === 0) return undefined;
    return {
      zaman: this.kayit.zaman,
      kontroller: this.kayit.kontroller.map((k) => {
        if (k.ad.startsWith('surum:')) {
          const arac = k.ad.slice('surum:'.length) as SaglikArac;
          const degisim = this.kayit.surumDegisiklikleri[arac];
          if (degisim) return { ...k, tespitZamani: degisim.zaman };
        }
        return { ...k };
      }),
    };
  }

  /** Tüm sağlık kontrollerini tek uçuşta çalıştırır; hiçbir hata sunucuyu düşürmez. */
  yenile(secenek: { elle?: boolean } = {}): Promise<SaglikSonuc> {
    if (this.calisan) return this.calisan;
    this.calisan = this.calistir(Boolean(secenek.elle))
      .catch((err) => {
        console.warn('[saglik] beklenmeyen kontrol hatası:', err);
        return this.sonuc();
      })
      .finally(() => {
        this.calisan = undefined;
      });
    return this.calisan;
  }

  private async calistir(elle: boolean): Promise<SaglikSonuc> {
    const anMs = this.simdi();
    const zaman = new Date(anMs).toISOString();
    const onceki = this.kayit;
    const kontroller: SaglikKontrol[] = [];

    // 1. Sürümler
    const [codexOku, claudeOku, agyOku] = await Promise.all([
      this.aracSurumuOku('codex'),
      this.aracSurumuOku('claude'),
      this.aracSurumuOku('agy'),
    ]);
    const okumalar: Record<SaglikArac, { surum: string | null; hata?: string }> = {
      codex: codexOku,
      claude: claudeOku,
      agy: agyOku,
    };
    const surumler: SaglikSurumler = {
      codex: codexOku.surum,
      claude: claudeOku.surum,
      agy: agyOku.surum,
    };

    const bilinenSurumler: Partial<Record<SaglikArac, string>> = { ...onceki.bilinenSurumler };
    const surumDegisiklikleri: Partial<Record<SaglikArac, SurumDegisimKaydi>> = {};
    const degisenler = new Set<SaglikArac>();

    for (const arac of ['codex', 'claude', 'agy'] as const) {
      const yeni = okumalar[arac].surum;
      const eski = onceki.bilinenSurumler[arac];
      const mevcutDegisim = onceki.surumDegisiklikleri[arac];

      if (yeni !== null) {
        bilinenSurumler[arac] = yeni;
        if (eski && eski !== yeni) {
          degisenler.add(arac);
          surumDegisiklikleri[arac] = { eski, yeni, zaman };
        } else if (mevcutDegisim) {
          const degisimMs = Date.parse(mevcutDegisim.zaman);
          if (Number.isFinite(degisimMs) && anMs - degisimMs < SURUM_UYARI_SURESI_MS) {
            surumDegisiklikleri[arac] = mevcutDegisim;
          }
        }
      } else {
        if (mevcutDegisim) {
          const degisimMs = Date.parse(mevcutDegisim.zaman);
          if (Number.isFinite(degisimMs) && anMs - degisimMs < SURUM_UYARI_SURESI_MS) {
            surumDegisiklikleri[arac] = mevcutDegisim;
          }
        }
        kontroller.push({
          ad: `surum-oku:${arac}`,
          durum: 'uyari',
          metin: `${ARAC_GORUNEN_AD[arac]} sürümü okunamadı.`,
          ...(okumalar[arac].hata ? { ayrinti: okumalar[arac].hata } : {}),
        });
      }

      const aktifDegisim = surumDegisiklikleri[arac];
      if (aktifDegisim) {
        kontroller.push({
          ad: `surum:${arac}`,
          durum: 'uyari',
          metin: `${ARAC_GORUNEN_AD[arac]} ${aktifDegisim.eski} → ${aktifDegisim.yeni} güncellendi.`,
        });
      }
    }

    if (this.secenek.claudeProgrami) {
      const program = this.secenek.claudeProgrami();
      kontroller.push({
        ad: 'claude-program',
        durum: program.neden === 'uyumsuz' || program.neden === 'bozuk' ? 'uyari' : 'tamam',
        metin: claudeProgramMetni(program),
      });
    }

    // Başarısız sonuçlar aynı sürümde sonsuza kadar kalmasın. Her açılışta da ağır testi başlatma.
    let codexSelftest = onceki.codexSelftest;
    const codexSurumu = surumler.codex;
    const tekrar = codexSelftest?.durum === 'hata'
      && anMs - Date.parse(codexSelftest.zaman) >= PERIYOT_MS;
    const selftestGerekli = Boolean(
      codexSurumu && (elle || tekrar || (degisenler.has('codex') && codexSelftest?.surum !== codexSurumu)),
    );
    if (selftestGerekli && codexSurumu) {
      // Uzun test sürerken bile bu turda başarıyla okunan araçların eski uyarılarını kaldır.
      const kalan = onceki.kontroller.filter((k) =>
        !k.ad.startsWith('surum-oku:') || !surumler[k.ad.slice('surum-oku:'.length) as SaglikArac]);
      if (kalan.length !== onceki.kontroller.length && !this.kapali) {
        this.kayit = { ...onceki, surumler, kontroller: kalan };
        this.secenek.onChange?.();
      }
      codexSelftest = await this.codexSelftestCalistir(codexSurumu, zaman);
    }
    if (codexSelftest && (!codexSurumu || codexSelftest.surum === codexSurumu)) {
      kontroller.push({
        ad: 'codex-selftest',
        durum: codexSelftest.durum,
        metin: codexSelftest.metin,
        ...(codexSelftest.ayrinti ? { ayrinti: codexSelftest.ayrinti } : {}),
      });
    }

    // 3. Antigravity değiştiyse Gemini model önbelleğini geçersiz kıl
    if (degisenler.has('agy')) {
      kontroller.push(await this.agyOnbellekYenile());
    }

    // 4. Notes vault köprüsü (yapılandırıldıysa)
    if (this.beyinKasa) {
      const beyinKontrolleri = await this.beyinKontrolEt();
      kontroller.push(...beyinKontrolleri);

      // 5. Kapı talimatı
      kontroller.push(await this.kapiKontrolEt());
    }

    if (this.kapali) return this.sonuc();

    const yeniKayit: KaliciSaglikKaydi = {
      zaman,
      surumler,
      kontroller,
      bilinenSurumler,
      surumDegisiklikleri,
      ...(codexSelftest ? { codexSelftest } : {}),
    };
    this.kayit = yeniKayit;
    await this.kaydet(yeniKayit);
    this.secenek.onChange?.();
    return this.sonuc();
  }

  private async aracSurumuOku(arac: SaglikArac): Promise<{ surum: string | null; hata?: string }> {
    const execSecenek: SaglikExecSecenek = {
      windowsHide: true,
      timeout: KOMUT_ZAMAN_ASIMI_MS,
      encoding: 'utf8',
      maxBuffer: AZAMI_TAMPON,
    };
    const calistir = async (komut: string) => this.exec(komut, ['--version'], execSecenek);
    try {
      const cikti = await calistir(arac).catch((hata: unknown) => {
        if (arac === 'agy' && (hata as NodeJS.ErrnoException)?.code === 'ENOENT' && this.secenek.agyYolu) {
          return calistir(this.secenek.agyYolu);
        }
        throw hata;
      });
      const metin = `${cikti.stdout}\n${cikti.stderr ?? ''}`;
      const surum = surumAyikla(metin);
      return surum ? { surum } : { surum: null, hata: 'sürüm çıktısı ayrıştırılamadı' };
    } catch (err) {
      return { surum: null, hata: hataMesaji(err) };
    }
  }

  private async codexSelftestCalistir(surum: string, zaman: string): Promise<CodexSelftestKaydi> {
    const betikYolu = path
      .join(this.claudeHome, 'skills', 'codex-fleet', 'scripts', 'selftest.sh')
      .replaceAll('\\', '/');
    try {
      await this.exec(this.bash, [betikYolu, '--offline'], {
        windowsHide: true,
        timeout: SELFTEST_ZAMAN_ASIMI_MS,
        encoding: 'utf8',
        maxBuffer: AZAMI_TAMPON,
        dusukOncelik: true,
      });
      return {
        surum,
        durum: 'tamam',
        metin: 'Codex şerit korumaları yeni sürümde geçti (çevrimdışı).',
        zaman,
      };
    } catch (err) {
      const cikti = komutCiktisiBirlestir(err);
      // Uzun test çıktısında başarısız denemeler son 15 satırdan önce kalabilir.
      const hatalar = cikti.split(/\r?\n/).filter((satir) => /^\s*FAIL\s/.test(satir));
      const ayrinti = hatalar.length
        ? hatalar.slice(0, SELFTEST_AYRINTI_SATIR).join('\n').trim()
        : sonSatirlariAl(cikti);
      return {
        surum,
        durum: 'hata',
        metin: hatalar.length
          ? `Codex ${surum} için ${hatalar.length} şerit testi başarısız. Koruma ayarlarını kontrol et.`
          : `Codex ${surum} şerit korumaları doğrulanamadı.`,
        ...(ayrinti ? { ayrinti } : {}),
        zaman,
      };
    }
  }

  private async agyOnbellekYenile(): Promise<SaglikKontrol> {
    try {
      const onbellekDosyasi = path.join(this.secenek.dataDir, GEMINI_ONBELLEK_DOSYASI);
      try {
        await unlink(onbellekDosyasi);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }

      let modelSayisi: number | undefined;
      if (this.secenek.geminiOnbellekYenile) {
        modelSayisi = await this.secenek.geminiOnbellekYenile();
      } else if (this.secenek.modelKaynagi) {
        const ic = this.secenek.modelKaynagi as unknown as {
          geminiYoklama?: unknown;
          geminiGecerlilik?: number;
        };
        ic.geminiYoklama = undefined;
        ic.geminiGecerlilik = 0;
        const katalog = await this.secenek.modelKaynagi.oku();
        const geminiGrubu = katalog.gruplar.find((g) => g.ajan === 'gemini');
        modelSayisi = geminiGrubu?.modeller.length ?? 0;
      }

      const metin = modelSayisi !== undefined
        ? `Antigravity model önbelleği yenilendi (${modelSayisi} Gemini modeli).`
        : 'Antigravity model önbelleği geçersiz kılındı.';
      return { ad: 'agy-modeller', durum: 'tamam', metin };
    } catch (err) {
      return {
        ad: 'agy-modeller',
        durum: 'uyari',
        metin: 'Antigravity model önbelleği yenilenemedi.',
        ayrinti: hataMesaji(err),
      };
    }
  }

  private async beyinKontrolEt(): Promise<SaglikKontrol[]> {
    const beyinBetik = path.join(this.beyinKasa, 'beyin.py');
    try {
      const { stdout } = await this.exec(
        this.beyinPython || 'python',
        [beyinBetik, '--vault', this.beyinKasa, 'doctor'],
        {
          windowsHide: true,
          timeout: KOMUT_ZAMAN_ASIMI_MS,
          encoding: 'utf8',
          maxBuffer: AZAMI_TAMPON,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
        },
      );
      const veri = JSON.parse(stdout) as Record<string, unknown>;
      if (!veri || typeof veri !== 'object' || Array.isArray(veri)) {
        throw new Error('doctor çıktısı geçersiz JSON nesnesi');
      }

      const uyarilar: SaglikKontrol[] = [];
      const lifecycle = (veri.lifecycle && typeof veri.lifecycle === 'object' && !Array.isArray(veri.lifecycle)
        ? veri.lifecycle
        : {}) as Record<string, unknown>;

      for (const { anahtar, ad } of BEYIN_AJANLARI) {
        const kayit = lifecycle[anahtar] as Record<string, unknown> | undefined;
        const durum = typeof kayit?.status === 'string' ? kayit.status : undefined;
        if (durum !== 'observed_metadata') {
          uyarilar.push({
            ad: `beyin:${anahtar}`,
            durum: 'uyari',
            metin: `${ad} Notes vault kancası çalışmıyor`,
            ...(durum ? { ayrinti: `status: ${durum}` } : {}),
          });
        }
      }

      const karantina = sayiCoz(veri.quarantined_hook_events);
      if (karantina > 0) {
        uyarilar.push({
          ad: 'beyin:karantina',
          durum: 'uyari',
          metin: `Notes vault: ${karantina} karantinaya alınmış kanca olayı var.`,
        });
      }

      const bekleyen = sayiCoz(veri.pending_events);
      if (bekleyen > BEYIN_BEKLEYEN_ESIK) {
        uyarilar.push({
          ad: 'beyin:bekleyen',
          durum: 'uyari',
          metin: `Notes vault: ${bekleyen} bekleyen olay birikti.`,
        });
      }

      if (uyarilar.length === 0) {
        return [{ ad: 'beyin', durum: 'tamam', metin: 'Notes vault: üç ajan bağlı.' }];
      }
      return uyarilar;
    } catch (err) {
      return [{
        ad: 'beyin',
        durum: 'uyari',
        metin: 'Notes vault sağlık kontrolü çalıştırılamadı.',
        ayrinti: hataMesaji(err),
      }];
    }
  }

  private async kapiKontrolEt(): Promise<SaglikKontrol> {
    const baslaYolu = path.join(this.beyinKasa, 'BASLA.md');
    const betikYolu = path.join(this.beyinKasa, 'araclar', 'kapi-esitle.mjs');
    let isaretler: KapiIsaretleri;
    let beklenenBlok: string;
    try {
      const [betikMetni, baslaMetni] = await Promise.all([
        readFile(betikYolu, 'utf8'),
        readFile(baslaYolu, 'utf8'),
      ]);
      const okunan = kapiIsaretleriniOku(betikMetni);
      if (!okunan) {
        return {
          ad: 'kapi',
          durum: 'uyari',
          metin: 'Kapı talimatı işaretleri okunamadı.',
        };
      }
      isaretler = okunan;
      beklenenBlok = kapiBeklenenBlok(baslaMetni, isaretler);
    } catch (err) {
      return {
        ad: 'kapi',
        durum: 'uyari',
        metin: 'Kapı talimatı okunamadı.',
        ayrinti: hataMesaji(err),
      };
    }

    const kayanlariBul = async (): Promise<string[]> => {
      const kayanlar: string[] = [];
      for (const hedef of this.kapiHedefleri) {
        try {
          const icerik = await readFile(hedef.yol, 'utf8');
          if (!kapiBlokEsitMi(icerik, isaretler, beklenenBlok)) {
            kayanlar.push(hedef.ad);
          }
        } catch {
          kayanlar.push(hedef.ad);
        }
      }
      return kayanlar;
    };

    const ilkKayanlar = await kayanlariBul();
    if (ilkKayanlar.length === 0) {
      return { ad: 'kapi', durum: 'tamam', metin: 'Kapı talimatı üç araçta eşit.' };
    }

    let betikHatasi: string | undefined;
    try {
      await this.exec(this.nodeYolu, [betikYolu], {
        windowsHide: true,
        timeout: KOMUT_ZAMAN_ASIMI_MS,
        encoding: 'utf8',
        maxBuffer: AZAMI_TAMPON,
      });
    } catch (err) {
      betikHatasi = hataMesaji(err);
    }

    const kalanKayanlar = await kayanlariBul();
    if (kalanKayanlar.length === 0) {
      return {
        ad: 'kapi',
        durum: 'uyari',
        metin: `Kapı talimatı ${ilkKayanlar.join(', ')} içinde kaymıştı, eşitlendi.`,
      };
    }
    return {
      ad: 'kapi',
      durum: 'hata',
      metin: `Kapı talimatı ${kalanKayanlar.join(', ')} içinde eşitlenemedi.`,
      ...(betikHatasi ? { ayrinti: betikHatasi } : {}),
    };
  }

  private async kaydet(kayit: KaliciSaglikKaydi): Promise<void> {
    try {
      await mkdir(path.dirname(this.saglikDosyasi), { recursive: true });
      await writeFile(this.saglikDosyasi, JSON.stringify(kayit, null, 2), 'utf8');
    } catch (err) {
      console.warn('[saglik] data/saglik.json yazılamadı:', err);
    }
  }
}
