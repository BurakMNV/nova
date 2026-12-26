import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { aracAdi, eforAdi, modelKunyesi, simdiNe, sureYaz, turlaraBol, turOzeti } from '../public/sohbet-tur.js';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { hataAcikla } from '../public/hata-sade.js';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { icOlayMi, raporOzeti } from '../public/sohbet.js';
import { oturumDokumuOku, oturumTamAkisCevir } from '../src/server/kaynaklar/oturumlar.ts';
import { akisDurumuOlustur, sdkMesajCevir } from '../src/server/runner/olay.ts';

describe('Cevabı yazan model ve efor', () => {
  it('model kimliğini okunur ada çevirir; Gemini eforunu addan alır, bilinmeyeni uydurmaz', () => {
    expect(modelKunyesi({ model: 'claude-opus-5-6', efor: 'medium' })).toEqual({ ajan: 'claude', ad: 'Opus 5.6', efor: 'Orta efor' });
    expect(modelKunyesi({ model: 'claude-opus-5-20260101' }).ad).toBe('Opus 5');
    expect(modelKunyesi({ model: 'gpt-6.2-sol', efor: 'high' })).toEqual({ ajan: 'gpt', ad: 'GPT 6.2 Sol', efor: 'Yüksek efor' });
    expect(modelKunyesi({ model: 'gemini-4-neon-high' }, () => 'Gemini Neon (High)')).toEqual({ ajan: 'gemini', ad: 'Gemini Neon', efor: 'Yüksek efor' });
    expect(modelKunyesi({ ajan: 'gpt' })).toEqual({ ajan: 'gpt', ad: 'GPT', efor: '' });
    expect(modelKunyesi({})).toEqual({ ajan: '', ad: '', efor: '' });
    expect(eforAdi('xhigh')).toBe('Çok yüksek efor');
  });

  it('panel akışında cevap modelini ve eforunu taşır; yardımcı ajan ana modeli değiştirmez', () => {
    const durum = akisDurumuOlustur();
    sdkMesajCevir(durum, { type: 'system', subtype: 'init', session_id: 's', model: 'claude-opus-5-6', effort: 'medium' } as never);
    const cevap = (model: string, parent: string | null) => sdkMesajCevir(durum, {
      type: 'assistant', parent_tool_use_id: parent, message: { model, content: [{ type: 'text', text: 'Merhaba' }] },
    } as never);
    expect(cevap('claude-opus-5-6', null).olaylar[0]).toMatchObject({ model: 'claude-opus-5-6', efor: 'medium' });
    const yardimci = cevap('claude-haiku-5-5', 'toolu_1');
    expect(yardimci.olaylar[0]).toMatchObject({ model: 'claude-haiku-5-5', yardimci: true });
    expect(yardimci.olaylar[0]).not.toHaveProperty('efor');
    expect(yardimci.model).toBeUndefined();
    expect(durum.model).toBe('claude-opus-5-6');
  });

  it('Claude oturumunda canlı özet ile tam geçmiş aynı kimliği verir, mesaj iki kez görünmez', () => {
    const satir = (o: object) => JSON.stringify({ sessionId: 's1', cwd: 'D:/x', timestamp: '2026-12-26T10:00:00.000Z', ...o });
    const satirlar = [
      satir({ type: 'user', uuid: 'u1', message: { role: 'user', content: 'ilk soru' } }),
      satir({ type: 'assistant', uuid: 'a1', effort: 'medium', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'ilk cevap' }] } }),
      satir({ type: 'user', uuid: 'u2', message: { role: 'user', content: 'kaç film bitti' } }),
      satir({ type: 'assistant', uuid: 'a2', effort: 'medium', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'x'.repeat(900) }] } }),
    ];
    const tam = oturumTamAkisCevir(satirlar.join('\n'), { sessionId: 's1', sonHareket: '2026-12-26T10:00:00.000Z' });
    const kisa = oturumDokumuOku(satirlar.slice(2).join('\n'), {
      sessionId: 's1', basladiFallback: '2026-12-26T10:00:00.000Z', sonHareket: '2026-12-26T10:00:00.000Z',
    } as never);
    expect(kisa!.is.etkinlik!.map((e) => e.id)).toEqual(tam.etkinlik.slice(-2).map((e) => e.id));
    expect(new Set(tam.etkinlik.map((e) => e.id)).size).toBe(4);
    expect(tam.etkinlik.at(-1)).toMatchObject({ model: 'claude-opus-5-6', efor: 'medium' });
    expect(tam.etkinlik.at(-1)!.metin).toHaveLength(900);
    expect(kisa!.is.efor).toBe('medium');
  });
});

describe('Tur özeti', () => {
  const arac = (ad: string, ozet: string, durum = 'tamam') => ({ id: ad + ozet, tur: 'arac', metin: ad, arac: { ad, ozet, durum } });
  it('adımları sade sayar, aynı dosyayı bir kez sayar', () => {
    expect(turOzeti([arac('Read', 'a.js'), arac('Read', 'a.js'), arac('Edit', 'a.js'), arac('Bash', 'npm test', 'hata'), { tur: 'sonuc', metin: 'tur bitti, 75 sn' }]))
      .toBe('1 dosya değiştirdi · 1 dosya okudu · 1 komut · 1 adım hata verdi · 1 dk 15 sn');
    expect(turOzeti([])).toBe('');
    expect(sureYaz(3700)).toBe('1 sa 1 dk');
    expect(aracAdi('mcp__Claude_Browser__navigate')).toBe('Tarayıcı');
    expect(simdiNe({ ad: 'Read', ozet: 'D:/x/app.js' })).toBe('dosya okuyor · app.js');
  });
  it('eski kayıtta modeli aynı turun durum satırından bulur, bilinmiyorsa boş bırakır', () => {
    const turlar = turlaraBol([
      { id: '1', tur: 'operator', metin: 'selam' }, { id: '2', tur: 'metin', metin: 'Selam.' },
      { id: '3', tur: 'operator', metin: 'naber' }, { id: '4', tur: 'metin', metin: 'GPT ile çalışıyor (gpt-6.2-sol).' }, { id: '5', tur: 'metin', metin: 'İyi.' },
    ], icOlayMi);
    expect(turlar).toHaveLength(2);
    expect(turlar[0].cevaplar[0].kim.model).toBeUndefined();
    expect(turlar[1].cevaplar[0].kim.model).toBe('gpt-6.2-sol');
    expect(turlar[1].adimlar).toEqual([3]);
  });
  it('dosyaya dokunmayan sohbet cevabında ajanın iş notu tekrarlanmaz, soru kalır', () => {
    const r = raporOzeti('İyilik, sen nasılsın?\nDURUM tamam\nYAPILAN Selamlama mesajı yanıtlandı.\nDEĞİŞEN DOSYALAR Yok\nSORULAR Ne yapalım?');
    expect(r?.ozet).toBe('İyilik, sen nasılsın?\n\nSoru: Ne yapalım?');
  });
});

describe('Başarısız işin sade anlatımı', () => {
  it('ne olduğunu ve ne yapılacağını teknik kelime kullanmadan söyler', () => {
    const durumlar = [
      { durum: 'hata', cikis: 9 }, { durum: 'hata', hata: 'stream disconnected before completion' }, { durum: 'hata', hata: 'EACCES: permission denied' },
      { durum: 'yarida', ozet: 'Bitiş kaydı bulunamadı. Çalışan bir şerit doğrulanamadı.' }, { durum: 'ihlal' }, { durum: 'hata' },
      { durum: 'hata', ozet: '- claude-model-katalog.ts: kuruluClaude() korunarak', raporVar: true },
    ];
    for (const is of durumlar) {
      const { ne, yap } = hataAcikla(is);
      expect(ne).toMatch(/[.)]$/);
      expect(yap.length).toBeGreaterThan(10);
      expect(ne + yap).not.toMatch(/şerit|EACCES|stream|çıkış \d|\(\)|SDK/);
    }
    expect(hataAcikla(durumlar[0]).ne).toContain('limiti doldu');
    expect(hataAcikla(durumlar[3]).ne).toContain('bitmeden kapandı');
    // Raporda geçen "limit" kelimesi sebep sayılmaz.
    expect(hataAcikla({ durum: 'hata', ozet: 'rate limit kodu eklendi', raporVar: true }).ne).not.toContain('limiti doldu');
  });
});
