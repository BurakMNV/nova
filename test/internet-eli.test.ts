import { describe, expect, it } from 'vitest';
import { aramaSonuclari, icAgMi, internetEli, sayfaMetni } from '../src/server/internet-eli.ts';

const s = () => new AbortController().signal;
const yanit = (govde: string, baslik: Record<string, string> = {}, status = 200) => new Response(status >= 300 && status < 400 ? null : govde, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...baslik } });
const kur = (yanitlar: Record<string, () => Response>, ip = '93.184.216.34') => {
  const istenen: string[] = [];
  return { istenen, oku: internetEli({ adresBul: async (ad) => (ad === 'evdeki.example' ? ['192.168.1.1'] : [ip]), getir: (async (u: URL) => { istenen.push(u.href); const y = Object.entries(yanitlar).find(([k]) => u.href.includes(k)); if (!y) throw new Error('yok'); return y[1](); }) as never }) };
};
const DDG = '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fornek.com%2Fdolar&amp;rut=1"><b>Dolar</b> kaç TL</a><a class="result__snippet" href="x">1 dolar = <b>43</b> TL</a><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Reklam</a>';

describe('internet eli', () => {
  it('sayfadan yalnız okunur yazıyı alır', () => {
    expect(sayfaMetni('<title>Kur</title><head><style>x{}</style></head><script>kotu()</script><p>1&nbsp;dolar &#61; 43</p><table><tr><td>a</td><td>b</td></tr></table>')).toBe('Kur\n1 dolar = 43\na | b |');
  });
  it('arama sonuçlarını gerçek adresiyle çıkarır, reklamı atar', () => {
    expect(aramaSonuclari(DDG)).toEqual([{ baslik: 'Dolar kaç TL', adres: 'https://ornek.com/dolar', ozet: '1 dolar = 43 TL' }]);
    expect(aramaSonuclari('<li class="b_algo"><h2><a href="https://b.com/">B</a></h2><p>özet</p></li>')).toEqual([{ baslik: 'B', adres: 'https://b.com/', ozet: 'özet' }]);
  });
  it('ilk arama yeri boş dönerse ikinciye geçer; ikisi de olmazsa söyler', async () => {
    const a = kur({ duckduckgo: () => yanit('robot musun'), 'bing.com': () => yanit('<li class="b_algo"><h2><a href="https://b.com/">B</a></h2><p>ö</p></li>') });
    expect(await a.oku('dolar', undefined, s())).toContain('https://b.com/');
    await expect(kur({}).oku('dolar', undefined, s())).rejects.toThrow('Arama yanıt vermedi.');
  });
  it('bu bilgisayara ve ev ağına ulaşamaz; yönlendirmeyle de', async () => {
    for (const adres of ['http://127.0.0.1:4545/', 'http://127.0.0.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://169.254.169.254/latest', 'https://evdeki.example/', 'file:///c:/x', 'https://a:b@ornek.com/', 'https://ornek.com:8080/', 'http://2130706433/']) {
      const k = kur({ '': () => yanit('gizli') });
      await expect(k.oku('', adres, s()), adres).rejects.toThrow();
      expect(k.istenen, adres).toEqual([]);
    }
    const y = kur({ 'ornek.com': () => yanit('', { location: 'https://evdeki.example/' }, 302), evdeki: () => yanit('gizli') });
    await expect(y.oku('', 'https://ornek.com/', s())).rejects.toThrow('iç ağda');
    expect(y.istenen).toEqual(['https://ornek.com/']);
    expect(['::ffff:127.0.0.1', '100.64.0.1', 'fe80::1', 'fd00::1', 'bozuk'].every(icAgMi)).toBe(true);
    expect(['8.8.8.8', '2606:4700::1111'].some(icAgMi)).toBe(false);
  });
  it('dosya indirmez, hatayı açıkça söyler', async () => {
    await expect(kur({ ornek: () => yanit('x', { 'content-type': 'application/zip' }) }).oku('', 'https://ornek.com/a', s())).rejects.toThrow('dosya');
    await expect(kur({ ornek: () => yanit('x', {}, 404) }).oku('', 'https://ornek.com/a', s())).rejects.toThrow('404');
  });
});
