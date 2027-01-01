import { execFile, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Ajan, Limit, Mod, Pencere, Plan } from '../../shared/model.ts';
import type { BostaIzleyici } from '../bosta.ts';
import type { UsageReading } from '../runner/usage.ts';

const YEDI_GUN_MS = 7 * 24 * 60 * 60 * 1000;
const GECERLI_MODLAR = new Set<Mod>(['BOL', 'NORMAL', 'SIKI', 'DUR']);

export interface ClaudeModGirdi {
  bes: number;
  hafta: number;
  haftaSifir?: string;
  simdi?: number;
}

export interface ClaudeModSonuc {
  mod: Mod;
  gecen?: number;
  tempo: number;
}

/**
 * Haftalık pencerede geçen zaman yüzdesini hesaplar: 100 · (1 − kalan / 7 gün).
 * Sıfırlanma anı geçmişse 0 döner; geçersizse undefined.
 */
export function haftalikGecenYuzde(haftaSifir: string | undefined, simdi = Date.now()): number | undefined {
  if (!haftaSifir) return undefined;
  const sifirMs = Date.parse(haftaSifir);
  if (!Number.isFinite(sifirMs)) return undefined;
  const kalanMs = sifirMs - simdi;
  if (kalanMs <= 0) return 0;
  const oran = 100 * (1 - kalanMs / YEDI_GUN_MS);
  return Math.max(0, Math.min(100, oran));
}

/**
 * Claude mod eşikleri:
 * - 5s >= 95 veya hafta >= 97 -> DUR
 * - 5s >= 80 veya hafta >= 90 veya tempo > 10 -> SIKI
 * - 5s >= 60 veya tempo > 5 -> NORMAL
 * - değilse -> BOL
 */
export function claudeModHesapla(girdi: ClaudeModGirdi): ClaudeModSonuc {
  const gecen = haftalikGecenYuzde(girdi.haftaSifir, girdi.simdi);
  const tempo = gecen === undefined ? 0 : girdi.hafta - gecen;
  let mod: Mod;
  if (girdi.bes >= 95 || girdi.hafta >= 97) mod = 'DUR';
  else if (girdi.bes >= 80 || girdi.hafta >= 90 || tempo > 10) mod = 'SIKI';
  else if (girdi.bes >= 60 || tempo > 5) mod = 'NORMAL';
  else mod = 'BOL';
  return { mod, gecen, tempo };
}

export function claudeLimitiOlustur(okuma: UsageReading, simdi = Date.now()): Limit | undefined {
  const besOlcum = yuzde(okuma.fiveHourPct);
  const haftaOlcum = yuzde(okuma.weekPct);
  if (besOlcum === undefined && haftaOlcum === undefined) return undefined;
  const besKullanilan = besOlcum ?? 0;
  const haftaKullanilan = haftaOlcum ?? 0;
  const { mod, gecen } = claudeModHesapla({
    bes: besKullanilan,
    hafta: haftaKullanilan,
    haftaSifir: okuma.weekResetsAt,
    simdi,
  });
  const bes: Pencere = {
    kullanilan: besKullanilan,
    ...(besOlcum === undefined ? { okunamadi: true } : {}),
    ...(tarih(okuma.fiveHourResetsAt) ? { sifir: okuma.fiveHourResetsAt } : {}),
  };
  const hafta: Pencere = {
    kullanilan: haftaKullanilan,
    ...(haftaOlcum === undefined ? { okunamadi: true } : {}),
    ...(tarih(okuma.weekResetsAt) ? { sifir: okuma.weekResetsAt } : {}),
    ...(gecen !== undefined ? { gecen } : {}),
  };
  return {
    mod,
    bes,
    hafta,
    okundu: okuma.readAt,
  };
}

function nesne(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function sayi(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function metin(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function yuzde(v: unknown): number | undefined {
  const deger = sayi(v);
  return deger !== undefined && deger >= 0 && deger <= 100 ? deger : undefined;
}

function tarih(v: unknown): string | undefined {
  const deger = metin(v);
  return deger && Number.isFinite(Date.parse(deger)) ? deger : undefined;
}

function tarafCoz(ham: unknown, anIso: string, not?: string): Limit | undefined {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) return undefined;
  const o = nesne(ham);
  const short = nesne(o.short);
  const week = nesne(o.week);
  const modRaw = metin(o.mode);
  if (!modRaw || !GECERLI_MODLAR.has(modRaw as Mod)) return undefined;

  const besKullanilan = yuzde(short.used);
  const haftaKullanilan = yuzde(week.used);
  if (besKullanilan === undefined || haftaKullanilan === undefined) return undefined;
  const besSifir = tarih(short.resetsAt);
  const haftaSifir = tarih(week.resetsAt);
  const haftaGecen = yuzde(week.elapsed);
  const yasDk = sayi(o.ageMin);
  const anMs = Date.parse(anIso);
  const olcumAni = new Date(anMs - (yasDk ?? 0) * 60_000);
  const okundu = yasDk !== undefined && yasDk >= 0 && Number.isFinite(olcumAni.getTime()) ? olcumAni.toISOString() : anIso;

  return {
    mod: modRaw as Mod,
    bes: {
      kullanilan: besKullanilan,
      ...(besSifir ? { sifir: besSifir } : {}),
    },
    hafta: {
      kullanilan: haftaKullanilan,
      ...(haftaSifir ? { sifir: haftaSifir } : {}),
      ...(haftaGecen !== undefined ? { gecen: haftaGecen } : {}),
    },
    okundu,
    ...(not ? { not } : {}),
  };
}

export interface ButceCozum {
  gpt?: Limit;
  gemini?: Limit;
  plan?: Plan;
}

export function butceCiktisiniCoz(stdout: string, simdiIso = new Date().toISOString()): ButceCozum {
  const kok = nesne(JSON.parse(stdout));
  const anIso = tarih(kok.t) ?? simdiIso;

  const codexBlock = sayi(kok.codexBlock);
  const gptHam = tarafCoz(kok.codex, anIso);
  const anMs = Date.parse(anIso);
  const bilinenSifir = [gptHam?.bes.sifir, gptHam?.hafta.sifir].some((s) => s && Number.isFinite(Date.parse(s)) && Date.parse(s) > anMs);
  const gptNot = codexBlock !== undefined && codexBlock > 0
    ? (bilinenSifir ? 'GPT kotası doldu' : `GPT kotası bitti, ${Math.round(codexBlock)} dk sonra açılır`)
    : undefined;

  const gpt = gptHam ? (gptNot ? { ...gptHam, not: gptNot } : gptHam) : undefined;
  const eskiGemini = 'ne' + 'on';
  const gemini = tarafCoz(kok.gemini ?? kok[eskiGemini], anIso);

  const hamPlan = nesne(kok.plan);
  const gptSerit = sayi(hamPlan.gptSerit ?? hamPlan['gptLane' + 's']);
  const geminiSerit = sayi(hamPlan.geminiSerit ?? hamPlan[eskiGemini + 'Lane' + 's']);
  const bolusum = metin(hamPlan.split);
  const baskan = metin(hamPlan.baskan);
  const plan: Plan | undefined = gptSerit !== undefined && geminiSerit !== undefined && bolusum && baskan
    ? { gptSerit, geminiSerit, bolusum, baskan }
    : undefined;

  return { gpt, gemini, plan };
}

const pencereGecmis = (p: Pencere, simdi: number): boolean => Boolean(p.sifir) && Date.parse(p.sifir!) <= simdi;

/** Sıfırlanma saati geçen yüzde yeni dönemin kotası değildir: ölçülmemiş sayılır, mod kalan pencereden yeniden kurulur. */
export function gecmisPencereleriAyikla(limit: Limit, simdi = Date.now()): Limit {
  const ayikla = (p: Pencere): Pencere => p.okunamadi || !pencereGecmis(p, simdi) ? p
    : { kullanilan: 0, okunamadi: true, yenilendi: true, sifir: p.sifir };
  const bes = ayikla(limit.bes);
  const hafta = ayikla(limit.hafta);
  if (bes === limit.bes && hafta === limit.hafta) return limit;
  const mod: Mod = bes.okunamadi && hafta.okunamadi ? 'NORMAL'
    : claudeModHesapla({ bes: bes.kullanilan, hafta: hafta.kullanilan, haftaSifir: hafta.sifir, simdi }).mod;
  const { not, ...kalan } = limit;
  return { ...kalan, mod, bes, hafta, ...(not && mod === 'DUR' ? { not } : {}) };
}

type Yoklama = { okundu: string; basari: Record<Ajan, boolean>; butceHatasi?: unknown; claudeHatasi?: unknown };
export interface AyrintiliLimitIstegi {
  yenile?: boolean;
  ajan?: Ajan;
}

const LIMIT_AJANLARI: readonly Ajan[] = ['claude', 'gpt', 'gemini'];
const LIMIT_KAYNAKLARI = {
  claude: 'Claude SDK kullanım ölçümü',
  gpt: 'Codex yerel oturum kaydı (canlı hesap sorgusu değil)',
  gemini: 'Antigravity CLI kota ölçümü',
} as const;

function pencereAyrintisi(p: Pencere | undefined, olcumZamani: string | undefined, simdi: number) {
  const kullanilan = p?.okunamadi ? undefined : yuzde(p?.kullanilan);
  const sifirZamani = tarih(p?.sifir) ?? null;
  const gecmis = sifirZamani !== null && Date.parse(sifirZamani) <= simdi;
  return {
    // Geçmiş pencere yeni dönemin kotası değildir. Eski değeri tekrar canlı diye söyleme.
    durum: gecmis ? 'pencere_gecmis' : kullanilan === undefined ? 'okunamadi' : 'okundu',
    kullanilanYuzde: kullanilan ?? null,
    kalanYuzde: kullanilan === undefined ? null : Math.round((100 - kullanilan) * 100) / 100,
    sifirZamani,
    sifiraKalanDakika: sifirZamani && !gecmis ? Math.ceil((Date.parse(sifirZamani) - simdi) / 60_000) : null,
    gecenYuzde: p?.gecen ?? null,
    olcumZamani: kullanilan === undefined ? null : olcumZamani ?? null,
  } as const;
}

export interface LimitlerSecenek {
  budgetScript: string;
  dataDir: string;
  canliClaudeOku: () => Promise<UsageReading | undefined>;
  onChange: () => void;
}

/**
 * Üç aboneliğin (Claude, GPT/Codex, Gemini) limitlerini ve orkestra planını izler.
 */
export class LimitlerKaynagi {
  private claudeOkuma?: UsageReading;
  private guncelLimitler: Partial<Record<Ajan, Limit>> = {};
  private guncelPlan?: Plan;
  private planZamani = 0;
  private sifirZamanlayici?: ReturnType<typeof setTimeout>;
  private cocuk?: ChildProcess;
  private butceCalismasi?: Promise<ButceCozum>;
  private yoklama?: Promise<Yoklama>;
  private panelYenilemesi?: Promise<string>;
  private claudePencereZamani: Partial<Record<'bes' | 'hafta', string>> = {};
  private kapali = false;
  private basladi = false;
  private bosta?: BostaIzleyici;
  private sonImza = '';

  constructor(private readonly secenek: LimitlerSecenek) {
    mkdirSync(path.join(secenek.dataDir, 'usage-probe'), { recursive: true });
  }

  baslat(bosta?: BostaIzleyici): void {
    if (this.kapali || this.basladi) return;
    this.basladi = true;
    this.bosta = bosta;
    if (bosta && !bosta.aktifMi()) bosta.once('aktif', this.ilkYoklama);
    else this.ilkYoklama();
  }

  private ilkYoklama = (): void => {
    void this.yenile().catch((err) => console.warn('[limitler]', err));
  };

  yenile(): Promise<string> {
    if (!this.panelYenilemesi) {
      this.panelYenilemesi = this.yokla(false).then((sonuc) => {
        if (sonuc.butceHatasi) throw sonuc.butceHatasi;
        if (this.secenek.budgetScript?.trim() && (!sonuc.basari.gpt || !sonuc.basari.gemini)) {
          throw new Error('GPT/Gemini ölçümü okunamadı');
        }
        if (sonuc.claudeHatasi) throw sonuc.claudeHatasi;
        if (!sonuc.basari.claude) throw new Error('Claude limitleri okunamadı');
        return sonuc.okundu;
      }).finally(() => { this.panelYenilemesi = undefined; });
    }
    return this.panelYenilemesi;
  }

  private yokla(tazeGemini: boolean): Promise<Yoklama> {
    if (this.kapali) return Promise.reject(new Error('limit kaynağı kapalı'));
    if (!this.yoklama) {
      const surenButce = this.butceCalismasi;
      // Hata bir sağlayıcıyı etkilediğinde diğerlerinin ölçümü korunur.
      const surenSonuc = surenButce && Promise.allSettled([surenButce]);
      this.yoklama = Promise.resolve().then(async () => {
        const [claude] = await Promise.allSettled([this.claudeYokla()]);
        const [butce] = await (surenSonuc ?? Promise.allSettled([this.butceYenile(tazeGemini)]));
        return {
          okundu: new Date().toISOString(),
          ...(claude.status === 'rejected' ? { claudeHatasi: claude.reason } : {}),
          ...(butce.status === 'rejected' ? { butceHatasi: butce.reason } : {}),
          basari: {
            claude: claude.status === 'fulfilled',
            gpt: butce.status === 'fulfilled' && Boolean(butce.value.gpt),
            gemini: butce.status === 'fulfilled' && Boolean(butce.value.gemini),
          },
        };
      }).finally(() => { this.yoklama = undefined; });
    }
    return this.yoklama;
  }

  async ayrintiOku(istek: AyrintiliLimitIstegi = {}) {
    const yoklama = istek.yenile === false ? undefined : await this.yokla(true);
    const simdi = Date.now();
    const guncel = this.limitler();
    const plan = this.plan();
    const limitler = LIMIT_AJANLARI.filter((ajan) => !istek.ajan || ajan === istek.ajan).map((ajan) => {
      const limit = guncel[ajan];
      const olcumZamani = tarih(limit?.okundu) ?? null;
      const veriYasiDakika = olcumZamani ? Math.max(0, Math.floor((simdi - Date.parse(olcumZamani)) / 60_000)) : null;
      const basarili = yoklama?.basari[ajan];
      const besSaat = pencereAyrintisi(limit?.bes, ajan === 'claude' ? this.claudePencereZamani.bes : olcumZamani ?? undefined, simdi);
      const hafta = pencereAyrintisi(limit?.hafta, ajan === 'claude' ? this.claudePencereZamani.hafta : olcumZamani ?? undefined, simdi);
      return {
        ajan,
        kaynak: LIMIT_KAYNAKLARI[ajan],
        durum: !limit ? 'okunamadi'
          : basarili === false || ajan === 'gpt' || yoklama === undefined ? 'son_kayit' : 'okundu',
        sonYoklamaBasarili: basarili ?? null,
        olcumZamani,
        veriYasiDakika,
        mod: limit?.mod ?? null,
        besSaat,
        hafta,
        not: limit?.not ?? null,
        ...(ajan === 'gemini' && basarili === false ? { sonrakiAdim: 'Antigravity CLI oturumunu ve agy usage çıktısını kontrol et.' } : {}),
      };
    });
    const eksik = !this.guncelLimitler.gpt || !this.guncelLimitler.gemini
      || Boolean(yoklama && (!yoklama.basari.gpt || !yoklama.basari.gemini));
    const ajanAdi: Record<Ajan, string> = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };
    const sureMetni = (dk: number | null) => {
      if (dk === null || dk <= 0) return '';
      const sa = Math.floor(dk / 60);
      const kal = dk % 60;
      return sa > 0 ? (kal > 0 ? `${sa} sa ${kal} dk sonra sıfırlanır` : `${sa} sa sonra sıfırlanır`) : `${kal} dk sonra sıfırlanır`;
    };
    const sesliSatirlar = limitler.map((satir) => {
      const ad = ajanAdi[satir.ajan];
      if (satir.durum === 'okunamadi' || !satir.mod) return `${ad}: ölçüm okunamadı`;
      const parcalar: string[] = [];
      if (satir.besSaat.durum === 'pencere_gecmis') parcalar.push('5 saatlik limit yenilendi, ölçüm bekleniyor');
      if (satir.besSaat.kullanilanYuzde !== null) {
        const s5 = sureMetni(satir.besSaat.sifiraKalanDakika);
        parcalar.push(`5 saatlik %${Math.round(satir.besSaat.kullanilanYuzde)} kullanıldı (%${Math.round(satir.besSaat.kalanYuzde ?? 0)} kaldı${s5 ? ', ' + s5 : ''})`);
      }
      if (satir.hafta.durum === 'pencere_gecmis') parcalar.push('haftalık limit yenilendi, ölçüm bekleniyor');
      if (satir.hafta.kullanilanYuzde !== null) {
        parcalar.push(`haftalık %${Math.round(satir.hafta.kullanilanYuzde)} kullanıldı (%${Math.round(satir.hafta.kalanYuzde ?? 0)} kaldı)`);
      }
      if (satir.ajan === 'gpt') parcalar.push('yerel kayıt');
      if (satir.not) parcalar.push(satir.not);
      return `${ad} (${satir.mod}): ${parcalar.length ? parcalar.join(', ') : 'yüzde okunamadı'}`;
    });
    const sesliOzet = sesliSatirlar.join(' · ') + (eksik || !plan ? '' : ` · Plan: ${plan.bolusum}`);
    return {
      yenileme: !yoklama ? 'istenmedi' : Object.values(yoklama.basari).every(Boolean) ? 'tamamlandi'
        : Object.values(yoklama.basari).some(Boolean) ? 'kismen_tamamlandi' : 'basarisiz',
      sorguZamani: yoklama?.okundu ?? new Date(simdi).toISOString(),
      sesliOzet,
      limitler,
      plan: eksik ? null : plan ?? null,
      planNotu: eksik ? 'GPT veya Gemini verisi doğrulanamadığı için şerit planı güncel kabul edilmez.' : null,
    };
  }

  limitler(): Partial<Record<Ajan, Limit>> {
    const simdi = Date.now();
    const sonuc: Partial<Record<Ajan, Limit>> = {};
    for (const ajan of LIMIT_AJANLARI) {
      const limit = this.guncelLimitler[ajan];
      if (limit) sonuc[ajan] = gecmisPencereleriAyikla(limit, simdi);
    }
    return sonuc;
  }

  /** Plan kurulduktan sonra bir pencere yenilendiyse o plan eski yüzdelere dayanır. */
  plan(): Plan | undefined {
    const simdi = Date.now();
    return this.sifirAnlari().some((an) => an > this.planZamani && an <= simdi) ? undefined : this.guncelPlan;
  }

  private sifirAnlari(): number[] {
    return Object.values(this.guncelLimitler)
      .flatMap((limit) => [limit.bes, limit.hafta])
      .map((p) => p.okunamadi ? NaN : Date.parse(p.sifir ?? ''))
      .filter(Number.isFinite);
  }

  /** En yakın sıfırlanma anında panel yenilenir ve ölçüm bir kez tekrarlanır. */
  private sifirlanmayiPlanla(): void {
    clearTimeout(this.sifirZamanlayici);
    this.sifirZamanlayici = undefined;
    if (this.kapali || !this.basladi) return;
    const simdi = Date.now();
    const hedef = Math.min(...this.sifirAnlari().filter((an) => an > simdi));
    if (!Number.isFinite(hedef)) return;
    this.sifirZamanlayici = setTimeout(() => {
      const geldi = Date.now() >= hedef;
      this.degisiklikBildir();
      if (!geldi) return;
      if (this.bosta && !this.bosta.aktifMi()) {
        this.bosta.off('aktif', this.ilkYoklama);
        this.bosta.once('aktif', this.ilkYoklama);
      } else this.ilkYoklama();
    }, Math.min(hedef - simdi, 2_147_483_647));
    this.sifirZamanlayici.unref();
  }

  /** Canlı başkan oturumundan ya da rate_limit_event'ten gelen Claude kullanımını işler. */
  claudeOkumaKabul(okuma: UsageReading, butceYenilensin = true): void {
    if (this.kapali) return;
    if (this.claudeOkuma && okuma.readAt < this.claudeOkuma.readAt) return;
    const besOlcum = yuzde(okuma.fiveHourPct);
    const haftaOlcum = yuzde(okuma.weekPct);
    if (besOlcum === undefined && haftaOlcum === undefined) return;
    if (besOlcum !== undefined) this.claudePencereZamani.bes = okuma.readAt;
    if (haftaOlcum !== undefined) this.claudePencereZamani.hafta = okuma.readAt;
    this.claudeOkuma = {
      ...this.claudeOkuma,
      readAt: okuma.readAt,
      ...(besOlcum === undefined ? {} : { fiveHourPct: besOlcum, fiveHourResetsAt: okuma.fiveHourResetsAt }),
      ...(haftaOlcum === undefined ? {} : { weekPct: haftaOlcum, weekResetsAt: okuma.weekResetsAt }),
    };
    const claudeLimit = claudeLimitiOlustur(this.claudeOkuma);
    if (claudeLimit) {
      this.guncelLimitler = { ...this.guncelLimitler, claude: claudeLimit };
      this.degisiklikBildir();
    }
    if (butceYenilensin && !this.yoklama && this.basladi && (!this.bosta || this.bosta.aktifMi())) {
      void this.butceYenile().catch((err) => console.warn('[limitler]', err));
    }
  }

  async kapat(): Promise<void> {
    this.kapali = true;
    clearTimeout(this.sifirZamanlayici);
    this.bosta?.off('aktif', this.ilkYoklama);
    this.cocuk?.kill();
    await this.butceCalismasi?.catch(() => {});
  }

  private async claudeYokla(): Promise<void> {
    if (this.kapali) throw new Error('limit kaynağı kapalı');
    const okuma = await this.secenek.canliClaudeOku();
    if (!okuma || (yuzde(okuma.fiveHourPct) === undefined && yuzde(okuma.weekPct) === undefined)) throw new Error('Claude limitleri okunamadı');
    this.claudeOkumaKabul(okuma, false);
  }

  private butceYenile(tazeGemini = false): Promise<ButceCozum> {
    if (this.kapali) return Promise.reject(new Error('limit kaynağı kapalı'));
    if (!this.secenek.budgetScript?.trim()) return Promise.resolve({});
    if (this.butceCalismasi) return this.butceCalismasi;

    const okuma = this.claudeOkuma;
    const args = [this.secenek.budgetScript, '--json', ...(tazeGemini ? ['--fresh'] : [])];
    const simdi = Date.now();
    const gecti = (sifir?: string) => sifir !== undefined && Date.parse(sifir) <= simdi;
    if (okuma?.fiveHourPct !== undefined && okuma.weekPct !== undefined
      && !gecti(okuma.fiveHourResetsAt) && !gecti(okuma.weekResetsAt)) {
      args.push('--claude-5h', String(okuma.fiveHourPct), '--claude-week', String(okuma.weekPct));
      if (okuma.weekResetsAt) args.push('--claude-week-reset', okuma.weekResetsAt);
    }

    this.butceCalismasi = new Promise<string>((resolve, reject) => {
      this.cocuk = execFile(
        process.execPath,
        args,
        { timeout: 60_000, windowsHide: true, maxBuffer: 1024 * 1024 },
        (error, stdout) => {
          if (error) reject(new Error('bütçe betiği çalıştırılamadı', { cause: error }));
          else resolve(stdout);
        },
      );
    }).then((stdout) => {
      const cozum = butceCiktisiniCoz(stdout);
      if (this.kapali) return cozum;
      this.guncelLimitler = {
        ...this.guncelLimitler,
        ...(cozum.gpt ? { gpt: cozum.gpt } : {}),
        ...(cozum.gemini ? { gemini: cozum.gemini } : {}),
      };
      if (cozum.plan) {
        this.guncelPlan = cozum.plan;
        this.planZamani = Date.now();
      }
      this.degisiklikBildir();
      return cozum;
    }).finally(() => {
      this.cocuk = undefined;
      this.butceCalismasi = undefined;
    });
    return this.butceCalismasi;
  }

  private degisiklikBildir(): void {
    this.sifirlanmayiPlanla();
    const imza = JSON.stringify({ l: this.limitler(), p: this.plan() });
    if (imza !== this.sonImza) {
      this.sonImza = imza;
      this.secenek.onChange();
    }
  }
}
