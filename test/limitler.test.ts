import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { butceCiktisiniCoz, claudeLimitiOlustur, claudeModHesapla, LimitlerKaynagi } from '../src/server/kaynaklar/limitler.ts';

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    const dir = geciciKlasorler.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('claudeModHesapla', () => {
  const simdi = Date.parse('2026-12-09T12:00:00.000Z');
  // Haftanın tam yarısı geçmiş: kalan 3.5 gün -> gecen = 50
  const yariHaftaSifir = new Date(simdi + 3.5 * 86_400_000).toISOString();

  it('DUR eşiklerini (5s >= 95 veya hafta >= 97) yakalar', () => {
    expect(claudeModHesapla({ bes: 95, hafta: 10, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('DUR');
    expect(claudeModHesapla({ bes: 20, hafta: 97, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('DUR');
  });

  it('SIKI eşiklerini (5s >= 80, hafta >= 90 veya tempo > 10) yakalar', () => {
    expect(claudeModHesapla({ bes: 80, hafta: 20, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('SIKI');
    expect(claudeModHesapla({ bes: 10, hafta: 90, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('SIKI');
    // gecen = 50, hafta = 61 -> tempo = 11 > 10 -> SIKI
    expect(claudeModHesapla({ bes: 10, hafta: 61, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('SIKI');
  });

  it('NORMAL eşiklerini (5s >= 60 veya tempo > 5) yakalar', () => {
    expect(claudeModHesapla({ bes: 60, hafta: 10, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('NORMAL');
    // gecen = 50, hafta = 56 -> tempo = 6 > 5 -> NORMAL
    expect(claudeModHesapla({ bes: 10, hafta: 56, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('NORMAL');
    // gecen = 50, hafta = 60 -> tempo = 10 (10'dan büyük değil) -> NORMAL
    expect(claudeModHesapla({ bes: 10, hafta: 60, haftaSifir: yariHaftaSifir, simdi }).mod).toBe('NORMAL');
  });

  it('eşiklerin altında BOL döndürür', () => {
    // gecen = 50, hafta = 55 -> tempo = 5 (5'ten büyük değil), bes = 59 -> BOL
    const sonuc = claudeModHesapla({ bes: 59, hafta: 55, haftaSifir: yariHaftaSifir, simdi });
    expect(sonuc.mod).toBe('BOL');
    expect(sonuc.gecen).toBeCloseTo(50, 5);
    expect(sonuc.tempo).toBeCloseTo(5, 5);
  });

  it('claudeLimitiOlustur 5 saatlik ve haftalık sıfırlanma anlarını korur', () => {
    const limit = claudeLimitiOlustur(
      {
        readAt: '2026-12-09T12:00:00.000Z',
        fiveHourPct: 35,
        fiveHourResetsAt: '2026-12-09T16:00:00.000Z',
        weekPct: 40,
        weekResetsAt: yariHaftaSifir,
      },
      simdi,
    );
    expect(limit?.mod).toBe('BOL');
    expect(limit?.bes).toEqual({ kullanilan: 35, sifir: '2026-12-09T16:00:00.000Z' });
    expect(limit?.hafta.kullanilan).toBe(40);
    expect(limit?.hafta.sifir).toBe(yariHaftaSifir);
    expect(limit?.hafta.gecen).toBeCloseTo(50, 5);
  });
});

describe('butceCiktisiniCoz', () => {
  it('budget.mjs JSON çıktısını Limit ve Plan tiplerine eşler', () => {
    const raw = JSON.stringify({
      t: '2026-12-09T19:00:00.000Z',
      codex: {
        short: { used: 42, resetsAt: '2026-12-09T23:00:00.000Z' },
        week: { used: 18, resetsAt: '2026-12-15T00:00:00.000Z', elapsed: 30 },
        ageMin: 5,
        mode: 'DUR',
      },
      codexBlock: 42,
      gemini: {
        short: { used: 12, resetsAt: '2026-12-09T22:00:00.000Z' },
        week: { used: 4, resetsAt: '2026-12-16T00:00:00.000Z', elapsed: 10 },
        ageMin: 1,
        mode: 'BOL',
      },
      plan: {
        gptSerit: 0,
        geminiSerit: 3,
        split: 'GPT dolu: her şey Gemini\'a',
        baskan: 'yönet, denetle, test et',
      },
    });

    const cozum = butceCiktisiniCoz(raw);
    expect(cozum.gpt?.mod).toBe('DUR');
    expect(cozum.gpt?.not).toBe('Codex kotası bitti, 42 dk sonra açılır');
    expect(cozum.gpt?.bes.kullanilan).toBe(42);
    expect(cozum.gemini?.mod).toBe('BOL');
    expect(cozum.gemini?.hafta.gecen).toBe(10);
    expect(cozum.plan).toEqual({
      gptSerit: 0,
      geminiSerit: 3,
      bolusum: 'GPT dolu: her şey Gemini\'a',
      baskan: 'yönet, denetle, test et',
    });
  });
});

describe('LimitlerKaynagi bütçe bildirimi', () => {
  it('bütçe betiği bitince onChange hemen çağrılır ve limitler güncellenir', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-limit-'));
    geciciKlasorler.push(dir);
    const sahteBetik = path.join(dir, 'budget-fake.mjs');
    writeFileSync(
      sahteBetik,
      `console.log(JSON.stringify({
        t: '2026-12-10T09:00:00.000Z',
        codex: { short: { used: 15 }, week: { used: 8, elapsed: 20 }, ageMin: 1, mode: 'BOL' },
        gemini: { short: { used: 22 }, week: { used: 11, elapsed: 20 }, ageMin: 1, mode: 'BOL' },
        plan: { gptSerit: 2, geminiSerit: 2, split: 'dengeli', baskan: 'yönet' }
      }));\n`,
      'utf8',
    );

    let onChangeCagrildi = 0;
    let coz!: () => void;
    let reddet!: (err: Error) => void;
    const degisimBekle = new Promise<void>((resolve, reject) => {
      coz = resolve;
      reddet = reject;
    });
    const zamanAsimi = setTimeout(() => reddet(new Error('LimitlerKaynagi onChange çağrılmadı')), 5_000);

    const kaynak = new LimitlerKaynagi({
      budgetScript: sahteBetik,
      dataDir: dir,
      // Boş okuma döndürerek gerçek Claude yoklamasını tetiklemeden yalnız bütçe betiğini doğrula.
      canliClaudeOku: async () => ({ readAt: '2026-12-10T09:00:00.000Z' }),
      onChange: () => {
        onChangeCagrildi++;
        clearTimeout(zamanAsimi);
        coz();
      },
    });

    kaynak.baslat();
    try {
      await degisimBekle;
      expect(onChangeCagrildi).toBeGreaterThanOrEqual(1);
      expect(kaynak.limitler().gpt?.bes.kullanilan).toBe(15);
      expect(kaynak.limitler().gemini?.bes.kullanilan).toBe(22);
      expect(kaynak.plan()?.bolusum).toBe('dengeli');
      const ayrinti = await kaynak.ayrintiOku({ yenile: false });
      expect(ayrinti.sesliOzet).toContain('Claude');
      expect(ayrinti.sesliOzet).toContain('GPT (BOL)');
      expect(ayrinti.sesliOzet).toContain('Gemini (BOL)');
      expect(ayrinti.sesliOzet).toContain('dengeli');
    } finally {
      clearTimeout(zamanAsimi);
      await kaynak.kapat();
    }
  });
});
