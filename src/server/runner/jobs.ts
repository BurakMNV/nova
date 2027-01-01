import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  query,
  type PermissionMode,
  type PermissionResult,
  type Query,
  type SDKMessage,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type {
  BekleyenKarar,
  BekleyenSoru,
  ClaudeEfor,
  ClaudeMod,
  Etkinlik,
  GorselEk,
  IsBaglam,
  ModelAjani,
  Soru,
  SunucuMesaji,
  YetenekSecenek,
} from '../../shared/model.ts';
import {
  aracGirdisi,
  aracIpucu,
  aracOzeti,
  DURUM_ETKINLIK_SINIRI,
  etkinlikDisaAktar,
  etkinlikGuncelleVeyaEkle,
  etkinliktenPlanOku,
  etkinliktenSonYanitOku,
  planBilgisiOlustur,
  tamMetin,
  tekSatir,
} from '../kaynaklar/etkinlik.ts';
import {
  beyinDersYaz,
  beyinDurumRef,
  beyinMakbuz,
  beyinProjeAdi,
  bugunTarihi,
  dersAlaniCoz,
  rapordanDersleriCikar,
  type BeyinHarness,
  type BeyinSecenek,
} from '../beyin.ts';
import { CLAUDE_ID, ModelKaynagi, modelCoz, modelleriDuzListele, yerelGruplar, VARSAYILAN_MODEL, type ModelSecimi } from '../modeller.ts';
import { ESKI_GEMINI_AJANI } from '../../shared/model.ts';
import { oturumAkisOku, oturumAkisOkuIdIle } from '../kaynaklar/oturumlar.ts';
import { claudeModHesapla } from '../kaynaklar/limitler.ts';
import { isKlasorundeOkumaMi, serbestOkumaMi } from '../klasor.ts';
import { GENEL_KLASOR } from '../proje.ts';
import { claudeOrtami } from './env.ts';
import { akisDurumuOlustur, sdkMesajCevir, type AkisDurumu, type SonYanitKaydi } from './olay.ts';
import { AsyncQueue } from './queue.ts';
import { devirHazirla } from './devir.ts';
import { IletimDeposu, iletimAnlik, type IletimAltIs } from '../iletim.ts';
import type { IletimDurumu, Uyari } from '../../shared/model.ts';
// @ts-expect-error Aynı saf temizleyici tarayıcı modülünden de kullanılır.
import { hassasVeriTemizle } from '../../../public/alice.js';
import { readClaudeUsage, type UsageReading } from './usage.ts';
import {
  limitMetniniCoz,
  sifirlanmaSaati,
  yedekCalistir,
  YedekIptal,
  type YedekIs,
  DIS_ICERIK_KURALI,
  type ClaudeLimiti,
  type YedekAjan,
  type YedekSecenek,
  type YedekSonuc,
} from './yedek.ts';
import {
  istekCoz,
  liderUzmanBlogu,
  SALT_OKUMA_YASAK_ARACLAR,
  saltOkumaAracIzinliMi,
  type IstekCozum,
} from '../uzmanlar.ts';

const BASKAN_NOTU =
  'Bu oturum Nova panelinden açıldı; operatör seni panelden izliyor ve cevaplarını Nova sesli asistan ona okuyor. Ağır işi GPT ve Gemini şeritlerine paralel dağıt, sen denetle ve test et. Operatörün yazdığı dilde yaz; her cevabın ilk 1–3 cümlesi operatöre sesle okunabilecek kısa bir özet olsun (ne yapıldı, ne kaldı, karar gerekiyorsa tek soru), ayrıntı ondan sonra gelsin.';

export { VARSAYILAN_MODEL };
export const VARSAYILAN_MOD: ClaudeMod = 'plan';

export function modeliOpusaCevir(model?: string): string {
  const temiz = model?.trim();
  return temiz && CLAUDE_ID.test(temiz)
    ? temiz : yerelGruplar()[0]?.varsayilan ?? VARSAYILAN_MODEL;
}

const SALT_OKUMA_RET = 'Bu uzman veya yetenek salt okunurdur; dosya değiştirme ve komut çalıştırma kapalıdır. Araç aramayı bırak, bulgunu cevabında yaz.';

async function saltOkumaKancasi(girdi: { hook_event_name: string; tool_name?: string }) {
  if (girdi.hook_event_name !== 'PreToolUse' || girdi.tool_name === 'AskUserQuestion' || saltOkumaAracIzinliMi(girdi.tool_name ?? '')) return {};
  return { hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision: 'deny' as const, permissionDecisionReason: SALT_OKUMA_RET } };
}

/** SDK `query()` çağrısına geçilen çekirdek seçenekler; `effort` asla gönderilmez. */
export function sdkTemelSecenekleri(
  info: Pick<JobRecord, 'cwd' | 'model' | 'mod'>,
  resume?: string,
  saltOkuma = false,
) {
  return {
    cwd: info.cwd,
    resume,
    includePartialMessages: true as const,
    model: modeliOpusaCevir(info.model),
    settingSources: ['user', 'project', 'local'] as ('user' | 'project' | 'local')[],
    // Salt okuma turu Plan modu değildir: uzman plan değil rapor yazar. Sınırı araç listesi ve kanca koyar;
    // kanca, kullanıcının ayarında önceden izin verilmiş araçlar (MCP dahil) için de çalışır.
    permissionMode: (saltOkuma ? 'default' : info.mod) as PermissionMode,
    ...(saltOkuma
      ? {
        disallowedTools: [...SALT_OKUMA_YASAK_ARACLAR],
        hooks: { PreToolUse: [{ hooks: [saltOkumaKancasi] }] },
      }
      : { allowDangerouslySkipPermissions: true as const }),
    // Claude'un Edit/Write ile değiştirdiği dosyalar her operatör mesajında yedeklenir; "Son turu geri al" bunu kullanır.
    enableFileCheckpointing: true as const,
  };
}

export type JobState = 'starting' | 'running' | 'idle' | 'closed' | 'error' | 'yarida';
export type AkisMesaji = Extract<SunucuMesaji, { tip: 'akis' | 'akis-parca' }>;

export interface JobRecord {
  id: string;
  cwd: string;
  title: string;
  kaynak?: 'panel' | 'alice';
  createdAt: string;
  updatedAt?: string;
  endedAt?: string;
  state: JobState;
  ajan: ModelAjani;
  model: string;
  dogrudan?: ModelSecimi & { ajan: 'gpt' | 'gemini' };
  acikModel?: true;
  efor?: ClaudeEfor;
  mod: PermissionMode;
  sessionId?: string;
  sira?: number;
  /** Bu süreçte geri dönülebilecek operatör mesajı sayısı (dosya kontrol noktası). */
  kontrolNoktasi?: number;
  baglam?: IsBaglam;
  maliyet?: number;
  lastError?: string;
  limitte?: true;
  sifirlanma?: string;
  yedek?: { ajan: YedekAjan; raporYolu?: string; denetimBekliyor?: boolean };
  /** Durum özetinde taşınan kısa etkinlik listesi (son 20 olay). */
  etkinlik: Etkinlik[];
  /** Başarıyla tamamlanmış son üst düzey başkan yanıtı. */
  sonYanit?: SonYanitKaydi;
  soru?: BekleyenSoru;
  /** Plan veya araç izni beklerken iş durumu 'bekliyor' gösterilir. */
  bekleyenPlan?: boolean;
  bekleyenIzinSayisi?: number;
  /** Notes vault'a bu işten yazılmış ders anahtarları (`YYYY-MM-DD|başlık`). */
  beyinDersler?: string[];
  /** Notes vault makbuzları için artan tur numarası. */
  beyinTur?: number;
  /** Yarıda kalan (kota/kapanış) salt okunur turun model değişiminde sınırını korur. */
  yaridaSaltOkuma?: true;
  /** Limit yüzünden hiç işlenmemiş operatör talimatı; sıradaki tura eklenir. */
  gonderilmeyen?: string;
}

export interface KomutBaslatSecenek {
  cwd: string;
  prompt: string;
  /** Operatörün yazdığı metin; `prompt` iç talimat taşıyorsa ekranda bu gösterilir. */
  gorunen?: string;
  kaynak?: JobRecord['kaynak'];
  model?: string;
  ajan?: ModelAjani;
  efor?: ClaudeEfor;
  mod?: ClaudeMod;
  gorseller?: GorselEk[];
  devam?: string;
  onayId?: string;
}

type YedekOlayi = Pick<Etkinlik, 'tur' | 'metin' | 'model' | 'efor' | 'ajan' | 'devir' | 'turSonucu'>;

/** Cevabın altına yazılacak gerçek model bilgisi; bilinmeyen alan boş kalır. */
function cevapKunyesi({ ajan, model, efor }: Pick<YedekSonuc, 'ajan' | 'model' | 'efor'>): Pick<Etkinlik, 'model' | 'efor' | 'ajan'> {
  return { ajan: ajan === 'GPT' ? 'gpt' : 'gemini', ...(model ? { model } : {}), ...(efor ? { efor } : {}) };
}

export function isOturumuSurdurulebilir(is: Pick<JobRecord, 'sessionId' | 'yedek' | 'dogrudan' | 'acikModel'> & { state?: JobState }): boolean {
  return Boolean(is.sessionId || is.yedek || is.dogrudan || is.acikModel || is.state === 'yarida');
}

export interface JobAyar {
  model?: string;
  ajan?: ModelAjani;
  efor?: ClaudeEfor;
  mod?: ClaudeMod;
}

interface KuyrukOgesi {
  plan?: boolean;
  metin: string;
  gorunen?: string;
  gorseller?: GorselEk[];
  onayId?: string;
  secim?: ModelSecimi;
  olayId?: string;
  t?: string;
}

type KayitliOge = Omit<KuyrukOgesi, 'gorseller'> & { gorselVardi?: boolean };

function klasorAnahtari(klasor: string): string {
  let yol = path.resolve(klasor);
  try { yol = realpathSync.native(yol); } catch { /* Klasör taşınmış olabilir. */ }
  return process.platform === 'win32' ? yol.toLowerCase() : yol;
}

interface LiveJob {
  planOnaylandi?: boolean;
  info: JobRecord;
  input: AsyncQueue<SDKUserMessage>;
  query: Query;
  denetimRaporu?: string;
  saltOkuma?: boolean;
  bitti?: Promise<void>;
}

interface BekleyenPlanKarari {
  olayId: string;
  ozet: string;
  t: string;
  ozetMetin: string;
  tamMetin: string;
  resolve: (karar: { onay: boolean; not?: string }) => void;
  reject: (err: Error) => void;
}

export interface PlanKararDogrulama {
  olayId?: string;
  ozet?: string;
}

/** Geri alma yapılamadığında operatöre gösterilecek sebep. */
export class GeriAlmaHatasi extends Error {}

export class SoruDegistiHatasi extends Error {
  readonly durumKodu = 409;

  constructor() {
    super('Soru değişti, yeni soruyu yanıtla.');
    this.name = 'SoruDegistiHatasi';
  }
}

export class PlanDegistiHatasi extends Error {
  readonly durumKodu = 409;

  constructor(mesaj = 'plan değişti') {
    super(mesaj);
    this.name = 'PlanDegistiHatasi';
  }
}

/** Bekleyen plan olayının `olayId` ve `ozet` değerlerini gelen doğrulama alanlarıyla karşılaştırır. */
export function planKarariDogrula(
  bekleyen: Pick<BekleyenPlanKarari, 'olayId' | 'ozet'>,
  dogrulama?: PlanKararDogrulama,
): void {
  if (!dogrulama) return;
  if (dogrulama.olayId !== undefined && dogrulama.olayId !== bekleyen.olayId) {
    throw new PlanDegistiHatasi();
  }
  if (dogrulama.ozet !== undefined && dogrulama.ozet !== bekleyen.ozet) {
    throw new PlanDegistiHatasi();
  }
}

interface BekleyenIzinKarari {
  jobId: string;
  olayId: string;
  t: string;
  arac: string;
  baslik: string;
  ozet: string;
  tamMetin: string;
  resolve: (karar: 'izin' | 'red') => void;
  reject: (err: Error) => void;
}

export type TelefonBekleyen =
  | { tur: 'soru'; isId: string; id: string; sorular: Soru[] }
  | { tur: 'izin'; isId: string; id: string; arac: string; tam: string }
  | { tur: 'plan'; isId: string; id: string; tam: string };

/** İzin kartının kesilmemiş tam metni: Bash dışı tüm girdi JSON, Bash'te komut ve varsa ek alanlar. */
function izinTamMetin(ad: string, girdi: Record<string, unknown>): string {
  const temel = aracGirdisi(ad, girdi, Infinity);
  if (ad === 'Bash' && typeof girdi.command === 'string' && girdi.command.trim()) {
    const ekler: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(girdi)) {
      if (k !== 'command' && v !== undefined) ekler[k] = v;
    }
    if (Object.keys(ekler).length > 0) {
      const komut = temel ?? girdi.command.replace(/\r\n/g, '\n').trim();
      try {
        return `${komut}\n\n${JSON.stringify(ekler, null, 2)}`;
      } catch {
        return komut;
      }
    }
  }
  if (temel !== undefined) return temel;
  try {
    return JSON.stringify(girdi, null, 2) || ad;
  } catch {
    return ad;
  }
}

export interface JobManagerSecenek {
  claudeHome?: string;
  onAkis?: (mesaj: AkisMesaji) => void;
  yedek?: YedekSecenek;
  beyin?: BeyinSecenek | false;
  modelKaynagi?: ModelKaynagi;
  claudeKullanimiOku?: typeof readClaudeUsage;
  /** Her tur bitince: değişken başkan, hangi ajanın hangi işte başarılı olduğunu buradan öğrenir. */
  onTurSonu?: (bilgi: { ajan: ModelAjani; gorev: string; basarili: boolean }) => void;
  iletimHedefleri?: (is: JobRecord, an: number) => IletimAltIs[];
}

const KAPANIS_METNI = "Panel kapandığı için yarıda kaldı. 'Devam et' derseniz kaldığı yerden sürdürürüm.";

const GECERLI_EFORLAR = new Set<string>(['low', 'medium', 'high', 'xhigh', 'max']);
const GECERLI_MODLAR = new Set<string>(['bypassPermissions', 'acceptEdits', 'plan', 'default', 'dontAsk', 'auto']);

/**
 * Panelden başlatılan Claude başkan oturumları. Her iş bir Agent SDK query'sidir:
 * akan metin (`includePartialMessages`), araç/fark/todo/düşünce/plan/izin olayları,
 * görsel ekler, canlı model/efor/mod değişimi ve mesaj kuyruğunu yönetir.
 */
export class JobManager {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly akislar = new Map<string, AkisDurumu>();
  private readonly kuyruklar = new Map<string, KuyrukOgesi[]>();
  private readonly live = new Map<string, LiveJob>();
  private readonly kontrolNoktalari = new Map<string, string[]>();
  private readonly geriAliniyor = new Set<string>();
  private readonly geriAlinanlar = new Map<string, string>();
  private readonly answers = new Map<string, (answers: Record<string, string>) => void>();
  private readonly planKararlari = new Map<string, BekleyenPlanKarari>();
  private readonly izinKararlari = new Map<string, BekleyenIzinKarari>();
  /** Aynı `onayId` ile iş başlatma veya mesaj iletimini tekilleştirmek için. */
  private readonly iletilenOnaylar = new Map<string, string>();
  /** Operatörün kapattığı işler: girdi kapanınca SDK son (kesilmiş) sonucu hata diye fırlatabilir; bu hata sayılmaz. */
  private readonly closing = new Set<string>();
  /** Operatörün "Durdur" dediği işler: kesilen tur SDK'dan hata sonucu olarak döner; iş bozulmaz, mesaj bekler. */
  private readonly stopping = new Set<string>();
  private readonly yedekCalisanlar = new Map<string, { iptal: YedekIptal; bitti: Promise<void> }>();
  private kapaniyor = false;
  private readonly bekleyenModelAyarlari = new Map<string, ModelSecimi>();
  private readonly kuyrukZamanlayicilari = new Map<string, NodeJS.Timeout>();
  private readonly turLimitleri = new Map<string, ClaudeLimiti>();
  private readonly sonOperatorMesajlari = new Map<string, string>();
  /** Turun operatör talimatının tamamı; geçmişteki satır 8000 karakterde kesilir. */
  private readonly turTalimatlari = new Map<string, string>();
  /** Panel kapanırken yarıda bırakılan GPT/Gemini turları. */
  private readonly yaridaBirakilan = new Set<string>();
  private yedekKorunsun = false;
  /** Süren ya da limitte yarıda kalan turun görselleri; başka ajana geçişte onlar da gider. */
  private readonly turGorselleri = new Map<string, GorselEk[]>();
  private readonly aktifTurSaltOkuma = new Map<string, boolean>();
  private claudeKullanimi?: UsageReading;
  private claudeReddi?: { limit: ClaudeLimiti; bitis: number; baslangic: number };
  private readonly file: string;
  /** Son sağlam iş listesi; `jobs.json` okunamazsa buradan dönülür. */
  private readonly yedekDosya: string;
  private sonYedek = { imza: '', zaman: 0 };
  private kurtarma?: Uyari;
  private readonly logDir: string;
  private readonly dataDir: string;
  private readonly claudeHome?: string;
  private readonly onAkis?: (mesaj: AkisMesaji) => void;
  private readonly yedekSecenek: YedekSecenek;
  private readonly beyinSecenek?: BeyinSecenek | false;
  private readonly claudeKullanimiOku?: typeof readClaudeUsage;
  private readonly modelKaynagi: ModelKaynagi;
  private readonly onTurSonu?: JobManagerSecenek['onTurSonu'];
  private readonly iletim?: IletimDeposu;
  private readonly iletimHedefleri?: JobManagerSecenek['iletimHedefleri'];

  constructor(
    dataDir: string,
    private readonly onChange: () => void,
    private readonly onUsage: (reading: UsageReading) => void,
    secenek: JobManagerSecenek = {},
  ) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'jobs.json');
    this.yedekDosya = path.join(dataDir, 'jobs.yedek.json');
    this.logDir = path.join(dataDir, 'jobs');
    this.claudeHome = secenek.claudeHome;
    this.onAkis = secenek.onAkis;
    this.onTurSonu = secenek.onTurSonu;
    this.beyinSecenek = secenek.beyin !== undefined ? secenek.beyin : secenek.yedek?.beyin;
    this.yedekSecenek = {
      claudeHome: secenek.claudeHome,
      ...secenek.yedek,
      ...(this.beyinSecenek !== undefined ? { beyin: this.beyinSecenek } : {}),
    };
    this.modelKaynagi = secenek.modelKaynagi ?? new ModelKaynagi(dataDir);
    this.claudeKullanimiOku = secenek.claudeKullanimiOku ?? (secenek.claudeHome ? readClaudeUsage : undefined);
    mkdirSync(this.logDir, { recursive: true });
    this.iletimHedefleri = secenek.iletimHedefleri;
    if (this.iletimHedefleri) this.iletim = new IletimDeposu(dataDir);
    this.yukle();
  }

  list(): JobRecord[] {
    return [...this.jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(jobId: string): JobRecord | undefined {
    return this.jobs.get(jobId);
  }

  /** İşin bellekteki ve diskteki TAM etkinlik geçmişini döndürür (`plan.tamMetin` hariç). */
  getAkis(jobId: string): Etkinlik[] | undefined {
    if (!this.jobs.has(jobId)) return undefined;
    const akis = this.akislar.get(jobId);
    const gecmis = akis?.etkinlik.map((olay) => this.iletimEkle(jobId, etkinlikDisaAktar(olay))) ?? [];
    const bekleyen = (this.kuyruklar.get(jobId) ?? [])
      .filter((girdi) => girdi.olayId && girdi.t)
      .map((girdi) => this.iletimEkle(jobId, { ...this.operatorOlayi(girdi, girdi.t!), operatorIslenmedi: true }));
    return [...gecmis, ...bekleyen];
  }

  /** İşin planını (isteğe bağlı `olayId` ve bölümle) kesilmemiş tam metinden okur. */
  planOku(jobId: string, bolum?: string, olayId?: string): { baslik: string; metin: string } | undefined {
    if (!this.jobs.has(jobId)) return undefined;
    const akis = this.akislar.get(jobId);
    if (!akis) return undefined;
    return etkinliktenPlanOku(akis.etkinlik, bolum, olayId);
  }

  /** İşin başarıyla tamamlanmış son üst düzey başkan yanıtını döndürür. */
  sonYanitOku(jobId: string): { metin: string; olayId: string } | undefined {
    const info = this.jobs.get(jobId);
    if (!info) return undefined;
    const akis = this.akislar.get(jobId);
    const kayit = akis?.sonTamamlananYanit ?? info.sonYanit;
    return kayit ? { ...kayit } : undefined;
  }

  /** Şu an karar bekleyen başkan soru/izin/plan kayıtlarını geçmişi kopyalamadan döndürür. */
  bekleyenKararlar(): BekleyenKarar[] {
    const sonuc: BekleyenKarar[] = [];
    const gorulen = new Set<string>();

    for (const job of this.jobs.values()) {
      if (job.state === 'closed' || job.state === 'error') continue;
      if (job.soru && !gorulen.has(job.soru.id)) {
        gorulen.add(job.soru.id);
        const soruMetinleri = job.soru.sorular
          .map((s) => (s.question || s.header || '').trim())
          .filter(Boolean);
        const ilk = soruMetinleri[0] ?? 'Soru';
        sonuc.push({
          id: job.soru.id,
          isId: job.id,
          tur: 'soru',
          baslik: tekSatir(ilk, 80),
          proje: job.cwd,
          ajan: 'claude',
          ilkT: job.soru.t,
          ozet: tekSatir(soruMetinleri.join(' · ') || ilk, 200),
        });
      }
    }

    for (const izin of this.izinKararlari.values()) {
      const job = this.jobs.get(izin.jobId);
      if (!job || job.state === 'closed' || job.state === 'error') continue;
      if (gorulen.has(izin.olayId)) continue;
      gorulen.add(izin.olayId);
      sonuc.push({
        id: izin.olayId,
        isId: job.id,
        tur: 'izin',
        baslik: izin.baslik,
        proje: job.cwd,
        ajan: 'claude',
        ilkT: izin.t,
        ozet: izin.ozet,
      });
    }

    for (const [jobId, plan] of this.planKararlari) {
      const job = this.jobs.get(jobId);
      if (!job || job.state === 'closed' || job.state === 'error') continue;
      if (gorulen.has(plan.olayId)) continue;
      gorulen.add(plan.olayId);
      sonuc.push({
        id: plan.olayId,
        isId: job.id,
        tur: 'plan',
        baslik: 'Plan onayı',
        proje: job.cwd,
        ajan: job.yedek ? (job.yedek.ajan === 'GPT' ? 'gpt' : 'gemini') : job.ajan,
        ilkT: plan.t,
        ozet: plan.ozetMetin,
      });
    }

    return sonuc;
  }

  /** Telefon için bekleyen soru, izin ve plan kararlarını kesilmemiş tam metinleriyle döndürür. */
  telefonBekleyenler(jobId?: string): TelefonBekleyen[] {
    const sonuc: TelefonBekleyen[] = [];
    const hedefler = jobId !== undefined
      ? (this.jobs.has(jobId) ? [this.jobs.get(jobId)!] : [])
      : [...this.jobs.values()];

    for (const job of hedefler) {
      if (job.state === 'closed' || job.state === 'error') continue;
      if (job.soru) {
        sonuc.push({ tur: 'soru', isId: job.id, id: job.soru.id, sorular: job.soru.sorular });
      }
    }

    for (const izin of this.izinKararlari.values()) {
      if (jobId !== undefined && izin.jobId !== jobId) continue;
      const job = this.jobs.get(izin.jobId);
      if (!job || job.state === 'closed' || job.state === 'error') continue;
      sonuc.push({ tur: 'izin', isId: job.id, id: izin.olayId, arac: izin.arac, tam: izin.tamMetin });
    }

    for (const [id, plan] of this.planKararlari) {
      if (jobId !== undefined && id !== jobId) continue;
      const job = this.jobs.get(id);
      if (!job || job.state === 'closed' || job.state === 'error') continue;
      const planTam = this.planOku(id, undefined, plan.olayId)?.metin ?? plan.tamMetin;
      sonuc.push({ tur: 'plan', isId: job.id, id: plan.olayId, tam: planTam });
    }

    return sonuc;
  }

  isLive(jobId: string): boolean {
    const live = this.live.get(jobId);
    const info = this.jobs.get(jobId);
    // Önleyici devirde henüz Claude sessionId'si yoktur; panel yine mesaj alabilir.
    return Boolean((live && !live.input.isClosed) || this.yedekCalisanlar.has(jobId) ||
      ((info?.yedek || info?.dogrudan) && info.state !== 'closed'));
  }

  /** Şu an panelin yönettiği (kapalı/hatalı olmayan) işlerin oturum kimlikleri. */
  sessionIds(): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const j of this.jobs.values()) {
      if (j.sessionId && j.state !== 'closed' && j.state !== 'error') {
        ids.add(j.sessionId);
      }
    }
    return ids;
  }

  start(opts: KomutBaslatSecenek): JobRecord {
    if (this.kapaniyor) throw new Error('Sunucu kapanıyor.');
    if (opts.onayId) {
      const mevcutJobId = this.iletilenOnaylar.get(opts.onayId);
      if (mevcutJobId) {
        const mevcut = this.jobs.get(mevcutJobId);
        if (mevcut) return mevcut;
      }
    }

    if (!existsSync(opts.cwd)) throw new Error(`klasör yok: ${opts.cwd}`);
    const now = new Date().toISOString();
    const resolvedCwd = path.resolve(opts.cwd);
    const trimmed = opts.prompt.trim();
    const gorseller = opts.gorseller && opts.gorseller.length > 0 ? opts.gorseller : undefined;

    const ajan = opts.ajan ?? 'claude';
    const model = ajan === 'claude' ? modeliOpusaCevir(opts.model) : opts.model!;
    const dogrudan = ajan === 'claude' ? undefined : { ajan, model };
    let baslangicEtkinlik: Etkinlik[] = [];
    let baslik = tekSatir((opts.gorunen ?? trimmed).trim() || 'Görsel görevi', 160);
    if (opts.devam && this.claudeHome) {
      const onceki = oturumAkisOku(this.claudeHome, resolvedCwd, opts.devam)
        ?? oturumAkisOkuIdIle(this.claudeHome, opts.devam);
      if (onceki) {
        baslangicEtkinlik = [...onceki.etkinlik];
        if (onceki.baslik) baslik = onceki.baslik;
      }
    }

    const baslangicSonYanit = baslangicEtkinlik.length > 0
      ? etkinliktenSonYanitOku(baslangicEtkinlik)
      : undefined;

    const id = randomUUID();
    const mod: ClaudeMod = opts.mod ?? (dogrudan ? 'acceptEdits' : VARSAYILAN_MOD);
    const akis = akisDurumuOlustur(baslangicEtkinlik, model, baslangicSonYanit);
    const opOlay = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
      id: randomUUID(),
      t: now,
      tur: 'operator',
      metin: trimmed || '(görsel)',
      ...(opts.gorunen !== undefined ? { gorunen: opts.gorunen.trim() || '(görsel)' } : {}),
      ...(gorseller ? { gorsel: gorseller.length } : {}),
    });

    const info: JobRecord = {
      id,
      cwd: resolvedCwd,
      title: baslik,
      kaynak: opts.kaynak ?? 'panel',
      createdAt: now,
      updatedAt: now,
      state: 'starting',
      ajan,
      model,
      ...(dogrudan ? { dogrudan } : {}),
      ...(opts.ajan ? { acikModel: true } : {}),
      mod,
      ...(opts.devam ? { sessionId: opts.devam } : {}),
      ...(baslangicSonYanit ? { sonYanit: baslangicSonYanit } : {}),
      etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
    };

    this.akislar.set(id, akis);
    this.jobs.set(id, info);
    this.sonOperatorMesajlari.set(id, opts.prompt);
    this.turTalimatlari.set(id, trimmed);
    this.turGorselleriniSakla(id, gorseller);
    this.etkinlikKaydet(id);
    if (opOlay) this.akisYayinla({ tip: 'akis', isId: id, etkinlik: opOlay });

    const hamIstek = trimmed || 'Gönderilen görseli incele.';
    const cozum = this.mesajiCoz(info, hamIstek, !opts.devam && Boolean(trimmed));
    this.aktifTurSaltOkuma.set(id, cozum.saltOkuma);

    if (opts.onayId) {
      this.onayIletildiKaydet(opts.onayId, id);
    }
    if (dogrudan) {
      this.dogrudanTurunuAc(info, dogrudan, cozum.gonderilecek, gorseller, baslangicSonYanit?.metin, cozum.saltOkuma, opts.gorunen?.trim() || hamIstek);
    } else {
      const limit = this.onleyiciLimit();
      if (limit) this.limiteUlasti(info, limit, false);
      else this.launch(info, userMessage(cozum.gonderilecek, gorseller), opts.devam, undefined, cozum.saltOkuma);
    }
    return info;
  }

  /**
   * Çalışan işe takip mesajı gönderir.
   * İş aktif bir tur içindeyse mesajı sıraya koyar, tur bitince sırayla gönderir;
   * süreç kapalıysa oturumu `resume` ederek yeniden açar.
   * Aynı `onayId` ile daha önce kuyruğa alınmış ya da iletilmiş mesaj ikinci kez eklenmez.
   */
  send(jobId: string, text: string, gorseller?: GorselEk[], onayId?: string, secim?: ModelSecimi, mesajId?: string, gorunen?: string): void {
    if (this.kapaniyor) throw new Error('Sunucu kapanıyor.');
    if (this.geriAliniyor.has(jobId)) throw new GeriAlmaHatasi('Geri alma sürüyor.');
    const info = this.mustGet(jobId);
    const trimmed = text.trim();
    const ekler = gorseller && gorseller.length > 0 ? gorseller : undefined;
    if (!trimmed && !ekler) throw new Error('mesaj boş');

    if (onayId && (this.iletilenOnaylar.has(onayId) || this.kuyruklar.get(jobId)?.some((k) => k.onayId === onayId))) {
      return;
    }
    const kayitli = mesajId ? this.iletim?.oku(jobId, mesajId) : undefined;
    if (mesajId && ((kayitli && kayitli.hedefler[0]?.durum !== 'bilinmiyor') || this.kuyruklar.get(jobId)?.some((k) => k.olayId === mesajId)
      || this.akisGetir(info).etkinlik.some((o) => o.id === mesajId))) return;
    if (info.bekleyenPlan) throw new Error('Önce planı yanıtla.');

    const now = new Date().toISOString();
    const live = this.live.get(jobId);
    const yedek = this.yedekCalisanlar.get(jobId);
    if (yedek?.iptal.signal.aborted) throw new Error('iş kapanıyor');

    const modelDegisiyor = secim && (secim.model !== info.model || secim.ajan !== info.ajan);
    const limitKuyrugu = !modelDegisiyor && info.limitte && (info.state === 'idle' || info.state === 'yarida');
    if (!yedek && !limitKuyrugu && (!live || live.input.isClosed) && !secim && !isOturumuSurdurulebilir(info)) {
      throw new Error('bu işin oturumu henüz oluşmadı');
    }
    const girdi: KuyrukOgesi = { metin: text, ...(gorunen !== undefined ? { gorunen } : {}), gorseller: ekler, onayId, secim };
    if (this.iletim && this.iletimHedefleri) {
      girdi.olayId = mesajId ?? randomUUID();
      girdi.t = now;
      let altIsler: IletimAltIs[] = [];
      try { altIsler = this.iletimHedefleri(info, Date.parse(now)); }
      catch { console.warn('[iletim] Alt işler okunamadı.'); }
      this.iletim.yaz(iletimAnlik(info.id, info.ajan, girdi.olayId, now, altIsler), 'bilinmiyor');
    }
    if (yedek) {
      this.mesajiKuyrugaAl(info, girdi, now);
      return;
    }

    if (limitKuyrugu) {
      this.mesajiKuyrugaAl(info, girdi, now);
      this.limitKuyrugunuDegerlendir(info);
      return;
    }

    if (live && !live.input.isClosed) {
      if (info.soru && trimmed) {
        this.soruyuYanitla(info, info.soru, girdi, trimmed, now, Boolean(modelDegisiyor));
        return;
      }
      if (info.state === 'starting' || info.state === 'running') {
        this.mesajiKuyrugaAl(info, girdi, now);
        return;
      }

      const cozum = this.mesajiCoz(info, trimmed || 'Gönderilen görseli incele.');
      if (live.planOnaylandi || modelDegisiyor || info.dogrudan || Boolean(live.saltOkuma) !== cozum.saltOkuma) {
        this.secimliTuruAc(info, girdi, now);
        return;
      }
      if (secim) info.acikModel = true;
      this.aktifTurSaltOkuma.set(info.id, cozum.saltOkuma);
      if (!cozum.saltOkuma) this.yazarUyarisi(info);
      this.akisGetir(info).turSonMetni = undefined;
      const denetim = this.denetimliGirdi(info, cozum.gonderilecek, ekler);
      live.denetimRaporu = denetim.rapor;
      live.input.push(this.kontrolNoktasiEkle(info, denetim.mesaj));
      this.turGorselleriniSakla(info.id, ekler);
      this.iletimGuncelle(info, girdi, 'yeniTurdaYerAldi');
      this.operatorMesajiEkle(info, girdi, now);
      if (onayId) this.onayIletildiKaydet(onayId, jobId);
      this.patch(info, { state: 'running', updatedAt: now, endedAt: undefined, yaridaSaltOkuma: cozum.saltOkuma || undefined });
      return;
    }

    const kuyruk = this.kuyruklar.get(jobId);
    const kotadanGecis = modelDegisiyor && (info.limitte || info.state === 'yarida');
    if (kotadanGecis) this.kuyrukSeciminiBirak(info);
    if (kuyruk?.length && !kotadanGecis) {
      this.mesajiKuyrugaAl(info, girdi, now);
      this.secimliTuruAc(info, kuyruk.shift()!, now);
    } else {
      this.secimliTuruAc(info, girdi, now);
    }
  }

  /** Soru açıkken yazılan metin o sorunun serbest cevabıdır; tur aynı yerden sürer. */
  private soruyuYanitla(info: JobRecord, soru: BekleyenSoru, girdi: KuyrukOgesi, metin: string, now: string, modelDegisiyor: boolean): void {
    const { gorseller, ...yanit } = girdi;
    this.iletimGuncelle(info, girdi, 'gonderildi');
    this.operatorMesajiEkle(info, yanit, now, true);
    if (girdi.onayId) this.onayIletildiKaydet(girdi.onayId, info.id);
    if (modelDegisiyor && girdi.secim) this.bekleyenModelAyarlari.set(info.id, girdi.secim);
    this.answer(soru.id, Object.fromEntries(soru.sorular.map((s) => [s.question, metin])));
    // SDK'nın soru cevabı yalnız metin taşır; görsel ayrı mesaj olarak sıraya girer.
    if (gorseller) this.mesajiKuyrugaAl(info, { metin: 'Bu görsel önceki sorunun yanıtına ait.', gorseller, olayId: randomUUID(), t: now }, now);
  }

  private turGorselleriniSakla(id: string, gorseller?: GorselEk[]): void {
    if (gorseller?.length) this.turGorselleri.set(id, gorseller);
    else this.turGorselleri.delete(id);
  }

  private sonOperatorOlayi(info: JobRecord): Etkinlik | undefined {
    return this.akisGetir(info).etkinlik.findLast((olay) => olay.tur === 'operator' && !olay.soruYaniti);
  }

  /** Limitte işlenmeden kalan bütün talimatlar; aynı metin ikinci kez eklenmez. */
  private bekleyenTalimat(info: JobRecord): string | undefined {
    const son = this.turTalimatlari.get(info.id) || this.sonOperatorOlayi(info)?.metin;
    const once = info.gonderilmeyen;
    if (!once || !son) return once ?? son;
    return once === son || once.endsWith(`\n\n${son}`) ? once : `${once}\n\n${son}`;
  }

  /** Operatör kotadan başka modele geçti: sıradakiler de dolu modele geri dönmesin. */
  private kuyrukSeciminiBirak(info: JobRecord): void {
    for (const oge of this.kuyruklar.get(info.id) ?? []) if (oge.secim?.ajan === info.ajan) oge.secim = undefined;
  }

  private yetenekClaudeHome(): string | undefined {
    return this.claudeHome ?? this.yedekSecenek.claudeHome;
  }

  private mesajiCoz(info: Pick<JobRecord, 'cwd' | 'ajan'>, metin: string, yeniOturum = false): IstekCozum {
    return istekCoz({
      metin,
      ajan: info.ajan,
      claudeHome: this.yetenekClaudeHome(),
      proje: info.cwd,
      yeniOturum,
    });
  }

  private secimliTuruAc(info: JobRecord, girdi: KuyrukOgesi, now: string): void {
    if (this.kapaniyor) return;
    const oncekiAjan = info.ajan;
    const yaridaydi = info.state === 'yarida';
    const yaridaSaltOkuma = yaridaydi && Boolean(info.yaridaSaltOkuma);
    const oncekiOperatorOlayi = this.sonOperatorOlayi(info);
    const oncekiOperator = yaridaydi ? oncekiOperatorOlayi?.metin : undefined;
    const yarim = yaridaydi || info.gonderilmeyen ? this.yarimTurNotu(info) : '';
    const oncekiGorseller = this.turGorselleri.get(info.id);
    const oncekiRapor = this.sonYanitOku(info.id)?.metin;
    if (girdi.secim) this.modelSeciminiUygula(info, girdi.secim);
    if (girdi.plan) info.mod = 'plan';
    this.claudeSureciniAyir(info.id);
    info.sira = this.kuyruklar.get(info.id)?.length || undefined;
    this.akisGetir(info).turSonMetni = undefined;
    const limit = info.dogrudan || !info.acikModel ? undefined : this.onleyiciLimit();
    this.iletimGuncelle(info, girdi, limit ? 'bilinmiyor' : 'yeniTurdaYerAldi');
    this.operatorMesajiEkle(info, girdi, now);
    if (girdi.onayId) this.onayIletildiKaydet(girdi.onayId, info.id);
    const hamIstek = girdi.metin.trim() || 'Gönderilen görseli incele.';
    const cozum = this.mesajiCoz(info, hamIstek);
    const devirCozum = !cozum.secilen && yaridaSaltOkuma && oncekiOperator
      ? this.mesajiCoz(info, oncekiOperator)
      : undefined;
    const saltOkuma = cozum.saltOkuma || (yaridaSaltOkuma && !cozum.secilen);
    this.aktifTurSaltOkuma.set(info.id, saltOkuma);
    info.yaridaSaltOkuma = undefined;
    const anaMetin = devirCozum?.secilen && info.ajan !== oncekiAjan && devirCozum.gonderilecek !== oncekiOperator?.trim()
      ? `${devirCozum.gonderilecek}\n\nDevam isteği:\n${hamIstek}`
      : cozum.gonderilecek;
    // Claude'un kendi oturumu yarım talimatı zaten biliyorsa tekrarlanmaz.
    const tekrarla = yarim && (info.dogrudan || info.ajan !== oncekiAjan || info.gonderilmeyen || !info.sessionId);
    const talimat = tekrarla ? `${anaMetin}\n\n${yarim}` : anaMetin;
    const gorseller = tekrarla && oncekiGorseller ? [...oncekiGorseller, ...(girdi.gorseller ?? [])] : girdi.gorseller;
    if (tekrarla && oncekiOperatorOlayi?.gorsel && !oncekiGorseller) {
      this.yedekOlaylariEkle(info, { tur: 'metin', metin: 'Önceki görsel taşınamadı. Gerekirse yeniden ekle.' });
    }
    this.turGorselleriniSakla(info.id, gorseller);
    if (info.dogrudan) {
      this.dogrudanTurunuAc(info, info.dogrudan, talimat, gorseller, yarim ? undefined : oncekiRapor, saltOkuma, girdi.gorunen?.trim() || hamIstek);
    } else {
      const metin = oncekiAjan !== 'claude' && oncekiRapor && !yarim
        ? `${talimat}\n\nÖnceki tur\n${oncekiRapor.slice(-4000)}`
        : talimat;
      const denetim = this.denetimliGirdi(info, metin, gorseller);
      if (limit) this.limiteUlasti(info, limit, false);
      else this.launch(info, denetim.mesaj, info.sessionId, denetim.rapor, saltOkuma);
    }
  }

  private claudeSureciniAyir(id: string): void {
    const live = this.live.get(id);
    if (!live) return;
    this.live.delete(id);
    this.closing.delete(id);
    this.turLimitleri.delete(id);
    this.stopping.delete(id);
    this.bekleyenleriIptalEt(live.info);
    if (live.info.soru) this.answers.delete(live.info.soru.id);
    this.patch(live.info, { soru: undefined, bekleyenPlan: undefined, bekleyenIzinSayisi: undefined });
    live.input.close();
    live.query.close();
  }

  private mesajiKuyrugaAl(info: JobRecord, girdi: KuyrukOgesi, now: string): void {
    const kuyruk = this.kuyruklar.get(info.id) ?? [];
    const onceki = { sira: info.sira, updatedAt: info.updatedAt };
    if (info.mod === 'plan') girdi.plan = true;
    kuyruk.push(girdi);
    this.kuyruklar.set(info.id, kuyruk);
    try {
      this.patch(info, { sira: kuyruk.length, updatedAt: now });
    } catch (hata) {
      kuyruk.pop();
      if (!kuyruk.length) this.kuyruklar.delete(info.id);
      Object.assign(info, onceki);
      throw hata;
    }
    this.iletimGuncelle(info, girdi, 'kuyrukta');
    if (girdi.olayId) this.yayinlaBekleyenOperator(info, girdi, now);
  }

  kuyrukBekliyor(): boolean {
    return [...this.kuyruklar.values()].some((kuyruk) => kuyruk.length > 0);
  }

  private yarimTurNotu(info: JobRecord): string {
    const akis = this.akisGetir(info).etkinlik;
    const sira = akis.findLastIndex((olay) => olay.tur === 'operator' && !olay.soruYaniti);
    const ilerleme = akis.slice(sira + 1).findLast((olay) => olay.tur === 'metin' &&
      !/^(Panel kapandığı için yarıda kaldı|(?:GPT|Gemini) ile çalışıyor|(?:Claude|GPT|Gemini) kotada|Model değişti:|Önceki görsel taşınamadı|Uyarı: Aynı klasörde)/.test(olay.metin));
    return [
      'Yarım kalan turun son operatör talimatı:', this.bekleyenTalimat(info) ?? info.title,
      'Son ilerleme (bilgi amaçlı):', ilerleme?.metin ?? info.sonYanit?.metin ?? 'Henüz ilerleme kaydedilmedi.',
    ].join('\n');
  }

  private yazarUyarisi(info: JobRecord, mod = info.mod): void {
    if (mod === 'plan') return;
    const klasor = klasorAnahtari(info.cwd);
    if (klasor === klasorAnahtari(GENEL_KLASOR)) return;
    const diger = [...this.jobs.values()].find((is) => is.id !== info.id && (is.mod !== 'plan' || this.live.get(is.id)?.planOnaylandi) &&
      (is.state === 'running' || is.state === 'starting') && klasorAnahtari(is.cwd) === klasor);
    if (diger) this.yedekOlaylariEkle(info, {
      tur: 'metin', metin: `Uyarı: Aynı klasörde “${diger.title}” işi de çalışıyor. Dosya değişiklikleri çakışabilir.`,
    });
  }

  /** Çalışan ya da bekleyen işin model veya izin modunu günceller (yalnız Opus; efor yok sayılır). */
  async setAyar(jobId: string, ayar: JobAyar): Promise<void> {
    const info = this.mustGet(jobId);
    if (ayar.mod && ayar.mod !== info.mod && this.yedekCalisanlar.has(jobId)) {
      throw new Error('Yetkiyi değiştirmek için önce çalışan turu durdur.');
    }
    const live = this.live.get(jobId);
    const degisim: Partial<JobRecord> = { updatedAt: new Date().toISOString() };

    if (ayar.model !== undefined) {
      const secim = ayar.ajan ? { ajan: ayar.ajan, model: ayar.model }
        : modelCoz(ayar.model, (await this.modelKaynagi.oku()).gruplar);
      if ('hata' in secim) throw new Error(secim.hata);
      if (secim.ajan === 'claude' && info.ajan === 'claude' && live && !live.input.isClosed) {
        this.bekleyenModelAyarlari.delete(jobId);
        await live.query.setModel(secim.model);
        this.modelSeciminiUygula(info, secim);
      } else if ((live || this.yedekCalisanlar.has(jobId)) && info.state === 'running') {
        this.bekleyenModelAyarlari.set(jobId, secim);
      } else {
        if (secim.ajan !== 'claude') this.claudeSureciniAyir(jobId);
        if (secim.ajan !== info.ajan && (info.limitte || info.state === 'yarida')) this.kuyrukSeciminiBirak(info);
        this.modelSeciminiUygula(info, secim);
      }
    }

    if (ayar.mod !== undefined) {
      degisim.mod = ayar.mod;
      if (live && !live.input.isClosed && !live.saltOkuma) {
        const res = await live.query.setPermissionMode(ayar.mod);
        if (res?.mode) degisim.mod = res.mode;
      }
      // Operatörün açık seçimi sıradaki mesajlar için de geçerlidir.
      for (const oge of this.kuyruklar.get(jobId) ?? []) oge.plan = degisim.mod === 'plan';
    }

    // Güç (efor) seçimi kaldırıldı; gelen efor alanı yok sayılır, SDK varsayılanı korunur.

    this.patch(info, degisim);
  }

  /** ExitPlanMode onayını ya da düzeltme notunu iletir; `olayId`/`ozet` verilmişse doğrular (uyuşmazsa 409). */
  planKarari(jobId: string, onay: boolean, not?: string, dogrulama?: PlanKararDogrulama): void {
    this.mustGet(jobId);
    const bekleyen = this.planKararlari.get(jobId);
    if (!bekleyen) {
      if (dogrulama?.olayId !== undefined) {
        throw new PlanDegistiHatasi();
      }
      throw new Error('bekleyen plan onayı yok');
    }
    // Onay yalnız ekranda gösterilen planadır; hangisi olduğu söylenmeyen onay kabul edilmez.
    if (onay && dogrulama?.olayId === undefined) throw new PlanDegistiHatasi();
    planKarariDogrula(bekleyen, dogrulama);
    bekleyen.resolve({ onay, not });
  }

  /** `acceptEdits` modunda canUseTool'a düşen araç izin isteğini cevaplar. */
  izinKarari(jobId: string, olayId: string, karar: 'izin' | 'red'): void {
    this.mustGet(jobId);
    const bekleyen = this.izinKararlari.get(olayId)
      ?? this.izinKararlari.get(`izin:${olayId}`);
    if (!bekleyen || bekleyen.jobId !== jobId) {
      throw new Error('bekleyen izin isteği yok');
    }
    bekleyen.resolve(karar);
  }

  /** Turu durdurur; sırada bekleyip gitmeyen metinleri operatöre geri verir. */
  async interrupt(jobId: string): Promise<string[]> {
    const info = this.mustGet(jobId);
    const sirada = this.kuyruklar.get(jobId) ?? [];
    const geriDonen = sirada.map((oge) => (oge.gorunen ?? oge.metin).trim()).filter(Boolean);
    this.kuyrukTemizle(info);
    if (sirada.some((oge) => oge.gorseller?.length)) {
      this.yedekOlaylariEkle(info, { tur: 'metin', metin: 'Sıradaki görsel gönderilmedi. Gerekirse yeniden ekle.' });
    }
    const yedek = this.yedekCalisanlar.get(jobId);
    if (yedek) {
      await yedek.iptal.durdur();
      await yedek.bitti;
      return geriDonen;
    }
    const live = this.live.get(jobId);
    // Tur bittikten sonra gelen Durdur, işaret bırakıp sonraki turu etkilemesin.
    if (!live || (info.state !== 'running' && info.state !== 'starting')) return geriDonen;
    this.stopping.add(jobId);
    await live.query.interrupt();
    return geriDonen;
  }

  /** İşi kapatır. `yaridaBirak`: panel kapanıyor; süren tur "yarıda kaldı" diye saklanır. */
  async close(jobId: string, yaridaBirak = false): Promise<void> {
    const info = this.mustGet(jobId);
    const yarida = yaridaBirak && (info.state === 'running' || info.state === 'starting');
    const saltOkuma = this.aktifTurSaltOkuma.get(jobId);
    if (!yarida) this.kuyrukTemizle(info);
    this.bekleyenModelAyarlari.delete(jobId);
    this.aktifTurSaltOkuma.delete(jobId);
    this.bekleyenleriIptalEt(info);
    const live = this.live.get(jobId);
    if (live) this.closing.add(jobId);
    live?.input.close();
    live?.query.close?.();
    const yedek = this.yedekCalisanlar.get(jobId);
    if (yedek && yarida) this.yaridaBirakilan.add(jobId);
    if (yedek) await yedek.iptal.durdur();
    if (yarida) {
      await Promise.all([live?.bitti, yedek?.bitti]);
      this.yaridaBirakilan.delete(jobId);
      this.yaridaKaldi(info, saltOkuma);
      return;
    }
    this.turGorselleri.delete(jobId);
    this.turTalimatlari.delete(jobId);
    const now = new Date().toISOString();
    this.patch(info, {
      state: 'closed',
      updatedAt: now,
      endedAt: now,
      soru: undefined,
      bekleyenPlan: undefined,
      bekleyenIzinSayisi: undefined,
      sira: undefined,
    });
    await yedek?.bitti;
  }

  private yaridaKaldi(info: JobRecord, saltOkuma?: boolean): void {
    this.yedekOlaylariEkle(info, { tur: 'metin', metin: KAPANIS_METNI });
    this.patch(info, {
      state: 'yarida', endedAt: undefined, soru: undefined, bekleyenPlan: undefined, bekleyenIzinSayisi: undefined,
      yaridaSaltOkuma: saltOkuma || undefined, updatedAt: new Date().toISOString(),
    });
  }

  /** Bekleyen soruyu cevaplar; `idOrQuestionId` iş id'si ya da soru id'si olabilir. `soruId` verilmişse bekleyenle aynı olmalı. */
  answer(idOrQuestionId: string, answers: Record<string, string>, soruId?: string): void {
    if (soruId !== undefined && this.jobs.get(idOrQuestionId)?.soru?.id !== soruId) throw new SoruDegistiHatasi();
    const direct = this.answers.get(idOrQuestionId);
    if (direct) {
      direct(answers);
      return;
    }
    const info = this.jobs.get(idOrQuestionId);
    if (info?.soru) {
      const resolve = this.answers.get(info.soru.id);
      if (resolve) {
        resolve(answers);
        return;
      }
    }
    throw new Error('soru bulunamadı ya da zaten cevaplandı');
  }

  async desteklenenModeller(): Promise<YetenekSecenek[]> {
    return modelleriDuzListele(await this.modelKaynagi.oku());
  }

  /** Claude plan limitlerini canlı işten veya limit kaynağının boş yoklamasından oku. */
  async claudeUsage(): Promise<UsageReading | undefined> {
    for (const live of this.live.values()) {
      try {
        const u = await live.query.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
        const r = u.rate_limits_available ? u.rate_limits : null;
        if (!r) continue;
        const okuma = {
          readAt: new Date().toISOString(),
          fiveHourPct: r.five_hour?.utilization ?? undefined,
          fiveHourResetsAt: r.five_hour?.resets_at ?? undefined,
          weekPct: r.seven_day?.utilization ?? undefined,
          weekResetsAt: r.seven_day?.resets_at ?? undefined,
        };
        this.claudeKullanimiKaydet(okuma);
        return okuma;
      } catch {
        // sıradaki işi dene
      }
    }
    // Limitler kaynağının zaten yaptığı boş yoklamayı burada okuyup yeni işler için de sakla.
    const okuma = await this.claudeKullanimiOku?.(path.join(this.dataDir, 'usage-probe'));
    if (okuma) this.claudeKullanimiKaydet(okuma);
    return okuma;
  }

  private claudeKullanimiKaydet(okuma: UsageReading): void {
    if (this.claudeKullanimi && okuma.readAt < this.claudeKullanimi.readAt) return;
    if (okuma.fiveHourPct === undefined && okuma.weekPct === undefined) return;
    const onceki = this.claudeKullanimi;
    this.claudeKullanimi = {
      readAt: okuma.readAt,
      fiveHourPct: okuma.fiveHourPct ?? onceki?.fiveHourPct,
      fiveHourResetsAt: okuma.fiveHourPct === undefined ? onceki?.fiveHourResetsAt : okuma.fiveHourResetsAt,
      weekPct: okuma.weekPct ?? onceki?.weekPct,
      weekResetsAt: okuma.weekPct === undefined ? onceki?.weekResetsAt : okuma.weekResetsAt,
    };
    for (const id of this.kuyruklar.keys()) {
      const is = this.jobs.get(id);
      if (is?.limitte) this.limitKuyrugunuDegerlendir(is);
    }
  }

  private limitKuyrugunuDegerlendir(info: JobRecord): void {
    if (this.kapaniyor) return;
    this.kuyrukZamanlayicisiniSil(info.id);
    const kuyruk = this.kuyruklar.get(info.id);
    if (!kuyruk?.length || !info.limitte || (info.state !== 'idle' && info.state !== 'yarida') ||
        this.yedekCalisanlar.has(info.id) || this.live.has(info.id)) return;

    const secimliIndex = kuyruk.findIndex(({ secim }) => secim && secim.ajan !== 'claude');
    if (secimliIndex >= 0) {
      this.secimliTuruAc(info, kuyruk.splice(secimliIndex, 1)[0]!, new Date().toISOString());
      return;
    }

    const simdi = Date.now();
    const sifir = Date.parse(info.sifirlanma ?? '');
    const ret = this.claudeReddi;
    const retSifir = Date.parse(ret?.limit.sifirlanma ?? '');
    const okuma = this.claudeKullanimi;
    const besSifir = Date.parse(okuma?.fiveHourResetsAt ?? '');
    const haftaSifir = Date.parse(okuma?.weekResetsAt ?? '');
    const { mod } = claudeModHesapla({
      bes: besSifir <= simdi ? 0 : okuma?.fiveHourPct ?? 0,
      hafta: haftaSifir <= simdi ? 0 : okuma?.weekPct ?? 0,
      haftaSifir: okuma?.weekResetsAt,
      simdi,
    });

    const kesinSifir = Math.max(sifir > simdi ? sifir : 0, retSifir > simdi ? retSifir : 0);
    const kisitli = mod === 'SIKI' || mod === 'DUR';
    const yeniOlcumBekleniyor = !Number.isFinite(sifir) && (!okuma ||
      (ret && !Number.isFinite(retSifir) && Date.parse(okuma.readAt) < ret.baslangic));
    if (kesinSifir || kisitli || yeniOlcumBekleniyor) {
      const sonrakiSifir = kesinSifir || Math.min(...[besSifir, haftaSifir].filter((an) => an > simdi));
      if (Number.isFinite(sonrakiSifir)) {
        const zamanlayici = setTimeout(() => this.limitKuyrugunuDegerlendir(info), Math.min(sonrakiSifir - simdi, 2_147_483_647));
        zamanlayici.unref();
        this.kuyrukZamanlayicilari.set(info.id, zamanlayici);
      }
      return;
    }
    this.secimliTuruAc(info, kuyruk.shift()!, new Date(simdi).toISOString());
  }

  private onleyiciLimit(): ClaudeLimiti | undefined {
    const simdi = Date.now();
    if (this.claudeReddi && this.claudeReddi.bitis > simdi) return this.claudeReddi.limit;
    const okuma = this.claudeKullanimi;
    if (okuma?.fiveHourPct === undefined || okuma.fiveHourPct < 98) return undefined;
    const sifir = Date.parse(okuma.fiveHourResetsAt ?? '');
    if (Number.isFinite(sifir)) return sifir > simdi ? { sifirlanma: new Date(sifir).toISOString() } : undefined;
    // Sıfırlanma tarihi olmayan eski bir ölçüm yeni işleri süresiz bloke etmesin.
    return simdi - Date.parse(okuma.readAt) < 5 * 60_000 ? {} : undefined;
  }

  private limiteUlasti(info: JobRecord, limit: ClaudeLimiti, reddedildi = true): void {
    if (this.kapaniyor) return;
    const akis = this.akisGetir(info);
    akis.turSonMetni = undefined;
    akis.akanBloklar.clear();
    akis.bekleyenMetinIdleri.length = 0;
    const simdi = Date.now();
    const bitis = limit.sifirlanma ? Date.parse(limit.sifirlanma) : simdi + 5 * 60_000;
    if (reddedildi && bitis > simdi) this.claudeReddi = { limit, bitis, baslangic: simdi };
    const hamMesaj = this.sonOperatorMesajlari.get(info.id)
      ?? akis.etkinlik.findLast((olay) => olay.tur === 'operator')?.metin
      ?? '';
    const oncekiSaltOkuma = Boolean(this.aktifTurSaltOkuma.get(info.id));
    if (!reddedildi) info.gonderilmeyen = this.bekleyenTalimat(info);
    if (info.acikModel) {
      this.aktifTurSaltOkuma.delete(info.id);
      const saat = sifirlanmaSaati(limit.sifirlanma);
      this.yedekOlaylariEkle(info, {
        tur: 'metin', metin: `Claude kotada${saat ? ` (sıfırlanma ${saat})` : ''}. Sürdürmek için model düğmesinden GPT ya da Gemini seç; seçmezsen yazdıkların limit açılınca Claude'a gider.`,
      });
      this.patch(info, {
        state: 'yarida',
        limitte: true,
        sifirlanma: limit.sifirlanma,
        ...(oncekiSaltOkuma ? { yaridaSaltOkuma: true as const } : {}),
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    const yeniDevir = !info.yedek;
    this.patch(info, {
      limitte: true,
      sifirlanma: limit.sifirlanma,
      state: yeniDevir ? 'running' : 'idle',
      updatedAt: new Date().toISOString(),
      endedAt: undefined,
      lastError: undefined,
      ...(yeniDevir ? { yedek: { ajan: 'GPT' } } : {}),
    });
    if (!yeniDevir) {
      this.aktifTurSaltOkuma.delete(info.id);
      this.yedekOlaylariEkle(info, { tur: 'metin', metin: 'Claude yeniden limitte. Önceki yedek devir bu iş için kayıtlı.' });
      return;
    }

    this.sonOperatorMesajlari.delete(info.id);
    const cozum = this.mesajiCoz({ cwd: info.cwd, ajan: 'gpt' }, hamMesaj);
    const saltOkuma = oncekiSaltOkuma || cozum.saltOkuma;
    this.aktifTurSaltOkuma.set(info.id, saltOkuma);
    const iptal = new YedekIptal();
    const bekleyen = (this.kuyruklar.get(info.id) ?? []).filter((girdi) => girdi.olayId)
      .map((girdi) => this.operatorOlayi(girdi, new Date(simdi).toISOString()));
    const devir = devirHazirla(akis.etkinlik, hamMesaj, bekleyen, (metin) => hassasVeriTemizle(metin) as string);
    const bitti = this.seritCalistir(info, {
      id: info.id,
      cwd: info.cwd,
      mesaj: cozum.gonderilecek || hamMesaj,
      baslik: hamMesaj,
      devirNotu: devir.not,
      gorseller: this.turGorselleri.get(info.id),
      ...(saltOkuma ? { saltOkuma: true } : {}),
      uzmanBlogu: liderUzmanBlogu(),
    }, iptal, (ajan) => {
      this.patch(info, { yedek: { ajan } });
      const saat = sifirlanmaSaati(info.sifirlanma);
      this.yedekOlaylariEkle(info, {
        tur: 'metin',
        metin: `Claude limitte${saat ? ` (sıfırlanma ${saat})` : ''}; iş ${ajan === 'GPT' ? "GPT'ye" : "Gemini'ye"} devredildi.`,
        devir: devir.bolumler,
      });
    }).then(
      (sonuc) => { if (!iptal.signal.aborted) this.yedekBitti(info, sonuc); },
      (hata) => {
        if (!iptal.signal.aborted) this.yedekBitti(info, { ajan: info.yedek?.ajan ?? 'GPT', cikis: null, hata: (hata as Error).message });
        else if (hata !== iptal.signal.reason) throw hata;
      },
    ).finally(() => {
      this.seritKapandi(info, iptal);
    });
    this.yedekCalisanlar.set(info.id, { iptal, bitti });
    void bitti.catch((hata) => console.error('Yedek şerit hatası:', hata));
  }

  private seritKapandi(info: JobRecord, iptal: YedekIptal): void {
    this.yedekCalisanlar.delete(info.id);
    // Panel kapanırken kesilen tur operatörün durdurması değildir; "yarıda kaldı" kaydını close() yazar.
    if (this.kapaniyor || info.state === 'closed' || this.yaridaBirakilan.has(info.id)) return;
    this.bekleyenModelAyariniUygula(info);
    if (iptal.signal.aborted) {
      this.aktifTurSaltOkuma.delete(info.id);
      this.turGorselleri.delete(info.id);
      this.yedekOlaylariEkle(info, { tur: 'metin', metin: 'Durduruldu.' });
      this.patch(info, { state: 'idle', gonderilmeyen: undefined, yaridaSaltOkuma: undefined, updatedAt: new Date().toISOString() });
      return;
    }
    if (info.limitte) return this.limitKuyrugunuDegerlendir(info);
    if (info.state === 'yarida') return this.kotaKuyrugunuBeklet(info);
    this.turGorselleri.delete(info.id);
    const siradaki = this.kuyruklar.get(info.id)?.shift();
    if (siradaki) this.secimliTuruAc(info, siradaki, new Date().toISOString());
  }

  /** GPT/Gemini kotası dolu: sıradakiler dolu kotada yakılmaz; başka model seçilince ya da kota açılınca sürer. */
  private kotaKuyrugunuBeklet(info: JobRecord): void {
    this.kuyrukZamanlayicisiniSil(info.id);
    const kuyruk = this.kuyruklar.get(info.id);
    if (this.kapaniyor || !kuyruk?.length || info.state !== 'yarida' || this.yedekCalisanlar.has(info.id) || this.live.has(info.id)) return;
    const baska = kuyruk.findIndex(({ secim }) => secim && secim.ajan !== info.ajan);
    if (baska >= 0) {
      this.secimliTuruAc(info, kuyruk.splice(baska, 1)[0]!, new Date().toISOString());
      return;
    }
    const kalan = Date.parse(info.sifirlanma ?? '') - Date.now();
    if (Number.isNaN(kalan)) return;
    if (kalan <= 0) {
      this.secimliTuruAc(info, kuyruk.shift()!, new Date().toISOString());
      return;
    }
    const zamanlayici = setTimeout(() => this.kotaKuyrugunuBeklet(info), Math.min(kalan, 2_147_483_647));
    zamanlayici.unref();
    this.kuyrukZamanlayicilari.set(info.id, zamanlayici);
  }

  private async seritCalistir(info: JobRecord, is: YedekIs, iptal: YedekIptal, devret: (ajan: YedekAjan) => void): Promise<YedekSonuc> {
    const talimat = is.mesaj;
    while (true) {
      iptal.signal.throwIfAborted();
      if (this.kapaniyor) throw new Error('Sunucu kapanıyor.');
      const mod = is.saltOkuma ? 'plan' : info.mod;
      if (!is.saltOkuma && mod === 'plan') {
        this.yedekOlaylariEkle(info, { tur: 'metin', metin: 'Plan modu açık. Dosyaları değiştirmeden önce planı onayına sunacağım.' });
      } else if (mod !== 'plan') {
        this.yazarUyarisi(info);
      }
      const sonuc = await yedekCalistir(this.dataDir, { ...is, mod }, devret, this.yedekSecenek, iptal);
      if (is.saltOkuma || mod !== 'plan' || sonuc.cikis !== 0 || !sonuc.rapor) return sonuc;
      iptal.signal.throwIfAborted();
      const karar = await this.planSor(info, randomUUID(), { plan: sonuc.rapor }, iptal.signal).catch((hata) => {
        iptal.signal.throwIfAborted();
        throw hata;
      });
      iptal.signal.throwIfAborted();
      const not = karar.behavior === 'allow' ? 'Operatör planı onayladı. Uygula.' : karar.message;
      const plan = karar.behavior === 'allow' ? karar.updatedInput?.plan ?? sonuc.rapor : sonuc.rapor;
      is = { ...is, mesaj: `${talimat}\n\nPlan:\n${plan}\n\n${not}` };
      if (karar.behavior === 'allow') {
        // Onay yalnız bu çağrı için geçerli. İşin kalıcı kipini değiştirme.
        this.yazarUyarisi(info, 'acceptEdits');
        return yedekCalistir(this.dataDir, { ...is, mod: 'acceptEdits' }, devret, this.yedekSecenek, iptal);
      }
    }
  }

  private yedekBitti(info: JobRecord, sonuc: YedekSonuc): void {
    const yaridaSaltOkuma = this.aktifTurSaltOkuma.get(info.id) ? true : undefined;
    this.aktifTurSaltOkuma.delete(info.id);
    if (sonuc.ajan === 'GPT' && sonuc.cikis === 9) {
      this.dogrudanKotaBildir('GPT', info, sonuc.sifirlanma);
      this.patch(info, {
        state: 'yarida',
        gonderilmeyen: this.bekleyenTalimat(info),
        ...(yaridaSaltOkuma ? { yaridaSaltOkuma: true as const } : {}),
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    const yedek = {
      ajan: sonuc.ajan,
      raporYolu: sonuc.raporYolu,
      denetimBekliyor: Boolean(sonuc.raporYolu),
    };
    const olaylar: YedekOlayi[] = [];
    if (sonuc.hata) olaylar.push({ tur: 'hata', metin: sonuc.hata });
    if (sonuc.bekliyor && !sonuc.hata) {
      const saat = sifirlanmaSaati(info.sifirlanma);
      olaylar.push({
        tur: 'metin',
        metin: `GPT ve Gemini da dolu; Claude ${saat ? `${saat}'te açılınca` : 'açılınca'} devam.`,
      });
    } else {
      olaylar.push({
        tur: 'metin',
        metin: sonuc.rapor ? tamMetin(sonuc.rapor) : `${sonuc.ajan} yedek şeridinden rapor alınamadı.`,
        ...(sonuc.rapor ? cevapKunyesi(sonuc) : {}),
      });
      olaylar.push({
        tur: 'sonuc',
        turSonucu: sonuc.cikis === 0 && sonuc.rapor ? 'tamam' : 'hata',
        metin: sonuc.cikis === 0 && sonuc.rapor
          ? `${sonuc.ajan} yedek şeridi bitti.`
          : `${sonuc.ajan} yedek şeridi tamamlanamadı${sonuc.cikis === null ? '' : ` (çıkış ${sonuc.cikis})`}.`,
      });
    }
    const eklenen = this.yedekOlaylariEkle(info, ...olaylar);
    const raporOlayi = sonuc.cikis === 0 && sonuc.rapor ? eklenen.find((olay) => olay.tur === 'metin') : undefined;
    const sonYanit = raporOlayi ? { metin: raporOlayi.metin, olayId: raporOlayi.id } : undefined;
    if (sonYanit) this.akisGetir(info).sonTamamlananYanit = sonYanit;
    if (!sonuc.bekliyor) this.turSonucuBildir(info, sonuc.ajan === 'GPT' ? 'gpt' : 'gemini', sonuc.cikis === 0 && Boolean(sonuc.rapor));
    this.patch(info, {
      yedek,
      yaridaSaltOkuma: undefined,
      ...(info.state !== 'closed' ? { state: 'idle' } : {}),
      ...(sonYanit ? { sonYanit, gonderilmeyen: undefined } : {}),
      updatedAt: new Date().toISOString(),
    });
    if (sonuc.rapor) {
      void this.beyinTurunuKaydet(info, {
        ad: sonuc.ajan === 'GPT' ? 'GPT' : 'Gemini',
        model: info.model,
        harness: sonuc.ajan === 'GPT' ? 'codex' : 'antigravity',
        durum: sonuc.cikis === 0 ? 'tamam' : 'hata',
        rapor: sonuc.rapor,
        ozetMetin: sonuc.rapor,
        makbuzYaz: false,
      });
    }
  }

  private modelSeciminiUygula(info: JobRecord, secim: ModelSecimi): void {
    if (secim.model === info.model && secim.ajan === info.ajan) {
      if (!info.acikModel) this.patch(info, { acikModel: true });
      return;
    }
    const dogrudan = secim.ajan === 'claude' ? undefined : { ajan: secim.ajan, model: secim.model } as const;
    this.akisGetir(info).model = secim.model;
    this.kuyrukZamanlayicisiniSil(info.id);
    this.patch(info, { ...secim, dogrudan, acikModel: true, yedek: undefined, limitte: undefined, sifirlanma: undefined });
    this.yedekOlaylariEkle(info, { tur: 'metin', metin: `Model değişti: ${this.modelKaynagi.ad(secim)}.` });
  }

  private bekleyenModelAyariniUygula(info: JobRecord): void {
    const ayar = this.bekleyenModelAyarlari.get(info.id);
    if (!ayar) return;
    this.bekleyenModelAyarlari.delete(info.id);
    if (ayar.ajan !== 'claude') this.claudeSureciniAyir(info.id);
    this.modelSeciminiUygula(info, ayar);
  }

  private dogrudanTurunuAc(
    info: JobRecord, dogrudan: NonNullable<JobRecord['dogrudan']>, mesaj: string,
    gorseller?: GorselEk[], oncekiRapor?: string, saltOkuma = false, baslik?: string,
  ): void {
    const ad = dogrudan.ajan === 'gpt' ? 'GPT' : 'Gemini';
    this.sonOperatorMesajlari.delete(info.id);
    this.aktifTurSaltOkuma.set(info.id, saltOkuma);
    const baslangic = Date.now();
    this.patch(info, {
      state: 'running',
      limitte: undefined,
      lastError: undefined,
      sifirlanma: undefined,
      endedAt: undefined,
      yaridaSaltOkuma: saltOkuma ? true : undefined,
    });
    this.yedekOlaylariEkle(info, { tur: 'metin', metin: `${ad} ile çalışıyor (${dogrudan.model}).` });
    const iptal = new YedekIptal();
    const uzmanBlogu = mesaj.includes('Ekip: sen lidersin') ? liderUzmanBlogu() : undefined;
    const bitti = this.seritCalistir(
      info,
      {
        id: info.id,
        cwd: info.cwd,
        mesaj,
        ...(baslik ? { baslik } : {}),
        dogrudan,
        oncekiRapor,
        gorseller,
        ...(saltOkuma ? { saltOkuma: true } : {}),
        ...(uzmanBlogu ? { uzmanBlogu } : {}),
      },
      iptal, () => {},
    ).then(
      (sonuc) => { if (!iptal.signal.aborted) this.dogrudanBitti(info, sonuc, ad, baslangic, dogrudan.model); },
      (hata) => {
        if (!iptal.signal.aborted) this.dogrudanBitti(info, { ajan: ad === 'GPT' ? 'GPT' : 'Gemini', cikis: null, hata: (hata as Error).message }, ad, baslangic, dogrudan.model);
        else if (hata !== iptal.signal.reason) throw hata;
      },
    ).finally(() => {
      this.seritKapandi(info, iptal);
    });
    this.yedekCalisanlar.set(info.id, { iptal, bitti });
    void bitti.catch((hata) => console.error('Doğrudan şerit hatası:', hata));
  }

  private dogrudanBitti(
    info: JobRecord,
    sonuc: YedekSonuc,
    ad: 'GPT' | 'Gemini',
    baslangic: number,
    model: string,
  ): void {
    const yaridaSaltOkuma = this.aktifTurSaltOkuma.get(info.id) ? true : undefined;
    this.aktifTurSaltOkuma.delete(info.id);
    if (sonuc.cikis === 9) {
      this.dogrudanKotaBildir(ad, info, sonuc.sifirlanma);
      this.patch(info, {
        state: 'yarida',
        gonderilmeyen: this.bekleyenTalimat(info),
        sifirlanma: sonuc.sifirlanma,
        ...(yaridaSaltOkuma ? { yaridaSaltOkuma: true as const } : {}),
      });
      return;
    }
    if (sonuc.rapor) {
      const [olay] = this.yedekOlaylariEkle(info, { tur: 'metin', metin: tamMetin(sonuc.rapor), ...cevapKunyesi({ model, ...sonuc }) });
      info.sonYanit = { metin: sonuc.rapor, olayId: olay!.id };
      this.akisGetir(info).sonTamamlananYanit = info.sonYanit;
    }
    const basarili = sonuc.cikis === 0 && Boolean(sonuc.rapor);
    const hata = sonuc.hata ?? `${ad} şerit raporu alınamadı${sonuc.cikis === null ? '' : ` (çıkış ${sonuc.cikis})`}.`;
    if (basarili) {
      this.yedekOlaylariEkle(info, { tur: 'sonuc', turSonucu: 'tamam', metin: `tur bitti, ${Math.round((Date.now() - baslangic) / 1000)} sn` });
    } else {
      this.yedekOlaylariEkle(info, { tur: 'hata', turSonucu: 'hata', metin: hata });
    }
    this.patch(info, { state: basarili ? 'idle' : 'error', lastError: basarili ? undefined : hata, yaridaSaltOkuma: undefined, gonderilmeyen: undefined });
    this.turSonucuBildir(info, ad === 'GPT' ? 'gpt' : 'gemini', basarili);
    void this.beyinTurunuKaydet(info, {
      ad,
      model,
      harness: ad === 'GPT' ? 'codex' : 'antigravity',
      durum: basarili ? 'tamam' : 'hata',
      rapor: sonuc.rapor,
      ozetMetin: sonuc.rapor || hata,
      makbuzYaz: true,
    });
  }

  /** Başarı sayımı işi asla bozmaz: dinleyici hata atarsa yutulur. */
  private turSonucuBildir(info: JobRecord, ajan: ModelAjani, basarili: boolean): void {
    if (!this.onTurSonu) return;
    try { this.onTurSonu({ ajan, gorev: info.title, basarili }); }
    catch (hata) { console.warn('[başkan] tur sonucu kaydedilemedi:', (hata as Error).message); }
  }

  private async beyinTurunuKaydet(
    info: JobRecord,
    veri: {
      ad: 'GPT' | 'Gemini';
      model: string;
      harness: BeyinHarness;
      durum: 'tamam' | 'hata';
      rapor?: string;
      ozetMetin: string;
      makbuzYaz: boolean;
    },
  ): Promise<void> {
    if (this.beyinSecenek === false) return;
    const secenek = this.beyinSecenek;
    try {
      const proje = beyinProjeAdi(info.cwd, secenek);
      const bugun = bugunTarihi();
      const gunlukOnEk = `${bugun}|`;
      const gorulen = new Set((info.beyinDersler ?? []).filter((anahtar) => anahtar.startsWith(gunlukOnEk)));
      const dersler = veri.rapor ? rapordanDersleriCikar(veri.rapor) : [];
      const yazilacaklar: Array<{ anahtar: string; ders: (typeof dersler)[number] }> = [];
      for (const ders of dersler) {
        const anahtar = `${gunlukOnEk}${ders.baslik.toLocaleLowerCase('tr')}`;
        if (gorulen.has(anahtar)) continue;
        gorulen.add(anahtar);
        yazilacaklar.push({ anahtar, ders });
      }

      let tur: number | undefined;
      if (veri.makbuzYaz) {
        tur = (info.beyinTur ?? 0) + 1;
        info.beyinTur = tur;
      }
      if (yazilacaklar.length > 0) {
        info.beyinDersler = [...gorulen];
      }
      if (tur !== undefined || yazilacaklar.length > 0) {
        this.kaydet();
      }

      const alan = dersAlaniCoz(proje);
      let ilkDersDosyasi: string | undefined;
      let dersGeriAlindi = false;
      for (const { anahtar, ders } of yazilacaklar) {
        const sonuc = await beyinDersYaz({
          alan,
          baslik: ders.baslik,
          belirti: ders.belirti,
          sebep: ders.sebep,
          cozum: ders.cozum,
          onlem: ders.onlem,
          proje,
        }, secenek);
        if (sonuc.ok) {
          ilkDersDosyasi ??= sonuc.dosya;
        } else {
          info.beyinDersler = info.beyinDersler?.filter((k) => k !== anahtar);
          if (info.beyinDersler?.length === 0) info.beyinDersler = undefined;
          dersGeriAlindi = true;
        }
      }
      if (dersGeriAlindi) {
        this.kaydet();
      }

      if (!veri.makbuzYaz || tur === undefined) return;
      const ref = beyinDurumRef(proje, secenek) ?? ilkDersDosyasi;
      if (!ref) return;
      const baslik = tekSatir(info.title, 80);
      const ozet = tekSatir(veri.ozetMetin, 200);
      const summary = `${veri.ad} (${veri.model}) · ${baslik} · ${veri.durum}: ${ozet}`;
      await beyinMakbuz({
        harness: veri.harness,
        session: info.id,
        eventId: `${info.id}-${tur}`,
        summary,
        ref,
      }, secenek);
    } catch (hata) {
      console.warn('[beyin] iş sonucu kaydedilemedi:', hata);
    }
  }

  private dogrudanKotaBildir(ad: 'GPT' | 'Gemini', info: JobRecord, sifirlanma?: string): void {
    const saat = sifirlanmaSaati(sifirlanma);
    const diger = ad === 'GPT' ? 'Gemini' : 'GPT';
    this.yedekOlaylariEkle(info, {
      tur: 'metin', metin: `${ad} kotada${saat ? ` (sıfırlanma ${saat})` : ''}. Sürdürmek için model düğmesinden Claude ya da ${diger} seç.`,
    });
  }

  private yedekOlaylariEkle(info: JobRecord, ...olaylar: YedekOlayi[]): Etkinlik[] {
    const akis = this.akisGetir(info);
    const t = new Date().toISOString();
    const eklenen = olaylar.map(({ devir, ...olay }): Etkinlik => {
      const id = randomUUID();
      if (devir) this.iletim?.devirYaz({ isId: info.id, olayId: id, t, bolumler: devir });
      return { ...olay, id, t };
    });
    akis.etkinlik.push(...eklenen);
    this.etkinlikKaydet(info.id);
    this.patch(info, { etkinlik: this.durumEtkinlikDilimi(akis.etkinlik), updatedAt: t });
    for (const etkinlik of eklenen) this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik });
    return eklenen;
  }

  private kontrolNoktasiEkle(info: JobRecord, mesaj: SDKUserMessage): SDKUserMessage {
    if (!mesaj.uuid) mesaj = { ...mesaj, uuid: randomUUID() };
    const liste = this.kontrolNoktalari.get(info.id) ?? [];
    liste.push(mesaj.uuid!);
    if (liste.length > 20) liste.shift();
    this.kontrolNoktalari.set(info.id, liste);
    info.kontrolNoktasi = liste.length;
    return mesaj;
  }

  /**
   * Son operatör mesajından bu yana Claude'un Edit/Write ile yaptığı dosya değişikliklerini geri alır.
   * `dene` yalnız neyin değişeceğini söyler. Tur sürerken, süreç kapalıyken ya da GPT/Gemini işinde çalışmaz;
   * Bash komutlarının ve şeritlerin yaptığı değişiklikler bu yedekte yoktur.
   */
  async geriAl(jobId: string, dene: boolean, beklenen?: string) {
    if (this.geriAliniyor.has(jobId)) throw new GeriAlmaHatasi('Geri alma sürüyor.');
    this.geriAliniyor.add(jobId);
    try {
      return await this.noktayaDon(jobId, dene, beklenen);
    } finally {
      this.geriAliniyor.delete(jobId);
    }
  }

  private async noktayaDon(jobId: string, dene: boolean, beklenen?: string) {
    const info = this.mustGet(jobId);
    const live = this.live.get(jobId);
    if (info.dogrudan || info.yedek) throw new GeriAlmaHatasi('Geri alma yalnız Claude işlerinde var.');
    if (!live || live.input.isClosed) throw new GeriAlmaHatasi('Oturum kapalı; geri alma yalnız açık oturumda yapılır.');
    if (info.state === 'starting' || info.state === 'running') throw new GeriAlmaHatasi('Tur sürüyor; önce bitmesini bekle ya da durdur.');
    const liste = this.kontrolNoktalari.get(jobId);
    const nokta = liste?.at(-1);
    if (!nokta) throw new GeriAlmaHatasi('Geri alınacak tur yok.');
    if (beklenen !== undefined && beklenen !== nokta) throw new GeriAlmaHatasi('Tur değişti. Yeniden önizle.');
    // SDK dosya listesini yalnız önizlemede verir; gerçek geri alma listesiz döner.
    const sonuc = await live.query.rewindFiles(nokta, { dryRun: true });
    if (this.live.get(jobId) !== live || liste?.at(-1) !== nokta) throw new GeriAlmaHatasi('Tur değişti. Yeniden önizle.');
    if (!sonuc.canRewind) throw new GeriAlmaHatasi(sonuc.error || 'Bu tur geri alınamıyor.');
    const ozet = { dosyalar: (sonuc.filesChanged ?? []).map((d) => path.relative(info.cwd, d) || d), ekleme: sonuc.insertions ?? 0, silme: sonuc.deletions ?? 0 };
    if (!dene) {
      const uygulanan = await live.query.rewindFiles(nokta, { dryRun: false });
      if (!uygulanan.canRewind) throw new GeriAlmaHatasi(uygulanan.error || 'Bu tur geri alınamıyor.');
      liste!.pop();
      this.patch(info, { kontrolNoktasi: liste!.length || undefined, updatedAt: new Date().toISOString() });
      const adet = ozet.dosyalar.length;
      this.geriAlinanlar.set(jobId, `${adet} dosya`);
      // Operatör sonucu beğenmedi: başkanın başarı oranına bir hata olarak yazılır.
      if (adet) this.turSonucuBildir(info, 'claude', false);
      this.yedekOlaylariEkle(info, {
        tur: 'metin',
        metin: adet ? `Son turun dosya değişiklikleri geri alındı: ${ozet.dosyalar.slice(0, 8).join(', ')}${adet > 8 ? ` ve ${adet - 8} dosya daha` : ''}.` : 'Son turda Claude dosya değiştirmemişti; geri alınacak bir şey yoktu.',
      });
    }
    return { ...ozet, nokta };
  }

  private denetimliGirdi(info: JobRecord, metin: string, gorseller?: GorselEk[]) {
    metin ||= 'Gönderilen görseli incele.';
    const geriAlinan = this.geriAlinanlar.get(info.id);
    if (geriAlinan) {
      this.geriAlinanlar.delete(info.id);
      metin = `Not: Operatör son turda yaptığın dosya değişikliklerini geri aldı (${geriAlinan}). Dosyaları yeniden okumadan önceki hâllerine güvenme.\n\n${metin}`;
    }
    const yedek = info.yedek;
    if (!yedek?.denetimBekliyor || !yedek.raporYolu) return { mesaj: userMessage(metin, gorseller) };
    const not = `Sen limitteyken bu iş ${yedek.ajan === 'GPT' ? "GPT'ye" : "Gemini'ye"} devredildi; raporu: ${yedek.raporYolu}. Önce onu denetle.\n\n${metin}`;
    return { mesaj: userMessage(not, gorseller), rapor: yedek.raporYolu };
  }

  async shutdown(): Promise<void> {
    this.kapaniyor = true;
    for (const id of this.kuyrukZamanlayicilari.keys()) this.kuyrukZamanlayicisiniSil(id);
    const yaridakiler = new Map([...this.jobs.values()].filter((is) => is.state === 'running' || is.state === 'starting')
      .map((is) => [is.id, this.aktifTurSaltOkuma.get(is.id)]));
    const sorgular = [...this.live.values()].map(async (live) => {
      this.closing.add(live.info.id);
      live.input.close();
      live.query.close();
      await live.bitti;
      if (yaridakiler.has(live.info.id)) this.yaridaKaldi(live.info, yaridakiler.get(live.info.id));
    });
    const seritler = [...this.yedekCalisanlar].map(async ([id, yedek]) => {
      await yedek.iptal.durdur();
      await yedek.bitti;
      const info = this.mustGet(id);
      if (yaridakiler.has(id)) this.yaridaKaldi(info, yaridakiler.get(id));
    });
    const sonuclar = await Promise.allSettled([...sorgular, ...seritler]);
    const hata = sonuclar.find((sonuc) => sonuc.status === 'rejected');
    if (hata) throw hata.reason;
  }

  private launch(info: JobRecord, first: SDKUserMessage, resume?: string, denetimRaporu?: string, saltOkuma = false): void {
    if (!saltOkuma) this.yazarUyarisi(info);
    this.aktifTurSaltOkuma.set(info.id, saltOkuma);
    const input = new AsyncQueue<SDKUserMessage>();
    // Kontrol noktaları sürece bağlıdır: yeni süreçte eski noktalar geri alınamaz.
    this.kontrolNoktalari.delete(info.id);
    info.kontrolNoktasi = undefined;
    input.push(this.kontrolNoktasiEkle(info, first));
    const log = path.join(this.logDir, `${info.id}.log`);
    const liderEki = liderUzmanBlogu();
    const sistemEki = [BASKAN_NOTU, DIS_ICERIK_KURALI, liderEki].filter(Boolean).join('\n\n');
    const q = query({
      prompt: input,
      options: {
        ...sdkTemelSecenekleri(info, resume, saltOkuma),
        env: claudeOrtami(info.sessionId ?? info.id),
        systemPrompt: { type: 'preset', preset: 'claude_code', append: sistemEki },
        canUseTool: async (toolName, toolInput, { toolUseID, signal }): Promise<PermissionResult> => {
          if (toolName === 'AskUserQuestion') {
            const answers = await this.ask(info, toolUseID, toolInput, signal);
            return { behavior: 'allow', updatedInput: { ...toolInput, answers } };
          }
          if (saltOkuma) {
            if (!saltOkumaAracIzinliMi(toolName)) {
              return {
                behavior: 'deny',
                message: SALT_OKUMA_RET,
              };
            }
            if (info.mod === 'bypassPermissions' || isKlasorundeOkumaMi(toolName, toolInput, info.cwd)) {
              return { behavior: 'allow', updatedInput: toolInput };
            }
            if (path.resolve(info.cwd) === GENEL_KLASOR && serbestOkumaMi(toolName, toolInput, info.cwd)) {
              return { behavior: 'allow', updatedInput: toolInput };
            }
            return await this.izinSor(info, toolName, toolInput, toolUseID, signal);
          }
          if (toolName === 'ExitPlanMode') {
            return await this.planSor(info, toolUseID, toolInput, signal);
          }
          if (info.mod === 'bypassPermissions') {
            return { behavior: 'allow', updatedInput: toolInput };
          }
          if (path.resolve(info.cwd) === GENEL_KLASOR && serbestOkumaMi(toolName, toolInput, info.cwd)) {
            return { behavior: 'allow', updatedInput: toolInput };
          }
          return await this.izinSor(info, toolName, toolInput, toolUseID, signal);
        },
        stderr: (data) => appendFileSync(log, data),
      },
    });
    const live: LiveJob = { info, input, query: q, denetimRaporu, saltOkuma };
    this.live.set(info.id, live);
    this.patch(info, {
      state: 'running',
      limitte: undefined,
      sifirlanma: undefined,
      lastError: undefined,
      yaridaSaltOkuma: saltOkuma || undefined,
      updatedAt: new Date().toISOString(),
      endedAt: undefined,
    });
    live.bitti = this.consume(info, q);
  }

  private async consume(info: JobRecord, q: Query): Promise<void> {
    try {
      for await (const msg of q) {
        if (this.live.get(info.id)?.query !== q) return;
        if (this.onMessage(info, msg)) {
          q.close();
          return;
        }
      }
      if (this.live.get(info.id)?.query !== q) return;
      const limit = this.turLimitleri.get(info.id);
      if (limit && !this.closing.has(info.id) && !this.stopping.has(info.id)) {
        this.limiteUlasti(info, limit);
        return;
      }
      const now = new Date().toISOString();
      this.patch(info, { state: 'closed', updatedAt: now, endedAt: now, sira: undefined });
    } catch (err) {
      if (this.live.get(info.id)?.query !== q) return;
      const message = String((err as Error)?.message ?? err);
      const now = new Date().toISOString();
      const metinLimiti = limitHataMetniniCoz(message);
      const sinyal = this.turLimitleri.get(info.id);
      const limit = metinLimiti?.sifirlanma ? metinLimiti : sinyal ?? metinLimiti;
      if (this.closing.has(info.id)) {
        this.patch(info, { state: 'closed', updatedAt: now, endedAt: now, sira: undefined });
      }
      // Durdurulan ya da yarıda kesilen tur: oturum yerinde; sıradaki mesaj resume ile kaldığı yerden sürdürür.
      else if (info.sessionId && (this.stopping.has(info.id) || isInterruptedTurn(message))) {
        this.patch(info, { state: 'idle', lastError: undefined, updatedAt: now, sira: undefined });
      } else if (limit && !this.stopping.has(info.id)) {
        this.limiteUlasti(info, limit);
      } else {
        this.patch(info, { state: 'error', lastError: message.slice(0, 500), updatedAt: now, endedAt: now, sira: undefined });
        this.turSonucuBildir(info, info.ajan, false);
      }
    } finally {
      if (this.live.get(info.id)?.query === q) this.claudeBitisTemizligi(info);
    }
  }

  private claudeBitisTemizligi(info: JobRecord): void {
    this.closing.delete(info.id);
    this.stopping.delete(info.id);
    this.turLimitleri.delete(info.id);
    this.sonOperatorMesajlari.delete(info.id);
    if (!this.yedekCalisanlar.has(info.id)) this.aktifTurSaltOkuma.delete(info.id);
    this.live.get(info.id)?.input.close();
    this.live.delete(info.id);
    this.bekleyenleriIptalEt(info);
    if (info.soru || info.bekleyenPlan || info.bekleyenIzinSayisi) {
      if (info.soru) this.answers.delete(info.soru.id);
      this.patch(info, { soru: undefined, bekleyenPlan: undefined, bekleyenIzinSayisi: undefined });
    }
    if (this.kapaniyor) return;
    if (info.state !== 'closed' && this.bekleyenModelAyarlari.has(info.id)) {
      this.bekleyenModelAyariniUygula(info);
      const siradaki = !info.limitte && this.kuyruklar.get(info.id)?.shift();
      if (siradaki) {
        this.secimliTuruAc(info, siradaki, new Date().toISOString());
        return;
      }
    }
    if (info.limitte) this.limitKuyrugunuDegerlendir(info);
    else if (!this.kuyruklar.get(info.id)?.length) this.kuyruklar.delete(info.id);
  }

  private onMessage(info: JobRecord, msg: SDKMessage): boolean | void {
    if (this.kapaniyor || this.closing.has(info.id)) return;
    const now = new Date().toISOString();
    const akis = this.akisGetir(info);
    const oncekiLimit = this.turLimitleri.get(info.id);
    const sinyal = sdkLimitSinyali(msg);
    const limit = sinyal?.sifirlanma ? sinyal : oncekiLimit ?? sinyal;
    if (limit) this.turLimitleri.set(info.id, limit);
    if (msg.type === 'result' && limit && !this.closing.has(info.id) && !this.stopping.has(info.id)) {
      this.limiteUlasti(info, limit);
      return true;
    }
    akis.efor ??= info.efor;
    const sonuc = sdkMesajCevir(akis, msg, now);

    for (const p of sonuc.parcalar) {
      this.akisYayinla({ tip: 'akis-parca', isId: info.id, olayId: p.olayId, metin: p.metin });
    }

    for (const olay of sonuc.olaylar) {
      if (olay.tur === 'sonuc' && msg.type === 'result' && !this.stopping.has(info.id)) {
        olay.turSonucu = msg.subtype === 'success' && !msg.is_error ? 'tamam' : 'hata';
      }
      this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: olay });
    }

    if (sonuc.kullanim) {
      this.claudeKullanimiKaydet(sonuc.kullanim);
      this.onUsage(sonuc.kullanim);
    }

    const degisim: Partial<JobRecord> = {};
    let degisti = false;

    if (sonuc.sessionId && info.gonderilmeyen) {
      degisim.gonderilmeyen = undefined; // Talimat artık Claude oturumunda.
      degisti = true;
    }
    if (sonuc.sessionId && sonuc.sessionId !== info.sessionId) {
      degisim.sessionId = sonuc.sessionId;
      degisti = true;
    }
    const aktifCanli = this.live.get(info.id);
    if (!aktifCanli?.saltOkuma && !aktifCanli?.planOnaylandi && sonuc.mod && GECERLI_MODLAR.has(sonuc.mod) && sonuc.mod !== info.mod) {
      degisim.mod = sonuc.mod as PermissionMode;
      if (info.mod === 'plan' && info.state === 'running') this.yazarUyarisi(info, degisim.mod);
      degisti = true;
    }
    if (sonuc.efor && GECERLI_EFORLAR.has(sonuc.efor) && sonuc.efor !== info.efor) {
      degisim.efor = sonuc.efor as ClaudeEfor;
      degisti = true;
    }
    if (sonuc.baglam) {
      degisim.baglam = sonuc.baglam;
      degisti = true;
    }

    if (sonuc.olaylar.length > 0) {
      degisim.etkinlik = this.durumEtkinlikDilimi(akis.etkinlik);
      this.etkinlikKaydet(info.id);
      degisti = true;
    }

    if (sonuc.bitti) {
      const durduruldu = this.stopping.delete(info.id);
      this.turLimitleri.delete(info.id);
      if (sonuc.bitti.baglam) degisim.baglam = sonuc.bitti.baglam;
      if (sonuc.bitti.maliyet !== undefined) degisim.maliyet = sonuc.bitti.maliyet;
      if (sonuc.bitti.sonYanit) degisim.sonYanit = { ...sonuc.bitti.sonYanit };
      degisim.lastError = undefined;
      // Durdurulan ya da limite takılan tur başarı sayımına girmez.
      if (!durduruldu && !limit && msg.type === 'result') {
        this.turSonucuBildir(info, info.ajan, msg.subtype === 'success' && !msg.is_error);
      }

      // Sırada bekleyen operatör mesajı varsa beklemeden sıradaki turu başlat.
      const kuyruk = this.kuyruklar.get(info.id);
      const live = this.live.get(info.id);
      this.aktifTurSaltOkuma.delete(info.id);
      this.turGorselleri.delete(info.id);
      degisim.yaridaSaltOkuma = undefined;
      if (live?.denetimRaporu) {
        if (!durduruldu && !limit && msg.type === 'result' && msg.subtype === 'success' && !msg.is_error &&
            info.yedek?.raporYolu === live.denetimRaporu) {
          degisim.yedek = info.yedek = { ...info.yedek, denetimBekliyor: false };
        }
        live.denetimRaporu = undefined;
      }
      const siradakiSecim = kuyruk?.[0]?.secim;
      const siradakiCozum = kuyruk?.[0]
        ? this.mesajiCoz(info, kuyruk[0].metin.trim() || 'Gönderilen görseli incele.')
        : undefined;
      const saltOkumaDegisiyor = Boolean(siradakiCozum && live && Boolean(live.saltOkuma) !== siradakiCozum.saltOkuma);
      if ((kuyruk?.length && (live?.planOnaylandi || (kuyruk[0]?.plan && info.mod !== 'plan'))) ||
          this.bekleyenModelAyarlari.has(info.id) ||
          (siradakiSecim && (siradakiSecim.ajan !== info.ajan || siradakiSecim.model !== info.model)) ||
          saltOkumaDegisiyor) {
        this.patch(info, { ...degisim, state: 'idle', updatedAt: now });
        this.bekleyenModelAyariniUygula(info);
        const siradaki = kuyruk?.shift();
        if (siradaki) this.secimliTuruAc(info, siradaki, now);
        return;
      }
      if (kuyruk && kuyruk.length > 0 && live && !live.input.isClosed && siradakiCozum) {
        const siradaki = kuyruk.shift()!;
        if (siradaki.secim) degisim.acikModel = true;
        degisim.sira = kuyruk.length > 0 ? kuyruk.length : undefined;
        degisim.state = 'running';
        this.aktifTurSaltOkuma.set(info.id, siradakiCozum.saltOkuma);
        this.turGorselleriniSakla(info.id, siradaki.gorseller);
        degisim.yaridaSaltOkuma = siradakiCozum.saltOkuma || undefined;
        akis.turSonMetni = undefined;
        if (siradaki.onayId) this.onayIletildiKaydet(siradaki.onayId, info.id);
        const girdi = this.denetimliGirdi(info, siradakiCozum.gonderilecek, siradaki.gorseller);
        live.denetimRaporu = girdi.rapor;
        live.input.push(this.kontrolNoktasiEkle(info, girdi.mesaj));
        this.iletimGuncelle(info, siradaki, 'yeniTurdaYerAldi');
        this.operatorMesajiEkle(info, siradaki, now);
        degisim.etkinlik = this.durumEtkinlikDilimi(akis.etkinlik);
      } else {
        degisim.sira = undefined;
        degisim.state = 'idle';
      }
      degisti = true;
    }

    if (degisti) {
      degisim.updatedAt = now;
      this.patch(info, degisim);
    }
  }

  private ask(info: JobRecord, toolUseID: string, input: Record<string, unknown>, signal: AbortSignal): Promise<Record<string, string>> {
    const sorular = (Array.isArray(input.questions) ? input.questions : []) as Soru[];
    return new Promise((resolve, reject) => {
      const temizle = () => {
        this.answers.delete(toolUseID);
        if (info.soru?.id === toolUseID) {
          this.patch(info, { soru: undefined, updatedAt: new Date().toISOString() });
        }
      };

      this.answers.set(toolUseID, (answers) => {
        temizle();
        resolve(answers);
      });

      signal.addEventListener('abort', () => {
        temizle();
        reject(new Error('soru iptal edildi'));
      });

      const now = new Date().toISOString();
      this.patch(info, {
        soru: { id: toolUseID, sorular, t: now },
        updatedAt: now,
      });
    });
  }

  private planSor(
    info: JobRecord,
    toolUseID: string,
    input: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<PermissionResult> {
    const now = new Date().toISOString();
    const akis = this.akisGetir(info);
    const mevcut = akis.etkinlik.find((e) => e.id === toolUseID && e.tur === 'plan');
    const hamPlan = typeof input.plan === 'string' && input.plan.trim()
      ? input.plan
      : mevcut?.plan?.tamMetin || mevcut?.plan?.metin || akis.sonAsistanMetni || 'Plan onayını bekliyor';

    const planBilgi = planBilgisiOlustur(hamPlan, 'bekliyor');
    const planOzetMetin = tekSatir(hamPlan, 200) || 'Plan onayı';
    const olay = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
      id: toolUseID,
      t: now,
      tur: 'plan',
      metin: planOzetMetin,
      plan: planBilgi,
    });
    if (olay) {
      this.etkinlikKaydet(info.id);
      this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: olay });
    }

    return new Promise<PermissionResult>((resolve, reject) => {
      const bitir = (durum: 'onaylandi' | 'duzeltildi', sonuc: PermissionResult) => {
        this.planKararlari.delete(info.id);
        const guncel = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
          id: toolUseID,
          t: olay?.t ?? now,
          tur: 'plan',
          metin: planOzetMetin,
          plan: planBilgisiOlustur(hamPlan, durum),
        });
        if (guncel) {
          this.etkinlikKaydet(info.id);
          this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: guncel });
        }
        this.patch(info, {
          bekleyenPlan: undefined,
          etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
          updatedAt: new Date().toISOString(),
        });
        resolve(sonuc);
      };

      this.planKararlari.set(info.id, {
        olayId: toolUseID,
        ozet: planBilgi.ozet,
        t: olay?.t ?? now,
        ozetMetin: planOzetMetin,
        tamMetin: planBilgi.tamMetin ?? planBilgi.metin,
        resolve: ({ onay, not }) => {
          if (onay) {
            const live = this.live.get(info.id);
            if (live && info.mod === 'plan') {
              live.planOnaylandi = true;
              this.yazarUyarisi(info, 'acceptEdits');
            }
            const updatedInput = not?.trim() ? { ...input, plan: `${hamPlan}\n\nOnay koşulu: ${not.trim()}` } : input;
            bitir('onaylandi', { behavior: 'allow', updatedInput });
          } else {
            const mesaj = not?.trim()
              ? `Operatör planı düzeltmeni istedi: ${not.trim()}`
              : 'Operatör planı onaylamadı, lütfen düzelt.';
            bitir('duzeltildi', { behavior: 'deny', message: mesaj });
          }
        },
        reject: (err) => {
          this.planKararlari.delete(info.id);
          const guncel = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
            id: toolUseID,
            t: olay?.t ?? now,
            tur: 'plan',
            metin: planOzetMetin,
            plan: planBilgisiOlustur(hamPlan, 'duzeltildi'),
          });
          if (guncel) {
            this.etkinlikKaydet(info.id);
            this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: guncel });
          }
          this.patch(info, {
            bekleyenPlan: undefined,
            etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
            updatedAt: new Date().toISOString(),
          });
          reject(err);
        },
      });

      signal.addEventListener('abort', () => {
        const bekleyen = this.planKararlari.get(info.id);
        if (bekleyen?.olayId === toolUseID) {
          bekleyen.reject(new Error('plan onayı iptal edildi'));
        }
      });

      this.patch(info, {
        bekleyenPlan: true,
        etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
        updatedAt: now,
      });
    });
  }

  private izinSor(
    info: JobRecord,
    toolName: string,
    input: Record<string, unknown>,
    toolUseID: string,
    signal: AbortSignal,
  ): Promise<PermissionResult> {
    const now = new Date().toISOString();
    const akis = this.akisGetir(info);
    const olayId = `izin:${toolUseID}`;
    const girdiMetin = aracGirdisi(toolName, input);
    const tamMetin = izinTamMetin(toolName, input);

    const ipucu = aracIpucu(toolName, input);
    const ozetArac = aracOzeti(toolName, input);
    const izinBaslikHam = ozetArac ? `${toolName}: ${ozetArac}` : toolName;
    const izinBaslik = tekSatir(izinBaslikHam || ipucu || 'İzin onayı', 80);
    const izinOzet = tekSatir(ozetArac || ipucu || izinBaslikHam || 'İzin onayı', 200);

    const olay = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
      id: olayId,
      t: now,
      tur: 'izin',
      metin: ipucu,
      arac: {
        ad: toolName,
        ozet: ozetArac,
        ...(girdiMetin !== undefined ? { girdi: girdiMetin } : {}),
        durum: 'calisiyor',
      },
      izin: { durum: 'bekliyor' },
    });
    if (olay) {
      this.etkinlikKaydet(info.id);
      this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: olay });
    }

    const izinSayisiniHesapla = () => {
      let n = 0;
      for (const b of this.izinKararlari.values()) {
        if (b.jobId === info.id) n++;
      }
      return n > 0 ? n : undefined;
    };

    return new Promise<PermissionResult>((resolve, reject) => {
      this.izinKararlari.set(olayId, {
        jobId: info.id,
        olayId,
        t: olay?.t ?? now,
        arac: toolName,
        baslik: izinBaslik,
        ozet: izinOzet,
        tamMetin,
        resolve: (karar) => {
          this.izinKararlari.delete(olayId);
          const guncel = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
            id: olayId,
            t: olay?.t ?? now,
            tur: 'izin',
            metin: ipucu,
            arac: {
              ad: toolName,
              ozet: ozetArac,
              ...(girdiMetin !== undefined ? { girdi: girdiMetin } : {}),
              durum: karar === 'izin' ? 'tamam' : 'hata',
            },
            izin: { durum: karar === 'izin' ? 'verildi' : 'reddedildi' },
          });
          if (guncel) {
            this.etkinlikKaydet(info.id);
            this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: guncel });
          }
          this.patch(info, {
            bekleyenIzinSayisi: izinSayisiniHesapla(),
            etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
            updatedAt: new Date().toISOString(),
          });
          if (karar === 'izin') {
            resolve({ behavior: 'allow', updatedInput: input });
          } else {
            resolve({ behavior: 'deny', message: 'Operatör bu araç kullanımını reddetti.' });
          }
        },
        reject: (err) => {
          this.izinKararlari.delete(olayId);
          const guncel = etkinlikGuncelleVeyaEkle(akis.etkinlik, {
            id: olayId,
            t: olay?.t ?? now,
            tur: 'izin',
            metin: ipucu,
            arac: {
              ad: toolName,
              ozet: ozetArac,
              ...(girdiMetin !== undefined ? { girdi: girdiMetin } : {}),
              durum: 'hata',
            },
            izin: { durum: 'reddedildi' },
          });
          if (guncel) {
            this.etkinlikKaydet(info.id);
            this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: guncel });
          }
          this.patch(info, {
            bekleyenIzinSayisi: izinSayisiniHesapla(),
            etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
            updatedAt: new Date().toISOString(),
          });
          reject(err);
        },
      });

      signal.addEventListener('abort', () => {
        const bekleyen = this.izinKararlari.get(olayId);
        if (bekleyen) bekleyen.reject(new Error('izin isteği iptal edildi'));
      });

      this.patch(info, {
        bekleyenIzinSayisi: izinSayisiniHesapla(),
        etkinlik: this.durumEtkinlikDilimi(akis.etkinlik),
        updatedAt: now,
      });
    });
  }

  private operatorOlayi(girdi: KuyrukOgesi, now: string, soruYaniti = false): Etkinlik {
    return {
      id: girdi.olayId ?? randomUUID(),
      t: girdi.t ?? now,
      tur: 'operator',
      metin: girdi.metin.trim() || '(görsel)',
      ...(girdi.gorunen !== undefined ? { gorunen: girdi.gorunen.trim() || '(görsel)' } : {}),
      ...(soruYaniti ? { soruYaniti: true as const } : {}),
      ...(girdi.gorseller?.length ? { gorsel: girdi.gorseller.length } : {}),
    };
  }

  private iletimGuncelle(info: JobRecord, girdi: KuyrukOgesi, durum: IletimDurumu): void {
    const kayit = girdi.olayId && this.iletim?.oku(info.id, girdi.olayId);
    if (kayit) this.iletim?.yaz(kayit, durum, info.ajan);
  }

  private iletimEkle(isId: string, olay: Etkinlik): Etkinlik {
    const iletim = olay.tur === 'operator' ? this.iletim?.oku(isId, olay.id) : undefined;
    const devir = olay.tur === 'metin' ? this.iletim?.devirOku(isId, olay.id) : undefined;
    if (iletim) return { ...olay, iletim };
    return devir ? { ...olay, devir } : olay;
  }

  private yayinlaBekleyenOperator(info: JobRecord, girdi: KuyrukOgesi, now: string): void {
    this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: { ...this.operatorOlayi(girdi, now), operatorIslenmedi: true } });
  }

  private operatorMesajiEkle(info: JobRecord, girdi: KuyrukOgesi, now: string, soruYaniti = false): void {
    // Soru yanıtı turun asıl talimatı değildir; limit devrinde onun yerine geçmez.
    if (!soruYaniti) {
      this.sonOperatorMesajlari.set(info.id, girdi.metin);
      this.turTalimatlari.set(info.id, girdi.metin.trim());
    }
    const akis = this.akisGetir(info);
    const olay = etkinlikGuncelleVeyaEkle(akis.etkinlik, this.operatorOlayi(girdi, now, soruYaniti));
    info.etkinlik = this.durumEtkinlikDilimi(akis.etkinlik);
    this.etkinlikKaydet(info.id);
    if (olay) this.akisYayinla({ tip: 'akis', isId: info.id, etkinlik: olay });
  }

  private durumEtkinlikDilimi(etkinlik: readonly Etkinlik[]): Etkinlik[] {
    return etkinlik.slice(-DURUM_ETKINLIK_SINIRI).map(etkinlikDisaAktar);
  }

  private onayIletildiKaydet(onayId: string, jobId: string): void {
    this.iletilenOnaylar.set(onayId, jobId);
    if (this.iletilenOnaylar.size > 1000) {
      const ilk = this.iletilenOnaylar.keys().next().value;
      if (ilk !== undefined) this.iletilenOnaylar.delete(ilk);
    }
  }

  private kuyrukTemizle(info: JobRecord): void {
    this.kuyrukZamanlayicisiniSil(info.id);
    for (const girdi of this.kuyruklar.get(info.id) ?? []) {
      if (!girdi.olayId) continue;
      this.iletimGuncelle(info, girdi, 'bilinmiyor');
      this.yayinlaBekleyenOperator(info, girdi, new Date().toISOString());
    }
    if (this.kuyruklar.delete(info.id) && info.sira) {
      info.sira = undefined;
      this.kaydet();
    }
  }

  private kuyrukZamanlayicisiniSil(id: string): void {
    clearTimeout(this.kuyrukZamanlayicilari.get(id));
    this.kuyrukZamanlayicilari.delete(id);
  }

  private bekleyenleriIptalEt(info: JobRecord): void {
    const plan = this.planKararlari.get(info.id);
    if (plan) {
      this.planKararlari.delete(info.id);
      plan.reject(new Error('oturum kapatıldı'));
    }
    for (const [k, b] of this.izinKararlari) {
      if (b.jobId === info.id) {
        this.izinKararlari.delete(k);
        b.reject(new Error('oturum kapatıldı'));
      }
    }
  }

  private akisGetir(info: JobRecord): AkisDurumu {
    let akis = this.akislar.get(info.id);
    if (!akis) {
      akis = akisDurumuOlustur([...info.etkinlik], info.model, info.sonYanit);
      this.akislar.set(info.id, akis);
    }
    return akis;
  }

  private akisYayinla(mesaj: AkisMesaji): void {
    try {
      const gonderilecek: AkisMesaji = mesaj.tip === 'akis'
        ? { ...mesaj, etkinlik: this.iletimEkle(mesaj.isId, etkinlikDisaAktar(mesaj.etkinlik)) }
        : mesaj;
      this.onAkis?.(gonderilecek);
    } catch {
      // Yayın hatası oturumu düşürmez.
    }
  }

  private patch(info: JobRecord, change: Partial<JobRecord>): void {
    Object.assign(info, change);
    info.sira = this.kuyruklar.get(info.id)?.length || undefined;
    this.jobs.set(info.id, info);
    this.kaydet();
    try { this.onChange(); } catch (hata) { console.warn('İş değişikliği bildirilemedi:', hata); }
  }

  private kuyruguYukle(id: string, kayitlar: KayitliOge[], akis: Etkinlik[]): number {
    const kuyruk: KuyrukOgesi[] = [];
    for (const oge of kayitlar) {
      if (!oge || typeof oge.metin !== 'string') continue;
      if (oge.olayId && akis.some((olay) => olay.id === oge.olayId)) continue;
      if (oge.secim && (!['claude', 'gpt', 'gemini'].includes(oge.secim.ajan) || typeof oge.secim.model !== 'string')) continue;
      if (oge.gorselVardi) {
        akis.push({ id: randomUUID(), t: new Date().toISOString(), tur: 'metin',
          metin: 'Kuyruktaki görsel kaydedilmedi. Gerekirse yeniden ekle.' });
      }
      const iletim = oge.olayId ? this.iletim?.oku(id, oge.olayId) : undefined;
      if (iletim) this.iletim?.yaz(iletim, oge.metin.trim() ? 'kuyrukta' : 'bilinmiyor');
      if (!oge.metin.trim()) continue;
      kuyruk.push({
        metin: oge.metin,
        plan: oge.plan === true,
        ...(typeof oge.gorunen === 'string' ? { gorunen: oge.gorunen } : {}),
        ...(typeof oge.olayId === 'string' && typeof oge.t === 'string' ? { olayId: oge.olayId, t: oge.t } : {}),
        ...(typeof oge.onayId === 'string' ? { onayId: oge.onayId } : {}),
        ...(oge.secim ? { secim: { ajan: oge.secim.ajan, model: oge.secim.model } } : {}),
      });
    }
    if (kuyruk.length) this.kuyruklar.set(id, kuyruk);
    return kuyruk.length;
  }

  private kuyruklariSurdur(): void {
    if (this.kapaniyor) return;
    for (const [id, kuyruk] of this.kuyruklar) {
      const info = this.mustGet(id);
      if (!kuyruk.length || this.live.has(id) || this.yedekCalisanlar.has(id)) continue;
      if (info.limitte) this.limitKuyrugunuDegerlendir(info);
      else if (info.state === 'yarida' && Date.parse(info.sifirlanma ?? '') > Date.now()) this.kotaKuyrugunuBeklet(info);
      else this.secimliTuruAc(info, kuyruk.shift()!, new Date().toISOString());
    }
  }

  /** İş listesi bu açılışta kurtarıldıysa panelde gösterilecek uyarı. */
  listeUyarisi(): Uyari | undefined {
    return this.kurtarma;
  }

  /** Sağlam listeyi okur. Ana dosya yarım ya da kayıpsa yedekten döner; bozuk dosya silinmez, yanına alınır. */
  private listeyiOku(): KayitliIs[] | undefined {
    const ana = listeDosyasiOku(this.file);
    if (ana) {
      this.yedekYaz(JSON.stringify(ana, null, 2));
      return ana;
    }
    const bozuk = existsSync(this.file);
    const yedek = listeDosyasiOku(this.yedekDosya);
    if (!bozuk && !yedek) return undefined; // İlk kurulum.
    const t = new Date().toISOString();
    let kopya = '';
    if (bozuk) {
      kopya = `jobs.json.bozuk-${Date.now()}.bak`;
      const hedef = path.join(this.dataDir, kopya);
      try { copyFileSync(this.file, hedef); } catch {
        try { renameSync(this.file, hedef); } catch { kopya = ''; }
      }
    }
    // Yedek duruyor ama okunamıyorsa boş liste onun üstüne yazılmasın.
    if (!yedek && existsSync(this.yedekDosya)) {
      const sakli = path.join(this.dataDir, `jobs.yedek.json.okunamadi-${Date.now()}.bak`);
      try { copyFileSync(this.yedekDosya, sakli); } catch {
        try { renameSync(this.yedekDosya, sakli); } catch { this.yedekKorunsun = true; }
      }
    }
    const sebep = bozuk ? 'İş listesi dosyası bozulmuştu' : 'İş listesi dosyası yerinde yoktu';
    this.kurtarma = {
      id: 'is-listesi:' + t,
      tur: 'saglik',
      metin: `${sebep}; ${yedek ? `son sağlam listeden ${yedek.length} iş geri yüklendi` : 'sağlam yedek yok, liste boş açıldı'}.`
        + (kopya ? ` Bozuk dosya saklandı: ${kopya}` : ''),
      t,
    };
    console.warn('[işler]', this.kurtarma.metin);
    return yedek ?? [];
  }

  private yukle(): void {
    try {
      const kayitlar = this.listeyiOku();
      if (!kayitlar) return;
      let yaridaKaydedilecek = Boolean(this.kurtarma);
      for (const j of kayitlar) {
        if (!j || typeof j.id !== 'string' || typeof j.cwd !== 'string') continue;
        // Sunucu yeniden başladı: süreç yok; sessionId varsa ilk mesajda resume edilir.
        // Yalnız gerçek hatalar ekranda kalır; "Durdur"la kesilmiş eski tur hata değildir.
        const gercekHata = j.state === 'error' && !isInterruptedTurn(j.lastError ?? '');
        const tamEtkinlik = this.etkinlikOku(j.id, j.etkinlik);
        const sira = Array.isArray(j.kuyruk) ? this.kuyruguYukle(j.id, j.kuyruk, tamEtkinlik) : 0;
        const model = typeof j.model === 'string' && j.model ? j.model : VARSAYILAN_MODEL;
        const ajan = j.ajan === 'gpt' || j.ajan === 'gemini' ? j.ajan : 'claude';
        const efor = typeof j.efor === 'string' && GECERLI_EFORLAR.has(j.efor)
          ? (j.efor as ClaudeEfor)
          : undefined;
        const mod: PermissionMode = typeof j.mod === 'string' && GECERLI_MODLAR.has(j.mod)
          ? (j.mod as PermissionMode)
          : VARSAYILAN_MOD;

        const kayitliSonYanit = j.sonYanit
          && typeof j.sonYanit.metin === 'string'
          && j.sonYanit.metin.trim()
          && typeof j.sonYanit.olayId === 'string'
          && j.sonYanit.olayId
          ? { metin: j.sonYanit.metin, olayId: j.sonYanit.olayId }
          : (ajan === 'claude' && !gercekHata && !j.limitte ? etkinliktenSonYanitOku(tamEtkinlik) : undefined);

        const yaridaKaldi = j.state === 'running' || j.state === 'starting';
        let guncelUpdatedAt = typeof j.updatedAt === 'string' ? j.updatedAt : undefined;
        if (yaridaKaldi) {
          const simdi = new Date().toISOString();
          tamEtkinlik.push({
            id: randomUUID(),
            t: simdi,
            tur: 'metin',
            metin: KAPANIS_METNI,
          });
          guncelUpdatedAt = simdi;
        }

        const kayit: JobRecord = {
          id: j.id,
          ...(sira ? { sira } : {}),
          cwd: j.cwd,
          title: typeof j.title === 'string' ? j.title : j.id,
          kaynak: j.kaynak === 'alice' ? 'alice' : 'panel',
          createdAt: typeof j.createdAt === 'string' ? j.createdAt : new Date().toISOString(),
          updatedAt: guncelUpdatedAt,
          endedAt: typeof j.endedAt === 'string' ? j.endedAt : undefined,
          sessionId: typeof j.sessionId === 'string' ? j.sessionId : undefined,
          state: j.state === 'yarida' || yaridaKaldi ? 'yarida'
            : sira && j.limitte ? 'idle' : j.state === 'closed' ? 'closed'
            : gercekHata ? 'error' : ajan !== 'claude' || j.limitte ? 'idle' : 'closed',
          ajan,
          model,
          ...(ajan !== 'claude' ? { dogrudan: { ajan, model } } : {}),
          ...(j.acikModel === true ? { acikModel: true as const } : {}),
          ...(efor ? { efor } : {}),
          mod,
          ...(j.baglam && typeof j.baglam.kullanilan === 'number' && typeof j.baglam.pencere === 'number'
            ? { baglam: { kullanilan: j.baglam.kullanilan, pencere: j.baglam.pencere } }
            : {}),
          ...(typeof j.maliyet === 'number' && Number.isFinite(j.maliyet) ? { maliyet: j.maliyet } : {}),
          ...(kayitliSonYanit ? { sonYanit: kayitliSonYanit } : {}),
          lastError: gercekHata ? j.lastError : undefined,
          ...(j.limitte === true ? { limitte: true as const } : {}),
          ...(typeof j.sifirlanma === 'string' ? { sifirlanma: j.sifirlanma } : {}),
          ...(j.yedek?.ajan === 'GPT' || j.yedek?.ajan === 'Gemini' ? { yedek: j.yedek }
            : j.yedek && String(j.yedek.ajan).toLowerCase() === ESKI_GEMINI_AJANI ? { yedek: { ...j.yedek, ajan: 'Gemini' } } : {}),
          ...(Array.isArray(j.beyinDersler)
            ? { beyinDersler: j.beyinDersler.filter((x): x is string => typeof x === 'string') }
            : {}),
          ...(typeof j.beyinTur === 'number' && Number.isFinite(j.beyinTur) ? { beyinTur: j.beyinTur } : {}),
          ...(j.yaridaSaltOkuma === true ? { yaridaSaltOkuma: true as const } : {}),
          ...(typeof j.gonderilmeyen === 'string' && j.gonderilmeyen ? { gonderilmeyen: j.gonderilmeyen } : {}),
          etkinlik: this.durumEtkinlikDilimi(tamEtkinlik),
        };
        this.akislar.set(kayit.id, akisDurumuOlustur(tamEtkinlik, model, kayitliSonYanit));
        this.jobs.set(kayit.id, kayit);
        if (yaridaKaldi || (Array.isArray(j.kuyruk) && j.kuyruk.some((oge) => oge?.gorselVardi))) {
          this.etkinlikKaydet(kayit.id);
          yaridaKaydedilecek = true;
        }
      }
      if (yaridaKaydedilecek) this.kaydet();
      if (this.kuyrukBekliyor()) queueMicrotask(() => this.kuyruklariSurdur());
    } catch {
      // Bozuk jobs.json başlangıcı düşürmez.
    }
  }

  private etkinlikDosyasi(jobId: string): string {
    return path.join(this.logDir, `${jobId}.etkinlik.json`);
  }

  private etkinlikOku(jobId: string, yedek?: unknown): Etkinlik[] {
    const dosya = this.etkinlikDosyasi(jobId);
    let ham: unknown = undefined;
    if (existsSync(dosya)) {
      try {
        ham = JSON.parse(readFileSync(dosya, 'utf8'));
      } catch {
        ham = undefined;
      }
    }
    if (!Array.isArray(ham) && Array.isArray(yedek)) {
      ham = yedek;
    }
    if (!Array.isArray(ham)) return [];
    const sonuc: Etkinlik[] = [];
    for (let i = 0; i < ham.length; i++) {
      const o = ham[i];
      if (!o || typeof o !== 'object') continue;
      const rec = o as Partial<Etkinlik>;
      if (typeof rec.t !== 'string' || typeof rec.tur !== 'string' || typeof rec.metin !== 'string') continue;
      const olay: Etkinlik = {
        ...(rec as Etkinlik),
        id: typeof rec.id === 'string' && rec.id ? rec.id : `eski-${i + 1}`,
      };
      if (olay.tur === 'plan' && olay.plan && typeof olay.plan.metin === 'string') {
        const kaynak = typeof olay.plan.tamMetin === 'string' && olay.plan.tamMetin
          ? olay.plan.tamMetin
          : olay.plan.metin;
        if (typeof olay.plan.ozet !== 'string' || !Array.isArray(olay.plan.bolumler)) {
          olay.plan = planBilgisiOlustur(kaynak, olay.plan.durum);
        }
      }
      sonuc.push(olay);
    }
    return sonuc;
  }

  private etkinlikKaydet(jobId: string): void {
    const akis = this.akislar.get(jobId);
    if (!akis) return;
    try {
      writeFileSync(this.etkinlikDosyasi(jobId), JSON.stringify(akis.etkinlik));
    } catch {
      // Diske yazılamazsa bellek içi geçmiş sürer.
    }
  }

  private kaydet(): void {
    const diske = this.list().map(({
      soru: _soru,
      bekleyenPlan: _plan,
      bekleyenIzinSayisi: _izin,
      sira: _sira,
      etkinlik,
      ...kalan
    }) => ({
      ...kalan,
      ...(kalan.gonderilmeyen ? { gonderilmeyen: hassasVeriTemizle(kalan.gonderilmeyen) as string } : {}),
      kuyruk: _sira ? this.kuyruklar.get(kalan.id)?.map(({ metin, gorunen, onayId, secim, gorseller, olayId, t, plan }): KayitliOge => ({
        plan,
        metin: hassasVeriTemizle(metin), ...(gorunen !== undefined ? { gorunen: hassasVeriTemizle(gorunen) as string } : {}), onayId, secim, olayId, t, ...(gorseller?.length ? { gorselVardi: true } : {}),
      })) : undefined,
      etkinlik: this.durumEtkinlikDilimi(etkinlik),
    }));
    const metin = JSON.stringify(diske, null, 2);
    const gecici = this.file + '.tmp';
    writeFileSync(gecici, metin);
    // Kalıcı hatada eski kayıt korunur.
    kilitteYenidenDene(() => renameSync(gecici, this.file));
    // Kayıt sık yazılır; yedek yalnız iş, oturum ya da durum değişince ve en geç 30 sn'de bir yenilenir.
    const imza = diske.map((is) => `${is.id}:${is.sessionId}:${is.state}`).join();
    if (imza !== this.sonYedek.imza || Date.now() - this.sonYedek.zaman > 30_000) this.yedekYaz(metin, imza);
  }

  /** Yedek diske tam indikten sonra yerine konur; yazılamazsa iş akışı sürer. */
  private yedekYaz(metin: string, imza = ''): void {
    if (this.yedekKorunsun) return;
    const gecici = this.yedekDosya + '.tmp';
    try {
      writeFileSync(gecici, metin, { flush: true });
      kilitteYenidenDene(() => renameSync(gecici, this.yedekDosya));
      this.sonYedek = { imza, zaman: Date.now() };
    } catch (hata) {
      console.warn('[işler] yedek liste yazılamadı:', (hata as Error).message);
    }
  }

  private mustGet(jobId: string): JobRecord {
    const info = this.jobs.get(jobId);
    if (!info) throw new Error('iş bulunamadı');
    return info;
  }
}

type KayitliIs = Partial<JobRecord> & { kuyruk?: KayitliOge[] };

/** Windows dosyayı kısa süre kilitleyebilir. */
function kilitteYenidenDene<T>(islem: () => T): T {
  for (let deneme = 0; ; deneme++) {
    try {
      return islem();
    } catch (hata) {
      const kod = (hata as NodeJS.ErrnoException).code;
      if (process.platform !== 'win32' || deneme >= 3 || (kod !== 'EPERM' && kod !== 'EBUSY')) throw hata;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 * (deneme + 1));
    }
  }
}

function listeDosyasiOku(dosya: string): KayitliIs[] | undefined {
  try {
    const liste = JSON.parse(kilitteYenidenDene(() => readFileSync(dosya, 'utf8')));
    return Array.isArray(liste) ? liste : undefined;
  } catch {
    return undefined;
  }
}

function limitHataMetniniCoz(metin: string): ClaudeLimiti | undefined {
  return limitMetniniCoz(metin) ?? (/\brate[ _-]limit(?:ed|_error)?\b/i.test(metin) ? {} : undefined);
}

function sdkLimitSinyali(msg: SDKMessage): ClaudeLimiti | undefined {
  if (msg.type === 'rate_limit_event') {
    const limit = msg.rate_limit_info;
    if (limit.status !== 'rejected' || limit.isUsingOverage) return undefined;
    const sifir = new Date((limit.resetsAt ?? 0) * 1000);
    return limit.resetsAt && Number.isFinite(sifir.getTime()) ? { sifirlanma: sifir.toISOString() } : {};
  }
  if (msg.type === 'assistant' && !msg.parent_tool_use_id && msg.error === 'rate_limit') {
    const metin = msg.message.content
      .map((blok) => blok.type === 'text' ? blok.text : '')
      .join('\n');
    return limitMetniniCoz(metin) ?? {};
  }
  if (msg.type === 'result') {
    if (msg.subtype === 'success') {
      return msg.is_error ? limitHataMetniniCoz(msg.result ?? '') : undefined;
    }
    return limitHataMetniniCoz([msg.stop_reason, ...(msg.errors ?? [])].join('\n'));
  }
  return undefined;
}

/**
 * SDK'nın "kesilmiş tur" hatası: tur bir araç çağrısının ortasında durdurulunca (Durdur tuşu, araç reddi) Claude Code
 * hata sonucu döndürür ve SDK bunu fırlatır, ör. "Claude Code returned an error result: [ede_diagnostic]
 * result_type=user … stop_reason=tool_use". Oturum sağlamdır; iş bozuk sayılmaz.
 */
export function isInterruptedTurn(message: string): boolean {
  return /\[ede_diagnostic\]/.test(message) && /result_type=user|stop_reason=tool_use/.test(message);
}

/** Metin ve isteğe bağlı base64 görsellerden `SDKUserMessage` üretir. */
export function userMessage(text: string, gorseller?: GorselEk[]): SDKUserMessage {
  if (!gorseller || gorseller.length === 0) {
    return { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, uuid: randomUUID() };
  }
  const content: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; source: { type: 'base64'; media_type: GorselEk['tip']; data: string } }
  > = [];
  if (text) {
    content.push({ type: 'text', text });
  }
  for (const g of gorseller) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: g.tip, data: g.veri },
    });
  }
  return {
    type: 'user',
    message: { role: 'user', content },
    parent_tool_use_id: null,
    uuid: randomUUID(),
  };
}
