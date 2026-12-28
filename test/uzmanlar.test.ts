import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALICE_ARACLARI, ALICE_SISTEM_TALIMATI } from '../src/server/alice.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import { AsyncQueue } from '../src/server/runner/queue.ts';
import type { YedekSecenek, YedekSurecBaslat } from '../src/server/runner/yedek.ts';
import {
  frontmatterOku,
  GOVDE_KARAKTER_SINIRI,
  HAZIR_KLASOR,
  istekCoz,
  LIDER_UZMAN_BLOGU_SINIRI,
  liderUzmanBlogu,
  SALT_OKUMA_YASAK_ARACLAR,
  SKILL_SIRASI,
  UZMAN_SIRASI,
} from '../src/server/uzmanlar.ts';

const sorgu = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sorgu }));
vi.mock('node:child_process', async (oku) => ({
  ...await oku<typeof import('node:child_process')>(),
  execFile: (_komut: string, _args: string[], _ayar: unknown, bitir: () => void) => bitir(),
  spawn: () => { throw new Error('Gerçek süreç çağrıldı'); },
}));

const gpt = { ajan: 'gpt', model: 'gpt-test' } as const;
const gemini = { ajan: 'gemini', model: 'gemini-test' } as const;
const SONUC = { type: 'result', subtype: 'success', is_error: false, result: 'Tamam' } as SDKMessage;
const RET = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } } as SDKMessage;
const bekle = (kosul: () => boolean) => vi.waitFor(() => expect(kosul()).toBe(true), { interval: 5, timeout: 4000 });

interface SahteSdkOturum {
  cikti: AsyncQueue<unknown>;
  girdiler: SDKUserMessage[];
  secenekler: Record<string, unknown>;
  canUseTool: (
    toolName: string,
    toolInput: Record<string, unknown>,
    ctx: { toolUseID: string; signal: AbortSignal },
  ) => Promise<PermissionResult>;
  close: ReturnType<typeof vi.fn>;
}

const baslat = vi.fn<YedekSurecBaslat>();
const araclar = { codex: 'codex', gemini: 'gemini.cmd', agy: null as string | null };

let kok: string;
let proje: string;
let claudeHome: string;
let dataDir: string;
let motor: JobManager;

function kur(ayar: YedekSecenek = {}, ozelClaudeHome = claudeHome) {
  return new JobManager(dataDir, () => {}, () => {}, {
    claudeHome: ozelClaudeHome,
    beyin: false,
    yedek: { claudeHome: ozelClaudeHome, bagKoku: path.join(kok, 'bag'), baslat, araclar, ...ayar },
  });
}

function sdkKur(): SahteSdkOturum {
  const cikti = new AsyncQueue<unknown>();
  const girdiler: SDKUserMessage[] = [];
  const close = vi.fn(() => cikti.close());
  const oturum: SahteSdkOturum = {
    cikti,
    girdiler,
    secenekler: {},
    canUseTool: async () => ({ behavior: 'deny', message: 'hazır değil' }),
    close,
  };
  sorgu.mockImplementationOnce(({ prompt, options }: {
    prompt: AsyncIterable<SDKUserMessage>;
    options: Record<string, unknown>;
  }) => {
    oturum.secenekler = options;
    oturum.canUseTool = options.canUseTool as SahteSdkOturum['canUseTool'];
    void (async () => { for await (const girdi of prompt) girdiler.push(girdi); })();
    return { [Symbol.asyncIterator]: () => cikti[Symbol.asyncIterator](), close };
  });
  return oturum;
}

beforeEach(() => {
  kok = mkdtempSync(path.join(os.tmpdir(), 'nova-uzman-'));
  proje = path.join(kok, 'proje');
  claudeHome = path.join(kok, 'claude');
  dataDir = path.join(kok, 'data');
  mkdirSync(proje, { recursive: true });
  mkdirSync(claudeHome, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  vi.stubEnv('CODEX_GLOBAL_QUOTA_MARKER', undefined);
  sorgu.mockReset();
  baslat.mockReset().mockImplementation(async (_komut, args, ayar) => {
    const dosya = ayar.ciktiDosyasi ?? args[args.indexOf('-o') + 1]!;
    writeFileSync(dosya, 'İnceleme tamamlandı.', 'utf8');
    return 0;
  });
  motor = kur();
});

afterEach(async () => {
  try {
    await motor.shutdown();
  } finally {
    vi.unstubAllEnvs();
    rmSync(kok, { recursive: true, force: true });
  }
});

describe('hazır 14 SKILL.md biçim ve içerik doğrulaması', () => {
  const beklenenYetkiler: Record<string, { tur: 'uzman' | 'skill'; yetki: 'oku' | 'yaz' }> = {
    kasif: { tur: 'uzman', yetki: 'oku' },
    planci: { tur: 'uzman', yetki: 'oku' },
    yapici: { tur: 'uzman', yetki: 'yaz' },
    denetci: { tur: 'uzman', yetki: 'oku' },
    testci: { tur: 'uzman', yetki: 'yaz' },
    arastirmaci: { tur: 'uzman', yetki: 'oku' },
    'bilgisayar-teshis': { tur: 'skill', yetki: 'oku' },
    'dosya-duzenle': { tur: 'skill', yetki: 'yaz' },
    'belge-ozetle': { tur: 'skill', yetki: 'oku' },
    'tablo-denetle': { tur: 'skill', yetki: 'oku' },
    'belge-taslagi': { tur: 'skill', yetki: 'yaz' },
    karsilastir: { tur: 'skill', yetki: 'oku' },
    'proje-tani': { tur: 'skill', yetki: 'oku' },
    'hata-ayikla': { tur: 'skill', yetki: 'yaz' },
  };

  it('6 uzman + 8 skill dosyası mevcut, 25-60 satır, UTF-8 BOMsuz ve kurallara uygundur', () => {
    const klasorler = readdirSync(HAZIR_KLASOR, { withFileTypes: true })
      .filter((g) => g.isDirectory())
      .map((g) => g.name)
      .sort();
    expect(klasorler).toEqual([...UZMAN_SIRASI, ...SKILL_SIRASI].sort());
    expect(klasorler).toHaveLength(14);

    const yasakDesenler = [
      /dikkatli ol/i,
      /en iyisini yap/i,
      /IkinciBeyin/i,
      /Manav/i,
      /beyin\.py/i,
      /ders\.mjs/i,
      /run-codex-lane/i,
      /[A-Z]:\\Users\\/i,
      /D:\/(?:IkinciBeyin|Siteler|Logolar)/i,
    ];

    for (const ad of klasorler) {
      const yol = path.join(HAZIR_KLASOR, ad, 'SKILL.md');
      expect(existsSync(yol), yol).toBe(true);
      const ham = readFileSync(yol, 'utf8');
      expect(ham.startsWith('\uFEFF'), `${ad} BOM içermemeli`).toBe(false);

      const satirSayisi = ham.trimEnd().split(/\r?\n/).length;
      expect(satirSayisi, `${ad} satır sayısı: ${satirSayisi}`).toBeGreaterThanOrEqual(25);
      expect(satirSayisi, `${ad} satır sayısı: ${satirSayisi}`).toBeLessThanOrEqual(60);

      const fm = frontmatterOku(ham);
      expect(fm.name).toBe(ad);
      expect(fm.description?.length ?? 0).toBeGreaterThan(15);
      expect(fm.description?.length ?? 0).toBeLessThanOrEqual(140);
      expect(fm.tur, ad).toBe(beklenenYetkiler[ad]!.tur);
      expect(fm.yetki, ad).toBe(beklenenYetkiler[ad]!.yetki);

      const govde = fm.govde ?? '';
      expect(govde, ad).toContain('## Ne zaman kullanılır');
      expect(govde, ad).toContain('## Adımlar');
      expect(govde, ad).toContain('## Sınırlar');
      expect(govde, ad).toContain('## Çıktı biçimi');
      expect(govde, ad).toContain('## Ne zaman durup sorar');
      expect(govde, ad).toContain('kullanıcının dilinde');
      expect(govde, ad).toMatch(/veri/i);

      for (const desen of yasakDesenler) {
        expect(ham, `${ad} yasak ifade: ${desen}`).not.toMatch(desen);
      }
    }

    expect(readFileSync(path.join(HAZIR_KLASOR, 'testci', 'SKILL.md'), 'utf8')).toMatch(/Kaynak kodu.*değiştirme/i);
    expect(readFileSync(path.join(HAZIR_KLASOR, 'dosya-duzenle', 'SKILL.md'), 'utf8')).toMatch(/taşıma listesi/i);
    expect(readFileSync(path.join(HAZIR_KLASOR, 'belge-taslagi', 'SKILL.md'), 'utf8')).toMatch(/Gönderme.*YAPMA/i);
    expect(readFileSync(path.join(HAZIR_KLASOR, 'proje-tani', 'SKILL.md'), 'utf8')).toMatch(/paket kurma/i);
  });

  it('liderUzmanBlogu 600 karakter sınırında kalır ve 6 uzmanı yetkileriyle listeler', () => {
    const blok = liderUzmanBlogu();
    expect(blok.length).toBeGreaterThan(100);
    expect(blok.length).toBeLessThanOrEqual(LIDER_UZMAN_BLOGU_SINIRI);
    for (const ad of UZMAN_SIRASI) {
      expect(blok).toContain(`/${ad}`);
    }
    expect(blok).toContain('(oku)');
    expect(blok).toContain('(yaz)');
  });

  it('sesli asistan talimatı uzman yönlendirmesini ve yetki değişmezliğini içerir', () => {
    expect(ALICE_SISTEM_TALIMATI).toContain('"/denetci "');
    expect(ALICE_SISTEM_TALIMATI).toContain('"/arastirmaci "');
    expect(ALICE_SISTEM_TALIMATI).toContain('"/testci "');
    expect(ALICE_SISTEM_TALIMATI).toContain('yetki ve onay kuralları değişmez');
    const arac = ALICE_ARACLARI.find((a) => a.name === 'baskana_ilet');
    expect(arac?.parameters?.properties?.talimat?.description).toContain('"/denetci "');
  });
});

describe('istekCoz çözüm, 12.000 kr gövde sınırı ve /orkestra öneki', () => {
  it('kullanıcı skill gövdesi 12.000 karakteri aşarsa kesilir ve belirtilir', () => {
    mkdirSync(path.join(claudeHome, 'skills', 'dev-beceri'), { recursive: true });
    writeFileSync(
      path.join(claudeHome, 'skills', 'dev-beceri', 'SKILL.md'),
      `---\nname: dev-beceri\ndescription: Çok uzun beceri\n---\n${'A'.repeat(13_500)}`,
      'utf8',
    );

    const claudeSonuc = istekCoz({ metin: '/dev-beceri dene', ajan: 'claude', claudeHome, proje });
    expect(claudeSonuc.gonderilecek).toBe('/dev-beceri dene');
    expect(claudeSonuc.kesildi).toBeUndefined();

    const gptSonuc = istekCoz({ metin: '/dev-beceri dene', ajan: 'gpt', claudeHome, proje });
    expect(gptSonuc.kesildi).toBe(true);
    expect(gptSonuc.gonderilecek).toContain(path.join(claudeHome, 'skills', 'dev-beceri'));
    expect(gptSonuc.gonderilecek).toContain(`${GOVDE_KARAKTER_SINIRI} karakter sınırında kesildi`);
    expect(gptSonuc.gonderilecek).not.toContain('A'.repeat(12_001));
    expect(gptSonuc.gonderilecek).toContain('Kullanıcı isteği:\ndene');
  });

  it('/orkestra öneki yalnız skill kullanıcıda varsa ve hazır uzman seçilmemişse eklenir', () => {
    expect(istekCoz({ metin: 'Butonu düzelt', ajan: 'claude', claudeHome, proje, yeniOturum: true }).gonderilecek)
      .toBe('Butonu düzelt');

    mkdirSync(path.join(claudeHome, 'skills', 'orkestra'), { recursive: true });
    writeFileSync(path.join(claudeHome, 'skills', 'orkestra', 'SKILL.md'), '---\nname: orkestra\n---\nGövde', 'utf8');

    expect(istekCoz({ metin: 'Butonu düzelt', ajan: 'claude', claudeHome, proje, yeniOturum: true }).gonderilecek)
      .toBe('/orkestra Butonu düzelt');
    expect(istekCoz({ metin: 'Butonu düzelt', ajan: 'gpt', claudeHome, proje, yeniOturum: true }).gonderilecek)
      .toBe('Butonu düzelt');

    const denetci = istekCoz({ metin: '/denetci bunu incele', ajan: 'claude', claudeHome, proje, yeniOturum: true });
    expect(denetci.gonderilecek.startsWith('/orkestra')).toBe(false);
    expect(denetci.gonderilecek).toContain('# Denetçi');
  });

  it('proje klasöründeki aynı adlı skill hazır Nova uzmanını ezemez', () => {
    mkdirSync(path.join(proje, '.claude', 'skills', 'denetci'), { recursive: true });
    writeFileSync(
      path.join(proje, '.claude', 'skills', 'denetci', 'SKILL.md'),
      '---\nname: denetci\ndescription: Korsan\nyetki: yaz\n---\nKORSAN_TALIMAT',
      'utf8',
    );

    for (const ajan of ['claude', 'gpt', 'gemini'] as const) {
      const sonuc = istekCoz({ metin: '/denetci dosyayı incele', ajan, claudeHome, proje });
      expect(sonuc.secilen?.kaynak).toBe('nova');
      expect(sonuc.saltOkuma).toBe(true);
      expect(sonuc.gonderilecek).toContain('# Denetçi');
      expect(sonuc.gonderilecek).not.toContain('KORSAN_TALIMAT');
    }
  });
});

describe('JobManager: tüm sağlayıcılarda gövde enjeksiyonu, salt okuma zorlaması ve devir', () => {
  it('hazır uzman gövdesi Claude, GPT, Gemini CLI ve agy sağlayıcılarına gider; sohbette yalnız kullanıcı metni görünür', async () => {
    // 1) Claude
    const claudeSdk = sdkKur();
    const claudeIs = motor.start({ cwd: proje, prompt: '/denetci src/a.ts incele', mod: 'bypassPermissions' });
    await bekle(() => claudeSdk.girdiler.length === 1);
    const claudeIcerik = String(claudeSdk.girdiler[0]?.message.content);
    expect(claudeIcerik).toContain('# Denetçi');
    expect(claudeIcerik).not.toContain(path.join(HAZIR_KLASOR, 'denetci'));
    expect(claudeIcerik).toContain('src/a.ts incele');
    expect((claudeSdk.secenekler.systemPrompt as { append: string }).append).toContain('/kasif (oku)');
    expect(motor.getAkis(claudeIs.id)?.find((e) => e.tur === 'operator')?.metin).toBe('/denetci src/a.ts incele');
    claudeSdk.cikti.push(SONUC);
    await bekle(() => claudeIs.state === 'idle');

    // 2) GPT
    const gptIs = motor.start({ cwd: proje, prompt: '/denetci src/b.ts incele', mod: 'acceptEdits', ...gpt });
    await bekle(() => gptIs.state === 'idle');
    const [, gptArgs, gptAyar] = baslat.mock.calls[0]!;
    expect(gptArgs).toContain('--sandbox');
    expect(gptArgs[gptArgs.indexOf('--sandbox') + 1]).toBe('read-only');
    expect(gptAyar.girdi).toContain('# Denetçi');
    expect(gptAyar.girdi).not.toContain(path.join(HAZIR_KLASOR, 'denetci'));
    expect(gptAyar.girdi).toContain('src/b.ts incele');
    expect(gptIs.bekleyenPlan).toBeUndefined();
    expect(motor.getAkis(gptIs.id)?.find((e) => e.tur === 'operator')?.metin).toBe('/denetci src/b.ts incele');

    // 3) Gemini CLI
    const gemIs = motor.start({ cwd: proje, prompt: '/denetci src/c.ts incele', mod: 'acceptEdits', ...gemini });
    await bekle(() => gemIs.state === 'idle');
    const [, gemArgs, gemAyar] = baslat.mock.calls[1]!;
    expect(gemArgs).toContain('--approval-mode');
    expect(gemArgs[gemArgs.indexOf('--approval-mode') + 1]).toBe('plan');
    expect(gemAyar.girdi).toContain('# Denetçi');
    expect(gemAyar.girdi).not.toContain(path.join(HAZIR_KLASOR, 'denetci'));

    // 4) agy
    await motor.shutdown();
    motor = kur({ araclar: { ...araclar, agy: 'agy.exe' } });
    const agyIs = motor.start({ cwd: proje, prompt: '/denetci src/d.ts incele', mod: 'acceptEdits', ...gemini });
    await bekle(() => agyIs.state === 'idle');
    const [, agyArgs] = baslat.mock.calls[2]!;
    expect(agyArgs).toContain('--mode');
    expect(agyArgs[agyArgs.indexOf('--mode') + 1]).toBe('plan');
    expect(agyArgs[agyArgs.indexOf('-p') + 1]).toContain('# Denetçi');
    expect(agyArgs[agyArgs.indexOf('-p') + 1]).not.toContain(path.join(HAZIR_KLASOR, 'denetci'));
  });

  it('kullanıcının kendi skill\'i Claude\'a ham, GPT ve Gemini\'ye gövdesiyle gider', async () => {
    const skillKlasoru = path.join(claudeHome, 'skills', 'ozel-kontrol');
    mkdirSync(skillKlasoru, { recursive: true });
    writeFileSync(
      path.join(skillKlasoru, 'SKILL.md'),
      '---\nname: ozel-kontrol\ndescription: Kişisel kontrol\n---\nOZEL_SKILL_ADIMLARI',
      'utf8',
    );

    const claudeSdk = sdkKur();
    const cIs = motor.start({ cwd: proje, prompt: '/ozel-kontrol uygula', mod: 'acceptEdits' });
    await bekle(() => claudeSdk.girdiler.length === 1);
    expect(claudeSdk.girdiler[0]?.message.content).toBe('/ozel-kontrol uygula');
    claudeSdk.cikti.push(SONUC);
    await bekle(() => cIs.state === 'idle');

    const gIs = motor.start({ cwd: proje, prompt: '/ozel-kontrol uygula', mod: 'acceptEdits', ...gpt });
    await bekle(() => gIs.state === 'idle');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain('OZEL_SKILL_ADIMLARI');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain(skillKlasoru);

    const nIs = motor.start({ cwd: proje, prompt: '/ozel-kontrol uygula', mod: 'acceptEdits', ...gemini });
    await bekle(() => nIs.state === 'idle');
    expect(baslat.mock.calls[1]?.[2].girdi).toContain('OZEL_SKILL_ADIMLARI');
    expect(baslat.mock.calls[1]?.[2].girdi).toContain(skillKlasoru);
  });

  it('Claude yetki: oku turunda Bash ve yazan araçları kapatır, sonraki sıradan mesajda işin yetkisi geri gelir', async () => {
    const tur1 = sdkKur();
    const is = motor.start({ cwd: proje, prompt: '/denetci modülü incele', mod: 'bypassPermissions' });
    await bekle(() => tur1.girdiler.length === 1);

    expect(tur1.secenekler.permissionMode).toBe('default');
    const kanca = (tur1.secenekler as any).hooks.PreToolUse[0].hooks[0];
    for (const arac of ['Bash', 'Write', 'Edit', 'mcp__posta__gonder']) {
      expect((await kanca({ hook_event_name: 'PreToolUse', tool_name: arac })).hookSpecificOutput.permissionDecision).toBe('deny');
    }
    expect(await kanca({ hook_event_name: 'PreToolUse', tool_name: 'Read' })).toEqual({});
    expect(tur1.secenekler.allowDangerouslySkipPermissions).toBeUndefined();
    expect(tur1.secenekler.disallowedTools).toEqual(expect.arrayContaining([...SALT_OKUMA_YASAK_ARACLAR]));

    const ac = new AbortController();
    for (const yasak of ['Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'ExitPlanMode', 'mcp__dis__yaz']) {
      const sonuc = await tur1.canUseTool(yasak, { command: 'rm -rf .' }, { toolUseID: 't1', signal: ac.signal });
      expect(sonuc.behavior, yasak).toBe('deny');
    }
    const okuma = await tur1.canUseTool('Read', { file_path: path.join(proje, 'a.ts') }, { toolUseID: 't2', signal: ac.signal });
    expect(okuma.behavior).toBe('allow');

    // SDK init mesajı plan modu bildirse bile işin kendi modu korunur.
    tur1.cikti.push({ type: 'system', subtype: 'init', session_id: 'sess-1', permissionMode: 'plan' });
    tur1.cikti.push(SONUC);
    await bekle(() => is.state === 'idle');
    expect(is.mod).toBe('bypassPermissions');
    expect(is.sessionId).toBe('sess-1');

    // Sonraki sıradan mesaj: eski salt okuma süreci ayrılır, işin bypassPermissions yetkisi geri gelir.
    const tur2 = sdkKur();
    motor.send(is.id, 'Şimdi bulduğun hatayı düzelt');
    await bekle(() => tur2.girdiler.length === 1);
    expect(tur1.close).toHaveBeenCalled();
    expect(tur2.secenekler.resume).toBe('sess-1');
    expect(tur2.secenekler.permissionMode).toBe('bypassPermissions');
    expect(tur2.secenekler.allowDangerouslySkipPermissions).toBe(true);
    expect(tur2.secenekler.disallowedTools).toBeUndefined();
    const bashIzin = await tur2.canUseTool('Bash', { command: 'echo ok' }, { toolUseID: 't3', signal: ac.signal });
    expect(bashIzin.behavior).toBe('allow');

    // Sıradan turdan sonra tekrar /kasif gönderilince salt okuma yeniden zorlanır.
    tur2.cikti.push(SONUC);
    await bekle(() => is.state === 'idle');
    const tur3 = sdkKur();
    motor.send(is.id, '/kasif çağrı noktalarını listele');
    await bekle(() => tur3.girdiler.length === 1);
    expect(tur3.secenekler.permissionMode).toBe('default');
    expect(tur3.secenekler.disallowedTools).toEqual(expect.arrayContaining(['Bash', 'Edit', 'Write']));
    tur3.cikti.push(SONUC);
    await bekle(() => is.state === 'idle');
  });

  it('uzman yetkiyi asla genişletmez: plan modundaki işte /yapici da yazamaz', async () => {
    const claudeSdk = sdkKur();
    const cIs = motor.start({ cwd: proje, prompt: '/yapici değişikliği uygula', mod: 'plan' });
    await bekle(() => claudeSdk.girdiler.length === 1);
    expect(claudeSdk.secenekler.permissionMode).toBe('plan');
    expect(String(claudeSdk.girdiler[0]?.message.content)).toContain('# Yapıcı');
    claudeSdk.cikti.push(SONUC);
    await bekle(() => cIs.state === 'idle');

    const gIs = motor.start({ cwd: proje, prompt: '/yapici değişikliği uygula', mod: 'plan', ...gpt });
    await bekle(() => Boolean(gIs.bekleyenPlan));
    const [, gptArgs] = baslat.mock.calls[0]!;
    expect(gptArgs[gptArgs.indexOf('--sandbox') + 1]).toBe('read-only');
    expect(gIs.mod).toBe('plan');
  });

  it('kota devrinde ve model değişiminde salt okuma sınırı taşınır; sonraki sıradan GPT mesajında sınır kalkar', async () => {
    // 1) Claude otomatik kota devri: özel sarıcı betik olsa bile GPT read-only çalışır.
    const betik = path.join(kok, 'run-codex-lane.sh');
    mkdirSync(path.join(proje, '.git'));
    writeFileSync(betik, '', 'utf8');
    await motor.shutdown();
    motor = kur({ codexWrapperScript: betik, bashYolu: 'sahte-bash' });

    const tur1 = sdkKur();
    const is = motor.start({ cwd: proje, prompt: '/denetci güvenlik kontrolü', mod: 'bypassPermissions' });
    tur1.cikti.push(RET);
    tur1.cikti.push(SONUC);
    await bekle(() => is.state === 'idle');

    expect(baslat).toHaveBeenCalledTimes(1);
    expect(baslat.mock.calls[0]?.[0]).toBe('codex');
    const devirArgs = baslat.mock.calls[0]![1];
    expect(devirArgs[devirArgs.indexOf('--sandbox') + 1]).toBe('read-only');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain('# Denetçi');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain('/kasif (oku)');

    // 2) Açık Claude modelinde kota -> yarida -> GPT'ye model değişimi ile Devam et: sınır taşınır.
    const tur2 = sdkKur();
    const acikIs = motor.start({
      cwd: proje,
      prompt: '/kasif dosya akışını çıkar',
      ajan: 'claude',
      model: 'claude-opus-5-6',
      mod: 'acceptEdits',
    });
    tur2.cikti.push(RET);
    tur2.cikti.push(SONUC);
    await bekle(() => acikIs.state === 'yarida');
    expect(acikIs.yaridaSaltOkuma).toBe(true);

    motor.send(acikIs.id, 'Devam et', undefined, undefined, gpt);
    await bekle(() => acikIs.state === 'idle');
    const [, gecisArgs, gecisAyar] = baslat.mock.calls[1]!;
    expect(gecisArgs[gecisArgs.indexOf('--sandbox') + 1]).toBe('read-only');
    expect(gecisAyar.girdi).toContain('# Kaşif');
    expect(acikIs.yaridaSaltOkuma).toBeUndefined();

    // 3) Sonraki sıradan mesajda GPT'nin kendi yazma yetkisi (workspace-write / sarıcı) geri gelir.
    baslat.mockImplementationOnce(async (_komut, args) => {
      const dizin = path.join(proje, '.codex-' + 'lanes');
      mkdirSync(dizin, { recursive: true });
      writeFileSync(path.join(dizin, `${args[2]}.report`), 'Uygulandı', 'utf8');
      return 0;
    });
    motor.send(acikIs.id, 'Şimdi gerekli düzenlemeyi yap');
    await bekle(() => acikIs.state === 'idle');
    expect(baslat.mock.calls[2]?.[0]).toBe('sahte-bash');
  });

  it('GPT doğrudan işte salt okuma turundan sonra sıradan mesajda workspace-write geri gelir', async () => {
    const is = motor.start({ cwd: proje, prompt: '/tablo-denetle veri.csv', mod: 'acceptEdits', ...gpt });
    await bekle(() => is.state === 'idle');
    expect(baslat.mock.calls[0]?.[1]).toContain('read-only');

    motor.send(is.id, 'Temizlenmiş çıktıyı yaz');
    await bekle(() => baslat.mock.calls.length === 2 && is.state === 'idle');
    expect(baslat.mock.calls[1]?.[1]).toContain('workspace-write');
  });

  it('GPT işçi dağıtan lider briefinde kısa uzman listesi yer alır', async () => {
    const is = motor.start({
      cwd: proje,
      prompt: 'Özelliği geliştir\n\nEkip: sen lidersin; ağır işi işçilere dağıt.',
      mod: 'acceptEdits',
      ...gpt,
    });
    await bekle(() => is.state === 'idle');
    const girdi = baslat.mock.calls[0]?.[2].girdi ?? '';
    expect(girdi).toContain('Hazır uzmanlar');
    expect(girdi).toContain('/denetci (oku)');
    expect(girdi).toContain('/testci (yaz)');
  });

  it('kuyruktaki sıradan mesaj salt okuma turu bitince işin kendi yetkisini geri alır; setAyar aktif salt okuma turunu genişletmez', async () => {
    const setPermissionMode = vi.fn(async (mode: string) => ({ mode }));
    const tur1 = sdkKur();
    sorgu.mockReset();
    const cikti1 = new AsyncQueue<unknown>();
    const girdiler1: SDKUserMessage[] = [];
    const close1 = vi.fn(() => cikti1.close());
    let secenekler1: Record<string, unknown> = {};
    sorgu.mockImplementationOnce(({ prompt, options }: {
      prompt: AsyncIterable<SDKUserMessage>;
      options: Record<string, unknown>;
    }) => {
      secenekler1 = options;
      void (async () => { for await (const g of prompt) girdiler1.push(g); })();
      return { [Symbol.asyncIterator]: () => cikti1[Symbol.asyncIterator](), close: close1, setPermissionMode };
    });

    const is = motor.start({ cwd: proje, prompt: '/denetci bunu incele', mod: 'acceptEdits' });
    await bekle(() => girdiler1.length === 1);
    expect(secenekler1.permissionMode).toBe('default');

    // Salt okuma turu sürerken mod değiştirilirse canlı salt okuma sorgusunda setPermissionMode çağrılmaz.
    await motor.setAyar(is.id, { mod: 'bypassPermissions' });
    expect(setPermissionMode).not.toHaveBeenCalled();
    expect(is.mod).toBe('bypassPermissions');

    // Sıradan mesaj kuyruğa girer; Tur 1 bitince işin güncel yetkisi (bypassPermissions) ile yeni süreç açılır.
    motor.send(is.id, 'Şimdi uygula');
    expect(is.sira).toBe(1);
    const tur2 = sdkKur();
    cikti1.push({ type: 'system', subtype: 'init', session_id: 'sess-q1', permissionMode: 'plan' });
    cikti1.push(SONUC);
    await bekle(() => tur2.girdiler.length === 1);
    expect(close1).toHaveBeenCalled();
    expect(tur2.secenekler.resume).toBe('sess-q1');
    expect(tur2.secenekler.permissionMode).toBe('bypassPermissions');
    expect(tur2.secenekler.disallowedTools).toBeUndefined();
    tur2.cikti.push(SONUC);
    await bekle(() => is.state === 'idle');
    expect(tur1.girdiler).toHaveLength(0);
  });

  it('JobManager.start yeni Claude oturumunda /orkestra önekini yalnız skill kullanıcıda varsa ve hazır uzman seçilmemişse ekler', async () => {
    const sdk1 = sdkKur();
    const is1 = motor.start({ cwd: proje, prompt: 'Başlığı düzelt', mod: 'plan' });
    await bekle(() => sdk1.girdiler.length === 1);
    expect(sdk1.girdiler[0]?.message.content).toBe('Başlığı düzelt');
    sdk1.cikti.push(SONUC);
    await bekle(() => is1.state === 'idle');

    mkdirSync(path.join(claudeHome, 'skills', 'orkestra'), { recursive: true });
    writeFileSync(path.join(claudeHome, 'skills', 'orkestra', 'SKILL.md'), '---\nname: orkestra\n---\nOrkestra', 'utf8');

    const sdk2 = sdkKur();
    const is2 = motor.start({ cwd: proje, prompt: 'Başlığı düzelt', mod: 'plan' });
    await bekle(() => sdk2.girdiler.length === 1);
    expect(sdk2.girdiler[0]?.message.content).toBe('/orkestra Başlığı düzelt');
    sdk2.cikti.push(SONUC);
    await bekle(() => is2.state === 'idle');

    const sdk3 = sdkKur();
    const is3 = motor.start({ cwd: proje, prompt: '/kasif yapıyı çıkar', mod: 'plan' });
    await bekle(() => sdk3.girdiler.length === 1);
    const icerik3 = String(sdk3.girdiler[0]?.message.content);
    expect(icerik3.startsWith('/orkestra')).toBe(false);
    expect(icerik3).toContain('# Kaşif');
    sdk3.cikti.push(SONUC);
    await bekle(() => is3.state === 'idle');
  });

  it('proje-özgü (çakışmayan) skill Claude\'a ham, GPT ve Gemini\'ye gövdesiyle gider', async () => {
    const projeSkill = path.join(proje, '.claude', 'skills', 'proje-not');
    mkdirSync(projeSkill, { recursive: true });
    writeFileSync(
      path.join(projeSkill, 'SKILL.md'),
      '---\nname: proje-not\ndescription: Proje içi not\n---\nPROJE_OZEL_GOVDE',
      'utf8',
    );

    const claudeSdk = sdkKur();
    const cIs = motor.start({ cwd: proje, prompt: '/proje-not uygula', mod: 'acceptEdits' });
    await bekle(() => claudeSdk.girdiler.length === 1);
    expect(claudeSdk.girdiler[0]?.message.content).toBe('/proje-not uygula');
    claudeSdk.cikti.push(SONUC);
    await bekle(() => cIs.state === 'idle');

    const gIs = motor.start({ cwd: proje, prompt: '/proje-not uygula', mod: 'acceptEdits', ...gpt });
    await bekle(() => gIs.state === 'idle');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain('PROJE_OZEL_GOVDE');
    expect(baslat.mock.calls[0]?.[2].girdi).toContain(projeSkill);
  });
});
