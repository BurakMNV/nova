import { describe, expect, it } from 'vitest';
import type { ModelGrubu } from '../src/shared/model.ts';
import type { Sunucu } from '../src/server/arac-erisim.ts';
import { gerekenBaglanti, sade, yonlendir } from '../src/server/yonlendirici.ts';

const gruplar: ModelGrubu[] = [
  { ajan: 'claude', ad: 'Claude', varsayilan: 'claude-opus-5-5', modeller: [{ id: 'claude-opus-5-5', ad: 'Opus 5.5' }] },
  { ajan: 'gpt', ad: 'GPT', varsayilan: 'gpt-6.2-sol', modeller: [{ id: 'gpt-6.2-sol', ad: 'sol' }] },
  { ajan: 'gemini', ad: 'Gemini', varsayilan: 'gemini-4-pro-high', modeller: [{ id: 'gemini-4-pro-high', ad: 'gemini' }] },
];
const meta: Sunucu = { ajan: 'codex', kapsam: 'genel', ad: 'meta-ads', host: 'mcp.facebook.com' };
const REKLAM = "Instagram'da son attığım videoya etkileşim amaçlı minimum bütçe bir reklam ayarlayıp çıkalım";

describe('bağlantı tanıma', () => {
  it('Türkçe metni sadeleştirir ve hesap işlerini tanır', () => {
    expect(sade("İnstagram'daki")).toBe('instagram daki');
    expect(gerekenBaglanti(REKLAM)?.id).toBe('meta');
    expect(gerekenBaglanti('Meta reklam hesabım MCP olarak bağlı mı bak')?.id).toBe('meta');
    expect(gerekenBaglanti('gelen kutumdaki son e-postaları özetle')?.id).toBe('gmail');
    expect(gerekenBaglanti('Notion sayfama yaz')?.id).toBe('notion');
  });

  it('içerik işi ve sıradan kod işi bağlantı istemez', () => {
    expect(gerekenBaglanti('Instagram reklam metni yaz')).toBeUndefined();
    expect(gerekenBaglanti('iletişim formundaki butonu düzelt')).toBeUndefined();
  });

  it('ajanlarda tanımlı herhangi bir sunucuyu adından tanır, genel adları saymaz', () => {
    const env: Sunucu[] = [{ ajan: 'claude', kapsam: 'genel', ad: 'parasut' }, { ajan: 'claude', kapsam: 'genel', ad: 'memory' }];
    expect(gerekenBaglanti('Paraşüt’teki açık faturaları listele', env)).toMatchObject({ id: 'mcp:parasut', sunucuAdi: 'parasut' });
    expect(gerekenBaglanti('memory leak var mı bak', env)).toBeUndefined();
  });
});

describe('tek yönlendirici', () => {
  it('bağlantı işi yalnız bağlantıyı tutan ajana gider ve onay korumasını taşır', () => {
    const y = yonlendir({ metin: REKLAM, envanter: [meta], gruplar });
    expect(y).toMatchObject({ tur: 'baglanti', ajan: 'gpt', model: 'gpt-6.2-sol', baglanti: { id: 'meta', ad: 'Meta Ads' } });
    if (y.tur !== 'baglanti') throw new Error();
    expect(y.mod).toBeUndefined();
    expect(y.korumaNotu).toContain('ONAY GEREKİYOR');
    expect(y.korumaNotu).toContain('Para harcayan');
  });

  it('Claude da bağlıysa Claude seçilir, izin kartlı modda ve bağlı projede çalışır', () => {
    const proje: Sunucu = { ajan: 'claude', kapsam: 'proje', ad: 'facebook', projeYolu: 'C:\\Work\\Reklam' };
    const y = yonlendir({ metin: REKLAM, envanter: [meta, proje], gruplar });
    expect(y).toMatchObject({ tur: 'baglanti', ajan: 'claude', mod: 'acceptEdits', projeYolu: 'C:\\Work\\Reklam' });
    if (y.tur === 'baglanti') expect(y.neden).toContain('Reklam projesinde');
  });

  it('bağlantı kimsede yoksa hiçbir model başlamaz', () => {
    const y = yonlendir({ metin: REKLAM, envanter: [], gruplar });
    expect(y).toMatchObject({ tur: 'erisim-yok', baglanti: { id: 'meta' } });
    if (y.tur === 'erisim-yok') expect(y.mesaj).toContain('hiçbir modele göndermedim');
  });

  it('operatörün söylediği ajanda bağlantı yoksa işi oraya göndermez, kotası dolu sahibe de göndermez', () => {
    const y = yonlendir({ metin: REKLAM, envanter: [meta], gruplar, istenen: 'claude' });
    expect(y).toMatchObject({ tur: 'erisim-yok' });
    if (y.tur === 'erisim-yok') expect(y.mesaj).toContain('Codex (genel)');
    const dolu = yonlendir({ metin: REKLAM, envanter: [meta], gruplar, limitler: { gpt: { mod: 'DUR' } } });
    expect(dolu).toMatchObject({ tur: 'erisim-yok' });
  });

  it('hesap gerektirmeyen marka adı bağlantı yoksa genel yönlendirmeye düşer', () => {
    expect(yonlendir({ metin: 'vercel deploy hatasını düzelt', envanter: [], gruplar })).toMatchObject({ tur: 'genel', ajan: 'gpt' });
  });

  it('bağlantısız işte tür, kota ve yükle seçer, model uydurmaz', () => {
    expect(yonlendir({ metin: 'Python testi yaz', envanter: [], gruplar })).toMatchObject({ tur: 'genel', ajan: 'gpt', neden: 'Kod ve test' });
    expect(yonlendir({ metin: 'Rakipleri araştır', envanter: [], gruplar })).toMatchObject({ ajan: 'gemini' });
    expect(yonlendir({ metin: 'Haftayı planla', envanter: [], gruplar })).toMatchObject({ ajan: 'claude' });
    const limitler = { gpt: { mod: 'DUR' }, gemini: { hafta: { kullanilan: 100 } } };
    expect(yonlendir({ metin: 'test yaz', envanter: [], gruplar, limitler })).toMatchObject({ ajan: 'claude', neden: 'Kota ve iş yükü' });
    expect(yonlendir({ metin: 'test yaz', envanter: [], gruplar: gruplar.slice(1), limitler })).toMatchObject({ tur: 'model-yok' });
    expect(yonlendir({ metin: 'kodu düzelt', envanter: [], gruplar, yuk: { gpt: 5 } })).toMatchObject({ ajan: 'claude' });
  });

  it('bağlantı sahibinin modeli panelde yoksa hesap işi bağlantısız modele düşmez', () => {
    const geminiMeta: Sunucu = { ...meta, ajan: 'gemini' };
    const sonuc = yonlendir({ metin: REKLAM, envanter: [geminiMeta], gruplar: gruplar.slice(0, 2) });
    expect(sonuc).toMatchObject({ tur: 'erisim-yok', baglanti: { id: 'meta' } });
    // İki sahipten ilkinin modeli yoksa modeli olan ikincisine gider.
    expect(yonlendir({ metin: REKLAM, envanter: [meta, geminiMeta], gruplar: [gruplar[0]!, gruplar[2]!] }))
      .toMatchObject({ tur: 'baglanti', ajan: 'gemini' });
  });

  it('ekli Türkçe içerik işleri (görseli, metnini, senaryosu) hesaba dokunmaz', () => {
    for (const m of ['Instagram reklam görseli hazırla', 'Instagram reklamı için metnini yaz', 'Instagram reklam senaryosu yaz']) {
      expect(gerekenBaglanti(m)).toBeUndefined();
    }
    expect(gerekenBaglanti('Instagram reklam görselini yayınla')?.id).toBe('meta');
  });
});
