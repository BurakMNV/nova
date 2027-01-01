import { appendFileSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ansiTemizle,
  DefterKaynagi,
  defterKatla,
  logSonSatirlariOku,
  sarmalayiciKomutuMu,
  SeritDurdurHatasi,
} from '../src/server/kaynaklar/defter.ts';

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    const dir = geciciKlasorler.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('defterKatla', () => {
  const simdi = Date.parse('2026-12-09T20:00:00.000Z');

  it('basla + bitir olaylarını tamam durumuna katlar', () => {
    const satirlar = [
      JSON.stringify({
        t: '2026-12-09T18:00:00.000Z',
        tur: 'basla',
        id: 'gpt-1',
        ajan: 'gpt',
        model: 'gpt-6.2-sol',
        efor: 'high',
        rol: 'kod',
        gorev: 'Arayüz bileşenleri',
        proje: 'C:/Work/nova',
        rapor: 'C:/Work/nova/rapor.md',
        pid: 1234,
      }),
      JSON.stringify({
        t: '2026-12-09T18:10:00.000Z',
        tur: 'bitir',
        id: 'gpt-1',
        cikis: 0,
        durum: 'tamam',
        ozet: 'Bileşenler teslim edildi.',
        degisen: ['public/app.js', 'public/style.css'],
      }),
    ];

    const isler = defterKatla(satirlar, {
      simdi,
      dosyaVar: (yol) => yol.endsWith('rapor.md'),
    });

    expect(isler).toHaveLength(1);
    const is = isler[0]!;
    expect(is.id).toBe('gpt-1');
    expect(is.tur).toBe('serit');
    expect(is.ajan).toBe('gpt');
    expect(is.durum).toBe('tamam');
    expect(is.basladi).toBe('2026-12-09T18:00:00.000Z');
    expect(is.bitti).toBe('2026-12-09T18:10:00.000Z');
    expect(is.ozet).toBe('Bileşenler teslim edildi.');
    expect(is.degisen).toEqual(['public/app.js', 'public/style.css']);
    expect(is.raporVar).toBe(true);
  });

  it('bitir yoksa canlı pid için calisiyor, ölü pid için yarida döndürür', () => {
    const satirlar = [
      JSON.stringify({
        t: '2026-12-09T19:00:00.000Z',
        tur: 'basla',
        id: 'gemini-canli',
        ajan: 'gemini',
        model: 'gemini-4-pro-high',
        rol: 'bilinmeyen-rol',
        gorev: 'Sunucu geliştirme',
        proje: 'C:/Work/nova',
        log: 'sunucu.log',
        pid: 1111,
      }),
      JSON.stringify({
        t: '2026-12-09T19:01:00.000Z',
        tur: 'basla',
        id: 'gpt-olu',
        ajan: 'gpt',
        model: 'gpt-6.2-sol',
        rol: 'inceleme',
        gorev: 'Kod inceleme',
        proje: 'C:/Work/nova',
        pid: 2222,
      }),
    ];

    const isler = defterKatla(satirlar, {
      simdi,
      pidYasiyor: (pid) => pid === 1111,
      dosyaVar: () => false,
      logOku: () => ['satır 1', 'satır 2'],
    });

    const canli = isler.find((i) => i.id === 'gemini-canli')!;
    const olu = isler.find((i) => i.id === 'gpt-olu')!;

    expect(canli.durum).toBe('calisiyor');
    expect(canli.rol).toBe('kod');
    expect(canli.sonSatirlar).toEqual(['satır 1', 'satır 2']);

    expect(olu.durum).toBe('yarida');
    expect(olu.rol).toBe('inceleme');
    expect(olu.sonSatirlar).toBeUndefined();
  });

  it('ihlal, iptal, boş durum ve bozuk satırları doğru işler', () => {
    const satirlar = [
      '{ bozuk json satırı',
      JSON.stringify({
        t: '2026-12-09T19:00:00.000Z',
        tur: 'basla',
        id: 'is-ihlal',
        ajan: 'gpt',
        model: 'gpt-6.2-sol',
        rol: 'kod',
        gorev: 'İhlal testi',
        proje: 'C:/Work/nova',
      }),
      JSON.stringify({
        t: '2026-12-09T19:05:00.000Z',
        tur: 'bitir',
        id: 'is-ihlal',
        cikis: 1,
        durum: 'ihlal',
      }),
      JSON.stringify({
        t: '2026-12-09T19:00:00.000Z',
        tur: 'basla',
        id: 'is-iptal',
        ajan: 'gemini',
        model: 'gemini-4-pro-high',
        rol: 'arastirma',
        gorev: 'İptal testi',
        proje: 'C:/Work/nova',
      }),
      JSON.stringify({
        t: '2026-12-09T19:02:00.000Z',
        tur: 'bitir',
        id: 'is-iptal',
        cikis: 0,
        durum: 'iptal',
      }),
      JSON.stringify({
        t: '2026-12-09T19:00:00.000Z',
        tur: 'basla',
        id: 'is-cikis0',
        ajan: 'gpt',
        model: 'gpt-6.2-sol',
        rol: 'kod',
        gorev: 'Çıkış 0',
        proje: 'C:/Work/nova',
      }),
      JSON.stringify({
        t: '2026-12-09T19:01:00.000Z',
        tur: 'bitir',
        id: 'is-cikis0',
        cikis: 0,
      }),
      JSON.stringify({
        t: '2026-12-07T00:00:00.000Z',
        tur: 'basla',
        id: 'is-eski',
        ajan: 'gpt',
        model: 'gpt-6.2-sol',
        rol: 'kod',
        gorev: 'Çok eski iş',
        proje: 'C:/Work/nova',
      }),
      JSON.stringify({
        t: '2026-12-07T01:00:00.000Z',
        tur: 'bitir',
        id: 'is-eski',
        cikis: 0,
        durum: 'tamam',
      }),
    ];

    const isler = defterKatla(satirlar, { simdi, bitenSaat: 48, dosyaVar: () => false });

    expect(isler.find((i) => i.id === 'is-ihlal')?.durum).toBe('ihlal');
    expect(isler.find((i) => i.id === 'is-iptal')?.durum).toBe('hata');
    expect(isler.find((i) => i.id === 'is-cikis0')?.durum).toBe('tamam');
    expect(isler.find((i) => i.id === 'is-eski')).toBeUndefined();
  });

  it('ANSI kodlarını temizler ve yalnız kayıtlı raporu okur', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'), { recursive: true });

    const logYolu = path.join(dir, 'calisma.log');
    const raporYolu = path.join(dir, 'rapor.md');
    writeFileSync(logYolu, '\x1b[32mBaşladı\x1b[0m\n\n\x1b[1;31mHata yok\x1b[0m\n', 'utf8');
    writeFileSync(raporYolu, '# Rapor\nHer şey tamam.', 'utf8');

    const defterYolu = path.join(dir, 'orkestra', 'defter.jsonl');
    writeFileSync(
      defterYolu,
      JSON.stringify({
        t: new Date().toISOString(),
        tur: 'basla',
        id: 'gemini-rapor',
        ajan: 'gemini',
        model: 'gemini-4-pro-high',
        rol: 'kod',
        gorev: 'Rapor testi',
        proje: dir,
        log: logYolu,
        rapor: raporYolu,
      }) + '\n',
      'utf8',
    );

    expect(ansiTemizle('\x1b[36mMerhaba\x1b[0m')).toBe('Merhaba');
    expect(logSonSatirlariOku(logYolu)).toEqual(['Başladı', 'Hata yok']);

    const kaynak = new DefterKaynagi(dir, 48, () => {});
    kaynak.baslat();
    try {
      expect(kaynak.raporOku('gemini-rapor')).toBe('# Rapor\nHer şey tamam.');
      expect(kaynak.raporOku('olmayan-id')).toBeUndefined();
    } finally {
      kaynak.kapat();
    }
  });
});

describe('DefterKaynagi anlık izleme', () => {
  it('Bölüm 5.3: aynı boyutta değiştirilen defteri yedek taramada baştan okur', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-degisim-'));
    geciciKlasorler.push(dir);
    const kaynak = new DefterKaynagi(dir, 48, () => {}, { pidYasiyor: () => false });
    mkdirSync(path.dirname(kaynak.dosya));
    const satir = (id: string) => JSON.stringify({ t: new Date().toISOString(), tur: 'basla', id, ajan: 'gpt' }) + '\n';
    vi.useFakeTimers();
    try {
      writeFileSync(kaynak.dosya, satir('eski'));
      kaynak.baslat();
      expect(kaynak.isler().map((i) => i.id)).toEqual(['eski']);
      const yedek = kaynak.dosya + '.yeni';
      writeFileSync(yedek, satir('yeni'));
      renameSync(yedek, kaynak.dosya);
      vi.advanceTimersByTime(5000);
      expect(kaynak.isler().map((i) => i.id)).toEqual(['yeni']);
    } finally {
      kaynak.kapat();
      vi.useRealTimers();
    }
  });

  function sonrakiDegisimiBekle(kaynakKur: (onChange: () => void) => DefterKaynagi, islem: () => void): Promise<{ sureMs: number; kaynak: DefterKaynagi }> {
    return new Promise((resolve, reject) => {
      let baslangic = 0;
      let bitti = false;
      const zamanAsimi = setTimeout(() => {
        if (bitti) return;
        bitti = true;
        reject(new Error('Defter onChange 2000 ms içinde çağrılmadı'));
      }, 2_000);

      const kaynak = kaynakKur(() => {
        if (bitti || baslangic === 0) return;
        bitti = true;
        clearTimeout(zamanAsimi);
        resolve({ sureMs: Date.now() - baslangic, kaynak });
      });

      kaynak.baslat();
      baslangic = Date.now();
      islem();
    });
  }

  it('defter dosyasına satır eklenince ≤ 500 ms içinde onChange çağırır', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-anlik-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'), { recursive: true });
    const defterYolu = path.join(dir, 'orkestra', 'defter.jsonl');
    writeFileSync(defterYolu, '', 'utf8');

    const yeniSatir = JSON.stringify({
      t: new Date().toISOString(),
      tur: 'basla',
      id: 'gemini-anlik-1',
      ajan: 'gemini',
      model: 'gemini-4-pro-high',
      rol: 'kod',
      gorev: 'Anlık defter testi',
      proje: dir,
      pid: 55555,
    }) + '\n';

    const { sureMs, kaynak } = await sonrakiDegisimiBekle(
      (onChange) => new DefterKaynagi(dir, 48, onChange, {
        pidYasiyor: () => true,
        komutSatiriOku: async () => 'bash run-gemini-lane.sh --lane anlik',
      }),
      () => appendFileSync(defterYolu, yeniSatir, 'utf8'),
    );

    try {
      expect(sureMs).toBeLessThanOrEqual(500);
      expect(kaynak.isler().find((i) => i.id === 'gemini-anlik-1')?.durum).toBe('calisiyor');
    } finally {
      kaynak.kapat();
    }
  });

  it('orkestra klasörü sonradan oluşunca defter dosyasını ≤ 500 ms içinde yakalar', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-gec-'));
    geciciKlasorler.push(dir);
    const orkestraDir = path.join(dir, 'orkestra');
    const defterYolu = path.join(orkestraDir, 'defter.jsonl');

    const satir = JSON.stringify({
      t: new Date().toISOString(),
      tur: 'basla',
      id: 'gpt-sonradan',
      ajan: 'gpt',
      model: 'gpt-6.2-sol',
      rol: 'kod',
      gorev: 'Klasör sonradan oluştu',
      proje: dir,
      pid: process.pid,
    }) + '\n';

    const { sureMs, kaynak } = await sonrakiDegisimiBekle(
      (onChange) => new DefterKaynagi(dir, 48, onChange),
      () => {
        mkdirSync(orkestraDir, { recursive: true });
        writeFileSync(defterYolu, satir, 'utf8');
      },
    );

    try {
      expect(sureMs).toBeLessThanOrEqual(500);
      expect(kaynak.isler().find((i) => i.id === 'gpt-sonradan')?.gorev).toBe('Klasör sonradan oluştu');
    } finally {
      kaynak.kapat();
    }
  });
});

describe('DefterKaynagi ana alanı ve seritDurdur güvenliği', () => {
  it('basla kaydındaki ana alanını Is üzerine taşır ve operatörün durdurduğunu durduruldu sayar', () => {
    const isler = defterKatla(
      [
        JSON.stringify({
          t: '2026-12-10T10:00:00.000Z',
          tur: 'basla',
          id: 'gemini-ana-1',
          ajan: 'gemini',
          model: 'gemini-4-pro-high',
          rol: 'kod',
          gorev: 'Bağlı şerit',
          proje: 'C:/Work/nova',
          ana: 'sess-ana-42',
          pid: 43210,
        }),
        JSON.stringify({
          t: '2026-12-10T10:05:00.000Z',
          tur: 'bitir',
          id: 'gemini-ana-1',
          cikis: 137,
          durum: 'yarida',
          ozet: 'Operatör tarafından durduruldu.',
        }),
      ],
      { simdi: Date.parse('2026-12-10T10:10:00.000Z'), dosyaVar: () => false },
    );

    expect(isler).toHaveLength(1);
    expect(isler[0]?.ana).toBe('sess-ana-42');
    expect(isler[0]?.durum).toBe('durduruldu');
  });

  it('sarmalayiciKomutuMu yalnız ilgili ajan sarmalayıcısını kabul eder', () => {
    expect(sarmalayiciKomutuMu('bash /opt/nova/scripts/run-codex-lane.sh --lane a', 'gpt')).toBe(true);
    expect(sarmalayiciKomutuMu('bash /opt/nova/scripts/run-gemini-lane.sh --lane b', 'gemini')).toBe(true);
    expect(sarmalayiciKomutuMu('bash /opt/nova/scripts/run-gemini-lane.sh --lane b', 'gpt')).toBe(false);
    expect(sarmalayiciKomutuMu('C:\\Windows\\System32\\notepad.exe', 'gemini')).toBe(false);
    expect(sarmalayiciKomutuMu('node runner.js bash run-gemini-lane.sh --lane a', 'gemini')).toBe(false);
    expect(sarmalayiciKomutuMu('bash run-gemini-lane.sh.bak --lane a', 'gemini')).toBe(false);
    expect(sarmalayiciKomutuMu('bash run-gemini-lane.sh --lane a', 'gemini', 'gemini-ab-123')).toBe(false);
  });

  it.each([
    { komut: 'Spotify.exe', fark: -500 },
    { komut: 'bash run-gemini-lane.sh --lane baska', fark: -500 },
    { komut: 'bash run-gemini-lane.sh --lane ayni', fark: 500 },
  ])('yeniden kullanılan PID görünümü ve durdurmayı etkilemez (%s)', async ({ komut, fark }) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-pid-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'));
    const simdi = Date.now();
    const id = 'gemini-ayni-12';
    const satir = JSON.stringify({ tur: 'basla', t: new Date(simdi).toISOString(), id, ajan: 'gemini', pid: 44444 }) + '\n';
    const surecOku = vi.fn(async () => ({ komut, baslamaMs: simdi + fark }));
    const surecOldur = vi.fn(async () => {});
    const kaynak = new DefterKaynagi(dir, 48, () => {}, { pidYasiyor: () => true, surecOku, surecOldur });
    writeFileSync(kaynak.dosya, satir);
    kaynak.baslat();
    try {
      expect(kaynak.isler()).toEqual([]);
      await vi.waitFor(() => expect(kaynak.isler()[0]?.durum).toBe('yarida'));
      expect(surecOku).toHaveBeenCalledTimes(1);
      await expect(kaynak.seritDurdur(id)).rejects.toMatchObject({ durumKodu: 403 });
      expect(surecOldur).not.toHaveBeenCalled();
      expect(readFileSync(kaynak.dosya, 'utf8')).toBe(satir);
    } finally {
      kaynak.kapat();
    }
  });

  it('kimlik kontrolü sürerken gelen bitir kaydı durdurmayı önler', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-bitti-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'));
    const id = 'gemini-test-99';
    const surecOldur = vi.fn(async () => {});
    const kaynak = new DefterKaynagi(dir, 48, () => {}, {
      pidYasiyor: () => true,
      komutSatiriOku: async () => {
        appendFileSync(path.join(dir, 'orkestra', 'defter.jsonl'), JSON.stringify({ tur: 'bitir', id, cikis: 0 }) + '\n');
        return 'bash run-gemini-lane.sh --lane test';
      },
      surecOldur,
    });
    writeFileSync(kaynak.dosya, JSON.stringify({ tur: 'basla', id, ajan: 'gemini', pid: 44444 }) + '\n');
    try {
      await expect(kaynak.seritDurdur(id)).rejects.toMatchObject({ durumKodu: 400 });
      expect(surecOldur).not.toHaveBeenCalled();
      expect(kaynak.isler()[0]?.durum).toBe('tamam');
    } finally {
      kaynak.kapat();
    }
  });

  it('yanlış PID veya başka komuta ait süreçte durdurmayı 403 ile reddeder, süreci öldürmez', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-durdur-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'), { recursive: true });
    const defterYolu = path.join(dir, 'orkestra', 'defter.jsonl');

    writeFileSync(
      defterYolu,
      [
        JSON.stringify({
          t: new Date().toISOString(),
          tur: 'basla',
          id: 'gpt-baska-surec',
          ajan: 'gpt',
          model: 'gpt-6.2-sol',
          rol: 'kod',
          gorev: 'Yanlış PID testi',
          proje: dir,
          pid: 99991,
        }),
        JSON.stringify({
          t: new Date().toISOString(),
          tur: 'basla',
          id: 'gemini-sunucu-pid',
          ajan: 'gemini',
          model: 'gemini-4-pro-high',
          rol: 'kod',
          gorev: 'Sunucu PID testi',
          proje: dir,
          pid: process.pid,
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    const oldur = vi.fn(async () => {});
    const kaynak = new DefterKaynagi(dir, 48, () => {}, {
      pidYasiyor: () => true,
      komutSatiriOku: async () => 'C:\\Program Files\\nodejs\\node.exe src/server/index.ts',
      surecOldur: oldur,
    });
    kaynak.baslat();

    try {
      await expect(kaynak.seritDurdur('olmayan-serit')).rejects.toMatchObject({
        name: 'SeritDurdurHatasi',
        durumKodu: 404,
      });

      await expect(kaynak.seritDurdur('gpt-baska-surec')).rejects.toSatisfy((err: unknown) => (
        err instanceof SeritDurdurHatasi && err.durumKodu === 403
      ));

      await expect(kaynak.seritDurdur('gemini-sunucu-pid')).rejects.toSatisfy((err: unknown) => (
        err instanceof SeritDurdurHatasi && err.durumKodu === 403
      ));

      expect(oldur).not.toHaveBeenCalled();
    } finally {
      kaynak.kapat();
    }
  });

  it('geçerli sarmalayıcı PID sürecini sonlandırır, işi durduruldu yapar ve deftere bitir yazar', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-durdur-ok-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'), { recursive: true });
    const defterYolu = path.join(dir, 'orkestra', 'defter.jsonl');

    writeFileSync(
      defterYolu,
      JSON.stringify({
        t: new Date().toISOString(),
        tur: 'basla',
        id: 'gemini-aktif-1',
        ajan: 'gemini',
        model: 'gemini-4-pro-high',
        rol: 'kod',
        gorev: 'Durdurulacak şerit',
        proje: dir,
        pid: 55512,
      }) + '\n',
      'utf8',
    );

    let canli = true;
    const oldur = vi.fn(async () => {
      canli = false;
    });
    const onChange = vi.fn();
    const kaynak = new DefterKaynagi(dir, 48, onChange, {
      pidYasiyor: (pid) => pid === 55512 && canli,
      komutSatiriOku: async () => '"C:\\Program Files\\Git\\usr\\bin\\bash.exe" /opt/nova/scripts/run-gemini-lane.sh --lane aktif',
      surecOldur: oldur,
    });
    kaynak.baslat();

    try {
      await vi.waitFor(() => expect(kaynak.isler().find((i) => i.id === 'gemini-aktif-1')?.durum).toBe('calisiyor'));
      await kaynak.seritDurdur('gemini-aktif-1');

      expect(oldur).toHaveBeenCalledWith(55512);
      expect(onChange).toHaveBeenCalled();
      const sonIs = kaynak.isler().find((i) => i.id === 'gemini-aktif-1');
      expect(sonIs?.durum).toBe('durduruldu');
      expect(sonIs?.bitti).toBeTruthy();

      const satirlar = readFileSync(defterYolu, 'utf8').trim().split(/\r?\n/).map((s) => JSON.parse(s));
      expect(satirlar.at(-1)).toMatchObject({ tur: 'bitir', id: 'gemini-aktif-1', durum: 'yarida' });
    } finally {
      kaynak.kapat();
    }
  });
});

describe('Denetim düzeltmesi (6): brief önbelleği sürüm ve sınır', () => {
  it('6) Aynı yoldaki brief değişince yeni başlığı okur ve görünümden düşen işin önbelleğini atar', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-defter-brief-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'orkestra'), { recursive: true });
    const defterYolu = path.join(dir, 'orkestra', 'defter.jsonl');
    const briefYolu = path.join(dir, 'ortak.brief.md');
    const uzunGovde = 'Ayrıntılı metin satırı. '.repeat(200);

    writeFileSync(briefYolu, `GOAL: İlk başlık hedefi.\n\n${uzunGovde}`, 'utf8');
    const simdiIso = new Date().toISOString();
    writeFileSync(
      defterYolu,
      JSON.stringify({
        t: simdiIso,
        tur: 'basla',
        id: 'neon-yeniden-1',
        ajan: 'neon',
        model: 'gemini-4-neon-high',
        rol: 'kod',
        gorev: 'Önce .orkestra/pano.md oku.',
        proje: dir,
        brief: briefYolu,
      }) + '\n' + JSON.stringify({
        t: simdiIso,
        tur: 'bitir',
        id: 'neon-yeniden-1',
        cikis: 0,
        durum: 'tamam',
      }) + '\n',
      'utf8',
    );

    const kaynak = new DefterKaynagi(dir, 48, () => {});
    kaynak.baslat();
    try {
      expect(kaynak.isler().find((i) => i.id === 'neon-yeniden-1')?.gorev).toBe('İlk başlık hedefi');

      // Önbellek tam brief metnini saklamamalı (yalnız başlık + sürüm).
      const onbellek = (kaynak as unknown as { briefOnbellek: Map<string, unknown> }).briefOnbellek;
      expect(onbellek.size).toBe(1);
      expect(JSON.stringify([...onbellek.values()])).not.toContain('Ayrıntılı metin satırı.');

      // Aynı brief dosyası yeni hedefle güncellensin (boyut ve içerik değişsin).
      writeFileSync(briefYolu, 'GOAL: İkinci güncellenmiş başlık hedefi.\n', 'utf8');
      appendFileSync(
        defterYolu,
        JSON.stringify({ t: new Date().toISOString(), tur: 'not', id: 'neon-yeniden-1' }) + '\n',
        'utf8',
      );
      await vi.waitFor(() => {
        expect(kaynak.isler().find((i) => i.id === 'neon-yeniden-1')?.gorev).toBe('İkinci güncellenmiş başlık hedefi');
      }, { timeout: 2000 });

      // İş görünür pencerenin (bitenSaat=48) dışına düşünce önbellekten atılmalı.
      const eskiIso = new Date(Date.now() - 72 * 3_600_000).toISOString();
      appendFileSync(
        defterYolu,
        JSON.stringify({
          t: eskiIso,
          tur: 'bitir',
          id: 'neon-yeniden-1',
          cikis: 0,
          durum: 'tamam',
        }) + '\n',
        'utf8',
      );
      await vi.waitFor(() => {
        expect(kaynak.isler().find((i) => i.id === 'neon-yeniden-1')).toBeUndefined();
        expect((kaynak as unknown as { briefOnbellek: Map<string, unknown> }).briefOnbellek.size).toBe(0);
      }, { timeout: 2000 });
    } finally {
      kaynak.kapat();
    }
  });
});
