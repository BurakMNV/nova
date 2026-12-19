'use strict';

// Masaüstü kabuğunun dili: NOVA_DIL (tr/en) ya da sistemin dili; arayüzdeki public/dil.js ile aynı varsayılan.
const yerel = process.env.NOVA_DIL || Intl.DateTimeFormat().resolvedOptions().locale || '';
const EN = !/^tr\b/i.test(yerel);
const t = (tr, en) => (EN ? en : tr);

module.exports = { EN, t };
