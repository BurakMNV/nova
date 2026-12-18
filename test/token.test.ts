import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createGuard } from '../src/server/security.ts';

const klasorler: string[] = [];
afterEach(() => { while (klasorler.length) rmSync(klasorler.pop()!, { recursive: true, force: true }); });

describe('kalıcı token', () => {
  it('yeniden başlayınca aynı token döner, böylece açık panel kopmaz', () => {
    const k = mkdtempSync(path.join(os.tmpdir(), 'orkestra-token-'));
    klasorler.push(k);
    const dosya = path.join(k, 'data', 'token');
    const ilk = createGuard(4545, dosya).token;
    expect(readFileSync(dosya, 'utf8')).toBe(ilk);
    expect(createGuard(4545, dosya).token).toBe(ilk);
  });

  it('bozuk dosyada yeni token üretir; dosyasız her seferinde rastgele', () => {
    const k = mkdtempSync(path.join(os.tmpdir(), 'orkestra-token-'));
    klasorler.push(k);
    const dosya = path.join(k, 'token');
    writeFileSync(dosya, 'kisa');
    expect(createGuard(4545, dosya).token).not.toBe('kisa');
    expect(createGuard(4545).token).not.toBe(createGuard(4545).token);
  });
});
