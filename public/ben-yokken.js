export const YOKLUK_ESIGI = 10 * 60_000;

export function yoklukAraligi(bas, bit) {
  return Number.isFinite(bas) && Number.isFinite(bit) && bit - bas > YOKLUK_ESIGI ? { bas, bit } : undefined;
}

function aralikta(t, { bas, bit }) {
  const an = Date.parse(t || '');
  return an >= bas && an <= bit;
}

function teslimler(is, aralik) {
  const sonuclar = (is.etkinlik ?? []).filter((olay) => aralikta(olay.t, aralik));
  const basarili = (is.durum === 'tamam' && aralikta(is.bitti, aralik)) || sonuclar.some((olay) =>
    olay.turSonucu === 'tamam' || (olay.tur === 'sonuc' && /^(?:GPT|Neon) yedek şeridi bitti\.$/u.test(olay.metin)));
  const hatali = ((is.durum === 'hata' || is.durum === 'ihlal') && aralikta(is.bitti, aralik)) ||
    sonuclar.some((olay) => olay.turSonucu === 'hata');
  return { basarili, hatali };
}

export function yoklukOzeti(aralik, gozlenen, kararlar) {
  const biten = new Map();
  const hatalar = new Map();
  for (const is of gozlenen) {
    const { basarili, hatali } = teslimler(is, aralik);
    if (basarili) biten.set(is.id, is);
    if (hatali) hatalar.set(is.id, is);
  }
  const karar = new Map(kararlar.filter(({ ilkT }) => aralikta(ilkT, aralik)).map((k) => [k.id, k]));
  if (!biten.size && !hatalar.size && !karar.size) return undefined;
  return { biten: [...biten.values()], karar: [...karar.values()], hata: [...hatalar.values()] };
}

export function benYokkenKur({ alan, ac, kapat, oku, git, degisti }) {
  let bas = document.hidden ? Date.now() : undefined;
  let aralik;
  let son;
  let ozet;
  let surum = 0;
  const gozlenen = new Map();
  // Yeni yokluk ayrı toplanır; kısa gizlenme okunmamış özeti silmesin.
  const yeniGozlenen = new Map();

  function yaz(sonuc) {
    ozet = sonuc;
    alan.hidden = !sonuc;
    if (sonuc) ac.textContent = `Ben yokken · ${sonuc.biten.length} biten iş · ${sonuc.karar.length} karar · ${sonuc.hata.length} hata`;
    degisti?.(sonuc);
  }

  function topla(isler, pencere, hedef) {
    for (const is of isler) {
      const { basarili, hatali } = teslimler(is, pencere);
      if (basarili) hedef.set(`biten:${is.id}`, is);
      if (hatali) hedef.set(`hata:${is.id}`, is);
    }
  }

  function durumAl(durum) {
    if (bas === undefined && !aralik) return;
    surum++;
    son = durum;
    if (aralik) topla(durum.isler, aralik, gozlenen);
    if (bas !== undefined) topla(durum.isler, { bas, bit: Date.now() }, yeniGozlenen);
    if (aralik) yaz(yoklukOzeti(aralik, gozlenen.values(), durum.kararlar));
  }

  function kapatildi() {
    aralik = undefined;
    son = undefined;
    gozlenen.clear();
    yaz(undefined);
  }

  async function gorunurluk() {
    if (document.hidden) {
      if (bas !== undefined) return;
      yeniGozlenen.clear();
      bas = Date.now();
      return;
    }
    if (bas === undefined) return;
    const donus = yoklukAraligi(bas, Date.now());
    bas = undefined;
    if (!donus) return;
    aralik = donus;
    gozlenen.clear();
    for (const [anahtar, is] of yeniGozlenen) gozlenen.set(anahtar, is);
    if (son) durumAl(son);
    const guncelSurum = surum;
    try {
      const taze = await oku();
      if (aralik === donus && surum === guncelSurum) durumAl(taze);
    } catch { /* Bağlantı geri geldiğinde durum yayını özeti tamamlar. */ }
  }

  document.addEventListener('visibilitychange', gorunurluk);
  kapat.addEventListener('click', () => {
    kapatildi();
    document.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
  });
  ac.addEventListener('click', (olay) => {
    olay.preventDefault();
    if (ozet) git(ozet);
  });
  return { durumAl };
}
