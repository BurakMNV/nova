import { describe, expect, it, vi } from 'vitest';
import {
  youtubeAra,
  youtubeIstegi,
  youtubeSec,
  type YoutubeVideo,
} from '../src/server/youtube-cal.ts';

function videoRendererYap(alan: {
  id: string;
  baslik: string;
  kanal?: string;
  sure?: string;
  izlenme?: string;
  url?: string;
  reel?: boolean;
  overlayStil?: string;
  rozet?: { style?: string; label?: string }[];
}) {
  return {
    videoRenderer: {
      videoId: alan.id,
      title: { runs: [{ text: alan.baslik }] },
      ownerText: { runs: [{ text: alan.kanal ?? 'Örnek Kanal' }] },
      ...(alan.sure !== undefined ? { lengthText: { simpleText: alan.sure } } : {}),
      ...(alan.izlenme ? { viewCountText: { simpleText: alan.izlenme } } : {}),
      navigationEndpoint: {
        ...(alan.reel ? { reelWatchEndpoint: { videoId: alan.id } } : {}),
        commandMetadata: {
          webCommandMetadata: { url: alan.url ?? `/watch?v=${alan.id}` },
        },
      },
      ...(alan.overlayStil
        ? {
            thumbnailOverlays: [
              { thumbnailOverlayTimeStatusRenderer: { style: alan.overlayStil, text: { simpleText: alan.sure ?? alan.overlayStil } } },
            ],
          }
        : {}),
      ...(alan.rozet
        ? { badges: alan.rozet.map((r) => ({ metadataBadgeRenderer: r })) }
        : {}),
    },
  };
}

function sahteAramaSayfasi(icerikler: unknown[], ek?: { secondaryContents?: unknown; pencereAtamasi?: boolean }): string {
  const veri = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [{ itemSectionRenderer: { contents: icerikler } }],
          },
        },
        ...(ek?.secondaryContents ? { secondaryContents: ek.secondaryContents } : {}),
      },
    },
  };
  const atama = ek?.pencereAtamasi ? 'window["ytInitialData"] = ' : 'var ytInitialData = ';
  return `<!doctype html><html lang="tr"><head><title>YouTube</title></head><body><script>${atama}${JSON.stringify(veri)};</script></body></html>`;
}

describe('youtubeAra (ytInitialData ayrıştırma, filtreleme ve güvenlik sınırları)', () => {
  it('organik videoRenderer kayıtlarını sırasıyla çıkarır; reklam, Shorts, liste ve geçersiz kimlikleri eler', async () => {
    const html = sahteAramaSayfasi(
      [
        {
          adSlotRenderer: {
            fulfillmentContent: {
              fulfilledLayout: {
                inFeedAdLayoutRenderer: {
                  renderingContent: videoRendererYap({ id: 'AdVideo0001', baslik: 'Reklam Video', sure: '0:30' }),
                },
              },
            },
          },
        },
        {
          promotedVideoRenderer: {
            videoId: 'PromoVid001',
            title: { simpleText: 'Sponsorlu Video' },
          },
        },
        videoRendererYap({
          id: 'dQw4w9WgXcQ',
          baslik: 'Sezen Aksu - Tükeneceğiz',
          kanal: 'Sezen Aksu',
          sure: '4:15',
          izlenme: '12 Mn görüntüleme',
        }),
        {
          reelShelfRenderer: {
            items: [videoRendererYap({ id: 'ShortShelf1', baslik: 'Kısa Video', sure: '0:40' })],
          },
        },
        {
          gridShelfViewModel: {
            contents: [videoRendererYap({ id: 'GridShort01', baslik: 'Shorts Grid', sure: '0:35' })],
          },
        },
        videoRendererYap({
          id: 'ShortsUrl01',
          baslik: 'Shorts Linkli Video',
          sure: '0:50',
          url: '/shorts/ShortsUrl01',
        }),
        videoRendererYap({
          id: 'ShortsOv001',
          baslik: 'Shorts Rozetli',
          sure: '0:45',
          overlayStil: 'SHORTS',
        }),
        videoRendererYap({
          id: 'SponsorBd01',
          baslik: 'Sponsorlu Rozet',
          sure: '2:10',
          rozet: [{ style: 'BADGE_STYLE_TYPE_AD', label: 'Sponsorlu' }],
        }),
        {
          playlistRenderer: {
            playlistId: 'PL123456',
            videos: [videoRendererYap({ id: 'ListVideo01', baslik: 'Liste İçi Video', sure: '3:00' })],
          },
        },
        {
          radioRenderer: {
            playlistId: 'RD123456',
            videos: [videoRendererYap({ id: 'MixVideo001', baslik: 'Mix İçi Video', sure: '3:20' })],
          },
        },
        videoRendererYap({
          id: 'bozuk-id',
          baslik: 'Kısa Kimlikli Video',
          sure: '3:10',
        }),
        videoRendererYap({
          id: 'bad;cmd$123',
          baslik: 'Enjeksiyonlu Kimlik',
          sure: '3:10',
        }),
        videoRendererYap({
          id: 'abcDEF_12-9',
          baslik: 'Örnek Sanatçı - Örnek Parça };</script>\r\n$(calc)',
          kanal: 'Örnek Sanatçı',
          sure: '1:02:05',
        }),
        // Yinelenen kimlik atlanır
        videoRendererYap({
          id: 'dQw4w9WgXcQ',
          baslik: 'Sezen Aksu Yinelenen',
          sure: '4:15',
        }),
        // Canlı yayın (lengthText yok)
        videoRendererYap({
          id: 'LiveStrm_01',
          baslik: 'Damar Radyo 7/24 Canlı',
          kanal: 'Radyo Kanalı',
          overlayStil: 'LIVE',
        }),
      ],
      {
        secondaryContents: {
          secondarySearchContainerRenderer: {
            contents: [videoRendererYap({ id: 'SidePanel01', baslik: 'Yan Panel Video', sure: '3:00' })],
          },
        },
      },
    );

    const getir = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe('https://www.youtube.com/results?search_query=sakin+%C5%9Fark%C4%B1');
      expect(init?.redirect).toBe('manual');
      const basliklar = init?.headers as Record<string, string>;
      expect(basliklar['User-Agent']).toMatch(/Mozilla\/5\.0/);
      expect(basliklar['Accept-Language']).toMatch(/^tr/i);
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    });

    const sonuclar = await youtubeAra('sakin şarkı', { getir });

    expect(sonuclar).toEqual([
      {
        id: 'dQw4w9WgXcQ',
        baslik: 'Sezen Aksu - Tükeneceğiz',
        kanal: 'Sezen Aksu',
        sureSn: 255,
        adres: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      },
      {
        id: 'abcDEF_12-9',
        baslik: 'Örnek Sanatçı - Örnek Parça };</script> $(calc)',
        kanal: 'Örnek Sanatçı',
        sureSn: 3725,
        adres: 'https://www.youtube.com/watch?v=abcDEF_12-9',
      },
      {
        id: 'LiveStrm_01',
        baslik: 'Damar Radyo 7/24 Canlı',
        kanal: 'Radyo Kanalı',
        adres: 'https://www.youtube.com/watch?v=LiveStrm_01',
      },
    ]);
  });

  it('window["ytInitialData"] biçimini de okur ve sayfa düzeni değişince uydurmadan boş dizi döner', async () => {
    const html = sahteAramaSayfasi(
      [videoRendererYap({ id: 'QdBZY2fkU-0', baslik: 'Grand Theft Auto VI Trailer 1', kanal: 'Rockstar Games', sure: '1:31' })],
      { pencereAtamasi: true },
    );
    const dolu = await youtubeAra('GTA 6 fragmanı', {
      getir: async () => new Response(html, { status: 200 }),
    });
    expect(dolu).toHaveLength(1);
    expect(dolu[0]?.sureSn).toBe(91);

    const degismis = await youtubeAra('GTA 6 fragmanı', {
      getir: async () => new Response('<html><body>Yeni tasarım, veri yok</body></html>', { status: 200 }),
    });
    expect(degismis).toEqual([]);
  });

  it('yönlendirme başka alana giderse hemen durur, aynı https www.youtube.com yönlendirmesini izler', async () => {
    const baskaAlanGetir = vi.fn<typeof fetch>(async () =>
      new Response(null, { status: 302, headers: { location: 'https://consent.youtube.com/m?continue=...' } }),
    );
    expect(await youtubeAra('sakin şarkı', { getir: baskaAlanGetir })).toEqual([]);
    expect(baskaAlanGetir).toHaveBeenCalledTimes(1);

    const httpDusmeGetir = vi.fn<typeof fetch>(async () =>
      new Response(null, { status: 301, headers: { location: 'http://www.youtube.com/results?search_query=test' } }),
    );
    expect(await youtubeAra('test', { getir: httpDusmeGetir })).toEqual([]);
    expect(httpDusmeGetir).toHaveBeenCalledTimes(1);

    let cagri = 0;
    const ayniAlanGetir = vi.fn<typeof fetch>(async () => {
      cagri++;
      if (cagri === 1) {
        return new Response(null, { status: 302, headers: { location: '/results?search_query=test&sp=1' } });
      }
      return new Response(
        sahteAramaSayfasi([videoRendererYap({ id: 'SameHost001', baslik: 'Aynı Alan Video', sure: '2:30' })]),
        { status: 200 },
      );
    });
    const sonuc = await youtubeAra('test', { getir: ayniAlanGetir });
    expect(ayniAlanGetir).toHaveBeenCalledTimes(2);
    expect(sonuc.map((v) => v.id)).toEqual(['SameHost001']);
  });

  it('6 MB sınırını aşan yanıtı reddeder (Content-Length ve akış olarak)', async () => {
    const buyukBaslik = await youtubeAra('test', {
      getir: async () =>
        new Response('kısa', {
          status: 200,
          headers: { 'content-length': String(6 * 1024 * 1024 + 1) },
        }),
    });
    expect(buyukBaslik).toEqual([]);

    let okunanParca = 0;
    const buyukAkis = new ReadableStream<Uint8Array>({
      pull(controller) {
        okunanParca++;
        controller.enqueue(new Uint8Array(1024 * 1024)); // her parça 1 MB
        if (okunanParca >= 20) controller.close();
      },
    });
    const akisSonuc = await youtubeAra('test', {
      getir: async () => new Response(buyukAkis, { status: 200 }),
    });
    expect(akisSonuc).toEqual([]);
    expect(okunanParca).toBeLessThanOrEqual(8);
  });

  it('zaman aşımı veya dış AbortSignal tetiklenince isteği iptal edip boş dizi döner', async () => {
    let iptalEdildi = false;
    const yavasGetir: typeof fetch = (_url, init) =>
      new Promise((_coz, red) => {
        init?.signal?.addEventListener('abort', () => {
          iptalEdildi = true;
          red(new DOMException('Aborted', 'AbortError'));
        });
      });

    const zamanAsimi = await youtubeAra('sakin şarkı', { getir: yavasGetir, sureMs: 30 });
    expect(zamanAsimi).toEqual([]);
    expect(iptalEdildi).toBe(true);

    const ac = new AbortController();
    ac.abort();
    const cagriSay = vi.fn<typeof fetch>();
    expect(await youtubeAra('sakin şarkı', { getir: cagriSay, signal: ac.signal })).toEqual([]);
    expect(cagriSay).not.toHaveBeenCalled();
  });
});

describe('youtubeSec (sıra, müzik süresi, canlı yayın ve atla kuralları)', () => {
  const v = (id: string, baslik: string, sureSn?: number): YoutubeVideo => ({
    id,
    baslik,
    kanal: 'Kanal',
    ...(sureSn !== undefined ? { sureSn } : {}),
    adres: `https://www.youtube.com/watch?v=${id}`,
  });

  it('müzikte 1,5–10 dk tek şarkıyı uzun derlemenin ve canlı yayının önüne geçirir, sonuç sırasına uyar', () => {
    const liste: YoutubeVideo[] = [
      v('MixLong0001', 'En Sakin Şarkılar 2025 | 1 Saatlik Karışık', 3620),
      v('LiveRad0001', 'Sakin Damar Radyo 7/24 Canlı'),
      v('ShortClip01', 'Sakin Şarkı Kesit', 35),
      v('SingleSng01', 'Örnek Sanatçı - Örnek Parça', 268),
      v('SingleSng02', 'Sezen Aksu - Tükeneceğiz', 255),
    ];

    expect(youtubeSec(liste, 'sakin şarkı', { muzik: true })?.id).toBe('SingleSng01');
    // "başkasını aç" → ilk seçilen atlanınca sıradaki uygun tek şarkı gelir
    expect(youtubeSec(liste, 'sakin şarkı', { muzik: true, atla: new Set(['SingleSng01']) })?.id).toBe('SingleSng02');
    // İkisi de atlanınca uzun derleme, en sonda canlı yayın kalır
    expect(
      youtubeSec(liste, 'sakin şarkı', { muzik: true, atla: new Set(['SingleSng01', 'SingleSng02']) })?.id,
    ).toBe('MixLong0001');
    expect(
      youtubeSec(liste, 'sakin şarkı', {
        muzik: true,
        atla: new Set(['SingleSng01', 'SingleSng02', 'MixLong0001', 'ShortClip01']),
      })?.id,
    ).toBe('LiveRad0001');
  });

  it('kullanıcı mix/karışık/liste/saatlik dediyse uzun derlemeyi öne alır', () => {
    const liste: YoutubeVideo[] = [
      v('SingleSng01', 'Sezen Aksu - Tükeneceğiz', 255),
      v('MixLong0001', 'En Sakin Şarkılar 1 Saatlik Mix', 3600),
      v('LiveRad0001', '7/24 Canlı Radyo'),
    ];

    expect(youtubeSec(liste, 'sakin şarkılar mix', { muzik: true })?.id).toBe('MixLong0001');
    expect(youtubeSec(liste, '1 saatlik sakin şarkı', { muzik: true })?.id).toBe('MixLong0001');
    expect(youtubeSec(liste, 'karışık damar liste', { muzik: true })?.id).toBe('MixLong0001');
  });

  it('müzik dışı videoda sonuç sırasına uyar, yalnız canlı yayını sona iter', () => {
    const liste: YoutubeVideo[] = [
      v('LiveCnt0001', 'GTA 6 Canlı Geri Sayım'),
      v('Trailer0001', 'Grand Theft Auto VI Trailer 1', 91),
      v('Analiz00001', 'GTA 6 Detaylı İnceleme', 1420),
    ];

    expect(youtubeSec(liste, 'GTA 6 fragmanı', { muzik: false })?.id).toBe('Trailer0001');
    // Kullanıcı açıkça canlı yayın isterse canlı yayın en sona itilmez
    expect(youtubeSec(liste, 'GTA 6 canlı yayın', { muzik: false })?.id).toBe('LiveCnt0001');
  });

  it('sira verildiyse doğrudan o sıradaki videoyu seçer', () => {
    const liste: YoutubeVideo[] = [
      v('Video000001', 'Birinci', 180),
      v('Video000002', 'İkinci', 240),
      v('Video000003', 'Üçüncü', 300),
    ];

    expect(youtubeSec(liste, 'ders', { sira: 1 })?.id).toBe('Video000001');
    expect(youtubeSec(liste, 'ders', { sira: 2 })?.id).toBe('Video000002');
    expect(youtubeSec(liste, 'ders', { sira: 3 })?.id).toBe('Video000003');
    expect(youtubeSec(liste, 'ders', { sira: 4 })).toBeUndefined();
    expect(youtubeSec(liste, 'ders', { sira: 0 })).toBeUndefined();
  });
});

describe('youtubeIstegi (operatör sözünden YouTube oynatma isteği çıkarma)', () => {
  it('brief örneklerini tam beklenen biçimde çözer', () => {
    expect(youtubeIstegi("YouTube'dan bana sakin bir şarkı aç")).toEqual({
      sorgu: 'sakin şarkı',
      muzik: true,
    });
    expect(youtubeIstegi("YouTube'da GTA 6 fragmanını aç")).toEqual({
      sorgu: 'GTA 6 fragmanı',
      muzik: false,
    });
    expect(youtubeIstegi("YouTube'u aç")).toBeUndefined();
    expect(youtubeIstegi("YouTube'u kapat")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da kedi ara")).toBeUndefined();
  });

  it('tüm izinli eylemleri, farklı söz dizimlerini ve sıra ifadelerini doğru çıkarır', () => {
    expect(youtubeIstegi("YouTube'dan Tarkan Kuzu Kuzu çal")).toEqual({
      sorgu: 'Tarkan Kuzu Kuzu',
      muzik: true,
    });
    expect(youtubeIstegi("YouTube'dan Sezen Aksu'yu dinle")).toEqual({
      sorgu: 'Sezen Aksu',
      muzik: true,
    });
    expect(youtubeIstegi("YouTube'dan Manga Bir Kadın Çizeceksin çal")).toEqual({
      sorgu: 'Manga Bir Kadın Çizeceksin',
      muzik: true,
    });
    expect(youtubeIstegi("Nova, lütfen YouTube'dan damar bir müzik koyar mısın?")).toEqual({
      sorgu: 'damar müzik',
      muzik: true,
    });
    expect(youtubeIstegi("GTA 6 fragmanını YouTube'da izle")).toEqual({
      sorgu: 'GTA 6 fragmanı',
      muzik: false,
    });
    expect(youtubeIstegi("YouTube'da Barış Özcan son videosunu oynat")).toEqual({
      sorgu: 'Barış Özcan son videosu',
      muzik: false,
    });
    expect(youtubeIstegi("YouTube'da GTA 6 fragmanı 2. videoyu aç")).toEqual({
      sorgu: 'GTA 6 fragmanı',
      muzik: false,
      sira: 2,
    });
    expect(youtubeIstegi("YouTube'da Blender 4.0 dersi 2. videoyu aç")).toEqual({
      sorgu: 'Blender 4.0 dersi',
      muzik: false,
      sira: 2,
    });
    expect(youtubeIstegi("YouTube'dan Sezen Aksu üçüncü şarkıyı aç")).toEqual({
      sorgu: 'Sezen Aksu',
      muzik: true,
      sira: 3,
    });
    expect(youtubeIstegi("YouTube'da 2. Dünya Savaşı belgeselini aç")).toEqual({
      sorgu: '2. Dünya Savaşı belgeseli',
      muzik: false,
    });
  });

  it('yalnız arama, uygulama açma/kapatma, devam ettirme ve YouTube dışı isteklerde undefined döner', () => {
    expect(youtubeIstegi(undefined)).toBeUndefined();
    expect(youtubeIstegi('')).toBeUndefined();
    expect(youtubeIstegi("YouTube'a gir")).toBeUndefined();
    expect(youtubeIstegi("YouTube'u durdur")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da videoyu oynat")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da kedi videoları ara")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da Sezen Aksu arat")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da video açma")).toBeUndefined();
    expect(youtubeIstegi("YouTube'da video açtım")).toBeUndefined();
    expect(youtubeIstegi("Spotify'dan bana sakin bir şarkı aç")).toBeUndefined();
    expect(youtubeIstegi('Bana sakin bir şarkı aç')).toBeUndefined();
    expect(youtubeIstegi("YouTube'da 2. videoyu aç")).toBeUndefined();
  });
});
