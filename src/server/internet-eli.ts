// Beynin internet eli: tarayıcı açmadan arar ve sayfa okur. Dönen yazı veridir, emir sayılmaz.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const TARAYICI = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36', 'accept-language': 'tr-TR,tr;q=0.9,en;q=0.6' };
const AZAMI_BAYT = 3 * 1024 * 1024;
const SURE_MS = 12_000;

const IC_AG = new BlockList();
for (const [ag, bit] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) IC_AG.addSubnet(ag, bit, 'ipv4');
for (const [ag, bit] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) IC_AG.addSubnet(ag, bit, 'ipv6');

type AdresBul = (ad: string) => Promise<string[]>;
const dnsSor: AdresBul = async (ad) => (await lookup(ad, { all: true })).map((a) => a.address);
export interface InternetSecenek { getir?: typeof fetch; adresBul?: AdresBul }

export function icAgMi(ip: string): boolean {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return IC_AG.check(v4, 'ipv4');
  const tur = isIP(ip);
  return tur === 0 || IC_AG.check(ip, tur === 6 ? 'ipv6' : 'ipv4');
}

/** Bu bilgisayardaki ve ev ağındaki adresler internet değildir; sayfa okuyarak onlara ulaşılamaz. */
async function adresDenetle(ham: string, adresBul: AdresBul): Promise<URL> {
  let url: URL;
  try { url = new URL(ham); } catch { throw new Error('Adres geçersiz.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) throw new Error('Bu adres okunamaz.');
  const ad = url.hostname.replace(/^\[|\]$/g, '');
  const ipler = isIP(ad) ? [ad] : await adresBul(ad).catch(() => { throw new Error('Site bulunamadı.'); });
  if (!ipler.length || ipler.some(icAgMi)) throw new Error('Bu adres iç ağda, okunamaz.');
  return url;
}

async function indir(ham: string, signal: AbortSignal, s: InternetSecenek): Promise<{ govde: string; tur: string; adres: string }> {
  const iptal = AbortSignal.any([signal, AbortSignal.timeout(SURE_MS)]);
  let adres = ham;
  for (let i = 0; i < 6; i++) {
    const url = await adresDenetle(adres, s.adresBul ?? dnsSor);
    const y = await (s.getir ?? fetch)(url, { headers: TARAYICI, redirect: 'manual', signal: iptal });
    const yeni = y.status >= 300 && y.status < 400 ? y.headers.get('location') : null;
    if (yeni) { await y.body?.cancel(); adres = new URL(yeni, url).href; continue; }
    if (!y.ok) throw new Error(`Site ${y.status} hatası verdi.`);
    const tur = y.headers.get('content-type') ?? '';
    if (!/text|json|xml/i.test(tur)) throw new Error('Bu adres yazı değil, dosya veriyor.');
    const parcalar: Uint8Array[] = [];
    let boy = 0;
    if (y.body) for await (const p of y.body as unknown as AsyncIterable<Uint8Array>) { parcalar.push(p); if ((boy += p.length) > AZAMI_BAYT) break; }
    const kod = /charset=["']?([\w-]+)/i.exec(tur)?.[1] ?? 'utf-8';
    const ham = Buffer.concat(parcalar);
    let govde: string;
    try { govde = new TextDecoder(kod).decode(ham); } catch { govde = ham.toString('utf8'); }
    return { govde, tur, adres: url.href };
  }
  throw new Error('Site sürekli yönlendiriyor.');
}

const VARLIK: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const varlikCoz = (m: string) => m.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (tam, on, onalti, ad) => {
  const kod = on ? Number(on) : onalti ? parseInt(onalti, 16) : 0;
  return ad ? VARLIK[ad.toLowerCase()] ?? tam : kod > 0 && kod <= 0x10ffff ? String.fromCodePoint(kod) : '';
});
const duz = (html: string) => varlikCoz(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

export function sayfaMetni(html: string): string {
  const baslik = duz(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const govde = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|title|head|nav|footer|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d|\/section|\/article)\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' ');
  const satirlar = varlikCoz(govde).split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 1);
  return [baslik, ...satirlar.filter((s, i) => s !== satirlar[i - 1])].filter(Boolean).join('\n');
}

export function aramaSonuclari(html: string): { baslik: string; adres: string; ozet: string }[] {
  const ddg = [...html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=class="result__a"|$)/g)].map((m) => {
    const ham = varlikCoz(m[1]!);
    const hedef = /[?&]uddg=([^&]+)/.exec(ham)?.[1];
    return { baslik: duz(m[2]!), adres: hedef ? decodeURIComponent(hedef) : ham, ozet: duz(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(m[3]!)?.[1] ?? '') };
  });
  const bing = [...html.matchAll(/<li class="b_algo"[\s\S]*?<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>|<\/li>)/g)]
    .map((m) => ({ baslik: duz(m[2]!), adres: varlikCoz(m[1]!), ozet: duz(m[3] ?? '') }));
  // Reklam sonuçları arama sitesinin kendi yönlendirmesidir.
  return [...ddg, ...bing].filter((s) => /^https?:\/\//.test(s.adres) && !/duckduckgo\.com\/y\.js|bing\.com\/aclick/.test(s.adres)).slice(0, 8);
}

/** Adres verilirse sayfanın yazısı, verilmezse arama sonuçları. */
export function internetEli(s: InternetSecenek = {}) {
  return async (soru: string, adres: string | undefined, signal: AbortSignal): Promise<string> => {
    if (adres) {
      const y = await indir(adres, signal, s);
      const metin = (/html/i.test(y.tur) ? sayfaMetni(y.govde) : y.govde).trim();
      if (!metin) throw new Error('Sayfada okunacak yazı yok; tarayıcıda açıp bakmak gerekebilir.');
      return `Sayfa: ${y.adres}\n${metin}`;
    }
    if (!soru) throw new Error('Ne aranacağını yaz.');
    const q = encodeURIComponent(soru);
    for (const yer of [`https://html.duckduckgo.com/html/?q=${q}&kl=tr-tr`, `https://www.bing.com/search?q=${q}&setlang=tr`]) {
      try {
        const sonuc = aramaSonuclari((await indir(yer, signal, s)).govde);
        if (sonuc.length) return sonuc.map((r, i) => `${i + 1}. ${r.baslik}\n${r.adres}\n${r.ozet}`).join('\n\n');
      } catch { signal.throwIfAborted(); }
    }
    throw new Error('Arama yanıt vermedi.');
  };
}
