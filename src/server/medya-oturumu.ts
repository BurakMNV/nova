// Medya komutunun hedefi ve istenen durumu: Windows'taki medya oturumları okunur, yalnız doğru olana dokunulur.
// Klavyenin medya tuşu aç/kapa çalışır; "durdur" derken başlatabildiği için burada kullanılmaz.

export type MedyaEylemi = 'oynat' | 'duraklat';

export interface MedyaOturumu {
  /** Windows'un verdiği uygulama kimliği, ör. "Spotify.exe", "Chrome". */
  kimlik: string;
  /** Playing, Paused, Stopped, Opened, Closed ya da geçiş sırasında Changing. */
  durum: string;
  /** Tarayıcıdaki içeriğin doğrulanan sitesi. */
  siteler: string[];
  parca?: string;
}

export interface AcikUygulama { ad: string; yasSn: number }

export interface MedyaDenetimi {
  /** Medya oturumları ve penceresi açık müzik uygulamaları. */
  oku(): Promise<{ oturumlar: MedyaOturumu[]; acik: AcikUygulama[] }>;
  /** Uygulama isteği kabul ettiyse true. */
  uygula(kimlik: string, eylem: MedyaEylemi): Promise<boolean>;
  /** Oturumu henüz olmayan uygulamanın kendi penceresine kesin "oynat" gönderir (aç/kapa değil). */
  oynatKomutu(uygulama: string): Promise<void>;
}

const UYGULAMALAR: readonly [RegExp, string, boolean][] = [
  [/spotify/i, 'Spotify', false], [/netflix/i, 'Netflix', false], [/youtube/i, 'YouTube', false],
  [/chrome/i, 'Chrome', true], [/msedge|microsoftedge/i, 'Edge', true], [/firefox|^[0-9a-f]{16}$/i, 'Firefox', true],
  [/brave/i, 'Brave', true], [/opera/i, 'Opera', true],
];
const SITELER: Record<string, string> = { youtube: 'YouTube', netflix: 'Netflix', spotify: 'Spotify' };
const DURAN = new Set(['Paused', 'Stopped', 'Opened', 'Closed']);

function uygulama(kimlik: string): { ad: string; tarayici: boolean } {
  const bilinen = UYGULAMALAR.find(([desen]) => desen.test(kimlik));
  if (bilinen) return { ad: bilinen[1], tarayici: bilinen[2] };
  return { ad: (kimlik.split(/[\\!]/).pop() ?? '').replace(/\.exe$/i, '') || 'Bilinmeyen uygulama', tarayici: false };
}

export type MedyaKarari = { kimlik: string; ad: string; parca?: string } | { zaten: string; ad: string; parca?: string } | { bilinmiyor: string };

/** Hangi oturuma dokunulacağını seçer; emin değilse nedenini döndürür. */
export function medyaKarari(oturumlar: readonly MedyaOturumu[], eylem: MedyaEylemi, hedef?: string): MedyaKarari {
  const hepsi = oturumlar.map((o) => ({ ...o, ...uygulama(o.kimlik) }));
  let adaylar = hepsi;
  if (hedef) {
    const h = hedef.trim().toLowerCase();
    const site = SITELER[h];
    const ad = site ?? (h === 'tarayici' ? 'Tarayıcı' : hedef.trim().charAt(0).toLocaleUpperCase('tr-TR') + hedef.trim().slice(1));
    adaylar = hepsi.filter((o) => (h === 'tarayici' ? o.tarayici : o.ad.toLowerCase() === h || o.kimlik.toLowerCase().includes(h)));
    if (!adaylar.length && site) adaylar = hepsi.filter((o) => o.tarayici && o.siteler.includes(h)).map((o) => ({ ...o, ad: site }));
    if (!adaylar.length) {
      const tarayici = site ? hepsi.find((o) => o.tarayici) : undefined;
      return { bilinmiyor: tarayici
        ? `${tarayici.ad} içinde açık medya var ama ${ad} olduğunu doğrulayamadım; dokunmadım. “${tarayici.ad} medyasını ${eylem === 'oynat' ? 'devam ettir' : 'durdur'}” dersen yaparım.`
        : `${ad} için açık medya bulamadım; hiçbir şeye dokunmadım.` };
    }
  }
  const adlar = (liste: typeof hepsi) => [...new Set(liste.map((o) => o.ad))].join(', ');
  const calan = adaylar.filter((o) => o.durum === 'Playing');
  const bekleyen = adaylar.filter((o) => o.durum === 'Paused');
  const duran = bekleyen.length ? bekleyen : adaylar.filter((o) => DURAN.has(o.durum));
  if (eylem === 'oynat' && calan.length) return { zaten: `${adlar(calan)} zaten çalıyor${calan[0]?.parca ? ': ' + calan[0].parca : ''}.`, ad: calan[0]!.ad, parca: calan[0]!.parca };
  const uygun = eylem === 'duraklat' ? calan : duran;
  if (uygun.length > 1 || (uygun[0] && hepsi.filter(o => o.kimlik === uygun[0]!.kimlik).length > 1)) {
    return { bilinmiyor: `Birden çok açık medya var: ${adlar(uygun)}. Dokunmadım. Hangisi?` };
  }
  if (uygun[0]) return { kimlik: uygun[0].kimlik, ad: uygun[0].ad, parca: uygun[0].parca };
  const okunamayan = adaylar.filter((o) => o.durum !== 'Playing' && !DURAN.has(o.durum));
  if (okunamayan.length) return { bilinmiyor: `${adlar(okunamayan)} için medya durumu okunamadı; dokunmadım.` };
  if (duran.length) return { zaten: `${adlar(duran)} zaten duruyor.`, ad: duran[0]!.ad };
  return { bilinmiyor: eylem === 'oynat' ? 'Devam ettirilecek açık medya bulamadım.' : 'Çalan bir şey bulamadım.' };
}

/** Kendi penceresi olan müzik uygulamaları: açılmaları ve ilk parçayı hazırlamaları beklenir. */
const MUZIK_UYGULAMALARI = ['spotify', 'vlc', 'itunes', 'applemusic', 'tidal', 'deezer'] as const;
/** "VLC media player" → "vlc"; müzik uygulaması değilse undefined. */
export const muzikUygulamasi = (ad: string | undefined): string | undefined => {
  const sade = ad?.toLowerCase().replace(/ /g, '');
  return MUZIK_UYGULAMALARI.find((m) => sade?.startsWith(m));
};
const ACILIS_BEKLEME_MS = 12_000;
const YENI_SN = 30;

export interface MedyaSonucu {
  ok: boolean;
  /** Uygulamanın açık olması müziğin çaldığı anlamına gelmez; ikisi ayrı bildirilir. */
  uygulamaAcik?: boolean;
  caliyor: boolean;
  uygulama?: string;
  parca?: string;
  mesaj: string;
}

export interface MedyaSecenek {
  uygulama?: string;
  /** Az önce açılan müzik uygulaması; ad söylenmediyse hedef odur. */
  acilan?: string;
  /** Hedef müzik uygulaması kapalıysa açar. */
  ac?: (ad: string) => Promise<void>;
  bekle?: (ms: number) => Promise<void>;
  simdi?: () => number;
}

/**
 * İstenen durumu yalnız doğru uygulamaya uygular ve sonucu yeniden okuyarak doğrular.
 * Hedef bilinmiyorsa `bilinmiyor` döner ve hiçbir şeye dokunulmaz.
 */
export async function medyaUygula(d: MedyaDenetimi, eylem: MedyaEylemi, sec: MedyaSecenek = {}): Promise<MedyaSonucu | { bilinmiyor: string }> {
  const simdi = sec.simdi ?? Date.now;
  const bekle = sec.bekle ?? ((ms: number) => new Promise<void>((coz) => { setTimeout(coz, ms); }));
  let { oturumlar, acik } = await d.oku();

  if (eylem === 'duraklat') {
    const karar = medyaKarari(oturumlar, eylem, sec.uygulama);
    if ('bilinmiyor' in karar) return karar;
    if ('zaten' in karar) return { ok: true, caliyor: false, uygulama: karar.ad, mesaj: karar.zaten };
    await d.uygula(karar.kimlik, eylem);
    for (let i = 0; i < 5; i++) {
      if (!(await d.oku()).oturumlar.some((o) => o.kimlik === karar.kimlik && o.durum === 'Playing')) {
        return { ok: true, caliyor: false, uygulama: karar.ad, mesaj: `${karar.ad} duraklatıldı.` };
      }
      await bekle(300);
    }
    return { ok: false, caliyor: true, uygulama: karar.ad, mesaj: `${karar.ad} duraklatılamadı, hâlâ çalıyor.` };
  }

  const acikMi = (ad: string) => acik.find((u) => u.ad === ad);
  const acilan = muzikUygulamasi(sec.acilan);
  let hedef = muzikUygulamasi(sec.uygulama) ?? sec.uygulama ?? acilan;
  if (!hedef && !oturumlar.length) hedef = acik[0]?.ad;
  const muzik = Boolean(muzikUygulamasi(hedef));
  let yeni = Boolean(acilan && hedef === acilan);
  if (hedef && muzik && !yeni && !acikMi(hedef) && 'bilinmiyor' in medyaKarari(oturumlar, eylem, hedef) && sec.ac) {
    await sec.ac(hedef);
    yeni = true;
  }
  if (hedef && (acikMi(hedef)?.yasSn ?? Infinity) < YENI_SN) yeni = true;
  const ad = hedef ? uygulama(hedef).ad.replace(/^\p{Ll}/u, (h) => h.toLocaleUpperCase('tr-TR')) : 'Müzik';
  const caliyor = (k: { ad: string; parca?: string }, mesaj: string): MedyaSonucu =>
    ({ ok: true, uygulamaAcik: true, caliyor: true, uygulama: k.ad, ...(k.parca ? { parca: k.parca } : {}), mesaj });
  const calisiyorMetni = (k: { ad: string; parca?: string }) => `${k.ad} çalıyor${k.parca ? ': ' + k.parca : ''}.`;

  let gonderildi = false;
  /** Oturum gelene ve çalana dek dener; oynat kesin komuttur, yinelenmesi çalanı durdurmaz. */
  const dene = async (sureMs: number): Promise<MedyaSonucu | { bilinmiyor: string } | undefined> => {
    const son = simdi() + sureMs;
    let sonGonderim = -Infinity;
    for (;;) {
      const karar = medyaKarari(oturumlar, 'oynat', hedef);
      if ('zaten' in karar) return caliyor(karar, gonderildi ? calisiyorMetni(karar) : karar.zaten);
      if ('kimlik' in karar && simdi() - sonGonderim >= 1500) {
        sonGonderim = simdi();
        gonderildi = await d.uygula(karar.kimlik, 'oynat') || gonderildi;
      } else if ('bilinmiyor' in karar && !muzik) return karar;
      if (simdi() >= son) return undefined;
      await bekle(400);
      ({ oturumlar, acik } = await d.oku());
    }
  };
  const ilk = await dene(yeni ? ACILIS_BEKLEME_MS : 4_000);
  if (ilk) return ilk;
  const uygulamaAcik = Boolean(hedef && acikMi(hedef)) || !muzik;
  if (!uygulamaAcik) return { ok: false, uygulamaAcik, caliyor: false, uygulama: ad, mesaj: `${ad} açılmadı, müziği başlatamadım.` };
  if (hedef && muzik && !gonderildi) {
    await d.oynatKomutu(hedef);
    gonderildi = true;
    const sonuc = await dene(3_000);
    if (sonuc) return sonuc;
    if ('bilinmiyor' in medyaKarari(oturumlar, 'oynat', hedef)) {
      return { ok: false, uygulamaAcik, caliyor: false, uygulama: ad, mesaj: `${ad} açık ama çalacak bir şey seçili değil.` };
    }
  }
  return { ok: false, uygulamaAcik, caliyor: false, uygulama: ad, mesaj: `${ad} açık ama müziği başlatamadım; oynatma başlamadı.` };
}
