import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import qrcode from 'qrcode-generator';
import { z } from 'zod';
import {
  pinOzetle,
  pinPolitikasiKontrol,
  TelefonDepo,
  TelefonGunluk,
  telefonKokeni,
  telefonPilotKur,
  type TelefonBag,
  type TelefonCihazOzet,
  type TelefonGunlukOzet,
} from './telefon-pilot.ts';

export const VARSAYILAN_TELEFON_PORT = 4755;
const TAILSCALE_ZAMAN_ASIMI_MS = 4000;
const TAILSCALE_WIN_YOL = 'C:\\Program Files\\Tailscale\\tailscale.exe';
const TAILSCALE_ONBELLEK_MS = 10_000;

export interface TailscaleDurum {
  kurulu: boolean;
  adres?: string;
}

export type TailscaleAlgila = () => Promise<TailscaleDurum>;

export interface TelefonDurumYaniti {
  acik: boolean;
  calisiyor: boolean;
  hata?: string;
  koken: string;
  pinVar: boolean;
  tailscale: TailscaleDurum;
  komut: string;
  cihazlar: TelefonCihazOzet[];
  gunluk: TelefonGunlukOzet[];
}

export interface TelefonServisSecenek {
  dataDir: string;
  port?: number;
  cihazAdi?: string;
  bag: TelefonBag;
  saat?: () => number;
  tailscaleAlgila?: TailscaleAlgila;
  publicDir?: string;
}

const AyarGovdeSemasi = z
  .object({
    acik: z.boolean().optional(),
    koken: z.string().trim().max(300).optional(),
    pin: z.string().max(32).optional(),
  })
  .strict();

const IptalGovdeSemasi = z.union([
  z.object({ id: z.string().trim().min(1).max(100) }).strict(),
  z.object({ hepsi: z.literal(true) }).strict(),
]);

export function telefonPortuOku(env: NodeJS.ProcessEnv = process.env): number {
  const ham = env.ALICE_TELEFON_PORT?.trim();
  if (!ham) return VARSAYILAN_TELEFON_PORT;
  const sayi = Number(ham);
  if (Number.isInteger(sayi) && sayi >= 1024 && sayi <= 65535) return sayi;
  return VARSAYILAN_TELEFON_PORT;
}

/** QR kodu 4 modül sessiz kenar dahil `0 0 boyut boyut` viewBox SVG path d metnine çevirir. */
export function qrYolUret(veri: string): { boyut: number; yol: string } {
  const qr = qrcode(0, 'M');
  qr.addData(veri, 'Byte');
  qr.make();
  const modul = qr.getModuleCount();
  const kenar = 4;
  const boyut = modul + kenar * 2;
  const parcalar: string[] = [];
  for (let y = 0; y < modul; y++) {
    let x = 0;
    while (x < modul) {
      if (!qr.isDark(y, x)) {
        x++;
        continue;
      }
      const bas = x;
      while (x < modul && qr.isDark(y, x)) x++;
      const genislik = x - bas;
      parcalar.push(`M${bas + kenar},${y + kenar}h${genislik}v1h-${genislik}z`);
    }
  }
  return { boyut, yol: parcalar.join('') };
}

function komutCalistir(komut: string, arglar: string[]): Promise<{ ok: true; stdout: string } | { ok: false; kod?: string }> {
  return new Promise((resolve) => {
    execFile(
      komut,
      arglar,
      { timeout: TAILSCALE_ZAMAN_ASIMI_MS, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          const kod = (err as NodeJS.ErrnoException).code;
          resolve({ ok: false, kod });
          return;
        }
        resolve({ ok: true, stdout: String(stdout ?? '') });
      },
    );
  });
}

/** Tailscale kurulumunu ve HTTPS `.ts.net` adresini algılar; `tailscale serve` asla çalıştırmaz. */
export async function tailscaleAlgila(): Promise<TailscaleDurum> {
  let sonuc = await komutCalistir('tailscale', ['status', '--json']);
  if (!sonuc.ok && sonuc.kod === 'ENOENT' && process.platform === 'win32') {
    sonuc = await komutCalistir(TAILSCALE_WIN_YOL, ['status', '--json']);
  }
  if (!sonuc.ok) {
    return sonuc.kod === 'ENOENT' ? { kurulu: false } : { kurulu: true };
  }
  try {
    const veri = JSON.parse(sonuc.stdout) as { Self?: { DNSName?: unknown } };
    const hamAd = typeof veri?.Self?.DNSName === 'string' ? veri.Self.DNSName.trim().replace(/\.+$/, '') : '';
    if (hamAd) {
      const aday = `https://${hamAd}`;
      telefonKokeni(aday);
      return { kurulu: true, adres: aday };
    }
  } catch {
    // Geçersiz JSON ya da henüz HTTPS adı yok.
  }
  return { kurulu: true };
}

function dinlemeHatasiAcikla(err: unknown, port: number): string {
  const e = err as NodeJS.ErrnoException | undefined;
  if (e?.code === 'EADDRINUSE') {
    return `Telefon portu (${port}) kullanımda. Başka bir uygulama bu portu kullanıyor olabilir.`;
  }
  if (e?.code === 'EACCES') {
    return `Telefon portu (${port}) açılamadı (izin reddedildi).`;
  }
  const mesaj = String((err as Error)?.message ?? '').trim();
  return mesaj || 'Telefon sunucusu başlatılamadı.';
}

export function telefonServisiKur(opts: TelefonServisSecenek) {
  const saat = opts.saat ?? Date.now;
  const port = opts.port ?? telefonPortuOku();
  const cihazAdi = opts.cihazAdi ?? (hostname() ? `Nova · ${hostname()}` : 'Nova · PC');
  const algila = opts.tailscaleAlgila ?? tailscaleAlgila;

  mkdirSync(opts.dataDir, { recursive: true });
  const depo = new TelefonDepo(path.join(opts.dataDir, 'telefon-pilot.sqlite'), saat);
  const gunluk = new TelefonGunluk(path.join(opts.dataDir, 'telefon-gunluk.jsonl'), saat);

  let aktif: {
    runtime: ReturnType<typeof telefonPilotKur>;
    koken: string;
    gercekPort: number;
  } | null = null;
  let sonHata: string | undefined;
  let kapali = false;
  let kilitZinciri: Promise<void> = Promise.resolve();
  let tsOnbellek: { deger: TailscaleDurum; an: number } | null = null;

  function sirali<T>(is: () => Promise<T>): Promise<T> {
    const sonraki = kilitZinciri.then(is, is);
    kilitZinciri = sonraki.then(
      () => undefined,
      () => undefined,
    );
    return sonraki;
  }

  async function tailscaleOku(taze = true): Promise<TailscaleDurum> {
    const an = saat();
    if (!taze && tsOnbellek && an - tsOnbellek.an < TAILSCALE_ONBELLEK_MS) {
      return tsOnbellek.deger;
    }
    try {
      const deger = await algila();
      tsOnbellek = { deger, an };
      return deger;
    } catch {
      return { kurulu: false };
    }
  }

  async function sunucuyuDurdurIc(): Promise<void> {
    if (!aktif) return;
    const eski = aktif;
    aktif = null;
    try {
      await eski.runtime.app.close();
    } catch {
      // Kapatma hatası servisi bozmaz.
    }
  }

  async function sunucuyuBaslatIc(): Promise<void> {
    if (kapali) return;
    const ayar = depo.ayarOku();
    if (!ayar.acik) {
      await sunucuyuDurdurIc();
      sonHata = undefined;
      return;
    }
    if (!ayar.koken || !ayar.pinVar) {
      await sunucuyuDurdurIc();
      sonHata = 'Telefon erişimi için Tailscale adresi ve PIN gerekli.';
      return;
    }
    try {
      telefonKokeni(ayar.koken);
    } catch (err) {
      await sunucuyuDurdurIc();
      sonHata = (err as Error).message;
      return;
    }
    if (aktif && aktif.koken === ayar.koken) {
      sonHata = undefined;
      return;
    }
    await sunucuyuDurdurIc();

    let runtime: ReturnType<typeof telefonPilotKur> | undefined;
    try {
      runtime = telefonPilotKur({
        depo,
        gunluk,
        koken: ayar.koken,
        cihazAdi,
        bag: opts.bag,
        saat,
        publicDir: opts.publicDir,
      });
      await runtime.app.listen({ host: '127.0.0.1', port });
      const adresBilgi = runtime.app.server.address();
      const gercekPort = typeof adresBilgi === 'object' && adresBilgi ? adresBilgi.port : port;
      aktif = { runtime, koken: ayar.koken, gercekPort };
      sonHata = undefined;
      console.log(`[Nova] Telefon sunucusu hazır: http://127.0.0.1:${gercekPort}`);
    } catch (err) {
      if (runtime) {
        try {
          await runtime.app.close();
        } catch {
          // Temizleme hatasını yut.
        }
      }
      aktif = null;
      sonHata = dinlemeHatasiAcikla(err, port);
      console.warn(`[Nova] Telefon sunucusu başlatılamadı: ${sonHata}`);
    }
  }

  async function durumYaniti(tailscaleTaze = true): Promise<TelefonDurumYaniti> {
    const ayar = depo.ayarOku();
    const an = saat();
    const tailscale = await tailscaleOku(tailscaleTaze);
    const gorunenPort = port > 0 ? port : (aktif?.gercekPort ?? VARSAYILAN_TELEFON_PORT);
    return {
      acik: ayar.acik,
      calisiyor: Boolean(aktif),
      ...(sonHata ? { hata: sonHata } : {}),
      koken: ayar.koken,
      pinVar: ayar.pinVar,
      tailscale,
      komut: `tailscale serve --bg ${gorunenPort}`,
      cihazlar: depo.cihazListele(an),
      gunluk: gunluk.sonKayitlar(20),
    };
  }

  async function baslat(): Promise<void> {
    await sirali(() => sunucuyuBaslatIc());
  }

  async function kapat(): Promise<void> {
    await sirali(async () => {
      kapali = true;
      await sunucuyuDurdurIc();
      depo.kapat();
    });
  }

  function api(app: FastifyInstance): void {
    app.get('/api/telefon', async () => durumYaniti(true));

    app.post('/api/telefon/ayar', async (req, reply) => {
      const parsed = AyarGovdeSemasi.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ hata: 'Geçersiz telefon ayarı.' });
      }
      const { acik, koken, pin } = parsed.data;
      const mevcut = depo.ayarOku();

      let yeniKoken = mevcut.koken;
      if (koken !== undefined) {
        if (koken === '') {
          yeniKoken = '';
        } else {
          try {
            yeniKoken = telefonKokeni(koken).origin;
          } catch {
            return reply.code(400).send({
              hata: 'Geçerli bir Tailscale HTTPS adresi (https://….ts.net) girin.',
            });
          }
        }
      }

      let yeniPinTuz = mevcut.pinTuz;
      let yeniPinOzet = mevcut.pinOzet;
      if (pin !== undefined) {
        const pinHata = pinPolitikasiKontrol(pin);
        if (pinHata) {
          return reply.code(400).send({ hata: pinHata });
        }
        const ozet = await pinOzetle(pin);
        yeniPinTuz = ozet.tuz;
        yeniPinOzet = ozet.ozet;
      }

      const yeniAcik = acik ?? mevcut.acik;
      const yeniPinVar = Boolean(yeniPinTuz && yeniPinOzet);

      if (yeniAcik) {
        if (!yeniKoken && !yeniPinVar) {
          return reply.code(400).send({ hata: 'Telefon erişimini açmak için Tailscale adresi ve PIN gerekli.' });
        }
        if (!yeniKoken) {
          return reply.code(400).send({ hata: 'Telefon erişimini açmak için önce Tailscale adresini girin.' });
        }
        if (!yeniPinVar) {
          return reply.code(400).send({ hata: 'Telefon erişimini açmak için önce bir PIN belirleyin.' });
        }
      }

      await sirali(async () => {
        depo.ayarKaydet({
          acik: yeniAcik,
          koken: yeniKoken,
          pinTuz: yeniPinTuz,
          pinOzet: yeniPinOzet,
          guncellendi: saat(),
        });
        if (yeniAcik) {
          await sunucuyuBaslatIc();
        } else {
          await sunucuyuDurdurIc();
          sonHata = undefined;
        }
      });

      return durumYaniti(false);
    });

    app.post('/api/telefon/kod', async (_req, reply) => {
      const ayar = depo.ayarOku();
      if (!ayar.acik || !ayar.koken || !ayar.pinVar) {
        return reply.code(400).send({ hata: 'Kod üretmek için önce telefon erişimini açın.' });
      }
      if (!aktif) {
        return reply.code(409).send({
          hata: sonHata ? `Telefon sunucusu çalışmıyor: ${sonHata}` : 'Telefon sunucusu çalışmıyor.',
        });
      }
      const { kod, bitis } = aktif.runtime.kodUret();
      const url = `${ayar.koken}/#k=${kod}`;
      const qr = qrYolUret(url);
      return { url, qr, bitis };
    });

    app.post('/api/telefon/iptal', async (req, reply) => {
      const parsed = IptalGovdeSemasi.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ hata: 'Geçersiz iptal isteği.' });
      }
      const an = saat();
      if ('hepsi' in parsed.data) {
        depo.tumCihazlariIptalEt(an);
        aktif?.runtime.kodKapat();
        gunluk.yaz({ cihaz: 'PC', cihazId: '', islem: 'iptal', is: '', sonuc: 'hepsi' });
      } else {
        const silinen = depo.cihazIptalEt(parsed.data.id, an);
        if (!silinen) {
          return reply.code(404).send({ hata: 'Cihaz bulunamadı.' });
        }
        gunluk.yaz({ cihaz: silinen.ad, cihazId: silinen.id, islem: 'iptal', is: '', sonuc: 'tamam' });
      }
      return durumYaniti(false);
    });
  }

  return {
    baslat,
    kapat,
    api,
    durum: () => durumYaniti(true),
    get port(): number {
      return aktif?.gercekPort ?? port;
    },
  };
}
