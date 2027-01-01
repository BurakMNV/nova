import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { uyandirmaGunluguBosalt, uyandirmaGunluguYaz } from '../src/server/api.ts';

const geciciler: string[] = [];
afterEach(() => {
  while (geciciler.length) rmSync(geciciler.pop()!, { recursive: true, force: true });
});

it('uyandırma günlüğü son 50 kaydı tamponlu ve asenkron tutar, metni maskeler', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'uyg-'));
  geciciler.push(dir);
  const dosya = path.join(dir, 'g.jsonl');
  for (let i = 0; i < 55; i++) uyandirmaGunluguYaz({ i, metin: 'gizli söz ' + i }, dosya);
  // Çağrı anında senkron disk bloklaması yapmaz; boşaltınca tek seferde son 50 kaydı yazar.
  await uyandirmaGunluguBosalt(dosya);
  expect(existsSync(dosya)).toBe(true);
  const satirlar = readFileSync(dosya, 'utf8').trim().split('\n');
  expect(satirlar).toHaveLength(50);
  const ilk = JSON.parse(satirlar[0]!);
  expect(ilk.i).toBe(5);
  expect(ilk.metin).toBeUndefined();
  expect(ilk.uzunluk).toBe('gizli söz 5'.length);
});

it('boş tamponu yeniden boşaltmak sonradan gelen kaydı kilitlemez', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'uyg-'));
  geciciler.push(dir);
  const dosya = path.join(dir, 'g.jsonl');

  uyandirmaGunluguYaz({ i: 1 }, dosya);
  await uyandirmaGunluguBosalt(dosya);
  await uyandirmaGunluguBosalt(dosya);
  uyandirmaGunluguYaz({ i: 2 }, dosya);
  await uyandirmaGunluguBosalt(dosya);

  expect(readFileSync(dosya, 'utf8')).toBe('{"i":1}\n{"i":2}\n');
});
