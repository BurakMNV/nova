import { sky } from './sky.js';

/**
 * Panelin ses/ajan çekirdeği. Tasarım tek: inci (pearl) gökyüzü.
 * Eski 2B ve Three.js 3B çekirdekleri 15 Aralık 2026'da kaldırıldı (§30).
 */
export function cekirdekKur(ayarlar) {
  return sky(ayarlar);
}

/**
 * Yörüngede yalnız şu an gerçekten çalışan ya da kararını bekleyen işler döner. Panelde boşta
 * bekleyen eski işler (ör. günler önce bitmiş GPT/Gemini denemeleri) küçük Nova olmaz.
 */
export function yorungeDurumu(is, { kararBekliyor = false, sessiz = false } = {}) {
  if (kararBekliyor) return 'bekliyor';
  if (is?.durum === 'calisiyor' && !sessiz) return 'calisiyor';
  return undefined;
}
