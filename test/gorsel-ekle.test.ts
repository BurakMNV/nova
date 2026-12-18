import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error kutu.js tarayıcı modülüdür (tsconfig allowJs kapalı).
import { GORSEL_BOYUTU, gorselSuz } from '../public/kutu.js';

describe('gorselSuz', () => {
  it('görsel başına 5 MB sınırını uygular ve geçerli dosyaları kabul eder', () => {
    expect(GORSEL_BOYUTU).toBe(5 * 1024 * 1024);
    const sinirda = { type: 'image/png', size: GORSEL_BOYUTU };
    const buyuk = { type: 'image/png', size: GORSEL_BOYUTU + 1 };
    const kucuk = { type: 'image/jpeg', size: 100 };
    expect(gorselSuz([sinirda, buyuk, kucuk], 0)).toEqual({
      kabul: [sinirda, kucuk], hata: "Görsel 5 MB'tan büyük",
    });
  });

  it('mevcut görselleri sayar ve altıncıdan sonrasını reddeder', () => {
    const ilk = { type: 'image/webp', size: 100 };
    const ikinci = { type: 'image/gif', size: 100 };
    expect(gorselSuz([ilk, ikinci], 4)).toEqual({ kabul: [ilk, ikinci], hata: '' });
    expect(gorselSuz([ilk, ikinci], 5)).toEqual({ kabul: [ilk], hata: 'En çok 6 görsel' });
    expect(gorselSuz([ilk], 6)).toEqual({ kabul: [], hata: 'En çok 6 görsel' });
  });

  it('desteklenmeyen türleri reddeder ve boş seçimi hata saymaz', () => {
    const png = { type: 'image/png', size: 100 };
    expect(gorselSuz([{ type: 'image/svg+xml', size: 100 }, { type: 'text/plain', size: 10 }, png], 0)).toEqual({
      kabul: [png], hata: 'PNG, JPEG, WebP veya GIF görseli ekleyin.',
    });
    expect(gorselSuz([], 0)).toEqual({ kabul: [], hata: '' });
  });
});

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
// Üretimdeki yordamı tarayıcı kabuğunu açmadan sahte ağ ve kodlayıcıyla çalıştır.
const kod = app.slice(app.indexOf('function aliceBasligi('), app.indexOf('function alicePanelDurumu('));

function alicePanel() {
  const istek = vi.fn(async (_yol: string, _govde: object, _ayarlar: { signal: AbortSignal }) => ({ id: 'yeni' }));
  const kodlu = [{ tip: 'image/png', veri: 'AQID' }];
  const kodla = vi.fn(async () => kodlu);
  const aliceIlet = runInNewContext(kod + '\n aliceIlet', {
    durum: { isler: [{ id: 'is/1', sessionId: 'oturum', proje: '/proje', gorev: 'İş', durum: 'bosta', tur: 'baskan' }] },
    demo: false, istek,
    kutu: { ayarlar: () => ({}), gorseller: kodla },
    sohbet: { sesliMesaj: vi.fn() },
    gizliDesenleriTemizle: (metin: string) => metin,
  });
  return { aliceIlet, istek, kodla, kodlu };
}

describe('aliceIlet', () => {
  it.each([
    ['/api/komut', undefined],
    ['/api/is/is%2F1/mesaj', 'is/1'],
  ])('%s gövdesine komut kutusunun kodladığı görselleri ekler', async (yol, isId) => {
    const { aliceIlet, istek, kodla, kodlu } = alicePanel();
    const gorseller = [{ dosya: { type: 'image/png' } }];
    const signal = new AbortController().signal;
    await aliceIlet({ talimat: 'Görseli incele', ham: 'Görseli incele', gorseller }, { proje: '/proje', isId }, signal);
    expect(kodla).toHaveBeenCalledExactlyOnceWith(gorseller);
    expect(istek).toHaveBeenCalledExactlyOnceWith(yol, expect.objectContaining({
      metin: 'Görseli incele', gorseller: kodlu,
    }), { signal, ...(yol === '/api/komut' ? { aliceAraci: true } : {}) });
  });

  it('görselsiz komut ve takip gövdelerinde gorseller alanını atlar', async () => {
    const { aliceIlet, istek, kodla } = alicePanel();
    const signal = new AbortController().signal;
    await aliceIlet({ talimat: 'Yeni iş' }, { proje: '/proje' }, signal);
    await aliceIlet({ talimat: 'Takip', gorseller: [] }, { proje: '/proje', isId: 'is/1' }, signal);
    expect(istek).toHaveBeenCalledTimes(2);
    for (const [, govde] of istek.mock.calls) expect(govde).not.toHaveProperty('gorseller');
    expect(kodla).not.toHaveBeenCalled();
  });
});
