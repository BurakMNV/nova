import { describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi, urlDogrula } from '../src/server/bilgisayar-katalog.ts';
import { pencereBul, pencereDiz, yerlesim, type AcikPencere, type Dikdortgen, type DizmeHafizasi, type DizmeIstegi, type PencereEli } from '../src/server/pencere-diz.ts';

const ALAN: Dikdortgen = { x: 0, y: 0, w: 1920, h: 1040 };
const P = (id: string, surec: string, baslik = surec, ekran = 0, kucuk = false): AcikPencere => ({ id, surec, baslik, ekran, kucuk });

function kur(acik: AcikPencere[] = [], { ekranlar = [ALAN], acilmaz = [] as string[], tekPencere = [] as string[], enKucuk = {} as Record<string, number> } = {}) {
  let no = 100;
  let bekleyen: AcikPencere | undefined;
  const pencereler = [...acik];
  const hafiza: DizmeHafizasi = { eski: [], sonAcilanlar: [] };
  const siteAc = vi.fn(async (url: string) => { if (!acilmaz.some((a) => url.includes(a))) bekleyen = P(String(++no), 'chrome', 'Yeni'); return 'chrome'; });
  const uygulamaAc = vi.fn(async (ad: string) => {
    if (acilmaz.includes(ad)) throw new Error('Başlat menüsünde bulunamadı');
    const mevcut = pencereBul(pencereler, ad)[0];
    if (tekPencere.includes(ad) && mevcut) return mevcut;
    const p = P(String(++no), ad === 'Not Defteri' ? 'notepad' : ad, ad);
    pencereler.unshift(p);
    return p;
  });
  const yerlestir = vi.fn<PencereEli['yerlestir']>(async (l) => l.map(({ id, ...yer }) => ({ id, ok: true, eski: { yer: id }, gercek: { ...yer, w: Math.max(yer.w, enKucuk[id] ?? 0) } })));
  const geriAl = vi.fn<PencereEli['geriAl']>(async (l) => l.map(({ id }) => ({ id, ok: true })));
  const el: PencereEli = {
    oku: async () => ({ pencereler: [...pencereler], ekranlar }), siteAc, uygulamaAc, yerlestir, geriAl,
    yeniPencere: async (once) => { const p = bekleyen; bekleyen = undefined; if (p && !once.includes(p.id)) { pencereler.unshift(p); return p; } return undefined; },
  };
  return { diz: (i: DizmeIstegi) => pencereDiz(el, i, hafiza, urlDogrula), hafiza, siteAc, uygulamaAc, yerlestir, geriAl };
}

describe('yerleşim', () => {
  it.each([1, 2, 3, 4, 5, 6])('%i pencere alanı boşluksuz ve üst üste binmeden doldurur', (n) => {
    for (const alan of [ALAN, { x: -1280, y: 40, w: 1279, h: 983 }, { x: 0, y: 0, w: 1080, h: 1880 }]) {
      const y = yerlesim(n, alan);
      expect(y).toHaveLength(n);
      expect(y.reduce((t, k) => t + k.w * k.h, 0)).toBe(alan.w * alan.h);
      for (const k of y) {
        expect(k.x).toBeGreaterThanOrEqual(alan.x); expect(k.y).toBeGreaterThanOrEqual(alan.y);
        expect(k.x + k.w).toBeLessThanOrEqual(alan.x + alan.w); expect(k.y + k.h).toBeLessThanOrEqual(alan.y + alan.h);
        for (const o of y) if (o !== k) expect(k.x + k.w <= o.x || o.x + o.w <= k.x || k.y + k.h <= o.y || o.y + o.h <= k.y).toBe(true);
      }
    }
  });
  it('3 pencerede ilki büyüktür; dik ekranda iki pencere alt alta gelir', () => {
    expect(yerlesim(3, ALAN).map((k) => k.h)).toEqual([1040, 520, 520]);
    expect(yerlesim(2, { x: 0, y: 0, w: 1080, h: 1880 }).map((k) => k.w)).toEqual([1080, 1080]);
  });
});

describe('pencere dizme', () => {
  it('tam başlıklı istemciyi aynı adlı oyun sürecinden ayırır, eksik ölçüye güvenmez', async () => {
    const k = kur([P('1', 'League of Legends', 'League of Legends (TM) Client'), P('2', 'client', 'League of Legends')]);
    k.yerlestir.mockResolvedValueOnce([{ id: '2', ok: true, gercek: { ...ALAN, w: NaN } }]);
    expect(await k.diz({ pencere: 'League of Legends' })).toMatchObject({ ok: false, dizilen: [] });
    expect(k.yerlestir).toHaveBeenCalledWith([{ id: '2', ...ALAN }]);
  });
  it('"4 ayrı Claude sohbeti aç, ekrana dağıt": dört yeni pencere açar, yalnız onları köşelere dizer', async () => {
    const k = kur([P('1', 'chrome', 'Banka'), P('2', 'notepad')]);
    expect(await k.diz({ ac: 'Claude', adet: 4 })).toEqual({ ok: true, mesaj: '4 pencereyi dört köşeye dizdim.', dizilen: ['Claude 1', 'Claude 2', 'Claude 3', 'Claude 4'] });
    expect(k.siteAc.mock.calls).toEqual(Array(4).fill(['https://claude.ai/new']));
    expect(k.yerlestir.mock.calls[0]![0].map((p) => p.id)).toEqual(['101', '102', '103', '104']);
  });
  it('hangi sohbet olduğu söylenmediyse açmadan sorar', async () => {
    const k = kur();
    for (const ac of ['sohbet', '4 ayrı sohbet'.replace('4 ', ''), 'yeni sohbetler']) expect(await k.diz({ ac, adet: 4 })).toMatchObject({ ok: false, soru: true, mesaj: expect.stringMatching(/Claude, ChatGPT, Gemini/) });
    expect(k.siteAc).not.toHaveBeenCalled(); expect(k.uygulamaAc).not.toHaveBeenCalled();
  });
  it('biri açılmazsa kalanları dizer ve hangisinin olmadığını söyler', async () => {
    const k = kur([], { acilmaz: ['gemini'] });
    const s = await k.diz({ ac: 'Claude, Gemini ve ChatGPT' });
    expect(s).toMatchObject({ ok: false, dizilen: ['Claude', 'ChatGPT'], olmayan: [{ ad: 'Gemini', neden: 'pencere açılmadı' }] });
    expect(s.mesaj).toBe('2 pencereyi yan yana dizdim. Olmayan: Gemini (pencere açılmadı).');
  });
  it('ikinci pencere açmayan uygulamayı ve tek pencerede çalışan siteyi söyler, boşuna yeniden denemez', async () => {
    const k = kur([], { tekPencere: ['Spotify'] });
    const s = await k.diz({ ac: 'Spotify', adet: 3 });
    expect(s.dizilen).toEqual(['Spotify 1']);
    expect(s.olmayan!.map((o) => o.neden)).toEqual(Array(2).fill('yeni pencere açmıyor, tek pencereyle çalışıyor'));
    expect(k.uygulamaAc).toHaveBeenCalledTimes(2);
    const w = kur();
    expect((await w.diz({ ac: 'WhatsApp', adet: 2 })).olmayan).toEqual([{ ad: 'WhatsApp 2', neden: 'WhatsApp aynı anda tek pencerede çalışır' }]);
    expect(w.siteAc).toHaveBeenCalledOnce();
  });
  it('açık pencereleri ada göre seçer; olmayanı söyler; dizilen ekran pencerenin bulunduğu ekrandır', async () => {
    const ikinci = { x: 1920, y: 0, w: 1280, h: 984 };
    const k = kur([P('1', 'chrome', 'Haberler', 1), P('2', 'chrome', 'Posta', 1), P('3', 'notepad', 'Adsız', 0, true)], { ekranlar: [ALAN, ikinci] });
    const s = await k.diz({ pencere: 'Chrome, Not Defteri ve Excel' });
    expect(s).toMatchObject({ dizilen: ['Chrome', 'Not Defteri'], olmayan: [{ ad: 'Excel', neden: 'açık penceresi yok' }] });
    expect(k.yerlestir.mock.calls[0]![0]).toEqual([{ id: '1', x: 1920, y: 0, w: 640, h: 984 }, { id: '3', x: 2560, y: 0, w: 640, h: 984 }]);
    expect((await k.diz({ pencere: 'Chrome' })).dizilen).toEqual(['Chrome 1', 'Chrome 2']);
  });
  it('ad yoksa az önce açılanlar, "hepsi" denirse küçültülmemiş en çok 6 pencere; hiçbiri yoksa sorar', async () => {
    const acik = Array.from({ length: 8 }, (_, i) => P(String(i), i === 7 ? 'notepad' : 'u' + i, 'b', 0, i === 0));
    const k = kur(acik);
    expect(await k.diz({})).toMatchObject({ ok: false, soru: true });
    k.hafiza.sonAcilanlar = ['Not Defteri', 'u3'];
    expect((await k.diz({})).dizilen).toEqual(['Not Defteri', 'u3']);
    expect(k.yerlestir.mock.lastCall![0].map((p) => p.id)).toEqual(['7', '3']);
    await k.diz({ pencere: 'hepsi' });
    expect(k.yerlestir.mock.lastCall![0].map((p) => p.id)).toEqual(['1', '2', '3', '4', '5', '6']);
  });
  it('gerçek yer ölçülür: sığmayan pencereye "dizdim" demez', async () => {
    const k = kur([P('1', 'chrome'), P('2', 'Slack')], { enKucuk: { 2: 1200 } });
    expect(await k.diz({ pencere: 'Chrome, Slack' })).toMatchObject({ ok: false, dizilen: ['Chrome'], olmayan: [{ ad: 'Slack', neden: 'en küçük boyutu yerine sığmıyor' }] });
  });
  it('geri al eski yerlere döndürür, ikinci kez yapacak bir şey olmadığını söyler', async () => {
    const k = kur([P('1', 'chrome'), P('2', 'notepad')]);
    await k.diz({ pencere: 'Chrome, notepad' });
    expect(await k.diz({ islem: 'geri_al' })).toEqual({ ok: true, mesaj: '2 pencere eski yerine döndü.' });
    expect(k.geriAl).toHaveBeenCalledWith([{ id: '1', eski: { yer: '1' } }, { id: '2', eski: { yer: '2' } }]);
    expect((await k.diz({ islem: 'geri_al' })).ok).toBe(false);
  });
  it('katalogda 6 sınırı vardır; terminal onaysız açılmaz, geri alma çağrılar arasında yaşar', async () => {
    const istekler: Record<string, unknown>[] = [];
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async (p) => {
      istekler.push(p);
      if (p.islem === 'oku') return { ok: true, pencereler: [P('1', 'chrome'), P('2', 'notepad')], ekranlar: [ALAN] };
      if (p.islem === 'yerlestir') return { ok: true, sonuc: (p.liste as ({ id: string } & Dikdortgen)[]).map(({ id, ...gercek }) => ({ id, ok: true, gercek, eski: { a: 1 } })) };
      return { ok: true, sonuc: [{ id: '1', ok: true }, { id: '2', ok: true }] };
    } });
    await expect(servis.calistir({ eylem: 'pencere_diz', hedef: 'Claude', adet: 7 })).rejects.toThrow(/En çok 6/);
    expect(await servis.calistir({ eylem: 'pencere_diz', hedef: 'terminal', adet: 2 })).toMatchObject({ ok: false, olmayan: [{ neden: 'ayrıca onay istiyor' }, { neden: 'ayrıca onay istiyor' }] });
    expect(istekler.map((p) => p.islem ?? p.eylem)).toEqual(['oku']);
    expect(await servis.calistir({ eylem: 'pencere_diz', pencere: 'Chrome, Not Defteri' })).toMatchObject({ ok: true });
    expect(await servis.calistir({ eylem: 'pencere_diz', islem: 'geri_al' })).toMatchObject({ ok: true, mesaj: '2 pencere eski yerine döndü.' });
  });
  it('başarısız dizme önceki geri almayı silmez, taşınamayan pencereyi kaydetmez ve geri almada başarısız kalanlar listede kalır (bulgu 7)', async () => {
    const k = kur([P('1', 'chrome'), P('2', 'notepad'), P('3', 'AdminApp')]);
    expect((await k.diz({ pencere: 'Chrome, notepad' })).ok).toBe(true);
    expect(k.hafiza.eski.map((e) => e.id)).toEqual(['1', '2']);

    // İkinci dizmede yönetici penceresi ok:false dönse de eski göndermiş olabilir: kaydedilmemeli ve önceki geri alma silinmemeli.
    k.yerlestir.mockResolvedValueOnce([{ id: '3', ok: false, eski: { yer: '3' } }]);
    expect((await k.diz({ pencere: 'AdminApp' })).ok).toBe(false);
    expect(k.hafiza.eski.map((e) => e.id)).toEqual(['1', '2']);

    // Kısmi taşınmada yalnız gerçekten taşınan pencere geri alma listesine girer.
    k.yerlestir.mockResolvedValueOnce([
      { id: '1', ok: true, eski: { yer: '1b' }, gercek: { x: 0, y: 0, w: 960, h: 1040 } },
      { id: '3', ok: false, eski: { yer: '3' } },
    ]);
    await k.diz({ pencere: 'Chrome, AdminApp' });
    expect(k.hafiza.eski).toEqual([{ id: '1', ad: 'Chrome', eski: { yer: '1b' } }]);

    // Geri almada başarısız kalanlar listede kalır ve sonraki denemede yalnız onlar denenir.
    k.hafiza.eski = [{ id: '1', ad: 'Chrome', eski: { yer: '1' } }, { id: '2', ad: 'notepad', eski: { yer: '2' } }];
    k.geriAl.mockResolvedValueOnce([{ id: '1', ok: true }, { id: '2', ok: false }]);
    const ilkGeri = await k.diz({ islem: 'geri_al' });
    expect(ilkGeri.ok).toBe(false);
    expect(k.hafiza.eski).toEqual([{ id: '2', ad: 'notepad', eski: { yer: '2' } }]);

    k.geriAl.mockResolvedValueOnce([{ id: '2', ok: true }]);
    expect(await k.diz({ islem: 'geri_al' })).toEqual({ ok: true, mesaj: '1 pencere eski yerine döndü.' });
    expect(k.geriAl).toHaveBeenLastCalledWith([{ id: '2', eski: { yer: '2' } }]);
    expect(k.hafiza.eski).toEqual([]);
  });
});
