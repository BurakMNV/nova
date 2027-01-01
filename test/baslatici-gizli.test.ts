import { execFileSync } from 'node:child_process';
import { loadConfig } from '../src/server/config.ts';
import { geciciKlasor } from './gecici-klasor.ts';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Windows 11'de varsayılan terminal Windows Terminal: gizli (0) çalıştırılan PowerShell bile bir an pencere açar.
// Açıcılar konsol programını yalnız conhost --headless içinden başlatmalı.
describe('Başlatıcılar pencere açmaz', () => {
  const klasor = path.resolve(import.meta.dirname, '..', 'scripts');
  it('iki açıcı da port kontrolünü ortak betiğe bırakır', () => {
    for (const ad of ['baslat.ps1', 'orkestra-pencere.ps1', 'orkestra.vbs', 'orkestra-sunucu.vbs']) {
      const kod = readFileSync(path.join(klasor, ad), 'utf8');
      expect(kod.includes('4545'), ad).toBe(false);
      if (ad.endsWith('.ps1')) expect(kod).toContain('panel-port.ps1');
    }
  });
  it('Windows başlatıcısı eski portun kayıtlı PID tarafından dinlendiğini doğrular', () => {
    if (process.platform !== 'win32') return;
    const kok = geciciKlasor('panel-port-');
    mkdirSync(path.join(kok, 'data'));
    writeFileSync(path.join(kok, 'ayar.json'), '{"port":5511}');
    writeFileSync(path.join(kok, 'data', 'server.pid'), '123');
    writeFileSync(path.join(kok, 'data', 'sunucu-surum.json'), '{"pid":123,"port":5512}');
    const sonuc = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `
      function Get-NetTCPConnection { [pscustomobject]@{OwningProcess=$dinleyen; LocalPort=5512} }
      function Get-CimInstance { [pscustomobject]@{CommandLine='node src/server/index.ts'} }
      foreach ($dinleyen in 123, 321) { & ./scripts/panel-port.ps1 (Join-Path $env:PORT_TEST ayar.json) }
    `], { env: { ...process.env, PORT_TEST: kok }, encoding: 'utf8' });
    expect(sonuc.trim().split(/\s+/)).toEqual(['5512', '5511']);
  });
  it('sunucu ve Windows açıcılar aynı geçerli portu kullanır', () => {
    const kok = geciciKlasor('port-');
    const ornek = JSON.parse(readFileSync('config.example.json', 'utf8'));
    const portlar = [5678, 1023, 65536, 2345.5, '5678', null];
    const yollar = portlar.map((port, i) => {
      const yol = path.join(kok, i + '.json');
      writeFileSync(yol, JSON.stringify({ ...ornek, port }));
      return yol;
    });
    const hedef = [5678, 4545, 4545, 4545, 4545, 4545];
    expect(yollar.map(yol => loadConfig(yol).port)).toEqual(hedef);
    if (process.platform === 'win32') {
      const sonuc = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
        'Get-ChildItem -LiteralPath $env:PORT_TEST | ForEach-Object { & ./scripts/panel-port.ps1 $_.FullName }'],
        { env: { ...process.env, PORT_TEST: kok }, encoding: 'utf8' });
      expect(sonuc.trim().split(/\s+/).map(Number)).toEqual(hedef);
    }
  });
  for (const ad of readdirSync(klasor).filter((a) => a.endsWith('.vbs'))) {
    it(ad, () => {
      for (const satir of readFileSync(path.join(klasor, ad), 'utf8').split(/\r?\n/)) {
        if (/command\s*=.*Quote\(powershell\)|command\s*=.*powershell\s*&/i.test(satir)) expect(satir, satir).toMatch(/conhost\.exe.*--headless/i);
      }
    });
  }
  it('baslat.ps1 sunucuyu yeni konsol açmadan başlatır', () => {
    const ps = readFileSync(path.join(klasor, 'baslat.ps1'), 'utf8');
    expect(ps).toMatch(/Start-Process -FilePath \$node[\s\S]*?-NoNewWindow/);
    expect(ps).not.toMatch(/-WindowStyle Hidden/);
  });
});
