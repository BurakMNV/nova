import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { komutYonlendir } from '../src/server/anaAkis.ts';
import { apiKaydet } from '../src/server/api.ts';
import { BostaIzleyici } from '../src/server/bosta.ts';
import { yerelGruplar } from '../src/server/modeller.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import { AsyncQueue } from '../src/server/runner/queue.ts';
import type { YedekSecenek, YedekSurecBaslat } from '../src/server/runner/yedek.ts';

const sorgu = vi.hoisted(() => vi.fn());
const kilit = vi.hoisted(() => ({ kalan: 0 }));
vi.mock('node:fs', async (oku) => {
  const fs = await oku<typeof import('node:fs')>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (kilit.kalan && String(args[0]).endsWith('jobs.json')) {
        kilit.kalan = 0;
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      }
      fs.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if (kilit.kalan && String(args[1]).endsWith('jobs.json')) {
        kilit.kalan--;
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      }
      fs.renameSync(...args);
    },
  };
});
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sorgu }));
vi.mock('../src/server/proje.ts', async (oku) => ({
  ...await oku<typeof import('../src/server/proje.ts')>(),
  get GENEL_KLASOR() { return path.join(cwd, 'genel'); },
}));
vi.mock('node:child_process', async (oku) => ({
  ...await oku<typeof import('node:child_process')>(),
  execFile: (_komut: string, _args: string[], _ayar: unknown, bitir: () => void) => bitir(),
  spawn: () => { throw new Error('Gerçek süreç çağrıldı'); },
}));

const gpt = { ajan: 'gpt', model: 'gpt-test' } as const;
const gemini = { ajan: 'gemini', model: 'gemini-test' } as const;
const sonuc = { type: 'result', subtype: 'success', is_error: false, result: 'Tamam' };
const ret = (resetsAt?: number) => ({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt } });
const bekle = (kosul: () => boolean) => vi.waitFor(() => expect(kosul()).toBe(true), { interval: 5, timeout: 4000 });
const baslat = vi.fn<YedekSurecBaslat>();
let cwd: string;
let motor: JobManager;
let app: ReturnType<typeof Fastify>;
let kartlar: AliceOnayMerkezi;
const araclar = { codex: 'codex', gemini: 'gemini.cmd', agy: null };

function kur(ayar: YedekSecenek = {}) {
  return new JobManager(cwd, () => {}, () => {}, {
    beyin: false, yedek: { claudeHome: cwd, bagKoku: path.join(cwd, 'bag'), baslat, araclar, ...ayar },
  });
}

function sdk() {
  const cikti = new AsyncQueue<unknown>();
  const girdiler: SDKUserMessage[] = [];
  const rewindFiles = vi.fn(async (_id: string) => ({ canRewind: true, filesChanged: [path.join(cwd, 'a.ts')] }));
  const close = vi.fn(() => cikti.close());
  sorgu.mockImplementationOnce(({ prompt }: { prompt: AsyncIterable<SDKUserMessage> }) => {
    void (async () => { for await (const girdi of prompt) girdiler.push(girdi); })();
    return { [Symbol.asyncIterator]: () => cikti[Symbol.asyncIterator](), close, rewindFiles };
  });
  return { cikti, girdiler, close, rewindFiles };
}

function post(url: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url, payload });
}

beforeEach(() => {
  cwd = mkdtempSync(path.join(process.cwd(), 'motor-'));
  vi.stubEnv('CODEX_GLOBAL_QUOTA_MARKER', undefined);
  sorgu.mockReset();
  baslat.mockReset().mockImplementation(async (_komut, args, ayar) => {
    if (args.includes('--lane')) return 1;
    const dosya = ayar.ciktiDosyasi ?? args[args.indexOf('-o') + 1]!;
    writeFileSync(dosya, 'Dosyayı güncelle');
    return 0;
  });
  motor = kur();
  kartlar = new AliceOnayMerkezi(() => {});
  app = Fastify();
  apiKaydet(app, {
    aliceOnaylari: kartlar, allowedRoots: [cwd], projeKokleri: [cwd],
    durumOku: () => ({ isler: motor.list(), projeler: [] }) as never,
    modellerOku: async () => ({ gruplar: yerelGruplar(), varsayilan: '', guncellendi: '' }),
    envanterOku: async () => [], raporOku: () => undefined, isVarMi: (id) => !!motor.get(id),
    isModu: (id) => motor.get(id)?.mod,
    komutBaslat: (yol, metin, ayar) => komutYonlendir(motor, yol, metin, ayar ?? {}),
    mesajGonder: (...args) => motor.send(...args), planCevapla: (...args) => motor.planKarari(...args),
    geriAl: (...args) => motor.geriAl(...args), durdur: (id) => motor.interrupt(id),
    kapat: (id) => motor.close(id), cevapla: (...args) => motor.answer(...args),
  });
});

afterEach(async () => {
  kilit.kalan = 0;
  vi.useRealTimers();
  try {
    await motor.shutdown();
  } finally {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(cwd, { recursive: true, force: true });
  }
});

it('G4 · gecikmiş cevap yeni soruyu kapatmaz', async () => {
  sdk();
  const is = motor.start({ cwd, prompt: 'Renk seç' });
  const sor = (toolUseID: string) => sorgu.mock.calls[0]![0].options.canUseTool('AskUserQuestion',
    { questions: [{ question: 'Renk?' }] }, { toolUseID, signal: new AbortController().signal });
  const cevap = (soruId?: string) => post(`/api/is/${is.id}/cevap`, { soruId, cevaplar: { 'Renk?': 'Mavi' } });
  const ilk = sor('ilk');
  expect((await cevap('ilk')).statusCode).toBe(200);
  await ilk;
  const ikinci = sor('ikinci');
  const eski = await cevap('ilk');
  expect(eski.statusCode).toBe(409);
  expect(eski.json().hata).toMatch(/soru değişti/i);
  expect((await cevap()).statusCode).toBe(400);
  expect(is.soru?.id).toBe('ikinci');
  expect((await cevap('ikinci')).statusCode).toBe(200);
  await ikinci;
});

it('1 · kayıt hatasından sonra reddedilen kart sıradan çalışmaz', async () => {
  const { cikti, girdiler } = sdk();
  const is = motor.start({ cwd, prompt: 'Başla', mod: 'bypassPermissions' });
  const yanit = await post(`/api/is/${is.id}/mesaj`, { kaynak: 'alice', metin: 'Şunu düzenle' });
  const onayId = yanit.json().onayId;
  const onceki = readFileSync(path.join(cwd, 'jobs.json'), 'utf8');
  kilit.kalan = process.platform === 'win32' ? 4 : 1;
  const karar = (karar: string) => post('/api/alice/onay', { kaynak: 'kart', onayId, karar });
  expect((await karar('evet')).statusCode).toBe(400);
  expect(kilit.kalan).toBe(0);
  expect(readFileSync(path.join(cwd, 'jobs.json'), 'utf8')).toBe(onceki);
  expect((await karar('hayir')).statusCode).toBe(200);
  expect(kartlar.listele()[0]?.durum).toBe('reddedildi');
  expect(is.sira).toBeUndefined();
  if (process.platform === 'win32') kilit.kalan = 1;
  cikti.push(sonuc);
  await bekle(() => is.etkinlik.some((o) => o.tur === 'sonuc'));
  expect(girdiler).toHaveLength(1);
  expect(kilit.kalan).toBe(0);
  expect(is.sira).toBeUndefined();
});

it.each(['devam', 'proje'])('2 · Alice %s eşleşmesinde tam yetki kartını bekler', async (tur) => {
  const { cikti, girdiler } = sdk();
  const is = motor.start({ cwd, prompt: 'Başla', mod: 'bypassPermissions', devam: 'oturum' });
  const yanit = await post('/api/komut', {
    kaynak: 'alice', proje: cwd, metin: 'İçeriği özetle', mod: 'plan',
    ...(tur === 'devam' ? { devam: 'oturum', yeniIs: true } : {}),
  });
  expect(yanit.statusCode).toBe(202);
  expect(kartlar.listele()[0]).toMatchObject({ hedef: { isId: is.id }, islem: 'Tam yetkili işe mesaj' });
  expect(is.sira).toBeUndefined();
  const kabul = await post('/api/alice/onay', { kaynak: 'kart', onayId: yanit.json().onayId, karar: 'evet' });
  expect(kabul.statusCode).toBe(200);
  cikti.push(sonuc);
  await bekle(() => girdiler.length === 2);
  expect(girdiler[1]?.message.content).toBe('İçeriği özetle');
});

it('2 · proje kartı sonradan tam yetkili işe yönelirse işin kendi kartını açar', async () => {
  const istek = await post('/api/alice/onay-iste', {
    proje: cwd, islem: 'İnceleme', ozet: 'Kodu incele', talimat: 'Kodu incele',
  });
  sdk();
  const is = motor.start({ cwd, prompt: 'Başla', mod: 'bypassPermissions' });
  const karar = (onayId: string) => post('/api/alice/onay', { kaynak: 'kart', onayId, karar: 'evet' });
  const yeni = await karar(istek.json().onayId);
  expect(yeni.statusCode).toBe(202);
  expect(is.sira).toBeUndefined();
  expect(kartlar.listele()).toMatchObject([{ tamYetki: true, hedef: { isId: is.id } }]);
  expect((await karar(yeni.json().onayId)).statusCode).toBe(200);
  expect(is.sira).toBe(1);
});

it.each([gpt, gemini])('G1 · $ajan ilk onayı sıradaki talebe taşımaz', async (secim) => {
  const is = motor.start({ cwd, prompt: 'Birinci', mod: 'plan', ...secim });
  motor.send(is.id, 'İkinci');
  await bekle(() => !!is.bekleyenPlan);
  const olayId = motor.bekleyenKararlar()[0]!.id;
  expect(() => motor.planKarari(is.id, true)).toThrow('plan değişti');
  motor.planKarari(is.id, true, undefined, { olayId });
  await bekle(() => baslat.mock.calls.length === 3 && (!!is.bekleyenPlan || is.state === 'idle'));
  expect(baslat.mock.calls[2]![1]).toContain(secim === gpt ? 'read-only' : 'plan');
  expect(is.bekleyenPlan).toBe(true);
  expect(() => motor.planKarari(is.id, true, undefined, { olayId })).toThrow('plan değişti');
  motor.planKarari(is.id, true, undefined, { olayId: motor.bekleyenKararlar()[0]!.id });
  await bekle(() => is.state === 'idle');
  expect(is.mod).toBe('plan');
});

it.each([
  ['GPT', '--sandbox', 'read-only', 'workspace-write'],
  ['Gemini', '--approval-mode', 'plan', 'auto_edit'],
  ['agy', '--mode', 'plan', 'accept-edits'],
])('3 · %s planı kart onayına kadar salt okunur', async (ad, bayrak, plan, yazma) => {
  if (ad === 'agy') motor = kur({ araclar: { ...araclar, agy: 'agy.exe' } });
  const is = motor.start({ cwd, prompt: 'Düzenle', mod: 'plan', ...(ad === 'GPT' ? gpt : gemini) });
  await bekle(() => baslat.mock.calls.length > 0);
  const mod = (n: number) => {
    const args = baslat.mock.calls[n]![1];
    expect(args).not.toContain('--dangerously-skip-permissions');
    expect(args).toContain(bayrak);
    return args[args.indexOf(bayrak) + 1];
  };
  expect(mod(0)).toBe(plan);
  await bekle(() => !!is.bekleyenPlan);
  const karar = (onay: boolean) => post(`/api/is/${is.id}/plan`, { olayId: motor.bekleyenKararlar()[0]?.id, onay, not: onay ? 'Yalnız testleri değiştir' : 'Düzelt' });
  expect((await karar(false)).statusCode).toBe(200);
  await bekle(() => baslat.mock.calls.length === 2 && !!is.bekleyenPlan);
  expect(mod(1)).toBe(plan);
  expect((await karar(true)).statusCode).toBe(200);
  await bekle(() => is.state === 'idle');
  expect(mod(2)).toBe(yazma);
  expect(is.mod).toBe('plan');
  const [, args, ayar] = baslat.mock.calls[2]!;
  expect(ayar.girdi ?? args[1]).toContain('Operatör planı onayladı');
  expect(ayar.girdi ?? args[1]).toContain('Onay koşulu: Yalnız testleri değiştir');
});

it('3 · kota devri planı yazabilen sarıcıya vermez', async () => {
  const betik = path.join(cwd, 'betik.sh');
  mkdirSync(path.join(cwd, '.git'));
  writeFileSync(betik, '');
  motor = kur({ codexWrapperScript: betik, bashYolu: 'sahte-bash' });
  const { cikti } = sdk();
  const is = motor.start({ cwd, prompt: 'Düzenle', mod: 'plan' });
  cikti.push(ret());
  cikti.push(sonuc);
  await bekle(() => baslat.mock.calls.length === 1);
  expect(baslat.mock.calls[0]?.[1]).toContain('read-only');
  await bekle(() => !!is.bekleyenPlan);
  expect(motor.bekleyenKararlar()[0]?.ajan).toBe('gpt');
  baslat.mockImplementationOnce(async (_komut, args) => {
    const dizin = path.join(cwd, '.codex-' + 'lanes');
    mkdirSync(dizin);
    writeFileSync(path.join(dizin, args[2] + '.report'), 'Düzenlendi');
    return 0;
  });
  motor.planKarari(is.id, true, undefined, { olayId: motor.bekleyenKararlar()[0]!.id });
  await bekle(() => is.state === 'idle');
  expect(is.mod).toBe('plan');
  expect(baslat.mock.calls[1]?.[0]).toBe('sahte-bash');
  expect(motor.sonYanitOku(is.id)?.metin).toBe('Düzenlendi');
  expect(is.yedek?.denetimBekliyor).toBe(true);
});

it('3 · salt okunur araç yoksa özel betiği başlatmaz', async () => {
  const betik = path.join(cwd, 'betik.sh');
  writeFileSync(betik, '');
  motor = kur({ geminiWrapperScript: betik, araclar: {} });
  const is = motor.start({ cwd, prompt: 'Düzenle', mod: 'plan', ...gemini });
  await bekle(() => is.state === 'error');
  expect(is.lastError).toContain('Salt okuma');
  expect(baslat).not.toHaveBeenCalled();
});

it('4 · eşzamanlı ve eski geri alma önceki noktayı tüketmez', async () => {
  const { cikti, rewindFiles, girdiler } = sdk();
  const is = motor.start({ cwd, prompt: 'Bir' });
  cikti.push(sonuc);
  await bekle(() => is.state === 'idle');
  motor.send(is.id, 'İki');
  cikti.push(sonuc);
  await bekle(() => is.state === 'idle');
  const url = `/api/is/${is.id}/geri-al`;
  const { nokta } = (await post(url, { dene: true })).json();
  let bitir!: () => void;
  rewindFiles.mockImplementationOnce(() => new Promise((tamam) => {
    bitir = () => tamam({ canRewind: true, filesChanged: [] });
  }));
  const ilk = post(url, { nokta }).then((r: { statusCode: number }) => r.statusCode);
  await bekle(() => rewindFiles.mock.calls.length === 2);
  const ikinci = await post(url, { nokta });
  bitir();
  expect(await ilk).toBe(200);
  expect(ikinci.statusCode).toBe(409);
  expect(nokta).toBe(girdiler[1]?.uuid);
  expect((await post(url, { nokta })).statusCode).toBe(409);
  expect(rewindFiles).toHaveBeenCalledTimes(3); // önizleme, işlem öncesi liste, gerçek geri alma
  expect(is.kontrolNoktasi).toBe(1);
});

it('4b · iki sekmede önizlenen eski tur, yeni turun dosyasını geri aldırmaz', async () => {
  const { cikti, rewindFiles } = sdk();
  const is = motor.start({ cwd, prompt: 'Bir' });
  cikti.push(sonuc);
  await bekle(() => is.state === 'idle');
  const url = `/api/is/${is.id}/geri-al`;
  const birinciSekme = (await post(url, { dene: true })).json();
  motor.send(is.id, 'İki');
  cikti.push(sonuc);
  await bekle(() => is.state === 'idle');
  const ikinciSekme = (await post(url, { dene: true })).json();
  expect(ikinciSekme.nokta).not.toBe(birinciSekme.nokta);
  const onceki = rewindFiles.mock.calls.length;
  for (const govde of [{}, { nokta: birinciSekme.nokta }]) expect((await post(url, govde)).statusCode).toBe(409);
  expect(rewindFiles).toHaveBeenCalledTimes(onceki);
  expect((await post(url, { nokta: ikinciSekme.nokta })).statusCode).toBe(200);
});

it('5 · iptal hatasından sonra aynı süreç yeniden durdurulur', async () => {
  let cik!: () => void;
  const bitis = new Promise<null>((tamam) => { cik = () => tamam(null); });
  const iptal = vi.fn(async () => {}).mockRejectedValueOnce(new Error('kapanmadı'));
  baslat.mockImplementation(() => ({ sonuc: bitis, iptal }));
  const is = motor.start({ cwd, prompt: 'Yaz', ...gpt });
  await bekle(() => baslat.mock.calls.length === 1);
  try {
    await expect(motor.interrupt(is.id)).rejects.toThrow('kapanmadı');
    expect(() => motor.send(is.id, 'Yeni tur')).toThrow('kapanıyor');
    const durdur = motor.interrupt(is.id);
    await bekle(() => iptal.mock.calls.length === 2);
    expect(is.state).toBe('running');
    cik();
    await durdur;
    expect(is.state).toBe('idle');
    expect(baslat).toHaveBeenCalledTimes(1);
  } finally { cik(); }
});

it('6 · ikinci yazara ilk işin adını gösterir, iki işi de başlatır', async () => {
  const ilk = motor.start({ cwd, prompt: 'Başlığı düzenle', ...gpt });
  const ikinci = motor.start({ cwd: path.join(cwd, '.'), prompt: 'Rengi değiştir', ...gpt });
  const plan = motor.start({ cwd, prompt: 'İncele', mod: 'plan', ...gemini });
  const genel = path.join(cwd, 'genel');
  mkdirSync(genel);
  motor.start({ cwd: genel, prompt: 'İlk genel', ...gemini });
  const genelIs = motor.start({ cwd: genel, prompt: 'Diğer genel', ...gpt });
  await bekle(() => baslat.mock.calls.length === 5);
  expect(ikinci.etkinlik.some((o) => o.metin.includes(ilk.title))).toBe(true);
  expect(ilk.mod).toBe('acceptEdits');
  expect([ilk, plan, genelIs].some((is) => is.etkinlik.some((o) => o.metin.includes('çakışabilir')))).toBe(false);
});

it('7 · sağlayıcı anahtarları diğer sürece geçmez', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'sahte-google');
  vi.stubEnv('CODEX_API_KEY', 'sahte-gpt');
  for (const secim of [gpt, gemini]) {
    const is = motor.start({ cwd, prompt: 'İncele', ...secim });
    await bekle(() => is.state === 'idle');
  }
  const [a, b] = baslat.mock.calls.map(([, , ayar]) => ayar.env);
  expect(a?.GEMINI_API_KEY).toBeUndefined();
  expect(a?.CODEX_API_KEY).toBe('sahte-gpt');
  expect(b?.CODEX_API_KEY).toBeUndefined();
  expect(b?.GEMINI_API_KEY).toBe('sahte-google');
});

it('8 · kota kuyruğu yeniden açılır, boşta kapanmayı önler ve bir kez akar', async () => {
  const { cikti } = sdk();
  const is = motor.start({ cwd, prompt: 'Başla', mod: 'acceptEdits' });
  const sifir = Math.ceil(Date.now() / 1000) + 3600;
  cikti.push(ret(sifir));
  cikti.push(sonuc);
  await bekle(() => !!is.limitte && is.state === 'idle');
  const secim = { ajan: 'claude', model: is.model } as const;
  motor.send(is.id, 'Takip parola=deneme', [{ tip: 'image/png', veri: 'gizliresim' }], 'onay-1', secim);
  await motor.shutdown();
  const kayit = readFileSync(path.join(cwd, 'jobs.json'), 'utf8');
  expect(kayit).not.toMatch(/deneme|gizliresim/);
  expect(JSON.parse(kayit)[0].kuyruk).toEqual([expect.objectContaining({ onayId: 'onay-1', secim })]);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const devam = sdk();
  motor = kur();
  await Promise.resolve();
  const yeni = motor.get(is.id)!;
  expect(yeni.sira).toBe(1);
  expect(yeni.etkinlik.some((o) => o.metin.includes('görsel kaydedilmedi'))).toBe(true);
  motor.send(is.id, 'tekrar', undefined, 'onay-1');
  expect(yeni.sira).toBe(1);
  const izle = new BostaIzleyici({ simdi: Date.now, setInterval, clearInterval });
  const kapat = vi.fn();
  izle.kapanmayiIzle(() => motor.kuyrukBekliyor(), kapat);
  await vi.advanceTimersByTimeAsync(31 * 60_000);
  expect(kapat).not.toHaveBeenCalled();
  izle.kapat();
  await vi.advanceTimersByTimeAsync(sifir * 1000 - Date.now());
  expect(devam.girdiler).toHaveLength(1);
  expect(devam.girdiler[0]?.message.content).toContain('Takip parola=[GİZLİ]');
  expect(motor.kuyrukBekliyor()).toBe(false);
  expect(JSON.parse(readFileSync(path.join(cwd, 'jobs.json'), 'utf8'))[0].kuyruk).toBeUndefined();
});

it('9 · eski akış kapanırken sürdürülen oturum sonucu işler', async () => {
  const eski = sdk();
  const is = motor.start({ cwd, prompt: 'Başla', devam: 'oturum' });
  await motor.close(is.id);
  const yeni = sdk();
  motor.send(is.id, 'Sürdür');
  eski.cikti.close();
  yeni.cikti.push(sonuc);
  await bekle(() => is.state === 'idle');
  expect(motor.sonYanitOku(is.id)?.metin).toBe('Tamam');
});

it('10 · kapanış ret alan sorguyu bekler ve devir başlatmaz', async () => {
  const { cikti, close } = sdk();
  close.mockImplementation(() => {});
  motor.start({ cwd, prompt: 'Başla' });
  cikti.push(ret());
  await new Promise<void>((tamam) => setImmediate(tamam));
  const bitti = vi.fn();
  const kapanis = motor.shutdown().then(bitti);
  try {
    await new Promise<void>((tamam) => setImmediate(tamam));
    expect(bitti).not.toHaveBeenCalled();
  } finally {
    cikti.close();
    await kapanis;
  }
  expect(baslat).not.toHaveBeenCalled();
  expect(() => motor.start({ cwd, prompt: 'Geç iş' })).toThrow('kapanıyor');
});

it('11 · başarılı yanıttaki kota alıntısı devir başlatmaz', async () => {
  const { cikti } = sdk();
  const is = motor.start({ cwd, prompt: 'Hatayı açıkla' });
  const metin = "You've hit your limit ifadesi kota uyarısıdır.";
  cikti.push({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: metin }] } });
  cikti.push({ ...sonuc, result: metin });
  await bekle(() => is.state === 'idle');
  expect(is.limitte).toBeUndefined();
  expect(motor.sonYanitOku(is.id)?.metin).toBe(metin);
  expect(baslat).not.toHaveBeenCalled();
});

it('12 · yarım tur son talimat ve ilerleme ile sürer', async () => {
  const t = new Date().toISOString();
  writeFileSync(path.join(cwd, 'jobs.json'), JSON.stringify([{
    id: 'yarim', ...gpt, cwd, state: 'running', mod: 'acceptEdits', etkinlik: [
      { id: 'a', t, tur: 'operator', metin: 'Eski iş' },
      { id: 'b', t, tur: 'operator', metin: 'Filtreyi düzelt' },
      { id: 'c', t, tur: 'metin', metin: 'İlk test geçti' },
    ],
  }]));
  motor = kur();
  motor.send('yarim', 'Devam et');
  await bekle(() => motor.get('yarim')?.state === 'idle');
  const girdi = baslat.mock.calls[0]?.[2].girdi;
  expect(girdi).toMatch(/Devam et.*son operatör talimatı.*Filtreyi düzelt.*Son ilerleme.*İlk test geçti/s);
  expect(girdi).not.toMatch(/Eski iş|Panel kapandığı/);
});
