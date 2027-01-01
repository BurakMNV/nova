export const BAGLANTI_KOPTU = 'Bağlantı koptu, yeniden deneniyor';

// Ekranda süren işin kartı: ne yapıldığını yazar, onayı ve durdurmayı alır.
// Uygulamada her pencerenin üstündeki küçük pencerede (kapsul.html), tarayıcıda panelin içinde görünür.
export function ekranKartiKur({ istek, dur, doc = document }) {
  const kart = doc.createElement('div');
  kart.className = 'ekran-karti';
  kart.setAttribute('role', 'status');
  const yazi = doc.createElement('div');
  yazi.className = 'ekran-karti-yazi';
  const baslik = doc.createElement('strong');
  baslik.style.display = 'block';
  baslik.style.whiteSpace = 'pre-wrap';
  yazi.style.overflow = 'auto';
  yazi.style.maxHeight = 'min(100%, 70vh)';
  const alt = doc.createElement('small');
  yazi.append(baslik, alt);
  const dugme = (metin, sinif, is) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = sinif;
    b.textContent = metin;
    b.addEventListener('click', is);
    return b;
  };
  let no;
  const onayla = dugme('Onayla', 'onayla', async () => {
    onayla.disabled = true;
    try { await istek('/api/skydive/onay', { no, kabul: true }); } catch { onayla.disabled = false; }
  });
  kart.append(yazi, onayla, dugme('Durdur', 'durdur', () => void dur()));

  function yaz(d) {
    const onay = d.durum === 'onay_bekliyor' ? d.onay : undefined;
    baslik.textContent = onay?.amac || d.mesaj || 'Ekranda çalışıyorum';
    alt.textContent = !onay ? 'Durdurmak için iki kez Esc'
      : (onay.tekSefer ? 'Yalnız bu adım' : 'Bu işte bu pencere için izin ver') + ' · Modelin açıklaması: ' + d.mesaj;
    if (onay?.no !== no) yazi.scrollTop = 0;
    if (onay?.no !== no) { no = onay?.no; onayla.disabled = false; }
    onayla.hidden = !onay;
  }
  yaz({});
  return { kart, yaz };
}
