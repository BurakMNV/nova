import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { Type } from '@google/genai';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI } from '../src/server/alice.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import {
  beyinBaglam,
  beyinBriefEki,
  beyinDersAra,
  beyinDersYaz,
  beyinMakbuz,
  beyinOku,
  beyinProjeAdi,
  dersAlaniCoz,
  durumBolumleriCikar,
  rapordanDersleriCikar,
  type BeyinExec,
} from '../src/server/beyin.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import { yedekCalistir, type YedekSurecBaslat } from '../src/server/runner/yedek.ts';
import { createGuard } from '../src/server/security.ts';

const { sorgu } = vi.hoisted(() => ({ sorgu: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sorgu }));

describe('İkinci Beyin CLI ve proje eşlemesi (beyin.ts)', () => {
  let kok: string;
  let kasa: string;
  const python = 'C:/sahte/python.exe';
  const node = 'C:/sahte/node.exe';

  beforeEach(() => {
    kok = mkdtempSync(path.join(tmpdir(), 'orkestra-beyin-'));
    kasa = path.join(kok, 'kasa');
    mkdirSync(path.join(kasa, 'projects', 'orkestra-panel'), { recursive: true });
    mkdirSync(path.join(kasa, 'projects', 'demo-video'), { recursive: true });
    mkdirSync(path.join(kasa, 'projects', 'fatura-yazici'), { recursive: true });
    mkdirSync(path.join(kasa, 'projects', 'genel'), { recursive: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(kok, { recursive: true, force: true });
  });

  it('proje adını özel eşleme ve Türkçe-duyarsız klasör adıyla çözer', () => {
    expect(beyinProjeAdi('C:\\Work\\orkestra-panel', { kasa })).toBe('orkestra-panel');
    expect(beyinProjeAdi('C:/Work/ORKESTRA-PANEL/', { kasa })).toBe('orkestra-panel');
    expect(beyinProjeAdi('C:\\Work\\orkestra', { kasa, projeler: { orkestra: 'ozel-orkestra' } })).toBe('ozel-orkestra');
    expect(beyinProjeAdi('C:\\Work\\DEMO-VİDEO', { kasa })).toBe('demo-video');
    expect(beyinProjeAdi('C:\\Work\\Fatura Yazıcı', { kasa })).toBe('fatura-yazici');
    expect(beyinProjeAdi('C:\\Work\\bilinmeyen-proje', { kasa })).toBe('genel');
    expect(beyinProjeAdi(undefined, { kasa })).toBe('genel');
  });

  it('dersAlaniCoz proje adlarını ders.mjs izinli alanlarına eşler', () => {
    expect(dersAlaniCoz('orkestra-panel')).toBe('orkestra');
    expect(dersAlaniCoz('demo-video')).toBe('video');
    expect(dersAlaniCoz('meta-reklam')).toBe('reklam');
    expect(dersAlaniCoz('belyaotomotiv')).toBe('genel');
  });

  it('sahte execFile ile bağlam, ders ara, ders yaz ve makbuz argümanlarını doğru geçirir', async () => {
    const exec = vi.fn<BeyinExec>(async (_komut, args) => {
      if (args.includes('context')) return { stdout: '  Bağlam özeti\n' };
      if (args[1] === 'ara') return { stdout: 'D'.repeat(2000) };
      if (args[1] === 'yaz') return { stdout: 'Yeni ders yazıldı: notes/hatalar/genel/orkestra-test.md\n' };
      if (args.includes('receipt')) return { stdout: '{"ok":true}\n' };
      return { stdout: '' };
    });

    const secenek = { kasa, python, node, exec };

    const baglam = await beyinBaglam('Nova nerede kaldı?', 'codex', secenek);
    expect(baglam).toBe('Bağlam özeti');
    expect(exec).toHaveBeenNthCalledWith(
      1,
      python,
      [
        path.join(kasa, 'beyin.py'),
        '--vault', kasa,
        'context', 'Nova nerede kaldı?',
        '--harness', 'codex',
        '--budget-chars', '3000',
        '--no-sync',
      ],
      expect.objectContaining({ windowsHide: true, timeout: 20_000, encoding: 'utf8' }),
    );

    const bulunan = await beyinDersAra('windows symlink', secenek);
    expect(bulunan).toHaveLength(1500);
    expect(exec).toHaveBeenNthCalledWith(
      2,
      node,
      [path.join(kasa, 'araclar', 'ders.mjs'), 'ara', 'windows symlink'],
      expect.objectContaining({ windowsHide: true, timeout: 20_000 }),
    );

    const yazilan = await beyinDersYaz({
      alan: 'orkestra',
      baslik: 'Kısa başlık',
      belirti: 'Belirti',
      sebep: 'Sebep',
      cozum: 'Çözüm',
      onlem: 'rapordan',
      proje: 'orkestra-panel',
    }, secenek);
    expect(yazilan).toEqual({ ok: true, dosya: 'notes/hatalar/genel/orkestra-test.md' });
    expect(exec).toHaveBeenNthCalledWith(
      3,
      node,
      [
        path.join(kasa, 'araclar', 'ders.mjs'),
        'yaz',
        '--alan', 'orkestra',
        '--baslik', 'Kısa başlık',
        '--belirti', 'Belirti',
        '--sebep', 'Sebep',
        '--cozum', 'Çözüm',
        '--onlem', 'rapordan',
        '--proje', 'orkestra-panel',
      ],
      expect.objectContaining({ windowsHide: true, timeout: 20_000 }),
    );

    const makbuzOk = await beyinMakbuz({
      harness: 'antigravity',
      session: 'is-1',
      eventId: 'is-1-1',
      summary: 'Gemini (gemini-4-pro-high) · Görev · tamam: Özet',
      ref: 'projects/orkestra-panel/Durum.md',
    }, secenek);
    expect(makbuzOk).toBe(true);
    expect(exec).toHaveBeenNthCalledWith(
      4,
      python,
      [
        path.join(kasa, 'beyin.py'),
        '--vault', kasa,
        'receipt',
        '--harness', 'antigravity',
        '--session', 'is-1',
        '--event-id', 'is-1-1',
        '--summary', 'Gemini (gemini-4-pro-high) · Görev · tamam: Özet',
        '--ref', 'projects/orkestra-panel/Durum.md',
        '--json',
      ],
      expect.objectContaining({ windowsHide: true, timeout: 20_000 }),
    );
  });

  it('zaman aşımı ve süreç hatalarında istisna fırlatmadan boş/başarısız sonuç döndürür', async () => {
    const uyari = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const zamanAsimi = Object.assign(new Error('Command timed out'), { killed: true, code: 'ETIMEDOUT' });
    const exec = vi.fn<BeyinExec>()
      .mockRejectedValueOnce(zamanAsimi)
      .mockRejectedValueOnce(new Error('ders.mjs hata'))
      .mockRejectedValueOnce(new Error('yazılamadı'))
      .mockRejectedValueOnce(zamanAsimi);

    const secenek = { kasa, python, node, exec };
    await expect(beyinBaglam('sorgu', 'codex', secenek)).resolves.toBe('');
    await expect(beyinDersAra('sorgu', secenek)).resolves.toBe('');
    await expect(beyinDersYaz({
      alan: 'genel', baslik: 'b', belirti: 'b', sebep: 's', cozum: 'c', onlem: 'rapordan', proje: 'genel',
    }, secenek)).resolves.toEqual({ ok: false });
    await expect(beyinMakbuz({
      harness: 'codex', session: 's', eventId: 's-1', summary: 'özet', ref: 'projects/genel/Durum.md',
    }, secenek)).resolves.toBe(false);
    expect(uyari).toHaveBeenCalledTimes(4);
  });

  it('rapordanDersleriCikar tam ve eksik DERS satırlarını ayrıştırır', () => {
    const rapor = [
      'DURUM: tamam',
      'DERS: İlk belirti | İlk sebep | İlk çözüm',
      'Sıradan satır: DERS: ortada olmamalı',
      'DERS: Tek parça öğrenim',
      'DERS:   ',
    ].join('\n');
    expect(rapordanDersleriCikar(rapor)).toEqual([
      {
        baslik: 'İlk belirti | İlk sebep | İlk çözüm',
        belirti: 'İlk belirti',
        sebep: 'İlk sebep',
        cozum: 'İlk çözüm',
        onlem: 'rapordan',
      },
      {
        baslik: 'Tek parça öğrenim',
        belirti: 'Tek parça öğrenim',
        sebep: 'rapordan',
        cozum: 'rapordan',
        onlem: 'rapordan',
      },
    ]);
  });

  it('durumBolumleriCikar ilgili iki bölümü alır, yoksa ilk 1500 karaktere düşer', () => {
    const tam = [
      '# Proje',
      '## Ne bu',
      'Giriş',
      '## Şu an nerede kaldık',
      '- Madde A',
      '## Açık işler',
      '- İş B',
      '## Tuzaklar',
      '- Tuzak C',
    ].join('\n');
    const cikan = durumBolumleriCikar(tam);
    expect(cikan).toContain('## Şu an nerede kaldık');
    expect(cikan).toContain('- Madde A');
    expect(cikan).toContain('## Açık işler');
    expect(cikan).toContain('- İş B');
    expect(cikan).not.toContain('Giriş');
    expect(cikan).not.toContain('Tuzak C');

    const basliksiz = 'X'.repeat(2000);
    expect(durumBolumleriCikar(basliksiz)).toHaveLength(1500);
  });
});

describe('Doğrudan iş brief, ders toplama ve makbuz akışı', () => {
  let kok: string;
  let kasa: string;
  let proje: string;
  let data: string;
  let claudeHome: string;
  let codexWrapper: string;
  let geminiWrapper: string;
  const python = 'C:/sahte/python.exe';
  const node = 'C:/sahte/node.exe';

  beforeEach(() => {
    kok = mkdtempSync(path.join(tmpdir(), 'orkestra-beyin-is-'));
    kasa = path.join(kok, 'kasa');
    proje = path.join(kok, 'orkestra-panel');
    data = path.join(kok, 'data');
    claudeHome = path.join(kok, 'claude');
    codexWrapper = path.join(claudeHome, 'run-codex-lane.sh');
    geminiWrapper = path.join(claudeHome, 'run-gemini-lane.sh');
    mkdirSync(path.join(kasa, 'projects', 'orkestra-panel'), { recursive: true });
    mkdirSync(path.join(proje, '.git'), { recursive: true });
    mkdirSync(claudeHome, { recursive: true });
    writeFileSync(codexWrapper, '');
    writeFileSync(geminiWrapper, '');
    sorgu.mockReset();
    vi.stubEnv('CODEX_GLOBAL_QUOTA_MARKER', undefined);
    vi.stubEnv('CODEX_QUOTA_COOLDOWN_MIN', undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(kok, { recursive: true, force: true });
  });

  function raporYaz(ajan: 'GPT' | 'Gemini', lane: string, icerik: string, cwd = proje): void {
    const dizin = path.join(cwd, ajan === 'GPT' ? '.codex-' + 'lane' + 's' : '.gemini-' + 'lane' + 's');
    mkdirSync(dizin, { recursive: true });
    writeFileSync(path.join(dizin, lane + (ajan === 'GPT' ? '.report' : '.report.md')), icerik, 'utf8');
  }

  it('doğrudan iş briefine ## Notes vault başlığını (<=5000) ve DERS talimatını ekler; kasa yoksa başlık eklemez', async () => {
    writeFileSync(path.join(kasa, 'projects', 'orkestra-panel', 'Durum.md'), 'D'.repeat(3200), 'utf8');
    const exec = vi.fn<BeyinExec>(async () => ({ stdout: 'B'.repeat(3200) }));
    const baslat = vi.fn<YedekSurecBaslat>(async (_komut, args) => {
      raporYaz('GPT', args[2]!, 'DURUM: tamam');
      return 0;
    });
    const uzunMesaj = 'M'.repeat(260);
    await yedekCalistir(
      data,
      { id: 'is-brief-1', cwd: proje, mesaj: uzunMesaj, dogrudan: { ajan: 'gpt', model: 'gpt-6.2-sol' } },
      vi.fn(),
      { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper, beyin: { kasa, python, node, exec } },
    );

    const brief = readFileSync(path.join(data, 'yedek', 'is-brief-1.brief.md'), 'utf8');
    expect(brief).toContain('## Notes vault\n');
    expect(brief).toContain('Bitirince raporun sonuna kalıcı bir öğrenim varsa tek satır yaz: "DERS: <belirti> | <sebep> | <çözüm>". Kasaya kendin yazma.');
    // Sorgu operatör mesajının ilk 200 karakteriyle gider.
    expect(exec).toHaveBeenCalledWith(
      python,
      expect.arrayContaining(['context', 'M'.repeat(200), '--harness', 'codex']),
      expect.anything(),
    );
    const ek = await beyinBriefEki(proje, uzunMesaj, 'codex', { kasa, python, node, exec });
    expect(ek.length).toBeLessThanOrEqual(5000);

    // Kasa erişilemezse başlık hiç eklenmez, iş sürer.
    const olmayanKasa = path.join(kok, 'olmayan-kasa');
    const sonuc = await yedekCalistir(
      data,
      { id: 'is-brief-2', cwd: proje, mesaj: 'Kısa mesaj', dogrudan: { ajan: 'gpt', model: 'gpt-6.2-sol' } },
      vi.fn(),
      { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper, beyin: { kasa: olmayanKasa, python, node } },
    );
    expect(sonuc.cikis).toBe(0);
    const kasasizBrief = readFileSync(path.join(data, 'yedek', 'is-brief-2.brief.md'), 'utf8');
    expect(kasasizBrief).not.toContain('## Notes vault');
    expect(kasasizBrief).toContain('DERS: <belirti> | <sebep> | <çözüm>');
  });

  it('rapordaki iki DERS satırını yazar, aynı başlığı ikinci turda tekrarlamaz ve harness GPT→codex / Gemini→antigravity makbuzu gönderir', async () => {
    writeFileSync(path.join(kasa, 'projects', 'orkestra-panel', 'Durum.md'), '# Orkestra\n## Açık işler\n- Test', 'utf8');

    const cagrilar: Array<{ komut: string; args: readonly string[] }> = [];
    const exec = vi.fn<BeyinExec>(async (komut, args) => {
      cagrilar.push({ komut, args });
      if (args.includes('context')) return { stdout: 'Önceki karar' };
      if (args[1] === 'yaz') return { stdout: 'Yeni ders yazıldı: notes/hatalar/genel/orkestra-ornek.md\n' };
      if (args.includes('receipt')) return { stdout: '{"ok":true}' };
      return { stdout: '' };
    });

    const rapor1 = [
      'DURUM: tamam',
      'YAPILAN: İki bulgu çözüldü.',
      'DERS: İlk sorun | İlk sebep | İlk çözüm',
      'DERS: Tek parça bulgu',
    ].join('\n');
    const rapor2 = [
      'DURUM: tamam',
      'YAPILAN: İkinci tur bitti.',
      'DERS: İlk sorun | İlk sebep | İlk çözüm',
      'DERS: Üçüncü sorun | Sebep 3 | Çözüm 3',
    ].join('\n');

    let tur = 0;
    const baslat = vi.fn<YedekSurecBaslat>(async (_komut, args, secenek) => {
      tur++;
      const gemini = secenek.env?.ORKESTRA_OPERATOR_MODEL?.startsWith('gemini-');
      raporYaz(gemini ? 'Gemini' : 'GPT', args[2]!, tur === 1 ? rapor1 : rapor2);
      return 0;
    });

    const manager = new JobManager(data, () => {}, () => {}, {
      yedek: { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper },
      beyin: { kasa, python, node, exec },
    });

    // 1. tur: GPT → codex
    const is = manager.start({ cwd: proje, prompt: 'İlk kontrol', ajan: 'gpt', model: 'gpt-6.2-sol' });
    await vi.waitFor(() => expect(cagrilar.some((c) => c.args.includes('receipt'))).toBe(true));

    const dersCagrilari1 = cagrilar.filter((c) => c.args[1] === 'yaz');
    expect(dersCagrilari1).toHaveLength(2);
    expect(dersCagrilari1[0]!.args).toEqual(expect.arrayContaining([
      'yaz', '--alan', 'orkestra', '--baslik', 'İlk sorun | İlk sebep | İlk çözüm',
      '--belirti', 'İlk sorun', '--sebep', 'İlk sebep', '--cozum', 'İlk çözüm', '--onlem', 'rapordan', '--proje', 'orkestra-panel',
    ]));
    expect(dersCagrilari1[1]!.args).toEqual(expect.arrayContaining([
      'yaz', '--alan', 'orkestra', '--baslik', 'Tek parça bulgu',
      '--belirti', 'Tek parça bulgu', '--sebep', 'rapordan', '--cozum', 'rapordan', '--onlem', 'rapordan', '--proje', 'orkestra-panel',
    ]));

    const makbuz1 = cagrilar.find((c) => c.args.includes('receipt'));
    expect(makbuz1?.args).toEqual(expect.arrayContaining([
      'receipt',
      '--harness', 'codex',
      '--session', is.id,
      '--event-id', `${is.id}-1`,
      '--ref', 'projects/orkestra-panel/Durum.md',
      '--json',
    ]));
    const ozet1 = makbuz1?.args[makbuz1.args.indexOf('--summary') + 1];
    expect(ozet1).toMatch(/^GPT \(gpt-6\.2-sol\) · İlk kontrol · tamam: /);

    // 2. tur: Gemini → antigravity; aynı DERS başlığı ikinci kez yazılmaz.
    manager.send(is.id, 'İkinci kontrol', undefined, undefined, { ajan: 'gemini', model: 'gemini-4-pro-high' });
    await vi.waitFor(() => expect(cagrilar.filter((c) => c.args.includes('receipt'))).toHaveLength(2));

    const dersCagrilariTum = cagrilar.filter((c) => c.args[1] === 'yaz');
    expect(dersCagrilariTum).toHaveLength(3);
    expect(dersCagrilariTum[2]!.args).toEqual(expect.arrayContaining([
      '--baslik', 'Üçüncü sorun | Sebep 3 | Çözüm 3',
    ]));

    const makbuz2 = cagrilar.filter((c) => c.args.includes('receipt'))[1];
    expect(makbuz2?.args).toEqual(expect.arrayContaining([
      'receipt',
      '--harness', 'antigravity',
      '--session', is.id,
      '--event-id', `${is.id}-2`,
      '--ref', 'projects/orkestra-panel/Durum.md',
    ]));
    const ozet2 = makbuz2?.args[makbuz2.args.indexOf('--summary') + 1];
    expect(ozet2).toMatch(/^Gemini \(gemini-4-pro-high\) · İlk kontrol · tamam: /);

    await manager.shutdown();
  });

  it('Durum.md yoksa makbuz --ref için yazılan ders dosyasını kullanır; ikisi de yoksa makbuzu atlar', async () => {
    const bosProje = path.join(kok, 'yeni-proje');
    mkdirSync(path.join(bosProje, '.git'), { recursive: true });

    const cagrilar: Array<{ args: readonly string[] }> = [];
    const exec = vi.fn<BeyinExec>(async (_komut, args) => {
      cagrilar.push({ args });
      if (args[1] === 'yaz') return { stdout: 'Yeni ders yazıldı: notes/hatalar/genel/genel-yeni.md\n' };
      return { stdout: '' };
    });

    let raporMetni = 'DURUM: tamam\nDERS: Yeni ders | Sebep | Çözüm';
    const baslat = vi.fn<YedekSurecBaslat>(async (_komut, args) => {
      raporYaz('GPT', args[2]!, raporMetni, bosProje);
      return 0;
    });

    const manager = new JobManager(data, () => {}, () => {}, {
      yedek: { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper },
      beyin: { kasa, python, node, exec },
    });

    const is1 = manager.start({ cwd: bosProje, prompt: 'Dersli iş', ajan: 'gpt', model: 'gpt-6.2-sol' });
    await vi.waitFor(() => expect(cagrilar.some((c) => c.args.includes('receipt'))).toBe(true));
    const makbuz = cagrilar.find((c) => c.args.includes('receipt'));
    expect(makbuz?.args).toEqual(expect.arrayContaining(['--ref', 'notes/hatalar/genel/genel-yeni.md']));

    // Ders de yok, Durum.md de yok → makbuz atlanır.
    cagrilar.length = 0;
    raporMetni = 'DURUM: tamam\nDers satırı yok.';
    const is2 = manager.start({ cwd: bosProje, prompt: 'Derssiz iş', ajan: 'gpt', model: 'gpt-6.2-sol' });
    await vi.waitFor(() => expect(is2.state).toBe('idle'));
    await new Promise((r) => setTimeout(r, 20));
    expect(cagrilar.filter((c) => c.args.includes('receipt'))).toHaveLength(0);
    expect(is1.state).toBe('idle');
    await manager.shutdown();
  });

  it('aynı gün yeniden yüklenen iş aynı DERS başlığını ikinci kez yazmaz ve yedek şerit DERS satırını da toplar', async () => {
    const cagrilar: Array<{ args: readonly string[] }> = [];
    const exec = vi.fn<BeyinExec>(async (_komut, args) => {
      cagrilar.push({ args });
      if (args[1] === 'yaz') return { stdout: 'Yeni ders yazıldı: notes/hatalar/genel/orkestra-kalici.md\n' };
      return { stdout: '' };
    });

    const rapor = 'DURUM: tamam\nDERS: Kalıcı bulgu | Sebep | Çözüm';
    const baslat = vi.fn<YedekSurecBaslat>(async (_komut, args) => {
      raporYaz('GPT', args[2]!, rapor);
      return 0;
    });

    const ilkManager = new JobManager(data, () => {}, () => {}, {
      yedek: { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper },
      beyin: { kasa, python, node, exec },
    });
    const is = ilkManager.start({ cwd: proje, prompt: 'İlk tur', ajan: 'gpt', model: 'gpt-6.2-sol' });
    await vi.waitFor(() => expect(cagrilar.filter((c) => c.args[1] === 'yaz')).toHaveLength(1));
    await ilkManager.shutdown();

    // Yeniden yükle ve aynı gün aynı DERS satırıyla 2. turu çalıştır → tekrar yazılmaz.
    const ikinciManager = new JobManager(data, () => {}, () => {}, {
      yedek: { baslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper },
      beyin: { kasa, python, node, exec },
    });
    ikinciManager.send(is.id, 'İkinci tur');
    await vi.waitFor(() => expect(ikinciManager.get(is.id)?.state).toBe('idle'));
    await new Promise((r) => setTimeout(r, 20));
    expect(cagrilar.filter((c) => c.args[1] === 'yaz')).toHaveLength(1);

    // Claude limit sonrası yedek şerit (fallback) raporundaki DERS satırı da toplanır.
    sorgu.mockReturnValueOnce({
      close: vi.fn(),
      supportedModels: async () => [],
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'rate_limit_event',
          rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour' },
        };
      },
    });
    const yedekBaslat = vi.fn<YedekSurecBaslat>(async (_komut, args) => {
      raporYaz('GPT', args[2]!, 'DURUM: tamam\nDERS: Yedek şerit dersi | Limit | Yedekten yazıldı');
      return 0;
    });
    const yedekManager = new JobManager(data, () => {}, () => {}, {
      claudeProgrami: () => ({ kaynak: 'sdk', surum: '2.1.357', neden: 'yok' }),
      yedek: { baslat: yedekBaslat, bashYolu: 'sahte-bash', claudeHome, codexWrapperScript: codexWrapper, geminiWrapperScript: geminiWrapper },
      beyin: { kasa, python, node, exec },
    });
    yedekManager.start({ cwd: proje, prompt: 'Claude limitli iş' });
    await vi.waitFor(() => expect(cagrilar.filter((c) => c.args[1] === 'yaz')).toHaveLength(2));
    expect(cagrilar.filter((c) => c.args[1] === 'yaz')[1]?.args).toEqual(expect.arrayContaining([
      '--baslik', 'Yedek şerit dersi | Limit | Yedekten yazıldı',
    ]));
    await ikinciManager.shutdown();
    await yedekManager.shutdown();
  });
});

describe('Notes vault aracı ve POST /api/beyin/oku', () => {
  let kok: string;
  let kasa: string;
  const host = '127.0.0.1:4545';

  beforeEach(() => {
    kok = mkdtempSync(path.join(tmpdir(), 'orkestra-beyin-alice-'));
    kasa = path.join(kok, 'kasa');
    mkdirSync(path.join(kasa, 'projects', 'orkestra-panel'), { recursive: true });
    writeFileSync(
      path.join(kasa, 'projects', 'orkestra-panel', 'Durum.md'),
      [
        '# Orkestra Paneli',
        '## Ne bu',
        'Genel açıklama.',
        '## Şu an nerede kaldık',
        '- Notes vault ortaklığı eklendi.',
        '## Açık işler',
        '- Son test kontrolü.',
        '## Tuzaklar',
        '- Gizli olmayan tuzak.',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(() => {
    rmSync(kok, { recursive: true, force: true });
  });

  it('ALICE_ARACLARI bilgi_oku içinde beyin konusunu taşır ve talimat önce kasaya sonra beyne baktırır', () => {
    const arac = ALICE_ARACLARI.find((a) => a.name === 'bilgi_oku');
    expect(arac).toBeDefined();
    expect(arac?.description).toContain('beyin: Notes vault');
    expect(arac?.parameters?.properties?.konu?.enum).toContain('beyin');
    expect(arac?.parameters?.properties?.soru?.type).toBe(Type.STRING);
    expect(arac?.parameters?.properties?.proje?.type).toBe(Type.STRING);
    expect(ALICE_SISTEM_TALIMATI).toContain(
      "Geçmiş, karar ya da proje durumu sorulursa önce `kasa` (ara), yetmezse `bilgi_oku` (beyin); bilmediğini uydurma. Biten işler kasaya kendiliğinden yazılır; Notes vault'a sen yazmazsın.",
    );
  });

  it('POST /api/beyin/oku tokensız 403 döner; tokenla Durum bölümlerini ve antigravity bağlamını <=2500 karakterle döndürür', async () => {
    const exec = vi.fn<BeyinExec>(async () => ({
      stdout: 'Karar: Ortak kasa kullanılacak. sk-\x67izliAnahtar1234567890',
    }));

    const app = Fastify();
    const guard = createGuard(4545);
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      envanterOku: async () => [],
      durumOku: () => ({
        t: '2026-12-12T10:00:00.000Z',
        sayac: { claude: 0, gpt: 0, gemini: 0 },
        limitler: {},
        isler: [],
        projeler: [],
        projeKartlari: [],
        bekleyenler: [],
        uyarilar: [],
        aliceOnaylari: [],
      }),
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      beyinOku: (soru, proje) => beyinOku(soru, proje, { kasa, python: 'sahte-py', exec }),
    });

    try {
      const tokensiz = await app.inject({
        method: 'POST',
        url: '/api/beyin/oku',
        headers: { host },
        payload: { soru: 'nerede kaldık?' },
      });
      expect(tokensiz.statusCode).toBe(403);

      const bos = await app.inject({
        method: 'POST',
        url: '/api/beyin/oku',
        headers: { host, 'x-orkestra-token': guard.token },
        payload: { soru: '   ' },
      });
      expect(bos.statusCode).toBe(400);

      const ok = await app.inject({
        method: 'POST',
        url: '/api/beyin/oku',
        headers: { host, 'x-orkestra-token': guard.token },
        payload: { soru: 'nerede kaldık?', proje: 'C:\\Work\\orkestra-panel' },
      });
      expect(ok.statusCode).toBe(200);
      const { metin } = ok.json() as { metin: string };
      expect(metin.length).toBeLessThanOrEqual(2500);
      expect(metin).toContain('## Şu an nerede kaldık');
      expect(metin).toContain('## Açık işler');
      expect(metin).toContain('Karar: Ortak kasa kullanılacak.');
      expect(metin).not.toContain('Genel açıklama.');
      expect(metin).not.toContain('sk-\x67izliAnahtar1234567890');
      expect(exec).toHaveBeenCalledWith(
        'sahte-py',
        expect.arrayContaining(['--harness', 'antigravity', 'context', 'nerede kaldık?']),
        expect.anything(),
      );
    } finally {
      await app.close();
    }
  });

  it('public/alice.js beyni_oku aracını POST /api/beyin/oku üzerinden çağırır ve aktif hedef projesini taşır', async () => {
    const appKod = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const aliceKod = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');
    const istekKodu = appKod.slice(appKod.indexOf('async function istek('), appKod.indexOf('function dikteyiBirak('));
    const aracKodu = aliceKod.slice(aliceKod.indexOf('const ARAC_GRUPLARI'), aliceKod.indexOf('export function aliceKur(')).replace('export function araciAc', 'function araciAc') + aliceKod.slice(aliceKod.indexOf('async function araciCalistir('), aliceKod.indexOf('async function araclariYanitla('));
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ metin: 'Kasa özeti' }) }));
    const araciCalistir = runInNewContext(istekKodu + aracKodu + '\naraciCalistir', {
      fetch, URLSearchParams, Blob, demo: false, token: 'test-token',
    });
    const signal = new AbortController().signal;
    const sonuc = await araciCalistir(
      {},
      { iptal: { signal }, hedef: { proje: 'C:\\Work\\orkestra-panel' } },
      'beyni_oku',
      { soru: 'Ne karar vermiştik?' },
    );
    expect(sonuc).toEqual({ metin: 'Kasa özeti' });
    expect(fetch).toHaveBeenCalledWith('/api/beyin/oku', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-orkestra-token': 'test-token' },
      body: JSON.stringify({ soru: 'Ne karar vermiştik?', proje: 'C:\\Work\\orkestra-panel' }),
      signal,
    });
  });
});
