import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const kok = path.resolve(import.meta.dirname, '..');

describe('Impeccable tarama bulguları ve Orchestra son düzeltmeleri', () => {
  const inciCss = readFileSync(path.join(kok, 'public', 'inci.css'), 'utf8');
  const styleCss = readFileSync(path.join(kok, 'public', 'style.css'), 'utf8');
  const kobaltCss = readFileSync(path.join(kok, 'public', 'kobalt.css'), 'utf8');
  const indexHtml = readFileSync(path.join(kok, 'public', 'index.html'), 'utf8');

  it('komut kenar ışığı @property ai-don yerine transform rotate keyframe kullanır ve Orchestra\'da kapalıdır', () => {
    expect(inciCss).not.toContain('animation:ai-don');
    expect(inciCss).not.toContain('@keyframes ai-don');
    expect(inciCss).toMatch(/@keyframes\s+komut-kenar-don\s*\{[\s\S]*?rotate\(360deg\)/);
    expect(inciCss).toMatch(/\.komut-kenar::before/);
    expect(indexHtml).toContain('<span class="komut-kenar" aria-hidden="true"></span>');
    expect(kobaltCss).toContain('.komut-kenar');
  });

  it('index.html wordmark öğesinde role="heading" aria-level="1" bulunur', () => {
    expect(indexHtml).toMatch(/<strong[^>]*class="alice-marka orchestra-wordmark"[^>]*role="heading"[^>]*aria-level="1"/);
  });

  it('style.css içinde .proje-satir.etkin yan şerit inset 2px 0 gölgesi yerine sakin kenarlık kullanır', () => {
    const satirKural = styleCss.match(/\.proje-satir\.etkin\s*\{[^}]*\}/)?.[0] ?? '';
    expect(satirKural).not.toBe('');
    expect(satirKural).not.toContain('inset 2px 0');
    expect(satirKural).toContain('outline:');
  });

  it('uydu katmanı (#cekirdek-etiketler) çekirdek/wordmark altında, açık kartta üste çıkar', () => {
    expect(inciCss).toMatch(/#cekirdek\{[^}]*z-index:4/);
    expect(inciCss).toMatch(/#cekirdek-etiketler:not\(:empty\)\{[^}]*z-index:3/);
    expect(inciCss).toMatch(/#cekirdek-etiketler:has\(\.profil\[aria-expanded=true\]\)\{z-index:20\}/);
  });
});
