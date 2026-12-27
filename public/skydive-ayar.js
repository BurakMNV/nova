// Ayarlar → Skydive: bağlantı durumu, aç/kapa ve kurulum adımları.
import { el, t } from './kurulum.js';

const token = document.querySelector('meta[name="orkestra-token"]')?.content || '';
const demo = new URLSearchParams(location.search).has('demo');
const INDIR = 'https://github.com/Valen-Team/open-skydive/releases/latest';

async function api(yol, govde) {
  const yanit = await fetch(yol, govde === undefined ? { headers: { 'x-orkestra-token': token } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-orkestra-token': token }, body: JSON.stringify(govde) });
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw new Error(veri.hata || yanit.statusText);
  return veri;
}

const HAL = {
  hazir: ['bagli', t('Bağlı ve hazır', 'Connected and ready')],
  mesgul: ['bagli', t('Bağlı, bir iş yapıyor', 'Connected, working on something')],
  kurulu_degil: ['yok', t('Kurulu değil', 'Not installed')],
  kopru_kapali: ['giris', t('Kapalı ya da 2. adım eksik', 'Not running, or step 2 is missing')],
  ulasilamiyor: ['giris', t('Yanıt vermiyor, yeniden aç', 'Not responding, restart it')],
  paylasim_yok: ['giris', t('3. adım eksik: ekran paylaşılmıyor', 'Step 3 is missing: no screen shared')],
  yalniz_isaret: ['giris', t('4. adım eksik: Guide only açık', 'Step 4 is missing: Guide only is on')],
  prova: ['giris', t('Prova modunda, tıklamıyor', 'In dry-run mode, it does not click')],
};

async function pencereAc() {
  document.getElementById('skydive-ayar')?.remove();
  const rozet = el('span', { class: 'kurulum-rozet', role: 'status', 'aria-live': 'polite' });
  const sonuc = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const anahtar = el('button', { type: 'button', class: 'kurulum-birincil', role: 'switch', 'aria-checked': 'false', 'aria-describedby': 'skydive-gizlilik' });
  const komut = el('div', { hidden: true });
  let acik = false;

  async function yenile() {
    let d = {};
    try { if (!demo) d = await api('/api/skydive/durum'); } catch (hata) { sonuc.textContent = hata.message; }
    acik = d.acik === true;
    anahtar.textContent = acik ? t('Bağlantıyı kapat', 'Turn off') : t('Nova’ya bağla', 'Connect to Nova');
    anahtar.setAttribute('aria-checked', String(acik));
    const [renk, yazi] = d.destekleniyor === false ? ['yok', t('Yalnız Windows', 'Windows only')] : HAL[d.hal] ?? ['?', t('Bilinmiyor', 'Unknown')];
    rozet.className = `kurulum-rozet ${renk}`;
    rozet.textContent = yazi;
    if (acik && d.geminiVar === false) sonuc.textContent = t('Gemini anahtarı yok. Kurulum ve bağlantılar bölümünden ekle.', 'No Gemini key. Add it under Setup and connections.');
    komut.hidden = !d.claudeKomutu;
    if (d.claudeKomutu) {
      komut.replaceChildren(
        el('p', { class: 'kurulum-aciklama' }, t('İstersen Claude işlerine de aç: bu komutu bir kez terminalde çalıştır. Oradaki skydive_locate, skydive_decide ve skydive_verify araçları görüntüyü Valen’in sunucusuna yollar.',
          'To let Claude jobs use it too, run this once in a terminal. Its skydive_locate, skydive_decide and skydive_verify tools send the image to Valen’s server.')),
        el('div', { class: 'kurulum-komut' }, el('code', {}, d.claudeKomutu)));
    }
  }

  anahtar.addEventListener('click', async () => {
    anahtar.disabled = true;
    sonuc.textContent = '';
    try { await api('/api/skydive/ayar', { acik: !acik }); } catch (hata) { sonuc.textContent = hata.message; }
    anahtar.disabled = false;
    await yenile();
  });

  const baslik = el('h2', { id: 'skydive-baslik', tabindex: '-1' }, 'Skydive');
  const dlg = el('dialog', { id: 'skydive-ayar', class: 'kurulum', 'aria-labelledby': 'skydive-baslik', 'aria-modal': 'true' },
    baslik, rozet,
    el('p', { class: 'kurulum-alt' }, t('Nova’ya “şunu aç, şuraya tıkla, bunu yaz” de; ekranına bakıp adım adım yapsın.',
      'Tell Nova “open this, click there, type that” and it does it on your screen, step by step.')),
    el('ol', { class: 'kurulum-aciklama' },
      el('li', {}, el('a', { href: INDIR, target: '_blank', rel: 'noreferrer' }, t('Open Skydive’ı indir ve kur.', 'Download and install Open Skydive.'))),
      el('li', {}, t('Settings → Speech and action options → Allow local MCP auto-discovery’yi aç.', 'Turn on Settings → Speech and action options → Allow local MCP auto-discovery.')),
      el('li', {}, t('Control desktop’u seç ve çalışılacak ekranı ya da alanı paylaş.', 'Choose Control desktop and share the screen or area to work in.')),
      el('li', {}, t('Guide only’yi kapat.', 'Turn off Guide only.'))),
    el('p', { class: 'kurulum-aciklama' }, t('Skydive her açıldığında 2–4. adımları kontrol et.', 'Check steps 2–4 each time you open Skydive.')),
    el('p', { class: 'kurulum-aciklama', id: 'skydive-gizlilik' }, t('Bağlıyken, iş sürdüğü sürece paylaştığın alanın görüntüsü her adımda kendi Gemini anahtarınla Google’a gider ve anahtarının kotasından harcar. Gizli şeyleri alanın dışında tut. Parola, kart ve kod alanlarına yazmaz, banka ve ödeme sayfasında durur.',
      'While a task runs, an image of the area you share goes to Google at every step with your own Gemini key and uses its quota. Keep private things out of the area. It never types into password, card or code fields and stops on bank and payment pages.')),
    el('p', { class: 'kurulum-aciklama' }, t('Adıyla bulduğu düğmelere kendisi basar. Bulamadıklarında ve gönder, sil gibi adımlarda Skydive senden onay ister. Durdurmak için “dur” de ya da Durdur’a bas.',
      'It presses controls it finds by name. For the rest, and for steps like send or delete, Skydive asks you to approve. Say “dur” or “stop”, or press Stop, to stop it.')),
    komut, sonuc,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => void yenile() }, t('Tekrar kontrol et', 'Check again')),
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => dlg.close() }, t('Kapat', 'Close')),
      anahtar));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  baslik.focus();
  await yenile();
}

function dugmeEkle() {
  const ayarlar = document.getElementById('ayarlar');
  if (!ayarlar || document.getElementById('skydive-ac')) return;
  const dugme = el('button', { id: 'skydive-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: () => void pencereAc() }, 'Skydive');
  const yer = document.getElementById('deneme-ac');
  if (yer) yer.before(dugme); else ayarlar.append(dugme);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dugmeEkle, { once: true });
else dugmeEkle();
