// Hafıza merkezi: Nova'nın operatör hakkında tuttuğu notlar, hatırlatmalar ve
// kasadaki son iş olayları tek pencerede. Not ekleme ve silme buradan yapılır;
// silme iki adımlıdır (ilk basış "Eminim, sil" olur, 4 sn içinde ikinci basış siler).
const $ = (id) => document.getElementById(id);
const zaman = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const tarihYaz = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? zaman.format(t) : ''; };

export function hafizaKur({ istek, demo }) {
  const dialog = $('hafiza'), mesaj = $('hafiza-mesaj');
  let mesgul = false;

  function bilgi(metin) { mesaj.textContent = metin; }

  function silDugmesi(ad, sil) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Sil';
    btn.setAttribute('aria-label', ad + ' · sil');
    let zamanlayici;
    btn.onclick = async () => {
      if (btn.dataset.emin !== '1') {
        btn.dataset.emin = '1';
        btn.textContent = 'Eminim, sil';
        zamanlayici = setTimeout(() => { delete btn.dataset.emin; btn.textContent = 'Sil'; }, 4000);
        return;
      }
      clearTimeout(zamanlayici);
      btn.disabled = true;
      try { await sil(); await oku(); bilgi('Silindi.'); }
      catch (e) { btn.disabled = false; bilgi(e.message || 'Silinemedi.'); }
    };
    return btn;
  }

  function liste(kutu, ogeler, bos, ciz) {
    kutu.replaceChildren();
    if (!ogeler.length) { const p = document.createElement('p'); p.className = 'soluk'; p.textContent = bos; kutu.append(p); return; }
    for (const oge of ogeler) {
      const li = document.createElement('li');
      ciz(li, oge);
      kutu.append(li);
    }
  }

  function satir(li, metin, alt, dugme) {
    const govde = document.createElement('div');
    const b = document.createElement('span'); b.textContent = metin;
    govde.append(b);
    if (alt) { const k = document.createElement('small'); k.textContent = alt; govde.append(k); }
    li.append(govde);
    if (dugme) li.append(dugme);
  }

  function yaz(v) {
    const uyandirma = 'Hey Nova';
    liste($('hafiza-notlar'), v.notlar ?? [], v.notHata || `Henüz not yok. “${uyandirma}, şunu unutma…” dediğinde burada görünür.`, (li, n) =>
      satir(li, n.not, tarihYaz(n.tarih), silDugmesi('Not: ' + n.not.slice(0, 40), () => istek('/api/alice/hafiza', { islem: 'sil', id: n.id }))));
    const kisayolKutu = $('hafiza-kisayollar');
    if (kisayolKutu) {
      liste(kisayolKutu, v.kisayollar ?? [], v.kisayolHata || 'Henüz sözlü kısayol yok. “Şunu dersem bunu yap” dediğinde burada görünür.', (li, k) =>
        satir(
          li,
          `“${k.soz}” → ${k.is}`,
          k.kalici ? `${k.tur} · kalıcı` : `${k.tur} · geçici${k.bitis ? ` (${tarihYaz(k.bitis)} / kapanınca biter)` : ''}`,
          silDugmesi('Kısayol: ' + k.soz.slice(0, 40), () => istek('/api/alice/kisayol', { islem: 'sil', id: k.id })),
        ));
    }
    liste($('hafiza-hatirlatmalar'), v.hatirlatmalar ?? [], 'Bekleyen hatırlatma yok.', (li, h) =>
      satir(li, h.metin, tarihYaz(h.zaman) + (h.bildirildi ? ' · bildirildi' : ''), silDugmesi('Hatırlatma: ' + h.metin.slice(0, 40), () => istek('/api/alice/hatirlatma', { islem: 'sil', id: h.id }))));
    liste($('hafiza-olaylar'), v.olaylar ?? [], v.kasa === false ? 'Kasa kapalı.' : 'Kasada henüz olay yok.', (li, o) => satir(li, o));
  }

  async function oku() {
    try { yaz(await istek('/api/alice/hafiza', { islem: 'listele' })); }
    catch (e) { bilgi((e.status === 501 ? 'Nova hafızası bu kurulumda kapalı.' : e.message) || 'Hafıza okunamadı.'); }
  }

  $('hafiza-ac').onclick = () => {
    bilgi(demo ? 'Demo · Notlar yalnız bu sekmede tutulur.' : '');
    dialog.showModal();
    globalThis.__novaAcilis?.origin?.(dialog, $('hafiza-ac'));
    globalThis.__novaAcilis?.basamak?.(dialog, '.merkez-ic > section');
    $('hafiza-kapat').focus();
    oku();
  };
  $('hafiza-kapat').onclick = () => dialog.close();

  $('hafiza-not-form').onsubmit = async (e) => {
    e.preventDefault();
    const alan = e.target.elements.not;
    const not = alan.value.trim();
    if (!not || mesgul) return;
    mesgul = true;
    try { await istek('/api/alice/hafiza', { islem: 'ekle', not }); alan.value = ''; bilgi('Not eklendi.'); await oku(); }
    catch (hata) { bilgi(hata.message || 'Not eklenemedi.'); }
    finally { mesgul = false; }
  };

  $('hafiza-ara-form').onsubmit = async (e) => {
    e.preventDefault();
    const sorgu = e.target.elements.sorgu.value.trim();
    const kutu = $('hafiza-ara-sonuc');
    if (sorgu.length < 2) { bilgi('En az iki harf yaz.'); return; }
    try {
      const { sonuclar } = await istek('/api/alice/kasa/ara', { sorgu });
      liste(kutu, sonuclar ?? [], 'Eşleşen kayıt yok.', (li, s) => satir(li, s.parca, s.dosya));
    } catch (hata) {
      liste(kutu, [], hata.status === 501 ? 'Kasa kapalı.' : (hata.message || 'Aranamadı.'), () => {});
    }
  };
}
