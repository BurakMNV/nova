'use strict';
// İngilizce sözlükte (public/dil-en.js) karşılığı olmayan Türkçe arayüz metinlerini listeler.
// Kullanım: node scripts/dil-eksik.cjs   — çıktıdaki her satır için dil-en.js'e bir çeviri ekle.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const kok = path.resolve(__dirname, '..');
const sayfa = {};
new Function('window', fs.readFileSync(path.join(kok, 'public/dil-en.js'), 'utf8'))(sayfa);
const sozluk = sayfa.NOVA_EN;

// Sözcüklerinin hepsi İngilizce karşılıklarda geçen metin zaten İngilizcedir (kurulum.js'in t(tr, en) dalları gibi).
const ingilizce = new Set(Object.values(sozluk).join(' ').toLowerCase().match(/\p{L}+/gu));
const gorunur = (s) => !(s.toLowerCase().match(/\p{L}+/gu) || []).every((k) => ingilizce.has(k))
  && /\p{L}/u.test(s) && !/^[a-z0-9_\-./:#?=&%]+$/.test(s)
  && (/[çğıöşüÇĞİÖŞÜ]/.test(s) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+( [\p{L}\p{N}.,:;!?…()’-]+)*$/u.test(s));
const eksik = new Map();
const bak = (ham, dosya) => {
  const s = ham.replace(/\s+/g, ' ').trim();
  if (s.length >= 2 && s.length <= 260 && gorunur(s) && !(s in sozluk) && !eksik.has(s)) eksik.set(s, dosya);
};

const klasor = path.join(kok, 'public');
for (const ad of fs.readdirSync(klasor).filter((f) => f.endsWith('.js') && !f.startsWith('dil'))) {
  const kaynak = ts.createSourceFile(ad, fs.readFileSync(path.join(klasor, ad), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  (function gez(d) {
    if (ts.isStringLiteral(d) || ts.isNoSubstitutionTemplateLiteral(d)) {
      if (!(ts.isPropertyAssignment(d.parent) && d.parent.name === d)) bak(d.text, ad);
    } else if (ts.isTemplateExpression(d)) {
      bak(d.templateSpans.reduce((s, sp, i) => s + `{${i}}` + sp.literal.text, d.head.text), ad);
    }
    ts.forEachChild(d, gez);
  })(kaynak);
}
const html = fs.readFileSync(path.join(klasor, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
for (const m of html.matchAll(/>([^<>]+)</g)) bak(m[1], 'index.html');
for (const m of html.matchAll(/\b(?:title|aria-label|placeholder|alt)="([^"]+)"/g)) bak(m[1], 'index.html');

for (const [s, dosya] of eksik) console.log(`${dosya}\t${s}`);
console.error(`${eksik.size} metin sözlükte yok (bir kısmı kod içi anahtar ya da özel ad olabilir).`);
