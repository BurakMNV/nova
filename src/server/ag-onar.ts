import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const calistir = promisify(execFile);
const betik = fileURLToPath(new URL('../../scripts/ag-onar.ps1', import.meta.url));
const kartKimligi = z.string().regex(/^\{?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\}?$/i);
const taniSemasi = z.object({
  kablo: z.boolean(),
  wifi: z.boolean(),
  wifiId: kartKimligi.nullable(),
  gecit: z.enum(['yok', 'yanitsiz', 'yanit_var']),
  dns: z.boolean(),
  disAdres: z.boolean(),
  web: z.boolean(),
});
const wifiSemasi = z.object({
  durum: z.enum(['baglandi', 'geri_gelmedi', 'atlanmis', 'internet_var']),
});

type AgTani = z.infer<typeof taniSemasi>;
type AgIslemi = { islem: 'tani' | 'dns_temizle' } | { islem: 'wifi_baglan'; wifi: string };
type AgCalistirici = (istek: AgIslemi) => Promise<unknown>;

async function powershell(istek: AgIslemi): Promise<unknown> {
  if (process.platform !== 'win32') throw new Error('Windows gerekli');
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betik, '-Islem', istek.islem];
  if (istek.islem === 'wifi_baglan') args.push('-Wifi', istek.wifi);
  const { stdout } = await calistir('powershell.exe', args, { windowsHide: true, timeout: 25_000 });
  return JSON.parse(stdout);
}

const internetVar = (tani: AgTani) => tani.web || (tani.dns && tani.disAdres);

function sorunuAnlat(tani: AgTani): string {
  if (internetVar(tani)) return 'İnternet çalışıyor.';
  if (tani.disAdres) return 'İnternetteki sayısal adreslere ulaştım ama site adları çözümlenemedi (DNS).';
  if (tani.gecit === 'yok') {
    return tani.kablo || tani.wifi
      ? 'Kablo veya Wi-Fi bağlı görünüyor ama bilgisayarın internete çıkmak için kullandığı ağ geçidi yok.'
      : 'Bağlı bir ağ kablosu, Wi-Fi bağlantısı veya internet çıkışı göremedim.';
  }
  if (tani.gecit === 'yanitsiz') return 'Ağ geçidinden ve internetteki deneme adreslerinden yanıt alamadım.';
  if (!tani.dns) return 'Ağ geçidi yanıt verdi ama internet adreslerine ulaşamadım ve site adlarını çözemedim.';
  return 'Ağ geçidi ve site adı çözümleme çalıştı ama internetteki deneme adreslerine ulaşamadım.';
}

export async function agTanisi(calis: AgCalistirici = powershell) {
  return taniSemasi.parse(await calis({ islem: 'tani' }));
}

async function onar(calis: AgCalistirici) {
  let once: AgTani;
  try {
    once = await agTanisi(calis);
  } catch {
    return { ok: false, onarildi: false, mesaj: 'Ağ tanısını çalıştıramadım. Ağ ayarlarına dokunmadım.' };
  }
  if (internetVar(once)) return { ok: true, onarildi: false, once, sonra: once, mesaj: 'İnternet çalışıyor. Bağlantıya dokunmadım.' };

  let sonra: AgTani | null = once;
  const adimlar: string[] = [];
  if (once.disAdres && !once.dns) {
    const dns = await calis({ islem: 'dns_temizle' })
      .then(z.object({ temizlendi: z.boolean() }).parse)
      .catch(() => null);
    adimlar.push(dns?.temizlendi ? 'DNS önbelleğini temizledim.' : 'DNS önbelleğinin temizlendiğini doğrulayamadım.');
    sonra = await agTanisi(calis).catch(() => null);
  }

  if (sonra && !internetVar(sonra) && once.wifiId && sonra.wifiId === once.wifiId) {
    const wifi = await calis({ islem: 'wifi_baglan', wifi: once.wifiId }).then(wifiSemasi.parse).catch(() => null);
    switch (wifi?.durum) {
      case 'baglandi': adimlar.push('Wi-Fi’yi aynı ağa yeniden bağladım.'); break;
      case 'geri_gelmedi': adimlar.push('Wi-Fi aynı ağa geri bağlanamadı.'); break;
      case 'atlanmis': adimlar.push('Aynı Wi-Fi ağına güvenle yeniden bağlanamadığım için bağlantıyı kesmedim.'); break;
      case 'internet_var': adimlar.push('Wi-Fi bağlantısını yenilemeden önce internet geri geldi.'); break;
      default: adimlar.push('Wi-Fi’nin aynı ağa geri bağlandığını doğrulayamadım.'); break;
    }
    sonra = await agTanisi(calis).catch(() => null);
  }

  const ok = sonra !== null && internetVar(sonra);
  const sonuc = sonra === null ? 'Son ölçümü yapamadım.'
    : ok ? 'Son ölçümde internet çalışıyor.'
    : adimlar.length ? `Son ölçümde internet hâlâ çalışmıyor. ${sorunuAnlat(sonra)}`
    : 'Bu bağlantıda uygulayabileceğim bir onarım bulamadım.';
  return { ok, onarildi: ok && adimlar.length > 0, once, sonra, mesaj: [sorunuAnlat(once), ...adimlar, sonuc].join(' ') };
}

let surenOnarim: ReturnType<typeof onar> | undefined;

export function agOnar(calis?: AgCalistirici): ReturnType<typeof onar> {
  if (calis) return onar(calis);
  surenOnarim ??= onar(powershell).finally(() => { surenOnarim = undefined; });
  return surenOnarim;
}
