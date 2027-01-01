import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Ajan, Is, Limit } from '../src/shared/model.ts';
import { DurumMerkezi, type DurumKaynaklari } from '../src/server/durum.ts';
import { DefterKaynagi, defterKatla } from '../src/server/kaynaklar/defter.ts';
import type { JobRecord } from '../src/server/runner/jobs.ts';

const simdi = Date.parse('2026-12-30T12:00:00.000Z');
const once = (saat: number) => new Date(simdi - saat * 3_600_000).toISOString();
const kayit = (id: string, saat: number, durum: string, ek: Record<string, unknown> = {}) => [
  JSON.stringify({ t: once(saat + 1), tur: 'basla', id, ajan: 'gpt', model: 'gpt-6.2-sol', rol: 'kod', gorev: 'İş ' + id, proje: 'D:/p' }),
  JSON.stringify({ t: once(saat), tur: 'bitir', id, durum, cikis: durum === 'tamam' ? 0 : 1, ...ek }),
];
const kur = (ek: Partial<DurumKaynaklari>) => new DurumMerkezi({
  config: { projeKokleri: [], bitenSaat: 48 },
  baskanlar: () => [], baskanCanliMi: () => false, defterIsleri: () => [], oturumIsleri: () => [],
  limitler: () => ({}), plan: () => undefined, ...ek,
});

describe('durdurulan iş ayrı ve nötr bir sonuçtur', () => {
  const satirlar = [
    ...kayit('eski-bicim', 1, 'yarida', { cikis: 137, ozet: 'Operatör tarafından durduruldu.' }),
    ...kayit('yeni-bicim', 1, 'durduruldu', { cikis: 0, ozet: 'Durduruldu.' }),
    ...kayit('kesilen', 1, 'yarida', { ozet: 'Sunucu durduruldu sözü geçen başka bir özet' }),
  ];
  const isler = defterKatla(satirlar, { simdi, dosyaVar: () => false });
  it('iki kayıt biçimini de aynı duruma çevirir, ajan özetindeki kelimeye bakmaz', () => {
    expect(Object.fromEntries(isler.map((i) => [i.id, i.durum]))).toEqual({
      'eski-bicim': 'durduruldu', 'yeni-bicim': 'durduruldu', kesilen: 'yarida',
    });
  });
  it('ekrana aynı durumla gider ve başarısız uyarısı üretmez', () => {
    const d = kur({ defterIsleri: () => isler }).anlik(simdi);
    expect(d.isler.find((i) => i.id === 'eski-bicim')?.durum).toBe('durduruldu');
    expect(d.uyarilar.map((u) => u.isId)).toEqual(['kesilen']);
  });
});

describe('7 günlük özet', () => {
  it('48 saatten eski işleri gün, ajan ve sonuca göre sayar; iş listesini büyütmez', () => {
    const kok = mkdtempSync(path.join(os.tmpdir(), 'hafta-'));
    const eskiSaat = Date.now;
    Date.now = () => simdi;
    try {
      mkdirSync(path.join(kok, 'orkestra'));
      writeFileSync(path.join(kok, 'orkestra', 'defter.jsonl'), [
        ...kayit('yeni', 3, 'tamam'), ...kayit('uc-gun', 72, 'hata', { ozet: 'Derleme düştü' }), ...kayit('dort-gun', 96, 'tamam'),
        ...kayit('limitli', 97, 'kota', { cikis: 9 }), ...kayit('durdurulan', 98, 'yarida', { ozet: 'Operatör tarafından durduruldu.' }),
        ...kayit('sekiz-gun', 24 * 8, 'hata'),
      ].join('\n') + '\n');
      const defter = new DefterKaynagi(kok, 48, () => {});
      defter.baslat();
      const baskan = { id: 'b1', ajan: 'claude', state: 'error', title: 'Eski sohbet', cwd: 'D:/p', model: 'claude-opus-5-6',
        createdAt: once(80), updatedAt: once(75), endedAt: once(75), etkinlik: [], lastError: 'x' } as unknown as JobRecord;
      const d = kur({ defterIsleri: () => defter.isler(), defterEskiIsler: () => defter.eskiIsler(), baskanlar: () => [baskan] }).anlik(simdi);
      defter.kapat();
      expect(d.isler.map((i) => i.id)).toEqual(['yeni']);
      const say = (sonuc: string) => d.hafta!.gunler.filter((g) => g.sonuc === sonuc).reduce((t, g) => t + g.adet, 0);
      expect([say('tamam'), say('sorunlu'), say('limit'), say('durduruldu')]).toEqual([1, 2, 1, 1]);
      expect(d.hafta!.basarisizlar.map((i) => i.id)).toEqual(['uc-gun', 'b1']);
      expect(d.hafta!.basarisizlar[0]).toMatchObject({ gorev: 'İş uc-gun', durum: 'hata', ozet: 'Derleme düştü' });
      expect(JSON.stringify(d.hafta)).not.toContain('etkinlik');
    } finally {
      Date.now = eskiSaat;
      rmSync(kok, { recursive: true, force: true });
    }
  });
});

describe('uyarı metinleri herkesin anlayacağı dildedir', () => {
  const is = (ek: Partial<Is>): Is => ({
    id: 'x1234567', ajan: 'gemini', tur: 'serit', model: 'm', rol: 'kod', gorev: 'Menü', proje: 'D:/p',
    durum: 'hata', basladi: once(1), bitti: once(0.5), ...ek,
  });
  const metinler = (isler: Is[], limitler: Partial<Record<Ajan, Limit>> = {}) =>
    kur({ defterIsleri: () => isler, limitler: () => limitler }).anlik(simdi).uyarilar.map((u) => u.metin);
  const limit = (mod: Limit['mod'], bes: number, hafta: number): Limit => ({
    mod, okundu: once(0), bes: { kullanilan: bes, sifir: once(-2) }, hafta: { kullanilan: hafta, sifir: once(-72) },
  });
  it('Neon, DUR, SIKI ve çıkış kodu yazmaz', () => {
    const hepsi = [
      ...metinler([is({ cikis: 2 })]), ...metinler([is({ durum: 'kota', cikis: 9 })]),
      ...metinler([], { gemini: limit('DUR', 100, 20), gpt: limit('DUR', 10, 100), claude: limit('SIKI', 80, 20) }),
      ...metinler([], { gemini: { ...limit('DUR', 100, 20), not: 'Neon kotası doldu' } }),
    ];
    expect(hepsi.length).toBe(6);
    expect(hepsi.join('\n')).not.toMatch(/Neon|\bDUR\b|\bSIKI\b|çıkış/u);
    expect(hepsi[0]).toBe('Gemini işi “Menü” başarısız: iş hata verip durdu');
  });
  it('iki pencere de doluysa geç açılanın süresini yazar', () => {
    expect(metinler([], { gpt: limit('DUR', 100, 100) })).toEqual(['GPT limiti doldu, 3 gün sonra açılır']);
    expect(metinler([], { gpt: limit('DUR', 100, 20) })).toEqual(['GPT limiti doldu, 2 sa sonra açılır']);
  });
});
