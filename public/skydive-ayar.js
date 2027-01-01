// Ayarlar → Ekran kontrolü: gömülü Skydive motorunu aç/kapa. Ayrı kurulum yok.
import { el, t } from './kurulum.js';

const token = document.querySelector('meta[name="orkestra-token"]')?.content || '';
const demo = Boolean(document.documentElement?.hasAttribute?.('data-demo')) || new URLSearchParams(location.search).has('demo');
let demoAcik = false;
const AD = t('Ekran kontrolü', 'Screen control');

async function api(yol, govde) {
  const yanit = await fetch(yol, govde === undefined ? { headers: { 'x-orkestra-token': token } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-orkestra-token': token }, body: JSON.stringify(govde) });
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw new Error(veri.hata || yanit.statusText);
  return veri;
}

async function pencereAc() {
  document.getElementById('skydive-ayar')?.remove();
  const rozet = el('span', { class: 'kurulum-rozet', role: 'status', 'aria-live': 'polite' });
  const sonuc = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const anahtar = el('button', { type: 'button', class: 'kurulum-birincil', role: 'switch', 'aria-checked': 'false', 'aria-describedby': 'skydive-gizlilik' });
  let acik = false;

  async function yenile() {
    let d = {};
    try { d = demo ? { destekleniyor: true, acik: demoAcik } : await api('/api/skydive/durum'); } catch (hata) { sonuc.textContent = hata.message; }
    acik = d.acik === true;
    const yok = d.destekleniyor === false;
    anahtar.textContent = acik ? t('Kapat', 'Turn off') : t('Aç', 'Turn on');
    anahtar.setAttribute('aria-checked', String(acik));
    anahtar.disabled = yok && !acik;
    rozet.className = `kurulum-rozet ${acik && !yok ? 'bagli' : 'giris'}`;
    rozet.textContent = yok ? t('Yalnız Windows', 'Windows only') : acik ? t('Açık', 'On') : t('Kapalı', 'Off');
    if (acik && d.geminiVar === false) sonuc.textContent = t('Gemini anahtarı yok. Kurulum ve bağlantılar bölümünden ekle.', 'No Gemini key. Add it under Setup and connections.');
  }

  anahtar.addEventListener('click', async () => {
    anahtar.disabled = true;
    sonuc.textContent = '';
    if (demo) {
      demoAcik = !acik;
    } else {
      try { await api('/api/skydive/ayar', { acik: !acik }); } catch (hata) { sonuc.textContent = hata.message; }
    }
    anahtar.disabled = false;
    await yenile();
  });

  const baslik = el('h2', { id: 'skydive-baslik', tabindex: '-1' }, AD);
  const kapatBtn = el('button', { type: 'button', class: 'kurulum-kapat', 'aria-label': t('Kapat', 'Close'), onclick: () => dlg.close() });
  const kapatSvg = document.createElementNS?.('http://www.w3.org/2000/svg', 'svg');
  if (kapatSvg) {
    kapatSvg.setAttribute('viewBox', '0 0 16 16');
    kapatSvg.setAttribute('aria-hidden', 'true');
    const cizgi = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    cizgi.setAttribute('d', 'M4.5 4.5l7 7m0-7-7 7');
    kapatSvg.append(cizgi);
    kapatBtn.append(kapatSvg);
  } else {
    kapatBtn.textContent = '×';
  }
  const dlg = el('dialog', { id: 'skydive-ayar', class: 'kurulum', 'aria-labelledby': 'skydive-baslik', 'aria-modal': 'true', closedby: 'any' },
    el('header', { class: 'kurulum-ust-cubuk' }, baslik, kapatBtn),
    el('div', { class: 'kurulum-satir skydive-anahtar-satir' },
      el('div', { class: 'skydive-anahtar-bilgi' }, el('strong', {}, AD), rozet),
      anahtar),
    el('p', { class: 'kurulum-alt' }, t('Nova’ya “şunu aç, şuraya tıkla, bunu yaz” de; ekranına bakıp adım adım yapsın.',
      'Tell Nova “open this, click there, type that” and it does it on your screen, step by step.')),
    el('ul', { class: 'kurulum-aciklama' },
      el('li', {}, t('Adıyla bulduğu düğmelere kendisi basar. Bulamadıkları için iş başına bir kez izin ister.', 'It presses controls it finds by name. For the rest it asks once per task.')),
      el('li', {}, t('Gönderme, silme, satın alma gibi adımlarda her seferinde onayını bekler.', 'For steps like sending, deleting or buying it waits for your approval every time.')),
      el('li', {}, t('Parola, kart ve kod alanlarına yazmaz; banka ve ödeme sayfasında durur.', 'It never types into password, card or code fields and stops on bank and payment pages.')),
      el('li', {}, t('Durdurmak için “dur” de, karttaki Durdur’a bas ya da iki kez Esc’e bas.', 'To stop it, say “stop”, press Stop on the card, or press Esc twice.'))),
    el('p', { class: 'kurulum-aciklama', id: 'skydive-gizlilik' }, t('İş sürerken, çalıştığı ekranın görüntüsü her adımda kendi Gemini anahtarınla Google’a gider ve kotandan harcar. O ekranda gizli bir şey açık bırakma.',
      'While a task runs, an image of the screen it works on goes to Google at every step with your own Gemini key and uses its quota. Don’t leave anything private open on that screen.')),
    el('p', { class: 'kurulum-aciklama' }, t('Open Skydive’ın (Apache-2.0) motorunu kullanır; ayrıca bir şey kurman gerekmez.', 'Uses the Open Skydive engine (Apache-2.0); there is nothing else to install.')),
    sonuc,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => dlg.close() }, t('Pencereyi kapat', 'Close'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  globalThis.__novaAcilis?.origin?.(dlg, document.getElementById('skydive-ac'));
  baslik.focus();
  await yenile();
}

function dugmeEkle() {
  const ayarlar = document.getElementById('ayarlar');
  if (!ayarlar || document.getElementById('skydive-ac')) return;
  const dugme = el('button', { id: 'skydive-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: () => void pencereAc() }, AD);
  const yer = document.getElementById('deneme-ac');
  if (yer) yer.before(dugme); else ayarlar.append(dugme);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dugmeEkle, { once: true });
else dugmeEkle();
