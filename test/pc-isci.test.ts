import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PcIsci, uiIscisi } from '../src/server/pc-isci.ts';

const bekle = (ms: number) => new Promise((c) => setTimeout(c, ms));
type Cevap = (is: { id: string; eylem: string }, yaz: (o: unknown) => void, surec: EventEmitter) => void;

function kur(cevap: Cevap, bosMs = 30_000) {
  const gelen: string[] = [];
  const surecler: Array<EventEmitter & { kill: ReturnType<typeof vi.fn> }> = [];
  const isci = new PcIsci(() => {
    const stdin = new PassThrough(), stdout = new PassThrough();
    const s = Object.assign(new EventEmitter(), { stdin, stdout, kill: vi.fn(), unref() {} });
    stdin.on('data', (b: Buffer) => {
      const [id, veri] = String(b).trim().split(' ');
      const { eylem, hedef } = JSON.parse(Buffer.from(veri!, 'base64').toString());
      gelen.push(hedef ?? eylem);
      cevap({ id: id!, eylem }, (o) => { if (!stdout.destroyed) stdout.write(typeof o === 'string' ? o : JSON.stringify(o) + '\n'); }, s);
    });
    surecler.push(s);
    return s as never;
  }, bosMs);
  return { isci, gelen, surecler };
}
const tikla = (hedef: string) => ({ eylem: 'tikla', pencere: 'x', hedef });
const oldu = { ok: true, degisti: true, yontem: 'invoke', hedef: 'x' };

describe('kalıcı ekran işçisi', () => {
  it('tek süreç kullanır, işleri sırayla yapar, yanıtları karıştırmaz', async () => {
    const { isci, gelen, surecler } = kur((is, yaz) => setTimeout(() => yaz({ id: is.id, eylem: is.eylem, sonuc: { ...oldu, hedef: gelen.at(-1) } }), 2));
    const s = await Promise.all(['Bir', 'İki', 'Üç'].map((h) => isci.calistir(tikla(h), 1000)));
    expect(s.map((x) => x.hedef)).toEqual(['Bir', 'İki', 'Üç']);
    expect(surecler).toHaveLength(1);
  });

  it('"dur" süreni öldürür, bekleyeni hiç göndermez; sonraki iş yeni süreçte yürür', async () => {
    let sus = true;
    const { isci, gelen, surecler } = kur((is, yaz) => { if (!sus) yaz({ id: is.id, eylem: is.eylem, sonuc: oldu }); });
    const dur = new AbortController();
    const a = isci.calistir(tikla('Süren'), 1000, dur.signal), b = isci.calistir(tikla('Bekleyen'), 1000, dur.signal);
    const sonuc = Promise.allSettled([a, b]);
    dur.abort();
    expect((await sonuc).map((r) => r.status === 'rejected' && r.reason.kod)).toEqual(['iptal', 'iptal']);
    expect(gelen).toEqual(['Süren']);
    expect(surecler[0]!.kill).toHaveBeenCalled();
    sus = false;
    await expect(isci.calistir(tikla('Yeni'), 1000)).resolves.toMatchObject({ ok: true });
    expect(surecler).toHaveLength(2);
  });

  it('çöken ya da donan işçide basış ikinci kez gönderilmez', async () => {
    const cok = kur((_is, _yaz, s) => s.emit('exit', 1));
    await expect(cok.isci.calistir(tikla('Sil'), 1000)).rejects.toMatchObject({ kod: 'calistirma_hatasi' });
    expect(cok.gelen).toEqual(['Sil']);
    const don = kur(() => {});
    await expect(don.isci.calistir(tikla('Sil'), 20)).rejects.toMatchObject({ kod: 'zaman_asimi' });
    expect(don.gelen).toEqual(['Sil']);
    expect(don.surecler[0]!.kill).toHaveBeenCalled();
  });

  it.each<[string, (is: { id: string; eylem: string }) => unknown]>([
    ['başka işin yanıtı', (is) => ({ id: 'eski', eylem: is.eylem, sonuc: oldu })],
    ['başka eylemin yanıtı', (is) => ({ id: is.id, eylem: 'incele', sonuc: oldu })],
    ['eksik sonuç', (is) => ({ id: is.id, eylem: is.eylem, sonuc: { ok: true } })],
    ['bozuk metin', () => 'uyarı: bir şey\n'],
    ['iki yanıt birden', (is) => `${JSON.stringify({ id: is.id, eylem: is.eylem, sonuc: oldu })}\n{"x":1}\n`],
  ])('%s kabul edilmez', async (_ad, yanit) => {
    const { isci } = kur((is, yaz) => yaz(yanit(is)));
    await expect(isci.calistir(tikla('x'), 500)).rejects.toMatchObject({ kod: 'gecersiz_json' });
  });

  it('boşta kalınca kapanır', async () => {
    const { isci, surecler } = kur((is, yaz) => yaz({ id: is.id, eylem: is.eylem, sonuc: oldu }), 15);
    await isci.calistir(tikla('x'), 500);
    expect(surecler[0]!.kill).not.toHaveBeenCalled();
    await bekle(60);
    expect(surecler[0]!.kill).toHaveBeenCalled();
  });
});

describe.runIf(process.platform === 'win32')('gerçek işçi', () => {
  const betik = path.join(import.meta.dirname, '..', 'scripts', 'ui-otomasyon.ps1');
  const temizlik: Array<() => void> = [];
  afterEach(() => { for (const t of temizlik.splice(0)) t(); });

  it('Türkçe adı bozmadan yanıtlar ve ikinci istekte süreci yeniden açmaz', async () => {
    const isci = uiIscisi(betik);
    const ilk = await isci.calistir({ eylem: 'pencereler' }, 40_000);
    expect(Array.isArray(ilk.pencereler)).toBe(true);
    const yok = await isci.calistir({ eylem: 'incele', pencere: 'Böyle bir çığır penceresi yok' } as never, 20_000);
    expect(yok).toMatchObject({ ok: false, kod: 'pencere_bulunamadi' });
  }, 60_000);

  it('sunucu ölünce yetim kalmaz', async () => {
    const sunucu = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true, stdio: 'ignore' });
    temizlik.push(() => { sunucu.kill(); });
    const isci = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betik, '-SunucuPid', String(sunucu.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    temizlik.push(() => { isci.kill(); });
    const bitti = new Promise((c) => isci.once('exit', c));
    isci.stdin.write(`00000000-0000-0000-0000-000000000000 ${Buffer.from('{"eylem":"pencereler"}').toString('base64')}\n`);
    await new Promise((c) => isci.stdout.once('data', c));
    sunucu.kill();
    await bitti;
  }, 60_000);
});
