import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Ayarlar tepsisinin her pencere boyunda sığması için CSS sözleşmesi. Gözle bakılan deneme
// sesli asistan dosyası §3'te; burada üst üste binmeye yol açan eski kuralların geri gelmediği denetlenir.
const css = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
const blok = css.slice(css.indexOf('/* Ayarlar tepsisi · her pencere boyunda'));

describe('Ayarlar tepsisi responsive', () => {
  it('tutma çubuğu akışta durur, başlığın üstüne binmez', () => {
    expect(blok).toMatch(/#ayarlar>\.yer-tut\{position:relative;top:auto/);
  });
  it('bölümler sıkışmaz, tepsi ekrandan taşmaz ve kendi içinde kayar', () => {
    expect(blok).toMatch(/#ayarlar>\*\{flex:none;min-width:0;max-width:100%/);
    expect(blok).toMatch(/max-height:calc\(100dvh - 92px\)/);
    expect(blok).toMatch(/overflow-y:auto/);
    for (const [genislik, ust] of [['760', '110'], ['440', '100']]) {
      const m = blok.match(new RegExp(`@media\\(max-width:${genislik}px\\)\\{\\s*[^}]*top:${ust}px[^}]*max-height:calc\\(100dvh - (\\d+)px\\)`));
      expect(m, genislik).not.toBeNull();
      expect(Number(m![1])).toBeGreaterThanOrEqual(Number(ust));
    }
  });
  it('düğme yazısı kesilmez, dar tepside satırlar tek sütuna düşer', () => {
    expect(blok).toMatch(/button:not\(\.yer-tut\):not\(\.kapat\)\{\s*height:auto;min-height:38px[^}]*white-space:normal/);
    expect(blok).toMatch(/@container ayarlar \(max-width:330px\)\{\s*[^}]*\.ekran\{grid-template-columns:minmax\(0,1fr\)\}/);
  });
  it('taşan tepsinin üstü kesilmez: içerik yukarıdan dizilir, kapat düğmesi akışta durur', () => {
    // style.css'teki .ust-sag{justify-content:end} sütunda taşan kısmı tepenin üstüne itiyordu (1280×560'ta görüldü).
    expect(blok).toMatch(/justify-content:flex-start;/);
    expect(blok).toMatch(/#ayarlar>\.kapat\{position:sticky;top:0;background:var\(--bg-3\);align-self:flex-end/);
  });
  it('bu blok dosyanın sonunda, önceki ayar kurallarını ezer', () => {
    const sonra = blok.slice(blok.indexOf('@media(max-height:480px)'));
    expect(sonra.split('\n').filter((s) => s.includes('#ayarlar') && !s.includes('.inci body')).length).toBe(0);
    expect(css.lastIndexOf('#ayarlar')).toBeGreaterThan(css.indexOf('/* Ayarlar tepsisi · her pencere boyunda'));
  });
});
