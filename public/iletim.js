const durumAdlari = {
  gonderildi: 'Gönderildi',
  kuyrukta: 'Kuyrukta',
  yeniTurdaYerAldi: 'Yeni turda yer aldı',
  oncekiTalimatlaCalisiyor: 'Önceki talimatla çalışıyordu',
  oncedenBitti: 'Mesajdan önce bitti',
  bilinmiyor: 'Bilinmiyor',
};
const devirAdlari = { aktarildi: 'Aktarıldı', kisaltildi: 'Kısaltıldı', yok: 'Aktarımda yok' };
const ajanAdlari = { claude: 'Claude', gpt: 'GPT', neon: 'Gemini', gemini: 'Gemini' };

function oge(etiket, metin) {
  const el = document.createElement(etiket);
  if (metin !== undefined) el.textContent = metin;
  return el;
}

export function iletimOzeti(hedefler) {
  const ulasan = hedefler.filter(({ durum }) => durum === 'gonderildi' || durum === 'yeniTurdaYerAldi').length;
  if (!hedefler.length) return 'İletim bilgisi yok';
  if (!ulasan) return `${hedefler.length} işte ulaşma doğrulanmadı`;
  const birler = ['', 'ine', 'sine', 'üne', 'üne', 'ine', 'sına', 'sine', 'ine', 'una'];
  const onlar = ['', 'una', 'sine', 'una', 'ına', 'sine', 'ına', 'ine', 'ine', 'ına'];
  const ek = birler[ulasan % 10] || onlar[Math.floor(ulasan / 10) % 10] || 'üne';
  return `${hedefler.length} işten ${ulasan}’${ek} ulaştı`;
}

function ayrinti(ozet, satirlar) {
  const detay = oge('details');
  detay.className = 'iletim-ayrinti';
  const liste = oge('ul');
  for (const [ad, durum] of satirlar) {
    const satir = oge('li');
    satir.append(oge('span', ad), oge('span', durum));
    liste.append(satir);
  }
  detay.append(oge('summary', ozet), liste);
  return detay;
}

export function iletimAyrintisi(kayit, { isAdi, taslak }) {
  const satirlar = kayit.hedefler.map(({ id, ajan, durum }) => {
    const ad = id === kayit.isId ? 'Başkan' : isAdi?.(id) || `İş ${id.slice(0, 8)}`;
    return [`${ajanAdlari[ajan] || 'Ajan'} · ${ad}`, durumAdlari[durum] || durumAdlari.bilinmiyor];
  });
  const detay = ayrinti(iletimOzeti(kayit.hedefler), satirlar);
  if (taslak) {
    const dugme = oge('button', 'Sonraki göreve ekle');
    dugme.type = 'button';
    dugme.className = 'pano-dugme';
    dugme.addEventListener('click', taslak);
    detay.append(dugme);
  }
  return detay;
}

export function devirAyrintisi(bolumler) {
  const satirlar = bolumler.map(({ ad, durum, aktarilan, toplam }) => [
    durum === 'kisaltildi' && aktarilan < toplam ? `${ad} (${aktarilan}/${toplam})` : ad,
    devirAdlari[durum] || 'Bilinmiyor',
  ]);
  return ayrinti(bolumler.length ? 'Devir ayrıntıları' : 'Devirde ek not yok', satirlar);
}
