// Anında yerel komutlar: modele sormadan bilgisayarda çalışan kısa işler.
// Bu dosya hem tarayıcıda (uyandırma sözünden hemen sonra) hem sunucuda (doğrulama) kullanılır.

/** Varsayılan uygulama listesi: söylenen ad → Windows'ta açılacak hedef. Operatör sesli asistan dosyası ile ekler. */
export const VARSAYILAN_UYGULAMALAR = Object.freeze({
  'not defteri': 'notepad.exe',
  'hesap makinesi': 'calc.exe',
  'dosya gezgini': 'explorer.exe',
  'gorev yoneticisi': 'taskmgr.exe',
  'ayarlar': 'ms-settings:',
  'paint': 'mspaint.exe',
  'spotify': 'spotify:',
  'chrome': 'chrome.exe',
  'tarayici': 'chrome.exe',
  'edge': 'msedge.exe',
  'vs code': 'code',
  'whatsapp': 'whatsapp:',
  'discord': 'discord:',
  'telegram': 'tg:',
  'vlc': 'vlc.exe',
  'blender': 'blender.exe',
  'terminal': 'wt.exe',
  'powershell': 'powershell.exe',
  'notepad': 'notepad.exe',
  'calculator': 'calc.exe',
  'file explorer': 'explorer.exe',
  'task manager': 'taskmgr.exe',
  'settings': 'ms-settings:',
});

const AZAMI_KELIME = 14;

export function yerelSozNormal(soz) {
  return String(soz ?? '').replace(/[İI]/gu, 'i').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i').replace(/[’'`]/gu, ' ').replace(/[^\p{L}\p{N}% ]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

const SAYI_SOZ = new Map([
  ['on', 10], ['yirmi', 20], ['otuz', 30], ['kirk', 40], ['elli', 50], ['altmis', 60], ['yetmis', 70],
  ['seksen', 80], ['doksan', 90], ['yuz', 100], ['sifir', 0], ['yari', 50], ['yarim', 50], ['tam', 100],
]);

function yuzdeOku(soz) {
  const rakam = soz.match(/%\s?(\d{1,3})|(\d{1,3})\s?%|\b(\d{1,3})\b/u);
  const deger = rakam ? Number(rakam[1] ?? rakam[2] ?? rakam[3]) : undefined;
  if (deger !== undefined) return Math.max(0, Math.min(100, deger));
  for (const kelime of soz.split(' ')) {
    const kok = kelime.replace(/(?:ye|ya|e|a)$/u, '');
    if (SAYI_SOZ.has(kelime)) return SAYI_SOZ.get(kelime);
    if (SAYI_SOZ.has(kok)) return SAYI_SOZ.get(kok);
  }
  return undefined;
}

function adimOku(soz, varsayilan) {
  const sayi = soz.match(/\b(\d{1,2})\b/u);
  return sayi ? Math.max(1, Math.min(25, Number(sayi[1]))) : varsayilan;
}

function uygulamaBul(soz, uygulamalar) {
  const m = soz.match(/^(.+?)(?: i| u| yi| yu| ni| nu| programini| uygulamasini)? (?:ac|baslat|calistir)$/u);
  if (!m) return undefined;
  const ham = m[1].trim();
  const ad = ham.replace(/(?:yi|yu|ni|nu|i|u|ini|unu|sini|sunu)$/u, '').trim();
  const adaylar = Object.keys(uygulamalar).map((a) => [a, yerelSozNormal(a)]);
  for (const [anahtar, normal] of adaylar) {
    const bitisikHam = ham.replace(/ /g, '');
    const bitisikNorm = normal.replace(/ /g, '');
    const ek = bitisikHam.startsWith(bitisikNorm) ? bitisikHam.slice(bitisikNorm.length) : null;
    if (ham === normal || ad === normal || (ek !== null && /^(?:|i|u|yi|yu|ni|nu|si|su|ini|unu|sini|sunu)$/u.test(ek))) {
      return anahtar;
    }
  }
  return undefined;
}

const PENCERE_HEDEFLERI = new Map([
  ['chrome', 'chrome'], ['tarayici', 'chrome'], ['google chrome', 'chrome'],
  ['edge', 'msedge'], ['spotify', 'Spotify'], ['vs code', 'Code'], ['vscode', 'Code'],
  ['discord', 'Discord'], ['vlc', 'vlc'], ['not defteri', 'notepad'], ['dosya gezgini', 'explorer'],
]);

function pencereKomutuBul(soz) {
  if (/^(?:masaustunu goster|masaustune (?:don|gec)|tum pencereleri kucult)$/u.test(soz)) return { tur: 'pencere', eylem: 'masaustu' };
  if (/^(?:tam ekran(?:a)? (?:yap|gec|ac)|tam ekrandan cik)$/u.test(soz)) return { tur: 'pencere', eylem: 'tam_ekran' };
  if (/^(?:yeni sekme(?:yi)? ac)$/u.test(soz)) return { tur: 'pencere', eylem: 'yeni_sekme' };
  if (/^(?:pencereyi|bunu|ekrani) kucult$/u.test(soz)) return { tur: 'pencere', eylem: 'kucult' };
  const odak = soz.match(/^(.+?)(?: u| i| yi| yu| ya| ye| a| e)? (?:one getir|one al|odakla|goster|gec)$/u);
  if (odak) {
    const temiz = odak[1].replace(/(?:yi|yu|ya|ye|ni|nu|i|u|a|e)$/u, '').trim();
    const hedef = PENCERE_HEDEFLERI.get(odak[1].trim()) ?? PENCERE_HEDEFLERI.get(temiz);
    if (hedef) return { tur: 'pencere', eylem: 'odakla', hedef };
  }
  return undefined;
}

const MUTLAK_DUZEY_RE = /^(?:yuzde\s+)?(?:%\s*\d{1,3}|\d{1,3}\s*%?|[a-z]+)(?:\s*(?:a|e|ya|ye))?(?:\s+(?:yap|ayarla|getir|olsun|cek|indir|dusur|cikar|yukselt|kis|ac|al))?$/u;

function mutlakDuzeyCoz(parca) {
  if (!parca || /\b(?:kademe|adim|tik)\b/u.test(parca)) return undefined;
  if (/^(?:sonuna kadar (?:ac|yukselt|cikar|getir)|tam (?:ac|yap)|fulle|full(?:e| yap)?|maksimum(?:a getir| yap|a cikar)?|en yuksege (?:cikar|getir|al))$/u.test(parca)) {
    return 100;
  }
  if (/^(?:yariya|yarima|yarim)(?: (?:indir|getir|cek|dusur|kis|yap|ayarla|al))?$/u.test(parca)) {
    return 50;
  }
  if (!MUTLAK_DUZEY_RE.test(parca)) return undefined;
  return yuzdeOku(parca);
}

/**
 * Sözü yerel komuta çevirir; değilse undefined. Uzun ya da birden fazla iş içeren cümleler yerel sayılmaz,
 * Nova'ya (modele) gider.
 * @returns {{tur:'saat'}|{tur:'tarih'}|{tur:'ses',yon:'yukari'|'asagi',adim:number}|{tur:'ses',seviye:number}|{tur:'sessiz',ac?:true}|{tur:'medya',eylem:'oynat'|'duraklat'|'sonraki'|'onceki',uygulama?:string}|{tur:'parlaklik',deger?:number,fark?:number}|{tur:'kilit'}|{tur:'uygulama',ad:string}|{tur:'pencere',eylem:'masaustu'|'tam_ekran'|'yeni_sekme'|'kucult'|'odakla',hedef?:string}|undefined}
 */
function uygulamaKapatBul(soz, uygulamalar) {
  const m = soz.match(/^(.+?)(?: i| u| yi| yu| ni| nu| programini| uygulamasini)? kapat$/u);
  if (!m) return undefined;
  const ham = m[1].trim();
  if (!ham || /^(?:sesi|ses|wifi|wi fi|bluetooth|bilgisayari|pc|pcyi|ekrani|pencereyi|sekmeyi|oyun modu\w*|alice|nova)$/u.test(ham)) {
    return undefined;
  }
  const ad = ham.replace(/(?:yi|yu|ni|nu|i|u|ini|unu|sini|sunu)$/u, '').trim();
  const adaylar = Object.keys(uygulamalar).map((a) => [a, yerelSozNormal(a)]);
  for (const [anahtar, normal] of adaylar) {
    const bitisikHam = ham.replace(/ /g, '');
    const bitisikNorm = normal.replace(/ /g, '');
    const ek = bitisikHam.startsWith(bitisikNorm) ? bitisikHam.slice(bitisikNorm.length) : null;
    if (ham === normal || ad === normal || (ek !== null && /^(?:|i|u|yi|yu|ni|nu|si|su|ini|unu|sini|sunu)$/u.test(ek))) {
      return anahtar;
    }
  }
  return undefined;
}

function klasorAcBul(soz) {
  const eslesme = [
    [/^(?:indirilenler(?:i| klasorunu)?|downloads(?: i)?) ac$/u, 'indirilenler'],
    [/^(?:masaustu(?:nu| klasorunu)?|desktop(?: i)?) ac$/u, 'masaustu'],
    [/^(?:belgeler(?:i|im|imi| klasorunu)?|documents(?: i)?) ac$/u, 'belgeler'],
    [/^(?:resimler(?:i|im|imi| klasorunu)?|pictures(?: i)?) ac$/u, 'resimler'],
    [/^(?:videolar(?:i|im|imi| klasorunu)?|videos(?: i)?) ac$/u, 'videolar'],
    [/^(?:muzik(?:ler)? klasorunu|muzikler(?:i|im|imi)?) ac$/u, 'muzik'],
  ];
  for (const [re, hedef] of eslesme) {
    if (re.test(soz)) return { tur: 'ac', hedef };
  }
  return undefined;
}

function zamanlayiciBul(soz) {
  // "5 dakika sonra haber ver", "10 dakikalık zamanlayıcı kur", "30 saniye sonra hatırlat"
  const m1 = soz.match(/^(\d{1,3})\s*(dakika|dk|saniye|sn)\s+sonra(?:\s+(?:haber ver|hatirlat|uyar|bildir|cal))?$/u);
  if (m1) {
    const sayi = Number(m1[1]);
    const dk = m1[2] === 'dakika' || m1[2] === 'dk';
    if (sayi >= 1) return { tur: 'zamanlayici', ...(dk ? { dakika: sayi } : { saniye: sayi }) };
  }
  const m2 = soz.match(/^(\d{1,3})\s*(dakikalik|dakika|dk|saniyelik|saniye|sn)\s+(?:zamanlayici|sayac|alarm)(?:yi|i)?(?:\s+(?:kur|baslat|ac|ayarla))?$/u);
  if (m2) {
    const sayi = Number(m2[1]);
    const dk = m2[2].startsWith('dakika') || m2[2] === 'dk';
    if (sayi >= 1) return { tur: 'zamanlayici', ...(dk ? { dakika: sayi } : { saniye: sayi }) };
  }
  const m3 = soz.match(/^(?:zamanlayici|sayac)\s+(?:kur\s+)?(\d{1,3})\s*(dakika|dk|saniye|sn)$/u);
  if (m3) {
    const sayi = Number(m3[1]);
    const dk = m3[2] === 'dakika' || m3[2] === 'dk';
    if (sayi >= 1) return { tur: 'zamanlayici', ...(dk ? { dakika: sayi } : { saniye: sayi }) };
  }
  return undefined;
}

/** Temel İngilizce komutlar; burada olmayan söz modele gider. */
function ingilizceKomutCoz(sozHam, uygulamalar) {
  const soz = yerelSozNormal(sozHam).replace(/\b(?:please|the|my|nova)\b/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (/^(?:what time is it(?: now)?|what s time|what is time|tell me time)$/u.test(soz)) return { tur: 'saat' };
  if (/^(?:turn )?volume up$|^turn up volume$|^turn it up$|^louder$/u.test(soz)) return { tur: 'ses', yon: 'yukari', adim: 5 };
  if (/^(?:turn )?volume down$|^turn down volume$|^turn it down$|^quieter$/u.test(soz)) return { tur: 'ses', yon: 'asagi', adim: 5 };
  const duzey = soz.match(/^(?:set )?(volume|brightness)(?: to)? (\d{1,3}) ?(?:%|percent)?$/u);
  if (duzey && Number(duzey[2]) <= 100) {
    return duzey[1] === 'volume' ? { tur: 'ses', seviye: Number(duzey[2]) } : { tur: 'parlaklik', deger: Number(duzey[2]) };
  }
  if (/^(?:un)?mute(?: (?:sound|volume))?$/u.test(soz)) return { tur: 'sessiz' };
  if (/^(?:play|pause|resume) (?:music|song|video|movie|media)$/u.test(soz)) return { tur: 'medya', eylem: 'oynat' };
  if (/^(?:next|skip)(?: this)? (?:song|track|video)$/u.test(soz)) return { tur: 'medya', eylem: 'sonraki' };
  if (/^previous (?:song|track|video)$/u.test(soz)) return { tur: 'medya', eylem: 'onceki' };
  if (/^lock(?: (?:computer|pc|screen))?$/u.test(soz)) return { tur: 'kilit' };
  if (/^(?:take a )?screenshot$/u.test(soz)) return { tur: 'ekran_goruntusu', mod: 'tam' };
  if (/^show desktop$/u.test(soz)) return { tur: 'pencere', eylem: 'masaustu' };
  const ac = soz.match(/^(?:open|launch|start) (.+)$/u);
  const ad = ac && Object.keys(uygulamalar).find((a) => yerelSozNormal(a) === ac[1]);
  return ad ? { tur: 'uygulama', ad } : undefined;
}

export function yerelKomutCoz(sozHam, uygulamalar = VARSAYILAN_UYGULAMALAR) {
  const ingilizce = ingilizceKomutCoz(sozHam, uygulamalar);
  if (ingilizce) return ingilizce;

  const soz = yerelSozNormal(sozHam).replace(/\b(?:lutfen|bi|bir|hemen|nova|su|onu|simdi|ya|sana)\b/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (!soz || soz.split(' ').length > AZAMI_KELIME) return undefined;

  // "5 dakika sonra haber ver" kalıbı 'sonra' içerdiğinden genel birleşik-cümle filtresinden önce bakılır.
  const zamanlayici = zamanlayiciBul(soz);
  if (zamanlayici) return zamanlayici;

  if (/\b(?:ve|sonra|ardindan|ayrica|yazdir|gonder|mail|rapor|ajan|ekip)\b/u.test(soz)) return undefined;

  if (/^(?:karanlik|koyu)\s+(?:tema(?:ya|yi)?|mod(?:a|u)?)\s*(?:gec|ac|yap|aktif et)?$/u.test(soz)) {
    return { tur: 'ayar_degistir', ayar: 'karanlik_tema', deger: 'koyu' };
  }
  if (/^(?:aydinlik|acik)\s+(?:tema(?:ya|yi)?|mod(?:a|u)?)\s*(?:gec|ac|yap|aktif et)?$/u.test(soz)) {
    return { tur: 'ayar_degistir', ayar: 'karanlik_tema', deger: 'acik' };
  }
  const radyoEs = soz.match(/^(wi ?fi|bluetooth)(?: i| u| yi| yu| a| e)?\s+(ac|kapat)$/u);
  if (radyoEs) {
    const ayar = radyoEs[1].replace(' ', '') === 'wifi' ? 'wifi' : 'bluetooth';
    return { tur: 'ayar_degistir', ayar, deger: radyoEs[2] };
  }
  if (/^(?:ekran goruntusu(?:nu)?\s*(?:al|cek|kaydet)|screenshot\s*(?:al|cek)|ss\s*al)$/u.test(soz)) {
    return { tur: 'ekran_goruntusu', mod: 'tam' };
  }

  const klasor = klasorAcBul(soz);
  if (klasor) return klasor;

  if (/^(?:saat kac|saati soyle|su an saat kac|saat ne|kac saat)$/u.test(soz)) return { tur: 'saat' };
  if (/^(?:bugun (?:gunlerden ne|ayin kaci|tarih ne)|tarih ne|bugunun tarihi ne|bugun ne)$/u.test(soz)) return { tur: 'tarih' };

  if (/^(?:sesi (?:kapat|kis tamamen)|sessize al|sesi sustur)$/u.test(soz)) return { tur: 'sessiz' };
  if (/^sesi ac sessizden$/u.test(soz)) return { tur: 'sessiz', ac: true };
  if (/^sesi? (?:\d{1,2} (?:kademe|adim|tik) )?(?:ac|artir|yukselt|arttir|biraz ac|biraz artir|yukari)$/u.test(soz)) {
    return { tur: 'ses', yon: 'yukari', adim: adimOku(soz, 5) };
  }
  if (/^sesi? (?:\d{1,2} (?:kademe|adim|tik) )?(?:kis|azalt|dusur|biraz kis|biraz azalt|asagi)$/u.test(soz)) {
    return { tur: 'ses', yon: 'asagi', adim: adimOku(soz, 5) };
  }
  const sesMutlak = soz.match(/^(?:bilgisayar )?ses(?:i|ini| seviyesi(?:ni)?| duzeyi(?:ni)?)?\s+(.+)$/u);
  if (sesMutlak) {
    const seviye = mutlakDuzeyCoz(sesMutlak[1]);
    if (seviye !== undefined) return { tur: 'ses', seviye };
  }

  // "Müziği aç" klasör ya da uygulama değil, çalma isteğidir.
  const muzikAc = soz.match(/^(?:(spotify)(?: da| dan)? )?(?:muzik|muzigi|sarki|sarkiyi|music) ac$/u);
  if (muzikAc) return { tur: 'medya', eylem: 'oynat', ...(muzikAc[1] ? { uygulama: muzikAc[1] } : {}) };

  // Spotify Beğenilen Şarkılar / koleksiyon gezinme ve çalma komutları
  const begenilenEs = soz.match(/^(?:spotify(?: da| dan| a)? )?(?:benim )?(?:begenilen(?:ler(?:im|ime|imi|i)?| sarki(?:lar(?:im|ima|imi|i)?)?)|liked songs?)(?: liste(?:m|me|mi|si|sine|sini))? (git|ac|goster|cal|oynat|dinle|baslat)$/u);
  if (begenilenEs) {
    const eylem = /^(?:cal|oynat|dinle|baslat)$/u.test(begenilenEs[1]) ? 'oynat' : 'git';
    return { tur: 'medya', eylem, uygulama: 'spotify', sorgu: 'beğenilenler' };
  }

  // Medya oynat/duraklat: yalnız açık medya nesnesi + durdur/oynat eylemi; şarkı/sanatçı/proje cümleleri Nova'ya gider.
  const medyaNesnesi = /\b(?:muzik|muzigi|sarki|sarkiyi|parca|parcayi|video|videoyu|dizi|diziyi|film|filmi|bolum|bolumu|medya|medyayi|oynatma|oynatmayi|yayin|yayini|podcast|podcasti|acik dili)\b/u.test(soz);
  const medyaPlatformu = /\b(?:youtube|netflix|spotify)\b/u.test(soz);
  const medyaEylemi = /\b(?:durdur|durdursana|durdursam|duraklat|devam ettir|devam et|oynat|oynatsana|baslat|baslatsana|cal|calsana)\b/u.test(soz);
  const medyaDurdurDevam = /\b(?:durdur|durdursana|durdursam|duraklat|devam ettir|devam et)\b/u.test(soz);
  const MEDYA_KELIMESI = /^(?:muzik|muzigi|sarki|sarkiyi|parca|parcayi|video|videoyu|dizi|diziyi|film|filmi|bolum|bolumu|medya|medyayi|oynatma|oynatmayi|yayin|yayini|podcast|podcasti|chrome|chromeda|tarayici|tarayicida|youtube|youtubeda|youtubeta|netflix|netflixte|spotify|spotifyda|da|de|ta|te|daki|deki|taki|teki|i|u|yi|yu|arkada|arka|planda|bilgisayarda|sekmede|acik|olan|calan|oynayan|durdurmustum|duraklatmistim|durmus|kalan|bu|o|bunu|dili|tekrar|yeniden|geri|durdur|durdursana|durdursam|duraklat|devam|ettir|et|oynat|oynatsana|baslat|baslatsana|cal|calsana)$/u;
  if (((medyaNesnesi && medyaEylemi) || (medyaPlatformu && medyaDurdurDevam)) &&
      soz.split(' ').every((k) => MEDYA_KELIMESI.test(k))) {
    const duraklat = /\b(?:durdur|durdursana|durdursam|duraklat)\b/u.test(soz);
    const oynat = /\b(?:devam|oynat|oynatsana|baslat|baslatsana|cal|calsana)\b/u.test(soz);
    if (duraklat === oynat) return undefined;
    // Site adı tarayıcıdan daha belirgindir: "Chrome'da YouTube videosunu durdur" → youtube.
    const uygulama = ['youtube', 'netflix', 'spotify', 'chrome', 'tarayici'].find((ad) => soz.includes(ad));
    return { tur: 'medya', eylem: duraklat ? 'duraklat' : 'oynat', ...(uygulama ? { uygulama } : {}) };
  }
  if (/^(?:sonraki (?:sarki|parca|video|bolum)(?:ya|e|a)?(?: gec)?|sarkiyi gec|parcayi gec|videoyu gec|siradaki (?:sarki|parca|video|bolum))$/u.test(soz)) return { tur: 'medya', eylem: 'sonraki' };
  if (/^(?:onceki (?:sarki|parca|video|bolum)(?:ya|e|a)?(?: don| gec)?|onceki sarki)$/u.test(soz)) return { tur: 'medya', eylem: 'onceki' };

  const parlakEs = soz.match(/^(?:ekran )?parlakli(?:gi|gini|k)\s+(.+)$/u);
  if (parlakEs) {
    const parca = parlakEs[1];
    const deger = mutlakDuzeyCoz(parca);
    if (deger !== undefined) return { tur: 'parlaklik', deger };
    if (/^(?:biraz )?(?:artir|arttir|yukselt|ac)$/u.test(parca)) return { tur: 'parlaklik', fark: 20 };
    if (/^(?:biraz )?(?:azalt|dusur|kis)$/u.test(parca)) return { tur: 'parlaklik', fark: -20 };
    return undefined;
  }

  if (/^(?:bilgisayari|ekrani|pc yi|pcyi)? ?kilitle$/u.test(soz)) return { tur: 'kilit' };

  const pencere = pencereKomutuBul(soz);
  if (pencere) return pencere;

  const kapatAd = uygulamaKapatBul(soz, uygulamalar);
  if (kapatAd) return { tur: 'uygulama_kapat', ad: kapatAd };

  const ad = uygulamaBul(soz, uygulamalar);
  if (ad) return { tur: 'uygulama', ad };
  return undefined;
}

/**
 * "oyun modunu aç / kapat" sözü: true açar, false kapatır, başka sözde undefined.
 * Panelin kendi ayarıdır; bilgisayarda hiçbir şey çalıştırmaz, işleri durdurmaz.
 */
export function oyunModuKomutu(sozHam) {
  const soz = yerelSozNormal(sozHam).replace(/\b(?:lutfen|bi|bir|hemen|nova)\b/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (/^oyun mod(?:u|unu|una|u ac|unu ac|una gec|unu baslat|una al)?(?: (?:ac|gec|baslat|al|aktif et|etkinlestir))?$/u.test(soz) &&
      /\b(?:ac|gec|baslat|al|aktif|etkinlestir)$/u.test(soz)) return true;
  if (/^oyun mod(?:u|unu|undan)(?: (?:kapat|cik|bitir|kapansin|sonlandir))$/u.test(soz) || /^oyun bitti$/u.test(soz)) return false;
  return undefined;
}

/** Uyandırma sözünün arkasındaki kısmı döndürür ("hey nova sesi kıs" → "sesi kıs"). */
export function uyandirmaSonrasi(sozHam) {
  const soz = yerelSozNormal(sozHam);
  const m = soz.match(/^(?:hey|hay|hei|ey|hi|he|hen|hai|ai|ay|e) ?n{1,2}(?:ova|ava|oha|oah|ovah|owa|ove|uva|oa|uova|oba)(?:$|[^\p{L}\p{N}])(.*)$/u);
  return m ? m[1].trim() : undefined;
}

/** Komutun ekranda gösterilecek kısa adı. */
export function yerelKomutAdi(komut) {
  switch (komut?.tur) {
    case 'saat': return 'Saat';
    case 'tarih': return 'Tarih';
    case 'ses': return typeof komut.seviye === 'number' ? `Ses %${komut.seviye}` : (komut.yon === 'yukari' ? 'Sesi aç' : 'Sesi kıs');
    case 'sessiz': return komut.ac ? 'Sesi aç' : 'Sessize al';
    case 'medya': return komut.eylem === 'git' ? (komut.sorgu ? `Spotify · ${komut.sorgu}` : 'Spotify aç') : komut.eylem === 'oynat' ? 'Oynat' : komut.eylem === 'duraklat' ? 'Duraklat' : komut.eylem === 'sonraki' ? 'Sonraki parça' : 'Önceki parça';
    case 'parlaklik': return 'Parlaklık';
    case 'kilit': return 'Bilgisayarı kilitle';
    case 'uygulama': return komut.ad + ' aç';
    case 'uygulama_kapat': return komut.ad + ' kapat';
    case 'ac': return komut.hedef + ' aç';
    case 'ayar_degistir': return komut.ayar === 'karanlik_tema' ? (komut.deger === 'koyu' ? 'Karanlık tema' : 'Aydınlık tema') : `${komut.ayar} ${komut.deger}`;
    case 'ekran_goruntusu': return 'Ekran görüntüsü';
    case 'zamanlayici': return komut.dakika ? `${komut.dakika} dk zamanlayıcı` : `${komut.saniye} sn zamanlayıcı`;
    case 'pencere': return komut.eylem === 'masaustu' ? 'Masaüstünü göster' : komut.eylem === 'tam_ekran' ? 'Tam ekran' : komut.eylem === 'yeni_sekme' ? 'Yeni sekme' : komut.eylem === 'kucult' ? 'Pencereyi küçült' : (komut.hedef ? komut.hedef + ' öne getir' : 'Pencere');
    default: return 'Yerel komut';
  }
}
