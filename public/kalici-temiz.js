/**
 * Kalıcı yerlere (kasa, hafıza, hatırlatma, araç günlüğü, dosya adı) giden metinden şifre, PIN, kod ve TC'yi siler.
 * Bulut maskesinden ayrıdır: orası yanlış alarmı pahalı bulur, burada ":" olmadan söylenen "şifresi elma123" da yakalanır.
 */
const GIZLI = '[GİZLİ]';
const PARCA = /[:=]|[^\s"“”{}(),;<>|:=]+/g;
const SIFRE = /(?:^|[_.\-/])(?:sifre|parola|password|passwd|passcode)([a-z]*)$/;
/** Tek parça yazılmış şifre: "sifre-elma123". Adında yalnız sürüm ya da tarih geçen dosya sayılmaz. */
const BITISIK = /^(?:sifre|parola|password|passwd|pin)[a-z]{0,4}[-_](?=[^\s/.]*[a-z])(?=[^\s/.]*\d)[^\s/._-]{4,}$/;
const IYELIK = /^(?:si|[mn]|[mn]iz|leri|lari)/;
const PIN = /^pin(?:i|im|in|iniz|imiz|ini|si|e|le|de)?$/;
const KOD = /^kod(?:u|um|umuz|un|unu|unuz)?$/;
const MASUM_KOD = /^(?:posta|alan|hata|durum|cikis|renk|stok|https?|ulke|parti|proje|urun|siparis|indirim|kargo|takip|vergi|referans|kampanya|status|exit|error)/;
const SAYILAN = /^(?:satir|dosya|test|kez|kelime|karakter|ms|sn|commit|bayt|kb|mb|adet|surum)/;
/** Şifrenin kendisi değil, şifreyle ilgili söz: "şifre sıfırlama sayfası", "şifresini unuttu". */
const MASUM = new RegExp('^(?:sifirla|yenile|degis|unut|sayfa|alan|ekran|kutu|form|kural|alani|giris|kontrol|dogrula|guc|zayif|kayit|kaydet|kurtar|hata|yanlis|dogru|'
  + 'eksik|bos|yok|var|gerek|lazim|iste|sor|ne$|nedir|nerede|kim|ile$|icin|ve$|veya$|ya$|da$|de$|mi$|olma|koy|ekle|sil|gonder|gir|bul|ac|kapat|gizli$|gizlilik|ayni|farkli|'
  + 'yeni$|eski$|en$|bu$|o$|su$|bir$|her$|artik|hala|henuz|calis|goster|gorun|tut|sakla|yaz|kod|mail|eposta|e-posta|baglanti|link|uret|olustur|belirle|kabul|koru|'
  + 'reset|field|string|input|required|change|page|null|undefined|true$|false$|hash|min|max)');
const FIIL = /(?:[dt][iu]|m[iu]s|yor|[ae]cak|[ae]cek|m[ae]li|m[ae]k|s[iu]n|[dt][iu]r)(?:l[ae]r)?$/;
const KAPANIS = /^(?:olsun|olarak|olacak|yap|diye|idi|imis)$/;

const sade = (metin) => metin.toLocaleLowerCase('tr-TR').replace(/['’]/g, '')
  .replace(/[ışğüöç]/g, (h) => ({ ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c' })[h]);
const maskeli = (parca) => /\[G[İI]ZL|\[KOD|\*{3}/.test(parca);

function tcMi(ham) {
  const r = [...ham.replace(/\D/g, '')].map(Number);
  if (r.length !== 11 || !r[0]) return false;
  const tek = r[0] + r[2] + r[4] + r[6] + r[8];
  const cift = r[1] + r[3] + r[5] + r[7];
  return (((tek * 7 - cift) % 10) + 10) % 10 === r[9] && r.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === r[10];
}

/** @param {string} metin @returns {string} */
export function kaliciHassasTemizle(metin) {
  const parcalar = [...metin.matchAll(PARCA)].map((m) => ({ bas: m.index, son: m.index + m[0].length, ham: m[0], s: sade(m[0]) }));
  const aralik = [];
  // Değer boşluğa kadar sürer ("ab;c12"); sondaki noktalama metinde kalır.
  const gizle = (i) => {
    const p = parcalar[i];
    const uzun = /^[^\s"“”]+/.exec(metin.slice(p.bas))?.[0] ?? p.ham;
    aralik.push([p.bas, p.bas + Math.max(1, uzun.replace(/[.,;:!?)}\]>]+$/, '').length)]);
  };
  /** İki parça arasında cümle bitiyor mu? */
  const kopuk = (i) => {
    const sonraki = parcalar[i + 1];
    return !sonraki || /[.!?]$/.test(parcalar[i].ham) || /[\n,;|]/.test(metin.slice(parcalar[i].son, sonraki.bas));
  };
  /** Sesle söylenen kod parça parça yazılır: "45 12", "4 5 1 2". Art arda gelen rakam parçalarının sırası. */
  const rakamlar = (i) => {
    const sira = [];
    for (let k = i; parcalar[k] && /^[\d\-./]+$/.test(parcalar[k].ham); k++) {
      sira.push(k);
      if (kopuk(k)) break;
    }
    return { sira, adet: sira.reduce((n, k) => n + parcalar[k].ham.replace(/\D/g, '').length, 0) };
  };
  parcalar.forEach((p, i) => {
    let j = i + 1;
    while (parcalar[j] && !kopuk(j - 1) && /^(?:[:=]|olarak)$/.test(parcalar[j].s)) j++;
    const ayracli = parcalar.slice(i + 1, j).some((a) => a.ham === ':' || a.ham === '=');
    const deger = !kopuk(j - 1) ? parcalar[j] : undefined;

    if (BITISIK.test(p.s) && !maskeli(p.ham)) { gizle(i); return; }
    const sifre = SIFRE.exec(p.s);
    if (sifre) {
      const iyelik = IYELIK.test(sifre[1]);
      const once = parcalar[i - 1];
      if (iyelik && once && !kopuk(i - 1) && once.ham.length >= 4 && /\d/.test(once.ham) && /\p{L}/u.test(once.ham) && !maskeli(once.ham)) gizle(i - 1);
      if (!deger) return;
      const { sira, adet } = rakamlar(j);
      if (sira.length > 1 && adet >= 4) sira.forEach(gizle);
      const sozMu = (s) => MASUM.test(s) && !/\d/.test(s);
      if (!maskeli(deger.ham) && !sozMu(deger.s)) {
        const bitis = kopuk(j) || KAPANIS.test(parcalar[j + 1].s);
        if (ayracli || (iyelik && bitis && !FIIL.test(deger.s))) gizle(j);
      }
      let masum = false;
      for (let k = j; k < j + 4 && parcalar[k]; k++) {
        const { ham, s } = parcalar[k];
        if (!maskeli(ham) && /\d/.test(ham) && ham.length >= 4 && (/\p{L}/u.test(ham) || !masum)) gizle(k);
        if (sozMu(s)) masum = true;
        if (kopuk(k)) break;
      }
      return;
    }
    if (!deger || maskeli(deger.ham)) return;
    if (!PIN.test(p.s) && !KOD.test(p.s)) return;
    const { sira, adet } = rakamlar(j);
    if (PIN.test(p.s) && adet >= 3 && adet <= 12) sira.forEach(gizle);
    else if (KOD.test(p.s) && adet >= 4 && adet <= 10 && !MASUM_KOD.test(parcalar[i - 1]?.s ?? '') && !SAYILAN.test(parcalar[j + sira.length]?.s ?? '')) sira.forEach(gizle);
  });
  for (const m of metin.matchAll(/(?<!\d)[1-9](?:[ -]?\d){10}(?!\d)/g)) {
    const etiketli = /(?:^|[^\p{L}])(?:t\.?\s?c\.?|kimlik)[^\d\n]{0,25}$/iu.test(metin.slice(Math.max(0, m.index - 40), m.index));
    if (etiketli || tcMi(m[0])) aralik.push([m.index, m.index + m[0].length]);
  }
  if (!aralik.length) return metin;
  let sonuc = '';
  let yer = 0;
  for (const [bas, son] of aralik.sort((a, b) => a[0] - b[0])) {
    if (bas >= yer) sonuc += metin.slice(yer, bas) + GIZLI;
    yer = Math.max(yer, son);
  }
  return sonuc + metin.slice(yer);
}
