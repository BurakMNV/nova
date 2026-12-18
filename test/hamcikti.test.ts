import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { hamCiktiMi, hamCiktiOzeti } from '../public/hamcikti.js';

const HAM = [
  'Reading additional input from stdin...',
  'WARNING: This thread is configured to ask a human for approval. `codex exec` runs non-interactively and immediately rejects approval requests it receives.',
  'OpenAI Codex v0.177.1 (research preview)',
  '--------',
  'workdir: C:\\Work\\nova',
  'approval: on-request',
  'sandbox: workspace-write',
  '--------',
  'user',
  'Operatör bu işi doğrudan sana verdi.',
  '## Notes vault',
  '- not: Error handling kuralı',
].join('\n');

describe('Ham ajan çıktısı', () => {
  it('Codex başlığını ve brief yankısını tanır, sade satıra çevirir', () => {
    expect(hamCiktiMi(HAM)).toBe(true);
    expect(hamCiktiMi('GPT kotada (sıfırlanma 18:52).')).toBe(false);
    const ozet = hamCiktiOzeti(HAM);
    expect(ozet).toBe('Codex işi rapor vermeden durdu.');
    expect(ozet).not.toMatch(/Notes vault|Operatör|WARNING/);
  });

  it('briften sonraki gerçek hatayı gösterir', () => {
    expect(hamCiktiOzeti(HAM + '\nERROR: stream disconnected before completion')).toBe('Codex işi bitmedi: stream disconnected before completion');
  });

  it('reddedilen onayı sade dille söyler; yalnız uyarı satırı onay reddi sayılmaz', () => {
    expect(hamCiktiOzeti(HAM)).not.toMatch(/onay/);
    expect(hamCiktiOzeti(HAM + '\nexec\napproval request for `npm install` rejected')).toMatch(/onay istedi; .*yapılmadı/);
  });

  it('sunucunun sadeleştirdiği kayıt da tanınır; gerçek ERROR satırı brifteki "error" kelimesinden önce gelir', () => {
    const sade = 'codex\nDosyaları okuyorum, hata yok gibi.\nexec\nnpm test\nERROR: stream disconnected before completion';
    expect(hamCiktiMi(sade)).toBe(true);
    expect(hamCiktiOzeti(sade)).toBe('Codex işi bitmedi: stream disconnected before completion');
    expect(hamCiktiOzeti(HAM + '\n[2026-12-15T12:00:00] codex\nTamam.\nERROR: boom')).toBe('Codex işi bitmedi: boom');
  });

  it('sıradan hata metni ham çıktı sayılmaz (kota, ağ hatası olduğu gibi kalır)', () => {
    expect(hamCiktiMi('GPT kotada (sıfırlanma 18:52).')).toBe(false);
    expect(hamCiktiMi('ağ hatası: bağlantı reddedildi')).toBe(false);
    expect(hamCiktiMi('Kod yazdım ve testleri çalıştırdım.')).toBe(false);
  });

  it('iş listesi sade satır gösterir ama veriyi değiştirmez (sohbetin "Ham çıktı"sı kalır)', () => {
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    expect(app).toContain("hataGoster(satir.hata, sadeHata(is.hata))");
    expect(app).toContain("etkinlik.tur === 'hata' ? sadeHata(etkinlik.metin) : etkinlik.metin");
    expect(app).not.toMatch(/is\.hata\s*=|is\.etkinlik\s*=/);
  });
});
