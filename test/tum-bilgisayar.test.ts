import { serbestOkumaMi } from '../src/server/klasor.ts';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Durum } from '../src/shared/model.ts';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { AliceEkleri } from '../src/server/alice-ek.ts';
import { AliceKasasi } from '../src/server/alice-kasa.ts';
import { apiKaydet } from '../src/server/api.ts';
import { BilgisayarKatalogServisi, dosyaSorgusuAyristir, yerelDosyaAra } from '../src/server/bilgisayar-katalog.ts';
import { GENEL_KLASOR, projeKartlariOlustur } from '../src/server/proje.ts';

// Kart etiketi örneği şerit süzgecine takılmadan gerçek kurulum yolunu temsil eder.
vi.mock('../src/server/config.ts', async (oku) => ({
  ...await oku<typeof import('../src/server/config.ts')>(),
  ROOT: process.platform === 'win32' ? 'C:/Nova-Test' : '/opt/nova-test',
}));

describe('Nova yerel arama ve projesiz iş', () => {
  let kok: string, ev: string, disk: string, dogru: string, yanlis: string, genel: string;
  let app: ReturnType<typeof Fastify>;
  let onay: AliceOnayMerkezi;
  const baslat = vi.fn((_p: string, _m: string) => ({ id: 'deneme' }));
  const arama = () => ({ evKlasoru: ev, projeKokleri: [], diskKokleri: [disk] });
  const oku = (yol: string, tur = 'dosya') => app.inject({ method: 'GET', url: '/api/' + tur + '?' + new URLSearchParams({ yol }) });
  const komut = (alanlar: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/komut',
    payload: { metin: 'Kuralları incele', kaynak: 'alice', ...alanlar } });

  beforeEach(() => {
    kok = mkdtempSync(path.join(process.cwd(), 'test-nova-'));
    ev = path.join(kok, 'ev');
    disk = path.join(kok, 'disk');
    genel = path.join(kok, 'data', 'genel');
    dogru = path.join(disk, 'Medya Arsivi ve Sosyal Medya Videolar', 'OrnekMarka Logo ve Videolar');
    yanlis = path.join(disk, 'Projeler', 'Ornek Marka Logo ve Videolar');
    mkdirSync(dogru, { recursive: true });
    mkdirSync(path.join(ev, 'Videos'), { recursive: true });
    writeFileSync(path.join(dogru, 'Kurallar.md'), 'örnek kural');
    app = Fastify();
    baslat.mockClear();
    onay = new AliceOnayMerkezi(() => {});
    apiKaydet(app, {
      aramaKokleri: arama(), genelKlasor: () => genel, aliceOnaylari: onay,
      durumOku: () => ({ isler: [], projeler: [] }) as unknown as Durum,
      komutBaslat: baslat, envanterOku: async () => [], isVarMi: () => false, raporOku: () => undefined,
      mesajGonder() {}, cevapla() {}, kapat() {}, async durdur() {},
    });
  });

  afterEach(async () => {
    onay.kapat();
    await app.close();
    rmSync(kok, { recursive: true, force: true, maxRetries: 10 });
  });

  it.each(['ornek marka ve logolar', 'Ornek Marka Logo ve Videolar', 'ORNEK-MARKA logolar klasörü', 'OrnekMarka logo'])('%s', async sorgu => {
    const servis = new BilgisayarKatalogServisi(arama());
    const sonuc = await servis.calistir({ eylem: 'dosya_bul', sorgu });
    expect(dosyaSorgusuAyristir(sorgu).kok).toBeUndefined();
    expect(sonuc.bulunanlar).toMatchObject([{ tur: 'klasor', yol: dogru, klasor: dogru }]);
  });

  it('açık kökü önce dener, bulamazsa tüm disklere döner ve bulunan klasörü açar', async () => {
    const psCalistir = vi.fn(async () => ({ ok: true }));
    const servis = new BilgisayarKatalogServisi({ ...arama(), platform: 'win32', psCalistir });
    const sorgu = 'Videolar klasöründe Ornek Marka logolar';
    expect(dosyaSorgusuAyristir(sorgu).kok).toBe('videolar');
    const sonuc = await servis.calistir({ eylem: 'dosya_bul_ac', sorgu });
    expect(sonuc.acilan).toMatchObject({ yol: dogru });
    expect(psCalistir).toHaveBeenCalledWith({ eylem: 'ac', hedef: dogru }, expect.any(Number));
  });

  it('kayıtlı proje adını disklerden önce çözer', async () => {
    const servis = new BilgisayarKatalogServisi({ ...arama(), projelerOku: () => [{ ad: 'Kıyı Tasarım', yol: dogru }] });
    const sonuc = await servis.calistir({ eylem: 'dosya_bul', sorgu: 'kiyitasarim' });
    expect(sonuc.bulunanlar).toMatchObject([{ yol: dogru }]);
    expect(sonuc.arananYerler).not.toContain(disk);
  });

  it('sistem klasörlerini, bağlantıları ve gizli yolları izlemez, süreyi sınırlar', async () => {
    for (const ad of ['Windows', 'Program Files (x86)', 'ProgramData', 'AppData', 'node_modules', '.git', '$Recycle.Bin', 'System Volume Information']) {
      mkdirSync(path.join(disk, ad, 'DenemeKaydi'), { recursive: true });
    }
    symlinkSync(dogru, path.join(disk, 'DenemeKaydi'), process.platform === 'win32' ? 'junction' : 'dir');
    const sonuc = await yerelDosyaAra({ ...arama(), sorgu: 'deneme kaydı' });
    expect(sonuc.bulunanlar).toEqual([]);
    expect((await yerelDosyaAra({ ...arama(), sorgu: 'ornek', zamanAsimiMs: 0 })).zamanAsimi).toBe(true);
  });

  it.runIf(process.platform === 'win32')('eksik klasörü hem listede hem okunan dosyanın üstünde düzeltir', async () => {
    writeFileSync(path.join(disk, 'Kurallar.md'), 'yanlış proje');
    expect((await oku(yanlis, 'klasor')).json()).toMatchObject({ duzeltilenYol: dogru, ogeler: [{ ad: 'Kurallar.md' }] });
    expect((await oku(path.join(yanlis, 'Kurallar.md'))).json()).toMatchObject({
      icerik: 'örnek kural', duzeltilenYol: path.join(dogru, 'Kurallar.md'),
    });
  });

  it('kısaltılmış klasör adını düzeltir ve var olmayan dosya için başka proje seçmez', async () => {
    const kisa = path.join(disk, 'Ornek Marka Logolar');
    expect((await komut({ proje: kisa })).json().ekip.proje).toBe(dogru);
    writeFileSync(path.join(disk, 'Eksik.md'), 'başka proje');
    expect((await komut({ baglam: [path.join(yanlis, 'Eksik.md')], kaynak: 'panel' })).statusCode).toBe(404);
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it('şifre adlı ekleri ve kasa kayıtlarını okumaz', async () => {
    const kasa = new AliceKasasi(dogru);
    writeFileSync(path.join(dogru, 'ŞİFRELER.md'), 'sızmamalı');
    expect(kasa.ara('sızmamalı')).toEqual([]);
    const ekler = new AliceEkleri(kasa);
    await expect(ekler.dosyaEkle({ ad: 'parola.txt', akis: Readable.from(['gizli']) })).rejects.toMatchObject({ durumKodu: 403 });
  });

  it.each(['proje', 'klasor'])('uydurma %s yolunu, talimatı ve bağlamı düzeltir', async alan => {
    const sonuc = await komut({ [alan]: yanlis, baglam: [yanlis], metin: 'Kuralları incele ' + yanlis });
    expect(sonuc.json().ekip).toMatchObject({ proje: dogru, baglam: [dogru], duzeltilenYollar: [dogru] });
    expect(baslat.mock.calls[0]?.[0]).toBe(dogru);
    expect(baslat.mock.calls[0]?.[1]).not.toContain(yanlis);
  });

  it('yalnız bağlamdaki yanlış yolu bulur, belirsizse adayları döndürür', async () => {
    expect((await komut({ baglam: [yanlis] })).json().ekip.baglam).toEqual([dogru]);
    const ikinci = path.join(disk, 'İkinci', path.basename(dogru));
    mkdirSync(ikinci, { recursive: true });
    const sonuc = await komut({ baglam: [yanlis], kaynak: 'panel' });
    expect(sonuc.statusCode).toBe(409);
    expect(sonuc.json().adaylar.sort()).toEqual([dogru, ikinci].sort());
    expect(baslat).toHaveBeenCalledTimes(1);
  });

  it('sonuç yoksa bakılan yerleri bildirir, erişim mazereti üretmez', async () => {
    const sonuc = await komut({ baglam: [path.join(disk, 'OlmayanKayıt')], kaynak: 'panel' });
    expect(sonuc.statusCode).toBe(404);
    expect(sonuc.json().hata).toContain(disk);
    expect(sonuc.json().hata).not.toMatch(/izin/i);
    expect(baslat).not.toHaveBeenCalled();
  });

  it('Nova yolu bulamazsa iş yine başlar, aramayı ekip sürdürür', async () => {
    const uydurma = path.join(disk, 'OlmayanKayıt');
    for (const alan of [{ baglam: [uydurma] }, { proje: uydurma }]) {
      baslat.mockClear();
      const sonuc = await komut(alan);
      expect(sonuc.statusCode).toBe(200);
      expect(sonuc.json().ekip.proje).toBe('Tüm bilgisayar');
      expect(baslat.mock.calls[0]![1]).toContain('Kuralları incele');
      expect(baslat.mock.calls[0]![1]).toContain('Doğrusunu bütün diskte sen ara');
    }
  });

  it('klasörsüz işte okuma kart sormaz; gizli dosya, içerik araması ve komut sorar', () => {
    const dosya = fileURLToPath(new URL('../README.md', import.meta.url));
    const klasor = path.dirname(dosya);
    const izin = (arac: string, girdi: Record<string, unknown>) => serbestOkumaMi(arac, girdi, klasor);
    if (process.platform === 'win32') {
      expect(izin('Read', { file_path: dosya })).toBe(true);
      expect(izin('Glob', { pattern: '**/*.md', path: klasor })).toBe(true);
    }
    expect(izin('Read', { file_path: path.join(klasor, '.env') })).toBe(false);
    expect(izin('Read', { file_path: path.join(klasor, 'Şifrelerim.txt') })).toBe(false);
    expect(izin('Grep', { pattern: 'a', path: klasor, output_mode: 'content' })).toBe(false);
    expect(izin('Read', { file_path: 'C:\\Windows\\win.ini' })).toBe(false);
    expect(izin('Write', { file_path: dosya })).toBe(false);
    expect(izin('Bash', { command: 'dir' })).toBe(false);
  });

  it('şifre dosyalarını okuma, açma, arama ve bağlamdan dışlar', async () => {
    const psCalistir = vi.fn(async () => ({ ok: true }));
    const servis = new BilgisayarKatalogServisi({ ...arama(), platform: 'win32', psCalistir, projeKokleri: [dogru] });
    for (const ad of ['Şifrelerim.txt', 'bu da sfreler.txt', 'passwrd.txt', 'sifre.txt', 'Parola.txt', 'PASSWORD.txt', 'passwd.txt', 'id_rsa', '.env']) {
      const yol = path.join(dogru, ad);
      writeFileSync(yol, 'gizli');
      expect((await oku(yol)).statusCode).toBe(403);
      expect((await komut({ baglam: [yol] })).statusCode).toBe(400);
      await expect(servis.calistir({ eylem: 'ac', hedef: yol })).rejects.toThrow();
    }
    expect((await servis.calistir({ eylem: 'dosya_bul_ac', sorgu: 'txt' })).ok).toBe(false);
    expect(psCalistir).not.toHaveBeenCalled();
    expect(baslat).not.toHaveBeenCalled();
  });

  it.each([{}, { proje: '' }])('projesiz komut genel klasörü açar ve işçiye kapsamı bildirir (%j)', async alan => {
    const sonuc = await komut(alan);
    expect(sonuc.json().ekip.proje).toBe('Tüm bilgisayar');
    expect(existsSync(genel)).toBe(true);
    expect(baslat.mock.calls[0]?.[0]).toBe(genel);
    expect(baslat.mock.calls[0]?.[1]).toContain('Belirli klasör seçilmedi. Bütün bilgisayarda arayıp tam yolla çalışabilirsin. Aramada Glob, okumada Read kullan; bunlar onay istemez, terminal komutu her seferinde operatöre sorulur. Şifre ve anahtar dosyalarını açma.');
    expect(projeKartlariOlustur([GENEL_KLASOR], [], () => true).projeKartlari[0]?.ad).toBe('Tüm bilgisayar');
  });

  it('projesiz onayda yalnız kart kabul edilince genel klasörde başlar', async () => {
    const istek = await app.inject({ method: 'POST', url: '/api/alice/onay-iste',
      payload: { islem: 'İncele', ozet: 'Kurallar', talimat: 'Kuralları incele', proje: '' } });
    expect(istek.statusCode).toBe(200);
    expect(existsSync(genel)).toBe(false);
    expect(baslat).not.toHaveBeenCalled();
    const sonuc = await app.inject({ method: 'POST', url: '/api/alice/onay',
      payload: { onayId: istek.json().onayId, karar: 'evet', kaynak: 'kart' } });
    expect(sonuc.json().isId).toBe('deneme');
    expect(baslat.mock.calls[0]?.[0]).toBe(genel);
    expect(baslat.mock.calls[0]?.[1]).toContain('Belirli klasör seçilmedi. Bütün bilgisayarda arayıp tam yolla çalışabilirsin. Aramada Glob, okumada Read kullan; bunlar onay istemez, terminal komutu her seferinde operatöre sorulur. Şifre ve anahtar dosyalarını açma.');
  });
});
