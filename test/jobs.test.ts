import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Etkinlik } from '../src/shared/model.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { ModelKaynagi } from '../src/server/modeller.ts';
import { DURUM_ETKINLIK_SINIRI, planBilgisiOlustur } from '../src/server/kaynaklar/etkinlik.ts';
import { cleanEnv } from '../src/server/runner/env.ts';
import {
  JobManager,
  modeliOpusaCevir,
  PlanDegistiHatasi,
  planKarariDogrula,
  sdkTemelSecenekleri,
  VARSAYILAN_MODEL,
} from '../src/server/runner/jobs.ts';
import { AsyncQueue } from '../src/server/runner/queue.ts';

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

describe('JobManager kalıcılık ve durum kısaltması', () => {
  it('tam geçmişi data/jobs/<id>.etkinlik.json altında korur, durumda yalnız son 20 olayı yayınlar', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-'));
    geciciKlasorler.push(dataDir);

    const jobsDir = path.join(dataDir, 'jobs');
    mkdirSync(jobsDir, { recursive: true });

    const tamEtkinlik: Etkinlik[] = Array.from({ length: 35 }, (_, i) => ({
      id: `olay-${i + 1}`,
      t: `2026-12-10T09:${String(i).padStart(2, '0')}:00.000Z`,
      tur: i % 2 === 0 ? 'operator' : 'metin',
      metin: `Mesaj ${i + 1}`,
    }));

    writeFileSync(
      path.join(jobsDir, 'job-1.etkinlik.json'),
      JSON.stringify(tamEtkinlik),
      'utf8',
    );
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-1',
          cwd: dataDir,
          title: 'Uzun oturum',
          createdAt: '2026-12-10T09:00:00.000Z',
          updatedAt: '2026-12-10T09:35:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          efor: 'high',
          mod: 'acceptEdits',
          sessionId: 'sess-kalici',
          baglam: { kullanilan: 42_000, pencere: 200_000 },
          maliyet: 0.25,
          etkinlik: tamEtkinlik.slice(-DURUM_ETKINLIK_SINIRI),
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    const tam = manager.getAkis('job-1');
    expect(tam).toHaveLength(35);
    expect(tam?.[0]?.id).toBe('olay-1');
    expect(tam?.[34]?.id).toBe('olay-35');

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => manager.list(),
      baskanCanliMi: (id) => manager.isLive(id),
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });

    const durum = merkez.anlik(Date.parse('2026-12-10T10:00:00.000Z'));
    const is = durum.isler.find((x) => x.id === 'job-1');
    expect(is).toBeDefined();
    expect(is?.etkinlik).toHaveLength(20);
    expect(is?.etkinlik?.[0]?.id).toBe('olay-16');
    expect(is?.model).toBe('claude-opus-5-5');
    expect(is?.efor).toBe('high');
    expect(is?.mod).toBe('acceptEdits');
    expect(is?.sessionId).toBe('sess-kalici');
    expect(is?.baglam).toEqual({ kullanilan: 42_000, pencere: 200_000 });
    expect(is?.maliyet).toBe(0.25);

    expect(() => manager.planKarari('job-1', true)).toThrow('bekleyen plan onayı yok');
    expect(() => manager.izinKarari('job-1', 'izin:1', 'izin')).toThrow('bekleyen izin isteği yok');
    merkez.kapat();
  });

  it('cleanEnv miras alınan oturum değişkenlerini temizler ve anaOturum verilince şerit ortamına aktarır', () => {
    const kaynak: NodeJS.ProcessEnv = {
      PATH: 'C:\\Windows\\System32',
      CLAUDE_CODE_SESSION_ID: 'eski-masaustu-oturum',
      CLAUDE_SESSION_ID: 'eski-session',
      ORKESTRA_ANA_OTURUM: 'eski-ana',
    };

    const temiz = cleanEnv(kaynak, []);
    expect(temiz.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(temiz.CLAUDE_SESSION_ID).toBeUndefined();
    expect(temiz.ORKESTRA_ANA_OTURUM).toBeUndefined();

    const bagli = cleanEnv(kaynak, [], 'panel-baskan-99');
    expect(bagli.ORKESTRA_ANA_OTURUM).toBe('panel-baskan-99');
    expect(bagli.CLAUDE_SESSION_ID).toBe('panel-baskan-99');
    expect(bagli.CLAUDE_CODE_SESSION_ID).toBeUndefined();
  });

  it('planOku, sonYanitOku, eski plan olayını zenginleştirme ve planKarariDogrula 409 kontrolünü yapar', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-plan-'));
    geciciKlasorler.push(dataDir);
    const jobsDir = path.join(dataDir, 'jobs');
    mkdirSync(jobsDir, { recursive: true });

    // Diskten ozet/bolumler eksik eski biçim plan olayı okunur.
    const eskiEtkinlik = [
      { id: 'op-1', t: '2026-12-10T09:00:00.000Z', tur: 'operator', metin: 'Plan çıkar' },
      {
        id: 'plan-1',
        t: '2026-12-10T09:01:00.000Z',
        tur: 'plan',
        metin: 'Plan özeti',
        plan: { metin: '# Mimari\nSunucu\n## Test\nVitest', durum: 'onaylandi' },
      },
      { id: 'txt-1', t: '2026-12-10T09:02:00.000Z', tur: 'metin', metin: 'Plan hazırlandı ve onaylandı.' },
    ];
    writeFileSync(path.join(jobsDir, 'job-plan.etkinlik.json'), JSON.stringify(eskiEtkinlik), 'utf8');
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-plan',
          cwd: dataDir,
          title: 'Plan işi',
          createdAt: '2026-12-10T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'plan',
          etkinlik: eskiEtkinlik,
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    const akis = manager.getAkis('job-plan');
    const planOlay = akis?.find((e) => e.id === 'plan-1');
    expect(planOlay?.plan?.ozet).toMatch(/^[0-9a-f]{12}$/);
    expect(planOlay?.plan?.bolumler).toEqual([
      { no: 1, baslik: 'Mimari' },
      { no: 2, baslik: 'Test' },
    ]);

    expect(manager.planOku('job-plan')).toEqual({
      baslik: 'Plan',
      metin: '# Mimari\nSunucu\n## Test\nVitest',
    });
    expect(manager.planOku('job-plan', '2')).toEqual({
      baslik: 'Test',
      metin: '## Test\nVitest',
    });
    expect(manager.planOku('job-plan', '9')).toBeUndefined();
    expect(manager.sonYanitOku('job-plan')).toEqual({
      metin: 'Plan hazırlandı ve onaylandı.',
      olayId: 'txt-1',
    });
    expect(manager.sonYanitOku('olmayan')).toBeUndefined();

    // planKarariDogrula: uyuşan ve geriye uyumlu çağrı geçer; uyuşmazlık 409 fırlatır.
    expect(() => planKarariDogrula({ olayId: 'p-1', ozet: 'abcdef123456' })).not.toThrow();
    expect(() => planKarariDogrula({ olayId: 'p-1', ozet: 'abcdef123456' }, { olayId: 'p-1', ozet: 'abcdef123456' })).not.toThrow();
    expect(() => planKarariDogrula({ olayId: 'p-1', ozet: 'abcdef123456' }, { olayId: 'p-eski', ozet: 'abcdef123456' })).toThrow(PlanDegistiHatasi);
    expect(() => planKarariDogrula({ olayId: 'p-1', ozet: 'abcdef123456' }, { olayId: 'p-1', ozet: '000000000000' })).toThrow(PlanDegistiHatasi);
  });

  it('Fable Opus olur, güncel Sonnet ve Haiku korunur, SDK varsayılan eforu kullanır', async () => {
    expect(modeliOpusaCevir('claude-fable-5-2')).toBe(VARSAYILAN_MODEL);
    expect(modeliOpusaCevir('claude-sonnet-4-6')).toBe(VARSAYILAN_MODEL);
    expect(modeliOpusaCevir(undefined)).toBe(VARSAYILAN_MODEL);
    expect(modeliOpusaCevir('claude-sonnet-5-5')).toBe('claude-sonnet-5-5');
    expect(modeliOpusaCevir('claude-haiku-5-5')).toBe('claude-haiku-5-5');

    const sdkOpt = sdkTemelSecenekleri({
      cwd: 'C:\\Work\\nova',
      model: 'claude-fable-5-2',
      mod: 'bypassPermissions',
    });
    expect(sdkOpt.model).toBe('claude-opus-5-6');
    expect('effort' in sdkOpt).toBe(false);

    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-opus-'));
    geciciKlasorler.push(dataDir);
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-opus',
          cwd: dataDir,
          title: 'Ayar testi',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-fable-5-2',
          mod: 'plan',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    // Claude model geçişi testi makinedeki agy sürecine ve oturuma bağlı kalmasın.
    const manager = new JobManager(dataDir, () => {}, () => {}, {
      modelKaynagi: new ModelKaynagi(dataDir, { agyListele: async () => '', codexDosyasi: path.join(dataDir, 'models.json') }),
    });
    expect(manager.get('job-opus')?.ajan).toBe('claude');
    await manager.setAyar('job-opus', { model: 'claude-fable-5-2', efor: 'xhigh', mod: 'acceptEdits' });
    const guncel = manager.get('job-opus');
    expect(guncel?.model).toBe('claude-opus-5-6');
    expect(guncel?.efor).toBeUndefined();
    expect(guncel?.mod).toBe('acceptEdits');
  });

  it('#15 diskten gelen Fable kaydı jobs.json değişmeden Is çıktısında Opus 5.5 olarak görünür', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-fable-'));
    geciciKlasorler.push(dataDir);
    const hamJson = JSON.stringify([
      {
        id: 'job-fable-eski',
        cwd: dataDir,
        title: 'Eski Fable işi',
        createdAt: '2026-12-11T08:00:00.000Z',
        state: 'closed',
        model: 'claude-fable-5-2',
        mod: 'bypassPermissions',
        etkinlik: [],
      },
    ]);
    writeFileSync(path.join(dataDir, 'jobs.json'), hamJson, 'utf8');

    const manager = new JobManager(dataDir, () => {}, () => {});
    // Disk dosyası ve JobRecord.model değişmez.
    expect(readFileSync(path.join(dataDir, 'jobs.json'), 'utf8')).toBe(hamJson);
    expect(manager.get('job-fable-eski')?.model).toBe('claude-fable-5-2');

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => manager.list(),
      baskanCanliMi: (id) => manager.isLive(id),
      baskanBekleyenler: () => manager.bekleyenKararlar(),
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });
    const durum = merkez.anlik(Date.parse('2026-12-11T09:00:00.000Z'));
    expect(durum.isler.find((i) => i.id === 'job-fable-eski')?.model).toBe('claude-opus-5-6');
    merkez.kapat();
  });

  it('#3 kuyrukta aynı onayId tekilleştirilir: kısmi yazma hatasından sonra tekrar send ikinci öğe eklemez', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-dedup-'));
    geciciKlasorler.push(dataDir);
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-canli',
          cwd: dataDir,
          title: 'Çalışan iş',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'bypassPermissions',
          sessionId: 'sess-canli',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    const info = manager.get('job-canli')!;
    info.state = 'running';
    const input = new AsyncQueue();
    const mgrIc = manager as unknown as {
      live: Map<string, { info: typeof info; input: AsyncQueue<unknown>; query: unknown }>;
      kuyruklar: Map<string, { metin: string; onayId?: string }[]>;
      kaydet: () => void;
    };
    mgrIc.live.set('job-canli', { info, input, query: {} });

    const orijinalKaydet = mgrIc.kaydet.bind(manager);
    let ilkHata = true;
    mgrIc.kaydet = () => {
      if (ilkHata) {
        ilkHata = false;
        throw new Error('EBUSY jobs.json');
      }
      orijinalKaydet();
    };

    // 1. deneme: jobs.json yazılamazsa kart beklemeye döner, talimat kuyrukta kalmaz.
    expect(() => manager.send('job-canli', 'Operatör istiyor: yayına çık', undefined, 'onay-42')).toThrow('EBUSY');
    expect(mgrIc.kuyruklar.has('job-canli')).toBe(false);

    // 2. deneme aynı onayId ile: kuyruğa ikinci kez eklenmez, yazım başarıyla tamamlanır.
    expect(() => manager.send('job-canli', 'Operatör istiyor: yayına çık', undefined, 'onay-42')).not.toThrow();
    expect(mgrIc.kuyruklar.get('job-canli')).toHaveLength(1);
    expect(info.sira).toBe(1);
    manager.send('job-canli', 'Operatör istiyor: yayına çık', undefined, 'onay-42');
    expect(info.sira).toBe(1);
  });

  it('#6 sessionIds yalnız closed/error olmayan işleri döndürür; #9 olayId ile bekleyen plan yoksa 409 fırlatır', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-sess-'));
    geciciKlasorler.push(dataDir);
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-closed',
          cwd: dataDir,
          title: 'Kapalı',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'plan',
          sessionId: 'sess-closed',
          etkinlik: [],
        },
        {
          id: 'job-err',
          cwd: dataDir,
          title: 'Hatalı',
          createdAt: '2026-12-11T09:01:00.000Z',
          state: 'error',
          lastError: 'SDK hatası',
          model: 'claude-opus-5-5',
          mod: 'plan',
          sessionId: 'sess-err',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    // Diskten yüklenen kapalı/hatalı işler sessionIds içinde yer almaz.
    expect(manager.sessionIds().size).toBe(0);

    // Canlı/çalışan bir iş sessionIds içinde yer alır.
    manager.get('job-closed')!.state = 'running';
    expect(manager.sessionIds().has('sess-closed')).toBe(true);
    expect(manager.sessionIds().has('sess-err')).toBe(false);

    // #9: olayId verilmişse ve bekleyen plan yoksa PlanDegistiHatasi (409) fırlatılır.
    expect(() => manager.planKarari('job-closed', true, undefined, { olayId: 'plan-eski' })).toThrow(PlanDegistiHatasi);
    // olayId verilmezse eski davranış (bekleyen plan onayı yok) sürer.
    expect(() => manager.planKarari('job-closed', true)).toThrow('bekleyen plan onayı yok');
  });

  it('#8 ve #12 uzun plan tam metni saklanır, olayId ile bölüm okunur, getAkis tamMetin alanını gizler', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-longplan-'));
    geciciKlasorler.push(dataDir);
    const jobsDir = path.join(dataDir, 'jobs');
    mkdirSync(jobsDir, { recursive: true });

    const plan1Tam = '# Eski Plan\nKısa içerik\n## Adım 1\nEski detay';
    const plan2Tam = '# Yeni Uzun Plan\n' + 'Z'.repeat(20_500) + '\n## Final Bölüm\nKesilme sonrası kritik madde';
    const etkinlik: Etkinlik[] = [
      { id: 'plan-A', t: '2026-12-11T09:00:00.000Z', tur: 'plan', metin: 'Eski Plan', plan: planBilgisiOlustur(plan1Tam, 'onaylandi') },
      { id: 'plan-B', t: '2026-12-11T09:05:00.000Z', tur: 'plan', metin: 'Yeni Uzun Plan', plan: planBilgisiOlustur(plan2Tam, 'bekliyor') },
    ];
    writeFileSync(path.join(jobsDir, 'job-long.etkinlik.json'), JSON.stringify(etkinlik), 'utf8');
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-long',
          cwd: dataDir,
          title: 'Uzun plan işi',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'plan',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});

    // getAkis API yanıtında tamMetin gizli, metin kesilmiş kalır; bolumler tam metinden gelir.
    const disAkis = manager.getAkis('job-long');
    const planBDis = disAkis?.find((e) => e.id === 'plan-B')?.plan;
    expect(planBDis?.tamMetin).toBeUndefined();
    expect(planBDis?.metin).toContain('kesildi');
    expect(planBDis?.bolumler).toEqual([
      { no: 1, baslik: 'Yeni Uzun Plan' },
      { no: 2, baslik: 'Final Bölüm' },
    ]);

    // planOku kesilmemiş tam metinden 20.000 kr sonrası bölümü okuyabilir.
    expect(manager.planOku('job-long', '2')).toEqual({
      baslik: 'Final Bölüm',
      metin: '## Final Bölüm\nKesilme sonrası kritik madde',
    });

    // #8: olayId verilirse eski plan A'nın bölümü okunur; bilinmeyen olayId undefined döner.
    expect(manager.planOku('job-long', '2', 'plan-A')).toEqual({
      baslik: 'Adım 1',
      metin: '## Adım 1\nEski detay',
    });
    expect(manager.planOku('job-long', '1', 'plan-yok')).toBeUndefined();
  });

  it('#10 sonYanitOku devam eden turun metnini döndürmez, yalnız başarılı tur bitişinde güncellenir', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-sonyanit-'));
    geciciKlasorler.push(dataDir);
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-sy',
          cwd: dataDir,
          title: 'Son yanıt testi',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'bypassPermissions',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    const info = manager.get('job-sy')!;
    info.state = 'running';
    const onMessage = (manager as unknown as { onMessage: (i: typeof info, m: SDKMessage) => void }).onMessage.bind(manager);

    // Tur 1 çalışıyor: metin geldi ama result yok → sonYanitOku undefined.
    onMessage(info, {
      type: 'assistant',
      parent_tool_use_id: null,
      message: { role: 'assistant', content: [{ type: 'text', text: 'İlk yanıt hazır.' }] },
    } as unknown as SDKMessage);
    expect(manager.sonYanitOku('job-sy')).toBeUndefined();

    // Tur 1 başarıyla biter → sonYanitOku ilk yanıtı döner.
    onMessage(info, {
      type: 'result',
      subtype: 'success',
      is_error: false,
      duration_ms: 1000,
      result: 'İlk yanıt hazır.',
    } as unknown as SDKMessage);
    const ilk = manager.sonYanitOku('job-sy');
    expect(ilk?.metin).toBe('İlk yanıt hazır.');

    // Tur 2 çalışıyor: başkan ara açıklama ve alt ajan metni yazıyor → hâlâ Tur 1 yanıtı döner.
    onMessage(info, {
      type: 'assistant',
      parent_tool_use_id: null,
      message: { role: 'assistant', content: [{ type: 'text', text: 'Şimdi testleri çalıştırıyorum...' }] },
    } as unknown as SDKMessage);
    onMessage(info, {
      type: 'assistant',
      parent_tool_use_id: 'tu-alt-ajan',
      message: { role: 'assistant', content: [{ type: 'text', text: 'Alt ajan raporu' }] },
    } as unknown as SDKMessage);
    expect(manager.sonYanitOku('job-sy')).toEqual(ilk);
  });

  it('#17 DurumMerkezi bekleyen kararları JobManager bekleyen kayıtlarından alır ve getAkis çağırmaz', async () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-bekleyen-'));
    geciciKlasorler.push(dataDir);
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-bek',
          cwd: dataDir,
          title: 'Bekleyen kayıt testi',
          createdAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'acceptEdits',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const manager = new JobManager(dataDir, () => {}, () => {});
    const info = manager.get('job-bek')!;
    info.state = 'running';

    const ac = new AbortController();
    const mgrIc = manager as unknown as {
      planSor: (i: typeof info, id: string, input: Record<string, unknown>, s: AbortSignal) => Promise<unknown>;
      izinSor: (i: typeof info, ad: string, input: Record<string, unknown>, id: string, s: AbortSignal) => Promise<unknown>;
      ask: (i: typeof info, id: string, input: Record<string, unknown>, s: AbortSignal) => Promise<unknown>;
    };

    const pPlan = mgrIc.planSor(info, 'tu-plan-1', { plan: '# Plan\nAdım 1' }, ac.signal);
    const pIzin = mgrIc.izinSor(info, 'Bash', { command: 'npm test' }, 'tu-bash-1', ac.signal);
    const pSoru = mgrIc.ask(info, 'tu-soru-1', { questions: [{ question: 'Onaylıyor musun?', options: [{ label: 'Evet' }] }] }, ac.signal);

    const getAkisSpy = vi.spyOn(manager, 'getAkis');
    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => manager.list(),
      baskanCanliMi: () => true,
      baskanBekleyenler: () => manager.bekleyenKararlar(),
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });

    const durum = merkez.anlik(Date.parse('2026-12-11T09:10:00.000Z'));
    expect(getAkisSpy).not.toHaveBeenCalled();
    expect(durum.bekleyenler.map((b) => ({ id: b.id, tur: b.tur }))).toEqual(
      expect.arrayContaining([
        { id: 'tu-plan-1', tur: 'plan' },
        { id: 'izin:tu-bash-1', tur: 'izin' },
        { id: 'tu-soru-1', tur: 'soru' },
      ]),
    );

    // Temizlik: bekleyen promise'leri çöz.
    manager.planKarari('job-bek', true, undefined, { olayId: manager.bekleyenKararlar().find((b) => b.tur === 'plan')!.id });
    manager.izinKarari('job-bek', 'izin:tu-bash-1', 'izin');
    manager.answer('job-bek', { 'Onaylıyor musun?': 'Evet' });
    await Promise.all([pPlan, pIzin, pSoru]);
    expect(merkez.anlik().bekleyenler).toEqual([]);
    merkez.kapat();
  });

  it('15) JobManager canlı assistant mesajından gelen bağlam kırılımını iş kaydına hemen aktarır', () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-jobs-baglam-'));
    geciciKlasorler.push(dataDir);
    const jobsDir = path.join(dataDir, 'jobs');
    mkdirSync(jobsDir, { recursive: true });
    writeFileSync(
      path.join(dataDir, 'jobs.json'),
      JSON.stringify([
        {
          id: 'job-canli-baglam',
          cwd: dataDir,
          title: 'Canlı bağlam testi',
          createdAt: '2026-12-11T09:00:00.000Z',
          updatedAt: '2026-12-11T09:00:00.000Z',
          state: 'closed',
          model: 'claude-opus-5-5',
          mod: 'acceptEdits',
          etkinlik: [],
        },
      ]),
      'utf8',
    );

    const degisiklikler: Array<Record<string, unknown>> = [];
    const manager = new JobManager(dataDir, () => {
      degisiklikler.push(structuredClone(manager.get('job-canli-baglam') as unknown as Record<string, unknown>));
    }, () => {});
    const info = manager.get('job-canli-baglam')!;
    info.state = 'running';
    const mgrIc = manager as unknown as {
      onMessage: (i: typeof info, msg: unknown) => boolean | void;
    };

    mgrIc.onMessage(info, {
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        model: 'claude-opus-5-5',
        usage: {
          input_tokens: 8_000,
          cache_creation_input_tokens: 2_000,
          cache_read_input_tokens: 15_000,
          output_tokens: 1_000,
        },
        content: [{ type: 'text', text: 'Ölçüm canlı güncellendi.' }],
      },
    });

    expect(manager.get('job-canli-baglam')?.baglam).toEqual({
      kullanilan: 26_000,
      alanlar: {
        girdi: 8_000,
        onbellekOkuma: 15_000,
        onbellekYazma: 2_000,
        cikti: 1_000,
      },
    });
    expect(degisiklikler.length).toBeGreaterThan(0);
  });
});
