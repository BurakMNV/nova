import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { uyandirmaGunluguYaz } from '../src/server/api.ts';

it('uyandırma günlüğü son 50 kaydı tutar', () => {
  const dosya = path.join(mkdtempSync(path.join(os.tmpdir(), 'uyg-')), 'g.jsonl');
  for (let i = 0; i < 55; i++) uyandirmaGunluguYaz({ i }, dosya);
  const satirlar = readFileSync(dosya, 'utf8').trim().split('\n');
  expect(satirlar).toHaveLength(50);
  expect(JSON.parse(satirlar[0]!).i).toBe(5);
});
