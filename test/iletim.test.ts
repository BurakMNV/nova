import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IletimDeposu, iletimAnlik, type IletimAltIs } from '../src/server/iletim.ts';
import { JobManager, type JobRecord } from '../src/server/runner/jobs.ts';
import { AsyncQueue } from '../src/server/runner/queue.ts';

const an = '2026-12-29T12:00:00.000Z';
const once = '2026-12-29T11:59:00.000Z';
const sonra = '2026-12-29T12:01:00.000Z';
const geciciler: string[] = [];
function klasor() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nova-iletim-'));
  geciciler.push(dir);
  return dir;
}
afterEach(() => {
  vi.useRealTimers();
  for (const dir of geciciler.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function alt(id: string, ek: Partial<IletimAltIs['is']> = {}, kesinBag = true): IletimAltIs {
  return { is: { id, ajan: 'gpt', basladi: once, durum: 'calisiyor', ...ek }, kesinBag };
}

describe('iletim kanıtı', () => {
  it('başlangıç, bitiş ve bağın kesinliğini mesaj anında dondurur', () => {
    const kayit = iletimAnlik('ana', 'claude', 'mesaj', an, [
      alt('eski'), alt('yeni', { basladi: sonra }), alt('biten', { durum: 'tamam', bitti: once }),
      alt('tahmin', { durum: 'tamam', bitti: once }, false), alt('esit', { basladi: an }),
      alt('esit-bitis', { durum: 'tamam', bitti: an }), alt('kanitsiz-bitis', { durum: 'yarida' }), alt('eski'),
    ]);
    expect(Object.fromEntries(kayit.hedefler.map(({ id, durum }) => [id, durum]))).toEqual({
      ana: 'bilinmiyor', eski: 'oncekiTalimatlaCalisiyor', biten: 'oncedenBitti',
      tahmin: 'bilinmiyor', esit: 'bilinmiyor', 'esit-bitis': 'bilinmiyor', 'kanitsiz-bitis': 'bilinmiyor',
    });
  });

  it('atomik depoyu sınırlı tutar ve eski kayıtları budar', () => {
    const dir = klasor();
    const depo = new IletimDeposu(dir);
    for (let i = 0; i < 260; i++) depo.yaz(iletimAnlik('ana', 'claude', String(i), an, []), 'gonderildi');
    const tekrar = new IletimDeposu(dir);
    expect(tekrar.oku('ana', '0')).toBeUndefined();
    expect(tekrar.oku('ana', '259')?.hedefler[0]?.durum).toBe('gonderildi');
    expect(readFileSync(path.join(dir, 'iletim.json')).byteLength).toBeLessThan(512 * 1024);
  });

  it('aynı mesajı tek kez kuyruğa alır, gerçekten yeni tura girince günceller ve yeniden yükler', async () => {
    vi.setSystemTime(new Date(an));
    const dir = klasor();
    writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify([{ id: 'ana', cwd: dir, title: 'Menü işi',
      state: 'closed', createdAt: once, sessionId: 'oturum', ajan: 'claude', model: 'claude-sonnet-4-6', mod: 'acceptEdits' }]));
    const bagliAltlar = [alt('eski'), alt('tahmin', {}, false)];
    const secenek = { beyin: false as const, iletimHedefleri: () => bagliAltlar };
    const manager = new JobManager(dir, () => {}, () => {}, secenek);
    const info = manager.get('ana')!;
    info.state = 'running';
    const input = new AsyncQueue<SDKUserMessage>();
    const ic = manager as unknown as {
      live: Map<string, { info: JobRecord; input: AsyncQueue<SDKUserMessage>; query: object }>;
      onMessage: (is: JobRecord, mesaj: SDKMessage) => void;
    };
    ic.live.set(info.id, { info, input, query: {} });
    const metin = 'Logoyu değiştirmeyin. Sadece yazıları düzeltin.';
    const olustur = (m = manager) => m.send('ana', metin, undefined, undefined, undefined, 'duzeltme');
    olustur();
    bagliAltlar.push(alt('sonradan', { basladi: sonra }));
    olustur();
    const bekleyen = manager.getAkis('ana')!.filter((o) => o.tur === 'operator');
    expect(bekleyen).toHaveLength(1);
    expect(bekleyen[0]).toMatchObject({ id: 'duzeltme', operatorIslenmedi: true, iletim: { hedefler: [
      { id: 'ana', durum: 'kuyrukta' }, { id: 'eski', durum: 'oncekiTalimatlaCalisiyor' }, { id: 'tahmin', durum: 'bilinmiyor' },
    ] } });
    ic.onMessage(info, { type: 'result', subtype: 'success', is_error: false, duration_ms: 1000, result: 'Önceki tur bitti' } as SDKMessage);
    expect((await input[Symbol.asyncIterator]().next()).value.message.content).toBe(metin);
    expect(manager.getAkis('ana')!.filter((o) => o.tur === 'operator')).toHaveLength(1);
    expect(manager.getAkis('ana')!.find((o) => o.id === 'duzeltme')?.iletim?.hedefler[0]?.durum).toBe('yeniTurdaYerAldi');
    expect(manager.getAkis('ana')!.find((o) => o.tur === 'sonuc')?.turSonucu).toBe('tamam');
    expect(readFileSync(path.join(dir, 'iletim.json'), 'utf8')).not.toContain(metin);
    const tekrar = new JobManager(dir, () => {}, () => {}, secenek);
    olustur(tekrar);
    expect(tekrar.getAkis('ana')!.filter((o) => o.tur === 'operator')).toEqual(manager.getAkis('ana')!.filter((o) => o.tur === 'operator'));
  });
});
