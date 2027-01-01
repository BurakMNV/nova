// Nova'nın saati: tarih, gün, saat ve saat dilimi hem sunucuda hem sayfada aynı biçimde yazılır.
const iki = (n) => String(n).padStart(2, '0');

/** "30 Aralık 2026 Çarşamba 18:00" (bu bilgisayarın saatiyle). */
export function yerelZaman(an) {
  const d = new Date(an);
  return `${d.getDate()} ${d.toLocaleDateString('tr-TR', { month: 'long' })} ${d.getFullYear()} ${d.toLocaleDateString('tr-TR', { weekday: 'long' })} ${iki(d.getHours())}:${iki(d.getMinutes())}`;
}

/** "Şu an: 30 Aralık 2026 Çarşamba 18:00 (Europe/Istanbul, UTC+03:00)". */
export function suAnMetni(an = new Date()) {
  const fark = -new Date(an).getTimezoneOffset();
  const dilim = Intl.DateTimeFormat().resolvedOptions().timeZone || 'yerel saat';
  return `Şu an: ${yerelZaman(an)} (${dilim}, UTC${fark < 0 ? '-' : '+'}${iki(Math.floor(Math.abs(fark) / 60))}:${iki(Math.abs(fark) % 60)})`;
}

const UTC_ZAMAN = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z$/;

/** Araç yanıtındaki UTC zamanları yerel saate çevirir; Nova "15:00Z"yi saat 15 diye okumasın. */
export function yerelSaatlestir(veri) {
  if (typeof veri === 'string') return UTC_ZAMAN.test(veri) && Number.isFinite(Date.parse(veri)) ? yerelZaman(veri) : veri;
  if (Array.isArray(veri)) return veri.map(yerelSaatlestir);
  if (veri && typeof veri === 'object') return Object.fromEntries(Object.entries(veri).map(([k, v]) => [k, yerelSaatlestir(v)]));
  return veri;
}
