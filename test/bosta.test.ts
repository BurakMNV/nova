import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BostaIzleyici } from '../src/server/bosta.ts';
import { DikteServisi } from '../src/server/dikte.ts';
import { LimitlerKaynagi } from '../src/server/kaynaklar/limitler.ts';

const { execFile, spawn, spawnSync } = vi.hoisted(() => ({ execFile: vi.fn(), spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock('node:child_process', async (gercekModul) => ({
  ...await gercekModul<typeof import('node:child_process')>(), execFile, spawn, spawnSync,
}));
vi.mock('node:fs', async (gercekModul) => {
  const fs = await gercekModul<typeof import('node:fs')>();
  return {
    ...fs,
    mkdirSync: vi.fn(),
    existsSync: vi.fn(fs.existsSync),
    readFileSync: vi.fn(fs.readFileSync),
    unlinkSync: vi.fn(),
    writeFileSync: vi.fn(),
  };
});

const DAKIKA = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  execFile.mockReset();
  spawn.mockReset();
  spawnSync.mockReset();
});

afterEach(() => vi.useRealTimers());

describe('BostaIzleyici', () => {
  it('yalnız ilk bağlantıda ve son ayrılışta geçiş yayımlar', () => {
    const bosta = new BostaIzleyici();
    const aktif = vi.fn();
    const ayrildi = vi.fn();
    bosta.on('aktif', aktif).on('bosta', ayrildi);
    expect(bosta.aktifMi()).toBe(false);
    bosta.istemciGitti();
    bosta.istemciGeldi();
    bosta.istemciGeldi();
    bosta.istemciGitti();
    expect(bosta.aktifMi()).toBe(true);
    expect(ayrildi).not.toHaveBeenCalled();
    bosta.istemciGitti();
    bosta.istemciGitti();
    expect(bosta.aktifMi()).toBe(false);
    expect(aktif).toHaveBeenCalledTimes(1);
    expect(ayrildi).toHaveBeenCalledTimes(1);
  });

  it('29 dakikada çalışmaya devam eder ve 30 dakikada bir kez kapanır', () => {
    const bosta = new BostaIzleyici();
    const kapan = vi.fn();
    bosta.kapanmayiIzle(() => false, kapan);
    vi.advanceTimersByTime(29 * DAKIKA);
    expect(kapan).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DAKIKA);
    expect(kapan).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * DAKIKA);
    expect(kapan).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('başkan işi çalışırken açık kalır ve iş bittikten sonraki kontrolde kapanır', () => {
    const bosta = new BostaIzleyici();
    const kapan = vi.fn();
    const isSuruyorMu = vi.fn(() => true);
    bosta.kapanmayiIzle(isSuruyorMu, kapan);
    vi.advanceTimersByTime(30 * DAKIKA);
    expect(kapan).not.toHaveBeenCalled();
    isSuruyorMu.mockReturnValue(false);
    vi.advanceTimersByTime(DAKIKA);
    expect(kapan).toHaveBeenCalledTimes(1);
  });

  it('bir istemci bağlanınca boşta kalma süresi baştan başlar', () => {
    const bosta = new BostaIzleyici();
    const kapan = vi.fn();
    bosta.kapanmayiIzle(() => false, kapan);
    vi.advanceTimersByTime(29 * DAKIKA);
    bosta.istemciGeldi();
    vi.advanceTimersByTime(2 * DAKIKA);
    expect(kapan).not.toHaveBeenCalled();
    bosta.istemciGitti();
    vi.advanceTimersByTime(29 * DAKIKA);
    expect(kapan).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DAKIKA);
    expect(kapan).toHaveBeenCalledTimes(1);
  });
});

describe('LimitlerKaynagi boşta modu', () => {
  const okuma = { readAt: '2026-12-11T10:00:00.000Z', fiveHourPct: 50, weekPct: 20 };
  const saglayici = { short: { used: 15 }, week: { used: 8 }, mode: 'BOL' };
  const cikti = JSON.stringify({ codex: saglayici, gemini: saglayici });

  it('bir saat istemcisizken hiç yoklamaz, ilk bağlantıdan ve yeniden bağlanmadan sonra toplam bir kez yoklar', async () => {
    const bosta = new BostaIzleyici();
    const canliClaudeOku = vi.fn(async () => okuma);
    execFile.mockImplementation((_komut, _argumanlar, _secenek, tamamla) => {
      queueMicrotask(() => tamamla(null, cikti));
      return { kill: vi.fn() };
    });
    const kaynak = new LimitlerKaynagi({ budgetScript: 'budget.mjs', dataDir: '.', canliClaudeOku, onChange: vi.fn() });
    kaynak.baslat(bosta);
    await vi.advanceTimersByTimeAsync(60 * DAKIKA);
    expect(execFile).not.toHaveBeenCalled();
    expect(canliClaudeOku).not.toHaveBeenCalled();

    bosta.istemciGeldi();
    bosta.istemciGeldi();
    await vi.advanceTimersByTimeAsync(60 * DAKIKA);
    expect(execFile).toHaveBeenCalledTimes(1);
    expect(canliClaudeOku).toHaveBeenCalledTimes(1);

    bosta.istemciGitti();
    bosta.istemciGitti();
    bosta.istemciGeldi();
    await vi.advanceTimersByTimeAsync(60 * DAKIKA);
    expect(execFile).toHaveBeenCalledTimes(1);
    expect(canliClaudeOku).toHaveBeenCalledTimes(1);
    expect(kaynak.limitler().gpt?.bes.kullanilan).toBe(15);
    await kaynak.kapat();
  });

  it('ilk bağlantı ve elle yenileme aynı yoklamayı bekler, istemci ayrılırsa çağrı bitmeye devam eder', async () => {
    const bosta = new BostaIzleyici();
    const kill = vi.fn();
    let butceBitti!: (err: null, stdout: string) => void;
    execFile.mockImplementation((_komut, _argumanlar, _secenek, tamamla) => {
      butceBitti = tamamla;
      return { kill };
    });
    const canliClaudeOku = vi.fn(async () => okuma);
    const kaynak = new LimitlerKaynagi({ budgetScript: 'budget.mjs', dataDir: '.', canliClaudeOku, onChange: vi.fn() });
    kaynak.baslat(bosta);
    bosta.istemciGeldi();
    const yenileme = kaynak.yenile();
    expect(kaynak.yenile()).toBe(yenileme);
    await vi.advanceTimersByTimeAsync(0);
    bosta.istemciGitti();
    expect(kill).not.toHaveBeenCalled();
    butceBitti(null, cikti);
    await expect(yenileme).resolves.toBe(new Date().toISOString());
    expect(execFile).toHaveBeenCalledTimes(1);
    expect(canliClaudeOku).toHaveBeenCalledTimes(1);
    expect(kaynak.limitler().claude?.bes.kullanilan).toBe(50);
    await kaynak.kapat();
  });

  it('Claude okuması başarısızken bütçeyi yine okur ve başarısız yenilemeyi yeniden denemeye izin verir', async () => {
    const canliClaudeOku = vi.fn(async () => okuma).mockRejectedValueOnce(new Error('Claude erişilemiyor'));
    execFile.mockImplementation((_komut, _argumanlar, _secenek, tamamla) => {
      queueMicrotask(() => tamamla(null, cikti));
      return { kill: vi.fn() };
    });
    const kaynak = new LimitlerKaynagi({ budgetScript: 'budget.mjs', dataDir: '.', canliClaudeOku, onChange: vi.fn() });
    await expect(kaynak.yenile()).rejects.toThrow('Claude erişilemiyor');
    expect(execFile).toHaveBeenCalledTimes(1);
    await expect(kaynak.yenile()).resolves.toBe(new Date().toISOString());
    expect(execFile).toHaveBeenCalledTimes(2);
    await kaynak.kapat();
  });
});

function sahteIsciKur() {
  const isci = Object.assign(new EventEmitter(), {
    pid: 3456,
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }),
    kill: vi.fn(),
    exitCode: null as number | null,
    signalCode: null,
    killed: false,
  });
  const cikar = () => {
    isci.exitCode = 0;
    isci.emit('exit', 0, null);
    isci.emit('close', 0, null);
  };
  spawn.mockReturnValue(isci);
  return { isci, cikar };
}

it('dikte işçisi ilk ısıtma isteğiyle başlar ve bir dakika boşta kalınca çıkar', async () => {
  const { isci, cikar } = sahteIsciKur();
  isci.stdin.end.mockImplementation(() => queueMicrotask(cikar));
  const dikte = new DikteServisi({ dataDir: '.' });
  expect(spawn).not.toHaveBeenCalled();
  dikte.isit();
  expect(spawn).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(DAKIKA - 1);
  expect(isci.stdin.end).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(isci.stdin.end).toHaveBeenCalledTimes(1);
  await dikte.kapat();
  expect(execFile).not.toHaveBeenCalled();
});

it('dikte önce EOF gönderir, iki saniyede çıkmazsa yalnız işçinin süreç ağacını kapatır', async () => {
  const { isci, cikar } = sahteIsciKur();
  execFile.mockImplementation((_komut, _argumanlar, _secenek, tamamla) => {
    cikar();
    tamamla(null);
  });
  isci.kill.mockImplementation(cikar);
  const dikte = new DikteServisi({ dataDir: '.' });
  dikte.isit();
  const kapanis = dikte.kapat();
  expect(dikte.kapat()).toBe(kapanis);
  expect(isci.stdin.end).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1_999);
  expect(execFile).not.toHaveBeenCalled();
  expect(isci.kill).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await kapanis;
  if (process.platform === 'win32') {
    expect(execFile).toHaveBeenCalledExactlyOnceWith(
      'taskkill', ['/PID', String(isci.pid), '/T', '/F'], expect.objectContaining({ windowsHide: true }), expect.any(Function),
    );
    expect(isci.kill).not.toHaveBeenCalled();
  } else {
    expect(isci.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
  }
});

it('dikte çıkış kancası bekleyen işçiyi eşzamanlı kapatır ve işçi çıkınca kaldırılır', async () => {
  const exitDinleyicileri = process.listeners('exit');
  const { isci, cikar } = sahteIsciKur();
  const dikte = new DikteServisi({ dataDir: '.' });
  dikte.isit();
  const kapanis = dikte.kapat();
  const sonCare = process.listeners('exit').find((fn) => !exitDinleyicileri.includes(fn));
  expect(sonCare).toBeDefined();
  sonCare?.(0);
  if (process.platform === 'win32') {
    expect(spawnSync).toHaveBeenCalledExactlyOnceWith(
      'taskkill', ['/PID', String(isci.pid), '/T', '/F'], { windowsHide: true, env: expect.any(Object) },
    );
  } else {
    expect(isci.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
  }
  cikar();
  await kapanis;
  expect(process.listeners('exit')).toEqual(exitDinleyicileri);
});

it('30 dakika boşta kaldığında kapanır, sonraki sinyaller dikteyi ve sunucuyu tekrar kapatmaz', async () => {
  const app = {
    register: vi.fn(), addHook: vi.fn(), addContentTypeParser: vi.fn(), get: vi.fn(),
    post: vi.fn(), listen: vi.fn(), close: vi.fn(),
  };
  const kok = path.resolve('test');
  const pidDosyasi = path.join(kok, 'data', 'server.pid');
  const sinyaller = ['SIGINT', 'SIGTERM'] as const;
  const oncekiDinleyiciler = sinyaller.map((sinyal) => process.listeners(sinyal));
  const yeniDinleyiciler = () => sinyaller.map((sinyal, i) =>
    process.listeners(sinyal).filter((fn) => !oncekiDinleyiciler[i]?.includes(fn)));
  let dikteKapandi!: () => void;
  const dikteKapat = vi.spyOn(DikteServisi.prototype, 'kapat').mockReturnValue(new Promise<void>((resolve) => {
    dikteKapandi = resolve;
  }));
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.mocked(existsSync).mockImplementation((dosya) => dosya === pidDosyasi);
  vi.mocked(readFileSync).mockImplementation((dosya) => {
    if (dosya === pidDosyasi) return String(process.pid);
    throw new Error('sahte dosya bulunamadı');
  });

  const yetimTemizle = vi.fn(async () => []);
  vi.doMock('fastify', () => ({ default: () => app }));
  vi.doMock('node:sqlite', async () => {
    const { DatabaseSync } = await vi.importActual<typeof import('node:sqlite')>('node:sqlite');
    return { DatabaseSync: class extends DatabaseSync {
      constructor() { super(':memory:'); }
    } };
  });
  vi.doMock('../src/server/runner/yedek.ts', async (gercekModul) => ({
    ...await gercekModul<typeof import('../src/server/runner/yedek.ts')>(),
    yetimBaglariTemizle: yetimTemizle,
  }));
  vi.doMock('../src/server/config.ts', async (gercekModul) => ({
    ...await gercekModul<typeof import('../src/server/config.ts')>(),
    ROOT: kok,
    VERI_KOKU: kok,
    loadConfig: () => ({ port: 4545, claudeHome: kok, budgetScript: 'budget.mjs', projeKokleri: [], oturumPencereDk: 30, bitenSaat: 24 }),
  }));
  const { DefterKaynagi } = await import('../src/server/kaynaklar/defter.ts');
  const { OturumKaynagi } = await import('../src/server/kaynaklar/oturumlar.ts');
  const { TuketimServisi } = await import('../src/server/tuketim.ts');
  vi.spyOn(DefterKaynagi.prototype, 'baslat').mockImplementation(() => {});
  vi.spyOn(OturumKaynagi.prototype, 'baslat').mockImplementation(() => {});
  vi.spyOn(TuketimServisi.prototype, 'baslat').mockImplementation(() => {});

  try {
    await import('../src/server/index.ts');
    expect(yetimTemizle).toHaveBeenCalledTimes(1);
    expect(writeFileSync).toHaveBeenCalledWith(pidDosyasi, String(process.pid));
    expect(writeFileSync).toHaveBeenCalledWith(path.join(kok, 'data', 'sunucu-surum.json'),
      JSON.stringify({ pid: process.pid, port: 4545 }));
    await vi.advanceTimersByTimeAsync(30 * DAKIKA);
    yeniDinleyiciler().forEach((dinleyiciler, i) => {
      expect(dinleyiciler).toHaveLength(1);
      dinleyiciler[0]?.(sinyaller[i]!);
    });
    expect(dikteKapat).toHaveBeenCalledTimes(1);
    expect(app.close).toHaveBeenCalledTimes(1);
    expect(unlinkSync).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();

    dikteKapandi();
    await vi.advanceTimersByTimeAsync(0);
    expect(unlinkSync).toHaveBeenCalledExactlyOnceWith(pidDosyasi);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    dikteKapandi();
    const dinleyiciler = yeniDinleyiciler();
    sinyaller.forEach((sinyal, i) => dinleyiciler[i]?.forEach((fn) => process.off(sinyal, fn)));
    vi.doUnmock('fastify');
    vi.doUnmock('node:sqlite');
    vi.doUnmock('../src/server/runner/yedek.ts');
    vi.doUnmock('../src/server/config.ts');
    vi.mocked(existsSync).mockReset();
    vi.mocked(readFileSync).mockReset();
    vi.restoreAllMocks();
  }
});
