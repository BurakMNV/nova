import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { uiIptali } from '../src/server/bilgisayar-ui.ts';
import { spotifySarkiCal, type SpotifyCalSecenek, type SpotifyCalistir } from '../src/server/spotify-cal.ts';
import type { SpotifyCliCalistir } from '../src/server/spotify-cli.ts';

const hazir = 'Spotify desktop client is running\nLogged in: Yes';
const kapali = 'Spotify desktop client is not running';
const liste = { uri: 'spotify:playlist:Ucak', name: 'Uçak', type: 'playlist' };
const parca = { uri: 'spotify:track:Bir', name: 'Sabah Yeli', artists: [{ name: 'Örnekgrup' }] };
const diger = { uri: 'spotify:track:Iki', name: 'Akşam Yolu', artists: ['Örnekgrup'] };
const uc = { uri: 'spotify:track:Uc', name: 'Cambaz', artists: ['Mor ve Ötesi'] };
const calan = { uri: parca.uri, description: 'Sabah Yeli — Örnekgrup', is_playing: true };

function kur(yanit?: (args: string[]) => unknown) {
  let ms = 0;
  const hesap = 'spotify:user:' + randomUUID();
  const komutlar: string[][] = [];
  const spotifyCliCalistir = vi.fn<SpotifyCliCalistir>(async (args) => {
    komutlar.push(args);
    const ozel = yanit?.(args);
    if (ozel !== undefined) return typeof ozel === 'string' ? ozel : JSON.stringify(ozel);
    switch (args[0]) {
      case 'status': return hazir;
      case 'lookup': return JSON.stringify({ entities: [{ contributors: [{ uri: hesap }] }] });
      case 'library': return JSON.stringify({ items: [liste] });
      case 'playlist': {
        const offset = Number(args[args.indexOf('--offset') + 1]);
        const limit = Number(args[args.indexOf('--limit') + 1]);
        return JSON.stringify({ name: liste.name, track_count: 3, tracks: [parca, diger, uc].slice(offset, offset + limit) });
      }
      case 'search': return JSON.stringify({ tracks: [diger, parca], artists: [], playlists: [] });
      case 'now-playing': return komutlar.some(a => a[0] === 'play')
        ? JSON.stringify({ currently_playing: calan }) : 'Nothing currently playing';
      case 'open': case 'play': case 'shuffle': case 'next': return '';
      default: throw new Error('Beklenmeyen komut');
    }
  });
  const spotifyCalistir = vi.fn<SpotifyCalistir>(async () => ({ ok: false }));
  const medya = { oku: vi.fn(async () => ({ oturumlar: [], acik: [] })), uygula: vi.fn(), oynatKomutu: vi.fn() };
  const simdi = () => ms;
  const cal = (sorgu: string, sec?: Partial<SpotifyCalSecenek>) => spotifySarkiCal(sorgu, {
    platform: 'win32', medya, spotifyCalistir, spotifyCliCalistir, simdi, bekle: async n => { ms += n; }, ...sec,
  });
  return { cal, simdi, hesap, komutlar, spotifyCalistir, medya };
}

describe('Spotify CLI ile liste ve sıra', () => {
  it.each(['beğenilen şarkıların birincisini aç', 'beğenilen şarkıların ilk listedeki birincisini aç', 'beğenilenlerin ilk şarkısını çal', 'beğenilenleri çal'])('%s → çalışma anındaki koleksiyonu sırayla başlatır', async sorgu => {
    const k = kur();
    const sonuc = await k.cal(sorgu);
    expect(sonuc).toMatchObject({ ok: true, dogrulandi: true, uri: 'spotify:collection:tracks', parca: calan.description });
    expect(JSON.stringify(sonuc)).not.toContain(k.hesap);
    expect(k.komutlar).toEqual([
      ['status'], ['lookup', 'spotify:collection:tracks', '--format', 'json'],
      ['playlist', 'get', k.hesap + ':collection', '--limit', '1', '--offset', '0', '--format', 'json'],
      ['shuffle', 'off'], ['play', k.hesap + ':collection'], ['now-playing', '--format', 'json'],
    ]);
    expect(k.medya.oku).not.toHaveBeenCalled();
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it.each(['beğenilenlerden üçüncüyü çal', 'beğenilenlerden sonuncuyu çal'])('%s → aradaki şarkıları çalmaz', async sorgu => {
    const k = kur(([ad]) => ad === 'now-playing' ? { currently_playing: { ...calan, uri: uc.uri, description: 'Cambaz — Mor ve Ötesi' } } : undefined);
    expect(await k.cal(sorgu)).toMatchObject({ ok: true, parca: 'Cambaz — Mor ve Ötesi' });
    expect(k.komutlar).toContainEqual(['playlist', 'get', k.hesap + ':collection', '--limit', '1', '--offset', '2', '--format', 'json']);
    expect(k.komutlar.filter(([ad]) => ad === 'play')).toEqual([['play', uc.uri]]);
  });

  it('kitaplığın tam eşleşmesini seçer, karışık çalmayı liste bağlamından doğrular', async () => {
    const k = kur(([ad]) => {
      if (ad === 'library') return [{ ...liste, name: 'Uçak müzikleri', uri: 'spotify:playlist:Farkli' }, liste];
      if (ad === 'playlist') return { name: 'Uçak', track_count: 52, tracks: [parca] };
      if (ad === 'now-playing') return { currently_playing: { ...calan, uri: 'spotify:track:Baska', context_description: 'Ucak' } };
    });
    expect(await k.cal('Uçak listesini karışık çal')).toMatchObject({ ok: true, hedef: 'Uçak' });
    expect(k.komutlar.map(a => a[0])).toEqual(['status', 'library', 'playlist', 'shuffle', 'play', 'next', 'now-playing']);
    expect(k.komutlar).toContainEqual(['shuffle', 'on']);
    expect(k.komutlar).toContainEqual(['play', liste.uri]);
  });

  it('kitaplıkta yoksa aramadan uygun listeyi seçer', async () => {
    const k = kur(([ad]) => {
      if (ad === 'library') return { playlists: [] };
      if (ad === 'search') return { playlists: [{ ...liste, name: 'Dans', uri: 'spotify:playlist:Dans' }, liste] };
    });
    expect((await k.cal('Uçak listesi')).ok).toBe(true);
    expect(k.komutlar).toContainEqual(['search', 'Uçak', '--type', 'playlist', '--limit', '5', '--format', 'json']);
    expect(k.komutlar).toContainEqual(['play', liste.uri]);
  });

  it.each([0, 3])('sınırı aşan istekte liste boyunu (%i) söyler, çalmaz', async n => {
    const k = kur(([ad]) => ad === 'playlist' ? { track_count: n, tracks: [] } : undefined);
    const sonuc = await k.cal('beğenilenler', { sira: 4 });
    expect(sonuc.ok).toBe(false);
    expect(sonuc.mesaj).toContain('listede ' + n + ' şarkı var');
    expect(k.komutlar.map(a => a[0])).toEqual(['status', 'lookup', 'playlist']);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it.each(['kederli bir şarkı', 'sakin bir şeyler', 'Türkçe rap', 'moral verici akustik'])('şarkı adı değil tarif: "%s" → uygun listeyi karışık çalar', async sorgu => {
    const huzun = { uri: 'spotify:playlist:Huzun', name: 'Gece Yarısı' };
    const k = kur(([ad, , ...gerisi]) => ad === 'search' ? { tracks: [], playlists: gerisi.includes('playlist') ? [huzun] : [] }
      : ad === 'playlist' ? { name: huzun.name, track_count: 1, tracks: [parca] } : undefined);
    expect(await k.cal(sorgu)).toMatchObject({ ok: true, caliyor: true });
    expect(k.komutlar).toContainEqual(['play', huzun.uri]);
    expect(k.komutlar).toContainEqual(['shuffle', 'on']);
  });

  it('adı tarif sözüyle başlayan gerçek şarkı tarif sayılmaz; benzeyen yoksa çalmaz', async () => {
    const k = kur(([ad]) => ad === 'search' ? { tracks: [diger], playlists: [liste] } : undefined);
    expect(await k.cal('Mutlu Yıllar Sevgilim')).toMatchObject({ ok: false, caliyor: false });
    expect(k.komutlar.some(([ad]) => ad === 'play')).toBe(false);
  });

  it('liste yanlış şarkıyla başlarsa istenen şarkının kendisini çalar', async () => {
    let son = '';
    const k = kur(([ad, uri]) => {
      if (ad === 'play') son = uri!;
      if (ad === 'now-playing') return { currently_playing: son === parca.uri ? calan : { uri: 'spotify:track:Yanlis', description: 'Başka Parça — Başkası', is_playing: true, context_description: 'Beğenilen Şarkılar' } };
      return undefined;
    });
    expect(await k.cal('beğenilenlerin ilk şarkısını çal')).toMatchObject({ ok: true, parca: 'Sabah Yeli — Örnekgrup' });
    expect(k.komutlar.filter(([ad]) => ad === 'play').map((x) => x[1])).toEqual([k.hesap + ':collection', parca.uri]);
  });

  it('yeni açılan Spotify geç başlasa da bekler', async () => {
    let bak = 0; let acik = false;
    const k = kur(([ad]) => ad === 'open' ? (acik = true, '') : ad === 'status' && !acik ? kapali
      : ad === 'now-playing' && ++bak < 7 ? 'Nothing currently playing' : undefined);
    expect(await k.cal('beğenilenleri çal')).toMatchObject({ ok: true, caliyor: true });
  });

  it('istenen konum reddedilirse ilk sayfadan yalnız sayıyı alır', async () => {
    const k = kur(args => {
      if (args[0] === 'playlist' && args.includes('99')) throw new Error('offset');
    });
    const sonuc = await k.cal('Uçak listesi', { sira: 100 });
    expect(sonuc.mesaj).toContain('listede 3 şarkı var');
    expect(k.komutlar.map(a => a[0])).toEqual(['status', 'library', 'playlist', 'playlist']);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it('eşzamanlı tekrarı birleştirir, farklı sıra ve karışık isteğini ayırır', async () => {
    const k = kur();
    const cal = (sira?: number, karisik?: boolean) => k.cal('Uçak listesi', { sira, karisik });
    await Promise.all([cal(1), cal(1), cal(2), cal(undefined, true), cal()]);
    expect(k.komutlar.filter(a => a[0] === 'play')).toHaveLength(3);
    expect(k.komutlar).toContainEqual(['play', diger.uri]);
    expect(k.komutlar).toContainEqual(['shuffle', 'on']);
  });
});

describe('Spotify CLI arama ve doğrulama', () => {
  it('aynı istek tekrarlandığında doğrulanmış parçayı yeniden başlatmaz', async () => {
    const k = kur();
    expect((await k.cal('Örnekgrup Sabah Yeli')).ok).toBe(true);
    expect((await k.cal('Örnekgrup Sabah Yeli')).ok).toBe(true);
    expect(k.komutlar.filter(a => a[0] === 'play')).toEqual([['play', parca.uri]]);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it('URI yoksa adı ve sanatçıyı birlikte doğrular', async () => {
    const k = kur(([ad]) => ad === 'now-playing'
      ? { currently_playing: { is_playing: true, description: 'Sabah Yeli — Başkası' } } : undefined);
    expect((await k.cal('Örnekgrup Sabah Yeli')).ok).toBe(false);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it('play kabul edildikten sonra doğrulama arızasında pencereyi denemez', async () => {
    const k = kur(([ad]) => { if (ad === 'now-playing') throw new Error(); });
    expect((await k.cal('Örnekgrup Sabah Yeli')).ok).toBe(false);
    expect(k.komutlar.filter(a => a[0] === 'play')).toEqual([['play', parca.uri]]);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it('aynı sanatçının yanlış ilk sonucunu atlar, eski parça geçince doğrular', async () => {
    let tur = 0;
    const k = kur(([ad]) => {
      if (ad === 'now-playing' && ++tur === 1) return 'Nothing currently playing';
      if (ad === 'now-playing' && tur === 2) return { currently_playing: { ...calan, uri: diger.uri } };
    });
    expect(await k.cal('Örnekgrup sabah yeli çal')).toMatchObject({ ok: true, dogrulandi: true });
    expect(k.komutlar).toContainEqual(['search', 'Örnekgrup sabah yeli', '--type', 'track', '--limit', '5', '--format', 'json']);
    expect(k.komutlar.filter(a => a[0] === 'play')).toEqual([['play', parca.uri]]);
    expect(tur).toBe(3);
  });

  it('sanatçı aramasını, çalan parçanın sanatçısından doğrular', async () => {
    const sanatci = { name: 'Örnekgrup', uri: 'spotify:artist:Grup' };
    const k = kur(([ad]) => ad === 'search' ? { artists: [{ name: 'Duman', uri: 'spotify:artist:Duman' }, sanatci] } : undefined);
    expect((await k.cal('Örnekgrup şarkılarını çal')).ok).toBe(true);
    expect(k.komutlar).toContainEqual(['play', sanatci.uri]);
  });

  it.each(['Örnekgrup Olmayan Parça', 'Olmayan listesi', 'Duman şarkılarını çal', '--help'])('eşleşmeyen %s için hiçbir yoldan çalmaz', async sorgu => {
    const k = kur();
    expect(await k.cal(sorgu)).toMatchObject({ ok: false, dogrulandi: false });
    expect(k.komutlar.some(a => a[0] === 'play')).toBe(false);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
    if (sorgu === '--help') expect(k.komutlar.find(a => a[0] === 'search')?.slice(-2)).toEqual(['--', '--help']);
  });

  it.each([{ ...calan, is_playing: false }, { ...calan, uri: diger.uri }, undefined])('yanlış, duraklatılmış veya eksik kaydı onaylamaz', async kayit => {
    const k = kur(([ad]) => ad === 'now-playing' ? { currently_playing: kayit } : undefined);
    expect(await k.cal('beğenilenler')).toMatchObject({ ok: false, caliyor: false, dogrulandi: false });
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it.each([
    { ...calan, context_description: 'Başka' },
    { ...calan, context_description: 'Uçak', uri: 'spotify:track:Yanlis' },
  ])('karışık çalmada yanlış listeyi veya liste dışı parçayı onaylamaz', async kayit => {
    const k = kur(([ad]) => ad === 'now-playing' ? { currently_playing: kayit } : undefined);
    expect((await k.cal('Uçak listesi', { karisik: true })).ok).toBe(false);
  });
});

describe('Spotify CLI hazırlık ve yedek yol', () => {
  it('kapalı istemciyi bir kez açar, hazır olur olmaz çalar', async () => {
    let tur = 0;
    const k = kur(([ad]) => ad === 'status' && ++tur < 3 ? kapali : undefined);
    expect((await k.cal('Örnekgrup Sabah Yeli')).ok).toBe(true);
    expect(k.komutlar.slice(0, 4)).toEqual([['status'], ['open'], ['status'], ['status']]);
    expect(k.simdi()).toBe(300);
  });

  it('istemci açılmazsa 12 saniyede pencereye döner', async () => {
    const k = kur(([ad]) => ad === 'status' ? kapali : undefined);
    await k.cal('Örnekgrup');
    expect(k.simdi()).toBe(12_000);
    expect(k.spotifyCalistir).toHaveBeenCalledOnce();
    expect(k.komutlar.some(a => a[0] === 'play')).toBe(false);
  });

  it('açılışta geçici bağlantı hatasını atlatır, hazır olunca kitaplığı tekrar okur', async () => {
    let tur = 0;
    const k = kur(([ad]) => {
      if (ad === 'status') {
        if (++tur === 1) return kapali;
        if (tur === 2) throw new Error();
      }
      if (ad === 'library' && tur < 3) throw new Error();
    });
    expect((await k.cal('Uçak listesi')).ok).toBe(true);
    expect(k.komutlar.filter(a => a[0] === 'library')).toHaveLength(2);
    expect(k.komutlar.filter(a => a[0] === 'open')).toHaveLength(1);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });

  it('teknik arızada pencere yoluna döner, git modunda CLI çağırmaz', async () => {
    const k = kur(([ad]) => { if (ad === 'search') throw new Error(); });
    await k.cal('Örnekgrup');
    expect(k.spotifyCalistir).toHaveBeenCalledOnce();
    const once = k.komutlar.length;
    await k.cal('beğenilenler', { mod: 'git' });
    expect(k.komutlar).toHaveLength(once);
    expect(k.spotifyCalistir).toHaveBeenCalledTimes(2);
  });

  it('iptalden sonra play veya pencere çağrısı yapmaz', async () => {
    const iptal = new AbortController();
    const k = kur(([ad]) => { if (ad === 'shuffle') iptal.abort(); });
    await expect(uiIptali.run(iptal.signal, () => k.cal('beğenilenler'))).rejects.toMatchObject({ name: 'AbortError' });
    expect(k.komutlar.at(-1)).toEqual(['shuffle', 'off']);
    expect(k.spotifyCalistir).not.toHaveBeenCalled();
  });
});
