import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI } from '../src/server/alice.ts';
import { bilgisayarAracTanimiOlustur } from '../src/server/bilgisayar-katalog.ts';
import type { AcikUygulama, MedyaDenetimi, MedyaOturumu } from '../src/server/medya-oturumu.ts';
import {
  guvenliMuzikSorgusu,
  parcaIsteneneBenzerMi,
  sozdekiSira,
  spotifyHedefiCoz,
  spotifySarkiCal,
  spotifyYedekKarti,
  type SpotifyCalistir,
} from '../src/server/spotify-cal.ts';

const spotifyOturumu = (durum: string, parca?: string): MedyaOturumu => ({
  kimlik: 'Spotify.exe',
  durum,
  siteler: [],
  ...(parca ? { parca } : {}),
});

const acikSpotify = (yasSn = 10): AcikUygulama => ({ ad: 'spotify', yasSn });

function medyaKur(
  durumOku: (ms: number) => { oturumlar: MedyaOturumu[]; acik?: AcikUygulama[] },
  oynatKabul = true,
) {
  let ms = 0;
  let oynatildi = false;
  const uygula = vi.fn<MedyaDenetimi['uygula']>(async (_kimlik, eylem) => {
    if (eylem === 'oynat' && oynatKabul) oynatildi = true;
    return oynatKabul;
  });
  const medya: MedyaDenetimi = {
    oku: async () => {
      const an = durumOku(ms);
      return {
        acik: an.acik ?? [],
        oturumlar: an.oturumlar.map((o) => (oynatildi && /spotify/i.test(o.kimlik) ? { ...o, durum: 'Playing' } : o)),
      };
    },
    uygula,
    oynatKomutu: vi.fn(async () => {}),
  };
  return {
    medya,
    uygula,
    simdi: () => ms,
    bekle: async (n: number) => { ms += n; },
  };
}

describe('Spotify sıra ve hedef ayrımı', () => {
  it.each([
    ['ilk', 1], ['birinci', 1], ['1. şarkı', 1], ['ilk sıradaki', 1], ['en üstteki', 1],
    ['beğenilen şarkıların birincisini aç', 1], ['listemin ilkini çal', 1], ['ikinci', 2], ['üçüncüsünü', 3],
    ['beğenilenlerden üçüncüyü çal', 3], ['listemin 12. şarkısını aç', 12],
    ['sonuncu', -1], ['en alttaki', -1], ['son şarkıyı çal', -1],
    ['ilk aşkım şarkısını çal', undefined], ['ilk olarak müziği aç', undefined],
    ['Top 50 listesini çal', undefined], [undefined, undefined],
  ] as const)('%s → %s', (soz, sira) => {
    expect(sozdekiSira(soz)).toBe(sira);
  });

  it('liste adından sıra ve karışık talimatını ayırır, şarkı adını korur', () => {
    expect(spotifyHedefiCoz('Uçak listesindeki üçüncü şarkıyı çal')).toMatchObject({ tur: 'liste', sorgu: 'Uçak' });
    expect(spotifyHedefiCoz('Uçak listesini karışık çal')).toMatchObject({ tur: 'liste', sorgu: 'Uçak' });
    expect(spotifyHedefiCoz('İlk Aşkım')).toMatchObject({ tur: 'parca', sorgu: 'İlk Aşkım' });
  });
});

describe('parcaIsteneneBenzerMi (Windows medya oturumu parça doğrulaması)', () => {
  it('sanatçı + şarkı, yalnız şarkı ve yalnız sanatçı eşleşmelerini doğru yakalar', () => {
    expect(parcaIsteneneBenzerMi('Tarkan Kuzu Kuzu', 'Tarkan - Kuzu Kuzu')).toBe(true);
    expect(parcaIsteneneBenzerMi('Kuzu Kuzu', 'Tarkan - Kuzu Kuzu')).toBe(true);
    expect(parcaIsteneneBenzerMi('Tarkan', 'Tarkan - Kuzu Kuzu')).toBe(true);
    expect(parcaIsteneneBenzerMi('Sezen Aksu', 'Sezen Aksu - Gülümse')).toBe(true);
    expect(parcaIsteneneBenzerMi('Duman Senden Daha Güzel', 'Duman - Senden Daha Güzel (Live)')).toBe(true);
    expect(parcaIsteneneBenzerMi('Mabel Matiz Antidepresan', 'Mert Demir, Mabel Matiz - Antidepresan')).toBe(true);
    expect(parcaIsteneneBenzerMi('tarkan kuzu kuzu ac', 'Tarkan - Kuzu Kuzu')).toBe(true);
  });

  it('aynı sanatçının başka şarkısını, ilgisiz parçayı veya boş başlığı reddeder', () => {
    expect(parcaIsteneneBenzerMi('Tarkan Kuzu Kuzu', 'Tarkan - Şımarık')).toBe(false);
    expect(parcaIsteneneBenzerMi('Mabel Matiz Antidepresan', 'Mabel Matiz - Öyle Kolaysa')).toBe(false);
    expect(parcaIsteneneBenzerMi('Tarkan Kuzu Kuzu', 'Duman - Senden Daha Güzel')).toBe(false);
    expect(parcaIsteneneBenzerMi('Tarkan Kuzu Kuzu', '')).toBe(false);
    expect(parcaIsteneneBenzerMi('Tarkan Kuzu Kuzu', undefined)).toBe(false);
  });
});

describe('spotifySarkiCal (söz → çalma → Windows medya oturumu doğrulama → yedek kart)', () => {
  it('istenen şarkı Spotify’da zaten çalıyorsa yeniden aramadan doğrulanmış döner', async () => {
    const k = medyaKur(() => ({ oturumlar: [spotifyOturumu('Playing', 'Tarkan - Kuzu Kuzu')], acik: [acikSpotify()] }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>();

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc).toMatchObject({
      ok: true,
      caliyor: true,
      dogrulandi: true,
      uygulama: 'Spotify',
      parca: 'Tarkan - Kuzu Kuzu',
    });
    expect(sonuc.kart).toBeUndefined();
    expect(spotifyCalistir).not.toHaveBeenCalled();
  });

  it('istenen şarkı Spotify’da duraklatılmışsa doğrudan medya oturumundan başlatıp doğrular', async () => {
    const k = medyaKur(() => ({ oturumlar: [spotifyOturumu('Paused', 'Tarkan - Kuzu Kuzu')], acik: [acikSpotify()] }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>();

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc).toMatchObject({ ok: true, caliyor: true, dogrulandi: true, parca: 'Tarkan - Kuzu Kuzu' });
    expect(k.uygula).toHaveBeenCalledWith('Spotify.exe', 'oynat');
    expect(spotifyCalistir).not.toHaveBeenCalled();
  });

  it('aramayı spotify:search: ile açıp çaldırır ve GSMTC doğrulandıktan sonra çalıyor der', async () => {
    let caldi = false;
    const k = medyaKur(() => ({
      oturumlar: caldi ? [spotifyOturumu('Playing', 'Tarkan - Kuzu Kuzu')] : [spotifyOturumu('Paused', 'Eski - Parça')],
      acik: [acikSpotify()],
    }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>(async (istek) => {
      expect(istek.uri).toBe('spotify:search:Tarkan%20Kuzu%20Kuzu');
      caldi = true;
      return { ok: true, yontem: 'invoke', hedef: 'Play Kuzu Kuzu by Tarkan', aramaAcildi: true };
    });

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc).toEqual({
      ok: true,
      uygulamaAcik: true,
      caliyor: true,
      dogrulandi: true,
      uygulama: 'Spotify',
      parca: 'Tarkan - Kuzu Kuzu',
      mesaj: 'Spotify çalıyor: Tarkan - Kuzu Kuzu.',
    });
    expect(spotifyCalistir).toHaveBeenCalledTimes(1);
  });

  it('invoke ile oynatma başlamazsa bir kez doğrulanmış fare tıklaması dener ve GSMTC ile onaylar', async () => {
    let caldi = false;
    const k = medyaKur(() => ({
      oturumlar: caldi ? [spotifyOturumu('Playing', 'Tarkan - Kuzu Kuzu')] : [],
      acik: [acikSpotify()],
    }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>(async (istek) => {
      if (istek.tiklaZorla) {
        caldi = true;
        return { ok: true, yontem: 'fare', hedef: 'Kuzu Kuzu çal', aramaAcildi: true };
      }
      return { ok: true, yontem: 'invoke', hedef: 'Kuzu Kuzu çal', aramaAcildi: true };
    });

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc).toMatchObject({ ok: true, caliyor: true, dogrulandi: true, parca: 'Tarkan - Kuzu Kuzu' });
    expect(spotifyCalistir).toHaveBeenCalledTimes(2);
    expect(spotifyCalistir.mock.calls[1]?.[0].tiklaZorla).toBe(true);
  });

  it('Spotify başka bir şarkı çalıyorsa "çalıyor" diye yalan söylemez, gerçeği söyler ve yedek kart verir', async () => {
    const k = medyaKur(() => ({
      oturumlar: [spotifyOturumu('Playing', 'Tarkan - Şımarık')],
      acik: [acikSpotify()],
    }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>(async () => ({ ok: true, yontem: 'fare', aramaAcildi: true }));

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc.ok).toBe(false);
    expect(sonuc.dogrulandi).toBe(false);
    expect(sonuc.parca).toBe('Tarkan - Şımarık');
    expect(sonuc.mesaj).toContain('Tarkan - Şımarık');
    expect(sonuc.kart).toEqual(spotifyYedekKarti('Tarkan Kuzu Kuzu', sonuc.mesaj));
  });

  it('Spotify çal düğmesini bulamazsa veya oturum kapalıysa sebebi söyler ve yedek kart döner', async () => {
    const k = medyaKur(() => ({ oturumlar: [], acik: [acikSpotify()] }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>(async () => ({
      ok: false,
      kod: 'oturum_kapali',
      aramaAcildi: true,
      hata: 'Spotify oturumu açık görünmüyor; önce giriş yapman gerekiyor.',
    }));

    const sonuc = await spotifySarkiCal('Tarkan Kuzu Kuzu', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc.ok).toBe(false);
    expect(sonuc.caliyor).toBe(false);
    expect(sonuc.dogrulandi).toBe(false);
    expect(sonuc.mesaj).toMatch(/oturum/i);
    expect(sonuc.kart?.adres).toBe('https://open.spotify.com/search/Tarkan%20Kuzu%20Kuzu');
  });

  it('scripts/spotify-cal.ps1 yalnız Spotify penceresini hedefler ve para/hesap/ayar düğmelerini engeller', () => {
    const ps = readFileSync(path.resolve('scripts/spotify-cal.ps1'), 'utf8');
    expect(ps).toContain('spotify:search:');
    expect(ps).toContain("ProcessName -eq 'Spotify'");
    expect(ps).toMatch(/premium|upgrade|yukselt|hesap|account|oturum|ayar|setting|satin/i);
    expect(ps).toContain('GetForegroundWindow');
  });

  it('aranan parça ekranda yokken adsız Çal düğmesine basmaz, istenmeyen sürümü arkaya atar', () => {
    const ps = readFileSync(path.resolve('scripts/spotify-cal.ps1'), 'utf8');
    expect(ps).toMatch(/if \(!arananGorundu\) adaylar\.RemoveAll\(delegate\(Aday a\) \{ return a\.Tier == 2; \}\);/);
    expect(ps).toMatch(/BaskaSurumRe[\s\S]*akustik[\s\S]*- ceza/);
  });

  it('geçersiz veya hassas müzik sorgusunu reddeder', () => {
    expect(() => guvenliMuzikSorgusu('https://kotu.example/x')).toThrow();
    expect(() => guvenliMuzikSorgusu('şifrem 123456')).toThrow();
  });
});

describe('araç açıklamaları güvenlik ve seçim bilgisini korur, 6.000 belirteç bütçesini aşmaz', () => {
  it('onay_iste, is_yonet, panel_gorunumu ve hafiza açıklamalarındaki kritik ifadeler yerindedir', () => {
    const bul = (ad: string) => ALICE_ARACLARI.find((a) => a.name === ad);
    expect(bul('onay_iste')?.description).toContain('Yalnız harcama, kalıcı silme, yayın ve dış mesajda');
    expect(bul('is_yonet')?.description).toContain('Onay kartı yerine kullanılmaz');
    expect(bul('is_yonet')?.description).toMatch(/tam yetkiyi yalnız operatör panelden açar/i);
    expect(bul('panel_gorunumu')?.description).toContain('Operatör açıkça istediğinde');
    expect(bul('panel_gorunumu')?.description).toContain('İş başlatmaz, onay vermez');
    const hafiza = bul('hafiza');
    expect(JSON.stringify(hafiza)).toContain('üçüncü şahıs, tek cümle');

    const bilgisayar = bilgisayarAracTanimiOlustur();
    expect(bilgisayar.description!.length).toBeLessThanOrEqual(1400);
    expect(bilgisayar.description!).not.toMatch(/…$/);
    expect(bilgisayar.description!).toContain('sorgu');

    const karakter = ALICE_SISTEM_TALIMATI.length + JSON.stringify(ALICE_ARACLARI).length;
    expect(Math.round(karakter / 3.2)).toBeLessThan(6000);
    expect(ALICE_ARACLARI.length).toBeLessThanOrEqual(13);
  });
});
