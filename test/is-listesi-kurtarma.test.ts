import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DurumMerkezi } from '../src/server/durum.ts';
import { JobManager } from '../src/server/runner/jobs.ts';

let dir: string;
const ac = () => new JobManager(dir, () => {}, () => {}, { beyin: false });
const dosya = (ad = 'jobs.json') => path.join(dir, ad);
const is = (id: string, ek = {}) => ({ id, cwd: dir, title: 'Görev ' + id, createdAt: '2026-12-30T10:00:00.000Z', state: 'idle', ajan: 'claude', model: 'claude-opus-5-6', mod: 'plan', sessionId: 's-' + id, etkinlik: [], ...ek });
const kimlikler = (m: JobManager) => m.list().map((j) => j.id).sort();
const bozuklar = () => readdirSync(dir).filter((ad) => ad.includes('bozuk'));

beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'is-listesi-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('yarım kalan iş listesi', () => {
  it.each([
    ['yarım', (ham: string) => ham.slice(0, -20)],
    ['boş', () => ''],
    ['sıfır dolu', (ham: string) => '\0'.repeat(ham.length)],
    ['liste değil', () => '{}'],
  ])('%s dosyada son sağlam liste yüklenir, bozuk dosya yanına alınır, panele söylenir', (_ad, boz) => {
    writeFileSync(dosya(), JSON.stringify([is('a'), is('b')]));
    expect(ac().listeUyarisi()).toBeUndefined();
    const bozukMetin = boz(readFileSync(dosya(), 'utf8'));
    writeFileSync(dosya(), bozukMetin);
    const yeni = ac();
    expect(kimlikler(yeni)).toEqual(['a', 'b']);
    expect(yeni.get('a')!.sessionId).toBe('s-a');
    expect(bozuklar()).toHaveLength(1);
    expect(readFileSync(dosya(bozuklar()[0]), 'utf8')).toBe(bozukMetin);
    expect(JSON.parse(readFileSync(dosya(), 'utf8'))).toHaveLength(2);
    const uyari = yeni.listeUyarisi()!;
    expect(uyari.metin).toContain('son sağlam');
    const durum = new DurumMerkezi({ config: { projeKokleri: [], bitenSaat: 48 }, baskanlar: () => yeni.list(), baskanCanliMi: () => false,
      defterIsleri: () => [], oturumIsleri: () => [], limitler: () => ({}), plan: () => undefined, listeUyarisi: () => yeni.listeUyarisi() });
    expect(durum.anlik().uyarilar).toContainEqual(uyari);
    durum.kapat();
    // Kurtarılan liste sağlamdır: sonraki açılış yeniden uyarmaz, yeni bozuk kopya çıkmaz.
    expect(ac().listeUyarisi()).toBeUndefined();
    expect(bozuklar()).toHaveLength(1);
  });

  it('dosya kaybolduysa da yedekten döner; ilk kurulumda uyarı yoktur', () => {
    expect(ac().listeUyarisi()).toBeUndefined();
    writeFileSync(dosya(), JSON.stringify([is('a')]));
    ac();
    rmSync(dosya());
    const yeni = ac();
    expect(kimlikler(yeni)).toEqual(['a']);
    expect(yeni.listeUyarisi()).toBeDefined();
    expect(bozuklar()).toHaveLength(0);
  });

  it('yedek de yoksa boş açılır ama bozuk dosya durur ve söylenir', () => {
    writeFileSync(dosya(), '[{"id":"a"');
    const yeni = ac();
    expect(yeni.list()).toEqual([]);
    expect(yeni.listeUyarisi()!.metin).toContain('sağlam yedek yok');
    expect(readFileSync(dosya(bozuklar()[0]), 'utf8')).toBe('[{"id":"a"');
  });

  it('yedek duruyor ama okunamıyorsa boş liste onun üstüne yazılmaz', () => {
    writeFileSync(dosya(), '[{"id":"a"');
    writeFileSync(dosya('jobs.yedek.json'), '[{"id":"a","cwd":"x"');
    expect(ac().list()).toEqual([]);
    const sakli = readdirSync(dir).filter((ad) => ad.startsWith('jobs.yedek.json.okunamadi'));
    expect(sakli).toHaveLength(1);
    expect(readFileSync(dosya(sakli[0]), 'utf8')).toBe('[{"id":"a","cwd":"x"');
    // Kopyası da alınamıyorsa yedeğe hiç dokunulmaz.
    rmSync(dosya('jobs.yedek.json'), { force: true });
    mkdirSync(dosya('jobs.yedek.json'));
    writeFileSync(dosya(), 'bozuk');
    expect(ac().list()).toEqual([]);
  });

  it('limitteyken yarıda kesilen iş sırası olsa da yarıda görünür', () => {
    writeFileSync(dosya(), JSON.stringify([is('a', { state: 'running', limitte: true, sifirlanma: '2099-01-01T00:00:00.000Z', kuyruk: [{ metin: 'sıradaki' }] })]));
    expect(ac().get('a')).toMatchObject({ state: 'yarida', sira: 1 });
  });

  it('yedek yeni işi ve oturum kimliğini hemen içerir, bozuk yedek sağlam listeyi etkilemez', () => {
    writeFileSync(dosya(), JSON.stringify([is('a')]));
    const m = ac();
    const ic = m as unknown as { jobs: Map<string, unknown>; patch(j: unknown, d: object): void };
    ic.patch(is('b', { sessionId: undefined }), {});
    ic.patch(m.get('b'), { sessionId: 'yeni-oturum' });
    writeFileSync(dosya(), 'x');
    const yeni = ac();
    expect(yeni.get('b')!.sessionId).toBe('yeni-oturum');
    writeFileSync(dosya('jobs.yedek.json'), 'bozuk');
    const son = ac();
    expect(kimlikler(son)).toEqual(['a', 'b']);
    expect(son.listeUyarisi()).toBeUndefined();
    expect(existsSync(dosya('jobs.yedek.json')) && JSON.parse(readFileSync(dosya('jobs.yedek.json'), 'utf8'))).toHaveLength(2);
  });
});
