import { EventEmitter } from 'node:events';
import { appendFileSync, mkdtempSync, mkdirSync, renameSync, rmSync, statSync, utimesSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OturumKaynagi,
  oturumAkisOku,
  oturumDokumuOku,
  oturumlariListele,
  projeKlasorKodu,
} from '../src/server/kaynaklar/oturumlar.ts';

vi.mock('node:fs', async (asil) => {
  const fs = await asil<typeof import('node:fs')>();
  return { ...fs, watch: vi.fn(fs.watch) };
});

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    const dir = geciciKlasorler.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function degisiklikBekle(tetikle: () => void, kaynakKur: (onChange: () => void) => OturumKaynagi): Promise<{ sureMs: number; kaynak: OturumKaynagi }> {
  return new Promise((resolve, reject) => {
    let baslangic = 0;
    let bitti = false;
    const zamanAsimi = setTimeout(() => {
      if (bitti) return;
      bitti = true;
      reject(new Error('onChange 2000 ms içinde çağrılmadı'));
    }, 2_000);

    const kaynak = kaynakKur(() => {
      if (bitti || baslangic === 0) return;
      bitti = true;
      clearTimeout(zamanAsimi);
      resolve({ sureMs: Date.now() - baslangic, kaynak });
    });

    kaynak.baslat();
    baslangic = Date.now();
    tetikle();
  });
}

describe('oturumDokumuOku', () => {
  it('operatör mesajı, tool_use, sistem metni ve tool_result satırlarını doğru ayırır', () => {
    const satirlar = [
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-1234',
        cwd: 'C:/Work/nova',
        timestamp: '2026-12-09T18:00:00.000Z',
        message: { role: 'user', content: '<system-reminder>Sistem içi metin</system-reminder>' },
      }),
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-1234',
        cwd: 'C:/Work/nova',
        timestamp: '2026-12-09T18:01:00.000Z',
        message: { role: 'user', content: 'İlk görev: testleri kontrol et' },
      }),
      JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-1234',
        timestamp: '2026-12-09T18:01:10.000Z',
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [
            { type: 'text', text: 'Test dosyalarını okuyorum.\nSatır iki.' },
            { type: 'tool_use', id: 'tu1', name: 'Read', input: { file_path: 'src/server/index.ts' } },
            { type: 'tool_use', id: 'tu2', name: 'Bash', input: { command: 'npm run verify', description: 'Doğrulama çalıştır' } },
            { type: 'tool_use', id: 'tu3', name: 'Grep', input: { pattern: 'createGuard' } },
            { type: 'tool_use', id: 'tu4', name: 'Agent', input: { description: 'Kod tabanını tara' } },
            { type: 'tool_use', id: 'tu5', name: 'Glob', input: { pattern: '**/*.ts' } },
          ],
        },
      }),
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-1234',
        timestamp: '2026-12-09T18:01:20.000Z',
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'tu1', content: 'normal dosya içeriği' },
            { type: 'tool_result', tool_use_id: 'tu2', is_error: true, content: 'komut sıfırdan farklı döndü' },
            { type: 'text', text: '<command-name>/clear</command-name>' },
          ],
        },
      }),
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-1234',
        timestamp: '2026-12-09T18:02:00.000Z',
        message: {
          role: 'user',
          content: [{ type: 'text', text: 'Son gerçek görev:\nAPI rotalarını tamamla' }],
        },
      }),
    ].join('\n');

    const sonHareket = '2026-12-09T18:02:10.000Z';
    const kayit = oturumDokumuOku(satirlar, {
      sessionId: 'dosya-id',
      basladiFallback: '2026-12-09T17:59:00.000Z',
      sonHareket,
      simdi: Date.parse('2026-12-09T18:02:30.000Z'),
    });

    expect(kayit).toBeDefined();
    const is = kayit!.is;
    expect(is.id).toBe('oturum:sess-1234');
    expect(is.ajan).toBe('claude');
    expect(is.tur).toBe('oturum');
    expect(is.rol).toBe('yonetim');
    expect(is.model).toBe('claude-opus-5-5');
    expect(is.proje).toBe('C:/Work/nova');
    expect(is.basladi).toBe('2026-12-09T18:00:00.000Z');
    expect(is.sonHareket).toBe(sonHareket);
    expect(is.durum).toBe('calisiyor');
    // Başlık: uygulama adı yoksa operatörün ilk gerçek cümlesi (oturumun konusu).
    expect(is.gorev).toBe('İlk görev: testleri kontrol et');

    expect(is.etkinlik?.map(({ t, tur, metin }) => ({ t, tur, metin }))).toEqual([
      { t: '2026-12-09T18:01:00.000Z', tur: 'operator', metin: 'İlk görev: testleri kontrol et' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'metin', metin: 'Test dosyalarını okuyorum. Satır iki.' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'arac', metin: 'Read: src/server/index.ts' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'arac', metin: 'Bash: Doğrulama çalıştır' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'arac', metin: 'Grep: createGuard' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'arac', metin: 'Agent: Kod tabanını tara' },
      { t: '2026-12-09T18:01:10.000Z', tur: 'arac', metin: 'Glob: **/*.ts' },
      { t: '2026-12-09T18:02:00.000Z', tur: 'operator', metin: 'Son gerçek görev: API rotalarını tamamla' },
    ]);

    const readOlay = is.etkinlik?.find((e) => e.id === 'tu1');
    expect(readOlay?.arac?.durum).toBe('tamam');
    expect(readOlay?.arac?.cikti).toBe('normal dosya içeriği');

    const bashOlay = is.etkinlik?.find((e) => e.id === 'tu2');
    expect(bashOlay?.arac?.durum).toBe('hata');
    expect(bashOlay?.arac?.cikti).toBe('komut sıfırdan farklı döndü');
  });

  it('2 dk içinde yazılmış oturumu calisiyor, 2 dk aşanı bosta işaretler ve yarım ilk satırı atlar', () => {
    const metin = [
      'yarım kalmış bozuk satır {"type":"user"',
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-bekle',
        cwd: 'C:/Work/nova',
        timestamp: '2026-12-09T18:00:00.000Z',
        message: { role: 'user', content: 'Bekleyen görev' },
      }),
    ].join('\n');

    const aktif = oturumDokumuOku(metin, {
      sessionId: 'sess-bekle',
      basladiFallback: '2026-12-09T17:00:00.000Z',
      sonHareket: '2026-12-09T18:00:00.000Z',
      simdi: Date.parse('2026-12-09T18:01:30.000Z'),
      yarimIlkSatirAt: true,
    });
    expect(aktif?.is.durum).toBe('calisiyor');

    const bosta = oturumDokumuOku(metin, {
      sessionId: 'sess-bekle',
      basladiFallback: '2026-12-09T17:00:00.000Z',
      sonHareket: '2026-12-09T18:00:00.000Z',
      simdi: Date.parse('2026-12-09T18:02:30.000Z'),
      yarimIlkSatirAt: true,
    });

    expect(bosta?.is.durum).toBe('bosta');
    expect(bosta?.is.gorev).toBe('Bekleyen görev');
  });
});

describe('kisaBaslik ve kanca metinleri', () => {
  it('uzun cümleyi kelime sınırında kısaltır', async () => {
    const { kisaBaslik } = await import('../src/server/kaynaklar/oturumlar.ts');
    const b = kisaBaslik('Bu panelde kalan üç eksiği de düzelt Claude limiti gözükmüyor ayrıca her şey çok karışık hallet bunları');
    expect(b.length).toBeLessThanOrEqual(65);
    expect(b.endsWith('…')).toBe(true);
    expect(b).not.toMatch(/\s…$/);
  });
  it('kanca ve kesinti satırlarını başlık yapmaz, uygulama adını önce alır', async () => {
    const { oturumDokumuOku } = await import('../src/server/kaynaklar/oturumlar.ts');
    const satir = (o: object) => JSON.stringify(o);
    const metin = [
      satir({ type: 'user', sessionId: 's1', cwd: 'C:/Work/x', timestamp: '2026-12-09T18:00:00.000Z', message: { content: '[Request interrupted by user]' } }),
      satir({ type: 'user', sessionId: 's1', timestamp: '2026-12-09T18:01:00.000Z', message: { content: 'Stop hook feedback: Beyin bridge...' } }),
    ].join('\n');
    const kayit = oturumDokumuOku(metin, { sessionId: 's1', sonHareket: '2026-12-09T18:01:00.000Z', basladiFallback: '2026-12-09T18:00:00.000Z' } as never);
    expect(kayit?.is.gorev).toBe('Adsız oturum');
    const adli = oturumDokumuOku(metin + '\n' + satir({ type: 'custom-title', customTitle: 'Ornekmagaza site açılmama sorunu' }), { sessionId: 's1', sonHareket: '2026-12-09T18:01:00.000Z', basladiFallback: '2026-12-09T18:00:00.000Z' } as never);
    expect(adli?.is.gorev).toBe('Ornekmagaza site açılmama sorunu');
  });
});

describe('OturumKaynagi anlık izleme ve artımlı okuma', () => {
  it('Bölüm 5.8: iki klasördeki aynı oturumun en güncel kartını ve beklemesini gösterir', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-kopya-'));
    geciciKlasorler.push(dir);
    const simdi = Date.now();
    for (const [proje, metin, an] of [['a', 'Eski başlık', simdi - 30_000], ['b', 'Yeni başlık', simdi - 10_000]] as const) {
      const klasor = path.join(dir, 'projects', proje);
      mkdirSync(klasor, { recursive: true });
      const dosya = path.join(klasor, 'sess-kopya.jsonl');
      const timestamp = new Date(an).toISOString();
      const ortak = { sessionId: 'sess-kopya', cwd: dir, timestamp };
      writeFileSync(dosya, [
        { ...ortak, type: 'user', message: { role: 'user', content: metin } },
        { ...ortak, type: 'assistant', message: { role: 'assistant', model: 'claude-sonnet',
          content: [{ type: 'tool_use', id: proje, name: 'AskUserQuestion', input: { questions: [{ question: metin }] } }] } },
      ].map((satir) => JSON.stringify(satir)).join('\n') + '\n');
      // Eski kopyanın dosya zamanı daha yeni olsa bile son oturum olayını seç.
      const mtime = new Date(proje === 'a' ? simdi : an);
      utimesSync(dosya, mtime, mtime);
    }
    const kaynak = new OturumKaynagi(dir, 60, () => new Set(), () => {});
    try {
      kaynak.tara();
      expect(kaynak.isler()).toHaveLength(1);
      expect(kaynak.isler()[0]?.gorev).toBe('Yeni başlık');
      expect(kaynak.hariciBekleyenler()).toHaveLength(1);
      expect(kaynak.hariciBekleyenler()[0]?.ozet).toContain('Yeni başlık');
    } finally {
      kaynak.kapat();
    }
  });

  it('oturum jsonl dosyasına satır eklenince ≤ 500 ms içinde onChange çağırır ve yeni etkinliği gösterir', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-'));
    geciciKlasorler.push(dir);
    const projeDir = path.join(dir, 'projects', 'ornek-proje');
    mkdirSync(projeDir, { recursive: true });

    const dosya = path.join(projeDir, 'sess-anlik.jsonl');
    writeFileSync(
      dosya,
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-anlik',
        cwd: 'C:/Work/nova',
        timestamp: new Date().toISOString(),
        message: { role: 'user', content: 'Anlık oturum başlığı' },
      }) + '\n',
      'utf8',
    );

    const yeniSatir = JSON.stringify({
      type: 'assistant',
      sessionId: 'sess-anlik',
      timestamp: new Date().toISOString(),
      message: {
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [
          { type: 'text', text: 'Yeni adım eklendi.' },
          { type: 'tool_use', id: 'tu-1', name: 'Read', input: { file_path: 'src/server/durum.ts' } },
        ],
      },
    }) + '\n';

    const { sureMs, kaynak } = await degisiklikBekle(
      () => appendFileSync(dosya, yeniSatir, 'utf8'),
      (onChange) => new OturumKaynagi(dir, 60, () => new Set(), onChange),
    );

    try {
      expect(sureMs).toBeLessThanOrEqual(500);
      const isler = kaynak.isler();
      expect(isler).toHaveLength(1);
      expect(isler[0]!.gorev).toBe('Anlık oturum başlığı');
      expect(isler[0]!.model).toBe('claude-opus-5-5');
      expect(isler[0]!.etkinlik?.map((e) => e.metin)).toEqual([
        'Anlık oturum başlığı',
        'Yeni adım eklendi.',
        'Read: src/server/durum.ts',
      ]);
    } finally {
      kaynak.kapat();
    }
  });

  it('yarım yazılan satırı bekler, tamamlanınca artımlı olarak işler', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-yarim-'));
    geciciKlasorler.push(dir);
    const projeDir = path.join(dir, 'projects', 'proje-yarim');
    mkdirSync(projeDir, { recursive: true });

    const dosya = path.join(projeDir, 'sess-yarim.jsonl');
    writeFileSync(
      dosya,
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-yarim',
        cwd: 'C:/Work/nova',
        timestamp: new Date().toISOString(),
        message: { role: 'user', content: 'Başlangıç mesajı' },
      }) + '\n',
      'utf8',
    );

    const tamSatir = JSON.stringify({
      type: 'assistant',
      sessionId: 'sess-yarim',
      timestamp: new Date().toISOString(),
      message: {
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: 'Türkçe ğüşiöç yarım satır tamamlandı' }],
      },
    }) + '\n';
    const orta = Math.floor(tamSatir.length / 2);

    const { sureMs, kaynak } = await degisiklikBekle(
      () => {
        appendFileSync(dosya, tamSatir.slice(0, orta), 'utf8');
        setTimeout(() => {
          appendFileSync(dosya, tamSatir.slice(orta), 'utf8');
        }, 40);
      },
      (onChange) => new OturumKaynagi(dir, 60, () => new Set(), onChange),
    );

    try {
      expect(sureMs).toBeLessThanOrEqual(500);
      const etkinlikler = kaynak.isler()[0]?.etkinlik ?? [];
      expect(etkinlikler.some((e) => e.metin === 'Türkçe ğüşiöç yarım satır tamamlandı')).toBe(true);
    } finally {
      kaynak.kapat();
    }
  });

  it('projects klasörü yoksa çökmeden yedek taramaya düşer', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-yok-'));
    geciciKlasorler.push(dir);

    const kaynak = new OturumKaynagi(path.join(dir, 'olmayan-kok'), 60, () => new Set(), () => {});
    expect(() => kaynak.baslat()).not.toThrow();
    expect(kaynak.isler()).toEqual([]);
    kaynak.kapat();
  });
});

describe('oturumlariListele ve oturumAkisOku', () => {
  it('projenin geçmiş oturumlarını listeler ve tam etkinliği Etkinlik[] olarak okur', () => {
    const claudeHome = mkdtempSync(path.join(os.tmpdir(), 'orkestra-gecmis-'));
    const projeDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-proje-'));
    geciciKlasorler.push(claudeHome, projeDir);

    const kod = projeKlasorKodu(projeDir);
    const oturumDir = path.join(claudeHome, 'projects', kod);
    mkdirSync(oturumDir, { recursive: true });

    const jsonl = [
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-tam',
        cwd: projeDir,
        timestamp: '2026-12-10T08:00:00.000Z',
        message: { role: 'user', content: 'Arayüzü yenile ve farkları göster' },
      }),
      JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-tam',
        timestamp: '2026-12-10T08:00:05.000Z',
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [
            { type: 'thinking', thinking: 'Önce dosyayı inceleyeyim.' },
            { type: 'text', text: 'Başlıyorum.\nİkinci satır.' },
            {
              type: 'tool_use',
              id: 'edit-1',
              name: 'Edit',
              input: { file_path: 'src/a.ts', old_string: 'const a = 1;', new_string: 'const a = 2;' },
            },
            {
              type: 'tool_use',
              id: 'todo-1',
              name: 'TodoWrite',
              input: { todos: [{ content: 'Fark üret', status: 'completed', activeForm: 'Üretiliyor' }] },
            },
          ],
        },
      }),
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-tam',
        timestamp: '2026-12-10T08:00:07.000Z',
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'edit-1', content: 'güncellendi' },
            { type: 'tool_result', tool_use_id: 'todo-1', content: 'ok' },
          ],
        },
      }),
    ].join('\n');

    writeFileSync(path.join(oturumDir, 'sess-tam.jsonl'), jsonl, 'utf8');

    const liste = oturumlariListele(claudeHome, projeDir);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({
      sessionId: 'sess-tam',
      baslik: 'Arayüzü yenile ve farkları göster',
      mesaj: 3,
    });

    const akis = oturumAkisOku(claudeHome, projeDir, 'sess-tam');
    expect(akis).toBeDefined();
    expect(akis?.etkinlik.map((e) => e.tur)).toEqual(['operator', 'dusunce', 'metin', 'arac', 'todo']);
    expect(akis?.etkinlik[2]?.metin).toBe('Başlıyorum.\nİkinci satır.');
    expect(akis?.etkinlik[3]?.arac?.durum).toBe('tamam');
    expect(akis?.etkinlik[3]?.fark).toContain('-const a = 1;');
    expect(akis?.etkinlik[3]?.fark).toContain('+const a = 2;');
    expect(akis?.etkinlik[4]?.todo).toEqual([{ metin: 'Fark üret', durum: 'bitti' }]);
  });

  it('başlık önceliğini (son summary → ilk geçerli user → queue-operation), /orkestra önekini ve hızlı mesaj sayımını uygular', () => {
    const claudeHome = mkdtempSync(path.join(os.tmpdir(), 'orkestra-baslik-'));
    const projeDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-proje-b-'));
    geciciKlasorler.push(claudeHome, projeDir);

    const oturumDir = path.join(claudeHome, 'projects', projeKlasorKodu(projeDir));
    mkdirSync(oturumDir, { recursive: true });

    // 1) Yalnız queue-operation enqueue başlığı olan gerçekçi Claude Code oturumu
    const kuyrukJsonl = [
      JSON.stringify({ type: 'session-owner', sessionId: 's-kuyruk' }),
      JSON.stringify({ type: 'api-request-route', route: 'messages' }),
      JSON.stringify({
        type: 'queue-operation',
        operation: 'enqueue',
        content: '/orkestra Paneldeki   oturum\nbaşlıklarını düzelt',
      }),
      JSON.stringify({ type: 'attachment', hook: 'SessionStart', payload: 'x'.repeat(2048) }),
      JSON.stringify({
        type: 'user',
        isMeta: true,
        message: { role: 'user', content: 'Base directory for this skill...' },
      }),
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: '<command-name>/orkestra</command-name>' },
      }),
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: '<local-command-caveat>not</local-command-caveat>' },
      }),
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: '<system-reminder>kanca</system-reminder>' },
      }),
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: 'Caveat: The messages below were generated...' },
      }),
      JSON.stringify({
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text: 'İnceliyorum.' }] },
      }),
    ].join('\n');
    writeFileSync(path.join(oturumDir, 's-kuyruk.jsonl'), kuyrukJsonl, 'utf8');

    // 2) İlk geçerli dizi user mesajı queue-operation'dan önce gelir ve 80 kr ile kırpılır
    const uzunGorev = '/orkestra ' + 'Çok uzun bir görev açıklaması '.repeat(5).trim();
    const userJsonl = [
      JSON.stringify({ type: 'queue-operation', operation: 'enqueue', content: 'Kuyruktaki yedek başlık' }),
      JSON.stringify({
        type: 'user',
        isMeta: true,
        message: { role: 'user', content: 'Meta mesaj başlık olmamalı' },
      }),
      JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: '<system-reminder>yoksay</system-reminder>' },
            { type: 'text', text: uzunGorev },
          ],
        },
      }),
      JSON.stringify({
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: 'İçeride kaçırılmış "type":"user" metni var.' }],
        },
      }),
    ].join('\n');
    writeFileSync(path.join(oturumDir, 's-user.jsonl'), userJsonl, 'utf8');

    // 3) Büyük (> 320 KB) dosyada son summary kazanır ve ortadaki satırlar hızlı sayılır
    const dolguSatiri = JSON.stringify({ type: 'attachment', veri: 'a'.repeat(4000) });
    const buyukSatirlar: string[] = [
      JSON.stringify({ type: 'summary', summary: 'Eski özet' }),
      JSON.stringify({ type: 'user', message: { role: 'user', content: 'Baştaki kullanıcı mesajı' } }),
    ];
    for (let i = 0; i < 90; i++) {
      buyukSatirlar.push(dolguSatiri);
    }
    // 256 KB sonrasına (dosya ortasına) gerçek mesajlar + meta user yerleştir.
    buyukSatirlar.push(
      JSON.stringify({ type: 'user', isMeta: true, message: { role: 'user', content: 'meta-orta' } }),
      JSON.stringify({ type: 'user', message: { role: 'user', content: 'ortadaki kullanıcı' } }),
      JSON.stringify({
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text: 'ortadaki cevap "type":"user"' }] },
      }),
    );
    for (let i = 0; i < 20; i++) {
      buyukSatirlar.push(dolguSatiri);
    }
    buyukSatirlar.push(
      JSON.stringify({ type: 'summary', summary: '/orkestra En son özet\nyeni satırla' }),
    );
    const buyukMetin = buyukSatirlar.join('\n') + '\n';
    expect(Buffer.byteLength(buyukMetin, 'utf8')).toBeGreaterThan(320 * 1024);
    writeFileSync(path.join(oturumDir, 's-summary.jsonl'), buyukMetin, 'utf8');

    const liste = oturumlariListele(claudeHome, projeDir);
    const harita = new Map(liste.map((o) => [o.sessionId, o]));

    // s-kuyruk: 4 meta olmayan user + 1 assistant = 5 (isMeta: true hariç)
    expect(harita.get('s-kuyruk')).toMatchObject({
      baslik: 'Paneldeki oturum başlıklarını düzelt',
      mesaj: 5,
    });

    // s-user: 1 meta olmayan user + 1 assistant = 2; başlık ≤ 80 kr, tek satır, /orkestra öneksiz
    const sUser = harita.get('s-user');
    expect(sUser?.mesaj).toBe(2);
    expect(sUser?.baslik.startsWith('/orkestra')).toBe(false);
    expect(sUser?.baslik.startsWith('Çok uzun bir görev açıklaması')).toBe(true);
    expect(sUser?.baslik.length).toBeLessThanOrEqual(80);
    expect(sUser?.baslik).not.toContain('\n');

    // s-summary: son summary kazanır; baştaki 1 user + ortadaki 1 meta olmayan user + 1 assistant = 3
    expect(harita.get('s-summary')).toMatchObject({
      baslik: 'En son özet yeni satırla',
      mesaj: 3,
    });
  });
});

describe('Harici oturum beklemesi (AskUserQuestion / ExitPlanMode)', () => {
  it('AskUserQuestion ve ExitPlanMode beklemesini yakalar, tool_result gelince ve 30 dk geçince düşürür', () => {
    const tAsk = '2026-12-10T12:00:00.000Z';
    const askJsonl = [
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-harici',
        cwd: 'C:/Work/musteri',
        timestamp: '2026-12-10T11:58:00.000Z',
        message: { role: 'user', content: 'Sayfayı düzenle' },
      }),
      JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-harici',
        timestamp: tAsk,
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [
            {
              type: 'tool_use',
              id: 'tu-ask-1',
              name: 'AskUserQuestion',
              input: {
                questions: [
                  { question: 'Ana sayfada koyu tema mı açık tema mı kullanalım?' },
                ],
              },
            },
          ],
        },
      }),
    ].join('\n');

    // 10 dk sonra: hâlâ bekliyor.
    const aktif = oturumDokumuOku(askJsonl, {
      sessionId: 'sess-harici',
      basladiFallback: '2026-12-10T11:58:00.000Z',
      sonHareket: tAsk,
      simdi: Date.parse('2026-12-10T12:10:00.000Z'),
    });
    expect(aktif?.hariciBekleyen).toEqual({
      id: 'harici:sess-harici:tu-ask-1',
      isId: '',
      tur: 'harici',
      baslik: 'Ana sayfada koyu tema mı açık tema mı kullanalım?',
      proje: 'C:/Work/musteri',
      ajan: 'claude',
      ilkT: tAsk,
      ozet: 'Ana sayfada koyu tema mı açık tema mı kullanalım?',
    });

    // 31 dk sonra: 30 dk eşiğini geçtiği için düşer.
    const eski = oturumDokumuOku(askJsonl, {
      sessionId: 'sess-harici',
      basladiFallback: '2026-12-10T11:58:00.000Z',
      sonHareket: tAsk,
      simdi: Date.parse('2026-12-10T12:31:00.000Z'),
    });
    expect(eski?.hariciBekleyen).toBeUndefined();

    // tool_result gelince hemen düşer.
    const cevapliJsonl = askJsonl + '\n' + JSON.stringify({
      type: 'user',
      sessionId: 'sess-harici',
      timestamp: '2026-12-10T12:01:00.000Z',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'tu-ask-1', content: 'Koyu tema' }],
      },
    });
    const cevapli = oturumDokumuOku(cevapliJsonl, {
      sessionId: 'sess-harici',
      basladiFallback: '2026-12-10T11:58:00.000Z',
      sonHareket: '2026-12-10T12:01:00.000Z',
      simdi: Date.parse('2026-12-10T12:02:00.000Z'),
    });
    expect(cevapli?.hariciBekleyen).toBeUndefined();
  });

  it('OturumKaynagi artımlı okumada ExitPlanMode bekleyenini üretir ve tool_result eklenince kaldırır', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-harici-'));
    geciciKlasorler.push(dir);
    const projeDir = path.join(dir, 'projects', 'proje-plan');
    mkdirSync(projeDir, { recursive: true });

    const dosya = path.join(projeDir, 'sess-plan-harici.jsonl');
    const simdiIso = new Date().toISOString();
    writeFileSync(
      dosya,
      [
        JSON.stringify({
          type: 'user',
          sessionId: 'sess-plan-harici',
          cwd: 'C:/Work/ornek',
          timestamp: simdiIso,
          message: { role: 'user', content: 'Plan hazırla' },
        }),
        JSON.stringify({
          type: 'assistant',
          sessionId: 'sess-plan-harici',
          timestamp: simdiIso,
          message: {
            role: 'assistant',
            model: 'claude-opus-5-5',
            content: [
              {
                type: 'tool_use',
                id: 'tu-plan-7',
                name: 'ExitPlanMode',
                input: { plan: '# Uygulama Planı\n## Adım 1\nKod yaz' },
              },
            ],
          },
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    const kaynak = new OturumKaynagi(dir, 60, () => new Set(), () => {});
    kaynak.baslat();
    try {
      const ilkBekleyen = kaynak.hariciBekleyenler();
      expect(ilkBekleyen).toHaveLength(1);
      expect(ilkBekleyen[0]).toMatchObject({
        id: 'harici:sess-plan-harici:tu-plan-7',
        isId: '',
        tur: 'harici',
        proje: 'C:/Work/ornek',
      });
      expect(ilkBekleyen[0]?.baslik.length).toBeLessThanOrEqual(80);

      // 31 dk ileri zaman verilirse listeden düşer.
      expect(kaynak.hariciBekleyenler(Date.now() + 31 * 60_000)).toEqual([]);

      // Artımlı olarak tool_result eklenip tekrar taranınca hemen düşer.
      appendFileSync(
        dosya,
        JSON.stringify({
          type: 'user',
          sessionId: 'sess-plan-harici',
          timestamp: new Date().toISOString(),
          message: {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: 'tu-plan-7', content: 'Onaylandı' }],
          },
        }) + '\n',
        'utf8',
      );
      kaynak.tara(false);
      expect(kaynak.hariciBekleyenler()).toEqual([]);
    } finally {
      kaynak.kapat();
    }
  });

  it('#7 döküm dosyası küçüldüğünde veya aynı boyutta mtime değiştiğinde son 256 KB baştan ayrıştırılarak bekleme durumu güncellenir', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-oturum-rewrite-'));
    geciciKlasorler.push(dir);
    const projeDir = path.join(dir, 'projects', 'proje-rewrite');
    mkdirSync(projeDir, { recursive: true });

    const dosya = path.join(projeDir, 'sess-rewrite.jsonl');
    const simdiIso = new Date().toISOString();
    const askSatirlari = [
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-rewrite',
        cwd: 'C:/Work/ornek',
        timestamp: simdiIso,
        message: { role: 'user', content: 'Soru sor ve uzun dolgu ' + 'X'.repeat(180) },
      }),
      JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-rewrite',
        timestamp: simdiIso,
        message: {
          role: 'assistant',
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id: 'tu-ask-rw',
              name: 'AskUserQuestion',
              input: { questions: [{ question: 'Devam edelim mi?' }] },
            },
          ],
        },
      }),
    ].join('\n') + '\n';
    writeFileSync(dosya, askSatirlari, 'utf8');

    const kaynak = new OturumKaynagi(dir, 60, () => new Set(), () => {});
    kaynak.baslat();
    try {
      // #15: Fable modeli oturum çıktısında Opus 5.5 (claude-opus-5-5) olarak görünür.
      expect(kaynak.isler()[0]?.model).toBe('claude-opus-5-6');
      expect(kaynak.hariciBekleyenler()).toHaveLength(1);

      const ilkBoyut = statSync(dosya).size;
      const ilkMtimeMs = statSync(dosya).mtimeMs;

      // 1) Aynı bayt boyutunda yeniden yazım (cevap satırı eklendi, dolgu kısaltıldı) + mtime ileri alındı.
      const cevapSablon = (dolguUzunluk: number) =>
        [
          JSON.stringify({
            type: 'user',
            sessionId: 'sess-rewrite',
            cwd: 'C:/Work/ornek',
            timestamp: simdiIso,
            message: { role: 'user', content: 'Soru ' + 'Y'.repeat(dolguUzunluk) },
          }),
          JSON.stringify({
            type: 'assistant',
            sessionId: 'sess-rewrite',
            timestamp: simdiIso,
            message: {
              role: 'assistant',
              model: 'claude-opus-5-5',
              content: [
                {
                  type: 'tool_use',
                  id: 'tu-ask-rw',
                  name: 'AskUserQuestion',
                  input: { questions: [{ question: 'Ok?' }] },
                },
              ],
            },
          }),
          JSON.stringify({
            type: 'user',
            sessionId: 'sess-rewrite',
            timestamp: simdiIso,
            message: {
              role: 'user',
              content: [{ type: 'tool_result', tool_use_id: 'tu-ask-rw', content: 'Evet' }],
            },
          }),
        ].join('\n') + '\n';

      const tabanBoyut = Buffer.byteLength(cevapSablon(0), 'utf8');
      const fark = ilkBoyut - tabanBoyut;
      expect(fark).toBeGreaterThanOrEqual(0);
      const ayniBoyCevapli = cevapSablon(fark);
      expect(Buffer.byteLength(ayniBoyCevapli, 'utf8')).toBe(ilkBoyut);

      writeFileSync(dosya, ayniBoyCevapli, 'utf8');
      const yeniZaman = new Date(ilkMtimeMs + 5_000);
      utimesSync(dosya, yeniZaman, yeniZaman);

      kaynak.tara(false);
      expect(kaynak.hariciBekleyenler()).toEqual([]);

      // 2) Önce yeni bir bekleme yaz, sonra dosyayı küçülterek (cevapla/temizle) yeniden yaz → bekleme düşmeli.
      const yeniAsk = askSatirlari + JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-rewrite',
        timestamp: simdiIso,
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [
            {
              type: 'tool_use',
              id: 'tu-ask-rw-2',
              name: 'AskUserQuestion',
              input: { questions: [{ question: 'İkinci soru?' }] },
            },
          ],
        },
      }) + '\n';
      writeFileSync(dosya, yeniAsk, 'utf8');
      const zaman2 = new Date(ilkMtimeMs + 10_000);
      utimesSync(dosya, zaman2, zaman2);
      kaynak.tara(false);
      expect(kaynak.hariciBekleyenler()).toHaveLength(1);

      const kuculmus = JSON.stringify({
        type: 'user',
        sessionId: 'sess-rewrite',
        cwd: 'C:/Work/ornek',
        timestamp: simdiIso,
        message: { role: 'user', content: 'Temiz' },
      }) + '\n';
      expect(Buffer.byteLength(kuculmus, 'utf8')).toBeLessThan(statSync(dosya).size);
      writeFileSync(dosya, kuculmus, 'utf8');
      const zaman3 = new Date(ilkMtimeMs + 15_000);
      utimesSync(dosya, zaman3, zaman3);
      kaynak.tara(false);
      expect(kaynak.hariciBekleyenler()).toEqual([]);
    } finally {
      kaynak.kapat();
    }
  });

  it('fs.watch sağlıklıyken yedek taramayı 60 sn yapar; hata verirse 15 sn hızına döner', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'oturum-watch-'));
    geciciKlasorler.push(dir);
    mkdirSync(path.join(dir, 'projects'), { recursive: true });
    const araliklar: number[] = [];
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((_fn: unknown, ms?: number) => {
      araliklar.push(Number(ms));
      return { unref() {} } as unknown as ReturnType<typeof setInterval>;
    }) as typeof setInterval);
    const kaynak = new OturumKaynagi(dir, 1440, () => new Set(), () => {});
    try {
      kaynak.baslat();
      expect(araliklar.at(-1)).toBe(60_000);
      const izleyici = (kaynak as unknown as { izleyici?: { emit: (olay: string, err: Error) => void } }).izleyici;
      expect(izleyici).toBeDefined();
      izleyici!.emit('error', new Error('watch-bozuldu'));
      expect(araliklar.at(-1)).toBe(15_000);
    } finally {
      kaynak.kapat();
      spy.mockRestore();
    }
  });

  it.each(['klasör bildirimi', 'bildirim yok'])('Windows oturum keşfi: %s', (senaryo) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'oturum-watch-'));
    geciciKlasorler.push(dir);
    const kok = path.join(dir, 'projects');
    const proje = path.join(kok, 'yeni-proje');
    mkdirSync(kok);
    const watcher = Object.assign(new EventEmitter(), { close() {} }) as FSWatcher;
    let bildir!: (olay: string, ad: string) => void;
    vi.mocked(watch).mockImplementationOnce(((_yol: string, _ayar: object, geriCagir: typeof bildir) => {
      bildir = geriCagir;
      return watcher;
    }) as typeof watch);
    vi.useFakeTimers();
    const kaynak = new OturumKaynagi(dir, 1440, () => new Set(), () => {});
    try {
      kaynak.baslat();
      mkdirSync(proje);
      const dosya = path.join(proje, 'yeni.jsonl');
      writeFileSync(dosya, JSON.stringify({
        type: 'user', sessionId: 'yeni', cwd: 'C:/Projeler/ornek', timestamp: new Date().toISOString(),
        message: { role: 'user', content: 'Yeni görev' },
      }) + '\n');
      if (senaryo === 'klasör bildirimi') {
        bildir('rename', 'yeni-proje');
        vi.advanceTimersByTime(200);
      } else {
        vi.advanceTimersByTime(59_999);
        expect(kaynak.isler()).toHaveLength(0);
        vi.advanceTimersByTime(1);
      }
      expect(kaynak.isler()).toHaveLength(1);

      renameSync(dosya, path.join(proje, 'yeni.tmp'));
      bildir('rename', 'yeni-proje\\yeni.tmp');
      vi.advanceTimersByTime(200);
      expect(kaynak.isler()).toHaveLength(0);
    } finally {
      kaynak.kapat();
      vi.useRealTimers();
    }
  });
});
