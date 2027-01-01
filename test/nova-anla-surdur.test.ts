import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI, AliceOnayMerkezi } from '../src/server/alice.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { AliceKasasi } from '../src/server/alice-kasa.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import {
  BilgisayarKatalogHatasi,
  BilgisayarKatalogServisi,
  bilgisayarAracTanimiOlustur,
  gorevAyniMi,
  tekTiklamaGoreviCoz,
} from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUi, BilgisayarUiHatasi, ekranIci, type UiBetikCalistir } from '../src/server/bilgisayar-ui.ts';
import type { EkranGorevi, EkranGoreviServisi } from '../src/server/ekran-gorevi.ts';
import type { AcikUygulama, MedyaDenetimi, MedyaOturumu } from '../src/server/medya-oturumu.ts';
import { createGuard } from '../src/server/security.ts';
import { spotifyHedefiCoz, spotifySarkiCal, type SpotifyCalistir } from '../src/server/spotify-cal.ts';
import { YerelKomutlar } from '../src/server/yerel-komut.ts';
// @ts-expect-error Tarayıcı modülü.
import { yerelKomutCoz } from '../public/yerel-komut.js';
// @ts-expect-error Tarayıcı modülü.
import { ekranGoreviKur } from '../public/ekran-gorevi.js';

const temizlenecek: string[] = [];
function gecici(): string {
  const k = mkdtempSync(path.join(tmpdir(), 'nova-anla-'));
  temizlenecek.push(k);
  return k;
}

afterEach(() => {
  vi.useRealTimers();
  while (temizlenecek.length) rmSync(temizlenecek.pop()!, { recursive: true, force: true });
});

const spotifyOturumu = (durum: string, parca?: string): MedyaOturumu => ({
  kimlik: 'Spotify.exe',
  durum,
  siteler: [],
  ...(parca ? { parca } : {}),
});
const acikSpotify: AcikUygulama = { ad: 'spotify', yasSn: 15 };

function sahteEkranServisi(secenek: { hata?: BilgisayarUiHatasi } = {}) {
  let aktif: EkranGorevi | undefined;
  const basla = vi.fn(async (gorev: string): Promise<EkranGorevi> => {
    if (secenek.hata) throw secenek.hata;
    if (aktif && (aktif.durum === 'calisiyor' || aktif.durum === 'onay_bekliyor')) {
      throw new BilgisayarUiHatasi(409, 'Zaten ekranda bir iş yapıyorum. Önce onu durdur.', 'gorev_suruyor');
    }
    aktif = { gorevId: 'ekr-01', gorev, durum: 'calisiyor', adim: 1, mesaj: 'Ekrana bakıyorum' };
    return { ...aktif };
  });
  const durum = vi.fn(() => (aktif ? { ...aktif } : undefined));
  const dur = vi.fn(async () => {
    if (aktif) aktif = { ...aktif, durum: 'durdu', mesaj: 'Durdurdum.' };
    return aktif ? { ...aktif } : undefined;
  });
  return {
    servis: { basla, durum, dur } as unknown as EkranGoreviServisi,
    basla,
    durum,
    dur,
    durumuAyarla: (d: EkranGorevi | undefined) => { aktif = d; },
  };
}

function sahteMedya(durumOku: () => { oturumlar: MedyaOturumu[]; acik?: AcikUygulama[] }) {
  let ms = 0;
  const medya: MedyaDenetimi = {
    oku: async () => {
      const d = durumOku();
      return { oturumlar: d.oturumlar, acik: d.acik ?? [acikSpotify] };
    },
    uygula: vi.fn(async () => true),
    oynatKomutu: vi.fn(async () => {}),
  };
  return {
    medya,
    simdi: () => ms,
    bekle: async (n: number) => { ms += n; },
  };
}

describe('Spotify koleksiyon, liste, sanatçı ve sorgu temizliği', () => {
  it('1. söz "Şu şarkıyı aç" çalar ve doğrulanır; 2. söz "Spotify\'da beğenilenler listeme git" önceki şarkıyı yapıştırmadan spotify:collection:tracks açar', async () => {
    let calanParca: string | undefined;
    let caliyor = false;
    const spotifyCagrilar: Array<Record<string, unknown>> = [];

    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      psCalistir: async (p) => {
        if (p.eylem === 'medya' && p.islem === 'listele') {
          return {
            ok: true,
            acik: [acikSpotify],
            oturumlar: calanParca ? [spotifyOturumu(caliyor ? 'Playing' : 'Paused', calanParca)] : [],
          };
        }
        return { ok: true };
      },
      spotifyCalistir: async (istek) => {
        spotifyCagrilar.push(istek as unknown as Record<string, unknown>);
        if (istek.mod === 'git') {
          return { ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'uri', hedef: 'Beğenilen Şarkılar' };
        }
        calanParca = 'Sanatçı - Mavi Deniz';
        caliyor = true;
        return { ok: true, aramaAcildi: true, yontem: 'invoke', hedef: 'Mavi Deniz çal' };
      },
    });

    // Söz 1: "Şu şarkıyı aç"
    const s1 = await servis.calistir({ eylem: 'medya', islem: 'oynat', sorgu: 'Mavi Deniz' });
    expect(s1).toMatchObject({ ok: true, caliyor: true, dogrulandi: true, parca: 'Sanatçı - Mavi Deniz' });

    // Söz 2: Model önceki şarkının adını yapıştırıp oynat dese bile sunucu ayıklar ve spotify:collection:tracks'e gider
    const s2 = await servis.calistir(
      { eylem: 'medya', islem: 'oynat', sorgu: 'Mavi Deniz Mavi beğenilenler' },
      { konusma: "Spotify'da beğenilenler listeme git" },
    );
    expect(s2).toMatchObject({
      ok: true,
      dogrulandi: true,
      uri: 'spotify:collection:tracks',
      hedef: 'Beğenilen Şarkılar',
    });
    expect(String(s2.mesaj)).toContain('Beğenilen Şarkılar');
    expect(spotifyCagrilar[1]).toMatchObject({ uri: 'spotify:collection:tracks', mod: 'git', tur: 'koleksiyon' });

    // Aynı kirlilik konusma olmadan gelse bile önceki çalan parçadan ayıklanır
    const s2b = await servis.calistir({ eylem: 'medya', islem: 'git', sorgu: 'Mavi Deniz Mavi beğenilenler' });
    expect(s2b).toMatchObject({ ok: true, dogrulandi: true, uri: 'spotify:collection:tracks' });
  });

  it('"beğenilenleri çal" spotify:collection:tracks açıp çaldırır ve GSMTC ile doğrular (parça adı "beğenilenler" olmasa da)', async () => {
    let caliyor = false;
    const k = sahteMedya(() => ({
      oturumlar: caliyor ? [spotifyOturumu('Playing', 'Sezen Aksu - Gülümse')] : [spotifyOturumu('Paused', 'Eski - Parça')],
    }));
    const spotifyCalistir = vi.fn<SpotifyCalistir>(async (istek) => {
      expect(istek.uri).toBe('spotify:collection:tracks');
      expect(istek.mod).toBe('cal');
      expect(istek.tur).toBe('koleksiyon');
      caliyor = true;
      return { ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'invoke', hedef: 'Beğenilen Şarkılar çal' };
    });

    const sonuc = await spotifySarkiCal('beğenilenleri çal', {
      platform: 'win32',
      medya: k.medya,
      spotifyCalistir,
      konusma: 'beğenilenleri çal',
      simdi: k.simdi,
      bekle: k.bekle,
    });

    expect(sonuc).toMatchObject({
      ok: true,
      caliyor: true,
      dogrulandi: true,
      uri: 'spotify:collection:tracks',
      hedef: 'Beğenilen Şarkılar',
      parca: 'Sezen Aksu - Gülümse',
    });
  });

  it('yerel hızlı yol "Spotify\'da beğenilenler listeme git" ve "beğenilenleri çal" komutlarını doğru ayırır', () => {
    expect(yerelKomutCoz("Spotify'da beğenilenler listeme git")).toEqual({
      tur: 'medya', eylem: 'git', uygulama: 'spotify', sorgu: 'beğenilenler',
    });
    expect(yerelKomutCoz('beğenilen şarkılarımı aç')).toEqual({
      tur: 'medya', eylem: 'git', uygulama: 'spotify', sorgu: 'beğenilenler',
    });
    expect(yerelKomutCoz('beğenilenleri çal')).toEqual({
      tur: 'medya', eylem: 'oynat', uygulama: 'spotify', sorgu: 'beğenilenler',
    });
    expect(yerelKomutCoz("Spotify'da beğenilenler listemi çal")).toEqual({
      tur: 'medya', eylem: 'oynat', uygulama: 'spotify', sorgu: 'beğenilenler',
    });
  });

  it('Spotify görünümü doğrulanamazsa "açtım" demez, sebebi ve spotify:collection:tracks yedek kartını döner', async () => {
    const k = sahteMedya(() => ({ oturumlar: [] }));
    const sonuc = await spotifySarkiCal('beğenilenler', {
      platform: 'win32',
      mod: 'git',
      medya: k.medya,
      spotifyCalistir: async () => ({
        ok: false,
        aramaAcildi: true,
        gorunumDogrulandi: false,
        kod: 'gorunum_dogrulanamadi',
        hata: 'Spotify açıldı ama istenen bölümün yüklendiği doğrulanamadı.',
      }),
      simdi: k.simdi,
      bekle: k.bekle,
    });
    expect(sonuc.ok).toBe(false);
    expect(sonuc.dogrulandi).toBe(false);
    expect(sonuc.kart?.adres).toBe('https://open.spotify.com/collection/tracks');
    expect(sonuc.mesaj).toContain('doğrulanamadı');
  });

  it('çalma listesi, sanatçı ve önceki şarkı yapışması şarkı adıyla karışmaz', async () => {
    // Önceki şarkı adı yeni şarkıya yapışırsa temizlenir
    const yeniSarki = spotifyHedefiCoz('Tarkan Kuzu Kuzu Duman Senden Daha Güzel', {
      oncekiParca: 'Tarkan - Kuzu Kuzu',
      konusma: 'Duman Senden Daha Güzel aç',
    });
    expect(yeniSarki).toMatchObject({ tur: 'parca', mod: 'cal', sorgu: 'Duman Senden Daha Güzel' });

    // Aynı sanatçının başka şarkısında sanatçı adı korunur
    const ayniSanatci = spotifyHedefiCoz('Tarkan Kuzu Kuzu Tarkan Şımarık', {
      oncekiParca: 'Tarkan - Kuzu Kuzu',
      konusma: 'Tarkan Şımarık aç',
    });
    expect(ayniSanatci.sorgu).toContain('Tarkan');
    expect(ayniSanatci.sorgu).toContain('Şımarık');
    expect(ayniSanatci.sorgu).not.toContain('Kuzu');

    // Çalma listesi (liste) — çalınınca parça başlığı liste adıyla aynı olmasa da GSMTC ile doğrulanır
    let listeCaldi = false;
    const k = sahteMedya(() => ({
      oturumlar: listeCaldi ? [spotifyOturumu('Playing', 'Mor ve Ötesi - Cambaz')] : [],
    }));
    const listeSonuc = await spotifySarkiCal('Yol şarkıları çalma listemi çal', {
      platform: 'win32',
      medya: k.medya,
      konusma: 'Yol şarkıları çalma listemi çal',
      spotifyCalistir: async (istek) => {
        expect(istek.tur).toBe('liste');
        expect(istek.sorgu).toBe('Yol şarkıları');
        listeCaldi = true;
        return { ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'invoke' };
      },
      simdi: k.simdi,
      bekle: k.bekle,
    });
    expect(listeSonuc).toMatchObject({ ok: true, caliyor: true, dogrulandi: true, parca: 'Mor ve Ötesi - Cambaz' });

    // Sanatçı sayfasına git
    const sanatci = spotifyHedefiCoz('Sezen Aksu sanatçı sayfasına git');
    expect(sanatci).toMatchObject({ tur: 'sanatci', mod: 'git', sorgu: 'Sezen Aksu' });
  });

  it('3. söz: incele az öğe döndürünce vazgeçirmez; tikla UIA tutmazsa doğrudan yola, o da tutmazsa ekrana geçer; aynı iş ikinci kez gelince durum döner', async () => {
    const ekran = sahteEkranServisi();
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async (istek) => {
        if (istek.eylem === 'incele') {
          return {
            ok: true,
            pencere: { baslik: 'Spotify', surec: 'Spotify', pid: 42 },
            ogeler: [{ tip: 'Pane', ad: 'Spotify' }, { tip: 'Button', ad: 'Kapat' }],
            kesildi: false,
          };
        }
        return { ok: false, kod: 'hedef_bulunamadi', hata: 'Öğe bulunamadı.' };
      },
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      ui,
      psCalistir: async (p) => (p.eylem === 'medya' ? { ok: true, oturumlar: [], acik: [acikSpotify] } : { ok: true }),
      spotifyCalistir: async (istek) => ({
        ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'uri', hedef: istek.sorgu,
      }),
      ekranGorevi: () => ekran.servis,
    });

    // incele 2 öğe dönse bile "devam et" notu ekler
    const inc = await servis.calistir({ eylem: 'incele', pencere: 'Spotify' });
    expect(inc.ok).toBe(true);
    expect(String(inc.not)).toContain('sunucu kendisi ekrandan devam eder');

    // tikla("Spotify", "Beğenilen Şarkılar"): UIA bulamadı → doğrudan spotify:collection:tracks açıp doğruladı
    const tiklaSp = await servis.calistir({ eylem: 'tikla', pencere: 'Spotify', hedef: 'Beğenilen Şarkılar' });
    expect(tiklaSp).toMatchObject({ ok: true, dogrulandi: true, yol: 'dogrudan_adres', uri: 'spotify:collection:tracks' });
    expect(ekran.basla).not.toHaveBeenCalled();

    // ekranda_yap("sol menüdeki Yeni Çalma Listesi'ne tıkla"): UIA bulamadı → ekranda başlar; 1,5 sn sonra aynı söz gelince 409 değil durum döner
    const ilk = await servis.calistir({ eylem: 'ekranda_yap', gorev: "Spotify sol menüdeki Haftalık Keşif'e tıkla" });
    expect(ilk).toMatchObject({ ok: true, gorevId: 'ekr-01', durum: 'calisiyor' });

    const ikinci = await servis.calistir({ eylem: 'ekranda_yap', gorev: "Spotify sol menüdeki Haftalık Keşif'e tıkla" });
    expect(ikinci).toMatchObject({ ok: true, zatenSuruyor: true, gorevId: 'ekr-01', durum: 'calisiyor' });
    expect(ekran.basla).toHaveBeenCalledTimes(1);
  });
});

describe('10 farklı uygulama isteği: tek tek özel kural yığmadan genel yol zinciri', () => {
  it('1) Tarayıcı (Chrome): UIA bulamayınca sunucu kendisi ekranda_yap\'a geçer', async () => {
    const ekran = sahteEkranServisi();
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'hedef_bulunamadi', hata: 'Yer İşaretleri bulunamadı.' }),
    });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', ui, ekranGorevi: () => ekran.servis });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Chrome', hedef: 'Yer İşaretleri' });
    expect(sonuc).toMatchObject({ ok: true, gecis: 'ekranda_yap', gorevId: 'ekr-01', durum: 'calisiyor' });
    expect(ekran.basla).toHaveBeenCalledWith('Chrome penceresinde "Yer İşaretleri" öğesine tıkla');
  });

  it('2) Tarayıcı kapalı (Edge): önce uygulamayı açar, sonra adla tıklamayı yineler', async () => {
    let acildi = false;
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => (acildi
        ? { ok: true, pencere: 'Microsoft Edge', surec: 'msedge', hedef: 'Geçmiş', yontem: 'invoke' }
        : { ok: false, kod: 'pencere_bulunamadi', hata: 'Edge penceresi bulunamadı.' }),
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      ui,
      psCalistir: async (p) => {
        if (p.eylem === 'uygulama_ac') { acildi = true; return { ok: true, ad: 'Microsoft Edge', onde: true }; }
        return { ok: true };
      },
    });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Edge', hedef: 'Geçmiş' });
    expect(sonuc).toMatchObject({ ok: true, yol: 'uia_tekrar', hedef: 'Geçmiş' });
  });

  it('3) Dosya Gezgini: UIA bulamazsa standart klasöre (İndirilenler) doğrudan gider', async () => {
    const psCagrilar: Record<string, unknown>[] = [];
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'hedef_bulunamadi', hata: 'Bulunamadı.' }),
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      evKlasoru: 'C:\\Users\\Test',
      ui,
      psCalistir: async (p) => { psCagrilar.push(p); return { ok: true }; },
    });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Dosya Gezgini', hedef: 'İndirilenler' });
    expect(sonuc).toMatchObject({ ok: true, yol: 'dogrudan_adres' });
    expect(psCagrilar[0]).toMatchObject({ eylem: 'ac', hedef: path.join('C:\\Users\\Test', 'Downloads') });
  });

  it('4) Ayarlar (Windows Settings): UIA bulamazsa ms-settings:bluetooth sayfasını doğrudan açar', async () => {
    const psCagrilar: Record<string, unknown>[] = [];
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'pencere_bulunamadi', hata: 'Ayarlar açık değil.' }),
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      ui,
      psCalistir: async (p) => { psCagrilar.push(p); return { ok: true }; },
    });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Ayarlar', hedef: 'Bluetooth' });
    expect(sonuc).toMatchObject({ ok: true, yol: 'dogrudan_adres', uri: 'ms-settings:bluetooth' });
    expect(psCagrilar[0]).toEqual({ eylem: 'ayar_ac', uri: 'ms-settings:bluetooth' });
  });

  it('5) Sohbet uygulaması (Discord): UIA bulamazsa ekrana geçer; aynı tıklama tekrar gelince süren durumu döner', async () => {
    const ekran = sahteEkranServisi();
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'hedef_bulunamadi', hata: 'Kanal bulunamadı.' }),
    });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', ui, ekranGorevi: () => ekran.servis });
    const s1 = await servis.calistir({ eylem: 'tikla', pencere: 'Discord', hedef: 'Genel' });
    const s2 = await servis.calistir({ eylem: 'tikla', pencere: 'Discord', hedef: 'Genel' });
    expect(s1).toMatchObject({ ok: true, gecis: 'ekranda_yap', gorevId: 'ekr-01' });
    expect(s2).toMatchObject({ ok: true, zatenSuruyor: true, gorevId: 'ekr-01' });
    expect(ekran.basla).toHaveBeenCalledTimes(1);
  });

  it('6) Sohbet uygulaması kapalı (Telegram): açar, UIA bulamazsa ekrana geçer', async () => {
    const ekran = sahteEkranServisi();
    let acildi = false;
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => (acildi
        ? { ok: false, kod: 'hedef_bulunamadi', hata: 'Öğe yok.' }
        : { ok: false, kod: 'pencere_bulunamadi', hata: 'Telegram açık değil.' }),
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      ui,
      psCalistir: async (p) => { if (p.eylem === 'uygulama_ac') acildi = true; return { ok: true, ad: 'Telegram', onde: true }; },
      ekranGorevi: () => ekran.servis,
    });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Telegram', hedef: 'Kayıtlı Mesajlar' });
    expect(sonuc).toMatchObject({ ok: true, gecis: 'ekranda_yap' });
    expect(acildi).toBe(true);
    expect((sonuc.denenenler as Array<{ yol: string }>).map((d) => d.yol)).toEqual(['uia', 'uygulama_ac', 'uia_tekrar', 'ekranda_yap']);
  });

  it('7) Not Defteri: adla arkadan basma tek seferde tutar, ekrana hiç geçmez', async () => {
    const ekran = sahteEkranServisi();
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: true, pencere: 'Adsız - Not Defteri', surec: 'Notepad', hedef: 'Dosya', yontem: 'invoke' }),
    });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', ui, ekranGorevi: () => ekran.servis });
    const sonuc = await servis.calistir({ eylem: 'tikla', pencere: 'Not Defteri', hedef: 'Dosya' });
    expect(sonuc).toMatchObject({ ok: true, yol: 'uia', hedef: 'Dosya' });
    expect(ekran.basla).not.toHaveBeenCalled();
  });

  it('8) VS Code (tüm yollar bitince): ne denediğini ve neden yapamadığını dürüstçe söyler', async () => {
    const ekran = sahteEkranServisi({
      hata: new BilgisayarUiHatasi(409, 'Ekran kontrolü kapalı. Ayarlar → Ekran kontrolü\'nden aç.', 'skydive_kapali'),
    });
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'hedef_bulunamadi', hata: 'Eklentiler bulunamadı.' }),
    });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', ui, ekranGorevi: () => ekran.servis });
    await expect(servis.calistir({ eylem: 'tikla', pencere: 'VS Code', hedef: 'Eklentiler' }))
      .rejects.toMatchObject({
        name: 'BilgisayarKatalogHatasi',
        kod: 'skydive_kapali',
        message: expect.stringMatching(/Denenenler:.*uia.*ekranda_yap/),
      });
  });

  it('9) Hesap Makinesi (kapalı): açıp UIA ile tıklayarak tamamlar', async () => {
    let acik = false;
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => (acik
        ? { ok: true, pencere: 'Hesap Makinesi', surec: 'CalculatorApp', hedef: 'Geçmiş', yontem: 'invoke' }
        : { ok: false, kod: 'pencere_bulunamadi', hata: 'Kapalı' }),
    });
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      ui,
      psCalistir: async () => { acik = true; return { ok: true, ad: 'Hesap Makinesi', onde: true }; },
    });
    expect(await servis.calistir({ eylem: 'tikla', pencere: 'Hesap Makinesi', hedef: 'Geçmiş' }))
      .toMatchObject({ ok: true, yol: 'uia_tekrar' });
  });

  it('10) VLC: ekranda_yap tek tıklama cümlesinde önce adla arkadan basmayı dener, tutarsa ekrana geçmeden bitirir', async () => {
    const ekran = sahteEkranServisi();
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async (istek) => {
        if (istek.eylem === 'tikla' && istek.pencere === 'vlc' && istek.hedef === 'Oynatma Listesi') {
          return { ok: true, pencere: 'VLC media player', surec: 'vlc', hedef: 'Oynatma Listesi', yontem: 'invoke' };
        }
        return { ok: false, kod: 'hedef_bulunamadi', hata: 'Yok' };
      },
    });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', ui, ekranGorevi: () => ekran.servis });
    const sonuc = await servis.calistir({ eylem: 'ekranda_yap', gorev: "VLC'de Oynatma Listesi'ne tıkla" });
    expect(sonuc).toMatchObject({ ok: true, durum: 'bitti', yol: 'uia' });
    expect(ekran.basla).not.toHaveBeenCalled();
  });

  it('11) ac eylemi güvenli spotify:collection:tracks ve ms-settings: URI\'lerini doğrular, tehlikeli şemaları reddeder', async () => {
    const psCagrilar: Record<string, unknown>[] = [];
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      psCalistir: async (p) => {
        psCagrilar.push(p);
        if (p.eylem === 'medya') return { ok: true, oturumlar: [], acik: [acikSpotify] };
        return { ok: true };
      },
      spotifyCalistir: async (istek) => ({
        ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'uri', hedef: istek.sorgu,
      }),
    });

    const sp = await servis.calistir({ eylem: 'ac', hedef: 'spotify:collection:tracks' });
    expect(sp).toMatchObject({ ok: true, dogrulandi: true, uri: 'spotify:collection:tracks' });

    const ayar = await servis.calistir({ eylem: 'ac', hedef: 'ms-settings:bluetooth' });
    expect(ayar).toMatchObject({ ok: true, uri: 'ms-settings:bluetooth' });

    await expect(servis.calistir({ eylem: 'ac', hedef: 'spotify:hack;calc' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'hedef_izinsiz' });
    await expect(servis.calistir({ eylem: 'ac', hedef: 'file:///C:/Windows/cmd.exe' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'hedef_izinsiz' });
  });
});

describe('Onay kapıları, çift-çalıştırma koruması ve uzun iş sonuç bildirimi', () => {
  it('silme, ödeme/banka, mesaj gönderme, abonelik ve terminal onay kapıları eskalasyonla ASLA aşılmaz', async () => {
    const klasor = gecici();
    const kasa = new AliceKasasi(path.join(klasor, 'kasa'));
    kasa.kur();
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const ekran = sahteEkranServisi();
    const calistir = vi.fn<UiBetikCalistir>(async () => ({ ok: false, kod: 'pencere_bulunamadi', hata: 'Kapalı' }));
    const ui = new BilgisayarUi({ platform: 'win32', calistir });
    const katalog = new BilgisayarKatalogServisi({
      platform: 'win32',
      acilisBekleMs: 0,
      ui,
      psCalistir: async () => ({ ok: true }),
      ekranGorevi: () => ekran.servis,
    });

    const app = Fastify();
    const guard = createGuard(4551);
    const headers = { host: '127.0.0.1:4551', origin: 'http://127.0.0.1:4551', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => { throw new Error('yok'); },
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      aliceOnaylari: onayMerkezi,
      aliceGunluk: {
        hava: async (sehir) => ({ sehir, sicaklik: 1, durum: 'açık', kaynak: 'open-meteo.com' as const }),
        hatirlatmalar: new HatirlatmaDeposu(path.join(klasor, 'h.json')),
        hafiza: new HafizaDeposu(path.join(klasor, 'm.json'), undefined, () => Buffer.alloc(32, 1)),
        rehberNumara: () => undefined,
        kasa,
        yerel: new YerelKomutlar({ platform: 'win32', calistir: async () => {} }),
        bilgisayarKatalog: katalog,
      },
    });

    const gonder = (payload: object) => app.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers, payload });
    try {
      // Silme
      expect((await gonder({ eylem: 'tikla', pencere: 'Dosya Gezgini', hedef: 'Sil' })).statusCode).toBe(403);
      // Ödeme / banka
      expect((await gonder({ eylem: 'tikla', pencere: 'Garanti BBVA - Chrome', hedef: 'Devam' })).statusCode).toBe(403);
      // Mesaj gönderme
      expect((await gonder({ eylem: 'tikla', pencere: 'WhatsApp', hedef: 'Gönder' })).statusCode).toBe(403);
      // Abonelik
      expect((await gonder({ eylem: 'tikla', pencere: 'Spotify', hedef: 'Premium Abone Ol' })).statusCode).toBe(403);
      // Kapalı terminal → uygulama_ac terminal onayı ister, asla onaysız açılmaz veya ekrana geçmez
      const term = await gonder({ eylem: 'tikla', pencere: 'PowerShell', hedef: 'Yeni sekme' });
      expect(term.json()).toMatchObject({ onayGerekli: true, islem: 'terminal' });

      expect(ekran.basla).not.toHaveBeenCalled();
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('yapılmış olabilecek bir hatada (zaman aşımı) ya da belirsiz adayda işi iki kez yapmaz; ekran işi içinde özyineleme yapmaz', async () => {
    const ekran = sahteEkranServisi();
    const zamanAsimiUi = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => { throw new BilgisayarUiHatasi(504, 'UI otomasyonu zaman aşımına uğradı.', 'zaman_asimi'); },
    });
    const servis1 = new BilgisayarKatalogServisi({ platform: 'win32', ui: zamanAsimiUi, ekranGorevi: () => ekran.servis });
    await expect(servis1.calistir({ eylem: 'tikla', pencere: 'Chrome', hedef: 'Sekme' }))
      .rejects.toMatchObject({ kod: 'zaman_asimi' });
    expect(ekran.basla).not.toHaveBeenCalled();

    // Birden çok aday → eskalasyon yok, adayları döndürür
    const cokluUi = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({
        ok: false,
        kod: 'birden_cok_aday',
        hata: 'Birden çok öğe var.',
        pencere: 'Chrome',
        adaylar: [{ tip: 'Button', ad: 'Ara' }, { tip: 'Edit', ad: 'Ara' }],
      }),
    });
    const servis2 = new BilgisayarKatalogServisi({ platform: 'win32', ui: cokluUi, ekranGorevi: () => ekran.servis });
    expect(await servis2.calistir({ eylem: 'tikla', pencere: 'Chrome', hedef: 'Ara' }))
      .toMatchObject({ ok: false, kod: 'birden_cok_aday' });
    expect(ekran.basla).not.toHaveBeenCalled();

    // ekranGorevi içinden (ekranIci) çağrıldığında hedef_bulunamadi doğrudan fırlatılır (özyineleme olmaz)
    const yokUi = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'hedef_bulunamadi', hata: 'Yok' }),
    });
    const servis3 = new BilgisayarKatalogServisi({ platform: 'win32', ui: yokUi, ekranGorevi: () => ekran.servis });
    await expect(
      ekranIci.run(true, () => servis3.calistir({ eylem: 'tikla', pencere: 'Chrome', hedef: 'Gizli' })),
    ).rejects.toMatchObject({ kod: 'hedef_bulunamadi' });
    expect(ekran.basla).not.toHaveBeenCalled();
  });

  it('ekranGoreviKur aynı gorevId ile ikinci kez başlatıldığında onay bildirimini yinelemez ve bitiş sonucunu bildirir', async () => {
    const soyle = vi.fn();
    const cevaplar = [
      { gorevId: 'g1', durum: 'onay_bekliyor', mesaj: 'Tıklanacak', onay: { no: 1, amac: 'Chrome · tıkla', tekSefer: false } },
      { gorevId: 'g1', durum: 'bitti', mesaj: 'Yer İşaretleri açıldı.' },
    ];
    const g = ekranGoreviKur({ istek: async () => cevaplar.shift(), soyle, doc: undefined, aralikMs: 1 });
    g.basladi({ gorevId: 'g1', durum: 'calisiyor', mesaj: 'Başladı' });
    // Aynı işin tekrar dönen durumu yeni yoklama/bildirim başlatmaz
    g.basladi({ gorevId: 'g1', durum: 'calisiyor', mesaj: 'Sürüyor' });
    await vi.waitFor(() => expect(g.calisiyor()).toBe(false));
    expect(soyle.mock.calls.flat()).toEqual(['Ekrandaki adım için onayını bekliyorum.', 'Yer İşaretleri açıldı.']);
  });

  it('yardımcılar (gorevAyniMi, tekTiklamaGoreviCoz) ve 6.000 belirteç / 13 araç bütçesi yerindedir', () => {
    expect(gorevAyniMi('Spotify penceresinde "Beğenilen Şarkılar" öğesine tıkla', "sol menüdeki Beğenilen Şarkılar'a tıkla")).toBe(true);
    expect(gorevAyniMi('Chrome penceresinde "Yer İşaretleri" öğesine tıkla', 'Discord penceresinde "Genel" öğesine tıkla')).toBe(false);
    expect(tekTiklamaGoreviCoz("sol menüdeki Beğenilen Şarkılar'a tıkla", { uygulamaEslemeOku: () => ({}), acilan: { an: 0 } }))
      .toEqual({ pencere: 'Spotify', hedef: 'Beğenilen Şarkılar' });
    expect(tekTiklamaGoreviCoz('spotify aç, çal', { uygulamaEslemeOku: () => ({ spotify: 'spotify:' }), acilan: { an: 0 } }))
      .toBeUndefined();

    const karakter = ALICE_SISTEM_TALIMATI.length + JSON.stringify(ALICE_ARACLARI).length;
    expect(Math.round(karakter / 3.2)).toBeLessThan(6000);
    expect(ALICE_ARACLARI.length).toBe(13);
    expect(bilgisayarAracTanimiOlustur().description!.length).toBeLessThanOrEqual(1400);
  });
});
