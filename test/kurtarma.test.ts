import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error public tarayıcı modülünde d.ts yok
import { SESSIZ_ESIK_MS, UNUTULAN_ONAY_ESIK_MS, aracEtiketi, cevaplanmisKararOzeti, sessizIsDurumu, soruCevabiOzeti, unutulanOnayTakipcisi } from '../public/kurtarma.js';

const dk = 60_000;

describe('Sessiz iş algılama', () => {
  it('3 dakikanın altında uyarı vermez, 3 dakikada tek satır gösterir', () => {
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const is = { id: 'is-1', durum: 'calisiyor', sonHareket: new Date(t0).toISOString() };

    expect(SESSIZ_ESIK_MS).toBe(3 * dk);
    expect(sessizIsDurumu(is, t0 + 2 * dk + 59_000)).toBeNull();

    const sonuc = sessizIsDurumu(is, t0 + 3 * dk);
    expect(sonuc).toEqual({
      tur: 'sessiz',
      dakika: 3,
      aracAd: '',
      aracOzet: '',
      metin: "3 dk'dır ses yok",
    });
  });

  it('olay gelince sessizlik satırı kendiliğinden kalkar', () => {
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const is = {
      id: 'is-2',
      durum: 'calisiyor',
      sonHareket: new Date(t0).toISOString(),
      etkinlik: [{ id: 'e1', t: new Date(t0).toISOString(), tur: 'metin', metin: 'Başladı' }],
    };

    expect(sessizIsDurumu(is, t0 + 4 * dk)?.metin).toBe("4 dk'dır ses yok");

    // Canlı WS olayı geldiğinde (sonOlayMs) anında kalkar
    expect(sessizIsDurumu(is, t0 + 4 * dk, { sonOlayMs: t0 + 4 * dk - 1000 })).toBeNull();

    // Yeni etkinlik geldiğinde de kendiliğinden kalkar
    const guncelIs = {
      ...is,
      etkinlik: [...is.etkinlik, { id: 'e2', t: new Date(t0 + 4 * dk - 5000).toISOString(), tur: 'metin', metin: 'Devam' }],
    };
    expect(sessizIsDurumu(guncelIs, t0 + 4 * dk)).toBeNull();
  });

  it('uzun süren araç (test, derleme) çalışıyorsa komutu ve süresini söyler', () => {
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const is = {
      id: 'is-3',
      durum: 'calisiyor',
      sonHareket: new Date(t0).toISOString(),
      etkinlik: [
        {
          id: 'a1',
          t: new Date(t0).toISOString(),
          tur: 'arac',
          metin: 'Bash · npm test',
          arac: { ad: 'Bash', ozet: 'npm test', durum: 'calisiyor' },
        },
      ],
    };

    const sonuc = sessizIsDurumu(is, t0 + 4 * dk);
    expect(sonuc).toEqual({
      tur: 'arac',
      dakika: 4,
      aracAd: 'Komut',
      aracOzet: 'npm test',
      metin: "Komut 4 dk'dır çalışıyor",
    });

    // Araç bitip yeni çıktı gelince satır kalkar
    const bittiIs = {
      ...is,
      sonHareket: new Date(t0 + 4 * dk + 5000).toISOString(),
      etkinlik: [
        {
          ...is.etkinlik[0],
          arac: { ad: 'Bash', ozet: 'npm test', durum: 'tamam' },
        },
      ],
    };
    expect(sessizIsDurumu(bittiIs, t0 + 4 * dk + 10_000)).toBeNull();
  });

  it('çalışmayan, eksik zamanlı veya çok uzun adlı işlerde güvenle davranır', () => {
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    expect(sessizIsDurumu(null, t0)).toBeNull();
    expect(sessizIsDurumu({ id: 'b', durum: 'bekliyor', sonHareket: new Date(t0).toISOString() }, t0 + 10 * dk)).toBeNull();
    expect(sessizIsDurumu({ id: 'c', durum: 'calisiyor' }, t0 + 10 * dk)).toBeNull();
    const uzun = { id: 'u', durum: 'calisiyor', gorev: 'Uzun '.repeat(80), sonHareket: new Date(t0).toISOString() };
    expect(sessizIsDurumu(uzun, t0 + 5 * dk)?.metin).toBe("5 dk'dır ses yok");
    expect(aracEtiketi({ ad: 'PowerShell', ozet: 'npm run build' })).toBe('Komut');
    expect(aracEtiketi({ ad: 'Agent', ozet: 'araştırma' })).toBe('Yardımcı ajan');
    expect(aracEtiketi({ ad: 'mcp__chrome__click', ozet: '' })).toBe('Tarayıcı');
  });
});

describe('Unutulan onay bildirimi', () => {
  function sahteDepo() {
    const harita = new Map<string, string>();
    return {
      getItem: (k: string) => harita.get(k) ?? null,
      setItem: (k: string, v: string) => { harita.set(k, v); },
    };
  }

  it('15 dakika cevapsız kalırsa BİR KEZ bildirir; tekrar ve yeniden bağlanmada yinelemez', () => {
    const depo = sahteDepo();
    const gonder = vi.fn((_oge?: unknown, _bilgi?: Record<string, unknown>) => true);
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const onay = {
      id: 'onay-1',
      isId: 'is-1',
      tur: 'plan',
      baslik: 'Yayın planını onayla',
      proje: 'C:\\Projeler\\demo-menu',
      ilkT: new Date(t0).toISOString(),
    };

    expect(UNUTULAN_ONAY_ESIK_MS).toBe(15 * dk);
    const takip = unutulanOnayTakipcisi({ gonder, depo });

    // 14 dk 59 sn -> henüz bildirilmez
    expect(takip.kontrol([onay], t0 + 15 * dk - 1000)).toHaveLength(0);
    expect(gonder).not.toHaveBeenCalled();

    // 15 dk -> tam 1 kez bildirim
    expect(takip.kontrol([onay], t0 + 15 * dk)).toHaveLength(1);
    expect(gonder).toHaveBeenCalledTimes(1);
    expect(gonder.mock.calls[0]?.[1]).toMatchObject({
      id: 'onay-1',
      baslik: 'Onay bekliyor',
      tag: 'unutulan-onay:onay-1',
    });

    // 20 dk ve 45 dk'da tekrar etmez
    expect(takip.kontrol([onay], t0 + 20 * dk)).toHaveLength(0);
    expect(takip.kontrol([onay], t0 + 45 * dk)).toHaveLength(0);
    expect(gonder).toHaveBeenCalledTimes(1);

    // WebSocket kopup yeniden bağlandıktan sonra (liste önce boşalıp sonra aynı onay geri gelse bile) tekrar etmez
    expect(takip.kontrol([], t0 + 46 * dk)).toHaveLength(0);
    expect(takip.kontrol([onay], t0 + 47 * dk)).toHaveLength(0);
    expect(gonder).toHaveBeenCalledTimes(1);

    // Sayfa yenilendikten sonra (yeni takipçi aynı depo ile) yine tekrar etmez
    const yenidenBaglanan = unutulanOnayTakipcisi({ gonder, depo });
    expect(yenidenBaglanan.bildirildiMi('onay-1')).toBe(true);
    expect(yenidenBaglanan.kontrol([onay], t0 + 60 * dk)).toHaveLength(0);
    expect(gonder).toHaveBeenCalledTimes(1);
  });

  it('0, 1 ve 12 bekleyen öğede yalnız 15 dakikayı geçenleri birer kez bildirir', () => {
    const depo = sahteDepo();
    const gonder = vi.fn((_oge?: unknown, _bilgi?: Record<string, unknown>) => true);
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);
    const takip = unutulanOnayTakipcisi({ gonder, depo });

    expect(takip.kontrol([], t0)).toHaveLength(0);

    const oniki = Array.from({ length: 12 }, (_, i) => ({
      id: `bek-${i}`,
      baslik: `Karar ${i}`,
      proje: 'C:\\Projeler\\nova',
      ilkT: new Date(t0 - (i < 5 ? 20 * dk : 5 * dk)).toISOString(),
    }));

    expect(takip.kontrol(oniki, t0)).toHaveLength(5);
    expect(gonder).toHaveBeenCalledTimes(5);
    expect(takip.kontrol(oniki, t0 + 5 * dk)).toHaveLength(0);
  });

  it('bildirim gönderimi kapalıysa işaretlemez; açılınca bir kez gönderir', () => {
    const depo = sahteDepo();
    let izin = false;
    const gonder = vi.fn(() => izin);
    const t0 = Date.UTC(2026, 11, 29, 12, 0, 0);
    const onay = { id: 'onay-kapali', baslik: 'İzin', ilkT: new Date(t0 - 20 * dk).toISOString() };
    const takip = unutulanOnayTakipcisi({ gonder, depo });

    expect(takip.kontrol([onay], t0)).toHaveLength(0);
    expect(takip.bildirildiMi('onay-kapali')).toBe(false);

    izin = true;
    expect(takip.kontrol([onay], t0 + 1000)).toHaveLength(1);
    expect(takip.bildirildiMi('onay-kapali')).toBe(true);
    expect(takip.kontrol([onay], t0 + 2000)).toHaveLength(0);
  });

  it('12) Ortak depoyla kurulan iki açık sekme aynı unutulan onay için yalnız bir gönderim yapar', () => {
    const depo = sahteDepo();
    const gonder1 = vi.fn(() => true);
    const gonder2 = vi.fn(() => true);
    const t0 = Date.UTC(2026, 11, 29, 10, 0, 0);
    const onay = {
      id: 'onay-iki-sekme',
      baslik: 'İki sekme onayı',
      proje: 'C:\\Projeler\\nova',
      ilkT: new Date(t0).toISOString(),
    };

    // İki sekme 15 dakika dolmadan önce kurulur.
    const sekme1 = unutulanOnayTakipcisi({ gonder: gonder1, depo });
    const sekme2 = unutulanOnayTakipcisi({ gonder: gonder2, depo });

    // 15 dk dolunca iki sekme de kontrol çalıştırır; toplamda yalnız 1 gönderim yapılmalıdır.
    expect(sekme1.kontrol([onay], t0 + 16 * dk)).toHaveLength(1);
    expect(sekme2.kontrol([onay], t0 + 16 * dk)).toHaveLength(0);
    expect(gonder1).toHaveBeenCalledTimes(1);
    expect(gonder2).toHaveBeenCalledTimes(0);
    expect(sekme2.bildirildiMi('onay-iki-sekme')).toBe(true);
  });
});

describe('Cevaplanmış onay ve soru katlama', () => {
  it('bekleyen kararları katlamaz, cevaplanan plan/izin/soru kartlarını tek satıra indirir', () => {
    expect(cevaplanmisKararOzeti({ tur: 'plan', plan: { durum: 'bekliyor', bolumler: [] } })).toBeNull();
    expect(cevaplanmisKararOzeti({ tur: 'izin', izin: { durum: 'bekliyor' } })).toBeNull();

    const plan = cevaplanmisKararOzeti({
      tur: 'plan',
      metin: 'Plan metni',
      plan: { durum: 'onaylandi', bolumler: [{ no: 1, baslik: 'A' }, { no: 2, baslik: 'B' }] },
    });
    expect(plan).toMatchObject({ turEtiket: 'Plan', durumEtiket: 'Onaylandı', ton: 'tamam', tekSatir: 'Plan · Onaylandı · 2 adım' });

    const izin = cevaplanmisKararOzeti({
      tur: 'izin',
      arac: { ad: 'Bash', ozet: 'npm test' },
      izin: { durum: 'reddedildi' },
    });
    expect(izin).toMatchObject({ turEtiket: 'Araç izni', durumEtiket: 'Reddedildi', ton: 'hata' });
    expect(izin?.tekSatir).toContain('Bash · npm test');

    const soru = cevaplanmisKararOzeti({
      tur: 'arac',
      arac: { ad: 'AskUserQuestion', ozet: 'Tema?', cikti: 'Koyu', durum: 'tamam' },
    });
    expect(soru).toMatchObject({ turEtiket: 'Soru', durumEtiket: 'Yanıtlandı', ton: 'tamam', tekSatir: 'Soru · Yanıtlandı · Koyu' });
  });

  it('cevaplanan soru özetini tek satıra indirir ve maddeleri korur', () => {
    const ozet = soruCevabiOzeti(
      {
        id: 's1',
        sorular: [{ header: 'Menü', question: 'Hangi bölüm?', options: [{ label: 'Kartlar' }] }],
      },
      { 'Hangi bölüm?': 'Kartlar' },
    );
    expect(ozet.tekSatir).toBe('Soru · Yanıtlandı · Menü: Kartlar');
    expect(ozet.maddeler).toEqual([{ baslik: 'Menü', soru: 'Hangi bölüm?', yanit: 'Kartlar' }]);
  });

  it('kurtarma modülleri innerHTML kullanmaz ve kullanıcı metnini düz metin olarak işler', () => {
    const kurtarmaJs = readFileSync(new URL('../public/kurtarma.js', import.meta.url), 'utf8');
    const baglamJs = readFileSync(new URL('../public/baglam-karti.js', import.meta.url), 'utf8');
    expect(kurtarmaJs).not.toContain('innerHTML');
    expect(baglamJs).not.toContain('innerHTML');
    expect(kurtarmaJs).not.toContain('sesliOku');
  });
});
