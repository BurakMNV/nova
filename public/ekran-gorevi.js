// Ekranda süren iş (bilgisayar → ekranda_yap): sunucu adım adım çalışır, panel ilerlemeyi gösterir,
// "dur" sözünü ya da Durdur düğmesini iletir ve sonucu söyler.
import { BAGLANTI_KOPTU, ekranKartiKur } from './ekran-karti.js';

const BITTI = new Set(['bitti', 'soru', 'durdu', 'hata']);
const KANAL_ADI = 'nova-ekran-gorevi';
const KOPUK_ESIK = 5;

/** Her onay bir kez sesli söylenir, kartta her seferinde görünür. */
export function ekranGoreviKur({ istek, soyle, zamanla, doc = globalThis.document, aralikMs = 800, kapsul = globalThis.novaKapsul }) {
  let gorevId;
  let kart;
  let zamanlayici;
  let kanal;
  let sonKapsulMs = 0;
  let sonOnayNo;
  let kopuk = 0;
  let sonEsc = -Infinity;
  /** Sonucu bekleyen ses turu; varken sonuç ayrıca seslendirilmez. */
  let bekleyen;

  // Nova öndeyken iki kez Esc, diğer ekran adımlarındaki gibi durdurur.
  function escDinle(olay) {
    if (olay.key !== 'Escape' || olay.repeat) return;
    if (olay.timeStamp - sonEsc <= 1200) void dur();
    sonEsc = olay.timeStamp;
  }

  function kartiYaz(d) {
    if (!doc?.createElement || !doc.body) return;
    // Kart çizilemese de iş izlenir; yoksa sonucu hiç söylenmez.
    try {
      if (!kart) {
        kart = ekranKartiKur({ istek, dur, doc });
        doc.body.append(kart.kart);
      }
      kart.yaz(d);
    } catch (hata) { console.warn('Ekran kartı çizilemedi', hata); }
  }

  function kartiKaldir() {
    kart?.kart.remove();
    kart = undefined;
  }

  function kanaliKapat() {
    if (!kanal) return;
    try { kanal.close(); } catch {}
    kanal = undefined;
  }

  function bitir(mesaj, son) {
    clearTimeout(zamanlayici);
    zamanlayici = undefined;
    gorevId = undefined;
    sonKapsulMs = 0;
    kanaliKapat();
    doc?.removeEventListener?.('keydown', escDinle, true);
    kartiKaldir();
    if (kapsul) void kapsul.kapat();
    if (bekleyen) { bekleyen({ durum: 'durdu', ...son, mesaj: son?.mesaj ?? mesaj }); return; }
    if (son?.sureSn > 0) zamanla?.(son.sureSn);
    if (mesaj) soyle(mesaj, ...(son?.ayrinti ? [son.ayrinti] : []));
  }

  function durumIsle(id, d, kapsulden = false) {
    if (gorevId !== id || !d) return false;
    if (d.gorevId !== id) { bitir(kopuk >= KOPUK_ESIK ? 'Bağlantı geri geldi ama ekrandaki iş artık sürmüyor.' : undefined); return true; }
    if (BITTI.has(d.durum)) { bitir(d.mesaj, d); return true; }
    const onay = d.durum === 'onay_bekliyor';
    if (kapsulden) kartiKaldir();
    else kartiYaz(d);
    const onayNo = onay ? d.onay?.no ?? 0 : undefined;
    if (onay && onayNo !== sonOnayNo) {
      sonOnayNo = onayNo;
      if (bekleyen) bekleyen(d);
      else soyle('Ekrandaki adım için onayını bekliyorum.');
    }
    return false;
  }

  function kanaliAc(id) {
    kanaliKapat();
    if (!kapsul || typeof globalThis.BroadcastChannel !== 'function') return;
    try {
      kanal = new globalThis.BroadcastChannel(KANAL_ADI);
      kanal.addEventListener('message', (olay) => {
        if (gorevId !== id || olay?.data?.tip !== 'durum' || olay.data.d?.gorevId !== id) return;
        sonKapsulMs = Date.now();
        kopuk = 0;
        durumIsle(id, olay.data.d, true);
      });
    } catch {
      kanal = undefined;
    }
  }

  async function yokla(id) {
    if (gorevId !== id) return;
    // Kapsül penceresi taze durum yayınlıyorsa çift HTTP yoklaması yapma; yayın kesilirse devral.
    const tazeEsik = Math.max(aralikMs * 3, 2500);
    if (kapsul && kanal && sonKapsulMs && Date.now() - sonKapsulMs < tazeEsik) {
      zamanlayici = setTimeout(() => void yokla(id), aralikMs);
      return;
    }
    let d;
    try {
      d = await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'durum' });
    } catch {
      // İş sunucuda sürüyor olabilir: kart kapanmaz, bağlantı dönene dek denenir.
      if (gorevId === id && ++kopuk >= KOPUK_ESIK) {
        if (kopuk === KOPUK_ESIK) soyle(BAGLANTI_KOPTU + '.');
        kartiYaz({ mesaj: BAGLANTI_KOPTU });
      }
    }
    if (gorevId !== id) return;
    if (d) {
      if (durumIsle(id, d)) return;
      kopuk = 0;
    }
    zamanlayici = setTimeout(() => void yokla(id), aralikMs);
  }

  let bakiliyor = false;
  async function hizliBak(id) {
    bakiliyor = true;
    try { durumIsle(id, await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'durum' }), Boolean(kapsul && kanal)); } catch { /* Asıl yoklama kopukluğu izler. */ } finally { bakiliyor = false; }
  }

  async function dur({ sessiz = false } = {}) {
    const id = gorevId;
    if (!id) return;
    try {
      const d = await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'dur', gorevId: id });
      if (gorevId === id) bitir(sessiz ? undefined : (d?.mesaj || 'Durdurdum.'));
    } catch {
      if (!sessiz) soyle('Durduramadım; iki kez Esc\'e bas.');
    }
  }

  const gorev = {
    /** Sayfa yenilendiğinde süren iş kartsız kalmaz; onay bekliyorsa kart yeniden gelir. */
    async devral() {
      const d = await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'durum' }).catch(() => undefined);
      if (!gorevId) gorev.basladi(d);
    },
    basladi(sonuc) {
      if (!sonuc?.gorevId || !['calisiyor', 'onay_bekliyor'].includes(sonuc.durum)) return;
      if (gorevId === sonuc.gorevId) {
        if (!kapsul || !kanal) kartiYaz(sonuc);
        return;
      }
      clearTimeout(zamanlayici);
      gorevId = sonuc.gorevId;
      sonKapsulMs = 0;
      sonOnayNo = undefined;
      kopuk = 0;
      sonEsc = -Infinity;
      doc?.addEventListener?.('keydown', escDinle, true);
      if (kapsul) void kapsul.ac();
      kanaliAc(gorevId);
      if (kapsul && kanal) {
        // Kapsül açılır açılmaz ilk yoklamayı yapıp yayınlayacağı için başlangıçta çift istek atma.
        zamanlayici = setTimeout(() => void yokla(gorevId), aralikMs * 2);
      } else {
        kartiYaz({});
        void yokla(gorevId);
      }
    },
    /** İş `ms` içinde biterse sonucunu verir; bitmezse undefined döner ve sonuç bitince ayrıca söylenir. */
    sonucBekle(id, ms, signal) {
      if (!id || gorevId !== id || signal?.aborted) return Promise.resolve(undefined);
      return new Promise((coz) => {
        const birak = (sonuc) => { clearTimeout(saat); clearInterval(sik); signal?.removeEventListener?.('abort', iptal); bekleyen = undefined; coz(sonuc); };
        const iptal = () => birak(undefined);
        const saat = setTimeout(iptal, ms);
        // Kısa işte saniyelik yoklama operatörü boşuna bekletir.
        const sik = setInterval(() => { if (!bakiliyor) void hizliBak(id); }, 250);
        bekleyen = birak;
        signal?.addEventListener?.('abort', iptal, { once: true });
      });
    },
    calisiyor: () => Boolean(gorevId),
    kimlik: () => gorevId,
    /** Operatör yeniden konuştu: söz sırası modele geçer, iş arkada sürer. */
    beklemeyiBirak: () => bekleyen?.(undefined),
    dur,
  };
  return gorev;
}
