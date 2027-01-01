import { readFileSync, writeFileSync } from 'node:fs';
import { geciciKlasor } from './gecici-klasor.ts';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModelGrubu } from '../src/shared/model.ts';
import {
  basariEkle, basariOrani, baskanSec, isTuruBul, karmasiklikBul, kotaHavuzu, modelSeviyesi,
} from '../src/server/baskan.ts';
import { BaskanKaynagi } from '../src/server/baskan-kaynak.ts';

const gruplar: ModelGrubu[] = [
  { ajan: 'claude', ad: 'Claude', varsayilan: 'claude-opus-5-5', modeller: [
    { id: 'claude-opus-5-5', ad: 'Opus' }, { id: 'claude-sonnet-5-5', ad: 'Sonnet' }, { id: 'claude-haiku-5-5', ad: 'Haiku' }] },
  { ajan: 'gpt', ad: 'GPT', varsayilan: 'gpt-6.2-sol', modeller: [{ id: 'gpt-6.2-sol', ad: 'GPT 6.2' }, { id: 'gpt-6.2-mini', ad: 'GPT mini' }] },
  { ajan: 'gemini', ad: 'Gemini', varsayilan: 'gemini-4-pro-high', modeller: [{ id: 'gemini-4-pro-high', ad: 'Pro High' }, { id: 'gemini-4-flash', ad: 'Flash' }] },
];
const bos = { claude: { mod: 'BOL', bes: { kullanilan: 10 }, hafta: { kullanilan: 20 } }, gpt: { mod: 'BOL', bes: { kullanilan: 10 }, hafta: { kullanilan: 10 } }, gemini: { mod: 'BOL', bes: { kullanilan: 5 }, hafta: { kullanilan: 5 } } };

describe('model seviyesi ve iş sınıflandırma', () => {
  it('model adından seviye çıkarır', () => {
    expect(modelSeviyesi('claude-opus-5-5')).toBe(3);
    expect(modelSeviyesi('claude-sonnet-5-5')).toBe(2);
    expect(modelSeviyesi('claude-haiku-5-5')).toBe(1);
    expect(modelSeviyesi('gpt-6.2-mini')).toBe(1);
    expect(modelSeviyesi('gemini-4-flash-lite')).toBe(1);
    expect(modelSeviyesi('gemini-4-flash')).toBe(2);
    expect(modelSeviyesi('gemini-4-pro-high')).toBe(3);
  });
  it('iş türünü ve büyüklüğünü bulur', () => {
    expect(isTuruBul('Login formundaki hatayı düzelt ve test yaz')).toBe('kod');
    expect(isTuruBul('Rakip ajansları araştır')).toBe('arastirma');
    expect(isTuruBul('Instagram için slogan yaz')).toBe('yazi');
    expect(karmasiklikBul('Başlıktaki yazım hatasını düzelt')).toBe('basit');
    expect(karmasiklikBul('Tüm sistemi baştan tasarla, mimariyi çıkar')).toBe('buyuk');
    expect(karmasiklikBul('Müşteri paneline sipariş geçmişi sayfası yap')).toBe('orta');
  });
});

describe('ortak kota havuzu', () => {
  it('dar pencereyi kalan sayar, okunamayanı bilinmiyor gösterir, aboneliği bir kez sayar', () => {
    const h = kotaHavuzu({
      claude: { mod: 'NORMAL', bes: { kullanilan: 30, sifir: '2026-12-16T14:00:00Z' }, hafta: { kullanilan: 70, sifir: '2026-12-20T00:00:00Z' } },
      gpt: { mod: 'BOL', bes: { kullanilan: 0, okunamadi: true }, hafta: { kullanilan: 0, okunamadi: true } },
      gemini: { mod: 'DUR', bes: { kullanilan: 100 }, hafta: { kullanilan: 40 } },
    });
    expect(h).toHaveLength(3);
    expect(h[0]!).toMatchObject({ ajan: 'claude', kalan: 30, durum: 'uygun', yenilenme: '2026-12-16T14:00:00.000Z' });
    expect(h[1]!).toMatchObject({ ajan: 'gpt', durum: 'bilinmiyor' });
    expect(h[1]!.kalan).toBeUndefined();
    expect(h[2]!).toMatchObject({ ajan: 'gemini', durum: 'dolu', kalan: 0 });
  });

  it('bulgu 20(b): haftalık limit doluyken 5 saatlik değil geç açılan dolu pencere yenilenmesi döner', () => {
    const bes = '2026-12-29T14:00:00.000Z';
    const hafta = '2027-01-02T09:00:00.000Z';
    const h = kotaHavuzu({
      claude: { mod: 'DUR', bes: { kullanilan: 12, sifir: bes }, hafta: { kullanilan: 100, sifir: hafta } },
      gpt: { mod: 'DUR', bes: { kullanilan: 100, sifir: bes }, hafta: { kullanilan: 100, sifir: hafta } },
      gemini: { mod: 'DUR', bes: { kullanilan: 100, sifir: bes }, hafta: { kullanilan: 30, sifir: hafta } },
    });
    expect(h[0]!.yenilenme).toBe(hafta);
    expect(h[1]!.yenilenme).toBe(hafta);
    expect(h[2]!.yenilenme).toBe(bes);
  });
});

describe('değişken başkan ve 4 mod', () => {
  it('otomatik: basit kod işi güçlü modele değil ucuz yeterli modele gider', () => {
    const k = baskanSec({ metin: 'Testteki yazım hatasını düzelt', gruplar, limitler: bos, ayar: { mod: 'otomatik' } });
    expect(k).toMatchObject({ tur: 'secim', ajan: 'gpt', model: 'gpt-6.2-mini', baskanGerekli: false });
  });
  it('otomatik: büyük işte güçlü model ve başkan gerekir', () => {
    const k = baskanSec({ metin: 'Tüm sistemi baştan tasarla ve mimariyi planla', gruplar, limitler: bos, ayar: { mod: 'otomatik' } });
    expect(k.tur).toBe('secim');
    if (k.tur !== 'secim') return;
    expect(k.seviye).toBe(3);
    expect(k.ajan).toBe('claude');
    expect(k.baskanGerekli).toBe(true);
  });
  it('büyük kod işinde de başkan Claude olur; Claude kotası doluysa iş tek modelde kalır', () => {
    for (const mod of ['otomatik', 'ekonomik', 'kalite'] as const) {
      const k = baskanSec({ metin: 'Tüm projeyi refactor et ve testleri baştan yaz', gruplar, limitler: bos, ayar: { mod } });
      expect(k).toMatchObject({ tur: 'secim', ajan: 'claude', seviye: 3, baskanGerekli: true });
      expect(k.tur === 'secim' && k.neden).toContain('başkan Claude');
    }
    const dolu = { ...bos, claude: { mod: 'BOL', bes: { kullanilan: 100 }, hafta: { kullanilan: 40 } } };
    const k = baskanSec({ metin: 'Tüm projeyi refactor et ve testleri baştan yaz', gruplar, limitler: dolu, ayar: { mod: 'otomatik' } });
    expect(k).toMatchObject({ tur: 'secim', ajan: 'gpt', seviye: 3 });
    expect(k.tur === 'secim' && k.neden).toContain('paralel şerit yok');
    const istenen = baskanSec({ metin: 'Tüm projeyi refactor et', gruplar, limitler: bos, ayar: { mod: 'otomatik' }, istenen: 'gpt' });
    expect(istenen).toMatchObject({ tur: 'secim', ajan: 'gpt' });
  });
  it('otomatik: orta planlama işi Opus zorunlu değil, Sonnet yeter', () => {
    const k = baskanSec({ metin: 'Müşteri paneline sipariş geçmişi sayfası için bir yol haritası hazırla', gruplar, limitler: bos, ayar: { mod: 'otomatik' } });
    expect(k).toMatchObject({ tur: 'secim', ajan: 'claude', model: 'claude-sonnet-5-5' });
  });
  it('kalite: her zaman güçlü model', () => {
    const k = baskanSec({ metin: 'Başlıktaki yazım hatasını düzelt', gruplar, limitler: bos, ayar: { mod: 'kalite' } });
    expect(k.tur === 'secim' && k.seviye).toBe(3);
  });
  it('ekonomik: yeterli en ucuz model, kotası bol havuz önce', () => {
    const limit = { ...bos, gpt: { mod: 'SIKI', bes: { kullanilan: 90 }, hafta: { kullanilan: 50 } } };
    const k = baskanSec({ metin: 'Sipariş sayfasındaki API hatasını bul ve düzelt, test ekle', gruplar, limitler: limit, ayar: { mod: 'ekonomik' } });
    expect(k.tur).toBe('secim');
    if (k.tur !== 'secim') return;
    expect(k.seviye).toBeLessThanOrEqual(2);
    expect(k.ajan).not.toBe('gpt');
  });
  it('manuel: Nova seçmez', () => {
    expect(baskanSec({ metin: 'x', gruplar, limitler: bos, ayar: { mod: 'manuel' } }).tur).toBe('manuel');
    // Operatör ajanı söylediyse manuel modda da o ajanın modeli seçilir.
    expect(baskanSec({ metin: 'x', gruplar, limitler: bos, ayar: { mod: 'manuel' }, istenen: 'gemini' })).toMatchObject({ ajan: 'gemini' });
  });
  it('dolu havuz elenir; hepsi doluysa model yok', () => {
    const dolu = { claude: { mod: 'DUR' }, gpt: { mod: 'DUR' }, gemini: { mod: 'DUR' } };
    expect(baskanSec({ metin: 'kodu düzelt', gruplar, limitler: dolu }).tur).toBe('model-yok');
    const k = baskanSec({ metin: 'kodu düzelt', gruplar, limitler: { ...bos, gpt: { mod: 'DUR' } } });
    expect(k.tur === 'secim' && k.ajan).not.toBe('gpt');
  });
  it('ek ücretli modeller kapalıyken seçilmez', () => {
    const ucretli = { ucretliModeller: ['gpt-6.2-mini'] };
    const k = baskanSec({ metin: 'Testteki yazım hatasını düzelt', gruplar, limitler: bos, ayar: { mod: 'otomatik', ...ucretli } });
    expect(k.tur === 'secim' && k.model).not.toBe('gpt-6.2-mini');
    const acik = baskanSec({ metin: 'Testteki yazım hatasını düzelt', gruplar, limitler: bos, ayar: { mod: 'otomatik', ucretliApi: true, ...ucretli } });
    expect(acik.tur === 'secim' && acik.model).toBe('gpt-6.2-mini');
  });
  it('geçmiş başarı oranı seçimi etkiler', () => {
    let ist = {};
    for (let i = 0; i < 30; i++) ist = basariEkle(ist, 'gpt', 'kod', false);
    for (let i = 0; i < 30; i++) ist = basariEkle(ist, 'claude', 'kod', true);
    expect(basariOrani(ist, 'gpt', 'kod')).toBeLessThan(0.1);
    const k = baskanSec({ metin: 'Sipariş sayfasının API testlerini yaz', gruplar, limitler: bos, istatistik: ist });
    expect(k.tur === 'secim' && k.ajan).toBe('claude');
  });
  it('bilinmeyen kota seçimi engellemez', () => {
    const k = baskanSec({ metin: 'kodu düzelt', gruplar, limitler: {} });
    expect(k.tur).toBe('secim');
  });
});

describe('başkan kaydı', () => {
  it('ayarı ve başarıyı dosyaya yazar, bozuk dosyada varsayılana döner', () => {
    const dosya = path.join(geciciKlasor('baskan-'), 'baskan.json');
    const k = new BaskanKaynagi(dosya);
    expect(k.ayar().mod).toBe('otomatik');
    k.ayarDegistir({ mod: 'ekonomik' });
    k.sonucKaydet('gpt', 'API testini düzelt', true);
    const yeni = new BaskanKaynagi(dosya);
    expect(yeni.ayar().mod).toBe('ekonomik');
    expect(yeni.istatistik().gpt?.kod).toEqual({ basari: 1, hata: 0 });
    // Geçersiz mod yazılırsa kabul edilmez.
    expect(yeni.ayarDegistir({ mod: 'hizli' as never }).mod).toBe('otomatik');
    writeFileSync(dosya, '{bozuk');
    expect(new BaskanKaynagi(dosya).ayar().mod).toBe('otomatik');
    expect(readFileSync(dosya, 'utf8')).toBe('{bozuk');
  });
});
