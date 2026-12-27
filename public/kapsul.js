import { ekranKartiKur } from './ekran-karti.js';

const token = document.querySelector('meta[name="orkestra-token"]').content;
async function istek(yol, govde) {
  const yanit = await fetch(yol, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-orkestra-token': token }, body: JSON.stringify(govde) });
  if (!yanit.ok) throw new Error(String(yanit.status));
  return yanit.json();
}
const gorev = (islem) => istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem });

const { kart, yaz } = ekranKartiKur({ istek, dur: () => gorev('dur').then(() => window.close(), () => {}) });
document.body.append(kart);

let kopuk = 0;
async function yokla() {
  try {
    const d = await gorev('durum');
    kopuk = 0;
    if (!['calisiyor', 'onay_bekliyor'].includes(d.durum)) { window.close(); return; }
    yaz(d);
  } catch {
    if (++kopuk >= 8) { window.close(); return; }
  }
  setTimeout(yokla, 350);
}
void yokla();
