import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import type { ModelGrubu } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { BaskanKaynagi } from '../src/server/baskan-kaynak.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import { createGuard } from '../src/server/security.ts';
import { yonlendir } from '../src/server/yonlendirici.ts';

const klasorler: string[] = [];
const gecici = (ad: string) => { const k = mkdtempSync(path.join(os.tmpdir(), ad)); klasorler.push(k); return k; };
afterEach(() => { for (const k of klasorler.splice(0)) rmSync(k, { recursive: true, force: true }); });

const gruplar: ModelGrubu[] = [
  { ajan: 'claude', ad: 'Claude', varsayilan: 'claude-opus-5-5', modeller: [{ id: 'claude-opus-5-5', ad: 'Opus' }, { id: 'claude-haiku-5-5', ad: 'Haiku' }] },
  { ajan: 'gpt', ad: 'GPT', varsayilan: 'gpt-6.2-sol', modeller: [{ id: 'gpt-6.2-sol', ad: 'GPT 6.2' }] },
  { ajan: 'gemini', ad: 'Gemini', varsayilan: 'gemini-4-pro-high', modeller: [{ id: 'gemini-4-pro-high', ad: 'Gemini' }] },
];

describe('yönlendirici + değişken başkan', () => {
  it('bağlantı işi her modda bağlantıyı tutan ajana gider', () => {
    for (const mod of ['otomatik', 'ekonomik', 'kalite', 'manuel'] as const) {
      const y = yonlendir({
        metin: 'Instagram son videoma reklam çık', gruplar,
        envanter: [{ ajan: 'codex', kapsam: 'genel', ad: 'meta', host: 'mcp.facebook.com' }],
        baskan: { ayar: { mod } },
      });
      expect(y).toMatchObject({ tur: 'baglanti', ajan: 'gpt' });
    }
  });
  it('genel işte karar ve gerekçe döner; ekonomik mod basit işte hafif model seçer', () => {
    const y = yonlendir({ metin: 'Başlıktaki yazım hatasını düzelt', gruplar, envanter: [], baskan: { ayar: { mod: 'ekonomik' } } });
    expect(y).toMatchObject({ tur: 'genel', model: 'claude-haiku-5-5', karar: { mod: 'ekonomik', karmasiklik: 'basit', seviye: 1 } });
    expect(y.tur === 'genel' && y.neden).toContain('Ekonomik');
  });
  it('manuel modda eski sade seçim, operatörün modeli her zaman kazanır', () => {
    const y = yonlendir({ metin: 'Rakipleri araştır', gruplar, envanter: [], baskan: { ayar: { mod: 'manuel' } } });
    expect(y).toMatchObject({ tur: 'genel', ajan: 'gemini' });
    expect(y.tur === 'genel' && y.karar).toBeUndefined();
    const s = yonlendir({ metin: 'Rakipleri araştır', gruplar, envanter: [], istenen: 'claude', baskan: { ayar: { mod: 'kalite' } } });
    expect(s).toMatchObject({ tur: 'genel', ajan: 'claude', neden: 'Operatörün seçtiği model' });
  });
  it('tüm kotalar doluyken model başlatılmaz', () => {
    const y = yonlendir({ metin: 'kodu düzelt', gruplar, envanter: [], limitler: { claude: { mod: 'DUR' }, gpt: { mod: 'DUR' }, gemini: { mod: 'DUR' } }, baskan: { ayar: {} } });
    expect(y.tur).toBe('model-yok');
  });
});

describe('/api/baskan', () => {
  it('modu okur, değiştirir, geçersiz modu reddeder ve havuzu gösterir', async () => {
    const app = Fastify();
    const guard = createGuard(4545);
    const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    const baskan = new BaskanKaynagi(path.join(gecici('baskan-api-'), 'baskan.json'));
    apiKaydet(app, {
      baskan,
      durumOku: () => ({ limitler: { claude: { mod: 'NORMAL', bes: { kullanilan: 40 }, hafta: { kullanilan: 10 } } } }) as never,
      envanterOku: async () => [], raporOku: () => undefined, isVarMi: () => false,
      komutBaslat: () => ({ id: 't' }), mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {},
    });
    const ilk = await app.inject({ method: 'GET', url: '/api/baskan', headers });
    expect(ilk.json().ayar.mod).toBe('otomatik');
    expect(ilk.json().modlar.map((m: { id: string }) => m.id)).toEqual(['otomatik', 'ekonomik', 'kalite', 'manuel']);
    expect(ilk.json().havuz).toEqual(expect.arrayContaining([
      expect.objectContaining({ ajan: 'claude', kalan: 60, durum: 'uygun' }),
      expect.objectContaining({ ajan: 'gpt', durum: 'bilinmiyor' }),
    ]));
    const deg = await app.inject({ method: 'POST', url: '/api/baskan', headers, payload: { mod: 'kalite', ucretliApi: true } });
    expect(deg.json().ayar).toMatchObject({ mod: 'kalite', ucretliApi: true });
    expect(baskan.ayar().mod).toBe('kalite');
    const kotu = await app.inject({ method: 'POST', url: '/api/baskan', headers, payload: { mod: 'hizli' } });
    expect(kotu.statusCode).toBe(400);
    const ek = await app.inject({ method: 'POST', url: '/api/baskan', headers, payload: { ucretliModeller: ['x'] } });
    expect(ek.statusCode).toBe(400);
    await app.close();
  });
});

describe('iş sonu başarı kaydı', () => {
  it('başarılı ve hatalı Claude turu başkana bildirilir, durdurulan tur sayılmaz', () => {
    const dataDir = gecici('baskan-is-');
    writeFileSync(path.join(dataDir, 'jobs.json'), JSON.stringify([{
      id: 'job-b', cwd: dataDir, title: 'API testini düzelt', createdAt: '2026-12-16T09:00:00.000Z',
      state: 'closed', model: 'claude-opus-5-5', mod: 'bypassPermissions', etkinlik: [],
    }]));
    const bildirim: Array<{ ajan: string; gorev: string; basarili: boolean }> = [];
    const manager = new JobManager(dataDir, () => {}, () => {}, { onTurSonu: (b) => bildirim.push(b) });
    const info = manager.get('job-b')!;
    info.state = 'running';
    const ic = manager as unknown as { onMessage: (i: typeof info, m: SDKMessage) => void; stopping: Set<string> };
    const sonuc = (subtype: string, is_error: boolean) => ic.onMessage.call(manager, info, { type: 'result', subtype, is_error, duration_ms: 1, result: 'x' } as unknown as SDKMessage);
    sonuc('success', false);
    sonuc('error_during_execution', true);
    ic.stopping.add('job-b');
    sonuc('error_during_execution', true);
    expect(bildirim).toEqual([
      { ajan: 'claude', gorev: 'API testini düzelt', basarili: true },
      { ajan: 'claude', gorev: 'API testini düzelt', basarili: false },
    ]);
  });
  it('dinleyici hata atsa da iş bozulmaz', () => {
    const dataDir = gecici('baskan-is2-');
    writeFileSync(path.join(dataDir, 'jobs.json'), JSON.stringify([{
      id: 'job-c', cwd: dataDir, title: 'x', createdAt: '2026-12-16T09:00:00.000Z', state: 'closed', model: 'claude-opus-5-5', mod: 'bypassPermissions', etkinlik: [],
    }]));
    const manager = new JobManager(dataDir, () => {}, () => {}, { onTurSonu: () => { throw new Error('disk dolu'); } });
    const info = manager.get('job-c')!;
    info.state = 'running';
    const ic = manager as unknown as { onMessage: (i: typeof info, m: SDKMessage) => void };
    expect(() => ic.onMessage.call(manager, info, { type: 'result', subtype: 'success', is_error: false, duration_ms: 1, result: 'x' } as unknown as SDKMessage)).not.toThrow();
    expect(manager.get('job-c')!.state).toBe('idle');
  });
});
