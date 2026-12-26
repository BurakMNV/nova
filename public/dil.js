// Arayüz dili (tr/en). Kaynak metinler Türkçe kalır; İngilizcede dil-en.js sözlüğü ekrana gelen metni,
// nitelikleri (title, aria-label, placeholder…) ve alert/confirm/prompt metnini çevirir.
(() => {
  const kayitli = (() => { try { return localStorage.getItem('nova-dil'); } catch { return null; } })();
  const kod = kayitli === 'tr' || kayitli === 'en' ? kayitli : (/^tr\b/i.test(navigator.language || '') ? 'tr' : 'en');
  const yerel = kod === 'en' ? 'en-US' : 'tr-TR';
  const tam = new Map();
  const kaliplar = [];
  for (const [tr, en] of Object.entries(kod === 'en' ? window.NOVA_EN || {} : {})) {
    if (!/\{\d+\}/.test(tr)) { tam.set(tr, en); continue; }
    const sira = [];
    const kaynak = tr.split(/(\{\d+\})/).map((p) => {
      const m = /^\{(\d+)\}$/.exec(p);
      if (m) { sira.push(Number(m[1])); return '((?:(?! · ).)+?)'; } // değer " · " ayracını aşmaz
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    kaliplar.push({ re: new RegExp('^' + kaynak + '$', 's'), sira, en, uzunluk: tr.length });
  }
  kaliplar.sort((a, b) => b.uzunluk - a.uzunluk);

  // Çeviri sonuçları (bulunamayanlar dahil) bellekte; arayüz aynı metni sık yeniden yazar.
  const onbellek = new Map();
  function cekirdek(s, nitelik = false) {
    const anahtar = (nitelik ? '@' : '') + s;
    if (onbellek.has(anahtar)) return onbellek.get(anahtar);
    if (onbellek.size > 5000) onbellek.clear();
    const c = bul(s, nitelik);
    onbellek.set(anahtar, c);
    return c;
  }

  function bul(s, nitelik) {
    const t = tam.get(s);
    if (t !== undefined) return t;
    // "3. Başlık" gibi numaralı satır; kalıplardan önce, yoksa "{0} karar" gibi kalıp başlığı yutar.
    let m = /^(\d+\.\s+)(.+)$/s.exec(s);
    if (m) { const c = cekirdek(m[2], nitelik); if (c !== undefined) return m[1] + c; }
    // "4 aktif" gibi sayaç: sözlükte "# aktif". Serbest cümleyi yutmasın diye yalnız rakamla başlar.
    m = /^(\d+) (.+)$/s.exec(s);
    if (m && tam.has('# ' + m[2])) return m[1] + ' ' + tam.get('# ' + m[2]);
    // Nitelikteki "Claude, Başlık, Durum" listesi: kalıp baştaki {0} ile listeyi yutmadan önce parçala.
    if (nitelik && s.includes(', ')) {
      const parca = s.split(', ');
      const ceviri = parca.map((p) => cekirdek(p, true));
      if (ceviri.some((c) => c !== undefined)) return parca.map((p, i) => ceviri[i] ?? p).join(', ');
    }
    for (const k of kaliplar) {
      const e = k.re.exec(s);
      if (!e) continue;
      const deger = [];
      k.sira.forEach((n, i) => { deger[n] = e[i + 1]; });
      return k.en.replace(/\{(\d+)\}/g, (_, n) => { const v = deger[n] ?? ''; return cekirdek(v) ?? v; })
        .replace(/(^|[^\d.,])1 (job|decision|file|card|session|project|record|command|step|message|agent|tool|page|day|month|item|image|source|warning|hour|minute)s\b/g, '$11 $2'); // "1 jobs" → "1 job"
    }
    // "Nova · Uyku" gibi birleşik metinler parça parça.
    {
      const ayrac = ' · ';
      const parca = s.includes(ayrac) ? s.split(ayrac) : [];
      const ceviri = parca.map((p) => cekirdek(p, nitelik) ?? cekirdek('· ' + p)?.replace(/^· /, ''));
      if (parca.length > 1 && ceviri.some((c) => c !== undefined)) return parca.map((p, i) => ceviri[i] ?? p).join(ayrac);
    }
    // "Sıfırlanma: 19 Ara 17:07" gibi etiket ve değer.
    m = /^([^:]{2,40}:)\s(.+)$/s.exec(s);
    if (m) { const bas = cekirdek(m[1]) ?? (cekirdek(m[1].slice(0, -1)) === undefined ? undefined : cekirdek(m[1].slice(0, -1)) + ':'); if (bas !== undefined) return bas + ' ' + (cekirdek(m[2], nitelik) ?? m[2]); }
    return undefined;
  }

  function cevir(metin, nitelik = false) {
    if (kod !== 'en' || typeof metin !== 'string') return metin;
    if (/\n\s*\S/.test(metin.trim())) return metin.split('\n').map((satir) => cevir(satir, nitelik)).join('\n');
    const yalin = metin.trim().replace(/\s+/g, ' ');
    if (/^%\d+$/.test(yalin)) return metin.replace(/%(\d+)/, '$1%');
    if (!yalin || !/\p{L}/u.test(yalin)) return metin;
    const c = cekirdek(yalin, nitelik);
    return c === undefined ? metin : metin.match(/^\s*/)[0] + c + metin.match(/\s*$/)[0];
  }

  function ayarla(yeni) {
    try { localStorage.setItem('nova-dil', yeni === 'tr' ? 'tr' : 'en'); } catch { /* özel pencere */ }
    location.reload();
  }

  window.novaDil = Object.freeze({ kod, yerel, cevir, ayarla });
  document.documentElement.lang = kod;
  const seciciBagla = () => {
    const secim = document.getElementById('dil');
    if (!secim) return;
    secim.value = kod;
    secim.addEventListener('change', () => ayarla(secim.value));
  };
  if (kod !== 'en') { document.addEventListener('DOMContentLoaded', seciciBagla); return; }

  const KORU = 'pre,code,textarea,script,style,[data-cevirme],[contenteditable="true"]';
  const NITELIK = ['title', 'aria-label', 'placeholder', 'alt', 'aria-description'];
  const nitelikCevir = (el, ad) => {
    const v = el.getAttribute(ad);
    if (!v) return;
    const y = cevir(v, true);
    if (y !== v) el.setAttribute(ad, y);
  };
  function dugumCevir(d) {
    if (d.nodeType === Node.TEXT_NODE) {
      if (!d.parentElement || d.parentElement.closest(KORU)) return;
      const y = cevir(d.data);
      if (y !== d.data) d.data = y;
      return;
    }
    if (d.nodeType !== Node.ELEMENT_NODE) return;
    for (const el of [d, ...d.querySelectorAll('*')]) for (const ad of NITELIK) nitelikCevir(el, ad);
    const gez = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    for (let t = gez.nextNode(); t; t = gez.nextNode()) dugumCevir(t);
  }
  new MutationObserver((kayitlar) => {
    for (const k of kayitlar) {
      if (k.type === 'characterData') dugumCevir(k.target);
      else if (k.type === 'attributes') nitelikCevir(k.target, k.attributeName);
      else k.addedNodes.forEach(dugumCevir);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: NITELIK });
  for (const ad of ['alert', 'confirm', 'prompt']) {
    const asil = window[ad].bind(window);
    window[ad] = (mesaj, ...geri) => asil(cevir(String(mesaj ?? '')), ...geri);
  }
  document.addEventListener('DOMContentLoaded', () => { dugumCevir(document.body); seciciBagla(); });
})();
