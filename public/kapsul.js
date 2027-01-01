import { BAGLANTI_KOPTU, ekranKartiKur } from './ekran-karti.js';

const YOKLAMA_MS = 600;
const KANAL_ADI = 'nova-ekran-gorevi';

const token = document.querySelector('meta[name="orkestra-token"]').content;
async function istek(yol, govde) {
  const yanit = await fetch(yol, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-orkestra-token': token }, body: JSON.stringify(govde) });
  if (!yanit.ok) throw new Error(String(yanit.status));
  return yanit.json();
}
const gorev = (islem, gorevId) => istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem, ...(gorevId ? { gorevId } : {}) });

let kanal;
try {
  if (typeof BroadcastChannel === 'function') kanal = new BroadcastChannel(KANAL_ADI);
} catch { /* kanal yoksa panel kendi yoklamasıyla sürer */ }
const yayinla = (d) => {
  if (!kanal || !d) return;
  try { kanal.postMessage({ tip: 'durum', d }); } catch {}
};
window.addEventListener('beforeunload', () => { try { kanal?.close(); } catch {} });

export function kapsulKur(bitti, durum) {
  let kopuk = 0, zaman, kapali = false, gorunen;
  const bitir = () => {
    if (kapali) return;
    kapali = true;
    clearTimeout(zaman);
    bitti();
  };
  const { kart, yaz } = ekranKartiKur({ istek, dur: () => gorev('dur', gorunen).then((d) => {
    yayinla(d);
    // Kart bu arada yeni bir işi göstermeye başladıysa açık kalır.
    if (!gorunen || d.gorevId === gorunen) bitir();
  }, () => {}) });
  document.body.append(kart);
  async function yokla() {
    try {
      const d = await gorev('durum');
      if (kapali) return;
      kopuk = 0;
      yayinla(d);
      if (!['calisiyor', 'onay_bekliyor'].includes(d.durum)) return bitir();
      gorunen = d.gorevId;
      yaz(d);
      durum(d.durum);
    } catch {
      if (kapali) return;
      if (++kopuk >= 3) yaz({ mesaj: BAGLANTI_KOPTU });
    }
    zaman = setTimeout(yokla, YOKLAMA_MS);
  }
  void yokla();
  return () => { kapali = true; clearTimeout(zaman); kart.remove(); };
}
if (location.pathname === '/kapsul') kapsulKur(() => window.close(), () => {});
