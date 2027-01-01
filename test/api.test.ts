import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Durum, Etkinlik, GorselEk } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle, type ApiBagimlilik, type AyarDegisimi, type KomutSecenekleri } from '../src/server/api.ts';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { SeritDurdurHatasi } from '../src/server/kaynaklar/defter.ts';
import { projeDosyalariAra } from '../src/server/kaynaklar/dosyalar.ts';
import { planBilgisiOlustur } from '../src/server/kaynaklar/etkinlik.ts';
import { LimitlerKaynagi } from '../src/server/kaynaklar/limitler.ts';
import { yetenekleriTopla } from '../src/server/kaynaklar/yetenekler.ts';
import { planKarariDogrula, type PlanKararDogrulama } from '../src/server/runner/jobs.ts';
import { createGuard } from '../src/server/security.ts';
import { yerelGruplar } from '../src/server/modeller.ts';

const geciciKlasorler: string[] = [];

describe('Sunucu yaşam döngüsü API’si', () => {
  function uygulamaKur(bag: Partial<ApiBagimlilik>) {
    const app = Fastify();
    const guard = createGuard(4545);
    const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => { throw new Error('testte durum okunmaz'); },
      envanterOku: async () => [],
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'test' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      ...bag,
    });
    return { app, headers };
  }

  it('Nova işi tam yetkiyle başlatamaz; tam yetkili işe Nova mesajı yalnız kartla gider', async () => {
    const komutBaslat = vi.fn((_p: string, _m: string, _s?: KomutSecenekleri) => ({ id: 'yeni' }));
    const mesajGonder = vi.fn();
    const proje = mkdtempSync(path.join(os.tmpdir(), 'tam-yetki-'));
    geciciKlasorler.push(proje);
    const onaylar = new AliceOnayMerkezi(() => {});
    let durumBozuk = false;
    const { app, headers } = uygulamaKur({
      komutBaslat, mesajGonder, isVarMi: () => true, aliceOnaylari: onaylar,
      durumOku: () => {
        if (durumBozuk) throw new Error('durum yok');
        return { isler: [{ id: 'tam', mod: 'bypassPermissions' }, { id: 'kisitli', mod: 'acceptEdits' }] } as unknown as Durum;
      },
    });
    try {
      const metin = 'README dosyasını özetle';
      const alice = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin, proje, mod: 'bypassPermissions', kaynak: 'alice' } });
      expect(alice.statusCode).toBe(200);
      expect(komutBaslat.mock.calls[0]?.[2]?.mod).toBe('acceptEdits');
      const panel = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin, proje, mod: 'bypassPermissions' } });
      expect(panel.statusCode).toBe(200);
      expect(komutBaslat.mock.calls[1]?.[2]?.mod).toBe('bypassPermissions');

      const kisitli = await app.inject({ method: 'POST', url: '/api/is/kisitli/mesaj', headers, payload: { metin, kaynak: 'alice' } });
      expect(kisitli.statusCode).toBe(200);
      expect(mesajGonder).toHaveBeenCalledTimes(1);

      const tam = await app.inject({ method: 'POST', url: '/api/is/tam/mesaj', headers, payload: { metin, kaynak: 'alice' } });
      expect(tam.statusCode).toBe(202);
      expect(mesajGonder).toHaveBeenCalledTimes(1);
      const ses = await app.inject({ method: 'POST', url: '/api/alice/onay', headers, payload: { onayId: tam.json().onayId, karar: 'evet', kaynak: 'ses' } });
      expect(ses.statusCode).toBe(400);
      expect(mesajGonder).toHaveBeenCalledTimes(1);
      const kart = await app.inject({ method: 'POST', url: '/api/alice/onay', headers, payload: { onayId: tam.json().onayId, karar: 'evet', kaynak: 'kart' } });
      expect(kart.statusCode).toBe(200);
      expect(mesajGonder).toHaveBeenCalledTimes(2);
      expect(mesajGonder.mock.calls[1]?.[1]).toBe(metin);

      const panelMesaj = await app.inject({ method: 'POST', url: '/api/is/tam/mesaj', headers, payload: { metin } });
      expect(panelMesaj.statusCode).toBe(200);
      expect(mesajGonder).toHaveBeenCalledTimes(3);

      durumBozuk = true;
      const bilinmiyor = await app.inject({ method: 'POST', url: '/api/is/kisitli/mesaj', headers, payload: { metin, kaynak: 'alice' } });
      expect(bilinmiyor.statusCode).toBe(202);
      expect(mesajGonder).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });

  it('bağlantı seçimi önizlenir; riskli bağlantı işi onaysız başlamaz, karttan onaylanınca yetkili ajana gerçekten gider', async()=>{
    const komutBaslat=vi.fn((_p:string,_m:string,_s?:KomutSecenekleri)=>({id:'test'})), mesajGonder=vi.fn();
    const genel=mkdtempSync(path.join(os.tmpdir(),'yonlendir-'));
    geciciKlasorler.push(genel);
    let envanter:{ajan:'codex'|'claude'|'gemini';kapsam:'genel'|'proje';ad:string;host?:string}[]=[{ajan:'codex',kapsam:'genel',ad:'meta',host:'mcp.facebook.com'}];
    const {app,headers}=uygulamaKur({komutBaslat,mesajGonder,isVarMi:()=>true,envanterOku:async()=>envanter,genelKlasor:()=>genel,aliceOnaylari:new AliceOnayMerkezi(()=>{}),
      modellerOku:async()=>({varsayilan:'test',gruplar:yerelGruplar(),guncellendi:'2026-12-15T00:00:00Z'}),
    });
    try {
      const metin='Instagram son videoma reklam çık';
      const yon=await app.inject({method:'POST',url:'/api/yonlendir',headers,payload:{metin}});
      expect(yon.json()).toMatchObject({tur:'baglanti',ajan:'gpt',baglanti:{id:'meta'}});
      expect(yon.json().korumaNotu).toBeUndefined();
      expect(komutBaslat).not.toHaveBeenCalled();
      for (const url of ['/api/komut','/api/is/1/mesaj']) {
        const r=await app.inject({method:'POST',url,headers,payload:{metin,mod:'bypassPermissions',kaynak:'alice'}});
        expect(r.statusCode).toBe(202);
        expect(r.json().elle).toBeUndefined();
        const onayId=r.json().onayId;
        for (const [kaynak,code] of [['ses',400],['kart',200],['kart',409]] as const) {
          const karar=await app.inject({method:'POST',url:'/api/alice/onay',headers,payload:{onayId,karar:'evet',kaynak}});
          expect(karar.statusCode).toBe(code);
          if(code===200)expect(karar.json().elle).toBeUndefined();
        }
      }
      expect(komutBaslat).toHaveBeenCalledTimes(1);
      expect(komutBaslat.mock.calls[0]?.[2]?.ajan).toBe('gpt');
      expect(komutBaslat.mock.calls[0]?.[2]?.mod).not.toBe('bypassPermissions');
      expect(mesajGonder).toHaveBeenCalledTimes(1);
      envanter=[{ajan:'claude',kapsam:'genel',ad:'facebook'}];
      const c=await app.inject({method:'POST',url:'/api/komut',headers,payload:{metin,mod:'bypassPermissions'}});
      expect(c.statusCode).toBe(202);
      const red=await app.inject({method:'POST',url:'/api/alice/onay',headers,payload:{onayId:c.json().onayId,karar:'hayir',kaynak:'kart'}});
      expect(red.statusCode).toBe(200);
      const engel=await app.inject({method:'POST',url:'/api/komut',headers,payload:{metin:'Eski yedeği sil',proje:genel}});
      expect(engel.statusCode).toBe(202);
      const yanlis=await app.inject({method:'POST',url:'/api/komut',headers,payload:{metin,proje:genel,model:'GPT'}});
      expect(yanlis.statusCode).toBe(409);
      expect(yanlis.json().hata).toMatch(/göndermedim/);
      envanter=[];
      for (const [url,payload] of [['/api/komut',{metin,proje:genel}],['/api/is/1/mesaj',{metin}]] as const) {
        const yok=await app.inject({method:'POST',url,headers,payload});
        expect(yok.statusCode).toBe(409);
        expect(yok.json().yonlendirme).toEqual({tur:'erisim-yok',baglanti:{id:'meta',ad:'Meta Ads'}});
      }
      expect(komutBaslat).toHaveBeenCalledTimes(1);
      expect(mesajGonder).toHaveBeenCalledTimes(1);
      const projesiz=await app.inject({method:'POST',url:'/api/komut',headers,payload:{metin:'butonu düzelt'}});
      expect(projesiz.statusCode).toBe(200);
      expect(projesiz.json().ekip.proje).toBe('Tüm bilgisayar');
      expect(komutBaslat).toHaveBeenCalledWith(genel, expect.stringContaining('Belirli klasör seçilmedi.'), expect.anything());
    } finally {await app.close();}
  });

  it('gündelik kod düzenleme ve ekip yönlendirmesi onay kartına takılmaz; ödeme ve dış gönderim takılır', async () => {
    const komutBaslat = vi.fn((_p: string, _m: string, _s?: KomutSecenekleri) => ({ id: 'is-1' }));
    const proje = mkdtempSync(path.join(os.tmpdir(), 'kritik-is-'));
    geciciKlasorler.push(proje);
    const { app, headers } = uygulamaKur({ komutBaslat, aliceOnaylari: new AliceOnayMerkezi(() => {}) });
    try {
      const css = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'eski CSS satırını sil ve kenarlığı düzelt', proje, kaynak: 'alice' } });
      expect(css.statusCode).toBe(200);
      const ekip = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'bu raporu GPT ekibine gönder', proje, kaynak: 'alice' } });
      expect(ekip.statusCode).toBe(200);
      expect(komutBaslat).toHaveBeenCalledTimes(2);

      const mail = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'müşteriye teklif maili gönder', proje, kaynak: 'alice' } });
      expect(mail.statusCode).toBe(202);
      const odeme = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin: 'fatura ödemesini tamamla', proje, kaynak: 'alice' } });
      expect(odeme.statusCode).toBe(202);
      // Zararsız parça cümlenin geri kalanını onaysız geçirmez; site içeriği silmek kod temizliği sayılmaz.
      for (const metin of ['eski CSS satırını sil ve veritabanını sil', 'GPT ekibine gönder, müşteriye mail gönder',
        'panel üzerinden müşteriye gönder', 'blogdaki yazıları sil', 'müşteri yorumlarını sil', 'Ahmet\'e teklifi gönder']) {
        const r = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: { metin, proje, kaynak: 'alice' } });
        expect(r.statusCode, metin).toBe(202);
      }
      expect(komutBaslat).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it.each(['/api/limitler/yenile', '/api/alice/limitler', '/api/kapat'])('%s token ve Origin denetiminden geçer', async (url) => {
    const { app, headers } = uygulamaKur({});
    try {
      const tokensiz = await app.inject({ method: 'POST', url, headers: { host: headers.host } });
      expect(tokensiz.statusCode).toBe(403);
      const yabanci = await app.inject({ method: 'POST', url, headers: { ...headers, origin: 'https://baska.example' } });
      expect(yabanci.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('eşzamanlı iki POST /api/limitler/yenile tek yoklama yapar ve aynı ISO okundu değerini döndürür', async () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-limit-'));
    geciciKlasorler.push(dataDir);
    const budgetScript = path.join(dataDir, 'budget.mjs');
    writeFileSync(budgetScript, `
      import { appendFileSync } from 'node:fs';
      appendFileSync(new URL('./cagrilar.log', import.meta.url), '1');
      const limit = { short: { used: 25 }, week: { used: 10 }, mode: 'BOL' };
      console.log(JSON.stringify({ codex: limit, gemini: limit }));
    `);
    let claudeOkundu!: (okuma: { readAt: string; fiveHourPct: number }) => void;
    const claudeOkuma = new Promise<{ readAt: string; fiveHourPct: number }>((resolve) => { claudeOkundu = resolve; });
    const canliClaudeOku = vi.fn(() => claudeOkuma);
    const kaynak = new LimitlerKaynagi({ budgetScript, dataDir, canliClaudeOku, onChange: vi.fn() });
    let isteklerGeldiBildir!: () => void;
    const isteklerGeldi = new Promise<void>((resolve) => { isteklerGeldiBildir = resolve; });
    const limitleriYenile = vi.fn(() => {
      if (limitleriYenile.mock.calls.length === 2) isteklerGeldiBildir();
      return kaynak.yenile();
    });
    const { app, headers } = uygulamaKur({ limitleriYenile });
    try {
      const istek = { method: 'POST' as const, url: '/api/limitler/yenile', headers };
      const yanitlar = Promise.all([app.inject(istek), app.inject(istek)]);
      await isteklerGeldi;
      claudeOkundu({ readAt: new Date().toISOString(), fiveHourPct: 50 });
      const [ilk, ikinci] = await yanitlar;
      expect(ilk.statusCode).toBe(200);
      expect(ikinci.statusCode).toBe(200);
      const { okundu } = ilk.json();
      expect(okundu).toBe(new Date(okundu).toISOString());
      expect(ilk.json()).toEqual({ ok: true, okundu });
      expect(ikinci.json()).toEqual(ilk.json());
      expect(canliClaudeOku).toHaveBeenCalledTimes(1);
      expect(readFileSync(path.join(dataDir, 'cagrilar.log'), 'utf8')).toBe('1');
    } finally {
      await kaynak.kapat();
      await app.close();
    }
  });

  it('POST /api/limitler/yenile yoklama hatasını 502 ile döndürür', async () => {
    const limitleriYenile = vi.fn().mockRejectedValue(new Error('yoklama başarısız'));
    const { app, headers } = uygulamaKur({ limitleriYenile });
    try {
      const cevap = await app.inject({ method: 'POST', url: '/api/limitler/yenile', headers });
      expect(cevap.statusCode).toBe(502);
      expect(cevap.json()).toEqual({ hata: 'yoklama başarısız' });
      expect(limitleriYenile).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it('eksik ya da bozuk GPT/Gemini ölçümünde 502 döndürür ve önceki değerleri korur', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-eksik-limit-'));
    geciciKlasorler.push(dir);
    const budgetScript = path.join(dir, 'budget.mjs');
    const cikti = (olcum: object) => writeFileSync(budgetScript, `console.log(${JSON.stringify(JSON.stringify(olcum))});`);
    const saglayici = (used: number) => ({ short: { used }, week: { used: 10 }, mode: 'BOL' });
    cikti({ codex: saglayici(25), gemini: saglayici(35) });
    const kaynak = new LimitlerKaynagi({
      budgetScript, dataDir: dir, canliClaudeOku: async () => ({ readAt: new Date().toISOString(), fiveHourPct: 50 }),
      onChange: vi.fn(),
    });
    const { app, headers } = uygulamaKur({ limitleriYenile: () => kaynak.yenile() });
    const yenile = () => app.inject({ method: 'POST', url: '/api/limitler/yenile', headers });
    try {
      expect((await yenile()).statusCode).toBe(200);
      const ilk = kaynak.limitler();
      cikti({});
      const eksik = await yenile();
      expect(eksik.statusCode).toBe(502);
      expect(eksik.json()).toEqual({ hata: 'GPT/Gemini ölçümü okunamadı' });
      expect(kaynak.limitler()).toMatchObject({ gpt: ilk.gpt, gemini: ilk.gemini });
      cikti({ codex: saglayici(45), gemini: { short: {}, week: { used: -4 }, mode: 'BOL' } });
      expect((await yenile()).statusCode).toBe(502);
      expect(kaynak.limitler().gpt?.bes.kullanilan).toBe(45);
      expect(kaynak.limitler().gemini).toEqual(ilk.gemini);
    } finally {
      await kaynak.kapat();
      await app.close();
    }
  });

  it('Nova ayrıntılı limit aracı kısmi veriyi, beklenen yerel kaynağı ve sahte sıfırdan kaçınmayı korur', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-detay-limit-'));
    geciciKlasorler.push(dir);
    const budgetScript = path.join(dir, 'budget.mjs');
    writeFileSync(budgetScript, "if (!process.argv.includes('--fresh')) process.exit(3); console.log(JSON.stringify({ codex:{short:{used:82},week:{used:60},ageMin:40,mode:'SIKI'} }));");
    const canliClaudeOku = vi.fn(async () => ({
      readAt: new Date().toISOString(), fiveHourPct: 50,
      fiveHourResetsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    }));
    const kaynak = new LimitlerKaynagi({ budgetScript, dataDir: dir, canliClaudeOku, onChange: vi.fn() });
    const { app, headers } = uygulamaKur({ limitleriAyrintiliOku: (istek) => kaynak.ayrintiOku(istek) });
    const post = (payload: object) => app.inject({ method:'POST', url:'/api/alice/limitler', headers, payload });
    try {
      expect((await post({ ajan: 'bilinmeyen' })).statusCode).toBe(400);
      const cevap = await post({ yenile: true });
      expect(cevap.statusCode).toBe(200);
      expect(cevap.json()).toMatchObject({
        yenileme: 'kismen_tamamlandi',
        limitler: [
          { ajan:'claude', durum:'okundu', besSaat:{kullanilanYuzde:50,kalanYuzde:50}, hafta:{durum:'okunamadi', kullanilanYuzde:null} },
          { ajan:'gpt', durum:'son_kayit', veriYasiDakika:40, besSaat:{kalanYuzde:18} },
          { ajan:'gemini', durum:'okunamadi', besSaat:{kalanYuzde:null} },
        ],
        plan:null,
      });
      const onceki = await post({ yenile: false, ajan: 'gpt' });
      expect(onceki.json()).toMatchObject({ yenileme:'istenmedi', limitler:[{ ajan:'gpt', sonYoklamaBasarili:null }] });
      expect(canliClaudeOku).toHaveBeenCalledTimes(1);
    } finally { await kaynak.kapat(); await app.close(); }
  });

  it('kapatma kabul edilince iş, mesaj ve Nova onayı rotalarını 503 ile kapatır', async () => {
    const { app, headers } = uygulamaKur({
      calisanIsleriOku: () => ({ baskanlar: [], seritler: [] }),
      sunucuyuKapat: vi.fn(),
    });
    try {
      const post = (url: string) => app.inject({ method: 'POST', url, headers, payload: {} });
      expect((await post('/api/kapat')).statusCode).toBe(200);
      for (const url of ['/api/komut', '/api/is/1/mesaj', '/api/is/1/cevap', '/api/is/1/plan',
        '/api/is/1/izin', '/api/alice/onay-iste', '/api/alice/onay']) {
        const yanit = await post(url);
        expect(yanit.statusCode, url).toBe(503);
        expect(yanit.json()).toEqual({ hata: 'sunucu kapanıyor' });
      }
    } finally {
      await app.close();
    }
  });

  it('zorla durdurma beklenirken yeni işi engeller ve durdurma hatasında tekrar kabul eder', async () => {
    let basladi!: () => void;
    const bekle = new Promise<void>((resolve) => { basladi = resolve; });
    let durdurmaHatasi!: (hata: Error) => void;
    const { app, headers } = uygulamaKur({
      calisanIsleriOku: () => ({ baskanlar: [], seritler: ['serit'] }),
      seritDurdur: () => new Promise((_resolve, reject) => {
        durdurmaHatasi = reject;
        basladi();
      }),
      sunucuyuKapat: vi.fn(),
      isVarMi: () => true,
    });
    try {
      const kapanis = app.inject({ method: 'POST', url: '/api/kapat', headers, payload: { zorla: true } });
      await bekle;
      const mesaj = { method: 'POST' as const, url: '/api/is/1/mesaj', headers, payload: { metin: 'takip' } };
      const kapanirken = await app.inject(mesaj);
      durdurmaHatasi(new Error('durdurulamadı'));
      expect((await kapanis).statusCode).toBe(500);
      expect(kapanirken.statusCode).toBe(503);
      expect((await app.inject(mesaj)).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('POST /api/kapat çalışanları sayar, zorla durdurur ve 300 ms sonra bir kez kapanır', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const baskanlar = ['baslayan', 'calisan'];
    const seritler = ['serit-1'];
    const kapat = vi.fn((id: string) => { baskanlar.splice(baskanlar.indexOf(id), 1); });
    const seritDurdur = vi.fn(async () => { seritler.pop(); });
    const sunucuyuKapat = vi.fn();
    const { app, headers } = uygulamaKur({
      calisanIsleriOku: () => ({ baskanlar: [...baskanlar], seritler: [...seritler] }),
      kapat,
      seritDurdur,
      sunucuyuKapat,
    });
    try {
      const istek = { method: 'POST' as const, url: '/api/kapat', headers };
      const engel = await app.inject(istek);
      expect(engel.statusCode).toBe(409);
      expect(engel.json()).toEqual({ calisan: 3 });
      expect(kapat).not.toHaveBeenCalled();
      expect(seritDurdur).not.toHaveBeenCalled();
      const kabul = await app.inject({ ...istek, payload: { zorla: true } });
      expect(kabul.statusCode).toBe(200);
      expect(kabul.json()).toEqual({ ok: true });
      expect(kapat.mock.calls).toEqual([['baslayan', true], ['calisan', true]]);
      expect(seritDurdur).toHaveBeenCalledExactlyOnceWith('serit-1');
      expect((await app.inject(istek)).json()).toEqual({ ok: true });
      await vi.advanceTimersByTimeAsync(299);
      expect(sunucuyuKapat).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(sunucuyuKapat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(300);
      expect(sunucuyuKapat).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
      vi.useRealTimers();
    }
  });
});

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

function testUygulamasiKur(secenek?: { projeler?: string[]; projeKokleri?: string[]; claudeHome?: string }) {
  const port = 4545;
  const guard = createGuard(port);
  const app = Fastify({ logger: false });
  const baslatilanlar: { proje: string; metin: string; secenek?: KomutSecenekleri }[] = [];
  const mesajlar: { id: string; metin: string; gorseller?: GorselEk[] }[] = [];
  const ayarlar: { id: string; ayar: AyarDegisimi }[] = [];
  const planlar: { id: string; onay: boolean; not?: string; dogrulama?: PlanKararDogrulama }[] = [];
  const izinler: { id: string; olayId: string; karar: 'izin' | 'red' }[] = [];
  const mevcutIsler = new Set(['is-1', 'is-plansiz']);

  const ornekPlanMetni = '# Mimari\nSunucu değişikliği\n## Veritabanı\nŞema adımı';
  const ornekPlanBilgi = planBilgisiOlustur(ornekPlanMetni, 'bekliyor');
  const eskiPlanMetni = '# Eski Plan\nİlk sürüm\n## Eski Adım\nEski içerik';
  const eskiPlanBilgi = planBilgisiOlustur(eskiPlanMetni, 'onaylandi');
  const ornekEtkinlik: Etkinlik[] = [
    { id: 'e-1', t: '2026-12-10T09:00:00.000Z', tur: 'operator', metin: 'Merhaba' },
    {
      id: 'plan-eski',
      t: '2026-12-10T09:00:00.500Z',
      tur: 'plan',
      metin: 'Eski Plan',
      plan: eskiPlanBilgi,
    },
    {
      id: 'plan-1',
      t: '2026-12-10T09:00:01.000Z',
      tur: 'plan',
      metin: 'Mimari',
      plan: ornekPlanBilgi,
    },
    { id: 'e-2', t: '2026-12-10T09:00:02.000Z', tur: 'metin', metin: 'Tam geçmiş cevabı' },
  ];

  const ornekDurum: Durum = {
    t: '2026-12-09T19:00:00.000Z',
    sayac: { claude: 1, gpt: 0, gemini: 0 },
    limitler: {},
    isler: [],
    projeler: secenek?.projeler ?? [],
    projeKartlari: [],
    bekleyenler: [],
    uyarilar: [],
    aliceOnaylari: [],
  };

  guvenlikKancasiEkle(app, guard);
  apiKaydet(app, {
    envanterOku: async () => [],
    durumOku: () => ornekDurum,
    aramaKokleri: { evKlasoru: secenek?.projeKokleri?.[0] ?? os.tmpdir(), diskKokleri: [] },
    projeKokleri: secenek?.projeKokleri ?? [],
    raporOku: (id) => (id === 'rapor-1' ? 'Rapor içeriği' : undefined),
    isVarMi: (id) => mevcutIsler.has(id),
    yeteneklerOku: (proje) => yetenekleriTopla({ claudeHome: secenek?.claudeHome ?? os.tmpdir(), proje }),
    dosyalarAra: (proje, q) => projeDosyalariAra(proje, q),
    oturumlarListele: () => [
      {
        sessionId: 'sess-1', baslik: 'İlk oturum', son: '2026-12-10T09:00:00.000Z', mesaj: 4,
        durum: 'kapali', kaynak: 'panel', model: 'claude-opus-5-5',
      },
    ],
    akisOku: (id) => {
      if (id === 'is-1') return ornekEtkinlik;
      if (id === 'is-plansiz') return [{ id: 'op-only', t: '2026-12-10T09:00:00.000Z', tur: 'operator', metin: 'Selam' }];
      return undefined;
    },
    oturumAkisOku: (_proje, sid) => (sid === 'sess-1' ? ornekEtkinlik : undefined),
    komutBaslat: (proje, metin, opt) => {
      baslatilanlar.push({ proje, metin, ...(opt && Object.keys(opt).length > 0 ? { secenek: opt } : {}) });
      return { id: 'yeni-is-1' };
    },
    mesajGonder: (id, metin, gorseller) => {
      mesajlar.push({ id, metin, gorseller });
    },
    ayarDegistir: (id, ayar) => {
      ayarlar.push({ id, ayar });
    },
    planCevapla: (id, onay, not, dogrulama) => {
      if (id !== 'is-1') throw new Error('bekleyen plan onayı yok');
      planKarariDogrula({ olayId: 'plan-1', ozet: ornekPlanBilgi.ozet }, dogrulama);
      planlar.push({ id, onay, not, ...(dogrulama ? { dogrulama } : {}) });
    },
    izinCevapla: (id, olayId, karar) => {
      if (olayId !== 'izin:tu-1') throw new Error('bekleyen izin isteği yok');
      izinler.push({ id, olayId, karar });
    },
    durdur: async () => {},
    seritDurdur: async (id) => {
      if (id === 'serit-yok') throw new SeritDurdurHatasi('şerit bulunamadı', 404);
      if (id === 'serit-yanlis-pid') throw new SeritDurdurHatasi('PID bu şeridin sarmalayıcısına ait değil', 403);
    },
    kapat: () => {},
    cevapla: (id) => {
      if (id !== 'is-1') throw new Error('soru bulunamadı');
    },
  });

  return { app, guard, baslatilanlar, mesajlar, ayarlar, planlar, izinler, ornekPlanBilgi, ornekPlanMetni };
}

describe('API doğrulaması ve güvenlik', () => {
  const host = '127.0.0.1:4545';

  it('geçersiz Host başlığını 421, tokensız POST isteğini 403 ile reddeder', async () => {
    const { app } = testUygulamasiKur();
    try {
      const badHost = await app.inject({
        method: 'GET',
        url: '/api/durum',
        headers: { host: 'evil.example:4545' },
      });
      expect(badHost.statusCode).toBe(421);

      const noToken = await app.inject({
        method: 'POST',
        url: '/api/komut',
        headers: { host },
        payload: { proje: os.tmpdir(), metin: 'merhaba' },
      });
      expect(noToken.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('POST /api/komut olmayan klasör için aranan yerlerle 404 döndürür', async () => {
    const kok = mkdtempSync(path.join(process.cwd(), 'test-arama-'));
    geciciKlasorler.push(kok);
    const { app, guard, baslatilanlar } = testUygulamasiKur({ projeKokleri: [kok] });
    const headers = { host, 'x-orkestra-token': guard.token };
    try {
      const olmayanKlasor = await app.inject({
        method: 'POST',
        url: '/api/komut',
        headers,
        payload: { proje: path.join(kok, 'kesinlikle-olmayan-klasor-99999'), metin: 'test' },
      });
      expect(olmayanKlasor.statusCode).toBe(404);
      expect(olmayanKlasor.json()).toMatchObject({ hata: expect.stringContaining('Baktığım yerler'), oneri: 'klasorOlustur' });

      const varOlanKlasor = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-'));
      geciciKlasorler.push(varOlanKlasor);

      const gecerli = await app.inject({
        method: 'POST',
        url: '/api/komut',
        headers,
        payload: { proje: varOlanKlasor, metin: 'panel sunucusunu test et' },
      });
      expect(gecerli.statusCode).toBe(200);
      expect(gecerli.json()).toEqual({ id: 'yeni-is-1' });
      expect(baslatilanlar).toEqual([{ proje: varOlanKlasor, metin: 'panel sunucusunu test et' }]);
    } finally {
      await app.close();
    }
  });

  it('okuma uçları token ister; token yalnız başlıkta kabul edilir, tokensiz durum yalnız hazır der', async () => {
    const { app, guard } = testUygulamasiKur();
    try {
      const durumTokensiz = await app.inject({ method: 'GET', url: '/api/durum', headers: { host } });
      expect(durumTokensiz.statusCode).toBe(200);
      expect(durumTokensiz.json()).toEqual({ hazir: true });

      for (const url of ['/api/is/rapor-1/rapor', '/api/oturumlar?proje=x', '/api/modeller', '/API/modeller', '/%61pi/modeller']) {
        const yanit = await app.inject({ method: 'GET', url, headers: { host } });
        expect([403, 404]).toContain(yanit.statusCode);
        expect(yanit.body).not.toContain('Rapor içeriği');
      }
      const yanlis = await app.inject({ method: 'GET', url: '/api/is/rapor-1/rapor', headers: { host, 'x-orkestra-token': 'yanlis' } });
      expect(yanlis.statusCode).toBe(403);

      const sorguda = await app.inject({ method: 'GET', url: `/api/is/rapor-1/rapor?t=${guard.token}`, headers: { host } });
      expect(sorguda.statusCode).toBe(403);
      const durumSorguda = await app.inject({ method: 'GET', url: `/api/durum?t=${guard.token}`, headers: { host } });
      expect(durumSorguda.json()).toEqual({ hazir: true });

      const basakta = await app.inject({ method: 'GET', url: '/api/is/rapor-1/rapor', headers: { host, 'x-orkestra-token': guard.token } });
      expect(basakta.statusCode).toBe(200);
      const yabanciKoken = await app.inject({
        method: 'GET', url: '/api/is/rapor-1/rapor', headers: { host, origin: 'http://evil.example', 'x-orkestra-token': guard.token },
      });
      expect(yabanciKoken.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('durum, rapor ve iş kontrol rotalarını doğru yanıtlar', async () => {
    const { app, guard } = testUygulamasiKur();
    const headers = { host, 'x-orkestra-token': guard.token };
    try {
      const durum = await app.inject({ method: 'GET', url: '/api/durum', headers: { host, 'x-orkestra-token': guard.token } });
      expect(durum.statusCode).toBe(200);
      expect(durum.json().sayac).toEqual({ claude: 1, gpt: 0, gemini: 0 });

      const raporOk = await app.inject({ method: 'GET', url: '/api/is/rapor-1/rapor', headers: { host, 'x-orkestra-token': guard.token } });
      expect(raporOk.statusCode).toBe(200);
      expect(raporOk.json()).toEqual({ metin: 'Rapor içeriği' });

      const raporYok = await app.inject({ method: 'GET', url: '/api/is/yok/rapor', headers: { host, 'x-orkestra-token': guard.token } });
      expect(raporYok.statusCode).toBe(404);

      const mesajYok = await app.inject({
        method: 'POST',
        url: '/api/is/olmayan/mesaj',
        headers,
        payload: { metin: 'devam' },
      });
      expect(mesajYok.statusCode).toBe(404);

      const cevapOk = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/cevap',
        headers,
        payload: { soruId: 's1', cevaplar: { s1: 'Evet' } },
      });
      expect(cevapOk.statusCode).toBe(200);
      expect(cevapOk.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });

  it('GET /api/yetenekler, /api/dosyalar, /api/oturumlar ve akış uçlarını doğrular ve yol kaçışını engeller', async () => {
    const kok = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-kok-'));
    const proje = path.join(kok, 'ornek-proje');
    const disari = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-dis-'));
    const claudeHome = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-ch-'));
    mkdirSync(path.join(proje, 'src'), { recursive: true });
    mkdirSync(path.join(proje, '.claude', 'skills', 'yerel-skill'), { recursive: true });
    writeFileSync(path.join(proje, 'src', 'index.ts'), 'export const x = 1;', 'utf8');
    writeFileSync(
      path.join(proje, '.claude', 'skills', 'yerel-skill', 'SKILL.md'),
      '---\nname: yerel-skill\ndescription: Proje becerisi\n---\n',
      'utf8',
    );
    geciciKlasorler.push(kok, disari, claudeHome);

    const { app, guard } = testUygulamasiKur({ projeKokleri: [kok], claudeHome });
    try {
      const yet = await app.inject({
        method: 'GET',
        url: `/api/yetenekler?proje=${encodeURIComponent(proje)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(yet.statusCode).toBe(200);
      expect(yet.json().modeller).toEqual([{ id: 'claude-opus-5-6', ad: 'Opus 5.6' }]);
      expect(yet.json().eforlar).toEqual([]);
      expect(yet.json().modlar.map((m: { id: string }) => m.id)).toEqual([
        'bypassPermissions',
        'acceptEdits',
        'plan',
      ]);
      expect(yet.json().skiller.some((s: { ad: string }) => s.ad === 'yerel-skill')).toBe(true);

      const dosyalarOk = await app.inject({
        method: 'GET',
        url: `/api/dosyalar?proje=${encodeURIComponent(proje)}&q=idx`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(dosyalarOk.statusCode).toBe(200);
      expect(dosyalarOk.json()).toEqual({ dosyalar: ['src/index.ts'] });

      // Yol kaçışı (..) ve izinli kök dışındaki klasör 403 ile reddedilir.
      const kacis = await app.inject({
        method: 'GET',
        url: `/api/dosyalar?proje=${encodeURIComponent(`${proje}/../${path.basename(disari)}`)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(kacis.statusCode).toBe(403);

      const disariDosya = await app.inject({
        method: 'GET',
        url: `/api/dosyalar?proje=${encodeURIComponent(disari)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(disariDosya.statusCode).toBe(403);

      const oturumlarOk = await app.inject({
        method: 'GET',
        url: `/api/oturumlar?proje=${encodeURIComponent(proje)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(oturumlarOk.statusCode).toBe(200);
      expect(oturumlarOk.json().oturumlar[0]?.sessionId).toBe('sess-1');

      const oturumKacis = await app.inject({
        method: 'GET',
        url: `/api/oturumlar?proje=${encodeURIComponent(`${kok}/../disari`)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(oturumKacis.statusCode).toBe(403);

      const isAkis = await app.inject({ method: 'GET', url: '/api/is/is-1/akis', headers: { host, 'x-orkestra-token': guard.token } });
      expect(isAkis.statusCode).toBe(200);
      expect(isAkis.json().etkinlik).toHaveLength(4);

      const isAkisYok = await app.inject({ method: 'GET', url: '/api/is/yok/akis', headers: { host, 'x-orkestra-token': guard.token } });
      expect(isAkisYok.statusCode).toBe(404);

      const oturumAkis = await app.inject({
        method: 'GET',
        url: `/api/oturum/sess-1/akis?proje=${encodeURIComponent(proje)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(oturumAkis.statusCode).toBe(200);
      expect(oturumAkis.json().etkinlik).toHaveLength(4);

      const oturumAkisBadId = await app.inject({
        method: 'GET',
        url: `/api/oturum/..%2Fgizli/akis?proje=${encodeURIComponent(proje)}`,
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(oturumAkisBadId.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('POST /api/komut yeniIs bayrağını iletir ve devam yanıtını korur', async () => {
    const proje = process.cwd();
    const app = Fastify({ logger: false });
    const guard = createGuard(4545);
    const baslatilanlar: { proje: string; metin: string; secenek?: KomutSecenekleri }[] = [];

    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      envanterOku: async () => [],
      durumOku: () => { throw new Error('beklenmeyen durum isteği'); },
      raporOku: () => undefined,
      isVarMi: () => true,
      komutBaslat: (proje, metin, secenek) => {
        baslatilanlar.push({ proje, metin, secenek });
        return secenek?.yeniIs ? { id: 'yeni-is' } : { id: 'ana-is', devam: true };
      },
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
    });

    try {
      const istek = { method: 'POST', url: '/api/komut', headers: { host, 'x-orkestra-token': guard.token } } as const;
      const yeni = await app.inject({ ...istek, payload: { proje, metin: 'yeni konu', yeniIs: true } });
      const devam = await app.inject({ ...istek, payload: { proje, metin: 'takip', yeniIs: false } });

      expect(yeni.statusCode).toBe(200);
      expect(yeni.json()).toEqual({ id: 'yeni-is' });
      expect(devam.statusCode).toBe(200);
      expect(devam.json()).toEqual({ id: 'ana-is', devam: true });
      expect(baslatilanlar).toEqual([
        { proje, metin: 'yeni konu', secenek: { yeniIs: true } },
        { proje, metin: 'takip', secenek: { yeniIs: false } },
      ]);
    } finally {
      await app.close();
    }
  });

  it('POST /api/komut (ayar+görsel+devam), /mesaj, /ayar, /plan ve /izin uçlarını doğrular', async () => {
    const proje = mkdtempSync(path.join(os.tmpdir(), 'orkestra-api-post-'));
    geciciKlasorler.push(proje);

    const { app, guard, baslatilanlar, mesajlar, ayarlar, planlar, izinler } = testUygulamasiKur({
      projeler: [proje],
    });
    const headers = { host, 'x-orkestra-token': guard.token };
    const kucukPng = Buffer.from('sahte-png-baytlari').toString('base64');

    try {
      const komut = await app.inject({
        method: 'POST',
        url: '/api/komut',
        headers,
        payload: {
          proje,
          metin: 'ekranı kontrol et',
          model: 'claude-fable-5-2',
          efor: 'high',
          mod: 'plan',
          devam: 'sess-eski-1',
          gorseller: [{ tip: 'image/png', veri: kucukPng }],
        },
      });
      expect(komut.statusCode).toBe(200);
      expect(baslatilanlar[0]?.secenek).toEqual({
        ajan: 'claude',
        model: 'claude-opus-5-6',
        mod: 'plan',
        devam: 'sess-eski-1',
        gorseller: [{ tip: 'image/png', veri: kucukPng }],
      });
      expect(baslatilanlar[0]?.secenek).not.toHaveProperty('efor');

      // 6'dan fazla görsel 400 ile reddedilir.
      const fazlaGorsel = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/mesaj',
        headers,
        payload: {
          metin: 'çok fazla',
          gorseller: Array.from({ length: 7 }, () => ({ tip: 'image/png', veri: kucukPng })),
        },
      });
      expect(fazlaGorsel.statusCode).toBe(400);

      const mesajOk = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/mesaj',
        headers,
        payload: { metin: 'ekli takip', gorseller: [{ tip: 'image/jpeg', veri: kucukPng }] },
      });
      expect(mesajOk.statusCode).toBe(200);
      expect(mesajlar[0]?.gorseller).toHaveLength(1);

      const ayarOk = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers,
        payload: { model: 'claude-fable-5-2', efor: 'xhigh', mod: 'acceptEdits' },
      });
      expect(ayarOk.statusCode).toBe(200);
      expect(ayarlar[0]).toEqual({
        id: 'is-1',
        ayar: { ajan: 'claude', model: 'claude-opus-5-6', mod: 'acceptEdits' },
      });
      expect(ayarlar[0]?.ayar).not.toHaveProperty('efor');

      // Tam yetki Nova'dan (sesle) asla açılmaz; panel açabilir.
      const aliceTamYetki = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers,
        payload: { mod: 'bypassPermissions', kaynak: 'alice' },
      });
      expect(aliceTamYetki.statusCode).toBe(403);
      expect(ayarlar).toHaveLength(1);
      const aliceKisitli = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers,
        payload: { mod: 'plan', kaynak: 'alice' },
      });
      expect(aliceKisitli.statusCode).toBe(200);
      const panelTamYetki = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers,
        payload: { mod: 'bypassPermissions' },
      });
      expect(panelTamYetki.statusCode).toBe(200);
      ayarlar.splice(1);

      const ayarGecersiz = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers,
        payload: { mod: 'gecersiz-mod' },
      });
      expect(ayarGecersiz.statusCode).toBe(400);

      const planOk = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/plan',
        headers,
        payload: { onay: false, not: 'İkinci adımı böl' },
      });
      expect(planOk.statusCode).toBe(200);
      expect(planlar[0]).toEqual({ id: 'is-1', onay: false, not: 'İkinci adımı böl' });

      const izinOk = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/izin',
        headers,
        payload: { olayId: 'izin:tu-1', karar: 'izin' },
      });
      expect(izinOk.statusCode).toBe(200);
      expect(izinler[0]).toEqual({ id: 'is-1', olayId: 'izin:tu-1', karar: 'izin' });

      const izinYok = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/izin',
        headers,
        payload: { olayId: 'izin:olmayan', karar: 'red' },
      });
      expect(izinYok.statusCode).toBe(404);

      // Yeni POST uçları da tokensız 403 ile korunur.
      const tokensizAyar = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/ayar',
        headers: { host },
        payload: { mod: 'plan' },
      });
      expect(tokensizAyar.statusCode).toBe(403);

      // POST /api/serit/:id/durdur token, yanlış PID reddi (403), 404 ve 200
      const tokensizSerit = await app.inject({
        method: 'POST',
        url: '/api/serit/gemini-1/durdur',
        headers: { host },
      });
      expect(tokensizSerit.statusCode).toBe(403);

      const yanlisPid = await app.inject({
        method: 'POST',
        url: '/api/serit/serit-yanlis-pid/durdur',
        headers,
      });
      expect(yanlisPid.statusCode).toBe(403);

      const seritYok = await app.inject({
        method: 'POST',
        url: '/api/serit/serit-yok/durdur',
        headers,
      });
      expect(seritYok.statusCode).toBe(404);

      const seritOk = await app.inject({
        method: 'POST',
        url: '/api/serit/gemini-1/durdur',
        headers,
      });
      expect(seritOk.statusCode).toBe(200);
      expect(seritOk.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });

  it('GET /api/is/:id/plan, GET /api/is/:id/son-yanit ve POST /api/is/:id/plan 409 uyuşmazlığını doğrular', async () => {
    const { app, guard, ornekPlanBilgi, ornekPlanMetni } = testUygulamasiKur();
    const headers = { host, 'x-orkestra-token': guard.token };
    try {
      const planTam = await app.inject({ method: 'GET', url: '/api/is/is-1/plan', headers: { host, 'x-orkestra-token': guard.token } });
      expect(planTam.statusCode).toBe(200);
      expect(planTam.json()).toEqual({ baslik: 'Plan', metin: ornekPlanMetni });

      const planBolumNo = await app.inject({ method: 'GET', url: '/api/is/is-1/plan?bolum=2', headers: { host, 'x-orkestra-token': guard.token } });
      expect(planBolumNo.statusCode).toBe(200);
      expect(planBolumNo.json()).toEqual({ baslik: 'Veritabanı', metin: '## Veritabanı\nŞema adımı' });

      const planBolumAd = await app.inject({
        method: 'GET',
        url: '/api/is/is-1/plan?bolum=veritabani',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(planBolumAd.statusCode).toBe(200);
      expect(planBolumAd.json().baslik).toBe('Veritabanı');

      const planBolumYok = await app.inject({ method: 'GET', url: '/api/is/is-1/plan?bolum=99', headers: { host, 'x-orkestra-token': guard.token } });
      expect(planBolumYok.statusCode).toBe(404);

      // #8: olayId verilirse o plan olayından okunur, bulunmazsa 404 döner.
      const eskiPlanBolum = await app.inject({
        method: 'GET',
        url: '/api/is/is-1/plan?olayId=plan-eski&bolum=2',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(eskiPlanBolum.statusCode).toBe(200);
      expect(eskiPlanBolum.json()).toEqual({ baslik: 'Eski Adım', metin: '## Eski Adım\nEski içerik' });

      const olmayanPlanOlay = await app.inject({
        method: 'GET',
        url: '/api/is/is-1/plan?olayId=plan-bulunmaz&bolum=1',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(olmayanPlanOlay.statusCode).toBe(404);

      const plansiz = await app.inject({ method: 'GET', url: '/api/is/is-plansiz/plan', headers: { host, 'x-orkestra-token': guard.token } });
      expect(plansiz.statusCode).toBe(404);

      // #9: POST /api/is/:id/plan olayId taşıyorsa ve o işte bekleyen plan yoksa 409 { hata: 'plan değişti' }.
      const bekleyenPlanYokOlayli = await app.inject({
        method: 'POST',
        url: '/api/is/is-plansiz/plan',
        headers,
        payload: { olayId: 'plan-eski', onay: true },
      });
      expect(bekleyenPlanYokOlayli.statusCode).toBe(409);
      expect(bekleyenPlanYokOlayli.json()).toEqual({ hata: 'plan değişti' });

      // olayId olmadan bekleyen plan yoksa 404 korunur.
      const bekleyenPlanYokOlaysiz = await app.inject({
        method: 'POST',
        url: '/api/is/is-plansiz/plan',
        headers,
        payload: { onay: true },
      });
      expect(bekleyenPlanYokOlaysiz.statusCode).toBe(404);

      const sonYanitOk = await app.inject({ method: 'GET', url: '/api/is/is-1/son-yanit', headers: { host, 'x-orkestra-token': guard.token } });
      expect(sonYanitOk.statusCode).toBe(200);
      expect(sonYanitOk.json()).toEqual({ metin: 'Tam geçmiş cevabı', olayId: 'e-2' });

      const sonYanitYok = await app.inject({ method: 'GET', url: '/api/is/is-plansiz/son-yanit', headers: { host, 'x-orkestra-token': guard.token } });
      expect(sonYanitYok.statusCode).toBe(404);

      const sonYanitIsYok = await app.inject({ method: 'GET', url: '/api/is/olmayan/son-yanit', headers: { host, 'x-orkestra-token': guard.token } });
      expect(sonYanitIsYok.statusCode).toBe(404);

      // POST /api/is/:id/plan: olayId veya ozet uyuşmazsa 409 { hata: 'plan değişti' }.
      const yanlisOlay = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/plan',
        headers,
        payload: { olayId: 'plan-eski', ozet: ornekPlanBilgi.ozet, onay: true },
      });
      expect(yanlisOlay.statusCode).toBe(409);
      expect(yanlisOlay.json()).toEqual({ hata: 'plan değişti' });

      const yanlisOzet = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/plan',
        headers,
        payload: { olayId: 'plan-1', ozet: '000000000000', onay: true },
      });
      expect(yanlisOzet.statusCode).toBe(409);
      expect(yanlisOzet.json()).toEqual({ hata: 'plan değişti' });

      const uyusanPlan = await app.inject({
        method: 'POST',
        url: '/api/is/is-1/plan',
        headers,
        payload: { olayId: 'plan-1', ozet: ornekPlanBilgi.ozet, onay: true },
      });
      expect(uyusanPlan.statusCode).toBe(200);
      expect(uyusanPlan.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });
});
