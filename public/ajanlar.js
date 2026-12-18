// Ajanlar modülü: Claude / GPT / Gemini kartları (kim çalışıyor, hangi zekâ/efor, iş yükü ağırlığı, şerit tavanı).

const AJAN_TANIMLARI = [
  { ajan: 'claude', ad: 'CLAUDE', rol: 'BAŞKAN', varsayilanModel: 'Opus 5.5', seritVar: false },
  { ajan: 'gpt', ad: 'GPT', rol: 'İŞÇİ', varsayilanModel: 'GPT 6.2 sol', seritVar: true },
  { ajan: 'gemini', ad: 'GEMINI', rol: 'İŞÇİ', varsayilanModel: 'Gemini 4', seritVar: true },
];

export const MODEL_AJANLARI = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };

export function ajanRenkAnahtari(ajan) {
  return ajan;
}

const EFOR_SIRASI = ['low', 'medium', 'high', 'xhigh'];
const kartKumesi = new WeakMap();

export function modelAdi(model) {
  const yazi = String(model ?? '').trim();
  if (!yazi) return '';
  const gpt = yazi.match(/^gpt-([\d.]+)-([\w-]+)$/i);
  if (gpt) return gpt[2] + ' ' + gpt[1];
  const claude = yazi.match(/^claude-(\w+)-(\d+(?:-\d+)*)$/i);
  if (claude) return claude[1][0].toUpperCase() + claude[1].slice(1) + ' ' + claude[2].replaceAll('-', '.');
  if (yazi === 'auto' || /^gemini$/i.test(yazi)) return 'Gemini';
  return yazi.replace(new RegExp('\\b' + 'ne' + 'on' + '\\b', 'gi'), 'Gemini');
}

function varsayilanAktif(is) {
  return is?.durum === 'calisiyor' || is?.durum === 'bekliyor';
}

function soruVar(is) {
  if (is?.durum !== 'bekliyor' || !is.soru) return false;
  return Array.isArray(is.soru.sorular) ? is.soru.sorular.length > 0 : true;
}

function kararBekliyorMu(is, bekleyenIsler) {
  if (!is) return false;
  if (soruVar(is)) return true;
  if (Array.isArray(is.etkinlik) && is.etkinlik.some((o) => o?.plan?.durum === 'bekliyor' || o?.izin?.durum === 'bekliyor')) {
    return true;
  }
  return is.durum === 'bekliyor' && Boolean(bekleyenIsler?.has(is.id));
}

function eforlariSirala(sayim) {
  const bilinen = [];
  for (const efor of EFOR_SIRASI) {
    const adet = sayim.get(efor);
    if (adet) bilinen.push({ efor, adet });
  }
  const diger = [];
  for (const [efor, adet] of sayim) {
    if (!EFOR_SIRASI.includes(efor) && adet) diger.push({ efor, adet });
  }
  return [...bilinen, ...diger];
}

function tavanOku(plan, ajan) {
  if (!plan || typeof plan !== 'object') return null;
  const deger = ajan === 'gpt' ? plan.gptSerit : ajan === 'gemini' ? plan.geminiSerit : undefined;
  return typeof deger === 'number' && Number.isFinite(deger) ? deger : null;
}

/**
 * Durum nesnesinden ajan kartlarının saf özetini çıkarır.
 * @param {import('../src/shared/model.ts').Durum | undefined} durum
 * @param {(is: import('../src/shared/model.ts').Is) => boolean} [aktifFiltre]
 * @param {(model: string, ajan?: string) => string} [modelBicim]
 */
export function ajanOzeti(durum, aktifFiltre = varsayilanAktif, modelBicim = modelAdi) {
  const isler = Array.isArray(durum?.isler) ? durum.isler : [];
  const limitler = durum?.limitler && typeof durum.limitler === 'object' ? durum.limitler : {};
  const plan = durum?.plan && typeof durum.plan === 'object' ? durum.plan : undefined;

  const bekleyenIsler = new Set(Array.isArray(durum?.bekleyenler) ? durum.bekleyenler.map((b) => b?.isId).filter(Boolean) : []);
  const gruplar = new Map(AJAN_TANIMLARI.map(({ ajan }) => [ajan, []]));
  for (const is of isler) {
    const ajan = ajanRenkAnahtari(is?.ajan);
    if (!gruplar.has(ajan)) continue;
    if (!aktifFiltre(is)) continue;
    gruplar.get(ajan).push(is);
  }

  let toplam = 0;
  for (const liste of gruplar.values()) {
    for (const is of liste) if (is.durum === 'calisiyor') toplam++;
  }

  const ajanlar = AJAN_TANIMLARI.map((tanim) => {
    const liste = gruplar.get(tanim.ajan);
    let sayi = 0;
    let soru = 0;
    let seritSayisi = 0;
    const modeller = [];
    const eforSayim = new Map();

    for (const is of liste) {
      const calisiyor = is.durum === 'calisiyor';
      if (calisiyor) sayi++;
      if (kararBekliyorMu(is, bekleyenIsler)) soru++;
      if (calisiyor && is.tur === 'serit') seritSayisi++;
      const okunurModel = modelBicim(is.model || '', is.ajan);
      if (okunurModel && !modeller.includes(okunurModel)) modeller.push(okunurModel);
      if (typeof is.efor === 'string') {
        const temiz = is.efor.trim().toLowerCase();
        if (temiz) eforSayim.set(temiz, (eforSayim.get(temiz) || 0) + 1);
      }
    }

    const bos = sayi === 0 && soru === 0;
    const agirlik = toplam > 0 ? sayi / toplam : 0;
    const yuzde = Math.round(agirlik * 100);
    const mod = limitler[tanim.ajan]?.mod || null;

    return {
      ajan: tanim.ajan,
      ad: tanim.ad,
      rol: tanim.rol,
      mod,
      sayi,
      soru,
      bos,
      model: modeller.length ? modeller.join(' · ') : tanim.varsayilanModel,
      eforlar: eforlariSirala(eforSayim),
      agirlik,
      yuzde,
      serit: tanim.seritVar ? seritSayisi : null,
      tavan: tanim.seritVar ? tavanOku(plan, tanim.ajan) : null,
    };
  });

  const bolusumHam = typeof plan?.bolusum === 'string' ? plan.bolusum.trim() : '';
  return {
    toplam,
    bolusum: bolusumHam || null,
    ajanlar,
  };
}

function dugum(etiket, sinif, yazi) {
  const el = document.createElement(etiket);
  if (sinif) el.className = sinif;
  if (yazi !== undefined) el.textContent = yazi;
  return el;
}

function metin(el, deger) {
  const yazi = String(deger ?? '');
  if (el.textContent !== yazi) el.textContent = yazi;
}

function kartOlustur(tanim) {
  const el = dugum('article', 'ajan-kart');
  el.dataset.ajan = tanim.ajan;
  el.dataset.bos = 'true';
  el.dataset.calisiyor = 'false';

  const portEl = dugum('span', 'hat-portu');
  portEl.setAttribute('aria-hidden', 'true');

  const ustEl = dugum('header', 'ajan-ust');
  const adEl = dugum('span', 'ajan-ad', tanim.ad);
  const rolEl = dugum('span', 'ajan-rol', tanim.ajan === 'claude' ? 'ASİSTAN' : tanim.rol);
  const sayiEl = dugum('span', 'ajan-sayi', 'Boşta');
  ustEl.append(adEl, rolEl, sayiEl);

  const satirlarEl = dugum('dl', 'ajan-satirlar');

  const zekaSatir = dugum('div');
  const zekaDd = dugum('dd');
  const modelEl = dugum('span', 'ajan-model', tanim.varsayilanModel);
  zekaDd.append(modelEl);
  zekaSatir.append(dugum('dt', '', 'Model'), zekaDd);
  satirlarEl.append(zekaSatir);

  const agirlikSatir = dugum('div');
  const agirlikDd = dugum('dd');
  const agirlikEl = dugum('span', 'agirlik');
  agirlikEl.setAttribute('role', 'meter');
  agirlikEl.setAttribute('aria-valuemin', '0');
  agirlikEl.setAttribute('aria-valuemax', '100');
  agirlikEl.setAttribute('aria-valuenow', '0');
  agirlikEl.setAttribute('aria-label', `${tanim.ad} çalışan iş payı %0`);
  agirlikEl.style.setProperty('--oran', '0');
  agirlikEl.append(dugum('i'));
  const yuzdeEl = dugum('span', 'sayisal', '%0');
  agirlikDd.append(agirlikEl, yuzdeEl);
  agirlikSatir.append(dugum('dt', '', 'Çalışan iş payı'), agirlikDd);
  satirlarEl.append(agirlikSatir);

  let seritEl = null;
  if (tanim.seritVar) {
    const seritSatir = dugum('div');
    seritEl = dugum('dd', 'sayisal', '0 / —');
    seritSatir.append(dugum('dt', '', 'Şerit'), seritEl);
    satirlarEl.append(seritSatir);
  }

  el.append(portEl, ustEl, satirlarEl);
  return {
    el,
    ustEl,
    modEl: null,
    sayiEl,
    sayiAnahtar: '0:0',
    zekaDd,
    modelEl,
    eforElList: [],
    agirlikEl,
    yuzdeEl,
    seritEl,
  };
}

function kartlariHazirla(liste) {
  let kartlar = kartKumesi.get(liste);
  if (kartlar && AJAN_TANIMLARI.every(({ ajan }) => kartlar.get(ajan)?.el.parentElement === liste)) {
    return kartlar;
  }
  kartlar = new Map();
  const parca = document.createDocumentFragment();
  for (const tanim of AJAN_TANIMLARI) {
    const kart = kartOlustur(tanim);
    kartlar.set(tanim.ajan, kart);
    parca.append(kart.el);
  }
  liste.replaceChildren(parca);
  kartKumesi.set(liste, kartlar);
  return kartlar;
}

function kartYamala(kart, ozet) {
  const bosMetni = String(ozet.bos);
  if (kart.el.dataset.bos !== bosMetni) kart.el.dataset.bos = bosMetni;
  const calisiyorMetni = String(ozet.sayi > 0);
  if (kart.el.dataset.calisiyor !== calisiyorMetni) kart.el.dataset.calisiyor = calisiyorMetni;

  if (ozet.mod) {
    if (!kart.modEl) {
      kart.modEl = dugum('span', 'ajan-mod');
      kart.ustEl.insertBefore(kart.modEl, kart.sayiEl);
    }
    if (kart.modEl.dataset.mod !== ozet.mod) kart.modEl.dataset.mod = ozet.mod;
    metin(kart.modEl, ozet.mod);
  } else if (kart.modEl) {
    kart.modEl.remove();
    kart.modEl = null;
  }

  const sayiAnahtar = `${ozet.sayi}:${ozet.soru}`;
  if (kart.sayiAnahtar !== sayiAnahtar) {
    kart.sayiAnahtar = sayiAnahtar;
    if (ozet.sayi === 0 && ozet.soru === 0) {
      kart.sayiEl.textContent = 'Boşta';
    } else if (ozet.sayi === 0) {
      kart.sayiEl.textContent = `${ozet.soru} karar bekliyor`;
    } else {
      const b = dugum('b', '', String(ozet.sayi));
      const ek = ozet.soru > 0 ? ` çalışıyor · ${ozet.soru} karar bekliyor` : ' çalışıyor';
      kart.sayiEl.replaceChildren(b, document.createTextNode(ek));
    }
  }

  metin(kart.modelEl, ozet.model);

  for (let i = 0; i < ozet.eforlar.length; i++) {
    const { efor, adet } = ozet.eforlar[i];
    let chip = kart.eforElList[i];
    if (!chip) {
      chip = dugum('span', 'efor');
      kart.zekaDd.append(chip);
      kart.eforElList.push(chip);
    }
    if (chip.dataset.efor !== efor) chip.dataset.efor = efor;
    metin(chip, `${efor} ×${adet}`);
  }
  while (kart.eforElList.length > ozet.eforlar.length) {
    kart.eforElList.pop().remove();
  }

  const oranMetni = String(Number(ozet.agirlik.toFixed(4)));
  if (kart.agirlikEl.style.getPropertyValue('--oran') !== oranMetni) {
    kart.agirlikEl.style.setProperty('--oran', oranMetni);
  }
  const yuzdeMetni = String(ozet.yuzde);
  if (kart.agirlikEl.getAttribute('aria-valuenow') !== yuzdeMetni) {
    kart.agirlikEl.setAttribute('aria-valuenow', yuzdeMetni);
  }
  const etiket = `${ozet.ad} çalışan iş payı %${ozet.yuzde}`;
  if (kart.agirlikEl.getAttribute('aria-label') !== etiket) {
    kart.agirlikEl.setAttribute('aria-label', etiket);
  }
  metin(kart.yuzdeEl, `%${ozet.yuzde}`);

  if (kart.seritEl) {
    const tavanMetni = ozet.tavan === null ? '—' : String(ozet.tavan);
    metin(kart.seritEl, `${ozet.serit} / ${tavanMetni}`);
  }
}

export function ajanlariYaz(durum, aktifFiltre = varsayilanAktif, modelBicim = modelAdi) {
  const liste = document.getElementById('ajan-listesi');
  if (!liste) return;
  const ozet = ajanOzeti(durum, aktifFiltre, modelBicim);
  const ozetEl = document.getElementById('sol-ajan-ozet');
  if (ozetEl) {
    const karar = ozet.ajanlar.reduce((toplam, a) => toplam + a.soru, 0);
    metin(ozetEl, !durum ? 'Durum bekleniyor' : [
      ozet.toplam ? `${ozet.toplam} iş çalışıyor` : 'Etkin iş yok',
      karar ? `${karar} karar bekliyor` : '',
    ].filter(Boolean).join(' · '));
  }
  const kartlar = kartlariHazirla(liste);
  for (const ajan of ozet.ajanlar) {
    const kart = kartlar.get(ajan.ajan);
    if (kart) kartYamala(kart, ajan);
  }

  const bolusumEl = document.getElementById('plan-bolusum');
  if (bolusumEl) {
    if (ozet.bolusum) {
      metin(bolusumEl, ozet.bolusum);
      bolusumEl.hidden = false;
    } else {
      metin(bolusumEl, '');
      bolusumEl.hidden = true;
    }
  }
}
