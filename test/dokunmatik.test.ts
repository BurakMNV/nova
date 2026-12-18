import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Dokunmatik ekranda parmak hedefi 44px, yazı kutuları 16px; fareli görünüm değişmez.
const css = readFileSync('public/solbolum.css', 'utf8');
const blok = css.slice(css.indexOf('@media (pointer:coarse)'));

describe('dokunmatik ekran', () => {
  it('kural yalnız dokunmatik işaretçide çalışır', () => {
    expect(css).toContain('@media (pointer:coarse) {');
  });

  it('üst düğmeler, komut düğmeleri ve plan satırları en az 44px', () => {
    expect(blok).toMatch(/\.ust :is\(\.arac,#odak-dugme\) \{ width:44px; height:44px; \}/);
    expect(blok).toContain('--komut-kontrol:44px');
    expect(blok).toMatch(/#komut :is\(#proje-yeni,#komut-mikrofon,#gorsel-ekle\) \{ width:44px; \}/);
    expect(blok).toMatch(/#sohbet summary \{ min-height:44px;/);
    expect(blok).toMatch(/\.sohbet-karar button\) \{ min-height:44px; \}/);
  });

  it('yazı kutuları 16px, iOS odakta sayfayı büyütmez', () => {
    expect(blok).toMatch(/#komut :is\(#proje,#komut-metin\),\s*\.inci \.uygulama #sohbet :is\(input,textarea,select\) \{ font-size:16px; \}/);
  });
});
