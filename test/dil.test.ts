import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// @ts-expect-error Tarayıcı modülü.
import { limitYuzdeYazisi } from '../public/solbolum.js';

const kok = path.resolve(import.meta.dirname, '..');
const sozlukKaynak = readFileSync(path.join(kok, 'public/dil-en.js'), 'utf8');
const dilKaynak = readFileSync(path.join(kok, 'public/dil.js'), 'utf8');

function yukle(dil: string) {
  const sayfa: Record<string, unknown> = {
    navigator: { language: 'en-US' },
    localStorage: { getItem: () => dil, setItem: () => {} },
    location: { reload: () => {} },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    MutationObserver: class { observe() {} },
    document: { documentElement: {}, addEventListener: () => {} },
    alert: () => {}, confirm: () => {}, prompt: () => {},
  };
  sayfa.window = sayfa;
  vm.createContext(sayfa);
  vm.runInContext(sozlukKaynak, sayfa);
  vm.runInContext(dilKaynak, sayfa);
  return sayfa as { novaDil: { kod: string; cevir: (s: string) => string }; NOVA_EN: Record<string, string> };
}

describe('arayüz dili', () => {
  it('sözlükteki her İngilizce karşılık aynı yer tutucuları taşır', () => {
    const { NOVA_EN } = yukle('en');
    const tutucular = (s: string) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort().join();
    const bozuk = Object.entries(NOVA_EN).filter(([tr, en]) => tutucular(tr) !== tutucular(en));
    expect(bozuk).toEqual([]);
  });

  it('tam metni, kalıbı ve · ile birleşen parçaları çevirir; boşlukları korur', () => {
    const { novaDil } = yukle('en');
    expect(novaDil.kod).toBe('en');
    expect(novaDil.cevir('  Vazgeç ')).toBe('  Cancel ');
    expect(novaDil.cevir('3 iş çalışıyor')).toBe('3 jobs running');
    expect(novaDil.cevir('Kullanılan %40 · Kalan %60')).toBe('Used 40% · Left 60%');
    expect(novaDil.cevir('Nova · Kapalı')).toBe('Nova · Off');
    expect(novaDil.cevir('9. Görev ve karar')).toBe('9. Task and decision');
    expect(novaDil.cevir('1 iş çalışıyor')).toBe('1 job running');
    expect(novaDil.cevir('Sıfırlanma: 17:07')).toBe('Resets: 17:07');
    expect(novaDil.cevir('4 tamam · 2 sorunlu')).toBe('4 done · 2 with problems');
    expect(novaDil.cevir('Her şey tamam')).toBe('Her şey tamam'); // sayaç kalıbı serbest cümleyi yutmaz
    expect(novaDil.cevir('%50')).toBe('50%');
    expect(novaDil.cevir('Bilinmeyen bir cümle')).toBe('Bilinmeyen bir cümle');
  });

  it('nitelikteki virgüllü listeyi parça parça çevirir, düz metinde virgülü bölmez', () => {
    const { novaDil } = yukle('en') as unknown as { novaDil: { cevir: (s: string, n?: boolean) => string } };
    expect(novaDil.cevir('Claude, Menü sayfasını yenile, Karar bekliyor · Ortak dosya', true))
      .toBe('Claude, Refresh the menu page, Awaiting decision · Shared file');
    expect(novaDil.cevir('Tamam, Vazgeç')).toBe('Tamam, Vazgeç');
  });

  it('Türkçede metne dokunmaz', () => {
    const { novaDil } = yukle('tr');
    expect(novaDil.kod).toBe('tr');
    expect(novaDil.cevir('Vazgeç')).toBe('Vazgeç');
  });

  it('limit yüzdesi seçili dilde yazılır: çeviri ile gözlemci birbirini sonsuza dek tetiklemez', () => {
    const { novaDil } = yukle('en');
    Object.assign(globalThis, { novaDil });
    try {
      expect(limitYuzdeYazisi(12)).toBe('12%');
      expect(novaDil.cevir(limitYuzdeYazisi(12))).toBe(limitYuzdeYazisi(12));
      expect(limitYuzdeYazisi(null)).toBe('—');
    } finally { delete (globalThis as { novaDil?: unknown }).novaDil; }
    expect(limitYuzdeYazisi(12)).toBe('%12');
  });
});
