import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi, type PsBetikCalistir } from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUi, uiPencere } from '../src/server/bilgisayar-ui.ts';
import { aliceKlasorListele } from '../src/server/klasor.ts';

const normal = { ok: true, id: '23', pid: 42, baslik: 'Spotify', onde: true, tamEkran: false, buyuk: false, kucuk: false };
const tam = { ...normal, tamEkran: true };
function kur(psCalistir: PsBetikCalistir) {
  const tus = vi.fn(async () => ({ ok: true, hedef: uiPencere.getStore() }));
  const ui = new BilgisayarUi({ platform: 'win32', calistir: tus });
  const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir, ui, acilisBekleMs: 0 });
  return { servis, tus, pencere: (islem: string) => servis.calistir({ eylem: 'pencere', islem, pencere: 'Spotify' }) };
}

describe('Ölçülmemiş sonuç başarı sayılmaz', () => {
  it('başlatıcının başarılı olması veya pencerenin arkada kalması yeterli değil', async () => {
    const ac = { eylem: 'uygulama_ac', ad: 'League of Legends' };
    for (const yanit of [{ ok: true }, { ok: true, onde: false }, { ok: false, onde: false, kod: 'one_gelmedi' }]) {
      const sonuc = await kur(async () => yanit).servis.calistir(ac);
      expect(sonuc).toMatchObject({ ok: false, onde: false, kod: expect.any(String) });
      if (yanit.onde === false) expect(sonuc.mesaj).toContain('açık ama öne gelmedi');
    }
    expect(await kur(async () => ({ ok: true, onde: true, zatenAcik: true })).servis.calistir(ac))
      .toMatchObject({ ok: true, onde: true, mesaj: expect.stringContaining('önde') });
  });

  it('yanlış alana yazılan hedef sessizce düşmez: uygun alana geçer ya da hiçbir şey yapılmadan söylenir', async () => {
    const giden: Record<string, unknown>[] = [];
    const { servis } = kur(async (p) => { giden.push(p); return tam; });
    expect(await servis.calistir({ eylem: 'pencere', islem: 'tam_ekran', ad: 'Spotify' })).toMatchObject({ ok: true });
    expect(giden[0]).toMatchObject({ pencere: 'Spotify' });
    giden.length = 0;
    await expect(servis.calistir({ eylem: 'parlaklik', seviye: 40, pencere: 'Spotify' })).rejects.toThrow(/"pencere" alanı yok/);
    await expect(servis.calistir({ eylem: 'pencere', islem: 'cik', pencere: 'Spotify' })).rejects.toThrow(/^islem: /);
    expect(giden).toHaveLength(0);
  });

  it('"acik" yalnız temada aydınlıktır; Wi-Fi ve gece ışığında açar, kapatmaz', async () => {
    const giden: unknown[] = [];
    const { servis } = kur(async (p) => { giden.push([p.ayar, p.deger]); return { ok: true, onceki: 'kapali', yeni: 'acik' }; });
    for (const [ayar, deger] of [['wifi', 'acik'], ['gece_isigi', 'acik'], ['wifi', 'kapat'], ['karanlik_tema', 'acik']]) await servis.calistir({ eylem: 'ayar_degistir', ayar, deger });
    expect(giden).toEqual([['wifi', 'ac'], ['gece_isigi', 'ac'], ['wifi', 'kapat'], ['karanlik_tema', 'acik']]);
  });

  it('tam ekran isteği zaten tam ekrandaki pencereye F11 göndermez', async () => {
    const { pencere, tus } = kur(async () => tam);
    expect(await pencere('tam_ekran')).toMatchObject({ ok: true, tamEkran: true });
    expect(tus).not.toHaveBeenCalled();
  });

  it('tam ekrana geçişte F11 sonrası başka sürecin sonucunu kabul etmez', async () => {
    for (const pid of [42, 99]) {
      const { pencere, tus } = kur(async p => p.sonra ? { ...tam, pid } : normal);
      expect(await pencere('tam_ekran')).toMatchObject({ ok: pid === normal.pid });
      expect(tus).toHaveBeenCalledTimes(1);
    }
  });

  it('gerçek başlık banka veya şifre penceresiyse tuş göndermeden durur', async () => {
    const banka = kur(async () => ({ ...normal, baslik: 'Banka - Google Chrome' }));
    expect(await banka.pencere('tam_ekran')).toMatchObject({ ok: false, onayGerekli: true });
    expect(banka.tus).not.toHaveBeenCalled();
    const sifre = kur(async () => ({ ...tam, baslik: 'Şifreler' }));
    await expect(sifre.pencere('geri_al')).rejects.toMatchObject({ kod: 'parola_reddedildi' });
    expect(sifre.tus).not.toHaveBeenCalled();
  });

  it('terminalde F11 onaysız gitmez', async () => {
    const calistir = vi.fn(async () => ({ denetim: true, kimlik: '23:42', surec: 'pwsh', pencere: 'Notlar' }));
    const ui = new BilgisayarUi({ platform: 'win32', calistir });
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async () => ({ ...normal, baslik: 'Notlar' }), ui });
    expect(await servis.calistir({ eylem: 'pencere', islem: 'tam_ekran' })).toMatchObject({ ok: false, onayGerekli: true, neden: 'terminal' });
    expect(calistir).toHaveBeenCalledTimes(1);
    expect(calistir).toHaveBeenCalledWith(expect.anything(), { denetle: true });
  });

  it('adlı geri_al aynı pencereye bir kez F11 gönderip çıkışı doğrular', async () => {
    const { pencere, tus } = kur(async p => p.sonra ? normal : tam);
    expect(await pencere('geri_al')).toMatchObject({ ok: true, tamEkran: false, buyuk: false });
    expect(tus).toHaveBeenCalledTimes(1);
    expect(tus).toHaveBeenCalledWith(expect.objectContaining({ kisayol: 'f11' }), expect.anything());
    expect((await tus.mock.results[0]!.value).hedef).toEqual({ pencereKimligi: '23:42' });
  });

  it.each(['geri_al', 'tam_ekran', 'kucult', 'buyut', 'odakla', 'kapat', 'yan_yana_sol', 'yan_yana_sag', 'ekrani_bol', 'yeni_sekme'])(
    '%s etkisiz kalırsa oldu demez', async islem => {
      const { pencere } = kur(async () => islem === 'geri_al' ? tam : { ...normal, onde: false });
      expect(await pencere(islem)).toMatchObject({ ok: false, kod: expect.any(String) });
    });

  it('panel aramasında Türkçe harf, boşluk ve tire farkını yok sayar', async () => {
    const kok = mkdtempSync(path.resolve('sonuc-'));
    try {
      mkdirSync(path.join(kok, 'isletme-listesi'));
      const bul = async (ara: string) => (await aliceKlasorListele(kok, kok, ara)).ogeler.map(o => o.ad);
      expect(await bul('İŞLETME-listesi')).toEqual(['isletme-listesi']);
      expect(await bul('isletme listesi')).toEqual(['isletme-listesi']);
      expect(await bul('İşletme   Listesi')).toEqual(['isletme-listesi']);
    } finally { rmSync(kok, { recursive: true, force: true }); }
  });
});
