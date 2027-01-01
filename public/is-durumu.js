// İşin durumu, bekleyen kararlar ve biten işler için tek kaynak. Bütün ekranlar buradan okur;
// aynı iş bir ekranda "Boşta", öbüründe "Karar bekliyor" görünmesin.

export const DURUM_ADLARI = {
  calisiyor: 'Çalışıyor', bekliyor: 'Karar bekliyor', bosta: 'Boşta', tamam: 'Tamamlandı', kota: 'Limit doldu', hata: 'Hata',
  ihlal: 'Yetki alanı dışına yazdı', yarida: 'Yarıda kaldı', durduruldu: 'Durduruldu', kapali: 'Kapalı',
};
export const SORUNLU_DURUMLAR = new Set(['hata', 'ihlal', 'yarida']);

// Harici oturum taraması son durumunu önbellekte tutabilir. Eski sinyal çalışan işlem değildir.
const OTURUM_AKTIF_ESIGI = 2 * 60_000;
export function sessizHariciOturum(is, an = Date.now()) {
  if (is.tur !== 'oturum') return false;
  if (is.durum === 'bosta') return true;
  if (!['calisiyor', 'bekliyor'].includes(is.durum)) return false;
  const son = Date.parse(is.sonHareket || is.basladi);
  return !Number.isFinite(son) || an - son > OTURUM_AKTIF_ESIGI;
}

function acikKararVar(is) {
  if (is?.durum !== 'calisiyor' && is?.durum !== 'bekliyor') return false;
  return Boolean(is.soru && (!Array.isArray(is.soru.sorular) || is.soru.sorular.length))
    || Boolean(is.etkinlik?.some?.((o) => o?.plan?.durum === 'bekliyor' || o?.izin?.durum === 'bekliyor'));
}

/** Operatörden beklenen bütün kararlar: işlerin soru/izin/planı, dış Claude oturumları ve Nova onayları. */
export function kararListesi(durum) {
  const isler = Array.isArray(durum?.isler) ? durum.isler : [];
  const liste = [...(Array.isArray(durum?.bekleyenler) ? durum.bekleyenler : [])];
  const baglilar = new Set(liste.map((b) => b?.isId));
  for (const is of isler) {
    if (baglilar.has(is.id) || !acikKararVar(is)) continue;
    liste.push({ id: 'is:' + is.id, isId: is.id, tur: 'soru', baslik: is.gorev, proje: is.proje, ajan: is.ajan, ilkT: is.sonHareket || is.basladi });
  }
  for (const onay of durum?.aliceOnaylari ?? []) {
    if (onay.durum !== 'bekliyor' && onay.durum !== 'iletiliyor') continue;
    liste.push({
      id: 'alice:' + onay.onayId, onayId: onay.onayId, tur: 'alice', baslik: 'Nova onayı · ' + onay.islem,
      proje: onay.hedef?.proje || isler.find(({ id }) => id === onay.hedef?.isId)?.proje || '', ilkT: onay.t,
    });
  }
  return liste;
}

export function kararliIsler(kararlar) {
  return new Set(kararlar.map((b) => b?.isId).filter(Boolean));
}

/** Ekranda görünen durum. `kararlilar`: kararı beklenen işlerin kimlikleri (kararliIsler). */
export function isDurumu(is, kararlilar, an = Date.now()) {
  if (is?.durum === 'kota' || is?.cikis === 9) return 'kota';
  if (is?.durum !== 'calisiyor' && is?.durum !== 'bekliyor') return is?.durum === 'bosta' && kararlilar?.has(is.id) ? 'bekliyor' : is?.durum;
  if (kararlilar?.has(is.id) || acikKararVar(is)) return 'bekliyor';
  return is.durum === 'bekliyor' || sessizHariciOturum(is, an) ? 'bosta' : is.durum;
}

export function isBitisi(is) {
  return Date.parse(is.bitti || is.sonHareket || is.basladi);
}

/** Biten işin sonucu; hâlâ süren ya da karar bekleyen iş için undefined. Boşta duran sohbet 'diger'dir. */
export function bitisSonucu(durum) {
  if (durum === 'calisiyor' || durum === 'bekliyor') return undefined;
  if (durum === 'kota') return 'limit';
  if (SORUNLU_DURUMLAR.has(durum)) return 'sorunlu';
  return durum === 'tamam' || durum === 'durduruldu' ? durum : 'diger';
}

const SAAT_KAYMASI = 5 * 60_000; // Telefonun saati bilgisayardan geri kalabilir.
/** `bas` anından beri biten işler, yeniden eskiye: [{ is, durum, sonuc, t }]. */
export function bitenIsler(isler, kararlilar, bas, an = Date.now()) {
  const sonuclar = [];
  for (const is of isler) {
    const durum = isDurumu(is, kararlilar, an);
    const sonuc = bitisSonucu(durum);
    const t = isBitisi(is);
    if (sonuc && t >= bas && t <= an + SAAT_KAYMASI) sonuclar.push({ is, durum, sonuc, t });
  }
  return sonuclar.sort((a, b) => b.t - a.t);
}

/** Dolu pencere varsa geç açılanı, yoksa en çok kullanılanı: iş ancak o açılınca sürer. */
export function kritikPencere(limit) {
  const pencereler = [['5 saat', limit?.bes], ['haftalık', limit?.hafta]]
    .filter(([, p]) => p && !p.okunamadi && Number.isFinite(p.kullanilan))
    .map(([ad, p]) => ({ ad, yuzde: Math.round(Math.max(0, Math.min(100, p.kullanilan))), sifir: p.sifir }));
  const dolu = pencereler.filter((p) => p.yuzde >= 95).sort((a, b) => (Date.parse(b.sifir) || 0) - (Date.parse(a.sifir) || 0))[0];
  const enCok = pencereler.reduce((a, b) => (!a || b.yuzde > a.yuzde ? b : a), null);
  const secilen = dolu ?? enCok;
  const seviye = limit?.mod === 'DUR' || dolu ? 'dolu' : !secilen ? 'bilinmiyor' : limit?.mod === 'SIKI' || secilen.yuzde >= 80 ? 'dikkat' : 'rahat';
  return { pencereler, dolu, secilen, seviye };
}

/** Son turun sonucu; operatör yeni tur açtıysa önceki turun sonucuna düşmez. */
export function sonTurSonucu(is) {
  const olay = is?.etkinlik?.findLast?.((o) => o?.tur === 'operator' || o?.tur === 'sonuc' || o?.turSonucu);
  return olay?.tur === 'operator' ? undefined : olay?.turSonucu;
}

/**
 * Çalışırken biten iş için bildirim başlığı; yoksa ''. Şeridin hatası uyarı bildirimiyle gelir, burada yinelenmez.
 * Panel sohbetinde turun sonu da bitiştir; operatörün durdurduğu turun sonucu yazılmaz. Dış oturumu kendi uygulaması bildirir.
 */
export function bitisBildirimi(onceki, yeni, durum) {
  if (onceki?.durum !== 'calisiyor') return '';
  if (yeni.tur === 'serit') return durum === 'tamam' ? DURUM_ADLARI.tamam : '';
  if (yeni.tur !== 'baskan') return '';
  if (SORUNLU_DURUMLAR.has(durum)) return DURUM_ADLARI[durum];
  if (durum !== 'bosta') return '';
  const sonuc = sonTurSonucu(yeni);
  return sonuc === 'tamam' ? 'Yanıt hazır' : sonuc === 'hata' ? DURUM_ADLARI.hata : '';
}
