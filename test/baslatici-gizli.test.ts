import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Windows 11'de varsayılan terminal Windows Terminal: gizli (0) çalıştırılan PowerShell bile bir an pencere açar.
// Açıcılar konsol programını yalnız conhost --headless içinden başlatmalı.
describe('Başlatıcılar pencere açmaz', () => {
  const klasor = path.resolve(import.meta.dirname, '..', 'scripts');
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
