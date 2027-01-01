import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import { toplam } from './hesap.ts';
import type { TuketimKaydi } from './hesap.ts';

export function imza(metin: string | Buffer): string {
  return createHash('sha256').update(metin).digest('hex');
}

export function yolKimligi(yol: string): string {
  const tam = path.resolve(yol);
  return process.platform === 'win32' ? tam.toLowerCase() : tam;
}

export function json(metin: string) {
  try { return JSON.parse(metin); } catch { return undefined; }
}

export function zaman(deger: unknown): number {
  return typeof deger === 'string' ? Date.parse(deger) : NaN;
}

export function sayi(deger: unknown): number {
  return typeof deger === 'number' && Number.isSafeInteger(deger) && deger >= 0 ? deger : 0;
}

const modelDeseni = /^[\w][\w./:-]{0,99}$/;
const projeDeseni = /^[^\\/\u0000-\u001f\u007f]{1,120}$/;
const UUID_DOSYA_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i;
const gitRepoOnbellek = new Map<string, string | undefined>();
const GIT_ONBELLEK_SINIR = 2_000;

export function modelAdi(deger: unknown): string {
  return typeof deger === 'string' && modelDeseni.test(deger) ? deger : 'Bilinmiyor';
}

export function projeAdiOnbellegiTemizle(): void {
  gitRepoOnbellek.clear();
}

function gitAnaRepoAdi(yol: string): string | undefined {
  const anahtar = yolKimligi(yol);
  if (gitRepoOnbellek.has(anahtar)) return gitRepoOnbellek.get(anahtar);
  let sonuc: string | undefined;
  try {
    let mevcut = path.resolve(yol);
    // Silinmiş klasörlerde üst klasördeki başka bir depoya tırmanma; klasör adı aynen kalır.
    if (!bilgiOku(mevcut)?.isDirectory()) {
      gitRepoOnbellek.set(anahtar, undefined);
      return undefined;
    }
    for (let derinlik = 0; derinlik < 6; derinlik++) {
      const dotGit = path.join(mevcut, '.git');
      const st = bilgiOku(dotGit);
      if (st?.isDirectory()) {
        sonuc = path.win32.basename(mevcut);
        break;
      }
      if (st?.isFile() && st.size > 0 && st.size <= 4096) {
        const icerik = readFileSync(dotGit, 'utf8');
        const eslesme = /^gitdir:\s*(.+)$/im.exec(icerik);
        if (eslesme?.[1]) {
          const hamGitDir = eslesme[1].trim();
          const gitDir = path.isAbsolute(hamGitDir) ? path.resolve(hamGitDir) : path.resolve(mevcut, hamGitDir);
          const commonYol = path.join(gitDir, 'commondir');
          let anaGitDir: string | undefined;
          try {
            const cSt = bilgiOku(commonYol);
            if (cSt?.isFile() && cSt.size > 0 && cSt.size <= 1024) {
              const cIcerik = readFileSync(commonYol, 'utf8').trim();
              if (cIcerik) anaGitDir = path.resolve(gitDir, cIcerik);
            }
          } catch { /* commondir okunamazsa gitdir yolundan çöz */ }
          if (!anaGitDir) {
            const wt = /^(.+?[\\/]\.git)[\\/]worktrees[\\/][^\\/]+$/i.exec(gitDir);
            if (wt?.[1]) anaGitDir = wt[1];
          }
          if (anaGitDir) {
            const depoKoku = path.win32.basename(anaGitDir).toLowerCase() === '.git'
              ? path.dirname(anaGitDir)
              : anaGitDir;
            sonuc = path.win32.basename(depoKoku);
          }
        }
        break;
      }
      const ust = path.dirname(mevcut);
      if (ust === mevcut) break;
      mevcut = ust;
    }
  } catch {
    sonuc = undefined;
  }
  if (gitRepoOnbellek.size >= GIT_ONBELLEK_SINIR) gitRepoOnbellek.clear();
  gitRepoOnbellek.set(anahtar, sonuc);
  return sonuc;
}

export function projeAdi(yol: unknown): string {
  if (typeof yol !== 'string' || !yol.trim()) return 'Bilinmiyor';
  const anaDepo = gitAnaRepoAdi(yol);
  const hamAd = (anaDepo || path.win32.basename(yol)).slice(0, 120);
  return projeDeseni.test(hamAd) ? hamAd : 'Bilinmiyor';
}

export function yok(hata: unknown): boolean {
  const kod = (hata as NodeJS.ErrnoException)?.code;
  return kod === 'ENOENT' || kod === 'ENOTDIR';
}

// Gizli yapılandırma ağaçları ve bağlantılar günlüğün parçası değildir.
export const gizliAd = /^\.?(?:auth|credentials)(?:[._-]|$)|^\.env(?:[._-]|$)/i;
export function bilgiOku(dosya: string): Stats | undefined {
  if (path.resolve(dosya).split(/[\\/]/).some(ad => gizliAd.test(ad))) return undefined;
  try { return lstatSync(dosya); } catch (hata) { if (!yok(hata)) throw hata; }
}

export function jsonlBul(kok: string, ekle: (yol: string, st: Stats) => void, hata: () => void): void {
  try {
    if (!bilgiOku(kok)?.isDirectory()) return;
    for (const girdi of readdirSync(kok, { withFileTypes: true })) {
      if (gizliAd.test(girdi.name)) continue;
      const yol = path.join(kok, girdi.name);
      if (girdi.isDirectory()) jsonlBul(yol, ekle, hata);
      if (girdi.isFile() && girdi.name.endsWith('.jsonl')) {
        const st = bilgiOku(yol);
        if (st?.isFile()) ekle(yol, st);
      }
    }
  } catch (err) { if (!yok(err)) hata(); }
}

const kimlik = z.string().regex(/^[a-f0-9]{64}$/);
const adet = z.number().int().nonnegative();
const konumSekli = z.object({ boyut: adet, konum: adet, mtime: z.number(), ctime: z.number(), dogum: z.number(),
  inode: z.number(), aygit: z.number(), basImza: kimlik, sonImza: kimlik }).refine(k => k.konum <= k.boyut);
export const kayitSekli = z.object({ id: kimlik, t: z.number().int(), model: z.string().regex(modelDeseni),
  proje: z.string().regex(projeDeseni), girdi: adet, cikti: adet, onbellekOkuma: adet, onbellekYazma: adet,
  istekId: kimlik.optional(), oturumId: kimlik.optional() });
export const geminiSekli = kayitSekli.extend({ isId: kimlik.optional() });
const durumSekli = z.object({ saglayici: z.enum(['claude', 'gpt']), konum: konumSekli,
  kayitlar: z.array(kayitSekli), gptModern: z.boolean(), gptEski: z.boolean(),
  gptToplam: z.tuple([adet, adet, adet, adet]).optional(), model: z.string().regex(modelDeseni),
  proje: z.string().regex(projeDeseni), oturumId: kimlik.optional() });
export const diskSekli = z.object({ surum: z.literal(2), dosyalar: z.record(kimlik, durumSekli) });
export const geminiDiskSekli = z.object({ surum: z.union([z.literal(1), z.literal(2)]), kayitlar: z.array(geminiSekli),
  gptOturumlar: z.record(kimlik, kimlik).optional() });
export type Konum = z.infer<typeof konumSekli>;
export type Kayit = z.infer<typeof kayitSekli>;
export type DosyaDurumu = z.infer<typeof durumSekli>;

export function onbellekOku<T>(dosya: string, sekil: z.ZodType<T>): T | undefined {
  try {
    if (!bilgiOku(dosya)?.isFile()) return undefined;
    const sonuc = sekil.safeParse(json(readFileSync(dosya, 'utf8')));
    if (sonuc.success) return sonuc.data;
  } catch { /* Tam bir dizin yeniden kaynaklardan kurulabilir. */ }
}

export function atomikYaz(dosya: string, veri: unknown): void {
  mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.${randomUUID()}.tmp`;
  try {
    const fd = openSync(gecici, 'wx', 0o600);
    try {
      writeFileSync(fd, JSON.stringify(veri));
      fsyncSync(fd);
    } finally { closeSync(fd); }
    renameSync(gecici, dosya);
  } finally { rmSync(gecici, { force: true }); }
}

function ayniDosya(k: Konum | Stats, st: Stats): boolean {
  if ('dogum' in k) return k.dogum === st.birthtimeMs && k.inode === st.ino && k.aygit === st.dev;
  return k.birthtimeMs === st.birthtimeMs && k.ino === st.ino && k.dev === st.dev;
}

export function degismedi(k: Konum | undefined, st: Stats): boolean {
  return !!k && ayniDosya(k, st) && k.boyut === st.size && k.mtime === st.mtimeMs && k.ctime === st.ctimeMs;
}

function baytImzasi(fd: number, konum: number, uzunluk: number): string {
  const buf = Buffer.alloc(uzunluk);
  const n = readSync(fd, buf, 0, uzunluk, konum);
  return imza(buf.subarray(0, n));
}

export function satirlariOku(yol: string, st: Stats, eski: Konum | undefined, sifirla: () => void,
  satirIsle: (satir: Buffer) => void): Konum {
  const fd = openSync(yol, 'r');
  try {
    const acilan = fstatSync(fd);
    if (!acilan.isFile() || !ayniDosya(st, acilan) || acilan.size < st.size) throw new Error('Dosya değişti');
    const ornek = 4096;
    const korunuyor = eski && ayniDosya(eski, st) && st.size > eski.boyut
      && eski.basImza === baytImzasi(fd, 0, Math.min(ornek, eski.konum))
      && eski.sonImza === baytImzasi(fd, Math.max(0, eski.konum - ornek), Math.min(ornek, eski.konum));
    if (!korunuyor) sifirla();
    let konum = korunuyor ? eski.konum : 0;
    let okunan = konum;
    let parcalar: Buffer[] = [];
    const tampon = Buffer.allocUnsafe(1024 * 1024);
    while (okunan < st.size) {
      const n = readSync(fd, tampon, 0, Math.min(tampon.length, st.size - okunan), okunan);
      if (n === 0) throw new Error('Dosya kısaldı');
      let bas = 0;
      const veri = tampon.subarray(0, n);
      for (let bit = veri.indexOf(10); bit !== -1; bit = veri.indexOf(10, bas)) {
        const parca = veri.subarray(bas, bit);
        satirIsle(parcalar.length === 0 ? parca : Buffer.concat([...parcalar, parca]));
        parcalar = [];
        bas = bit + 1;
        konum = okunan + bas;
      }
      if (bas < n) parcalar.push(Buffer.from(veri.subarray(bas)));
      okunan += n;
    }
    if (parcalar.length > 0) {
      const son = parcalar.length === 1 ? parcalar[0]! : Buffer.concat(parcalar);
      // Son kayıt satır sonu olmadan da tamamlanmış olabilir. Yarım JSON'u sonraki okumaya bırak.
      const kayit = json(son.toString('utf8'));
      if (typeof kayit?.type === 'string' || typeof kayit?.tur === 'string') {
        satirIsle(son);
        konum = okunan;
      }
    }
    return { boyut: st.size, konum, mtime: st.mtimeMs, ctime: st.ctimeMs, dogum: st.birthtimeMs,
      inode: st.ino, aygit: st.dev, basImza: baytImzasi(fd, 0, Math.min(ornek, konum)),
      sonImza: baytImzasi(fd, Math.max(0, konum - ornek), Math.min(ornek, konum)) };
  } finally { closeSync(fd); }
}

type YeniDurum = Omit<DosyaDurumu, 'konum'>;
const yeniDurum = (saglayici: DosyaDurumu['saglayici']): YeniDurum => ({ saglayici, kayitlar: [],
  gptModern: false, gptEski: false, model: 'Bilinmiyor', proje: 'Bilinmiyor' });

function claudeSatiri(d: YeniDurum, satir: Buffer, bas: number): void {
  if (!satir.includes('"usage"') || !satir.includes('"assistant"')) return;
  const j = json(satir.toString('utf8'));
  const u = j?.message?.usage;
  if (j?.type !== 'assistant' || !u || j.message.model === '<synthetic>') return;
  const t = zaman(j.timestamp);
  if (!Number.isFinite(t) || t < bas) return;
  const istekId = typeof j.requestId === 'string' && j.requestId ? imza(`c:req:${j.requestId}`) : undefined;
  const id = typeof j.message.id === 'string' && j.message.id ? imza(`c:msg:${j.message.id}`) : istekId;
  if (!id) return;
  // output_tokens_details bir kırılım. thinking_tokens'ı tekrar ekleme.
  d.kayitlar.push({ id, istekId, t, model: modelAdi(j.message.model), proje: projeAdi(j.cwd),
    girdi: sayi(u.input_tokens), cikti: sayi(u.output_tokens), onbellekOkuma: sayi(u.cache_read_input_tokens),
    onbellekYazma: sayi(u.cache_creation_input_tokens) });
}

function gptSayilari(u: Record<string, unknown>): [number, number, number, number] {
  const girdi = sayi(u.input_tokens);
  return [girdi, Math.min(girdi, sayi(u.cached_input_tokens)), sayi(u.output_tokens), sayi(u.cache_write_input_tokens)];
}

function gptSatiri(d: YeniDurum, satir: Buffer, bas: number, dosyaId: string): void {
  if (!['"token_usage_record"', '"token_count"', '"turn_context"', '"session_meta"'].some(alan => satir.includes(alan))) return;
  const j = json(satir.toString('utf8'));
  const p = j?.payload;
  if (!p) return;
  if (j.type === 'session_meta' || j.type === 'turn_context') {
    if (p.cwd) d.proje = projeAdi(p.cwd);
    if (p.model) d.model = modelAdi(p.model);
    if (j.type === 'session_meta' && typeof p.id === 'string' && p.id) {
      d.oturumId = imza(`g:sess:${p.id.toLowerCase()}`);
    }
    return;
  }
  const t = zaman(j.timestamp);
  if (!Number.isFinite(t)) return;
  let id: string;
  let sayilar: ReturnType<typeof gptSayilari>;
  if (j.type === 'token_usage_record' && p.usage && typeof p.response_id === 'string' && p.response_id) {
    if (!d.gptModern) {
      d.kayitlar = d.kayitlar.filter(k => k.t < t - 5_000);
      d.gptEski = d.kayitlar.length > 0;
    }
    d.gptModern = true;
    if (typeof p.session_id === 'string' && p.session_id) {
      d.oturumId = imza(`g:sess:${p.session_id.toLowerCase()}`);
    }
    sayilar = gptSayilari(p.usage);
    id = imza(`g:response:${p.response_id}`);
  } else if (!d.gptModern && j.type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage) {
    const onceki = d.gptToplam;
    const biriken = gptSayilari(p.info.total_token_usage);
    d.gptToplam = biriken;
    if (onceki && biriken.every((n, i) => n === onceki[i])) return;
    if (p.info.last_token_usage) {
      sayilar = gptSayilari(p.info.last_token_usage);
    } else if (onceki && biriken.every((n, i) => n >= onceki[i]!)) {
      sayilar = [biriken[0] - onceki[0], biriken[1] - onceki[1], biriken[2] - onceki[2], biriken[3] - onceki[3]];
    } else return; // İlk kümülatif değerin hangi günlere ait olduğu bilinmez.
    d.gptEski = true;
    id = imza(`g:eski:${dosyaId}:${t}:${biriken.join(',')}`);
  } else return;
  if (t < bas) return;
  const [girdi, cache, cikti, yazma] = sayilar;
  const onbellekOkuma = Math.min(girdi, cache);
  // reasoning_output_tokens output_tokens'ın, cached_input_tokens input_tokens'ın içinde.
  d.kayitlar.push({ id, t, model: p.model ? modelAdi(p.model) : d.model, proje: d.proje,
    girdi: girdi - onbellekOkuma, cikti, onbellekOkuma, onbellekYazma: yazma,
    ...(d.oturumId ? { oturumId: d.oturumId } : {}) });
}

export function oturumOku(yol: string, st: Stats, dosyaId: string, bas: number,
  saglayici: DosyaDurumu['saglayici'], onceki?: DosyaDurumu): DosyaDurumu {
  const dosyaOturum = saglayici === 'gpt' ? UUID_DOSYA_RE.exec(path.basename(yol))?.[1] : undefined;
  const dosyaOturumId = dosyaOturum ? imza(`g:sess:${dosyaOturum.toLowerCase()}`) : undefined;
  let d: YeniDurum = onceki
    ? { ...onceki, kayitlar: onceki.kayitlar.filter(k => k.t >= bas), oturumId: onceki.oturumId ?? dosyaOturumId }
    : { ...yeniDurum(saglayici), ...(dosyaOturumId ? { oturumId: dosyaOturumId } : {}) };
  const konum = satirlariOku(yol, st, onceki?.konum, () => {
    d = { ...yeniDurum(saglayici), ...(dosyaOturumId ? { oturumId: dosyaOturumId } : {}) };
  }, satir => {
    if (saglayici === 'claude') claudeSatiri(d, satir, bas);
    else gptSatiri(d, satir, bas, dosyaId);
  });
  return { ...d, kayitlar: tekillestir(d.kayitlar), konum };
}

export function tekillestir(kayitlar: readonly Kayit[]): Kayit[] {
  const eslesme = new Map<string, string | null>();
  for (const k of kayitlar) {
    if (!k.istekId || k.istekId === k.id) continue;
    const onceki = eslesme.get(k.istekId);
    eslesme.set(k.istekId, onceki === undefined || onceki === k.id ? k.id : null);
  }
  const benzersiz = new Map<string, Kayit>();
  for (const k of kayitlar) {
    const id = eslesme.get(k.id) ?? k.id;
    const onceki = benzersiz.get(id);
    if (!onceki) {
      benzersiz.set(id, k);
      continue;
    }
    const ilk = k.t < onceki.t ? k : onceki;
    const zengin = k.cikti > onceki.cikti || (k.cikti === onceki.cikti && toplam(k) > toplam(onceki)) ? k : onceki;
    const diger = zengin === k ? onceki : k;
    const istekId = zengin.istekId ?? diger.istekId;
    const oturumId = zengin.oturumId ?? diger.oturumId;
    benzersiz.set(id, {
      ...zengin,
      t: ilk.t,
      proje: ilk.proje === 'Bilinmiyor' ? zengin.proje : ilk.proje,
      ...(istekId ? { istekId } : {}),
      ...(oturumId ? { oturumId } : {}),
    });
  }
  return [...benzersiz.values()];
}
