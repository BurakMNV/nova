import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Sohbet açıkken kart yığını sohbetin sağına biniyordu; açık yörünge kartı yığının altında kalıyordu (§33).
const css = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
const blok = css.slice(css.indexOf('/* Tarayıcı taraması (15 Aralık)'));

describe('Sohbet ve kart yığını', () => {
  it('geniş ekranda sohbet yığına yer bırakır', () => {
    expect(blok).toMatch(/@media\(min-width:1100px\) and \(min-height:576px\)\{\s*\.inci \.uygulama:has\(#sohbet:not\(\[hidden\]\)\):has\(#balonlar:not\(\[hidden\]\)\) #sohbet\{/);
    expect(blok).toMatch(/--sohbet-g:min\(960px,calc\(100vw - clamp\(245px,21vw,325px\)/);
  });
  it('yan yana sığmayan ekranda yığın sohbet açıkken gizlenir', () => {
    expect(blok).toMatch(/@media\(max-width:1099\.98px\),\(max-height:575\.98px\)\{\s*\.inci \.uygulama:has\(#sohbet:not\(\[hidden\]\)\) #balonlar\{display:none\}/);
  });
  it('yığının genişliği ve sağ boşluğu ana kuralla aynı', () => {
    expect(css).toMatch(/#balonlar \{\s*position:fixed; z-index:12; right:clamp\(14px,2\.5vw,52px\);[^}]*width:clamp\(245px,21vw,325px\)/);
  });
  it('açık yörünge kartı yığının üstüne çıkar (.orta kendi katmanını kurduğu için orada)', () => {
    expect(blok).toMatch(/\.inci \.uygulama \.orta:has\(\.profil\[aria-expanded=true\]\)\{z-index:14\}/);
  });
});
