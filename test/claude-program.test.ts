import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import type { PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claudeKatalogOku,
  claudeProgrami,
  claudeProgramMetni,
  kuruluClaude,
  type ClaudeProgrami,
} from '../src/server/claude-model-katalog.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { ekipDurumu } from '../src/server/ekip.ts';
import { kurulumApi } from '../src/server/kurulum.ts';
import { ModelKaynagi } from '../src/server/modeller.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import { readClaudeUsage } from '../src/server/runner/usage.ts';
import { SaglikServisi, type SaglikExec } from '../src/server/saglik.ts';

const { sorgu } = vi.hoisted(() => ({ sorgu: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sorgu }));

const geciciKlasorler: string[] = [];
function gecici(ad = 'claude-program-'): string {
  const k = mkdtempSync(path.join(os.tmpdir(), ad));
  geciciKlasorler.push(k);
  return k;
}

function sahteDosya(kok: string, goreli: string, icerik = 'bin'): string {
  const tam = path.join(kok, goreli);
  mkdirSync(path.dirname(tam), { recursive: true });
  writeFileSync(tam, icerik, 'utf8');
  return tam;
}

function sdkOturumu(
  messages: SDKMessage[] = [],
  ek: Partial<{
    hata: Error;
    setModel: ReturnType<typeof vi.fn>;
    setPermissionMode: ReturnType<typeof vi.fn>;
    interrupt: ReturnType<typeof vi.fn>;
    rewindFiles: ReturnType<typeof vi.fn>;
    supportedModels: ReturnType<typeof vi.fn>;
    usage: ReturnType<typeof vi.fn>;
    bekle: Promise<void>;
  }> = {},
) {
  return {
    close: vi.fn(),
    setModel: ek.setModel ?? vi.fn(async () => {}),
    setPermissionMode: ek.setPermissionMode ?? vi.fn(async (mode: string) => ({ mode })),
    interrupt: ek.interrupt ?? vi.fn(async () => {}),
    rewindFiles: ek.rewindFiles ?? vi.fn(async () => ({ canRewind: true, filesChanged: [], insertions: 0, deletions: 0 })),
    supportedModels: ek.supportedModels ?? vi.fn(async () => []),
    usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: ek.usage ?? vi.fn(async () => ({
      rate_limits_available: false,
      rate_limits: null,
    })),
    async *[Symbol.asyncIterator]() {
      if (ek.bekle) await ek.bekle;
      yield* messages;
      if (ek.hata) throw ek.hata;
    },
  };
}

const INIT_MESAJ = {
  type: 'system',
  subtype: 'init',
  session_id: 'sess-kurulu-1',
} as unknown as SDKMessage;

const BASARILI_SONUC = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  duration_ms: 50,
  result: 'Tamam.',
} as unknown as SDKMessage;

beforeEach(() => {
  sorgu.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

describe('claudeProgrami seçimi ve önbelleği', () => {
  it('SDK vi.mock altındayken bile SDK paketindeki claudeCodeVersion değerini okur', () => {
    const p = claudeProgrami({ yol: undefined });
    expect(p.kaynak).toBe('sdk');
    expect(p.neden).toBe('yok');
    expect(p.yol).toBeUndefined();
    expect(p.surum).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('yeni, eşit ve ön sürüm ekli sürümlerde kurulu programı seçer', () => {
    const kok = gecici();
    const yeniYol = sahteDosya(kok, 'yeni/claude');
    const esitYol = sahteDosya(kok, 'esit/claude');
    const betaYol = sahteDosya(kok, 'beta/claude');

    expect(claudeProgrami({
      yol: yeniYol,
      sdkSurumu: '2.1.357',
      surumOku: () => '2.2.0 (Claude Code)\n',
    })).toEqual({
      kaynak: 'kurulu',
      yol: yeniYol,
      surum: '2.2.0',
      kuruluSurum: '2.2.0',
    });

    expect(claudeProgrami({
      yol: esitYol,
      sdkSurumu: '2.1.357',
      surumOku: () => '2.1.357 (Claude Code)\n',
    })).toEqual({
      kaynak: 'kurulu',
      yol: esitYol,
      surum: '2.1.357',
      kuruluSurum: '2.1.357',
    });

    expect(claudeProgrami({
      yol: betaYol,
      sdkSurumu: '2.1.357',
      surumOku: () => '\u001b[32mv2.1.357-beta.1\u001b[0m\n',
    })).toEqual({
      kaynak: 'kurulu',
      yol: betaYol,
      surum: '2.1.357-beta.1',
      kuruluSurum: '2.1.357-beta.1',
    });
  });

  it('program yok, eski (2.1.9 < 2.1.357 dahil), major yeni (uyumsuz) ve bozuk durumlarını ayırır', () => {
    const kok = gecici();

    expect(claudeProgrami({ yol: undefined, sdkSurumu: '2.1.357' })).toEqual({
      kaynak: 'sdk', surum: '2.1.357', neden: 'yok',
    });
    expect(claudeProgrami({ yol: '', sdkSurumu: '2.1.357' })).toEqual({
      kaynak: 'sdk', surum: '2.1.357', neden: 'yok',
    });

    // Sayısal karşılaştırma: 2.1.9 < 2.1.357 (sözlük sırasıyla karıştırılmamalı).
    const eski9 = sahteDosya(kok, 'eski9/claude');
    expect(claudeProgrami({
      yol: eski9, sdkSurumu: '2.1.357', surumOku: () => '2.1.9 (Claude Code)\n',
    })).toEqual({
      kaynak: 'sdk', surum: '2.1.357', neden: 'eski', kuruluSurum: '2.1.9',
    });

    const eskiMajor = sahteDosya(kok, 'eski1/claude');
    expect(claudeProgrami({
      yol: eskiMajor, sdkSurumu: '2.1.357', surumOku: () => '1.9.999\n',
    })).toEqual({
      kaynak: 'sdk', surum: '2.1.357', neden: 'eski', kuruluSurum: '1.9.999',
    });

    // Major daha yeni → uyumsuz.
    const majorYeni = sahteDosya(kok, 'major3/claude');
    expect(claudeProgrami({
      yol: majorYeni, sdkSurumu: '2.1.357', surumOku: () => '3.0.0 (Claude Code)\n',
    })).toEqual({
      kaynak: 'sdk', surum: '2.1.357', neden: 'uyumsuz', kuruluSurum: '3.0.0',
    });

    // Bozuk: throw, boş çıktı, zaman aşımı, ayrıştırılamayan çıktı; hiçbiri fırlatmaz.
    const fırlatan = sahteDosya(kok, 'hata/claude');
    expect(claudeProgrami({
      yol: fırlatan, sdkSurumu: '2.1.357', surumOku: () => { throw new Error('EACCES'); },
    })).toEqual({ kaynak: 'sdk', surum: '2.1.357', neden: 'bozuk' });

    const bos = sahteDosya(kok, 'bos/claude');
    expect(claudeProgrami({
      yol: bos, sdkSurumu: '2.1.357', surumOku: () => '   \n',
    })).toEqual({ kaynak: 'sdk', surum: '2.1.357', neden: 'bozuk' });

    const zamanAsimi = sahteDosya(kok, 'timeout/claude');
    expect(claudeProgrami({
      yol: zamanAsimi,
      sdkSurumu: '2.1.357',
      surumOku: () => { throw Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }); },
    })).toEqual({ kaynak: 'sdk', surum: '2.1.357', neden: 'bozuk' });
  });

  it('Windows .cmd kurulumunu claude.exe yoluna çözer; exe yoksa bozuk döner', () => {
    const kok = gecici();
    const saglamCmd = sahteDosya(kok, 'saglam/claude.cmd', '@echo off\n');
    const saglamExe = sahteDosya(kok, 'saglam/node_modules/@anthropic-ai/claude-code/bin/claude.exe', 'MZ');
    expect(kuruluClaude(saglamCmd)).toBe(saglamExe);

    const surumOku = vi.fn(() => '2.1.400 (Claude Code)\n');
    const secilen = claudeProgrami({ yol: saglamCmd, sdkSurumu: '2.1.357', surumOku });
    expect(secilen).toEqual({
      kaynak: 'kurulu',
      yol: saglamExe,
      surum: '2.1.400',
      kuruluSurum: '2.1.400',
    });
    expect(surumOku).toHaveBeenCalledExactlyOnceWith(saglamExe);

    // .cmd var ama arkasındaki claude.exe yok → 'yok' değil 'bozuk'.
    const kirikCmd = sahteDosya(kok, 'kirik/claude.cmd', '@echo off\n');
    expect(kuruluClaude(kirikCmd)).toBeUndefined();
    const kirikOku = vi.fn(() => '2.1.400\n');
    expect(claudeProgrami({ yol: kirikCmd, sdkSurumu: '2.1.357', surumOku: kirikOku })).toEqual({
      kaynak: 'sdk',
      surum: '2.1.357',
      neden: 'bozuk',
    });
    expect(kirikOku).not.toHaveBeenCalled();
  });

  it('önbellek: aynı dosyada tekrar süreç açmaz, dosya değişince ve tazele=true ile açar, bozuk 60 sn sonra yeniden denenir', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-20T10:00:00.000Z'));

    const kok = gecici();
    const dosya = sahteDosya(kok, 'bin/claude', 'v1');
    let donus = '2.1.400';
    const surumOku = vi.fn(() => donus);

    expect(claudeProgrami({ yol: dosya, sdkSurumu: '2.1.357', surumOku }).surum).toBe('2.1.400');
    expect(claudeProgrami({ yol: dosya, sdkSurumu: '2.1.357', surumOku }).surum).toBe('2.1.400');
    expect(surumOku).toHaveBeenCalledTimes(1);

    // tazele: true önbelleği atlar.
    donus = '2.1.401';
    expect(claudeProgrami({ yol: dosya, sdkSurumu: '2.1.357', surumOku, tazele: true }).surum).toBe('2.1.401');
    expect(surumOku).toHaveBeenCalledTimes(2);

    // Dosya boyutu veya zamanı değişince yeniden okur.
    writeFileSync(dosya, 'v2-daha-uzun', 'utf8');
    utimesSync(dosya, new Date('2026-12-20T10:05:00.000Z'), new Date('2026-12-20T10:05:00.000Z'));
    donus = '2.1.405';
    expect(claudeProgrami({ yol: dosya, sdkSurumu: '2.1.357', surumOku }).surum).toBe('2.1.405');
    expect(surumOku).toHaveBeenCalledTimes(3);

    // Bozuk okuma 60 sn önbellekte kalır, 60 sn sonra yeniden denenir.
    const bozukDosya = sahteDosya(kok, 'bin/bozuk-claude', 'bad');
    let patla = true;
    const bozukOku = vi.fn(() => {
      if (patla) throw new Error('timeout');
      return '2.1.410';
    });

    expect(claudeProgrami({ yol: bozukDosya, sdkSurumu: '2.1.357', surumOku: bozukOku }).neden).toBe('bozuk');
    vi.setSystemTime(Date.parse('2026-12-20T10:00:59.000Z'));
    expect(claudeProgrami({ yol: bozukDosya, sdkSurumu: '2.1.357', surumOku: bozukOku }).neden).toBe('bozuk');
    expect(bozukOku).toHaveBeenCalledTimes(1);

    patla = false;
    vi.setSystemTime(Date.parse('2026-12-20T10:01:00.000Z'));
    const duzeldi = claudeProgrami({ yol: bozukDosya, sdkSurumu: '2.1.357', surumOku: bozukOku });
    expect(duzeldi).toMatchObject({ kaynak: 'kurulu', surum: '2.1.410' });
    expect(bozukOku).toHaveBeenCalledTimes(2);
  });

  it('claudeKatalogOku kurulu programda ikisini sorar, uyumsuz programa sormaz', async () => {
    sorgu.mockImplementation(({ options }: { options: { pathToClaudeCodeExecutable?: string } }) => sdkOturumu([], {
      supportedModels: vi.fn(async () => [
        { value: options.pathToClaudeCodeExecutable ? 'kurulu-model' : 'sdk-model', displayName: 'Model' },
      ]),
    }));

    const uyumsuz: ClaudeProgrami = { kaynak: 'sdk', surum: '2.1.357', neden: 'uyumsuz', kuruluSurum: '3.0.0' };
    const uyumsuzSonuc = await claudeKatalogOku(uyumsuz);
    expect(sorgu).toHaveBeenCalledTimes(1);
    expect('pathToClaudeCodeExecutable' in sorgu.mock.calls[0]![0].options).toBe(false);
    expect(uyumsuzSonuc.map((m) => m.value)).toEqual(['sdk-model']);

    sorgu.mockClear();
    const kurulu: ClaudeProgrami = { kaynak: 'kurulu', yol: '/sahte/claude', surum: '2.2.0', kuruluSurum: '2.2.0' };
    const kuruluSonuc = await claudeKatalogOku(kurulu);
    expect(sorgu).toHaveBeenCalledTimes(2);
    expect(sorgu.mock.calls.map(([c]) => c.options.pathToClaudeCodeExecutable)).toEqual([undefined, '/sahte/claude']);
    expect(kuruluSonuc.map((m) => m.value)).toEqual(['sdk-model', 'kurulu-model']);
  });
});

describe('JobManager ve readClaudeUsage program seçimi', () => {
  it('kurulu programda pathToClaudeCodeExecutable geçer, sdkda hiç geçmez; günlüğe yol yazılmaz', async () => {
    const kok = gecici('job-prog-');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const kuruluYol = path.join(kok, 'ozel-gizli-klasor', 'claude.exe');

    sorgu.mockImplementation(() => sdkOturumu([BASARILI_SONUC]));

    const kuruluMgr = new JobManager(path.join(kok, 'd1'), () => {}, () => {}, {
      beyin: false,
      claudeProgrami: () => ({ kaynak: 'kurulu', yol: kuruluYol, surum: '2.2.0', kuruluSurum: '2.2.0' }),
    });
    const is1 = kuruluMgr.start({ cwd: proje, prompt: 'Merhaba' });
    await vi.waitFor(() => expect(sorgu).toHaveBeenCalledTimes(1));
    expect(sorgu.mock.calls[0]![0].options.pathToClaudeCodeExecutable).toBe(kuruluYol);
    const log1 = readFileSync(path.join(kok, 'd1', 'jobs', `${is1.id}.log`), 'utf8');
    expect(log1).toContain('kaynak=kurulu');
    expect(log1).toContain('surum=2.2.0');
    expect(log1).not.toContain(kuruluYol);
    expect(log1).not.toContain('ozel-gizli-klasor');

    const sdkMgr = new JobManager(path.join(kok, 'd2'), () => {}, () => {}, {
      beyin: false,
      claudeProgrami: () => ({ kaynak: 'sdk', surum: '2.1.357', neden: 'eski', kuruluSurum: '2.1.100' }),
    });
    const is2 = sdkMgr.start({ cwd: proje, prompt: 'Merhaba' });
    await vi.waitFor(() => expect(sorgu).toHaveBeenCalledTimes(2));
    expect('pathToClaudeCodeExecutable' in sorgu.mock.calls[1]![0].options).toBe(false);
    const log2 = readFileSync(path.join(kok, 'd2', 'jobs', `${is2.id}.log`), 'utf8');
    expect(log2).toContain('kaynak=sdk');
    expect(log2).toContain('surum=2.1.357');
    expect(log2).toContain('neden=eski');
    expect(log2).not.toContain(kuruluYol);

    await kuruluMgr.shutdown();
    await sdkMgr.shutdown();
  });

  it('query hata fırlatınca otomatik tekrar yapmaz (tam 1 çağrı)', async () => {
    const kok = gecici('job-hata-');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);

    sorgu.mockReturnValueOnce(sdkOturumu([], { hata: new Error('süreç beklenmedik şekilde kapandı') }));
    const manager = new JobManager(path.join(kok, 'data'), () => {}, () => {}, {
      beyin: false,
      claudeProgrami: () => ({ kaynak: 'kurulu', yol: '/sahte/claude', surum: '2.2.0', kuruluSurum: '2.2.0' }),
    });
    const is = manager.start({ cwd: proje, prompt: 'Deneme' });
    await vi.waitFor(() => expect(is.state).toBe('error'));
    expect(sorgu).toHaveBeenCalledTimes(1);
    expect(is.lastError).toContain('süreç beklenmedik şekilde kapandı');
    await manager.shutdown();
  });

  it('devam etme (resume) aynı seçimi kullanır ve pathToClaudeCodeExecutable geçirir', async () => {
    const kok = gecici('job-resume-');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const secim = vi.fn<() => ClaudeProgrami>(() => ({
      kaynak: 'kurulu', yol: '/sahte/claude-yeni', surum: '2.2.1', kuruluSurum: '2.2.1',
    }));

    sorgu.mockImplementation(() => sdkOturumu([INIT_MESAJ, BASARILI_SONUC]));
    const manager = new JobManager(path.join(kok, 'data'), () => {}, () => {}, {
      beyin: false,
      claudeProgrami: secim,
    });
    const is = manager.start({ cwd: proje, prompt: 'İlk mesaj' });
    await vi.waitFor(() => expect(is.state).toBe('closed'));
    expect(is.sessionId).toBe('sess-kurulu-1');

    manager.send(is.id, 'Devam et');
    await vi.waitFor(() => expect(sorgu).toHaveBeenCalledTimes(2));
    expect(sorgu.mock.calls[1]![0].options.resume).toBe('sess-kurulu-1');
    expect(sorgu.mock.calls[1]![0].options.pathToClaudeCodeExecutable).toBe('/sahte/claude-yeni');
    expect(secim).toHaveBeenCalledTimes(2);
    await manager.shutdown();
  });

  it('iş kapanırken gelen mesaj takılmaz: yeni süreç açılır ve tur biter', async () => {
    const kok = gecici('job-kapanis-');
    let eskiyiBitir!: () => void;
    const eskiAcik = new Promise<void>((r) => { eskiyiBitir = r; });
    sorgu.mockImplementationOnce(() => ({
      ...sdkOturumu(),
      async *[Symbol.asyncIterator]() { yield INIT_MESAJ; yield BASARILI_SONUC; await eskiAcik; },
    }));
    sorgu.mockImplementationOnce(() => sdkOturumu([INIT_MESAJ, BASARILI_SONUC]));
    const manager = new JobManager(path.join(kok, 'data'), () => {}, () => {}, {
      beyin: false, claudeProgrami: () => ({ kaynak: 'sdk', surum: '2.1.357', neden: 'yok' }),
    });
    const is = manager.start({ cwd: kok, prompt: 'İlk mesaj' });
    await vi.waitFor(() => expect(is.state).toBe('idle'));
    await manager.close(is.id);
    manager.send(is.id, 'Devam et');
    eskiyiBitir();
    await vi.waitFor(() => expect(is.state).toBe('closed'));
    expect(sorgu).toHaveBeenCalledTimes(2);
    await manager.shutdown();
  });

  it('kurulu programla izin kartı, AskUserQuestion, plan onayı, durdurma, model değiştirme ve geri alma çalışır', async () => {
    const kok = gecici('job-akis-');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const kuruluYol = '/sahte/claude-kurulu';

    let canUseTool!: (
      toolName: string,
      toolInput: Record<string, unknown>,
      ctx: { toolUseID: string; signal: AbortSignal },
    ) => Promise<PermissionResult>;
    let turBittiCoz!: () => void;
    let oturumKapatCoz!: () => void;
    const turBitti = new Promise<void>((r) => { turBittiCoz = r; });
    const oturumKapat = new Promise<void>((r) => { oturumKapatCoz = r; });

    const setModel = vi.fn(async () => {});
    const interrupt = vi.fn(async () => {});
    const rewindFiles = vi.fn(async (_id: string, o?: { dryRun?: boolean }) => ({
      canRewind: true,
      filesChanged: [path.join(proje, 'dosya.ts')],
      insertions: 3,
      deletions: 1,
      dry: o?.dryRun,
    }));

    sorgu.mockImplementation(({ options }: {
      prompt: AsyncIterable<SDKUserMessage>;
      options: {
        pathToClaudeCodeExecutable?: string;
        enableFileCheckpointing?: boolean;
        canUseTool: typeof canUseTool;
      };
    }) => {
      canUseTool = options.canUseTool;
      return {
        close: vi.fn(),
        setModel,
        setPermissionMode: vi.fn(async (mode: string) => ({ mode })),
        interrupt,
        rewindFiles,
        supportedModels: vi.fn(async () => []),
        async *[Symbol.asyncIterator]() {
          await turBitti;
          yield BASARILI_SONUC;
          await oturumKapat;
        },
      };
    });

    const dataDir = path.join(kok, 'data');
    const manager = new JobManager(dataDir, () => {}, () => {}, {
      beyin: false,
      modelKaynagi: new ModelKaynagi(dataDir, { agyListele: async () => '', codexDosyasi: path.join(kok, 'yok.json') }),
      claudeProgrami: () => ({ kaynak: 'kurulu', yol: kuruluYol, surum: '2.2.0', kuruluSurum: '2.2.0' }),
    });

    const is = manager.start({ cwd: proje, prompt: 'Özellik ekle', mod: 'acceptEdits' });
    await vi.waitFor(() => expect(sorgu).toHaveBeenCalledOnce());
    const opts = sorgu.mock.calls[0]![0].options;
    expect(opts.pathToClaudeCodeExecutable).toBe(kuruluYol);
    expect(opts.enableFileCheckpointing).toBe(true);
    expect(typeof opts.canUseTool).toBe('function');

    const signal = new AbortController().signal;

    // 1. İzin kartı
    const izinP = canUseTool('Bash', { command: 'npm test' }, { toolUseID: 'tu-bash', signal });
    expect(manager.bekleyenKararlar().some((b) => b.id === 'izin:tu-bash' && b.tur === 'izin')).toBe(true);
    manager.izinKarari(is.id, 'izin:tu-bash', 'izin');
    await expect(izinP).resolves.toMatchObject({ behavior: 'allow' });

    // 2. AskUserQuestion
    const soruP = canUseTool(
      'AskUserQuestion',
      { questions: [{ question: 'Devam edelim mi?', options: [{ label: 'Evet' }] }] },
      { toolUseID: 'tu-soru', signal },
    );
    expect(manager.bekleyenKararlar().some((b) => b.id === 'tu-soru' && b.tur === 'soru')).toBe(true);
    manager.answer(is.id, { 'Devam edelim mi?': 'Evet' });
    await expect(soruP).resolves.toMatchObject({
      behavior: 'allow',
      updatedInput: expect.objectContaining({ answers: { 'Devam edelim mi?': 'Evet' } }),
    });

    // 3. Plan onayı
    const planP = canUseTool('ExitPlanMode', { plan: '# Plan\nAdım 1' }, { toolUseID: 'tu-plan', signal });
    expect(manager.bekleyenKararlar().some((b) => b.id === 'tu-plan' && b.tur === 'plan')).toBe(true);
    manager.planKarari(is.id, true);
    await expect(planP).resolves.toMatchObject({ behavior: 'allow' });

    // 4. Model değiştirme
    await manager.setAyar(is.id, { model: 'claude-sonnet-5-6' });
    expect(setModel).toHaveBeenCalledExactlyOnceWith('claude-sonnet-5-6');

    // 5. Durdurma
    await manager.interrupt(is.id);
    expect(interrupt).toHaveBeenCalledOnce();

    // 6. Tur bitince geri alma
    turBittiCoz();
    await vi.waitFor(() => expect(is.state).toBe('idle'));
    const onizleme = await manager.geriAl(is.id, true);
    expect(onizleme).toEqual({ dosyalar: ['dosya.ts'], ekleme: 3, silme: 1 });
    expect(rewindFiles).toHaveBeenCalledWith(expect.any(String), { dryRun: true });

    oturumKapatCoz();
    await manager.shutdown();
  });

  it('readClaudeUsage kurulu programda yolu geçirir, sdkda geçirmez', async () => {
    const usageMock = vi.fn(async () => ({
      rate_limits_available: true,
      rate_limits: {
        five_hour: { utilization: 25, resets_at: '2026-12-20T15:00:00.000Z' },
        seven_day: { utilization: 10, resets_at: '2026-12-26T00:00:00.000Z' },
      },
    }));
    sorgu.mockImplementation(() => sdkOturumu([], { usage: usageMock }));

    const okuma1 = await readClaudeUsage('/tmp/probe', {
      kaynak: 'kurulu', yol: '/sahte/claude', surum: '2.2.0', kuruluSurum: '2.2.0',
    });
    expect(okuma1).toMatchObject({ fiveHourPct: 25, weekPct: 10 });
    expect(sorgu.mock.calls[0]![0].options.pathToClaudeCodeExecutable).toBe('/sahte/claude');

    const okuma2 = await readClaudeUsage('/tmp/probe', {
      kaynak: 'sdk', surum: '2.1.357', neden: 'yok',
    });
    expect(okuma2).toMatchObject({ fiveHourPct: 25, weekPct: 10 });
    expect('pathToClaudeCodeExecutable' in sorgu.mock.calls[1]![0].options).toBe(false);
  });
});

describe('Sağlık, Kurulum API ve İngilizce çeviriler', () => {
  it('SaglikServisi claude-program kontrolünü durum ve metinle ekler, yolu gizler ve uyariyi şeride düşürür', async () => {
    const kok = gecici('saglik-prog-');
    const dataDir = path.join(kok, 'data');
    mkdirSync(dataDir);
    const exec: SaglikExec = async (komut) => {
      if (komut === 'codex') return { stdout: 'codex-cli 0.177.1\n' };
      if (komut === 'claude') return { stdout: '2.2.0 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: '1.5.30\n' };
      throw new Error(`beklenmeyen: ${komut}`);
    };

    // claudeProgrami verilmezse kontrol eklenmez.
    const yalin = new SaglikServisi({ dataDir, beyinKasa: '', exec });
    const yalinSonuc = await yalin.yenile();
    expect(yalinSonuc.kontroller.find((k) => k.ad === 'claude-program')).toBeUndefined();

    const vakalar: Array<{ p: ClaudeProgrami; durum: 'tamam' | 'uyari'; metin: string }> = [
      {
        p: { kaynak: 'kurulu', yol: '/gizli/yol/claude', surum: '2.2.0', kuruluSurum: '2.2.0' },
        durum: 'tamam',
        metin: 'Claude işleri bilgisayarda kurulu Claude Code 2.2.0 ile çalışıyor.',
      },
      {
        p: { kaynak: 'sdk', surum: '2.1.357', neden: 'yok' },
        durum: 'tamam',
        metin: "Bilgisayarda Claude Code bulunamadı; Nova'nın içindeki 2.1.357 kullanılıyor.",
      },
      {
        p: { kaynak: 'sdk', surum: '2.1.357', neden: 'eski', kuruluSurum: '2.1.100' },
        durum: 'tamam',
        metin: "Kurulu Claude Code 2.1.100 eski; Nova'nın içindeki 2.1.357 kullanılıyor.",
      },
      {
        p: { kaynak: 'sdk', surum: '2.1.357', neden: 'uyumsuz', kuruluSurum: '3.0.0' },
        durum: 'uyari',
        metin: "Kurulu Claude Code 3.0.0 bu Nova ile uyumlu değil; Nova'nın içindeki 2.1.357 kullanılıyor.",
      },
      {
        p: { kaynak: 'sdk', surum: '2.1.357', neden: 'bozuk' },
        durum: 'uyari',
        metin: "Kurulu Claude Code açılmadı; Nova'nın içindeki 2.1.357 kullanılıyor.",
      },
    ];

    for (const vaka of vakalar) {
      let aktif = vaka.p;
      const servis = new SaglikServisi({
        dataDir: gecici('saglik-vaka-'),
        beyinKasa: '',
        exec,
        claudeProgrami: () => aktif,
      });
      const s = await servis.yenile();
      const k = s.kontroller.find((x) => x.ad === 'claude-program');
      expect(k).toEqual({ ad: 'claude-program', durum: vaka.durum, metin: vaka.metin });
      expect(JSON.stringify(s)).not.toContain('/gizli/yol/claude');

      const merkez = new DurumMerkezi({
        config: { projeKokleri: [], bitenSaat: 48 },
        baskanlar: () => [],
        baskanCanliMi: () => false,
        defterIsleri: () => [],
        oturumIsleri: () => [],
        limitler: () => ({}),
        plan: () => undefined,
        saglik: () => servis.durumKaydi(),
      });
      const uyari = merkez.anlik().uyarilar.find((u) => u.id === 'saglik:claude-program');
      if (vaka.durum === 'uyari') expect(uyari?.metin).toBe(vaka.metin);
      else expect(uyari).toBeUndefined();
      merkez.kapat();
      servis.kapat();
    }
  });

  it('GET /api/kurulum/durum claudeProgrami bilgisini yol olmadan döndürür ve tazele=1 iletir', async () => {
    const kok = gecici('kurulum-prog-');
    mkdirSync(path.join(kok, 'data'));

    // Enjeksiyon yoksa alan eklenmez.
    const appYalin = Fastify();
    await appYalin.register(kurulumApi, {
      kok,
      dataDir: path.join(kok, 'data'),
      durumOku: () => ekipDurumu({ araclar: {}, ev: kok, env: {} }),
    });
    const yalinYanit = await appYalin.inject({ method: 'GET', url: '/api/kurulum/durum' });
    expect(yalinYanit.json().claudeProgrami).toBeUndefined();
    await appYalin.close();

    // Enjeksiyon varsa metin ve meta döner, yol asla dönmez.
    const gizliYol = 'C:\\Users\\ozel\\AppData\\Roaming\\npm\\claude.exe';
    const programSpy = vi.fn<(tazele?: boolean) => ClaudeProgrami>(() => ({
      kaynak: 'kurulu',
      yol: gizliYol,
      surum: '2.2.0',
      kuruluSurum: '2.2.0',
    }));
    const app = Fastify();
    await app.register(kurulumApi, {
      kok,
      dataDir: path.join(kok, 'data'),
      durumOku: () => ekipDurumu({ araclar: {}, ev: kok, env: {} }),
      claudeProgrami: programSpy,
    });
    try {
      const r1 = await app.inject({ method: 'GET', url: '/api/kurulum/durum' });
      expect(r1.statusCode).toBe(200);
      expect(programSpy).toHaveBeenLastCalledWith(false);
      expect(r1.json().claudeProgrami).toEqual({
        kaynak: 'kurulu',
        surum: '2.2.0',
        kuruluSurum: '2.2.0',
        metin: 'Claude işleri bilgisayarda kurulu Claude Code 2.2.0 ile çalışıyor.',
      });
      expect(r1.body).not.toContain(gizliYol);
      expect('yol' in r1.json().claudeProgrami).toBe(false);

      await app.inject({ method: 'GET', url: '/api/kurulum/durum?tazele=1' });
      expect(programSpy).toHaveBeenLastCalledWith(true);
    } finally {
      await app.close();
    }
  });

  it('beş metin de dil.js + dil-en.js ile İngilizceye çevrilir ve kurulum penceresinde yalnız Claude satırında görünür', () => {
    const repoKoku = path.resolve(import.meta.dirname, '..');
    const sozluk = readFileSync(path.join(repoKoku, 'public/dil-en.js'), 'utf8');
    const dil = readFileSync(path.join(repoKoku, 'public/dil.js'), 'utf8');
    const sayfa: Record<string, unknown> = {
      navigator: { language: 'en-US' },
      localStorage: { getItem: () => 'en', setItem: () => {} },
      location: { reload: () => {} },
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
      MutationObserver: class { observe() {} },
      document: { documentElement: {}, addEventListener: () => {} },
      alert: () => {}, confirm: () => {}, prompt: () => {},
    };
    sayfa.window = sayfa;
    vm.createContext(sayfa);
    vm.runInContext(sozluk, sayfa);
    vm.runInContext(dil, sayfa);
    const { cevir } = sayfa.novaDil as { cevir: (s: string) => string };

    const ornekler: Array<[ClaudeProgrami, string]> = [
      [
        { kaynak: 'kurulu', yol: '/x', surum: '2.2.0', kuruluSurum: '2.2.0' },
        'Claude jobs run with Claude Code 2.2.0 installed on this computer.',
      ],
      [
        { kaynak: 'sdk', surum: '2.1.357', neden: 'yok' },
        "Claude Code was not found on this computer; using Nova's bundled 2.1.357.",
      ],
      [
        { kaynak: 'sdk', surum: '2.1.357', neden: 'eski', kuruluSurum: '2.1.9' },
        "Installed Claude Code 2.1.9 is outdated; using Nova's bundled 2.1.357.",
      ],
      [
        { kaynak: 'sdk', surum: '2.1.357', neden: 'uyumsuz', kuruluSurum: '3.0.0' },
        "Installed Claude Code 3.0.0 is not compatible with this Nova; using Nova's bundled 2.1.357.",
      ],
      [
        { kaynak: 'sdk', surum: '2.1.357', neden: 'bozuk' },
        "Installed Claude Code failed to start; using Nova's bundled 2.1.357.",
      ],
    ];

    for (const [p, beklenen] of ornekler) {
      expect(cevir(claudeProgramMetni(p))).toBe(beklenen);
    }

    // public/kurulum.js: yalnız s.id === 'claude' satırında kurulum-aciklama olarak ve novaDil.cevir ile işlenir.
    const kurulumKod = readFileSync(path.join(repoKoku, 'public/kurulum.js'), 'utf8');
    expect(kurulumKod).toContain("s.id === 'claude' && d?.claudeProgrami?.metin");
    expect(kurulumKod).toContain('globalThis.novaDil.cevir(d.claudeProgrami.metin)');
    expect(kurulumKod).toContain("el('p', { class: 'kurulum-aciklama' }, programMetin)");
  });
});
