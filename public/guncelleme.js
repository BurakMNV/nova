// Masaüstü uygulamasında yeni sürüm: komut kutusunun üstünde "Güncelleme var" düğmesi ve tek tıkla kurulum penceresi.
import { el, t } from './kurulum.js';

const kabuk = window.novaGuncelleme;
let bilgi;
let pencereyiYaz;

function pencereAc() {
  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const kur = bilgi.kurulabilir
    ? el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => { kur.disabled = true; void kabuk.kur(); } })
    : el('a', { class: 'kurulum-birincil', href: bilgi.sayfa, target: '_blank', rel: 'noopener' }, t('Sürüm sayfasını aç', 'Open the release page'));
  const dlg = el('dialog', { id: 'guncelleme', class: 'kurulum', 'aria-labelledby': 'guncelleme-baslik' },
    el('h2', { id: 'guncelleme-baslik' }, `Nova ${bilgi.surum}`),
    el('p', { class: 'kurulum-alt' }, t(`Sende ${bilgi.mevcut} var.`, `You have ${bilgi.mevcut}.`), ' ', bilgi.kurulabilir
      ? t('Nova kapanır, güncellenir ve kendiliğinden açılır. Ayarların ve verilerin kalır.', 'Nova closes, updates and opens again by itself. Your settings and data stay.')
      : t('Kaynaktan kurduğun için güncellemeyi depodan alman gerekir.', 'You installed from source, so get the update from the repository.')),
    bilgi.kurulabilir && el('p', {}, el('a', { href: bilgi.sayfa, target: '_blank', rel: 'noopener' }, t('Neler değişti?', "What's new?"))),
    durum,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => dlg.close() }, t('Sonra', 'Later')), kur));
  pencereyiYaz = () => {
    const iniyor = bilgi.durum === 'iniyor';
    durum.textContent = iniyor ? (bilgi.yuzde < 100 ? t(`İndiriliyor · %${bilgi.yuzde}`, `Downloading · ${bilgi.yuzde}%`) : t('Kuruluyor…', 'Installing…'))
      : bilgi.durum === 'hata' ? t('Güncelleme indirilemedi. İnternetini kontrol edip yeniden dene.', 'Could not download the update. Check your connection and try again.') : '';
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
    dugme = el('button', { id: 'guncelleme-var', type: 'button', class: 'kurulum-uyari', 'aria-haspopup': 'dialog', onclick: pencereAc });
    document.getElementById('komut')?.before(dugme);
  }
  dugme.textContent = t(`Güncelleme var · Nova ${bilgi.surum}`, `Update available · Nova ${bilgi.surum}`);
  pencereyiYaz?.();
}

if (kabuk) {
  kabuk.dinle(yaz);
  kabuk.oku().then(yaz).catch(() => {});
}
