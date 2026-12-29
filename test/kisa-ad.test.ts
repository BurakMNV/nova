import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const temizlik: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); for (const yol of temizlik.splice(0)) rmSync(yol, { recursive: true, force: true }); });

/** Windows'un 8.3 kısa adı; diskte kapalıysa uzun adın kendisi döner. */
const kisaAd = (yol: string) => execFileSync('powershell.exe', ['-NoProfile', '-Command',
  "$f=New-Object -ComObject Scripting.FileSystemObject; if(Test-Path -LiteralPath $env:YOL -PathType Container){$f.GetFolder($env:YOL).ShortPath}else{$f.GetFile($env:YOL).ShortPath}"],
{ env: { ...process.env, YOL: yol }, encoding: 'utf8', windowsHide: true }).trim();

it.runIf(process.platform === 'win32')('kısa adlı geçici klasör tanınır, kısa adla saklanan dosya bağlantı sayılır', async (t) => {
  const klasor = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'uzun klasor adi '));
  temizlik.push(klasor);
  writeFileSync(path.join(klasor, 'not.txt'), 'x');
  writeFileSync(path.join(klasor, 'cok uzun parola listesi.txt'), 'x');
  const kisa = kisaAd(klasor);
  if (!/~\d/.test(path.basename(kisa))) return t.skip();
  vi.stubEnv('TEMP', kisa); vi.stubEnv('TMP', kisa); vi.resetModules();
  const { baglantiMi, novaAlaniMi } = await import('../src/server/klasor.ts');
  expect(baglantiMi(path.join(kisa, 'not.txt'))).toBe(false);
  expect(novaAlaniMi(path.join(klasor, 'not.txt'))).toBe(true);
  const saklanan = kisaAd(path.join(klasor, 'cok uzun parola listesi.txt'));
  expect(path.basename(saklanan)).toMatch(/~\d/);
  expect(baglantiMi(path.join(kisa, path.basename(saklanan)))).toBe(true);
}, 20_000);
