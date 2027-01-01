import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as gecikme } from 'node:timers/promises';
import { uiIptali } from './bilgisayar-ui.ts';
import { cleanEnv } from './runner/env.ts';
import type { SpotifyCalSonuc, SpotifyHedef } from './spotify-cal.ts';

export type SpotifyCliCalistir = (args: string[], timeout: number) => Promise<string>;

export function yerelSpotifyCli(): SpotifyCliCalistir | undefined {
  if (!process.env.APPDATA) return;
  const exe = path.join(process.env.APPDATA, 'Spotify', 'spotify_cli.exe');
  if (!existsSync(exe)) return;
  const env = cleanEnv(process.env, []);
  return (args, timeout) => new Promise((resolve, reject) => {
    execFile(exe, args, {
      windowsHide: true, shell: false, timeout, signal: uiIptali.getStore(), env, encoding: 'utf8',
    }, (hata, stdout, stderr) => {
      // Hata nesnesi hesap URI'sini içerebilir. Dışarıya komutu veya çıktıyı taşıma.
      if (hata && args[0] === 'status' && /not running/i.test(stdout + stderr)) return resolve('not running');
      if (hata && args[0] === 'now-playing' && /nothing currently playing/i.test(stdout + stderr)) return resolve('Nothing currently playing');
      if (hata) return reject(new Error('Spotify komutu çalışmadı.'));
      resolve(stdout.trim());
    });
  });
}

interface Secenek {
  sira?: number;
  karisik?: boolean;
  simdi: () => number;
  bekle?: (ms: number) => Promise<void>;
  norm: (s: string) => string;
  benzer: (s: string, aday: string) => boolean;
}

interface Kayit {
  uri: string;
  name: string;
  artists?: (string | { name: string })[];
}

interface Liste {
  name: string;
  track_count: number;
  tracks: Kayit[];
}

interface Calan {
  uri?: string;
  description?: string;
  context_description?: string;
  is_playing: boolean;
}

const begenilen = 'spotify:collection:tracks';
const parcaUri = /^spotify:track:[a-zA-Z0-9]+$/;

/** Şarkı adı değil tarif: "kederli bir şarkı", "sakin bir şeyler", "Türkçe rap". Bunlara tek şarkı değil liste uyar. */
const TARIF = /\b(?:kederli|huzunlu|uzgun|duygusal|damar|sakin\w*|dinlendirici|rahatlatici|neseli|mutlu|moral|hareketli|enerjik|romantik|motive|motivasyon|slow|arabesk|rap|rock|pop|caz|jazz|klasik|lofi|lo fi|elektronik|turku|halk|akustik|spor|calisma|odaklanma|uyku|yolculuk|parti|dugun|nostalji\w*|90lar|80ler)\b/;
const TARIF_DOLGU = /\b(?:bir|verici|veren|bi|bana|biraz|sey|seyler|sarki|sarkilar|parca|muzik|muzikler|turkce|yabanci|liste|cal|ac|iyi|guzel|daha)\b/g;
function tarifMi(sorgu: string): boolean {
  return TARIF.test(sorgu) && sorgu.replace(new RegExp(TARIF, 'g'), '').replace(TARIF_DOLGU, '').trim() === '';
}

function sanatcilar(kayit: Kayit): string {
  return (kayit.artists ?? []).map(a => typeof a === 'string' ? a : a.name).join(', ');
}

function sec(kayitlar: Kayit[], tur: 'playlist' | 'artist' | 'track', ad: string, s: Secenek) {
  const uri = new RegExp('^spotify:' + tur + ':[a-zA-Z0-9]+$');
  const adaylar = kayitlar.filter(k => k.name && uri.test(k.uri));
  const etiket = (k: Kayit) => tur === 'track' && sanatcilar(k) ? sanatcilar(k) + ' - ' + k.name : k.name;
  const aranan = s.norm(ad);
  return adaylar.find(k => s.norm(k.name) === aranan || s.norm(etiket(k)) === aranan)
    ?? adaylar.find(k => s.benzer(ad, etiket(k)));
}

function ayniParca(calan: Calan, parca: Kayit, norm: Secenek['norm']) {
  // Eski parça aynı adı taşısa bile farklı URI kesin ret sebebidir.
  if (calan.uri) return calan.uri === parca.uri;
  if (!parca.name || !calan.description) return false;
  const sanatci = sanatcilar(parca);
  return norm(calan.description) === norm(parca.name + ' ' + sanatci);
}

function listedeMi(calan: Calan, sayfa: Liste, etiket: string, norm: Secenek['norm']) {
  if (!calan.description && !calan.uri) return false;
  const baglam = norm(calan.context_description ?? '');
  if (baglam && baglam !== norm(sayfa.name) && baglam !== norm(etiket)) return false;
  if (sayfa.tracks.some(k => ayniParca(calan, k, norm))) return true;
  // Büyük listede ilk sayfada olmayan parçayı ancak açık liste bağlamı doğrular.
  return Boolean(baglam) && sayfa.track_count > sayfa.tracks.length && parcaUri.test(calan.uri ?? '');
}

function basarili(calan: Calan, liste?: SpotifyHedef): SpotifyCalSonuc {
  const parca = calan.description;
  return {
    ok: true, uygulamaAcik: true, caliyor: true, dogrulandi: true, uygulama: 'Spotify',
    ...(liste ? { hedef: liste.etiket, uri: liste.uri } : {}),
    ...(parca ? { parca } : {}),
    mesaj: 'Spotify çalıyor' + (parca ? ': ' + parca : '') + '.',
  };
}

function basarisiz(mesaj: string): SpotifyCalSonuc {
  return { ok: false, uygulamaAcik: true, caliyor: false, dogrulandi: false, uygulama: 'Spotify', mesaj };
}

/** undefined yalnız pencere yolunun devralabileceği teknik hatalar içindir. */
export async function cliIleCal(hedef: SpotifyHedef, calistir: SpotifyCliCalistir, s: Secenek): Promise<SpotifyCalSonuc | undefined> {
  const dogrudan = hedef.uri === hedef.sorgu;
  const tarif = !dogrudan && hedef.uri !== begenilen && (tarifMi(s.norm(hedef.sorgu)) || (s.karisik === true && s.sira === undefined && hedef.tur === 'parca'));
  const liste = hedef.uri === begenilen || hedef.tur === 'liste' || tarif;
  if (!liste && hedef.tur === 'koleksiyon' && !parcaUri.test(hedef.uri)) return;

  const signal = uiIptali.getStore();
  const bekle = s.bekle ?? ((ms: number) => gecikme(ms, undefined, { signal }));
  const komut = async (args: string[], timeout = 3500) => {
    signal?.throwIfAborted();
    const sonuc = await calistir(args, timeout);
    signal?.throwIfAborted();
    return sonuc.trim();
  };
  const oku = async <T>(...args: string[]): Promise<T> => JSON.parse(await komut([...args, '--format', 'json']));
  const simdiCalan = async (): Promise<Calan | undefined> => {
    const metin = await komut(['now-playing', '--format', 'json']);
    if (/nothing currently playing/i.test(metin)) return;
    const calan = JSON.parse(metin).currently_playing as Calan | undefined;
    return calan?.is_playing === true ? calan : undefined;
  };
  const ara = async (tur: 'playlist' | 'artist' | 'track', ad: string) => {
    // Seçenek gibi başlayan bir arama ifadesini bayrak olarak geçirme.
    const args = ['--type', tur, '--limit', '5', '--format', 'json'];
    const metin = await komut(ad.startsWith('-') ? ['search', ...args, '--', ad] : ['search', ad, ...args]);
    const kayitlar = JSON.parse(metin)[tur + 's'] as Kayit[];
    return sec(kayitlar, tur, ad, s) ?? (tarif && tur === 'playlist' ? kayitlar.find(k => k.name && /^spotify:playlist:[a-zA-Z0-9]+$/.test(k.uri)) : undefined);
  };

  const hazir = (durum: string) => /client is running/i.test(durum) && /logged in:\s*yes/i.test(durum);
  const ac = async (son: number) => {
    await komut(['open']);
    while (s.simdi() < son) {
      const kalan = Math.max(1, son - s.simdi());
      try {
        if (hazir(await komut(['status'], Math.min(kalan, 3000)))) return true;
      } catch {
        signal?.throwIfAborted(); // Açılış sırasında istemci henüz yanıt vermeyebilir.
      }
      await bekle(Math.min(300, Math.max(0, son - s.simdi())));
    }
    return false;
  };

  const listeUri = async () => {
    if (hedef.uri === begenilen) {
      const sonuc = await oku<{ entities: { contributors: { uri: string }[] }[] }>('lookup', begenilen);
      const uri = sonuc.entities[0]?.contributors[0]?.uri;
      if (!uri || !/^spotify:user:[^:\s]+$/.test(uri)) throw new Error('Koleksiyon okunamadı.');
      return uri + ':collection';
    }
    if (dogrudan) return hedef.uri;
    const veri = await oku<Kayit[] | Record<string, Kayit[]>>('library', 'list', '--limit', '50');
    const kayitlar = Array.isArray(veri) ? veri : veri.items ?? veri.playlists ?? veri.entities ?? veri.library;
    if (!Array.isArray(kayitlar)) throw new Error('Kitaplık okunamadı.');
    return sec(kayitlar, 'playlist', hedef.sorgu, s)?.uri;
  };

  const kayitBul = async (): Promise<Kayit | undefined> => {
    const sanatci = hedef.tur === 'sanatci';
    if (!dogrudan) {
      const ad = hedef.sorgu.replace(/\s+(?:çal|cal|aç|ac|oynat|başlat|baslat)$/iu, '');
      return ara(sanatci ? 'artist' : 'track', ad);
    }
    if (!sanatci) return { uri: hedef.uri, name: '' };
    const sonuc = await oku<{ entities: Kayit[] }>('lookup', hedef.uri);
    return sonuc.entities.find(k => k.uri === hedef.uri && k.name);
  };

  const dogrulanamadi = () => basarisiz('Spotify’da istenen parçanın çaldığını doğrulayamadım.');
  let baslatildi = false;
  try {
    const son = s.simdi() + 12_000;
    // Bir komut süresi kazanmak için yalnız salt okunur kitaplık sorgusunu öne al.
    const [durum, kitaplik] = await Promise.allSettled([komut(['status']), liste ? listeUri() : undefined]);
    if (durum.status === 'rejected') throw durum.reason;
    const acikti = hazir(durum.value);
    if (!acikti && (!/not running|stopped|closed/i.test(durum.value) || !await ac(son))) return;
    let oynat: string;
    let karisikBasla = false;
    let tekParca: string | undefined;
    let eslesir: (calan: Calan) => boolean;
    if (liste) {
      if (acikti && kitaplik.status === 'rejected') throw kitaplik.reason;
      const kendi = acikti && kitaplik.status === 'fulfilled' ? kitaplik.value : await listeUri();
      const uri = kendi ?? (await ara('playlist', hedef.sorgu))?.uri;
      if (!uri) return basarisiz('Spotify’da bu ada benzeyen bir liste bulamadım.');
      const sira = s.sira ?? 1;
      if (!Number.isSafeInteger(sira) || (sira < 1 && sira !== -1)) return basarisiz('Geçerli bir şarkı sırası gerekli.');
      const karisik = (s.karisik || tarif) && s.sira === undefined;
      const getir = (offset: number) => oku<Liste>('playlist', 'get', uri, '--limit', karisik ? '50' : '1', '--offset', String(offset));
      const sayfaOku = async () => {
        if (sira <= 1) return getir(0);
        try {
          return await getir(sira - 1);
        } catch (hata) {
          signal?.throwIfAborted();
          // Sınır dışındaki offset reddedilirse ilk sayfayı yalnız sayıyı öğrenmek için oku.
          const ilk = await getir(0);
          if (sira > ilk.track_count) return ilk;
          throw hata;
        }
      };
      const sirala = () => komut(['shuffle', karisik ? 'on' : 'off']);
      // İlk sırada parça ve oynatma düzeni birbirinden bağımsız. Diğerlerinde önce sınırı denetle.
      let [sayfa] = await Promise.all([sayfaOku(), sira === 1 ? sirala() : undefined]);
      const n = sayfa.track_count;
      if (!Number.isSafeInteger(n) || n < 0) throw new Error('Liste boyu okunamadı.');
      if (!n || sira > n) return basarisiz('Bu listede ' + n + ' şarkı var.');
      if (sira === -1 && n > 1) sayfa = await getir(n - 1);
      const parca = sayfa.tracks[0];
      if (!parca || !parcaUri.test(parca.uri)) return basarisiz('Bu sıradaki şarkı çalınamıyor.');
      // play için konum bayrağı yok. İlk parçada listeyi sürdür, diğerlerinde aradakileri çalma.
      oynat = karisik || sira === 1 || n === 1 ? uri : parca.uri;
      eslesir = karisik ? c => listedeMi(c, sayfa, hedef.etiket, s.norm) : c => ayniParca(c, parca, s.norm);
      if (sira !== 1) await sirala();
      karisikBasla = Boolean(karisik) && n > 1;
      if (!karisik && oynat !== parca.uri) tekParca = parca.uri;
    } else {
      // Aramayla eşzamanlı oku. Aynı şarkı zaten çalıyorsa başa sarma.
      const [kayit, mevcut] = await Promise.all([kayitBul(), simdiCalan().catch(() => undefined)]);
      signal?.throwIfAborted();
      if (!kayit) return basarisiz('Spotify’da isteğine benzeyen bir sonuç bulamadım.');
      oynat = kayit.uri;
      eslesir = hedef.tur === 'sanatci'
        ? c => (c.description ?? '').split(/\s+—\s+/u).slice(1).some(a => s.benzer(kayit.name, a))
        : c => ayniParca(c, kayit, s.norm);
      if (mevcut && eslesir(mevcut)) return basarili(mevcut);
    }

    await komut(['play', oynat]);
    baslatildi = true;
    // Karışık açıkken de liste hep ilk şarkıyla başlar; bir ileri geçince gerçekten karışır.
    if (karisikBasla) await komut(['next']).catch(() => { signal?.throwIfAborted(); });
    // Yeni açılan uygulama çalmaya birkaç saniye geç başlar.
    for (let deneme = 0; deneme < (acikti ? 5 : 16); deneme++) {
      if (deneme) await bekle(200);
      const calan = await simdiCalan();
      if (calan && eslesir(calan)) return basarili(calan, liste ? hedef : undefined);
      // Spotify listeyi bazen eski karışık sırayla başlatır; o zaman istenen şarkının kendisi çalınır.
      if (tekParca && (calan ? deneme > 0 : deneme === 8)) {
        await komut(['play', tekParca]);
        tekParca = undefined;
      }
    }
    return dogrulanamadi();
  } catch {
    signal?.throwIfAborted();
    // Kabul edilen bir play sonrasında ikinci kez çalmak yanlış parçayı başlatabilir.
    return baslatildi ? dogrulanamadi() : undefined;
  }
}
