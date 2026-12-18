import { describe, expect, it } from 'vitest';
// @ts-expect-error ses modülü tarayıcı JS modülüdür (tsconfig allowJs kapalı).
import { uyandirmaSozuMu, kapanmaSozuMu, sozuNormallestir, sohbetGecmisiTurlari } from '../public/alice.js';

describe('sozuNormallestir', () => {
  it.each([
    ['Hey, Nova!', 'hey nova'],
    ['  HEY,\t NOVA!  ', 'hey nova'],
    ['İ I ı Ş', 'i i ı s'],
  ])('%j → %j', (soz, beklenen) => {
    expect(sozuNormallestir(soz)).toBe(beklenen);
  });
});

describe('uyandirmaSozuMu', () => {
  it.each(['Hey Nova', 'hey, nova!', 'HEY NOVA', 'ey nava', 'hey nova bak'])(
    '%j uyandırır', (soz) => expect(uyandirmaSozuMu(soz)).toBe(true),
  );

  it.each(['Nova', 'nova nasılsın', 'heyecan nova', 'hey nov', 'tamam hey nova bak'])(
    '%j uyandırmaz', (soz) => expect(uyandirmaSozuMu(soz)).toBe(false),
  );
});

describe('kapanmaSozuMu', () => {
  it.each(['Nova kapan', 'nova, kapat', 'hey nova kapan', 'NOVA KAPANSIN', 'Nova kapanabilirsin', 'NOVA KAPAN', 'nova kapat lütfen',
    'No va ka pan!', 'Nava kapan.', 'Hey Nowa kapan!'])(
    '%j kapatır', (soz) => expect(kapanmaSozuMu(soz)).toBe(true),
  );

  it.each(['kapan', 'nova kapı', 'kapanış saati', 'nova', 'nova kapanış', 'nova kapat demedim', 'az önce Nova kapat',
    'Nova kapanma', 'Nova kapan dediğimde ne olur?', 'Nova kapat dosyayı', 'Nova kapanmasın'])(
    '%j kapatmaz', (soz) => expect(kapanmaSozuMu(soz)).toBe(false),
  );
});

describe('Nova sohbet sürekliliği', () => {
  it('son 20 dk içindeki en çok 8 turu gerçek Sen/Nova geçmişi olarak verir, gizliyi temizler', () => {
    const simdi = 10_000_000;
    const kayitlar = [
      { sen: 'eski konu', alice: 'eski yanıt', an: simdi - 21 * 60_000 },
      ...Array.from({ length: 9 }, (_, i) => ({ sen: 'soru ' + i, alice: 'yanıt ' + i, an: simdi - (9 - i) * 1000 })),
      { sen: 'anahtar sk-\x73ahteAnahtar1234567890abcd', alice: '', an: simdi },
    ];
    const turlar = sohbetGecmisiTurlari(kayitlar, simdi);
    const metinler = turlar.map((t: { parts: { text: string }[] }) => t.parts[0]!.text);
    expect(metinler).not.toContain('eski konu');
    expect(metinler).not.toContain('soru 1');
    expect(metinler).toContain('soru 2');
    expect(turlar.map((t: { role: string }) => t.role).slice(0, 2)).toEqual(['user', 'model']);
    expect(metinler[metinler.length - 1]).not.toContain('sk-\x73ahteAnahtar1234567890abcd');
    expect(sohbetGecmisiTurlari(null, simdi)).toEqual([]);
  });
});

describe('Hey Nova hızlı ve bitişik söylenince', () => {
  it.each(['Hey Nova.', 'heynova', 'Henova', 'Hennova', 'Enova!', 'Ey Nova', 'Heinova', 'Hainova', 'Ainova', 'Hay nava', 'Hey Noah', 'Hey Nova, sesi kıs'])(
    '%j uyandırır', (soz) => expect(uyandirmaSozuMu(soz, 'nova')).toBe(true),
  );
  it.each(['Nova projesini aç', 'nova', 'hey nasılsın', 'hey noldu', 'henüz bitmedi', 'ayna', 'hey now', 'aynavar', 'tamam hey nova'])(
    '%j uyandırmaz', (soz) => expect(uyandirmaSozuMu(soz, 'nova')).toBe(false),
  );
});
