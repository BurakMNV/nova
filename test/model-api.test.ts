import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { komutYonlendir } from '../src/server/anaAkis.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { ModelKaynagi } from '../src/server/modeller.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import type { YedekSurecBaslat } from '../src/server/runner/yedek.ts';
import { createGuard } from '../src/server/security.ts';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query }));

describe('Model seçimi API akışı', () => {
  let kok: string;
  let proje: string;
  let app: ReturnType<typeof Fastify>;
  let jobs: JobManager;
  let durum: DurumMerkezi;
  let headers: Record<string, string>;
  let claudeHome: string;
  let baslat: ReturnType<typeof vi.fn<YedekSurecBaslat>>;
  let briefs: string[];
  const rapor = 'Raporun başı.\n' + 'x'.repeat(4000) + '\nRaporun sonu.';

  beforeEach(() => {
    query.mockReset();
    vi.stubEnv('CODEX_GLOBAL_QUOTA_MARKER', undefined);
    vi.stubEnv('CODEX_QUOTA_COOLDOWN_MIN', undefined);
    kok = mkdtempSync(path.join(tmpdir(), 'orkestra-model-api-'));
    proje = path.join(kok, 'proje');
    mkdirSync(proje);
    mkdirSync(path.join(proje, '.git'));
    claudeHome = path.join(kok, 'claude');
    const codexWrapper = path.join(claudeHome, 'run-codex-lane.sh');
    const geminiWrapper = path.join(claudeHome, 'run-gemini-lane.sh');
    mkdirSync(claudeHome, { recursive: true });
    writeFileSync(codexWrapper, '');
    writeFileSync(geminiWrapper, '');
    briefs = [];
    baslat = vi.fn<YedekSurecBaslat>(async (_komut, args, opts) => {
      briefs.push(readFileSync(args.at(-1)!, 'utf8'));
      const gpt = opts.env?.ORKESTRA_OPERATOR_MODEL?.startsWith('gpt-');
      const raporDir = path.join(proje, gpt ? '.codex-' + 'lane' + 's' : '.gemini-' + 'lane' + 's');
      mkdirSync(raporDir, { recursive: true });
      writeFileSync(path.join(raporDir, args[2] + (gpt ? '.report' : '.report.md')), rapor);
      return 0;
    });
    const modelKaynagi = new ModelKaynagi(kok, {
      codexDosyasi: path.join(kok, 'models_cache.json'),
      agyListele: async () => 'gemini-4-pro-high\tGemini High',
    });
    jobs = new JobManager(kok, () => {}, () => {}, {
      modelKaynagi,
      claudeProgrami: () => ({ kaynak: 'sdk', surum: '2.1.357', neden: 'yok' }),
      yedek: {
        bashYolu: 'sahte-bash',
        baslat,
        claudeHome,
        codexWrapperScript: codexWrapper,
        geminiWrapperScript: geminiWrapper,
      },
      beyin: false,
    });
    durum = new DurumMerkezi({
      config: { bitenSaat: 6, projeKokleri: [kok] },
      baskanlar: () => jobs.list(),
      baskanCanliMi: (id) => jobs.isLive(id),
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });
    app = Fastify();
    const guard = createGuard(4545);
    headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      envanterOku: async () => [],
      projeKokleri: [kok],
      modellerOku: () => modelKaynagi.oku(),
      durumOku: () => durum.anlik(),
      raporOku: () => undefined,
      isVarMi: (id) => Boolean(jobs.get(id)),
      komutBaslat: (yol, metin, secenek) => komutYonlendir(jobs, yol, metin, secenek ?? {}),
      mesajGonder: (...args) => jobs.send(...args),
      ayarDegistir: (id, ayar) => jobs.setAyar(id, ayar),
      sonYanitOku: (id) => jobs.sonYanitOku(id),
      durdur: (id) => jobs.interrupt(id),
      kapat: (id) => jobs.close(id),
      cevapla: (id, cevaplar) => jobs.answer(id, cevaplar),
      aliceOnaylari: new AliceOnayMerkezi(() => {}),
    });
  });

  afterEach(async () => {
    await jobs.shutdown();
    await app.close();
    vi.unstubAllEnvs();
    rmSync(kok, { recursive: true, force: true });
  });

  function komut(model: string) {
    return app.inject({ method: 'POST', url: '/api/komut', headers, payload: { proje, metin: 'İlk tur', model } });
  }

  it('kataloğu GET kurallarıyla açar ve bilinmeyen modeli iş açmadan 400 ile döndürür', async () => {
    const yetkisizHost = await app.inject({ url: '/api/modeller', headers: { host: 'ornek.com' } });
    expect(yetkisizHost.statusCode).toBe(421);
    const tokensiz = await app.inject({ url: '/api/modeller', headers: { host: headers.host } });
    expect(tokensiz.statusCode).toBe(403);
    const katalog = await app.inject({ url: '/api/modeller', headers });
    expect(katalog.statusCode).toBe(200);
    expect(katalog.json().gruplar.map(({ ajan }: { ajan: string }) => ajan)).toEqual(['claude', 'gpt', 'gemini']);
    const yanit = await komut('xyz');
    expect(yanit.statusCode).toBe(400);
    expect(yanit.json()).toEqual({ hata: 'model-bilinmiyor', oneriler: expect.arrayContaining(['claude-opus-5-6']) });
    expect(jobs.list()).toHaveLength(0);
    expect(query).not.toHaveBeenCalled();
    expect(baslat).not.toHaveBeenCalled();
  });

  it('Gemini şeridi SDK olmadan çalışır, tam raporu döndürür ve kuyruktaki takipte modeli değiştirebilir', async () => {
    const yanit = await komut('gemini');
    expect(yanit.statusCode).toBe(200);
    const { id } = yanit.json();
    expect(jobs.get(id)).toMatchObject({
      ajan: 'gemini', model: 'gemini-4-pro-high', dogrudan: { ajan: 'gemini', model: 'gemini-4-pro-high' },
    });
    const durumYanit = await app.inject({ url: '/api/durum', headers });
    expect(durumYanit.json().isler).toEqual(expect.arrayContaining([
      expect.objectContaining({ id, ajan: 'gemini', model: 'gemini-4-pro-high' }),
    ]));
    await vi.waitFor(() => expect(jobs.get(id)?.state).toBe('idle'));
    expect(baslat).toHaveBeenCalledExactlyOnceWith('sahte-bash', expect.arrayContaining(['--rol', 'kod', '--effort', 'high']),
      expect.objectContaining({ cwd: proje, windowsHide: true, env: expect.objectContaining({ ORKESTRA_OPERATOR_MODEL: 'gemini-4-pro-high' }) }));
    expect(briefs[0]).not.toContain('Claude başkan limitte');
    const son = await app.inject({ url: `/api/is/${id}/son-yanit`, headers });
    expect(son.json().metin).toBe(rapor);
    const mesaj = (model?: string) => app.inject({
      method: 'POST', url: `/api/is/${id}/mesaj`, headers, payload: { metin: 'Takip', model },
    });
    expect((await mesaj('gpt gizli')).statusCode).toBe(400);
    const normalBaslat = baslat.getMockImplementation()!;
    let takipBitti!: () => void;
    const takipEngeli = new Promise<void>((resolve) => { takipBitti = resolve; });
    baslat.mockImplementationOnce(async (...args) => {
      await takipEngeli;
      const sonuc = normalBaslat(...args);
      if (!(sonuc instanceof Promise)) throw new Error('Test şeridi Promise döndürmeli');
      return sonuc;
    });
    try {
      expect((await mesaj()).statusCode).toBe(200);
      await vi.waitFor(() => expect(baslat).toHaveBeenCalledTimes(2));
      expect((await mesaj('gpt')).statusCode).toBe(200);
      expect(jobs.get(id)).toMatchObject({ ajan: 'gemini', sira: 1 });
    } finally {
      takipBitti();
    }
    await vi.waitFor(() => expect(jobs.get(id)).toMatchObject({ state: 'idle', ajan: 'gpt', model: 'gpt-6.3-astra' }));
    expect(baslat.mock.calls.map(([, , opts]) => opts.env?.ORKESTRA_OPERATOR_MODEL))
      .toEqual(['gemini-4-pro-high', 'gemini-4-pro-high', 'gpt-6.3-astra']);
    expect(briefs.slice(1).every((brief) => brief.endsWith(`Önceki tur\n${rapor.slice(-4000)}`))).toBe(true);
    expect(jobs.getAkis(id)?.map(({ metin }) => metin)).toContain('Model değişti: gpt-6.3-astra.');
    expect(query).not.toHaveBeenCalled();
  });

  it('/ayar bir sonraki tur için sağlayıcıyı değiştirir ve modelsiz /komut açık işe devam eder', async () => {
    const { id } = (await komut('gemini')).json();
    await vi.waitFor(() => expect(jobs.get(id)?.state).toBe('idle'));
    const ayar = await app.inject({
      method: 'POST', url: `/api/is/${id}/ayar`, headers, payload: { model: 'cipiti' },
    });
    expect(ayar.statusCode).toBe(200);
    expect(jobs.get(id)).toMatchObject({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(baslat).toHaveBeenCalledOnce();
    const devam = await app.inject({
      method: 'POST', url: '/api/komut', headers, payload: { proje, metin: 'Aynı iş' },
    });
    expect(devam.json()).toEqual({ id, devam: true });
    await vi.waitFor(() => expect(jobs.get(id)?.state).toBe('idle'));
    expect(baslat.mock.calls[1]?.[2].env?.ORKESTRA_OPERATOR_MODEL).toBe('gpt-6.3-astra');
    expect(query).not.toHaveBeenCalled();
  });

  it.each(['taze GPT kota işareti', 'Gemini şerit çıkış 9'])('%s işi yarıda bırakır ve sağlayıcı değiştirmez', async (olay) => {
    const gpt = olay.startsWith('taze');
    if (gpt) writeFileSync(path.join(claudeHome, 'codex-quota.marker'), 'kota');
    else baslat.mockResolvedValueOnce(9);
    const { id } = (await komut(gpt ? 'gpt' : 'gemini')).json();
    await vi.waitFor(() => expect(jobs.get(id)?.state).toBe('yarida'));
    expect(baslat).toHaveBeenCalledTimes(gpt ? 0 : 1);
    expect(query).not.toHaveBeenCalled();
    const aciklama = jobs.getAkis(id)?.at(-1)?.metin;
    expect(aciklama).toContain(gpt ? 'GPT kotada (sıfırlanma ' : 'Gemini kotada.');
    expect(aciklama).toContain(gpt ? 'Claude ya da Gemini' : 'Claude ya da GPT');
    const gorunum = await app.inject({ url: '/api/durum', headers });
    expect(gorunum.json().isler[0]).toMatchObject({ id, durum: 'yarida', ajan: gpt ? 'gpt' : 'gemini' });
  });

  it('Nova onay kartı onaylandıktan sonra seçilen modeli kullanır', async () => {
    const kart = await app.inject({
      method: 'POST', url: '/api/alice/onay-iste', headers,
      payload: { proje, islem: 'Dosyayı incele', ozet: 'Özet', talimat: 'Talimat', model: 'gemini' },
    });
    expect(kart.statusCode).toBe(200);
    expect(baslat).not.toHaveBeenCalled();
    const onay = await app.inject({
      method: 'POST', url: '/api/alice/onay', headers,
      payload: { ...kart.json(), karar: 'evet', kaynak: 'kart' },
    });
    expect(onay.statusCode).toBe(200);
    expect(jobs.get(onay.json().isId)).toMatchObject({ ajan: 'gemini', model: 'gemini-4-pro-high' });
    await vi.waitFor(() => expect(baslat).toHaveBeenCalledOnce());
  });
});
