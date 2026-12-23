import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { windowsAracYolu } from '../src/server/config.ts';
import { ModelKaynagi } from '../src/server/modeller.ts';
import {
  ILK_GECIKME_MS,
  KOMUT_ZAMAN_ASIMI_MS,
  PERIYOT_MS,
  SELFTEST_ZAMAN_ASIMI_MS,
  SURUM_UYARI_SURESI_MS,
  SaglikServisi,
  kapiBeklenenBlok,
  kapiIsaretleriniOku,
  surumAyikla,
  type KapiHedef,
  type SaglikExec,
  type SaglikExecSecenek,
  type SaglikSecenek,
} from '../src/server/saglik.ts';
import { createGuard } from '../src/server/security.ts';

const geciciKlasorler: string[] = [];

function geciciKlasor(onEk: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), onEk));
  geciciKlasorler.push(dir);
  return dir;
}

const ORNEK_KAPI_BETIK = `#!/usr/bin/env node
const BAS = '<!-- notes-vault:start -->';
const SON = '<!-- notes-vault:end -->';
const kaynak = 'x';
const blok = \`\${BAS}\\n<!-- Bu bölüm NotesVault/BASLA.md'den otomatik gelir; orada düzenle. -->\\n\${kaynak}\\n\${SON}\`;
`;

const ORNEK_BASLA = '# BAŞLA\nSatır 1\nSatır 2\n';

interface TestOrtam {
  kok: string;
  dataDir: string;
  claudeHome: string;
  kasa: string;
  bashYolu: string;
  beyinPython: string;
  kapiHedefleri: KapiHedef[];
  beklenenBlok: string;
}

function testOrtamiKur(secenek: { kapiFarkli?: string[] } = {}): TestOrtam {
  const kok = geciciKlasor('orkestra-saglik-');
  const dataDir = path.join(kok, 'data');
  const claudeHome = path.join(kok, '.claude');
  const kasa = path.join(kok, 'kasa');
  const araclar = path.join(kasa, 'araclar');
  const hedeflerKoku = path.join(kok, 'ev');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(claudeHome, { recursive: true });
  mkdirSync(araclar, { recursive: true });
  mkdirSync(hedeflerKoku, { recursive: true });

  writeFileSync(path.join(kasa, 'BASLA.md'), ORNEK_BASLA, 'utf8');
  writeFileSync(path.join(araclar, 'kapi-esitle.mjs'), ORNEK_KAPI_BETIK, 'utf8');
  const isaretler = kapiIsaretleriniOku(ORNEK_KAPI_BETIK)!;
  const beklenenBlok = kapiBeklenenBlok(ORNEK_BASLA, isaretler);

  const kapiHedefleri: KapiHedef[] = [
    { ad: 'CLAUDE.md', yol: path.join(hedeflerKoku, 'CLAUDE.md') },
    { ad: 'AGENTS.md', yol: path.join(hedeflerKoku, 'AGENTS.md') },
    { ad: 'GEMINI.md', yol: path.join(hedeflerKoku, 'GEMINI.md') },
  ];

  const farklilar = new Set(secenek.kapiFarkli ?? []);
  for (const hedef of kapiHedefleri) {
    const icerik = farklilar.has(hedef.ad)
      ? `Özel üst satır\n<!-- notes-vault:start -->\nESKİ İÇERİK\n<!-- notes-vault:end -->\n`
      : `Özel üst satır\n${beklenenBlok}\n`;
    writeFileSync(hedef.yol, icerik, 'utf8');
  }

  return {
    kok,
    dataDir,
    claudeHome,
    kasa,
    bashYolu: 'C:/FakeGit/bin/bash.exe',
    beyinPython: 'C:/FakePython/python.exe',
    kapiHedefleri,
    beklenenBlok,
  };
}

function saglikliDoctorJson(ek: Record<string, unknown> = {}): string {
  return JSON.stringify({
    lifecycle: {
      claude: { status: 'observed_metadata' },
      codex: { status: 'observed_metadata' },
      antigravity: { status: 'observed_metadata' },
    },
    quarantined_hook_events: 0,
    pending_events: 0,
    ...ek,
  });
}

afterEach(() => {
  vi.useRealTimers();
  while (geciciKlasorler.length > 0) {
    const dir = geciciKlasorler.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

it('Windows paneli, Claude paketindeki npm araçlarını mevcut yolların sonuna bir kez ekler', () => {
  const ev = geciciKlasor('orkestra windows ');
  const npm = path.join(ev, 'AppData', 'Local', 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'npm');
  const yol = 'C:/Windows;C:/araclar';
  expect(windowsAracYolu(yol, ev)).toBe(yol);
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const codexPaket = path.join(ev, 'AppData', 'Roaming', 'npm', 'node_modules', '@openai', 'codex',
    'node_modules', '@openai', 'codex-win32-' + process.arch, 'vendor', triple, 'bin');
  mkdirSync(npm, { recursive: true });
  writeFileSync(path.join(npm, 'claude.cmd'), '');
  const yeni = windowsAracYolu(yol, ev);
  expect(yeni).toBe(`${yol};${npm}`);
  expect(windowsAracYolu(yeni, ev)).toBe(yeni);
  mkdirSync(codexPaket, { recursive: true });
  writeFileSync(path.join(codexPaket, 'codex.exe'), '');
  expect(windowsAracYolu(yeni, ev)).toBe(codexPaket + ';' + yeni);
  expect(windowsAracYolu(codexPaket + ';' + yeni, ev)).toBe(codexPaket + ';' + yeni);
});

describe('surumAyikla', () => {
  it('Codex, Claude Code, Antigravity ve ANSI çıkışlarından sürüm numarasını ayıklar', () => {
    expect(surumAyikla('codex-cli 0.177.1\n')).toBe('0.177.1');
    expect(surumAyikla('2.1.308 (Claude Code)\n')).toBe('2.1.308');
    expect(surumAyikla('1.5.30\n')).toBe('1.5.30');
    expect(surumAyikla('\u001b[32mcodex-cli v0.178.0-beta.1\u001b[0m')).toBe('0.178.0-beta.1');
    expect(surumAyikla('sürüm bilgisi yok')).toBeNull();
  });
});

describe('SaglikServisi kontrolleri', () => {
  it('ilk çalıştırmada sürümleri kaydedip uyarı üretmez; değişince uyarı üretir ve agyYolu yedeğini kullanır', async () => {
    const ortam = testOrtamiKur();
    let codexVer = 'codex-cli 0.163.0';
    let claudeVer = '2.1.300 (Claude Code)';
    let agyVer = '1.5.20';
    const agyYolu = 'C:/OzelAgy/agy.exe';

    const exec = vi.fn<SaglikExec>(async (komut, args, secenek) => {
      expect(secenek.windowsHide).toBe(true);
      if (komut === 'codex' && args[0] === '--version') return { stdout: `${codexVer}\n` };
      if (komut === 'claude' && args[0] === '--version') return { stdout: `${claudeVer}\n` };
      if (komut === 'agy' && args[0] === '--version') {
        throw Object.assign(new Error('spawn agy ENOENT'), { code: 'ENOENT' });
      }
      if (komut === agyYolu && args[0] === '--version') return { stdout: `${agyVer}\n` };
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      if (komut === ortam.bashYolu) return { stdout: 'PASS\n' };
      throw new Error(`beklenmeyen komut: ${komut} ${args.join(' ')}`);
    });

    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      agyYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      geminiOnbellekYenile: async () => 5,
      exec,
      simdi: () => Date.parse('2026-12-12T10:00:00.000Z'),
    });

    // İlk çalıştırma: sürüm uyarısı olmamalı, selftest çalışmamalı.
    const ilk = await servis.yenile();
    expect(ilk.surumler).toEqual({ codex: '0.163.0', claude: '2.1.300', agy: '1.5.20' });
    expect(ilk.kontroller.filter((k) => k.durum !== 'tamam')).toEqual([]);
    expect(exec.mock.calls.some(([k]) => k === ortam.bashYolu)).toBe(false);
    expect(existsSync(path.join(ortam.dataDir, 'saglik.json'))).toBe(true);

    // İkinci çalıştırma: üçü de güncellendi.
    codexVer = 'codex-cli 0.177.1';
    claudeVer = '2.1.308 (Claude Code)';
    agyVer = '1.5.30';
    const ikinci = await servis.yenile();
    expect(ikinci.surumler).toEqual({ codex: '0.177.1', claude: '2.1.308', agy: '1.5.30' });
    expect(ikinci.kontroller).toEqual(expect.arrayContaining([
      { ad: 'surum:codex', durum: 'uyari', metin: 'Codex 0.163.0 → 0.177.1 güncellendi.' },
      { ad: 'surum:claude', durum: 'uyari', metin: 'Claude 2.1.300 → 2.1.308 güncellendi.' },
      { ad: 'surum:agy', durum: 'uyari', metin: 'Antigravity 1.5.20 → 1.5.30 güncellendi.' },
    ]));
  });

  it('Codex değişince selftest --offline ile bir kez koşar; aynı sürümde tekrar koşmaz; çıkış 1 hata ve son 15 satır ayrıntı üretir', async () => {
    const ortam = testOrtamiKur();
    let codexVer = 'codex-cli 0.163.0';
    let selftestBasarili = false;
    const selftestCagrilari: { args: readonly string[]; secenek: SaglikExecSecenek }[] = [];

    const yirmiSatir = Array.from({ length: 20 }, (_, i) => `satir-${i + 1}`).join('\n');

    const exec = vi.fn<SaglikExec>(async (komut, args, secenek) => {
      if (komut === 'codex') return { stdout: `${codexVer}\n` };
      if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: '1.5.30\n' };
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      if (komut === ortam.bashYolu) {
        selftestCagrilari.push({ args, secenek });
        if (!selftestBasarili) {
          throw Object.assign(new Error('Command failed'), {
            code: 1,
            stdout: `\u001b[31m${selftestCagrilari.length > 1 ? '  FAIL  örnek test\n' : ''}${yirmiSatir}\u001b[0m\n`,
            stderr: '',
          });
        }
        return { stdout: 'ALL PASS\n' };
      }
      throw new Error(`beklenmeyen komut: ${komut}`);
    });

    const secenekler = (): SaglikSecenek => ({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      exec,
      simdi: () => Date.parse('2026-12-12T10:00:00.000Z'),
    });

    const servis1 = new SaglikServisi(secenekler());
    await servis1.yenile();
    expect(selftestCagrilari).toHaveLength(0);

    // Codex değişti -> selftest --offline ile bir kez koşmalı ve çıkış 1 -> hata + son 15 satır.
    codexVer = 'codex-cli 0.177.1';
    const hatali = await servis1.yenile();
    expect(selftestCagrilari).toHaveLength(1);
    expect(selftestCagrilari[0]?.args[0]).toMatch(/skills\/codex-fleet\/scripts\/selftest\.sh$/);
    expect(selftestCagrilari[0]?.args[1]).toBe('--offline');
    expect(selftestCagrilari[0]?.secenek.timeout).toBe(SELFTEST_ZAMAN_ASIMI_MS);
    expect(selftestCagrilari[0]?.secenek.windowsHide).toBe(true);
    expect(selftestCagrilari[0]?.secenek.dusukOncelik).toBe(true);

    const hataKontrol = hatali.kontroller.find((k) => k.ad === 'codex-selftest');
    expect(hataKontrol?.durum).toBe('hata');
    expect(hataKontrol?.metin).toBe('Codex 0.177.1 şerit korumaları doğrulanamadı.');
    expect(hataKontrol?.ayrinti?.split('\n')).toHaveLength(15);
    expect(hataKontrol?.ayrinti).toContain('satir-6');
    expect(hataKontrol?.ayrinti).not.toContain('satir-5\n');

    // Aynı sürümde (hatta yeniden açılan serviste bile) ikinci kez selftest koşmaz, hata kaydı korunur.
    const servis2 = new SaglikServisi(secenekler());
    const tekrar = await servis2.yenile();
    expect(selftestCagrilari).toHaveLength(1);
    expect(tekrar.kontroller.find((k) => k.ad === 'codex-selftest')?.durum).toBe('hata');

    // Bir sonraki periyotta başarısız testi tekrar dene ve çıktının başındaki hatayı koru.
    const servis3 = new SaglikServisi({ ...secenekler(), simdi: () => Date.parse('2026-12-12T16:00:00Z') });
    const periyodik = await servis3.yenile();
    expect(selftestCagrilari).toHaveLength(2);
    expect(periyodik.kontroller.find((k) => k.ad === 'codex-selftest')).toMatchObject({
      durum: 'hata', ayrinti: 'FAIL  örnek test',
    });

    // Elle yenilemede tekrar koşar; 0 dönünce tamam olur.
    selftestBasarili = true;
    const elle = await servis3.yenile({ elle: true });
    expect(selftestCagrilari).toHaveLength(3);
    expect(elle.kontroller.find((k) => k.ad === 'codex-selftest')).toEqual({
      ad: 'codex-selftest',
      durum: 'tamam',
      metin: 'Codex şerit korumaları yeni sürümde geçti (çevrimdışı).',
    });
  });

  it('Antigravity değişince ModelKaynagi Gemini önbelleğini geçersiz kılar ve yeni model sayısını yazar', async () => {
    const ortam = testOrtamiKur();
    let agyVer = '1.5.20';
    let agyListeleCagri = 0;
    const modelKaynagi = new ModelKaynagi(ortam.dataDir, {
      codexDosyasi: path.join(ortam.kok, 'yok.json'),
      agyListele: async () => {
        agyListeleCagri++;
        return agyListeleCagri === 1
          ? 'gemini-4-pro-high\tGemini 4 Pro\n'
          : 'gemini-4-pro-high\tGemini 4 Pro\ngemini-4-carbon-high\tGemini 4 Carbon\ngemini-4-hydrogen-medium\tGemini 4 Hydrogen\n';
      },
    });
    // Önbelleği doldur (hem disk hem bellek).
    const ilkKatalog = await modelKaynagi.oku();
    expect(ilkKatalog.gruplar.find((g) => g.ajan === 'gemini')?.modeller).toHaveLength(1);
    expect(agyListeleCagri).toBe(1);

    const exec = vi.fn<SaglikExec>(async (komut) => {
      if (komut === 'codex') return { stdout: 'codex-cli 0.177.1\n' };
      if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: `${agyVer}\n` };
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      throw new Error(`beklenmeyen komut: ${komut}`);
    });

    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      modelKaynagi,
      exec,
    });

    await servis.yenile();
    expect(agyListeleCagri).toBe(1);

    agyVer = '1.5.30';
    const sonuc = await servis.yenile();
    expect(agyListeleCagri).toBe(2);
    expect(sonuc.kontroller.find((k) => k.ad === 'agy-modeller')).toEqual({
      ad: 'agy-modeller',
      durum: 'tamam',
      metin: 'Antigravity model önbelleği yenilendi (3 Gemini modeli).',
    });
  });

  it('doctor JSON çıktısında never_seen / karantina / bekleyen > 100 için uyarı, hepsi iyi ise tek tamam üretir', async () => {
    const ortam = testOrtamiKur();
    let doctorCikti = saglikliDoctorJson({
      lifecycle: {
        claude: { status: 'observed_metadata' },
        codex: { status: 'observed_metadata' },
        antigravity: { status: 'never_seen' },
      },
      quarantined_hook_events: 2,
      pending_events: 105,
    });

    const exec = vi.fn<SaglikExec>(async (komut, args, secenek) => {
      if (komut === 'codex') return { stdout: 'codex-cli 0.177.1\n' };
      if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: '1.5.30\n' };
      if (komut === ortam.beyinPython) {
        expect(args).toEqual([path.join(ortam.kasa, 'beyin.py'), '--vault', ortam.kasa, 'doctor']);
        expect(secenek.timeout).toBe(KOMUT_ZAMAN_ASIMI_MS);
        return { stdout: doctorCikti };
      }
      throw new Error(`beklenmeyen komut: ${komut}`);
    });

    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      exec,
    });

    const uyarili = await servis.yenile();
    const beyinUyarilari = uyarili.kontroller.filter((k) => k.ad.startsWith('beyin'));
    expect(beyinUyarilari).toEqual(expect.arrayContaining([
      expect.objectContaining({
        ad: 'beyin:antigravity',
        durum: 'uyari',
        metin: 'Antigravity Notes vault kancası çalışmıyor',
      }),
      expect.objectContaining({ ad: 'beyin:karantina', durum: 'uyari' }),
      expect.objectContaining({ ad: 'beyin:bekleyen', durum: 'uyari' }),
    ]));

    doctorCikti = saglikliDoctorJson({ pending_events: 100 });
    const temiz = await servis.yenile();
    expect(temiz.kontroller.filter((k) => k.ad.startsWith('beyin'))).toEqual([
      { ad: 'beyin', durum: 'tamam', metin: 'Notes vault: üç ajan bağlı.' },
    ]);
  });

  it('kapı kontrolü: üç dosya eşitse (CRLF dahil) betik çağrılmaz; biri farklıysa çağrılır ve düzelince uyarı, düzelmezse hata verir', async () => {
    // 1. Üç dosya eşit (biri CRLF) -> betik çağrılmaz.
    const esitOrtam = testOrtamiKur();
    const crlfMetin = readFileSync(esitOrtam.kapiHedefleri[0]!.yol, 'utf8').replace(/\n/g, '\r\n');
    writeFileSync(esitOrtam.kapiHedefleri[0]!.yol, crlfMetin, 'utf8');

    const kapiCagrilari: string[][] = [];
    const nodeYolu = 'C:/FakeNode/node.exe';
    const execKur = (ortam: TestOrtam, duzelt: boolean): SaglikExec =>
      vi.fn<SaglikExec>(async (komut, args) => {
        if (komut === 'codex') return { stdout: 'codex-cli 0.177.1\n' };
        if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
        if (komut === 'agy') return { stdout: '1.5.30\n' };
        if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
        if (komut === nodeYolu) {
          kapiCagrilari.push([...args]);
          if (duzelt) {
            for (const h of ortam.kapiHedefleri) {
              writeFileSync(h.yol, `Özel üst satır\n${ortam.beklenenBlok}\n`, 'utf8');
            }
          }
          return { stdout: 'güncellendi\n' };
        }
        throw new Error(`beklenmeyen komut: ${komut}`);
      });

    const servisEsit = new SaglikServisi({
      dataDir: esitOrtam.dataDir,
      claudeHome: esitOrtam.claudeHome,
      bashYolu: esitOrtam.bashYolu,
      beyinKasa: esitOrtam.kasa,
      beyinPython: esitOrtam.beyinPython,
      nodeYolu,
      kapiHedefleri: esitOrtam.kapiHedefleri,
      exec: execKur(esitOrtam, true),
    });
    const rEsit = await servisEsit.yenile();
    expect(kapiCagrilari).toHaveLength(0);
    expect(rEsit.kontroller.find((k) => k.ad === 'kapi')?.durum).toBe('tamam');

    // 2. AGENTS.md farklı -> betik çağrılır, düzelir -> uyari.
    const kayikOrtam = testOrtamiKur({ kapiFarkli: ['AGENTS.md'] });
    const servisDuzelen = new SaglikServisi({
      dataDir: kayikOrtam.dataDir,
      claudeHome: kayikOrtam.claudeHome,
      bashYolu: kayikOrtam.bashYolu,
      beyinKasa: kayikOrtam.kasa,
      beyinPython: kayikOrtam.beyinPython,
      nodeYolu,
      kapiHedefleri: kayikOrtam.kapiHedefleri,
      exec: execKur(kayikOrtam, true),
    });
    const rDuzelen = await servisDuzelen.yenile();
    expect(kapiCagrilari).toHaveLength(1);
    expect(kapiCagrilari[0]).toEqual([path.join(kayikOrtam.kasa, 'araclar', 'kapi-esitle.mjs')]);
    expect(rDuzelen.kontroller.find((k) => k.ad === 'kapi')).toEqual({
      ad: 'kapi',
      durum: 'uyari',
      metin: 'Kapı talimatı AGENTS.md içinde kaymıştı, eşitlendi.',
    });

    // 3. Betik çağrılsa da düzelmezse -> hata.
    const bozukOrtam = testOrtamiKur({ kapiFarkli: ['GEMINI.md'] });
    const servisBozuk = new SaglikServisi({
      dataDir: bozukOrtam.dataDir,
      claudeHome: bozukOrtam.claudeHome,
      bashYolu: bozukOrtam.bashYolu,
      beyinKasa: bozukOrtam.kasa,
      beyinPython: bozukOrtam.beyinPython,
      nodeYolu,
      kapiHedefleri: bozukOrtam.kapiHedefleri,
      exec: execKur(bozukOrtam, false),
    });
    const rBozuk = await servisBozuk.yenile();
    expect(rBozuk.kontroller.find((k) => k.ad === 'kapi')?.durum).toBe('hata');
  });

  it('eşzamanlı iki yenile tek kontrol çalıştırır ve komut hataları istisna fırlatmaz', async () => {
    const ortam = testOrtamiKur();
    let doctorCoz!: () => void;
    const doctorBekle = new Promise<void>((resolve) => { doctorCoz = resolve; });
    let codexSayisi = 0;

    const exec = vi.fn<SaglikExec>(async (komut) => {
      if (komut === 'codex') {
        codexSayisi++;
        throw new Error('codex patladı');
      }
      if (komut === 'claude') throw new Error('claude patladı');
      if (komut === 'agy') throw new Error('agy patladı');
      if (komut === ortam.beyinPython) {
        await doctorBekle;
        throw new Error('doctor patladı');
      }
      throw new Error('beklenmeyen');
    });

    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      exec,
    });

    const p1 = servis.yenile();
    const p2 = servis.yenile();
    expect(p1).toBe(p2);
    doctorCoz();
    const [s1, s2] = await Promise.all([p1, p2]);
    expect(codexSayisi).toBe(1);
    expect(s1).toEqual(s2);
    expect(s1.surumler).toEqual({ codex: null, claude: null, agy: null });
    expect(s1.kontroller.find((k) => k.ad === 'beyin')?.durum).toBe('uyari');
  });

  it('açılışta eski sürüm okuma uyarısını ağır test bitmeden kaldırır ve devam eden hatayı korur', async () => {
    vi.useFakeTimers();
    const ortam = testOrtamiKur();
    writeFileSync(path.join(ortam.dataDir, 'saglik.json'), JSON.stringify({
      zaman: '2026-12-10T09:00:00Z', bilinenSurumler: { codex: '0.150.0' },
      kontroller: ['codex', 'claude'].map((ad) => ({ ad: 'surum-oku:' + ad, durum: 'uyari', metin: ad })),
    }));
    let bitir!: () => void;
    const bekle = new Promise<void>((resolve) => { bitir = resolve; });
    const servis = new SaglikServisi({ ...ortam, beyinKasa: ortam.kasa, exec: async (komut) => {
      if (komut === ortam.bashYolu) await bekle;
      if (komut === 'claude') throw new Error('ENOENT');
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      return { stdout: '0.177.1' };
    } });
    servis.baslat();
    await vi.advanceTimersByTimeAsync(0);
    expect(servis.durumKaydi()?.kontroller.map((k) => k.ad)).toEqual(['surum-oku:claude']);
    bitir();
    await servis.yenile();
    servis.kapat();
  });

  it('baslat() 15 sn sonra ilk kontrolü, sonra 6 saatte bir periyodik kontrolü çalıştırır', async () => {
    vi.useFakeTimers();
    const ortam = testOrtamiKur();
    let calismaSayisi = 0;
    let bittiCoz: (() => void) | undefined;
    const bitisBekle = () => new Promise<void>((resolve) => { bittiCoz = resolve; });
    const exec = vi.fn<SaglikExec>(async (komut) => {
      if (komut === 'codex') {
        calismaSayisi++;
        return { stdout: 'codex-cli 0.177.1\n' };
      }
      if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: '1.5.30\n' };
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      throw new Error(`beklenmeyen: ${komut}`);
    });

    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      exec,
      onChange: () => bittiCoz?.(),
    });

    servis.baslat();
    expect(calismaSayisi).toBe(0);

    await vi.advanceTimersByTimeAsync(ILK_GECIKME_MS - 1);
    expect(calismaSayisi).toBe(0);

    const ilkBitis = bitisBekle();
    await vi.advanceTimersByTimeAsync(1);
    await ilkBitis;
    expect(calismaSayisi).toBe(1);

    const ikinciBitis = bitisBekle();
    await vi.advanceTimersByTimeAsync(PERIYOT_MS);
    await ikinciBitis;
    expect(calismaSayisi).toBe(2);

    servis.kapat();
    await vi.advanceTimersByTimeAsync(PERIYOT_MS * 2);
    expect(calismaSayisi).toBe(2);
  });
});

describe('DurumMerkezi sağlık uyarıları ve API uçları', () => {
  it('tamam satırları uyarı üretmez; sürüm uyarısı 24 saat sonra düşer, hata satırları tamam verene kadar kalır', () => {
    const t0 = Date.parse('2026-12-12T08:00:00.000Z');
    const t0Iso = new Date(t0).toISOString();
    let saglikSonuc = {
      zaman: t0Iso,
      kontroller: [
        { ad: 'beyin', durum: 'tamam' as const, metin: 'İkinci Beyin: üç ajan bağlı.' },
        { ad: 'surum:codex', durum: 'uyari' as const, metin: 'Codex 0.163.0 → 0.177.1 güncellendi.', tespitZamani: t0Iso },
        { ad: 'codex-selftest', durum: 'hata' as const, metin: 'Codex 0.177.1 şerit korumaları kırık — GPT şeritleri güvensiz.' },
      ],
    };

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
      saglik: () => saglikSonuc,
    });

    const d1 = merkez.anlik(t0 + 60_000);
    expect(d1.uyarilar).toEqual([
      {
        id: 'saglik:codex-selftest',
        tur: 'saglik',
        metin: 'Codex 0.177.1 şerit korumaları kırık — GPT şeritleri güvensiz.',
        t: t0Iso,
      },
      {
        id: 'saglik:surum:codex',
        tur: 'saglik',
        metin: 'Codex 0.163.0 → 0.177.1 güncellendi.',
        t: t0Iso,
      },
    ]);

    // 24 saat sonra sürüm uyarısı düşer, hata satırı kalır.
    const d2 = merkez.anlik(t0 + SURUM_UYARI_SURESI_MS);
    expect(d2.uyarilar).toEqual([
      {
        id: 'saglik:codex-selftest',
        tur: 'saglik',
        metin: 'Codex 0.177.1 şerit korumaları kırık — GPT şeritleri güvensiz.',
        t: t0Iso,
      },
    ]);

    // Kontrol yeniden tamam verince hata satırı da kalkar.
    saglikSonuc = {
      zaman: new Date(t0 + SURUM_UYARI_SURESI_MS + 1000).toISOString(),
      kontroller: [
        { ad: 'codex-selftest', durum: 'tamam', metin: 'Codex şerit korumaları yeni sürümde geçti (çevrimdışı).' },
      ],
    };
    expect(merkez.anlik(t0 + SURUM_UYARI_SURESI_MS + 2000).uyarilar).toEqual([]);
    merkez.kapat();
  });

  it('POST /api/saglik/yenile token olmadan 403 döner; geçerli token ile yeniler ve GET /api/saglik son sonucu döner', async () => {
    const ortam = testOrtamiKur();
    const exec = vi.fn<SaglikExec>(async (komut) => {
      if (komut === 'codex') return { stdout: 'codex-cli 0.177.1\n' };
      if (komut === 'claude') return { stdout: '2.1.308 (Claude Code)\n' };
      if (komut === 'agy') return { stdout: '1.5.30\n' };
      if (komut === ortam.beyinPython) return { stdout: saglikliDoctorJson() };
      if (komut === ortam.bashYolu) return { stdout: 'PASS\n' };
      throw new Error(`beklenmeyen: ${komut}`);
    });
    const servis = new SaglikServisi({
      dataDir: ortam.dataDir,
      claudeHome: ortam.claudeHome,
      bashYolu: ortam.bashYolu,
      beyinKasa: ortam.kasa,
      beyinPython: ortam.beyinPython,
      kapiHedefleri: ortam.kapiHedefleri,
      exec,
    });

    const app = Fastify();
    const guard = createGuard(4545);
    const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => { throw new Error('kullanılmaz'); },
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'test' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      saglikOku: () => servis.sonuc(),
      saglikYenile: () => servis.yenile({ elle: true }),
    });

    try {
      const tokensiz = await app.inject({
        method: 'POST',
        url: '/api/saglik/yenile',
        headers: { host: headers.host },
      });
      expect(tokensiz.statusCode).toBe(403);

      const yabanciOrigin = await app.inject({
        method: 'POST',
        url: '/api/saglik/yenile',
        headers: { ...headers, origin: 'https://kotu.example' },
      });
      expect(yabanciOrigin.statusCode).toBe(403);

      const yenile = await app.inject({
        method: 'POST',
        url: '/api/saglik/yenile',
        headers,
      });
      expect(yenile.statusCode).toBe(200);
      const govde = yenile.json();
      expect(govde.surumler).toEqual({ codex: '0.177.1', claude: '2.1.308', agy: '1.5.30' });
      expect(govde.zaman).toBeTruthy();

      const oku = await app.inject({
        method: 'GET',
        url: '/api/saglik',
        headers,
      });
      expect(oku.statusCode).toBe(200);
      expect(oku.json()).toEqual(govde);
    } finally {
      servis.kapat();
      await app.close();
    }
  });
});
