// Başkan devri: Claude limitte kalınca yedek model (GPT / Gemini) işe sıfırdan başlamasın.
// İşin akışından kısa bir devir notu çıkarılır: asıl görev, onaylanan plan, yapılan ve
// kalan adımlar, değişen dosyalar, son hata ve başkanın son sözü. Not yalnız akıştaki
// olaylardan gelir; hassas veri temizliği brief yazılmadan önce mevcut süzgeçten geçer.
import type { DevirBolumu, Etkinlik } from '../../shared/model.ts';

const DEGISTIREN_ARACLAR = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const UST_SINIR = 3500;

interface Parca { id: string; metin: string }
interface Bolum {
  ad: string;
  baslik?: string;
  parcalar: Parca[];
  adet: number;
  uzunluk: number;
  liste?: boolean;
}

function kisalt(metin: string, sinir: number): string {
  if (metin.length <= sinir) return metin;
  return metin.slice(0, sinir - 1).replace(/[\uD800-\uDBFF]$/u, '').trimEnd() + '…';
}

export function devirHazirla(etkinlik: readonly Etkinlik[], sonMesaj: string, bekleyen: readonly Etkinlik[] = [],
  temizle: (metin: string) => string = (metin) => metin): { not: string; bolumler: DevirBolumu[] } {
  const adaylar: Bolum[] = [];
  const operatorler = etkinlik.filter((o) => o.tur === 'operator' && o.metin.trim() && o.metin !== '(görsel)');
  const ilk = operatorler[0];
  const duzeltmeler = [...operatorler.slice(1), ...bekleyen.filter((o) => o.metin.trim() && o.metin !== '(görsel)')];
  const tek = (ad: string, baslik: string, o: Parca, uzunluk: number) => adaylar.push({ ad, baslik, parcalar: [o], adet: 1, uzunluk });
  const liste = (ad: string, parcalar: Parca[], adet: number, uzunluk: number) => {
    if (parcalar.length) adaylar.push({ ad, parcalar, adet, uzunluk, liste: true });
  };
  // Bütçe dolduğunda önce diğer bölümler eksilir. En yeni düzeltme başta yer alır.
  liste('Son düzeltmeler', duzeltmeler.reverse(), 12, UST_SINIR);
  if (ilk && ilk.metin.trim() !== sonMesaj.trim()) tek('Asıl görev', 'Asıl görev', ilk, 600);

  const planOlayi = etkinlik.findLast((o) => o.plan && o.plan.durum !== 'bekliyor');
  const plan = planOlayi?.plan;
  if (planOlayi && plan) tek('Plan', `Operatörün ${plan.durum === 'onaylandi' ? 'onayladığı' : 'düzelttiği'} plan`,
    { id: planOlayi.id, metin: plan.tamMetin ?? plan.metin }, 900);

  const todoOlayi = etkinlik.findLast((o) => o.todo?.length);
  if (todoOlayi?.todo) {
    liste('Yapılanlar', todoOlayi.todo.filter((t) => t.durum === 'bitti').map((t) => ({ id: todoOlayi.id, metin: t.metin })), 12, 160);
    liste('Kalanlar', todoOlayi.todo.filter((t) => t.durum !== 'bitti').map((t) => ({
      id: todoOlayi.id, metin: (t.durum === 'suruyor' ? '(yarıda) ' : '') + t.metin,
    })), 12, 160);
  }

  const dosyalar = new Map<string, Parca>();
  for (const { id, arac } of etkinlik.filter((o) => o.tur === 'arac')) {
    if (arac?.ozet && DEGISTIREN_ARACLAR.has(arac.ad) && arac.durum === 'tamam') dosyalar.set(arac.ozet, { id, metin: arac.ozet });
  }
  if (dosyalar.size) adaylar.push({
    ad: 'Değişen dosyalar', baslik: 'Değişen dosyalar (kontrol et, üstüne yazma)',
    parcalar: [...dosyalar.values()], adet: 15, uzunluk: UST_SINIR, liste: true,
  });

  const sonOperator = operatorler.at(-1);
  const sonraki = sonOperator ? etkinlik.slice(etkinlik.lastIndexOf(sonOperator)) : etkinlik;
  const hata = sonraki.findLast((o) => o.tur === 'hata' && o.metin.trim());
  if (hata) tek('Son hata', 'Son hata', hata, 300);
  const sonSoz = etkinlik.findLast((o) => o.tur === 'metin' && o.metin.trim());
  if (sonSoz) tek('Başkanın son sözü', 'Başkanın son sözü', sonSoz, 700);

  let not = '';
  const bolumler = adaylar.map(({ ad, baslik = ad, parcalar, adet, uzunluk, liste }): DevirBolumu => {
    const kaynaklar: string[] = [];
    let tam = parcalar.length <= adet;
    let aktarilan = 0;
    const bas = `${not ? '\n\n' : ''}${baslik}:${liste ? '' : ' '}`;
    let govde = '';
    const secilen = ad === 'Değişen dosyalar' ? parcalar.slice(-adet) : parcalar.slice(0, adet);
    for (const parca of secilen) {
      const ham = parca.metin.replace(/\s+\n/g, '\n').trim();
      const metin = temizle(ham);
      const onEk = liste ? '\n- ' : '';
      const sinir = Math.min(uzunluk, UST_SINIR - not.length - bas.length - govde.length - onEk.length);
      if (sinir <= 1 || !metin) break;
      // Dosya yolu eksikse başka bir dosya gibi görünebilir.
      if (ad === 'Değişen dosyalar' && metin.length > sinir) break;
      govde += onEk + kisalt(metin, sinir);
      kaynaklar.push(parca.id);
      aktarilan++;
      if (metin.length > sinir || metin !== ham) tam = false;
    }
    if (aktarilan) not += bas + govde;
    const kaynakKumesi = new Set(kaynaklar);
    const eksik = new Set<string>();
    for (const { id } of parcalar) {
      if (!kaynakKumesi.has(id)) eksik.add(id);
      if (eksik.size >= 15) break;
    }
    return {
      ad, durum: !aktarilan ? 'yok' : tam && aktarilan === parcalar.length ? 'aktarildi' : 'kisaltildi',
      kaynaklar: [...kaynakKumesi], ...(eksik.size ? { eksikKaynaklar: [...eksik] } : {}), aktarilan, toplam: parcalar.length,
    };
  });
  return { not, bolumler };
}

export function devirNotu(etkinlik: readonly Etkinlik[], sonMesaj: string): string {
  return devirHazirla(etkinlik, sonMesaj).not;
}
