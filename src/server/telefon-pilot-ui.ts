export const telefonHtml = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>Nova · Telefon</title>
<style>
:root {
  --bg: #030917;
  --bg-2: #08142c;
  --bg-3: #0f2144;
  --surface-0: #020814;
  --border-subtle: rgba(154, 214, 255, 0.22);
  --border-strong: rgba(148, 214, 255, 0.48);
  --accent-primary: #6ec8ff;
  --accent-amber: #ffd48a;
  --accent-ok: #6ff2d8;
  --accent-err: #ffb8b8;
  --text: #f3f8ff;
  --text-2: #d6e6fa;
  --muted: #93b0d4;
  --focus: #80ccff;
  color-scheme: dark;
  font-family: "Segoe UI Variable", system-ui, -apple-system, sans-serif;
  font-size: 16px;
  line-height: 1.45;
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body {
  margin: 0;
  padding: 0;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--text);
  overflow-x: clip;
  -webkit-text-size-adjust: 100%;
}
body {
  display: flex;
  flex-direction: column;
}
.kabuk {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}
.kabuk.is-gorunum {
  height: 100dvh;
  overflow: hidden;
}
.bildirim-alan {
  flex: none;
  padding: max(8px, env(safe-area-inset-top)) 14px 0;
}
.durum-satir {
  margin: 0 0 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-2);
  color: var(--text-2);
  font-size: 16px;
  overflow-wrap: anywhere;
}
.durum-satir:empty {
  margin: 0;
  padding: 0;
  border: 0;
  height: 0;
  overflow: hidden;
}
.tekrar-cubuk {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0 0 10px;
}
.ekran {
  flex: 1;
  min-width: 0;
  padding: 12px 14px max(20px, env(safe-area-inset-bottom));
}
.ekran-is {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 0;
}
.ust-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0 12px;
  border-bottom: 1px solid var(--border-subtle);
  margin-bottom: 12px;
  min-width: 0;
}
.ekran-is > .ust-bar {
  flex: none;
  padding: 10px 14px;
  margin-bottom: 0;
  background: var(--surface-0);
}
.ust-kimlik, .is-ust-bilgi {
  min-width: 0;
  flex: 1;
}
h1, h2, h3 {
  margin: 0;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
h1 { font-size: 1.375rem; font-weight: 600; }
h2 { font-size: 1.125rem; font-weight: 600; }
h3 { font-size: 1rem; font-weight: 600; }
#is-baslik { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 1.125rem; }
p { margin: 0.4rem 0; overflow-wrap: anywhere; }
.soluk { color: var(--muted); }
.hata-metin { color: var(--accent-err); }
.baglanti-etiket {
  display: inline-block;
  margin-top: 2px;
  font-size: 1rem;
  color: var(--muted);
}
.baglanti-etiket[data-durum="bagli"] { color: var(--accent-ok); }
.baglanti-etiket[data-durum="kopuk"] { color: var(--accent-err); }
button, input, select, textarea {
  font: inherit;
  font-size: 16px;
  line-height: 1.35;
  color: var(--text);
  min-height: 44px;
  border-radius: 10px;
}
button {
  min-width: 44px;
  padding: 10px 14px;
  border: 1px solid var(--border-strong);
  background: var(--bg-3);
  cursor: pointer;
  white-space: nowrap;
}
button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.btn-onay {
  background: var(--accent-amber);
  border-color: var(--accent-amber);
  color: #0b1220;
  font-weight: 600;
}
.btn-red {
  background: transparent;
  border-color: var(--border-strong);
  color: var(--text);
  font-weight: 500;
}
.btn-ikincil {
  background: var(--bg-2);
  border-color: var(--border-subtle);
  color: var(--text-2);
}
.tam-en { width: 100%; }
.karar-dugmeler {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
}
.karar-dugmeler > button { flex: 1 1 120px; }
input:not([type="checkbox"]):not([type="radio"]), select, textarea {
  width: 100%;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--border-strong);
  background: var(--surface-0);
  color: var(--text);
}
textarea { resize: vertical; }
select option { background: var(--bg-2); color: var(--text); }
.alan {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
  min-width: 0;
}
.alan label, fieldset legend {
  font-weight: 500;
  color: var(--text-2);
}
fieldset {
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 10px 12px;
  margin: 0 0 12px;
  min-width: 0;
}
.form-yigin {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.is-listesi {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.is-satir {
  width: 100%;
  text-align: left;
  white-space: normal;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  background: var(--bg-2);
  color: var(--text);
}
.is-satir[data-bekleyen="1"] {
  border-color: var(--accent-amber);
  border-left-width: 4px;
  background: var(--bg-3);
}
.is-satir-ust {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.is-satir-baslik {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.is-satir-alt {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.onay-etiket {
  color: var(--accent-amber);
  font-weight: 600;
}
.bos-metin {
  color: var(--muted);
  padding: 20px 4px;
  text-align: center;
}
.is-govde {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.akis {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.olay {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.olay[data-tur="operator"] {
  background: var(--bg-3);
  border-color: var(--border-strong);
  margin-left: 16px;
}
.olay[data-tur="arac"] {
  background: transparent;
  border-color: var(--border-subtle);
  color: var(--muted);
  padding: 8px 10px;
}
.olay[data-tur="hata"] {
  border-color: var(--accent-err);
  color: var(--accent-err);
}
.kartlar {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kart {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--accent-amber);
  border-left-width: 4px;
  background: var(--bg-2);
  min-width: 0;
}
.kart-ust {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.kart-etiket {
  color: var(--accent-amber);
  font-weight: 600;
}
.kart-arac {
  color: var(--text-2);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.komut-tam, .plan-tam {
  margin: 8px 0;
  padding: 10px 12px;
  max-height: 45dvh;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  background: var(--surface-0);
  color: var(--text);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 16px;
  line-height: 1.45;
}
.uyari-metin {
  color: var(--accent-amber);
  margin: 8px 0;
}
.secenek {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-height: 44px;
  padding: 8px 10px;
  margin: 6px 0;
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  background: var(--surface-0);
  cursor: pointer;
}
.secenek input {
  flex: none;
  width: 22px;
  height: 22px;
  min-height: 22px;
  min-width: 22px;
  margin-top: 2px;
  accent-color: var(--accent-amber);
}
.secenek-yazi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.is-alt {
  flex: none;
  padding: 10px 14px max(12px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-0);
}
.mesaj-form {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  min-width: 0;
}
.mesaj-form textarea {
  flex: 1;
  min-width: 0;
  max-height: 120px;
}
.mesaj-form button { flex: none; }
.engel-kutu {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-2);
  color: var(--muted);
}
.pin-pencere {
  width: min(400px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  overflow: auto;
  padding: 18px;
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  background: var(--bg-2);
  color: var(--text);
}
.pin-pencere::backdrop {
  background: rgba(2, 8, 20, 0.72);
}
@media (max-width: 360px) {
  .mesaj-form { flex-direction: column; align-items: stretch; }
  .ust-bar { flex-wrap: wrap; }
}
</style>
<script src="/dil-en.js" defer></script>
<script src="/dil.js" defer></script>
<script src="/telefon.js" defer></script>
</head>
<body>
<div id="kabuk" class="kabuk">
  <div class="bildirim-alan">
    <p id="durum-satir" class="durum-satir" role="status" aria-live="polite"></p>
    <div id="tekrar-cubuk" class="tekrar-cubuk" hidden>
      <button id="tekrar-dene" type="button" class="btn-onay">Aynı isteği yeniden dene</button>
      <button id="tekrar-vazgec" type="button" class="btn-red">Vazgeç</button>
    </div>
  </div>

  <section id="ekran-esle" class="ekran" aria-labelledby="esle-baslik">
    <header class="ust-bar">
      <div class="ust-kimlik">
        <h1 id="esle-baslik">Nova</h1>
        <p class="soluk">Bu telefonu PC’deki Nova ile eşleştir.</p>
      </div>
    </header>
    <form id="esle-form" class="form-yigin">
      <div class="alan">
        <label for="cihaz-ad">Cihaz adı</label>
        <input id="cihaz-ad" type="text" required minlength="1" maxlength="40" autocomplete="off">
      </div>
      <div id="kod-alan" class="alan">
        <label for="esle-kod">Eşleştirme kodu</label>
        <input id="esle-kod" type="text" maxlength="24" pattern="[a-fA-F0-9]{24}" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="24 haneli kod">
      </div>
      <p id="kod-qr-not" class="soluk" hidden>Eşleştirme kodu QR’dan alındı.</p>
      <button id="esle-gonder" type="submit" class="btn-onay tam-en">Bu telefonu eşleştir</button>
    </form>
  </section>

  <section id="ekran-isler" class="ekran" aria-labelledby="pc-ad" hidden>
    <header class="ust-bar">
      <div class="ust-kimlik">
        <h1 id="pc-ad" data-cevirme>PC</h1>
        <span id="baglanti-durum" class="baglanti-etiket">Bağlanıyor…</span>
      </div>
      <button id="yeni-is-ac" type="button" class="btn-onay">Yeni iş</button>
    </header>
    <ul id="is-listesi" class="is-listesi"></ul>
    <p id="is-bos" class="bos-metin" hidden>Henüz iş yok.</p>
  </section>

  <section id="ekran-is" class="ekran ekran-is" aria-labelledby="is-baslik" hidden>
    <header class="ust-bar">
      <button id="is-geri" type="button" class="btn-ikincil">← İşler</button>
      <div class="is-ust-bilgi">
        <h2 id="is-baslik" data-cevirme></h2>
        <p class="soluk"><span id="is-proje" data-cevirme></span> · <span id="is-ajan" data-cevirme></span> · <span id="is-durum"></span></p>
      </div>
      <button id="is-durdur" type="button" class="btn-red" hidden>Durdur</button>
    </header>
    <div id="is-govde" class="is-govde">
      <div id="is-akis" class="akis"></div>
      <p id="akis-bos" class="bos-metin" hidden>Henüz akış kaydı yok.</p>
      <div id="is-kartlar" class="kartlar"></div>
    </div>
    <div id="is-alt" class="is-alt">
      <p id="mesaj-engel" class="engel-kutu" hidden></p>
      <form id="mesaj-form" class="mesaj-form">
        <textarea id="mesaj-girdi" rows="2" placeholder="Mesaj yaz…" aria-label="Mesaj yaz"></textarea>
        <button id="mesaj-gonder" type="submit" class="btn-onay">Gönder</button>
      </form>
    </div>
  </section>

  <section id="ekran-yeni" class="ekran" aria-labelledby="yeni-baslik" hidden>
    <header class="ust-bar">
      <button id="yeni-geri" type="button" class="btn-ikincil">← İşler</button>
      <h2 id="yeni-baslik">Yeni iş</h2>
    </header>
    <form id="yeni-form" class="form-yigin">
      <div class="alan">
        <label for="yeni-proje">Proje</label>
        <select id="yeni-proje" required></select>
        <p id="proje-yok" class="soluk" hidden>Önce PC’de proje klasörü ekle.</p>
      </div>
      <div class="alan">
        <label for="yeni-metin">Görev</label>
        <textarea id="yeni-metin" rows="4" required placeholder="Ne yapılmasını istiyorsun?"></textarea>
      </div>
      <fieldset class="alan">
        <legend>Çalışma modu</legend>
        <label class="secenek"><input type="radio" name="mod" value="plan" checked><span class="secenek-yazi">Önce plan</span></label>
        <label class="secenek"><input type="radio" name="mod" value="acceptEdits"><span class="secenek-yazi">Dosyaları düzenle</span></label>
      </fieldset>
      <button id="yeni-gonder" type="submit" class="btn-onay tam-en">İşi başlat</button>
    </form>
  </section>
</div>

<dialog id="pin-pencere" class="pin-pencere" aria-labelledby="pin-baslik" aria-modal="true">
  <form id="pin-form">
    <h2 id="pin-baslik">PIN gerekli</h2>
    <p id="pin-aciklama" class="soluk">Bu işlem için PIN gir.</p>
    <div class="alan">
      <label for="pin-girdi">PIN</label>
      <input id="pin-girdi" type="password" inputmode="numeric" autocomplete="off" minlength="6" maxlength="12" pattern="[0-9]{6,12}" required>
    </div>
    <p id="pin-hata" class="hata-metin" hidden></p>
    <div class="karar-dugmeler">
      <button id="pin-vazgec" type="button" class="btn-red">Vazgeç</button>
      <button id="pin-onay" type="submit" class="btn-onay">Onayla</button>
    </div>
  </form>
</dialog>
</body>
</html>`;

export const telefonJs = `'use strict';
(() => {
  const TOKEN_KEY = 'nova-telefon-token-v1';
  const BEKLEYEN_KEY = 'nova-telefon-bekleyen-v1';
  const YOKLAMA_MS = 2500;
  const GORUNMEZ_RE = /[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180E\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\u{E0000}-\\u{E0FFF}]/gu;

  const DURUM_AD = {
    starting: 'Başlıyor',
    running: 'Çalışıyor',
    idle: 'Boşta',
    closed: 'Kapalı',
    error: 'Hata',
    yarida: 'Yarıda kaldı',
  };
  const AJAN_AD = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };

  const $ = (id) => document.getElementById(id);
  const dugum = (etiket, sinif, metin) => {
    const n = document.createElement(etiket);
    if (sinif) n.className = sinif;
    if (metin !== undefined) n.textContent = metin;
    return n;
  };

  function gorunmezGoster(metin) {
    return String(metin == null ? '' : metin).replace(GORUNMEZ_RE, (ch) =>
      '⟦U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '⟧'
    );
  }

  function hashKodAl() {
    const m = /^#k=([a-fA-F0-9]{24})$/.exec(location.hash || '');
    if (!m) return '';
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* tarayıcı */ }
    return m[1].toLowerCase();
  }

  function cihazAdiTahmin() {
    const ua = navigator.userAgent || '';
    if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return 'iPad';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/Android/i.test(ua)) {
      return window.novaDil?.cevir ? window.novaDil.cevir('Android telefon') : 'Android telefon';
    }
    return window.novaDil?.cevir ? window.novaDil.cevir('Telefon') : 'Telefon';
  }

  function uuidUret() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function zamanBicim(t) {
    if (!t) return '';
    const d = new Date(t);
    if (Number.isNaN(d.getTime())) return '';
    const simdi = new Date();
    const ayniGun = d.getFullYear() === simdi.getFullYear()
      && d.getMonth() === simdi.getMonth()
      && d.getDate() === simdi.getDate();
    const yerel = window.novaDil?.yerel || 'tr-TR';
    try {
      return new Intl.DateTimeFormat(yerel, ayniGun
        ? { hour: '2-digit', minute: '2-digit' }
        : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }
      ).format(d);
    } catch {
      return d.toISOString().slice(11, 16);
    }
  }

  function tokenAl() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
  }
  function tokenYaz(v) {
    try {
      if (v) localStorage.setItem(TOKEN_KEY, v);
      else localStorage.removeItem(TOKEN_KEY);
    } catch { /* depolama */ }
  }

  function bekleyenOku() {
    return sekmeBekleyen;
  }

  function depodanOku() {
    try {
      const ham = localStorage.getItem(BEKLEYEN_KEY);
      if (!ham) return null;
      const k = JSON.parse(ham);
      if (!k || typeof k.id !== 'string' || !k.govde) return null;
      delete k.govde.pin;
      return k;
    } catch {
      return null;
    }
  }

  function bekleyenYaz(kayit) {
    const onceki = sekmeBekleyen;
    sekmeBekleyen = null;
    try {
      if (!kayit) {
        // Başka sekmenin sonradan yazdığı isteği silme.
        if (!onceki || depodanOku()?.id === onceki.id) localStorage.removeItem(BEKLEYEN_KEY);
        return;
      }
      const temizGovde = Object.assign({}, kayit.govde);
      delete temizGovde.pin;
      sekmeBekleyen = {
        id: kayit.id,
        govde: temizGovde,
        pinGerekli: Boolean(kayit.pinGerekli),
        denendi: Boolean(kayit.denendi),
      };
      // Başka sekmenin yarım isteği dururken üstüne yazılmaz; bu sekmeninki bellekte kalır.
      const depodaki = depodanOku();
      if (!depodaki || depodaki.id === kayit.id || depodaki.id === onceki?.id) localStorage.setItem(BEKLEYEN_KEY, JSON.stringify(sekmeBekleyen));
    } catch { /* depolama */ }
  }

  let ekran = 'esle';
  let qrKod = '';
  let sonDurum = null;
  let acikIsId = '';
  // Depo sekmeler arasında ortaktır: yalnız açılışta okunur, sonra her sekme kendi isteğini burada tutar.
  let sekmeBekleyen = depodanOku();
  const taslaklar = new Map();
  let yoklamaZaman = null;
  let yoklamaSuruyor = false;
  let istekSuruyor = false;
  let pinBekleyen = null;
  let aktifBasariCb = null;

  const durumSatir = $('durum-satir');
  const tekrarCubuk = $('tekrar-cubuk');
  const tekrarDeneBtn = $('tekrar-dene');
  const tekrarVazgecBtn = $('tekrar-vazgec');
  const kabuk = $('kabuk');
  const pinPencere = $('pin-pencere');
  const pinForm = $('pin-form');
  const pinGirdi = $('pin-girdi');
  const pinHata = $('pin-hata');
  const pinVazgec = $('pin-vazgec');

  function soyle(metin) {
    durumSatir.textContent = metin || '';
  }

  function baglantiYaz(durum, metin) {
    const b = $('baglanti-durum');
    if (!b) return;
    b.dataset.durum = durum;
    b.textContent = metin;
  }

  function dugmeKilitle(kapali) {
    istekSuruyor = kapali;
    const dugmeler = document.querySelectorAll('button');
    for (const d of dugmeler) {
      if (d.id === 'is-geri' || d.id === 'yeni-geri' || d.id === 'pin-vazgec') continue;
      if (kapali) {
        d.disabled = true;
      } else {
        d.disabled = d.dataset.kilit === 'kaydir' || d.dataset.kilit === 'eksik';
      }
    }
  }

  function kaydirKontrolTetikle(el) {
    if (typeof el?._kaydirKontrol !== 'function') return;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(el._kaydirKontrol);
    else el._kaydirKontrol();
  }

  function ekranGoster(ad) {
    ekran = ad;
    $('ekran-esle').hidden = ad !== 'esle';
    $('ekran-isler').hidden = ad !== 'isler';
    $('ekran-is').hidden = ad !== 'is';
    $('ekran-yeni').hidden = ad !== 'yeni';
    kabuk.classList.toggle('is-gorunum', ad === 'is');
    if (ad === 'is') {
      for (const c of Array.from($('is-kartlar').children)) kaydirKontrolTetikle(c);
    }
  }

  function tekrarCubukGuncelle() {
    const b = bekleyenOku();
    tekrarCubuk.hidden = !(b && b.denendi && ekran !== 'esle');
  }

  // Yazılan mesaj kendi işinde kalır; başka işe geçince alan o işin taslağını gösterir.
  function acikIsSec(isId) {
    const girdi = $('mesaj-girdi');
    if (acikIsId) taslaklar.set(acikIsId, girdi.value);
    acikIsId = isId;
    girdi.value = (isId && taslaklar.get(isId)) || '';
  }

  function eslemeyeDon(ileti) {
    tokenYaz('');
    bekleyenYaz(null);
    pinKapat();
    yoklamaDurdur();
    acikIsSec('');
    taslaklar.clear();
    $('yeni-metin').value = '';
    sonDurum = null;
    tekrarCubuk.hidden = true;
    ekranGoster('esle');
    if (ileti) soyle(ileti);
  }

  async function api(yol, govde, yetkili = true) {
    const headers = {};
    if (yetkili) {
      const tok = tokenAl();
      if (tok) headers.Authorization = 'Bearer ' + tok;
    }
    if (govde !== undefined) headers['Content-Type'] = 'application/json';
    const opts = {
      method: govde === undefined ? 'GET' : 'POST',
      headers,
      cache: 'no-store',
    };
    if (govde !== undefined) opts.body = JSON.stringify(govde);
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      opts.signal = AbortSignal.timeout(15000);
    }
    const r = await fetch(yol, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(j.hata || 'İstek tamamlanamadı.');
      err.status = r.status;
      err.kod = j.kod || '';
      err.kalan = j.kalan;
      err.saniye = j.saniye;
      throw err;
    }
    return j;
  }

  function pinKapat() {
    pinGirdi.value = '';
    pinHata.textContent = '';
    pinHata.hidden = true;
    pinBekleyen = null;
    if (pinPencere.open) {
      if (typeof pinPencere.close === 'function') pinPencere.close();
      else pinPencere.removeAttribute('open');
    }
  }

  function pinAc(kayit, hataMetni) {
    pinBekleyen = kayit;
    pinGirdi.value = '';
    if (hataMetni) {
      pinHata.textContent = hataMetni;
      pinHata.hidden = false;
    } else {
      pinHata.textContent = '';
      pinHata.hidden = true;
    }
    if (!pinPencere.open) {
      if (typeof pinPencere.showModal === 'function') pinPencere.showModal();
      else pinPencere.setAttribute('open', '');
    }
    pinGirdi.focus();
  }

  async function islemGonder(kayit, pin) {
    const temizKayit = {
      id: kayit.id,
      govde: Object.assign({}, kayit.govde),
      pinGerekli: Boolean(kayit.pinGerekli),
      denendi: true,
    };
    delete temizKayit.govde.pin;
    bekleyenYaz(temizKayit);
    tekrarCubuk.hidden = true;
    dugmeKilitle(true);

    const payload = Object.assign({ id: temizKayit.id }, temizKayit.govde);
    if (pin) payload.pin = pin;

    try {
      const res = await api('/islem', payload, true);
      bekleyenYaz(null);
      pinKapat();
      soyle('');
      const cb = aktifBasariCb;
      aktifBasariCb = null;
      if (cb) cb(res);
      await yokla();
      return res;
    } catch (err) {
      if (err.status === 401) {
        eslemeyeDon('Eşleştirme geçersiz. Telefonu yeniden eşleştir.');
        return null;
      }
      if (err.status === 403 && err.kod === 'pin-gerekli') {
        temizKayit.pinGerekli = true;
        temizKayit.denendi = false;
        bekleyenYaz(temizKayit);
        pinAc(temizKayit, '');
        return null;
      }
      if (err.status === 403 && err.kod === 'pin') {
        temizKayit.pinGerekli = true;
        bekleyenYaz(temizKayit);
        const mesaj = typeof err.kalan === 'number'
          ? 'Yanlış PIN. ' + err.kalan + ' deneme kaldı.'
          : 'Yanlış PIN.';
        pinAc(temizKayit, mesaj);
        return null;
      }
      if (err.status === 423 && err.kod === 'pin-kilit') {
        temizKayit.pinGerekli = true;
        bekleyenYaz(temizKayit);
        const sn = typeof err.saniye === 'number' ? err.saniye : 0;
        pinAc(temizKayit, 'Çok fazla yanlış deneme. ' + sn + ' sn sonra tekrar dene.');
        return null;
      }
      if (err.status === 409 && err.kod === 'cevaplandi') {
        bekleyenYaz(null);
        pinKapat();
        aktifBasariCb = null;
        if (temizKayit.govde.onay) kartKaldir(temizKayit.govde.onay);
        soyle('Bu onay başka bir yerden cevaplandı.');
        await yokla();
        return null;
      }
      if (err.status === 409 && err.kod === 'belirsiz') {
        bekleyenYaz(null);
        pinKapat();
        aktifBasariCb = null;
        soyle('Önceki denemenin sonucu belli değil; PC’den kontrol et.');
        await yokla();
        return null;
      }
      if (err.status && ((err.status >= 400 && err.status < 500) || (err.status >= 500 && err.kod))) {
        bekleyenYaz(null);
        pinKapat();
        aktifBasariCb = null;
        soyle(err.message || 'İşlem tamamlanamadı.');
        tekrarCubukGuncelle();
        await yokla();
        return null;
      }
      pinKapat();
      baglantiYaz('kopuk', 'Bağlantı koptu');
      soyle('Bağlantı koptu. İstek PC’ye ulaşmış olabilir.');
      tekrarCubukGuncelle();
      return null;
    } finally {
      dugmeKilitle(false);
    }
  }

  function islemBaslat(govde, pinGerekli, basariCb) {
    if (istekSuruyor) return;
    const temiz = Object.assign({}, govde);
    delete temiz.pin;
    const kayit = { id: uuidUret(), govde: temiz, pinGerekli: Boolean(pinGerekli), denendi: false };
    aktifBasariCb = basariCb || null;
    bekleyenYaz(kayit);
    if (kayit.pinGerekli) {
      pinAc(kayit, '');
    } else {
      islemGonder(kayit, '');
    }
  }

  function kartKaldir(kartId) {
    const kap = $('is-kartlar');
    for (const c of Array.from(kap.children)) {
      if (c.dataset.kartId === kartId) c.remove();
    }
  }

  function izinKartiKur(isId, kart) {
    const kutu = dugum('article', 'kart');
    kutu.dataset.kartId = kart.id;
    kutu.dataset.kartTur = 'izin';
    const ust = dugum('div', 'kart-ust');
    ust.append(dugum('span', 'kart-etiket', 'İzin isteği'));
    const arac = dugum('span', 'kart-arac', kart.arac || '');
    arac.setAttribute('data-cevirme', '');
    ust.append(arac);
    kutu.append(ust);

    const pre = dugum('pre', 'komut-tam', gorunmezGoster(kart.tam));
    pre.tabIndex = 0;
    pre.setAttribute('data-cevirme', '');
    kutu.append(pre);

    const dugmeler = dugum('div', 'karar-dugmeler');
    const redBtn = dugum('button', 'btn-red', 'Reddet');
    redBtn.type = 'button';
    redBtn.addEventListener('click', () => {
      islemBaslat({ islem: 'izin', is: isId, onay: kart.id, karar: 'red' }, false);
    });

    if (kart.pcden) {
      kutu.append(dugum('p', 'uyari-metin', 'Bu komut telefonda tam gösterilemeyecek kadar uzun; PC’den onayla.'));
      dugmeler.append(redBtn);
      kutu.append(dugmeler);
      return kutu;
    }

    const kaydirNot = dugum('p', 'soluk', 'Onaylamak için komutun sonuna kadar kaydır.');
    kutu.append(kaydirNot);

    const izinBtn = dugum('button', 'btn-onay', 'İzin ver');
    izinBtn.type = 'button';
    izinBtn.disabled = true;
    izinBtn.dataset.kilit = 'kaydir';
    izinBtn.addEventListener('click', () => {
      islemBaslat({ islem: 'izin', is: isId, onay: kart.id, karar: 'izin' }, true);
    });

    let okundu = false;
    const kontrolEt = () => {
      if (okundu) return;
      if (!kutu.isConnected) return;
      if (typeof kutu.closest === 'function' && kutu.closest('[hidden]')) return;
      if (pre.clientHeight === 0 && pre.scrollHeight === 0) return;
      const sigiyor = pre.scrollHeight <= pre.clientHeight + 4;
      const sonda = pre.scrollHeight - pre.scrollTop - pre.clientHeight <= 4;
      if (sigiyor || sonda) {
        okundu = true;
        delete izinBtn.dataset.kilit;
        kaydirNot.hidden = true;
        izinBtn.disabled = istekSuruyor;
      } else {
        izinBtn.dataset.kilit = 'kaydir';
        kaydirNot.hidden = false;
        izinBtn.disabled = true;
      }
    };
    pre.addEventListener('scroll', kontrolEt, { passive: true });
    kutu._kaydirKontrol = kontrolEt;

    dugmeler.append(redBtn, izinBtn);
    kutu.append(dugmeler);
    return kutu;
  }

  function planKartiKur(isId, kart) {
    const kutu = dugum('article', 'kart');
    kutu.dataset.kartId = kart.id;
    kutu.dataset.kartTur = 'plan';
    const ust = dugum('div', 'kart-ust');
    ust.append(dugum('span', 'kart-etiket', 'Plan onayı'));
    kutu.append(ust);

    const pre = dugum('pre', 'plan-tam', gorunmezGoster(kart.tam));
    pre.tabIndex = 0;
    pre.setAttribute('data-cevirme', '');
    kutu.append(pre);

    const notAlan = dugum('div', 'alan');
    const notId = 'plan-not-' + kart.id;
    const notEtiket = dugum('label', '', 'Not');
    notEtiket.setAttribute('for', notId);
    const notGirdi = dugum('textarea');
    notGirdi.id = notId;
    notGirdi.rows = 2;
    notGirdi.placeholder = 'Onayla ya da düzeltme isteğiyle birlikte gider (isteğe bağlı)';
    notAlan.append(notEtiket, notGirdi);
    kutu.append(notAlan);

    const dugmeler = dugum('div', 'karar-dugmeler');
    const duzeltBtn = dugum('button', 'btn-red', 'Düzeltme iste');
    duzeltBtn.type = 'button';
    duzeltBtn.addEventListener('click', () => {
      const not = notGirdi.value.trim();
      const govde = { islem: 'plan', is: isId, onay: kart.id, karar: 'duzelt' };
      if (not) govde.not = not;
      islemBaslat(govde, false);
    });

    if (kart.pcden) {
      kutu.append(dugum('p', 'uyari-metin', 'Bu plan telefonda tam gösterilemeyecek kadar uzun; PC’den onayla.'));
      dugmeler.append(duzeltBtn);
      kutu.append(dugmeler);
      return kutu;
    }

    const onayBtn = dugum('button', 'btn-onay', 'Onayla');
    onayBtn.type = 'button';
    onayBtn.addEventListener('click', () => {
      const not = notGirdi.value.trim();
      islemBaslat({ islem: 'plan', is: isId, onay: kart.id, karar: 'onay', ...(not ? { not } : {}) }, true);
    });

    dugmeler.append(duzeltBtn, onayBtn);
    kutu.append(dugmeler);
    return kutu;
  }

  function soruKartiKur(isId, kart) {
    const kutu = dugum('article', 'kart');
    kutu.dataset.kartId = kart.id;
    kutu.dataset.kartTur = 'soru';
    const ust = dugum('div', 'kart-ust');
    ust.append(dugum('span', 'kart-etiket', 'Soru'));
    kutu.append(ust);

    const form = dugum('form');
    const girdiler = [];
    const gonderBtn = dugum('button', 'btn-onay tam-en', 'Yanıtı gönder');
    gonderBtn.type = 'submit';
    gonderBtn.disabled = true;
    gonderBtn.dataset.kilit = 'eksik';

    const durumYenile = () => {
      const eksik = girdiler.some((g) => !g.degerAl());
      if (eksik) {
        gonderBtn.dataset.kilit = 'eksik';
        gonderBtn.disabled = true;
      } else {
        delete gonderBtn.dataset.kilit;
        gonderBtn.disabled = istekSuruyor;
      }
    };

    (kart.sorular || []).forEach((s, idx) => {
      const fs = dugum('fieldset');
      const lg = dugum('legend');
      if (s.header) {
        const h = dugum('span', 'soluk', s.header + ' · ');
        h.setAttribute('data-cevirme', '');
        lg.append(h);
      }
      const q = dugum('span', '', s.question || '');
      q.setAttribute('data-cevirme', '');
      lg.append(q);
      fs.append(lg);

      const secili = new Set();
      const radioAd = 'soru-' + kart.id + '-' + idx;
      const kontroller = [];
      const serbest = dugum('input');
      serbest.type = 'text';
      serbest.autocomplete = 'off';
      serbest.placeholder = 'Başka yanıt yaz…';
      serbest.setAttribute('aria-label', 'Serbest yanıt');

      for (const opt of s.options || []) {
        const lbl = dugum('label', 'secenek');
        const inp = dugum('input');
        inp.type = s.multiSelect ? 'checkbox' : 'radio';
        if (!s.multiSelect) inp.name = radioAd;
        inp.value = opt.label;
        inp.addEventListener('change', () => {
          if (s.multiSelect) {
            if (inp.checked) secili.add(opt.label);
            else secili.delete(opt.label);
          } else {
            secili.clear();
            if (inp.checked) {
              secili.add(opt.label);
              serbest.value = '';
            }
          }
          durumYenile();
        });
        kontroller.push(inp);
        const yazi = dugum('span', 'secenek-yazi');
        const ad = dugum('strong', '', opt.label);
        ad.setAttribute('data-cevirme', '');
        yazi.append(ad);
        if (opt.description) {
          const ac = dugum('span', 'soluk', opt.description);
          ac.setAttribute('data-cevirme', '');
          yazi.append(ac);
        }
        lbl.append(inp, yazi);
        fs.append(lbl);
      }

      serbest.addEventListener('input', () => {
        if (!s.multiSelect && serbest.value.trim()) {
          secili.clear();
          for (const k of kontroller) k.checked = false;
        }
        durumYenile();
      });
      fs.append(serbest);
      form.append(fs);

      girdiler.push({
        question: s.question,
        degerAl: () => {
          const serbestDeger = serbest.value.trim();
          if (s.multiSelect) {
            const parca = (s.options || []).map((o) => o.label).filter((l) => secili.has(l));
            if (serbestDeger) parca.push(serbestDeger);
            return parca.join(', ');
          }
          if (serbestDeger) return serbestDeger;
          for (const o of s.options || []) if (secili.has(o.label)) return o.label;
          return '';
        },
      });
    });

    form.append(gonderBtn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const cevaplar = {};
      for (const g of girdiler) {
        const v = g.degerAl();
        if (!v) return;
        cevaplar[g.question] = v;
      }
      islemBaslat({ islem: 'soru', is: isId, onay: kart.id, cevaplar }, false);
    });
    kutu.append(form);
    return kutu;
  }

  function kartlariYamala(is) {
    const kap = $('is-kartlar');
    const liste = Array.isArray(is?.bekleyen) ? is.bekleyen : [];
    const yeniIds = new Set(liste.map((k) => k.id));

    for (const c of Array.from(kap.children)) {
      if (!yeniIds.has(c.dataset.kartId)) c.remove();
    }
    const mevcut = new Map();
    for (const c of Array.from(kap.children)) mevcut.set(c.dataset.kartId, c);

    for (const kart of liste) {
      if (mevcut.has(kart.id)) {
        kaydirKontrolTetikle(mevcut.get(kart.id));
        continue;
      }
      let el = null;
      if (kart.tur === 'izin') el = izinKartiKur(is.id, kart);
      else if (kart.tur === 'plan') el = planKartiKur(is.id, kart);
      else if (kart.tur === 'soru') el = soruKartiKur(is.id, kart);
      if (el) {
        kap.append(el);
        kaydirKontrolTetikle(el);
      }
    }
  }

  function akisiYamala(olaylar) {
    const govde = $('is-govde');
    const kap = $('is-akis');
    const bos = $('akis-bos');
    const sondaMi = govde.scrollHeight - govde.scrollTop - govde.clientHeight < 48;

    const liste = Array.isArray(olaylar) ? olaylar : [];
    bos.hidden = liste.length > 0;

    const mevcut = new Map();
    for (const c of Array.from(kap.children)) mevcut.set(c.dataset.olayId, c);

    let degisti = false;
    const yeniIds = new Set();
    for (let i = 0; i < liste.length; i++) {
      const o = liste[i];
      const oid = String(o.id || (o.t + '-' + i));
      yeniIds.add(oid);
      const metin = o.metin == null ? '' : String(o.metin);
      const satir = mevcut.get(oid);
      if (satir) {
        if (satir.textContent !== metin) {
          satir.textContent = metin;
          degisti = true;
        }
        if (satir.dataset.tur !== o.tur) satir.dataset.tur = o.tur || 'metin';
      } else {
        const yeni = dugum('div', 'olay', metin);
        yeni.dataset.olayId = oid;
        yeni.dataset.tur = o.tur || 'metin';
        yeni.setAttribute('data-cevirme', '');
        kap.append(yeni);
        degisti = true;
      }
    }
    for (const c of Array.from(kap.children)) {
      if (!yeniIds.has(c.dataset.olayId)) { c.remove(); degisti = true; }
    }
    if (degisti && sondaMi) {
      govde.scrollTop = govde.scrollHeight;
    }
  }

  function isDetayGuncelle(is) {
    if (!is) return;
    const baslik = $('is-baslik');
    if (baslik.textContent !== (is.baslik || '')) baslik.textContent = is.baslik || '';
    const proje = $('is-proje');
    if (proje.textContent !== (is.proje || '')) proje.textContent = is.proje || '';
    const ajan = $('is-ajan');
    const ajanAd = AJAN_AD[is.ajan] || is.ajan || '';
    if (ajan.textContent !== ajanAd) ajan.textContent = ajanAd;
    const durumEl = $('is-durum');
    const durumAd = DURUM_AD[is.durum] || is.durum || '';
    if (durumEl.textContent !== durumAd) durumEl.textContent = durumAd;

    $('is-durdur').hidden = !(is.durum === 'starting' || is.durum === 'running');

    const engel = $('mesaj-engel');
    const form = $('mesaj-form');
    if (is.mesajEngeli) {
      if (engel.textContent !== is.mesajEngeli) engel.textContent = is.mesajEngeli;
      engel.hidden = false;
      form.hidden = true;
    } else {
      engel.hidden = true;
      form.hidden = false;
    }

    kartlariYamala(is);
  }

  function islerListesiGuncelle(d) {
    const pcEl = $('pc-ad');
    if (pcEl.textContent !== (d.pc || 'PC')) pcEl.textContent = d.pc || 'PC';

    const listeEl = $('is-listesi');
    const isler = Array.isArray(d.isler) ? d.isler.slice() : [];
    $('is-bos').hidden = isler.length > 0;

    const guncellemeAni = (v) => (typeof v === 'number' ? v : Date.parse(v || '')) || 0;
    isler.sort((a, b) => {
      const ab = a.bekleyen?.length ? 1 : 0;
      const bb = b.bekleyen?.length ? 1 : 0;
      if (ab !== bb) return bb - ab;
      return guncellemeAni(b.guncellendi) - guncellemeAni(a.guncellendi);
    });

    const mevcut = new Map();
    for (const li of Array.from(listeEl.children)) mevcut.set(li.dataset.isId, li);

    const yeniIds = new Set(isler.map((i) => i.id));
    for (const li of Array.from(listeEl.children)) {
      if (!yeniIds.has(li.dataset.isId)) li.remove();
    }

    isler.forEach((is, index) => {
      let li = mevcut.get(is.id);
      if (!li) {
        li = dugum('li');
        li.dataset.isId = is.id;
        const btn = dugum('button', 'is-satir');
        btn.type = 'button';
        const ust = dugum('span', 'is-satir-ust');
        const baslik = dugum('span', 'is-satir-baslik');
        baslik.setAttribute('data-cevirme', '');
        const zaman = dugum('time', 'soluk');
        zaman.setAttribute('data-cevirme', '');
        ust.append(baslik, zaman);
        const alt = dugum('span', 'is-satir-alt');
        const proje = dugum('span');
        proje.setAttribute('data-cevirme', '');
        const durum = dugum('span');
        const onay = dugum('span', 'onay-etiket');
        onay.hidden = true;
        alt.append(proje, durum, onay);
        btn.append(ust, alt);
        btn.addEventListener('click', () => isAc(is.id));
        li._parca = { btn, baslik, zaman, proje, durum, onay };
        li.append(btn);
      }
      const p = li._parca;
      const bekAdet = is.bekleyen?.length || 0;
      p.btn.dataset.bekleyen = bekAdet > 0 ? '1' : '0';
      if (p.baslik.textContent !== (is.baslik || '')) p.baslik.textContent = is.baslik || '';
      const z = zamanBicim(is.guncellendi);
      if (p.zaman.textContent !== z) p.zaman.textContent = z;
      if (p.proje.textContent !== (is.proje || '')) p.proje.textContent = is.proje || '';
      const da = DURUM_AD[is.durum] || is.durum || '';
      if (p.durum.textContent !== da) p.durum.textContent = da;
      if (bekAdet > 0) {
        const onayYazi = bekAdet === 1 ? 'Onay bekliyor' : bekAdet + ' onay bekliyor';
        if (p.onay.textContent !== onayYazi) p.onay.textContent = onayYazi;
        p.onay.hidden = false;
      } else {
        p.onay.hidden = true;
      }
      const hedef = listeEl.children[index];
      if (hedef !== li) listeEl.insertBefore(li, hedef || null);
    });
  }

  function projeleriGuncelle(projeler) {
    const sel = $('yeni-proje');
    const liste = Array.isArray(projeler) ? projeler : [];
    $('proje-yok').hidden = liste.length > 0;
    const imza = liste.map((p) => p.id + ':' + p.ad).join('\\n');
    if (sel.dataset.imza === imza) return;
    const eskiDeger = sel.value;
    sel.dataset.imza = imza;
    sel.replaceChildren();
    for (const p of liste) {
      const opt = dugum('option', '', p.ad);
      opt.value = p.id;
      opt.setAttribute('data-cevirme', '');
      sel.append(opt);
    }
    if (eskiDeger && liste.some((p) => p.id === eskiDeger)) sel.value = eskiDeger;
  }

  async function isAc(isId) {
    if (acikIsId !== isId) {
      acikIsSec(isId);
      $('is-akis').replaceChildren();
      $('is-kartlar').replaceChildren();
      $('akis-bos').hidden = true;
    }
    ekranGoster('is');
    const is = sonDurum?.isler?.find((x) => x.id === isId);
    if (is) isDetayGuncelle(is);
    try {
      const akis = await api('/is/' + encodeURIComponent(isId) + '/akis');
      if (acikIsId === isId) {
        akisiYamala(akis.olaylar);
        const govde = $('is-govde');
        govde.scrollTop = govde.scrollHeight;
      }
    } catch (err) {
      if (err.status === 401) eslemeyeDon('Eşleştirme geçersiz. Telefonu yeniden eşleştir.');
    }
  }

  async function yokla() {
    if (!tokenAl() || yoklamaSuruyor) return;
    yoklamaSuruyor = true;
    try {
      const d = await api('/durum');
      sonDurum = d;
      baglantiYaz('bagli', 'Bağlı');
      islerListesiGuncelle(d);
      projeleriGuncelle(d.projeler);
      if (ekran === 'esle' && !qrKod) ekranGoster('isler');
      tekrarCubukGuncelle();

      if (ekran === 'is' && acikIsId) {
        const is = (d.isler || []).find((x) => x.id === acikIsId);
        if (is) {
          isDetayGuncelle(is);
          const akis = await api('/is/' + encodeURIComponent(acikIsId) + '/akis');
          if (ekran === 'is' && acikIsId === is.id) akisiYamala(akis.olaylar);
        } else {
          acikIsSec('');
          ekranGoster('isler');
          soyle('İş artık listede yok.');
        }
      }
    } catch (err) {
      if (err.status === 401) {
        eslemeyeDon('Eşleştirme geçersiz. Telefonu yeniden eşleştir.');
      } else {
        baglantiYaz('kopuk', 'Bağlantı koptu');
      }
    } finally {
      yoklamaSuruyor = false;
    }
  }

  function yoklamaBaslat() {
    yoklamaDurdur();
    yoklamaZaman = setInterval(() => {
      if (!document.hidden) yokla();
    }, YOKLAMA_MS);
  }

  function yoklamaDurdur() {
    if (yoklamaZaman !== null) {
      clearInterval(yoklamaZaman);
      yoklamaZaman = null;
    }
  }

  $('esle-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (istekSuruyor) return;
    const ad = $('cihaz-ad').value.trim();
    const kod = (qrKod || $('esle-kod').value).trim().toLowerCase();
    if (!ad || !/^[a-f0-9]{24}$/.test(kod)) {
      soyle('Geçerli cihaz adı ve 24 haneli kod gerekli.');
      return;
    }
    dugmeKilitle(true);
    soyle('Eşleştiriliyor…');
    try {
      const r = await api('/esle', { kod, ad }, false);
      tokenYaz(r.token);
      qrKod = '';
      $('esle-kod').value = '';
      $('kod-alan').hidden = false;
      $('kod-qr-not').hidden = true;
      soyle('');
      ekranGoster('isler');
      await yokla();
      yoklamaBaslat();
    } catch (err) {
      soyle(err.status ? err.message : 'PC’ye ulaşılamıyor.');
    } finally {
      dugmeKilitle(false);
    }
  });

  $('yeni-is-ac').addEventListener('click', () => {
    ekranGoster('yeni');
    $('yeni-metin').focus();
  });

  $('yeni-geri').addEventListener('click', () => {
    ekranGoster('isler');
  });

  $('is-geri').addEventListener('click', () => {
    acikIsSec('');
    ekranGoster('isler');
  });

  $('is-durdur').addEventListener('click', () => {
    if (!acikIsId) return;
    islemBaslat({ islem: 'durdur', is: acikIsId }, false);
  });

  $('mesaj-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const girdi = $('mesaj-girdi');
    const metin = girdi.value.trim();
    if (!metin || !acikIsId) return;
    const is = sonDurum?.isler?.find((x) => x.id === acikIsId);
    const pinli = Boolean(is?.pinliMesaj);
    const hedef = acikIsId;
    islemBaslat({ islem: 'mesaj', is: hedef, metin }, pinli, () => {
      if (acikIsId !== hedef) taslaklar.delete(hedef);
      else if (girdi.value.trim() === metin) girdi.value = '';
    });
  });

  $('yeni-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const proje = $('yeni-proje').value;
    const metin = $('yeni-metin').value.trim();
    const modEl = $('yeni-form').querySelector('input[name="mod"]:checked');
    const mod = modEl ? modEl.value : 'plan';
    if (!proje || !metin) return;
    islemBaslat({ islem: 'baslat', proje, metin, mod }, true, (res) => {
      $('yeni-metin').value = '';
      const yeniId = typeof res?.is === 'string' ? res.is : res?.is?.id;
      if (yeniId) isAc(yeniId);
      else ekranGoster('isler');
    });
  });

  pinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const pin = pinGirdi.value.trim();
    pinGirdi.value = '';
    if (!/^[0-9]{6,12}$/.test(pin)) {
      pinHata.textContent = 'PIN 6–12 rakam olmalı.';
      pinHata.hidden = false;
      pinGirdi.focus();
      return;
    }
    const kayit = pinBekleyen;
    if (!kayit) { pinKapat(); return; }
    islemGonder(kayit, pin);
  });

  pinVazgec.addEventListener('click', () => {
    const kayit = pinBekleyen;
    pinKapat();
    if (kayit && !kayit.denendi) {
      bekleyenYaz(null);
      aktifBasariCb = null;
    }
    tekrarCubukGuncelle();
  });

  pinPencere.addEventListener('cancel', (e) => {
    e.preventDefault();
    pinVazgec.click();
  });

  tekrarDeneBtn.addEventListener('click', () => {
    if (istekSuruyor) return;
    const kayit = bekleyenOku();
    if (!kayit) { tekrarCubuk.hidden = true; return; }
    if (kayit.pinGerekli) pinAc(kayit, '');
    else islemGonder(kayit, '');
  });

  tekrarVazgecBtn.addEventListener('click', () => {
    bekleyenYaz(null);
    aktifBasariCb = null;
    tekrarCubuk.hidden = true;
    soyle('');
  });

  window.addEventListener('resize', () => {
    for (const c of Array.from($('is-kartlar').children)) {
      if (typeof c._kaydirKontrol === 'function') c._kaydirKontrol();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      yoklamaDurdur();
    } else if (tokenAl() && ekran !== 'esle') {
      if (ekran === 'is') {
        for (const c of Array.from($('is-kartlar').children)) kaydirKontrolTetikle(c);
      }
      yokla();
      yoklamaBaslat();
    }
  });

  function hashKontrol() {
    const k = hashKodAl();
    if (!k) return false;
    qrKod = k;
    $('kod-alan').hidden = true;
    $('esle-kod').required = false;
    $('kod-qr-not').hidden = false;
    yoklamaDurdur();
    ekranGoster('esle');
    return true;
  }

  window.addEventListener('hashchange', hashKontrol);

  $('cihaz-ad').value = cihazAdiTahmin();
  if (!hashKontrol()) {
    if (tokenAl()) {
      ekranGoster('isler');
      const onceki = bekleyenOku();
      if (onceki && onceki.denendi) {
        soyle('Bağlantı koptu. İstek PC’ye ulaşmış olabilir.');
        tekrarCubukGuncelle();
      }
      yokla();
      yoklamaBaslat();
    } else {
      $('esle-kod').required = true;
      ekranGoster('esle');
    }
  }
})();
`;
