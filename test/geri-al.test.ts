import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { GeriAlmaHatasi, JobManager, sdkTemelSecenekleri, userMessage } from '../src/server/runner/jobs.ts';
import { AsyncQueue } from '../src/server/runner/queue.ts';
import { createGuard } from '../src/server/security.ts';

const klasorler: string[] = [];
const gecici = (ad: string) => { const k = mkdtempSync(path.join(os.tmpdir(), ad)); klasorler.push(k); return k; };
afterEach(() => { for (const k of klasorler.splice(0)) rmSync(k, { recursive: true, force: true }); });

function kur(durum: 'idle' | 'running' = 'idle', ek: Record<string, unknown> = {}, onTurSonu?: (b: { ajan: string; gorev: string; basarili: boolean }) => void) {
  const dataDir = gecici('geri-al-');
  writeFileSync(path.join(dataDir, 'jobs.json'), JSON.stringify([{
    id: 'job-g', cwd: dataDir, title: 'Sayfayı düzelt', createdAt: '2026-12-16T09:00:00.000Z',
    state: 'closed', model: 'claude-opus-5-5', mod: 'bypassPermissions', etkinlik: [], ...ek,
  }]));
  const manager = new JobManager(dataDir, () => {}, () => {}, { onTurSonu });
  const info = manager.get('job-g')!;
  info.state = durum;
  const rewindFiles = vi.fn(async (_id: string, o?: { dryRun?: boolean }) => ({
    canRewind: true, filesChanged: [path.join(dataDir, 'src', 'a.ts'), path.join(dataDir, 'b.css')], insertions: 4, deletions: 2, dry: o?.dryRun,
  }));
  const ic = manager as unknown as {
    live: Map<string, unknown>;
    kontrolNoktasiEkle: (i: typeof info, m: ReturnType<typeof userMessage>) => ReturnType<typeof userMessage>;
  };
  ic.live.set('job-g', { info, input: new AsyncQueue(), query: { rewindFiles } });
  return { manager, info, rewindFiles, nokta: (m = userMessage('x')) => ic.kontrolNoktasiEkle.call(manager, info, m) };
}

describe('son turu geri al', () => {
  it('SDK dosya yedeğini açar ve her operatör mesajına kimlik verir', () => {
    expect(sdkTemelSecenekleri({ cwd: '.', model: 'claude-opus-5-5', mod: 'plan' }).enableFileCheckpointing).toBe(true);
    expect(userMessage('a').uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(userMessage('a').uuid).not.toBe(userMessage('a').uuid);
  });

  it('önce önizler, sonra son mesaja döner; bir sonraki geri alma bir önceki tura gider', async () => {
    const { manager, info, rewindFiles, nokta } = kur();
    const ilk = nokta();
    const ikinci = nokta();
    expect(info.kontrolNoktasi).toBe(2);
    const onizleme = await manager.geriAl('job-g', true);
    expect(onizleme).toEqual({ nokta: ikinci.uuid, dosyalar: [path.join('src', 'a.ts'), 'b.css'], ekleme: 4, silme: 2 });
    expect(rewindFiles).toHaveBeenLastCalledWith(ikinci.uuid, { dryRun: true });
    expect(info.kontrolNoktasi).toBe(2);
    await manager.geriAl('job-g', false);
    expect(rewindFiles).toHaveBeenLastCalledWith(ikinci.uuid, { dryRun: false });
    expect(info.kontrolNoktasi).toBe(1);
    expect(info.etkinlik.at(-1)?.metin).toContain('geri alındı');
    await manager.geriAl('job-g', false);
    expect(rewindFiles).toHaveBeenLastCalledWith(ilk.uuid, { dryRun: false });
    await expect(manager.geriAl('job-g', true)).rejects.toThrow('Geri alınacak tur yok');
  });

  it('geri alınan tur başkanın başarı oranına hata yazılır; önizleme yazılmaz', async () => {
    const sonuclar: Array<{ ajan: string; gorev: string; basarili: boolean }> = [];
    const { manager, nokta } = kur('idle', {}, (b) => sonuclar.push(b));
    nokta();
    await manager.geriAl('job-g', true);
    expect(sonuclar).toEqual([]);
    await manager.geriAl('job-g', false);
    expect(sonuclar).toEqual([{ ajan: 'claude', gorev: 'Sayfayı düzelt', basarili: false }]);
  });

  it('dosya değişmemişse geri alma başarı oranını değiştirmez', async () => {
    const sonuclar: unknown[] = [];
    const { manager, nokta, rewindFiles } = kur('idle', {}, (b) => sonuclar.push(b));
    rewindFiles.mockResolvedValue({ canRewind: true, filesChanged: [], insertions: 0, deletions: 0, dry: false });
    nokta();
    await manager.geriAl('job-g', false);
    expect(sonuclar).toEqual([]);
  });

  it('Claude bir sonraki mesajda geri alındığını öğrenir', async () => {
    const { manager, nokta } = kur();
    nokta();
    await manager.geriAl('job-g', false);
    const ic = manager as unknown as { denetimliGirdi: (i: unknown, m: string) => { mesaj: ReturnType<typeof userMessage> } };
    const ilk = ic.denetimliGirdi.call(manager, manager.get('job-g'), 'devam et');
    expect(String(ilk.mesaj.message.content)).toMatch(/^Not: Operatör son turda .*2 dosya.*\n\ndevam et$/s);
    const ikinci = ic.denetimliGirdi.call(manager, manager.get('job-g'), 'devam et');
    expect(ikinci.mesaj.message.content).toBe('devam et');
  });

  it('tur sürerken, GPT/Gemini işinde ve oturum kapalıyken yapılmaz', async () => {
    const calisan = kur('running');
    calisan.nokta();
    await expect(calisan.manager.geriAl('job-g', true)).rejects.toBeInstanceOf(GeriAlmaHatasi);
    expect(calisan.rewindFiles).not.toHaveBeenCalled();

    const gpt = kur('idle', { ajan: 'gpt', model: 'gpt-6.2-sol', dogrudan: { ajan: 'gpt', model: 'gpt-6.2-sol' } });
    gpt.nokta();
    await expect(gpt.manager.geriAl('job-g', true)).rejects.toThrow('yalnız Claude');

    const kapali = kur();
    kapali.nokta();
    (kapali.manager as unknown as { live: Map<string, unknown> }).live.clear();
    await expect(kapali.manager.geriAl('job-g', true)).rejects.toThrow('Oturum kapalı');
  });

  it('SDK geri alamazsa sebebini söyler, hiçbir şeyi silmez', async () => {
    const { manager, info, rewindFiles, nokta } = kur();
    nokta();
    rewindFiles.mockResolvedValueOnce({ canRewind: false, error: 'yedek yok' } as never);
    await expect(manager.geriAl('job-g', false)).rejects.toThrow('yedek yok');
    expect(info.kontrolNoktasi).toBe(1);
  });

  it('API: önizleme, 409 sebebi, geçersiz gövde ve jetonsuz istek', async () => {
    const app = Fastify();
    const guard = createGuard(4546);
    const headers = { host: '127.0.0.1:4546', origin: 'http://127.0.0.1:4546', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    const geriAl = vi.fn(async (_id: string, dene: boolean) => {
      if (!dene) throw new GeriAlmaHatasi('Tur sürüyor; önce bitmesini bekle ya da durdur.');
      return { dosyalar: ['a.ts'], ekleme: 1, silme: 0, nokta: 'n1' };
    });
    apiKaydet(app, {
      durumOku: () => ({}) as never, envanterOku: async () => [], raporOku: () => undefined, isVarMi: (id) => id === 'var',
      komutBaslat: () => ({ id: 't' }), mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {}, geriAl,
    });
    const onizle = await app.inject({ method: 'POST', url: '/api/is/var/geri-al', headers, payload: { dene: true } });
    expect(onizle.json()).toEqual({ dosyalar: ['a.ts'], ekleme: 1, silme: 0, nokta: 'n1' });
    // Onay, görülen önizlemenin tur kimliğini taşımak zorunda; önceki önizleme onun yerine geçmez.
    const kimliksiz = await app.inject({ method: 'POST', url: '/api/is/var/geri-al', headers, payload: {} });
    expect(kimliksiz.statusCode).toBe(409);
    expect(kimliksiz.json().hata).toContain('önizle');
    expect(geriAl).toHaveBeenCalledOnce();
    const red = await app.inject({ method: 'POST', url: '/api/is/var/geri-al', headers, payload: { nokta: 'n1' } });
    expect(geriAl).toHaveBeenLastCalledWith('var', false, 'n1');
    expect(red.statusCode).toBe(409);
    expect(red.json().hata).toContain('Tur sürüyor');
    expect((await app.inject({ method: 'POST', url: '/api/is/yok/geri-al', headers, payload: {} })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/is/var/geri-al', headers, payload: { hepsi: true } })).statusCode).toBe(400);
    const jetonsuz = await app.inject({ method: 'POST', url: '/api/is/var/geri-al', headers: { host: headers.host, origin: headers.origin }, payload: {} });
    expect(jetonsuz.statusCode).toBe(403);
    expect(geriAl).toHaveBeenCalledTimes(2);
    await app.close();
  });
});

describe('son turu geri al · panel', () => {
  const oku = (d: string) => readFileSync(new URL('../' + d, import.meta.url), 'utf8');
  it('düğme yalnız sunucu "geri alınabilir" dediğinde görünür, iki adımlıdır', () => {
    expect(oku('public/index.html')).toContain('<button id="sohbet-geri-al" type="button" hidden');
    expect(oku('public/sohbet.js')).toContain('is?.geriAlinabilir');
    const app = oku('public/app.js');
    expect(app).toContain("istek(uc, { dene: true })");
    expect(app).toContain('istek(uc, { nokta })');
    expect(app.indexOf("istek(uc, { dene: true })")).toBeGreaterThan(app.indexOf('if (geriAlOnay?.id === id)'));
    expect(oku('src/server/durum.ts')).toMatch(/canli && job\.kontrolNoktasi && !job\.dogrudan && !job\.yedek && job\.state !== 'running'/);
  });
});
