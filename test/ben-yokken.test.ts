import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Browser JavaScript module.
import { benYokkenKur, yoklukAraligi, yoklukOzeti, YOKLUK_ESIGI } from '../public/ben-yokken.js';
// @ts-expect-error Browser JavaScript module.
import { iletimOzeti } from '../public/iletim.js';

const bas = Date.parse('2026-12-29T12:00:00Z');
const an = (dk: number) => new Date(bas + dk * 60_000).toISOString();
const aralik = { bas, bit: bas + 12 * 60_000 };

describe('Ben yokken', () => {
  it('yalnız 10 dakikadan uzun aralıklar için açılır', () => {
    expect(yoklukAraligi(bas, bas + YOKLUK_ESIGI)).toBeUndefined();
    expect(yoklukAraligi(bas, bas + YOKLUK_ESIGI + 1)).toEqual({ bas, bit: bas + YOKLUK_ESIGI + 1 });
  });

  it('aralıkta kanıtlanan bitti, hata ve kalan kararları tekilleştirir', () => {
    const biten = { id: 'bitti', durum: 'tamam', bitti: an(4) };
    const hata = { id: 'hata', durum: 'hata', bitti: an(5) };
    const baskan = { id: 'baskan', durum: 'bekliyor', etkinlik: [{ tur: 'sonuc', turSonucu: 'tamam', metin: 'tur bitti, 8 sn', t: an(7) }] };
    const karar = { id: 'karar', ilkT: an(6) };
    const sonuc = yoklukOzeti(aralik, [biten, biten, hata, baskan,
      { id: 'eski', durum: 'tamam', bitti: an(-2) }, { id: 'yeni', durum: 'hata', bitti: an(20) },
      { id: 'belirsiz', durum: 'yarida', sonHareket: an(4) }], [karar, karar, { id: 'eski', ilkT: an(-1) }]);
    expect(sonuc).toEqual({ biten: [biten, baskan], hata: [hata], karar: [karar] });
    expect(yoklukOzeti(aralik, [], [])).toBeUndefined();
  });

  it('biten hata turunu başarıya katmaz ve sonucu belirsiz eski turları saymaz', () => {
    const hata = { id: 'hata', durum: 'calisiyor', etkinlik: [
      { tur: 'sonuc', turSonucu: 'hata', metin: 'tur bitti, 8 sn', t: an(6) },
    ] };
    const eski = { id: 'eski', durum: 'bosta', etkinlik: [
      { tur: 'sonuc', metin: 'tur bitti, 8 sn', t: an(7) },
    ] };
    expect(yoklukOzeti(aralik, [hata, eski], [])).toEqual({ biten: [], hata: [hata], karar: [] });
  });

  it('yavaş ve başarısız dönüşte canlı durumu kullanır, kapatılınca aynı aralığı açmaz', async () => {
    const belge = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null });
    const alan = { hidden: true };
    const ac = Object.assign(new EventTarget(), { textContent: '' });
    const kapat = new EventTarget();
    const saat = vi.spyOn(Date, 'now').mockReturnValue(bas);
    vi.stubGlobal('document', belge);
    try {
      let okumayiReddet!: (hata: Error) => void;
      const okuma = new Promise<never>((_resolve, reject) => { okumayiReddet = reject; });
      const panel = benYokkenKur({ alan, ac, kapat, oku: () => okuma, git: vi.fn() });
      belge.hidden = true;
      belge.dispatchEvent(new Event('visibilitychange'));
      saat.mockReturnValue(aralik.bit);
      belge.hidden = false;
      belge.dispatchEvent(new Event('visibilitychange'));
      expect(alan.hidden).toBe(true);
      okumayiReddet(new Error('Bağlantı yok'));
      await Promise.resolve();
      panel.durumAl({ isler: [], kararlar: [] });
      expect(alan.hidden).toBe(true);
      const durum = { isler: [{ id: 'bitti', durum: 'tamam', bitti: an(5) }], kararlar: [] };
      panel.durumAl(durum);
      expect(ac.textContent).toContain('1 biten iş');
      expect(alan.hidden).toBe(false);
      kapat.dispatchEvent(new Event('click'));
      panel.durumAl(durum);
      expect(alan.hidden).toBe(true);
    } finally {
      saat.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('yalnız doğrulanmış gönderimi ve yeni tura yer alan mesajı sayar', () => {
    expect(iletimOzeti([])).toBe('İletim bilgisi yok');
    expect(iletimOzeti([{ durum: 'kuyrukta' }])).toBe('1 işte ulaşma doğrulanmadı');
    expect(iletimOzeti([{ durum: 'bilinmiyor' }])).toBe('1 işte ulaşma doğrulanmadı');
    expect(iletimOzeti([{ durum: 'gonderildi' }, { durum: 'oncedenBitti' }, { durum: 'bilinmiyor' }])).toBe('3 işten 1’ine ulaştı');
    expect(iletimOzeti(Array.from({ length: 12 }, () => ({ durum: 'yeniTurdaYerAldi' })))).toBe('12 işten 12’sine ulaştı');
  });
});
