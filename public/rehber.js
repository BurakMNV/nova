import { sessizIsDurumu } from './kurtarma.js';

// Yalnızca panelin gördüğü yazma kayıtlarını karşılaştır. Dosya içeriğini okuma.
function yolAnahtari(proje, dosya) {
  if (!proje || typeof dosya !== 'string' || !dosya.trim()) return;
  const temiz = s => s.trim().replaceAll('\\','/');
  const mutlak = s => /^(?:[a-z]:\/|\/)/i.test(s);
  const ad = temiz(dosya);
  if (/[\n\r]|^[a-z]+:\/\//i.test(ad)) return;
  const tam = mutlak(ad) ? ad : temiz(proje) + '/' + ad;
  const parcalar = [];
  for (const parca of tam.split('/')) {
    if (parca === '..') parcalar.pop();
    else if (parca && parca !== '.') parcalar.push(parca);
  }
  const yol = parcalar.join('/');
  return /^[a-z]:\/|^\/\//i.test(tam) ? yol.toLowerCase() : '/' + yol;
}

export function cakismalariBul(isler) {
  const yollar = new Map();
  for (const is of isler) {
    if (!['calisiyor','bekliyor'].includes(is.durum)) continue;
    const dosyalar = [...(is.degisen || [])];
    for (const {arac} of is.etkinlik || []) {
      if (arac && /^(Edit|Write|MultiEdit|NotebookEdit)$/i.test(arac.ad)
          && ['calisiyor','tamam'].includes(arac.durum)) dosyalar.push(arac.ozet);
    }
    for (const dosya of dosyalar) {
      const anahtar = yolAnahtari(is.proje, dosya);
      if (!anahtar) continue;
      if (!yollar.has(anahtar)) yollar.set(anahtar, {dosya, grup:new Map()});
      const grup = yollar.get(anahtar).grup;
      const id = is.sessionId || is.id.replace(/^oturum:/,'');
      if (!grup.has(id)) grup.set(id,is.id);
    }
  }
  return [...yollar.values()].filter(x => x.grup.size > 1)
    .map(({dosya, grup}) => ({dosya, isler:[...grup.values()]}));
}

export function sonrakiAdim(durum, bekleyenler, simdi = Date.now()) {
  const karar = [...bekleyenler].sort((a,b)=>
    Number(a.tur === 'harici') - Number(b.tur === 'harici') || Date.parse(a.ilkT)-Date.parse(b.ilkT))[0];
  const cakismalar = cakismalariBul(durum.isler);
  const takilanlar = durum.isler.filter(is => Boolean(sessizIsDurumu(is, simdi)))
    .sort((a,b)=>Date.parse(a.sonHareket || a.basladi || 0)-Date.parse(b.sonHareket || b.basladi || 0));
  return {karar, cakismalar, takilanlar};
}

export function modelSor(onerilen, mevcut) {
  const dialog = document.getElementById('dagitim');
  if (dialog.open) return Promise.resolve('');
  dialog.querySelector('p').textContent = onerilen.neden + ' · ' + onerilen.model.ad;
  const izin = onerilen.model.ajan === 'claude'
    ? 'Mevcut izin ayarları korunur.' : 'Görev doğrudan sağlayıcıya gider. Plan modu açıksa önce planı onayına sunar.';
  const digerleri = (onerilen.karar?.adaylar ?? []).filter((a) => a.model !== onerilen.model.id).slice(0, 2).map((a) => a.ad);
  dialog.querySelector('small').textContent = [izin, digerleri.length ? 'Diğer adaylar: ' + digerleri.join(', ') + '.' : ''].filter(Boolean).join(' ');
  dialog.querySelector('[value=mevcut]').textContent = mevcut + ' ile kal';
  dialog.returnValue = '';
  return new Promise(resolve => {
    dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true});
    dialog.showModal();
  });
}
