import { describe, expect, it } from 'vitest';
import type { Ajan, Durum, Is, Mod } from '../src/shared/model.ts';
// @ts-expect-error -- public/ajanlar.js tarayıcı ES modülüdür (.d.ts dosyası yoktur)
import { ajanOzeti as hamAjanOzeti, modelAdi as hamModelAdi } from '../public/ajanlar.js';
// @ts-expect-error -- public/demo.js tarayıcı ES modülüdür (.d.ts dosyası yoktur)
import { ornekDurum as hamOrnekDurum } from '../public/demo.js';

interface EforSayimi {
  efor: string;
  adet: number;
}

interface AjanKartOzeti {
  ajan: Ajan;
  ad: string;
  rol: string;
  mod: Mod | null;
  sayi: number;
  soru: number;
  bos: boolean;
  model: string;
  eforlar: EforSayimi[];
  agirlik: number;
  yuzde: number;
  serit: number | null;
  tavan: number | null;
}

interface AjanOzetiSonuc {
  toplam: number;
  karar: number;
  bolusum: string | null;
  ajanlar: AjanKartOzeti[];
}

const modelAdi = hamModelAdi as (model: string) => string;
const ajanOzeti = hamAjanOzeti as (
  durum: Durum | undefined,
  aktifFiltre?: (is: Is) => boolean,
  modelBicim?: (model: string) => string,
) => AjanOzetiSonuc;
const ornekDurum = hamOrnekDurum as () => Durum;

function isOlustur(parca: Partial<Is> & Pick<Is, 'id' | 'ajan'>): Is {
  return {
    tur: 'serit',
    model: parca.ajan === 'claude' ? 'claude-opus-5-5' : parca.ajan === 'gpt' ? 'gpt-6.2-sol' : 'gemini-4-pro-high',
    rol: 'kod',
    gorev: 'Test görevi',
    proje: 'C:\\Work\\nova',
    durum: 'calisiyor',
    basladi: '2026-12-10T07:50:00.000Z',
    ...parca,
  };
}

describe('modelAdi', () => {
  it('Claude, GPT ve Gemini model kimliklerini okunur biçime çevirir', () => {
    expect(modelAdi('claude-opus-5-5')).toBe('Opus 5.5');
    expect(modelAdi('claude-sonnet-4-6')).toBe('Sonnet 4.6');
    expect(modelAdi('gpt-6.2-sol')).toBe('sol 6.2');
    expect(modelAdi('auto')).toBe('Gemini');
    expect(modelAdi('gemini')).toBe('Gemini');
    expect(modelAdi('ozel-model')).toBe('ozel-model');
    expect(modelAdi('')).toBe('');
  });
});

describe('ajanOzeti', () => {
  it('örnek demo durumunda sessiz oturumu eleyerek üç ajanın tüm alanlarını doğru hesaplar', () => {
    const durum = ornekDurum();
    const simdi = Date.now();
    const gorunurAktif = (is: Is, an = simdi) => {
      if (is.durum !== 'calisiyor' && is.durum !== 'bekliyor') return false;
      if (is.tur === 'oturum' && is.durum === 'bekliyor') {
        const son = Date.parse(is.sonHareket || is.basladi);
        if (Number.isFinite(son) && an - son > 10 * 60000) return false;
      }
      return true;
    };

    const ozet = ajanOzeti(durum, gorunurAktif);
    // Kararı bekleyen dış oturum çalışan değil, karar sayılır (bütün ekranlarda aynı).
    expect(ozet.toplam).toBe(3);
    expect(ozet.karar).toBe(3); // Nova onayı dahil
    expect(ozet.bolusum).toBe('dengeli: işleri ikiye böl, kodu GPT ve bağlamı Gemini alsın.');
    expect(ozet.ajanlar.map((a) => a.ajan)).toEqual(['claude', 'gpt', 'gemini']);

    const [claude, gpt, gemini] = ozet.ajanlar;
    expect(claude).toEqual({
      ajan: 'claude',
      ad: 'CLAUDE',
      rol: 'BAŞKAN',
      mod: 'BOL',
      sayi: 0,
      soru: 2,
      bos: false,
      model: 'Opus 5.5',
      eforlar: [{ efor: 'high', adet: 1 }],
      agirlik: 0,
      yuzde: 0,
      serit: null,
      tavan: null,
    });
    expect(gpt).toEqual({
      ajan: 'gpt',
      ad: 'GPT',
      rol: 'İŞÇİ',
      mod: 'BOL',
      sayi: 2,
      soru: 0,
      bos: false,
      model: 'sol 6.2',
      eforlar: [{ efor: 'high', adet: 2 }],
      agirlik: 2 / 3,
      yuzde: 67,
      serit: 2,
      tavan: 3,
    });
    expect(gemini).toEqual({
      ajan: 'gemini',
      ad: 'GEMINI',
      rol: 'İŞÇİ',
      mod: 'NORMAL',
      sayi: 1,
      soru: 0,
      bos: false,
      model: 'gemini-4-pro-high',
      eforlar: [{ efor: 'medium', adet: 1 }],
      agirlik: 1 / 3,
      yuzde: 33,
      serit: 1,
      tavan: 3,
    });
  });

  it('aktif iş, limit ve plan yoksa varsayılan modelleri ve boş durumu döndürür', () => {
    const bosDurum: Durum = {
      t: '2026-12-10T08:00:00.000Z',
      sayac: { claude: 0, gpt: 0, gemini: 0 },
      limitler: {},
      isler: [
        isOlustur({ id: 'biten-1', ajan: 'gpt', durum: 'tamam', efor: 'high' }),
        isOlustur({ id: 'biten-2', ajan: 'gemini', durum: 'hata', efor: 'xhigh' }),
      ],
      projeler: [],
      projeKartlari: [],
      bekleyenler: [],
      uyarilar: [],
      aliceOnaylari: [],
    };

    const ozet = ajanOzeti(bosDurum);
    expect(ozet.toplam).toBe(0);
    expect(ozet.bolusum).toBeNull();

    const [claude, gpt, gemini] = ozet.ajanlar;
    expect(claude?.bos).toBe(true);
    expect(claude?.model).toBe('Opus');
    expect(claude?.mod).toBeNull();
    expect(claude?.agirlik).toBe(0);
    expect(claude?.yuzde).toBe(0);
    expect(claude?.serit).toBeNull();
    expect(claude?.tavan).toBeNull();

    expect(gpt?.bos).toBe(true);
    expect(gpt?.model).toBe('GPT');
    expect(gpt?.eforlar).toEqual([]);
    expect(gpt?.serit).toBe(0);
    expect(gpt?.tavan).toBeNull();

    expect(gemini?.bos).toBe(true);
    expect(gemini?.model).toBe('Gemini');
    expect(gemini?.serit).toBe(0);
    expect(gemini?.tavan).toBeNull();
  });

  it('efor dağılımını low < medium < high < xhigh sırasıyla sayar ve sıfır tavanı korur', () => {
    const durum: Durum = {
      t: '2026-12-10T08:00:00.000Z',
      sayac: { claude: 0, gpt: 4, gemini: 1 },
      limitler: {
        gpt: {
          mod: 'DUR',
          bes: { kullanilan: 100 },
          hafta: { kullanilan: 80 },
          okundu: '2026-12-10T08:00:00.000Z',
        },
      },
      plan: {
        gptSerit: 0,
        geminiSerit: 2,
        bolusum: 'GPT dolu: her şey Gemini\'ye',
        baskan: 'Opus 5.5',
      },
      isler: [
        isOlustur({ id: 'g1', ajan: 'gpt', model: 'gpt-6.2-sol', efor: 'xhigh' }),
        isOlustur({ id: 'g2', ajan: 'gpt', model: 'gpt-6.2-sol', efor: 'low' }),
        isOlustur({ id: 'g3', ajan: 'gpt', model: 'gpt-5.4-codex', efor: 'high' }),
        isOlustur({ id: 'g4', ajan: 'gpt', model: 'gpt-6.2-sol', efor: 'HIGH' }),
        isOlustur({ id: 'n1', ajan: 'gemini', tur: 'oturum', efor: 'medium', sonHareket: new Date().toISOString() }),
      ],
      projeler: [],
      projeKartlari: [],
      bekleyenler: [],
      uyarilar: [],
      aliceOnaylari: [],
    };

    const ozet = ajanOzeti(durum);
    const [, gpt, gemini] = ozet.ajanlar;

    expect(gpt?.mod).toBe('DUR');
    expect(gpt?.model).toBe('sol 6.2 · codex 5.4');
    expect(gpt?.eforlar).toEqual([
      { efor: 'low', adet: 1 },
      { efor: 'high', adet: 2 },
      { efor: 'xhigh', adet: 1 },
    ]);
    expect(gpt?.agirlik).toBeCloseTo(0.8, 5);
    expect(gpt?.yuzde).toBe(80);
    expect(gpt?.serit).toBe(4);
    expect(gpt?.tavan).toBe(0);

    // tur !== 'serit' olan aktif iş, şerit sayacına dahil edilmez
    expect(gemini?.sayi).toBe(1);
    expect(gemini?.serit).toBe(0);
    expect(gemini?.tavan).toBe(2);
    expect(gemini?.mod).toBeNull();
  });

  it('aktifFiltre fonksiyonunu yalnızca tek argümanla çağırır (varsayılan zaman parametresini bozmaz)', () => {
    const gorulenArgumanSayilari: number[] = [];
    const ozelFiltre = function (this: unknown, is: Is) {
      gorulenArgumanSayilari.push(arguments.length);
      return is.durum === 'calisiyor';
    };

    const durum: Durum = {
      t: '2026-12-10T08:00:00.000Z',
      sayac: { claude: 1, gpt: 0, gemini: 0 },
      limitler: {},
      isler: [isOlustur({ id: 'c1', ajan: 'claude', tur: 'baskan' })],
      projeler: [],
      projeKartlari: [],
      bekleyenler: [],
      uyarilar: [],
      aliceOnaylari: [],
    };

    const ozet = ajanOzeti(durum, ozelFiltre);
    expect(ozet.toplam).toBe(1);
    expect(gorulenArgumanSayilari).toEqual([1]);
  });
});
