import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { GorselEk } from '../src/shared/model.ts';
import { anaAkisSec, komutYonlendir } from '../src/server/anaAkis.ts';
import type { JobManager, JobRecord } from '../src/server/runner/jobs.ts';

const proje = path.join('projeler', 'ana');

function isKaydi(alanlar: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'ana-is',
    cwd: proje,
    title: 'Ana iş',
    createdAt: '2026-12-11T10:00:00.000Z',
    state: 'idle',
    ajan: 'claude',
    model: 'claude-opus-5-5',
    mod: 'plan',
    sessionId: 'ana-oturum',
    etkinlik: [],
    ...alanlar,
  };
}

function sahteJobs(isler: JobRecord[]) {
  return {
    list: vi.fn(() => isler),
    send: vi.fn<JobManager['send']>(),
    start: vi.fn<JobManager['start']>(() => isKaydi({ id: 'yeni-is', state: 'starting' })),
  };
}

describe('anaAkisSec', () => {
  it.skipIf(process.platform !== 'win32')('Windows yollarını harf ve ayraç farkıyla eşleştirir', () => {
    const is = isKaydi({ cwd: 'C:\\X' });

    expect(anaAkisSec([is], 'c:/x')).toBe(is);
  });

  it('en yeni güncellemeyi seçer ve güncellemesi yoksa oluşturulma tarihini kullanır', () => {
    const ilk = isKaydi({ createdAt: '2026-12-11T09:00:00.000Z', updatedAt: '2026-12-11T12:00:00.000Z' });
    const ikinci = isKaydi({ createdAt: '2026-12-11T10:00:00.000Z', updatedAt: '2026-12-11T11:00:00.000Z' });
    const ucuncu = isKaydi({ createdAt: '2026-12-11T13:00:00.000Z' });

    expect(anaAkisSec([ikinci, ilk], proje)).toBe(ilk);
    expect(anaAkisSec([ucuncu, ilk, ikinci], proje)).toBe(ucuncu);
  });
});

describe('komutYonlendir', () => {
  it('Claude kimliği oluşmadan yedekte tamamlanan işe takip mesajını ekler', () => {
    const jobs = sahteJobs([isKaydi({ sessionId: undefined, yedek: { ajan: 'GPT' } })]);
    expect(komutYonlendir(jobs, proje, 'takip', {})).toEqual({ id: 'ana-is', devam: true });
    expect(jobs.send).toHaveBeenCalledExactlyOnceWith('ana-is', 'takip', undefined, undefined);
    expect(jobs.start).not.toHaveBeenCalled();
  });

  it('aynı projenin oturumlu idle işine metni, görselleri ve onayı ekler', () => {
    const jobs = sahteJobs([isKaydi({ cwd: path.resolve(proje) })]);
    const gorseller: GorselEk[] = [{ tip: 'image/png', veri: 'AA==' }];

    expect(komutYonlendir(jobs, proje, 'takip', {
      model: 'yok-say', mod: 'acceptEdits', gorseller, onayId: 'onay-1',
    })).toEqual({ id: 'ana-is', devam: true });
    expect(jobs.send).toHaveBeenCalledExactlyOnceWith('ana-is', 'takip', gorseller, 'onay-1');
    expect(jobs.start).not.toHaveBeenCalled();
  });

  it('yeniIs true olduğunda bayrağı aktarmadan yeni iş başlatır', () => {
    const jobs = sahteJobs([isKaydi()]);

    expect(komutYonlendir(jobs, proje, 'yeni konu', { yeniIs: true, mod: 'plan' })).toEqual({ id: 'yeni-is' });
    expect(jobs.start).toHaveBeenCalledExactlyOnceWith({ cwd: proje, prompt: 'yeni konu', mod: 'plan' });
    expect(jobs.send).not.toHaveBeenCalled();
  });

  it.each(['starting', 'running'] as const)('%s işi oturum kimliği henüz yokken de kullanır', (state) => {
    const jobs = sahteJobs([isKaydi({ state, sessionId: undefined })]);

    expect(komutYonlendir(jobs, proje, 'takip', { yeniIs: false })).toEqual({ id: 'ana-is', devam: true });
    expect(jobs.send).toHaveBeenCalledExactlyOnceWith('ana-is', 'takip', undefined, undefined);
    expect(jobs.start).not.toHaveBeenCalled();
  });

  it('kapalı, hatalı, oturumsuz idle veya başka projedeki işler varken yeni iş başlatır', () => {
    const jobs = sahteJobs([
      isKaydi({ state: 'closed' }),
      isKaydi({ state: 'error' }),
      isKaydi({ sessionId: undefined }),
      isKaydi({ cwd: path.join('projeler', 'diger') }),
    ]);

    expect(komutYonlendir(jobs, proje, 'ilk komut', {})).toEqual({ id: 'yeni-is' });
    expect(jobs.start).toHaveBeenCalledExactlyOnceWith({ cwd: proje, prompt: 'ilk komut' });
    expect(jobs.send).not.toHaveBeenCalled();
  });

  it('açık oturum seçimini yeniIs ve proje ana akışından önce uygular', () => {
    const jobs = sahteJobs([
      isKaydi(),
      isKaydi({ id: 'kapali-is', sessionId: 'secilen-oturum', state: 'closed' }),
      isKaydi({ id: 'secilen-is', sessionId: 'secilen-oturum', state: 'running' }),
    ]);

    expect(komutYonlendir(jobs, proje, 'devam et', { devam: 'secilen-oturum', yeniIs: true }))
      .toEqual({ id: 'secilen-is', devam: true });
    expect(jobs.send).toHaveBeenCalledExactlyOnceWith('secilen-is', 'devam et', undefined, undefined);
    expect(jobs.start).not.toHaveBeenCalled();
  });

  it('seçilen oturumun canlı işi yoksa oturum kimliğiyle iş başlatır', () => {
    const jobs = sahteJobs([isKaydi(), isKaydi({ sessionId: 'eski-oturum', state: 'error' })]);

    expect(komutYonlendir(jobs, proje, 'devam et', { devam: 'eski-oturum' })).toEqual({ id: 'yeni-is' });
    expect(jobs.start).toHaveBeenCalledExactlyOnceWith({ cwd: proje, prompt: 'devam et', devam: 'eski-oturum' });
    expect(jobs.send).not.toHaveBeenCalled();
  });
});
