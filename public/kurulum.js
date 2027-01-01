// Kurulum sihirbazı (TR/EN) ve Ayarlar → Asistan. Komut çalıştırmaz: kurulum/giriş komutunu
// kullanıcı kendi terminalinde çalıştırır; API anahtarı yalnız sunucuya gider, ekranda gösterilmez.
const EN = globalThis.novaDil ? globalThis.novaDil.kod === 'en' : !/^tr\b/i.test(navigator.language || 'tr');
export const t = (tr, en) => (EN ? en : tr);
const token = document.querySelector('meta[name="orkestra-token"]')?.content || '';
const demo = Boolean(document.documentElement?.hasAttribute?.('data-demo')) || new URLSearchParams(location.search).has('demo');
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
    kur: 'npm install -g @anthropic-ai/claude-code', giris: 'claude   →   /login', anahtar: 'ANTHROPIC_API_KEY' },
  { id: 'gpt', ad: 'GPT (Codex)', aciklama: t('Kod ve araştırma işçisi ya da lider.', 'Code and research worker, or leader.'),
    kur: 'npm install -g @openai/codex', giris: 'codex login', anahtar: 'OPENAI_API_KEY' },
  { id: 'gemini', ad: 'Gemini', aciklama: t('Görsel, video ve kod işçisi ya da lider.', 'Image, video and code worker, or leader.'),
    kur: 'npm install -g @google/gemini-cli', giris: 'gemini', anahtar: 'GEMINI_API_KEY' },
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

const SES_SIRKETLERI = [['', t('Kendisi tanısın', 'Detect automatically')], ['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['gemini', 'Google Gemini'],
  ['xai', 'xAI'], ['groq', 'Groq'], ['openrouter', 'OpenRouter'], ['deepseek', 'DeepSeek'], ['mistral', 'Mistral'], ['diger', t('Başka şirket', 'Another company')]];

/** Eklenen anahtarla ne yapılabildiği: kullanıcı farkı konuşurken değil burada öğrenir. */
const sesYetenegi = (canli) => (canli
  ? t('Canlı konuşma: sözünü kesebilirsin, doğal sesle cevap verir, ekibe iş verebilir.', 'Live conversation: you can interrupt, it answers in a natural voice and can hand jobs to the team.')
  : t('Sırayla konuşma: sen bitirince cevaplar ve bilgisayarının sesiyle okur. Ekibe işi yazı kutusundan verirsin.', 'Turn-based conversation: it answers when you finish and reads with your computer’s voice. Give jobs to the team from the text box.'));

/** Sesli asistan: tek kutu, her şirketin anahtarı. */
function sesAnahtarFormu(yenile) {
  const anahtar = el('input', { id: 'ses-anahtar', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: t('Anahtarı yapıştır', 'Paste the key') });
  const sirket = el('select', { id: 'ses-sirket' }, ...SES_SIRKETLERI.map(([id, ad]) => el('option', { value: id }, ad)));
  const adres = el('input', { id: 'ses-adres', type: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://api.ornek.com/v1' });
  const model = el('input', { id: 'ses-model', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: t('Boşsa kendisi seçer', 'Chosen for you if empty') });
  const diger = el('div', { hidden: true },
    el('label', { for: 'ses-adres' }, t('API adresi (OpenAI uyumlu)', 'API address (OpenAI compatible)')), adres,
    el('label', { for: 'ses-model' }, t('Model', 'Model')), model);
  const fark = el('p', { class: 'kurulum-aciklama', hidden: true });
  const farkYaz = () => {
    diger.hidden = sirket.value !== 'diger';
    const gemini = sirket.value === 'gemini' || (!sirket.value && /^AIza/.test(anahtar.value.trim()));
    fark.hidden = !sirket.value && !anahtar.value.trim();
    fark.textContent = sesYetenegi(gemini);
  };
  sirket.addEventListener('change', farkYaz);
  anahtar.addEventListener('input', farkYaz);
  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const kaydet = el('button', { type: 'submit', class: 'kurulum-birincil' }, t('Kaydet ve doğrula', 'Save and verify'));
  const form = el('form', { class: 'kurulum-anahtar' },
    el('label', { for: 'ses-anahtar' }, t('İstediğin şirketin API anahtarı', 'API key from any company')),
    el('div', { class: 'kurulum-komut' }, anahtar, kaydet),
    el('label', { for: 'ses-sirket' }, t('Şirket', 'Company')), sirket, diger, fark, durum);
  form.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    if (!anahtar.value.trim()) return;
    kaydet.disabled = true;
    durum.textContent = t('Doğrulanıyor…', 'Verifying…');
    try {
      await api('/api/kurulum/ses-anahtari', { anahtar: anahtar.value.trim(), ...(sirket.value ? { sirket: sirket.value } : {}),
        ...(sirket.value === 'diger' ? { adres: adres.value.trim(), ...(model.value.trim() ? { model: model.value.trim() } : {}) } : {}) });
      anahtar.value = '';
      yenile();
    } catch (hata) {
      durum.textContent = globalThis.novaDil?.cevir?.(hata.message) ?? hata.message;
      if (hata.sirketSec) sirket.focus();
    } finally { kaydet.disabled = false; }
  });
  return form;
}

function kapatDugmesi(kapat) {
  const dugme = el('button', { type: 'button', class: 'kurulum-kapat', 'aria-label': t('Kapat', 'Close'), onclick: kapat });
  const svg = document.createElementNS?.('http://www.w3.org/2000/svg', 'svg');
  if (svg) {
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const cizgi = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    cizgi.setAttribute('d', 'M4.5 4.5l7 7m0-7-7 7');
    svg.append(cizgi);
    dugme.append(svg);
  } else {
    dugme.textContent = '×';
  }
  return dugme;
}

const ADIM_KAYDI = 'kurulum-adim';
let pencere;
async function sihirbaz() {
  pencere?.remove();
  const baslik = el('h2', { id: 'kurulum-baslik', tabindex: '-1' }, t(`${AD}'yı bağlayalım`, `Let's connect ${AD}`));
  const adimAdlari = [t('Ajanlar', 'Agents'), t('Sesli asistan', 'Voice'), t('Projeler', 'Projects')];
  // Yarıda kapatılan kurulum kaldığı adımdan açılır.
  let aktifAdim = Math.max(0, Math.min(2, Math.trunc(Number(localStorage.getItem(ADIM_KAYDI))) || 0));
  let sonDurum = {};
  const liste = el('div', { class: 'kurulum-liste' });
  const adimCubuk = el('div', { class: 'kurulum-adimlar', role: 'tablist', 'aria-label': t('Kurulum adımları', 'Setup steps') });
  const geriBtn = el('button', { type: 'button', class: 'kurulum-ikincil', hidden: true, onclick: () => adimaGit(aktifAdim - 1) }, t('‹ Geri', '‹ Back'));
  const ileriBtn = el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => (aktifAdim < 2 ? adimaGit(aktifAdim + 1) : bitir()) }, t('İleri', 'Next'));
  const dlg = el('dialog', { id: 'kurulum', class: 'kurulum', 'aria-labelledby': 'kurulum-baslik', 'aria-modal': 'true', closedby: 'any' },
    el('header', { class: 'kurulum-ust-cubuk' }, baslik, kapatDugmesi(() => dlg.close())),
    el('p', { class: 'kurulum-alt' }, t('Bir bağlı ajanla iş başlatabilirsin. Sesli asistan, istediğin şirketin API anahtarıyla konuşur.',
      'One connected agent is enough to start jobs. The voice assistant works with an API key from any company.')),
    adimCubuk,
    liste,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('a', { class: 'kurulum-ikincil', href: '?demo=1' }, t('Demo ile dene', 'Try the demo')),
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => yenile(true) }, t('Tekrar kontrol et', 'Check again')),
      geriBtn,
      ileriBtn));
  const bitir = () => {
    localStorage.setItem('kurulum-goruldu', '1');
    localStorage.removeItem(ADIM_KAYDI);
    dlg.close();
  };
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  pencere = dlg;
  dlg.showModal();
  globalThis.__novaAcilis?.origin?.(dlg, document.getElementById('kurulum-ac'));
  baslik.focus();

  const adimDugmeleri = adimAdlari.map((ad, i) => el('button', {
    type: 'button', role: 'tab', 'aria-selected': String(i === aktifAdim), onclick: () => adimaGit(i),
  }, `${i + 1}. ${ad}`));
  adimCubuk.append(...adimDugmeleri);

  function adimCiz(yon = 0) {
    adimDugmeleri.forEach((b, i) => b.setAttribute('aria-selected', String(i === aktifAdim)));
    geriBtn.hidden = aktifAdim === 0;
    ileriBtn.textContent = aktifAdim < 2 ? t('İleri', 'Next') : t('Bitti', 'Done');
    const icerik = aktifAdim === 0
      ? SAGLAYICI.map((s) => satir(s, sonDurum[s.id], sonDurum))
      : aktifAdim === 1
        ? [sesSatiri(sonDurum.ses, sonDurum.sesBilgi)]
        : [projeSatiri()];
    liste.replaceChildren(...icerik);
    if (yon !== 0 && document.documentElement?.dataset?.hareket !== 'az' && liste.animate) {
      liste.animate(
        [{ opacity: 0, transform: `translateX(${yon > 0 ? 28 : -28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' },
      );
    }
  }

  function adimaGit(yeni) {
    const hedef = Math.max(0, Math.min(2, yeni));
    if (hedef === aktifAdim) return;
    const yon = hedef > aktifAdim ? 1 : -1;
    aktifAdim = hedef;
    localStorage.setItem(ADIM_KAYDI, hedef);
    adimCiz(yon);
  }

  async function yenile(tazele = false) {
    let d = {};
    try { d = demo ? {} : await api('/api/kurulum/durum' + (tazele ? '?tazele=1' : '')); } catch { /* rozetler "Bilinmiyor" */ }
    if (Object.keys(d).length) baglantiUyarisi(d);
    sonDurum = d;
    adimCiz(0);
  }

  function satir(s, durum) {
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
        govde.append(el('p', {},
          `${t('Yalnız bu bilgisayarın .env dosyasına yazılır', 'Stored only in this computer\'s .env')} (${s.anahtar}).`));
        anahtarFormu(s.id, govde, () => yenile(true));
      }
    };
    secim.append(
      el('button', { type: 'button', 'data-yol': 'abonelik', 'aria-pressed': 'false', onclick: () => sec('abonelik') }, t('Abonelikle giriş', 'Sign in with subscription')),
      el('button', { type: 'button', 'data-yol': 'anahtar', 'aria-pressed': 'false', onclick: () => sec('anahtar') }, t('API anahtarı', 'API key')));
    const kutu = el('section', { class: 'kurulum-satir', 'aria-label': s.ad },
      el('div', { class: 'kurulum-ust' }, el('strong', {}, s.ad), el('span', { class: `kurulum-rozet ${sinif}` }, metin)),
      el('p', { class: 'kurulum-aciklama' }, s.aciklama));
    if (!durum?.bagli) {
      kutu.append(secim, govde);
      sec(durum?.anahtar && durum.cli ? 'anahtar' : 'abonelik');
    } else if (durum.arac === 'agy') {
      kutu.append(el('p', {}, t('Antigravity’de Google hesabınla giriş yap.', 'Sign in to Antigravity with Google.')));
    }
    return kutu;
  }

  function sesSatiri(bagli, bilgi) {
    const [sinif, metin] = bagli ? ['bagli', t('Bağlı', 'Connected')] : ['yok', t('Bağlı değil', 'Not connected')];
    const kutu = el('section', { class: 'kurulum-satir', 'aria-label': t('Sesli asistan', 'Voice assistant') },
      el('div', { class: 'kurulum-ust' }, el('strong', {}, t('Sesli asistan', 'Voice assistant')), el('span', { class: `kurulum-rozet ${sinif}` }, metin)));
    const form = sesAnahtarFormu(() => yenile(true));
    if (!bagli) { kutu.append(form); return kutu; }
    form.hidden = true;
    kutu.append(
      bilgi ? el('p', { class: 'kurulum-aciklama' }, [bilgi.ad, bilgi.model].filter(Boolean).join(' · ')) : '',
      bilgi ? el('p', { class: 'kurulum-aciklama' }, sesYetenegi(bilgi.canli)) : '',
      el('button', { type: 'button', class: 'kurulum-ikincil', onclick: (o) => { form.hidden = false; o.currentTarget.remove(); form.querySelector('input').focus(); } },
        t('Başka anahtar kullan', 'Use another key')), form);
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

const SES_TARIFI = {
  Sulafat: t('sıcak', 'warm'), Achird: t('samimi', 'friendly'), Vindemiatrix: t('yumuşak', 'gentle'), Zubenelgenubi: t('gündelik', 'casual'),
  Aoede: t('hafif', 'breezy'), Puck: t('neşeli', 'upbeat'), Charon: t('tok, sakin erkek', 'deep, calm male'), Kore: t('kararlı', 'firm'),
  Fenrir: t('hareketli', 'excitable'), Leda: t('genç', 'youthful'), Orus: t('kararlı', 'firm'), Zephyr: t('parlak', 'bright'),
  Algenib: t('tok, sıcak erkek', 'deep, warm male'), Pulcherrima: t('rahat, samimi erkek', 'relaxed, friendly male'), Umbriel: t('canlı, sıcak erkek', 'lively, warm male'),
  Alnilam: t('net erkek', 'clear male'), Enceladus: t('çok kalın erkek', 'very deep male'), Iapetus: t('ağır erkek', 'slow, deep male'),
  Laomedeia: t('akıcı kadın', 'fluent female'), Gacrux: t('olgun, sakin kadın', 'mature, calm female'),
};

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
    const o = el('option', { value: s }, s ? [s, SES_TARIFI[s]].filter(Boolean).join(' · ') : t('Varsayılan (Aoede)', 'Default (Aoede)'));
    if (s === (a.ses || '')) o.selected = true;
    return o;
  }));
  let ornek;
  const dinle = el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => {
    ornek?.pause();
    ornek = new Audio(`/s/sesler/${ses.value || 'Aoede'}.mp3`);
    ornek.play().catch(() => { durum.textContent = t('Örnek çalınamadı.', 'Could not play the sample.'); });
  } }, t('Dinle', 'Listen'));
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
    alan('asistan-ses', t('Ses', 'Voice'), el('div', { class: 'kurulum-komut' }, ses, dinle)),
    el('p', { class: 'kurulum-aciklama' }, t('Bu sesler Gemini anahtarıyla çalışır. Başka anahtarda bilgisayarın kendi sesi konuşur.', 'These voices work with a Gemini key. Other keys use your computer’s own voice.')),
    alan('asistan-yollar', t('İzinli yollar', 'Allowed paths'), yollar),
    alan('asistan-kurallar', t('Ek kurallar', 'Extra rules'), kurallar), sayac,
    el('p', { class: 'kurulum-aciklama' }, t('Ek kurallar çekirdek kuralları (araçlar, dürüst devir, onay, gizli bilgi) değiştiremez. Değişiklik bir sonraki konuşmada geçerli.',
      'Extra rules cannot override the core rules (tools, honest hand-off, approval, secrets). Applies from the next conversation.')),
    durum);
  const dlg = el('dialog', { id: 'asistan-ayar', class: 'kurulum', 'aria-labelledby': 'asistan-baslik', 'aria-modal': 'true', closedby: 'any' },
    el('header', { class: 'kurulum-ust-cubuk' }, baslik, kapatDugmesi(() => dlg.close())),
    form, istem,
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
  dlg.addEventListener('close', () => { ornek?.pause(); dlg.remove(); });
  document.body.append(dlg);
  pencere = dlg;
  dlg.showModal();
  globalThis.__novaAcilis?.origin?.(dlg, document.getElementById('asistan-ac'));
  baslik.focus();
}

function zamanMetni(tDeger) {
  if (!tDeger) return '—';
  const d = new Date(tDeger);
  if (Number.isNaN(d.getTime())) return String(tDeger);
  const yerel = globalThis.novaDil?.yerel || (EN ? 'en-US' : 'tr-TR');
  try {
    return new Intl.DateTimeFormat(yerel, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function kalanSureMetni(ms) {
  const sn = Math.max(0, Math.ceil(ms / 1000));
  const dk = Math.floor(sn / 60);
  const kalanSn = sn % 60;
  return `${dk}:${String(kalanSn).padStart(2, '0')}`;
}

async function telefonAyari() {
  pencere?.remove();
  const baslik = el('h2', { id: 'telefon-baslik', tabindex: '-1' }, t('Telefon', 'Phone'));
  const aciklama = el('p', { class: 'kurulum-alt' }, t(
    'Telefondan işleri izle, yeni iş başlat, izin ve planları onayla, soru yanıtla. Anahtarlar, ayarlar, dosyalar ve bilgisayar kontrolü telefona kapalı.',
    'Watch jobs, start new ones, approve permissions and plans, and answer questions from your phone. Keys, settings, files and computer control stay closed to the phone.',
  ));

  if (demo) {
    const dlg = el('dialog', { id: 'telefon-ayar', class: 'kurulum', 'aria-labelledby': 'telefon-baslik', 'aria-modal': 'true', closedby: 'any' },
      el('header', { class: 'kurulum-ust-cubuk' }, baslik, kapatDugmesi(() => dlg.close())),
      aciklama,
      el('section', { class: 'kurulum-satir' },
        el('p', {}, t('Demo modunda telefon bağlantısı kapalı.', 'Phone connection is off in demo mode.'))),
      el('div', { class: 'kurulum-alt-dugmeler' },
        el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => dlg.close() }, t('Kapat', 'Close'))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    pencere = dlg;
    dlg.showModal();
    globalThis.__novaAcilis?.origin?.(dlg, document.getElementById('telefon-ac'));
    baslik.focus();
    return;
  }

  let veri = { acik: false, calisiyor: false, koken: '', pinVar: false, tailscale: { kurulu: false }, komut: 'tailscale serve --bg 4755', cihazlar: [], gunluk: [] };
  let qrSayac = null;
  let qrYokla = null;
  let qrBitis = 0;
  let qrOncekiIds = null;
  let acikMi = true;

  const durum = el('p', { class: 'kurulum-sonuc', role: 'status', 'aria-live': 'polite' });
  const hataKutu = el('p', { class: 'telefon-hata', role: 'alert', hidden: true });

  // Adım 1: Tailscale
  const tsRozet = el('span', { class: 'kurulum-rozet' }, t('Bilinmiyor', 'Unknown'));
  const tsKomutKap = el('div');
  const adim1 = el('section', { class: 'kurulum-satir', 'aria-label': t('1. Tailscale', '1. Tailscale') },
    el('div', { class: 'kurulum-ust' }, el('strong', {}, t('1. Tailscale', '1. Tailscale')), tsRozet),
    el('p', { class: 'kurulum-aciklama' }, t('Telefon yalnız özel Tailscale ağından bağlanır. Terminalde bir kez çalıştır:', 'The phone connects only over your private Tailscale network. Run once in a terminal:')),
    tsKomutKap);

  // Adım 2: Telefon adresi (koken)
  const kokenGirdi = el('input', { id: 'telefon-koken', type: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://pc.tailnet.ts.net' });
  const kokenKaydet = el('button', { type: 'submit', class: 'kurulum-ikincil' }, t('Kaydet', 'Save'));
  const kokenOneri = el('div', { class: 'telefon-oneri', hidden: true });
  const kokenForm = el('form', { class: 'kurulum-anahtar' },
    el('label', { for: 'telefon-koken' }, t('2. Telefon adresi', '2. Phone address')),
    el('div', { class: 'kurulum-komut' }, kokenGirdi, kokenKaydet),
    kokenOneri);
  const adim2 = el('section', { class: 'kurulum-satir', 'aria-label': t('Telefon adresi', 'Phone address') }, kokenForm);

  // Adım 3: PIN
  const pinRozet = el('span', { class: 'kurulum-rozet giris' }, t('Gerekli', 'Required'));
  const pin1Etiket = el('label', { for: 'telefon-pin-1' }, t('PIN (6–12 rakam)', 'PIN (6–12 digits)'));
  const pin1 = el('input', { id: 'telefon-pin-1', type: 'password', inputmode: 'numeric', autocomplete: 'off', minlength: '6', maxlength: '12' });
  const pin2 = el('input', { id: 'telefon-pin-2', type: 'password', inputmode: 'numeric', autocomplete: 'off', minlength: '6', maxlength: '12' });
  const pinKaydet = el('button', { type: 'submit', class: 'kurulum-ikincil' }, t('PIN kaydet', 'Save PIN'));
  const pinForm = el('form', { class: 'kurulum-form' },
    el('div', { class: 'kurulum-ust' }, el('strong', {}, t('3. PIN', '3. PIN')), pinRozet),
    el('div', { class: 'kurulum-alan' }, pin1Etiket, pin1),
    el('div', { class: 'kurulum-alan' }, el('label', { for: 'telefon-pin-2' }, t('PIN (tekrar)', 'Confirm PIN')), pin2),
    el('div', { class: 'kurulum-secim' }, pinKaydet));
  const adim3 = el('section', { class: 'kurulum-satir', 'aria-label': 'PIN' }, pinForm);

  // Aç / kapat + Telefon ekle (QR)
  const acikRozet = el('span', { class: 'kurulum-rozet yok' }, t('Kapalı', 'Off'));
  const acKapatBtn = el('button', { type: 'button', role: 'switch', 'aria-checked': 'false', class: 'telefon-anahtar' }, t('Kapalı', 'Off'));
  const telefonEkleBtn = el('button', { type: 'button', class: 'kurulum-birincil', hidden: true }, t('Telefon ekle', 'Add phone'));
  const qrAlan = el('div', { class: 'telefon-qr-alan' });
  const erisimBolum = el('section', { class: 'kurulum-satir', 'aria-label': t('Telefon erişimi', 'Phone access') },
    el('div', { class: 'kurulum-ust' }, el('strong', {}, t('Telefon erişimi', 'Phone access')), acikRozet),
    el('div', { class: 'kurulum-secim' }, acKapatBtn, telefonEkleBtn),
    qrAlan);

  // Cihaz listesi
  const hepsiniIptalBtn = el('button', { type: 'button', class: 'kurulum-ikincil', hidden: true }, t('Hepsini iptal et', 'Revoke all'));
  const cihazListe = el('ul', { class: 'telefon-liste' });
  const cihazBolum = el('section', { class: 'kurulum-satir', 'aria-label': t('Eşli telefonlar', 'Paired phones') },
    el('div', { class: 'kurulum-ust' }, el('strong', {}, t('Eşli telefonlar', 'Paired phones')), hepsiniIptalBtn),
    cihazListe);

  // Son işlemler
  const gunlukListe = el('ul', { class: 'telefon-gunluk' });
  const gunlukBolum = el('section', { class: 'kurulum-satir', 'aria-label': t('Son işlemler', 'Recent activity') },
    el('div', { class: 'kurulum-ust' }, el('strong', {}, t('Son işlemler', 'Recent activity'))),
    gunlukListe);

  function qrTemizle(suresiDoldu = false) {
    if (qrSayac) { clearInterval(qrSayac); qrSayac = null; }
    if (qrYokla) { clearInterval(qrYokla); qrYokla = null; }
    qrBitis = 0;
    qrOncekiIds = null;
    qrAlan.replaceChildren();
    if (suresiDoldu && acikMi && veri.acik) {
      qrAlan.append(
        el('p', { class: 'kurulum-aciklama' }, t('Kodun süresi doldu.', 'Code expired.')),
        el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => kodAl() }, t('Yeni kod', 'New code')));
    }
  }

  function cihazlariCiz() {
    const liste = Array.isArray(veri.cihazlar) ? veri.cihazlar : [];
    hepsiniIptalBtn.hidden = liste.length <= 1;
    if (!liste.length) {
      cihazListe.replaceChildren(el('li', { class: 'telefon-bos' }, t('Eşli telefon yok.', 'No paired phones.')));
      return;
    }
    cihazListe.replaceChildren(...liste.map((c) => {
      const iptalBtn = el('button', { type: 'button', class: 'kurulum-ikincil' }, t('İptal et', 'Revoke'));
      iptalBtn.addEventListener('click', async () => {
        iptalBtn.disabled = true;
        try {
          const yeni = await api('/api/telefon/iptal', { id: c.id });
          if (!acikMi) return;
          veriyiUygula(yeni);
          durum.textContent = t('Telefon erişimi iptal edildi.', 'Phone access revoked.');
        } catch (hata) {
          durum.textContent = hata.message;
          iptalBtn.disabled = false;
        }
      });
      const bilgi = el('div', { class: 'telefon-cihaz-bilgi' },
        el('div', { class: 'kurulum-ust' },
          el('strong', { 'data-cevirme': '' }, c.ad || t('Telefon', 'Phone')),
          c.kilitli ? el('span', { class: 'kurulum-rozet yok' }, t('Kilitli', 'Locked')) : null),
        el('p', { class: 'kurulum-aciklama' },
          `${t('Eklendi', 'Added')}: ${zamanMetni(c.eklendi)} · ${t('Son görülme', 'Last seen')}: ${zamanMetni(c.sonGorulme)}`));
      return el('li', { class: 'telefon-cihaz' }, bilgi, iptalBtn);
    }));
  }

  const gunlukIslemAd = {
    istek: t('Bağlantı', 'Connection'),
    esle: t('Eşleştirme', 'Pairing'),
    durum: t('Durum okuma', 'Status check'),
    akis: t('Akış okuma', 'Stream read'),
    islem: t('İşlem', 'Action'),
    baslat: t('İş başlatma', 'Start job'),
    mesaj: t('Mesaj', 'Message'),
    durdur: t('Durdurma', 'Stop'),
    soru: t('Soru yanıtı', 'Question answer'),
    izin: t('İzin kararı', 'Permission decision'),
    plan: t('Plan kararı', 'Plan decision'),
    iptal: t('Erişim iptali', 'Access revoked'),
  };

  const gunlukSonucAd = {
    tamam: t('Tamam', 'OK'),
    hepsi: t('Tüm telefonlar', 'All phones'),
    'red:funnel': t('Reddedildi: Funnel', 'Rejected: Funnel'),
    'red:koken': t('Reddedildi: yabancı adres', 'Rejected: foreign origin'),
    'red:kod-kapali': t('Kodun süresi dolmuş', 'Code expired'),
    'red:kod-yanlis': t('Yanlış kod', 'Wrong code'),
    'red:cihaz-limiti': t('Cihaz sınırı dolu', 'Device limit reached'),
    'red:gecersiz': t('Geçersiz istek', 'Invalid request'),
    'red:esleme': t('Eşleşmemiş telefon', 'Unpaired phone'),
    'red:kimlik': t('İstek kimliği çakıştı', 'Request ID conflict'),
    'red:belirsiz': t('Sonuç belirsiz', 'Result unclear'),
    'red:yok': t('Bulunamadı', 'Not found'),
    'red:tam-yetki': t('Tam yetkili iş kapalı', 'Full-access job blocked'),
    'red:pin-gerekli': t('PIN istendi', 'PIN requested'),
    'red:pin': t('Yanlış PIN', 'Wrong PIN'),
    'red:pin-kilit': t('PIN kilidi', 'PIN locked'),
    'iptal:pin-sinir': t('Çok yanlış PIN, telefon iptal edildi', 'Too many wrong PINs, phone revoked'),
    'red:cevaplandi': t('Başka yerden cevaplandı', 'Answered elsewhere'),
    'red:pcden': t("PC'den onaylanmalı", 'Must approve on PC'),
    'red:hata': t('Hata', 'Error'),
  };

  function gunluguCiz() {
    const liste = Array.isArray(veri.gunluk) ? veri.gunluk.slice(0, 20) : [];
    if (!liste.length) {
      gunlukListe.replaceChildren(el('li', { class: 'telefon-bos' }, t('Henüz işlem yok.', 'No activity yet.')));
      return;
    }
    const islemMetni = (kod) => (kod && Object.hasOwn(gunlukIslemAd, kod) ? gunlukIslemAd[kod] : (kod || ''));
    const sonucMetni = (kod) => (kod && Object.hasOwn(gunlukSonucAd, kod) ? gunlukSonucAd[kod] : (kod || ''));
    gunlukListe.replaceChildren(...liste.map((g) => el('li', { class: 'telefon-gunluk-satir' },
      el('span', { class: 'telefon-gunluk-zaman', 'data-cevirme': '' }, zamanMetni(g.t)),
      el('span', { 'data-cevirme': '' }, g.cihaz || '—'),
      el('span', {}, islemMetni(g.islem)),
      el('span', { class: 'telefon-gunluk-sonuc' }, sonucMetni(g.sonuc)))));
  }

  function veriyiUygula(yeni, ilk = false) {
    veri = yeni || veri;
    if (!veri.calisiyor && veri.hata) {
      hataKutu.textContent = veri.hata;
      hataKutu.hidden = false;
    } else {
      hataKutu.textContent = '';
      hataKutu.hidden = true;
    }

    const tsKurulu = Boolean(veri.tailscale?.kurulu);
    tsRozet.className = `kurulum-rozet ${tsKurulu ? 'bagli' : 'yok'}`;
    tsRozet.textContent = tsKurulu ? t('Kurulu', 'Installed') : t('Kurulu değil', 'Not installed');
    const komutMetni = veri.komut || 'tailscale serve --bg 4755';
    if (tsKomutKap.dataset.komut !== komutMetni) {
      tsKomutKap.dataset.komut = komutMetni;
      tsKomutKap.replaceChildren(komutSatiri(komutMetni));
    }

    if (ilk && !kokenGirdi.value) {
      kokenGirdi.value = veri.koken || veri.tailscale?.adres || '';
    } else if (veri.koken && document.activeElement !== kokenGirdi) {
      kokenGirdi.value = veri.koken;
    }
    const oneri = veri.tailscale?.adres;
    if (oneri) {
      kokenOneri.hidden = false;
      kokenOneri.replaceChildren(
        el('span', { class: 'kurulum-aciklama' }, t('Önerilen adres: ', 'Suggested address: ')),
        el('code', { 'data-cevirme': '' }, oneri),
        el('button', { type: 'button', class: 'kurulum-ikincil', onclick: () => { kokenGirdi.value = oneri; kokenGirdi.focus(); } }, t('Kullan', 'Use')));
    } else {
      kokenOneri.hidden = true;
      kokenOneri.replaceChildren();
    }

    pinRozet.className = `kurulum-rozet ${veri.pinVar ? 'bagli' : 'giris'}`;
    pinRozet.textContent = veri.pinVar ? t('Ayarlı', 'Set') : t('Gerekli', 'Required');
    pin1Etiket.textContent = veri.pinVar ? t('Yeni PIN (6–12 rakam)', 'New PIN (6–12 digits)') : t('PIN (6–12 rakam)', 'PIN (6–12 digits)');
    pinKaydet.textContent = veri.pinVar ? t("PIN'i değiştir", 'Change PIN') : t('PIN kaydet', 'Save PIN');

    const acik = Boolean(veri.acik);
    acKapatBtn.setAttribute('aria-checked', String(acik));
    acKapatBtn.textContent = acik ? t('Açık', 'On') : t('Kapalı', 'Off');
    if (acik && veri.calisiyor) {
      acikRozet.className = 'kurulum-rozet bagli';
      acikRozet.textContent = t('Açık', 'On');
    } else if (acik && !veri.calisiyor) {
      acikRozet.className = 'kurulum-rozet yok';
      acikRozet.textContent = t('Hata', 'Error');
    } else {
      acikRozet.className = 'kurulum-rozet yok';
      acikRozet.textContent = t('Kapalı', 'Off');
    }
    telefonEkleBtn.hidden = !acik;
    if (!acik && (qrSayac || qrYokla || qrAlan.childNodes.length)) qrTemizle(false);

    cihazlariCiz();
    gunluguCiz();
  }

  async function kodAl() {
    telefonEkleBtn.disabled = true;
    qrTemizle(false);
    try {
      const r = await api('/api/telefon/kod', {});
      if (!acikMi) return;
      const boyut = Number(r?.qr?.boyut) || 0;
      const yol = typeof r?.qr?.yol === 'string' ? r.qr.yol : '';
      const bitis = Number(r?.bitis) || (Date.now() + 300_000);
      if (!boyut || !yol) throw new Error(t('QR kodu oluşturulamadı.', 'Could not create QR code.'));

      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${boyut} ${boyut}`);
      svg.setAttribute('width', '240');
      svg.setAttribute('height', '240');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', t('Telefon eşleştirme QR kodu', 'Phone pairing QR code'));
      const zemin = document.createElementNS(NS, 'rect');
      zemin.setAttribute('width', String(boyut));
      zemin.setAttribute('height', String(boyut));
      zemin.setAttribute('fill', '#ffffff');
      const patika = document.createElementNS(NS, 'path');
      patika.setAttribute('d', yol);
      patika.setAttribute('fill', '#000000');
      svg.append(zemin, patika);

      const qrKutu = el('div', { class: 'telefon-qr-kutu' });
      qrKutu.append(svg);
      const sureSatir = el('p', { class: 'kurulum-aciklama' });
      const sureYaz = () => {
        const kalan = qrBitis - Date.now();
        if (kalan <= 0) { qrTemizle(true); return; }
        sureSatir.textContent = `${t('Kalan süre', 'Time left')}: ${kalanSureMetni(kalan)}`;
      };
      qrBitis = bitis;
      qrOncekiIds = new Set((veri.cihazlar || []).map((c) => c.id));
      qrAlan.replaceChildren(
        qrKutu,
        el('p', { class: 'kurulum-aciklama' }, t('Telefon kamerasıyla okut.', 'Scan with your phone camera.')),
        sureSatir);
      sureYaz();
      qrSayac = setInterval(sureYaz, 1000);
      qrYokla = setInterval(async () => {
        if (!acikMi || !qrOncekiIds) return;
        try {
          const guncel = await api('/api/telefon');
          if (!acikMi) return;
          const yeniCihaz = (guncel.cihazlar || []).some((c) => !qrOncekiIds.has(c.id));
          veriyiUygula(guncel);
          if (yeniCihaz) {
            qrTemizle(false);
            durum.textContent = t('Yeni telefon eşleştirildi.', 'New phone paired.');
          }
        } catch { /* sonraki yoklamada tekrar denenir */ }
      }, 3000);
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      telefonEkleBtn.disabled = false;
    }
  }

  kokenForm.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    const koken = kokenGirdi.value.trim();
    if (!koken) return;
    kokenKaydet.disabled = true;
    try {
      const yeni = await api('/api/telefon/ayar', { koken });
      if (!acikMi) return;
      veriyiUygula(yeni);
      durum.textContent = t('Telefon adresi kaydedildi.', 'Phone address saved.');
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      kokenKaydet.disabled = false;
    }
  });

  pinForm.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    const p1 = pin1.value.trim();
    const p2 = pin2.value.trim();
    if (!/^[0-9]{6,12}$/.test(p1)) {
      durum.textContent = t('PIN 6–12 rakam olmalı.', 'PIN must be 6–12 digits.');
      return;
    }
    if (p1 !== p2) {
      durum.textContent = t('İki PIN alanı eşleşmiyor.', 'PIN fields do not match.');
      return;
    }
    pinKaydet.disabled = true;
    try {
      const yeni = await api('/api/telefon/ayar', { pin: p1 });
      pin1.value = '';
      pin2.value = '';
      if (!acikMi) return;
      veriyiUygula(yeni);
      durum.textContent = t('PIN kaydedildi.', 'PIN saved.');
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      pinKaydet.disabled = false;
    }
  });

  acKapatBtn.addEventListener('click', async () => {
    const hedefAcik = !veri.acik;
    acKapatBtn.disabled = true;
    try {
      const govde = { acik: hedefAcik };
      const yazilanKoken = kokenGirdi.value.trim();
      if (hedefAcik && yazilanKoken && yazilanKoken !== veri.koken) govde.koken = yazilanKoken;
      const yeni = await api('/api/telefon/ayar', govde);
      if (!acikMi) return;
      veriyiUygula(yeni);
      durum.textContent = yeni.acik ? t('Telefon erişimi açıldı.', 'Phone access turned on.') : t('Telefon erişimi kapatıldı.', 'Phone access turned off.');
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      acKapatBtn.disabled = false;
    }
  });

  telefonEkleBtn.addEventListener('click', () => kodAl());

  hepsiniIptalBtn.addEventListener('click', async () => {
    hepsiniIptalBtn.disabled = true;
    try {
      const yeni = await api('/api/telefon/iptal', { hepsi: true });
      if (!acikMi) return;
      qrTemizle(false);
      veriyiUygula(yeni);
      durum.textContent = t('Tüm telefonların erişimi iptal edildi.', 'All phones revoked.');
    } catch (hata) {
      durum.textContent = hata.message;
    } finally {
      hepsiniIptalBtn.disabled = false;
    }
  });

  const liste = el('div', { class: 'kurulum-liste' }, hataKutu, adim1, adim2, adim3, erisimBolum, cihazBolum, gunlukBolum);
  const dlg = el('dialog', { id: 'telefon-ayar', class: 'kurulum', 'aria-labelledby': 'telefon-baslik', 'aria-modal': 'true', closedby: 'any' },
    el('header', { class: 'kurulum-ust-cubuk' }, baslik, kapatDugmesi(() => dlg.close())),
    aciklama, liste, durum,
    el('div', { class: 'kurulum-alt-dugmeler' },
      el('button', { type: 'button', class: 'kurulum-birincil', onclick: () => dlg.close() }, t('Kapat', 'Close'))));
  dlg.addEventListener('close', () => {
    acikMi = false;
    qrTemizle(false);
    pin1.value = '';
    pin2.value = '';
    dlg.remove();
  });
  document.body.append(dlg);
  pencere = dlg;
  dlg.showModal();
  globalThis.__novaAcilis?.origin?.(dlg, document.getElementById('telefon-ac'));
  baslik.focus();

  try {
    const ilkVeri = await api('/api/telefon');
    if (acikMi) veriyiUygula(ilkVeri, true);
  } catch (hata) {
    if (acikMi) durum.textContent = hata.message;
  }
}

function dugmeleriEkle() {
  const ayarlar = document.getElementById('ayarlar');
  if (!ayarlar || document.getElementById('kurulum-ac')) return;
  const yer = document.getElementById('deneme-ac');
  const kurulum = el('button', { id: 'kurulum-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: sihirbaz }, t('Kurulum ve bağlantılar', 'Setup and connections'));
  const asistan = el('button', { id: 'asistan-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: asistanAyari }, t('Asistan', 'Assistant'));
  const telefon = el('button', { id: 'telefon-ac', type: 'button', class: 'ust-dugme', 'aria-haspopup': 'dialog', onclick: telefonAyari }, t('Telefon', 'Phone'));
  if (yer) yer.before(kurulum, asistan, telefon); else ayarlar.append(kurulum, asistan, telefon);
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
window.telefonAyarAc = telefonAyari;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', baslat, { once: true });
else baslat();
