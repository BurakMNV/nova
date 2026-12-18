import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { DikteServisi } from '../src/server/dikte.ts';

const { execFile, spawn } = vi.hoisted(() => ({ execFile: vi.fn(), spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ execFile, spawn, spawnSync: vi.fn() }));

class Isci extends EventEmitter {
  exitCode: number | null = null;
  signalCode = null;
  readonly stdin = Object.assign(new EventEmitter(), {
    write: (_satir: string) => {},
    end: vi.fn(),
  });

  constructor(readonly pid: number) { super(); }

  cik(): void {
    this.exitCode = 0;
    this.emit('exit', 0);
    this.emit('close', 0);
  }
}

it.skipIf(process.platform !== 'win32').each(['çıkış', '5 saniye'])(
  'taskkill hata verirse doğrudan kill dener ve yeni işçi için %s bekler',
  async (sonlanma) => {
    vi.useFakeTimers();
    const dir = mkdtempSync(path.join(tmpdir(), 'orkestra-dikte-kapanis-'));
    const ilk = new Isci(1234);
    const ikinci = new Isci(4321);
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    const log = vi.fn();
    spawn.mockReset().mockReturnValueOnce(ilk).mockReturnValueOnce(ikinci);
    execFile.mockImplementation((_komut, _args, _opts, cevap) => cevap(new Error('taskkill başarısız')));
    const servis = new DikteServisi({ dataDir: dir, zamanAsimiMs: 100, log });
    try {
      const ilkHata = expect(servis.cevir(Buffer.from('takılan ses'))).rejects.toThrow('dikte zaman aşımına uğradı');
      await vi.advanceTimersByTimeAsync(100);
      await ilkHata;
      await vi.advanceTimersByTimeAsync(2000);
      const sonraki = servis.cevir(Buffer.from('yeni ses')).catch(() => {});
      servis.isit();
      expect(spawn).toHaveBeenCalledOnce();
      expect(execFile).toHaveBeenCalledWith('taskkill', ['/PID', '1234', '/T', '/F'],
        expect.objectContaining({ windowsHide: true }), expect.any(Function));
      expect(kill).toHaveBeenCalledWith(1234, 'SIGKILL');

      if (sonlanma === 'çıkış') ilk.cik();
      else {
        await vi.advanceTimersByTimeAsync(2999);
        expect(spawn).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/PID 1234/));
      }
      await vi.advanceTimersByTimeAsync(0);
      expect(spawn).toHaveBeenCalledTimes(2);
      ilk.cik();
      ikinci.cik();
      await sonraki;
    } finally {
      const bitti = servis.kapat();
      ilk.cik();
      ikinci.cik();
      await bitti;
      kill.mockRestore();
      vi.useRealTimers();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
