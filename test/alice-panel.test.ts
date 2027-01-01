import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülünün tür bildirimi yoktur.
import { MODEL_AJANLARI, modelAdi as ajanModelAdi } from '../public/ajanlar.js';

// app.js tarayıcı kabuğunu açmadan üretimdeki Nova panel yordamlarını çalıştır.
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const alice = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');
const kod = [
  app.slice(app.indexOf('function modelKatalogKaydi('), app.indexOf('function aktif(')),
  app.slice(app.indexOf('function modelHatasi('), app.indexOf('const sohbet = sohbetKur(')),
  app.slice(app.indexOf('function aliceBasligi('), app.indexOf('function isAyarlari(')),
].join('\n');

function panelKur() {
  const isler = [
    { id: 'panel', sessionId: 'yonetilen', proje: '/a', gorev: 'Takvim', durum: 'bosta', tur: 'baskan', ajan: 'gpt', model: 'gpt-6.3-astra' },
    { id: 'oturum:dis', sessionId: 'dis', proje: '/a', gorev: 'Harici', durum: 'calisiyor', tur: 'oturum', mesajAlir: false },
  ];
  const projeKartlari = [
    { ad: 'Orkestra', yol: '/a' }, { ad: 'Randevu', yol: '/b' },
    { ad: 'Takvim', yol: '/c' }, { ad: 'Takvim', yol: '/d' },
    { ad: 'Kış-Şenliği', yol: '/kis' },
  ];
  const katalog = [
    { id: 'claude-opus-5-5', ad: 'Opus 5.5' },
    { id: 'gpt-6.3-astra', ad: 'Astra 6.3', ajan: 'gpt' },
    ...Array.from({ length: 9 }, (_, i) => ({ id: 'gemini-' + i, ad: 'Gemini ' + i, ajan: 'gemini' })),
  ];
  const istek = vi.fn(async (_yol: string, _govde: object | undefined, _ayar: { signal: AbortSignal }): Promise<unknown> => ({ id: 'ana', devam: true }));
  const { aliceIlet, alicePanelDurumu, hataMesaji } = runInNewContext(kod + '\n({ aliceIlet, alicePanelDurumu, hataMesaji })', {
    durum: { isler, limitler: {} }, demo: false, istek, projeKartlari,
    projeListesi: projeKartlari.map(({ yol }) => yol),
    projeSecenekleri: new Map([['orkestra', '/a'], ['randevu', '/b']]),
    kutu: { ayarlar: () => ({ model: 'claude-opus-5-5' }), modeller: () => katalog },
    sohbet: { sesliMesaj: vi.fn() },
    MODEL_AJANLARI, ajanModelAdi, isAjanlari: MODEL_AJANLARI,
    klasor: (yol: string) => yol, gizliDesenleriTemizle: (metin: string) => metin,
    gorunurAktif: (is: { durum: string }) => is.durum === 'calisiyor', beklemeDakikasi: () => 0,
    isGorunenDurum: (is: { durum: string }) => is.durum, durumAdlari: { bosta: 'boşta', calisiyor: 'çalışıyor' }, ajanlar: {},
  });
  return { aliceIlet, alicePanelDurumu, hataMesaji, istek };
}

describe('Nova panel hedefleri', () => {
  it('hedefi söylenmeyen onay yalnız seçili iş veya proje için kart açar', async () => {
    const { aliceIlet, istek } = panelKur();
    const signal = new AbortController().signal;
    const onay = { islem: 'yayın', ozet: 'Siteyi yayınla', talimat: 'Yayınla' };
    await aliceIlet({ onay }, { isId: 'panel', proje: '/a' }, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/alice/onay-iste', { ...onay, isId: 'panel' }, { signal, aliceAraci: true });
    await aliceIlet({ onay }, { proje: '/b' }, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/alice/onay-iste', { ...onay, proje: '/b' }, { signal, aliceAraci: true });
    await aliceIlet({ onay: { ...onay, proje: 'Randevu' } }, { isId: 'panel', proje: '/a' }, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/alice/onay-iste', { ...onay, proje: '/b' }, { signal, aliceAraci: true });
    expect(istek).toHaveBeenCalledTimes(3);
  });

  it('eksik, eski veya çelişen hedefte başka projeye komut göndermez', async () => {
    const { aliceIlet, istek } = panelKur();
    const signal = new AbortController().signal;
    const secim = { isId: 'panel', proje: '/a' };
    // Proje yoksa karar sunucudaki yönlendiricinin: bağlantı işi değilse 'Önce bir proje seç.' döner.
    istek.mockRejectedValueOnce(Object.assign(new Error('Önce bir proje seç.'), { status: 400 }));
    await expect(aliceIlet({ talimat: 'test' }, {}, signal)).resolves.toMatchObject({ hata: 'Hangi proje?' });
    expect(istek).toHaveBeenCalledExactlyOnceWith('/api/komut', expect.not.objectContaining({ proje: expect.anything() }), { signal, aliceAraci: true });
    istek.mockClear();
    for (const hedef of [{ isId: 'kapalı' }, { isId: 'panel', proje: 'Randevu' }]) {
      await expect(aliceIlet({ talimat: 'test', ...hedef }, secim, signal)).resolves.toHaveProperty('hata');
      await expect(aliceIlet({ onay: { talimat: 'yayın', ...hedef } }, secim, signal)).resolves.toHaveProperty('hata');
    }
    expect(istek).not.toHaveBeenCalled();
  });

  it('diktedeki Türkçe karakter ve boşluk farkını tekil proje adına eşler', async () => {
    const { aliceIlet, istek } = panelKur();
    const signal = new AbortController().signal;
    await aliceIlet({ talimat: 'incele', proje: 'kis senligi' }, { proje: '/a' }, signal);
    expect(istek).toHaveBeenCalledExactlyOnceWith('/api/komut', expect.objectContaining({ proje: '/kis' }), { signal, aliceAraci: true });
  });

  it('boştaki yönetilen işi hedefler ve seçili harici oturumdan proje ana akışına düşer', async () => {
    const { aliceIlet, alicePanelDurumu, istek } = panelKur();
    const { oturumlar } = alicePanelDurumu();
    expect(oturumlar).toContainEqual(expect.objectContaining({ baslik: 'Takvim', isId: 'panel' }));
    expect(oturumlar.find((is: { baslik: string }) => is.baslik === 'Harici')).not.toHaveProperty('isId');
    const secim = { sessionId: 'dis', proje: '/a' };
    const signal = new AbortController().signal;
    await aliceIlet({ talimat: 'takip', isId: 'oturum:dis' }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/komut', expect.objectContaining({ proje: '/a', devam: undefined }), { signal, aliceAraci: true });
    expect(istek.mock.lastCall?.[1]).not.toHaveProperty('model');
    await aliceIlet({ talimat: 'takip', isId: 'panel' }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/is/panel/mesaj', { metin: 'takip', kaynak: 'alice' }, { signal });
  });

  it('modeli aynen yeni işe, mesaja ve onay isteğine taşır', async () => {
    const { aliceIlet, istek } = panelKur();
    const secim = { isId: 'panel', proje: '/a' };
    const signal = new AbortController().signal;
    const model = ' Astra 6.3 ';
    istek.mockResolvedValueOnce({ id: 'yeni' });
    const sonuc = await aliceIlet({ talimat: 'Hazırla', yeniIs: true, model }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/komut', expect.objectContaining({ yeniIs: true, model }), { signal, aliceAraci: true });
    expect(sonuc.model).toBe('GPT · Astra 6.3');

    await aliceIlet({ talimat: 'Devam', model }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/is/panel/mesaj', { metin: 'Devam', kaynak: 'alice', model }, { signal });

    const onay = { islem: 'yayın', ozet: 'Yayınla', talimat: 'Hazırla ve yayınla', isId: 'panel' };
    istek.mockResolvedValueOnce({ onayId: 'onay-1' });
    await expect(aliceIlet({ onay, model }, secim, signal)).resolves.toEqual({ onayId: 'onay-1' });
    expect(istek).toHaveBeenLastCalledWith('/api/alice/onay-iste', { ...onay, model }, { signal, aliceAraci: true });
  });

  it('model hatasını Nova’ya yapılandırılmış döndürür ve panelde üç öneri gösterir', async () => {
    const { aliceIlet, hataMesaji, istek } = panelKur();
    const oneriler = ['a', 'b', 'c', 'd'];
    const hata = Object.assign(new Error('model-bilinmiyor'), { status: 400, oneriler });
    istek.mockRejectedValueOnce(hata);
    const signal = new AbortController().signal;
    await expect(aliceIlet({ talimat: 'Devam', model: 'yok' }, { isId: 'panel', proje: '/a' }, signal))
      .resolves.toEqual({ hata: 'model-bilinmiyor', oneriler });
    expect(hataMesaji(hata)).toBe('Model bulunamadı. Şunlar var: a, b, c');
  });

  it('panel durumunda katalog adlarını ve oturum modelini gösterir', () => {
    const { alicePanelDurumu } = panelKur();
    const { modeller, oturumlar, projeler } = alicePanelDurumu();
    expect(projeler).toContainEqual({ ad: 'Randevu', yol: '/b' });
    expect(modeller).toEqual({
      claude: ['Opus 5.5'], gpt: ['Astra 6.3'],
      gemini: Array.from({ length: 8 }, (_, i) => 'Gemini ' + i), varsayilan: 'Opus 5.5',
    });
    expect(oturumlar).toContainEqual(expect.objectContaining({ isId: 'panel', model: 'GPT · Astra 6.3' }));
  });

  it('belirsiz proje adı için istek göndermez ve tekil adı panel seçiminden önce kullanır', async () => {
    const { aliceIlet, istek } = panelKur();
    const secim = { isId: 'panel', sessionId: 'yonetilen', proje: '/a' };
    const signal = new AbortController().signal;
    for (const proje of ['Takvim']) {
      const yanit = await aliceIlet({ talimat: 'takip', proje, yeniIs: true }, secim, signal);
      expect(yanit.hata).toMatch(/^Hangi proje\? Adaylar: /);
    }
    expect(istek).not.toHaveBeenCalled();
    await aliceIlet({ talimat: 'takip', proje: 'Randevu' }, secim, signal);
    expect(istek).toHaveBeenCalledExactlyOnceWith('/api/komut', expect.objectContaining({ proje: '/b', devam: undefined }), { signal, aliceAraci: true });
    // Listede olmayan adı sunucu bütün diskte arar.
    await aliceIlet({ talimat: 'takip', proje: 'Kuaför Randevu', yeniIs: true }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/komut', expect.objectContaining({ proje: 'Kuaför Randevu' }), { signal, aliceAraci: true });
  });

  it('panelde kayıtlı olmayan mutlak yolu sunucuya iletir ve klasör oluşturma önerisini korur', async () => {
    const { aliceIlet, istek } = panelKur();
    const signal = new AbortController().signal;
    const proje = 'C:\\Work\\Video\\Yeni Nova';
    const secim = { isId: 'panel', proje: '/a' };
    istek.mockRejectedValueOnce(Object.assign(new Error('proje klasörü bulunamadı'), { status: 404, oneri: 'klasorOlustur' }));
    await expect(aliceIlet({ talimat: 'Yeni video', proje }, secim, signal))
      .resolves.toMatchObject({ hata: 'proje klasörü bulunamadı', oneri: 'klasorOlustur' });
    await aliceIlet({ talimat: 'Yeni video', proje, yeniIs: true, klasorOlustur: true }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/komut', expect.objectContaining({ proje, yeniIs: true, klasorOlustur: true }), { signal, aliceAraci: true });
  });
});

it('klasör aracı arama terimini ve tokenı GET ile taşır, bulunamayan klasörün üst yolunu iletir', async () => {
  const istekKodu = app.slice(app.indexOf('async function istek('), app.indexOf('function dikteyiBirak('));
  const aracKodu = alice.slice(alice.indexOf('const ARAC_GRUPLARI'), alice.indexOf('export function aliceKur(')).replace('export function araciAc', 'function araciAc') + alice.slice(alice.indexOf('async function araciCalistir('), alice.indexOf('async function araclariYanitla('));
  const yol = 'C:\\Work\\Video\\Yeni Nova';
  const ust = 'C:\\Work\\Video';
  const fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ hata: 'yok', ust }) }));
  const araciCalistir = runInNewContext(istekKodu + aracKodu + '\naraciCalistir', { fetch, URLSearchParams, Blob, demo: false, token: 'test-token' });
  const signal = new AbortController().signal;
  const sonuc = await araciCalistir({}, { iptal: { signal }, hedef: {} }, 'klasoru_listele', { yol, ara: 'çekim' });
  const sorgu = new URLSearchParams({ yol, ara: 'çekim' });
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/klasor?' + sorgu, { headers: { 'x-orkestra-token': 'test-token' }, signal });
  expect(sonuc).toMatchObject({ hata: 'yok', ust });
});

it('Nova limitleri_oku, dosya_oku, is_detayi ve sistem_sagligi araçlarını canlı uçlardan okur', async () => {
  const istekKodu = app.slice(app.indexOf('async function istek('), app.indexOf('function dikteyiBirak('));
  const aracKodu = alice.slice(alice.indexOf('const ARAC_GRUPLARI'), alice.indexOf('export function aliceKur(')).replace('export function araciAc', 'function araciAc') + alice.slice(alice.indexOf('async function araciCalistir('), alice.indexOf('async function araclariYanitla('));
  const fetch = vi.fn(async (url: string) => {
    if (url === '/api/alice/limitler') {
      return {
        ok: true, status: 200, json: async () => ({
          yenileme: 'kismen_tamamlandi',
          limitler: [
            { ajan: 'claude', mod: 'BOL', besSaat: { kullanilanYuzde: 12, kalanYuzde: 88 }, hafta: { kullanilanYuzde: 24 } },
            { ajan: 'gpt', durum: 'son_kayit', mod: 'SIKI', besSaat: { kullanilanYuzde: 82 } },
            { ajan: 'gemini', durum: 'okunamadi', besSaat: { kullanilanYuzde: null } },
          ],
          plan: null,
        }),
      };
    }
    if (url.startsWith('/api/dosya?')) return { ok: true, status: 200, json: async () => ({ yol: 'C:\\Work\\not.txt', icerik: 'merhaba' }) };
    if (url === '/api/is/is-1/rapor') return { ok: true, status: 200, json: async () => ({ metin: 'Rapor tamamlandı' }) };
    if (url === '/api/saglik') return { ok: true, status: 200, json: async () => ({ zaman: '2026-12-13T19:00:00.000Z', surumler: { claude: '2.1', codex: '0.175', agy: '1.5' }, kontroller: [] }) };
    return { ok: false, status: 404, json: async () => ({ hata: 'yok' }) };
  });
  const araciCalistir = runInNewContext(istekKodu + aracKodu + '\naraciCalistir', {
    fetch, URLSearchParams, Blob, Intl, Date, Number, Math, JSON, demo: false, token: 'test-token',
    gizliDesenleriTemizle: (m: string) => m, panelDurumu: () => ({ limitler: [], plan: null }),
  });
  const signal = new AbortController().signal;

  const limitSonuc = await araciCalistir({}, { iptal: { signal }, hedef: {} }, 'limitleri_oku', { yenile: true });
  expect(limitSonuc.limitler).toHaveLength(3);
  expect(limitSonuc.limitler[0]).toMatchObject({ ajan: 'claude', mod: 'BOL', besSaat: { kullanilanYuzde: 12, kalanYuzde: 88 } });
  expect(limitSonuc.limitler[1]).toMatchObject({ ajan: 'gpt', durum: 'son_kayit' });
  expect(limitSonuc.limitler[2]).toMatchObject({ ajan: 'gemini', durum: 'okunamadi', besSaat: { kullanilanYuzde: null } });
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/alice/limitler', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ yenile: true }), signal,
    headers: expect.objectContaining({ 'x-orkestra-token': 'test-token' }),
  }));

  const dosyaSonuc = await araciCalistir({}, { iptal: { signal }, hedef: {} }, 'dosya_oku', { yol: 'C:\\Work\\not.txt' });
  expect(dosyaSonuc).toMatchObject({ yol: 'C:\\Work\\not.txt', icerik: 'merhaba' });

  const raporSonuc = await araciCalistir({}, { iptal: { signal }, hedef: {} }, 'is_detayi', { isId: 'is-1', rapor: true });
  expect(raporSonuc).toMatchObject({ isId: 'is-1', rapor: 'Rapor tamamlandı' });

  const saglikSonuc = await araciCalistir({}, { iptal: { signal }, hedef: {} }, 'sistem_sagligi', {});
  expect(saglikSonuc.surumler).toMatchObject({ claude: '2.1', codex: '0.175', agy: '1.5' });
});

it('panel bir model değişikliğini mesajla yollar, 400 sonrası taslağı korur', async () => {
  const komutKodu = app.slice(app.indexOf('async function komutuGonder('), app.indexOf("document.addEventListener('keydown',", app.indexOf('async function komutuGonder(')));
  const istek = vi.fn()
    .mockRejectedValueOnce(Object.assign(new Error('model-bilinmiyor'), { status: 400, oneriler: ['a', 'b', 'c', 'd'] }))
    .mockResolvedValue({});
  const komutMetin = { value: 'Değişiklik taslağı' };
  const taslaklar = new Map([['is:panel', komutMetin.value]]);
  const taslakModelleri = new Map([['is:panel', 'gpt-astra']]);
  const komutuGonder = runInNewContext(kod + komutKodu + '\nkomutuGonder', {
    komutMetin, taslaklar, taslakModelleri, aktifTaslakAnahtari: 'is:panel',
    projeYolu: () => '/a', mesajHedefi: () => ({ isId: 'panel' }), aliceyeGider: () => false, sesliYeniIs: false,
    kutu: { ekler: () => [], kapat: vi.fn(), ayarlar: () => ({ model: 'gpt-astra' }) },
    istek, yaz: vi.fn(), $: vi.fn(), komutHata: {},
    islem: async (_dugme: unknown, _hata: unknown, eylem: () => Promise<unknown>, sonuc: (deger: unknown) => void) =>
      sonuc(await eylem()),
    taslakModeliniTemizle: (anahtar: string) => taslakModelleri.delete(anahtar),
  });
  await expect(komutuGonder()).rejects.toThrow('Model bulunamadı. Şunlar var: a, b, c');
  expect(komutMetin.value).toBe('Değişiklik taslağı');
  expect(taslaklar.has('is:panel')).toBe(true);
  expect(taslakModelleri.get('is:panel')).toBe('gpt-astra');
  expect(istek).toHaveBeenLastCalledWith('/api/is/panel/mesaj', expect.objectContaining({ model: 'gpt-astra' }));
  await komutuGonder();
  expect(komutMetin.value).toBe('');
  komutMetin.value = 'Takip';
  await komutuGonder();
  expect(istek).toHaveBeenLastCalledWith('/api/is/panel/mesaj', { metin: 'Takip', gorseller: undefined });
});


it('Nova yalnız izinli panel görünümlerini açar ve gerçek uygulama onayı olmadan açtığını söylemez', async () => {
  const istekKodu = app.slice(app.indexOf('async function istek('), app.indexOf('function dikteyiBirak('));
  const aracKodu = alice.slice(alice.indexOf('const ARAC_GRUPLARI'), alice.indexOf('export function aliceKur(')).replace('export function araciAc', 'function araciAc') + alice.slice(alice.indexOf('async function araciCalistir('), alice.indexOf('async function araclariYanitla('));
  class GorunumOlayi {
    detail: Record<string, unknown>;
    constructor(public type: string, init: { detail: Record<string, unknown> }) { this.detail = init.detail; }
  }
  const dispatchEvent = vi.fn((olay: GorunumOlayi) => {
    olay.detail.uygulandi = true;
    olay.detail.acik = olay.detail.eylem === 'ac';
  });
  const araciCalistir = runInNewContext(istekKodu + aracKodu + '\naraciCalistir', {
    document: { dispatchEvent }, CustomEvent: GorunumOlayi,
  });
  const tur = { iptal: { signal: new AbortController().signal }, hedef: {} };
  const cevap = await araciCalistir({}, tur, 'panel_gorunumu', { bolum:'limitler', eylem:'ac' });
  expect(cevap).toEqual({ ok:true, bolum:'limitler', acik:true });
  expect(dispatchEvent.mock.calls[0]?.[0].type).toBe('alice-panel-gorunum');
  await expect(araciCalistir({}, tur, 'panel_gorunumu', { bolum:'terminale-yaz', eylem:'ac' }))
    .resolves.toHaveProperty('hata');
  expect(dispatchEvent).toHaveBeenCalledTimes(1);
  dispatchEvent.mockImplementationOnce(() => {});
  await expect(araciCalistir({}, tur, 'panel_gorunumu', { bolum:'oturumlar', eylem:'ac' }))
    .resolves.toHaveProperty('hata');
});
