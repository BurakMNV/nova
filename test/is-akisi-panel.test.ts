import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı modülünün tür dosyası yok.
import { TaslakDeposu, TASLAK_SURESI } from '../public/taslak-depo.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const parca = (bas: string, son: string) => {
  const i = app.indexOf(bas);
  expect(i, bas).toBeGreaterThan(-1);
  return app.slice(i, app.indexOf(son, i));
};

describe('taslak deposu', () => {
  const sahteDepo = () => {
    const v = new Map<string, string>();
    return { getItem: (k: string) => v.get(k) ?? null, setItem: (k: string, x: string) => void v.set(k, x) };
  };

  it('yenilemede metin durur, silinen ve şifre gibi görünen metin durmaz', () => {
    const depo = sahteDepo();
    const hassasMi = (m: string) => m.includes('şifre');
    const ilk = new TaslakDeposu({ depo, hassasMi });
    ilk.set('is:1', { metin: 'yarım yazı', ekler: [{}] });
    ilk.set('is:2', { metin: 'gitti' });
    ilk.delete('is:2');
    ilk.set('is:3', { metin: 'eski' });
    ilk.set('is:3', { metin: 'şifre: 1234' });
    expect(ilk.get('is:3').metin).toBe('şifre: 1234');
    const yeni = new TaslakDeposu({ depo, hassasMi });
    expect(yeni.get('is:1')).toEqual({ metin: 'yarım yazı' });
    expect(yeni.get('is:2')).toBeUndefined();
    expect(yeni.get('is:3')).toBeUndefined();
  });

  it('en çok 20 taslak 7 gün durur; iki sekme birbirini ezmez, bozuk ya da kapalı depo düşürmez', () => {
    const depo = sahteDepo();
    let simdi = 1_000;
    const a = new TaslakDeposu({ depo, simdi: () => simdi });
    const b = new TaslakDeposu({ depo, simdi: () => simdi });
    a.set('is:a', { metin: 'a' });
    b.set('is:b', { metin: 'b' });
    expect(new TaslakDeposu({ depo, simdi: () => simdi }).get('is:a')).toEqual({ metin: 'a' });
    for (let i = 0; i < 20; i++) { simdi++; a.set('is:' + i, { metin: String(i) }); }
    expect(new TaslakDeposu({ depo, simdi: () => simdi }).get('is:a')).toBeUndefined();
    expect(new TaslakDeposu({ depo, simdi: () => simdi }).get('is:0')).toBeDefined();
    simdi += TASLAK_SURESI;
    expect(new TaslakDeposu({ depo, simdi: () => simdi }).get('is:19')).toBeUndefined();
    depo.setItem('orkestra-taslaklar', '{bozuk');
    expect(new TaslakDeposu({ depo }).get('is:a')).toBeUndefined();
    const kapali = new TaslakDeposu({ depo: undefined });
    kapali.set('x', { metin: 'y' });
    expect(kapali.get('x')).toEqual({ metin: 'y' });
  });
});

function gonderKur({ hedef, dagit = 'manuel', yanit = { id: 'yeni' }, hazirAyar }: any = {}) {
  const istekler: any[] = [];
  const kutuAyar: any[] = [];
  const komutMetin = { value: 'formu düzelt', focus() {}, dispatchEvent() {} };
  const taslaklar = new Map([['yeni:P', { metin: komutMetin.value }]]);
  const kapsam: any = {
    komutMetin, taslaklar, taslakModelleri: new Map(), aktifTaslakAnahtari: 'yeni:P', yeniIsModu: true, sesliYeniIs: false,
    projeYolu: () => 'P', aliceyeGider: () => false, mesajHedefi: () => hedef, hedefAnahtari: () => 'yeni:P', demo: false,
    dagit: { value: dagit }, seciliProje: '', yaz() {}, modelKatalogKaydi: () => undefined, modelSor: async () => 'mevcut',
    kutu: { ekler: () => [], ayarlar: () => ({ mod: 'plan', model: 'claude-opus-5-6' }), kapat() {}, ekleriSil() {}, baglamlar: () => [], taslakAyarSec: (...a: any[]) => kutuAyar.push(a) },
    istek: async (yol: string, govde: any) => { istekler.push([yol, govde]); return yol === '/api/yonlendir' ? { tur: 'genel', model: 'claude-opus-5-6', ajan: 'claude' } : yanit; },
    islem: async (_d: any, _h: any, eylem: any, sonuc: any) => sonuc(await eylem()),
    $: () => ({}), komutHata: {}, hataGoster() {}, hataMesaji: (e: any) => e.message, aliceOnayKartinaGit: vi.fn(),
    durum: { isler: [] }, isiSec() {}, sohbetiSec: vi.fn(), oturumlar: { proje() {} }, sohbetiGoster() {}, taslakModeliniTemizle() {},
    kutuHedefiniYaz() {}, sohbet: { gorselKaydet() {} }, Event: class {},
  };
  const gonder = runInNewContext(parca('async function komutuGonder(', "document.addEventListener('keydown',") + '\nkomutuGonder', kapsam);
  if (hazirAyar) gonder.hazirAyar = hazirAyar;
  return { gonder, istekler, komutMetin, taslaklar, kutuAyar, kapsam };
}

describe('komut kutusu', () => {
  it('açık sohbet yokken gönderilen iş her zaman yeni iştir (elle modda da)', async () => {
    const { gonder, istekler } = gonderKur();
    await gonder();
    expect(istekler.at(-1)).toEqual(['/api/komut', expect.objectContaining({ yeniIs: true, metin: 'formu düzelt' })]);
    const devam = gonderKur({ hedef: { sessionId: 's1' } });
    await devam.gonder();
    expect(devam.istekler.at(-1)[1]).toMatchObject({ devam: 's1' });
    expect(devam.istekler.at(-1)[1].yeniIs).toBeUndefined();
  });

  it('kritik kart açılınca metin kutuda kalır, kart onaylanınca temizlenir', async () => {
    const { gonder, komutMetin, taslaklar } = gonderKur({ yanit: { onayId: 'k1' } });
    await gonder();
    expect(komutMetin.value).toBe('formu düzelt');
    expect(taslaklar.size).toBe(1);
    gonder.onayBekleyen.get('k1')({ id: 'yeni' });
    expect(komutMetin.value).toBe('');
    expect(taslaklar.size).toBe(0);
  });

  it('hazır ayarın çalışma modu yalnız o işin yönlendirmesine gider, izin modu sonra eskiye döner', async () => {
    const { gonder, istekler, kutuAyar } = gonderKur({ hazirAyar: { calismaModu: 'kalite', mod: 'plan', oncekiMod: 'acceptEdits' } });
    await gonder();
    expect(istekler[0]).toEqual(['/api/yonlendir', { metin: 'formu düzelt', proje: 'P', calismaModu: 'kalite' }]);
    expect(kutuAyar).toContainEqual(['mod', 'acceptEdits']);
    expect(gonder.hazirAyar).toBeUndefined();
    expect(istekler.some(([yol]) => yol === '/api/baskan')).toBe(false);
  });

  it('hazır ayar yeni iş kipine geçer, kutudaki yazıyı silmez, genel modu değiştirmez', () => {
    const komutMetin = { value: 'benim yazım', dispatchEvent() {}, focus() {} };
    const istek = vi.fn();
    const modeller = new Map();
    const kapsam: any = {
      yeniIsModu: false, projeSec() {}, taslakHedefiniGecir: vi.fn(), taslakModelleri: modeller, hedefAnahtari: () => 'yeni:P',
      isAyarlari: () => ({}), komutMetin, komutuGonder: {}, dagit: { value: 'otomatik' }, istek, taslagiKaydet() {}, metin: vi.fn(), $: () => ({}), Event: class {},
      kutu: { ayarlar: () => ({ mod: 'acceptEdits' }), ayarlariYaz() {}, taslakAyarSec: vi.fn(), modeller: () => [{ id: 'm1' }], baglamEkle() {} },
    };
    const kod = parca('  kutuyaKoy: (onizleme) => {', "const ekleDugmesi").trim().replace(/^kutuyaKoy: /, '').replace(/,\s*\}\);\s*$/, '');
    const koy = runInNewContext(`(${kod})`, kapsam);
    koy({ ayar: { ad: 'Kalite', yonerge: 'Yönerge metni', calismaModu: 'kalite', izinModu: 'plan', model: 'm1' } });
    expect(kapsam.yeniIsModu).toBe(true);
    expect(kapsam.taslakHedefiniGecir).toHaveBeenCalled();
    expect(komutMetin.value).toBe('benim yazım\n\nYönerge metni');
    expect(kapsam.dagit.value).toBe('otomatik');
    expect(istek).not.toHaveBeenCalled();
    expect(modeller.get('yeni:P')).toBe('m1');
    expect(kapsam.komutuGonder.hazirAyar).toEqual({ calismaModu: 'kalite', mod: 'plan', oncekiMod: 'acceptEdits' });
  });

  it('Durdur sıradakileri kutunun altına, kapalı işte o işin taslağına koyar', () => {
    const komutMetin = { value: 'yazıyordum', dispatchEvent() {} };
    const taslaklar = new Map<string, any>([['is:2', { metin: 'eski' }]]);
    const yenile = vi.fn();
    const koy = runInNewContext(parca('function siradakileriGeriKoy(', '\nfunction ') + '\nsiradakileriGeriKoy', {
      komutMetin, taslaklar, aktifTaslakAnahtari: 'is:1', sohbetSecimi: { isId: '1' }, sohbet: { yenile }, metin() {}, $: () => ({}), Event: class {},
    });
    koy('1', ['a', 'b']);
    expect(komutMetin.value).toBe('yazıyordum\n\na\n\nb');
    expect(yenile).toHaveBeenCalledOnce();
    koy('2', ['c']);
    expect(taslaklar.get('is:2').metin).toBe('eski\n\nc');
    koy('1', undefined);
    expect(yenile).toHaveBeenCalledOnce();
  });

  it('bulgu 13(a): iş kartı içindeki mesaj kutusu 202 onayId döndürünce onay kartına gider ve yazıyı silmez', async () => {
    const submitListeners: Array<(e: any) => void> = [];
    const mesajMetin = { value: 'veritabanını sil' };
    const satir: any = {
      veri: { id: 'is1', mesajAlir: true },
      mesaj: { addEventListener: (_t: string, fn: any) => submitListeners.push(fn) },
    };
    const aliceOnayKartinaGit = vi.fn();
    const komutuGonder: any = {};
    const kod = parca("  satir.mesaj.addEventListener('submit',", "\n  satir.eylemler = {};");
    runInNewContext(kod, {
      satir, mesajMetin, mesajGonder: {}, mesajHata: {},
      hedefAnahtari: () => 'is:is1', taslakModelleri: new Map(),
      isYolu: () => '/api/is/is1/mesaj',
      istek: async () => ({ onayId: 'o99' }),
      islem: async (_d: any, _h: any, eylem: any, sonuc: any) => sonuc(await eylem()),
      taslakModeliniTemizle: vi.fn(),
      aliceOnayKartinaGit,
      komutuGonder,
    });
    await submitListeners[0]!({ preventDefault() {} });
    expect(aliceOnayKartinaGit).toHaveBeenCalledWith('o99');
    expect(mesajMetin.value).toBe('veritabanını sil');
    komutuGonder.onayBekleyen?.get('o99')?.({ id: 'is1' });
    expect(mesajMetin.value).toBe('');
  });

  it('bulgu 19(c): hazır ayar kutu silinince veya hedef/proje değişince sıfırlanır, sonraki işe sızmaz', () => {
    const kutuAyar: any[] = [];
    const inputListeners: Array<() => void> = [];
    const komutMetin = {
      value: 'Yönerge metni',
      addEventListener: (_t: string, fn: () => void) => inputListeners.push(fn),
      dispatchEvent() {},
    };
    let aktifHedef = 'yeni:P1';
    const kapsam: any = {
      komutMetin,
      komutuGonder: { hazirAyar: { calismaModu: 'kalite', mod: 'plan', oncekiMod: 'acceptEdits' } },
      aktifTaslakAnahtari: 'yeni:P1',
      taslaklar: new Map(),
      hedefAnahtari: () => aktifHedef,
      mesajHedefi: () => undefined,
      projeYolu: () => 'P1',
      kutu: {
        ekler: () => [], baglamlar: () => [], ekleriAyarla() {}, baglamlariAyarla() {},
        ayarlar: () => ({ mod: 'plan' }),
        taslakAyarSec: (...a: any[]) => kutuAyar.push(a),
      },
      kutuHedefiniYaz() {},
      Event: class {},
    };
    const kod = parca('function taslagiKaydet(', '\nfunction siradakileriGeriKoy(')
      + '\n' + parca("komutMetin.addEventListener('input',", "\ndocument.querySelectorAll('.atla-baglanti')");
    runInNewContext(`${kod}\nthis.taslakHedefiniGecir = taslakHedefiniGecir;`, kapsam);

    // Kutu boşaltılınca hazirAyar sıfırlanır ve önceki izin modu geri gelir.
    komutMetin.value = '';
    inputListeners[0]!();
    expect(kapsam.komutuGonder.hazirAyar).toBeUndefined();
    expect(kutuAyar).toContainEqual(['mod', 'acceptEdits']);

    // Proje / hedef değişince de hazirAyar sıfırlanır.
    kutuAyar.length = 0;
    kapsam.komutuGonder.hazirAyar = { calismaModu: 'kalite', mod: 'plan', oncekiMod: 'acceptEdits' };
    komutMetin.value = 'Yönerge metni';
    aktifHedef = 'yeni:P2';
    kapsam.taslakHedefiniGecir();
    expect(kapsam.komutuGonder.hazirAyar).toBeUndefined();
    expect(kutuAyar).toContainEqual(['mod', 'acceptEdits']);
  });
});

it('Plan modu penceresi GPT/Gemini için de doğruyu söyler', () => {
  const rehber = readFileSync(new URL('../public/rehber.js', import.meta.url), 'utf8');
  expect(rehber).not.toContain('Plan modu uygulanmaz');
});
