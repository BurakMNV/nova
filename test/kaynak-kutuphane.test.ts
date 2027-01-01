import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { Durum } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { kurulumApi } from '../src/server/kurulum.ts';
import { createGuard } from '../src/server/security.ts';
import {
  KaynakKutuphane, ONIZLEME_AZAMI_BAYT, SVG_ONIZLEME_AZAMI_BAYT, svgTemizle,
} from '../src/server/kaynak-kutuphane.ts';

const silinecek: string[] = [];
const gecici = (onek: string) => {
  const k = mkdtempSync(path.join(os.tmpdir(), onek));
  silinecek.push(k);
  return k;
};

afterEach(() => {
  for (const k of silinecek.splice(0)) rmSync(k, { recursive: true, force: true });
});

function sunucuKur(secenek: { dataDir: string; kokler: string[] }) {
  const app = Fastify();
  const guard = createGuard(4646);
  const headers = { host: '127.0.0.1:4646', origin: 'http://127.0.0.1:4646', 'x-orkestra-token': guard.token };
  guvenlikKancasiEkle(app, guard);
  const kutuphane = new KaynakKutuphane(path.join(secenek.dataDir, 'kaynaklar.json'), {
    izinliKoklerOku: () => secenek.kokler,
  });
  apiKaydet(app, {
    durumOku: () => ({ isler: [], projeler: secenek.kokler }) as unknown as Durum,
    projeKokleri: secenek.kokler,
    raporOku: () => undefined,
    isVarMi: () => false,
    komutBaslat: () => ({ id: 'x' }),
    mesajGonder: () => {},
    durdur: async () => {},
    kapat: () => {},
    cevapla: () => {},
    kaynakKutuphane: kutuphane,
  });
  return { app, guard, headers, kutuphane };
}

describe('KaynakKutuphane: güvenlik, depolama, önizleme ve eşzamanlılık', () => {
  it('çıkarılan kaynağı aynı kimlikle geri alır ve geri alma isteğini bir kez kullanır', async () => {
    const kok = gecici('kaynak-geri-');
    const dosya = path.join(kok, 'not.md');
    writeFileSync(dosya, '# Kaynak');
    const { app, headers } = sunucuKur({ dataDir: path.join(kok, 'data'), kokler: [kok] });

    try {
      const ekle = () => app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: dosya, proje: kok } });
      const id = (await ekle()).json().kaynak.id;
      const url = `/api/kaynaklar/${id}`;
      await app.inject({ method: 'PUT', url, headers, payload: { kullanimArtir: true } });
      const cikar = await app.inject({ method: 'DELETE', url, headers });
      expect(cikar.statusCode).toBe(200);
      const geriAlId = cikar.json().geriAlId;
      expect(geriAlId).toEqual(expect.any(String));
      const geriAl = () => app.inject({ method: 'POST', url: '/api/kaynaklar/geri-al', headers, payload: { geriAlId } });
      const yeniden = await ekle();
      expect((await geriAl()).statusCode).toBe(409);
      await app.inject({ method: 'DELETE', url: `/api/kaynaklar/${yeniden.json().kaynak.id}`, headers });
      const ikiIstek = await Promise.all([geriAl(), geriAl()]);
      expect(ikiIstek.map((y) => y.statusCode).sort()).toEqual([200, 404]);
      const liste = await app.inject({ method: 'GET', url: '/api/kaynaklar', headers });
      expect(liste.json().kaynaklar).toEqual([expect.objectContaining({ id, kullanimSayisi: 1 })]);
      expect(readFileSync(dosya, 'utf8')).toBe('# Kaynak');
    } finally {
      await app.close();
    }
  });

  it('token başlıksız istekler 403 ile reddedilir', async () => {
    const kok = gecici('kaynak-tok-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    writeFileSync(path.join(proje, 'logo.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });

    try {
      const noToken = { host: '127.0.0.1:4646', origin: 'http://127.0.0.1:4646' };
      expect((await app.inject({ method: 'GET', url: '/api/kaynaklar', headers: noToken })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: '/api/kaynaklar', headers: noToken, payload: { yol: path.join(proje, 'logo.png') } })).statusCode).toBe(403);

      const eklenen = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: path.join(proje, 'logo.png'), proje } });
      expect(eklenen.statusCode).toBe(201);
      const id = eklenen.json().kaynak.id;

      // Önizleme ucu da token başlığı olmadan reddedilmeli (adres satırında token kabul edilmez)
      expect((await app.inject({ method: 'GET', url: `/api/kaynaklar/${id}/onizleme`, headers: noToken })).statusCode).toBe(403);
      expect((await app.inject({ method: 'DELETE', url: `/api/kaynaklar/${id}`, headers: noToken })).statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('yol kaçışı, izinli kök dışı, UNC ve gizli dosyalar reddedilir', async () => {
    const kok = gecici('kaynak-guv-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    const disari = path.join(kok, 'disari');
    mkdirSync(proje);
    mkdirSync(disari);
    writeFileSync(path.join(disari, 'gizli-resim.png'), Buffer.from([137, 80, 78, 71]));
    for (const ad of ['.env', '.env.local', 'credentials.json', 'id_rsa', 'server.key', 'cert.pem', 'api_secret.txt']) {
      writeFileSync(path.join(proje, ad), 'GIZLI');
    }
    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });

    try {
      const yollar = [
        path.join(proje, '..', 'disari', 'gizli-resim.png'),
        path.join(disari, 'gizli-resim.png'),
        'goreli/dosya.png',
        '\\\\sunucu\\paylasim\\logo.png',
        'javascript:alert(1)',
        'file:///C:/Windows/win.ini',
        path.join(proje, '.env'),
        path.join(proje, '.env.local'),
        path.join(proje, 'credentials.json'),
        path.join(proje, 'id_rsa'),
        path.join(proje, 'server.key'),
        path.join(proje, 'cert.pem'),
        path.join(proje, 'api_secret.txt'),
      ];
      for (const yol of yollar) {
        const y = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol, proje } });
        expect(y.statusCode, yol).toBeGreaterThanOrEqual(400);
        expect(y.statusCode, yol).toBeLessThan(500);
      }
    } finally {
      await app.close();
    }
  });

  it('sembolik bağlantıyla izinli proje kökü dışına çıkılamaz', async () => {
    const kok = gecici('kaynak-sym-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    const disari = path.join(kok, 'disari');
    mkdirSync(proje);
    mkdirSync(disari);
    const disDosya = path.join(disari, 'resim.png');
    writeFileSync(disDosya, Buffer.from([137, 80, 78, 71]));
    const bagYol = path.join(proje, 'kacis.png');
    let bagOlustu = false;
    try {
      symlinkSync(disDosya, bagYol, 'file');
      bagOlustu = true;
    } catch {
      // Windows'ta geliştirici modu / yönetici yetkisi yoksa klasör junction ile dene
      try {
        symlinkSync(disari, path.join(proje, 'dis-bag'), 'junction');
        bagOlustu = true;
      } catch {
        bagOlustu = false;
      }
    }
    if (!bagOlustu) return;

    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });
    try {
      const hedef = existsSync(bagYol) ? bagYol : path.join(proje, 'dis-bag', 'resim.png');
      const y = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: hedef, proje } });
      expect(y.statusCode).toBe(403);
      expect(y.json().kod).toBe('sembolik-kacis');
    } finally {
      await app.close();
    }
  });

  it('görsel önizleme yalnız kayıtlı kimlikle açılır; SVG betik temizlenir, CSP sandbox ve boyut sınırı uygulanır', async () => {
    const kok = gecici('kaynak-oniz-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const svgYol = path.join(proje, 'logo.svg');
    const zararliSvg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><rect width="10" height="10"/></a><foreignObject><body/></foreignObject></svg>';
    writeFileSync(svgYol, zararliSvg, 'utf8');
    const buyukPng = path.join(proje, 'dev.png');
    writeFileSync(buyukPng, Buffer.alloc(ONIZLEME_AZAMI_BAYT + 1024, 1));
    const buyukSvg = path.join(proje, 'dev.svg');
    writeFileSync(buyukSvg, '<svg>' + 'a'.repeat(SVG_ONIZLEME_AZAMI_BAYT + 256) + '</svg>', 'utf8');
    const belge = path.join(proje, 'not.md');
    writeFileSync(belge, '# Merhaba');

    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });
    try {
      expect((await app.inject({ method: 'GET', url: '/api/kaynaklar/olmayan-id/onizleme', headers })).statusCode).toBe(404);

      const svgEkle = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: svgYol, proje, tur: 'logo' } });
      expect(svgEkle.statusCode).toBe(201);
      const svgId = svgEkle.json().kaynak.id;
      const svgYanit = await app.inject({ method: 'GET', url: `/api/kaynaklar/${svgId}/onizleme`, headers });
      expect(svgYanit.statusCode).toBe(200);
      expect(svgYanit.headers['content-security-policy']).toContain('sandbox');
      expect(svgYanit.headers['content-security-policy']).toContain("default-src 'none'");
      expect(svgYanit.headers['x-content-type-options']).toBe('nosniff');
      expect(svgYanit.body).not.toMatch(/<script|onload|javascript:|foreignObject/i);
      expect(svgTemizle(zararliSvg)).toContain('<rect width="10" height="10"/>');
      expect(svgTemizle('<svg><script href="x"/><a xlink:href="data:image/svg+xml,<svg/>"></a></svg>')).not.toMatch(/<script|data:image\/svg\+xml/i);

      const pngEkle = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: buyukPng, proje } });
      expect((await app.inject({ method: 'GET', url: `/api/kaynaklar/${pngEkle.json().kaynak.id}/onizleme`, headers })).statusCode).toBe(413);

      const devSvgEkle = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: buyukSvg, proje } });
      expect((await app.inject({ method: 'GET', url: `/api/kaynaklar/${devSvgEkle.json().kaynak.id}/onizleme`, headers })).statusCode).toBe(413);

      const mdEkle = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: belge, proje } });
      expect((await app.inject({ method: 'GET', url: `/api/kaynaklar/${mdEkle.json().kaynak.id}/onizleme`, headers })).statusCode).toBe(415);
    } finally {
      await app.close();
    }
  });

  it('dosya değiştiyse Değişti, silindiyse Dosya yerinde yok; çıkarma dosyayı silmez; kopya oluşturmaz', async () => {
    const kok = gecici('kaynak-durum-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const dosya = path.join(proje, 'rehber.md');
    writeFileSync(dosya, 'v1', 'utf8');

    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });
    try {
      const ek = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: dosya, proje } });
      expect(ek.statusCode).toBe(201);
      expect(ek.json().kaynak.durum).toBe('guncel');
      const id = ek.json().kaynak.id;
      // data/ altında yalnız kaynaklar.json vardır, kullanıcı dosyası kopyalanmamıştır
      expect(readdirSync(data)).toEqual(['kaynaklar.json']);

      // Dosya değiştiğinde "Değişti" görünür
      writeFileSync(dosya, 'v2-daha-uzun-icerik', 'utf8');
      utimesSync(dosya, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
      const liste1 = await app.inject({ method: 'GET', url: '/api/kaynaklar', headers });
      expect(liste1.json().kaynaklar[0]).toMatchObject({ durum: 'degisti', durumMetni: 'Değişti' });

      // Dosya silindiğinde "Dosya yerinde yok" görünür
      unlinkSync(dosya);
      const liste2 = await app.inject({ method: 'GET', url: '/api/kaynaklar', headers });
      expect(liste2.json().kaynaklar[0]).toMatchObject({ durum: 'yok', durumMetni: 'Dosya yerinde yok' });

      // Yeni dosya ekleyip kütüphaneden çıkarınca diskteki dosya yerinde kalır
      const kalici = path.join(proje, 'kalici.txt');
      writeFileSync(kalici, 'silinme', 'utf8');
      const ek2 = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: kalici, proje } });
      const sil = await app.inject({ method: 'DELETE', url: `/api/kaynaklar/${ek2.json().kaynak.id}`, headers });
      expect(sil.statusCode).toBe(200);
      expect(sil.json().not).toMatch(/silinmedi/i);
      expect(existsSync(kalici)).toBe(true);
      expect(readFileSync(kalici, 'utf8')).toBe('silinme');
      expect(id).toBeTruthy();
    } finally {
      await app.close();
    }
  });

  it('çift kayıt reddedilir; revizyon çakışması (iki sekme eşzamanlı) 409 döner; bozuk JSON yedeğe alınıp boş başlar', async () => {
    const kok = gecici('kaynak-es-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const a = path.join(proje, 'a.md');
    const b = path.join(proje, 'b.md');
    writeFileSync(a, 'a');
    writeFileSync(b, 'b');

    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });
    try {
      const ilk = await app.inject({ method: 'GET', url: '/api/kaynaklar', headers });
      const rev0 = ilk.json().revizyon;
      expect(rev0).toBe(0);

      // İki sekme aynı anda aynı dosyayı kaydetmeye çalışır
      const [r1, r2] = await Promise.all([
        app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: a, proje, beklenenRevizyon: rev0 } }),
        app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: a, proje, beklenenRevizyon: rev0 } }),
      ]);
      const kodlar = [r1.statusCode, r2.statusCode].sort();
      expect(kodlar).toEqual([201, 409]);

      // Aynı dosya güncel revizyonla tekrar eklenirse çift kayıt 409
      const rev1 = (await app.inject({ method: 'GET', url: '/api/kaynaklar', headers })).json().revizyon;
      const cift = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: a, proje, beklenenRevizyon: rev1 } });
      expect(cift.statusCode).toBe(409);
      expect(cift.json().kod).toBe('cift-kayit');

      // Eski revizyonla farklı dosya kaydetme de revizyon-cakismasi 409 döner (ezmez)
      const eskiRev = await app.inject({ method: 'POST', url: '/api/kaynaklar', headers, payload: { yol: b, proje, beklenenRevizyon: rev0 } });
      expect(eskiRev.statusCode).toBe(409);
      expect(eskiRev.json().kod).toBe('revizyon-cakismasi');

      // JSON dosyasını boz -> yedeğe alır ve boş başlar
      writeFileSync(path.join(data, 'kaynaklar.json'), '{bozuk-json', 'utf8');
      const kurtar = await app.inject({ method: 'GET', url: '/api/kaynaklar', headers });
      expect(kurtar.statusCode).toBe(200);
      expect(kurtar.json()).toMatchObject({ surum: 1, revizyon: 0, kaynaklar: [], kurtarildi: true });
      const yedekler = readdirSync(data).filter((ad) => ad.startsWith('kaynaklar.json.bozuk-') && ad.endsWith('.bak'));
      expect(yedekler).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('mevcut /api/baglam-paketleri uçları bozulmadan birlikte çalışır', async () => {
    const kok = gecici('kaynak-paket-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const md = path.join(proje, 'not.md');
    writeFileSync(md, 'not');

    const { app, headers } = sunucuKur({ dataDir: data, kokler: [proje] });
    await app.register(kurulumApi, { dataDir: data });
    try {
      const kayit = await app.inject({ method: 'POST', url: '/api/baglam-paketleri', headers, payload: { ad: 'site', girdiler: [md] } });
      expect(kayit.statusCode).toBe(200);
      const oku = await app.inject({ method: 'GET', url: '/api/baglam-paketleri', headers });
      expect(oku.statusCode).toBe(200);
      expect(oku.json().paketler).toEqual({ site: [md] });
    } finally {
      await app.close();
    }
  });
});
