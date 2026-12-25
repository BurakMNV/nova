// Kurulum sihirbazı (TR/EN) ve Ayarlar → Asistan. Komut çalıştırmaz: kurulum/giriş komutunu
// kullanıcı kendi terminalinde çalıştırır; API anahtarı yalnız sunucuya gider, ekranda gösterilmez.
const EN = globalThis.novaDil ? globalThis.novaDil.kod === 'en' : !/^tr\b/i.test(navigator.language || 'tr');
export const t = (tr, en) => (EN ? en : tr);
const token = document.querySelector('meta[name="orkestra-token"]')?.content || '';
const demo = new URLSearchParams(location.search).has('demo');
const AD = 'Nova';

async function api(yol, govde) {
  const yanit = await fetch(yol, govde === undefined
    ? { headers: { 'x-orkestra-token': token } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-orkestra-token': token }, body: JSON.stringify(govde) });
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw Object.assign(new Error(veri.hata || yanit.statusText), veri);
  return veri;
}

export function el(etiket, ozellik = {}, ...cocuklar) {
  const d = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k === 'class') d.className = v;
    else if (k.startsWith('on')) d.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) d.setAttribute(k, v === true ? '' : v);
  }
  d.append(...cocuklar.filter((c) => c !== undefined && c !== null && c !== false));
  return d;
}

const SAGLAYICI = [
  { id: 'claude', ad: 'Claude', aciklama: t('Planlar, kod yazar; çoğu işte lider.', 'Plans and writes code; usually the leader.'),
    kur: 'npm install -g @anthropic-ai/claude-code', giris: 'claude   →   /login', anahtar: 'ANTHROPIC_API_KEY', anahtarUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'gpt', ad: 'GPT (Codex)', aciklama: t('Kod ve araştırma işçisi ya da lider.', 'Code and research worker, or leader.'),
    kur: 'npm install -g @openai/codex', giris: 'codex login', anahtar: 'OPENAI_API_KEY', anahtarUrl: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', ad: 'Gemini', aciklama: t('Görsel, video ve kod işçisi ya da lider.', 'Image, video and code worker, or leader.'),
    kur: 'npm install -g @google/gemini-cli', giris: 'gemini', anahtar: 'GEMINI_API_KEY', anahtarUrl: 'https://aistudio.google.com/apikey' },
];

function rozet(d) {
  if (!d) return ['?', t('Bilinmiyor', 'Unknown')];
  if (d.bagli) return ['bagli', t('Bağlı', 'Connected')];
  if (d.cli) return ['giris', t('Kurulu, giriş gerekli', 'Installed, sign-in needed')];
  return ['yok', t('Kurulu değil', 'Not installed')];
}

function komutSatiri(komut) {
  const kod = el('code', {}, komut);
  const dugme = el('button', { type: 'button', class: 'kurulum-ikincil' }, t('Kopyala', 'Copy'));
  dugme.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(komut.replace(/\s+→\s+/g, '\n')); dugme.textContent = t('Kopyalandı', 'Copied'); }
    catch { dugme.textContent = t('Seçip kopyala', 'Select and copy'); }
    setTimeout(() => { dugme.textContent = t('Kopyala', 'Copy'); }, 1600);
  });
  return el('div', { class: 'kurulum-komut' }, kod, dugme);
}

function anahtarFormu(saglayici, sonuc, yenile) {
  const id = `kurulum-anahtar-${saglayici}`;
  const giris = el('input', { id, type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: t('Anahtarı yapıştır', 'Paste the key') });
  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const kaydet = el('button', { type: 'submit', class: 'kurulum-birincil' }, t('Kaydet ve doğrula', 'Save and verify'));
  const form = el('form', { class: 'kurulum-anahtar' },
    el('label', { for: id }, t('API anahtarı', 'API key')), el('div', { class: 'kurulum-komut' }, giris, kaydet), durum);
  form.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    const anahtar = giris.value.trim();
    if (!anahtar) return;
    kaydet.disabled = true;
    durum.textContent = t('Doğrulanıyor…', 'Verifying…');
    try {
      const r = await api('/api/kurulum/anahtar', { saglayici, anahtar });
      durum.textContent = r.gecerli ? t('Kaydedildi ve doğrulandı.', 'Saved and verified.') : t('Anahtar geçersiz.', 'Key is invalid.');
      if (r.gecerli) { giris.value = ''; yenile(); }
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      kaydet.disabled = false;
    }
  });
  sonuc?.append(form);
  return form;
}

let pencere;
async function sihirbaz() {
  pencere?.remove();
  const baslik = el('h2', { id: 'kurulum-baslik', tabindex: '-1' }, t('Nova kurulumu', 'Set up Nova'));
  const liste = el('div', { class: 'kurulum-liste' });
  const dlg = el('dialog', { id: 'kurulum', class: 'kurulum', 'aria-labelledby': 'kurulum-baslik', 'aria-modal': 'true' },
    baslik,
    el('p', { class: 'kurulum-alt' }, t('Bir bağlı ajanla iş başlatabilirsin. Sesli asistan için Gemini API anahtarı gerekir.',
      'One connected agent is enough to start jobs. Voice needs a Gemini API key.')),
    liste,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('a', { class: 'kurulum-ikincil', href: '?demo=1' }, t('Demo ile dene', 'Try the demo')),
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => yenile(true) }, t('Tekrar kontrol et', 'Check again')),
      el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => dlg.close() }, t('Sonra', 'Later'))));
  dlg.addEventListener('close', () => { localStorage.setItem('kurulum-goruldu', '1'); dlg.remove(); });
  document.body.append(dlg);
  pencere = dlg;
  dlg.showModal();
  baslik.focus();

  async function yenile(tazele = false) {
    let d = {};
    try { d = demo ? {} : await api('/api/kurulum/durum' + (tazele ? '?tazele=1' : '')); } catch { /* rozetler "Bilinmiyor" */ }
    if (Object.keys(d).length) baglantiUyarisi(d);
    liste.replaceChildren(
      ...SAGLAYICI.map((s) => satir(s, d[s.id], d)),
      sesSatiri(d.ses),
      projeSatiri());
  }

  function satir(s, durum, d) {
    const [sinif, metin] = rozet(durum);
    const govde = el('div', { class: 'kurulum-govde' });
    const secim = el('div', { class: 'kurulum-secim', role: 'group', 'aria-label': t(`${s.ad} bağlantı yolu`, `${s.ad} connection method`) });
    const sec = (yol) => {
      for (const b of secim.children) b.setAttribute('aria-pressed', String(b.dataset.yol === yol));
      govde.replaceChildren();
      if (yol === 'abonelik') {
        if (!durum?.cli) govde.append(el('p', {}, t('1. Terminalde kur:', '1. Install in a terminal:')), komutSatiri(s.kur));
        govde.append(el('p', {}, durum?.cli ? t('Terminalde giriş yap:', 'Sign in in a terminal:') : t('2. Giriş yap:', '2. Sign in:')), komutSatiri(s.giris));
      } else {
        govde.append(el('p', {}, el('a', { href: s.anahtarUrl, target: '_blank', rel: 'noopener' }, t('Anahtar al', 'Get a key')),
          ` · ${t('Yalnız bu bilgisayarın .env dosyasına yazılır', 'Stored only in this computer\'s .env')} (${s.anahtar}).`));
        anahtarFormu(s.id, govde, () => yenile(true));
      }
    };
    secim.append(
      el('button', { type: 'button', 'data-yol': 'abonelik', 'aria-pressed': 'false', onclick: () => sec('abonelik') }, t('Abonelikle giriş', 'Sign in with subscription')),
      el('button', { type: 'button', 'data-yol': 'anahtar', 'aria-pressed': 'false', onclick: () => sec('anahtar') }, t('API anahtarı', 'API key')));
    const programMetin = s.id === 'claude' && d?.claudeProgrami?.metin
      ? (globalThis.novaDil ? globalThis.novaDil.cevir(d.claudeProgrami.metin) : d.claudeProgrami.metin)
      : '';
    const kutu = el('section', { class: 'kurulum-satir', 'aria-label': s.ad },
      el('div', { class: 'kurulum-ust' }, el('strong', {}, s.ad), el('span', { class: `kurulum-rozet ${sinif}` }, metin)),
      el('p', { class: 'kurulum-aciklama' }, s.aciklama),
      programMetin ? el('p', { class: 'kurulum-aciklama' }, programMetin) : null);
    if (!durum?.bagli) {
      kutu.append(secim, govde);
      sec(durum?.anahtar && durum.cli ? 'anahtar' : 'abonelik');
    } else if (durum.arac === 'agy') {
      kutu.append(el('p', {}, t('Antigravity’de Google hesabınla giriş yap.', 'Sign in to Antigravity with Google.')));
    }
    return kutu;
  }

  function sesSatiri(bagli) {
    const [sinif, metin] = bagli ? ['bagli', t('Bağlı', 'Connected')] : ['yok', t('Anahtar gerekli', 'Key needed')];
    const kutu = el('section', { class: 'kurulum-satir', 'aria-label': t('Sesli asistan', 'Voice assistant') },
      el('div', { class: 'kurulum-ust' }, el('strong', {}, t('Sesli asistan (Gemini API)', 'Voice assistant (Gemini API)')), el('span', { class: `kurulum-rozet ${sinif}` }, metin)));
    if (!bagli) {
      kutu.append(el('p', {}, el('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, t('Anahtar al', 'Get a key'))));
      anahtarFormu('gemini', kutu, () => yenile(true));
    }
    return kutu;
  }

  function projeSatiri() {
    const giris = el('input', { id: 'kurulum-proje', type: 'text', autocomplete: 'off', placeholder: EN ? 'C:\\Projects' : 'C:\\Projeler' });
    const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
    const form = el('form', { class: 'kurulum-anahtar' },
      el('label', { for: 'kurulum-proje' }, t('Projelerin hangi klasörde?', 'Which folder holds your projects?')),
      el('div', { class: 'kurulum-komut' }, giris, el('button', { type: 'submit', class: 'kurulum-birincil' }, t('Ekle', 'Add'))), durum);
    form.addEventListener('submit', async (olay) => {
      olay.preventDefault();
      if (!giris.value.trim()) return;
      try {
        await api('/api/kurulum/proje-koku', { yol: giris.value.trim() });
        durum.textContent = t('Eklendi; alt klasörler proje listesinde.', 'Added; its subfolders appear in the project list.');
        giris.value = '';
      } catch (hata) { durum.textContent = hata.message; }
    });
    return el('section', { class: 'kurulum-satir', 'aria-label': t('Proje klasörü', 'Project folder') }, form);
  }

  await yenile();
}

async function asistanAyari() {
  pencere?.remove();
  let veri = { ayar: {}, sesler: [] };
  try { veri = await api('/api/asistan'); } catch { /* boş form */ }
  const a = veri.ayar || {};
  const alan = (id, etiket, girdi) => el('div', { class: 'kurulum-alan' }, el('label', { for: id }, etiket), girdi);
  const ad = el('input', { id: 'asistan-ad', maxlength: '30', value: a.ad || '', placeholder: AD });
  const kurum = el('input', { id: 'asistan-kurum', maxlength: '60', value: a.kurum || '', placeholder: t('Boş bırakılabilir', 'Optional') });
  const ton = el('input', { id: 'asistan-ton', maxlength: '120', value: a.ton || '', placeholder: t('kısa, kendinden emin ve sıcak', 'short, confident and warm') });
  const ses = el('select', { id: 'asistan-ses' }, ...['', ...veri.sesler].map((s) => {
    const o = el('option', { value: s }, s || t('Varsayılan (Aoede)', 'Default (Aoede)'));
    if (s === (a.ses || '')) o.selected = true;
    return o;
  }));
  const yollar = el('input', { id: 'asistan-yollar', maxlength: '120', value: a.izinliYollar || '', placeholder: t('kullanıcının ev klasörü', 'your home folder') });
  const kurallar = el('textarea', { id: 'asistan-kurallar', maxlength: '2000', rows: '5' });
  kurallar.value = a.ekKurallar || '';
  const sayac = el('small', { class: 'kurulum-sayac', 'aria-live': 'polite' });
  const say = () => { sayac.textContent = `${kurallar.value.length}/2000`; };
  kurallar.addEventListener('input', say); say();
  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const istem = el('pre', { class: 'kurulum-istem', hidden: true, tabindex: '0' });
  const baslik = el('h2', { id: 'asistan-baslik', tabindex: '-1' }, t('Asistan', 'Assistant'));
  const form = el('form', { class: 'kurulum-form' },
    alan('asistan-ad', t('Ad', 'Name'), ad),
    alan('asistan-kurum', t('Kurum', 'Organization'), kurum),
    alan('asistan-ton', t('Ton', 'Tone'), ton),
    alan('asistan-ses', t('Ses', 'Voice'), ses),
    alan('asistan-yollar', t('İzinli yollar', 'Allowed paths'), yollar),
    alan('asistan-kurallar', t('Ek kurallar', 'Extra rules'), kurallar), sayac,
    el('p', { class: 'kurulum-aciklama' }, t('Ek kurallar çekirdek kuralları (araçlar, dürüst devir, onay, gizli bilgi) değiştiremez. Değişiklik bir sonraki konuşmada geçerli.',
      'Extra rules cannot override the core rules (tools, honest hand-off, approval, secrets). Applies from the next conversation.')),
    durum);
  const dlg = el('dialog', { id: 'asistan-ayar', class: 'kurulum', 'aria-labelledby': 'asistan-baslik', 'aria-modal': 'true' },
    baslik, form, istem,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: async () => {
        try {
          const r = await api('/api/asistan/son-istem');
          istem.textContent = (r.onizleme ? t('Önizleme (henüz konuşma yok; hafıza notları konuşmada eklenir):\n\n', 'Preview (no conversation yet; memory notes are added when one starts):\n\n') : '') + r.istem;
        } catch (hata) { istem.textContent = hata.message; }
        istem.hidden = false;
        istem.focus();
      } }, t('Son istemi göster', 'Show last prompt')),
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => dlg.close() }, t('Kapat', 'Close')),
      el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => form.requestSubmit() }, t('Kaydet', 'Save'))));
  form.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    try {
      await api('/api/asistan', {
        ad: ad.value.trim(), kurum: kurum.value.trim(), ton: ton.value.trim(),
        ...(ses.value ? { ses: ses.value } : {}), izinliYollar: yollar.value.trim(), ekKurallar: kurallar.value,
      });
      durum.textContent = t('Kaydedildi.', 'Saved.');
    } catch (hata) { durum.textContent = hata.message; }
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  pencere = dlg;
  dlg.showModal();
  baslik.focus();
}

function dugmeleriEkle() {
  const ayarlar = document.getElementById('ayarlar');
  if (!ayarlar || document.getElementById('kurulum-ac')) return;
  const yer = document.getElementById('deneme-ac');
  const kurulum = el('button', { id: 'kurulum-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: sihirbaz }, t('Kurulum ve bağlantılar', 'Setup and connections'));
  const asistan = el('button', { id: 'asistan-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: asistanAyari }, t('Asistan', 'Assistant'));
  if (yer) yer.before(kurulum, asistan); else ayarlar.append(kurulum, asistan);
}

function baglantiUyarisi(durum) {
  const uyari = document.getElementById('kurulum-uyari');
  if (SAGLAYICI.some(({ id }) => durum[id]?.bagli)) {
    uyari?.remove();
  } else if (!uyari) {
    document.getElementById('komut')?.before(el('button', {
      id: 'kurulum-uyari', type: 'button', class: 'kurulum-uyari', onclick: sihirbaz,
    }, t('Bağlı ajan yok · Kurulum', 'No agent connected · Setup')));
  }
}

async function baslat() {
  dugmeleriEkle();
  if (demo) return;
  if (!localStorage.getItem('kurulum-goruldu')) return sihirbaz();
  try { baglantiUyarisi(await api('/api/kurulum/durum')); } catch { /* Ayarlar üzerinden tekrar denenebilir. */ }
}

window.kurulumAc = sihirbaz;
window.asistanAyarAc = asistanAyari;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', baslat, { once: true });
else baslat();
