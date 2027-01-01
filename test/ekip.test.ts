import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Durum } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle, type ApiBagimlilik, type KomutSecenekleri } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import {
  anahtarBicimiGecerli, baglamBlogu, baglamDogrula, BaglamPaketleri, ekipDurumu, eksikBaglanti, envAnahtarYaz,
  isciBlogu, SAGLAYICILAR, type EkipDurumu, type Saglayici,
} from '../src/server/ekip.ts';
import { BAGLI_AJAN_YOK, yedekCalistir, type YedekSurecBaslat } from '../src/server/runner/yedek.ts';

const silinecek: string[] = [];
const gecici = (onek: string) => { const k = mkdtempSync(path.join(os.tmpdir(), onek)); silinecek.push(k); return k; };
afterEach(() => { for (const k of silinecek.splice(0)) rmSync(k, { recursive: true, force: true, maxRetries: 10 }); });

/** Bağlantı matrisi: her sağlayıcı bağlı ya da değil (2^3 = 8 durum). */
function durumYap(bagli: readonly Saglayici[]): EkipDurumu {
  const satir = (b: boolean) => ({ cli: b, giris: b, anahtar: false, bagli: b });
  return { claude: satir(bagli.includes('claude')), gpt: satir(bagli.includes('gpt')), gemini: satir(bagli.includes('gemini')), ses: false };
}
const tumAltKumeler: Saglayici[][] = [[], ['claude'], ['gpt'], ['gemini'], ['claude', 'gpt'], ['claude', 'gemini'], ['gpt', 'gemini'], ['claude', 'gpt', 'gemini']];

describe('ekip durumu tespiti', () => {
  it('Windows giriş kontrolü boşluk ve & içeren .cmd yolunda DEP0190 üretmez', async () => {
    if (process.platform !== 'win32') return;
    const ev = gecici('ekip & test-');
    const yol = path.join(ev, 'deneme.cmd');
    writeFileSync(yol, '@echo off\r\nif "%~1 %~2"=="login status" exit /b 0\r\nexit /b 1\r\n');
    const uyari = vi.spyOn(process, 'emitWarning');
    try {
      const sonuc = await ekipDurumu({ env: {}, ev, araclar: { codex: yol } });
      expect(sonuc.gpt.giris).toBe(true);
      expect(JSON.stringify(uyari.mock.calls)).not.toContain('DEP0190');
    } finally { uyari.mockRestore(); }
  });
  it('abonelik girişi ya da API anahtarı bağlı sayılır; değer asla dönmez', async () => {
    const ev = gecici('ekip-ev-');
    const hic = await ekipDurumu({ env: {}, ev, araclar: { claude: null, codex: null, gemini: null, agy: null } });
    expect(hic.gpt.bagli || hic.gemini.bagli || hic.claude.bagli).toBe(false);

    mkdirSync(path.join(ev, '.claude'));
    writeFileSync(path.join(ev, '.claude', '.credentials.json'), '{}');
    const abonelik = await ekipDurumu({
      env: {}, ev, araclar: { claude: null, codex: 'codex', gemini: null, agy: 'agy' }, codexGiris: async () => true,
    });
    expect(abonelik.claude).toMatchObject({ bagli: true, giris: true });
    expect(abonelik.gpt).toMatchObject({ bagli: true, cli: true });
    expect(abonelik.gemini).toMatchObject({ bagli: true, arac: 'agy' });
    const ikisi = await ekipDurumu({ env: {}, ev, araclar: { claude: null, codex: null, gemini: 'gemini', agy: 'agy' } });
    expect(ikisi.gemini).toMatchObject({ bagli: true, arac: 'agy' });

    const anahtar = await ekipDurumu({
      env: { OPENAI_API_KEY: 'sk-gizli', GEMINI_API_KEY: 'AIza-gizli' }, ev: gecici('ekip-ev2-'),
      araclar: { claude: null, codex: null, gemini: null, agy: null },
    });
    expect(anahtar.gpt).toMatchObject({ bagli: false, anahtar: true, cli: false });
    expect(anahtar.gemini.bagli).toBe(false);
    expect(anahtar.ses).toBe(true);
    expect(JSON.stringify(anahtar)).not.toMatch(/gizli/);
  });

  it('matris: eksik lider ya da işçi için tek cümle ve en yakın bağlı sağlayıcı', () => {
    for (const bagli of tumAltKumeler) {
      const durum = durumYap(bagli);
      for (const istenen of SAGLAYICILAR) {
        const sonuc = eksikBaglanti(istenen, durum);
        if (bagli.includes(istenen)) { expect(sonuc).toBeUndefined(); continue; }
        expect(sonuc?.hata.split(/[.!?](\s|$)/).filter((p) => p.trim()).length).toBe(1);
        if (!bagli.length) { expect(sonuc?.oneri).toBeUndefined(); continue; }
        expect(bagli).toContain(sonuc?.oneri);
      }
    }
    expect(eksikBaglanti('gpt', durumYap(['claude', 'gemini']))?.oneri).toBe('claude');
    expect(eksikBaglanti('gemini', durumYap(['claude', 'gpt']))?.oneri).toBe('gpt');
  });
});

describe('işçi bloğu ve bağlam', () => {
  it('betik varsa betik, yoksa doğrudan CLI', () => {
    const home = gecici('ekip-home-');
    expect(isciBlogu([], 'C:\\p', home)).toBe('');
    const yok = isciBlogu(['gpt', 'gemini'], 'C:\\p', home);
    expect(yok).toContain('codex exec');
    expect(yok).toContain('gemini --approval-mode auto_edit');
    mkdirSync(path.join(home, 'skills/codex-fleet/scripts'), { recursive: true });
    writeFileSync(path.join(home, 'skills/codex-fleet/scripts/run-codex-lane.sh'), '');
    expect(isciBlogu(['gpt'], 'C:\\p', home)).toContain('run-codex-lane.sh');
    const agy = durumYap(['gemini']); agy.gemini.arac = 'agy';
    expect(isciBlogu(['gemini'], 'C:\\p', home, agy)).toContain('agy -p');
  });

  it('yol, klasör ve URL kabul; gizli dosya, göreli yol ve olmayan yol reddedilir', () => {
    const k = gecici('ekip-baglam-');
    writeFileSync(path.join(k, 'notlar.md'), 'x');
    writeFileSync(path.join(k, '.env'), 'X=1');
    const s = baglamDogrula([path.join(k, 'notlar.md'), k, 'https://ornek.com/a', path.join(k, '.env'), 'goreli.md',
      path.join(k, 'yok.md'), path.join(k, 'id_rsa'), path.join(k, '.ssh', 'config')]);
    expect(s.gecerli).toEqual([path.join(k, 'notlar.md'), k, 'https://ornek.com/a']);
    expect(s.reddedilen.map((r) => r.neden)).toEqual(['gizli bilgi içerebilir', 'tam yol gerekli', 'bulunamadı', 'gizli bilgi içerebilir', 'gizli bilgi içerebilir']);
    expect(baglamBlogu(s.gecerli).split('\n')[0]).toBe('Bağlam: önce bunları oku');
  });

  it('adlı bağlam paketi data altında saklanır, gizli dosyalı paket kaydedilmez', async () => {
    const k = gecici('ekip-paket-');
    const p = new BaglamPaketleri(path.join(k, 'data', 'baglam-paketleri.json'));
    writeFileSync(path.join(k, 'a.md'), 'a');
    expect((await p.kaydet('site', [path.join(k, 'a.md')])).reddedilen).toEqual([]);
    expect((await p.kaydet('kotu', [path.join(k, '.env')])).reddedilen).toHaveLength(1);
    expect(await p.oku()).toEqual({ site: [path.join(k, 'a.md')] });
    expect(await p.sil('site')).toBe(true);
  });

  it('.env yazımı diğer satırları korur, anahtar biçimi denetlenir', async () => {
    const k = gecici('ekip-env-');
    const dosya = path.join(k, '.env');
    writeFileSync(dosya, 'PORT=1\nGEMINI_API_KEY=eski\n');
    await envAnahtarYaz(dosya, 'GEMINI_API_KEY', 'yeni');
    await envAnahtarYaz(dosya, 'OPENAI_API_KEY', 'sk-x');
    expect(readFileSync(dosya, 'utf8')).toBe('PORT=1\nGEMINI_API_KEY=yeni\nOPENAI_API_KEY=sk-x\n');
    await expect(envAnahtarYaz(dosya, 'A', 'x\nB=2')).rejects.toThrow();
    expect(anahtarBicimiGecerli('claude', 'sk-\x61nt-' + 'a'.repeat(30))).toBe(true);
    expect(anahtarBicimiGecerli('gpt', 'merhaba')).toBe(false);
    expect(anahtarBicimiGecerli('gemini', 'AIza' + 'b'.repeat(35))).toBe(true);
  });
});

describe('işçi mekanizması: sahte CLI ile lider × işçi × bağlantı', () => {
  function kur() {
    const kok = gecici('ekip-yedek-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    const claudeHome = path.join(kok, 'claude');
    mkdirSync(proje); mkdirSync(claudeHome);
    return { data, proje, claudeHome };
  }
  const raporlu = (metin: string): YedekSurecBaslat => vi.fn(async (_k, _a, s) => {
    if (s.ciktiDosyasi) writeFileSync(s.ciktiDosyasi, metin);
    return 0;
  });

  it('Gemini lider, betik yok: gemini CLI brief stdin ile çalışır, rapor stdout', async () => {
    const { data, proje, claudeHome } = kur();
    const baslat = raporlu('DURUM: tamam');
    const sonuc = await yedekCalistir(data, { id: 'g1', cwd: proje, mesaj: 'özetle', dogrudan: { ajan: 'gemini', model: 'gemini-4-pro' } }, () => {},
      { baslat, claudeHome, beyin: false, araclar: { codex: null, gemini: 'gemini.cmd', agy: null } });
    expect(sonuc).toMatchObject({ ajan: 'Gemini', cikis: 0, rapor: 'DURUM: tamam' });
    const [komut, args, s] = vi.mocked(baslat).mock.calls[0]!;
    expect(komut).toBe('gemini.cmd');
    expect(args).toEqual(['--approval-mode', 'auto_edit', '-m', 'gemini-4-pro']);
    expect(s.girdi).toContain('özetle');
  });

  it('Gemini model alanındaki kabuk karakterlerini komut satırına taşımaz', async () => {
    const { data, proje, claudeHome } = kur();
    const baslat = raporlu('ok');
    await yedekCalistir(data, {
      id: 'guvenli-model', cwd: proje, mesaj: 'özetle',
      dogrudan: { ajan: 'gemini', model: 'gemini-pro&example' },
    }, () => {}, {
      baslat, claudeHome, beyin: false, araclar: { codex: null, gemini: 'gemini.cmd', agy: null },
    });
    expect(vi.mocked(baslat).mock.calls[0]?.[1]).toEqual(['--approval-mode', 'auto_edit']);
  });

  it('Gemini lider, yalnız agy: brief -p argümanıyla', async () => {
    const { data, proje, claudeHome } = kur();
    const baslat = raporlu('ok');
    await yedekCalistir(data, { id: 'g2', cwd: proje, mesaj: 'iş', dogrudan: { ajan: 'gemini', model: 'gemini-x' } }, () => {},
      { baslat, claudeHome, beyin: false, araclar: { codex: null, gemini: null, agy: 'agy.exe' } });
    const [komut, args, s] = vi.mocked(baslat).mock.calls[0]!;
    expect(komut).toBe('agy.exe');
    expect(args[0]).toBe('-p');
    expect(s.girdi).toBeUndefined();
  });

  it('Gemini kota metni 9 döner; GPT lider codex yoksa açık hata; hiç CLI yoksa bağlı ajan yok', async () => {
    const { data, proje, claudeHome } = kur();
    const kota: YedekSurecBaslat = () => ({ sonuc: Promise.resolve(1), iptal: async () => {}, hataOku: () => 'RESOURCE_EXHAUSTED' });
    const k = await yedekCalistir(data, { id: 'g3', cwd: proje, mesaj: 'iş', dogrudan: { ajan: 'gemini', model: 'm' } }, () => {},
      { baslat: kota, claudeHome, beyin: false, araclar: { codex: null, gemini: 'gemini', agy: null } });
    expect(k.cikis).toBe(9);

    const baslat = vi.fn<YedekSurecBaslat>();
    const gpt = await yedekCalistir(data, { id: 'g4', cwd: proje, mesaj: 'iş', dogrudan: { ajan: 'gpt', model: 'gpt-x' } }, () => {},
      { baslat, claudeHome, beyin: false, araclar: { codex: null, gemini: null, agy: null } });
    expect(gpt.hata).toMatch(/GPT bağlı değil/);
    const hic = await yedekCalistir(data, { id: 'g5', cwd: proje, mesaj: 'iş' }, () => {},
      { baslat, claudeHome, beyin: false, araclar: { codex: null, gemini: null, agy: null } });
    expect(hic.hata).toBe(BAGLI_AJAN_YOK);
    expect(baslat).not.toHaveBeenCalled();
  });

  it('Claude limitte, betik yok: codex varsa codex exec; codex yoksa Gemini CLI devralır', async () => {
    const { data, proje, claudeHome } = kur();
    const baslat = vi.fn<YedekSurecBaslat>(async () => 0);
    const secilen = vi.fn();
    await yedekCalistir(data, { id: 'g6', cwd: proje, mesaj: 'iş' }, secilen,
      { baslat, claudeHome, beyin: false, araclar: { codex: 'codex', gemini: null, agy: null } });
    expect(baslat.mock.calls[0]?.[0]).toBe('codex');
    expect(baslat.mock.calls[0]?.[1][0]).toBe('exec');
    const baslat2 = raporlu('ok');
    await yedekCalistir(data, { id: 'g7', cwd: proje, mesaj: 'iş' }, secilen,
      { baslat: baslat2, claudeHome, beyin: false, araclar: { codex: null, gemini: 'gemini', agy: null } });
    expect(vi.mocked(baslat2).mock.calls[0]?.[0]).toBe('gemini');
    expect(secilen.mock.calls.at(-1)).toEqual(['Gemini']);
  });
});

describe('/api/komut genel ekip alanları', () => {
  function kur(bag: Partial<ApiBagimlilik>) {
    const app = Fastify();
    const guard = createGuard(4545);
    const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    const komutBaslat = vi.fn((_p: string, _m: string, _s?: KomutSecenekleri) => ({ id: 'yeni' }));
    apiKaydet(app, {
      modellerOku: async () => ({
        varsayilan: 'claude', guncellendi: new Date().toISOString(),
        gruplar: SAGLAYICILAR.map(ajan => ({
          ajan, ad: ajan === 'claude' ? 'Claude' : ajan === 'gpt' ? 'GPT' : 'Gemini',
          varsayilan: ajan, modeller: [{ id: ajan, ad: ajan }],
        })),
      }),
      durumOku: () => ({ isler: [] }) as unknown as Durum, envanterOku: async () => [], raporOku: () => undefined,
      isVarMi: () => false, komutBaslat, mesajGonder: () => {}, durdur: async () => {}, kapat: () => {}, cevapla: () => {},
      ...bag,
    });
    return { app, headers, komutBaslat };
  }

  it('matris: bağlı olmayan lider/işçi 409 ve öneri; bağlıysa iş başlar, devir bilgisi döner', async () => {
    const proje = gecici('ekip-api-');
    let basladi = 0;
    for (const bagli of tumAltKumeler) {
      const { app, headers, komutBaslat } = kur({ ekipDurumu: async () => durumYap(bagli) });
      for (const lider of SAGLAYICILAR) {
        for (const isci of SAGLAYICILAR.filter((s) => s !== lider)) {
          const yanit = await app.inject({ method: 'POST', url: '/api/komut', headers,
            payload: { metin: 'Operatör istiyor: dene', proje, lider, isci: [isci], ...(lider === 'claude' ? {} : { model: lider === 'gpt' ? 'gpt' : 'gemini' }) } });
          const beklenen = bagli.includes(lider) && bagli.includes(isci);
          if (!beklenen) {
            expect(yanit.statusCode, `${bagli}|${lider}|${isci}`).toBeGreaterThanOrEqual(400);
            continue;
          }
          expect(yanit.statusCode).toBe(200);
          basladi += 1;
          expect(yanit.json().ekip).toMatchObject({ lider, isci: [isci], proje });
          expect(komutBaslat.mock.calls.at(-1)?.[1]).toContain('Ekip: sen lidersin');
        }
      }
      await app.close();
    }
    expect(basladi).toBe(12);
  });

  it('bağlam bloğu talimata eklenir; gizli dosya reddedilir; paket adıyla okunur', async () => {
    const proje = gecici('ekip-api2-');
    writeFileSync(path.join(proje, 'brief.md'), 'x');
    writeFileSync(path.join(proje, '.env'), 'X=1');
    const { app, headers, komutBaslat } = kur({
      ekipDurumu: async () => durumYap(['claude']),
      baglamPaketiOku: async (ad) => (ad === 'site' ? [path.join(proje, 'brief.md')] : undefined),
    });
    const iyi = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'Operatör istiyor: x', proje, baglamPaketi: 'site', baglam: ['https://ornek.com'] } });
    expect(iyi.statusCode).toBe(200);
    expect(iyi.json().ekip).toMatchObject({ lider: 'claude', baglam: [path.join(proje, 'brief.md'), 'https://ornek.com'] });
    expect(komutBaslat.mock.calls[0]?.[1]).toContain('Bağlam: önce bunları oku');
    const kotu = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'x', proje, baglam: [path.join(proje, '.env')] } });
    expect(kotu.statusCode).toBe(400);
    expect(kotu.json().hata).toMatch(/gizli/);
    const yok = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'x', proje, baglamPaketi: 'olmayan' } });
    expect(yok.statusCode).toBe(404);
    const baglantisiz = kur({ ekipDurumu: async () => durumYap(['gpt']) });
    const r = await baglantisiz.app.inject({ method: 'POST', url: '/api/komut', headers: baglantisiz.headers, payload: { metin: 'x', proje, lider: 'claude' } });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ oneri: 'gpt', kurulum: true });
    const otomatik = await baglantisiz.app.inject({ method: 'POST', url: '/api/komut', headers: baglantisiz.headers, payload: { metin: 'x', proje } });
    expect(otomatik.statusCode).toBe(200);
  });
});
