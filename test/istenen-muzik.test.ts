import { describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import type { YoutubeVideo } from '../src/server/youtube-cal.ts';

const video = (id: string, baslik: string, sureSn = 240): YoutubeVideo => ({ id, baslik, kanal: 'Kanal', sureSn, adres: `https://www.youtube.com/watch?v=${id}` });
const VIDEOLAR = [video('aaaaaaaaaaa', 'Birinci Parça'), video('bbbbbbbbbbb', 'İkinci Parça'), video('ccccccccccc', 'Üçüncü Parça')];

function kur() {
  const acilanlar: string[] = [];
  const medya: string[] = [];
  const spotify: Array<Record<string, unknown>> = [];
  let calan = 'Dünden Kalan Şarkı';
  let yer = 'Spotify.exe';
  const psCalistir = vi.fn(async (p: Record<string, unknown>) => {
    if (p.eylem === 'ac') { acilanlar.push(String(p.hedef)); calan = VIDEOLAR.find((v) => String(p.hedef).includes(v.id))?.baslik ?? calan; yer = 'Chrome'; return { ok: true }; }
    if (p.eylem === 'medya' && p.islem === 'listele') return { ok: true, oturumlar: [{ kimlik: yer, durum: 'Playing', siteler: [], parca: calan }], acik: [] };
    medya.push(`${p.islem} ${p.kimlik ?? ''}`.trim());
    return { ok: true };
  });
  const youtubeAra = vi.fn(async () => VIDEOLAR);
  const servis = new BilgisayarKatalogServisi({
    platform: 'win32', psCalistir, youtubeAra, acilisBekleMs: 0,
    spotifyCalistir: async (i) => { spotify.push(i as unknown as Record<string, unknown>); return { ok: true, gorunumDogrulandi: true, yontem: 'fare' }; },
  });
  return { servis, acilanlar, medya, spotify, youtubeAra };
}

describe('gündelik müzik istekleri', () => {
  it('"YouTube\'dan bana sakin bir şarkı aç" arama sayfası bırakmaz, videoyu açar', async () => {
    const konusma = "Şunları kapat. YouTube'dan bana sakin bir şarkı aç";
    for (const istek of [
      { eylem: 'ac', hedef: 'https://www.youtube.com/results?search_query=sakin+sarkilar' },
      { eylem: 'medya', islem: 'oynat', yer: 'youtube', sorgu: 'sakin şarkı' },
      { eylem: 'medya', islem: 'oynat', sorgu: 'sakin şarkı' },
    ]) {
      const k = kur();
      expect(await k.servis.calistir(istek, { konusma })).toMatchObject({ ok: true, caliyor: true, parca: 'Birinci Parça' });
      expect(k.acilanlar).toEqual(['https://www.youtube.com/watch?v=aaaaaaaaaaa']);
      expect(k.medya).toEqual(['duraklat Spotify.exe']);
      expect(k.youtubeAra.mock.calls[0]).toEqual([expect.stringMatching(/sakin/), expect.anything()]);
    }
  });

  it('"başkasını aç" aynı aramadan sıradakini açar, yeniden aramaz', async () => {
    const k = kur();
    await k.servis.calistir({ eylem: 'medya', islem: 'oynat', yer: 'youtube', sorgu: 'sakin şarkı' });
    expect(await k.servis.calistir({ eylem: 'medya', islem: 'sonraki' })).toMatchObject({ ok: true, parca: 'İkinci Parça' });
    expect(await k.servis.calistir({ eylem: 'medya', islem: 'sonraki' })).toMatchObject({ ok: true, parca: 'Üçüncü Parça' });
    expect(k.youtubeAra).toHaveBeenCalledTimes(1);
  });

  it('"bu olmadı, başka aç" yeni sözle aransa da aynı videoya dönmez', async () => {
    const k = kur();
    await k.servis.calistir({ eylem: 'medya', islem: ' oynat', yer: 'youtube', sorgu: 'neşeli şarkı' });
    expect(await k.servis.calistir({ eylem: 'medya', islem: ' oynat', yer: 'youtube', sorgu: 'neşeli şarkılar' }, { konusma: 'Bu olmadı, başka bir tane aç' })).toMatchObject({ parca: 'İkinci Parça' });
    expect(await k.servis.calistir({ eylem: 'medya', islem: 'oynat', yer: 'youtube', sorgu: 'neşeli şarkı' }, { konusma: "YouTube'dan neşeli bir şarkı aç" })).toMatchObject({ parca: 'Birinci Parça' });
  });

  it('yalnız arama istenirse arama sayfası açılır; site açma videoya dönmez', async () => {
    const k = kur();
    await k.servis.calistir({ eylem: 'ac', hedef: 'https://www.youtube.com/results?search_query=kedi' }, { konusma: "YouTube'da kedi ara" });
    await k.servis.calistir({ eylem: 'ac', hedef: 'https://www.youtube.com/' }, { konusma: "YouTube'u aç" });
    expect(k.acilanlar).toEqual(['https://www.youtube.com/results?search_query=kedi', 'https://www.youtube.com/']);
    expect(k.youtubeAra).not.toHaveBeenCalled();
  });

  it('"beğenilenlerin birincisini aç" yalın "çal" olsa bile listeye gider, eski şarkıyı sürdürmez', async () => {
    const k = kur();
    await k.servis.calistir({ eylem: 'medya', islem: 'oynat' }, { konusma: 'Beğenilen şarkıların ilk listedeki birincisini aç' });
    expect(k.spotify[0]).toMatchObject({ uri: 'spotify:collection:tracks', mod: 'cal' });
    const l = kur();
    await l.servis.calistir({ eylem: 'medya', islem: 'git', sorgu: 'Beğenilen Şarkılar' });
    await l.servis.calistir({ eylem: 'medya', islem: 'oynat', sira: 1 }, { konusma: 'en üsttekini çal' });
    expect(l.spotify.at(-1)).toMatchObject({ uri: 'spotify:collection:tracks', mod: 'cal' });
    const y = kur();
    await y.servis.calistir({ eylem: 'medya', islem: 'oynat' }, { konusma: 'müziği aç' });
    expect(y.spotify).toEqual([]);
  });

  it('ekran işi olarak istenen "ilk şarkıyı çal" fareye gerek kalmadan biter', async () => {
    const k = kur();
    expect(await k.servis.calistir({ eylem: 'ekranda_yap', gorev: "Spotify'da Beğenilen Şarkılar listesindeki ilk şarkının üzerine çift tıkla ve çalmaya başla." }))
      .toMatchObject({ ok: true, durum: 'bitti', yol: 'dogrudan' });
  });
});
