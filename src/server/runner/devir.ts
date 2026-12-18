// Başkan devri: Claude limitte kalınca yedek model (GPT / Gemini) işe sıfırdan başlamasın.
// İşin akışından kısa bir devir notu çıkarılır: asıl görev, onaylanan plan, yapılan ve
// kalan adımlar, değişen dosyalar, son hata ve başkanın son sözü. Not yalnız akıştaki
// olaylardan gelir; hassas veri temizliği brief yazılmadan önce mevcut süzgeçten geçer.
import type { Etkinlik } from '../../shared/model.ts';

const DEGISTIREN_ARACLAR = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const UST_SINIR = 3500;

function kisalt(metin: string, sinir: number): string {
  const tek = metin.replace(/\s+\n/g, '\n').trim();
  return tek.length > sinir ? tek.slice(0, sinir - 1).trimEnd() + '…' : tek;
}

export function devirNotu(etkinlik: readonly Etkinlik[], sonMesaj: string): string {
  const bolumler: string[] = [];
  const operatorler = etkinlik.filter((o) => o.tur === 'operator' && o.metin.trim());
  const ilk = operatorler[0]?.metin.trim();
  if (ilk && ilk !== sonMesaj.trim()) bolumler.push('Asıl görev: ' + kisalt(ilk, 600));

  const plan = etkinlik.findLast((o) => o.plan && o.plan.durum !== 'bekliyor')?.plan;
  if (plan) {
    bolumler.push(`Operatörün ${plan.durum === 'onaylandi' ? 'onayladığı' : 'düzelttiği'} plan: ` + kisalt(plan.tamMetin ?? plan.metin, 900));
  }

  const todo = etkinlik.findLast((o) => o.todo?.length)?.todo;
  if (todo) {
    const bitti = todo.filter((t) => t.durum === 'bitti').map((t) => t.metin);
    const kalan = todo.filter((t) => t.durum !== 'bitti').map((t) => (t.durum === 'suruyor' ? '(yarıda) ' : '') + t.metin);
    if (bitti.length) bolumler.push('Yapılanlar:\n' + bitti.slice(0, 12).map((t) => '- ' + kisalt(t, 160)).join('\n'));
    if (kalan.length) bolumler.push('Kalanlar:\n' + kalan.slice(0, 12).map((t) => '- ' + kisalt(t, 160)).join('\n'));
  }

  const dosyalar = [...new Set(etkinlik
    .filter((o) => o.tur === 'arac' && o.arac && DEGISTIREN_ARACLAR.has(o.arac.ad) && o.arac.durum !== 'hata' && o.arac.ozet)
    .map((o) => o.arac!.ozet))];
  if (dosyalar.length) {
    bolumler.push('Değişen dosyalar (kontrol et, üstüne yazma):\n' + dosyalar.slice(-15).map((d) => '- ' + d).join('\n'));
  }

  const sonOperator = operatorler.at(-1);
  const sonraki = sonOperator ? etkinlik.slice(etkinlik.lastIndexOf(sonOperator)) : etkinlik;
  const hata = sonraki.findLast((o) => o.tur === 'hata')?.metin;
  if (hata) bolumler.push('Son hata: ' + kisalt(hata, 300));
  const sonSoz = etkinlik.findLast((o) => o.tur === 'metin' && o.metin.trim())?.metin;
  if (sonSoz) bolumler.push('Başkanın son sözü: ' + kisalt(sonSoz, 700));

  if (!bolumler.length) return '';
  return kisalt(bolumler.join('\n\n'), UST_SINIR);
}
