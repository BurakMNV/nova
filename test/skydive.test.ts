import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUiHatasi, sifrePenceresiMi } from '../src/server/bilgisayar-ui.ts';
import { EkranGoreviServisi, planCoz, type EkranPlani } from '../src/server/ekran-gorevi.ts';
import { SkydiveMotoru, skydiveAcikMi, type MotorSureci } from '../src/server/skydive.ts';
import { skydiveApi } from '../src/server/skydive-api.ts';
// @ts-expect-error Tarayıcı modülü.
import { ekranGoreviKur } from '../public/ekran-gorevi.js';
// @ts-expect-error Tarayıcı modülü.
import { araciAc, pencereSec } from '../public/alice.js';

const temizlik: Array<() => void> = [];
afterEach(() => { for (const f of temizlik.splice(0).reverse()) f(); });
const gecici = () => {
  const k = mkdtempSync(path.join(os.tmpdir(), 'sky-'));
  temizlik.push(() => rmSync(k, { recursive: true, force: true }));
  return k;
};

/** motor.mjs'in konuştuğu iletiyle sahte süreç: fare ve klavyeye dokunmaz. */
function sahteSkydive(secenek: { onay?: 'ver' | 'red' | 'yok'; sonuc?: Record<string, unknown> } = {}) {
  const eylemler: Array<Array<Record<string, unknown>>> = [];
  const olaylar: string[] = [];
  let surec!: EventEmitter & { connected: boolean };
  let dilsiz = false;
  const onPencere = { baslik: 'Not Defteri', surec: 'notepad' };
  const baslat = vi.fn(() => {
    const s = Object.assign(new EventEmitter(), {
      connected: true,
      send(m: { id: number; komut: string; eylemler?: Array<Record<string, unknown>> }) {
        olaylar.push(m.komut);
        if (dilsiz) return true;
        if (m.komut === 'yap') eylemler.push(m.eylemler!);
        const y = m.komut === 'gozle' ? { tamam: true, mime: 'image/png', veri: 'iVBO', pencereler: [], ...onPencere } : m.komut === 'pencere' ? { tamam: true, ...onPencere } : m.komut === 'yap' ? { tamam: true, ...secenek.sonuc } : { tamam: true };
        setTimeout(() => s.emit('message', { id: m.id, ...y }), 1);
        return true;
      },
      disconnect() { s.connected = false; setTimeout(() => s.emit('exit', 0), 1); },
      kill: () => true,
    });
    surec = s;
    setTimeout(() => s.emit('message', { olay: 'hazir' }), 1);
    return s;
  });
  const motor = new SkydiveMotoru({ platform: 'win32', baslat: baslat as unknown as () => MotorSureci, zamanAsimiMs: 200 });
  const onaylar: string[] = [];
  const yap = motor.yap.bind(motor);
  motor.yap = async (e, amac, gerek, uygunMu) => {
    const faz = await yap(e, amac, gerek, uygunMu);
    if (gerek) {
      onaylar.push(amac);
      if (secenek.onay !== 'yok') setTimeout(() => motor.onayla(motor.bekleyenOnay()!.no, secenek.onay !== 'red'), 10);
    }
    return faz;
  };
  temizlik.push(() => motor.kapat());
  return { onPencere, motor, eylemler, olaylar, onaylar, baslat, esc: () => surec.emit('message', { olay: 'esc' }), cok: () => { surec.connected = false; surec.emit('exit', 1); }, sustur: () => { dilsiz = true; }, bagli: () => surec.connected };
}

const plan = (p: Partial<EkranPlani>) => planCoz(JSON.stringify({ kritik: false, hassas: false, ozet: '', ...p }));

function gorevKur(sky: ReturnType<typeof sahteSkydive>, planlar: Array<Partial<EkranPlani> | Error>, secenek: {
  pencere?: { baslik: string; surec: string };
  el?: (istek: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  ogeler?: unknown; kesildi?: boolean; acik?: boolean; onayMs?: number; panelMs?: number;
} = {}) {
  if (secenek.pencere) Object.assign(sky.onPencere, secenek.pencere);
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
    skydive: sky.motor, acikMi: () => secenek.acik !== false, planla, platform: 'win32', beklemeMs: 1, yoklamaMs: 3, onayMs: secenek.onayMs ?? 1000, panelMs: secenek.panelMs,
    calistir: async (istek) => {
      if (istek.eylem === 'incele') return { ok: true, ogeler: secenek.ogeler ?? [], kesildi: secenek.kesildi ?? false };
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

describe('gömülü motor', () => {
  it('iş istenince açılır, tek süreç kullanır, kapatınca kapanır ve yeniden açılabilir', async () => {
    const { motor, baslat, bagli } = sahteSkydive();
    expect(baslat).not.toHaveBeenCalled();
    expect(await Promise.all([motor.durum(), motor.durum()])).toEqual([{ hal: 'hazir', faz: 'idle' }, { hal: 'hazir', faz: 'idle' }]);
    expect(await motor.gozle()).toEqual({ mime: 'image/png', veri: 'iVBO', baslik: 'Not Defteri', surec: 'notepad', pencereler: [] });
    expect(baslat).toHaveBeenCalledTimes(1);
    motor.kapat();
    expect(bagli()).toBe(false);
    expect((await motor.durum()).hal).toBe('hazir');
    expect(baslat).toHaveBeenCalledTimes(2);
    expect((await new SkydiveMotoru({ platform: 'linux' }).durum()).hal).toBe('desteklenmiyor');
  });

  it('onay isteyen adım onaydan önce motora gitmez; eski kartın numarası yeni adımı onaylamaz', async () => {
    const { motor, eylemler } = sahteSkydive({ onay: 'yok' });
    expect(await motor.yap([{ name: 'click', x: 1, y: 2 }], 'ilk', true)).toBe('review');
    const eski = motor.bekleyenOnay()!.no;
    await expect(motor.yap([{ name: 'click', x: 3, y: 4 }], 'araya giren', false)).rejects.toMatchObject({ kod: 'skydive_mesgul' });
    expect(motor.onayla(eski, false)).toBe(true);
    await motor.yap([{ name: 'click', x: 5, y: 6 }], 'ikinci', true);
    expect(motor.onayla(eski, true)).toBe(false);
    await new Promise((c) => setTimeout(c, 10));
    expect(eylemler).toEqual([]);
    expect(motor.onayla(motor.bekleyenOnay()!.no, true)).toBe(true);
    await vi.waitFor(async () => expect((await motor.durum()).faz).toBe('done'));
    expect(eylemler).toEqual([[{ name: 'click', x: 5, y: 6 }]]);
  });

  it('motor çökerse ya da donarsa çağıran beklemez', async () => {
    const a = sahteSkydive();
    await a.motor.durum();
    a.sustur();
    const p = a.motor.gozle();
    await new Promise((c) => setTimeout(c, 5));
    a.cok();
    await expect(p).rejects.toMatchObject({ kod: 'skydive_acilmadi' });
    const b = sahteSkydive();
    await b.motor.durum();
    b.sustur();
    await expect(b.motor.gozle()).rejects.toMatchObject({ kod: 'skydive_acilmadi' });
    expect(b.bagli()).toBe(false);
  });

  it.runIf(process.platform === 'win32')('gerçek motor yalnız doğrulanan ön pencereyi PNG olarak verir ve Nova bırakınca çıkar', async () => {
    const motor = new SkydiveMotoru();
    temizlik.push(() => motor.kapat());
    expect((await motor.durum()).hal).toBe('hazir');
    if (!(await motor.pencere()).surec) {
      await expect(motor.gozle()).rejects.toMatchObject({ kod: 'skydive_goruntu_yok' });
      return;
    }
    const { mime, veri } = await motor.gozle();
    expect(mime).toBe('image/png');
    expect(await motor.pencere()).toEqual({ baslik: expect.any(String), surec: expect.any(String) });
    expect(Buffer.from(veri.slice(0, 12), 'base64').subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('ekranda_yap', () => {
  it('adıyla bulunan adımları Nova\'nın eliyle onaysız yapar, Türkçe metni bozmaz', async () => {
    const sky = sahteSkydive();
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

  it('adıyla bulunamayan öğeyi motor koordinatla yapar ([y, x] → x, y); her ham tıklamayı sorar', async () => {
    const sky = sahteSkydive();
    const g = gorevKur(sky, [
      { eylem: 'tikla', hedef: 'yeşil ikon', nokta: [250, 700], ozet: 'Yeşil ikona basıyorum' },
      { eylem: 'yaz', hedef: 'Ara', metin: 'çığ', nokta: [100, 500] },
      { eylem: 'kaydir', yon: 'asagi' },
      { eylem: 'bitti', ozet: 'Oldu.' },
    ], { el: bulunamadi });
    await g.servis.basla('yeşil ikona bas');
    await vi.waitFor(() => expect(g.servis.durum()!.durum).toBe('onay_bekliyor'), { interval: 1 });
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
    expect(sky.eylemler).toEqual([
      [{ name: 'click', x: 700, y: 250 }],
      [{ name: 'click', x: 500, y: 100 }, { name: 'type', text: 'çığ' }],
      [{ name: 'scroll', dy: 500 }],
    ]);
    expect(sky.onaylar).toEqual([expect.stringContaining('x=700, y=250'), expect.stringContaining('çığ')]);
  });

  it('kritik adım Nova\'nın elinden geçmez; her seferinde onay ister', async () => {
    for (const p of [
      { eylem: 'tikla', hedef: 'Gönder', nokta: [1, 2] }, { eylem: 'tikla', hedef: 'Abone ol', nokta: [1, 2] },
      { eylem: 'tus', tus: 'enter', kritik: true, ozet: 'Mesajı yolluyorum' },
    ] as Array<Partial<EkranPlani>>) {
      const sky = sahteSkydive();
      const g = gorevKur(sky, [p, { eylem: 'bitti', ozet: 'ok' }]);
      await g.servis.basla('mesajı yolla');
      await g.bitene();
      expect(g.istekler).toEqual([]);
      expect(sky.onaylar).toHaveLength(1);
    }
  });

  it('terminale yazmak hep onay ister', async () => {
    const sky = sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'yaz', hedef: 'Terminal', metin: 'dir' }, { eylem: 'bitti', ozet: 'ok' }], { pencere: { baslik: 'PowerShell', surec: 'WindowsTerminal' } });
    await g.servis.basla('klasörü listele');
    await g.bitene();
    expect(g.istekler).toEqual([]);
    expect(sky.eylemler[0]).toEqual([{ name: 'type', text: 'dir' }]);
    expect(sky.onaylar).toHaveLength(1);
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
      const sky = sahteSkydive();
      const g = gorevKur(sky, [p], secenek);
      await g.servis.basla('giriş yap');
      expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('Parola') });
      expect(sky.eylemler).toEqual([]);
    }
    const sky = sahteSkydive();
    await expect(gorevKur(sky, []).servis.basla('şifre: gizli123 yaz')).rejects.toMatchObject({ kod: 'hassas_veri' });
  });

  it('banka ya da ödeme sayfasında görüntü almadan durur', async () => {
    const sky = sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'bitti' }], { pencere: { baslik: 'Garanti BBVA İnternet - Chrome', surec: 'chrome' } });
    await g.servis.basla('bakiyeme bak');
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('Banka') });
    expect(g.planla).not.toHaveBeenCalled();
    expect(sky.olaylar).not.toContain('gozle');
  });

  it('Nova\'nın kendi onay kartına basmaz', async () => {
    for (const pencere of [{ baslik: 'Nova', surec: 'Nova' }, { baslik: 'Nova · Personal AI Assistant - Google Chrome', surec: 'chrome' }]) {
      const sky = sahteSkydive();
      const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'Onayla', nokta: [5, 5] }, { eylem: 'bitti', ozet: 'x' }], { pencere });
      await g.servis.basla('onayla');
      await g.bitene();
      expect(g.istekler).toEqual([]);
      expect(sky.eylemler).toEqual([]);
      expect(g.gecmisler).toHaveLength(0);
    }
  });

  it('iş izni kritik adımı kapsamaz: her kritik adım ayrıca sorulur, izin sonraki işe geçmez', async () => {
    const sky = sahteSkydive();
    const adimlar: Array<Partial<EkranPlani>> = [
      { eylem: 'tikla', hedef: 'ikon', nokta: [1, 1], ozet: 'sıradan 1' }, { eylem: 'tikla', hedef: 'ikon 2', nokta: [2, 2], ozet: 'sıradan 2' },
      { eylem: 'tikla', hedef: 'Sil', nokta: [3, 3], ozet: 'sil 1' }, { eylem: 'tikla', hedef: 'Gönder', nokta: [4, 4], ozet: 'gönder' }, { eylem: 'bitti', ozet: 'ok' },
    ];
    const g = gorevKur(sky, [...adimlar, adimlar[1]!, { eylem: 'bitti', ozet: 'ok' }], { el: bulunamadi });
    await g.servis.basla('bir iş yap');
    await g.bitene();
    expect(sky.onaylar).toHaveLength(4);
    await g.servis.basla('ikinci iş');
    await g.bitene();
    expect(sky.onaylar.at(-1)).toContain('x=2, y=2');
    expect(sky.onaylar).toHaveLength(5);
  });

  it('onay verilmezse, sen devralırsan, Esc\'e basarsan ya da onay hiç gelmezse durur ve motoru kapatır', async () => {
    for (const [secenek, mesaj, adim] of [[{ onay: 'red' }, 'Onaylamadın', 0], [{ sonuc: { tamam: false, kod: 'kullanici' } }, 'sen aldın', 1], [{ onay: 'yok' }, 'Onay gelmedi', 0]] as const) {
      const sky = sahteSkydive(secenek);
      const g = gorevKur(sky, [{ eylem: 'cift_tikla', hedef: 'dosya', nokta: [5, 5] }], { onayMs: 40 });
      await g.servis.basla('dosyayı aç');
      expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining(mesaj) });
      expect(sky.eylemler).toHaveLength(adim);
      expect(sky.bagli()).toBe(false);
      expect(g.servis.durum()!.onay).toBeUndefined();
    }
    const sky = sahteSkydive({ onay: 'yok' });
    const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'x', nokta: [5, 5] }], { el: bulunamadi });
    await g.servis.basla('tıkla');
    await vi.waitFor(() => expect(g.servis.durum()!.onay).toMatchObject({ tekSefer: true }), { interval: 1 });
    sky.esc();
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: 'Durdurdum.' });
    expect(sky.eylemler).toEqual([]);
  });

  it('"dur" onay beklerken de düşünürken de işi hemen keser; ardından yeni iş başlar', async () => {
    const sky = sahteSkydive({ onay: 'yok' });
    const g = gorevKur(sky, [{ eylem: 'sag_tikla', hedef: 'dosya', nokta: [5, 5] }], { onayMs: 5000 });
    await g.servis.basla('dosyaya sağ tıkla');
    await vi.waitFor(() => expect(g.servis.durum()!.durum).toBe('onay_bekliyor'), { interval: 1 });
    await expect(g.servis.basla('başka iş yap')).rejects.toMatchObject({ kod: 'gorev_suruyor' });
    expect(await g.servis.dur()).toMatchObject({ durum: 'durdu', mesaj: 'Durdurdum.' });
    expect(sky.bagli()).toBe(false);
    expect(await g.servis.basla('yeniden dene')).toMatchObject({ durum: 'calisiyor' });
    await g.servis.dur();
  });

  it('motor açılırken gelen "dur" beklemez; hemen yeni iş başlayabilir', async () => {
    const sky = sahteSkydive();
    sky.baslat.mockImplementationOnce(() => Object.assign(new EventEmitter(), { connected: true, send: () => true, disconnect() {}, kill: () => true }) as never);
    const g = gorevKur(sky, [{ eylem: 'bitti', ozet: 'ok' }]);
    const ilk = g.servis.basla('bir iş yap').catch((h: unknown) => h);
    expect(await g.servis.dur()).toMatchObject({ durum: 'durdu' });
    expect(await ilk).toMatchObject({ kod: 'durduruldu' });
    await g.servis.basla('ikinci iş');
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
  });

  it('önde şifre dosyası varsa görüntü almadan ve tuşa basmadan durur', async () => {
    for (const ad of ['Şifrelerim.txt, Not Defteri', 'bu da sfreler.txt', 'passwrd.txt', 'KeePass']) expect(sifrePenceresiMi(ad)).toBe(true);
    for (const ad of ['Adsız, Not Defteri', 'Yeni Metin Belgesi.txt']) expect(sifrePenceresiMi(ad)).toBe(false);
    const sky = sahteSkydive();
    const gozle = vi.spyOn(sky.motor, 'gozle');
    const g = gorevKur(sky, [{ eylem: 'bitti' }], { pencere: { baslik: 'Şifrelerim.txt, Not Defteri', surec: 'Notepad' } });
    await g.servis.basla('not yaz');
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('şifre') });
    expect(gozle).not.toHaveBeenCalled();
    expect(g.istekler).toEqual([]);
  });

  it('onay beklerken sayfa bankaya geçerse onaylansa bile basmaz', async () => {
    const sky = sahteSkydive({ onay: 'yok' });
    const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'Sepeti onayla', nokta: [5, 5], kritik: true }], { pencere: { baslik: 'Mağaza - Chrome', surec: 'chrome' } });
    await g.servis.basla('sepeti onayla');
    await vi.waitFor(() => expect(g.servis.durum()!.durum).toBe('onay_bekliyor'), { interval: 1 });
    sky.onPencere.baslik = 'Garanti BBVA 3D Secure ödeme - Chrome';
    expect(sky.motor.onayla(g.servis.durum()!.onay!.no, true)).toBe(true);
    expect(await g.bitene()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('Banka') });
    expect(sky.eylemler).toEqual([]);
  });

  it('yapıştırma yapmaz; özeti gönderme olan Enter onay ister; yarım taranan pencereye motorla yazmaz', async () => {
    const a = gorevKur(sahteSkydive(), [{ eylem: 'tus', tus: 'ctrl+v' }, { eylem: 'bitti', ozet: 'ok' }]);
    await a.servis.basla('yapıştır');
    await a.bitene();
    expect(a.istekler).toEqual([]);
    expect(a.gecmisler[1]![0]).toContain('izin yok');
    const sky = sahteSkydive();
    const b = gorevKur(sky, [{ eylem: 'tus', tus: 'enter', ozet: 'Mesajı gönder' }, { eylem: 'bitti', ozet: 'ok' }]);
    await b.servis.basla('yolla');
    await b.bitene();
    expect(b.istekler).toEqual([]);
    expect(sky.onaylar).toHaveLength(1);
    const uzun = sahteSkydive();
    const c = gorevKur(uzun, [{ eylem: 'yaz', hedef: 'kutu', metin: 'abc', nokta: [1, 1] }, { eylem: 'bitti', ozet: 'ok' }], { el: bulunamadi, kesildi: true });
    await c.servis.basla('yaz bakalım');
    await c.bitene();
    expect(uzun.eylemler).toEqual([]);
    expect(c.gecmisler[1]![0]).toContain('kalabalık');
  });

  it('panel ve kart artık durumu sormuyorsa iş arkada sürmez', async () => {
    const sky = sahteSkydive();
    const g = gorevKur(sky, [{ eylem: 'bekle' }], { panelMs: 30 });
    await g.servis.basla('bir iş yap');
    await vi.waitFor(() => expect(sky.bagli()).toBe(false), { interval: 5 });
    expect(g.servis.durum()).toMatchObject({ durum: 'durdu', mesaj: expect.stringContaining('paneli kapandı') });
  });

  it('aynı anda gelen iki istekten yalnız biri başlar', async () => {
    const g = gorevKur(sahteSkydive(), [{ eylem: 'bekle' }]);
    const sonuc = await Promise.allSettled([g.servis.basla('bir iş'), g.servis.basla('iki iş')]);
    expect(sonuc.map((s) => s.status).sort()).toEqual(['fulfilled', 'rejected']);
    await g.servis.dur();
  });

  it('ayar kapalıysa motoru açmadan, motor açılamıyorsa anlaşılır nedenle başlamaz', async () => {
    const sky = sahteSkydive();
    await expect(gorevKur(sky, [], { acik: false }).servis.basla('bir iş yap')).rejects.toMatchObject({ kod: 'skydive_kapali' });
    expect(sky.baslat).not.toHaveBeenCalled();
    sky.baslat.mockImplementationOnce(() => {
      const s = Object.assign(new EventEmitter(), { connected: false, send: () => true, disconnect() {}, kill: () => true });
      setTimeout(() => s.emit('exit', 1), 1);
      return s;
    });
    const g = gorevKur(sky, [{ eylem: 'bitti', ozet: 'ok' }]);
    await expect(g.servis.basla('bir iş yap')).rejects.toMatchObject({ kod: 'skydive_acilmadi' });
    expect(g.servis.durum()).toBeUndefined();
    await g.servis.basla('bir iş yap');
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
  });

  it('sonucu belirsiz tıklamayı ikinci elle tekrarlamaz; ekran değişmezse motor dener, sonra bırakır', async () => {
    const sky = sahteSkydive();
    const el = vi.fn(() => { throw new BilgisayarUiHatasi(504, 'x', 'zaman_asimi'); });
    const g = gorevKur(sky, [{ eylem: 'tikla', hedef: 'Aç', nokta: [5, 5] }], { el });
    await g.servis.basla('aç');
    expect(await g.bitene()).toMatchObject({ durum: 'hata', mesaj: expect.stringContaining('takıldım') });
    expect(g.gecmisler[1]![0]).toContain('belli değil');
    expect(el).toHaveBeenCalledTimes(1);
    expect(sky.eylemler).toHaveLength(1);
  });

  it('Gemini bozuk yanıt verirse yeniden sorar, kota dolarsa söyler', async () => {
    const g = gorevKur(sahteSkydive(), [new Error('bozuk'), new Error('bozuk'), { eylem: 'bitti', ozet: 'ok' }]);
    await g.servis.basla('bir iş yap');
    expect(await g.bitene()).toMatchObject({ durum: 'bitti' });
    const k = gorevKur(sahteSkydive(), [new Error('429 RESOURCE_EXHAUSTED key=AIzaSyA-gizli')]);
    await k.servis.basla('bir iş yap');
    expect(await k.bitene()).toMatchObject({ durum: 'hata', mesaj: 'Gemini kotası doldu, ekrandaki işi durdurdum.' });
    expect(() => planCoz('{"eylem":"komut_calistir"}')).toThrow();
    expect(planCoz('```json\n{"eylem":"tikla","hedef":"A","nokta":[1,2,3]}\n```')).toMatchObject({ eylem: 'tikla', nokta: undefined, kritik: false });
  });
});

describe('katalog, panel ve ayar', () => {
  it('yaz ve tikla pencere adı unutulsa da az önce açılan uygulamaya gider', () => {
    const acilan = { ad: 'notepad', an: 1000 };
    expect(pencereSec({ pencere: ' Word ', ad: 'x' }, acilan, 2000)).toBe('Word');
    expect(pencereSec({ ad: 'notepad', metin: 'a' }, undefined, 2000)).toBe('notepad');
    expect(pencereSec({ metin: 'a' }, acilan, 2000)).toBe('notepad');
    expect(pencereSec({ metin: 'a' }, acilan, 200_000)).toBe('');
  });

  it('ekranda_yap katalogdan başlar, okunur, durur; eski tıklama yolu aynı kalır', async () => {
    const sky = sahteSkydive();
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
    expect(soyle.mock.calls.flat()).toEqual(['Ekrandaki adım için onayını bekliyorum.', 'Spotify çalıyor.']);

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
    const sky = sahteSkydive();
    await app.register(skydiveApi, { skydive: sky.motor, ekranGorevi: { dur }, configDosyasi: dosya, platform: 'win32' });
    expect((await app.inject('/api/skydive/durum')).json()).toMatchObject({ acik: false, destekleniyor: true });
    expect((await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: true } })).json()).toEqual({ acik: true });
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toEqual({ port: 4545, skydive: { acik: true } });
    expect(skydiveAcikMi(dosya)).toBe(true);
    expect(dur).not.toHaveBeenCalled();
    await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: false } });
    expect(skydiveAcikMi(dosya)).toBe(false);
    expect(dur).toHaveBeenCalledTimes(1);
    expect((await app.inject({ method: 'POST', url: '/api/skydive/ayar', payload: { acik: 'evet' } })).statusCode).toBe(400);
    const onay = (payload: Record<string, unknown>, remoteAddress = '127.0.0.1') => app.inject({ method: 'POST', url: '/api/skydive/onay', payload, remoteAddress });
    expect((await onay({ no: 1, kabul: true })).statusCode).toBe(409);
    const onayla = vi.spyOn(sky.motor, 'onayla').mockReturnValue(true);
    expect((await onay({ no: 1, kabul: true }, '100.64.0.5')).statusCode).toBe(403);
    expect(onayla).not.toHaveBeenCalled();
    expect((await onay({ no: 1, kabul: true })).json()).toEqual({ ok: true });
  });
});
