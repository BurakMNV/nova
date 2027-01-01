import { randomUUID } from 'node:crypto';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Etkinlik, IsBaglam, IsBaglamKirilim } from '../../shared/model.ts';
import {
  aracGirdisi,
  aracIpucu,
  aracOzeti,
  blokMetni,
  ciktiKes,
  dusunceKes,
  etkinlikGuncelleVeyaEkle,
  farkUret,
  hataMetni,
  planBilgisiOlustur,
  planMetniNorm,
  tamMetin,
  tekSatir,
  todoCevir,
} from '../kaynaklar/etkinlik.ts';
import type { UsageReading } from './usage.ts';

export const TODO_OLAY_ID = 'todo';

export interface SonYanitKaydi {
  metin: string;
  olayId: string;
}

export interface AkisDurumu {
  /** İşin tam etkinlik geçmişi (eskiden yeniye). */
  etkinlik: Etkinlik[];
  /** tool_use_id -> olay eşlemesi (tool_result gelince aynı id'yi güncellemek için). */
  araclar: Map<string, Etkinlik>;
  /** TodoWrite araç çağrılarının id'leri (tool_result gelince araç hatası sayılmaz). */
  todoAracIdleri: Set<string>;
  /** ExitPlanMode araç çağrılarının id'leri. */
  planAracIdleri: Set<string>;
  /** Aktif stream_event içerik blok indeksi -> metin olay kimliği. */
  akanBloklar: Map<number, string>;
  /** Son stream_event turunda açılan metin olay kimlikleri (assistant tam mesajıyla eşleşir). */
  bekleyenMetinIdleri: string[];
  /** Son üst düzey assistant mesajının kesilmemiş metni (ExitPlanMode içinde plan metni yoksa yedek). */
  sonAsistanMetni: string;
  /** Devam eden turda üretilen son üst düzey (alt ajan olmayan) asistan metni. */
  turSonMetni?: SonYanitKaydi;
  /** Başarıyla tamamlanmış son başkan turunun üst düzey asistan metni. */
  sonTamamlananYanit?: SonYanitKaydi;
  /** En son assistant API çağrısının bağlam token kullanımı. */
  sonIstekToken?: number;
  /** En son ana model isteğinin ölçülen kullanım kırılımı. */
  sonIstekKullanim?: { toplam: number; alanlar: IsBaglamKirilim };
  /** Bilinen bağlam penceresi (yalnız SDK modelUsage verdiğinde). */
  pencere?: number;
  /** Özetleme eşiği (yalnız SDK autoCompactThreshold verdiğinde). */
  ozetlemeEsigi?: number;
  /** Bilinen model adı (modelUsage penceresini seçmek için). */
  model?: string;
  /** Oturumun çalıştığı efor seviyesi. */
  efor?: string;
}

export interface CeviriSonucu {
  olaylar: Etkinlik[];
  parcalar: { olayId: string; metin: string }[];
  sessionId?: string;
  model?: string;
  mod?: string;
  efor?: string;
  baglam?: IsBaglam;
  bitti?: {
    sureSn: number;
    baglam?: IsBaglam;
    maliyet?: number;
    sonYanit?: SonYanitKaydi;
  };
  kullanim?: UsageReading;
}

export function akisDurumuOlustur(
  baslangicEtkinlik: Etkinlik[] = [],
  model?: string,
  sonTamamlananYanit?: SonYanitKaydi,
): AkisDurumu {
  const araclar = new Map<string, Etkinlik>();
  let sonAsistanMetni = '';
  for (const e of baslangicEtkinlik) {
    if (e.tur === 'arac') araclar.set(e.id, e);
    if (e.tur === 'metin' && e.metin) sonAsistanMetni = e.metin;
  }
  return {
    etkinlik: baslangicEtkinlik,
    araclar,
    todoAracIdleri: new Set(),
    planAracIdleri: new Set(),
    akanBloklar: new Map(),
    bekleyenMetinIdleri: [],
    sonAsistanMetni,
    ...(sonTamamlananYanit ? { sonTamamlananYanit: { ...sonTamamlananYanit } } : {}),
    model,
  };
}

function sayiMi(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function usageKirilimiCoz(usage: unknown): { toplam: number; alanlar: IsBaglamKirilim } | undefined {
  if (!usage || typeof usage !== 'object') return undefined;
  const u = usage as Record<string, unknown>;
  const girdi = sayiMi(u.input_tokens) ? u.input_tokens : 0;
  const onbellekYazma = sayiMi(u.cache_creation_input_tokens) ? u.cache_creation_input_tokens : 0;
  const onbellekOkuma = sayiMi(u.cache_read_input_tokens) ? u.cache_read_input_tokens : 0;
  const cikti = sayiMi(u.output_tokens) ? u.output_tokens : 0;
  const toplam = girdi + onbellekYazma + onbellekOkuma + cikti;
  if (toplam <= 0) return undefined;
  const alanlar: IsBaglamKirilim = {};
  if (girdi > 0) alanlar.girdi = girdi;
  if (onbellekOkuma > 0) alanlar.onbellekOkuma = onbellekOkuma;
  if (onbellekYazma > 0) alanlar.onbellekYazma = onbellekYazma;
  if (cikti > 0) alanlar.cikti = cikti;
  return { toplam, alanlar };
}

function autoCompactEsikOku(kaynak: unknown): number | undefined {
  if (!kaynak || typeof kaynak !== 'object') return undefined;
  const k = kaynak as Record<string, unknown>;
  if (sayiMi(k.autoCompactThreshold) && k.autoCompactThreshold > 0) return k.autoCompactThreshold;
  const ic = k.contextUsage;
  if (ic && typeof ic === 'object') {
    const esik = (ic as Record<string, unknown>).autoCompactThreshold;
    if (sayiMi(esik) && esik > 0) return esik;
  }
  return undefined;
}

function baglamHesapla(
  durum: AkisDurumu,
  usage: unknown,
  modelUsage: Record<string, { contextWindow?: number; inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number }> | undefined,
  esikKaynagi?: unknown,
): IsBaglam | undefined {
  const esik = autoCompactEsikOku(esikKaynagi);
  if (esik !== undefined) durum.ozetlemeEsigi = esik;

  let pencere = 0;
  if (modelUsage && typeof modelUsage === 'object') {
    if (durum.model && sayiMi(modelUsage[durum.model]?.contextWindow) && modelUsage[durum.model]!.contextWindow! > 0) {
      pencere = modelUsage[durum.model]!.contextWindow!;
    } else {
      for (const m of Object.values(modelUsage)) {
        if (sayiMi(m?.contextWindow) && m.contextWindow > pencere) {
          pencere = m.contextWindow;
        }
      }
    }
  }
  if (pencere > 0) durum.pencere = pencere;
  else if (durum.pencere && durum.pencere > 0) pencere = durum.pencere;

  let kullanilan: number | undefined;
  let alanlar: IsBaglamKirilim | undefined;

  if (durum.sonIstekKullanim) {
    kullanilan = durum.sonIstekKullanim.toplam;
    alanlar = { ...durum.sonIstekKullanim.alanlar };
  } else {
    const ornek = usageKirilimiCoz(usage);
    if (ornek) {
      kullanilan = ornek.toplam;
      alanlar = ornek.alanlar;
    } else if (modelUsage) {
      let girdi = 0;
      let onbellekOkuma = 0;
      let onbellekYazma = 0;
      let cikti = 0;
      for (const m of Object.values(modelUsage)) {
        if (!m) continue;
        if (sayiMi(m.inputTokens)) girdi += m.inputTokens;
        if (sayiMi(m.cacheReadInputTokens)) onbellekOkuma += m.cacheReadInputTokens;
        if (sayiMi(m.cacheCreationInputTokens)) onbellekYazma += m.cacheCreationInputTokens;
        if (sayiMi(m.outputTokens)) cikti += m.outputTokens;
      }
      const toplam = girdi + onbellekOkuma + onbellekYazma + cikti;
      if (toplam > 0) {
        kullanilan = toplam;
        alanlar = {};
        if (girdi > 0) alanlar.girdi = girdi;
        if (onbellekOkuma > 0) alanlar.onbellekOkuma = onbellekOkuma;
        if (onbellekYazma > 0) alanlar.onbellekYazma = onbellekYazma;
        if (cikti > 0) alanlar.cikti = cikti;
      }
    }
  }

  if (kullanilan === undefined && pencere === 0) return undefined;
  return {
    kullanilan: kullanilan ?? 0,
    ...(pencere > 0 ? { pencere } : {}),
    ...(alanlar && Object.keys(alanlar).length > 0 ? { alanlar } : {}),
    ...(durum.ozetlemeEsigi ? { ozetlemeEsigi: durum.ozetlemeEsigi } : {}),
  };
}

/**
 * Tek bir Claude Agent SDK mesajını (stream_event, assistant, user, system, result, rate_limit_event)
 * saf olarak Orkestra olaylarına ve akış parçalarına çevirir.
 */
export function sdkMesajCevir(
  durum: AkisDurumu,
  msg: SDKMessage,
  now = new Date().toISOString(),
  idUret: () => string = randomUUID,
): CeviriSonucu {
  const sonuc: CeviriSonucu = { olaylar: [], parcalar: [] };

  if (msg.type === 'system') {
    const esik = autoCompactEsikOku(msg);
    if (esik !== undefined) durum.ozetlemeEsigi = esik;
    if (msg.subtype === 'init') {
      if (msg.session_id) sonuc.sessionId = msg.session_id;
      if (msg.model) {
        durum.model = msg.model;
        sonuc.model = msg.model;
      }
      if (msg.permissionMode) sonuc.mod = msg.permissionMode;
      if (typeof msg.effort === 'string') {
        durum.efor = msg.effort;
        sonuc.efor = msg.effort;
      }
    } else if (msg.subtype === 'status' && msg.permissionMode) {
      sonuc.mod = msg.permissionMode;
    }
    return sonuc;
  }

  if (msg.type === 'stream_event') {
    // Alt ajanların ham delta'larını ana sohbet akışına karıştırma.
    if (msg.parent_tool_use_id) return sonuc;
    const ev = msg.event as unknown as Record<string, unknown> | undefined;
    if (!ev || typeof ev !== 'object') return sonuc;

    if (ev.type === 'message_start') {
      durum.akanBloklar.clear();
      return sonuc;
    }

    if (ev.type === 'content_block_start') {
      const idx = typeof ev.index === 'number' ? ev.index : -1;
      const cb = ev.content_block as Record<string, unknown> | undefined;
      if (idx >= 0 && cb?.type === 'text') {
        const olayId = idUret();
        durum.akanBloklar.set(idx, olayId);
        durum.bekleyenMetinIdleri.push(olayId);
        if (typeof cb.text === 'string' && cb.text.length > 0) {
          sonuc.parcalar.push({ olayId, metin: cb.text });
        }
      }
      return sonuc;
    }

    if (ev.type === 'content_block_delta') {
      const idx = typeof ev.index === 'number' ? ev.index : -1;
      const delta = ev.delta as Record<string, unknown> | undefined;
      if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text.length > 0) {
        let olayId = durum.akanBloklar.get(idx);
        if (!olayId) {
          olayId = idUret();
          if (idx >= 0) durum.akanBloklar.set(idx, olayId);
          durum.bekleyenMetinIdleri.push(olayId);
        }
        sonuc.parcalar.push({ olayId, metin: delta.text });
      }
      return sonuc;
    }

    return sonuc;
  }

  if (msg.type === 'assistant') {
    const message = msg.message as unknown as Record<string, unknown> | undefined;
    if (!message) return sonuc;

    // Yardımcı ajanın modeli ana sohbetin modeli sayılmaz.
    const mesajModeli = typeof message.model === 'string' && message.model ? message.model : undefined;
    if (typeof message.model === 'string' && message.model && !msg.parent_tool_use_id) {
      durum.model = message.model;
      sonuc.model = message.model;
    }

    const kullanim = usageKirilimiCoz(message.usage);
    if (kullanim && !msg.parent_tool_use_id) {
      durum.sonIstekToken = kullanim.toplam;
      durum.sonIstekKullanim = kullanim;
      const canliBaglam = baglamHesapla(durum, undefined, undefined, msg);
      if (canliBaglam) sonuc.baglam = canliBaglam;
    }

    const content = message.content;
    if (!Array.isArray(content)) return sonuc;

    for (const raw of content) {
      if (!raw || typeof raw !== 'object') continue;
      const block = raw as Record<string, unknown>;

      if (block.type === 'thinking' && typeof block.thinking === 'string') {
        const metin = dusunceKes(block.thinking);
        if (metin) {
          const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
            id: idUret(),
            t: now,
            tur: 'dusunce',
            metin,
          });
          if (olay) sonuc.olaylar.push(olay);
        }
        continue;
      }

      if (block.type === 'text' && typeof block.text === 'string') {
        const ustDuzey = !msg.parent_tool_use_id;
        const hamTemiz = planMetniNorm(block.text);
        const metin = tamMetin(block.text);
        const akanId = ustDuzey ? durum.bekleyenMetinIdleri.shift() : undefined;
        if (metin) {
          if (ustDuzey) {
            durum.sonAsistanMetni = hamTemiz;
          }
          const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
            id: akanId ?? idUret(),
            t: now,
            tur: 'metin',
            metin,
            ...(mesajModeli && !/[<>]/.test(mesajModeli) ? { model: mesajModeli } : {}),
            ...(ustDuzey ? (durum.efor ? { efor: durum.efor } : {}) : { yardimci: true }),
          });
          if (olay) {
            sonuc.olaylar.push(olay);
            if (ustDuzey) {
              durum.turSonMetni = { metin: olay.metin, olayId: olay.id };
            }
          }
        }
        continue;
      }

      if (block.type === 'tool_use' && typeof block.name === 'string' && block.name) {
        const toolId = typeof block.id === 'string' && block.id ? block.id : idUret();
        const girdi = block.input && typeof block.input === 'object' && !Array.isArray(block.input)
          ? (block.input as Record<string, unknown>)
          : undefined;

        if (block.name === 'TodoWrite') {
          durum.todoAracIdleri.add(toolId);
          const todos = todoCevir(girdi);
          if (todos) {
            const biten = todos.filter((t) => t.durum === 'bitti').length;
            const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
              id: TODO_OLAY_ID,
              t: now,
              tur: 'todo',
              metin: `Yapılacaklar (${biten}/${todos.length})`,
              todo: todos,
            });
            if (olay) sonuc.olaylar.push(olay);
          }
          continue;
        }

        if (block.name === 'ExitPlanMode') {
          durum.planAracIdleri.add(toolId);
          const hamPlan = typeof girdi?.plan === 'string' && girdi.plan.trim()
            ? girdi.plan
            : durum.sonAsistanMetni || 'Plan onayını bekliyor';
          const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
            id: toolId,
            t: now,
            tur: 'plan',
            metin: tekSatir(hamPlan, 200),
            plan: planBilgisiOlustur(hamPlan, 'bekliyor'),
          });
          if (olay) sonuc.olaylar.push(olay);
          continue;
        }

        const fark = farkUret(block.name, girdi);
        const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
          id: toolId,
          t: now,
          tur: 'arac',
          metin: aracIpucu(block.name, girdi),
          arac: {
            ad: block.name,
            ozet: aracOzeti(block.name, girdi),
            ...(aracGirdisi(block.name, girdi) !== undefined ? { girdi: aracGirdisi(block.name, girdi) } : {}),
            durum: 'calisiyor',
          },
          ...(fark !== undefined ? { fark } : {}),
        });
        if (olay) {
          durum.araclar.set(toolId, olay);
          sonuc.olaylar.push(olay);
        }
      }
    }

    if (!msg.parent_tool_use_id) {
      durum.akanBloklar.clear();
      durum.bekleyenMetinIdleri.length = 0;
    }
    return sonuc;
  }

  if (msg.type === 'user') {
    const content = (msg.message as unknown as Record<string, unknown> | undefined)?.content;
    if (!Array.isArray(content)) return sonuc;

    for (const raw of content) {
      if (!raw || typeof raw !== 'object') continue;
      const block = raw as Record<string, unknown>;
      if (block.type !== 'tool_result') continue;

      const toolUseId = typeof block.tool_use_id === 'string' ? block.tool_use_id : '';
      const hata = block.is_error === true;
      const hamCikti = blokMetni(block.content);

      if (toolUseId && durum.todoAracIdleri.has(toolUseId)) {
        if (hata) {
          const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
            id: idUret(),
            t: now,
            tur: 'hata',
            metin: hataMetni(block.content),
          });
          if (olay) sonuc.olaylar.push(olay);
        }
        continue;
      }

      if (toolUseId && durum.planAracIdleri.has(toolUseId)) {
        const mevcutPlan = durum.etkinlik.find((e) => e.id === toolUseId && e.tur === 'plan');
        if (mevcutPlan?.plan && mevcutPlan.plan.durum === 'bekliyor') {
          const guncel = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
            ...mevcutPlan,
            plan: {
              ...mevcutPlan.plan,
              durum: hata ? 'duzeltildi' : 'onaylandi',
            },
          });
          if (guncel) sonuc.olaylar.push(guncel);
        }
        continue;
      }

      const mevcutArac = toolUseId ? durum.araclar.get(toolUseId) : undefined;
      if (mevcutArac?.arac) {
        const cikti = hamCikti.trim() ? ciktiKes(hamCikti) : undefined;
        const guncel = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
          ...mevcutArac,
          arac: {
            ...mevcutArac.arac,
            ...(cikti !== undefined ? { cikti } : {}),
            durum: hata ? 'hata' : 'tamam',
          },
        });
        if (guncel) {
          durum.araclar.set(toolUseId, guncel);
          sonuc.olaylar.push(guncel);
        }
        continue;
      }

      if (hata) {
        const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
          id: idUret(),
          t: now,
          tur: 'hata',
          metin: hataMetni(block.content),
        });
        if (olay) sonuc.olaylar.push(olay);
      }
    }
    return sonuc;
  }

  if (msg.type === 'result') {
    const sureSn = Math.max(0, Math.round((msg.duration_ms ?? 0) / 1000));
    const baglam = baglamHesapla(durum, msg.usage, msg.modelUsage, msg);
    durum.sonIstekToken = undefined;
    durum.sonIstekKullanim = undefined;
    const maliyet = sayiMi(msg.total_cost_usd) ? msg.total_cost_usd : undefined;
    const basarili = msg.subtype === 'success' && !msg.is_error;
    const olay = etkinlikGuncelleVeyaEkle(durum.etkinlik, {
      id: idUret(),
      t: now,
      tur: 'sonuc',
      metin: `tur bitti, ${sureSn} sn`,
    });
    if (olay) sonuc.olaylar.push(olay);
    if (basarili) {
      if (durum.turSonMetni) {
        durum.sonTamamlananYanit = { ...durum.turSonMetni };
      } else if (typeof msg.result === 'string' && msg.result.trim()) {
        const resultMetin = tamMetin(msg.result);
        if (resultMetin) {
          durum.sonTamamlananYanit = { metin: resultMetin, olayId: olay?.id ?? idUret() };
        }
      }
    }
    durum.turSonMetni = undefined;
    sonuc.bitti = {
      sureSn,
      ...(baglam ? { baglam } : {}),
      ...(maliyet !== undefined ? { maliyet } : {}),
      ...(basarili && durum.sonTamamlananYanit ? { sonYanit: { ...durum.sonTamamlananYanit } } : {}),
    };
    durum.akanBloklar.clear();
    durum.bekleyenMetinIdleri.length = 0;
    return sonuc;
  }

  if (msg.type === 'rate_limit_event') {
    const r = msg.rate_limit_info;
    if (r.utilization == null) return sonuc;
    const resetIso = r.resetsAt ? new Date(r.resetsAt * 1000).toISOString() : undefined;
    if (r.rateLimitType === 'five_hour') {
      sonuc.kullanim = { readAt: now, fiveHourPct: r.utilization, fiveHourResetsAt: resetIso };
    } else if (r.rateLimitType === 'seven_day') {
      sonuc.kullanim = { readAt: now, weekPct: r.utilization, weekResetsAt: resetIso };
    }
    return sonuc;
  }

  return sonuc;
}
