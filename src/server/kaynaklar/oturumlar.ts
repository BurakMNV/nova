import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
  watch,
  type FSWatcher,
  type Stats,
} from 'node:fs';
import path from 'node:path';
import type { BekleyenKarar, Etkinlik, Is, OturumOzet } from '../../shared/model.ts';
import type { BostaIzleyici } from '../bosta.ts';
import { VARSAYILAN_MODEL } from '../modeller.ts';
import type { JobRecord } from '../runner/jobs.ts';
import {
  aracGirdisi,
  aracIpucu,
  aracOzeti,
  blokMetni,
  ciktiKes,
  DURUM_ETKINLIK_SINIRI,
  dusunceKes,
  etkinlikDisaAktar,
  etkinlikGuncelleVeyaEkle,
  farkUret,
  hataMetni,
  planBilgisiOlustur,
  tamMetin,
  tekSatir,
  todoCevir,
} from './etkinlik.ts';
import { TODO_OLAY_ID } from '../runner/olay.ts';
import { pidYasiyorMu } from './defter.ts';

const KUYRUK_AZAMI_BAYT = 256 * 1024;
const BAS_OKUMASI_BAYT = 16 * 1024;
const OZET_BAS_BAYT = 256 * 1024;
const OZET_SON_BAYT = 64 * 1024;
const SAYIM_TAMPON_BAYT = 64 * 1024;
const SAYIM_ORTUSME_BAYT = 48;
const TAM_OKUMASI_AZAMI_BAYT = 16 * 1024 * 1024;
const CALISIYOR_ESIK_MS = 2 * 60_000;
export const HARICI_BEKLEYEN_ESIK_MS = 30 * 60_000;
const YEDEK_TARAMA_MS = 15_000;
const YEDEK_TARAMA_IZLEYICILI_MS = 60_000;
const IZLEME_DEBOUNCE_MS = 100;
const IZLEME_AZAMI_BEKLEME_MS = 200;

const BASLIK_KOMUT_DISI_ETIKETLER = [
  'local-command-stdout',
  'local-command-stderr',
  'local-command-caveat',
  'system-reminder',
  'bash-input',
  'bash-stdout',
  'bash-stderr',
  'task-notification',
  'side-sessions-event',
  'ci-monitor-event',
] as const;
const BASLIK_ETIKETLERI = [
  'command-message',
  'command-name',
  'command-args',
  ...BASLIK_KOMUT_DISI_ETIKETLER,
] as const;
const BASLIK_KOMUT_DISI_CIFT_RE = new RegExp(
  `<(${BASLIK_KOMUT_DISI_ETIKETLER.join('|')})(?:\\s[^>]*)?>[\\s\\S]*?<\\/\\1>`,
  'gi',
);
const BASLIK_ETIKET_DESENI = BASLIK_ETIKETLERI.join('|');
const BASLIK_CIFT_ETIKET_RE = new RegExp(
  `<(${BASLIK_ETIKET_DESENI})(?:\\s[^>]*)?>[\\s\\S]*?<\\/\\1>`,
  'gi',
);
const BASLIK_ACIK_ETIKET_RE = new RegExp(
  `<(${BASLIK_ETIKET_DESENI})(?:\\s[^>]*)?>[\\s\\S]*$`,
  'i',
);
const BASLIK_KAPAMA_ETIKET_RE = new RegExp(
  `<\\/(${BASLIK_ETIKET_DESENI})>`,
  'gi',
);
const BASLIK_BASI_ETIKET_RE = new RegExp(
  `^<(${BASLIK_ETIKET_DESENI})(?:\\s|>|$)`,
  'i',
);
const KOMUT_BASI_RE = /^<(?:command-message|command-name|command-args)(?:\s|>)/i;
const COMMAND_NAME_RE = /<command-name(?:\s[^>]*)?>[\s\S]*?<\/command-name>/i;
const COMMAND_ARGS_RE = /<command-args(?:\s[^>]*)?>([\s\S]*?)<\/command-args>/i;
const BASLIK_ATLA_METIN_RE = /^(?:Caveat:\s*The messages below were generated|\[Request interrupted by user)/i;
const USER_TIP_RE = /(?:^|[^\\])"type"\s*:\s*"user"/;
const ASSISTANT_TIP_RE = /(?:^|[^\\])"type"\s*:\s*"assistant"/;
const IS_META_RE = /(?:^|[^\\])"isMeta"\s*:\s*true\b/;

export interface OturumDokumuSecenek {
  sessionId: string;
  basladiFallback: string;
  sonHareket: string;
  basladiIlkSatir?: string;
  customTitleIlkSatir?: string;
  simdi?: number;
  yarimIlkSatirAt?: boolean;
}

export interface OturumKaydi {
  sessionId: string;
  is: Is;
  hariciBekleyen?: BekleyenKarar;
}

interface HariciBekleyenDurumu {
  toolUseId: string;
  arac: 'AskUserQuestion' | 'ExitPlanMode';
  baslik: string;
  ozet: string;
  ilkT: string;
}

interface OturumDurumu {
  sessionId: string;
  cwd: string;
  model: string;
  sentetikModelGoruldu: boolean;
  ilkTimestamp?: string;
  sonOlay?: string;
  customTitle?: string;
  ilkOperatorMesaji: string;
  etkinlik: Etkinlik[];
  basladiFallback: string;
  tamMod: boolean;
  siraNo: number;
  /** İşlenen satırın uuid'si ve o satırda tür başına verilen sıra. */
  satirKimligi?: string;
  satirSayaci: Record<string, number>;
  efor?: string;
  mesajSayisi: number;
  sonAsistanMetni: string;
  turBitti: boolean;
  araclar: Map<string, Etkinlik>;
  todoAracIdleri: Set<string>;
  planAracIdleri: Set<string>;
  sonHariciBekleyen?: HariciBekleyenDurumu;
}

/** Operatörün yazmadığı, araç ya da kanca kaynaklı kullanıcı satırları. */
const OTOMATIK_MESAJ = /^(<|\[Request interrupted|Stop hook feedback|PreToolUse:|PostToolUse:|This session is being continued|Caveat:|\[SYSTEM NOTIFICATION|Base directory for this skill|Tool loaded\.|\[Image: (?:original|source)[^\]]*\]\s*$)/i;
const OTOMATIK_BASLIK_METIN = /^(Stop hook feedback|PreToolUse:|PostToolUse:|This session is being continued|\[SYSTEM NOTIFICATION|Base directory for this skill|Tool loaded\.)/i;

function ciftEtiketAyikla(metin: string, desen: RegExp): string {
  let guncel = metin;
  let onceki: string;
  do {
    onceki = guncel;
    guncel = guncel.replace(desen, ' ');
  } while (guncel !== onceki);
  return guncel;
}

/** Oturum başlığı adayından komut/sistem etiketlerini ve otomatik uyarıları ayıklar. */
export function baslikMetniTemizle(ham: string): string | undefined {
  let metin = ham.trim();
  if (!metin) return undefined;

  metin = ciftEtiketAyikla(metin, BASLIK_KOMUT_DISI_CIFT_RE).trim();
  if (!metin) return undefined;

  if (KOMUT_BASI_RE.test(metin) && COMMAND_NAME_RE.test(metin)) {
    const argsEslesme = COMMAND_ARGS_RE.exec(metin);
    if (!argsEslesme) return undefined;
    metin = argsEslesme[1]!.trim();
    if (!metin) return undefined;
  }

  metin = ciftEtiketAyikla(metin, BASLIK_CIFT_ETIKET_RE);
  metin = metin.replace(BASLIK_ACIK_ETIKET_RE, ' ').replace(BASLIK_KAPAMA_ETIKET_RE, ' ');
  metin = metin.replace(/\s+/g, ' ').trim();
  if (!metin || BASLIK_BASI_ETIKET_RE.test(metin) || BASLIK_ATLA_METIN_RE.test(metin)) {
    return undefined;
  }

  metin = metin.replace(/^\/orkestra\s+/i, '').trim();
  if (!metin || BASLIK_BASI_ETIKET_RE.test(metin) || BASLIK_ATLA_METIN_RE.test(metin)) {
    return undefined;
  }

  return metin;
}

function operatorBaslikAdayi(ham: string): string | undefined {
  const temiz = baslikMetniTemizle(ham);
  if (!temiz || OTOMATIK_BASLIK_METIN.test(temiz)) return undefined;
  return temiz;
}

function gercekOperatorMetni(ham: string): string | undefined {
  const temiz = ham.trim();
  if (!temiz || OTOMATIK_MESAJ.test(temiz)) return undefined;
  return temiz;
}

function yolAnahtari(yol: string): string {
  const cozulmus = path.resolve(yol);
  return process.platform === 'win32' ? cozulmus.toLowerCase() : cozulmus;
}

/** Claude Code'un `~/.claude/projects/<kod>` klasör kodlaması. */
export function projeKlasorKodu(proje: string): string {
  const norm = path.resolve(proje).replace(/[\\/]+$/, '').replace(/^[a-z]:/, (m) => m.toUpperCase());
  return norm.replace(/[^a-zA-Z0-9-]/g, '-');
}

function projeOturumKlasoruBul(claudeHome: string, proje: string): string | undefined {
  const projectsKok = path.join(claudeHome, 'projects');
  const kod = projeKlasorKodu(proje);
  const dogrudan = path.join(projectsKok, kod);
  if (existsSync(dogrudan)) return dogrudan;

  // Büyük/küçük harf farkı varsa (ör. sürücü harfi) eşleştir.
  try {
    const aranan = kod.toLowerCase();
    for (const g of readdirSync(projectsKok, { withFileTypes: true })) {
      if (g.isDirectory() && g.name.toLowerCase() === aranan) {
        return path.join(projectsKok, g.name);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Uzun cümleyi kelime sınırında kısaltır (kart ve çekirdek etiketine sığsın). */
export function kisaBaslik(metin: string, sinir = 64): string {
  const tek = metin.replace(/\s+/g, ' ').trim();
  if (tek.length <= sinir) return tek;
  const kes = tek.slice(0, sinir + 1);
  const bosluk = kes.lastIndexOf(' ');
  return (bosluk > sinir * 0.6 ? kes.slice(0, bosluk) : tek.slice(0, sinir)).replace(/[\s,.;:–-]+$/, '') + '…';
}

function yeniOturumDurumu(secenek: {
  sessionId: string;
  basladiFallback: string;
  ilkTimestamp?: string;
  customTitle?: string;
  tamMod: boolean;
}): OturumDurumu {
  return {
    sessionId: secenek.sessionId,
    cwd: '',
    model: '',
    sentetikModelGoruldu: false,
    ilkTimestamp: secenek.ilkTimestamp,
    customTitle: secenek.customTitle ? baslikMetniTemizle(secenek.customTitle) : undefined,
    ilkOperatorMesaji: '',
    etkinlik: [],
    basladiFallback: secenek.basladiFallback,
    tamMod: secenek.tamMod,
    siraNo: 0,
    satirSayaci: {},
    mesajSayisi: 0,
    sonAsistanMetni: '',
    turBitti: false,
    araclar: new Map(),
    todoAracIdleri: new Set(),
    planAracIdleri: new Set(),
  };
}

/**
 * Kimlik satırın kendi uuid'sinden gelir: canlı özet dosyanın yalnız sonunu, sohbet geçmişi tamamını okur;
 * sayaçla verilen kimlikler ikisinde farklı çıkıp aynı mesajı sohbette iki kez gösteriyordu.
 */
function sonrakiId(durum: OturumDurumu, onek: string): string {
  if (durum.satirKimligi) {
    const no = durum.satirSayaci[onek] = (durum.satirSayaci[onek] ?? 0) + 1;
    return `${onek}-${durum.satirKimligi}${no > 1 ? `-${no}` : ''}`;
  }
  durum.siraNo += 1;
  return `${onek}-${durum.siraNo}`;
}

function etkinlikKaydet(durum: OturumDurumu, yeni: Etkinlik): Etkinlik | undefined {
  const sinir = durum.tamMod ? 0 : DURUM_ETKINLIK_SINIRI;
  return etkinlikGuncelleVeyaEkle(durum.etkinlik, yeni, sinir);
}

function hariciSoruMetniCikar(girdi?: Record<string, unknown>): { baslik: string; ozet: string } {
  const sorular: string[] = [];
  if (Array.isArray(girdi?.questions)) {
    for (const q of girdi.questions) {
      if (!q || typeof q !== 'object') continue;
      const rec = q as Record<string, unknown>;
      const metin = typeof rec.question === 'string' && rec.question.trim()
        ? rec.question.trim()
        : (typeof rec.header === 'string' && rec.header.trim() ? rec.header.trim() : '');
      if (metin) sorular.push(metin);
    }
  } else if (typeof girdi?.question === 'string' && girdi.question.trim()) {
    sorular.push(girdi.question.trim());
  }
  const ilk = sorular[0] ?? 'Soru';
  return {
    baslik: tekSatir(ilk, 80),
    ozet: tekSatir(sorular.join(' · ') || ilk, 200),
  };
}

function hariciBekleyenOlustur(
  durum: OturumDurumu,
  sonHareketMs: number,
  simdi: number,
): BekleyenKarar | undefined {
  const hb = durum.sonHariciBekleyen;
  if (!durum.sessionId || !hb) return undefined;
  if (!Number.isFinite(sonHareketMs) || simdi - sonHareketMs >= HARICI_BEKLEYEN_ESIK_MS) {
    return undefined;
  }
  return {
    id: `harici:${durum.sessionId}:${hb.toolUseId}`,
    isId: '',
    tur: 'harici',
    baslik: hb.baslik,
    proje: durum.cwd,
    ajan: 'claude',
    ilkT: hb.ilkT,
    ozet: hb.ozet,
  };
}

function satirNesnesiIsle(durum: OturumDurumu, parsed: unknown, sonHareket: string): void {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const row = parsed as Record<string, unknown>;
  durum.satirKimligi = typeof row.uuid === 'string' && row.uuid ? row.uuid : undefined;
  durum.satirSayaci = {};
  if (typeof row.effort === 'string' && row.effort && row.isSidechain !== true) durum.efor = row.effort;

  if (typeof row.sessionId === 'string' && row.sessionId) {
    durum.sessionId = row.sessionId;
  }
  if (typeof row.cwd === 'string' && row.cwd) {
    durum.cwd = row.cwd;
  }
  const t = typeof row.timestamp === 'string' && row.timestamp ? row.timestamp : undefined;
  if (!durum.ilkTimestamp && t) {
    durum.ilkTimestamp = t;
  }
  if (t) {
    const tMs = Date.parse(t);
    if (Number.isFinite(tMs)) {
      const mevcutMs = durum.sonOlay ? Date.parse(durum.sonOlay) : Number.NEGATIVE_INFINITY;
      if (tMs > mevcutMs) durum.sonOlay = t;
    }
  }
  if (row.type === 'custom-title' && typeof row.customTitle === 'string') {
    const temizBaslik = baslikMetniTemizle(row.customTitle);
    if (temizBaslik) durum.customTitle = temizBaslik;
  }

  const olayZamani = t ?? sonHareket;
  const message = row.message && typeof row.message === 'object' && !Array.isArray(row.message)
    ? (row.message as Record<string, unknown>)
    : undefined;

  // Dökümdeki ek kayıtlar (başlık, ek, stop hook özeti) turun sonucunu değiştirmez.
  if (row.type === 'system' && row.subtype === 'turn_duration') {
    durum.turBitti = true;
  } else if (row.type === 'assistant' && message) {
    durum.turBitti = message.stop_reason === 'end_turn' || message.stop_reason === 'stop_sequence';
  } else if (row.type === 'user' && message && row.isMeta !== true) {
    durum.turBitti = false;
  }

  if (row.type === 'user' && message) {
    const content = message.content;
    if (typeof content === 'string') {
      if (/^\[Request interrupted/i.test(content.trim())) {
        durum.sonHariciBekleyen = undefined;
      }
      if (!durum.ilkOperatorMesaji && row.isMeta !== true) {
        const aday = operatorBaslikAdayi(content);
        if (aday) durum.ilkOperatorMesaji = aday;
      }
      const op = gercekOperatorMetni(content);
      if (op) {
        durum.sonHariciBekleyen = undefined;
        durum.mesajSayisi += 1;
        etkinlikKaydet(durum, {
          id: sonrakiId(durum, 'op'),
          t: olayZamani,
          tur: 'operator',
          metin: durum.tamMod ? op : tekSatir(op, 300),
        });
      }
    } else if (Array.isArray(content)) {
      let gorselSayisi = 0;
      const metinler: string[] = [];
      const baslikParcalari: string[] = [];
      for (const parca of content) {
        if (!parca || typeof parca !== 'object' || Array.isArray(parca)) continue;
        const blok = parca as Record<string, unknown>;
        if (blok.type === 'image') {
          gorselSayisi += 1;
        } else if (blok.type === 'text' && typeof blok.text === 'string') {
          if (/^\[Request interrupted/i.test(blok.text.trim())) {
            durum.sonHariciBekleyen = undefined;
          }
          if (!durum.ilkOperatorMesaji && row.isMeta !== true) {
            const aday = operatorBaslikAdayi(blok.text);
            if (aday) baslikParcalari.push(aday);
          }
          const op = gercekOperatorMetni(blok.text);
          if (op) metinler.push(op);
        } else if (blok.type === 'tool_result') {
          const toolUseId = typeof blok.tool_use_id === 'string' ? blok.tool_use_id : '';
          const hata = blok.is_error === true;
          const hamCikti = blokMetni(blok.content);

          if (toolUseId && durum.sonHariciBekleyen?.toolUseId === toolUseId) {
            durum.sonHariciBekleyen = undefined;
          }

          if (toolUseId && durum.todoAracIdleri.has(toolUseId)) {
            if (hata) {
              etkinlikKaydet(durum, {
                id: sonrakiId(durum, 'err'),
                t: olayZamani,
                tur: 'hata',
                metin: hataMetni(blok.content),
              });
            }
            continue;
          }

          if (toolUseId && durum.planAracIdleri.has(toolUseId)) {
            const mevcutPlan = durum.etkinlik.find((e) => e.id === toolUseId && e.tur === 'plan');
            if (mevcutPlan?.plan && mevcutPlan.plan.durum === 'bekliyor') {
              etkinlikKaydet(durum, {
                ...mevcutPlan,
                plan: { ...mevcutPlan.plan, durum: hata ? 'duzeltildi' : 'onaylandi' },
              });
            }
            continue;
          }

          const mevcutArac = toolUseId ? durum.araclar.get(toolUseId) : undefined;
          if (mevcutArac?.arac) {
            const cikti = hamCikti.trim() ? ciktiKes(hamCikti) : undefined;
            const guncel = etkinlikKaydet(durum, {
              ...mevcutArac,
              arac: {
                ...mevcutArac.arac,
                ...(cikti !== undefined ? { cikti } : {}),
                durum: hata ? 'hata' : 'tamam',
              },
            });
            if (guncel) durum.araclar.set(toolUseId, guncel);
          } else if (hata) {
            etkinlikKaydet(durum, {
              id: sonrakiId(durum, 'err'),
              t: olayZamani,
              tur: 'hata',
              metin: hataMetni(blok.content),
            });
          }
        }
      }

      if (!durum.ilkOperatorMesaji && baslikParcalari.length > 0) {
        durum.ilkOperatorMesaji = baslikParcalari.join(' ');
      }

      if (metinler.length > 0 || gorselSayisi > 0) {
        durum.sonHariciBekleyen = undefined;
        durum.mesajSayisi += 1;
        const birlesik = metinler.join('\n\n');
        etkinlikKaydet(durum, {
          id: sonrakiId(durum, 'op'),
          t: olayZamani,
          tur: 'operator',
          metin: birlesik ? (durum.tamMod ? birlesik : tekSatir(birlesik, 300)) : '(görsel)',
          ...(gorselSayisi > 0 ? { gorsel: gorselSayisi } : {}),
        });
      }
    }
  } else if (row.type === 'assistant' && message) {
    modeliIsle(durum, message.model);
    if (Array.isArray(message.content)) {
      let asistanKatkisi = false;
      for (const parca of message.content) {
        if (!parca || typeof parca !== 'object' || Array.isArray(parca)) continue;
        const blok = parca as Record<string, unknown>;

        if (blok.type === 'thinking' && typeof blok.thinking === 'string') {
          if (durum.tamMod) {
            const dus = dusunceKes(blok.thinking);
            if (dus) {
              etkinlikKaydet(durum, {
                id: sonrakiId(durum, 'dus'),
                t: olayZamani,
                tur: 'dusunce',
                metin: dus,
              });
            }
          }
        } else if (blok.type === 'text' && typeof blok.text === 'string') {
          const temiz = durum.tamMod ? tamMetin(blok.text) : tekSatir(blok.text, 300);
          if (temiz) {
            durum.sonHariciBekleyen = undefined;
            asistanKatkisi = true;
            durum.sonAsistanMetni = temiz;
            etkinlikKaydet(durum, {
              id: sonrakiId(durum, 'txt'),
              t: olayZamani,
              tur: 'metin',
              metin: temiz,
              ...(typeof message.model === 'string' && !/[<>]/.test(message.model) ? { model: message.model } : {}),
              ...(durum.efor ? { efor: durum.efor } : {}),
              ...(row.isSidechain === true ? { yardimci: true } : {}),
            });
          }
        } else if (blok.type === 'tool_use' && typeof blok.name === 'string' && blok.name) {
          asistanKatkisi = true;
          const toolId = typeof blok.id === 'string' && blok.id ? blok.id : sonrakiId(durum, 'tool');
          const girdi = blok.input && typeof blok.input === 'object' && !Array.isArray(blok.input)
            ? (blok.input as Record<string, unknown>)
            : undefined;

          if (blok.name === 'TodoWrite') {
            durum.sonHariciBekleyen = undefined;
            durum.todoAracIdleri.add(toolId);
            const todos = todoCevir(girdi);
            if (todos) {
              const biten = todos.filter((td) => td.durum === 'bitti').length;
              etkinlikKaydet(durum, {
                id: TODO_OLAY_ID,
                t: olayZamani,
                tur: 'todo',
                metin: `Yapılacaklar (${biten}/${todos.length})`,
                todo: todos,
              });
            }
            continue;
          }

          if (blok.name === 'ExitPlanMode') {
            durum.planAracIdleri.add(toolId);
            const hamPlan = typeof girdi?.plan === 'string' && girdi.plan.trim()
              ? girdi.plan
              : durum.sonAsistanMetni || 'Plan';
            durum.sonHariciBekleyen = {
              toolUseId: toolId,
              arac: 'ExitPlanMode',
              baslik: tekSatir(hamPlan, 80),
              ozet: tekSatir(hamPlan, 200),
              ilkT: olayZamani,
            };
            etkinlikKaydet(durum, {
              id: toolId,
              t: olayZamani,
              tur: 'plan',
              metin: tekSatir(hamPlan, 200),
              plan: planBilgisiOlustur(hamPlan, 'bekliyor'),
            });
            continue;
          }

          if (blok.name === 'AskUserQuestion') {
            const soruBilgi = hariciSoruMetniCikar(girdi);
            durum.sonHariciBekleyen = {
              toolUseId: toolId,
              arac: 'AskUserQuestion',
              baslik: soruBilgi.baslik,
              ozet: soruBilgi.ozet,
              ilkT: olayZamani,
            };
          } else {
            durum.sonHariciBekleyen = undefined;
          }

          const fark = farkUret(blok.name, girdi);
          const girdiMetin = aracGirdisi(blok.name, girdi);
          const olay = etkinlikKaydet(durum, {
            id: toolId,
            t: olayZamani,
            tur: 'arac',
            metin: aracIpucu(blok.name, girdi),
            arac: {
              ad: blok.name,
              ozet: aracOzeti(blok.name, girdi),
              ...(girdiMetin !== undefined ? { girdi: girdiMetin } : {}),
              durum: 'calisiyor',
            },
            ...(fark !== undefined ? { fark } : {}),
          });
          if (olay) durum.araclar.set(toolId, olay);
        }
      }
      if (asistanKatkisi) durum.mesajSayisi += 1;
    }
  }
}

function satirIsle(durum: OturumDurumu, hamSatir: string, sonHareket: string): void {
  const satir = hamSatir.trim();
  if (!satir) return;
  try {
    satirNesnesiIsle(durum, JSON.parse(satir), sonHareket);
  } catch {
    // Bozuk satır atlanır.
  }
}

function kuyrukSatirIsle(durum: OturumDurumu, kalan: Buffer, sonHareket: string): boolean {
  const temiz = kalan.toString('utf8').trim();
  if (!temiz) return true;
  let parsed: unknown;
  try {
    parsed = JSON.parse(temiz);
  } catch {
    // Satır henüz tam yazılmamış olabilir; sonraki okumada tekrar denenir.
    return false;
  }
  satirNesnesiIsle(durum, parsed, sonHareket);
  return true;
}

/** Tampondan işlenen bayt sayısını döner; yarım kalan son satırı offset'te bırakır. */
function tamponSatirlariniIsle(
  durum: OturumDurumu,
  parca: Buffer,
  sonHareket: string,
  yarimIlkSatirAt: boolean,
): number {
  let bas = 0;
  if (yarimIlkSatirAt) {
    const ilkYeniSatir = parca.indexOf(0x0a);
    if (ilkYeniSatir < 0) return parca.length;
    bas = ilkYeniSatir + 1;
  }

  const dilim = parca.subarray(bas);
  if (dilim.length === 0) return parca.length;

  const sonYeniSatir = dilim.lastIndexOf(0x0a);
  if (sonYeniSatir >= 0) {
    const tam = dilim.subarray(0, sonYeniSatir).toString('utf8');
    for (const satir of tam.split(/\r?\n/)) {
      satirIsle(durum, satir, sonHareket);
    }
    let tuketilen = bas + sonYeniSatir + 1;
    const kalan = dilim.subarray(sonYeniSatir + 1);
    if (kalan.length > 0 && kuyrukSatirIsle(durum, kalan, sonHareket)) {
      tuketilen += kalan.length;
    }
    return tuketilen;
  }

  return kuyrukSatirIsle(durum, dilim, sonHareket) ? parca.length : bas;
}

function etkinlikMs(durum: OturumDurumu | undefined, mtimeMs: number): number {
  if (durum?.sonOlay) {
    const olayMs = Date.parse(durum.sonOlay);
    if (Number.isFinite(olayMs)) return Number.isFinite(mtimeMs) ? Math.min(mtimeMs, olayMs) : olayMs;
  }
  return mtimeMs;
}

function isDurumuOlustur(sonHareketMs: number, simdi: number, turBitti: boolean): Is['durum'] {
  if (Number.isFinite(sonHareketMs) && simdi - sonHareketMs <= CALISIYOR_ESIK_MS) return 'calisiyor';
  return turBitti ? 'kapali' : 'bosta';
}

type OturumModeli = Pick<OturumDurumu, 'model' | 'sentetikModelGoruldu'>;

function modeliIsle(durum: OturumModeli, deger: unknown): void {
  if (typeof deger !== 'string') return;
  const model = deger.trim();
  if (model.toLowerCase() === '<synthetic>') durum.sentetikModelGoruldu = true;
  else if (model && !/[<>]/.test(model)) durum.model = model;
}

function modelAdiCoz(durum: OturumModeli, varsayilan = 'claude'): string {
  if (durum.model && !/[<>]/.test(durum.model)) {
    return /fable/i.test(durum.model) ? VARSAYILAN_MODEL : durum.model;
  }
  return durum.sentetikModelGoruldu ? 'limit' : varsayilan;
}

function kayitOlustur(durum: OturumDurumu, sonHareket: string, simdi: number): OturumKaydi | undefined {
  if (!durum.sessionId) return undefined;

  const sonHareketMs = etkinlikMs(durum, Date.parse(sonHareket));
  const isDurumu = isDurumuOlustur(sonHareketMs, simdi, durum.turBitti);

  // Önce uygulamanın verdiği kısa oturum adı, yoksa operatörün ilk gerçek cümlesi.
  const gorev = durum.customTitle
    ? kisaBaslik(durum.customTitle)
    : durum.ilkOperatorMesaji
      ? kisaBaslik(durum.ilkOperatorMesaji)
      : 'Adsız oturum';

  const hariciBekleyen = isDurumu === 'kapali' ? undefined : hariciBekleyenOlustur(durum, sonHareketMs, simdi);

  return {
    sessionId: durum.sessionId,
    is: {
      id: `oturum:${durum.sessionId}`,
      ajan: 'claude',
      tur: 'oturum',
      mesajAlir: false,
      kaynak: 'uygulama',
      model: modelAdiCoz(durum),
      ...(durum.efor ? { efor: durum.efor } : {}),
      sessionId: durum.sessionId,
      rol: 'yonetim',
      gorev,
      proje: durum.cwd,
      durum: isDurumu,
      basladi: durum.ilkTimestamp ?? durum.basladiFallback,
      sonHareket,
      etkinlik: durum.etkinlik.slice(-DURUM_ETKINLIK_SINIRI).map(etkinlikDisaAktar),
    },
    ...(hariciBekleyen ? { hariciBekleyen } : {}),
  };
}

/**
 * Claude Code oturum JSONL dökümünün (en çok son 256 KB) satırlarından `Is` üretir.
 * Birim testler için saf olarak dışa aktarılır.
 */
export function oturumDokumuOku(metin: string, secenek: OturumDokumuSecenek): OturumKaydi | undefined {
  let kaynak = metin;
  if (secenek.yarimIlkSatirAt) {
    const ilkYeniSatir = kaynak.indexOf('\n');
    if (ilkYeniSatir >= 0) kaynak = kaynak.slice(ilkYeniSatir + 1);
  }

  const durum = yeniOturumDurumu({
    sessionId: secenek.sessionId,
    basladiFallback: secenek.basladiFallback,
    ilkTimestamp: secenek.basladiIlkSatir,
    customTitle: secenek.customTitleIlkSatir,
    tamMod: false,
  });

  for (const hamSatir of kaynak.split(/\r?\n/)) {
    satirIsle(durum, hamSatir, secenek.sonHareket);
  }

  return kayitOlustur(durum, secenek.sonHareket, secenek.simdi ?? Date.now());
}

/** Bir JSONL metninin tamamını zengin `Etkinlik[]` geçmişine çevirir. */
export function oturumTamAkisCevir(
  metin: string,
  secenek: { sessionId: string; sonHareket: string },
): { etkinlik: Etkinlik[]; baslik?: string; mesaj: number } {
  const durum = yeniOturumDurumu({
    sessionId: secenek.sessionId,
    basladiFallback: secenek.sonHareket,
    tamMod: true,
  });

  for (const hamSatir of metin.split(/\r?\n/)) {
    satirIsle(durum, hamSatir, secenek.sonHareket);
  }

  const baslikHam = durum.customTitle || durum.ilkOperatorMesaji;
  return {
    etkinlik: durum.etkinlik,
    baslik: baslikHam ? kisaBaslik(baslikHam, 79) : undefined,
    mesaj: durum.mesajSayisi,
  };
}

function dosyaMetniOkuSinirli(yol: string, azamiBayt = TAM_OKUMASI_AZAMI_BAYT): { metin: string; son: string } | undefined {
  let fd: number | undefined;
  try {
    const st = statSync(yol);
    if (!st.isFile()) return undefined;
    const son = new Date(st.mtimeMs).toISOString();
    if (st.size <= azamiBayt) {
      return { metin: readFileSync(yol, 'utf8'), son };
    }
    // Çok büyük dosyalarda son `azamiBayt` dilimini oku, yarım ilk satırı atla.
    fd = openSync(yol, 'r');
    const baslangic = st.size - azamiBayt;
    const tampon = Buffer.alloc(azamiBayt);
    const okunan = readSync(fd, tampon, 0, azamiBayt, baslangic);
    let metin = tampon.subarray(0, okunan).toString('utf8');
    const ilkNl = metin.indexOf('\n');
    if (ilkNl >= 0) metin = metin.slice(ilkNl + 1);
    return { metin, son };
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* yoksay */ }
    }
  }
}

interface OturumBaslikTarama extends OturumModeli {
  sonSummary: string;
  ilkUser: string;
  ilkEnqueue: string;
}

function baslikBicimle(ham: string, sinir = 80): string {
  const tek = baslikMetniTemizle(ham);
  if (!tek) return 'Adsız oturum';
  if (tek.length <= sinir) return tek;
  return kisaBaslik(tek, sinir - 1);
}

function blokIlkMetin(icerik: unknown): string | undefined {
  if (typeof icerik === 'string') {
    return operatorBaslikAdayi(icerik);
  }
  if (!Array.isArray(icerik)) return undefined;
  for (const parca of icerik) {
    if (!parca || typeof parca !== 'object' || Array.isArray(parca)) continue;
    const blok = parca as Record<string, unknown>;
    if (blok.type !== 'text' || typeof blok.text !== 'string') continue;
    const aday = operatorBaslikAdayi(blok.text);
    if (aday) return aday;
  }
  return undefined;
}

function tamOku(fd: number, uzunluk: number, konum: number): Buffer {
  const tampon = Buffer.allocUnsafe(uzunluk);
  let toplam = 0;
  while (toplam < uzunluk) {
    const okunan = readSync(fd, tampon, toplam, uzunluk - toplam, konum + toplam);
    if (okunan <= 0) break;
    toplam += okunan;
  }
  return tampon.subarray(0, toplam);
}

function baslikSatirlariTara(metin: string, hedef: OturumBaslikTarama, yalnizSonBilgiler = false): void {
  for (const ham of metin.split(/\r?\n/)) {
    const satir = ham.trim();
    if (!satir) continue;

    // İlgili türleri içermeyen uzun satırları JSON.parse etmeden atla.
    const ilgili = satir.includes('"summary"')
      || (satir.includes('"assistant"') && satir.includes('"model"'))
      || (!yalnizSonBilgiler && !hedef.ilkUser && satir.includes('"user"'))
      || (!yalnizSonBilgiler && !hedef.ilkEnqueue && satir.includes('"queue-operation"'));
    if (!ilgili) continue;

    let row: Record<string, unknown>;
    try {
      const parsed = JSON.parse(satir);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      row = parsed as Record<string, unknown>;
    } catch {
      continue;
    }

    if (row.type === 'summary' && typeof row.summary === 'string') {
      const aday = baslikMetniTemizle(row.summary);
      if (aday) hedef.sonSummary = aday;
      continue;
    }

    const message = row.message && typeof row.message === 'object' && !Array.isArray(row.message)
      ? (row.message as Record<string, unknown>)
      : undefined;
    if (row.type === 'assistant') {
      modeliIsle(hedef, message?.model);
      continue;
    }
    if (yalnizSonBilgiler) continue;

    if (!hedef.ilkUser && row.type === 'user' && row.isMeta !== true) {
      if (message) {
        const aday = blokIlkMetin(message.content);
        if (aday) hedef.ilkUser = aday;
      }
      continue;
    }

    if (!hedef.ilkEnqueue && row.type === 'queue-operation' && row.operation === 'enqueue') {
      const aday = blokIlkMetin(row.content);
      if (aday) hedef.ilkEnqueue = aday;
    }
  }
}

function hizliMesajSayaciOlustur() {
  let mesaj = 0;
  let userVar = false;
  let assistantVar = false;
  let metaVar = false;
  let oncekiKuyruk = '';

  const parcaTara = (metin: string) => {
    if (!metin) return;
    const birlesik = oncekiKuyruk ? oncekiKuyruk + metin : metin;
    if (!assistantVar && ASSISTANT_TIP_RE.test(birlesik)) assistantVar = true;
    if (!userVar && USER_TIP_RE.test(birlesik)) userVar = true;
    if (!metaVar && IS_META_RE.test(birlesik)) metaVar = true;
    oncekiKuyruk = birlesik.length > SAYIM_ORTUSME_BAYT
      ? birlesik.slice(birlesik.length - SAYIM_ORTUSME_BAYT)
      : birlesik;
  };

  const satirBitir = () => {
    if (assistantVar) mesaj += 1;
    else if (userVar && !metaVar) mesaj += 1;
    userVar = false;
    assistantVar = false;
    metaVar = false;
    oncekiKuyruk = '';
  };

  const tamponBesle = (tampon: Buffer, uzunluk: number) => {
    let bas = 0;
    while (bas < uzunluk) {
      const nl = tampon.indexOf(0x0a, bas);
      if (nl < 0 || nl >= uzunluk) {
        parcaTara(tampon.toString('latin1', bas, uzunluk));
        break;
      }
      if (nl > bas) {
        parcaTara(tampon.toString('latin1', bas, nl));
      }
      satirBitir();
      bas = nl + 1;
    }
  };

  const bitir = (): number => {
    satirBitir();
    return mesaj;
  };

  return { tamponBesle, bitir };
}

function oturumOzetiOku(yol: string, size: number, mtimeMs: number, varsayilanModel?: string):
  (Pick<OturumOzet, 'baslik' | 'mesaj' | 'son' | 'model'> & { hamBaslik: string }) | undefined {
  let fd: number | undefined;
  try {
    fd = openSync(yol, 'r');
    const baslikTarama: OturumBaslikTarama = {
      sonSummary: '', ilkUser: '', ilkEnqueue: '', model: '', sentetikModelGoruldu: false,
    };
    const sayac = hizliMesajSayaciOlustur();

    if (size <= OZET_BAS_BAYT + OZET_SON_BAYT) {
      const dilim = tamOku(fd, size, 0);
      baslikSatirlariTara(dilim.toString('utf8'), baslikTarama);
      sayac.tamponBesle(dilim, dilim.length);
    } else {
      // Başlık için yalnız ilk 256 KB ve son 64 KB okunur.
      const basDilim = tamOku(fd, OZET_BAS_BAYT, 0);
      const sonNl = basDilim.lastIndexOf(0x0a);
      if (sonNl >= 0) {
        baslikSatirlariTara(basDilim.subarray(0, sonNl).toString('utf8'), baslikTarama);
      }

      const sonDilim = tamOku(fd, OZET_SON_BAYT, size - OZET_SON_BAYT);
      const ilkNl = sonDilim.indexOf(0x0a);
      if (ilkNl >= 0) {
        const bastaAdayVar = Boolean(baslikTarama.ilkUser || baslikTarama.ilkEnqueue);
        baslikSatirlariTara(sonDilim.subarray(ilkNl + 1).toString('utf8'), baslikTarama, bastaAdayVar);
      }

      // Mesaj sayısı için dosya küçük parçalarla, JSON.parse etmeden hızlı taranır.
      const parca = Buffer.allocUnsafe(SAYIM_TAMPON_BAYT);
      let konum = 0;
      while (konum < size) {
        const okunan = readSync(fd, parca, 0, SAYIM_TAMPON_BAYT, konum);
        if (okunan <= 0) break;
        sayac.tamponBesle(parca, okunan);
        konum += okunan;
      }
    }

    const hamBaslik = baslikTarama.sonSummary || baslikTarama.ilkUser || baslikTarama.ilkEnqueue;
    return {
      hamBaslik,
      baslik: hamBaslik ? baslikBicimle(hamBaslik, 80) : 'Adsız oturum',
      mesaj: sayac.bitir(),
      son: new Date(mtimeMs).toISOString(),
      model: modelAdiCoz(baslikTarama, varsayilanModel),
    };
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* yoksay */ }
    }
  }
}

/**
 * Bir projenin `~/.claude/projects/<kod>/*.jsonl` geçmiş oturumlarını listeler
 * (en çok `limit` adet, yeniden eskiye, başlık ≤ 80 kr).
 */
export function oturumlariListele(
  claudeHome: string, proje: string, limit = 30,
  isler: readonly Pick<JobRecord, 'sessionId' | 'kaynak' | 'state' | 'model'>[] = [],
): OturumOzet[] {
  const klasor = projeOturumKlasoruBul(claudeHome, proje);
  if (!klasor) return [];

  let girdiler;
  try {
    girdiler = readdirSync(klasor, { withFileTypes: true });
  } catch {
    return [];
  }

  const adaylar: { sessionId: string; yol: string; mtimeMs: number; size: number }[] = [];
  for (const g of girdiler) {
    if (!g.isFile() || !g.name.endsWith('.jsonl')) continue;
    const yol = path.join(klasor, g.name);
    try {
      const st = statSync(yol);
      if (st.size === 0) continue;
      adaylar.push({
        sessionId: g.name.slice(0, -'.jsonl'.length),
        yol,
        mtimeMs: st.mtimeMs,
        size: st.size,
      });
    } catch {
      continue;
    }
  }

  adaylar.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const sonuc: OturumOzet[] = [];
  const simdi = Date.now();
  const oturumPidleri = oturumPidleriOku(path.join(claudeHome, 'sessions'));
  const panelIsleri = new Map(isler.filter((is) => is.sessionId).map((is) => [is.sessionId, is]));
  for (const a of adaylar) {
    if (sonuc.length >= limit) break;
    const is = panelIsleri.get(a.sessionId);
    const ozet = oturumOzetiOku(a.yol, a.size, a.mtimeMs, is?.model);
    if (!ozet) continue;
    if (ozet.mesaj === 0 && !ozet.hamBaslik) continue;

    const canli = oturumPidleri.get(a.sessionId)?.some(pidYasiyorMu);
    const durum = is?.state === 'running' || is?.state === 'starting' ? 'calisiyor'
      : is?.state === 'idle' ? 'bosta'
      : canli ? isDurumuOlustur(a.mtimeMs, simdi, false) : 'kapali';
    sonuc.push({
      sessionId: a.sessionId,
      baslik: ozet.baslik,
      son: ozet.son,
      mesaj: ozet.mesaj,
      durum,
      kaynak: is ? is.kaynak ?? 'panel' : 'uygulama',
      model: ozet.model,
    });
  }

  return sonuc;
}

/** Verilen proje ve sessionId için JSONL dökümünü tam `Etkinlik[]` geçmişine çevirir. */
export function oturumAkisOku(
  claudeHome: string,
  proje: string,
  sessionId: string,
): { etkinlik: Etkinlik[]; baslik?: string } | undefined {
  const klasor = projeOturumKlasoruBul(claudeHome, proje);
  if (!klasor) return undefined;
  const dosya = path.join(klasor, `${sessionId}.jsonl`);
  const okunan = dosyaMetniOkuSinirli(dosya);
  if (!okunan) return undefined;
  const { etkinlik, baslik } = oturumTamAkisCevir(okunan.metin, {
    sessionId,
    sonHareket: okunan.son,
  });
  return { etkinlik, baslik };
}

/** Proje yolu verilmeden `<claudeHome>/projects/<proje>/<sessionId>.jsonl` dosyasını arar ve tam akışını okur. */
export function oturumAkisOkuIdIle(
  claudeHome: string,
  sessionId: string,
): { etkinlik: Etkinlik[]; baslik?: string } | undefined {
  const projectsKok = path.join(claudeHome, 'projects');
  let klasorler;
  try {
    klasorler = readdirSync(projectsKok, { withFileTypes: true });
  } catch {
    return undefined;
  }
  for (const k of klasorler) {
    if (!k.isDirectory()) continue;
    const dosya = path.join(projectsKok, k.name, `${sessionId}.jsonl`);
    if (!existsSync(dosya)) continue;
    const okunan = dosyaMetniOkuSinirli(dosya);
    if (!okunan) return undefined;
    const { etkinlik, baslik } = oturumTamAkisCevir(okunan.metin, {
      sessionId,
      sonHareket: okunan.son,
    });
    return { etkinlik, baslik };
  }
  return undefined;
}

function dosyaBasiniOku(fd: number, boyut: number): { basladi?: string; customTitle?: string } {
  const uzunluk = Math.min(boyut, BAS_OKUMASI_BAYT);
  if (uzunluk <= 0) return {};
  const tampon = Buffer.alloc(uzunluk);
  const okunan = readSync(fd, tampon, 0, uzunluk, 0);
  const satirlar = tampon.subarray(0, okunan).toString('utf8').split(/\r?\n/);
  let basladi: string | undefined;
  let customTitle: string | undefined;
  for (const ham of satirlar) {
    const temiz = ham.trim();
    if (!temiz) continue;
    try {
      const row = JSON.parse(temiz) as Record<string, unknown>;
      if (!basladi && typeof row.timestamp === 'string' && row.timestamp) {
        basladi = row.timestamp;
      }
      if (!customTitle && row.type === 'custom-title' && typeof row.customTitle === 'string') {
        const temizBaslik = baslikMetniTemizle(row.customTitle);
        if (temizBaslik) customTitle = temizBaslik;
      }
      if (basladi) break;
    } catch {
      // Satır 16 KB sınırında kesilmiş olabilir; yoksay.
    }
  }
  return { basladi, customTitle };
}

interface OnbellekGirdisi {
  mtimeMs: number;
  birthtimeMs: number;
  size: number;
  offset: number;
  durum?: OturumDurumu;
  kayit?: OturumKaydi;
}

/** Claude Code, yerel süreç bilgilerini `sessions/<pid>.json` dosyalarına yazar. */
function oturumPidleriOku(klasor: string): Map<string, number[]> {
  const sonuc = new Map<string, number[]>();
  let dosyalar: string[];
  try {
    dosyalar = readdirSync(klasor);
  } catch {
    return sonuc;
  }
  for (const dosya of dosyalar) {
    if (!/^\d+\.json$/.test(dosya)) continue;
    try {
      const kayit = JSON.parse(readFileSync(path.join(klasor, dosya), 'utf8'));
      const pid = Number(path.basename(dosya, '.json'));
      const sessionId = kayit?.sessionId;
      if (kayit?.pid !== pid || !Number.isSafeInteger(pid) || pid <= 0 || typeof sessionId !== 'string' || !sessionId) continue;
      const pidler = sonuc.get(sessionId);
      if (pidler) pidler.push(pid);
      else sonuc.set(sessionId, [pid]);
    } catch {
      // Kayıt, süreç kapanırken silinebilir ya da yazım sırasında yarım okunabilir.
    }
  }
  return sonuc;
}

/**
 * Operatörün masaüstü Claude Code oturumlarını `<claudeHome>/projects/<proje>/<oturum>.jsonl`
 * altında `fs.watch({ recursive: true })` ile anlık ve dosya başına bayt offset'iyle
 * artımlı izler ve panel bağlıyken 15 sn'de bir tam tarama yapar.
 */
export class OturumKaynagi {
  private readonly kok: string;
  private readonly surecKlasoru: string;
  private sonOturumPidleri = new Map<string, number[]>();
  private readonly onbellek = new Map<string, OnbellekGirdisi>();
  private readonly bekleyenDosyalar = new Set<string>();
  private guncelIsler: Is[] = [];
  private sonImza = '';
  private izleyici?: FSWatcher;
  private debounceTimer?: ReturnType<typeof setTimeout>;
  private maxWaitTimer?: ReturnType<typeof setTimeout>;
  private tamTaramaBekliyor = false;
  private timer?: ReturnType<typeof setInterval>;
  private taramaAraligiMs = 0;
  private bosta?: BostaIzleyici;
  private basladi = false;
  private kapali = false;

  constructor(
    claudeHome: string,
    private readonly oturumPencereDk: number,
    private readonly baskanOturumlari: () => ReadonlySet<string>,
    private readonly onChange: () => void,
  ) {
    this.kok = path.join(claudeHome, 'projects');
    this.surecKlasoru = path.join(claudeHome, 'sessions');
  }

  baslat(bosta?: BostaIzleyici): void {
    if (this.kapali || this.basladi) return;
    this.basladi = true;
    this.bosta = bosta;
    bosta?.on('bosta', this.duraklat);
    bosta?.on('aktif', this.surdur);
    this.izleyiciBaslat();
    if (!bosta || bosta.aktifMi()) this.tamTaramayiBaslat(false);
  }

  duraklat = (): void => {
    clearInterval(this.timer);
    this.timer = undefined;
    this.taramaAraligiMs = 0;
  };

  surdur = (): void => {
    this.tamTaramayiBaslat(true);
  };

  private yedekAralikMs(): number {
    return this.izleyici ? YEDEK_TARAMA_IZLEYICILI_MS : YEDEK_TARAMA_MS;
  }

  private yedekZamanlayiciKur(): void {
    if (this.kapali || (this.bosta && !this.bosta.aktifMi())) return;
    const hedef = this.yedekAralikMs();
    if (this.timer && this.taramaAraligiMs === hedef) return;
    clearInterval(this.timer);
    this.taramaAraligiMs = hedef;
    this.timer = setInterval(() => {
      if (this.kapali) return;
      if (!this.izleyici) {
        this.izleyiciBaslat();
        this.yedekZamanlayiciKur();
      }
      this.tara(true);
    }, hedef);
    this.timer.unref();
  }

  private tamTaramayiBaslat(bildir: boolean): void {
    if (this.kapali || this.timer) return;
    this.izleyiciBaslat();
    this.tamTaramaBekliyor = false;
    this.bekleyenDosyalar.clear();
    this.tara(bildir);
    this.yedekZamanlayiciKur();
  }

  isler(): Is[] {
    return this.guncelIsler;
  }

  /** Son yazımı 30 dk'dan yeni harici oturum beklemelerini (AskUserQuestion/ExitPlanMode) döndürür. */
  hariciBekleyenler(simdi = Date.now()): BekleyenKarar[] {
    const atlanacak = this.baskanOturumlari();
    const sonuc: BekleyenKarar[] = [];
    for (const girdi of this.tekilGirdiler()) {
      if (!girdi.durum || !girdi.kayit || girdi.kayit.is.durum === 'kapali') continue;
      if (atlanacak.has(girdi.kayit.sessionId)) continue;
      const hb = hariciBekleyenOlustur(girdi.durum, etkinlikMs(girdi.durum, girdi.mtimeMs), simdi);
      if (hb) sonuc.push(hb);
    }
    return sonuc;
  }

  kapat(): void {
    this.kapali = true;
    this.izleyiciKapat();
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    if (this.maxWaitTimer) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = undefined;
    }
    this.bekleyenDosyalar.clear();
    this.tamTaramaBekliyor = false;
    this.bosta?.off('bosta', this.duraklat);
    this.bosta?.off('aktif', this.surdur);
    this.duraklat();
  }

  tara(bildir = true): void {
    const simdi = Date.now();
    const pencereMs = this.oturumPencereDk * 60_000;
    const atlanacak = this.baskanOturumlari();
    const surecYasiyorMu = this.surecDurumuOku();
    const gorulenAnahtarlar = new Set<string>();

    let projeKlasorleri;
    try {
      projeKlasorleri = readdirSync(this.kok, { withFileTypes: true });
    } catch {
      this.onbellek.clear();
      this.guncelle([], [], bildir);
      return;
    }

    for (const klasor of projeKlasorleri) {
      if (!klasor.isDirectory()) continue;
      const altKlasor = path.join(this.kok, klasor.name);
      let girdiler;
      try {
        girdiler = readdirSync(altKlasor, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const girdi of girdiler) {
        if (!girdi.isFile() || !girdi.name.endsWith('.jsonl')) continue;
        const dosyaYolu = path.join(altKlasor, girdi.name);
        let st;
        try {
          st = statSync(dosyaYolu);
        } catch {
          continue;
        }
        const dosyaSessionId = girdi.name.slice(0, -'.jsonl'.length);
        if (atlanacak.has(dosyaSessionId)) continue;
        if (simdi - st.mtimeMs > pencereMs && surecYasiyorMu(dosyaSessionId) !== true) continue;

        const anahtar = yolAnahtari(dosyaYolu);
        gorulenAnahtarlar.add(anahtar);
        const mevcut = this.onbellek.get(anahtar);
        const guncel = this.dosyaGuncelle(dosyaYolu, dosyaSessionId, st, simdi, mevcut);
        if (guncel) {
          this.onbellek.set(anahtar, guncel);
        }
      }
    }

    for (const anahtar of this.onbellek.keys()) {
      if (!gorulenAnahtarlar.has(anahtar)) this.onbellek.delete(anahtar);
    }

    this.onbellektenYayinla(simdi, pencereMs, atlanacak, surecYasiyorMu, bildir);
  }

  private izleyiciBaslat(): void {
    if (this.kapali || this.izleyici) return;
    try {
      const izleyici = watch(this.kok, { recursive: true, persistent: false }, (olay, dosyaAdi) => {
        if (this.kapali) return;
        if (!dosyaAdi) {
          this.tamTaramaPlanla();
          return;
        }
        const ad = typeof dosyaAdi === 'string' ? dosyaAdi : String(dosyaAdi);
        const parcalar = ad.split(/[\\/]+/).filter(Boolean);
        if (parcalar.length === 2 && parcalar[1]!.endsWith('.jsonl')) {
          this.dosyaDegisikligiPlanla(path.join(this.kok, parcalar[0]!, parcalar[1]!));
        } else if (olay === 'rename' && parcalar.length <= 2) {
          this.tamTaramaPlanla();
        }
      });
      izleyici.on('error', () => {
        this.izleyiciKapat();
        if (this.timer) this.yedekZamanlayiciKur();
      });
      this.izleyici = izleyici;
    } catch {
      // Klasör yok ya da EPERM ise panel bağlıyken yedek tarama devrede kalır.
      this.izleyici = undefined;
    }
  }

  private izleyiciKapat(): void {
    if (!this.izleyici) return;
    const mevcut = this.izleyici;
    this.izleyici = undefined;
    try {
      mevcut.close();
    } catch {
      // Kapatma hatasını yoksay.
    }
  }

  private dosyaDegisikligiPlanla(dosyaYolu: string): void {
    this.bekleyenDosyalar.add(dosyaYolu);
    this.debouncedIsPlanla();
  }

  private tamTaramaPlanla(): void {
    if (this.bosta && !this.bosta.aktifMi()) return;
    this.tamTaramaBekliyor = true;
    this.debouncedIsPlanla();
  }

  private debouncedIsPlanla(): void {
    if (this.kapali) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.bekleyenleriIsle();
    }, IZLEME_DEBOUNCE_MS);
    this.debounceTimer.unref();

    if (!this.maxWaitTimer) {
      this.maxWaitTimer = setTimeout(() => {
        this.bekleyenleriIsle();
      }, IZLEME_AZAMI_BEKLEME_MS);
      this.maxWaitTimer.unref();
    }
  }

  private bekleyenleriIsle(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    if (this.maxWaitTimer) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = undefined;
    }
    if (this.kapali) return;

    const tamTarama = this.tamTaramaBekliyor;
    this.tamTaramaBekliyor = false;
    const yollar = [...this.bekleyenDosyalar];
    this.bekleyenDosyalar.clear();

    if (tamTarama && (!this.bosta || this.bosta.aktifMi())) {
      this.tara(true);
      return;
    }
    if (yollar.length === 0) return;

    const simdi = Date.now();
    const pencereMs = this.oturumPencereDk * 60_000;
    const atlanacak = this.baskanOturumlari();
    const surecYasiyorMu = this.surecDurumuOku();

    for (const dosyaYolu of yollar) {
      this.tekDosyaIsle(dosyaYolu, simdi, pencereMs, atlanacak, surecYasiyorMu);
    }

    this.onbellektenYayinla(simdi, pencereMs, atlanacak, surecYasiyorMu, true);
  }

  private tekDosyaIsle(
    dosyaYolu: string,
    simdi: number,
    pencereMs: number,
    atlanacak: ReadonlySet<string>,
    surecYasiyorMu: (sessionId: string) => boolean | undefined,
  ): void {
    const anahtar = yolAnahtari(dosyaYolu);
    let st;
    try {
      st = statSync(dosyaYolu);
    } catch {
      this.onbellek.delete(anahtar);
      return;
    }
    const dosyaSessionId = path.basename(dosyaYolu, '.jsonl');
    if (!st.isFile() || atlanacak.has(dosyaSessionId) ||
        (simdi - st.mtimeMs > pencereMs && surecYasiyorMu(dosyaSessionId) !== true)) {
      this.onbellek.delete(anahtar);
      return;
    }

    const mevcut = this.onbellek.get(anahtar);
    const guncel = this.dosyaGuncelle(dosyaYolu, dosyaSessionId, st, simdi, mevcut);
    if (guncel) {
      this.onbellek.set(anahtar, guncel);
    }
  }

  private dosyaGuncelle(
    yol: string,
    dosyaSessionId: string,
    st: Stats,
    simdi: number,
    mevcut?: OnbellekGirdisi,
  ): OnbellekGirdisi | undefined {
    const birthtimeMs = st.birthtimeMs || st.mtimeMs;
    const sonHareket = new Date(st.mtimeMs).toISOString();

    if (mevcut?.durum) {
      if (mevcut.size === st.size && mevcut.mtimeMs === st.mtimeMs) return mevcut;
      // Yalnız dosya büyüdüyse ve fark 256 KB içindeyse artımlı oku;
      // dosya küçüldüyse ya da aynı boyutta mtime değiştiyse son 256 KB'ı baştan ayrıştır.
      if (st.size > mevcut.size && st.size >= mevcut.offset && st.size - mevcut.offset <= KUYRUK_AZAMI_BAYT) {
        const uzunluk = st.size - mevcut.offset;
        let fd: number | undefined;
        try {
          fd = openSync(yol, 'r');
          const tampon = Buffer.alloc(uzunluk);
          const okunan = readSync(fd, tampon, 0, uzunluk, mevcut.offset);
          const tuketilen = tamponSatirlariniIsle(mevcut.durum, tampon.subarray(0, okunan), sonHareket, false);
          const yeniOffset = mevcut.offset + tuketilen;
          const kayit = kayitOlustur(mevcut.durum, sonHareket, simdi);
          return {
            mtimeMs: st.mtimeMs,
            birthtimeMs,
            size: st.size,
            offset: yeniOffset,
            durum: mevcut.durum,
            kayit,
          };
        } catch {
          return mevcut;
        } finally {
          if (fd !== undefined) {
            try { closeSync(fd); } catch { /* yoksay */ }
          }
        }
      }
    }

    return this.dosyaBastanOku(yol, dosyaSessionId, st.size, birthtimeMs, st.mtimeMs, simdi) ?? mevcut;
  }

  private dosyaBastanOku(
    yol: string,
    dosyaSessionId: string,
    boyut: number,
    birthtimeMs: number,
    mtimeMs: number,
    simdi: number,
  ): OnbellekGirdisi | undefined {
    let fd: number | undefined;
    try {
      fd = openSync(yol, 'r');
      const kirpildi = boyut > KUYRUK_AZAMI_BAYT;
      const baslangic = kirpildi ? boyut - KUYRUK_AZAMI_BAYT : 0;
      const uzunluk = boyut - baslangic;
      const bas = kirpildi ? dosyaBasiniOku(fd, boyut) : {};

      const tampon = Buffer.alloc(uzunluk);
      const okunan = uzunluk > 0 ? readSync(fd, tampon, 0, uzunluk, baslangic) : 0;
      const sonHareket = new Date(mtimeMs).toISOString();

      const durum = yeniOturumDurumu({
        sessionId: dosyaSessionId,
        basladiFallback: new Date(birthtimeMs).toISOString(),
        ilkTimestamp: bas.basladi,
        customTitle: bas.customTitle,
        tamMod: false,
      });

      const tuketilen = okunan > 0
        ? tamponSatirlariniIsle(durum, tampon.subarray(0, okunan), sonHareket, kirpildi)
        : 0;
      const kayit = kayitOlustur(durum, sonHareket, simdi);

      return {
        mtimeMs,
        birthtimeMs,
        size: boyut,
        offset: baslangic + tuketilen,
        durum,
        kayit,
      };
    } catch {
      return undefined;
    } finally {
      if (fd !== undefined) {
        try { closeSync(fd); } catch { /* yoksay */ }
      }
    }
  }

  private surecDurumuOku(): (sessionId: string) => boolean | undefined {
    const guncelPidler = oturumPidleriOku(this.surecKlasoru);
    const oncekiPidler = this.sonOturumPidleri;
    const sonPidler = this.sonOturumPidleri = new Map();
    const durumlar = new Map<string, boolean | undefined>();
    return (sessionId) => {
      if (durumlar.has(sessionId)) return durumlar.get(sessionId);
      // Temiz kapanış PID kaydını silebilir; son bilinen süreci de kontrol et.
      const pidler = guncelPidler.get(sessionId) ?? oncekiPidler.get(sessionId);
      if (pidler) sonPidler.set(sessionId, pidler);
      const yasiyor = pidler?.some(pidYasiyorMu);
      durumlar.set(sessionId, yasiyor);
      return yasiyor;
    };
  }

  private onbellektenYayinla(
    simdi: number,
    pencereMs: number,
    atlanacak: ReadonlySet<string>,
    surecYasiyorMu: (sessionId: string) => boolean | undefined,
    bildir: boolean,
  ): void {
    for (const [anahtar, { kayit, mtimeMs }] of this.onbellek) {
      if (!kayit || atlanacak.has(kayit.sessionId)) continue;
      if (simdi - mtimeMs > pencereMs && surecYasiyorMu(kayit.sessionId) !== true) this.onbellek.delete(anahtar);
    }
    const sonuc: Is[] = [];
    const hariciler: BekleyenKarar[] = [];
    for (const girdi of this.tekilGirdiler()) {
      const kayit = girdi.kayit;
      if (!kayit || atlanacak.has(kayit.sessionId)) continue;
      const surecYasiyor = surecYasiyorMu(kayit.sessionId);
      const sonEtkinlikMs = etkinlikMs(girdi.durum, girdi.mtimeMs);
      const durum = surecYasiyor === false
        ? 'kapali'
        : isDurumuOlustur(
            sonEtkinlikMs,
            simdi,
            surecYasiyor === true ? false : (girdi.durum?.turBitti ?? false),
          );
      if (kayit.is.durum !== durum) kayit.is = { ...kayit.is, durum };
      sonuc.push(kayit.is);
      if (girdi.durum && durum !== 'kapali') {
        const hb = hariciBekleyenOlustur(girdi.durum, sonEtkinlikMs, simdi);
        if (hb) hariciler.push(hb);
      }
    }
    this.guncelle(sonuc, hariciler, bildir);
  }

  /** Aynı oturumun dosyası iki proje klasöründe durabilir: son olayı en yeni olan alınır. */
  private tekilGirdiler() {
    const secilen = new Map<string, OnbellekGirdisi>();
    for (const girdi of this.onbellek.values()) {
      if (!girdi.kayit) continue;
      const onceki = secilen.get(girdi.kayit.sessionId);
      if (!onceki || etkinlikMs(girdi.durum, girdi.mtimeMs) > etkinlikMs(onceki.durum, onceki.mtimeMs)) {
        secilen.set(girdi.kayit.sessionId, girdi);
      }
    }
    return secilen.values();
  }

  private guncelle(yeni: Is[], hariciler: BekleyenKarar[], bildir: boolean): void {
    const imza = JSON.stringify({ isler: yeni, hariciler });
    this.guncelIsler = yeni;
    if (imza !== this.sonImza) {
      this.sonImza = imza;
      if (bildir) this.onChange();
    }
  }
}
