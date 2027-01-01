// Belirli bir şarkıyı Spotify masaüstü uygulamasında açıp çaldırır ve
// "çalıyor" demeden önce Spotify CLI veya Windows medya oturumundan (GSMTC) doğrular.
// Hem sözlü kısayollar hem doğrudan "şu şarkıyı aç" istekleri bu tek yoldan geçer.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
// @ts-expect-error Tarayıcı modülündeki saf maskeleme yardımcıları.
import { gizliDesenleriTemizle, hassasVeriTemizle } from '../../public/alice.js';
import { uiIptali } from './bilgisayar-ui.ts';
import { cliIleCal, yerelSpotifyCli, type SpotifyCliCalistir } from './spotify-cli.ts';

export class SpotifyCalHatasi extends Error {
  constructor(
    readonly durumKodu: number,
    mesaj: string,
    readonly kod?: string,
  ) {
    super(mesaj);
    this.name = 'SpotifyCalHatasi';
  }
}
import { ROOT } from './config.ts';
import { kaliciHassasTemizle } from './kalici-temiz.ts';
import type { MedyaDenetimi, MedyaOturumu } from './medya-oturumu.ts';
import { cleanEnv } from './runner/env.ts';

export const SPOTIFY_CAL_ZAMAN_ASIMI_MS = 18_000;
const DOGRULAMA_SURE_MS = 5_000;
const DOGRULAMA_ARALIK_MS = 400;

export type SpotifyHedefTuru = 'parca' | 'koleksiyon' | 'liste' | 'sanatci';
export type SpotifyMod = 'cal' | 'git';

export interface SpotifyKoleksiyonTanimi {
  anahtar: string;
  uri: string;
  webAdres: string;
  etiket: string;
  ipuclari: readonly string[];
}

export const SPOTIFY_KOLEKSIYONLAR: Readonly<Record<string, SpotifyKoleksiyonTanimi>> = Object.freeze({
  begenilenler: {
    anahtar: 'begenilenler',
    uri: 'spotify:collection:tracks',
    webAdres: 'https://open.spotify.com/collection/tracks',
    etiket: 'Beğenilen Şarkılar',
    ipuclari: ['begenilen', 'liked songs'],
  },
  albumler: {
    anahtar: 'albumler',
    uri: 'spotify:collection:albums',
    webAdres: 'https://open.spotify.com/collection/albums',
    etiket: 'Albümler',
    ipuclari: ['albumler', 'albums'],
  },
  sanatcilar: {
    anahtar: 'sanatcilar',
    uri: 'spotify:collection:artists',
    webAdres: 'https://open.spotify.com/collection/artists',
    etiket: 'Sanatçılar',
    ipuclari: ['sanatcilar', 'artists'],
  },
  podcastler: {
    anahtar: 'podcastler',
    uri: 'spotify:collection:podcasts',
    webAdres: 'https://open.spotify.com/collection/podcasts',
    etiket: 'Podcastler',
    ipuclari: ['podcast', 'podcasts'],
  },
  bolumler: {
    anahtar: 'bolumler',
    uri: 'spotify:collection:your-episodes',
    webAdres: 'https://open.spotify.com/collection/your-episodes',
    etiket: 'Bölümlerin',
    ipuclari: ['bolum', 'your episodes'],
  },
  ana_sayfa: {
    anahtar: 'ana_sayfa',
    uri: 'spotify:home',
    webAdres: 'https://open.spotify.com/',
    etiket: 'Ana Sayfa',
    ipuclari: ['ana sayfa', 'home', 'tumu', 'muzik'],
  },
});

export interface SpotifyHedef {
  mod: SpotifyMod;
  tur: SpotifyHedefTuru;
  uri: string;
  sorgu: string;
  etiket: string;
  kelimeler: string[];
  ipuclari: string[];
  webAdres: string;
  temizlendi?: boolean;
}

export interface SpotifyYedekKart {
  tur: 'muzik';
  baslik: string;
  adres: string;
  dugme: string;
  not: string;
}

export interface SpotifyBetikIstek {
  uri: string;
  sorgu: string;
  kelimeler: string[];
  mod?: SpotifyMod;
  tur?: SpotifyHedefTuru;
  ipuclari?: string[];
  tiklaZorla?: boolean;
}

export interface SpotifyBetikSonuc {
  ok: boolean;
  aramaAcildi?: boolean;
  gorunumDogrulandi?: boolean;
  yontem?: string;
  hedef?: string;
  tier?: number;
  kod?: string;
  hata?: string;
}

export type SpotifyCalistir = (istek: SpotifyBetikIstek) => Promise<SpotifyBetikSonuc>;

export interface SpotifyCalSonuc {
  ok: boolean;
  uygulamaAcik: boolean;
  caliyor: boolean;
  dogrulandi: boolean;
  uygulama: 'Spotify';
  parca?: string;
  hedef?: string;
  uri?: string;
  mesaj: string;
  kart?: SpotifyYedekKart;
}

export interface SpotifyCalSecenek {
  medya: MedyaDenetimi;
  platform?: NodeJS.Platform;
  spotifyCalistir?: SpotifyCalistir;
  spotifyCliCalistir?: SpotifyCliCalistir;
  sira?: number;
  karisik?: boolean;
  betikYolu?: string;
  bekle?: (ms: number) => Promise<void>;
  simdi?: () => number;
  mod?: SpotifyMod;
  konusma?: string;
  oncekiParca?: string;
  sonSorgu?: string;
}

const HASSAS_MUZIK_DESEN = /şifre|sifre|parola|password|token|api ?key|anahtar|kredi kart|kart numara|iban|tc kimlik|kimlik no|cvv|doğrulama kod|dogrulama kod|gizli kod/iu;

const SPOTIFY_URI_RE = /^(?:spotify:collection:(?:tracks|albums|artists|podcasts|your-episodes)|spotify:home|spotify:search:[A-Za-z0-9%._~+\-()!*']+|spotify:(?:track|album|artist|playlist|episode|show):[A-Za-z0-9]{10,40})$/;

const MUZIK_DOLGU = new Set([
  'sarki', 'sarkisi', 'sarkisini', 'sarkiyi', 'sarkilari', 'sarkilarini', 'sarkilarim', 'sarkilarimi', 'sarkilarima',
  'parca', 'parcasi', 'parcayi', 'muzik', 'muzigi', 'spotify', 'spotifyda', 'spotifydan', 'spotifya',
  'ac', 'cal', 'oynat', 'dinle', 'koy', 'baslat', 'git', 'goster', 'bak',
  'by', 'feat', 'ft', 'official', 'audio', 'video', 'remastered', 'version', 'live', 'edit', 'mix',
]);

const LISTE_ISARET = /\b(?:calma\s+liste\w*|playlist\w*|liste(?:m|me|mi|mden|mdeki|min|si|sini|sine|sinden|sindeki|sinin|leri|lerim|lerime|lerimi)?)\b/u;
const SANATCI_ISARET = /\b(?:sanatci(?:si|sina|sini|ya|yi|nin)?|sayfa(?:si|sina|sini)|profil(?:i|ine|ini)|sarkilari(?:ni|na)?)\b/u;
const GIT_EYLEM_RE = /\b(?:git|gider\w*|goster\w*|bak|menusu\w*|menude\w*|sayfa(?:si|sina|sini)|liste(?:m|me|mi|sini|sine)\s+(?:ac|git|goster))\b/u;
const CAL_EYLEM_RE = /\b(?:cal\w*|oynat\w*|dinle\w*|baslat\w*|koy\w*)\b/u;
const GENEL_HEDEF_DOLGU = new Set([
  'spotify', 'spotifyda', 'spotifydan', 'spotifya', 'sol', 'soldaki', 'menu', 'menude', 'menudeki', 'menusu', 'menusunu',
  'calma', 'liste', 'listem', 'listeme', 'listemi', 'listesi', 'listesini', 'listesine', 'playlist', 'playlisti', 'playlistim', 'playlistimi', 'playlistime',
  'listesinden', 'listesindeki', 'listesinin', 'listemden', 'listemdeki', 'listemin',
  'git', 'ac', 'cal', 'oynat', 'dinle', 'goster', 'baslat', 'benim', 'su', 'o', 'bir', 'bi', 'lutfen', 'bolumu', 'bolumune', 'kismi', 'kismina',
]);
const SANATCI_HEDEF_DOLGU = new Set([
  ...GENEL_HEDEF_DOLGU,
  'sanatci', 'sanatcisi', 'sanatcisina', 'sanatcisini', 'sayfa', 'sayfasi', 'sayfasina', 'sayfasini', 'profil', 'profili', 'profiline',
  'sarkilari', 'sarkilarini', 'sarkilarina', 'sarkilar', 'sarki', 'sarkisi', 'sarkisini', 'sarkiyi', 'parca', 'parcasi', 'parcayi',
]);
const HEDEF_DOLGU = new Set([...SANATCI_HEDEF_DOLGU, 'muzik', 'muzigi', 'muzikler', 'muzikleri', 'parcalar', 'parcalari']);

export function spotifyUriDogrula(uriHam: string): string | undefined {
  const temiz = uriHam.trim();
  return SPOTIFY_URI_RE.test(temiz) ? temiz : undefined;
}

function koleksiyonBul(norm: string): SpotifyKoleksiyonTanimi | undefined {
  if (/(?:^| )(?:begenilen(?:ler\w*| sarki\w*| liste\w*| muzik\w*| parca\w*)?|liked songs?|favori(?:ler\w*| sarki\w*))(?: |$)/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.begenilenler;
  }
  if (/(?:^| )(?:kayitli |kutuphane\w* |kitaplig\w* )?(?:albumlerim\w*|saved albums?)(?: |$)/u.test(norm) || /^albumler(?:e|i)?$/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.albumler;
  }
  if (/(?:^| )(?:takip ettigim |kayitli )?(?:sanatcilarim\w*|followed artists?)(?: |$)/u.test(norm) || /^sanatcilar(?:a|i)?$/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.sanatcilar;
  }
  if (/(?:^| )(?:podcastlerim\w*|kayitli podcast\w*|your podcasts?)(?: |$)/u.test(norm) || /^podcastler(?:e|i)?$/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.podcastler;
  }
  if (/(?:^| )(?:bolumlerim\w*|your episodes?)(?: |$)/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.bolumler;
  }
  if (/(?:^| )(?:ana sayfa\w*|anasayfa\w*|spotify home)(?: |$)/u.test(norm)) {
    return SPOTIFY_KOLEKSIYONLAR.ana_sayfa;
  }
  return undefined;
}

function koleksiyonSozleriniCikar(norm: string): string {
  return norm
    .replace(/\b(?:begenilen\w*|liked|songs?|favori\w*|albumlerim\w*|albumler\w*|sanatcilarim\w*|sanatcilar\w*|podcastlerim\w*|podcastler\w*|bolumlerim\w*|ana|sayfa\w*|anasayfa\w*|home|kayitli|takip|ettigim|kitaplig\w*|kutuphane\w*)\b/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function oncekiSarkiKirliliginiTemizle(
  sorgu: string,
  secenek: { oncekiParca?: string; sonSorgu?: string; konusma?: string } = {},
): { metin: string; temizlendi: boolean } {
  const hamKelimeler = sorgu.trim().split(/\s+/u).filter(Boolean);
  if (hamKelimeler.length <= 1) return { metin: sorgu.trim(), temizlendi: false };

  const konusmaNorm = secenek.konusma ? muzikNorm(secenek.konusma) : '';
  const konusmaKelimeler = konusmaNorm ? muzikKelimeleri(konusmaNorm, false) : [];
  const oncekiHavuz = muzikKelimeleri([secenek.oncekiParca ?? '', secenek.sonSorgu ?? ''].join(' '), true);

  // 1) Güncel konuşma metni varsa: operatörün bu turda hiç söylemediği ama önceki şarkıdan/tekrardan
  // sızan baştaki kelimeleri at.
  if (konusmaKelimeler.length > 0) {
    const tutulan = hamKelimeler.filter((k) => {
      const n = muzikNorm(k);
      if (!n) return false;
      return kelimeParcadaVarMi(n, konusmaKelimeler);
    });
    if (tutulan.length > 0 && tutulan.length < hamKelimeler.length) {
      return { metin: tutulan.join(' '), temizlendi: true };
    }
  }

  // 2) Konuşma metni yoksa bile, önceki çalan parçanın başlığı (veya son sorgu) yeni isteğin başına yapıştıysa ayıkla.
  // Tek başına ortak sanatçı adını ("Tarkan - Şımarık" → "Tarkan Kuzu Kuzu") asla kesme!
  if (oncekiHavuz.length > 0) {
    const parcaBolum = (secenek.oncekiParca ?? '').split(/\s+[-–—]\s+/u);
    const oncekiBaslikHavuz = parcaBolum.length >= 2
      ? muzikKelimeleri(parcaBolum.slice(1).join(' '), true)
      : muzikKelimeleri(secenek.sonSorgu ?? secenek.oncekiParca ?? '', true);
    let kes = 0;
    let baslikEslesmesi = false;
    while (kes < hamKelimeler.length) {
      const n = muzikNorm(hamKelimeler[kes]!);
      if (n && kelimeParcadaVarMi(n, oncekiHavuz)) {
        if (oncekiBaslikHavuz.length > 0 && kelimeParcadaVarMi(n, oncekiBaslikHavuz)) baslikEslesmesi = true;
        kes++;
      } else {
        break;
      }
    }
    if (kes > 0 && kes < hamKelimeler.length) {
      const kalan = hamKelimeler.slice(kes).join(' ');
      const kalanKoleksiyon = Boolean(koleksiyonBul(muzikNorm(kalan)));
      if ((kalanKoleksiyon || (kes >= 2 && baslikEslesmesi)) && (muzikKelimeleri(kalan, true).length > 0 || kalanKoleksiyon)) {
        return { metin: kalan, temizlendi: true };
      }
    }
  }

  // 3) Konuşma ve önceki parça bilinmese bile: sorgu bilinen bir koleksiyonla ("beğenilenler"...) bitiyor
  // ve öndeki kelimeler tekrarlı/yapışık bir kalıntıysa ("Mavi Deniz Mavi beğenilenler") ayıkla.
  const norm = muzikNorm(sorgu);
  const kol = koleksiyonBul(norm);
  if (kol) {
    const kalan = koleksiyonSozleriniCikar(norm).split(' ').filter((w) => w && !HEDEF_DOLGU.has(w));
    const tekrarliOnEk = kalan.length >= 2 && new Set(kalan).size < kalan.length;
    if (kalan.length === 0 || tekrarliOnEk) {
      return { metin: kol.etiket, temizlendi: kalan.length > 0 };
    }
  }

  return { metin: sorgu.trim(), temizlendi: false };
}

/** Model liste adını yazmayı unutunca operatörün kendi sözündeki Spotify bölümü kullanılır. */
export const sozdekiSpotifyBolumu = (konusma?: string): string | undefined =>
  konusma ? koleksiyonBul(muzikNorm(konusma))?.etiket : undefined;

const SIRALAR = ['ilk', 'birinci', 'ikinci', 'ucuncu', 'dorduncu', 'besinci', 'altinci', 'yedinci', 'sekizinci', 'dokuzuncu', 'onuncu'];

function siraBilgisi(soz: string) {
  const parcalar = soz.trim().split(/\s+/u);
  const kelimeler = parcalar.map(muzikNorm);
  for (let i = 0; i < kelimeler.length; i++) {
    const k = kelimeler[i]!;
    const konum = k === 'en' && /^(?:ustteki|alttaki)(?:ni)?$/.test(kelimeler[i + 1] ?? '');
    const kok = k.replace(/^ilki(?:ni)?$/, 'ilk').replace(/(?:su|si|sunu|sini|yu|yi|nu|ni)$/, '');
    const sayi = /^(\d+)(?: ?[iu]?nc[iu])?$/.exec(kok);
    const sira = konum ? (kelimeler[i + 1]!.startsWith('alt') ? -1 : 1)
      : kok === 'sonuncu' || k === 'son' ? -1
      : sayi ? Number(sayi[1])
      : SIRALAR.includes(kok) ? Math.max(1, SIRALAR.indexOf(kok)) : undefined;
    if (sira === undefined) continue;
    let son = i + (konum ? 2 : 1);
    const sirada = /^siradaki(?:ni)?$/.test(kelimeler[son] ?? '');
    if (sirada) son++;
    const parca = /^(?:sarki|parca)(?:yi|si|sini)?$/.test(kelimeler[son] ?? '');
    if (parca) son++;
    // "İlk aşkım", "ilk olarak" ve liste adındaki düz sayılar sıra değildir.
    if (!parca && !sirada && !konum) {
      if (sayi && k === sayi[1] && !parcalar[i]!.endsWith('.')) continue;
      if (son < kelimeler.length && !/^(?:ac|cal|oynat|baslat|koy|dinle|lutfen)$/.test(kelimeler[son]!)) continue;
    }
    return { sira, kalan: [...parcalar.slice(0, i), ...parcalar.slice(son)].join(' ') };
  }
  return undefined;
}

export function sozdekiSira(soz?: string): number | undefined {
  return soz ? siraBilgisi(soz)?.sira : undefined;
}

/**
 * Spotify isteğini temizler ve sınıflandırır:
 * - Bilinen Spotify koleksiyonları (spotify:collection:tracks vb.)
 * - Doğrudan izinli spotify: URI'leri
 * - Çalma listesi, sanatçı veya şarkı ayrımı
 * - Önceki şarkı adının yeni isteğe yapışmasını önleme
 */
export function spotifyHedefiCoz(
  sorguHam: string,
  secenek: { mod?: SpotifyMod; konusma?: string; oncekiParca?: string; sonSorgu?: string } = {},
): SpotifyHedef {
  const ham = sorguHam.trim().replace(/\s+/g, ' ');
  const dogrudanUri = spotifyUriDogrula(ham);
  if (dogrudanUri) {
    const bilinen = Object.values(SPOTIFY_KOLEKSIYONLAR).find((k) => k.uri === dogrudanUri);
    const mod: SpotifyMod = secenek.mod ?? (secenek.konusma && CAL_EYLEM_RE.test(muzikNorm(secenek.konusma)) && !GIT_EYLEM_RE.test(muzikNorm(secenek.konusma)) ? 'cal' : 'git');
    if (bilinen) {
      return {
        mod,
        tur: 'koleksiyon',
        uri: bilinen.uri,
        sorgu: bilinen.etiket,
        etiket: bilinen.etiket,
        kelimeler: muzikKelimeleri(bilinen.etiket, false),
        ipuclari: [...bilinen.ipuclari],
        webAdres: bilinen.webAdres,
      };
    }
    const parca = dogrudanUri.split(':');
    const webAdres = parca[1] === 'search'
      ? 'https://open.spotify.com/search/' + parca.slice(2).join(':')
      : 'https://open.spotify.com/';
    return {
      mod,
      tur: parca[1] === 'playlist' ? 'liste' : parca[1] === 'artist' ? 'sanatci' : 'koleksiyon',
      uri: dogrudanUri,
      sorgu: dogrudanUri,
      etiket: dogrudanUri,
      kelimeler: [],
      ipuclari: [],
      webAdres,
    };
  }

  const guvenliHam = guvenliMuzikSorgusu(ham);
  const konusmaNorm = secenek.konusma ? muzikNorm(secenek.konusma) : '';
  const hamNorm = muzikNorm(guvenliHam);
  const listeIstegi = LISTE_ISARET.test(hamNorm) || LISTE_ISARET.test(konusmaNorm) || koleksiyonBul(hamNorm);
  const ad = listeIstegi
    ? (siraBilgisi(guvenliHam)?.kalan ?? guvenliHam).split(' ').filter(k => muzikNorm(k) !== 'karisik').join(' ')
    : guvenliHam;
  const { metin: arinmis, temizlendi } = oncekiSarkiKirliliginiTemizle(ad || guvenliHam, secenek);
  const norm = muzikNorm(arinmis);

  const sadeceGitIstegi = (metinNorm: string) =>
    Boolean(metinNorm) && GIT_EYLEM_RE.test(metinNorm) && !CAL_EYLEM_RE.test(metinNorm);

  // 1) Bilinen koleksiyon / bölüm kontrolü
  const kol = koleksiyonBul(norm);
  if (kol) {
    const digerKelimeler = koleksiyonSozleriniCikar(norm).split(' ').filter((w) => w && !HEDEF_DOLGU.has(w) && !/^(?:sarkilar(?:in|imin|indan)|ilk|listede(?:ki)?|bastaki|bastan)$/.test(w));
    if (digerKelimeler.length === 0) {
      const mod = secenek.mod ?? (sadeceGitIstegi(konusmaNorm) || sadeceGitIstegi(hamNorm) ? 'git' : 'cal');
      return {
        mod,
        tur: 'koleksiyon',
        uri: kol.uri,
        sorgu: kol.etiket,
        etiket: kol.etiket,
        kelimeler: muzikKelimeleri(kol.etiket, false),
        ipuclari: [...kol.ipuclari],
        webAdres: kol.webAdres,
        ...(temizlendi ? { temizlendi: true } : {}),
      };
    }
  }

  // 2) Çalma listesi / sanatçı / şarkı sınıflandırması
  const birlesikNorm = [norm, konusmaNorm].filter(Boolean).join(' ');
  const listeMi = LISTE_ISARET.test(norm) || LISTE_ISARET.test(konusmaNorm);
  const sanatciMi = !listeMi && (SANATCI_ISARET.test(norm) || SANATCI_ISARET.test(konusmaNorm));
  const tur: SpotifyHedefTuru = listeMi ? 'liste' : sanatciMi ? 'sanatci' : 'parca';

  // Sorgudan yalnız görev/tür dolgularını temizle; asıl ad (şarkı/liste/sanatçı) bozulmaz.
  let temizSorgu = arinmis;
  if (tur === 'liste' || tur === 'sanatci' || GIT_EYLEM_RE.test(norm)) {
    const dolguSeti = tur === 'liste' ? GENEL_HEDEF_DOLGU : SANATCI_HEDEF_DOLGU;
    const parcalar = arinmis.split(/\s+/u).filter((p) => {
      const n = muzikNorm(p);
      return Boolean(n) && !dolguSeti.has(n);
    });
    if (parcalar.length > 0) temizSorgu = parcalar.join(' ');
  }

  const mod = secenek.mod ?? ((tur !== 'parca' || /\b(?:git|goster)\b/u.test(birlesikNorm)) && (sadeceGitIstegi(konusmaNorm) || sadeceGitIstegi(norm))
      ? 'git'
      : 'cal');

  const kelimeler = muzikKelimeleri(temizSorgu, true);
  return {
    mod,
    tur,
    uri: 'spotify:search:' + encodeURIComponent(temizSorgu),
    sorgu: temizSorgu,
    etiket: temizSorgu,
    kelimeler,
    ipuclari: kelimeler,
    webAdres: 'https://open.spotify.com/search/' + encodeURIComponent(temizSorgu),
    ...(temizlendi || temizSorgu !== guvenliHam ? { temizlendi: true } : {}),
  };
}

function muzikNorm(metin: string): string {
  return String(metin ?? '')
    .replace(/[İI]/gu, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function damerau(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return Math.max(m, n);
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i]![0] = i;
  for (let j = 0; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const maliyet = a[i - 1] === b[j - 1] ? 0 : 1;
      let enAz = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + maliyet);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        enAz = Math.min(enAz, d[i - 2]![j - 2]! + maliyet);
      }
      d[i]![j] = enAz;
    }
  }
  return d[m]![n]!;
}

function muzikKelimeleri(metin: string, dolguAt = false): string[] {
  const ham = muzikNorm(metin).split(' ').filter((k) => k.length >= 2 || /^\d+$/.test(k));
  if (!dolguAt) return [...new Set(ham)];
  const temiz = ham.filter((k) => !MUZIK_DOLGU.has(k));
  return [...new Set(temiz.length ? temiz : ham)];
}

function kelimeParcadaVarMi(kelime: string, havuz: readonly string[]): boolean {
  for (const p of havuz) {
    if (p === kelime) return true;
    const kisa = kelime.length <= p.length ? kelime : p;
    const uzun = kelime.length <= p.length ? p : kelime;
    if (kisa.length >= 3 && uzun.length - kisa.length <= 3 && uzun.startsWith(kisa)) return true;
    const maxUzunluk = Math.max(kelime.length, p.length);
    if (maxUzunluk >= 4 && damerau(kelime, p) <= (maxUzunluk >= 7 ? 2 : 1)) return true;
  }
  return false;
}

/** Şarkı/sanatçı sorgusunu doğrular; hassas bilgi veya geçersiz karakter varsa 400 fırlatır. */
export function guvenliMuzikSorgusu(sorguHam: string): string {
  const q = sorguHam.trim().replace(/\s+/g, ' ');
  const hassas = HASSAS_MUZIK_DESEN.test(q)
    || kaliciHassasTemizle(q) !== q
    || hassasVeriTemizle(q) !== q
    || gizliDesenleriTemizle(q) !== q;
  if (!q || q.length > 100 || /https?:\/\//i.test(q) || /[^\p{L}\p{N} ,.'’&+-]/u.test(q) || hassas) {
    throw new SpotifyCalHatasi(400, 'Şarkı veya sanatçı adı geçersiz.', 'gecersiz_sorgu');
  }
  return q;
}

export function spotifyYedekKarti(sorguHam: string, not?: string, webAdres?: string): SpotifyYedekKart {
  const dogrudanUri = spotifyUriDogrula(sorguHam);
  const bilinen = dogrudanUri ? Object.values(SPOTIFY_KOLEKSIYONLAR).find((k) => k.uri === dogrudanUri) : undefined;
  const q = bilinen ? bilinen.etiket : (dogrudanUri ?? guvenliMuzikSorgusu(sorguHam));
  const adres = webAdres ?? bilinen?.webAdres ?? ('https://open.spotify.com/search/' + encodeURIComponent(q));
  const baslik = webAdres || bilinen ? 'Spotify’da aç · ' + q : 'Spotify’da ara · ' + q;
  return {
    tur: 'muzik',
    baslik,
    adres,
    dugme: 'Spotify’da aç',
    not: not ?? 'Kart ekranda. Müzik henüz doğrulanmadı; istersen buradan Spotify’da açabilirsin.',
  };
}

/**
 * Windows GSMTC'den okunan "Sanatçı - Başlık" bilgisinin istenen şarkıya benzeyip benzemediğini denetler.
 * Aynı sanatçının yanlış şarkısını ("Tarkan Kuzu Kuzu" ↔ "Tarkan - Şımarık") eler;
 * yalnız sanatçı istendiyse ("Sezen Aksu" ↔ "Sezen Aksu - Gülümse") kabul eder.
 */
export function parcaIsteneneBenzerMi(sorgu: string, parca: string | undefined): boolean {
  if (!parca?.trim()) return false;
  const sorguKelimeler = muzikKelimeleri(sorgu, true);
  if (!sorguKelimeler.length) return false;

  const parcaNorm = muzikNorm(parca);
  const parcaKelimeler = muzikKelimeleri(parca, false);
  if (!parcaKelimeler.length) return false;

  const bolum = parca.split(/\s+[-–—]\s+/u);
  if (bolum.length >= 2) {
    const sanatciKelimeler = muzikKelimeleri(bolum[0]!, false);
    const baslikKelimeler = muzikKelimeleri(bolum.slice(1).join(' '), false);
    const sanatcidaVar = sorguKelimeler.filter((k) => kelimeParcadaVarMi(k, sanatciKelimeler));
    const kalan = sorguKelimeler.filter((k) => !kelimeParcadaVarMi(k, sanatciKelimeler));
    if (kalan.length === 0) {
      // Yalnız sanatçı istenmiş (ör. "Tarkan" / "Sezen Aksu"): sanatçıda tam eşleşti.
      return sanatcidaVar.length === sorguKelimeler.length;
    }
    const basliktaVar = kalan.filter((k) => kelimeParcadaVarMi(k, baslikKelimeler));
    const gerekenBaslik = kalan.length <= 2 ? kalan.length : Math.ceil(kalan.length * 0.65);
    return basliktaVar.length >= gerekenBaslik;
  }

  const sorguTemiz = sorguKelimeler.join(' ');
  if (parcaNorm.includes(sorguTemiz)) return true;
  const eslesen = sorguKelimeler.filter((k) => kelimeParcadaVarMi(k, parcaKelimeler)).length;
  const gereken = sorguKelimeler.length <= 2 ? sorguKelimeler.length : Math.ceil(sorguKelimeler.length * 0.65);
  return eslesen >= gereken;
}

function varsayilanSpotifyCalistir(betikYolu: string): SpotifyCalistir {
  return (istek) => new Promise((coz) => {
    const payloadB64 = Buffer.from(JSON.stringify(istek), 'utf8').toString('base64');
    const outDosya = path.join(tmpdir(), `orkestra-spotify-${process.pid}-${randomUUID()}.json`);
    const temizle = () => {
      try { rmSync(outDosya, { force: true }); } catch { /* geçici dosya */ }
    };
    execFile(
      'conhost.exe',
      ['--headless', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betikYolu, '-PayloadBase64', payloadB64, '-OutFile', outDosya],
      { env: cleanEnv(), signal: uiIptali.getStore(), windowsHide: true, timeout: SPOTIFY_CAL_ZAMAN_ASIMI_MS, maxBuffer: 1024 * 1024 },
      (hata, stdout) => {
        if (hata) {
          temizle();
          const sureDoldu = Boolean((hata as NodeJS.ErrnoException & { killed?: boolean }).killed)
            || (hata as NodeJS.ErrnoException).code === 'ETIMEDOUT';
          coz({
            ok: false,
            kod: sureDoldu ? 'zaman_asimi' : 'calistirma_hatasi',
            hata: sureDoldu ? 'Spotify araması zaman aşımına uğradı.' : 'Spotify masaüstü uygulaması kontrol edilemedi.',
          });
          return;
        }
        let metin = '';
        try {
          metin = readFileSync(outDosya, 'utf8').trim();
        } catch {
          metin = String(stdout ?? '').trim();
        } finally {
          temizle();
        }
        try {
          const veri = JSON.parse(metin) as SpotifyBetikSonuc;
          coz(veri && typeof veri === 'object' ? veri : { ok: false, kod: 'gecersiz_json', hata: 'Spotify yanıtı okunamadı.' });
        } catch {
          coz({ ok: false, kod: 'gecersiz_json', hata: 'Spotify yanıtı okunamadı.' });
        }
      },
    );
  });
}

function spotifyOturumuBul(oturumlar: readonly MedyaOturumu[]): MedyaOturumu | undefined {
  return oturumlar.find((o) => /spotify/i.test(o.kimlik));
}

const aktifSarkiCagrilari = new Map<string, Promise<SpotifyCalSonuc>>();

/**
 * Spotify'da belirli bir şarkıyı, sanatçıyı, çalma listesini veya koleksiyonu (ör. Beğenilen Şarkılar)
 * açar ya da çaldırır; sonucu CLI, Windows GSMTC veya pencere görünümünden doğrular.
 * Doğrulayamazsa ne olduğunu dürüstçe söyler ve yedek Spotify kartını döner.
 */
export async function spotifySarkiCal(sorguHam: string, sec: SpotifyCalSecenek): Promise<SpotifyCalSonuc> {
  const onHedef = spotifyHedefiCoz(sorguHam, sec);
  const sira = sec.sira ?? sozdekiSira(sec.konusma) ?? sozdekiSira(sorguHam);
  const karisik = sira === undefined && (sec.karisik ?? /\bkarisik\b/.test(muzikNorm([sec.konusma, sorguHam].join(' '))));
  const ad = spotifyUriDogrula(sorguHam) ?? muzikNorm(onHedef.sorgu);
  const anahtar = JSON.stringify([onHedef.mod, onHedef.tur, ad, sira ?? 1, karisik]);
  const devamEden = aktifSarkiCagrilari.get(anahtar);
  if (devamEden) return devamEden;

  const is = spotifySarkiCalIc(sorguHam, { ...sec, sira, karisik }, onHedef).finally(() => {
    if (aktifSarkiCagrilari.get(anahtar) === is) aktifSarkiCagrilari.delete(anahtar);
  });
  aktifSarkiCagrilari.set(anahtar, is);
  return is;
}

async function spotifySarkiCalIc(sorguHam: string, sec: SpotifyCalSecenek, onHedef: SpotifyHedef): Promise<SpotifyCalSonuc> {
  const platform = sec.platform ?? process.platform;
  const simdi = sec.simdi ?? Date.now;
  if (platform === 'win32' && onHedef.mod === 'cal') {
    // Özel pencere çalıştırıcısı verilen testler gerçek Spotify'a erişmez.
    const cli = sec.spotifyCliCalistir ?? (sec.spotifyCalistir || sec.betikYolu ? undefined : yerelSpotifyCli());
    if (cli) {
      const sonuc = await cliIleCal(onHedef, cli, {
        sira: sec.sira, karisik: sec.karisik, simdi, bekle: sec.bekle,
        norm: muzikNorm, benzer: parcaIsteneneBenzerMi,
      });
      if (sonuc) return sonuc;
    }
  }
  const bekle = sec.bekle ?? ((ms: number) => new Promise<void>((coz) => { setTimeout(coz, ms); }));

  const okuGuvenli = async () => {
    try {
      return await sec.medya.oku();
    } catch {
      return undefined;
    }
  };

  const ilkDurum = platform === 'win32' ? await okuGuvenli() : undefined;
  const ilkSpotify = ilkDurum ? spotifyOturumuBul(ilkDurum.oturumlar) : undefined;
  const hedef = spotifyHedefiCoz(sorguHam, {
    mod: sec.mod,
    konusma: sec.konusma,
    oncekiParca: sec.oncekiParca ?? ilkSpotify?.parca,
    sonSorgu: sec.sonSorgu,
  });
  const sorgu = hedef.sorgu;
  const ozelAdres = hedef.tur === 'koleksiyon' ? hedef.webAdres : undefined;

  const yedek = (mesaj: string, ek: Partial<SpotifyCalSonuc> = {}): SpotifyCalSonuc => ({
    ok: false,
    uygulamaAcik: ek.uygulamaAcik ?? false,
    caliyor: ek.caliyor ?? false,
    dogrulandi: false,
    uygulama: 'Spotify',
    ...(ek.parca ? { parca: ek.parca } : {}),
    mesaj,
    kart: spotifyYedekKarti(sorgu, mesaj, ozelAdres),
  });

  if (platform !== 'win32') {
    return yedek('Spotify’da doğrudan açma ve çalma yalnız Windows’ta desteklenir; yedek kartı ekrana koydum.');
  }

  const calistir = sec.spotifyCalistir ?? varsayilanSpotifyCalistir(sec.betikYolu ?? path.join(ROOT, 'scripts', 'spotify-cal.ps1'));

  // A) Yalnızca gezinme / bölüm açma ("beğenilenler listeme git", "albümlerime git", "sanatçı sayfasına git").
  if (hedef.mod === 'git') {
    const betikSonuc = await calistir({
      uri: hedef.uri,
      sorgu: hedef.sorgu,
      kelimeler: hedef.kelimeler,
      mod: 'git',
      tur: hedef.tur,
      ipuclari: hedef.ipuclari,
    });
    const acikMi = Boolean(ilkSpotify || ilkDurum?.acik.some((u) => u.ad === 'spotify') || betikSonuc.aramaAcildi);
    if (betikSonuc.ok && betikSonuc.gorunumDogrulandi !== false) {
      return {
        ok: true,
        uygulamaAcik: true,
        caliyor: ilkSpotify?.durum === 'Playing',
        dogrulandi: true,
        uygulama: 'Spotify',
        hedef: hedef.etiket,
        uri: hedef.uri,
        ...(ilkSpotify?.parca ? { parca: ilkSpotify.parca } : {}),
        mesaj: `Spotify’da ${hedef.etiket} bölümünü açtım.`,
      };
    }
    const neden = betikSonuc.hata || `Spotify’da ${hedef.etiket} bölümünün açıldığını doğrulayamadım.`;
    return yedek(
      `${neden} Yedek kartı ekrana koydum.`,
      { uygulamaAcik: acikMi, caliyor: ilkSpotify?.durum === 'Playing', ...(ilkSpotify?.parca ? { parca: ilkSpotify.parca } : {}) },
    );
  }

  // B) Parça veya sanatçı zaten Spotify medya oturumunda yüklüyse aramaya gerek yok.
  if ((hedef.tur === 'parca' || hedef.tur === 'sanatci') && ilkSpotify && parcaIsteneneBenzerMi(sorgu, ilkSpotify.parca)) {
    if (ilkSpotify.durum === 'Playing') {
      return {
        ok: true,
        uygulamaAcik: true,
        caliyor: true,
        dogrulandi: true,
        uygulama: 'Spotify',
        parca: ilkSpotify.parca,
        mesaj: `Spotify zaten çalıyor: ${ilkSpotify.parca}.`,
      };
    }
    await sec.medya.uygula(ilkSpotify.kimlik, 'oynat').catch(() => false);
    const son = simdi() + 2_500;
    while (simdi() < son) {
      await bekle(DOGRULAMA_ARALIK_MS);
      const guncel = await okuGuvenli();
      const sp = guncel ? spotifyOturumuBul(guncel.oturumlar) : undefined;
      if (sp?.durum === 'Playing' && parcaIsteneneBenzerMi(sorgu, sp.parca)) {
        return {
          ok: true,
          uygulamaAcik: true,
          caliyor: true,
          dogrulandi: true,
          uygulama: 'Spotify',
          parca: sp.parca,
          mesaj: `Spotify çalıyor: ${sp.parca}.`,
        };
      }
    }
  }

  // C) Spotify masaüstü uygulamasında URI'yi aç, çal düğmesine bas ve GSMTC ile doğrula.
  const oncekiDurum = ilkSpotify?.durum;
  const oncekiParca = ilkSpotify?.parca;
  const listeVeyaKoleksiyon = hedef.tur === 'koleksiyon' || hedef.tur === 'liste';

  const eslesirMi = (sp: MedyaOturumu | undefined, betik: SpotifyBetikSonuc): boolean => {
    if (!sp || sp.durum !== 'Playing') return false;
    if (!listeVeyaKoleksiyon) return parcaIsteneneBenzerMi(sorgu, sp.parca);
    if (oncekiDurum !== 'Playing') return true;
    if (sp.parca && sp.parca !== oncekiParca) return true;
    return betik.gorunumDogrulandi === true && Boolean(betik.yontem);
  };

  const dogrula = async (
    sureMs: number,
    betik: SpotifyBetikSonuc,
  ): Promise<{ basarili: true; parca?: string } | { basarili: false; oturum?: MedyaOturumu; acik: boolean }> => {
    const bitis = simdi() + sureMs;
    let oynatDenendi = false;
    let sonOturum: MedyaOturumu | undefined;
    let acik = false;
    for (;;) {
      const durum = await okuGuvenli();
      if (durum) {
        acik = durum.acik.some((u) => u.ad === 'spotify');
        const sp = spotifyOturumuBul(durum.oturumlar);
        sonOturum = sp;
        if (sp) acik = true;
        if (eslesirMi(sp, betik)) {
          return { basarili: true, parca: sp?.parca };
        }
        if (sp && sp.durum !== 'Playing' && !oynatDenendi && (listeVeyaKoleksiyon || parcaIsteneneBenzerMi(sorgu, sp.parca))) {
          oynatDenendi = true;
          await sec.medya.uygula(sp.kimlik, 'oynat').catch(() => false);
        }
      }
      if (simdi() >= bitis) return { basarili: false, oturum: sonOturum, acik };
      await bekle(DOGRULAMA_ARALIK_MS);
    }
  };

  const basariSonucu = (parca?: string): SpotifyCalSonuc => {
    if (listeVeyaKoleksiyon) {
      return {
        ok: true,
        uygulamaAcik: true,
        caliyor: true,
        dogrulandi: true,
        uygulama: 'Spotify',
        hedef: hedef.etiket,
        uri: hedef.uri,
        ...(parca ? { parca } : {}),
        mesaj: `Spotify’da ${hedef.etiket} çalıyor${parca ? ': ' + parca : ''}.`,
      };
    }
    return {
      ok: true,
      uygulamaAcik: true,
      caliyor: true,
      dogrulandi: true,
      uygulama: 'Spotify',
      ...(parca ? { parca } : {}),
      mesaj: `Spotify çalıyor${parca ? ': ' + parca : ''}.`,
    };
  };

  const betikIstegi = (tiklaZorla?: boolean): SpotifyBetikIstek => ({
    uri: hedef.uri,
    sorgu: hedef.sorgu,
    kelimeler: hedef.kelimeler,
    ...(hedef.tur !== 'parca' ? { mod: hedef.mod, tur: hedef.tur, ipuclari: hedef.ipuclari } : {}),
    ...(tiklaZorla ? { tiklaZorla: true } : {}),
  });

  let betikSonuc = await calistir(betikIstegi());
  if (betikSonuc.ok) {
    const ilkKontrol = await dogrula(betikSonuc.yontem === 'invoke' ? 2_400 : DOGRULAMA_SURE_MS, betikSonuc);
    if (ilkKontrol.basarili) return basariSonucu(ilkKontrol.parca);
    // CEF bazen InvokePattern'i sessizce yutar; bir kez doğrulanmış fare tıklaması dene.
    if (betikSonuc.yontem === 'invoke') {
      betikSonuc = await calistir(betikIstegi(true));
      if (betikSonuc.ok) {
        const ikinciKontrol = await dogrula(DOGRULAMA_SURE_MS, betikSonuc);
        if (ikinciKontrol.basarili) return basariSonucu(ikinciKontrol.parca);
        return dogrulanamadiSonucu(sorgu, betikSonuc, ikinciKontrol.oturum, ikinciKontrol.acik, yedek);
      }
    } else {
      return dogrulanamadiSonucu(sorgu, betikSonuc, ilkKontrol.oturum, ilkKontrol.acik, yedek);
    }
  }

  // Betik hata dönse bile (ör. zaman aşımı) gerçekten çalmaya başlamış mı diye son kez GSMTC kontrolü yap.
  const sonDurum = await okuGuvenli();
  const sonSp = sonDurum ? spotifyOturumuBul(sonDurum.oturumlar) : undefined;
  const acikMi = Boolean(sonSp || sonDurum?.acik.some((u) => u.ad === 'spotify') || betikSonuc.aramaAcildi);
  if (eslesirMi(sonSp, betikSonuc)) {
    return basariSonucu(sonSp?.parca);
  }
  return dogrulanamadiSonucu(sorgu, betikSonuc, sonSp, acikMi, yedek);
}

function dogrulanamadiSonucu(
  sorgu: string,
  betik: SpotifyBetikSonuc,
  oturum: MedyaOturumu | undefined,
  acik: boolean,
  yedek: (mesaj: string, ek?: Partial<SpotifyCalSonuc>) => SpotifyCalSonuc,
): SpotifyCalSonuc {
  if (oturum?.durum === 'Playing' && oturum.parca) {
    return yedek(
      `Spotify’da “${sorgu}” doğrulanamadı; şu an “${oturum.parca}” çalıyor. Yedek kartı ekrana koydum.`,
      { uygulamaAcik: true, caliyor: true, parca: oturum.parca },
    );
  }
  if (!acik && (betik.kod === 'spotify_yok' || betik.kod === 'spotify_acilmadi')) {
    return yedek(
      `${betik.hata || 'Spotify uygulamasını açamadım.'} Yedek kartı ekrana koydum.`,
      { uygulamaAcik: false, caliyor: false },
    );
  }
  const neden = betik.ok
    ? `Spotify’da “${sorgu}” için oynatma başladığını Windows medya oturumundan doğrulayamadım.`
    : (betik.hata || `Spotify’da “${sorgu}” başlatılamadı.`);
  return yedek(
    `${neden} Yedek kartı ekrana koydum.`,
    { uygulamaAcik: acik, caliyor: false, ...(oturum?.parca ? { parca: oturum.parca } : {}) },
  );
}
