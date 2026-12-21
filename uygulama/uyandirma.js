'use strict';
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const yalniz = ({ arka = false, oturum = false } = {}) => ({ arka: arka === true, oturum: arka === true && oturum === true });
function tercihOku(dosya) {
  try { return yalniz(JSON.parse(fs.readFileSync(dosya, 'utf8'))); }
  catch { return yalniz(); }
}
function tercihYaz(dosya, deger) {
  const tmp = dosya + '.' + randomUUID() + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(yalniz(deger)), { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, dosya); }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}
// First launch keeps openAtLogin off until the operator explicitly enables it or confirms.
function ilkWindowsTercihiniKur(dosya, loginAyarla, { oturumOnayli = false } = {}) {
  try { return yalniz(JSON.parse(fs.readFileSync(dosya, 'utf8'))); }
  catch (err) { if (err?.code !== 'ENOENT') return yalniz(); }
  const varsayilan = { arka: false, oturum: false };
  if (oturumOnayli) {
    let loginKaydedildi = false;
    try {
      fs.mkdirSync(path.dirname(dosya), { recursive: true });
      loginAyarla(true);
      loginKaydedildi = true;
      const onayli = { arka: true, oturum: true };
      tercihYaz(dosya, onayli);
      return onayli;
    } catch {
      if (loginKaydedildi) { try { loginAyarla(false); } catch {} }
      return yalniz();
    }
  }
  try {
    fs.mkdirSync(path.dirname(dosya), { recursive: true });
    tercihYaz(dosya, varsayilan);
  } catch {}
  return varsayilan;
}

function komutDogrula(istek, simdi) {
  if (!istek || typeof istek !== 'object' || Array.isArray(istek) || Object.keys(istek).length !== 1)
    throw new Error('Geçersiz uyandırma ayarı');
  const [alan] = Object.keys(istek);
  if (!['arka','oturum'].includes(alan) || typeof istek[alan] !== 'boolean') throw new Error('Geçersiz uyandırma ayarı');
  if (alan === 'oturum' && istek.oturum && !simdi.arka) throw new Error('Önce arka planda uyandırmayı aç.');
  return yalniz({ ...simdi, ...istek });
}
function loginOgeleriOlustur({ orchestra = false, uygulamaDizini, execPath = process.execPath, openAtLogin = false } = {}) {
  return {
    openAtLogin: Boolean(openAtLogin),
    path: execPath,
    // Kurulu uygulamada (Nova.exe) klasör verilmez; electron.exe ise hangi uygulamayı açacağını bilmek ister.
    args: [uygulamaDizini, orchestra && '--orchestra', '--uyandirma-bekle'].filter(Boolean),
  };
}

function uyandirmaAyariniUygulaYordami({ istek, mevcut, dosya, loginAyarla, platform = process.platform, dumanModu = false, durum = 'off' }) {
  if (platform !== 'win32' || dumanModu) throw new Error('Arka plan dinleme yalnız Windows masaüstünde kullanılabilir.');
  const yeni = komutDogrula(istek, mevcut);
  const loginDegisti = yeni.oturum !== mevcut.oturum;
  if (loginDegisti) loginAyarla(yeni.oturum);
  try { tercihYaz(dosya, yeni); }
  catch (err) { if (loginDegisti) loginAyarla(mevcut.oturum); throw err; }
  return { tercih: yeni, yanit: { ...yeni, durum } };
}

function dinleyiciOlustur({ kok, uyandi, durum, spawnFn=spawn, komut=process.env.ORKESTRA_PYTHON || 'python', uyandirmaSozu='nova' }) {
  let cocuk=null, tekrar, deneme=0;
  const durumlar=new Set(['warming','listening','wake','capture-unavailable','model-missing','dependency-missing','speaker-rejected']);
  const durdur=()=>{
    clearTimeout(tekrar); tekrar=undefined; deneme=0;
    const proc=cocuk;cocuk=null;if (!proc) return;
    try { proc.stdin?.end('q'); } catch {}
    try { proc.kill(); } catch {}
  };
  function yenidenDene() {
    // Kulaklık değişimi, uyku dönüşü ve geçici aygıt kilidi. Kalıcı kurulum
    // hatalarında model yüklemeyi tekrar tekrar deneme.
    const gecikme = Math.min(60000, 2000 * 2 ** Math.min(deneme++, 5));
    tekrar=setTimeout(()=>{ tekrar=undefined; baslat(); },gecikme);
    tekrar.unref?.();
    durum('retrying');
  }
  function baslat() {
    if (cocuk || tekrar) return;
    const script=path.join(kok,'scripts','alice_uyandirma_isci.py');
    let proc;
    durum('warming');
    const soz = uyandirmaSozu === 'nova' || uyandirmaSozu === 'both' ? uyandirmaSozu : 'nova';
    const scriptArgs = ['-u', script, '--wake-word', soz];
    try {proc=spawnFn(komut,scriptArgs,{cwd:kok,windowsHide:true,stdio:['pipe','pipe','ignore'],
                                         env:{...process.env,PYTHONIOENCODING:'utf-8',HF_HUB_OFFLINE:'1'}});}
    catch {durum('dependency-missing');return;}
    cocuk=proc;
    let buf='',son='warming';
    proc.stdin?.on('error',()=>{});
    proc.stdout?.on('data',part=>{
      if(cocuk!==proc)return;
      buf+=part.toString('utf8');
      if(buf.length>4096){durdur();durum('capture-unavailable');return;}
      const lines=buf.split('\n');buf=lines.pop()||'';
      for(const line of lines){
        if(cocuk!==proc)break;
        let s;try{s=JSON.parse(line).state;}catch{continue;}
        if(!durumlar.has(s))continue;
        if(s==='listening') deneme=0;
        son=s;durum(s);
        if(s==='wake'){durdur();uyandi();break;}
      }
    });
    const bitti=()=>{
      if(cocuk!==proc)return;
      cocuk=null;
      if(!['model-missing','dependency-missing'].includes(son)) yenidenDene();
    };
    proc.once('error',err=>{
      if(cocuk!==proc)return;
      if(err.code==='ENOENT'){son='dependency-missing';durum(son);}
      bitti();
    });
    // close, exit'ten farklı olarak son stdout (wake) satırından sonra gelir.
    proc.once('close',bitti);
  }
  return { baslat, durdur };
}
module.exports = {
  ilkWindowsTercihiniKur,
  tercihOku,
  tercihYaz,
  komutDogrula,
  loginOgeleriOlustur,
  uyandirmaAyariniUygulaYordami,
  dinleyiciOlustur,
};
