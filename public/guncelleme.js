// Masaüstü uygulamasında yeni sürüm: komut kutusunun üstünde "Güncelleme var" düğmesi ve tek tıkla kurulum penceresi.
import { el, t } from './kurulum.js';

const kabuk = window.novaGuncelleme;
let bilgi;
let pencereyiYaz;

function simge() {
  const kap = el('span', { class: 'guncelleme-simge', 'aria-hidden': 'true' });
  kap.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>';
  return kap;
}

function pencereAc() {
  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const cubuk = el('progress', { max: '100', 'aria-label': t('İndirme', 'Download'), hidden: true });
  const kur = bilgi.kurulabilir
    ? el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => { kur.disabled = true; void kabuk.kur(); } })
    : el('a', { class: 'kurulum-birincil', href: bilgi.sayfa, target: '_blank', rel: 'noopener' }, t('Sürüm sayfasını aç', 'Open the release page'));
  const dlg = el('dialog', { id: 'guncelleme', class: 'kurulum guncelleme', 'aria-labelledby': 'guncelleme-baslik' },
    el('div', { class: 'guncelleme-bas' }, simge(), el('div', {},
      el('h2', { id: 'guncelleme-baslik' }, t('Güncelleme var', 'Update available')),
      el('p', { class: 'guncelleme-surum' }, `Nova ${bilgi.mevcut} → `, el('strong', {}, bilgi.surum)))),
    el('p', { class: 'kurulum-alt' }, bilgi.kurulabilir
      ? t('Nova kapanır, güncellenir ve kendiliğinden açılır. Ayarların ve verilerin kalır.', 'Nova closes, updates and opens again by itself. Your settings and data stay.')
      : t('Kaynaktan kurduğun için güncellemeyi depodan alman gerekir.', 'You installed from source, so get the update from the repository.')),
    bilgi.kurulabilir && el('p', {}, el('a', { href: bilgi.sayfa, target: '_blank', rel: 'noopener' }, t('Neler değişti?', "What's new?"))),
    cubuk, durum,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => dlg.close() }, t('Sonra', 'Later')), kur));
  pencereyiYaz = () => {
    const iniyor = bilgi.durum === 'iniyor';
    durum.textContent = iniyor ? (bilgi.yuzde < 100 ? t(`İndiriliyor · %${bilgi.yuzde}`, `Downloading · ${bilgi.yuzde}%`) : t('Kuruluyor…', 'Installing…'))
      : bilgi.durum === 'hata' ? t('Güncelleme indirilemedi. İnternetini kontrol edip yeniden dene.', 'Could not download the update. Check your connection and try again.') : '';
    cubuk.hidden = !iniyor;
    cubuk.value = bilgi.yuzde;
    if (!bilgi.kurulabilir) return;
    kur.disabled = iniyor;
    kur.textContent = bilgi.durum === 'hata' ? t('Yeniden dene', 'Try again') : t('Güncelle', 'Update');
  };
  pencereyiYaz();
  dlg.addEventListener('close', () => { pencereyiYaz = undefined; dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
}

function yaz(yeni) {
  if (!yeni) return;
  bilgi = yeni;
  let dugme = document.getElementById('guncelleme-var');
  if (!dugme) {
    dugme = el('button', { id: 'guncelleme-var', type: 'button', class: 'guncelleme-kart', 'aria-haspopup': 'dialog', onclick: pencereAc });
    document.getElementById('komut')?.before(dugme);
  }
  dugme.replaceChildren(simge(),
    el('span', { class: 'guncelleme-yazi' }, el('strong', {}, t('Güncelleme var', 'Update available')), el('span', {}, `Nova ${bilgi.surum}`)),
    el('span', { class: 'guncelleme-git' }, bilgi.durum === 'iniyor' ? t(`%${bilgi.yuzde}`, `${bilgi.yuzde}%`) : t('Güncelle', 'Update')));
  pencereyiYaz?.();
}

if (kabuk) {
  kabuk.dinle(yaz);
  kabuk.oku().then(yaz).catch(() => {});
}
