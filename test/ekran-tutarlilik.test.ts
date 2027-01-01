import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Browser JavaScript module.
import { DURUM_ADLARI, bitenIsler, bitisBildirimi, isDurumu, kararListesi, kararliIsler, kritikPencere } from '../public/is-durumu.js';
// @ts-expect-error Browser JavaScript module.
import { ajanOzeti, ajanlariYaz } from '../public/ajanlar.js';
// @ts-expect-error Browser JavaScript module.
import { gorevAnalizi } from '../public/baloncuk.js';
// @ts-expect-error Browser JavaScript module.
import { isAramaDurumu } from '../public/arama.js';
// @ts-expect-error Browser JavaScript module.
import { oturumSayaclari } from '../public/oturumlar.js';
// @ts-expect-error Browser JavaScript module.
import { seritDurumCumlesi, seritDurumTonu } from '../public/serit-sade.js';
// @ts-expect-error Browser JavaScript module.
import { benYokkenKur } from '../public/ben-yokken.js';

const oku = (yol: string) => readFileSync(new URL('../public/' + yol, import.meta.url), 'utf8');
const app = oku('app.js');
// Üst düzey işlev: "function ad(" satırından ilk sütundaki "}" satırına kadar.
const islev = (ad: string) => {
  const bas = app.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(ad + ' app.js içinde yok');
  return app.slice(bas, app.indexOf('\n}', bas) + 2);
};

const an = Date.parse('2026-12-29T15:00:00+03:00');
const once = (dk: number) => new Date(an - dk * 60_000).toISOString();
const is = (id: string, durum: string, ek: object = {}) =>
  ({ id, ajan: 'claude', tur: 'baskan', durum, gorev: id, proje: '/p', model: '', basladi: once(90), sonHareket: once(1), ...ek });

// Aynı veri bütün ekranlara verilir: 2 çalışan, 3 karar (soru, dış oturum, Nova onayı), 1 boşta sohbet, 5 biten.
const durum = {
  isler: [
    is('calisan', 'calisiyor'),
    is('serit', 'calisiyor', { ajan: 'gpt', tur: 'serit' }),
    is('sorulu', 'bekliyor', { soru: { id: 's', sorular: [{ question: 'Hangisi?' }] } }),
    is('masa', 'bekliyor', { tur: 'oturum', sonHareket: once(40) }),
    is('sohbet', 'bekliyor'),
    is('bitti', 'tamam', { ajan: 'gpt', tur: 'serit', bitti: once(20) }),
    is('hatali', 'hata', { ajan: 'neon', tur: 'serit', bitti: once(30) }),
    is('limitli', 'kota', { ajan: 'gpt', tur: 'serit', bitti: once(40), cikis: 9 }),
    is('durdu', 'durduruldu', { ajan: 'gpt', tur: 'serit', bitti: once(50) }),
    is('eski', 'tamam', { ajan: 'gpt', tur: 'serit', bitti: once(60 * 20) }),
  ],
  bekleyenler: [
    { id: 'soru:sorulu', isId: 'sorulu', tur: 'soru', ajan: 'claude', baslik: 'Hangisi?', ilkT: once(3) },
    { id: 'harici:masa', isId: 'masa', tur: 'harici', ajan: 'claude', baslik: 'İzin', ilkT: once(3) },
  ],
  aliceOnaylari: [
    { onayId: 'o1', durum: 'bekliyor', islem: 'yayın', hedef: { proje: '/p' }, t: once(2) },
    { onayId: 'o0', durum: 'onaylandi', islem: 'eski', hedef: {}, t: once(9) },
  ],
  limitler: {},
};
const kararlar = kararListesi(durum);
const kararlilar = kararliIsler(kararlar);
const gunBasi = new Date(an).setHours(0, 0, 0, 0);

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Aynı veri her ekranda aynı', () => {
  it('ortak kaynak: 3 karar, dış oturum "Karar bekliyor", cevap verip duran sohbet "Boşta"', () => {
    expect(kararlar.map((k: { id: string }) => k.id)).toEqual(['soru:sorulu', 'harici:masa', 'alice:o1']);
    expect(durum.isler.map((i) => isDurumu(i, kararlilar, an))).toEqual(
      ['calisiyor', 'calisiyor', 'bekliyor', 'bekliyor', 'bosta', 'tamam', 'hata', 'kota', 'durduruldu', 'tamam']);
  });

  it('listede olmayan soru da karar sayılır, bir kez', () => {
    const eksik = { isler: durum.isler, bekleyenler: [durum.bekleyenler[1]] };
    expect(kararListesi(eksik).map((k: { isId: string }) => k.isId)).toEqual(['masa', 'sorulu']);
  });

  it('bulgu 5: sol paneldeki karar sayısı ortak listeyle aynıdır (dış oturum ve Nova onayı dahil)', () => {
    vi.spyOn(Date, 'now').mockReturnValue(an);
    const ozet = ajanOzeti(durum);
    expect(ozet.toplam).toBe(2);
    expect(ozet.ajanlar.map((a: { soru: number }) => a.soru)).toEqual([2, 0, 0]);
    expect(ozet.karar).toBe(kararlar.length);
    expect(ajanlariYaz).toBeTypeOf('function');
  });

  it('bulgu 6: Ctrl+K boşta sohbeti "Karar bekliyor" göstermez, limiti kod adıyla yazmaz', () => {
    const satir = (id: string) => isAramaDurumu(durum.isler.find((i) => i.id === id), kararlilar, an);
    expect(satir('sohbet')).toEqual({ grup: 'Oturumlar', etiket: 'Boşta', kod: '' });
    expect(satir('sorulu')).toEqual({ grup: 'Çalışan işler', etiket: 'Karar bekliyor', kod: 'bekliyor' });
    expect(satir('limitli')).toEqual({ grup: 'Biten işler', etiket: 'Limit doldu', kod: '' });
    expect(satir('durdu')).toEqual({ grup: 'Biten işler', etiket: 'Durduruldu', kod: '' });
    expect(satir('hatali')).toEqual({ grup: 'Biten işler', etiket: 'Hata', kod: 'hata' });
  });

  it('bulgu 12: Görev analizinde boşta sohbet karar sayılmaz', () => {
    const analiz = gorevAnalizi(durum.isler, kararlar, an);
    expect(analiz.map((v: { etiket: string; deger: number }) => [v.etiket, v.deger])).toEqual(
      [['Çalışıyor', 2], ['Karar bekliyor', 3], ['Biten · 24 sa', 2], ['Sorun · 24 sa', 1]]);
  });

  it('bulgu 11: bugün biten listesi sonucu ayrı ayrı söyler', () => {
    const biten = bitenIsler(durum.isler, kararlilar, gunBasi, an);
    expect(biten.map((b: { is: { id: string }; sonuc: string }) => [b.is.id, b.sonuc])).toEqual(
      [['sohbet', 'diger'], ['bitti', 'tamam'], ['hatali', 'sorunlu'], ['limitli', 'limit'], ['durdu', 'durduruldu']]);
  });

  it('bulgu 4: durdurulan iş nötrdür; hata, yarıda kaldı ya da açık sayılmaz', () => {
    const durdu = durum.isler.find((i) => i.id === 'durdu');
    expect(seritDurumCumlesi(durdu, undefined, an)).toBe('Durduruldu');
    expect(seritDurumTonu(durdu)).toBe('notr');
    expect(oturumSayaclari([{ durum: 'durduruldu' }])).toEqual({ acik: 0, calisan: 0, kapali: 1 });
  });

  it('durum adları yalnız ortak kaynaktadır', () => {
    for (const dosya of ['app.js', 'arama.js', 'sema.js', 'baloncuk.js', 'oturumlar.js']) {
      const kod = oku(dosya);
      expect(kod, dosya).toContain("from './is-durumu.js'");
      expect(kod, dosya).not.toMatch(/\bbosta: 'Boşta'/);
      expect(kod, dosya).not.toContain('Kontrol gerekli');
    }
    expect(DURUM_ADLARI.kota).toBe('Limit doldu');
  });
});

describe('Bildirim ve limit', () => {
  it('bulgu 3: iş bitince bildirim gider, aynı bitiş ikinci kez gitmez', () => {
    const giden: unknown[][] = [];
    const bitisiBildir = runInNewContext(`${islev('bitisiBildir')}\nbitisiBildir`, {
      bitisBildirimi, isGorunenDurum: (i: { id: string }) => isDurumu(i, kararlilar, an), isBitisi: () => 7,
      isAjanlari: { claude: 'Claude', gpt: 'GPT' }, klasor: (y: string) => y,
      bildirimGonder: (...a: unknown[]) => giden.push(a), document: { hasFocus: () => false },
    });
    const biten = durum.isler.find((i) => i.id === 'bitti');
    bitisiBildir({ ...biten, durum: 'calisiyor' }, biten);
    bitisiBildir(biten, biten);
    bitisiBildir(undefined, biten);
    expect(giden).toEqual([['bitti', 'GPT · Tamamlandı', 'bitti — /p', { tag: 'bitti:bitti:7' }]]);
    // İki koşul da canlı veri akışında çağrılır; eski şart (bekleyenler === undefined) hiç oluşmuyordu.
    expect(islev('durumYamala')).toContain('bitisiBildir(satir?.veri, is)');
    expect(islev('durumYamala')).not.toContain('yeni.bekleyenler === undefined');
  });

  it('bulgu 3: sohbette yanıt hazır olunca haber verilir; durdurulan tur, dış oturum ve şerit hatası yinelenmez', () => {
    const calisan = is('x', 'calisiyor');
    const tur = (turSonucu?: string) => ({ ...calisan, durum: 'bekliyor', etkinlik: [{ tur: 'sonuc', ...(turSonucu ? { turSonucu } : {}) }] });
    expect(bitisBildirimi(calisan, tur('tamam'), 'bosta')).toBe('Yanıt hazır');
    expect(bitisBildirimi(calisan, tur('hata'), 'bosta')).toBe('Hata');
    expect(bitisBildirimi(calisan, tur(), 'bosta')).toBe('');
    expect(bitisBildirimi(calisan, tur('tamam'), 'bekliyor')).toBe('');
    expect(bitisBildirimi(calisan, { ...calisan, tur: 'oturum', durum: 'bosta' }, 'bosta')).toBe('');
    for (const d of ['hata', 'durduruldu', 'kota']) expect(bitisBildirimi(calisan, { ...calisan, tur: 'serit', durum: d }, d)).toBe('');
    // Bulgu 18(a): 1. tur tamam bittikten sonra 2. tur durdurulunca (sonuc olayı olmadan) eski turun sonucu bildirilmez.
    const durdurulanIkinciTur = {
      ...calisan,
      ajan: 'gpt',
      durum: 'bekliyor',
      etkinlik: [
        { tur: 'operator', metin: 'ilk görev' },
        { tur: 'sonuc', turSonucu: 'tamam', metin: 'bitti' },
        { tur: 'operator', metin: 'ikinci görev' },
        { tur: 'metin', metin: 'Durduruldu.' },
      ],
    };
    expect(bitisBildirimi(calisan, durdurulanIkinciTur, 'bosta')).toBe('');
  });

  it('bulgu 8: haftalık limit doluyken haftalık açılış gösterilir', () => {
    const bes = { kullanilan: 12, sifir: '2026-12-29T14:00:00Z' };
    const hafta = { kullanilan: 100, sifir: '2027-01-02T09:00:00Z' };
    expect(kritikPencere({ mod: 'DUR', bes, hafta }).dolu.sifir).toBe(hafta.sifir);
    expect(kritikPencere({ mod: 'DUR', bes: { ...bes, kullanilan: 100 }, hafta }).dolu.sifir).toBe(hafta.sifir);
    expect(kritikPencere({ mod: 'NORMAL', bes, hafta: { ...hafta, kullanilan: 40 } }).dolu).toBeUndefined();
    expect(islev('limitleriGuncelle')).toContain('kritikPencere(limit).dolu');
  });

  it('bulgu 15: SIKI modda "rahat" yazmaz', () => {
    const limitDurumu = runInNewContext(`${islev('limitDurumu')}\nlimitDurumu`, {
      durum: { limitler: { gpt: { mod: 'SIKI', bes: { kullanilan: 70 }, hafta: { kullanilan: 30 } }, claude: { mod: 'NORMAL', bes: { kullanilan: 20 } } } },
      kritikPencere, sifirMetni: () => '', yuzdeSinirla: (n: number) => n,
    });
    expect(limitDurumu('gpt').seviye).toBe('dikkat');
    expect(limitDurumu('claude').seviye).toBe('rahat');
  });
});

describe('Tıklama ve özet', () => {
  it('bulgu 14: yalnız karta götüren düğme "Onayla" demez', () => {
    expect(islev('kararSatiri')).not.toContain("'Onayla'");
    expect(islev('kararSatiri')).toContain("panoDugme('İncele'");
  });

  it('bulgu 7: düğme basılıyken canlı çizim bekler, bırakınca yapılır', () => {
    vi.useFakeTimers();
    try {
      const pencere = new EventTarget();
      const pano = new EventTarget();
      let cizim = 0;
      const bas = app.indexOf('let panoBasili');
      expect(bas).toBeGreaterThan(0);
      const kod = app.slice(bas, app.indexOf('\n}\n', app.indexOf('function orkestraAktifPanoGuncelle(', bas)) + 2);
      const ciz = runInNewContext(`${kod}\norkestraAktifPanoGuncelle`, {
        orkestraSekmePanel: Object.assign(pano, { hidden: false }), aktifOrkestraSekme: 'ajanlar', window: pencere,
        orkestraSekmeIceriginiYaz: () => { cizim++; }, setTimeout, clearTimeout,
      });
      ciz();
      expect(cizim).toBe(1);
      pano.dispatchEvent(new Event('pointerdown'));
      ciz(); ciz();
      expect(cizim).toBe(1);
      pencere.dispatchEvent(new Event('pointerup'));
      expect(cizim).toBe(1);
      vi.runAllTimers();
      expect(cizim).toBe(2);
      ciz();
      expect(cizim).toBe(3);

      // Bulgu 12: sağ tık (button: 2) canlı güncellemeleri dondurmaz; contextmenu ve zaman aşımı takılı tutuşu açar.
      pano.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 2 }));
      ciz();
      expect(cizim).toBe(4);
      pano.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0 }));
      ciz();
      expect(cizim).toBe(4);
      pencere.dispatchEvent(new Event('contextmenu'));
      expect(cizim).toBe(5);
      pano.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0 }));
      ciz();
      expect(cizim).toBe(5);
      vi.advanceTimersByTime(5000);
      expect(cizim).toBe(6);
    } finally { vi.useRealTimers(); }
  });

  it('bulgu 9: kısa gizlenme okunmamış "Ben yokken" özetini silmez; Kapat siler', async () => {
    const belge = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null });
    const alan = { hidden: true };
    const ac = Object.assign(new EventTarget(), { textContent: '' });
    const kapat = new EventTarget();
    vi.stubGlobal('document', belge);
    let simdi = an;
    vi.spyOn(Date, 'now').mockImplementation(() => simdi);
    const veri = { isler: [{ id: 'b', durum: 'tamam', bitti: new Date(an + 5 * 60_000).toISOString() }] as object[], kararlar: [] };
    const panel = benYokkenKur({ alan, ac, kapat, oku: async () => veri, git: vi.fn() });
    const gizle = (dk: number) => {
      belge.hidden = true; belge.dispatchEvent(new Event('visibilitychange'));
      simdi += dk * 60_000;
      belge.hidden = false; belge.dispatchEvent(new Event('visibilitychange'));
    };
    gizle(12);
    panel.durumAl(veri);
    expect(alan.hidden).toBe(false);
    gizle(1);
    panel.durumAl(veri);
    expect(alan.hidden).toBe(false);
    expect(ac.textContent).toContain('1 biten iş');
    // Yeni uzun yokluk kendi özetini getirir.
    veri.isler.push({ id: 'c', durum: 'hata', bitti: new Date(simdi + 5 * 60_000).toISOString() });
    gizle(15);
    panel.durumAl(veri);
    expect(ac.textContent).toBe('Ben yokken · 0 biten iş · 0 karar · 1 hata');
    kapat.dispatchEvent(new Event('click'));
    gizle(1);
    panel.durumAl(veri);
    expect(alan.hidden).toBe(true);
  });
});

describe('Analiz 7 gün (bulgu 1)', () => {
  it('panel penceresinden düşen işler de haftaya, güne ve başarısızlara sayılır', () => {
    const sayilar = runInNewContext(`${islev('haftaKayitlari')}\nhaftaKayitlari`, {
      bitenIsler, kararliIsler, ajanRenkAnahtari: (a: string) => a === 'gemini' ? 'neon' : a,
      gunBasi: (t: number) => new Date(t).setHours(0, 0, 0, 0), sureAni: an,
    });
    const hafta = {
      gunler: [
        { gun: '2026-12-25', ajan: 'gpt', sonuc: 'tamam', adet: 9 },
        { gun: '2026-12-24', ajan: 'gemini', sonuc: 'sorunlu', adet: 2 },
        { gun: '2026-12-21', ajan: 'gpt', sonuc: 'tamam', adet: 50 },
      ], basarisizlar: [],
    };
    const kayitlar = sayilar({ ...durum, hafta }, kararlar, new Date('2026-12-23T00:00').getTime()) as { gun: number; ajan: string; sonuc: string; adet: number }[];
    const say = (uygun: (k: { gun: number; ajan: string; sonuc: string }) => boolean) =>
      kayitlar.reduce((t, k) => uygun(k) ? t + k.adet : t, 0);
    expect(say(() => true)).toBe(6 + 11);
    expect(say((k) => k.gun === new Date('2026-12-25T00:00').getTime())).toBe(9);
    expect(say((k) => k.sonuc === 'sorunlu')).toBe(3);
    expect(say((k) => k.ajan === 'neon')).toBe(3);
  });

  it('bulgu 19(b): Analiz başarısızlar listesi haftaBasi ile süzülür, sayaçla uyuşur', () => {
    const satirlar: string[] = [];
    const bosDugum = () => ({
      hidden: false, disabled: false, dataset: {} as Record<string, string>, textContent: '', innerHTML: '', clientWidth: 800,
      append() {}, replaceChildren() {}, querySelector: () => null,
    });
    const haftaBasi = new Date(new Date(an).setHours(0, 0, 0, 0)).setDate(new Date(an).getDate() - 6);
    const eskiBitis = new Date(haftaBasi - 2 * 3_600_000).toISOString();
    const yeniBitis = new Date(haftaBasi + 2 * 3_600_000).toISOString();
    const calistir = runInNewContext(`${islev('haftaKayitlari')}\n${islev('orkestraAnaliziYaz')}\norkestraAnaliziYaz`, {
      $: (id: string) => id === 'orkestra-pano-analiz' ? bosDugum() : null,
      durum: {
        isler: [],
        hafta: {
          gunler: [],
          basarisizlar: [
            { id: 'eski-hata', gorev: 'Eski hata', ajan: 'gpt', durum: 'hata', basladi: eskiBitis, bitti: eskiBitis },
            { id: 'icerde-hata', gorev: 'İçerde hata', ajan: 'gpt', durum: 'hata', basladi: yeniBitis, bitti: yeniBitis },
          ],
        },
      },
      bitenIsler, kararliIsler, isBitisi: (i: { bitti?: string; sonHareket?: string; basladi?: string }) => Date.parse(i.bitti || i.sonHareket || i.basladi || ''),
      ajanRenkAnahtari: (a: string) => a, gunBasi: (t: number) => new Date(t).setHours(0, 0, 0, 0), sureAni: an,
      birlesikBekleyenler: () => [], isGorunenDurum: () => 'hata',
      panoDugme: () => bosDugum(), panoUst: () => bosDugum(), panoBos: () => bosDugum(), panoBolum: () => bosDugum(),
      panoNokta: () => bosDugum(), panoYaz() {}, dugum: () => bosDugum(),
      document: { createDocumentFragment: () => bosDugum(), createTextNode: () => ({}) },
      ajanlar: { claude: 'Claude', gpt: 'GPT', neon: 'Gemini' }, panoGunAdi: { format: () => 'Pzt' },
      yediGunGrafigi: () => '', hataAcikla: () => ({ ne: 'hata', yap: '' }), bitis: (i: { bitti?: string }) => i.bitti, onceMetni: () => '1 sa',
      isSatiri: (i: { id: string }) => { satirlar.push(i.id); return bosDugum(); },
    });
    calistir();
    expect(satirlar).toEqual(['icerde-hata']);
  });

  it('bulgu 20(c): sekmeyiAc yedek dalında ReferenceError atmaz ve sohbetAra kapatır', () => {
    const kapat = vi.fn();
    const ogeler: Record<string, any> = {
      'sekme-sohbet': { setAttribute() {}, tabIndex: 0, title: '' },
      'sekme-cekirdek': { setAttribute() {}, tabIndex: 0 },
      sohbet: { hidden: false },
      'cekirdek-panel': { hidden: false },
    };
    const ac = runInNewContext(`${islev('sekmeyiAc')}\nsekmeyiAc`, {
      orkestraSekmePanel: null, sohbetSecimi: { isId: '1' }, $: (id: string) => ogeler[id],
      window: { dispatchEvent() {} }, Event, sohbetAra: { kapat },
      alice: { hedefDegisti() {} }, sohbet: { gorunur() {} }, kutu: { ayarlariYaz() {} },
      isAyarlari: () => ({}), taslakHedefiniGecir() {},
    });
    expect(() => ac(false)).not.toThrow();
    expect(kapat).toHaveBeenCalledWith({ odakla: false });
    kapat.mockClear();
    expect(() => ac(true)).not.toThrow();
    expect(kapat).not.toHaveBeenCalled();
  });
});
