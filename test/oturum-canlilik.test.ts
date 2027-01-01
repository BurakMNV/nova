import { appendFileSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OturumKaynagi, oturumDokumuOku } from '../src/server/kaynaklar/oturumlar.ts';
import { BostaIzleyici } from '../src/server/bosta.ts';

const simdi = Date.parse('2026-12-11T12:00:00Z');
const eski = simdi - 121_000;
const kullanici = { type: 'user', message: { content: 'Oturum başlığı' } };
const turSonu = { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bitti.' }] } };
const ekKayit = { type: 'system', subtype: 'stop_hook_summary' };
const dokum = (...satirlar: object[]) => satirlar.map((satir) => JSON.stringify(satir)).join('\n') + '\n';

describe('harici Claude oturumunun canlılığı', () => {
  let dizin: string;
  let kaynak: OturumKaynagi;

  beforeEach(() => {
    dizin = mkdtempSync(path.join(os.tmpdir(), 'orkestra-canlilik-'));
    mkdirSync(path.join(dizin, 'projects', 'proje'), { recursive: true });
    mkdirSync(path.join(dizin, 'sessions'));
    kaynak = new OturumKaynagi(dizin, 60, () => new Set(), () => {});
    vi.spyOn(Date, 'now').mockReturnValue(simdi);
  });

  afterEach(() => {
    kaynak.kapat();
    vi.restoreAllMocks();
    rmSync(dizin, { recursive: true, force: true });
  });

  function durum() {
    kaynak.tara(false);
    return kaynak.isler()[0]?.durum;
  }

  function yaz(sonYazim: number, ...satirlar: object[]) {
    const yol = path.join(dizin, 'projects', 'proje', 'oturum.jsonl');
    writeFileSync(yol, dokum(...satirlar));
    utimesSync(yol, sonYazim / 1000, sonYazim / 1000);
    return yol;
  }

  it('döküm yeni olsa da PID kaydı silinen ve süreci biten oturumu sonraki taramada kapatır', () => {
    const pid = 2_147_483_647;
    const kayit = path.join(dizin, 'sessions', `${pid}.json`);
    writeFileSync(kayit, JSON.stringify({ pid, sessionId: 'oturum' }));
    yaz(simdi, kullanici);

    const pidYok = Object.assign(new Error('Süreç yok'), { code: 'ESRCH' });
    const kill = vi.spyOn(process, 'kill').mockReturnValueOnce(true).mockImplementationOnce(() => {
      throw pidYok;
    });
    expect(durum()).toBe('calisiyor');
    unlinkSync(kayit);
    expect(durum()).toBe('kapali');
    expect(kill).toHaveBeenNthCalledWith(1, pid, 0);
    expect(kill).toHaveBeenNthCalledWith(2, pid, 0);
  });

  it('aynı oturumun başka bir kayıtlı süreci canlıysa yeni dökümü çalışıyor gösterir', () => {
    const oluPid = 2_147_483_647;
    for (const pid of [oluPid, process.pid]) {
      writeFileSync(path.join(dizin, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: 'oturum' }));
    }
    yaz(simdi, kullanici);
    expect(durum()).toBe('calisiyor');
  });

  it('yaş penceresini aşmış dökümü PID canlıyken tam ve artımlı taramada korur', () => {
    const pid = process.pid;
    const pidDosyasi = path.join(dizin, 'sessions', `${pid}.json`);
    writeFileSync(pidDosyasi, JSON.stringify({ pid, sessionId: 'oturum' }));
    const cokEski = simdi - 61 * 60_000;
    const yol = yaz(cokEski, kullanici, turSonu);
    expect(durum()).toBe('bosta');
    expect(kaynak.isler()[0]?.mesajAlir).toBe(false);

    appendFileSync(yol, dokum({ type: 'user', message: { content: 'Artımlı mesaj' } }));
    utimesSync(yol, (cokEski + 1_000) / 1000, (cokEski + 1_000) / 1000);
    const artimli = kaynak as unknown as { dosyaDegisikligiPlanla: (yol: string) => void; bekleyenleriIsle: () => void };
    artimli.dosyaDegisikligiPlanla(yol);
    artimli.bekleyenleriIsle();
    expect(kaynak.isler()[0]?.etkinlik?.at(-1)?.metin).toBe('Artımlı mesaj');

    unlinkSync(pidDosyasi);
    vi.spyOn(process, 'kill').mockImplementation(() => { throw Object.assign(new Error('Süreç yok'), { code: 'ESRCH' }); });
    expect(durum()).toBeUndefined();
  });

  it('son istemci ayrılınca tam taramayı durdurur, dosya olayını işler ve ilk istemcide bir kez uzlaştırır', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const bosta = new BostaIzleyici();
    const tara = vi.spyOn(kaynak, 'tara');
    const yol = yaz(simdi, kullanici);
    try {
      bosta.istemciGeldi();
      kaynak.baslat(bosta);
      expect(tara).toHaveBeenCalledOnce();
      bosta.istemciGitti();
      vi.advanceTimersByTime(5 * 60_000);
      expect(tara).toHaveBeenCalledOnce();

      appendFileSync(yol, dokum({ type: 'user', message: { content: 'Boştayken eklenen mesaj' } }));
      utimesSync(yol, simdi / 1000, simdi / 1000);
      await vi.waitFor(() => expect(kaynak.isler()[0]?.etkinlik?.at(-1)?.metin).toBe('Boştayken eklenen mesaj'));
      expect(tara).toHaveBeenCalledOnce();

      bosta.istemciGeldi();
      bosta.istemciGeldi();
      expect(tara).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(15_000);
      expect(tara).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(45_000);
      expect(tara).toHaveBeenCalledTimes(3);
    } finally {
      kaynak.kapat();
      vi.useRealTimers();
    }
  });

  it('iki dakikayı geçen tamamlanmış turu kapatır ve yeni operatör mesajıyla yeniden açar', () => {
    const dosya = yaz(eski, kullanici, turSonu, ekKayit);
    expect(durum()).toBe('kapali');

    appendFileSync(dosya, dokum(kullanici));
    utimesSync(dosya, simdi / 1000, simdi / 1000);
    expect(durum()).toBe('calisiyor');

    vi.spyOn(Date, 'now').mockReturnValue(simdi + 121_000);
    expect(durum()).toBe('bosta');
  });

  it('tur sonu için mevcut iki dakikalık eşiği doğrudan döküm okumasında da kullanır', () => {
    const metin = dokum(kullanici, { type: 'system', subtype: 'turn_duration' });
    const oku = (sonYazim: number) => oturumDokumuOku(metin, {
      sessionId: 'oturum',
      basladiFallback: new Date(eski).toISOString(),
      sonHareket: new Date(sonYazim).toISOString(),
      simdi,
    })?.is.durum;

    expect(oku(simdi - 120_000)).toBe('calisiyor');
    expect(oku(eski)).toBe('kapali');
  });

  it('son satırı zaman damgasız cost-state olan 3 günlük eski dökümü mtime yeni olsa da çalışıyor göstermez; 30 sn önceki gerçek olayı çalışıyor gösterir', () => {
    const ucGunOnce = new Date(simdi - 3 * 24 * 60 * 60_000).toISOString();
    const eskiSatirlar = [
      { type: 'user', timestamp: ucGunOnce, message: { content: 'Eski oturum' } },
      { type: 'assistant', timestamp: ucGunOnce, message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tamamlandı.' }] } },
      { type: 'cost-state', totalCostUsd: 0.42 },
    ];
    yaz(simdi, ...eskiSatirlar);
    expect(durum()).not.toBe('calisiyor');
    expect(durum()).toBe('kapali');

    const dogrudanEski = oturumDokumuOku(dokum(...eskiSatirlar), {
      sessionId: 'oturum-eski',
      basladiFallback: ucGunOnce,
      sonHareket: new Date(simdi).toISOString(),
      simdi,
    });
    expect(dogrudanEski?.is.durum).not.toBe('calisiyor');

    const otuzSnOnce = new Date(simdi - 30_000).toISOString();
    const yeniSatirlar = [
      { type: 'user', timestamp: otuzSnOnce, message: { content: 'Canlı oturum' } },
      { type: 'cost-state', totalCostUsd: 0.05 },
    ];
    yaz(simdi, ...yeniSatirlar);
    expect(durum()).toBe('calisiyor');

    const dogrudanYeni = oturumDokumuOku(dokum(...yeniSatirlar), {
      sessionId: 'oturum-yeni',
      basladiFallback: otuzSnOnce,
      sonHareket: new Date(simdi).toISOString(),
      simdi,
    });
    expect(dogrudanYeni?.is.durum).toBe('calisiyor');
  });
});
