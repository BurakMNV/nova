import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü.
import { ekDurumMetni } from '../public/ek.js';

const kok = path.resolve(import.meta.dirname, '..');

describe('Son kontrol tasarım ve Nova izolasyon sözleşmeleri', () => {
  const kobaltCss = readFileSync(path.join(kok, 'public', 'kobalt.css'), 'utf8');
  const inciCss = readFileSync(path.join(kok, 'public', 'inci.css'), 'utf8');
  const styleCss = readFileSync(path.join(kok, 'public', 'style.css'), 'utf8');
  const brandCss = readFileSync(path.join(kok, 'public', 'alice-brand.css'), 'utf8');
  const hareketJs = readFileSync(path.join(kok, 'public', 'hareket.js'), 'utf8');
  const oturumlarJs = readFileSync(path.join(kok, 'public', 'oturumlar.js'), 'utf8');
  const appJs = readFileSync(path.join(kok, 'public', 'app.js'), 'utf8');

  it('özel SVG imleç kuralı yoktur', () => {
    expect(brandCss).not.toContain('cursor-alice-arrow');
    expect(brandCss).not.toContain('cursor-alice-pointer');
    expect(inciCss).not.toContain('--alice-imlec');
    expect(inciCss).not.toContain('--alice-sec');
  });

  it('yuvarlak kutu yanında tek taraflı inset şerit yoktur', () => {
    expect(styleCss).not.toMatch(/inset\s+[234]px\s+0/);
  });

  it('Nova görünümünde hareket.js, ek.js ve oturumlar.js Nova metni sızdırmaz', () => {
    const oyunNot = { textContent: '' };
    const oyunDugme = Object.assign(new EventTarget(), { textContent: '', setAttribute() {} });
    const secim = Object.assign(new EventTarget(), { value: '' });
    const kokEl = {
      dataset: {} as Record<string, string>,
      classList: { contains: (c: string) => c === 'kobalt' },
    };
    const doc = Object.assign(new EventTarget(), {
      documentElement: kokEl,
      getElementById: (id: string) => (id === 'alice-animasyon' ? secim : id === 'oyun-modu' ? oyunDugme : id === 'oyun-modu-not' ? oyunNot : null),
    });
    const win = Object.assign(new EventTarget(), {
      localStorage: { getItem: () => null, setItem: () => {} },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });
    vm.runInNewContext(hareketJs, { window: win, document: doc, Event, EventTarget });
    doc.dispatchEvent(new Event('DOMContentLoaded'));
    expect(oyunNot.textContent).toContain('Nova');
    expect(oyunNot.textContent).not.toContain('Eski asistan');

    const g = globalThis as Record<string, unknown>;
    const eskiDoc = g.document;
    try {
      g.document = {
        documentElement: { classList: { contains: (c: string) => c === 'kobalt' } },
      };
      expect(ekDurumMetni({ durum: 'bekliyor' })).toBe('Nova uyanınca verilecek');
      expect(ekDurumMetni({ durum: 'verildi', sonuc: { okundu: true } })).toBe('Nova’ya verildi');
    } finally {
      g.document = eskiDoc;
    }

    expect(oturumlarJs).toContain('NOVA BURADA');
    expect(oturumlarJs).toContain("Nova'nın son hedefi");
  });

  it('Nova üst çubuk, oturum diyalogu, pilot etiketi, ajan kart başlığı ve bağlantı kopma bildirimi korunur', () => {
    expect(kobaltCss).toMatch(/\.inci\.kobalt \.uygulama > \.ust\s*\{[\s\S]*?border-top:\s*0/);
    expect(kobaltCss).toContain('.inci.kobalt .sol-ayrinti-ici .oturumlar-liste button');
    expect(kobaltCss).toContain('.kobalt .pano-ajan-ad');
    expect(kobaltCss).toContain('top: 64px;');
    expect(inciCss).toContain('top:64px');
    expect(appJs).toContain("uyari.id = 'baglanti-uyari'");
  });
});
