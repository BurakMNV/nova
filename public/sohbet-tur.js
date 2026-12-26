// Sohbette "kim cevapladı, hangi eforla, ne yaptı" bilgisi. Yalnız kayıttaki gerçek değer yazılır; bilinmeyen boş kalır.
const EFORLAR = { minimal: 'Çok düşük efor', low: 'Düşük efor', medium: 'Orta efor', high: 'Yüksek efor', xhigh: 'Çok yüksek efor', max: 'En yüksek efor' };
const SAGLAYICILAR = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' };

export function eforAdi(efor) {
  const anahtar = String(efor || '').trim().toLowerCase();
  return EFORLAR[anahtar] || (anahtar ? anahtar + ' efor' : '');
}

const buyut = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;

/** Olaydaki model kimliğini okunur ada çevirir: { ajan, ad, efor }. */
export function modelKunyesi({ model = '', efor = '', ajan = '' } = {}, katalogAdi) {
  const id = String(model || '').trim();
  const kucuk = id.toLowerCase();
  const kim = /^claude/.test(kucuk) ? 'claude' : /^(?:gpt|codex|o\d)/.test(kucuk) ? 'gpt' : /^gemini/.test(kucuk) ? 'gemini' : ajan === 'neon' ? 'gemini' : ajan;
  let ad = '';
  let guc = efor;
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?![\d])/.exec(kucuk);
  if (claude) ad = `${buyut(claude[1])} ${claude[2]}${claude[3] ? '.' + claude[3] : ''}`;
  else if (kim === 'gpt' && id) ad = 'GPT ' + id.replace(/^gpt-/i, '').split('-').map(buyut).join(' ');
  else if (kim === 'gemini' && id) {
    // Gemini'de efor model kimliğinin sonundadır.
    const son = /-(low|medium|high|xhigh)$/.exec(kucuk);
    if (son && !guc) guc = son[1];
    const katalog = String(katalogAdi?.(id) || '').replace(/\s*\((?:low|medium|high|xhigh)\)\s*$/i, '');
    ad = katalog || 'Gemini ' + id.replace(/^gemini-/i, '').replace(/-(low|medium|high|xhigh)$/i, '').split('-').map(buyut).join(' ');
    if (!/^gemini/i.test(ad)) ad = 'Gemini · ' + ad;
  } else ad = String(katalogAdi?.(id) || id || SAGLAYICILAR[kim] || '');
  return { ajan: kim || '', ad, efor: eforAdi(guc) };
}

const ARACLAR = {
  Read: ['okudu', 'Dosya okuma'], NotebookRead: ['okudu', 'Dosya okuma'],
  Edit: ['yazdi', 'Dosya düzenleme'], MultiEdit: ['yazdi', 'Dosya düzenleme'], Write: ['yazdi', 'Dosya yazma'], NotebookEdit: ['yazdi', 'Dosya düzenleme'],
  Grep: ['aradi', 'Dosyalarda arama'], Glob: ['aradi', 'Dosya bulma'],
  Bash: ['komut', 'Komut'], PowerShell: ['komut', 'Komut'],
  WebFetch: ['web', 'Web sayfası'], WebSearch: ['web', 'Web araması'],
  Agent: ['yardimci', 'Yardımcı ajan'], Task: ['yardimci', 'Yardımcı ajan'],
  Skill: ['diger', 'Hazır yöntem'], AskUserQuestion: ['diger', 'Sana soru'], ToolSearch: ['diger', 'Araç arama'],
};
function aracBilgisi(ad) {
  if (ARACLAR[ad]) return ARACLAR[ad];
  const m = /^mcp__(.+?)__(.+)$/.exec(String(ad || ''));
  if (m && /browser|chrome/i.test(m[1])) return ['tarayici', 'Tarayıcı'];
  if (m) return ['baglanti', 'Bağlı araç · ' + m[2].replaceAll('_', ' ')];
  return ['diger', String(ad || 'Araç')];
}
export const aracAdi = (ad) => aracBilgisi(ad)[1];

const SIMDI = { okudu: 'dosya okuyor', yazdi: 'dosya düzenliyor', aradi: 'dosyalarda arıyor', komut: 'komut çalıştırıyor', web: 'internette bakıyor',
  yardimci: 'yardımcı ajanı bekliyor', tarayici: 'tarayıcıyı kullanıyor', baglanti: 'bağlı bir aracı kullanıyor', diger: 'çalışıyor' };
/** Süren adımın sade hali: "dosya okuyor · app.js". */
export function simdiNe(arac) {
  if (!arac) return 'düşünüyor';
  const tur = aracBilgisi(arac.ad)[0];
  const dosya = ['okudu', 'yazdi'].includes(tur) ? String(arac.ozet || '').split(/[\\/]/).at(-1) : '';
  return SIMDI[tur] + (dosya ? ' · ' + dosya : '');
}

export function sureYaz(sn) {
  if (!Number.isFinite(sn) || sn < 1) return '';
  if (sn < 60) return Math.round(sn) + ' sn';
  const dk = Math.floor(sn / 60);
  if (dk < 60) return dk + ' dk' + (sn % 60 >= 1 && dk < 10 ? ' ' + Math.round(sn % 60) + ' sn' : '');
  return Math.floor(dk / 60) + ' sa' + (dk % 60 ? ' ' + (dk % 60) + ' dk' : '');
}

/** Bir turdaki adımların tek satırlık özeti. Aynı dosya bir kez sayılır. */
export function turOzeti(olaylar) {
  const okunan = new Set(), yazilan = new Set();
  const say = { aradi: 0, komut: 0, web: 0, yardimci: 0, tarayici: 0, baglanti: 0 };
  let hata = 0, sure = 0;
  for (const { tur, arac, metin } of olaylar) {
    if (tur === 'sonuc') {
      const m = /^tur bitti, (\d+) sn$/.exec(metin || '');
      if (m) sure += Number(m[1]);
    }
    if (!arac) continue;
    const [grup] = aracBilgisi(arac.ad);
    if (grup === 'okudu') okunan.add(arac.ozet);
    else if (grup === 'yazdi') yazilan.add(arac.ozet);
    else if (grup in say) say[grup]++;
    if (arac.durum === 'hata') hata++;
  }
  return [
    yazilan.size && `${yazilan.size} dosya değiştirdi`,
    okunan.size && `${okunan.size} dosya okudu`,
    say.aradi && `${say.aradi} arama`,
    say.komut && `${say.komut} komut`,
    say.web && `${say.web} web sayfası`,
    say.tarayici && `${say.tarayici} tarayıcı adımı`,
    say.baglanti && `${say.baglanti} bağlı araç`,
    say.yardimci && `${say.yardimci} yardımcı ajan`,
    hata && `${hata} adım hata verdi`,
    sureYaz(sure),
  ].filter(Boolean).join(' · ');
}

// Eski kayıtlarda cevabın kendisinde model yoktur; aynı turdaki "GPT ile çalışıyor (gpt-…)." satırı gerçek modeli söyler.
const CALISIYOR = /^(\S+) ile çalışıyor \(([^)]{1,80})\)\.?$/u;

/** Sıralı olayları turlara böler: her tur operatör mesajıyla başlar. */
export function turlaraBol(olaylar, icMi) {
  const turlar = [];
  let tur;
  olaylar.forEach((olay, sira) => {
    if (!tur || olay.tur === 'operator') turlar.push(tur = { anahtar: olay.id || String(sira), adimlar: [], cevaplar: [], model: undefined });
    if (olay.tur === 'operator') return;
    const eski = olay.tur === 'metin' && CALISIYOR.exec((olay.metin || '').trim());
    if (eski) tur.model = eski[2];
    if (icMi(olay)) tur.adimlar.push(sira);
    else if (olay.tur === 'metin') tur.cevaplar.push({ sira, kim: { model: olay.model || (olay.ajan ? '' : tur.model), efor: olay.efor, ajan: olay.ajan, yardimci: olay.yardimci } });
  });
  return turlar;
}
