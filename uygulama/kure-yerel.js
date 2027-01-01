'use strict';
const path = require('node:path');
const yer = path.join(__dirname, '../.orkestra/kanit-kure/yerel/node_modules/koffi');
require('node:module').registerHooks({
  resolve(ad, baglam, devam) {
    return devam(ad === 'koffi' ? yer : ad, baglam);
  },
});
require('./kure-deneme.js');
