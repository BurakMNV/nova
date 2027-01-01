import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { sesIziUygunMu } from '../src/server/dikte.ts';

const { indir, isciKur, uyandirmaYaz } = createRequire(import.meta.url)('../scripts/dikte-isci.cjs');
const klasorler: string[] = [];
function klasorAc() {
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'nova-ses-'));
  klasorler.push(klasor);
  return klasor;
}
afterEach(() => { for (const k of klasorler.splice(0)) rmSync(k, { recursive: true, force: true }); });

it('yalnız başına söylenen yakın okumalar uyandırmadır, cümle içi geçenler değil', () => {
  for (const s of ['Pinova.', 'İn Nova.', 'İnnova.', 'Peyt Nova!']) expect(uyandirmaYaz(s)).toBe('Hey Nova.');
  for (const s of ['Dur Nova.', 'Sus Nova', 'Kapa Nova.', 'Evet Nova', 'Peki, Nova.', 'Hadi Nova!']) expect(uyandirmaYaz(s)).toBe(s);
  for (const s of ['Nova', 'Yeni nova', 'Nova kapan.', 'Bunu nova ile konuş', 'Hey Nova saat kaç?']) expect(uyandirmaYaz(s)).toBe(s);
});

it('uyandırma küçük modeli ipucuyla, dikte kendi modelini kullanır', async () => {
  const klasor = klasorAc();
  const ses = Buffer.from('RIFF....');
  const sesB64 = ses.toString('base64');
  const coz = vi.fn(async (_ses: Buffer, ayar: { prompt: string }) => (ayar.prompt === 'Hey Nova.' ? 'İnnova.' : 'merhaba'));
  const sunucuFn = vi.fn(async (_k: string, _model: string) => ({ canliMi: () => true, coz }));
  const isci = isciKur({ klasor, sunucuFn });
  expect(await isci.coz({ sesB64, komut: 'nova', dil: 'tr' })).toBe('Hey Nova.');
  expect(await isci.coz({ sesB64, dil: 'en' })).toBe('merhaba');
  expect(await isci.coz({ sesB64 })).toBe('merhaba');
  expect(coz.mock.calls.map(([bayt]) => bayt)).toEqual([ses, ses, ses]);
  expect(sunucuFn.mock.calls.map((c) => c[1])).toEqual(['base-q5_1', 'small-q5_1']);
  expect(coz.mock.calls.map((c) => (c[1] as unknown as { language: string }).language)).toEqual(['tr', 'en', 'tr']);
  await expect(isci.coz({ sesB64: Buffer.from('webm').toString('base64') })).rejects.toThrow('WAV');
  expect(readdirSync(klasor)).toEqual([]);
});

it('model inerken uyandırma sessiz bekler, dikte yüzdeyi söyler; çöken motor yeniden açılır', async () => {
  const klasor = klasorAc();
  const sesB64 = Buffer.from('RIFF....').toString('base64');
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  try {
    const inen = isciKur({ klasor, sunucuFn: (_k: string, _m: string, ilerleme: (y: number) => void) => { ilerleme(34); return new Promise(() => {}); } });
    const uyandirma = inen.coz({ sesB64, komut: 'nova' });
    const dikte = expect(inen.coz({ sesB64 })).rejects.toThrow('%34');
    await vi.waitFor(() => { vi.advanceTimersByTime(1500); return Promise.race([uyandirma, Promise.reject(new Error('bekliyor'))]); });
    expect(await uyandirma).toBe('');
    vi.advanceTimersByTime(1500);
    await dikte;
  } finally { vi.useRealTimers(); }
  let canli = true;
  const sunucuFn = vi.fn(async () => ({ canliMi: () => canli, coz: async () => 'Hey Nova.' }));
  const isci = isciKur({ klasor, sunucuFn });
  await isci.coz({ sesB64, komut: 'nova' });
  canli = false;
  await isci.coz({ sesB64, komut: 'nova' });
  expect(sunucuFn).toHaveBeenCalledTimes(2);
});

it('özeti tutmayan indirme dosya bırakmaz', async () => {
  const sunucu = createServer((_i, y) => y.end('model')).listen(0, '127.0.0.1');
  await new Promise((coz) => sunucu.once('listening', coz));
  const adres = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}/`;
  const klasor = klasorAc();
  const hedef = path.join(klasor, 'm.bin');
  try {
    await expect(indir({ adres, ozet: 'yanlis' }, hedef)).rejects.toThrow('özeti');
    expect(readdirSync(klasor)).toEqual([]);
    await indir({ adres, ozet: createHash('sha256').update('model').digest('hex') }, hedef);
    expect(existsSync(hedef)).toBe(true);
  } finally { sunucu.close(); }
});

it('ses izi koruması kapalıyken geçirir, açıkken doğrulanamayan sesi reddeder', async () => {
  const klasor = klasorAc();
  expect(await sesIziUygunMu(klasor, Buffer.from('ses'), 'olmayan-komut')).toBe(true);
  writeFileSync(path.join(klasor, 'wake-speaker-required'), '');
  expect(await sesIziUygunMu(klasor, Buffer.from('ses'), 'olmayan-komut')).toBe(false);
});
