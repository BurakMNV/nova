import { describe, expect, it } from 'vitest';
import type { BekleyenKarar, Is } from '../src/shared/model.ts';
import type { JobRecord } from '../src/server/runner/jobs.ts';
import { DurumMerkezi } from '../src/server/durum.ts';

const an = Date.parse('2026-12-29T12:00:00.000Z');
const once = (dk: number) => new Date(an - dk * 60_000).toISOString();

const job = (ek: Partial<JobRecord> = {}): JobRecord => ({
  id: 'panel-1', ajan: 'claude', cwd: 'D:/p', title: 'Menüyü yenile', createdAt: once(120), updatedAt: once(60), endedAt: once(60),
  state: 'closed', model: 'claude-opus-5-5', mod: 'default', sessionId: 's1', etkinlik: [], ...ek,
});
const terminal = (ek: Partial<Is> = {}): Is => ({
  id: 'oturum:s1', ajan: 'claude', tur: 'oturum', mesajAlir: false, kaynak: 'uygulama', model: 'claude-opus-5-6', sessionId: 's1',
  rol: 'yonetim', gorev: 'terminal başlığı', proje: 'D:/p', durum: 'calisiyor', basladi: once(120), sonHareket: once(0),
  etkinlik: [{ id: 'e1', t: once(0), tur: 'metin', metin: 'Terminalden sürüyor' }], ...ek,
});
const merkez = (joblar: JobRecord[], oturumlar: Is[], hariciler: BekleyenKarar[] = []) => new DurumMerkezi({
  config: { projeKokleri: [], bitenSaat: 48 }, baskanlar: () => joblar, baskanCanliMi: () => false, defterIsleri: () => [],
  oturumIsleri: () => oturumlar, hariciBekleyenler: () => hariciler, limitler: () => ({}), plan: () => undefined,
});

describe('Panelde kapalı, terminalde süren oturum', () => {
  it('tek kartta çalışıyor görünür ve sayaca girer', () => {
    const m = merkez([job()], [terminal()]);
    const d = m.anlik(an);
    expect(d.isler).toHaveLength(1);
    expect(d.sayac.claude).toBe(1);
    // Panel kartının kimliği ve adı korunur; durum, son hareket ve akış terminalden gelir.
    expect(d.isler[0]).toMatchObject({
      id: 'panel-1', gorev: 'Menüyü yenile', sessionId: 's1', durum: 'calisiyor', sonHareket: once(0),
      etkinlik: [{ metin: 'Terminalden sürüyor' }],
    });
    expect(d.isler[0]?.bitti).toBeUndefined();
    // Panel bu süreci yönetmez: durdur ve mesaj düğmesi vermez, akışı oturum dosyasından okur.
    expect(d.isler[0]).toMatchObject({ tur: 'oturum', mesajAlir: false });
    expect(m.terminaldeSurenOturum('panel-1')).toBe('s1');
  });

  it('hata ile kapanmış ve listeden düşmüş eski iş de geri gelir, eski hatası taşınmaz', () => {
    const eski = job({ state: 'error', lastError: 'patladı', createdAt: once(9000), updatedAt: once(8000), endedAt: once(8000) });
    const d = merkez([eski], [terminal()]).anlik(an);
    expect(d.isler.map((i) => [i.id, i.durum, i.hata])).toEqual([['panel-1', 'calisiyor', undefined]]);
    expect(d.hafta?.gunler).toEqual([]);
  });

  it('aynı oturumun birden çok kapalı kartı varsa yalnız sonuncusu kalır', () => {
    const d = merkez([job({ id: 'ilk', endedAt: once(90) }), job()], [terminal()]).anlik(an);
    expect(d.isler.map((i) => i.id)).toEqual(['panel-1']);
  });

  it('terminalde bekleyen karar tek karta bağlanır', () => {
    const karar: BekleyenKarar = { id: 'harici:s1:a', isId: '', tur: 'harici', ajan: 'claude', baslik: 'Soru', ozet: '', proje: 'D:/p', ilkT: once(1) };
    expect(merkez([job()], [terminal()], [karar]).anlik(an).bekleyenler[0]?.isId).toBe('panel-1');
  });

  it('panel yeni kapattığında, terminal de kapalıyken ya da iş panelde sürerken kart değişmez', () => {
    const durumlar = (j: JobRecord, t: Is) => {
      const m = merkez([j], [t]);
      expect(m.anlik(an).isler).toHaveLength(1);
      expect(m.terminaldeSurenOturum('panel-1')).toBeUndefined();
      return m.anlik(an).isler[0]?.durum;
    };
    // Kapanırken dosyaya düşen son satır yeniden başlama değildir.
    expect(durumlar(job({ endedAt: once(1) }), terminal({ sonHareket: new Date(an - 58_000).toISOString() }))).toBe('kapali');
    expect(durumlar(job(), terminal({ durum: 'kapali' }))).toBe('kapali');
    expect(durumlar(job({ state: 'idle', endedAt: undefined }), terminal())).toBe('bekliyor');
  });
});
