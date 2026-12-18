import { open, realpath, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { telefonPilotKur, type MobilIs } from './telefon-pilot.ts';

const projeArg=process.env.ALICE_TELEFON_PROJE?.trim();
const koken=process.env.ALICE_TELEFON_KOKEN?.trim();
const port=Number(process.env.ALICE_TELEFON_PORT || '4755');
if(!projeArg || !koken || !path.isAbsolute(projeArg) || !Number.isInteger(port) || port<1024 || port>65535)
  throw new Error('ALICE_TELEFON_PROJE, ALICE_TELEFON_KOKEN ve geçerli yerel port gerekli.');
const proje=await realpath(projeArg);
if(path.parse(proje).root===proje || !(await stat(proje)).isDirectory())throw new Error('Tek bir proje klasörü seçin.');
const data=path.resolve('data');
mkdirSync(data,{recursive:true});
const adaylar:Record<MobilIs,readonly string[]>={benioku:['README.md'],yolharitasi:['docs/YOL-HARITASI.md']};
async function saltOku(tur:MobilIs){
  const tahmin=path.resolve(proje,...adaylar[tur]);
  const gercek=await realpath(tahmin);
  // Only the actual expected document: do not follow a symlink to another file.
  const normal=(p:string)=>process.platform==='win32'?p.toLowerCase():p;
  if(normal(tahmin)!==normal(gercek))throw new Error('Bağlantı hedefi kabul edilmez.');
  const dosya=await open(gercek,'r');
  try{
    const info=await dosya.stat();
    if(!info.isFile() || info.size>128*1024)throw new Error('Pilot yalnızca 128 KiB altı belgeleri inceler.');
    const sinir=Buffer.alloc(info.size+1);
    let toplam=0;
    while(toplam<sinir.length){
      const {bytesRead}=await dosya.read(sinir,toplam,sinir.length-toplam,toplam);
      if(!bytesRead) break;
      toplam+=bytesRead;
    }
    if(toplam!==info.size)throw new Error('Belge okunurken değişti.');
    const buffer=sinir.subarray(0,toplam);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
    // The result contains the chosen filename and evidence, never the file's contents or path.
    return {baslik:adaylar[tur].at(-1)!,satir:text?text.split(/\r?\n/).length-(text.endsWith('\n')?1:0):0,
      sha256:createHash('sha256').update(buffer).digest('hex')};
  }finally{await dosya.close();}
}
const runtime=telefonPilotKur({dosya:path.join(data,'telefon-pilot.sqlite'),koken,cihazAdi:'Nova · Windows PC',calistir:saltOku});
if(process.argv.includes('--eslemeyi-sil')){
  runtime.bagKes();await runtime.app.close();console.log('Telefon eşleştirmesi kaldırıldı.');
}else{
  try {await runtime.app.listen({host:'127.0.0.1',port});}
  catch(err){await runtime.app.close();throw err;}
  const terminal=createInterface({input:process.stdin,output:process.stdout});
  const kod=()=>console.log('Tek kullanımlık kod (5 dakika): '+runtime.kodUret());
  console.log('Nova telefon pilotu hazır. Telefon adresi: '+koken);
  console.log('Yalnızca bu terminalde: kod = yeni kod, iptal = telefon yetkisini kaldır.');
  kod();
  terminal.on('line',line=>{
    if(line.trim()==='kod')kod();
    if(line.trim()==='iptal'){runtime.bagKes();console.log('Telefon yetkisi ve bekleyen kod iptal edildi.');}
  });
  let kapanma=false;
  const kapat=()=>{if(kapanma)return; kapanma=true;terminal.close();void runtime.app.close();};
  terminal.on('SIGINT',kapat);
  process.on('SIGINT',kapat);process.on('SIGTERM',kapat);
}
