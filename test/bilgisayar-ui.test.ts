import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI, AliceOnayMerkezi, aliceSistemTalimatiOlustur } from '../src/server/alice.ts';
import { AliceKasasi } from '../src/server/alice-kasa.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { BILGISAYAR_KATALOG_ADLARI, bilgisayarAracTanimiOlustur } from '../src/server/bilgisayar-katalog.ts';
import {
  BilgisayarUi,
  BilgisayarUiHatasi,
  hassasAlanAdiMi,
  kisayolIzinliMi,
  metinHassasVeriIcerirMi,
  tarayiciOdemeBankaMi,
  tehlikeliEylemMetniMi,
  type BilgisayarUiIstek,
  type UiBetikCalistir,
} from '../src/server/bilgisayar-ui.ts';
import { KimlikDeposu } from '../src/server/kimlik.ts';
import { createGuard } from '../src/server/security.ts';

const geciciKlasorler: string[] = [];

function gecici(): string {
  const k = mkdtempSync(path.join(tmpdir(), 'bilgisayar-ui-'));
  geciciKlasorler.push(k);
  return k;
}

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

describe('bilgisayar-ui güvenlik yardımcıları', () => {
  it('tehlikeli Türkçe ve İngilizce eylem kelimelerini yakalar, zararsızları geçirir', () => {
    for (const metin of [
      'Gönder', 'Mesajı gönder', 'Sil', 'Dosyayı kaldır', 'Öde', 'Ödeme yap',
      'Satın al', 'Onayla', 'Yayınla', 'Paylaş', 'Transfer et',
      'Hesabı sil', 'Siparişi tamamla', 'Abone ol', 'Place order', 'closeAccount', 'btnDelete',
      'Send email', 'Delete account', 'Pay now', 'Buy item', 'Publish post', 'Confirm order',
    ]) {
      expect(tehlikeliEylemMetniMi(metin), metin).toBe(true);
    }
    for (const temiz of ['Merhaba Dünya çğüşöı', 'Kaydet', 'Display settings', 'Ödev notu', 'Dosya aç',
      // 31 Ara: "Hesap Makinesi"ndeki her tuş hesap işlemi sanılıp soruluyordu.
      'Hesap Makinesi', 'Hesap makinesinde 1 tuşu', 'Hesaplarım', 'Siparişlerim', 'Aboneliklerim', 'Gönderilenler', 'Gönderiler', 'Paylaşılanlar', 'Silgi', 'Order history', 'Account']) {
      expect(tehlikeliEylemMetniMi(temiz), temiz).toBe(false);
    }
  });

  it('tarayıcıdaki ödeme ve banka sayfalarını tanır', () => {
    expect(tarayiciOdemeBankaMi('Garanti BBVA İnternet Bankacılığı - Google Chrome', 'chrome')).toBe(true);
    expect(tarayiciOdemeBankaMi('Ödeme Sayfası - Checkout', 'msedge')).toBe(true);
    expect(tarayiciOdemeBankaMi('3D Secure Doğrulama - Firefox', 'firefox')).toBe(true);
    expect(tarayiciOdemeBankaMi('iyzico Payment - Chrome')).toBe(true);
    expect(tarayiciOdemeBankaMi('Adsız - Not Defteri', 'notepad')).toBe(false);
    expect(tarayiciOdemeBankaMi('Ödeme notları.txt - Not Defteri', 'notepad')).toBe(false);
    expect(tarayiciOdemeBankaMi('GitHub - Google Chrome', 'chrome')).toBe(false);
  });

  it('parola, kart ve kimlik alan adlarını ve hassas metinleri tanır', () => {
    for (const alan of ['Parola', 'Şifre', 'Password', 'PIN kodu', 'CVV', 'Kart Numarası', 'TC Kimlik No', 'IBAN', 'OTP']) {
      expect(hassasAlanAdiMi(alan), alan).toBe(true);
    }
    expect(hassasAlanAdiMi('Metin Düzenleyici')).toBe(false);
    expect(metinHassasVeriIcerirMi('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
    expect(metinHassasVeriIcerirMi('10000000146')).toBe(true); // geçerli TCKN sağlama toplamı
    expect(metinHassasVeriIcerirMi('Merhaba Dünya çğüşöı')).toBe(false);
  });

  it('kısayol izinli listesini uygular; tehlikeli sistem kısayollarını reddeder', () => {
    for (const izinli of ['ctrl+s', 'enter', 'alt+tab', 'CTRL + C', 'shift+tab', 'escape']) {
      expect(kisayolIzinliMi(izinli), izinli).toBe(true);
    }
    for (const yasak of ['win+r', 'ctrl+alt+del', 'alt+f4', 'ctrl+shift+esc', 'win+l', 'ctrl+enter']) {
      expect(kisayolIzinliMi(yasak), yasak).toBe(false);
    }
  });
});

describe('BilgisayarUi sınıfı', () => {
  it.each(['Abone ol', 'Üyeliği iptal et', 'Unsubscribe', 'Hesabımı değiştir', 'Close account', 'Siparişi tamamla', 'Remove item'])('%s için tıklamadan onay ister', async hedef => {
    const ui = new BilgisayarUi({ platform: 'win32', calistir: async () => { throw Error('betik çağrıldı'); } });
    expect(await ui.calistir({ eylem: 'tikla', pencere: 'Uygulama', hedef })).toMatchObject({ ok: false, onayGerekli: true });
  });

  it('tıklama kanıtını taşır, değişiklik görülmediyse açıldığını söylemez', async () => {
    for (const degisti of [false, true]) {
      const ui = new BilgisayarUi({ platform: 'win32', calistir: async () => ({ ok: true, yontem: 'invoke', degisti }) });
      expect(await ui.calistir({ eylem: 'tikla', pencere: 'Uygulama', hedef: 'Liste' }))
        .toMatchObject({ ok: true, degisti, mesaj: expect.stringMatching(degisti ? /değişti/ : /doğrulayamadım/) });
    }
  });
  it('incele çıktısında parola alanının değerini siler, metni 120 karakterde ve öğe sayısını 120\'de keser', async () => {
    const cagrilar: BilgisayarUiIstek[] = [];
    const gunluk: string[] = [];
    const calistir: UiBetikCalistir = async (istek) => {
      cagrilar.push(istek);
      return {
        ok: true,
        pencere: { baslik: 'Giriş Uygulaması', surec: 'app', pid: 1234 },
        ogeler: [
          { tip: 'Edit', ad: 'Parola', id: 'pwd', parola: true, metin: 'ASLA_GORUNMEMELI' },
          { tip: 'Edit', ad: 'Kart Numarası', id: 'cc', metin: '4532 1234 5678 9012' },
          { tip: 'Document', ad: 'Metin', metin: 'A'.repeat(200) },
          ...Array.from({ length: 130 }, (_, i) => ({ tip: 'Button', ad: `Buton ${i}` })),
        ],
        kesildi: false,
      };
    };
    const ui = new BilgisayarUi({ platform: 'win32', calistir, gunlukYaz: (s) => gunluk.push(s) });
    const sonuc = await ui.calistir({ eylem: 'incele', pencere: 'Giriş Uygulaması' });
    expect(cagrilar).toHaveLength(1);
    expect(sonuc.ok).toBe(true);
    if (sonuc.ok && 'ogeler' in sonuc) {
      expect(sonuc.ogeler).toHaveLength(120);
      expect(sonuc.ogeler[0]?.parola).toBe(true);
      expect(sonuc.ogeler[0]?.metin).toBeUndefined();
      expect(sonuc.ogeler[1]?.metin).toBeUndefined();
      expect(sonuc.ogeler[2]?.metin).toHaveLength(120);
    }
    expect(gunluk[0]).toContain('incele · Giriş Uygulaması · tamam (120 öğe)');
  });

  it('birden çok tıklama adayında tıklamaz ve aday listesini döndürür', async () => {
    const calistir: UiBetikCalistir = async () => ({
      ok: false,
      kod: 'birden_cok_aday',
      hata: 'Birden çok eşleşen öğe bulundu.',
      pencere: 'Örnek Pencere',
      adaylar: [
        { tip: 'Button', ad: 'Kaydet', id: 'btn1' },
        { tip: 'MenuItem', ad: 'Kaydet', id: 'mnu1' },
      ],
    });
    const ui = new BilgisayarUi({ platform: 'win32', calistir });
    const sonuc = await ui.calistir({ eylem: 'tikla', pencere: 'Örnek Pencere', hedef: 'Kaydet' });
    expect(sonuc).toMatchObject({
      ok: false,
      kod: 'birden_cok_aday',
      adaylar: [
        { tip: 'Button', ad: 'Kaydet', id: 'btn1' },
        { tip: 'MenuItem', ad: 'Kaydet', id: 'mnu1' },
      ],
    });
  });

  it('parola alanına yazmayı betiği hiç çağırmadan reddeder', async () => {
    let cagri = 0;
    const gunluk: string[] = [];
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => { cagri++; return { ok: true }; },
      gunlukYaz: (s) => gunluk.push(s),
    });
    await expect(ui.calistir({ eylem: 'yaz', pencere: 'Uygulama', hedef: 'Şifre', metin: 'deneme123' }))
      .rejects.toMatchObject({ name: 'BilgisayarUiHatasi', durumKodu: 403, kod: 'parola_reddedildi' });
    expect(cagri).toBe(0);
    expect(gunluk[0]).toContain('reddedildi');
  });

  it('canlı UIA IsPassword alanını reddederse 403 fırlatır', async () => {
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => ({ ok: false, kod: 'parola_reddedildi', pencere: 'Giriş', hata: 'Parola alanına yazılamaz.' }),
    });
    await expect(ui.calistir({ eylem: 'yaz', pencere: 'Giriş', hedef: 'Girdi 1', metin: 'merhaba' }))
      .rejects.toBeInstanceOf(BilgisayarUiHatasi);
  });

  it('izinsiz kısayolu (win+r, ctrl+alt+del) betiği çağırmadan reddeder', async () => {
    let cagri = 0;
    const ui = new BilgisayarUi({
      platform: 'win32',
      calistir: async () => { cagri++; return { ok: true }; },
    });
    await expect(ui.calistir({ eylem: 'tus', kisayol: 'win+r' })).rejects.toMatchObject({ durumKodu: 400, kod: 'kisayol_izinsiz' });
    await expect(ui.calistir({ eylem: 'tus', kisayol: 'ctrl+alt+del' })).rejects.toMatchObject({ durumKodu: 400, kod: 'kisayol_izinsiz' });
    expect(cagri).toBe(0);
  });
});

describe('POST /api/alice/bilgisayar güvenlik ve onay kartı akışı', () => {
  function kur(secenek?: { calistir?: UiBetikCalistir; kodlu?: boolean }) {
    const klasor = gecici();
    const kasa = new AliceKasasi(path.join(klasor, 'kasa'), () => new Date(2026, 11, 17, 14, 30));
    kasa.kur();
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const kimlik = new KimlikDeposu(path.join(klasor, 'op.json'), Date.now, secenek?.kodlu ? 'is' : 'yerel');
    if (secenek?.kodlu) {
      kimlik.operatorEkle('Alex', 'sahip');
      kimlik.kodBelirle('Alex', '4821');
    }
    const cagrilar: BilgisayarUiIstek[] = [];
    const calistir: UiBetikCalistir = secenek?.calistir ?? (async (istek) => {
      cagrilar.push(istek);
      if (istek.eylem === 'ses') {
        return { ok: true, seviye: istek.seviye ?? 42, sessiz: false };
      }
      if (istek.eylem === 'pencereler') {
        return { ok: true, pencereler: [{ baslik: 'Adsız - Not Defteri', surec: 'Notepad', pid: 42, onPlanda: true }] };
      }
      return { ok: true, pencere: 'Adsız - Not Defteri', surec: 'Notepad', hedef: 'Metin', yontem: 'sendinput', uzunluk: 5 };
    });
    const bilgisayarUi = new BilgisayarUi({
      platform: 'win32',
      calistir,
      gunlukYaz: (satir) => kasa.gunlugeYaz('bilgisayar', satir),
    });

    const app = Fastify();
    const guard = createGuard(4548);
    const headers = { host: '127.0.0.1:4548', origin: 'http://127.0.0.1:4548', 'x-orkestra-token': guard.token };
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
        kimlik,
        kasa,
        bilgisayarUi,
      },
    });
    const gonder = (payload: object) => app.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers, payload });
    const gunlukOku = () => readFileSync(path.join(kasa.kok, 'Gunluk', '2026-12-17.md'), 'utf8');
    return { app, gonder, cagrilar, onayMerkezi, gunlukOku, kimlik };
  }

  it('tehlikeli tıklama ve yazmada eylemi çalıştırmaz, ölü Onayla kartı açmadan 403 ile reddeder ve günlüğe yazar', async () => {
    const { app, gonder, cagrilar, onayMerkezi, gunlukOku } = kur();
    try {
      const r1 = await gonder({ eylem: 'tikla', pencere: 'Mail', hedef: 'Gönder' });
      expect(r1.statusCode).toBe(403);
      expect(r1.json()).toMatchObject({ ok: false, engellendi: true, kod: 'kritik_hedef' });

      const r2 = await gonder({ eylem: 'tikla', pencere: 'Dosya Gezgini', hedef: 'Delete' });
      expect(r2.statusCode).toBe(403);

      const r3 = await gonder({ eylem: 'yaz', pencere: 'Tarayıcı', hedef: 'Mesajı gönder', metin: 'merhaba' });
      expect(r3.statusCode).toBe(403);

      const r4 = await gonder({ eylem: 'tikla', pencere: 'Garanti BBVA İnternet Bankacılığı - Chrome', hedef: 'Devam' });
      expect(r4.statusCode).toBe(403);

      expect(cagrilar).toHaveLength(0);
      expect(onayMerkezi.listele()).toHaveLength(0);
      const log = gunlukOku();
      expect(log).toContain('· bilgisayar · tikla · Mail · onay_gerekli');
      expect(log).toContain('· bilgisayar · tikla · Garanti BBVA İnternet Bankacılığı - Chrome · onay_gerekli (tarayici_odeme_banka)');
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('canlı tarayıcı penceresi ödeme/banka sayfasıysa UIA katmanından ölü kart açmadan 403 ile reddeder', async () => {
    const { app, gonder, onayMerkezi } = kur({
      calistir: async () => ({
        ok: false,
        kod: 'onay_gerekli',
        onayGerekli: true,
        neden: 'tarayici_odeme_banka',
        pencere: 'Akbank Direkt - Google Chrome',
        surec: 'chrome',
        hata: 'Tarayıcıda ödeme veya banka sayfası algılandı.',
      }),
    });
    try {
      const r = await gonder({ eylem: 'tikla', pencere: 'chrome', hedef: 'İleri' });
      expect(r.statusCode).toBe(403);
      expect(r.json()).toMatchObject({ ok: false, engellendi: true, kod: 'tarayici_odeme_banka' });
      expect(onayMerkezi.listele()).toHaveLength(0);
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('parola, kart ve kimlik alanlarına yazmayı 403 ile reddeder ve onay kartı bile açmaz', async () => {
    const { app, gonder, cagrilar, onayMerkezi, gunlukOku } = kur();
    try {
      const r1 = await gonder({ eylem: 'yaz', pencere: 'Chrome', hedef: 'Parola', metin: 'gizli123' });
      expect(r1.statusCode).toBe(403);
      expect(r1.json()).toMatchObject({ kod: 'parola_reddedildi' });

      const r2 = await gonder({ eylem: 'yaz', pencere: 'Form', hedef: 'TC Kimlik No', metin: '12345678901' });
      expect(r2.statusCode).toBe(403);

      const r3 = await gonder({ eylem: 'yaz', pencere: 'Not Defteri', metin: 'TR33 0006 1005 1978 6457 8413 26' });
      expect(r3.statusCode).toBe(403);

      expect(cagrilar).toHaveLength(0);
      expect(onayMerkezi.listele()).toHaveLength(0);
      expect(gunlukOku()).toContain('reddedildi (parola/kart/kimlik)');
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('normal pencereler ve yaz eylemlerini çalıştırır ve etkinlik günlüğüne yazar', async () => {
    const { app, gonder, cagrilar, gunlukOku } = kur();
    try {
      const r1 = await gonder({ eylem: 'pencereler' });
      expect(r1.statusCode).toBe(200);
      expect(r1.json()).toMatchObject({ ok: true, pencereler: [{ baslik: 'Adsız - Not Defteri', surec: 'Notepad', onPlanda: true }] });

      const r2 = await gonder({ eylem: 'yaz', pencere: 'Not Defteri', metin: 'Merhaba' });
      expect(r2.statusCode).toBe(200);
      const r3 = await gonder({ eylem: 'ses', seviye: 30 });
      expect(r3.statusCode).toBe(200);
      expect(r3.json()).toMatchObject({ ok: true, seviye: 30, sessiz: false });
      expect(cagrilar).toHaveLength(3);
      const log = gunlukOku();
      expect(log).toContain('· bilgisayar · pencereler · - · tamam (1 pencere)');
      expect(log).toContain('· bilgisayar · yaz · Adsız - Not Defteri · tamam');
      expect(log).toContain('· bilgisayar · ses · sistem · tamam (%30)');
    } finally {
      await app.close();
    }
  });

  it('iş asistanı modunda operatör kodu doğrulanmadan bilgisayar UIA isteğini 403 ile engeller', async () => {
    const { app, gonder, cagrilar, kimlik } = kur({ kodlu: true });
    try {
      expect((await gonder({ eylem: 'pencereler' })).statusCode).toBe(403);
      expect(cagrilar).toHaveLength(0);
      kimlik.kodDogrula('Alex', '4821');
      expect((await gonder({ eylem: 'pencereler' })).statusCode).toBe(200);
      expect(cagrilar).toHaveLength(1);
    } finally {
      await app.close();
    }
  });
});

describe('Nova bilgisayar araç tanımı ve sistem talimatı', () => {
  it('bilgisayar aracı ses ve UIA eylemlerini, sistem talimatı Nova için kesin yönlendirmeyi içerir', () => {
    const arac = bilgisayarAracTanimiOlustur();
    expect(arac?.parameters?.properties?.eylem?.enum).toEqual([...BILGISAYAR_KATALOG_ADLARI]);
    for (const temel of ['ses', 'ekran', 'pencereler', 'incele', 'tikla', 'yaz', 'tus', 'dosya_bul_ac', 'ayar_degistir']) {
      expect(arac?.parameters?.properties?.eylem?.enum).toContain(temel);
    }
    expect(arac?.parameters?.properties?.seviye).toBeDefined();
    for (const talimat of [ALICE_SISTEM_TALIMATI, aliceSistemTalimatiOlustur('Nova')]) {
      expect(talimat).toContain('Güvenli adımları izin sormadan at');
      const karakter = talimat.length + JSON.stringify(ALICE_ARACLARI).length;
      expect(Math.round(karakter / 3.2)).toBeLessThan(6000);
    }
  });
});
