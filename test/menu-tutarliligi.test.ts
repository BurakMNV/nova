import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
const gunes = readFileSync(new URL('../public/gunes.js', import.meta.url), 'utf8');
const hareket = readFileSync(new URL('../public/hareket.js', import.meta.url), 'utf8');

describe('menü tutarlılığı', () => {
  it('yığındaki kartta işe yaramayan ↩ düğmesi gizli kalır', () => {
    expect(css).toContain('.inci #balonlar .balon:not([data-serbest]) .balon-geri');
  });
  it('Animasyonlar seçimi diğer seçimlerle aynı menüyü kullanır ve yazısı tazelenir', () => {
    expect(gunes).toContain("enhanceAppleSelect($('alice-animasyon'))");
    expect(gunes).toContain("addEventListener('secim-yenile', sync)");
    expect(hareket).toContain("new Event('secim-yenile')");
  });
});
