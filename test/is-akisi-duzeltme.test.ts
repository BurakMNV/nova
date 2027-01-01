import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { komutYonlendir } from '../src/server/anaAkis.ts';
import { apiKaydet, guvenlikKancasiEkle, type ApiBagimlilik } from '../src/server/api.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { ModelKaynagi } from '../src/server/modeller.ts';
import { JobManager, type JobRecord } from '../src/server/runner/jobs.ts';
import { createGuard } from '../src/server/security.ts';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query }));

function bekleyenAdim() {
  let bitir!: () => void;
  const soz = new Promise<void>(coz => { bitir = coz; });
  return { soz, bitir };
}
const LIMIT = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour' } };
const RET = { type: 'result', subtype: 'success', is_error: true, result: "You've hit your 5-hour limit" };
const SONUC = { type: 'result', subtype: 'success', is_error: false, duration_ms: 10, result: 'tamam', session_id: 's1' };
const PNG = [{ tip: 'image/png' as const, veri: 'AAAA' }];
const OPUS = { ajan: 'claude' as const, model: 'claude-opus-5-6' };
const GPT = { ajan: 'gpt' as const, model: 'gpt-6.2-sol' };

const KAPANANA_KADAR = {};
type Adim = object | ((secenek: any) => unknown);
let kok: string;
let proje: string;
let claudeHome: string;
let giden: { resume?: string; metin: any }[];
let adimlar: (n: number) => Adim[];
let briefler: string[];
let cikis: number;
let yedekBeklesin: boolean;
let kapatildi: number;
let jobs: JobManager;

function kur(): JobManager {
  return new JobManager(kok, () => {}, () => {}, {
    modelKaynagi: new ModelKaynagi(kok, { codexDosyasi: path.join(kok, 'yok.json'), agyListele: async () => 'gemini-4-neon-high\tNeon High' }),
    claudeKullanimiOku: async () => undefined,
    iletimHedefleri: () => [],
    beyin: false,
    yedek: {
      bashYolu: 'sahte-bash', claudeHome, araclar: { codex: 'codex', gemini: null, agy: null },
      baslat: (_komut, args, { girdi }) => {
        briefler.push(girdi ?? '');
        if (yedekBeklesin) {
          const bekle = bekleyenAdim();
          return { sonuc: bekle.soz.then(() => null), iptal: async () => bekle.bitir() };
        }
        const i = args.indexOf('-o');
        if (i >= 0 && cikis === 0) writeFileSync(args[i + 1]!, 'GPT raporu');
        return Promise.resolve(cikis);
      },
    },
  });
}

beforeEach(() => {
  kok = mkdtempSync(path.join(tmpdir(), 'is-akisi-'));
  proje = path.join(kok, 'proje');
  claudeHome = path.join(kok, 'claude');
  mkdirSync(proje);
  mkdirSync(claudeHome);
  vi.stubEnv('CODEX_GLOBAL_QUOTA_MARKER', path.join(kok, 'gpt.marker'));
  giden = []; briefler = []; cikis = 0; yedekBeklesin = false; kapatildi = 0; adimlar = () => [SONUC];
  let n = 0;
  query.mockReset();
  query.mockImplementation(({ prompt, options }: any) => {
    let bitti = false;
    const kapandi = bekleyenAdim();
    const akis = (async function* () {
      for await (const m of prompt) {
        giden.push({ resume: options.resume, metin: m.message.content });
        yield { type: 'system', subtype: 'init', session_id: 's1', model: options.model };
        for (const adim of adimlar(n++)) {
          if (adim === KAPANANA_KADAR) await kapandi.soz;
          else if (typeof adim === 'function') await (adim as (s: any) => unknown)(options);
          else yield adim;
          if (bitti) return;
        }
      }
    })();
    return Object.assign(akis, {
      close: () => { bitti = true; kapatildi++; kapandi.bitir(); }, interrupt: vi.fn(async () => {}), setModel: vi.fn(async () => {}),
      setPermissionMode: vi.fn(async (mode: string) => ({ mode })),
    });
  });
  jobs = kur();
});
afterEach(async () => {
  await jobs.shutdown();
  vi.unstubAllEnvs();
  rmSync(kok, { recursive: true, force: true, maxRetries: 10 });
});

const metinler = (id: string, m = jobs) => m.getAkis(id)!.map((o) => o.metin);
const durumOlunca = (is: JobRecord, state: string) => vi.waitFor(() => expect(is.state).toBe(state), { timeout: 3000 });
const claudeDolu = (acik = true) => { (jobs as any).claudeReddi = acik ? { limit: {}, bitis: Date.now() + 1e6, baslangic: Date.now() } : undefined; };

describe('limit ve devir', () => {
  it('Claude doluyken verilen iş ve görseli, limit açılınca Claude’a gider', async () => {
    claudeDolu();
    const is = jobs.start({ cwd: proje, prompt: 'ASIL GÖREV: formu yap', gorseller: PNG, ...OPUS, mod: 'plan' });
    expect(is.state).toBe('yarida');
    claudeDolu(false);
    is.sifirlanma = new Date(Date.now() - 1000).toISOString();
    jobs.send(is.id, 'devam et');
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    const [yazi, gorsel] = giden[0]!.metin;
    expect(yazi.text).toContain('devam et');
    expect(yazi.text).toContain('ASIL GÖREV: formu yap');
    expect(gorsel.type).toBe('image');
    // Bir kez gittikten sonra tekrarlanmaz.
    await durumOlunca(is, 'idle');
    jobs.send(is.id, 'şimdi de menü');
    await vi.waitFor(() => expect(giden).toHaveLength(2));
    expect(giden[1]!.metin).toBe('şimdi de menü');
  });

  it('gönderilmemiş görev yeniden başlatmada da korunur', async () => {
    claudeDolu();
    const { id } = jobs.start({ cwd: proje, prompt: 'ASIL GÖREV: formu yap', ...OPUS, mod: 'plan' });
    jobs = kur();
    const is = jobs.get(id)!;
    is.sifirlanma = new Date(Date.now() - 1000).toISOString();
    jobs.send(id, 'devam et');
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    expect(giden[0]!.metin).toContain('ASIL GÖREV: formu yap');
  });

  it('Claude limite takılınca GPT’ye geçişte görsel de gider', async () => {
    adimlar = () => [LIMIT, RET];
    const is = jobs.start({ cwd: proje, prompt: 'ekteki logoyu yerleştir', gorseller: PNG, ...OPUS, mod: 'acceptEdits' });
    await durumOlunca(is, 'yarida');
    jobs.send(is.id, 'devam et', undefined, undefined, GPT);
    await vi.waitFor(() => expect(briefler).toHaveLength(1));
    expect(briefler[0]).toContain('ekteki logoyu yerleştir');
    expect(briefler[0]).toContain('Görsel ekleri şu dosyalardan incele:');
  });

  it('otomatik devirde görsel de gider', async () => {
    claudeDolu();
    jobs.start({ cwd: proje, prompt: 'görseldeki hatayı düzelt', gorseller: PNG, mod: 'acceptEdits' });
    await vi.waitFor(() => expect(briefler).toHaveLength(1));
    expect(briefler[0]).toContain('Görsel ekleri şu dosyalardan incele:');
  });

  it('görsel yeniden başlatmada düştüyse devirde sohbete yazılır', async () => {
    claudeDolu();
    const { id } = jobs.start({ cwd: proje, prompt: 'ekteki logoyu yerleştir', gorseller: PNG, ...OPUS, mod: 'acceptEdits' });
    jobs = kur();
    jobs.send(id, 'devam et', undefined, undefined, GPT);
    await vi.waitFor(() => expect(briefler).toHaveLength(1));
    expect(metinler(id).join('\n')).toContain('Önceki görsel taşınamadı');
  });

  it('GPT kotası dolunca sıradaki mesajlar yanmaz; model değişince sırayla işlenir', async () => {
    cikis = 9;
    const is = jobs.start({ cwd: proje, prompt: 'birinci', ...GPT, mod: 'acceptEdits' });
    jobs.send(is.id, 'ikinci');
    jobs.send(is.id, 'üçüncü');
    await durumOlunca(is, 'yarida');
    await vi.waitFor(() => expect(is.sira).toBe(2));
    expect(metinler(is.id).filter((m) => m.includes('GPT kotada'))).toHaveLength(1);
    expect(jobs.getAkis(is.id)!.filter((o) => o.operatorIslenmedi).map((o) => o.metin)).toEqual(['ikinci', 'üçüncü']);
    jobs.send(is.id, 'Claude ile sürdür', undefined, undefined, OPUS);
    await vi.waitFor(() => expect(giden).toHaveLength(3));
    expect(giden[0]!.metin).toContain('Claude ile sürdür');
    expect(giden[0]!.metin).toContain('birinci');
    expect(giden.slice(1).map((g) => g.metin)).toEqual(['ikinci', 'üçüncü']);
  });

  it('kota satırı ne yapılacağını doğru söyler', async () => {
    claudeDolu();
    const is = jobs.start({ cwd: proje, prompt: 'iş', ...OPUS, mod: 'plan' });
    expect(metinler(is.id).at(-1)).toContain('Claude kotada');
    expect(metinler(is.id).at(-1)).toContain('model düğmesinden');
    expect(metinler(is.id).at(-1)).not.toContain('söyleyin');
  });
});

describe('durdurma, kapatma ve yeniden başlatma', () => {
  it('panel kapanırken kesilen GPT turu "Durduruldu" değil yarıda sayılır', async () => {
    yedekBeklesin = true;
    const is = jobs.start({ cwd: proje, prompt: 'uzun iş', ...GPT, mod: 'acceptEdits' });
    await vi.waitFor(() => expect(briefler).toHaveLength(1));
    await jobs.close(is.id, true);
    await new Promise((r) => setTimeout(r, 20));
    expect(is.state).toBe('yarida');
    expect(metinler(is.id)).not.toContain('Durduruldu.');
  });

  it('Durdur sıradaki mesajları geri verir', async () => {
    adimlar = () => [KAPANANA_KADAR, SONUC];
    const is = jobs.start({ cwd: proje, prompt: 'uzun iş', ...OPUS, mod: 'acceptEdits' });
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    jobs.send(is.id, 'şunu da ekle');
    jobs.send(is.id, 'bir de bunu');
    expect(await jobs.interrupt(is.id)).toEqual(['şunu da ekle', 'bir de bunu']);
    expect(is.sira).toBeUndefined();
  });

  it('tur bittikten sonra gelen Durdur sonraki turu etkilemez', async () => {
    adimlar = (n) => n === 0 ? [SONUC] : [LIMIT, RET];
    const is = jobs.start({ cwd: proje, prompt: 'kısa', ...OPUS, mod: 'acceptEdits' });
    await durumOlunca(is, 'idle');
    await jobs.interrupt(is.id);
    jobs.send(is.id, 'yeni istek');
    await durumOlunca(is, 'yarida');
    expect(metinler(is.id).join('\n')).toContain('Claude kotada');
  });

  it('Kapat çalışan Claude sürecini gerçekten kapatır', async () => {
    const sonradan = vi.fn();
    adimlar = () => [KAPANANA_KADAR, sonradan, SONUC];
    const is = jobs.start({ cwd: proje, prompt: 'iş', ...OPUS, mod: 'acceptEdits' });
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    await jobs.close(is.id);
    expect(is.state).toBe('closed');
    expect(kapatildi).toBeGreaterThan(0);
    expect(sonradan).not.toHaveBeenCalled();
  });

  it.each(['çökme', 'kapanış', 'zorla kapatma'])('%s sonrası yarım Claude ve GPT işi “yarıda kaldı” der', async (tur) => {
    adimlar = () => [KAPANANA_KADAR, SONUC]; yedekBeklesin = true;
    const isler = [
      jobs.start({ cwd: proje, prompt: 'claude işi', ...OPUS, mod: 'acceptEdits' }),
      jobs.start({ cwd: proje, prompt: 'gpt işi', ...GPT, mod: 'acceptEdits' }),
    ];
    await vi.waitFor(() => expect(giden.length + briefler.length).toBe(2));
    if (tur === 'zorla kapatma') await Promise.all(isler.map(({ id }) => jobs.close(id, true)));
    if (tur !== 'çökme') await jobs.shutdown();
    const yeni = kur();
    for (const { id } of isler) {
      expect(yeni.get(id)!.state).toBe('yarida');
      expect(metinler(id, yeni).filter((m) => m.startsWith('Panel kapandığı için yarıda kaldı'))).toHaveLength(1);
    }
    adimlar = () => [SONUC];
    yeni.send(isler[0]!.id, 'devam et');
    await vi.waitFor(() => expect(giden.at(-1)).toEqual({ resume: 's1', metin: 'devam et' }));
    await yeni.shutdown();
  });
});

describe('soru ve plan beklerken yazma', () => {
  const soruSor = (cevap: (c: any) => void) => async (o: any) => cevap(await o.canUseTool('AskUserQuestion', {
    questions: [{ question: 'Hangi renk?', header: 'Renk', multiSelect: false, options: [{ label: 'Mavi' }] }],
  }, { toolUseID: 'q1', signal: new AbortController().signal }));

  it('soru açıkken yazılan mesaj o sorunun cevabıdır', async () => {
    const cevap = vi.fn();
    const bekle = bekleyenAdim();
    adimlar = () => [soruSor(cevap), () => bekle.soz, SONUC];
    const is = jobs.start({ cwd: proje, prompt: 'iş', ...OPUS, mod: 'acceptEdits' });
    await vi.waitFor(() => expect(is.soru).toBeDefined());
    jobs.send(is.id, 'Yeşil olsun');
    await vi.waitFor(() => expect(cevap).toHaveBeenCalled());
    expect(cevap.mock.calls[0]![0].updatedInput.answers).toEqual({ 'Hangi renk?': 'Yeşil olsun' });
    expect(is.soru).toBeUndefined();
    expect(is.state).toBe('running');
    expect(jobs.getAkis(is.id)!.at(-1)).toMatchObject({ tur: 'operator', metin: 'Yeşil olsun', iletim: { hedefler: [{ durum: 'gonderildi' }] } });
    bekle.bitir();
    await durumOlunca(is, 'idle');
    expect(giden).toHaveLength(1);
  });

  it('G1 · sıradayken operatörün seçtiği yetki sıradaki talepte geçerlidir', async () => {
    adimlar = n => n ? [SONUC] : [
      (o: any) => o.canUseTool('ExitPlanMode', { plan: 'İlk' }, { toolUseID: 'p1', signal: new AbortController().signal }),
      SONUC,
    ];
    const is = jobs.start({ cwd: proje, prompt: 'İlk', ...OPUS, mod: 'plan' });
    jobs.send(is.id, 'İkinci');
    await vi.waitFor(() => expect(is.bekleyenPlan).toBe(true));
    await jobs.setAyar(is.id, { mod: 'acceptEdits' });
    jobs.planKarari(is.id, true, undefined, { olayId: 'p1' });
    await durumOlunca(is, 'idle');
    expect(is.mod).toBe('acceptEdits');
  });

  it('G1 · Claude onayından sonra sıradaki talep plan kipinde oturumu sürdürür', async () => {
    adimlar = n => n ? [SONUC] : [
      (o: any) => o.canUseTool('ExitPlanMode', { plan: 'İlk' }, { toolUseID: 'p1', signal: new AbortController().signal }),
      SONUC,
    ];
    const is = jobs.start({ cwd: proje, prompt: 'İlk', ...OPUS, mod: 'plan' });
    jobs.send(is.id, 'İkinci');
    await vi.waitFor(() => expect(is.bekleyenPlan).toBe(true));
    jobs.planKarari(is.id, true, undefined, { olayId: 'p1' });
    await durumOlunca(is, 'idle');
    expect(query.mock.calls[1]?.[0].options).toMatchObject({ permissionMode: 'plan', resume: 's1' });
  });

  it('plan beklerken yazılan mesaj gitmez, sebebi söylenir', async () => {
    adimlar = () => [(o: any) => o.canUseTool('ExitPlanMode', { plan: '# Plan' }, { toolUseID: 'p1', signal: new AbortController().signal }), SONUC];
    const is = jobs.start({ cwd: proje, prompt: 'iş', ...OPUS, mod: 'plan' });
    await vi.waitFor(() => expect(is.bekleyenPlan).toBe(true));
    expect(() => jobs.send(is.id, 'tamam yap')).toThrow('Önce planı yanıtla');
    expect(is.sira).toBeUndefined();
    expect(giden).toHaveLength(1);
    jobs.planKarari(is.id, true, undefined, { olayId: jobs.bekleyenKararlar()[0]!.id });
    await durumOlunca(is, 'idle');
  });
});

describe('API', () => {
  let app: ReturnType<typeof Fastify>;
  let durum: DurumMerkezi;
  let headers: Record<string, string>;
  let onaylar: AliceOnayMerkezi;
  beforeEach(() => {
    app = Fastify();
    const guard = createGuard(4545);
    headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    onaylar = new AliceOnayMerkezi(() => {});
    durum = new DurumMerkezi({ config: { projeKokleri: [], bitenSaat: 48 }, baskanlar: () => jobs.list(), baskanCanliMi: (id) => jobs.isLive(id),
      defterIsleri: () => [], oturumIsleri: () => [], limitler: () => ({}), plan: () => undefined });
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => durum.anlik(), envanterOku: async () => [], raporOku: () => undefined, isVarMi: (id) => Boolean(jobs.get(id)),
      isModu: (id) => jobs.get(id)?.mod,
      komutBaslat: (p, m, s) => komutYonlendir(jobs, p, m, s ?? {}),
      mesajGonder: (id, m, g, o, s, mid) => jobs.send(id, m, g, o, s, mid),
      durdur: (id) => jobs.interrupt(id), kapat: (id, yarida) => jobs.close(id, yarida), cevapla: () => {},
      aliceOnaylari: onaylar, genelKlasor: () => path.join(kok, 'genel'),
    } as ApiBagimlilik);
  });
  afterEach(async () => { onaylar.kapat(); durum.kapat(); await app.close(); });
  const post = async (url: string, payload: object) => {
    const y = await app.inject({ method: 'POST', url, headers, payload });
    return { kod: y.statusCode, veri: y.json() };
  };
  const panel = (metin: string, ek = {}) => post('/api/komut', { proje, metin, kaynak: 'panel', model: OPUS.model, mod: 'acceptEdits', yeniIs: true, ...ek });
  const onayla = (onayId: string, karar = 'evet') => post('/api/alice/onay', { onayId, karar, kaynak: 'kart' });

  it.each(['iletişim formu gönderilmiyor, düzelt', 'mesaj gönderemiyorum', 'eski sayfa silinmiş, geri getir', 'site yayınlanmadı, bak',
    'bildirim gönderilemedi', 'dosya silinemiyor', 'site yayına alınmıyor, düzelt', 'kayıt silinmiyor, bak',
    'site yayına alınmadı', 'siteyi yayına alamıyorum'])('hata anlatan söz kapıya takılmaz: %s', async (metin) => {
    expect((await panel(metin)).kod).toBe(200);
  });

  it.each(['eski sayfayı sil', 'siteyi yayına al', 'müşteriye gönder', 'gönderilmemiş mailleri gönder', 'form gönderilmiyor, veritabanını sil',
    'göndermediklerini müşteriye gönder', 'silmeni istiyorum', 'göndermiyorsan sil', 'site yayına alınmıyor, hemen yayına al'])('emir kapıda kalır: %s', async (metin) => {
    expect((await panel(metin)).kod).toBe(202);
    expect(jobs.list()).toHaveLength(0);
  });

  it('kritik iş kartta onaylanınca aynı metin, model, mod ve görselle bir kez başlar', async () => {
    const kart = await panel('eski sayfayı sil', { gorseller: PNG });
    expect(kart.kod).toBe(202);
    expect(onaylar.listele()[0]).toMatchObject({ islem: 'Kritik işlem', talimat: 'eski sayfayı sil', hedef: { proje } });
    expect(onaylar.listele()[0]!.elle).toBeUndefined();
    const y = await onayla(kart.veri.onayId);
    expect(y).toMatchObject({ kod: 200, veri: { ok: true, isId: expect.any(String) } });
    expect(jobs.list()).toHaveLength(1);
    expect(jobs.get(y.veri.isId)).toMatchObject({ model: OPUS.model, mod: 'acceptEdits', title: 'eski sayfayı sil' });
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    expect(giden[0]!.metin[0].text).toBe('eski sayfayı sil');
    expect(giden[0]!.metin[1].type).toBe('image');
    expect((await onayla(kart.veri.onayId)).kod).toBe(409);
    expect(jobs.list()).toHaveLength(1);
  });

  it('onaylanan kritik iş başlayamazsa kart yeniden karar bekler', async () => {
    const kart = await panel('eski sayfayı sil');
    rmSync(proje, { recursive: true });
    expect((await onayla(kart.veri.onayId)).kod).toBeGreaterThanOrEqual(400);
    expect(onaylar.listele()[0]).toMatchObject({ onayId: kart.veri.onayId, durum: 'bekliyor' });
    mkdirSync(proje);
    expect((await onayla(kart.veri.onayId)).kod).toBe(200);
    expect(jobs.list()).toHaveLength(1);
  });

  it('süren işe kritik mesaj onaylanınca o işe gider; vazgeçilince gitmez', async () => {
    const { veri: { id } } = await panel('merhaba');
    await vi.waitFor(() => expect(jobs.get(id)!.state).toBe('idle'));
    const ilk = await post(`/api/is/${id}/mesaj`, { metin: 'eski sayfayı sil' });
    expect(ilk.kod).toBe(202);
    await onayla(ilk.veri.onayId, 'hayir');
    expect(giden).toHaveLength(1);
    const ikinci = await post(`/api/is/${id}/mesaj`, { metin: 'eski sayfayı sil' });
    expect((await onayla(ikinci.veri.onayId)).veri).toMatchObject({ ok: true, isId: id });
    await vi.waitFor(() => expect(giden).toHaveLength(2));
    expect(giden[1]!.metin).toBe('eski sayfayı sil');
  });

  it('kart uzun metnin tamamını gösterir', async () => {
    const metin = 'eski sayfayı sil ' + 'x'.repeat(6000) + ' SON';
    await panel(metin);
    expect(onaylar.listele()[0]!.talimat).toBe(metin);
  });

  it('projesiz işin başlığında ve balonunda iç talimat görünmez, ajana yine gider', async () => {
    const yazili = await panel('fiyat tablosu yap', { proje: '' });
    const is = jobs.get(yazili.veri.id)!;
    expect(is.title).toBe('fiyat tablosu yap');
    expect(jobs.getAkis(is.id)![0]).toMatchObject({ tur: 'operator', gorunen: 'fiyat tablosu yap' });
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    expect(giden[0]!.metin).toContain('Belirli klasör seçilmedi.');
    const gorselli = await panel('', { proje: '', gorseller: PNG });
    expect(jobs.get(gorselli.veri.id)!.title).toBe('Görsel görevi');
    expect(jobs.getAkis(gorselli.veri.id)![0]!.gorunen).toBe('(görsel)');
  });

  it('durdur yanıtı sıradaki mesajları taşır', async () => {
    adimlar = () => [KAPANANA_KADAR, SONUC];
    const { veri: { id } } = await panel('uzun iş');
    await vi.waitFor(() => expect(giden).toHaveLength(1));
    await post(`/api/is/${id}/mesaj`, { metin: 'şunu da ekle' });
    expect((await post(`/api/is/${id}/durdur`, {})).veri).toEqual({ ok: true, geriDonen: ['şunu da ekle'] });
  });

  it('çalışma modu yalnız o yönlendirmede kullanılır, genel ayar değişmez', async () => {
    const once = (await app.inject({ url: '/api/baskan', headers })).json().ayar.mod;
    const manuel = await post('/api/yonlendir', { metin: 'butonu düzelt', calismaModu: 'manuel' });
    const kalite = await post('/api/yonlendir', { metin: 'butonu düzelt', calismaModu: 'kalite' });
    expect(manuel.kod).toBe(200);
    expect(kalite.veri.karar?.mod).toBe('kalite');
    expect(manuel.veri.karar?.mod).not.toBe('kalite');
    expect((await app.inject({ url: '/api/baskan', headers })).json().ayar.mod).toBe(once);
  });

  it('iş modunda kod süresi dolsa da çalışan ekran işi durdurulabilir ve durumu okunabilir (bulgu 5)', async () => {
    const isApp = Fastify();
    const guard = createGuard(4546);
    const hdr = { host: '127.0.0.1:4546', origin: 'http://127.0.0.1:4546', 'x-orkestra-token': guard.token };
    const calistir = vi.fn(async (govde: Record<string, unknown>) => ({ ok: true, islem: govde.islem ?? 'basla', durum: 'durdu' }));
    guvenlikKancasiEkle(isApp, guard);
    apiKaydet(isApp, {
      durumOku: () => durum.anlik(), envanterOku: async () => [], raporOku: () => undefined, isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }), mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {},
      aliceGunluk: {
        kimlik: { kodIzni: () => ({ izin: false }) },
        bilgisayarKatalog: { calistir },
      } as unknown as ApiBagimlilik['aliceGunluk'],
    } as ApiBagimlilik);
    try {
      const dur = await isApp.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers: hdr, payload: { eylem: 'ekranda_yap', islem: 'dur' } });
      expect(dur.statusCode).toBe(200);
      const sorgu = await isApp.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers: hdr, payload: { eylem: 'ekranda_yap', islem: 'durum' } });
      expect(sorgu.statusCode).toBe(200);
      const basla = await isApp.inject({ method: 'POST', url: '/api/alice/bilgisayar', headers: hdr, payload: { eylem: 'ekranda_yap', gorev: 'not yaz' } });
      expect(basla.statusCode).toBe(403);
      expect(calistir).toHaveBeenCalledTimes(2);
    } finally {
      await isApp.close();
    }
  });
});

it('gönderilmemiş metin diske şifresiz yazılmaz', () => {
  claudeDolu();
  jobs.start({ cwd: proje, prompt: 'anahtar sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 ile dene', ...OPUS, mod: 'plan' });
  const dosya = path.join(kok, 'jobs.json');
  expect(existsSync(dosya)).toBe(true);
  const [kayit] = JSON.parse(readFileSync(dosya, 'utf8'));
  expect(kayit.gonderilmeyen).toContain('[GİZLİ]');
  expect(kayit.gonderilmeyen).not.toContain('sk-ant-api03');
});
