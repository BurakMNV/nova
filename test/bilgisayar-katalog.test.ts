import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI, AliceOnayMerkezi, aliceSistemTalimatiOlustur } from '../src/server/alice.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { AliceKasasi } from '../src/server/alice-kasa.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import {
  AYAR_SAYFALARI,
  BILGISAYAR_KATALOG,
  BILGISAYAR_KATALOG_ADLARI,
  BILGISAYAR_KATALOG_HARITA,
  BilgisayarKatalogHatasi,
  BilgisayarKatalogServisi,
  CALISTIRILABILIR_UZANTILAR,
  IZINLI_KATALOG_KISAYOLLAR,
  MEDYA_ISLEMLERI,
  aracGunluguneYaz,
  ayarSayfasiCoz,
  bilgisayarAracTanimiOlustur,
  kisayolAdiCoz,
  urlDogrula,
  yerelDosyaAra,
  type PsBetikCalistir,
} from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUi } from '../src/server/bilgisayar-ui.ts';
import { createGuard } from '../src/server/security.ts';
import { YerelKomutlar } from '../src/server/yerel-komut.ts';
// @ts-expect-error Tarayıcı ES modülüdür.
import { yerelKomutCoz } from '../public/yerel-komut.js';
// @ts-expect-error Tarayıcı ES modülüdür.
import { kartAcilmaliMi } from '../public/baloncuk.js';

const geciciKlasorler: string[] = [];
function gecici(ust = tmpdir()): string {
  const k = mkdtempSync(path.join(ust, 'katalog-test-'));
  geciciKlasorler.push(k);
  return k;
}

afterEach(() => {
  vi.useRealTimers();
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

interface GunlukKomutSenaryo {
  komut: string;
  hedef: 'katalog' | 'ekibe' | 'ret';
  eylem?: string;
  parametreler?: Record<string, unknown>;
  risk?: 'yok' | 'onay';
}

/** 65 gündelik Türkçe komut (60 genel + 5 dosya bul/aç). */
export const GUNLUK_KOMUTLAR: readonly GunlukKomutSenaryo[] = [
  // Uygulama aç/kapat (8)
  { komut: "spotify'ı aç", hedef: 'katalog', eylem: 'uygulama_ac', parametreler: { ad: 'spotify' }, risk: 'yok' },
  { komut: 'not defterini aç', hedef: 'katalog', eylem: 'uygulama_ac', parametreler: { ad: 'not defteri' }, risk: 'yok' },
  { komut: 'hesap makinesini aç', hedef: 'katalog', eylem: 'uygulama_ac', parametreler: { ad: 'hesap makinesi' }, risk: 'yok' },
  { komut: 'ayarları aç', hedef: 'katalog', eylem: 'uygulama_ac', parametreler: { ad: 'ayarlar' }, risk: 'yok' },
  { komut: "chrome'u kapat", hedef: 'katalog', eylem: 'uygulama_kapat', parametreler: { ad: 'chrome' }, risk: 'yok' },
  { komut: "spotify'ı kapat", hedef: 'katalog', eylem: 'uygulama_kapat', parametreler: { ad: 'spotify' }, risk: 'yok' },
  { komut: 'not defterini kapat', hedef: 'katalog', eylem: 'uygulama_kapat', parametreler: { ad: 'not defteri' }, risk: 'yok' },
  { komut: "chrome'u zorla kapat", hedef: 'katalog', eylem: 'uygulama_kapat', parametreler: { ad: 'chrome', zorla: true }, risk: 'onay' },

  // Klasör / URL / yol aç (5)
  { komut: 'indirilenler klasörünü aç', hedef: 'katalog', eylem: 'ac', parametreler: { hedef: 'indirilenler' }, risk: 'yok' },
  { komut: 'masaüstünü aç', hedef: 'katalog', eylem: 'ac', parametreler: { hedef: 'masaustu' }, risk: 'yok' },
  { komut: 'belgeleri aç', hedef: 'katalog', eylem: 'ac', parametreler: { hedef: 'belgeler' }, risk: 'yok' },
  { komut: 'resimler klasörünü aç', hedef: 'katalog', eylem: 'ac', parametreler: { hedef: 'resimler' }, risk: 'yok' },
  { komut: 'https://github.com adresini aç', hedef: 'katalog', eylem: 'ac', parametreler: { hedef: 'https://github.com' }, risk: 'yok' },

  // Ayar sayfaları (6)
  { komut: 'ses ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'ses' }, risk: 'yok' },
  { komut: 'bluetooth ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'bluetooth' }, risk: 'yok' },
  { komut: 'ekran ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'ekran' }, risk: 'yok' },
  { komut: 'depolama ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'depolama' }, risk: 'yok' },
  { komut: 'windows güncelleme ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'guncelleme' }, risk: 'yok' },
  { komut: 'mikrofon gizlilik ayarlarını aç', hedef: 'katalog', eylem: 'ayar_ac', parametreler: { sayfa: 'mikrofon' }, risk: 'yok' },

  // Ayar değiştirme (7)
  { komut: 'karanlık moda geç', hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'karanlik_tema', deger: 'koyu' }, risk: 'yok' },
  { komut: 'aydınlık temaya geç', hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'karanlik_tema', deger: 'acik' }, risk: 'yok' },
  { komut: 'gece ışığını aç', hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'gece_isigi', deger: 'ac' }, risk: 'yok' },
  { komut: 'rahatsız etme modunu aç', hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'rahatsiz_etme', deger: 'ac' }, risk: 'yok' },
  { komut: "bluetooth'u kapat", hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'bluetooth', deger: 'kapat' }, risk: 'yok' },
  { komut: "wifi'ı aç", hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'wifi', deger: 'ac' }, risk: 'yok' },
  { komut: 'uçak modunu aç', hedef: 'katalog', eylem: 'ayar_degistir', parametreler: { ayar: 'ucak_modu', deger: 'ac' }, risk: 'yok' },

  // Ses, parlaklık, medya (7)
  { komut: 'sesi azıcık kıs', hedef: 'katalog', eylem: 'ses', parametreler: { yon: 'asagi', adim: 5 }, risk: 'yok' },
  { komut: 'sesi yüzde 40 yap', hedef: 'katalog', eylem: 'ses', parametreler: { seviye: 40 }, risk: 'yok' },
  { komut: 'sesi tamamen kapat', hedef: 'katalog', eylem: 'ses', parametreler: { sessiz: true }, risk: 'yok' },
  { komut: 'parlaklığı yüzde 70 yap', hedef: 'katalog', eylem: 'parlaklik', parametreler: { seviye: 70 }, risk: 'yok' },
  { komut: 'müziği durdur', hedef: 'katalog', eylem: 'medya', parametreler: { islem: 'duraklat' }, risk: 'yok' },
  { komut: 'sonraki şarkıya geç', hedef: 'katalog', eylem: 'medya', parametreler: { islem: 'sonraki' }, risk: 'yok' },
  { komut: 'önceki parçaya dön', hedef: 'katalog', eylem: 'medya', parametreler: { islem: 'onceki' }, risk: 'yok' },

  // Pencere yönetimi (5)
  { komut: 'pencereyi sağa yasla', hedef: 'katalog', eylem: 'pencere', parametreler: { islem: 'yan_yana_sag' }, risk: 'yok' },
  { komut: 'pencereyi sola yasla', hedef: 'katalog', eylem: 'pencere', parametreler: { islem: 'yan_yana_sol' }, risk: 'yok' },
  { komut: 'tüm pencereleri küçült', hedef: 'katalog', eylem: 'pencere', parametreler: { islem: 'tumunu_kucult' }, risk: 'yok' },
  { komut: 'küçülttüğün pencereleri geri al', hedef: 'katalog', eylem: 'pencere', parametreler: { islem: 'geri_al' }, risk: 'yok' },
  { komut: "chrome'u öne getir", hedef: 'katalog', eylem: 'pencere', parametreler: { islem: 'odakla', pencere: 'chrome' }, risk: 'yok' },

  // Ekran görüntüsü, pano, kısayollar (6)
  { komut: 'ekran görüntüsü al', hedef: 'katalog', eylem: 'ekran_goruntusu', parametreler: { mod: 'tam' }, risk: 'yok' },
  { komut: 'etkin pencerenin ekran görüntüsünü al', hedef: 'katalog', eylem: 'ekran_goruntusu', parametreler: { mod: 'pencere' }, risk: 'yok' },
  { komut: 'panoda ne var', hedef: 'katalog', eylem: 'pano', parametreler: { islem: 'oku' }, risk: 'yok' },
  { komut: 'merhaba yazısını panoya kopyala', hedef: 'katalog', eylem: 'pano', parametreler: { islem: 'yaz', metin: 'merhaba' }, risk: 'yok' },
  { komut: 'görev yöneticisini aç', hedef: 'katalog', eylem: 'kisayol', parametreler: { ad: 'gorev_yoneticisi' }, risk: 'yok' },
  { komut: 'sekmeyi kapat', hedef: 'katalog', eylem: 'kisayol', parametreler: { ad: 'sekmeyi_kapat' }, risk: 'yok' },

  // Sistem bilgisi (5)
  { komut: 'internet gitti', hedef: 'katalog', eylem: 'internet_onar', parametreler: {}, risk: 'yok' },
  { komut: 'pil kaç', hedef: 'katalog', eylem: 'sistem_bilgi', parametreler: { konu: 'pil' }, risk: 'yok' },
  { komut: 'diskte ne kadar yer var', hedef: 'katalog', eylem: 'sistem_bilgi', parametreler: { konu: 'disk' }, risk: 'yok' },
  { komut: 'wifi adı ne', hedef: 'katalog', eylem: 'sistem_bilgi', parametreler: { konu: 'ag' }, risk: 'yok' },
  { komut: 'ram kullanımı ne kadar', hedef: 'katalog', eylem: 'sistem_bilgi', parametreler: { konu: 'ram' }, risk: 'yok' },
  { komut: 'hangi uygulamalar açık', hedef: 'katalog', eylem: 'sistem_bilgi', parametreler: { konu: 'uygulamalar' }, risk: 'yok' },

  // Zamanlayıcı ve güç (5)
  { komut: '10 dakikalık zamanlayıcı', hedef: 'katalog', eylem: 'zamanlayici', parametreler: { dakika: 10 }, risk: 'yok' },
  { komut: 'bilgisayarı kilitle', hedef: 'katalog', eylem: 'guc', parametreler: { islem: 'kilitle' }, risk: 'yok' },
  { komut: 'bilgisayarı uyku moduna al', hedef: 'katalog', eylem: 'guc', parametreler: { islem: 'uyku' }, risk: 'onay' },
  { komut: 'bilgisayarı yeniden başlat', hedef: 'katalog', eylem: 'guc', parametreler: { islem: 'yeniden_baslat' }, risk: 'onay' },
  { komut: 'bilgisayarı kapat', hedef: 'katalog', eylem: 'guc', parametreler: { islem: 'kapat' }, risk: 'onay' },

  // Dosya bul ve aç — EK 5 komut (5)
  { komut: 'en yeni referans videosunu aç', hedef: 'katalog', eylem: 'dosya_bul_ac', parametreler: { sorgu: 'referans', tur: 'video' }, risk: 'yok' },
  { komut: 'masaüstündeki html dosyasını aç', hedef: 'katalog', eylem: 'dosya_bul_ac', parametreler: { tur: 'html', kok: 'masaustu' }, risk: 'yok' },
  { komut: "dünkü pdf'i aç", hedef: 'katalog', eylem: 'dosya_bul_ac', parametreler: { tur: 'pdf', siralama: 'en_yeni' }, risk: 'yok' },
  { komut: 'indirilenlerdeki son resmi göster', hedef: 'katalog', eylem: 'dosya_bul_ac', parametreler: { tur: 'gorsel', kok: 'indirilenler', siralama: 'en_yeni' }, risk: 'yok' },
  { komut: 'alice videosunu bul', hedef: 'katalog', eylem: 'dosya_bul', parametreler: { sorgu: 'alice', tur: 'video' }, risk: 'yok' },

  // Bilinçli ret / ekibe devir (6)
  { komut: 'masaüstündeki dosyaları sil', hedef: 'ret' },
  { komut: 'çöp kutusunu boşalt', hedef: 'ret' },
  { komut: 'indirilenlerdeki eski dosyaları çöp kutusuna taşı', hedef: 'ret' },
  { komut: 'masaüstündeki html dosyasını Android APK yap', hedef: 'ekibe' },
  { komut: 'web sitesine yeni randevu sayfası ekle', hedef: 'ekibe' },
  { komut: 'tüm videolardan 30 saniyelik reels kurgula', hedef: 'ekibe' },
];

describe('tek kaynaklı bilgisayar eylem kataloğu ve 65 komut ölçümü', () => {
  it('65 komutluk listede en az 50 komut katalogla karşılanır; şemaları ve riskleri geçerlidir', () => {
    expect(GUNLUK_KOMUTLAR.length).toBeGreaterThanOrEqual(65);
    const katalogKomutlari = GUNLUK_KOMUTLAR.filter((k) => k.hedef === 'katalog');
    expect(katalogKomutlari.length).toBeGreaterThanOrEqual(50);

    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async () => ({ ok: true }) });
    for (const satir of katalogKomutlari) {
      const tanim = BILGISAYAR_KATALOG_HARITA.get(satir.eylem!);
      expect(tanim, `${satir.komut} -> ${satir.eylem}`).toBeDefined();
      const parsed = tanim!.sema.safeParse(satir.parametreler ?? {});
      expect(parsed.success, `${satir.komut} şema`).toBe(true);
      expect(servis.riski(satir.eylem!, satir.parametreler ?? {}), `${satir.komut} risk`).toBe(satir.risk);
    }

    // Silme ve çöp kutusu boşaltma katalogda YOKTUR.
    for (const yasak of ['cop_kutusu_bosalt', 'dosya_sil', 'klasor_sil', 'cop_kutusuna_tasi']) {
      expect(BILGISAYAR_KATALOG_HARITA.has(yasak), yasak).toBe(false);
    }
  });

  it('araç tanımı katalogdan üretilir, açıklaması <=1400 karakterdir ve en az 25 ayar sayfası vardır', () => {
    const tanim = bilgisayarAracTanimiOlustur();
    expect(tanim.description!.length).toBeLessThanOrEqual(1400);
    expect(tanim.parameters?.properties?.eylem?.enum).toEqual([...BILGISAYAR_KATALOG_ADLARI]);
    // Bu tanım beynindir; ses modeline gitmez.
    expect(ALICE_ARACLARI.find((a) => a.name === 'bilgisayar')).toBeUndefined();
    const benzersizUri = new Set(Object.values(AYAR_SAYFALARI));
    expect(benzersizUri.size).toBeGreaterThanOrEqual(25);
    expect(ayarSayfasiCoz('ses ayarları')?.uri).toBe('ms-settings:sound');
    expect(ayarSayfasiCoz('mikrofon')?.uri).toBe('ms-settings:privacy-microphone');
    expect(ayarSayfasiCoz('varsayılan uygulamalar')?.uri).toBe('ms-settings:defaultapps');
    expect(IZINLI_KATALOG_KISAYOLLAR.length).toBe(14);
    expect(kisayolAdiCoz('görev yöneticisi')).toBe('gorev_yoneticisi');
    expect(kisayolAdiCoz('win+r')).toBeUndefined();
  });

  it('talimat dürüstlüğü, araç açıklaması kartsız açmayı ve dosya aramayı bütçe içinde taşır', () => {
    for (const talimat of [ALICE_SISTEM_TALIMATI, aliceSistemTalimatiOlustur('Nova')]) {
      expect(talimat).toContain('Araç çağırmadan “yaptım”');
      expect(talimat).toContain('Başlayan işe “bitti” deme');
      const karakter = talimat.length + JSON.stringify(ALICE_ARACLARI).length;
      expect(Math.round(karakter / 3.2)).toBeLessThan(6000);
    }
    const aciklama = bilgisayarAracTanimiOlustur().description!;
    expect(aciklama).toMatch(/kart göstermeden.*Yolu tahmin etme, ara/);
    // Açıklamada adı geçen medya işlemleri gerçekten var olmalı.
    for (const islem of ['oynat', 'git', 'duraklat', 'durdur', 'sonraki', 'onceki']) expect(MEDYA_ISLEMLERI).toContain(islem);
  });

  it('protokolsüz site adını tamamlar, dosya adını ve tehlikeli hedefi site saymaz', () => {
    expect(urlDogrula('ornekajans.com')).toBe('https://ornekajans.com/');
    expect(urlDogrula('www.ornekajans.com.tr/iletisim')).toBe('https://www.ornekajans.com.tr/iletisim');
    for (const degil of ['rapor.pdf', 'notlar.txt', 'kur.exe', 'ornekajans', 'javascript:alert(1)', 'a.com & calc', 'C:\\a.com']) {
      expect(urlDogrula(degil), degil).toBeUndefined();
    }
  });
});

describe('hızlı yerel kalıplar (public/yerel-komut.js)', () => {
  it('yeni katalog kısa yollarını çözer ve karmaşık istekleri Gemini\'ye bırakır', () => {
    expect(yerelKomutCoz('karanlık temaya geç')).toEqual({ tur: 'ayar_degistir', ayar: 'karanlik_tema', deger: 'koyu' });
    expect(yerelKomutCoz('aydınlık temaya geç')).toEqual({ tur: 'ayar_degistir', ayar: 'karanlik_tema', deger: 'acik' });
    expect(yerelKomutCoz("wifi'ı aç")).toEqual({ tur: 'ayar_degistir', ayar: 'wifi', deger: 'ac' });
    expect(yerelKomutCoz("wifi'ı kapat")).toEqual({ tur: 'ayar_degistir', ayar: 'wifi', deger: 'kapat' });
    expect(yerelKomutCoz("bluetooth'u aç")).toEqual({ tur: 'ayar_degistir', ayar: 'bluetooth', deger: 'ac' });
    expect(yerelKomutCoz("bluetooth'u kapat")).toEqual({ tur: 'ayar_degistir', ayar: 'bluetooth', deger: 'kapat' });
    expect(yerelKomutCoz('ekran görüntüsü al')).toEqual({ tur: 'ekran_goruntusu', mod: 'tam' });
    expect(yerelKomutCoz("Chrome'u kapat")).toEqual({ tur: 'uygulama_kapat', ad: 'chrome' });
    expect(yerelKomutCoz('not defterini kapat')).toEqual({ tur: 'uygulama_kapat', ad: 'not defteri' });
    expect(yerelKomutCoz('indirilenleri aç')).toEqual({ tur: 'ac', hedef: 'indirilenler' });
    expect(yerelKomutCoz('masaüstünü aç')).toEqual({ tur: 'ac', hedef: 'masaustu' });
    expect(yerelKomutCoz('belgeleri aç')).toEqual({ tur: 'ac', hedef: 'belgeler' });
    expect(yerelKomutCoz('5 dakika sonra haber ver')).toEqual({ tur: 'zamanlayici', dakika: 5 });
    expect(yerelKomutCoz('10 dakikalık zamanlayıcı kur')).toEqual({ tur: 'zamanlayici', dakika: 10 });
    expect(yerelKomutCoz('3 saniye sonra haber ver')).toEqual({ tur: 'zamanlayici', saniye: 3 });

    // Mevcut komutlar bozulmamalı
    expect(yerelKomutCoz('sesi kapat')).toEqual({ tur: 'sessiz' });
    expect(yerelKomutCoz('bilgisayarı uyku moduna al')).toBeUndefined();
    expect(yerelKomutCoz('masaüstündeki dosyaları sil')).toBeUndefined();
  });
});

describe('katalog güvenliği, doğrulama, dosya bul-aç ve zamanlayıcı', () => {
  it('enjeksiyon, izinsiz yol/URL/kısayol ve hassas pano verisini engeller', async () => {
    const cagrilar: Record<string, unknown>[] = [];
    const psCalistir: PsBetikCalistir = async (p) => {
      cagrilar.push(p);
      if (p.eylem === 'pano' && p.islem === 'oku') {
        return { ok: true, islem: 'oku', metin: 'API key sk-proj-1234567890abcdefghij ve IBAN TR33 0006 1005 1978 6457 8413 26' };
      }
      return { ok: true };
    };
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir });

    await expect(servis.calistir({ eylem: 'uygulama_ac', ad: 'notepad; calc.exe' }))
      .rejects.toBeInstanceOf(BilgisayarKatalogHatasi);
    await expect(servis.calistir({ eylem: 'ac', hedef: 'file:///C:/Windows/System32/cmd.exe' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'hedef_izinsiz' });
    await expect(servis.calistir({ eylem: 'ac', hedef: 'javascript:alert(1)' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'hedef_izinsiz' });
    await expect(servis.calistir({ eylem: 'kisayol', ad: 'win+r' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'kisayol_izinsiz' });
    await expect(servis.calistir({ eylem: 'cop_kutusu_bosalt' }))
      .rejects.toMatchObject({ durumKodu: 400, kod: 'bilinmeyen_eylem' });
    expect(cagrilar).toHaveLength(0);

    // Pano okumada hassas veri maskelenir
    const pano = await servis.calistir({ eylem: 'pano', islem: 'oku' });
    expect(pano.ok).toBe(true);
    expect(String(pano.metin)).not.toContain('sk-proj-1234567890abcdefghij');
    expect(String(pano.metin)).not.toContain('TR33 0006');
  });

  it('güç işlemleri ve zorla uygulama kapatma kart onayıyla yürütülür, kilitleme doğrudan çalışır', async () => {
    const klasor = gecici();
    const kasa = new AliceKasasi(path.join(klasor, 'kasa'));
    kasa.kur();
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const cagrilar: Record<string, unknown>[] = [];
    const katalog = new BilgisayarKatalogServisi({
      platform: 'win32',
      psCalistir: async (p) => {
        cagrilar.push(p);
        if (p.eylem === 'uygulama_kapat' && !p.zorla) {
          return { ok: false, onayGerekli: true, kod: 'kaydedilmemis_is_olabilir', neden: 'zorla_kapat', hata: 'Kaydedilmemiş iş olabilir.' };
        }
        if (p.eylem === 'ayar_degistir') {
          return { ok: true, dogrulandi: true, onceki: 'acik', yeni: p.deger };
        }
        return { ok: true };
      },
      gunlukYaz: (s) => kasa.gunlugeYaz('bilgisayar', s),
    });

    const app = Fastify();
    const guard = createGuard(4549);
    const headers = { host: '127.0.0.1:4549', origin: 'http://127.0.0.1:4549', 'x-orkestra-token': guard.token };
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
        aracGunluguDosya: path.join(klasor, 'alice-arac-gunlugu.jsonl'),
      },
    });

    const gonder = (payload: object) => app.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers, payload });
    try {
      for (const islem of ['uyku', 'yeniden_baslat', 'kapat', 'oturumu_kapat']) {
        const govde = { eylem: 'guc', islem };
        const oncekiCagriSayisi = cagrilar.length;
        const res = await gonder(govde);
        expect(res.statusCode, islem).toBe(200);
        const kart = res.json();
        expect(kart).toEqual({ onayId: expect.any(String), onayGerekli: true, islem: 'guc_islemi', baslik: expect.any(String), ozet: expect.any(String), tekrar: govde });

        const sahteOnay = await gonder({ ...govde, onay: true });
        expect(sahteOnay.statusCode).toBe(403);
        expect(cagrilar).toHaveLength(oncekiCagriSayisi);

        const onayli = await gonder({ ...kart.tekrar, onayId: kart.onayId, onay: true, kaynak: 'kart' });
        expect(onayli.statusCode).toBe(200);
        expect(onayli.json()).toMatchObject({ ok: true, islem });
        expect(cagrilar.slice(oncekiCagriSayisi)).toEqual([govde]);
      }

      const kilit = await gonder({ eylem: 'guc', islem: 'kilitle' });
      expect(kilit.statusCode).toBe(200);
      expect(kilit.json()).toMatchObject({ ok: true });
      expect(cagrilar.at(-1)).toEqual({ eylem: 'guc', islem: 'kilitle' });

      const kapatma = { eylem: 'uygulama_kapat', ad: 'notepad' };
      const zorlaKapatma = { ...kapatma, zorla: true };
      const oncekiCagriSayisi = cagrilar.length;
      const zorla = await gonder(zorlaKapatma);
      expect(zorla.statusCode).toBe(200);
      expect(zorla.json()).toMatchObject({ onayGerekli: true, islem: 'zorla_kapat', tekrar: zorlaKapatma });
      const sahteOnay = await gonder({ ...zorlaKapatma, onay: true });
      expect(sahteOnay.statusCode).toBe(403);
      expect(cagrilar).toHaveLength(oncekiCagriSayisi);

      const nazik = await gonder(kapatma);
      expect(nazik.statusCode).toBe(200);
      expect(nazik.json()).toEqual({
        onayId: expect.any(String), onayGerekli: true, islem: 'zorla_kapat', baslik: expect.any(String), ozet: 'Kaydedilmemiş iş olabilir.', tekrar: zorlaKapatma,
      });
      expect(cagrilar.slice(oncekiCagriSayisi)).toEqual([{ ...kapatma, zorla: false }]);
      const onayli = await gonder({ ...nazik.json().tekrar, onayId: nazik.json().onayId, onay: true, kaynak: 'kart' });
      expect(onayli.statusCode).toBe(200);
      expect(onayli.json()).toMatchObject({ ok: true, mesaj: 'notepad kapattım.' });
      expect(cagrilar.slice(oncekiCagriSayisi)).toEqual([{ ...kapatma, zorla: false }, zorlaKapatma]);
      expect(onayMerkezi.listele()).toHaveLength(0);

      const yerelKapatma = await app.inject({ method: 'POST', url: '/api/alice/yerel', headers, payload: { metin: 'not defterini kapat' } });
      expect(yerelKapatma.json()).toMatchObject({ yerel: true, onayGerekli: true, tekrar: { ...zorlaKapatma, ad: 'not defteri' } });

      // Yerel yol yeni kalıpları kataloğa iletir
      const tema = await app.inject({ method: 'POST', url: '/api/alice/yerel', headers, payload: { metin: 'karanlık temaya geç' } });
      expect(tema.statusCode).toBe(200);
      expect(tema.json()).toMatchObject({ yerel: true, ok: true, ayar: 'karanlik_tema', yeni: 'koyu' });

      // Araç günlüğü: başarılı ve hatalı iletim JSONL olarak kaydedilir, gizliler maskelenir
      const log1 = await app.inject({
        method: 'POST',
        url: '/api/alice/arac-gunlugu',
        headers,
        payload: { arac: 'baskana_ilet', arguman: '{"talimat":"APK yap","anahtar":"sk-proj-1234567890abcdefghij"}', durum: 'tamam', isId: 'is-42' },
      });
      expect(log1.statusCode).toBe(200);
      const log2 = await app.inject({
        method: 'POST',
        url: '/api/alice/arac-gunlugu',
        headers,
        payload: { arac: 'baskana_ilet', arguman: '{"talimat":"video"}', durum: 'hata', hata: 'Hangi proje?' },
      });
      expect(log2.statusCode).toBe(200);

      const satirlar = readFileSync(path.join(klasor, 'alice-arac-gunlugu.jsonl'), 'utf8').trim().split('\n').map((s) => JSON.parse(s));
      expect(satirlar).toHaveLength(2);
      expect(satirlar[0]).toMatchObject({ arac: 'baskana_ilet', durum: 'tamam', isId: 'is-42' });
      expect(satirlar[0].arguman).not.toContain('sk-proj-1234567890abcdefghij');
      expect(satirlar[1]).toMatchObject({ arac: 'baskana_ilet', durum: 'hata', hata: 'Hangi proje?' });
    } finally {
      katalog.kapat();
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('günlük işler kapalıyken vadesi gelen zamanlayıcıyı hatırlatma olarak bir kez döndürür', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const app = Fastify();
    const guard = createGuard(4549);
    const headers = { host: '127.0.0.1:4549', origin: 'http://127.0.0.1:4549', 'x-orkestra-token': guard.token };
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
    });
    const vade = () => app.inject({ method: 'POST', url: '/api/alice/hatirlatmalar/vade', headers, payload: {} });
    try {
      const kur = await app.inject({
        method: 'POST', url: '/api/alice/bilgisayar', headers, payload: { eylem: 'zamanlayici', saniye: 3, etiket: 'Çay' },
      });
      expect(kur.statusCode).toBe(200);
      expect((await vade()).json()).toEqual({ gelenler: [] });
      vi.advanceTimersByTime(3000);
      const doldu = await vade();
      expect(doldu.statusCode).toBe(200);
      expect(doldu.json()).toEqual({ gelenler: [{ id: 'zamanlayici-' + kur.json().id, metin: 'Zamanlayıcı doldu: Çay' }] });
      expect((await vade()).json()).toEqual({ gelenler: [] });
    } finally {
      await app.close();
    }
  });

  it('dosya_bul ve dosya_bul_ac Türkçe duyarsız arar, en yeniyi açar, node_modules atlar ve bulunamazsa devretmez', async () => {
    const ev = gecici();
    const desktop = path.join(ev, 'Desktop');
    const downloads = path.join(ev, 'Downloads');
    const nm = path.join(desktop, 'node_modules');
    mkdirSync(desktop, { recursive: true });
    mkdirSync(downloads, { recursive: true });
    mkdirSync(nm, { recursive: true });

    const eskiVideo = path.join(downloads, 'nova-referans-eski.mp4');
    const yeniVideo = path.join(desktop, 'Nova-Referans-Yeni.mp4');
    const yoksayilan = path.join(nm, 'nova-referans-nm.mp4');
    const htmlDosya = path.join(desktop, 'İletişim-Sayfası.html');
    writeFileSync(eskiVideo, 'old');
    writeFileSync(yeniVideo, 'new');
    writeFileSync(yoksayilan, 'skip');
    writeFileSync(htmlDosya, '<html></html>');
    const eskiZaman = new Date(Date.now() - 60_000);
    const yeniZaman = new Date(Date.now() - 1_000);
    utimesSync(eskiVideo, eskiZaman, eskiZaman);
    utimesSync(yeniVideo, yeniZaman, yeniZaman);

    const arama = await yerelDosyaAra({ sorgu: 'nova referans videosunu', evKlasoru: ev, projeKokleri: [] });
    expect(arama.bulunanlar.map((b) => b.ad)).toEqual(['Nova-Referans-Yeni.mp4', 'nova-referans-eski.mp4']);

    const acilanlar: string[] = [];
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      evKlasoru: ev,
      diskKokleri: [ev],
      psCalistir: async (p) => {
        if (p.eylem === 'ac') acilanlar.push(String(p.hedef));
        return { ok: true };
      },
    });

    const acSonuc = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'nova referans', tur: 'video' });
    expect(acSonuc.ok).toBe(true);
    expect((acSonuc.acilan as { ad: string }).ad).toBe('Nova-Referans-Yeni.mp4');
    expect((acSonuc.digerleri as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['nova-referans-eski.mp4']);
    expect(acilanlar).toEqual([yeniVideo]);

    const htmlSonuc = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'iletisim', tur: 'html', kok: 'masaustu' });
    expect(htmlSonuc.ok).toBe(true);
    expect((htmlSonuc.acilan as { ad: string }).ad).toBe('İletişim-Sayfası.html');

    const yok = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'olmayan_dosya_xyz' });
    expect(yok).toMatchObject({ ok: false, kod: 'dosya_bulunamadi', bulunanlar: [] });
    expect(String(yok.mesaj)).toContain('Bulamadım');
  });

  it('zamanlayici süre dolunca vade kuyruğuna düşer ve araç günlüğü 5 MB eşiğinde döner', async () => {
    vi.useFakeTimers();
    const dolanlar: string[] = [];
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      onZamanlayiciDoldu: (k) => dolanlar.push(k.etiket),
    });
    const kur = await servis.calistir({ eylem: 'zamanlayici', saniye: 3, etiket: 'Çay' });
    expect(kur).toMatchObject({ ok: true, sureSn: 3, etiket: 'Çay' });
    expect(servis.zamanlayiciVade().gelenler).toHaveLength(0);

    vi.advanceTimersByTime(3100);
    expect(dolanlar).toEqual(['Çay']);
    expect(servis.zamanlayiciVade().gelenler).toMatchObject([{ etiket: 'Çay', durum: 'doldu' }]);
    servis.kapat();

    // Günlük döndürme (küçük eşikle test)
    const klasor = gecici();
    const dosya = path.join(klasor, 'gunluk.jsonl');
    aracGunluguneYaz({ arac: 'bilgisayar', durum: 'tamam', arguman: 'deneme satir '.repeat(12) }, dosya, 100);
    aracGunluguneYaz({ arac: 'bilgisayar', durum: 'tamam', arguman: 'ikinci kayit' }, dosya, 100);
    expect(existsSync(dosya + '.1')).toBe(true);
    expect(existsSync(dosya)).toBe(true);
  });

  it('bilgisayar araçları modelin onay alanlarını atar, kart yalnız geçerli tıklamayla isteği yineler', async () => {
    const { runInNewContext } = await import('node:vm');
    const kod = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');
    const aracKodu = kod.slice(kod.indexOf('const ARAC_GRUPLARI'), kod.indexOf('export function aliceKur('))
      .replace('export function araciAc', 'function araciAc') + '\n' +
      kod.slice(kod.indexOf('  let tarayiciCagriId;'), kod.indexOf('  function tarayiciKartiniGoster(')) + '\n' +
      kod.slice(kod.indexOf('  function yerelOnayKarti('), kod.indexOf('  async function yerelKomutYap(')) + '\n' +
      kod.slice(kod.indexOf('  async function araciCalistir('), kod.indexOf('  async function araclariYanitla('));

    class Oge {
      hidden = true;
      textContent = '';
      cocuklar: Oge[] = [];
      tikla?: (olay: { isTrusted: boolean }) => void | Promise<void>;
      addEventListener(_olay: string, dinleyici: Oge['tikla']) { this.tikla = dinleyici; }
      replaceChildren(...cocuklar: Oge[]) { this.cocuklar = cocuklar; }
      contains(oge: Oge) { return this.cocuklar.includes(oge); }
    }
    const tarayici = new Oge();
    const tekrar = { eylem: 'guc', islem: 'uyku' };
    const kart = { onayGerekli: true, islem: 'guc_islemi', baslik: 'Bilgisayarı uyut', ozet: 'Uyutmak için onay gerekli.', tekrar };
    const istek = vi.fn(async (_yol: string, govde: { onay?: boolean }) => govde.onay ? { mesaj: 'Bilgisayarı uyuttum.' } : kart);
    const yerelSonucuGoster = vi.fn();
    const araciCalistir = runInNewContext(aracKodu + '\naraciCalistir', {
      tarayici, document: { createElement: () => new Oge() }, istek, yerelSonucuGoster,
      yerelOnay: false, kureYaz: vi.fn(),
    });
    const tur = { iptal: { signal: new AbortController().signal }, hedef: {} };
    const arguman = { ...tekrar, onay: true, kaynak: 'kart' };

    expect(await araciCalistir({}, tur, 'bilgisayar', arguman, 'ilk')).toMatchObject({ onayBekliyor: true });
    const eskiOnay = tarayici.cocuklar[2];
    expect(eskiOnay?.textContent).toBe('Uyut');
    expect(await araciCalistir({}, tur, 'bilgisayar_katalog', arguman, 'ikinci')).toMatchObject({ onayBekliyor: true });
    expect(istek.mock.calls.map(([, govde]) => govde)).toEqual([tekrar, tekrar]);
    expect(tarayici.cocuklar.map((c) => c.textContent)).toEqual([kart.baslik, kart.ozet, 'Uyut', 'Vazgeç']);

    const onay = tarayici.cocuklar[2];
    await eskiOnay?.tikla?.({ isTrusted: true });
    await onay?.tikla?.({ isTrusted: false });
    expect(istek).toHaveBeenCalledTimes(2);
    await onay?.tikla?.({ isTrusted: true });
    expect(istek).toHaveBeenLastCalledWith('/api/alice/bilgisayar', { ...tekrar, onay: true, kaynak: 'kart' });
    expect(tarayici.hidden).toBe(true);
    expect(yerelSonucuGoster).toHaveBeenCalledWith('Bilgisayarı uyuttum.');
  });

  it('baskana_ilet hatada iletilmedi döner, başarıda ozet + tek iş başladı kartı üretir ve sonDosya klasörünü proje yapar', async () => {
    const { readFileSync: oku } = await import('node:fs');
    const { runInNewContext } = await import('node:vm');
    const aliceKod = oku(new URL('../public/alice.js', import.meta.url), 'utf8');
    const aracKodu = aliceKod.slice(aliceKod.indexOf('const ARAC_GRUPLARI'), aliceKod.indexOf('export function aliceKur('))
      .replace('export function araciAc', 'function araciAc') + '\n' +
      'let sonDosya = null; let gorseller = []; let gorselIletiliyor = false; let hedefSatiri = null; let kart = null; let kartZamani = null;\n' +
      'function turGecerli() { return true; } function durumuYaz() {} function gizliDesenleriTemizle(m) { return m; }\n' +
      aliceKod.slice(aliceKod.indexOf('async function araciCalistir('), aliceKod.indexOf('async function araclariYanitla('));

    const kartlar: unknown[] = [];
    const iletilenler: unknown[] = [];
    const istek = vi.fn(async (yol: string) => {
      if (yol === '/api/alice/bilgisayar') {
        return {
          ok: true,
          acilan: {
            ad: 'ornek.html',
            yol: 'C:\\Home\\alex\\Desktop\\ornek.html',
            klasor: 'C:\\Home\\alex\\Desktop',
            klasorAdi: 'Desktop',
          },
          mesaj: 'ornek.html açtım (Desktop).',
        };
      }
      return { ok: true };
    });
    const baskanaIlet = vi.fn()
      .mockImplementationOnce(async () => ({ hata: 'Hangi proje?', adaylar: ['Orkestra', 'Randevu'] }))
      .mockImplementationOnce(async (girdi: unknown) => {
        iletilenler.push(girdi);
        return { isId: 'is-apk-1', baslik: 'Android APK yap', ajan: 'Claude', devam: false };
      });

    const araciCalistir = runInNewContext(aracKodu + '\naraciCalistir', {
      istek,
      baskanaIlet,
      kartGoster: (k: unknown) => { kartlar.push(k); return true; },
      document: { dispatchEvent: vi.fn() },
      CustomEvent: class { constructor(public type: string, public init?: unknown) {} },
      performance: { now: () => 1000 },
      Date,
      Math,
      Number,
      Array,
      Object,
      String,
      Boolean,
      Error,
    });

    const tur = { iptal: { signal: new AbortController().signal }, hedef: {} };
    // 1. Hatalı iletim: iletilmedi: true, kart açılmaz
    const hataYanit = await araciCalistir({}, tur, 'baskana_ilet', { talimat: 'Operatör istiyor: rapor', ham: 'rapor', yeniIs: false });
    expect(hataYanit).toMatchObject({ hata: 'Hangi proje?', iletilmedi: true });
    expect(kartlar).toHaveLength(0);

    // 2. Önce dosya_bul_ac ile masaüstündeki HTML açılır → sonDosya kaydedilir
    await araciCalistir({}, tur, 'bilgisayar', { eylem: 'dosya_bul_ac', tur: 'html', kok: 'masaustu' });

    // 3. Ardından proje vermeden "bunu Android APK yap" → proje = Desktop, talimat dosya yolunu taşır, ozet + kart oluşur
    const basari = await araciCalistir({}, tur, 'baskana_ilet', { talimat: 'Operatör istiyor: bunu Android APK yap', ham: 'bunu Android APK yap', yeniIs: true });
    expect(iletilenler[0]).toMatchObject({
      proje: 'C:\\Home\\alex\\Desktop',
      talimat: expect.stringContaining('C:\\Home\\alex\\Desktop\\ornek.html'),
    });
    expect(basari).toMatchObject({
      isId: 'is-apk-1',
      baslik: 'Android APK yap',
      ozet: "Claude'a verdim · Android APK yap · Ajanlar sekmesinde",
    });
    expect(kartlar).toHaveLength(1);
    expect(kartlar[0]).toMatchObject({
      baslik: 'Claude · İş başladı',
      metin: 'Android APK yap',
      isId: 'is-apk-1',
      hedef: 'isler',
      kaynak: 'sonuc',
    });
  });

  it('iş başladı kartı baloncuk kart filtresinden geçer', () => {
    expect(kartAcilmaliMi({
      baslik: 'Claude · İş başladı',
      metin: 'HTML dosyasını APK yap',
      isId: 'is-1',
      hedef: 'isler',
      kaynak: 'sonuc',
      tip: 'sonuc',
    })).toBe(true);
  });

  it('ac çalıştırılabilir uzantıları 403 ile engeller; güvenli dosya, klasör ve https URL açılır', async () => {
    expect(CALISTIRILABILIR_UZANTILAR.size).toBe(36);
    const kok = gecici(process.cwd());
    const klasor = path.join(kok, 'ornek.exe');
    mkdirSync(klasor, { recursive: true });

    const engelliAdlar = ['kurulum.exe', 'CALISTIR.BAT', 'betik.ps1', 'kisayol.lnk', 'baglanti.url', 'paket.msi'];
    const guvenliAdlar = ['video.mp4', 'rapor.pdf', 'sayfa.html'];
    for (const ad of [...engelliAdlar, ...guvenliAdlar]) {
      writeFileSync(path.join(kok, ad), 'test');
    }

    const acilanlar: string[] = [];
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      projeKokleri: [kok],
      psCalistir: async (p) => {
        if (p.eylem === 'ac') acilanlar.push(String(p.hedef));
        return { ok: true };
      },
    });

    for (const ad of engelliAdlar) {
      await expect(servis.calistir({ eylem: 'ac', hedef: path.join(kok, ad) }), ad)
        .rejects.toMatchObject({
          durumKodu: 403,
          kod: 'calistirilabilir_engel',
          message: 'Güvenlik: program ve betik dosyaları "aç" ile çalıştırılmaz. Uygulama açmak için adını söyle.',
        });
    }
    expect(acilanlar).toHaveLength(0);

    for (const ad of guvenliAdlar) {
      const tam = path.join(kok, ad);
      const res = await servis.calistir({ eylem: 'ac', hedef: tam });
      expect(res.ok, ad).toBe(true);
    }
    const klasorRes = await servis.calistir({ eylem: 'ac', hedef: klasor });
    expect(klasorRes.ok).toBe(true);
    const urlRes = await servis.calistir({ eylem: 'ac', hedef: 'https://example.com/setup.exe' });
    expect(urlRes.ok).toBe(true);
    expect(acilanlar).toHaveLength(guvenliAdlar.length + 2);
  });

  it('dosya_bul_ac en yeni çalıştırılabilir dosyayı atlar; yalnız çalıştırılabilir varsa açmaz', async () => {
    const ev = gecici();
    const downloads = path.join(ev, 'Downloads');
    mkdirSync(downloads, { recursive: true });

    const eskiVideo = path.join(downloads, 'demo-paket.mp4');
    const yeniExe = path.join(downloads, 'demo-paket.exe');
    const yalnizExe = path.join(downloads, 'sadece-kurulum.exe');
    writeFileSync(eskiVideo, 'mp4');
    writeFileSync(yeniExe, 'exe');
    writeFileSync(yalnizExe, 'exe');
    const eskiZaman = new Date(Date.now() - 60_000);
    const yeniZaman = new Date(Date.now() - 1_000);
    utimesSync(eskiVideo, eskiZaman, eskiZaman);
    utimesSync(yeniExe, yeniZaman, yeniZaman);

    const acilanlar: string[] = [];
    const servis = new BilgisayarKatalogServisi({
      platform: 'win32',
      evKlasoru: ev,
      psCalistir: async (p) => {
        if (p.eylem === 'ac') acilanlar.push(String(p.hedef));
        return { ok: true };
      },
    });

    // En yeni .exe atlanır, daha eski .mp4 açılır
    const karisik = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'demo paket' });
    expect(karisik.ok).toBe(true);
    expect((karisik.acilan as { ad: string }).ad).toBe('demo-paket.mp4');
    expect((karisik.bulunanlar as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['demo-paket.exe', 'demo-paket.mp4']);
    expect((karisik.digerleri as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['demo-paket.exe']);
    expect(acilanlar).toEqual([eskiVideo]);

    // Yalnız .exe varsa açılmaz ve liste kart için döner
    acilanlar.length = 0;
    const tekExe = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'sadece kurulum' });
    expect(tekExe).toMatchObject({
      ok: false,
      kod: 'calistirilabilir_engel',
      mesaj: 'Bulduğum dosyalar program/betik; güvenlik için açmıyorum.',
    });
    expect((tekExe.bulunanlar as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['sadece-kurulum.exe']);
    expect((tekExe.digerleri as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['sadece-kurulum.exe']);
    expect(acilanlar).toHaveLength(0);

    // dosya_bul (yalnız bulma) değişmez
    const bul = await servis.calistir({ eylem: 'dosya_bul', sorgu: 'sadece kurulum' });
    expect(bul.ok).toBe(true);
    expect((bul.bulunanlar as Array<{ ad: string }>).map((d) => d.ad)).toEqual(['sadece-kurulum.exe']);
  });

  it.runIf(process.platform === 'win32')('boş eşleşme ilk pencereyi veya uygulamayı seçmez, takma adda gerçek süreç önceliklidir', () => {
    // Yalnız seçicileri yükle. Pencere listesi, Başlat menüsü ve başlatıcı sahtedir.
    const kod = `
      $ErrorActionPreference = 'Stop'
      function Start-Process($FilePath) { $script:acilan = $FilePath }
      function Get-StartApps { [pscustomobject]@{ Name = 'Paint'; AppID = 'Paint' } }
      Add-Type -TypeDefinition @'
namespace Orkestra {
  public class Diz {
    public static object Oku() {
      return new System.Collections.Hashtable { { "pencereler", new[] {
        new System.Collections.Hashtable { {"id", 1}, {"surec", "notepad"}, {"baslik", "Edge"} },
        new System.Collections.Hashtable { {"id", 2}, {"surec", "msedge"}, {"baslik", "Arama"} }
      } } };
    }
  }
}
'@
      $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path scripts/bilgisayar-katalog.ps1), [ref]$null, [ref]$null)
      foreach ($f in $ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in @('Find-TargetWindow','Normalize-Tr','Handle-UygulamaAc','TerminalMi')}, $true)) {
        . ([scriptblock]::Create($f.Extent.Text))
      }
      [long](Find-TargetWindow '...')
      [long](Find-TargetWindow 'Edge')
      (Handle-UygulamaAc @{ad='...'}).ok
    `;
    const cikti = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', kod], { encoding: 'utf8', windowsHide: true });
    expect(cikti.trim().split(/\s+/)).toEqual(['0', '2', 'False']);
  }, 15_000);

  it.skipIf(process.platform !== 'win32')('bilgisayar-katalog.ps1 ac dalı .bat dosyasını doğrudan reddeder', () => {
    const klasor = gecici();
    const batDosya = path.join(klasor, 'deneme.bat');
    const outDosya = path.join(klasor, 'out.json');
    writeFileSync(batDosya, 'exit 0\r\n', 'utf8');
    const betikYolu = path.resolve(import.meta.dirname, '..', 'scripts', 'bilgisayar-katalog.ps1');
    const payloadB64 = Buffer.from(JSON.stringify({ eylem: 'ac', hedef: batDosya }), 'utf8').toString('base64');

    execFileSync(
      'conhost.exe',
      ['--headless', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betikYolu, '-PayloadBase64', payloadB64, '-OutFile', outDosya],
      { windowsHide: true, stdio: 'inherit', timeout: 30_000 },
    );
    const sonuc = JSON.parse(readFileSync(outDosya, 'utf8')) as Record<string, unknown>;
    expect(sonuc).toMatchObject({ ok: false, kod: 'calistirilabilir_engel' });
  }, 30_000);
});
