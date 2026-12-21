'use strict';
const params = new URLSearchParams(location.search);
document.documentElement.dataset.tema = 'kobalt';
const EN = !/^tr\b/i.test(navigator.language || '');
const t = (tr, en) => (EN ? en : tr);
document.documentElement.lang = EN ? 'en' : 'tr';
const mesajOgesi = document.getElementById('mesaj');
if (mesajOgesi) mesajOgesi.textContent = t('Başlatılıyor', 'Starting');
const yenileOgesi = document.getElementById('yenile');
if (yenileOgesi && EN) yenileOgesi.innerHTML = 'Press <kbd>Ctrl</kbd> <kbd>R</kbd> to try again.';
document.title = t('Nova — Başlatılıyor', 'Nova — Starting');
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
  ['node-yok', t('Node.js bulunamadı. Kurulumu ve PATH ayarını kontrol et.', 'Node.js not found. Check the install and your PATH.')],
  ['tsx-yok', t('Başlatıcı bulunamadı. Uygulama bağımlılıklarını kontrol et.', 'Launcher not found. Check the app dependencies.')],
  ['sdk-yok', t('Claude bağlantısı indirilemedi. İnternetini kontrol et.', 'Could not download the Claude connection. Check your internet.')],
  ['port-dolu', t('Panelin bağlantı noktasını başka bir uygulama kullanıyor.', 'Another app is using the panel port.')],
]);
if (params.get('hata') === '1' || location.hash === '#hata' || nedenler.has(neden)) {
  document.documentElement.dataset.durum = 'hata';
  document.title = t('Nova — Bağlanamadı', 'Nova — Could not connect');
  const durum = document.getElementById('durum');
  durum.setAttribute('role', 'alert');
  document.getElementById('mesaj').textContent = nedenler.get(neden) || t('Çalışma alanına bağlanılamadı.', 'Could not connect to the workspace.');
  document.getElementById('yenile').hidden = false;
}
const gorunurluk = () => document.documentElement.toggleAttribute('data-gizli', Boolean(document.hidden));
document.addEventListener('visibilitychange', gorunurluk);
gorunurluk();
