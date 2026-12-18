import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function calistir(kayit: string | null = null, depolamaVar = true) {
  const kok = { dataset: { hareket: 'eski' } as Record<string, string> };
  const secim = Object.assign(new EventTarget(), { value: '' });
  const document = Object.assign(new EventTarget(), { documentElement: kok, getElementById: (id: string) => (id === 'alice-animasyon' ? secim : null) });
  const localStorage = {
    getItem: vi.fn(() => { if (!depolamaVar) throw new Error(); return kayit; }),
    setItem: vi.fn(() => { if (!depolamaVar) throw new Error(); }),
  };
  const window = Object.assign(new EventTarget(), {
    localStorage, matchMedia: vi.fn(() => ({ matches: true })),
  }) as EventTarget & { localStorage: typeof localStorage; matchMedia: ReturnType<typeof vi.fn>; orkestraHareket: EventTarget & { matches: boolean } };
  vm.runInNewContext(readFileSync('public/hareket.js', 'utf8'), { window, document, Event, EventTarget });
  document.dispatchEvent(new Event('DOMContentLoaded'));
  return { kok, secim, window, localStorage, hareket: window.orkestraHareket };
}

describe('Nova görünümünde animasyon tercihi', () => {
  it('Windows hareketi azalt dese de varsayılan açık', () => {
    const { kok, window, hareket, secim } = calistir();
    expect(kok.dataset.hareket).toBeUndefined();
    expect(hareket.matches).toBe(false);
    expect(secim.value).toBe('acik');
    expect(window.matchMedia).not.toHaveBeenCalled();
  });

  it('kullanıcı kapattıysa kaydeder ve anında bildirim gönderir; tekrar açabilir', () => {
    const { kok, hareket, secim, localStorage } = calistir();
    const degisim = vi.fn();
    hareket.addEventListener('change', degisim);
    secim.value = 'kapali';
    secim.dispatchEvent(new Event('change'));
    expect(kok.dataset.hareket).toBe('az');
    expect(hareket.matches).toBe(true);
    expect(localStorage.setItem).toHaveBeenCalledWith('orkestra-alice-animasyon-v1', 'kapali');
    secim.value = 'acik';
    secim.dispatchEvent(new Event('change'));
    expect(kok.dataset.hareket).toBeUndefined();
    expect(degisim).toHaveBeenCalledTimes(2);
  });

  it('yenilemede sadece açıkça kapatılan tercih korunur; depolama yoksa uygulama çalışır', () => {
    expect(calistir('kapali').secim.value).toBe('kapali');
    expect(calistir('bozuk').hareket.matches).toBe(false);
    const { hareket, secim } = calistir(null, false);
    expect(hareket.matches).toBe(false);
    secim.value = 'kapali';
    secim.dispatchEvent(new Event('change'));
    expect(hareket.matches).toBe(true);
  });

  it('CSS yalnız Nova tercihine bakar, animasyonlar açıkça azaltılabilir', () => {
    const css = readFileSync('public/style.css', 'utf8');
    expect(readFileSync('public/inci.css','utf8')).not.toContain('prefers-reduced-motion');
    expect(css).not.toContain('prefers-reduced-motion');
    const kural = css.slice(css.lastIndexOf('html[data-hareket="az"] *'));
    expect(kural).toContain('animation-iteration-count: 1 !important');
    expect(kural).toContain('animation-duration: .01ms !important');
    expect(kural).toContain('transition-duration: .01ms !important');
  });
});
