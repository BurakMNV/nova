import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUiHatasi } from '../src/server/bilgisayar-ui.ts';
import { EkranGoreviServisi, planCoz, type EkranPlani } from '../src/server/ekran-gorevi.ts';
import { SkydiveKoprusu, skydiveAcikMi } from '../src/server/skydive.ts';
import { skydiveApi } from '../src/server/skydive-api.ts';
// @ts-expect-error Tarayıcı modülü.
import { ekranGoreviKur } from '../public/ekran-gorevi.js';
// @ts-expect-error Tarayıcı modülü.
import { araciAc } from '../public/alice.js';

const temizlik: Array<() => void> = [];
afterEach(() => { for (const f of temizlik.splice(0).reverse()) f(); });
const gecici = () => {
  const k = mkdtempSync(path.join(os.tmpdir(), 'sky-'));
  temizlik.push(() => rmSync(k, { recursive: true, force: true }));
  return k;
};
const BELIRTEC = 'b'.repeat(64);

/** Skydive v0.6.6 köprüsünün konuştuğu protokol (desktop/bridge.mjs): Bearer + oturum başlığı, /v1/status, observe, act, stop. */
async function sahteSkydive(secenek: { onay?: 'ver' | 'red' | 'yok' | 'devral'; http?: boolean; kayit?: Record<string, unknown> } = {}) {
  const klasor = path.join(gecici(), 'mcp');
  mkdirSync(klasor);
  const d = { sharing: true, guide: false, dryRun: false, phase: 'idle' } as Record<string, unknown>;
  const eylemler: Array<{ actions: Array<Record<string, unknown>>; goal: string }> = [];
  const olaylar: string[] = [];
  let dilsiz = false;
  const sunucu: Server = createServer(async (req, res) => {
    if (dilsiz) return;
    const yolla = (kod: number, veri: unknown) => { res.writeHead(kod, { 'content-type': 'application/json' }); res.end(JSON.stringify(veri)); };
    if (req.headers.authorization !== `Bearer ${BELIRTEC}` || (!secenek.http && req.headers['x-skydive-session'] !== 'oturum-kimligi-0001')) return yolla(401, { error: 'x' });
    let ham = '';
    for await (const p of req) ham += p;
    olaylar.push(String(req.url));
    if (req.url === '/v1/status') return yolla(200, { ok: true, ...d });
    if (req.url === '/v1/observe') return yolla(200, { ok: true, image: 'data:image/jpeg;base64,/9j/4AAQ' });
    if (req.url === '/v1/stop') { d.phase = 'idle'; return yolla(200, { ok: true }); }
    const govde = JSON.parse(ham) as (typeof eylemler)[number];
    eylemler.push(govde);
    if (govde.actions.every((a) => a.name === 'scroll')) {
      d.phase = 'running';
      setTimeout(() => { d.phase = 'done'; }, 5);
    } else {
      d.phase = 'review';
      if (secenek.onay !== 'yok') setTimeout(() => { d.phase = secenek.onay === 'red' ? 'idle' : secenek.onay === 'devral' ? 'paused' : 'done'; }, 15);
    }
    return yolla(200, { ok: true, state: { phase: d.phase } });
  });
  // Windows dosya yolunda soket açamaz; Skydive orada adlandırılmış kanal kullanır.
  const win = process.platform === 'win32';
  const socketPath = win ? `\\\\.\\pipe\\open-skydive-${randomUUID()}` : path.join(klasor, 's-0001.sock');
  await new Promise<void>((coz, red) => { sunucu.once('error', red); if (secenek.http) sunucu.listen(0, '127.0.0.1', coz); else sunucu.listen(socketPath, coz); });
  temizlik.push(() => { sunucu.closeAllConnections(); sunucu.close(); });
  const adres = secenek.http ? { port: (sunucu.address() as { port: number }).port }
    : { version: 2, transport: 'ipc', socketPath, sessionId: 'oturum-kimligi-0001' };
  const kopruYaz = (ek: Record<string, unknown> = {}) => writeFileSync(path.join(klasor, 'bridge.json'),
    JSON.stringify({ pid: process.pid, token: BELIRTEC, startedAt: new Date().toISOString(), ...adres, ...secenek.kayit, ...ek }));
  kopruYaz();
  const kopru = new SkydiveKoprusu({ platform: win ? 'win32' : 'linux', klasor, exe: path.join(klasor, 'yok.exe'), zamanAsimiMs: 200 });
  return { kopru, d, eylemler, olaylar, klasor, kopruYaz, sustur: () => { dilsiz = true; } };
}

const plan = (p: Partial<EkranPlani>) => planCoz(JSON.stringify({ kritik: false, hassas: false, ozet: '', ...p }));

function gorevKur(sky: Awaited<ReturnType<typeof sahteSkydive>>, planlar: Array<Partial<EkranPlani> | Error>, secenek: {
  pencere?: { baslik: string; surec: string };
  el?: (istek: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  ogeler?: unknown; acik?: boolean; onayMs?: number;
} = {}) {
  const istekler: Array<Record<string, unknown>> = [];
  const gecmisler: string[][] = [];
  let sira = 0;
  const planla = vi.fn(async ({ gecmis }: { gecmis: readonly string[] }) => {
    gecmisler.push([...gecmis]);
    const p = planlar[Math.min(sira++, planlar.length - 1)]!;
    if (p instanceof Error) throw p;
    return plan(p);
  });
  const servis = new EkranGoreviServisi({
    skydive: sky.kopru, acikMi: () => secenek.acik !== false, planla, platform: 'win32', beklemeMs: 1, yoklamaMs: 3, onayMs: secenek.onayMs ?? 1000,
    calistir: async (istek) => {
      if (istek.eylem === 'pencereler') return { ok: true, pencereler: [{ ...(secenek.pencere ?? { baslik: 'Not Defteri', surec: 'notepad' }), onPlanda: true }] };
      if (istek.eylem === 'incele') return { ok: true, ogeler: secenek.ogeler ?? [] };
      istekler.push(istek);
      return await (secenek.el ?? (() => ({ ok: true })))(istek);
    },
  });
  const bitene = async () => {
    await vi.waitFor(() => { expect(['bitti', 'soru', 'durdu', 'hata']).toContain(servis.durum()?.durum); }, { timeout: 3000, interval: 3 });
    return servis.durum()!;
  };
  return { servis, planla, istekler, gecmisler, bitene };
}
const bulunamadi = () => { throw new BilgisayarUiHatasi(404, 'yok', 'hedef_bulunamadi'); };

describe('Skydive köprüsü', () => {
  it('özel kanalı ve eski sürümün 127.0.0.1 portunu konuşur', async () => {
    for (const http of [false, true]) {
      const { kopru } = await sahteSkydive({ http });
      expect(await kopru.durum()).toEqual({ hal: 'hazir', faz: 'idle' });
      expect(await kopru.gozle()).toEqual({ mime: 'image/jpeg', veri: '/9j/4AAQ' });
    }
  });

  it('kurulu değil, köprü kapalı, kapanmış süreç, süresi dolmuş kayıt ve yanıt vermeme ayrılır', async () => {
    const bos = gecici();
    expect(await new SkydiveKoprusu({ klasor: path.join(bos, 'mcp'), exe: path.join(bos, 'yok.exe') }).durum()).toEqual({ hal: 'kurulu_degil' });
    writeFileSync(path.join(bos, 'Open Skydive.exe'), '');
    expect(await new SkydiveKoprusu({ klasor: path.join(bos, 'mcp'), exe: path.join(bos, 'Open Skydive.exe') }).durum()).toEqual({ hal: 'kopru_kapali' });
    const sky = await sahteSkydive();
    sky.kopruYaz({ pid: 2 ** 30 });
    expect((await sky.kopru.durum()).hal).toBe('kopru_kapali');
    sky.kopruYaz({ expiresAt: '2020-01-01T00:00:00Z' });
    expect((await sky.kopru.durum()).hal).toBe('kopru_kapali');
    sky.kopruYaz();
    sky.sustur();
    expect((await sky.kopru.durum()).hal).toBe('ulasilamiyor');
  });

  it('paylaşım yok, Guide only, prova ve meşgul halleri bildirilir', async () => {
    const { kopru, d } = await sahteSkydive();
    for (const [degisen, hal] of [[{ sharing: false }, 'paylasim_yok'], [{ suspended: true }, 'paylasim_yok'], [{ guide: true }, 'yalniz_isaret'], [{ dryRun: true }, 'prova'], [{ phase: 'review' }, 'mesgul']] as const) {
      const onceki = { ...d };
      Object.assign(d, degisen);
      expect((await kopru.durum()).hal).toBe(hal);
      for (const k of Object.keys(d)) delete d[k];
      Object.assign(d, onceki);
    }
  });

  it('belirteci yalnız Skydive kanalına yollar: Windows\'ta başka kanal adı kabul edilmez', async () => {
    const klasor = gecici();
    const yaz = (socketPath: string) => writeFileSync(path.join(klasor, 'bridge.json'),
      JSON.stringify({ transport: 'ipc', pid: process.pid, token: BELIRTEC, sessionId: 'oturum-kimligi-0001', socketPath }));
    const kopru = new SkydiveKoprusu({ platform: 'win32', klasor, exe: path.join(klasor, 'yok.exe') });
    yaz('\\\\.\\pipe\\baska-kanal-123456');
    expect((await kopru.durum()).hal).toBe('kopru_kapali');
    yaz('\\\\sunucu\\pipe\\open-skydive-abcdef123456-0123456789abcdef');
    expect((await kopru.durum()).hal).toBe('kopru_kapali');
    yaz('\\\\.\\pipe\\open-skydive-abcdef123456-0123456789abcdef');
    expect((await kopru.durum()).hal).toBe('ulasilamiyor'); // kanal adı geçerli, dinleyen yok
  });
});

describe('ekranda_yap', () => {
  it('adıyla bulunan adımları Nova\'nın eliyle onaysız yapar, Türkçe metni bozmaz', async () => {
    const sky = await sahteSkydive();
    const g = gorevKur(sky, [
      { eylem: 'uygulama_ac', ad: 'not defteri' },
      { eylem: 'tikla', hedef: 'Yeni sekme', nokta: [10, 20] },
      { eylem: 'yaz', hedef: 'Metin düzenleyici', metin: 'İşçi ğüşıöç ÇÖŞ' },
      { eylem: 'tus', tus: 'Ctrl + S' },
      { eylem: 'bitti', ozet: 'Notu yazdım.' },
    ]);
    expect(await g.servis.basla('not defterini aç, yaz')).toMatchObject({ durum: 'calisiyor' });
    expect(await g.bitene()).toMatchObject({ durum: 'bitti', adim: 4, mesaj: 'Notu yazdım.' });
    expect(g.istekler).toEqual([
      { eylem: 'uygulama_ac', ad: 'not defteri' },
      { eylem: 'tikla', pencere: 'Not Defteri', hedef: 'Yeni sekme' },
      { eylem: 'yaz', pencere: 'Not Defteri', hedef: 'Metin düzenleyici', metin: 'İşçi ğüşıöç ÇÖŞ' },
      { eylem: 'tus', pencere: 'Not Defteri', kisayol: 'ctrl+s' },
    ]);
    expect(sky.eylemler).toEqual([]);
    expect(g.gecmisler.at(-1)).toHaveLength(4);
  });

  it('adıyla bulunamayan öğeyi Skydive koordinatla yapar ([y, x] → x, y) ve onayı bekler', async () => {
    const sky = await sahteSkydive();
    const g = gorevKur(sky, [
      { eylem: 'tikla', hedef: 'yeşil ikon', nokta: [250, 700], ozet: 'Yeşil ikona basıyorum' },
      { eylem: 'yaz', hedef: 'Ara', metin: 'çığ', nokta: [100, 500] },
      { eylem: 'kaydir', yon: 'asagi' },
      { eylem: 'bitti', ozet: 'Oldu.' },
    ], { el: bulunamadi });
    await g.servis.basla('yeşil ikona bas');
    await vi.waitFor(() => expect(g.servis.durum()!.durum).toBe('onay_bekliyor'), { interval: 1 });
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
    expect(sky.eylemler.map((e) => e.actions)).toEqual([
      [{ name: 'click', x: 700, y: 250 }],
      [{ name: 'click', x: 500, y: 100 }, { name: 'type', text: 'çığ' }],
      [{ name: 'scroll', dy: 500 }],
    ]);
    expect(sky.eylemler[0]!.goal).toBe('Nova · Yeşil ikona basıyorum');
  });

  it('kritik adım Nova\'nın elinden geçmez; Skydive\'a kapatılamayan onay notuyla gider', async () => {
    for (const p of [
      { eylem: 'tikla', hedef: 'Gönder', nokta: [1, 2] }, { eylem: 'tikla', hedef: 'Abone ol', nokta: [1, 2] },
      { eylem: 'tus', tus: 'enter', kritik: true, ozet: 'Mesajı yolluyorum' },
    ] as Array<Partial<EkranPlani>>) {
      const sky = await sahteSkydive();
      const g = gorevKur(sky, [p, { eylem: 'bitti', ozet: 'ok' }]);
      await g.servis.basla('mesajı yolla');
      await g.bitene();
      expect(g.istekler).toEqual([]);
      expect(sky.eylemler[0]!.actions[0]!.review).toMatch(/^Nova · /);
    }
  });

  it('terminale yazmak hep onay ister', async () => {
    const sky = await sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'yaz', hedef: 'Terminal', metin: 'dir' }, { eylem: 'bitti', ozet: 'ok' }], { pencere: { baslik: 'PowerShell', surec: 'WindowsTerminal' } });
    await g.servis.basla('klasörü listele');
    await g.bitene();
    expect(g.istekler).toEqual([]);
    expect(sky.eylemler[0]!.actions).toEqual([{ name: 'type', text: 'dir', review: expect.any(String) }]);
  });

  it('parola, kart ve kod alanına iki yoldan da yazmaz', async () => {
    const durumlar: Array<[Partial<EkranPlani>, Parameters<typeof gorevKur>[2]]> = [
      [{ eylem: 'yaz', hedef: 'Şifre', metin: 'abc' }, {}],
      [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc', hassas: true }, {}],
      [{ eylem: 'yaz', hedef: 'Not', metin: 'kart 4242 4242 4242 4242' }, {}],
      [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc' }, { el: () => { throw new BilgisayarUiHatasi(403, 'x', 'parola_reddedildi'); } }],
      [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc' }, { el: bulunamadi, ogeler: [{ tip: 'Edit', ad: '', parola: true }] }],
      [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc' }, { el: bulunamadi, ogeler: [{ tip: 'Edit', ad: 'Kart numarası' }] }],
      [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc' }, { el: bulunamadi, ogeler: 'okunamadı' }],
    ];
    for (const [p, secenek] of durumlar) {
      const sky = await sahteSkydive();
      const g = gorevKur(sky, [p], secenek);
      await g.servis.basla('giriş yap');
      expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('Parola') });
      expect(sky.eylemler).toEqual([]);
    }
    const sky = await sahteSkydive();
    await expect(gorevKur(sky, []).servis.basla('şifre: gizli123 yaz')).rejects.toMatchObject({ kod: 'hassas_veri' });
  });

  it('banka ya da ödeme sayfasında görüntü almadan durur', async () => {
    const sky = await sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'bitti' }], { pencere: { baslik: 'Garanti BBVA İnternet - Chrome', surec: 'chrome' } });
    await g.servis.basla('bakiyeme bak');
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('Banka') });
    expect(g.planla).not.toHaveBeenCalled();
    expect(sky.olaylar).not.toContain('/v1/observe');
  });

  it('Nova\'nın onay kartına ya da Skydive\'ın onay düğmesine basmaz', async () => {
    for (const pencere of [{ baslik: 'Nova', surec: 'Nova' }, { baslik: 'Open Skydive', surec: 'Open Skydive' }, { baslik: 'Nova · Personal AI Assistant - Google Chrome', surec: 'chrome' }]) {
      const sky = await sahteSkydive();
      const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'Onayla', nokta: [5, 5] }, { eylem: 'bitti', ozet: 'x' }], { pencere });
      await g.servis.basla('onayla');
      await g.bitene();
      expect(g.istekler).toEqual([]);
      expect(sky.eylemler).toEqual([]);
      expect(g.gecmisler[1]![0]).toContain('yapılmadı');
    }
  });

  it('onay verilmezse, sen devralırsan ya da onay hiç gelmezse durur ve arkada iş bırakmaz', async () => {
    for (const [onay, mesaj] of [['red', 'onaylanmadı'], ['devral', 'sen aldın'], ['yok', 'onayı gelmedi']] as const) {
      const sky = await sahteSkydive({ onay });
      const g = gorevKur(sky, [{ eylem: 'cift_tikla', hedef: 'dosya', nokta: [5, 5] }], { onayMs: 40 });
      await g.servis.basla('dosyayı aç');
      expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining(mesaj) });
      expect(sky.eylemler).toHaveLength(1);
      expect(sky.olaylar.at(-1)).toBe('/v1/stop');
    }
  });

  it('"dur" onay beklerken de düşünürken de işi hemen keser; ardından yeni iş başlar', async () => {
    const sky = await sahteSkydive({ onay: 'yok' });
    const g = gorevKur(sky, [{ eylem: 'sag_tikla', hedef: 'dosya', nokta: [5, 5] }], { onayMs: 5000 });
    await g.servis.basla('dosyaya sağ tıkla');
    await vi.waitFor(() => expect(g.servis.durum()!.durum).toBe('onay_bekliyor'), { interval: 1 });
    await expect(g.servis.basla('başka iş yap')).rejects.toMatchObject({ kod: 'gorev_suruyor' });
    expect(await g.servis.dur()).toMatchObject({ durum: 'durdu', mesaj: 'Durdurdum.' });
    expect(sky.d.phase).toBe('idle');
    expect(await g.servis.basla('yeniden dene')).toMatchObject({ durum: 'calisiyor' });
    await g.servis.dur();
  });

  it('aynı anda gelen iki istekten yalnız biri başlar', async () => {
    const g = gorevKur(await sahteSkydive(), [{ eylem: 'bekle' }]);
    const sonuc = await Promise.allSettled([g.servis.basla('bir iş'), g.servis.basla('iki iş')]);
    expect(sonuc.map((s) => s.status).sort()).toEqual(['fulfilled', 'rejected']);
    await g.servis.dur();
  });

  it('bağlantı kapalı, Skydive yok ya da hazır değilse anlaşılır nedenle başlamaz', async () => {
    const sky = await sahteSkydive();
    await expect(gorevKur(sky, [], { acik: false }).servis.basla('bir iş yap')).rejects.toMatchObject({ kod: 'skydive_kapali' });
    sky.d.guide = true;
    const g = gorevKur(sky, [{ eylem: 'bitti', ozet: 'ok' }]);
    await expect(g.servis.basla('bir iş yap')).rejects.toMatchObject({ kod: 'skydive_yalniz_isaret', message: expect.stringContaining('Guide only') });
    expect(g.servis.durum()).toBeUndefined();
    sky.d.guide = false;
    await g.servis.basla('bir iş yap');
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
    rmSync(path.join(sky.klasor, 'bridge.json'));
    await expect(g.servis.basla('bir iş yap')).rejects.toMatchObject({ kod: 'skydive_kopru_kapali' });
  });

  it('iş sürerken paylaşım kapanırsa ya da Skydive donarsa durur', async () => {
    const sky = await sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'A' }], { el: () => { sky.d.sharing = false; return { ok: true }; } });
    await g.servis.basla('tıkla dur');
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('paylaşmıyor') });
    const donan = await sahteSkydive();
    const h = gorevKur(donan, [{ eylem: 'tikla', hedef: 'A' }], { el: () => { donan.sustur(); return { ok: true }; } });
    await h.servis.basla('tıkla dur');
    expect(await h.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('yanıt vermiyor') });
  });

  it('sonucu belirsiz tıklamayı ikinci elle tekrarlamaz; ekran değişmezse Skydive dener, sonra bırakır', async () => {
    const sky = await sahteSkydive();
    const el = vi.fn(() => { throw new BilgisayarUiHatasi(504, 'x', 'zaman_asimi'); });
    const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'Aç', nokta: [5, 5] }], { el });
    await g.servis.basla('aç');
    expect(await g.bitene()).toMatchObject({ durum: 'hata', mesaj: expect.stringContaining('takıldım') });
    expect(g.gecmisler[1]![0]).toContain('belli değil');
    expect(el).toHaveBeenCalledTimes(1);
    expect(sky.eylemler).toHaveLength(1);
  });

  it('Gemini bozuk yanıt verirse yeniden sorar, kota dolarsa söyler', async () => {
    const g = gorevKur(await sahteSkydive(), [new Error('bozuk'), new Error('bozuk'), { eylem: 'bitti', ozet: 'ok' }]);
    await g.servis.basla('bir iş yap');
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
    const k = gorevKur(await sahteSkydive(), [new Error('429 RESOURCE_EXHAUSTED key=AIzaSyA-gizli')]);
    await k.servis.basla('bir iş yap');
    expect(await k.bitene()).toMatchObject({ durum: 'hata', mesaj: 'Gemini kotası doldu, ekrandaki işi durdurdum.' });
    expect(() => planCoz('{"eylem":"komut_calistir"}')).toThrow();
    expect(planCoz('```json\n{"eylem":"tikla","hedef":"A","nokta":[1,2,3]}\n```')).toMatchObject({ eylem: 'tikla', nokta: undefined, kritik: false });
  });
});

describe('katalog, panel ve ayar', () => {
  it('ekranda_yap katalogdan başlar, okunur, durur; eski tıklama yolu Skydive\'sız aynı kalır', async () => {
    const sky = await sahteSkydive();
    const { servis } = gorevKur(sky, [{ eylem: 'bekle' }]);
    const katalog = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async () => ({ ok: true }), ekranGorevi: () => servis });
    expect(await katalog.calistir({ eylem: 'ekranda_yap', islem: 'durum' })).toMatchObject({ durum: 'yok' });
    await expect(katalog.calistir({ eylem: 'ekranda_yap' })).rejects.toMatchObject({ kod: 'gecersiz_parametre' });
    const b = await katalog.calistir({ eylem: 'ekranda_yap', gorev: 'spotify aç, çal' });
    expect(b).toMatchObject({ ok: true, durum: 'calisiyor', mesaj: expect.stringContaining('henüz bitmedi') });
    expect(await katalog.calistir({ eylem: 'ekranda_yap', islem: 'dur' })).toMatchObject({ gorevId: b.gorevId, durum: 'durdu' });
    await expect(new BilgisayarKatalogServisi({ platform: 'win32' }).calistir({ eylem: 'ekranda_yap', gorev: 'bir iş' })).rejects.toMatchObject({ kod: 'ekran_gorevi_yok' });
    expect(araciAc('bilgisayar', { eylem: 'ekranda_yap', gorev: 'x', onay: true })).toEqual({ ad: 'bilgisayar_katalog', args: { eylem: 'ekranda_yap', gorev: 'x' } });
    expect(araciAc('bilgisayar', { eylem: 'tikla', pencere: 'P', hedef: 'H' }).ad).toBe('bilgisayar_tikla');
  });

  it('panel onayı bir kez söyler, sonucu bir kez bildirir ve dur isteğini iletir', async () => {
    const soyle = vi.fn();
    const cevaplar = [
      { gorevId: 'a', durum: 'calisiyor', mesaj: '1' }, { gorevId: 'a', durum: 'onay_bekliyor', mesaj: '2' }, { gorevId: 'a', durum: 'calisiyor', mesaj: '3' },
      { gorevId: 'a', durum: 'onay_bekliyor', mesaj: '4' }, { gorevId: 'a', durum: 'bitti', mesaj: 'Spotify çalıyor.' },
    ];
    const g = ekranGoreviKur({ istek: async () => cevaplar.shift(), soyle, doc: undefined, aralikMs: 1 });
    g.basladi({ gorevId: 'a', durum: 'calisiyor' });
    expect(g.calisiyor()).toBe(true);
    await vi.waitFor(() => expect(g.calisiyor()).toBe(false));
    expect(soyle.mock.calls.flat()).toEqual(['Skydive onayını bekliyorum.', 'Spotify çalıyor.']);

    const istek = vi.fn(async (_yol: string, govde: { islem: string }) => ({ gorevId: 'b', durum: govde.islem === 'dur' ? 'durdu' : 'calisiyor', mesaj: 'Durdurdum.' }));
    const h = ekranGoreviKur({ istek, soyle, doc: undefined, aralikMs: 1 });
    await h.dur();
    expect(istek).not.toHaveBeenCalled();
    h.basladi({ gorevId: 'b', durum: 'calisiyor' });
    await h.dur();
    expect(h.calisiyor()).toBe(false);
    expect(soyle.mock.calls.flat().filter((m) => m === 'Durdurdum.')).toHaveLength(1);

    const doc = new EventTarget();
    const esc = (timeStamp: number) => doc.dispatchEvent(Object.defineProperties(new Event('keydown'), { key: { value: 'Escape' }, timeStamp: { value: timeStamp } }));
    const e = ekranGoreviKur({ istek, soyle, doc, aralikMs: 1000 });
    e.basladi({ gorevId: 'b', durum: 'calisiyor' });
    esc(0); esc(3000);
    expect(e.calisiyor()).toBe(true);
    esc(3500);
    await vi.waitFor(() => expect(e.calisiyor()).toBe(false));
  });

  it('ayar varsayılan kapalıdır, config.json\'un gerisini korur; kapatınca süren iş durur', async () => {
    const dosya = path.join(gecici(), 'config.json');
    writeFileSync(dosya, JSON.stringify({ port: 4545 }));
    const dur = vi.fn(async () => undefined);
    const app = Fastify();
    const sky = await sahteSkydive();
    await app.register(skydiveApi, { skydive: sky.kopru, ekranGorevi: { dur }, configDosyasi: dosya, platform: 'win32' });
    expect((await app.inject('/api/skydive/durum')).json()).toMatchObject({ acik: false, destekleniyor: true, hal: 'hazir' });
    expect(JSON.stringify((await app.inject('/api/skydive/durum')).json())).not.toContain(BELIRTEC);
    expect((await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: true } })).json()).toEqual({ acik: true });
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toEqual({ port: 4545, skydive: { acik: true } });
    expect(skydiveAcikMi(dosya)).toBe(true);
    expect(dur).not.toHaveBeenCalled();
    await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: false } });
    expect(skydiveAcikMi(dosya)).toBe(false);
    expect(dur).toHaveBeenCalledTimes(1);
    expect((await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: 'evet' } })).statusCode).toBe(400);
  });
});
