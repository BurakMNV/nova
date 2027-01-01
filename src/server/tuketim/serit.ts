import { closeSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import path from 'node:path';

import type { GeminiKaydi, SeritIsi } from './hesap.ts';
import { atomikYaz, bilgiOku, degismedi, geminiDiskSekli, gizliAd, imza, json, modelAdi, onbellekOku,
  projeAdi, satirlariOku, sayi, yolKimligi, zaman, yok } from './okuma.ts';
import type { Konum } from './okuma.ts';

interface DefterIsi extends SeritIsi {
  proje?: string;
  serit?: string;
  log?: string;
  model: string;
}

const LOG_BAS_BAYT = 8 * 1024;
const SESSION_ID_RE = /^\s*session\s+id\s*:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/im;

function dosyaBasiOku(yol: string, azami = LOG_BAS_BAYT): string | undefined {
  let fd: number | undefined;
  try {
    const st = bilgiOku(yol);
    if (!st?.isFile() || st.size === 0) return undefined;
    const uzunluk = Math.min(st.size, azami);
    const tampon = Buffer.alloc(uzunluk);
    fd = openSync(yol, 'r');
    const n = readSync(fd, tampon, 0, uzunluk, 0);
    return tampon.subarray(0, n).toString('utf8');
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* yoksay */ }
    }
  }
}

function defterOlayi(isler: Map<string, DefterIsi>, satir: Buffer): void {
  const j = json(satir.toString('utf8'));
  if (typeof j?.id !== 'string' || !j.id) return;
  const t = zaman(j.t);
  if (!Number.isFinite(t)) return;
  const anahtar = imza(`d:${j.id}`);
  const onceki = isler.get(anahtar);
  if (j.tur === 'bitir') {
    if (onceki && t >= onceki.bas) isler.set(anahtar, { ...onceki, bit: Math.max(onceki.bit ?? t, t) });
  } else if (j.tur === 'basla' && ['claude', 'gpt', 'neon'].includes(j.ajan) && onceki?.bas !== t) {
    const proje = typeof j.proje === 'string' && path.isAbsolute(j.proje) ? j.proje : undefined;
    const log = typeof j.log === 'string' && path.isAbsolute(j.log) ? j.log : undefined;
    const ad = log && path.extname(log) === '.log' ? path.basename(log, '.log') : undefined;
    const serit = proje && log && ad && yolKimligi(path.dirname(log)) === yolKimligi(path.join(proje, '.neon-lanes')) ? ad : undefined;
    isler.set(anahtar, { id: imza(`${anahtar}:${t}`), ajan: j.ajan, bas: t, proje, serit, log, model: modelAdi(j.model) });
  }
}

function metaAlanlari(yol: string): { model?: string; bas: number; bit: number; conv?: string } {
  const st = bilgiOku(yol);
  if (!st?.isFile() || st.size > 128 * 1024) return { bas: NaN, bit: NaN };
  const metin = readFileSync(yol, 'utf8');
  return {
    bas: zaman(/^started\s*:\s*(\S+)/m.exec(metin)?.[1]),
    bit: zaman(/^finished\s*:\s*(\S+)/m.exec(metin)?.[1]),
    model: /^model\s*:\s*(\S+)/m.exec(metin)?.[1],
    conv: /^conv\s*:\s*(\S+)/m.exec(metin)?.[1],
  };
}

const TAM_TARAMA_MS = 60_000;
const ETKIN_SONRASI_MS = 5 * 60_000;
const ETKIN_BAS_MS = 4 * 60 * 60_000;
const TAHMINI_ESLESME_MS = 45_000;

export class SeritTuketimi {
  private konum?: Konum;
  private defter = new Map<string, DefterIsi>();
  private readonly gemini = new Map<string, GeminiKaydi>();
  private readonly gptOturumlar = new Map<string, string>();
  private readonly gptDenenen = new Set<string>();
  private readonly gorulen = new Map<string, string>();
  private readonly uyumsuzYollar = new Set<string>();
  private readonly defterYolu: string;
  private readonly projeler: readonly string[];
  private readonly projeKokleri: readonly string[];
  private readonly arsivYolu: string;
  private degisti = false;
  private yukseltiliyor = false;
  private sonTamTarama = 0;

  constructor(defterYolu: string, projeler: readonly string[], arsivYolu: string, projeKokleri: readonly string[] = []) {
    this.defterYolu = defterYolu;
    this.projeler = projeler;
    this.projeKokleri = projeKokleri;
    this.arsivYolu = arsivYolu;
    const arsiv = onbellekOku(arsivYolu, geminiDiskSekli);
    this.degisti = !arsiv || arsiv.surum < 2;
    this.yukseltiliyor = Boolean(arsiv && arsiv.surum < 2);
    for (const k of arsiv?.kayitlar ?? []) this.gemini.set(k.id, k);
    for (const [isId, oturumId] of Object.entries(arsiv?.gptOturumlar ?? {})) {
      this.gptOturumlar.set(isId, oturumId);
    }
  }

  private defteriOku(): boolean {
    const st = bilgiOku(this.defterYolu);
    if (!st?.isFile()) {
      const degisti = this.konum !== undefined || this.defter.size > 0;
      this.konum = undefined;
      this.defter.clear();
      return degisti;
    }
    if (degismedi(this.konum, st)) return false;
    let isler = new Map(this.defter);
    this.konum = satirlariOku(this.defterYolu, st, this.konum, () => { isler = new Map(); },
      satir => defterOlayi(isler, satir));
    this.defter = isler;
    return true;
  }

  private geminiOku(yol: string, proje: string, serit: string, isler: readonly DefterIsi[]): void {
    const st = bilgiOku(yol);
    if (!st?.isFile() || st.size === 0) return;
    // Bitiş bilgisi (.meta) kullanım dosyasından sonra gelebilir; o değişince de kayıt yeniden değerlendirilir.
    const metaYolu = path.join(proje, '.neon-lanes', `${serit}.meta`);
    const metaSt = bilgiOku(metaYolu);
    const surum = `${st.size}:${st.mtimeMs}:${st.ctimeMs}:${st.ino}:${st.birthtimeMs}|${metaSt ? `${metaSt.size}:${metaSt.mtimeMs}` : ''}`;
    if (this.gorulen.get(yol) === surum) return;
    const j = json(readFileSync(yol, 'utf8'));
    const u = j?.usage;
    if (!u || typeof j.status !== 'string' || !/^(success|completed|error|failure|failed|cancelled|canceled)$/i.test(j.status)
      || typeof u.total_tokens !== 'number') return;
    const girdi = sayi(u.input_tokens);
    const cikti = sayi(u.output_tokens);
    const dusunme = sayi(u.thinking_tokens);
    const onbellekOkuma = sayi(u.cache_read_tokens);
    // agy v4: total_tokens = input_tokens + output_tokens. Önbellek okumaları bu toplamın dışında.
    // Bir şema değişirse yalnız toplamın kanıtladığı çıktı kırılımını kullan.
    const dusunmeAyri = dusunme > 0 && u.total_tokens === girdi + cikti + dusunme;
    if (!dusunmeAyri && u.total_tokens !== girdi + cikti) {
      this.uyumsuzYollar.add(yol);
      this.gorulen.set(yol, surum);
      return;
    }
    this.uyumsuzYollar.delete(yol);
    const conv = typeof j.conversation_id === 'string' ? j.conversation_id : '';
    const mtime = Math.trunc(st.mtimeMs);
    const tahminiBas = typeof j.duration_seconds === 'number' && j.duration_seconds >= 0
      ? mtime - j.duration_seconds * 1000 : NaN;
    const meta = metaAlanlari(metaYolu);
    const ayniKosum = meta.conv && conv
      ? meta.conv === conv
      : Number.isFinite(meta.bas) && Math.abs(meta.bas - tahminiBas) < TAHMINI_ESLESME_MS;
    const metaBitis = ayniKosum && Number.isFinite(meta.bit) ? Math.trunc(meta.bit) : NaN;
    const t = Number.isFinite(metaBitis) ? metaBitis : mtime;
    const metaBasVar = ayniKosum && Number.isFinite(meta.bas);
    const bas = metaBasVar
      ? meta.bas
      : (typeof j.duration_seconds === 'number' && j.duration_seconds >= 0 ? t - j.duration_seconds * 1000 : NaN);
    const adaylar = isler.filter(is => Math.abs(is.bas - bas) < (metaBasVar ? 2_000 : TAHMINI_ESLESME_MS));
    const is = adaylar.length === 1 ? adaylar[0] : undefined;
    const id = imza(conv ? `neon:${conv}` : `neon:${yolKimligi(yol)}:${t}`);
    // Oturum kimliği yoksa kayıt zamanla tanınır: zamanı düzelen kayıt eskisinin yerine geçer, iki kez sayılmaz.
    const gecici = conv ? id : imza(`neon:${yolKimligi(yol)}:${mtime}`);
    const onceki = this.gemini.get(id) ?? this.gemini.get(gecici);
    if (gecici !== id && this.gemini.delete(gecici)) this.degisti = true;
    const guncelProje = projeAdi(proje);
    const k: GeminiKaydi = { id, t: Number.isFinite(metaBitis) ? t : (onceki ? Math.min(t, onceki.t) : t),
      girdi, cikti: cikti + (dusunmeAyri ? dusunme : 0), onbellekOkuma, onbellekYazma: 0,
      model: is?.model ?? (ayniKosum ? modelAdi(meta.model) : onceki?.model ?? 'Bilinmiyor'),
      proje: guncelProje !== 'Bilinmiyor' ? guncelProje : (onceki?.proje ?? 'Bilinmiyor'),
      isId: is?.id ?? onceki?.isId };
    if (!onceki || JSON.stringify(k) !== JSON.stringify(onceki)) {
      this.gemini.set(id, k);
      this.degisti = true;
    }
    this.gorulen.set(yol, surum);
  }

  private gptOturumuCoz(is: DefterIsi, simdi: number): void {
    if (is.ajan !== 'gpt' || !is.log || this.gptOturumlar.has(is.id)) return;
    const eski = is.bit !== undefined || simdi - is.bas >= ETKIN_BAS_MS;
    const st = bilgiOku(is.log);
    if (!st?.isFile() || st.size === 0) {
      if (eski) this.gptDenenen.add(is.id);
      return;
    }
    const bas = dosyaBasiOku(is.log, LOG_BAS_BAYT);
    if (!bas) return;
    const eslesme = SESSION_ID_RE.exec(bas);
    if (!eslesme?.[1]) {
      if (eski) this.gptDenenen.add(is.id);
      return;
    }
    // Aynı adlı başka bir şerit sonradan .log'un üstüne yazdıysa meta başlangıç zamanı uyuşmaz; .meta yoksa .log mtime doğrulanır.
    const meta = is.log.endsWith('.log') ? metaAlanlari(is.log.slice(0, -4) + '.meta') : { bas: NaN, bit: NaN };
    if (Number.isFinite(meta.bas)) {
      if (Math.abs(meta.bas - is.bas) > 30_000) {
        if (eski) this.gptDenenen.add(is.id);
        return;
      }
    } else if (st.mtimeMs < is.bas - 60_000 || (is.bit !== undefined && st.mtimeMs > is.bit + 60_000)) {
      if (eski) this.gptDenenen.add(is.id);
      return;
    }
    this.gptOturumlar.set(is.id, imza(`g:sess:${eslesme[1].toLowerCase()}`));
    this.gptDenenen.delete(is.id);
    this.degisti = true;
  }

  private arsivProjeYukselt(): void {
    if (!this.yukseltiliyor) return;
    const isProje = new Map<string, string>();
    for (const is of this.defter.values()) {
      if (is.proje) isProje.set(is.id, is.proje);
    }
    for (const [id, k] of this.gemini) {
      const projeYolu = k.isId ? isProje.get(k.isId) : undefined;
      if (!projeYolu) continue;
      const yeniAd = projeAdi(projeYolu);
      if (yeniAd !== 'Bilinmiyor' && yeniAd !== k.proje) {
        this.gemini.set(id, { ...k, proje: yeniAd });
        this.degisti = true;
      }
    }
    this.yukseltiliyor = false;
  }

  yenile(tam = false): boolean {
    let hata = false;
    let defterDegisti = false;
    try { defterDegisti = this.defteriOku(); } catch { hata = true; }
    const simdi = Date.now();
    const tamTarama = tam || defterDegisti || this.sonTamTarama === 0 || simdi - this.sonTamTarama >= TAM_TARAMA_MS;
    if (tamTarama) this.gptDenenen.clear();
    if (this.yukseltiliyor) this.arsivProjeYukselt();

    const projeler = new Map<string, string>();
    if (tamTarama) {
      for (const p of this.projeler) projeler.set(yolKimligi(p), p);
      for (const kok of this.projeKokleri) {
        try {
          if (!bilgiOku(kok)?.isDirectory()) continue;
          for (const girdi of readdirSync(kok, { withFileTypes: true })) {
            if (!girdi.isDirectory() || gizliAd.test(girdi.name)) continue;
            const alt = path.join(kok, girdi.name);
            projeler.set(yolKimligi(alt), alt);
          }
        } catch (err) { if (!yok(err)) hata = true; }
      }
    }

    const isleEsleme = new Map<string, DefterIsi[]>();
    for (const is of this.defter.values()) {
      if (is.ajan === 'gpt') {
        const etkin = is.bit === undefined && simdi - is.bas < ETKIN_BAS_MS;
        if (tamTarama || etkin || !this.gptDenenen.has(is.id)) {
          try { this.gptOturumuCoz(is, simdi); } catch (err) { if (!yok(err)) hata = true; }
        }
        continue;
      }
      if (is.ajan !== 'neon' || !is.proje) continue;
      const etkin = is.bit === undefined ? simdi - is.bas < ETKIN_BAS_MS : simdi - is.bit < ETKIN_SONRASI_MS;
      if (tamTarama || etkin) {
        projeler.set(yolKimligi(is.proje), is.proje);
      }
      if (is.serit) {
        const anahtar = yolKimligi(path.join(is.proje, '.neon-lanes', `${is.serit}.json`));
        const eslesenler = isleEsleme.get(anahtar) ?? [];
        eslesenler.push(is);
        isleEsleme.set(anahtar, eslesenler);
      }
    }

    const mevcutYollar = tamTarama ? new Set<string>() : undefined;
    for (const proje of projeler.values()) {
      const klasor = path.join(proje, '.neon-lanes');
      try {
        if (!bilgiOku(proje)?.isDirectory() || !bilgiOku(klasor)?.isDirectory()) continue;
        for (const girdi of readdirSync(klasor, { withFileTypes: true })) {
          if (!girdi.isFile() || gizliAd.test(girdi.name) || !girdi.name.endsWith('.json')) continue;
          const yol = path.join(klasor, girdi.name);
          mevcutYollar?.add(yol);
          try { this.geminiOku(yol, proje, path.basename(yol, '.json'), isleEsleme.get(yolKimligi(yol)) ?? []); }
          catch (err) { if (!yok(err)) hata = true; }
        }
      } catch (err) { if (!yok(err)) hata = true; }
    }

    if (mevcutYollar) {
      for (const yol of this.gorulen.keys()) {
        if (!mevcutYollar.has(yol)) this.gorulen.delete(yol);
      }
      for (const yol of this.uyumsuzYollar) {
        if (!mevcutYollar.has(yol)) this.uyumsuzYollar.delete(yol);
      }
      this.sonTamTarama = simdi;
    }

    if (this.degisti) {
      try {
        atomikYaz(this.arsivYolu, {
          surum: 2,
          kayitlar: [...this.gemini.values()],
          ...(this.gptOturumlar.size ? { gptOturumlar: Object.fromEntries(this.gptOturumlar) } : {}),
        });
        this.degisti = false;
      } catch { hata = true; }
    }
    return !hata;
  }

  isler(): SeritIsi[] {
    return [...this.defter.values()].map(is => {
      const oturumId = is.ajan === 'gpt' ? this.gptOturumlar.get(is.id) : undefined;
      return oturumId ? { id: is.id, ajan: is.ajan, bas: is.bas, bit: is.bit, oturumId } : { id: is.id, ajan: is.ajan, bas: is.bas, bit: is.bit };
    });
  }
  kayitlar(): GeminiKaydi[] { return [...this.gemini.values()]; }
  semaUyumsuz(): boolean { return this.uyumsuzYollar.size > 0; }
}
