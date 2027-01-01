import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import { TuketimServisi } from '../src/server/tuketim.ts';
import { ozetle } from '../src/server/tuketim/hesap.ts';
import type { AralikAdi } from '../src/server/tuketim/hesap.ts';
import { imza, oturumOku, projeAdi, projeAdiOnbellegiTemizle, yolKimligi } from '../src/server/tuketim/okuma.ts';
import { SeritTuketimi } from '../src/server/tuketim/serit.ts';
import type { TuketimKaynaklari } from '../src/server/tuketim/tarayici.ts';

const yerel = (gun: number, saat: number, dakika = 0, saniye = 0) => new Date(2026, 11, gun, saat, dakika, saniye);
const iso = (gun: number, saat: number, dakika = 0, saniye = 0) => yerel(gun, saat, dakika, saniye).toISOString();

function yaz(yol: string, metin: string): void {
  mkdirSync(path.dirname(yol), { recursive: true });
  writeFileSync(yol, metin);
}
const jsonl = (...satirlar: object[]) => satirlar.map(satir => JSON.stringify(satir) + '\n').join('');
const claude = (id: string | undefined, cikti: number, timestamp = iso(29, 8), requestId = 'istek') => ({
  type: 'assistant', timestamp, cwd: 'D:/Projeler/Örnek', requestId,
  message: { id, model: 'claude-test', content: [{ text: 'HAM_KONUSMA_SENTINEL' }], usage: {
    input_tokens: 4, output_tokens: cikti, cache_read_input_tokens: 100, cache_creation_input_tokens: 5,
    output_tokens_details: { thinking_tokens: 3 },
  } },
});
const gptKullanim = (girdi: number, cikti: number, onbellek = 10) => ({ input_tokens: girdi, output_tokens: cikti,
  cached_input_tokens: onbellek, reasoning_output_tokens: 3, total_tokens: girdi + cikti });
const gptTur = (id: string, timestamp: string, usage: ReturnType<typeof gptKullanim>) => ({
  type: 'token_usage_record', timestamp, payload: { response_id: id, model: 'gpt-test', usage,
    session_id: 'oturum', turn_id: 'tur', turn_token_usage: usage, thread_token_usage: gptKullanim(2000, 400) },
});
const gptOlay = (timestamp: string, son: ReturnType<typeof gptKullanim> | undefined, toplam: ReturnType<typeof gptKullanim>) => ({
  type: 'event_msg', timestamp, payload: { type: 'token_count', info: { last_token_usage: son, total_token_usage: toplam } },
});

describe('Tüketim', () => {
  let kok: string;
  let kaynak: TuketimKaynaklari;
  let servisler: TuketimServisi[];

  beforeEach(() => {
    kok = mkdtempSync(path.resolve('test', 'tuketim-test-'));
    kaynak = { claudeProjeleri: path.join(kok, 'claude'), gptOturumlari: path.join(kok, 'gpt'), defter: path.join(kok, 'defter.jsonl'),
      geminiProjeleri: [path.join(kok, 'proje')], veriKlasoru: path.join(kok, 'onbellek'), simdi: yerel(29, 12).getTime() };
    servisler = [];
  });

  afterEach(async () => {
    await Promise.all(servisler.map(servis => servis.kapat()));
    rmSync(kok, { recursive: true, force: true, maxRetries: 10 });
  });

  function kur() {
    const servis = new TuketimServisi(kaynak);
    servisler.push(servis);
    return servis;
  }

  async function bekle(servis: TuketimServisi, ad: AralikAdi = '7') {
    return vi.waitFor(() => {
      const sonuc = servis.oku(ad);
      expect(sonuc.tarama.durum).toBe('hazir');
      return sonuc;
    }, { timeout: 8_000, interval: 25 });
  }

  it('ilk istekte tarama döner, Claude satır ve dosyalar arası kopyayı tekilleştirir', async () => {
    yaz(path.join(kaynak.claudeProjeleri, 'ana.jsonl'), jsonl(claude('msg-1', 8), claude('msg-1', 8), claude(undefined, 8)));
    yaz(path.join(kaynak.claudeProjeleri, 'ozgecmis.jsonl'), jsonl(claude('msg-1', 12, iso(29, 9))));
    yaz(path.join(kaynak.claudeProjeleri, 'ana', 'subagents', 'alt.jsonl'), jsonl(claude(undefined, 6, iso(29, 10), 'alt'), claude(undefined, 6, iso(29, 10), 'alt')));
    const servis = kur();
    expect(servis.oku('7').tarama.durum).toBe('taraniyor');
    const sonuc = await bekle(servis);
    expect(sonuc.saglayicilar.claude).toEqual({ toplam: 236, istek: 2, girdi: 8, cikti: 18, onbellekOkuma: 200, onbellekYazma: 10, veriBasi: iso(29, 8) });
    expect(sonuc.projeler).toEqual([{ ad: 'Örnek', claude: 236, gpt: 0, gemini: 0, toplam: 236 }]);
    expect(sonuc.modeller).toHaveLength(1);
    const veri = readFileSync(path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json'), 'utf8');
    expect(veri).not.toMatch(/HAM_KONUSMA_SENTINEL|D:\/Projeler|msg-1/);
  });

  it('Codex tur kayıtlarını yerel gece yarısına göre böler ve kümülatif eşlerini eklemez', async () => {
    const once = iso(28, 23, 59);
    const sonra = iso(29, 0, 1);
    const ilk = gptKullanim(100, 12, 40);
    const ikinci = gptKullanim(210, 19, 130);
    yaz(path.join(kaynak.gptOturumlari, '2026', 'rollout.jsonl'), jsonl(
      gptOlay(once, ilk, gptKullanim(2_000, 400)), gptTur('r1', once, ilk),
      gptTur('r2', sonra, ikinci), gptOlay(sonra, ikinci, gptKullanim(2_210, 419)), gptTur('r2', sonra, ikinci),
    ));
    const servis = kur();
    const sonuc = await bekle(servis);
    expect(sonuc.saglayicilar.gpt).toMatchObject({ girdi: 140, cikti: 31, onbellekOkuma: 170, toplam: 341, istek: 2 });
    expect(sonuc.gunler.slice(-2)).toEqual([
      { gun: '2026-12-28', claude: null, gpt: 112, gemini: null }, { gun: '2026-12-29', claude: null, gpt: 229, gemini: null },
    ]);
    expect(servis.oku('bugun').saglayicilar.gpt?.toplam).toBe(229);
  });

  it('eski Codex oturumunda yalnız gerçek artışları alır', async () => {
    const t = iso(29, 10);
    const ilk = gptKullanim(54, 12, 20);
    const son = gptKullanim(100, 28, 60);
    yaz(path.join(kaynak.gptOturumlari, 'eski.jsonl'), jsonl(gptOlay(t, ilk, ilk), gptOlay(t, ilk, ilk), gptOlay(t, undefined, son)));
    const sonuc = await bekle(kur());
    expect(sonuc.saglayicilar.gpt).toMatchObject({ toplam: 128, istek: 2, girdi: 40, onbellekOkuma: 60 });
  });

  it('yarım satırı bekler, bayt konumundan devam eder ve yenilenen dosyayı baştan okur', async () => {
    const yol = path.join(kaynak.claudeProjeleri, 'devam.jsonl');
    const ilk = jsonl(claude('a', 8));
    const ek = jsonl(claude('b', 9, iso(29, 9), 'b'));
    yaz(yol, ilk + ek.slice(0, -11));
    let servis = kur();
    expect((await bekle(servis)).saglayicilar.claude?.istek).toBe(1);
    await servis.kapat();
    const disk = path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json');
    expect(readFileSync(disk, 'utf8')).toContain(`"konum":${Buffer.byteLength(ilk)}`);
    appendFileSync(yol, ek.slice(-11));
    servis = kur();
    expect((await bekle(servis)).saglayicilar.claude?.istek).toBe(2);
    await servis.kapat();
    yaz(yol, jsonl(claude('c', 7)));
    servis = kur();
    expect((await bekle(servis)).saglayicilar.claude).toMatchObject({ istek: 1, cikti: 7 });
    await servis.kapat();
    renameSync(yol, yol + '.eski');
    yaz(yol, jsonl(claude('d', 9), claude('e', 11)).trimEnd());
    expect((await bekle(kur())).saglayicilar.claude).toMatchObject({ istek: 2, cikti: 20 });
  });

  it('bozuk önbelleği kaynaklardan yeniden kurar, boş gün ve sağlayıcıları null döndürür', async () => {
    const disk = path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json');
    yaz(disk, '{"surum":1,"dosyalar":{');
    const servis = kur();
    const bos = await bekle(servis);
    expect(bos.saglayicilar).toEqual({ claude: null, gpt: null, gemini: null });
    expect(bos.gunler).toHaveLength(7);
    expect(bos.gunler.every(g => g.claude === null && g.gpt === null && g.gemini === null)).toBe(true);
    expect(bos.kazanc.arkaToken).toBeNull();
    await servis.kapat();
    expect(JSON.parse(readFileSync(disk, 'utf8'))).toEqual({ surum: 2, dosyalar: {} });
    yaz(disk, JSON.stringify({ surum: 2, dosyalar: { sahte: { konum: 1000 } } }));
    yaz(path.join(kaynak.claudeProjeleri, 'okunur.jsonl'), jsonl(claude('a', 8)));
    expect((await bekle(kur())).saglayicilar.claude?.istek).toBe(1);
  });

  it('iki tam örtüşen 30 dakikalık işi ölçer, aralığı kırpar ve bitmemiş işi ayrı sayar', async () => {
    yaz(kaynak.defter, jsonl(
      { tur: 'basla', id: 'a', ajan: 'gpt', t: iso(29, 8), gorev: 'HAM_GOREV_SENTINEL' },
      { tur: 'basla', id: 'b', ajan: 'neon', t: iso(29, 8) },
      { tur: 'bitir', id: 'a', t: iso(29, 8, 30) }, { tur: 'bitir', id: 'b', t: iso(29, 8, 30) },
      { tur: 'basla', id: 'yarim', ajan: 'gpt', t: iso(29, 9) },
    ));
    const servis = kur();
    const sonuc = await bekle(servis);
    expect(sonuc.kazanc).toMatchObject({ isSayisi: 2, toplamIsMs: 3_600_000, kaplananMs: 1_800_000, ortusenMs: 1_800_000, sureyiBilinmeyen: 1 });
    expect(JSON.stringify(sonuc.kazanc)).not.toContain('HAM_GOREV_SENTINEL');
    await servis.kapat();
    appendFileSync(kaynak.defter, jsonl({ tur: 'basla', id: 'gece', ajan: 'claude', t: iso(28, 23, 30) },
      { tur: 'bitir', id: 'gece', t: iso(29, 0, 15) }));
    expect((await bekle(kur(), 'bugun')).kazanc).toMatchObject({ isSayisi: 3, toplamIsMs: 4_500_000, kaplananMs: 2_700_000, ortusenMs: 1_800_000 });
  });

  it('Gemini kullanımını ilk istekten önce arşivler ve aynı adla yeniden koşulunca geçmişi korur', async () => {
    const proje = kaynak.geminiProjeleri[0]!;
    const log = path.join(proje, '.neon-lanes', 'serit.log');
    const yol = path.join(proje, '.neon-lanes', 'serit.json');
    const cikti = (id: string) => JSON.stringify({ conversation_id: id, status: 'SUCCESS', duration_seconds: 60,
      response: 'HAM_GEMINI_SENTINEL', usage: { input_tokens: 80, output_tokens: 20, thinking_tokens: 9, cache_read_tokens: 500, total_tokens: 100 } });
    yaz(kaynak.defter, jsonl({ tur: 'basla', id: 'bir', ajan: 'neon', proje, log, t: iso(29, 8), model: 'gemini-test' },
      { tur: 'bitir', id: 'bir', t: iso(29, 8, 1, 5) }));
    yaz(yol, cikti('ilk'));
    utimesSync(yol, yerel(29, 8, 1), yerel(29, 8, 1));
    const servis = kur();
    servis.baslat();
    const arsiv = path.join(kaynak.veriKlasoru, 'tuketim-gemini.json');
    await vi.waitFor(() => expect(existsSync(arsiv)).toBe(true), { timeout: 8_000 });
    await servis.kapat();
    yaz(yol, cikti('ikinci'));
    utimesSync(yol, yerel(29, 9, 1), yerel(29, 9, 1));
    const sonuc = await bekle(kur());
    expect(sonuc.saglayicilar.gemini).toMatchObject({ toplam: 1200, istek: 2, girdi: 160, cikti: 40, onbellekOkuma: 1000 });
    expect(sonuc.kazanc.arkaToken).toBe(600);
    expect(readFileSync(arsiv, 'utf8')).not.toContain('HAM_GEMINI_SENTINEL');
    expect(sonuc.notlar.join(' ')).toMatch(/ezilmiş/);
  });

  it.each([true, false])('Bölüm 5.7: geç gelen Gemini bitişi kullanımı yeni güne taşır (oturum kimliği: %s)', (kimlikVar) => {
    const proje = kaynak.geminiProjeleri[0]!;
    const serit = path.join(proje, '.neon-lanes', 'gece');
    const bas = new Date(2026, 11, 31, 23, 58, 30);
    const yazilma = new Date(2026, 11, 31, 23, 59, 30);
    const bit = new Date(2027, 0, 1, 0, 0, 5);
    yaz(serit + '.json', JSON.stringify({
      ...(kimlikVar ? { conversation_id: 'gece-oturumu' } : {}),
      status: 'SUCCESS', duration_seconds: 60,
      usage: { input_tokens: 80, output_tokens: 20, total_tokens: 100 },
    }));
    utimesSync(serit + '.json', yazilma, yazilma);
    const arsiv = path.join(kaynak.veriKlasoru, 'tuketim-gemini.json');
    const okuyucu = new SeritTuketimi(kaynak.defter, [proje], arsiv);
    okuyucu.yenile(true);
    expect(okuyucu.kayitlar()).toMatchObject([{ t: yazilma.getTime() }]);

    yaz(serit + '.meta', `started: ${bas.toISOString()}\nfinished: ${bit.toISOString()}\nconv: gece-oturumu\n`);
    okuyucu.yenile(true);
    expect(okuyucu.kayitlar()).toMatchObject([{ t: bit.getTime() }]);
    const yeniden = new SeritTuketimi(kaynak.defter, [proje], arsiv);
    yeniden.yenile(true);
    expect(yeniden.kayitlar()).toMatchObject([{ t: bit.getTime() }]);
  });

  it('Bölüm 5.11: gece yarısında biten işi yalnız önceki güne sayar', () => {
    const gece = yerel(29, 0).getTime();
    const bos = { claude: [], gpt: [], gemini: [] };
    const isler = [{ id: 'gece', ajan: 'claude' as const, bas: gece - 60_000, bit: gece }];
    expect(ozetle('bugun', gece + 60_000, bos, isler, []).kazanc).toMatchObject({ isSayisi: 0, toplamIsMs: 0, isler: [] });
    expect(ozetle('7', gece + 60_000, bos, isler, []).kazanc).toMatchObject({ isSayisi: 1, toplamIsMs: 60_000 });
  });

  it('HTTP ucu token başlığı olmadan reddeder ve aralık seçimini doğrular', async () => {
    const app = Fastify();
    const guard = createGuard(4548);
    const host = '127.0.0.1:4548';
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, { tuketim: kur(), durumOku: () => { throw new Error('kullanılmıyor'); }, raporOku: () => undefined,
      isVarMi: () => false, komutBaslat: () => ({ id: '' }), mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {} });
    try {
      expect((await app.inject({ url: '/api/tuketim?aralik=7', headers: { host } })).statusCode).toBe(403);
      const headers = { host, 'x-orkestra-token': guard.token };
      expect((await app.inject({ url: '/api/tuketim?aralik=365', headers })).statusCode).toBe(400);
      const sonuc = await app.inject({ url: '/api/tuketim', headers });
      expect(sonuc.statusCode).toBe(200);
      expect(sonuc.json()).toMatchObject({ aralik: { ad: '7' }, tarama: { durum: 'taraniyor' } });
    } finally { await app.close(); }
  });

  it('GPT şerit günlüğündeki session id ile Codex oturumunu eşleyip arkaToken toplamına ekler', async () => {
    const sid = '01a2c29d-5f96-7910-9e34-359dc24faab9';
    const proje = kaynak.geminiProjeleri[0]!;
    const gptLog = path.join(proje, '.codex-lanes', 'sema.log');
    yaz(gptLog, `OpenAI Codex v0.180.0\nsession id: ${sid}\nuser\nGOAL: Şema\n`);
    utimesSync(gptLog, yerel(29, 8, 10), yerel(29, 8, 10));
    yaz(path.join(kaynak.gptOturumlari, '2026', `rollout-2026-12-29-${sid}.jsonl`), jsonl(
      { type: 'session_meta', timestamp: iso(29, 8), payload: { id: sid, cwd: proje } },
      { type: 'token_usage_record', timestamp: iso(29, 8, 5), payload: { response_id: 'r-gpt-1', model: 'gpt-test', session_id: sid, usage: gptKullanim(1000, 200, 600) } },
    ));
    yaz(kaynak.defter, jsonl(
      { tur: 'basla', id: 'gpt-sema-1', ajan: 'gpt', proje, log: gptLog, t: iso(29, 8), model: 'gpt-test' },
      { tur: 'bitir', id: 'gpt-sema-1', t: iso(29, 8, 10), cikis: 0, durum: 'tamam' },
    ));
    const sonuc = await bekle(kur());
    expect(sonuc.kazanc.arkaToken).toBe(1200);
    // Yeni işlenen kırılımı önbellek okumasını (600) hariç tutar: 400 girdi + 200 çıktı = 600
    expect(sonuc.gunlerYeni.at(-1)?.gpt).toBe(600);
    expect(sonuc.projelerYeni[0]?.gpt).toBe(600);
  });

  it('worktree klasörünü git common dir üzerinden ana depoya bağlar; silinmiş klasörde ad kalır', () => {
    projeAdiOnbellegiTemizle();
    const anaDepo = path.join(kok, 'orkestra');
    const wtGit = path.join(anaDepo, '.git', 'worktrees', 'oz-sade');
    const wtKlasor = path.join(kok, 'lanes', 'oz-sade');
    mkdirSync(wtGit, { recursive: true });
    mkdirSync(wtKlasor, { recursive: true });
    writeFileSync(path.join(wtGit, 'commondir'), '../..\n', 'utf8');
    writeFileSync(path.join(wtKlasor, '.git'), `gitdir: ${wtGit.replaceAll('\\', '/')}\n`, 'utf8');

    expect(projeAdi(wtKlasor)).toBe('orkestra');
    expect(projeAdi(path.join(kok, 'lanes', 'silinmis-emsal'))).toBe('silinmis-emsal');
  });

  it('Bulgu 1: surum 1 oturum önbelleği yeniden kurulup oturumId/worktree düzeltir; Gemini arşivi silinmeden yükseltilir', async () => {
    projeAdiOnbellegiTemizle();
    const anaDepo = path.join(kok, 'orkestra');
    const wtGit = path.join(anaDepo, '.git', 'worktrees', 'oz-eski');
    const wtKlasor = path.join(kok, 'lanes', 'oz-eski');
    mkdirSync(wtGit, { recursive: true });
    mkdirSync(wtKlasor, { recursive: true });
    writeFileSync(path.join(wtGit, 'commondir'), '../..\n', 'utf8');
    writeFileSync(path.join(wtKlasor, '.git'), `gitdir: ${wtGit.replaceAll('\\', '/')}\n`, 'utf8');

    const sid = '01a2c29d-1111-7910-9e34-359dc24faab9';
    const gptLog = path.join(wtKlasor, '.codex-lanes', 'eski.log');
    yaz(gptLog, `OpenAI Codex\nsession id: ${sid}\n`);
    utimesSync(gptLog, yerel(29, 8, 10), yerel(29, 8, 10));
    const gptDosya = path.join(kaynak.gptOturumlari, '2026', `rollout-2026-12-29-${sid}.jsonl`);
    yaz(gptDosya, jsonl(
      { type: 'session_meta', timestamp: iso(29, 8), payload: { id: sid, cwd: wtKlasor } },
      { type: 'token_usage_record', timestamp: iso(29, 8, 5), payload: { response_id: 'r-b1', model: 'gpt-test', session_id: sid, usage: gptKullanim(500, 100, 200) } },
    ));
    yaz(kaynak.defter, jsonl(
      { tur: 'basla', id: 'gpt-b1', ajan: 'gpt', proje: wtKlasor, log: gptLog, t: iso(29, 8), model: 'gpt-test' },
      { tur: 'bitir', id: 'gpt-b1', t: iso(29, 8, 10) },
      { tur: 'basla', id: 'neon-b1', ajan: 'neon', proje: wtKlasor, log: path.join(wtKlasor, '.neon-lanes', 'b1.log'), t: iso(29, 9), model: 'gemini-test' },
      { tur: 'bitir', id: 'neon-b1', t: iso(29, 9, 5) },
    ));

    // Eski surum:1 oturum önbelleği: değişmemiş dosya için oturumId eksik, proje eski worktree adında donmuş
    const st = statSync(gptDosya);
    const dosyaId = imza(`gpt:${yolKimligi(gptDosya)}`);
    const gercekDurum = oturumOku(gptDosya, st, dosyaId, 0, 'gpt');
    yaz(path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json'), JSON.stringify({
      surum: 1,
      dosyalar: {
        [dosyaId]: {
          ...gercekDurum,
          oturumId: undefined,
          proje: 'oz-eski',
          kayitlar: gercekDurum.kayitlar.map(({ oturumId: _o, ...k }) => ({ ...k, proje: 'oz-eski' })),
        },
      },
    }));

    // Eski surum:1 Gemini arşivi: biri diskten silinmiş (geri gelmeyen!), diğeri eski worktree adında donmuş
    const silinmisId = imza('neon:silinmis-conv');
    const aktifId = imza('neon:aktif-conv');
    const neonJson = path.join(wtKlasor, '.neon-lanes', 'b1.json');
    yaz(neonJson, JSON.stringify({
      conversation_id: 'aktif-conv', status: 'SUCCESS', duration_seconds: 60,
      usage: { input_tokens: 100, output_tokens: 50, cache_read_tokens: 200, total_tokens: 150 },
    }));
    utimesSync(neonJson, yerel(29, 9, 1), yerel(29, 9, 1));
    yaz(path.join(kaynak.veriKlasoru, 'tuketim-gemini.json'), JSON.stringify({
      surum: 1,
      kayitlar: [
        { id: silinmisId, t: yerel(29, 7).getTime(), model: 'gemini-test', proje: 'silinmis-proje', girdi: 40, cikti: 10, onbellekOkuma: 50, onbellekYazma: 0 },
        { id: aktifId, t: yerel(29, 9, 1).getTime(), model: 'gemini-test', proje: 'oz-eski', girdi: 100, cikti: 50, onbellekOkuma: 200, onbellekYazma: 0 },
      ],
    }));

    kaynak.geminiProjeleri = [wtKlasor];
    const sonuc = await bekle(kur());
    // Oturum önbelleği surum 2 olarak yeniden kurulmuş olmalı
    const oturumDisk = JSON.parse(readFileSync(path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json'), 'utf8'));
    expect(oturumDisk.surum).toBe(2);
    expect(sonuc.kazanc.arkaToken).toBe(600 + 350);
    expect(sonuc.projeler.find(p => p.ad === 'orkestra')).toMatchObject({ gpt: 600, gemini: 350 });
    expect(sonuc.projeler.find(p => p.ad === 'oz-eski')).toBeUndefined();
    // Gemini arşivi SİLİNMEMİŞ (silinmisId hâlâ var) ve surum 2'ye yükselmiş olmalı
    expect(sonuc.saglayicilar.gemini).toMatchObject({ istek: 2, toplam: 450 });
    const geminiDisk = JSON.parse(readFileSync(path.join(kaynak.veriKlasoru, 'tuketim-gemini.json'), 'utf8'));
    expect(geminiDisk.surum).toBe(2);
    expect(geminiDisk.kayitlar.some((k: { id: string }) => k.id === silinmisId)).toBe(true);
  });

  it('Bulgu 2: bitişi yazılmamış ama oturumu kesin eşleşen iş arkaTokena girer, süreye girmez; silinmiş günlük tahmin edilmez ve notlara yazılır', async () => {
    const proje = kaynak.geminiProjeleri[0]!;
    const sidYarim = '01a2c29d-2222-7910-9e34-359dc24faab9';
    const sidSilinmis = '01a2c29d-3333-7910-9e34-359dc24faab9';
    const gptLogYarim = path.join(proje, '.codex-lanes', 'yarim.log');
    yaz(gptLogYarim, `OpenAI Codex\nsession id: ${sidYarim}\n`);
    utimesSync(gptLogYarim, yerel(29, 8, 5), yerel(29, 8, 5));
    const neonJsonYarim = path.join(proje, '.neon-lanes', 'nyarim.json');
    yaz(neonJsonYarim, JSON.stringify({
      conversation_id: 'conv-nyarim', status: 'SUCCESS', duration_seconds: 60,
      usage: { input_tokens: 70, output_tokens: 30, cache_read_tokens: 200, total_tokens: 100 },
    }));
    utimesSync(neonJsonYarim, yerel(29, 9, 1), yerel(29, 9, 1));

    yaz(path.join(kaynak.gptOturumlari, '2026', `rollout-a-${sidYarim}.jsonl`), jsonl(
      { type: 'session_meta', timestamp: iso(29, 8), payload: { id: sidYarim, cwd: proje } },
      { type: 'token_usage_record', timestamp: iso(29, 8, 5), payload: { response_id: 'r-yarim', model: 'gpt-test', session_id: sidYarim, usage: gptKullanim(400, 100, 100) } },
    ));
    yaz(path.join(kaynak.gptOturumlari, '2026', `rollout-b-${sidSilinmis}.jsonl`), jsonl(
      { type: 'session_meta', timestamp: iso(29, 10), payload: { id: sidSilinmis, cwd: proje } },
      { type: 'token_usage_record', timestamp: iso(29, 10, 5), payload: { response_id: 'r-sil', model: 'gpt-test', session_id: sidSilinmis, usage: gptKullanim(900, 100, 500) } },
    ));
    yaz(kaynak.defter, jsonl(
      // Bitişi yok ama oturumu kesin eşleşen GPT ve Neon işleri
      { tur: 'basla', id: 'gpt-yarim', ajan: 'gpt', proje, log: gptLogYarim, t: iso(29, 8), model: 'gpt-test' },
      { tur: 'basla', id: 'neon-yarim', ajan: 'neon', proje, log: path.join(proje, '.neon-lanes', 'nyarim.log'), t: iso(29, 9), model: 'gemini-test' },
      // Bitişi var ama .log silinmiş GPT işi: TAHMİNLE eşlenmemeli!
      { tur: 'basla', id: 'gpt-silinmis', ajan: 'gpt', proje, log: path.join(proje, '.codex-lanes', 'yok.log'), t: iso(29, 10), model: 'gpt-test' },
      { tur: 'bitir', id: 'gpt-silinmis', t: iso(29, 10, 10) },
    ));

    const sonuc = await bekle(kur(), 'bugun');
    // arkaToken = 500 (gpt-yarim) + 300 (neon-yarim) = 800; silinmiş günlük (1000) katılmaz!
    expect(sonuc.kazanc.arkaToken).toBe(800);
    // Süre hesabına yalnız bitişi bilinen 1 iş girer
    expect(sonuc.kazanc.isSayisi).toBe(1);
    expect(sonuc.kazanc.toplamIsMs).toBe(600_000);
    expect(sonuc.kazanc.sureyiBilinmeyen).toBe(2);
    expect(sonuc.notlar.join(' ')).toMatch(/1 GPT oturumu.*eşleşmedi/i);
  });

  it('Bulgu 3: oturumOku dosya içi kopyaları önbelleğe yazmadan önce tekilleştirir ve worker önbelleği bellekte tutar', async () => {
    const yol = path.join(kaynak.claudeProjeleri, 'tekrar.jsonl');
    yaz(yol, jsonl(claude('msg-dup', 4), claude('msg-dup', 6), claude('msg-dup', 8), claude('msg-dup', 10)));
    const servis = new TuketimServisi(kaynak, 30);
    servisler.push(servis);
    const ilk = await bekle(servis);
    expect(ilk.saglayicilar.claude?.istek).toBe(1);
    const diskYol = path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json');
    const diskVeri = JSON.parse(readFileSync(diskYol, 'utf8'));
    const dosyalar = Object.values(diskVeri.dosyalar) as { kayitlar: unknown[] }[];
    expect(dosyalar).toHaveLength(1);
    expect(dosyalar[0]!.kayitlar).toHaveLength(1);

    // İkinci taramada diskten baştan okumayıp worker belleğini kullandığını doğrula
    const ilkMtime = statSync(diskYol).mtimeMs;
    await new Promise(r => setTimeout(r, 60));
    const ikinci = await bekle(servis);
    expect(ikinci.saglayicilar.claude?.istek).toBe(1);
    expect(statSync(diskYol).mtimeMs).toBe(ilkMtime);
  });

  it('Bulgu 4: worker çökünce gecikmeli yeniden başlar, postMessage hatası bekliyor kilidini takmaz ve index.ts tuketim.kapat() çağırır', async () => {
    const servis = new TuketimServisi(kaynak, 30, 50);
    servisler.push(servis);
    servis.baslat();
    const ic = servis as unknown as { worker?: { postMessage: (m: unknown) => void; terminate: () => Promise<number> }; bekliyor: boolean };
    expect(ic.worker).toBeDefined();
    const asilPost = ic.worker!.postMessage.bind(ic.worker);
    ic.worker!.postMessage = () => { throw new Error('port kapalı'); };
    const hatali = servis.oku('7');
    expect(hatali.tarama.durum).toBe('hata');
    expect(ic.bekliyor).toBe(false);
    // Sonraki çağrıda toparlanabilmeli
    ic.worker!.postMessage = asilPost;
    await new Promise(r => setTimeout(r, 40));
    const toparlanan = await bekle(servis);
    expect(toparlanan.tarama.durum).toBe('hazir');

    // Worker beklenmedik biçimde çökerse oku() çağrılmadan gecikmeli yeniden başlayıp yeni Gemini kaydını arşivler
    const eskiWorker = ic.worker;
    await eskiWorker!.terminate();
    const proje = kaynak.geminiProjeleri[0]!;
    yaz(path.join(proje, '.neon-lanes', 'yeniden.json'), JSON.stringify({
      conversation_id: 'conv-yeniden', status: 'SUCCESS', duration_seconds: 10,
      usage: { input_tokens: 30, output_tokens: 10, cache_read_tokens: 0, total_tokens: 40 },
    }));
    const arsiv = path.join(kaynak.veriKlasoru, 'tuketim-gemini.json');
    await vi.waitFor(() => {
      expect(ic.worker).toBeDefined();
      expect(ic.worker).not.toBe(eskiWorker);
      expect(existsSync(arsiv)).toBe(true);
      expect(readFileSync(arsiv, 'utf8')).toContain(imza('neon:conv-yeniden'));
    }, { timeout: 6_000, interval: 50 });

    const indexKaynak = readFileSync(path.resolve('src/server/index.ts'), 'utf8');
    expect(indexKaynak).toMatch(/tuketim\.kapat\(\)/);
  });

  it('tüketim API okumaları worker geri çekilme süresini aşmaz', async () => {
    const servis = new TuketimServisi(kaynak, 15_000, 30_000);
    servisler.push(servis);
    const ic = servis as unknown as { worker?: { terminate: () => Promise<number> } };
    vi.useFakeTimers();
    try {
      servis.baslat();
      await ic.worker!.terminate();
      vi.advanceTimersByTime(15_000);
      expect(servis.oku('7').tarama.durum).toBe('hata');
      expect(ic.worker).toBeUndefined();
      vi.advanceTimersByTime(15_000);
      expect(ic.worker).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('tüketim API okumaları beş başarısız yeniden başlatmadan sonra worker başlatmaz', async () => {
    const servis = new TuketimServisi(kaynak, 15_000, 100);
    servisler.push(servis);
    const ic = servis as unknown as { worker?: { terminate: () => Promise<number> } };
    vi.useFakeTimers();
    try {
      servis.baslat();
      for (let i = 0; i < 5; i++) {
        await ic.worker!.terminate();
        vi.advanceTimersByTime(100 * 2 ** i);
        expect(ic.worker).toBeDefined();
      }
      await ic.worker!.terminate();
      vi.advanceTimersByTime(60_000);
      expect(servis.oku('7').tarama.durum).toBe('hata');
      expect(ic.worker).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('birinci düzey proje junction hedefindeki Gemini şeritlerini taramaz', () => {
    const projeKoku = path.join(kok, 'projeler');
    mkdirSync(projeKoku);
    const hedef = path.join(kok, 'ayri-proje');
    yaz(path.join(hedef, '.neon-lanes', 'ornek.json'), JSON.stringify({
      conversation_id: 'junction', status: 'SUCCESS', duration_seconds: 4,
      usage: { input_tokens: 12, output_tokens: 8, cache_read_tokens: 0, total_tokens: 20 },
    }));
    symlinkSync(hedef, path.join(projeKoku, 'baglanti'), 'junction');
    const arsiv = path.join(kaynak.veriKlasoru, 'g.json');
    const serit = new SeritTuketimi(kaynak.defter, [], arsiv, [projeKoku]);
    expect(serit.yenile(true)).toBe(true);
    expect(serit.kayitlar()).toHaveLength(0);
    expect(new SeritTuketimi(kaynak.defter, [hedef], arsiv).yenile(true)).toBe(true);
    expect(new SeritTuketimi(kaynak.defter, [], arsiv).kayitlar()).toHaveLength(1);
  });

  it('Bulgu 5: silinen Gemini yolları gorulen haritasından budanır ve boşta 2 sn yenilemede etkin olmayan projeler taranmaz', () => {
    const proje = kaynak.geminiProjeleri[0]!;
    const geciciJson = path.join(proje, '.neon-lanes', 'gecici.json');
    const cikti = (id: string, inTok: number) => JSON.stringify({
      conversation_id: id, status: 'SUCCESS', duration_seconds: 10,
      usage: { input_tokens: inTok, output_tokens: 10, cache_read_tokens: 0, total_tokens: inTok + 10 },
    });
    yaz(geciciJson, cikti('c-1', 50));
    const serit = new SeritTuketimi(kaynak.defter, [proje], path.join(kaynak.veriKlasoru, 'tuketim-gemini.json'));
    serit.yenile();
    const ic = serit as unknown as { gorulen: Map<string, string> };
    expect(ic.gorulen.has(geciciJson)).toBe(true);

    // Boşta 2 sn tikinde (defter değişmedi, etkin iş yok) pasif proje tekrar taranmaz
    yaz(geciciJson, cikti('c-2', 99));
    serit.yenile();
    expect(serit.kayitlar()).toHaveLength(1);

    // Etkin (yeni başlamış, bitmemiş) neon işi olan proje 2 sn tikinde hemen taranır
    yaz(kaynak.defter, jsonl({ tur: 'basla', id: 'neon-etkin', ajan: 'neon', proje, log: path.join(proje, '.neon-lanes', 'gecici.log'), t: new Date().toISOString() }));
    serit.yenile();
    expect(serit.kayitlar()).toHaveLength(2);
    yaz(geciciJson, cikti('c-3', 77));
    serit.yenile();
    expect(serit.kayitlar()).toHaveLength(3);

    // Dosya silinip tam tarama yapılınca gorulen haritasından budanır
    rmSync(geciciJson);
    serit.yenile(true);
    expect(ic.gorulen.has(geciciJson)).toBe(false);
  });

  it('Bulgu 6: karma eski+yeni Codex oturumunda eski turlar korunur; .meta yoksa ezilen .log mtime ile reddedilir', async () => {
    const proje = kaynak.geminiProjeleri[0]!;
    const ilk = gptKullanim(100, 20, 40);
    const ikinci = gptKullanim(200, 30, 80);
    yaz(path.join(kaynak.gptOturumlari, '2026', 'karma.jsonl'), jsonl(
      gptOlay(iso(29, 8), ilk, ilk),
      gptOlay(iso(29, 9), ikinci, gptKullanim(300, 50, 120)),
      gptTur('r-karma-2', iso(29, 9), ikinci),
    ));

    const sid = '01a2c29d-6666-7910-9e34-359dc24faab9';
    const gptLog = path.join(proje, '.codex-lanes', 'ezilen.log');
    yaz(gptLog, `OpenAI Codex\nsession id: ${sid}\n`);
    // .meta yok ve .log 2 saat sonra ezilmiş
    utimesSync(gptLog, yerel(29, 11), yerel(29, 11));
    yaz(path.join(kaynak.gptOturumlari, '2026', `rollout-${sid}.jsonl`), jsonl(
      { type: 'session_meta', timestamp: iso(29, 11), payload: { id: sid, cwd: proje } },
      { type: 'token_usage_record', timestamp: iso(29, 11, 1), payload: { response_id: 'r-ezilen', model: 'gpt-test', session_id: sid, usage: gptKullanim(500, 50, 100) } },
    ));
    yaz(kaynak.defter, jsonl(
      { tur: 'basla', id: 'gpt-eski-is', ajan: 'gpt', proje, log: gptLog, t: iso(29, 8), model: 'gpt-test' },
      { tur: 'bitir', id: 'gpt-eski-is', t: iso(29, 8, 10) },
    ));

    const sonuc = await bekle(kur());
    // Karma oturumda 2 tur (120 + 230 = 350) + ezilen (550) = 900, 3 istek
    expect(sonuc.saglayicilar.gpt).toMatchObject({ istek: 3, toplam: 900 });
    // Ezilen .log eski işe bağlanmamış olmalı
    expect(sonuc.kazanc.arkaToken).toBeNull();
  });

  it('Bulgu 7: projeKokleri alt klasörleri taranır, meta.finished zamanı kullanılır, 25 sn farkla şerit eşlenir ve uyumsuz bayrağı sıfırlanır', () => {
    const ustKok = path.join(kok, 'siteler');
    const altProje = path.join(ustKok, 'alt-proje');
    const jsonYol = path.join(altProje, '.neon-lanes', 'gec.json');
    const metaYol = path.join(altProje, '.neon-lanes', 'gec.meta');
    const logYol = path.join(altProje, '.neon-lanes', 'gec.log');
    yaz(kaynak.defter, jsonl(
      { tur: 'basla', id: 'neon-gec', ajan: 'neon', proje: altProje, log: logYol, t: iso(29, 23, 50), model: 'gemini-test' },
      { tur: 'bitir', id: 'neon-gec', t: iso(29, 23, 55) },
    ));
    yaz(jsonYol, JSON.stringify({
      conversation_id: 'conv-gec', status: 'SUCCESS', duration_seconds: 275,
      usage: { input_tokens: 100, output_tokens: 20, cache_read_tokens: 0, total_tokens: 120 },
    }));
    // mtime ertesi gün 00:05 ama meta.finished 29 Ara 23:55 (conv eşleşiyor); ayrıca başlangıç farkı 25 sn
    utimesSync(jsonYol, yerel(30, 0, 5), yerel(30, 0, 5));
    yaz(metaYol, `started: ${iso(29, 23, 50)}\nfinished: ${iso(29, 23, 55)}\nconv: conv-gec\nmodel: gemini-test\n`);

    // Ayrı bir proje kökü altında defterde olmayan şerit + uyumsuz şema sıfırlama testi
    const baskaAlt = path.join(ustKok, 'deftersiz');
    const bozukYol = path.join(baskaAlt, '.neon-lanes', 'bozuk.json');
    yaz(bozukYol, JSON.stringify({
      conversation_id: 'conv-bozuk', status: 'SUCCESS', duration_seconds: 10,
      usage: { input_tokens: 100, output_tokens: 20, cache_read_tokens: 0, total_tokens: 999 },
    }));

    const serit = new SeritTuketimi(kaynak.defter, [], path.join(kaynak.veriKlasoru, 'tuketim-gemini.json'), [ustKok]);
    serit.yenile();
    expect(serit.semaUyumsuz()).toBe(true);
    const kayit = serit.kayitlar().find(k => k.id === imza('neon:conv-gec'));
    expect(kayit).toBeDefined();
    expect(kayit!.t).toBe(yerel(29, 23, 55).getTime());
    expect(kayit!.isId).toBeDefined();

    // Bozuk dosya silinince uyumsuz bayrağı sıfırlanmalı
    rmSync(bozukYol);
    serit.yenile(true);
    expect(serit.semaUyumsuz()).toBe(false);

    // 25 sn delta ile conv olmadan da eşleşme (sekme-yonleri / duzelt5 durumu)
    const gec2Yol = path.join(altProje, '.neon-lanes', 'gec2.json');
    const gec2Log = path.join(altProje, '.neon-lanes', 'gec2.log');
    appendFileSync(kaynak.defter, jsonl(
      { tur: 'basla', id: 'neon-gec2', ajan: 'neon', proje: altProje, log: gec2Log, t: iso(29, 10, 0, 0), model: 'gemini-test' },
    ));
    yaz(gec2Yol, JSON.stringify({
      conversation_id: 'conv-gec2', status: 'SUCCESS', duration_seconds: 60,
      usage: { input_tokens: 50, output_tokens: 10, cache_read_tokens: 0, total_tokens: 60 },
    }));
    // mtime - 60s = 10:00:25 -> is.bas'tan 25 sn fark
    utimesSync(gec2Yol, yerel(29, 10, 1, 25), yerel(29, 10, 1, 25));
    serit.yenile(true);
    const kayit2 = serit.kayitlar().find(k => k.id === imza('neon:conv-gec2'));
    expect(kayit2?.isId).toBeDefined();
  });

  it('Bulgu 8: veriBasi seçili aralıkla sınırlıdır ve gece yarısı geçince 15 sn beklemeden tarama başlar', () => {
    const simdi = yerel(29, 12).getTime();
    const eskiGem = yerel(1, 10).getTime() - 40 * 86_400_000;
    const bugunGem = yerel(29, 9).getTime();
    const ozet = ozetle('bugun', simdi, {
      claude: [],
      gpt: [],
      gemini: [
        { id: imza('g1'), t: eskiGem, model: 'gemini-test', proje: 'p', girdi: 10, cikti: 5, onbellekOkuma: 0, onbellekYazma: 0 },
        { id: imza('g2'), t: bugunGem, model: 'gemini-test', proje: 'p', girdi: 20, cikti: 10, onbellekOkuma: 0, onbellekYazma: 0 },
      ],
    }, [], []);
    expect(ozet.saglayicilar.gemini?.veriBasi).toBe(new Date(bugunGem).toISOString());

    // Gece yarısı geçişi: 23:59:55 -> 00:00:02 (yalnız 7 sn geçmiş < 15_000 ms)
    vi.useFakeTimers();
    try {
      vi.setSystemTime(yerel(29, 23, 59, 55));
      const servis = new TuketimServisi(kaynak, 15_000);
      servisler.push(servis);
      const ic = servis as unknown as { sonTarama: number; bekliyor: boolean; tarama: { durum: string } };
      ic.sonTarama = yerel(29, 23, 59, 55).getTime();
      ic.bekliyor = false;
      ic.tarama = { durum: 'hazir' };

      vi.setSystemTime(yerel(30, 0, 0, 2));
      const ertesiGun = servis.oku('bugun');
      expect(ertesiGun.tarama.durum).toBe('taraniyor');
    } finally {
      vi.useRealTimers();
    }
  });
});
