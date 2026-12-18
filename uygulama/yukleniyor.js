'use strict';
const params = new URLSearchParams(location.search);
document.documentElement.dataset.tema = 'kobalt';
document.title = 'Nova — Başlatılıyor';
const baslik = document.getElementById('baslik');
if (baslik) {
  baslik.className = 'orchestra-wordmark';
  baslik.setAttribute('aria-label', 'Nova');
  baslik.textContent = 'Nova';
}
const altImza = document.getElementById('alt-imza');
if (altImza) {
  altImza.textContent = 'Personal AI Assistant';
  altImza.hidden = false;
}
const kure = document.querySelector('.alice');
if (kure) kure.setAttribute('src', '../public/kobalt/nova-v2.webp');
const neden = params.get('neden') || '';
const nedenler = new Map([
  ['node-yok', 'Node.js bulunamadı. Kurulumu ve PATH ayarını kontrol et.'],
  ['tsx-yok', 'Başlatıcı bulunamadı. Uygulama bağımlılıklarını kontrol et.'],
  ['port-dolu', 'Panelin bağlantı noktasını başka bir uygulama kullanıyor.'],
]);
if (params.get('hata') === '1' || location.hash === '#hata' || nedenler.has(neden)) {
  document.documentElement.dataset.durum = 'hata';
  document.title = 'Nova — Bağlanamadı';
  const durum = document.getElementById('durum');
  durum.setAttribute('role', 'alert');
  document.getElementById('mesaj').textContent = nedenler.get(neden) || 'Çalışma alanına bağlanılamadı.';
  document.getElementById('yenile').hidden = false;
}
const gorunurluk = () => document.documentElement.toggleAttribute('data-gizli', Boolean(document.hidden));
document.addEventListener('visibilitychange', gorunurluk);
gorunurluk();
