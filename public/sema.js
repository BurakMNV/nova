import { DURUM_ADLARI } from './is-durumu.js';

const DAKIKA = 60_000;
const PENCERE = 15 * DAKIKA;
const AJAN = { claude: 'Claude', neon: 'Gemini', gemini: 'Gemini', gpt: 'GPT' };
const ROL = { yonetim: 'Yönetim', kod: 'Kod', arastirma: 'Araştırma', inceleme: 'İnceleme', resim: 'Görsel', video: 'Video' };
const saat = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function sure(is, simdi) {
  const fark = (is.bitti ? Date.parse(is.bitti) : simdi) - Date.parse(is.basladi);
  if (!(fark >= 0)) return '';
  const dk = Math.floor(fark / DAKIKA);
  return dk >= 60 ? Math.floor(dk / 60) + ' sa ' + (dk % 60) + ' dk' : dk ? dk + ' dk' : '1 dk altı';
}

// Başlangıç/son hareket iki gözlem arasındaki çalışma süresini kanıtlamaz.
export function araliklar(is, simdi) {
  const iz = is.gecisler ?? [];
  const baslangic = Date.parse(is.basladi);
  const sol = Math.max(simdi - PENCERE, Number.isFinite(baslangic) ? baslangic : -Infinity);
  const sag = is.bitti ? Math.min(simdi, Date.parse(is.bitti)) : simdi;
  const sonuc = [];
  for (let i = 0; i < iz.length; i++) {
    const [an, kod] = iz[i];
    const bas = Math.max(sol, an);
    const son = Math.min(sag, iz[i + 1]?.[0] ?? sag);
    if (son > bas && (kod === 1 || kod === 2)) sonuc.push({ bas, son, kod });
  }
  return sonuc;
}

// Sıra ilk görüldüğü anda sabitlenir. Yalnız karar önceliği değiştirir.
export function grupla(isler, kararlar, sira) {
  const ana = new Map();
  const ait = new Map();
  const bagimsiz = [];
  const diger = [];
  for (const is of isler) {
    if (!sira.has(is.id)) sira.set(is.id, sira.size);
    if (is.tur === 'serit') continue;
    const grup = { is, alt: [], kararlar: [] };
    ana.set(is.id, grup);
    ait.set(is.id, grup);
  }
  for (const is of isler) {
    if (is.tur !== 'serit') continue;
    const grup = ['kayit', 'tahmin'].includes(is.anaKaynak) && ana.get(is.ana);
    if (!grup) bagimsiz.push(is);
    else {
      grup.alt.push(is);
      ait.set(is.id, grup);
    }
  }
  for (const b of kararlar) (ait.get(b.isId)?.kararlar ?? diger).push(b);
  const oncelik = new Set(kararlar.map((b) => b.isId));
  const sirala = (a, b) => Number(oncelik.has(b.id)) - Number(oncelik.has(a.id)) || sira.get(a.id) - sira.get(b.id);
  const gruplar = [...ana.values()].sort((a, b) =>
    Number(!!b.kararlar.length) - Number(!!a.kararlar.length) || sira.get(a.is.id) - sira.get(b.is.id));
  for (const g of gruplar) g.alt.sort(sirala);
  return { gruplar, bagimsiz: bagimsiz.sort(sirala), diger };
}

export function semaKur({
  oku, yaz, dugum, metin, svg, panoUst, panoNokta, panoDugme, listeyiYamala,
  yenile, ac, rapor, temizle, sadeBaslik, klasor, gorunum, bugunBiten, karar,
}) {
  let sema = oku('ajan-gorunum') !== 'liste';
  let secili;
  let sonHedef;
  let sira = new Map();
  let simdi;
  let projeler;
  const ad = (is) => sadeBaslik(temizle(is.gorev || '')) || 'Adsız iş';
  const yazi = (sinif, deger) => dugum('span', 'sema-' + sinif, deger);
  const satir = (sinif, id, tikla) => panoDugme('', 'pano-satir sakin sema-' + sinif, 'sema:' + id, tikla);
  function secim(ek, semaSecili = false) {
    const alan = dugum('div', 'sema-secim');
    if (ek) alan.append(ek);
    const grup = dugum('div', 'sema-secim');
    grup.setAttribute('role', 'group');
    grup.setAttribute('aria-label', 'Ajan görünümü');
    for (const [id, etiket] of [['liste', 'Liste'], ['sema', 'Şema']]) {
      const dugme = panoDugme(etiket, 'pano-filtre', id, () => {
        if (sema === (id === 'sema')) return;
        sema = id === 'sema';
        yaz('ajan-gorunum', id);
        yenile();
        const pano = document.getElementById('orkestra-pano-ajanlar');
        pano.parentElement.scrollTop = 0;
        pano.querySelector('.sema-secim [aria-pressed=true]')?.focus({ preventScroll: true });
      });
      dugme.setAttribute('aria-pressed', String(semaSecili === (id === 'sema')));
      grup.append(dugme);
    }
    alan.append(grup);
    return alan;
  }

  const ray = dugum('div', 'pano-ray sema');
  const ust = panoUst('Ajanlar', '', secim(null, true));
  const ozet = ust.querySelector('p');
  const yoklukSlot = dugum('div', 'sema-yokluk');
  yoklukSlot.hidden = true;
  const uyari = dugum('div', 'sema-uyari');
  uyari.setAttribute('role', 'status');
  const kilavuz = dugum('div', 'sema-kilavuz');
  kilavuz.append(yazi('kalin', 'Son 15 dakika'), yazi('dolu', 'Çalıştı'), yazi('kesik', 'Bekledi'),
    yazi('bos', 'Bilinmiyor'), yazi('kayit', 'Kayıtlı bağ'), yazi('tahmin', 'Tahmini bağ'));
  const diger = dugum('div', 'sema-kararlar');
  const agaclar = dugum('div', 'sema-agaclar');
  const bagimsiz = dugum('section', 'sema-ayri');
  const satirlar = dugum('div', 'sema-satirlar');
  let ayriAcik;
  const ayriBas = satir('bas', 'ayri', () => {
    ayriAcik = satirlar.hidden;
    yenile();
    // İlk satır zaten görünüyorsa operatörün okuduğu ağacı yerinden oynatma.
    const panel = ray.closest('#orkestra-sekme-panel');
    if (ayriAcik && satirlar.firstElementChild?.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom) {
      bagimsiz.scrollIntoView({ block: 'nearest' });
    }
  });
  const ayriSayi = yazi('sayilar');
  function okYap() {
    const ok = svg('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true' });
    ok.append(svg('path', { d: 'M5 3l5 5-5 5', stroke: 'currentColor', fill: 'none', 'stroke-width': 1.6 }));
    return ok;
  }
  ayriBas.append(okYap(), yazi('proje', 'Bağı bilinmeyen işler'), ayriSayi);
  const ayriNeden = dugum('details', 'sema-neden');
  ayriNeden.append(
    dugum('summary', '', 'Neden bilinmiyor?'),
    dugum('p', '', 'Üst iş bağlantısı kaydedilmeden başlatılan veya eski kayıtlardan kalan işler burada toplanır.'),
  );
  bagimsiz.append(ayriBas, ayriNeden, satirlar);
  ray.append(ust, yoklukSlot, uyari, kilavuz, diger, agaclar, bagimsiz);

  function yamala(kutu, veriler, olustur) {
    listeyiYamala(kutu, veriler, (v) => v.is?.id ?? v.id, olustur);
    veriler.forEach((v, i) => kutu.children[i].guncelle(v, i));
  }

  function kararSatiri(b) {
    const el = satir('karar', 'karar:' + b.id, () => karar(el.veri));
    const soru = yazi('ad');
    const git = yazi('git');
    el.append(yazi('isaret'), soru, git);
    el.guncelle = (veri) => {
      el.veri = veri;
      const konu = veri.tur === 'plan' ? 'Plan onayı' : veri.tur === 'izin' ? 'İzin' : '';
      const baslik = veri.baslik === konu ? veri.ozet : veri.baslik || veri.ozet;
      metin(soru, temizle([konu, baslik].filter(Boolean).join(' · ') || 'Karar bekliyor'), true);
      metin(git, veri.tur === 'harici' ? 'Claude’da →' : veri.tur === 'soru' ? 'Yanıtla →' : 'İncele →');
    };
    return el;
  }

  function zamanSeridi() {
    const el = yazi('zaman');
    const cubuk = yazi('cubuk');
    const son = yazi('son');
    el.append(cubuk, son);
    el.guncelle = (is) => {
      const t = Math.max(...[is.bitti, is.sonHareket, is.etkinlik?.at(-1)?.t].map(Date.parse).filter(Number.isFinite));
      const saatYazi = Number.isFinite(t) ? saat.format(t) : '—';
      metin(son, saatYazi);
      son.title = Number.isFinite(t) ? 'Son hareket · ' + new Date(t).toLocaleString('tr-TR') : 'Son hareket bilinmiyor';
      const bolumler = araliklar(is, simdi);
      const notlar = [];
      for (const [i, { bas, son, kod }] of bolumler.entries()) {
        const parca = cubuk.children[i] || yazi('parca');
        parca.dataset.kod = kod;
        parca.style.left = (100 * (bas - simdi + PENCERE) / PENCERE) + '%';
        parca.style.width = (100 * (son - bas) / PENCERE) + '%';
        const olaylar = (is.etkinlik ?? []).filter((e) => Date.parse(e.t) >= bas && Date.parse(e.t) < son).slice(-3);
        const aciklama = saat.format(bas) + ' – ' + saat.format(son) + (kod === 1 ? ' · Çalıştı' : ' · Bekledi');
        parca.title = [aciklama, ...olaylar.map((e) => saat.format(Date.parse(e.t)) + ' · ' +
          temizle(e.arac?.ozet || e.metin || '').slice(0, 120))].join('\n');
        notlar.push(parca.title);
        if (!parca.parentNode) cubuk.append(parca);
      }
      while (cubuk.childElementCount > bolumler.length) cubuk.lastChild.remove();
      cubuk.title = 'Bu aralıkta kayıt yok';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', [son.title, ...notlar].join('. '));
    };
    return el;
  }
  function isSatiri(is, baskan = false) {
    const el = dugum('div', baskan ? 'sema-baskan' : 'sema-dal');
    const acici = satir('is', is.id, () => ac(is.id));
    const kim = yazi('kim');
    const nokta = panoNokta(is.ajan);
    const saglayici = yazi('ajan');
    const gorev = yazi('ad');
    const olay = yazi('olay');
    const iz = zamanSeridi();
    const hal = yazi('hal');
    const teslim = panoDugme('Rapor', 'pano-dugme', 'rapor:' + is.id, () => rapor(el.veri, teslim, hata));
    const hata = dugum('div', 'sema-hata');
    hata.hidden = true;
    hata.setAttribute('role', 'alert');
    kim.append(nokta, saglayici, gorev);
    acici.append(kim, hal, iz, olay);
    el.append(acici, teslim, hata);
    let imza;
    let onceki;
    el.guncelle = (veri, i) => {
      el.veri = veri;
      const d = gorunum(veri);
      const son = veri.etkinlik?.at(-1);
      const bilgi = veri.hata || veri.ozet || veri.sonSatirlar?.at(-1) || son?.arac?.ozet || son?.metin;
      const yeni = [d, veri.sonHareket, son?.id, son?.arac?.durum, bilgi?.slice(-120)].join('|');
      if (!imza) el.style.setProperty('--sira', Math.min(i + (baskan ? 1 : 2), 7));
      else if (imza !== yeni && d === 'calisiyor' && !document.documentElement.matches('[data-hareket=az]')) {
        acici.animate([{ opacity: .68 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }
      imza = yeni;
      acici.classList.toggle('sakin', d !== 'calisiyor');
      el.dataset.durum = d;
      el.dataset.bag = veri.anaKaynak || '';
      const ajan = AJAN[veri.ajan] || 'Ajan';
      if (onceki && onceki !== ajan) el.devir = onceki;
      onceki = ajan;
      nokta.dataset.ajan = veri.ajan === 'gemini' ? 'neon' : veri.ajan;
      metin(saglayici, el.devir ? el.devir + ' → ' + ajan : ajan, true);
      metin(gorev, baskan ? ROL[veri.rol] || 'Başkan' : ad(veri), true);
      metin(hal, DURUM_ADLARI[d] || 'Bilinmiyor');
      const detay = bilgi && temizle(bilgi).split('\n')[0].trim();
      metin(olay, detay || ROL[veri.rol] || '', true);
      olay.hidden = baskan && !el.closest('.sema-tek');
      iz.guncelle(veri);
      teslim.hidden = !veri.raporVar;
      acici.title = [ad(veri), veri.anaKaynak === 'tahmin' ? 'Tahmini bağ' : '', 'İşlemleri aç'].filter(Boolean).join(' · ');
      acici.setAttribute('aria-label', [acici.title, saglayici.textContent, hal.textContent, detay?.slice(0, 100),
        iz.getAttribute('aria-label')].filter(Boolean).join('. '));
    };
    return el;
  }

  // Boyut değiştiğinde ölç. Her WS olayında yerleşimi yeniden hesaplatma.
  function baglariCiz(agac) {
    if (!agac.offsetWidth) return;
    const [cizim, ana, baskan, dallar] = agac.children;
    const dikey = baskan.offsetTop >= ana.offsetTop + ana.offsetHeight;
    const orta = (el) => el.offsetTop + Math.round(el.offsetHeight / 2) + .5;
    const yollar = [];
    function bag(d, tahmin = false) {
      yollar.push(svg('path', { d, ...(tahmin ? { 'stroke-dasharray': '4 4' } : {}) }));
    }
    if (dikey) {
      bag('M10.5 ' + ana.offsetHeight + ' V' + orta(baskan) + ' H' + baskan.offsetLeft);
    } else {
      bag('M' + ana.offsetWidth + ' ' + orta(ana) + ' H' + baskan.offsetLeft);
    }
    const x = dikey ? baskan.offsetLeft + 10.5 : baskan.offsetLeft + baskan.offsetWidth;
    const y = dikey ? baskan.offsetTop + baskan.offsetHeight : orta(baskan);
    let oncekiY = y;
    for (const el of dallar.children) {
      const tx = dallar.offsetLeft;
      const ty = dallar.offsetTop + orta(el);
      const a = dikey ? x : (x + tx) / 2;
      const yol = dikey ? 'M' + x + ' ' + oncekiY + ' V' + (ty - 8) + ' q0 8 8 8 H' + tx
        : 'M' + x + ' ' + y + ' C' + a + ' ' + y + ' ' + a + ' ' + ty + ' ' + tx + ' ' + ty;
      bag(yol, el.dataset.bag === 'tahmin');
      oncekiY = ty - 8;
    }
    cizim.replaceChildren(...yollar);
  }
  const boyut = new ResizeObserver((kayitlar) => {
    for (const k of kayitlar) baglariCiz(k.target);
  });

  function anaGrup({ is }) {
    const el = dugum('section', 'sema-grup');
    el.isId = is.id;
    const bas = satir('bas', 'ac:' + is.id, () => {
      secili = el.acik ? null : is.id;
      yenile();
      if (el.acik) el.scrollIntoView({ block: 'nearest' });
    });
    const proje = yazi('proje');
    const sayi = yazi('sayilar');
    bas.append(okYap(), proje, sayi);
    const kararlar = dugum('div', 'sema-kararlar');
    const agac = dugum('div', 'sema-agac');
    const ana = satir('ana', 'ana:' + is.id, () => ac(is.id));
    const baslik = yazi('ad');
    const zaman = yazi('sure');
    ana.append(baslik, zaman);
    const baskan = isSatiri(is, true);
    const dallar = dugum('div', 'sema-dallar');
    agac.append(svg('svg', { class: 'sema-bag', 'aria-hidden': 'true' }), ana, baskan, dallar);
    el.append(bas, kararlar, agac);
    el.guncelle = (g) => {
      const acik = secili === g.is.id;
      const adet = [g.is, ...g.alt].filter((v) => gorunum(v) === 'calisiyor').length;
      const isim = temizle(projeler.get(g.is.proje) || klasor(g.is.proje || '')) || 'Ana iş';
      metin(proje, acik ? isim : ad(g.is), true);
      metin(sayi, [adet + ' çalışan', g.kararlar.length ? g.kararlar.length + ' karar' :
        adet ? '' : DURUM_ADLARI[gorunum(g.is)]].filter(Boolean).join(' · '));
      sayi.dataset.karar = String(!!g.kararlar.length);
      bas.setAttribute('aria-expanded', String(acik));
      bas.setAttribute('aria-label', ad(g.is) + ' · ' + sayi.textContent);
      yamala(kararlar, acik ? g.kararlar : [], kararSatiri);
      agac.hidden = !acik;
      el.acik = acik;
      if (!acik) return;
      agac.classList.toggle('sema-tek', !g.alt.length);
      metin(baslik, ad(g.is), true);
      metin(zaman, sure(g.is, simdi));
      baskan.guncelle(g.is, 0);
      yamala(dallar, g.alt, (v) => isSatiri(v));
      const baglar = g.alt.map((v) => v.anaKaynak).join();
      if (el.baglar !== baglar) {
        el.baglar = baglar;
        boyut.unobserve(agac);
      }
      boyut.observe(agac);
    };
    return el;
  }

  function goster(pano, veri, kararlar, bagli, hedef, yokluk) {
    if (!sema) {
      boyut.disconnect();
      return false;
    }
    if (ray.parentNode !== pano) pano.replaceChildren(ray);
    yoklukSlot.hidden = !yokluk;
    if (yokluk) {
      const odak = yoklukSlot.contains(document.activeElement) ? document.activeElement : null;
      const anahtar = odak?.dataset?.odak;
      const kodOdak = odak?.dataset?.kodOdak;
      yoklukSlot.replaceChildren(yokluk);
      if (anahtar) {
        const yeni = yoklukSlot.querySelector(`[data-odak="${CSS.escape(anahtar)}"]`);
        if (yeni) {
          if (kodOdak) yeni.dataset.kodOdak = kodOdak;
          yeni.focus({ preventScroll: true });
        }
      }
    } else if (yoklukSlot.childElementCount) {
      yoklukSlot.replaceChildren();
    }
    const hazir = Array.isArray(veri?.isler);
    const isler = hazir ? veri.isler : [];
    simdi = bagli ? Date.now() : Date.parse(veri?.t) || Date.now();
    projeler = new Map(veri?.projeKartlari?.map((p) => [p.yol, p.ad]));
    const onaylar = new Map(veri?.aliceOnaylari?.map((b) => [b.onayId, b.hedef?.isId]));
    const tum = kararlar.map((b) => b.tur === 'alice' ? { ...b, isId: onaylar.get(b.onayId) } : b);
    const data = grupla(isler, tum, sira);
    const mevcut = new Set(isler.map((v) => v.id));
    if (sira.size > mevcut.size) sira = new Map([...sira.keys()].filter((id) => mevcut.has(id)).map((id, i) => [id, i]));
    const { gruplar } = data;
    // Sohbetten başka işe dönüldüğünde onu aç. Aynı hedefle gelen WS güncellemeleri elle seçimi bozmasın.
    const secimKayip = secili !== null && !gruplar.some((g) => g.is.id === secili);
    if (secimKayip || (hedef && hedef !== sonHedef)) {
      const grup = gruplar.find((g) => g.is.id === hedef || g.alt.some((v) => v.id === hedef));
      secili = grup?.is.id ?? (secimKayip ? gruplar[0]?.is.id : secili);
    }
    sonHedef = hedef;
    const calisan = isler.filter((v) => gorunum(v) === 'calisiyor').length;
    metin(ozet, hazir ? [calisan + ' çalışıyor', tum.length + ' karar bekliyor', bugunBiten().length + ' bugün biten'].join(' · ') : '');
    const mesaj = !veri ? 'İşler yükleniyor…' : !hazir ? 'İşler okunamadı.' :
      !bagli ? 'Bağlantı kesildi. Son kayıt gösteriliyor.' : !isler.length ? 'Şu anda çalışan iş yok.' : '';
    metin(uyari, mesaj);
    uyari.hidden = !mesaj;
    kilavuz.hidden = !isler.length;
    bagimsiz.hidden = !data.bagimsiz.length;
    for (const agac of agaclar.querySelectorAll('.sema-agac:not([hidden])')) {
      if (agac.parentElement.isId !== secili) boyut.unobserve(agac);
    }
    yamala(diger, data.diger, kararSatiri);
    yamala(agaclar, gruplar, anaGrup);
    const ayriCalisan = data.bagimsiz.filter((is) => ['calisiyor', 'bekliyor'].includes(gorunum(is))).length;
    const kalabalik = data.bagimsiz.length >= 5;
    const acik = ayriAcik ?? (!kalabalik && (!gruplar.length || !!ayriCalisan || data.bagimsiz.length < 4));
    satirlar.hidden = !acik;
    ayriBas.setAttribute('aria-expanded', String(acik));
    metin(ayriSayi, ayriCalisan ? `${ayriCalisan} aktif · ${data.bagimsiz.length} iş` : data.bagimsiz.length + ' iş');
    yamala(satirlar, acik ? data.bagimsiz : [], (v) => isSatiri(v));
    return true;
  }
  return { secim, goster };
}
