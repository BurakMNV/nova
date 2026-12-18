// npm run test:system — yüklü araçları kullanır. Ücretli oturum veya reklam başlatmaz.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const kok = fileURLToPath(new URL('../',import.meta.url));
const npm = process.env.npm_execpath;
if (!npm) throw new Error('npm run test:system ile başlat.');
const adimlar = [
  ['Türler ve birim testleri',process.execPath,[npm,'run','verify']],
  ['Masaüstü',process.execPath,['--test','uygulama/*.test.js']],
  ['Demo',process.execPath,[npm,'run','build:demo']],
  ['Panel, dokunma ve akıcılık',process.env.ORKESTRA_PYTHON || 'python',['-X','utf8','scripts/panel-test.py']],
];
if(existsSync(new URL('../orkestra-community/package.json',import.meta.url))){
  adimlar.push(['Topluluk',process.execPath,[npm,'--prefix','orkestra-community','run','check']]);
}
const sonuclar=[];
for(const [ad,komut,args] of adimlar){
  if(ad.startsWith('Panel') && !sonuclar.find(r=>r.ad==='Demo')?.ok) {
    sonuclar.push({ad,ok:false,sonuc:'Demo oluşturulamadı'});
    continue;
  }
  console.log('\n'+ad);
  const bas=performance.now();
  const r=spawnSync(komut,args,{cwd:kok,stdio:'inherit',windowsHide:true});
  if(r.error) console.error(r.error.message);
  sonuclar.push({ad,ok:r.status===0,saniye:Math.round((performance.now()-bas)/100)/10});
}
console.table(sonuclar);
if(sonuclar.some(r=>!r.ok)) process.exitCode=1;
