import { readdirSync } from 'node:fs';
import path from 'node:path';
import type {
  Ajan,
  AliceOnay,
  BekleyenKarar,
  Durum,
  HaftaOzeti,
  HaftaSonucu,
  Is,
  IsDurumu,
  Limit,
  Plan,
  ProjeKarti,
  SunucuMesaji,
  Uyari,
  ProjeGrupGorunumu,
} from '../shared/model.ts';
import type { Config } from './config.ts';
import { Gecisler } from './gecis.ts';
import { DURUM_ETKINLIK_SINIRI, tekSatir } from './kaynaklar/etkinlik.ts';
import { DIGER_GRUP, projeKartlariOlustur, yolAnahtari, type ProjeGrupTanimi, type ProjeZamanGirdisi } from './proje.ts';
import { isOturumuSurdurulebilir, VARSAYILAN_MODEL, type JobRecord } from './runner/jobs.ts';
import {
  SURUM_UYARI_SURESI_MS,
  type SaglikDurumKaydi,
  type SaglikSonuc,
} from './saglik.ts';

export const SERIT_UYARI_PENCERE_MS = 2 * 3_600_000;

const AJAN_ADI: Record<Ajan, string> = {
  claude: 'Claude',
  gpt: 'GPT',
  gemini: 'Gemini',
};

export interface DurumKaynaklari {
  config: Pick<Config, 'projeKokleri' | 'bitenSaat'> & Partial<Pick<Config, 'projeGruplari'>>;
  baskanlar: () => JobRecord[];
  baskanCanliMi: (id: string) => boolean;
  /** JobManager'ın güncel bekleyen soru/izin/plan kayıtları (her yayında tam geçmişi kopyalamamak için). */
  baskanBekleyenler?: () => BekleyenKarar[];
  defterIsleri: () => Is[];
  /** Pencereden çıkmış, son 7 günde bitmiş defter işleri. */
  defterEskiIsler?: () => Is[];
  oturumIsleri: () => Is[];
  hariciBekleyenler?: (simdi: number) => BekleyenKarar[];
  aliceOnaylari?: (simdi: number) => AliceOnay[];
  limitler: () => Partial<Record<Ajan, Limit>>;
  plan: () => Plan | undefined;
  saglik?: () => SaglikDurumKaydi | SaglikSonuc | undefined;
  listeUyarisi?: () => Uyari | undefined;
  /** Testler için klasör varlık kontrolü; verilmezse gerçek dosya sistemini kontrol eder. */
  klasorVarMi?: (yol: string) => boolean;
}

function baskanGorunenModel(model?: string): string {
  const temiz = model?.trim();
  if (!temiz || /fable/i.test(temiz)) return VARSAYILAN_MODEL;
  return temiz;
}

function baskanDurumu(job: JobRecord): IsDurumu {
  if (job.soru || job.bekleyenPlan || (job.bekleyenIzinSayisi ?? 0) > 0) return 'bekliyor';
  switch (job.state) {
    case 'starting':
    case 'running':
      return 'calisiyor';
    case 'idle':
      return 'bekliyor';
    case 'error':
      return 'hata';
    case 'closed':
      return 'kapali';
    case 'yarida':
      return 'yarida';
  }
}

function baskanIsi(job: JobRecord, canli: boolean): Is {
  const durum = baskanDurumu(job);
  const sonHareket = job.updatedAt ?? job.createdAt;
  const bitti = durum === 'kapali' || durum === 'hata' ? (job.endedAt ?? sonHareket) : undefined;
  return {
    id: job.id,
    ajan: job.ajan,
    tur: 'baskan',
    kaynak: job.kaynak ?? 'panel',
    model: job.ajan === 'claude' ? baskanGorunenModel(job.model) : job.model,
    ...(job.efor ? { efor: job.efor } : {}),
    ...(job.mod ? { mod: job.mod } : {}),
    ...(job.ajan === 'claude' && job.sessionId ? { sessionId: job.sessionId } : {}),
    ...(job.sira && job.sira > 0 ? { sira: job.sira } : {}),
    ...(job.baglam ? { baglam: job.baglam } : {}),
    ...(job.maliyet !== undefined ? { maliyet: job.maliyet } : {}),
    rol: job.ajan === 'claude' ? 'yonetim' : 'kod',
    gorev: job.title,
    proje: job.cwd,
    durum,
    basladi: job.createdAt,
    ...(bitti ? { bitti } : {}),
    sonHareket,
    etkinlik: job.etkinlik.slice(-DURUM_ETKINLIK_SINIRI),
    ...(job.soru ? { soru: job.soru } : {}),
    mesajAlir: isOturumuSurdurulebilir(job) || canli,
    ...(canli && job.kontrolNoktasi && !job.dogrudan && !job.yedek && job.state !== 'running' && job.state !== 'starting'
      ? { geriAlinabilir: true } : {}),
    ...(job.lastError ? { hata: job.lastError } : {}),
  };
}

// Panel oturumu kapatırken dosyaya son bir satır düşebilir; bu, terminalde yeniden başlama sayılmaz.
const KAPANIS_TOLERANS_MS = 5_000;

const oturumKimligi = (is: Is): string => is.sessionId ?? is.id.replace(/^oturum:/, '');
const isKapanisi = (job: JobRecord): number => Date.parse(job.endedAt ?? job.updatedAt ?? job.createdAt);
const isKapaliMi = (job: JobRecord): boolean => job.state === 'closed' || job.state === 'error';

/** Panelde kapalı, terminalde yeniden çalışan oturumlar: iş kimliği → terminal kaydı. Oturumun en son kapanan kartı seçilir. */
function terminaldeSurenler(
  joblar: readonly JobRecord[],
  oturumlar: ReadonlyMap<string, Is>,
  paneldeSurenler: ReadonlySet<string>,
): Map<string, Is> {
  const sonKart = new Map<string, JobRecord>();
  for (const job of joblar) {
    if (!job.sessionId || !isKapaliMi(job) || paneldeSurenler.has(job.sessionId)) continue;
    const onceki = sonKart.get(job.sessionId);
    if (!onceki || isKapanisi(job) >= isKapanisi(onceki)) sonKart.set(job.sessionId, job);
  }
  const sonuc = new Map<string, Is>();
  for (const [sid, job] of sonKart) {
    const terminal = oturumlar.get(sid);
    if (!terminal || terminal.durum === 'kapali') continue;
    if (Date.parse(terminal.sonHareket ?? terminal.basladi) > isKapanisi(job) + KAPANIS_TOLERANS_MS) sonuc.set(job.id, terminal);
  }
  return sonuc;
}

function aktifMi(durum: IsDurumu): boolean {
  return durum === 'calisiyor' || durum === 'bekliyor';
}

function isleriSirala(isler: Is[]): Is[] {
  return [...isler].sort((a, b) => {
    const aAktif = aktifMi(a.durum);
    const bAktif = aktifMi(b.durum);
    if (aAktif !== bAktif) return aAktif ? -1 : 1;
    if (aAktif) return b.basladi.localeCompare(a.basladi);
    const aSon = a.bitti ?? a.sonHareket ?? a.basladi;
    const bSon = b.bitti ?? b.sonHareket ?? b.basladi;
    return bSon.localeCompare(aSon);
  });
}

const YEDEK_ESLEME_BAS_TOLERANS_MS = 10_000;
const YEDEK_ESLEME_SON_TOLERANS_MS = 2 * 60_000;

/**
 * Şeritleri bağlı oldukları ana (başkan/oturum) kaydının kanonik `id` değerine eşler:
 * 1) Defterde `ana` varsa id veya sessionId üzerinden doğrudan eşler.
 * 2) Eski kayıtlarda `ana` yoksa şeridin `proje` (cwd) ve `basladi` zamanını,
 *    aynı cwd'de o an çalışan oturum/başkan kaydıyla eşler.
 */
export function seritAnaEsle(seritler: Is[], anaAdaylari: Is[], simdi: number): Is[] {
  const idHarita = new Map<string, Is>();
  const sessionHarita = new Map<string, Is>();
  const projeHarita = new Map<string, Is[]>();

  for (const ana of anaAdaylari) {
    idHarita.set(ana.id, ana);
    if (ana.sessionId && (!sessionHarita.has(ana.sessionId) || ana.tur === 'baskan')) {
      sessionHarita.set(ana.sessionId, ana);
    }
    if (ana.proje) {
      const yol = yolAnahtari(ana.proje);
      const liste = projeHarita.get(yol);
      if (liste) liste.push(ana);
      else projeHarita.set(yol, [ana]);
    }
  }

  return seritler.map((serit) => {
    if (serit.ana) {
      const bulunan = idHarita.get(serit.ana)
        ?? sessionHarita.get(serit.ana)
        ?? idHarita.get(`oturum:${serit.ana}`);
      return { ...serit, ana: bulunan?.id ?? serit.ana, anaKaynak: serit.anaKaynak ?? 'kayit' };
    }

    if (!serit.proje) return serit;
    const adaylar = projeHarita.get(yolAnahtari(serit.proje));
    if (!adaylar || adaylar.length === 0) return serit;

    const sBas = Date.parse(serit.basladi);
    if (!Number.isFinite(sBas)) return serit;

    const uygunlar: { ana: Is; aktif: boolean; calisiyor: boolean; sonMs: number; basMs: number }[] = [];
    for (const ana of adaylar) {
      const pBas = Date.parse(ana.basladi);
      const hamSon = Date.parse(ana.bitti ?? ana.sonHareket ?? ana.basladi);
      if (!Number.isFinite(pBas) || !Number.isFinite(hamSon)) continue;
      const aktif = aktifMi(ana.durum);
      const pSon = aktif ? Math.max(simdi, hamSon) : hamSon;
      if (pBas <= sBas + YEDEK_ESLEME_BAS_TOLERANS_MS && sBas <= pSon + YEDEK_ESLEME_SON_TOLERANS_MS) {
        uygunlar.push({
          ana,
          aktif,
          calisiyor: ana.durum === 'calisiyor',
          sonMs: hamSon,
          basMs: pBas,
        });
      }
    }

    if (uygunlar.length === 0) return serit;
    uygunlar.sort((a, b) => {
      if (a.aktif !== b.aktif) return a.aktif ? -1 : 1;
      if (a.calisiyor !== b.calisiyor) return a.calisiyor ? -1 : 1;
      if (a.sonMs !== b.sonMs) return b.sonMs - a.sonMs;
      return b.basMs - a.basMs;
    });
    return { ...serit, ana: uygunlar[0]!.ana.id, anaKaynak: 'tahmin' };
  });
}

/** Panelin bölüm listesi: kullanıcı grupları (kapalılar sonda), ardından kalanlar. */
export function projeGrupGorunumu(gruplar: readonly ProjeGrupTanimi[] = []): ProjeGrupGorunumu[] {
  const acik = gruplar.filter((g) => !g.kapali).map(({ id, ad }) => ({ id, ad }));
  const kapali = gruplar.filter((g) => g.kapali).map(({ id, ad }) => ({ id, ad, kapali: true }));
  return [...acik, { id: DIGER_GRUP, ad: gruplar.length ? 'Diğer' : 'Tüm projeler' }, ...kapali];
}

const PROJE_KOK_ONBELLEK_MS = 30_000;

function projeKokAltlariniOku(projeKokleri: readonly string[]): string[] {
  const kokAltlar: string[] = [];
  for (const kok of projeKokleri) {
    let girdiler;
    try {
      girdiler = readdirSync(kok, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const g of girdiler) {
      if (!g.isDirectory()) continue;
      if (g.name.startsWith('.') || g.name.startsWith('_')) continue;
      kokAltlar.push(path.join(kok, g.name));
    }
  }
  kokAltlar.sort((a, b) => a.localeCompare(b, 'tr-TR'));
  return kokAltlar;
}

function projeleriDerle(
  isler: readonly Is[],
  baskanKayitlari: readonly JobRecord[],
  oturumIsleri: readonly Is[],
  projeKokleri: readonly string[],
  klasorVarMi?: (yol: string) => boolean,
  acilanProjeler: readonly string[] = [],
  gruplar: readonly ProjeGrupTanimi[] = [],
  kokAltlar?: readonly string[],
): { projeler: string[]; projeKartlari: ProjeKarti[] } {
  const adaylar: string[] = [];

  // Önce işlerde görülen projeler (son kullanılan önce).
  const isZamani = (is: Is) => is.sonHareket ?? is.bitti ?? is.basladi;
  const siraliIsler = [...isler].sort((a, b) => isZamani(b).localeCompare(isZamani(a)));
  for (const is of siraliIsler) {
    if (is.proje) adaylar.push(is.proje);
  }

  // BitenSaat penceresinden çıkmış başkan kayıtlarının mevcut proje klasörleri de korunur.
  const siraliBaskanlar = [...baskanKayitlari].sort((a, b) =>
    (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
  );
  for (const job of siraliBaskanlar) {
    if (job.cwd) adaylar.push(job.cwd);
  }

  // Sonra projeKokleri'nin birinci düzey alt klasörleri ('.' ve '_' hariç).
  const altlar = kokAltlar ?? projeKokAltlariniOku(projeKokleri);
  for (const alt of altlar) adaylar.push(alt);

  const zamanKaynaklari: ProjeZamanGirdisi[] = [];
  for (const job of baskanKayitlari) {
    if (job.cwd && job.createdAt) {
      zamanKaynaklari.push({ proje: job.cwd, basladi: job.createdAt });
    }
  }
  for (const is of oturumIsleri) {
    if (is.proje && is.basladi) {
      zamanKaynaklari.push({ proje: is.proje, basladi: is.basladi });
    }
  }

  return projeKartlariOlustur(adaylar, zamanKaynaklari, klasorVarMi, acilanProjeler, gruplar);
}

function limitSifirZamani(limit: Limit | undefined): string | undefined {
  if (!limit) return undefined;
  // İkisi de doluysa iş ancak geç açılanla başlar.
  const dolu = [limit.bes.kullanilan >= 95 && limit.bes.sifir, limit.hafta.kullanilan >= 90 && limit.hafta.sifir]
    .filter((s): s is string => Boolean(s)).sort((a, b) => Date.parse(b) - Date.parse(a));
  const sifir = dolu[0] ?? limit.bes.sifir ?? limit.hafta.sifir;
  if (!sifir || !Number.isFinite(Date.parse(sifir))) return undefined;
  return sifir;
}

function limitAcilisMetni(limit: Limit | undefined, simdi: number): string | undefined {
  const sifir = limitSifirZamani(limit);
  if (!sifir) return undefined;
  const sifirMs = Date.parse(sifir);
  if (!Number.isFinite(sifirMs) || sifirMs <= simdi) return undefined;

  const kalanDk = Math.max(1, Math.round((sifirMs - simdi) / 60_000));
  if (kalanDk < 60) return `${kalanDk} dk sonra açılır`;
  if (kalanDk < 24 * 60) {
    const sa = Math.floor(kalanDk / 60);
    const dk = kalanDk % 60;
    return dk > 0 ? `${sa} sa ${dk} dk sonra açılır` : `${sa} sa sonra açılır`;
  }
  const gun = Math.floor(kalanDk / (24 * 60));
  return `${gun} gün sonra açılır`;
}

/** Uyarıda görünen limit cümlesi: ürün adı ve gündelik söz, kod ve mod adı yok. */
function limitMetni(ajan: Ajan, limit: Limit | undefined, hal: string, simdi: number): string {
  const not = limit?.not?.trim();
  if (not) return not.replace(/\bNeon\b/gu, AJAN_ADI.gemini);
  return [`${AJAN_ADI[ajan]} limiti ${hal}`, limitAcilisMetni(limit, simdi)].filter(Boolean).join(', ');
}

const HAFTA_MS = 7 * 24 * 3_600_000;
const HAFTA_BASARISIZ_SINIRI = 20;

function haftaSonucu(is: Is): HaftaSonucu {
  if (is.durum === 'kota' || is.cikis === 9) return 'limit';
  if (is.durum === 'tamam' || is.durum === 'durduruldu') return is.durum;
  return is.durum === 'hata' || is.durum === 'ihlal' || is.durum === 'yarida' ? 'sorunlu' : 'diger';
}

function haftaOzetiCikar(eskiler: readonly Is[]): HaftaOzeti {
  const gunler = new Map<string, HaftaOzeti['gunler'][number]>();
  const basarisizlar: Is[] = [];
  const bitis = (is: Is) => is.bitti ?? is.sonHareket ?? is.basladi;
  for (const is of eskiler) {
    const t = new Date(bitis(is));
    if (!Number.isFinite(t.getTime())) continue;
    const gun = [t.getFullYear(), t.getMonth() + 1, t.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const ajan: Ajan = is.ajan;
    const sonuc = haftaSonucu(is);
    const anahtar = `${gun}|${ajan}|${sonuc}`;
    const kayit = gunler.get(anahtar);
    if (kayit) kayit.adet++;
    else gunler.set(anahtar, { gun, ajan, sonuc, adet: 1 });
    if (sonuc === 'sorunlu') basarisizlar.push(is);
  }
  basarisizlar.sort((a, b) => Date.parse(bitis(b)) - Date.parse(bitis(a)));
  return {
    gunler: [...gunler.values()].sort((a, b) => a.gun.localeCompare(b.gun) || a.ajan.localeCompare(b.ajan)),
    basarisizlar: basarisizlar.slice(0, HAFTA_BASARISIZ_SINIRI).map((is) => ({
      id: is.id, ajan: is.ajan, tur: is.tur, model: is.model, gorev: is.gorev, proje: is.proje, durum: is.durum,
      basladi: is.basladi, bitti: bitis(is), ozet: is.ozet, hata: is.hata, cikis: is.cikis,
    })),
  };
}

function bekleyenlerUret(
  baskanKayitlari: readonly JobRecord[],
  baskanBekleyenler: (() => BekleyenKarar[]) | undefined,
  hariciler: readonly BekleyenKarar[],
  canliBaskanSessionlari: ReadonlySet<string>,
  oturumlar: readonly Is[],
): BekleyenKarar[] {
  const sonuc: BekleyenKarar[] = [];
  const gorulen = new Set<string>();

  if (baskanBekleyenler) {
    for (const b of baskanBekleyenler()) {
      if (gorulen.has(b.id)) continue;
      gorulen.add(b.id);
      sonuc.push(b);
    }
  } else {
    for (const job of baskanKayitlari) {
      if (job.state === 'closed' || job.state === 'error') continue;

      if (job.soru) {
        const soruMetinleri = job.soru.sorular
          .map((s) => (s.question || s.header || '').trim())
          .filter(Boolean);
        const ilk = soruMetinleri[0] ?? 'Soru';
        if (!gorulen.has(job.soru.id)) {
          gorulen.add(job.soru.id);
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

      for (const ev of job.etkinlik) {
        if (ev.tur === 'izin' && ev.izin?.durum === 'bekliyor') {
          if (gorulen.has(ev.id)) continue;
          gorulen.add(ev.id);
          const baslikHam = ev.arac
            ? (ev.arac.ozet ? `${ev.arac.ad}: ${ev.arac.ozet}` : ev.arac.ad)
            : ev.metin;
          sonuc.push({
            id: ev.id,
            isId: job.id,
            tur: 'izin',
            baslik: tekSatir(baslikHam || 'İzin onayı', 80),
            proje: job.cwd,
            ajan: 'claude',
            ilkT: ev.t,
            ozet: tekSatir(ev.arac?.ozet || ev.metin || baslikHam || 'İzin onayı', 200),
          });
        } else if (ev.tur === 'plan' && ev.plan?.durum === 'bekliyor') {
          if (gorulen.has(ev.id)) continue;
          gorulen.add(ev.id);
          sonuc.push({
            id: ev.id,
            isId: job.id,
            tur: 'plan',
            baslik: 'Plan onayı',
            proje: job.cwd,
            ajan: 'claude',
            ilkT: ev.t,
            ozet: tekSatir(ev.metin || ev.plan.metin || 'Plan onayı', 200),
          });
        }
      }
    }
  }

  const oturumIdleri = new Map(hariciler.length ? oturumlar.map((is) => [oturumKimligi(is), is.id]) : []);
  for (const h of hariciler) {
    if (gorulen.has(h.id)) continue;
    let karar = h;
    if (h.id.startsWith('harici:')) {
      const sid = h.id.split(':')[1];
      if (sid && canliBaskanSessionlari.has(sid)) continue;
      // Oturum okuyucusu isId'yi boş bırakır. Yalnız birebir kayıt varsa bağla.
      const isId = sid && oturumIdleri.get(sid);
      if (isId && !h.isId) karar = { ...h, isId };
    }
    gorulen.add(h.id);
    sonuc.push(karar);
  }

  // Eskiden yeniye sırala.
  sonuc.sort((a, b) => {
    const ta = Date.parse(a.ilkT);
    const tb = Date.parse(b.ilkT);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
    const cmp = a.ilkT.localeCompare(b.ilkT);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
  return sonuc;
}

function seritKisaSebep(is: Is): string {
  if (is.ozet?.trim()) return tekSatir(is.ozet, 120);
  if (is.hata?.trim()) return tekSatir(is.hata, 120);
  if (is.durum === 'ihlal') return 'yetki alanı ihlali';
  if (is.durum === 'yarida') return 'yarıda kesildi';
  if (is.cikis === 9) return 'kullanım limiti doldu';
  return 'iş hata verip durdu';
}

function seritBaslik(is: Is): string {
  const ham = is.gorev?.replace(/\s+/g, ' ').trim();
  if (!ham || ham === is.id) return is.id.slice(0, 8);
  return ham.length <= 50 ? ham : `${ham.slice(0, 50).trimEnd()}…`;
}

function kesintiBaslangiciAl(
  kesintiHaritasi: Map<Ajan, string>,
  ajan: Ajan,
  yedekIso: string,
): string {
  const mevcut = kesintiHaritasi.get(ajan);
  if (mevcut) return mevcut;
  kesintiHaritasi.set(ajan, yedekIso);
  return yedekIso;
}

function uyarilarUret(
  defterIsleri: readonly Is[],
  limitler: Partial<Record<Ajan, Limit>>,
  simdi: number,
  kesintiBaslangic: Map<Ajan, string>,
  saglik?: SaglikDurumKaydi | SaglikSonuc,
  listeUyarisi?: Uyari,
): Uyari[] {
  const sonuc: Uyari[] = listeUyarisi ? [listeUyarisi] : [];
  const sonTamamMs: Partial<Record<Ajan, number>> = {};
  const sonKotaKaydi: Partial<Record<'gpt' | 'gemini', { is: Is; refIso: string; refMs: number }>> = {};

  for (const is of defterIsleri) {
    const ajan = is.ajan;
    const refIso = is.bitti ?? is.sonHareket ?? is.basladi;
    const refMs = Date.parse(refIso);

    if (is.durum === 'tamam' && Number.isFinite(refMs)) {
      const mevcut = sonTamamMs[ajan];
      if (mevcut === undefined || refMs > mevcut) {
        sonTamamMs[ajan] = refMs;
      }
      continue;
    }

    const kotaMi = is.durum === 'kota' || is.cikis === 9;
    if (!kotaMi && is.durum !== 'hata' && is.durum !== 'ihlal' && is.durum !== 'yarida') continue;
    if (!Number.isFinite(refMs) || simdi - refMs > SERIT_UYARI_PENCERE_MS) continue;

    if (kotaMi) {
      if (ajan === 'gpt' || ajan === 'gemini') {
        const onceki = sonKotaKaydi[ajan];
        if (!onceki || refMs > onceki.refMs) {
          sonKotaKaydi[ajan] = { is, refIso, refMs };
        }
      }
      continue;
    }

    sonuc.push({
      id: `serit:${is.id}`,
      tur: 'serit-basarisiz',
      ajan,
      metin: `${AJAN_ADI[ajan]} işi “${seritBaslik(is)}” başarısız: ${seritKisaSebep(is)}`,
      t: refIso,
      isId: is.id,
    });
  }

  const simdiIso = new Date(simdi).toISOString();

  const claudeLimit = limitler.claude;
  if (claudeLimit && (claudeLimit.mod === 'SIKI' || claudeLimit.mod === 'DUR')) {
    const acilis = limitAcilisMetni(claudeLimit, simdi);
    const metin = limitMetni('claude', claudeLimit, claudeLimit.mod === 'DUR' ? 'doldu' : 'azaldı', simdi);
    const kimlikZaman = limitSifirZamani(claudeLimit)
      ?? kesintiBaslangiciAl(kesintiBaslangic, 'claude', claudeLimit.okundu || simdiIso);
    sonuc.push({
      id: `limit:claude:${kimlikZaman}`,
      tur: 'limit',
      ajan: 'claude',
      metin,
      t: claudeLimit.okundu || simdiIso,
    });
  } else {
    kesintiBaslangic.delete('claude');
  }

  for (const ajan of ['gpt', 'gemini'] as const) {
    const lim = limitler[ajan];
    if (lim && lim.mod === 'DUR') {
      const metin = limitMetni(ajan, lim, 'doldu', simdi);
      const kimlikZaman = limitSifirZamani(lim)
        ?? kesintiBaslangiciAl(kesintiBaslangic, ajan, lim.okundu || simdiIso);
      sonuc.push({
        id: `limit:${ajan}:${kimlikZaman}`,
        tur: 'limit',
        ajan,
        metin,
        t: lim.okundu || simdiIso,
      });
      continue;
    }

    kesintiBaslangic.delete(ajan);

    const kota = sonKotaKaydi[ajan];
    const tamamMs = sonTamamMs[ajan];
    if (kota && (tamamMs === undefined || kota.refMs > tamamMs)) {
      const metin = limitMetni(ajan, lim, 'doldu', simdi);
      sonuc.push({
        id: `limit:${ajan}:${kota.refIso}`,
        tur: 'limit',
        ajan,
        metin,
        t: kota.refIso,
        isId: kota.is.id,
      });
    }
  }

  if (saglik) {
    for (const kontrol of saglik.kontroller) {
      if (kontrol.durum === 'tamam') continue;
      const tespitZamani = 'tespitZamani' in kontrol && typeof kontrol.tespitZamani === 'string'
        ? kontrol.tespitZamani
        : saglik.zaman;
      const t = tespitZamani || simdiIso;
      if (kontrol.durum === 'uyari' && kontrol.ad.startsWith('surum:')) {
        const refMs = Date.parse(t);
        if (Number.isFinite(refMs) && simdi - refMs >= SURUM_UYARI_SURESI_MS) continue;
      }
      sonuc.push({
        id: `saglik:${kontrol.ad}`,
        tur: 'saglik',
        metin: kontrol.metin,
        t,
      });
    }
  }

  sonuc.sort((a, b) => {
    const cmp = b.t.localeCompare(a.t);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
  return sonuc;
}

/**
 * Tüm kaynaklardan tek `Durum` üretir ve değişiklikleri WebSocket abonelerine
 * aynı tik içinde tek mikro-görevde birleştirerek (imza değiştiyse) anında yayınlar.
 */
export class DurumMerkezi {
  private readonly aboneler = new Set<(mesaj: SunucuMesaji) => void>();
  private readonly acilanProjeler = new Set<string>();
  private readonly limitKesintiBaslangic = new Map<Ajan, string>();
  private readonly gecisler = new Gecisler();
  private kokAltOnbellek?: { anahtar: string; an: number; altlar: string[] };
  private planlandi = false;
  private sonImza = '';
  private terminalIsleri = new Map<string, string>();
  private kapali = false;

  constructor(private readonly kaynaklar: DurumKaynaklari) {}

  projeEkle(yol: string): void {
    this.acilanProjeler.add(yol);
    this.kokAltOnbellek = undefined;
    this.bildir();
  }

  private kokAltlariniOku(simdi: number): string[] {
    const kokler = this.kaynaklar.config.projeKokleri;
    if (kokler.length === 0) return [];
    const anahtar = kokler.join('\0');
    const mevcut = this.kokAltOnbellek;
    if (mevcut && mevcut.anahtar === anahtar && simdi >= mevcut.an && simdi - mevcut.an < PROJE_KOK_ONBELLEK_MS) {
      return mevcut.altlar;
    }
    const altlar = projeKokAltlariniOku(kokler);
    this.kokAltOnbellek = { anahtar, an: simdi, altlar };
    return altlar;
  }

  /** Kart panelde kapalı ama oturum terminalde sürüyorsa oturum kimliği: akış oradan okunur. */
  terminaldeSurenOturum(isId: string): string | undefined {
    return this.terminalIsleri.get(isId);
  }

  private isleriOku(simdi: number) {
    const baskanKayitlari = this.kaynaklar.baskanlar();
    const baskanSessionlari = new Set<string>();
    const canliBaskanSessionlari = new Set<string>();
    const esikMs = this.kaynaklar.config.bitenSaat * 3_600_000;

    const tumOturumlar = this.kaynaklar.oturumIsleri();
    for (const job of baskanKayitlari) {
      if (!job.sessionId) continue;
      baskanSessionlari.add(job.sessionId);
      if (!isKapaliMi(job)) canliBaskanSessionlari.add(job.sessionId);
    }
    const surenler = terminaldeSurenler(
      baskanKayitlari, new Map(tumOturumlar.map((is) => [oturumKimligi(is), is])), canliBaskanSessionlari,
    );
    const surenSessionlar = new Set([...surenler.values()].map(oturumKimligi));
    this.terminalIsleri = new Map([...surenler].map(([id, is]) => [id, oturumKimligi(is)]));

    const baskanIsleri: Is[] = [];
    const tasinanlar: Is[] = [];
    const eskiler = [...(this.kaynaklar.defterEskiIsler?.() ?? [])];
    for (const job of baskanKayitlari) {
      const terminal = surenler.get(job.id);
      if (terminal) {
        tasinanlar.push({ ...terminal, id: job.id, gorev: job.title });
        continue;
      }
      if (job.sessionId && surenSessionlar.has(job.sessionId)) continue; // Aynı oturumun daha eski kapalı kartı.
      const is = baskanIsi(job, this.kaynaklar.baskanCanliMi(job.id));
      if (!aktifMi(is.durum)) {
        const refMs = Date.parse(is.bitti ?? is.sonHareket ?? is.basladi);
        if (Number.isFinite(refMs) && simdi - refMs > esikMs) {
          if (simdi - refMs <= HAFTA_MS) eskiler.push(is);
          continue;
        }
      }
      baskanIsleri.push(is);
    }

    baskanIsleri.push(...tasinanlar);

    const oturumIsleri = tumOturumlar.filter((is) => !baskanSessionlari.has(oturumKimligi(is)));
    const defterIsleri = seritAnaEsle(
      this.kaynaklar.defterIsleri().map((is) => {
        return is.tur === 'serit' ? { ...is, kaynak: 'serit' } : is;
      }),
      [...baskanIsleri, ...oturumIsleri],
      simdi,
    );

    const bekleyenler = bekleyenlerUret(
      baskanKayitlari,
      this.kaynaklar.baskanBekleyenler,
      this.kaynaklar.hariciBekleyenler?.(simdi) ?? [],
      canliBaskanSessionlari,
      [...oturumIsleri, ...tasinanlar],
    );
    const izlenen = this.gecisler.izle([...baskanIsleri, ...defterIsleri, ...oturumIsleri], bekleyenler, simdi);
    return { izlenen, bekleyenler, baskanKayitlari, defterIsleri, oturumIsleri, eskiler };
  }

  anlik(simdi = Date.now()): Durum {
    const { izlenen, bekleyenler, baskanKayitlari, defterIsleri, oturumIsleri, eskiler } = this.isleriOku(simdi);
    const isler = isleriSirala(izlenen);

    const sayac: Record<Ajan, number> = { claude: 0, gpt: 0, gemini: 0 };
    for (const is of isler) {
      if (is.durum === 'calisiyor') sayac[is.ajan]++;
    }

    const limitler = this.kaynaklar.limitler();
    const plan = this.kaynaklar.plan();
    const uyarilar = uyarilarUret(
      defterIsleri,
      limitler,
      simdi,
      this.limitKesintiBaslangic,
      this.kaynaklar.saglik?.(),
      this.kaynaklar.listeUyarisi?.(),
    );
    const aliceOnaylari = this.kaynaklar.aliceOnaylari?.(simdi) ?? [];

    const { projeler, projeKartlari } = projeleriDerle(
      isler,
      baskanKayitlari,
      oturumIsleri,
      this.kaynaklar.config.projeKokleri,
      this.kaynaklar.klasorVarMi,
      [...this.acilanProjeler],
      this.kaynaklar.config.projeGruplari,
      this.kokAltlariniOku(simdi),
    );
    const projeGruplari = projeGrupGorunumu(this.kaynaklar.config.projeGruplari);

    return {
      t: new Date(simdi).toISOString(),
      sayac,
      limitler,
      ...(plan ? { plan } : {}),
      isler,
      projeler,
      projeKartlari,
      projeGruplari,
      bekleyenler,
      hafta: haftaOzetiCikar(eskiler),
      uyarilar,
      aliceOnaylari,
    };
  }

  /** Yeni bağlanan istemciye hemen tam durum yollar; abonelikten çıkma işlevi döner. */
  aboneOl(gonder: (mesaj: SunucuMesaji) => void): () => void {
    this.aboneler.add(gonder);
    const durum = this.anlik();
    if (this.aboneler.size === 1) {
      this.sonImza = this.durumImzasi(durum);
    }
    gonder({ tip: 'durum', durum });
    return () => {
      this.aboneler.delete(gonder);
      if (this.aboneler.size === 0) {
        this.sonImza = '';
      }
    };
  }

  /** Kaynaklardan biri değiştiğinde çağrılır: aynı tikteki çağrıları tek mikro-görevde toplar. */
  bildir(): void {
    if (this.kapali || this.planlandi) return;
    this.planlandi = true;
    queueMicrotask(() => {
      this.planlandi = false;
      // Panel kapalıyken de geçişleri izle, proje ve limit taraması yapma.
      if (!this.kapali && !this.aboneler.size) this.isleriOku(Date.now());
      else this.yayinla();
    });
  }

  /** Akış olaylarını (`akis`, `akis-parca`) gecikmesiz olarak tüm WebSocket abonelerine yollar. */
  olayYayinla(mesaj: Exclude<SunucuMesaji, { tip: 'durum' }>): void {
    if (this.kapali || this.aboneler.size === 0) return;
    for (const gonder of this.aboneler) {
      try {
        gonder(mesaj);
      } catch {
        // Kapanan soket aboneliği close olayında temizlenir.
      }
    }
  }

  kapat(): void {
    this.kapali = true;
    this.planlandi = false;
    this.sonImza = '';
    this.kokAltOnbellek = undefined;
    this.limitKesintiBaslangic.clear();
    this.aboneler.clear();
  }

  private durumImzasi(durum: Durum): string {
    return JSON.stringify({
      sayac: durum.sayac,
      limitler: durum.limitler,
      plan: durum.plan,
      isler: durum.isler,
      projeler: durum.projeler,
      projeKartlari: durum.projeKartlari,
      projeGruplari: durum.projeGruplari,
      bekleyenler: durum.bekleyenler,
      hafta: durum.hafta,
      uyarilar: durum.uyarilar,
      aliceOnaylari: durum.aliceOnaylari,
    });
  }

  private yayinla(): void {
    if (this.kapali || this.aboneler.size === 0) return;
    const durum = this.anlik();
    const imza = this.durumImzasi(durum);
    if (imza === this.sonImza) return;
    this.sonImza = imza;
    const mesaj: SunucuMesaji = { tip: 'durum', durum };
    for (const gonder of this.aboneler) {
      try {
        gonder(mesaj);
      } catch {
        // Kapanan soket aboneliği close olayında temizlenir.
      }
    }
  }
}
