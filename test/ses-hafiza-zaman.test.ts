import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { aliceKisitlariOlustur } from '../src/server/alice.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { AliceKasasi } from '../src/server/alice-kasa.ts';
import { AliceEkleri } from '../src/server/alice-ek.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { aracGunluguneYaz, BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { zamanliBekleyenVarMi } from '../src/server/bosta.ts';
import { kaliciHassasTemizle } from '../src/server/kalici-temiz.ts';
import { Merkez, rapor } from '../src/server/merkez.ts';
import { YerelKomutlar } from '../src/server/yerel-komut.ts';
import { YerelModel } from '../src/server/yerel-model.ts';
import { createGuard } from '../src/server/security.ts';
import type { Durum } from '../src/shared/model.ts';

const klasorler: string[] = [];
const gecici = () => { const k = mkdtempSync(path.join(os.tmpdir(), 'nova-zaman-')); klasorler.push(k); return k; };
afterEach(() => { vi.useRealTimers(); for (const k of klasorler.splice(0)) rmSync(k, { recursive: true, force: true }); });
const anahtar = Buffer.alloc(32, 3);
// Hepsi uydurma. Yazılmaması gereken parça ikinci sırada.
const GIZLI: [string, string][] = [
  ['Şifresi elma123', 'elma123'], ['Wi-Fi parolası elma123', 'elma123'], ['Panele gir, şifre: elma123 ile dene', 'elma123'],
  ['şifre olarak elma123 yaz', 'elma123'], ['Modemin şifresi karpuz', 'karpuz'], ['elma123 şifresiyle giriyor', 'elma123'],
  ['TC numarası 10000000146', '10000000146'], ['Ali 100 000 001 46', '100 000 001 46'],
  ['Kapı kodu 4512', '4512'], ['pin 4512', '4512'], ["PIN'i 4512", '4512'], ['kasanın kodu: 45-12', '45-12'],
  ['sifre-elma123', 'elma123'], ['şifrem gizliparola', 'gizliparola'],
  ['Kapının şifresi 45 12', '45 12'], ['pin 4 5 1 2', '4 5 1 2'],
];
const MASUM = ['sifre-sifirlama.md dosyası', 'pin-kodu-ekrani2.tsx dosyası', 'Şifre gizli kalsın', 'Şifre sıfırlama sayfası eklendi', 'Şifresini unuttu, yenileme bağlantısı gönder', 'Ali 05321234567', 'Hata kodu 404 düzeldi',
  'Posta kodu 34000', 'Arabanın anahtarı çekmecede', 'Pinterest 2026 panosu', 'Sipariş 12345678901 kargoda', 'Kodu 3 dosyaya böldük', 'Kodu 1200 satırdan 300 satıra indirdim', 'Şifre en az 8 karakter olmalı', 'Giriş şifresi güncellendi', 'ping 1000 ms'];

describe('kalıcı yerlere gizli bilgi yazılmaz', () => {
  it.each(GIZLI)('%s', (metin, gizli) => {
    expect(kaliciHassasTemizle(metin)).not.toContain(gizli);
    const k = gecici();
    expect(() => new HafizaDeposu(path.join(k, 'h.json'), undefined, () => anahtar).ekle(metin)).toThrow(/Hassas/);
    expect(() => new HatirlatmaDeposu(path.join(k, 'r.json')).ekle(metin, '18:00')).toThrow(/Hassas/);
    const kasa = new AliceKasasi(path.join(k, 'kasa'));
    expect(() => kasa.notYaz({ baslik: 'not', metin })).toThrow(/Gizli/);
    expect(() => kasa.notYaz({ baslik: metin.slice(0, 90), metin: 'x' })).toThrow(/Gizli/);
    kasa.isleriBesle([]);
    kasa.isleriBesle([{ id: 'a', ajan: 'claude', tur: 'baskan', model: 'opus', rol: 'kod', gorev: metin, proje: 'web', durum: 'hata', basladi: '', ozet: metin } as never]);
    const gunluk = path.join(k, 'g.jsonl');
    aracGunluguneYaz({ arac: 'kasa', arguman: JSON.stringify({ metin }), durum: 'tamam' }, gunluk);
    const hepsi = readFileSync(gunluk, 'utf8') + (readdirSync(k, { recursive: true, withFileTypes: true })
      .map((d) => d.name + (d.isFile() ? readFileSync(path.join(d.parentPath, d.name), 'utf8') : '')).join('\n'));
    expect(hepsi).not.toContain(gizli);
  });
  it.each(MASUM)('dokunmaz: %s', (metin) => { expect(kaliciHassasTemizle(metin)).toBe(metin); });
  it('ek notu ve dosya adı da temizlenir; temizlenmiş metin ikinci geçişte değişmez', async () => {
    const k = gecici();
    const { Readable } = await import('node:stream');
    await new AliceEkleri(new AliceKasasi(k)).dosyaEkle({ ad: 'Kapı kodu 4512.txt', akis: Readable.from([Buffer.from('Modem şifresi elma123')]) });
    expect(readdirSync(k, { recursive: true, withFileTypes: true }).map((d) => d.name + (d.isFile() ? readFileSync(path.join(d.parentPath, d.name), 'utf8') : '')).join()).not.toMatch(/elma123|4512/);
    for (const [m] of GIZLI) expect(kaliciHassasTemizle(kaliciHassasTemizle(m))).toBe(kaliciHassasTemizle(m));
  });
  it('anahtar ve IBAN hatırlatmaya, zamanlayıcıya, dosya adına ve eski araç adıyla günlüğe yazılmaz', async () => {
    const k = gecici();
    const gizliler = ['sk-ant-api03-' + 'ab12'.repeat(8), 'TR330006100519786457841326'];
    const depo = new HatirlatmaDeposu(path.join(k, 'r.json'));
    for (const g of gizliler) expect(() => depo.ekle('Not ' + g, '18:00')).toThrow(/Hassas/);
    depo.ekle('ali@ornek.com adresine yaz', '18:00');
    const { Readable } = await import('node:stream');
    await new AliceEkleri(new AliceKasasi(path.join(k, 'kasa'))).dosyaEkle({ ad: gizliler[0] + '.txt', akis: Readable.from([Buffer.from('x')]) });
    const gunluk = path.join(k, 'g.jsonl');
    aracGunluguneYaz({ arac: 'hafiza_ekle', arguman: '{"not":"Annemin doğum günü 3 Mayıs"}', durum: 'tamam' }, gunluk);
    const hepsi = readdirSync(k, { recursive: true, withFileTypes: true }).map((d) => d.name + (d.isFile() ? readFileSync(path.join(d.parentPath, d.name), 'utf8') : '')).join('\n');
    for (const g of gizliler) expect(hepsi).not.toContain(g);
    expect(hepsi).not.toContain('Annemin');
  });
  it('kişisel notun içeriği araç günlüğüne yazılmaz', () => {
    const f = path.join(gecici(), 'g.jsonl');
    aracGunluguneYaz({ arac: 'hafiza', arguman: JSON.stringify({ eylem: 'ekle', not: 'Kahveyi sade içer' }), durum: 'tamam' }, f);
    expect(readFileSync(f, 'utf8')).not.toContain('Kahveyi');
    expect(readFileSync(f, 'utf8')).toContain('hafiza');
  });
});

describe('kişisel hafıza açılamıyorsa üstüne yazılmaz', () => {
  it.each([['başka anahtar', () => Buffer.alloc(32, 9)], ['anahtar yok', () => undefined]])('%s', (_ad, oku) => {
    const f = path.join(gecici(), 'h.json');
    new HafizaDeposu(f, undefined, () => anahtar).ekle('Kahveyi sade içer');
    const once = readFileSync(f, 'utf8');
    const bozuk = new HafizaDeposu(f, undefined, oku);
    expect(() => bozuk.listele()).toThrow(/okunamadı/);
    expect(() => bozuk.ekle('yeni not')).toThrow(/okunamadı/);
    expect(bozuk.metin()).toMatch(/okunamıyor/);
    expect(readFileSync(f, 'utf8')).toBe(once);
  });
  it('not tarihi yerel güne göre yazılır', () => {
    const h = new HafizaDeposu(path.join(gecici(), 'h.json'), () => new Date(2026, 11, 31, 0, 30), () => anahtar);
    expect(h.ekle('gece notu').tarih).toBe('2026-12-31');
  });
});

it('oturum talimatında yerel tarih, gün, saat ve saat dilimi vardır', () => {
  const m = JSON.stringify(aliceKisitlariOlustur({ simdi: new Date(2026, 11, 30, 17, 5) }).config.liveConnectConstraints?.config?.systemInstruction);
  expect(m).toMatch(/Şu an: 30 Aralık 2026 Çarşamba 17:05 \([^)]*UTC[+-]\d\d:\d\d\)/);
});

it('internetsiz Nova sonradan yapacağına söz vermez', async () => {
  let govde = '';
  const model = new YerelModel({ getir: (async (_u: unknown, a?: { body?: string }) => { govde = a?.body ?? ''; return Response.json({ message: { content: 'tamam' } }); }) as never });
  await model.sohbet('siteyi güncelle');
  expect(govde).not.toMatch(/internet gelince yapacağını/);
  expect(govde).toMatch(/yeniden iste/);
});

const saat = 3_600_000;
function merkez() {
  const d = { t: '', sayac: { claude: 0, gpt: 0, neon: 0 }, limitler: {}, isler: [], projeler: ['web'], projeKartlari: [], bekleyenler: [], uyarilar: [], aliceOnaylari: [] } as unknown as Durum;
  let n = 0;
  const m = new Merkez(':memory:', { durum: () => d, izin: (p) => p, baslat: () => `o${++n}` }, false, 'UTC');
  return { d, m, plan: () => m.uygula({ eylem: 'oku' }).planlar[0]! };
}
const tur = (id: string, t: number, turSonucu?: 'tamam' | 'hata', ek = {}) => ({
  id, ajan: 'claude', tur: 'baskan', model: 'opus', rol: 'yonetim', gorev: 'Gece denetimi', proje: 'web', durum: 'bekliyor',
  basladi: new Date(t).toISOString(), sonHareket: new Date(t + 60_000).toISOString(),
  etkinlik: [{ id: 'e', t: '', tur: 'sonuc', metin: 'tur bitti, 3 sn', ...(turSonucu ? { turSonucu } : {}) }], ...ek,
}) as unknown as Durum['isler'][number];

describe('zamanlanmış işler ve brifing', () => {
  it('hata sonucuyla biten tur hata sayılır, 3. kezde durur; başarılı tur sayacı sıfırlar', () => {
    const { d, m, plan } = merkez();
    const g = Date.UTC(2026, 2, 9, 9);
    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Gece denetimi', onay: true }, g - saat);
    const sonuclar = ['hata', 'tamam', 'hata', 'hata', 'hata'] as const;
    const sayac: number[] = [];
    sonuclar.forEach((s, i) => {
      const t = g + i * 24 * saat;
      m.kontrol(t); d.isler.push(tur(`o${i + 1}`, t, s)); m.kontrol(t + 120_000); m.kontrol(t + 180_000);
      sayac.push(plan().ardisikHata);
    });
    expect(sayac).toEqual([1, 0, 1, 2, 3]);
    expect(plan()).toMatchObject({ duraklat: true, sonSonuc: 'Hata' });
    m.kapat();
  });
  it('turu biten Claude işi brifingde görünür; hatalı tur ve kota sorunludur, karar bekleyen biten sayılmaz', () => {
    const { d, m } = merkez();
    const an = Date.UTC(2026, 2, 9, 9);
    d.isler = [tur('a', an - saat, 'tamam', { gorev: 'Menü sayfası' }), tur('b', an - saat, 'hata', { gorev: 'Giriş hatası' }),
      tur('c', an - 48 * saat, 'tamam', { gorev: 'Eski iş' }), tur('e', an - saat, 'tamam', { gorev: 'Sorulu iş', soru: { id: 's' } }),
      tur('k', an - saat, undefined, { gorev: 'Kotada kalan', durum: 'kota', bitti: new Date(an - saat).toISOString() })];
    const r = rapor(d, an, [], 'UTC');
    expect(r).toContain('Son 24 saatte turu biten (1): Menü sayfası');
    expect(r).toContain('Son 24 saatte sorunlu (2): Giriş hatası, Kotada kalan');
    expect(r).not.toContain('Eski iş'); expect(r).not.toContain('Sorulu iş');
    m.kapat();
  });

  it('bitti alanı olmayan yarıda ve kotada kalmış panel işleri brifingde sorunlu sayılır (bulgu 18b)', () => {
    const { d, m } = merkez();
    const an = Date.UTC(2026, 2, 9, 9);
    d.isler = [
      tur('y1', an - saat, undefined, { gorev: 'Yarıda kalan iş', durum: 'yarida', bitti: undefined }),
      tur('k1', an - 2 * saat, undefined, { gorev: 'Kotadaki panel işi', durum: 'kota', bitti: undefined }),
      tur('y-eski', an - 48 * saat, undefined, { gorev: 'Eski yarıda iş', durum: 'yarida', bitti: undefined }),
    ];
    const r = rapor(d, an, [], 'UTC');
    expect(r).toContain('Son 24 saatte sorunlu (2): Yarıda kalan iş, Kotadaki panel işi');
    expect(r).not.toContain('Eski yarıda iş');
    m.kapat();
  });
  it('bekleyen plan, hatırlatma ya da zamanlayıcı varken sunucu boşta kapanmaz', async () => {
    const k = gecici();
    const { m } = merkez();
    const hatirlatmalar = new HatirlatmaDeposu(path.join(k, 'r.json'));
    const katalog = new BilgisayarKatalogServisi({ platform: 'win32' });
    const var_ = () => zamanliBekleyenVarMi(m, hatirlatmalar, katalog);
    expect(var_()).toBe(false);
    m.uygula({ eylem: 'gunluk', saat: '09:00' }); expect(var_()).toBe(true);
    const id = m.uygula({ eylem: 'oku' }).planlar[0]!.id;
    m.uygula({ eylem: 'duraklat', id, duraklat: true }); expect(var_()).toBe(false);
    const h = hatirlatmalar.ekle('annemi ara', '18:00'); expect(var_()).toBe(true);
    hatirlatmalar.sil(h.id); expect(var_()).toBe(false);
    await katalog.calistir({ eylem: 'zamanlayici', dakika: 5 }); expect(var_()).toBe(true);
    katalog.kapat(); m.kapat();
  });
  it('zamanlayıcı sunucu yeniden başlayınca kaybolmaz, bir kez çalar', async () => {
    vi.useFakeTimers();
    const zamanlayiciDosyasi = path.join(gecici(), 'z.json');
    const kur = () => new BilgisayarKatalogServisi({ platform: 'win32', zamanlayiciDosyasi });
    const ilk = kur();
    await ilk.calistir({ eylem: 'zamanlayici', dakika: 1, etiket: 'Çay' });
    await ilk.calistir({ eylem: 'zamanlayici', dakika: 5, etiket: 'Fırın' });
    ilk.kapat();
    vi.advanceTimersByTime(120_000);
    const iki = kur();
    expect(iki.zamanlayiciVade().gelenler.map((z) => z.etiket)).toEqual(['Çay']);
    vi.advanceTimersByTime(181_000);
    iki.kapat(); // dolmuş ama henüz gösterilmemiş
    const uc = kur();
    expect(uc.zamanlayiciVade().gelenler.map((z) => z.etiket)).toEqual(['Fırın']);
    expect(uc.zamanlayiciVade().gelenler).toEqual([]);
    uc.kapat();
    writeFileSync(zamanlayiciDosyasi, 'bozuk');
    expect(() => kur().kapat()).not.toThrow();
  });
});

describe('panel uçları', () => {
  function kur(bag: Record<string, unknown>) {
    const app = Fastify(); const guard = createGuard(4546);
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, { envanterOku: async () => [], durumOku: () => ({ isler: [] }), raporOku: () => undefined, isVarMi: () => false, komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {}, aliceGunluk: bag } as never);
    const iste = async (url: string, payload: object) => app.inject({ method: 'POST', url, payload, headers: { host: '127.0.0.1:4546', origin: 'http://127.0.0.1:4546', 'x-orkestra-token': guard.token } });
    return { app, iste };
  }
  it('"sesi kapat" aç/kapa tuşu değil, kesin sessize almadır', async () => {
    const calistir = vi.fn(async (g: { eylem?: string }) => ({ ok: true, mesaj: 'Sessize aldım.', ...g }));
    const { app, iste } = kur({ yerel: new YerelKomutlar({ platform: 'win32', calistir: async () => { throw new Error('tuş basıldı'); } }), bilgisayarKatalog: { calistir, zamanlayiciVade: () => ({ gelenler: [], bekleyenler: [] }) } });
    for (const [metin, sessiz] of [['sesi kapat', true], ['sessize al', true], ['sesi aç sessizden', false]] as const) {
      expect((await iste('/api/alice/yerel', { metin })).json()).toMatchObject({ yerel: true, ok: true });
      expect(calistir.mock.lastCall?.[0]).toEqual({ eylem: 'ses', sessiz });
    }
    await app.close();
  });
  it('hafıza okunamazsa pencere hatırlatmaları yine gösterir ve nedeni söyler; bekleyen sayısı verilir', async () => {
    const k = gecici();
    new HafizaDeposu(path.join(k, 'h.json'), undefined, () => anahtar).ekle('Kahve');
    const { app, iste } = kur({ hafiza: new HafizaDeposu(path.join(k, 'h.json'), undefined, () => Buffer.alloc(32, 9)), hatirlatmalar: new HatirlatmaDeposu(path.join(k, 'r.json')) });
    await iste('/api/alice/hatirlatma', { islem: 'ekle', metin: 'annemi ara', zaman: '18:00' });
    const v = await iste('/api/alice/hafiza', { islem: 'listele' });
    expect(v.statusCode).toBe(200);
    expect(v.json()).toMatchObject({ notlar: [], notHata: expect.stringMatching(/okunamadı/), hatirlatmalar: [{ metin: 'annemi ara' }] });
    expect((await iste('/api/alice/hatirlatma', { islem: 'listele' })).json().bekleyen).toBe(1);
    await app.close();
  });
});
