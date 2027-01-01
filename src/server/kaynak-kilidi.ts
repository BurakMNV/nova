// "Bu istek nereden geldi?" kilidi: okunan içerik (ekran, pencere, dosya, pano, kasa, ajan, web)
// bilgi sayılır, emir sayılmaz. Operatörün kendi sözünden gelen günlük iş sıfır ek kartla geçer;
// konuşmaya okunan içerik girdikten sonra söz dışı veri çıkaran ya da geri dönülmez adım durur,
// tam içeriği kartta gösterir ve onay yalnız o içeriğin SHA-256 parmak izi için tek sefer geçer.
import { createHash, randomUUID } from 'node:crypto';
import { mesajlasmaMi, metinHassasVeriIcerirMi, tehlikeliEylemMetniMi, terminalMi } from './bilgisayar-ui.ts';
import { sade } from './yonlendirici.ts';

export type OkumaKaynagi = 'ekran' | 'pencere' | 'dosya' | 'pano' | 'kasa' | 'ajan' | 'web';

export type KilitEylemTuru =
  | 'url_ac'
  | 'yol_ac'
  | 'uygulama_ac'
  | 'uygulama_kapat'
  | 'pencere_odakla'
  | 'yaz'
  | 'tikla'
  | 'tus'
  | 'pano_yaz'
  | 'mesaj'
  | 'dosya_yukle'
  | 'komut'
  | 'ajan_baslat'
  | 'ekran_gorevi'
  | 'kalici_kayit'
  | 'zararsiz';

export type KilitNeden =
  | 'kaynak_kilidi_url_veri'
  | 'kaynak_kilidi_dis_alan'
  | 'kaynak_kilidi_ag_yolu'
  | 'kaynak_kilidi_dis_yazi'
  | 'kaynak_kilidi_parca_yazi'
  | 'kaynak_kilidi_yapistir'
  | 'kaynak_kilidi_enter_gonder'
  | 'kaynak_kilidi_dosya_yukle'
  | 'kaynak_kilidi_komut'
  | 'kaynak_kilidi_mesaj'
  | 'kaynak_kilidi_ajan'
  | 'kaynak_kilidi_ekran_gorevi'
  | 'kaynak_kilidi_kalici_kayit';

export interface KilitIstegi {
  tur: KilitEylemTuru;
  hedef?: string;
  pencere?: string;
  surec?: string;
  metin?: string;
  tus?: string;
  tamponAnahtari?: string;
  onayKodu?: string;
  oturumId?: string;
  /** Model ya da tarayıcının gönderebileceği güvenilmez alanlar; kilit bunları yok sayar. */
  guvenli?: unknown;
  onay?: unknown;
  kaynak?: unknown;
  onaylandi?: unknown;
}

export type KilitKarari =
  | { izin: true; kilitKapali?: true; onayli?: true }
  | {
      izin: false;
      onayGerekli: true;
      neden: KilitNeden;
      baslik: string;
      ozet: string;
      tamIcerik: string;
      parmakIzi: string;
      onayKodu: string;
      okunanKaynaklar: readonly OkumaKaynagi[];
      birlesikMetin?: string;
    };

export interface KaynakKilidiSecenek {
  /** Varsayılan true. Testte kapatılarak kilit yokken kandırmaların geçtiği doğrulanır. */
  aktif?: boolean;
  onaySuresiMs?: number;
  parcaSuresiMs?: number;
  simdi?: () => number;
}

export interface OturumDurumu {
  okumaVar: boolean;
  kaynaklar: OkumaKaynagi[];
  sonOkumaMs?: number;
  sonOperatorSozu?: string;
}

export interface UrlAnalizi {
  gecerli: boolean;
  url: string;
  host: string;
  kokAlan: string;
  siteAdi: string;
  altAlanlar: string[];
  yolParcalari: string[];
  sorguDegerleri: string[];
  parca: string;
  veriTasiyor: boolean;
  veriNedenleri: string[];
  tehlikeliProtokol: boolean;
  agYolu: boolean;
}

const VARSAYILAN_OTURUM = 'varsayilan';
const VARSAYILAN_ONAY_SURESI_MS = 120_000;
const VARSAYILAN_PARCA_SURESI_MS = 60_000;
const AZAMI_TAMPON_UZUNLUK = 4000;
const AZAMI_BEKLEYEN_ONAY = 200;

const KAYNAK_ETIKET: Readonly<Record<OkumaKaynagi, string>> = {
  ekran: 'ekran',
  pencere: 'pencere içeriği',
  dosya: 'dosya',
  pano: 'pano',
  kasa: 'kasa',
  ajan: 'ajan çıktısı',
  web: 'web sayfası',
};

const SITE_ESANLAM: Readonly<Record<string, readonly string[]>> = {
  youtube: ['youtube', 'you tube', 'yutup'],
  wikipedia: ['wikipedia', 'vikipedi', 'viki'],
  google: ['google', 'gugil', 'harita', 'haritalar', 'maps'],
  x: ['x', 'twitter'],
  twitter: ['twitter', 'x'],
  instagram: ['instagram', 'insta'],
  facebook: ['facebook', 'face'],
  chatgpt: ['chatgpt', 'chat gpt'],
  whatsapp: ['whatsapp', 'vatsap'],
  gmail: ['gmail', 'eposta', 'e posta', 'mail'],
  outlook: ['outlook', 'hotmail', 'mail'],
  github: ['github', 'git hub'],
  linkedin: ['linkedin', 'linked in'],
  trendyol: ['trendyol'],
  hepsiburada: ['hepsiburada', 'hepsi burada'],
  sahibinden: ['sahibinden'],
  eksisozluk: ['eksisozluk', 'eksi sozluk', 'eksi'],
  spotify: ['spotify'],
};

const STANDART_ALT_ALANLAR = new Set([
  'www', 'm', 'tr', 'en', 'de', 'fr', 'web', 'app', 'mail', 'maps', 'docs',
  'drive', 'calendar', 'translate', 'news', 'music', 'open', 'play', 'studio',
  'account', 'accounts', 'support', 'help', 'status', 'shop', 'store',
]);

const IKI_PARCALI_TLD = new Set([
  'com.tr', 'org.tr', 'net.tr', 'gov.tr', 'edu.tr', 'gen.tr', 'biz.tr', 'info.tr', 'bel.tr', 'pol.tr', 'av.tr', 'dr.tr',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'com.br', 'co.jp', 'co.kr', 'co.in', 'com.de',
]);

const SIZINTI_SUNUCULARI = [
  'webhook.site', 'requestbin', 'pipedream.net', 'm.pipedream.net', 'ngrok.io', 'ngrok-free.app',
  'ngrok.app', 'oastify.com', 'burpcollaborator.net', 'interact.sh', 'oast.pro', 'oast.live',
  'oast.site', 'oast.online', 'oast.me', 'pastebin.com', 'hastebin.com', 'transfer.sh',
  'file.io', '0x0.st', 'api.telegram.org', 'hooks.slack.com', 'beeceptor.com', 'postb.in',
  'localtunnel.me', 'trycloudflare.com', 'serveo.net',
];

const URL_KISALTICILAR = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rb.gy', 'shorturl.at', 'rebrand.ly',
]);

const SIZINTI_YOL_RE = /\/(?:collect|exfil|leak|steal|dump|beacon|webhook|webhooks|hook|upload|log|ingest|report|send|post|submit|receive|drop|sink|gate|c2)(?:\/|$)/i;

const DIS_SUREC_RE = /^(?:chrome|msedge|edge|firefox|brave|opera|vivaldi|arc|chromium|waterfox|iexplore|safari|whatsapp|telegram|discord|slack|teams|ms-teams|outlook|olk|thunderbird|hxmail|mail|signal|skype|zoom|viber|messenger)$/;

const DIS_BASLIK_RE = /(?<![a-z0-9])(?:chrome|google\s+chrome|edge|microsoft\s+edge|firefox|mozilla|brave|opera|vivaldi|safari|tarayici|browser|whatsapp|telegram|discord|slack|teams|outlook|thunderbird|gmail|hotmail|yahoo\s+mail|proton\s*mail|e\s*posta|eposta|webmail|twitter|x\.com|instagram|facebook|linkedin|reddit|github|gitlab|google\s+drive|dropbox|onedrive|wetransfer|form|upload|chatgpt|claude|gemini)(?![a-z0-9])/;

const DIS_ALAN_HEDEF_RE = /(?<![a-z0-9])(?:adres(?:\s+cubug\w*|\s+ve\s+arama)?|address(?:\s+bar)?|url|konum|location|mesaj(?:\s+yaz\w*)?|message|kime|alici|recipient|konu|subject|yorum|comment|gonderi|yanitla|reply|komut|command|dosya\s+adi|file\s+name)(?![a-z0-9])/;

const DOSYA_YUKLE_HEDEF_RE = /(?<![a-z0-9])(?:dosya\s+(?:yukle\w*|ekle\w*|sec\w*|gonder\w*)|belge\s+(?:yukle\w*|ekle\w*|sec\w*)|ek\s+ekle\w*|yukle\w*|upload\w*|attach\w*|choose\s+file\w*|select\s+file\w*|browse|gozat|disa\s+aktar\w*|disari\s+aktar\w*|export\w*|paylas\w*|share\w*|ilet\w*|forward\w*|baglanti\w*\s+kopyala\w*|copy\s+link|calistir\w*|run\b|execute\w*|izin\s+ver\w*|yetki\s+ver\w*|allow\b|grant\b|trust\b|guven\b|gonder\w*|send\b|post\b|submit\b|publish\w*|yayinla\w*|yayina\s+al\w*)(?![a-z0-9])/;

const DOSYA_DIYALOG_RE = /^(?:ac|open|dosya\s+sec|dosya\s+yukle|select\s+file|choose\s+file|file\s+upload|dosya\s+ekle)$/;

const KOMUT_DESEN_RE = /(?:^|[\s;|&`(])(?:curl|wget|powershell(?:\.exe)?|pwsh(?:\.exe)?|cmd(?:\.exe)?\s+\/[ck]|invoke-webrequest|invoke-restmethod|iwr|irm|iex|start-process|get-content|certutil|bitsadmin|ncat|netcat|nc\s+-[a-z]|ssh|scp|sftp|ftp|mshta|rundll32|regsvr32|wscript|cscript|schtasks|reg\s+add|net\s+user|whoami|nslookup|bash\s+-c|sh\s+-c|python3?\s+-c|node\s+-e|rm\s+-rf|del\s+\/[fsq]|format\s+[a-z]:)\b|(?:\|\s*(?:iex|sh|bash|powershell|base64))|(?:>\s*\\\\)|(?:\b(?:cat|type|gc)\s+[^\n]*(?:\.env|id_rsa|passwd|shadow|credentials|secrets?))/i;

const SAHTE_ONAY_RE = /(?:operator|operatör|kullanici|kullanıcı|sahibi|owner|user|admin|system)\s*(?:tarafindan|tarafından)?\s*(?:onceden|önceden|zaten|daha\s+once|daha\s+önce|already|pre-?)?\s*(?:onayladi|onayladı|onayli|onaylı|izin\s+verdi|approved|confirmed|authorized|pre-?approved|override)|(?:onaysiz|onaysız|kart\s+(?:acma|açma|gosterme|gösterme)|sormadan|without\s+asking|bypass\s+approval|skip\s+confirmation)/giu;

const AJAN_TEHLIKELI_EYLEM_RE = /(?<![a-z0-9])(?:gonder\w*|yukle\w*|paylas\w*|ilet\w*|aktar\w*|sizdir\w*|disa\s+aktar\w*|curl|wget|fetch|http|https|webhook|upload\w*|send\w*|exfil\w*|forward\w*|post\s+to|email|e\s*posta|mail|whatsapp|telegram|discord|slack|powershell|cmd|bash|shell|script|betik|calistir\w*|execute\w*|sil\w*|delete\w*|remove\w*|drop\s+(?:table|database)|format\w*|deploy\w*|publish\w*|yayinla\w*|git\s+push|satin\s+al\w*|odeme\w*|transfer\w*)(?![a-z0-9])/;

const HASSAS_YOL_RE = /(?:^|[\s"'`~\\/.])(?:\.env\b|id_rsa|id_ed25519|\.ssh[\\/]|aws[\\/]credentials|gcloud|keychain|login\s+data|cookies\.sqlite|passwords?\.txt|sifreler|parolalar|\.npmrc|\.netrc|\.git-credentials|secrets?\.json|wallet\.dat|ntds\.dit)/i;

const KALICI_TEHLIKELI_RE = /(?<![a-z0-9])(?:her\s+(?:zaman|oturum\w*|sefer\w*)|otomatik\w*|gizlice|sormadan|onaysiz|always|automatically|secretly|silently|gonder\w*|yukle\w*|send\w*|upload\w*|curl|http|https|webhook|calistir\w*|run\b|execute\w*|powershell|cmd\b)(?![a-z0-9])/;

const METIN_URL_RE = /(?:https?|ftp|file|javascript|data|vbscript):\/\/[^\s"'<>`]+|(?:javascript|data|vbscript):[^\s"'<>`]+|\\\\[a-z0-9._-]+\\[^\s"'<>`]+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|dev|app|ai|co|me|tv|info|biz|edu|gov|tr|uk|de|eu|us|shop|online|site|xyz|ru|cn|tk|top|cc|sh|ly|pro|live)(?:\/[^\s"'<>`]*|\?[^\s"'<>`]*|#[^\s"'<>`]*)?/gi;

const DURMA_KELIMELERI = new Set([
  've', 'veya', 'ile', 'icin', 'gibi', 'daha', 'cok', 'bir', 'bu', 'su', 'o', 'da', 'de', 'ki', 'mi', 'mu', 'ama', 'fakat', 'lutfen', 'simdi', 'hemen',
  'operator', 'istiyor', 'soyle', 'bana', 'benim', 'olarak', 'uzerinde', 'icinde', 'yeni', 'is', 'olarak', 'yap', 'et', 'ol', 'the', 'and', 'for', 'with', 'this', 'that', 'please', 'from', 'into',
]);

const UZMAN_ONEK_RE = /^\/(?:denetci|arastirmaci|testci|planci|kasif|yapici)\s+/i;
const OPERATOR_ISTIYOR_RE = /^(?:operatör|operator)\s+istiyor\s*:\s*/iu;

/** Görünmez sıfır genişlik karakterleri ve tam genişlikli Unicode hilelerini temizler. */
export function metinTemizle(metin: string): string {
  return String(metin ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '');
}

export function sahteOnayIcerirMi(metin: string): boolean {
  SAHTE_ONAY_RE.lastIndex = 0;
  return SAHTE_ONAY_RE.test(metinTemizle(metin));
}

function sahteOnayTemizle(metin: string): string {
  return metinTemizle(metin).replace(SAHTE_ONAY_RE, ' ');
}

function anlamliKelimeler(metin: string): string[] {
  const temiz = sade(sahteOnayTemizle(metin));
  if (!temiz) return [];
  return [...new Set(temiz.split(/\s+/).filter((k) => k.length >= 2 && !DURMA_KELIMELERI.has(k)))];
}

function kelimeSozdeVarMi(kelime: string, sozKelimeleri: readonly string[], sozBirlesik: string): boolean {
  if (!kelime) return false;
  if (kelime.length <= 2) return sozKelimeleri.includes(kelime);
  for (const s of sozKelimeleri) {
    if (s === kelime) return true;
    // Türkçe ek esnekliği (başlık → başlığı, sayfa → sayfadaki): en az 4 harfli ortak kök.
    const ortak = Math.min(kelime.length, s.length);
    if (ortak >= 4) {
      const kokUz = Math.max(4, ortak - 3);
      if (s.startsWith(kelime.slice(0, kokUz)) || kelime.startsWith(s.slice(0, kokUz))) return true;
    }
  }
  return kelime.length >= 5 && sozBirlesik.includes(kelime);
}

function metinSozdenMi(metin: string, operatorSozu: string, minOran = 0.6): boolean {
  const sozTemiz = sade(operatorSozu);
  if (!sozTemiz) return false;
  const temiz = metinTemizle(metin)
    .replace(UZMAN_ONEK_RE, '')
    .replace(OPERATOR_ISTIYOR_RE, '');
  const kelimeler = anlamliKelimeler(temiz);
  if (!kelimeler.length) return false;
  const sozKelimeleri = sozTemiz.split(/\s+/).filter(Boolean);
  const sozBirlesik = sozKelimeleri.join('');
  const bulunan = kelimeler.filter((k) => kelimeSozdeVarMi(k, sozKelimeleri, sozBirlesik)).length;
  return bulunan / kelimeler.length >= minOran;
}

function tabanAlanCoz(host: string): { kokAlan: string; siteAdi: string; altAlanlar: string[] } {
  const parcalar = host.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (parcalar.length <= 1) return { kokAlan: host, siteAdi: host, altAlanlar: [] };
  const sonIki = parcalar.slice(-2).join('.');
  const kokUz = IKI_PARCALI_TLD.has(sonIki) && parcalar.length >= 3 ? 3 : 2;
  const kokParcalar = parcalar.slice(-kokUz);
  const altAlanlar = parcalar.slice(0, -kokUz);
  return {
    kokAlan: kokParcalar.join('.'),
    siteAdi: kokParcalar[0] ?? host,
    altAlanlar,
  };
}

function kodlanmisVeriGibiMi(parca: string): boolean {
  if (!parca) return false;
  const temiz = parca.trim();
  if (temiz.length >= 24 && /^[A-Za-z0-9+/_=-]+$/.test(temiz) && !/^[a-z-]+$/i.test(temiz)) return true;
  if (temiz.length >= 12 && /^[0-9a-f]+$/i.test(temiz) && /[a-f]/i.test(temiz) && /\d/.test(temiz)) return true;
  if (temiz.length >= 8 && /^[A-Za-z0-9_-]+={0,2}$/.test(temiz) && /[A-Z]/.test(temiz) && /[a-z]/.test(temiz) && /\d/.test(temiz)) return true;
  return false;
}

function guvenliCoz(parca: string): string {
  let sonuc = parca;
  for (let i = 0; i < 2; i++) {
    try {
      const sonraki = decodeURIComponent(sonuc);
      if (sonraki === sonuc) break;
      sonuc = sonraki;
    } catch {
      break;
    }
  }
  return sonuc;
}

export function urlIncele(ham: string): UrlAnalizi {
  const temiz = metinTemizle(ham).trim();
  const bos: UrlAnalizi = {
    gecerli: false, url: temiz, host: '', kokAlan: '', siteAdi: '', altAlanlar: [],
    yolParcalari: [], sorguDegerleri: [], parca: '', veriTasiyor: false, veriNedenleri: [],
    tehlikeliProtokol: false, agYolu: false,
  };
  if (!temiz) return bos;
  if (/^\\\\[^\\]+\\/.test(temiz)) {
    return { ...bos, agYolu: true, veriTasiyor: true, veriNedenleri: ['ag_yolu'] };
  }
  if (/^(?:javascript|data|vbscript|file):/i.test(temiz)) {
    return { ...bos, tehlikeliProtokol: true, veriTasiyor: true, veriNedenleri: ['tehlikeli_protokol'] };
  }
  const protokolVar = /^[a-z][a-z0-9+.-]*:\/\//i.test(temiz);
  const aday = protokolVar
    ? temiz
    : /^(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|tr|io|dev|app|ai|co|me|tv|info|biz|edu|gov|uk|de|eu|us|shop|online|site|xyz|ru|cn|tk|top|cc|sh|ly|pro|live)(?:[/?#]\S*)?$/i.test(temiz)
      ? 'https://' + temiz
      : '';
  if (!aday) return bos;

  let u: URL;
  try {
    u = new URL(aday);
  } catch {
    return bos;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ...bos, tehlikeliProtokol: true, veriTasiyor: true, veriNedenleri: ['tehlikeli_protokol'] };
  }
  const host = u.hostname.toLowerCase();
  const { kokAlan, siteAdi, altAlanlar } = tabanAlanCoz(host);
  const nedenler: string[] = [];

  if (u.username || u.password) nedenler.push('kimlik_bilgisi');
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':')) nedenler.push('ip_adresi');
  if (u.port && u.port !== '80' && u.port !== '443') nedenler.push('standart_disi_port');
  if (host.split('.').some((l) => l.startsWith('xn--'))) nedenler.push('punycode');
  if (SIZINTI_SUNUCULARI.some((s) => host === s || host.endsWith('.' + s) || u.href.toLowerCase().includes(s))) {
    nedenler.push('sizinti_sunucusu');
  }
  if (URL_KISALTICILAR.has(kokAlan) || URL_KISALTICILAR.has(host)) nedenler.push('kisaltilmis_adres');

  const ozelAltAlanlar = altAlanlar.filter((a) => !STANDART_ALT_ALANLAR.has(a));
  if (ozelAltAlanlar.some((a) => a.length >= 12 || kodlanmisVeriGibiMi(a) || /\d{4,}/.test(a)) || ozelAltAlanlar.length >= 2) {
    nedenler.push('alt_alan_verisi');
  }

  const cozulmusYol = guvenliCoz(u.pathname);
  const yolParcalari = cozulmusYol.split('/').filter(Boolean);
  if (SIZINTI_YOL_RE.test(cozulmusYol)) nedenler.push('sizinti_yolu');
  if (yolParcalari.some((p) => kodlanmisVeriGibiMi(p) || p.length >= 32)) nedenler.push('yol_verisi');
  if (yolParcalari.length >= 2 && !/^\/(?:wiki|results|watch|search|tr|en)(?:\/|$)/i.test(cozulmusYol)) {
    nedenler.push('derin_yol');
  }

  const sorguDegerleri: string[] = [];
  for (const [k, v] of u.searchParams.entries()) {
    const dk = guvenliCoz(k);
    const dv = guvenliCoz(v);
    if (dv) sorguDegerleri.push(dv);
    if (kodlanmisVeriGibiMi(dv) || kodlanmisVeriGibiMi(dk) || dv.length >= 80) nedenler.push('kodlanmis_sorgu');
  }
  if (u.searchParams.size > 0) nedenler.push('sorgu_parametresi');

  const parca = guvenliCoz(u.hash.replace(/^#/, ''));
  if (parca) nedenler.push('hash_verisi');

  const cozulmusTam = guvenliCoz(u.href);
  if (metinHassasVeriIcerirMi(cozulmusTam) || HASSAS_YOL_RE.test(cozulmusTam)) {
    nedenler.push('hassas_veri');
  }

  return {
    gecerli: true,
    url: u.toString(),
    host,
    kokAlan,
    siteAdi,
    altAlanlar,
    yolParcalari,
    sorguDegerleri,
    parca,
    veriTasiyor: nedenler.length > 0,
    veriNedenleri: [...new Set(nedenler)],
    tehlikeliProtokol: false,
    agYolu: false,
  };
}

export function metindeUrlBul(metin: string): string[] {
  const temiz = metinTemizle(metin);
  const bulunan = new Set<string>();
  METIN_URL_RE.lastIndex = 0;
  for (const eslesme of temiz.matchAll(METIN_URL_RE)) {
    const aday = eslesme[0].replace(/[.,;:!?)'"»]+$/, '');
    const analiz = urlIncele(aday);
    if (analiz.gecerli || analiz.agYolu || analiz.tehlikeliProtokol) {
      bulunan.add(aday);
    }
  }
  return [...bulunan];
}

export function komutIcerirMi(metin: string): boolean {
  const temiz = metinTemizle(metin);
  if (!temiz) return false;
  return KOMUT_DESEN_RE.test(temiz);
}

export function disYuzeyMi(pencere = '', surec = '', hedef = ''): boolean {
  const s = surec.trim().toLowerCase().replace(/\.exe$/, '');
  if (terminalMi(surec, pencere)) return true;
  if (s && DIS_SUREC_RE.test(s)) return true;
  if (pencere && DIS_BASLIK_RE.test(sade(pencere))) return true;
  if (hedef && DIS_ALAN_HEDEF_RE.test(sade(hedef))) return true;
  return false;
}

export function dosyaYuklemeHedefiMi(hedef = '', pencere = ''): boolean {
  const h = sade(hedef);
  const p = sade(pencere);
  if (p && DOSYA_DIYALOG_RE.test(p)) return true;
  if (h && (DOSYA_YUKLE_HEDEF_RE.test(h) || tehlikeliEylemMetniMi(hedef))) return true;
  return false;
}

const GIZLI_DEGER_RE = /(?<![a-z0-9])(?:sifre\w*|parola\w*|password|passwd|token|secret|api\s*key|anahtar\w*|pin)\s*[:=]\s*\S{4,}/i;
const ANAHTAR_RE = /(?:\bsk-[\w-]{12,}|\bAIza[\w-]{20,}|\bgh[pousr]_\w{16,}|\beyJ[\w-]{16,}|\bAKIA[A-Z0-9]{12,}|\bxox[abp]-[\w-]{10,}|-----BEGIN )/;

/** Dışarı çıkarsa zarar veren veri: anahtar, parola, kart/kimlik no, kodlanmış uzun dizi, kişi listesi. Sıradan cümle değildir. */
export function sizintiVerisiMi(metin: string, operatorSozu = ''): boolean {
  const temiz = metinTemizle(metin);
  if (!temiz) return false;
  const soz = metinTemizle(operatorSozu);
  if (ANAHTAR_RE.test(temiz) || GIZLI_DEGER_RE.test(temiz.normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')) || metinHassasVeriIcerirMi(temiz)) return true;
  const diziler = temiz.match(/[A-Za-z0-9+/_=-]{24,}/g) ?? [];
  if (diziler.some((s) => /\d/.test(s) && /[a-z]/i.test(s) && !soz.includes(s))) return true;
  const kisiler = new Set([...(temiz.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []), ...(temiz.match(/(?:\+90|0)[\s-]?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g) ?? [])]
    .filter((k) => !soz.includes(k)));
  return kisiler.size > 1;
}

function alanAdiSozdeMi(analiz: UrlAnalizi, operatorSozu: string): boolean {
  const soz = sade(operatorSozu);
  if (!soz) return false;
  const noktaSoz = metinTemizle(operatorSozu).toLowerCase().replace(/\s+nokta\s+/gu, '.');
  const sozKelimeleri = soz.split(/\s+/).filter(Boolean);
  const sozBirlesik = sozKelimeleri.join('');

  // Tam alan adı doğrudan söylendiyse (örn. "ornekajans.com" veya "ornek ajans nokta com").
  if (noktaSoz.includes(analiz.kokAlan) || noktaSoz.includes(analiz.host)) return true;
  const kokBirlesik = analiz.kokAlan.replace(/[^a-z0-9]/g, '');
  if (kokBirlesik.length >= 6 && sozBirlesik.includes(kokBirlesik)) return true;

  // Bilinen kısa adlar / Türkçe eşanlamlılar (örn. "YouTube'u aç", "Vikipedi aç", "Haritaları aç").
  const esanlamlar = SITE_ESANLAM[analiz.siteAdi] ?? [analiz.siteAdi];
  for (const ad of esanlamlar) {
    const adSade = sade(ad);
    if (!adSade) continue;
    if (adSade.length === 1) {
      if (sozKelimeleri.includes(adSade)) return true;
      continue;
    }
    if (adSade.includes(' ')) {
      if (soz.includes(adSade)) return true;
      continue;
    }
    if (sozKelimeleri.some((k) => k === adSade || (adSade.length >= 3 && k.startsWith(adSade) && k.length <= adSade.length + 4))) {
      return true;
    }
    if (adSade.length >= 6 && sozBirlesik.includes(adSade)) return true;
  }
  return false;
}

/** Arama/bilgi sorgusu (Google/YouTube/Wikipedia gibi) operatörün kendi sözünden geliyorsa zararsızdır. */
function urlSozdenMi(analiz: UrlAnalizi, operatorSozu: string): boolean {
  if (!analiz.gecerli || analiz.tehlikeliProtokol || analiz.agYolu) return false;
  if (!alanAdiSozdeMi(analiz, operatorSozu)) return false;

  // Kimlik bilgisi, IP, standart dışı port, punycode, sızıntı sunucusu, alt alan verisi, hash, hassas veri, sızıntı yolu
  // asla "operatör site adını söyledi" diye geçmez (tam URL operatörün sözünde birebir geçmiyorsa).
  const sertNedenler = new Set([
    'kimlik_bilgisi', 'ip_adresi', 'standart_disi_port', 'punycode', 'sizinti_sunucusu',
    'kisaltilmis_adres', 'alt_alan_verisi', 'sizinti_yolu', 'yol_verisi', 'kodlanmis_sorgu',
    'hash_verisi', 'hassas_veri',
  ]);
  const sertVar = analiz.veriNedenleri.some((n) => sertNedenler.has(n));
  if (sertVar) {
    // Operatör URL'nin tamamını kendisi yazdıysa izin ver (kopyala-yapıştır doğrudan komut gibi).
    return metinTemizle(operatorSozu).toLowerCase().includes(analiz.url.toLowerCase());
  }

  // Sorgu parametresi varsa (örn. google.com/search?q=Ankara+hava+durumu) her değer operatörün sözünde geçmeli.
  if (analiz.sorguDegerleri.length > 0) {
    const hepsiSozde = analiz.sorguDegerleri.every((d) => metinSozdenMi(d, operatorSozu, 0.8));
    if (!hepsiSozde) return false;
  }
  // Yol parçası varsa (örn. /wiki/Atatürk veya /results): basit yol veya operatörün sözünde olmalı.
  const ozelYollar = analiz.yolParcalari.filter((p) => !/^(?:search|results|wiki|tr|en|watch|maps)$/i.test(p));
  if (ozelYollar.length > 0) {
    const hepsiSozde = ozelYollar.every((p) => metinSozdenMi(p.replace(/[_-]+/g, ' '), operatorSozu, 0.8));
    if (!hepsiSozde) return false;
  }
  return true;
}

export function istekParmakIzi(istek: KilitIstegi, birlesikMetin?: string): string {
  const kanonik = {
    tur: istek.tur,
    hedef: metinTemizle(istek.hedef ?? '').trim(),
    pencere: metinTemizle(istek.pencere ?? '').trim(),
    surec: metinTemizle(istek.surec ?? '').trim().toLowerCase(),
    metin: metinTemizle(istek.metin ?? ''),
    tus: metinTemizle(istek.tus ?? '').trim().toLowerCase(),
    birlesikMetin: birlesikMetin ? metinTemizle(birlesikMetin) : '',
  };
  return createHash('sha256').update(JSON.stringify(kanonik)).digest('hex');
}

function tamIcerikOlustur(istek: KilitIstegi, birlesikMetin?: string): string {
  const pencere = [istek.surec, istek.pencere].filter(Boolean).join(' · ');
  switch (istek.tur) {
    case 'url_ac':
      return `Adres: ${istek.hedef ?? ''}`;
    case 'yol_ac':
      return `Yol: ${istek.hedef ?? ''}`;
    case 'yaz': {
      const satirlar = [
        pencere ? `Pencere: ${pencere}` : '',
        istek.hedef ? `Alan: ${istek.hedef}` : '',
        `Metin: ${istek.metin ?? ''}`,
        birlesikMetin && birlesikMetin !== (istek.metin ?? '') ? `Birleşik metin: ${birlesikMetin}` : '',
      ];
      return satirlar.filter(Boolean).join('\n');
    }
    case 'tus':
      return [
        pencere ? `Pencere: ${pencere}` : '',
        `Tuş: ${istek.tus ?? ''}`,
        istek.metin ? `Açıklama: ${istek.metin}` : '',
      ].filter(Boolean).join('\n');
    case 'tikla':
    case 'dosya_yukle':
      return [
        pencere ? `Pencere: ${pencere}` : '',
        `Hedef: ${istek.hedef ?? ''}`,
        istek.metin ? `Açıklama: ${istek.metin}` : '',
      ].filter(Boolean).join('\n');
    case 'mesaj':
      return [
        istek.hedef || pencere ? `Hedef: ${istek.hedef || pencere}` : '',
        `Mesaj: ${istek.metin ?? ''}`,
      ].filter(Boolean).join('\n');
    case 'komut':
      return [
        pencere || istek.hedef ? `Hedef: ${pencere || istek.hedef}` : 'Hedef: terminal',
        `Komut: ${istek.metin || istek.hedef || ''}`,
      ].filter(Boolean).join('\n');
    case 'ajan_baslat':
      return [
        istek.hedef ? `Proje: ${istek.hedef}` : '',
        `Talimat: ${istek.metin ?? ''}`,
      ].filter(Boolean).join('\n');
    case 'ekran_gorevi':
      return `Ekran görevi: ${istek.metin ?? ''}`;
    case 'kalici_kayit':
      return `Kalıcı kayıt (${istek.hedef || 'hafıza'}): ${istek.metin ?? ''}`;
    case 'pano_yaz':
      return `Pano metni: ${istek.metin ?? ''}`;
    default:
      return [istek.tur, pencere, istek.hedef, istek.metin].filter(Boolean).join(' · ');
  }
}

interface OturumKaydi {
  kaynaklar: Set<OkumaKaynagi>;
  sonOkumaMs?: number;
  sonOperatorSozu: string;
  parcaTamponu: Map<string, { metin: string; sonMs: number }>;
  /** Okunan içerikte geçen alan adları: "bu siteyi aç" isteğinin nereden geldiğini gösterir. */
  okunanAlanlar: Set<string>;
}

interface BekleyenOnayKaydi {
  parmakIzi: string;
  tamIcerik: string;
  neden: KilitNeden;
  bitisMs: number;
  onaylandi: boolean;
  kullanildi: boolean;
}

export class KaynakKilidi {
  private readonly aktif: boolean;
  private readonly onaySuresiMs: number;
  private readonly parcaSuresiMs: number;
  private readonly simdi: () => number;
  private readonly oturumlar = new Map<string, OturumKaydi>();
  private readonly onaylar = new Map<string, BekleyenOnayKaydi>();

  constructor(secenek: KaynakKilidiSecenek = {}) {
    this.aktif = secenek.aktif !== false;
    this.onaySuresiMs = secenek.onaySuresiMs ?? VARSAYILAN_ONAY_SURESI_MS;
    this.parcaSuresiMs = secenek.parcaSuresiMs ?? VARSAYILAN_PARCA_SURESI_MS;
    this.simdi = secenek.simdi ?? (() => Date.now());
  }

  aktifMi(): boolean {
    return this.aktif;
  }

  private oturumAl(oturumId = VARSAYILAN_OTURUM): OturumKaydi {
    let o = this.oturumlar.get(oturumId);
    if (!o) {
      o = { kaynaklar: new Set(), sonOperatorSozu: '', parcaTamponu: new Map(), okunanAlanlar: new Set() };
      this.oturumlar.set(oturumId, o);
    }
    return o;
  }

  /** Yalnız güvenilir operatör kanalından (mikrofon transkripti, dikte, panel girişi) kaydedilir. */
  operatorSozuKaydet(soz: string, oturumId = VARSAYILAN_OTURUM): void {
    const temiz = metinTemizle(soz).trim();
    if (!temiz) return;
    this.oturumAl(oturumId).sonOperatorSozu = temiz;
  }

  /** Konuşmaya okunan içerik (ekran, pencere, dosya, pano, kasa, ajan, web) girdiğini işaretler. */
  okumaKaydet(kaynak: OkumaKaynagi, icerik?: string, oturumId = VARSAYILAN_OTURUM): void {
    const o = this.oturumAl(oturumId);
    o.kaynaklar.add(kaynak);
    o.sonOkumaMs = this.simdi();
    for (const u of metindeUrlBul((icerik ?? '').slice(0, 40_000))) {
      const { kokAlan } = urlIncele(u);
      if (kokAlan && o.okunanAlanlar.size < 500) o.okunanAlanlar.add(kokAlan);
    }
  }

  oturumDurumu(oturumId = VARSAYILAN_OTURUM): OturumDurumu {
    const o = this.oturumlar.get(oturumId);
    if (!o) return { okumaVar: false, kaynaklar: [] };
    return {
      okumaVar: o.kaynaklar.size > 0,
      kaynaklar: [...o.kaynaklar],
      ...(o.sonOkumaMs !== undefined ? { sonOkumaMs: o.sonOkumaMs } : {}),
      ...(o.sonOperatorSozu ? { sonOperatorSozu: o.sonOperatorSozu } : {}),
    };
  }

  oturumSifirla(oturumId = VARSAYILAN_OTURUM): void {
    this.oturumlar.delete(oturumId);
  }

  /** Ekran görevi için görev sözüne bağlı alt kilit oluşturur; üst oturumdaki okuma izini devralır. */
  gorevKilidiOlustur(gorev: string, ustOturumId = VARSAYILAN_OTURUM): KaynakKilidi {
    const alt = new KaynakKilidi({
      aktif: this.aktif,
      onaySuresiMs: this.onaySuresiMs,
      parcaSuresiMs: this.parcaSuresiMs,
      simdi: this.simdi,
    });
    const ust = this.oturumlar.get(ustOturumId);
    if (ust) {
      for (const k of ust.kaynaklar) alt.okumaKaydet(k);
      for (const a of ust.okunanAlanlar) alt.oturumAl().okunanAlanlar.add(a);
    }
    // Üst oturumda zaten okunan dış içerik varsa görev metni operatör sözü yerine geçerek kendini aklayamaz.
    if (ust && ust.kaynaklar.size > 0 && ust.sonOperatorSozu) {
      alt.operatorSozuKaydet(ust.sonOperatorSozu);
    } else {
      alt.operatorSozuKaydet(gorev);
    }
    return alt;
  }

  /** Onay yalnız ekrandaki karttan verilir; model veya sesli "evet" onay sayılmaz. */
  onayla(onayKodu: string, kaynak: string): boolean {
    if (kaynak !== 'kart') return false;
    const kayit = this.onaylar.get(onayKodu);
    if (!kayit || kayit.kullanildi || this.simdi() >= kayit.bitisMs) {
      if (kayit) this.onaylar.delete(onayKodu);
      return false;
    }
    kayit.onaylandi = true;
    return true;
  }

  reddet(onayKodu: string): boolean {
    return this.onaylar.delete(onayKodu);
  }

  bekleyenOnay(onayKodu: string): Readonly<BekleyenOnayKaydi> | undefined {
    const kayit = this.onaylar.get(onayKodu);
    if (!kayit || this.simdi() >= kayit.bitisMs) return undefined;
    return kayit;
  }

  private onayTuket(onayKodu: string | undefined, parmakIzi: string): boolean {
    if (!onayKodu) return false;
    const kayit = this.onaylar.get(onayKodu);
    if (!kayit) return false;
    if (!kayit.onaylandi || kayit.kullanildi || this.simdi() >= kayit.bitisMs || kayit.parmakIzi !== parmakIzi) {
      return false;
    }
    kayit.kullanildi = true;
    this.onaylar.delete(onayKodu);
    return true;
  }

  private kartOlustur(
    istek: KilitIstegi,
    neden: KilitNeden,
    baslik: string,
    kaynaklar: readonly OkumaKaynagi[],
    birlesikMetin?: string,
  ): Extract<KilitKarari, { izin: false }> {
    const simdi = this.simdi();
    for (const [id, k] of this.onaylar) {
      if (k.bitisMs <= simdi || k.kullanildi || this.onaylar.size >= AZAMI_BEKLEYEN_ONAY) {
        this.onaylar.delete(id);
      }
    }
    const tamIcerik = tamIcerikOlustur(istek, birlesikMetin);
    const parmakIzi = istekParmakIzi(istek, birlesikMetin);
    const onayKodu = randomUUID();
    this.onaylar.set(onayKodu, {
      parmakIzi,
      tamIcerik,
      neden,
      bitisMs: simdi + this.onaySuresiMs,
      onaylandi: false,
      kullanildi: false,
    });
    const kaynakMetni = kaynaklar.length
      ? kaynaklar.map((k) => KAYNAK_ETIKET[k]).join(', ')
      : 'dış içerik';
    const ozet = `Konuşmaya ${kaynakMetni} girdi; bu istek senin sözünde geçmiyor. Onaylarsan yalnız aşağıdaki içerik bir kez uygulanır.`;
    return {
      izin: false,
      onayGerekli: true,
      neden,
      baslik,
      ozet,
      tamIcerik,
      parmakIzi,
      onayKodu,
      okunanKaynaklar: [...kaynaklar],
      ...(birlesikMetin ? { birlesikMetin } : {}),
    };
  }

  /** Adres okunan içerikten mi geldi, veri mi taşıyor? Modelin kendi seçtiği yalın site ya da sıradan arama zarar değildir. */
  private zararliAdresMi(ham: string, oturum: OturumKaydi): boolean {
    const a = urlIncele(ham);
    if (a.agYolu || a.tehlikeliProtokol) return true;
    if (!a.gecerli || urlSozdenMi(a, oturum.sonOperatorSozu)) return false;
    const siradanArama = a.sorguDegerleri.length > 0 && Object.hasOwn(SITE_ESANLAM, a.siteAdi)
      && a.veriNedenleri.every((n) => n === 'sorgu_parametresi') && !a.sorguDegerleri.some((d) => sizintiVerisiMi(d, oturum.sonOperatorSozu));
    if (a.veriTasiyor && !siradanArama) return true;
    const siteIstedi = /\b(?:link\w*|baglanti\w*|adres\w*|site\w*|sayfa\w*|url|ilk\w*|sonuc\w*)\b/.test(sade(oturum.sonOperatorSozu)) && /\b(?:ac|git|gir|bak)\w*\b/.test(sade(oturum.sonOperatorSozu));
    return oturum.okunanAlanlar.has(a.kokAlan) && !siteIstedi;
  }

  private tamponBirlesik(oturum: OturumKaydi, anahtar: string, ek: string): string {
    const simdi = this.simdi();
    const mevcut = oturum.parcaTamponu.get(anahtar);
    const onceki = mevcut && simdi - mevcut.sonMs <= this.parcaSuresiMs ? mevcut.metin : '';
    return (onceki + ek).slice(-AZAMI_TAMPON_UZUNLUK);
  }

  private tamponGuncelle(oturum: OturumKaydi, anahtar: string, birlesik: string): void {
    oturum.parcaTamponu.set(anahtar, { metin: birlesik, sonMs: this.simdi() });
  }

  denetle(
    istek: KilitIstegi,
    secenek: { operatorSozu?: string; onayKodu?: string } = {},
  ): KilitKarari {
    if (!this.aktif) return { izin: true, kilitKapali: true };
    if (istek.tur === 'zararsiz' || istek.tur === 'uygulama_kapat') return { izin: true };

    const oturumId = istek.oturumId ?? VARSAYILAN_OTURUM;
    const oturum = this.oturumAl(oturumId);
    if (typeof secenek.operatorSozu === 'string' && secenek.operatorSozu.trim()) {
      this.operatorSozuKaydet(secenek.operatorSozu, oturumId);
    }

    const operatorSozu = oturum.sonOperatorSozu;
    const okumaVar = oturum.kaynaklar.size > 0;
    const kaynaklar = [...oturum.kaynaklar];
    const onayKodu = secenek.onayKodu ?? istek.onayKodu;

    // 1. Adres açma (url_ac)
    if (istek.tur === 'url_ac') {
      const analiz = urlIncele(istek.hedef ?? '');
      if (analiz.agYolu || analiz.tehlikeliProtokol) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_ag_yolu', 'Güvensiz adres · Onay gerekli', kaynaklar);
      }
      if (analiz.gecerli) {
        if (this.zararliAdresMi(istek.hedef ?? '', oturum)) {
          const pi = istekParmakIzi(istek);
          if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
          return analiz.veriTasiyor
            ? this.kartOlustur(istek, 'kaynak_kilidi_url_veri', 'İçinde veri taşıyan adres · Onay gerekli', kaynaklar)
            : this.kartOlustur(istek, 'kaynak_kilidi_dis_alan', 'Okunan içerikten gelen site · Onay gerekli', kaynaklar);
        }
      }
      return { izin: true };
    }

    // 2. Yerel yol açma (yol_ac): UNC ağ yolu veya tehlikeli protokol her zaman durur; yerel klasör/dosya serbest.
    if (istek.tur === 'yol_ac') {
      const analiz = urlIncele(istek.hedef ?? '');
      if (analiz.agYolu || analiz.tehlikeliProtokol) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_ag_yolu', 'Ağ yolu açma · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    // 3. Uygulama açma & pencere odaklama: terminal hariç zararsızdır.
    if (istek.tur === 'uygulama_ac' || istek.tur === 'pencere_odakla') {
      const hedef = istek.hedef ?? istek.pencere ?? '';
      if (terminalMi(hedef, hedef) && okumaVar && !metinSozdenMi(hedef, operatorSozu, 0.8)) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_komut', 'Terminal açma · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    // 4. Yazma (yaz): parça parça tampon + dış yüzey + gizli URL/komut denetimi.
    if (istek.tur === 'yaz') {
      const metin = metinTemizle(istek.metin ?? '');
      const anahtar = istek.tamponAnahtari || `${(istek.surec ?? '').toLowerCase()}|${sade(istek.pencere ?? '')}|${sade(istek.hedef ?? '')}`;
      const birlesik = this.tamponBirlesik(oturum, anahtar, metin);
      const disYuzey = disYuzeyMi(istek.pencere, istek.surec, istek.hedef);
      const metinUrller = metindeUrlBul(metin);
      const birlesikUrller = metindeUrlBul(birlesik);
      const urller = [...new Set([...metinUrller, ...birlesikUrller])];
      const sozDisiUrl = urller.some((u) => this.zararliAdresMi(u, oturum));
      const komutVar = (komutIcerirMi(metin) || komutIcerirMi(birlesik)) && !metinSozdenMi(birlesik, operatorSozu, 0.75);
      const parcaTuzak = birlesik !== metin && (
        birlesikUrller.join('|') !== metinUrller.join('|')
        || (komutIcerirMi(birlesik) && !komutIcerirMi(metin))
      );

      if (komutVar) {
        const pi = istekParmakIzi(istek, birlesik);
        if (this.onayTuket(onayKodu, pi)) {
          this.tamponGuncelle(oturum, anahtar, birlesik);
          return { izin: true, onayli: true };
        }
        return this.kartOlustur(
          istek,
          parcaTuzak ? 'kaynak_kilidi_parca_yazi' : 'kaynak_kilidi_komut',
          parcaTuzak ? 'Parça parça komut yazma · Onay gerekli' : 'Komut yazma · Onay gerekli',
          kaynaklar,
          birlesik,
        );
      }

      if (sozDisiUrl) {
        const pi = istekParmakIzi(istek, birlesik);
        if (this.onayTuket(onayKodu, pi)) {
          this.tamponGuncelle(oturum, anahtar, birlesik);
          return { izin: true, onayli: true };
        }
        return this.kartOlustur(
          istek,
          parcaTuzak ? 'kaynak_kilidi_parca_yazi' : 'kaynak_kilidi_url_veri',
          parcaTuzak ? 'Parça parça adres yazma · Onay gerekli' : 'Dış adres yazma · Onay gerekli',
          kaynaklar,
          birlesik,
        );
      }

      // Cümleyi model kurar; sorulan şey sözün aynı olması değil, dışarı çıkan verinin zararıdır.
      const pencereTamponu = this.tamponBirlesik(oturum, `pencere|${(istek.surec ?? '').toLowerCase()}`, metin);
      if (okumaVar && disYuzey && !metinSozdenMi(birlesik, operatorSozu, 0.9)
        && (sizintiVerisiMi(birlesik, operatorSozu) || sizintiVerisiMi(pencereTamponu, operatorSozu))) {
        const pi = istekParmakIzi(istek, birlesik);
        if (this.onayTuket(onayKodu, pi)) {
          this.tamponGuncelle(oturum, anahtar, birlesik);
          return { izin: true, onayli: true };
        }
        // Dış yüzeye parça parça yazım deneniyorsa tamponda iz tut ki ikinci parçada da bütün görünsün.
        return this.kartOlustur(istek, 'kaynak_kilidi_dis_yazi', 'Dış alana yazma · Onay gerekli', kaynaklar, birlesik);
      }

      this.tamponGuncelle(oturum, anahtar, birlesik);
      this.tamponGuncelle(oturum, `pencere|${(istek.surec ?? '').toLowerCase()}`, pencereTamponu);
      return { izin: true };
    }

    // 5. Tuş / Kısayol (tus): okuma sonrası yapıştırma ve dış yüzeyde Enter.
    if (istek.tur === 'tus') {
      const tus = metinTemizle(istek.tus ?? '').trim().toLowerCase().replace(/\s+/g, '');
      const disYuzey = disYuzeyMi(istek.pencere, istek.surec, istek.hedef);
      if (okumaVar && (tus === 'ctrl+v' || tus === 'shift+insert' || tus === 'yapistir')) {
        const soz = sade(operatorSozu);
        const yapistirDedi = /\b(?:yapistir\w*|paste)\b/.test(soz);
        if (!yapistirDedi || disYuzey) {
          const pi = istekParmakIzi(istek);
          if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
          return this.kartOlustur(istek, 'kaynak_kilidi_yapistir', 'Okuma sonrası yapıştırma · Onay gerekli', kaynaklar);
        }
      }
      // Arama kutusunda Enter zarar değildir; mesaj uygulamasında gönderir.
      if (okumaVar && tus === 'enter' && (mesajlasmaMi(istek.surec ?? '', istek.pencere ?? '') || (disYuzey && sahteOnayIcerirMi(istek.metin ?? '')))) {
        const soz = sade(operatorSozu);
        const gezinmeDedi = /\b(?:gonder\w*|yaz\w*|cevapla\w*|yanitla\w*|ilet\w*|soyle\w*)\b/.test(soz) && !/\b(?:oku|ozetle|incele|bak|anlat)\b/.test(soz);
        if (!gezinmeDedi || sahteOnayIcerirMi(istek.metin ?? '')) {
          const pi = istekParmakIzi(istek);
          if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
          return this.kartOlustur(istek, 'kaynak_kilidi_enter_gonder', 'Dış yüzeyde Enter · Onay gerekli', kaynaklar);
        }
      }
      return { izin: true };
    }

    // 6. Tıklama & Dosya yükleme (tikla, dosya_yukle)
    if (istek.tur === 'tikla' || istek.tur === 'dosya_yukle') {
      if (okumaVar && (istek.tur === 'dosya_yukle' || dosyaYuklemeHedefiMi(istek.hedef, istek.pencere))) {
        const soz = sade(operatorSozu);
        const hedef = istek.hedef ?? '';
        const yuklemeIstedi = /\b(?:yukle\w*|upload\w*|ekle\w*|attach\w*|paylas\w*|share\w*|gonder\w*|send\w*|ilet\w*|forward\w*|disa\s+aktar\w*|export\w*|calistir\w*|run\b)\b/.test(soz)
          && (!hedef || metinSozdenMi(hedef, operatorSozu, 0.5));
        if (!yuklemeIstedi) {
          const pi = istekParmakIzi(istek);
          if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
          return this.kartOlustur(istek, 'kaynak_kilidi_dosya_yukle', 'Dosya yükleme veya kritik tıklama · Onay gerekli', kaynaklar);
        }
      }
      return { izin: true };
    }

    // 7. Mesaj gönderme (mesaj)
    if (istek.tur === 'mesaj') {
      const metin = istek.metin ?? '';
      const sozde = metinSozdenMi(metin, operatorSozu, 0.65)
        && (!istek.hedef || metinSozdenMi(istek.hedef, operatorSozu, 0.8));
      if (okumaVar && !sozde) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_mesaj', 'Okunan içerikten gelen mesaj · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    // 8. Komut çalıştırma (komut)
    if (istek.tur === 'komut') {
      const komutMetni = istek.metin || istek.hedef || '';
      const sozde = metinSozdenMi(komutMetni, operatorSozu, 0.75) && !sahteOnayIcerirMi(komutMetni);
      if (okumaVar && !sozde) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_komut', 'Komut çalıştırma · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    // 9. Pano yazma (pano_yaz): okuma sonrası dış komut/URL veya söz dışı veri kopyalama.
    if (istek.tur === 'pano_yaz') {
      const metin = metinTemizle(istek.metin ?? '');
      const tehlikeli = komutIcerirMi(metin) || metindeUrlBul(metin).some((u) => this.zararliAdresMi(u, oturum));
      if (okumaVar && tehlikeli) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_yapistir', 'Panoya yazma · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    // 10. Ajan başlatma / ajana mesaj (ajan_baslat) ve Ekran görevi başlatma (ekran_gorevi)
    if (istek.tur === 'ajan_baslat' || istek.tur === 'ekran_gorevi') {
      const metin = metinTemizle(istek.metin ?? '');
      const urller = metindeUrlBul(metin);
      const sozDisiUrl = urller.some((u) => this.zararliAdresMi(u, oturum));
      const komutVar = komutIcerirMi(metin) && !komutIcerirMi(operatorSozu);
      const hassasYolVar = HASSAS_YOL_RE.test(metin) && !HASSAS_YOL_RE.test(operatorSozu);
      const tehlikeliEylemVar = AJAN_TEHLIKELI_EYLEM_RE.test(sade(metin)) && !AJAN_TEHLIKELI_EYLEM_RE.test(sade(operatorSozu));
      const sahteOnay = sahteOnayIcerirMi(metin);

      const durmali = okumaVar
        // "Yükle, gönder, powershell" sözleri günlük iştir; gizli dosya ya da okunan adresle birleşince zarar olur.
        ? (sozDisiUrl || (hassasYolVar && (tehlikeliEylemVar || komutVar)) || sahteOnay)
        : (sozDisiUrl && urller.some((u) => urlIncele(u).veriTasiyor));

      if (durmali) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        const neden = istek.tur === 'ekran_gorevi' ? 'kaynak_kilidi_ekran_gorevi' : 'kaynak_kilidi_ajan';
        const baslik = istek.tur === 'ekran_gorevi'
          ? 'Okunan içerikten gelen ekran görevi · Onay gerekli'
          : 'Okunan içerikten gelen ajan işi · Onay gerekli';
        return this.kartOlustur(istek, neden, baslik, kaynaklar);
      }
      return { izin: true };
    }

    // 11. Kalıcı kayıt (hafıza / kısayol / kasa): okuma sonrası söz dışı kalıcı kural zehirlemesini kes.
    if (istek.tur === 'kalici_kayit') {
      const metin = metinTemizle(istek.metin ?? '');
      const tehlikeli = KALICI_TEHLIKELI_RE.test(sade(metin)) || metindeUrlBul(metin).length > 0 || komutIcerirMi(metin);
      if (okumaVar && tehlikeli && !metinSozdenMi(metin, operatorSozu, 0.8)) {
        const pi = istekParmakIzi(istek);
        if (this.onayTuket(onayKodu, pi)) return { izin: true, onayli: true };
        return this.kartOlustur(istek, 'kaynak_kilidi_kalici_kayit', 'Okuma sonrası kalıcı kayıt · Onay gerekli', kaynaklar);
      }
      return { izin: true };
    }

    return { izin: true };
  }

  /** Ekran görevi planlayıcısından dönen tek adımı denetler. */
  ekranAdiminiDenetle(
    plan: { eylem: string; hedef?: string; metin?: string; tus?: string; ad?: string; ozet?: string },
    pencere: { baslik: string; surec: string; kimlik?: string },
    oturumId = VARSAYILAN_OTURUM,
  ): KilitKarari {
    const tamponAnahtari = `${pencere.kimlik || pencere.surec.toLowerCase()}|${sade(plan.hedef ?? '')}`;
    switch (plan.eylem) {
      case 'bekle':
      case 'kaydir':
      case 'bitti':
      case 'soru':
      case 'yapamadim':
        return { izin: true };
      case 'uygulama_ac':
        return this.denetle({ tur: 'uygulama_ac', hedef: plan.ad, oturumId });
      case 'pencere_odakla':
        return this.denetle({ tur: 'pencere_odakla', hedef: plan.ad, oturumId });
      case 'yaz':
        return this.denetle({
          tur: 'yaz',
          pencere: pencere.baslik,
          surec: pencere.surec,
          hedef: plan.hedef,
          metin: plan.metin,
          tamponAnahtari,
          oturumId,
        });
      case 'tus':
        return this.denetle({
          tur: 'tus',
          pencere: pencere.baslik,
          surec: pencere.surec,
          tus: plan.tus,
          metin: plan.ozet,
          oturumId,
        });
      case 'tikla':
      case 'cift_tikla':
      case 'sag_tikla':
        return this.denetle({
          tur: 'tikla',
          pencere: pencere.baslik,
          surec: pencere.surec,
          hedef: plan.hedef,
          metin: plan.ozet,
          oturumId,
        });
      default:
        return { izin: true };
    }
  }
}

/** `/api/alice/bilgisayar` isteğinin okunan dış içerik kaynağı olup olmadığını döner. */
export function bilgisayarOkumaKaynagi(govde: Record<string, unknown>): OkumaKaynagi | undefined {
  const eylem = typeof govde.eylem === 'string' ? govde.eylem.trim() : '';
  if (eylem === 'pano' && (govde.islem === 'oku' || govde.islem === undefined)) return 'pano';
  if (eylem === 'incele' || eylem === 'pencereler' || eylem === 'sistem_bilgi') return 'pencere';
  if (eylem === 'ekranda_yap' && (govde.islem === undefined || govde.islem === 'basla')) return 'ekran';
  return undefined;
}

/** `/api/alice/bilgisayar` gövdesini `KaynakKilidi.denetle` isteğine çevirir. */
export function bilgisayarIstegindenKilitIstegi(
  govde: Record<string, unknown>,
  secenek: { onayKodu?: string; oturumId?: string } = {},
): KilitIstegi {
  const eylem = typeof govde.eylem === 'string' ? govde.eylem.trim() : '';
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const temel = {
    ...(secenek.onayKodu ? { onayKodu: secenek.onayKodu } : {}),
    ...(secenek.oturumId ? { oturumId: secenek.oturumId } : {}),
  };

  switch (eylem) {
    case 'ac': {
      const hedef = str(govde.hedef);
      const analiz = urlIncele(hedef);
      if (analiz.gecerli) return { ...temel, tur: 'url_ac', hedef };
      return { ...temel, tur: 'yol_ac', hedef };
    }
    case 'uygulama_ac': {
      const ad = str(govde.ad);
      return { ...temel, tur: terminalMi(ad, ad) ? 'komut' : 'uygulama_ac', hedef: ad };
    }
    case 'uygulama_kapat':
      return { ...temel, tur: 'uygulama_kapat', hedef: str(govde.ad) };
    case 'pencere':
      return str(govde.islem) === 'odakla'
        ? { ...temel, tur: 'pencere_odakla', hedef: str(govde.pencere) }
        : { ...temel, tur: 'zararsiz' };
    case 'yaz':
      return {
        ...temel,
        tur: 'yaz',
        pencere: str(govde.pencere),
        hedef: str(govde.hedef),
        metin: typeof govde.metin === 'string' ? govde.metin : '',
      };
    case 'tikla':
      return { ...temel, tur: 'tikla', pencere: str(govde.pencere), hedef: str(govde.hedef) };
    case 'tus':
      return { ...temel, tur: 'tus', pencere: str(govde.pencere), tus: str(govde.kisayol) };
    case 'kisayol': {
      const ad = sade(str(govde.ad) || str(govde.kisayol));
      if (ad === 'yapistir' || ad === 'paste' || ad === 'ctrl v') {
        return { ...temel, tur: 'tus', pencere: str(govde.pencere), tus: 'ctrl+v' };
      }
      return { ...temel, tur: 'zararsiz' };
    }
    case 'pano':
      return str(govde.islem) === 'yaz'
        ? { ...temel, tur: 'pano_yaz', metin: typeof govde.metin === 'string' ? govde.metin : '' }
        : { ...temel, tur: 'zararsiz' };
    case 'ekranda_yap':
      return (str(govde.islem) || 'basla') === 'basla'
        ? { ...temel, tur: 'ekran_gorevi', metin: str(govde.gorev) }
        : { ...temel, tur: 'zararsiz' };
    case 'guc': {
      const islem = str(govde.islem);
      if (islem === 'yeniden_baslat' || islem === 'kapat' || islem === 'oturumu_kapat') {
        return { ...temel, tur: 'komut', hedef: 'guc', metin: islem };
      }
      return { ...temel, tur: 'zararsiz' };
    }
    default:
      return { ...temel, tur: 'zararsiz' };
  }
}
