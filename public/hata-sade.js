// Başarısız işi herkesin anlayacağı dille anlatır: ne oldu ve ne yapmalı. Teknik metin işin kendi ekranında durur.
const KURALLAR = [
  [/usage limit|rate limit|quota|kotada|kota doldu|\b429\b|RESOURCE_EXHAUSTED|limit doldu/iu, 'Kullanım limiti doldu, iş yarım kaldı.', 'Limit açılınca yeniden gönder ya da başka bir yapay zekâ seç.'],
  [/bağlı değil|command not found|ENOENT.*(?:codex|gemini|claude|agy)|CLI yok/iu, 'Bu yapay zekâ bilgisayarına bağlı değil.', 'Ayarlar’daki Kurulum ekranından bağla.'],
  [/\b401\b|unauthori[sz]ed|not logged in|login required|invalid api key|giriş yap/iu, 'Yapay zekâ hesabının girişi geçersiz.', 'Hesabına yeniden giriş yapıp işi tekrar gönder.'],
  [/stream disconnected|ECONN\w+|ENOTFOUND|network|fetch failed|socket hang up|\b50[234]\b|overloaded/iu, 'İnternet bağlantısı koptu ya da servis cevap vermedi.', 'Birkaç dakika sonra yeniden gönder.'],
  [/timed? ?out|zaman aşımı|ETIMEDOUT/iu, 'İş ayrılan sürede bitmedi.', 'Daha küçük parçalara bölüp yeniden gönder.'],
  [/git deposu gerektiriyor|not (?:inside )?a git repository/iu, 'Seçilen klasör bu iş için uygun değil (Git deposu değil).', 'Başka bir proje klasörü seç.'],
  [/EACCES|EPERM|permission denied|access is denied|erişim engellendi/iu, 'Bir dosyaya ya da klasöre erişim izni yoktu.', 'Dosya başka bir programda açıksa kapat, sonra yeniden gönder.'],
  [/ENOSPC|no space left/iu, 'Diskte yer kalmadı.', 'Yer açıp yeniden gönder.'],
];

export function hataAcikla(is = {}) {
  if (is.durum === 'ihlal') return { ne: 'İş bitti ama izin verilen klasörün dışında bir dosyaya dokundu.', yap: 'İşi aç, değişen dosyalara bak.' };
  // Özet, ajanın kendi raporu olabilir; içindeki kelimeler hatanın sebebi sayılmaz.
  const metin = String(is.hata || '');
  if (is.durum === 'kota' || is.cikis === 9) return { ne: KURALLAR[0][1], yap: KURALLAR[0][2] };
  for (const [desen, ne, yap] of KURALLAR) if (desen.test(metin)) return { ne, yap };
  if (is.durum === 'yarida') return { ne: 'İş bitmeden kapandı. Uygulama ya da bilgisayar kapanmış olabilir.', yap: 'Hâlâ gerekiyorsa yeniden gönder.' };
  if (is.raporVar || is.ozet) return { ne: 'İş sonuna kadar gitti ama son kontrolü geçemedi.', yap: 'İşi aç, raporda neyin eksik kaldığına bak.' };
  return { ne: 'İş hata verip durdu.', yap: 'İşi açıp ayrıntıya bak ya da yeniden gönder.' };
}
