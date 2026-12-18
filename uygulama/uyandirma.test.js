'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const {
  ilkWindowsTercihiniKur,
  tercihOku,
  tercihYaz,
  komutDogrula,
  loginOgeleriOlustur,
  uyandirmaAyariniUygulaYordami,
  dinleyiciOlustur,
} = require('./uyandirma.js');
test('new Windows profiles keep openAtLogin off by default unless confirmed; saved choices are preserved',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alice-wake-test-'));
 const f=path.join(dir,'wake.json'), calls=[];
 try{
  assert.deepEqual(tercihOku(f),{arka:false,oturum:false});
  assert.deepEqual(ilkWindowsTercihiniKur(f,v=>calls.push(v)),{arka:false,oturum:false});
  assert.deepEqual(calls,[]);
  fs.unlinkSync(f);
  assert.deepEqual(ilkWindowsTercihiniKur(f,v=>calls.push(v),{oturumOnayli:true}),{arka:true,oturum:true});
  assert.deepEqual(tercihOku(f),{arka:true,oturum:true});
  tercihYaz(f,komutDogrula({oturum:false},tercihOku(f)));
  assert.deepEqual(ilkWindowsTercihiniKur(f,v=>calls.push(v)),{arka:true,oturum:false});
  assert.throws(()=>komutDogrula({arka:'1'},tercihOku(f)));
  assert.throws(()=>komutDogrula({arka:true,oturum:true},tercihOku(f)));
  tercihYaz(f,komutDogrula({arka:false},tercihOku(f)));
  assert.deepEqual(ilkWindowsTercihiniKur(f,v=>calls.push(v)),{arka:false,oturum:false});
  assert.throws(()=>komutDogrula({oturum:true},tercihOku(f)));
  fs.writeFileSync(f,'{');
  assert.deepEqual(ilkWindowsTercihiniKur(f,v=>calls.push(v)),{arka:false,oturum:false});
  assert.deepEqual(calls,[true]);
 }finally{
  if(fs.existsSync(f))fs.unlinkSync(f);
  fs.rmdirSync(dir);
 }
});
test('startup registration failure is not shown as enabled',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alice-wake-test-'));
 const f=path.join(dir,'wake.json');
 try{
  assert.deepEqual(ilkWindowsTercihiniKur(f,()=>{throw Error('blocked');},{oturumOnayli:true}),{arka:false,oturum:false});
  assert.equal(fs.existsSync(f),false);
 }finally{fs.rmdirSync(dir);}
});

test('offline listener runs hidden, handles split messages and only wakes once; stopping ignores late events',()=>{
 let wakes=0;
 const procs=[],states=[];
 const listener=dinleyiciOlustur({kok:__dirname,uyandi:()=>wakes++,durum:s=>states.push(s),spawnFn:(cmd,args,opts)=>{
  assert.equal(opts.windowsHide,true);
  assert.equal(opts.env.HF_HUB_OFFLINE,'1');
  assert.equal(args[0],'-u');
  const p=new EventEmitter();p.stdout=new PassThrough();p.stdin=new PassThrough();p.kill=()=>{p.killed=true};
  procs.push(p);return p;
 }});
 listener.baslat();listener.baslat();assert.equal(procs.length,1);
 procs[0].stdout.write('{"state":"liste');
 procs[0].stdout.write('ning"}\n{"state":"wake"}\n{"state":"wake"}\n');
 assert.deepEqual(states,['warming','listening','wake']);assert.equal(wakes,1);assert.equal(procs[0].killed,true);
 listener.baslat();
 listener.durdur();
 procs[1].stdout.write('{"state":"wake"}\n');assert.equal(wakes,1);
});
test('missing microphone/model does not invoke startup',()=>{
 let p,w=0;const seen=[];
 const ret=dinleyiciOlustur({kok:__dirname,uyandi:()=>w++,durum:s=>seen.push(s),spawnFn:()=>{
   p=new EventEmitter();p.stdout=new PassThrough();p.stdin=new PassThrough();p.kill=()=>{};
   return p;
 }});
 ret.baslat();p.stdout.write('{"state":"model-missing"}\n');p.emit('exit',1);
 assert.equal(w,0);assert.deepEqual(seen,['warming','model-missing']);
});
test('first paint is stable and native standby does not expose IPC to a new origin',()=>{
 const m=fs.readFileSync(path.join(__dirname,'main.js'),'utf8');
 assert.match(m,/show: false/);
 assert.match(m,/once\('ready-to-show'/);
 assert.match(m,/if \(tepside\) return;/);
 assert.match(m,/ipcMain\.handle\('orkestra:wake-consume',[\s\S]{0,120}panelIpcYetkiliMi/);
 assert.match(m,/bekleyenUyandirma = 0/);
});

test('late stdout after exit wakes, device loss retries and explicit exit cancels retries', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const procs=[], states=[];
  let wakes=0;
  const listener=dinleyiciOlustur({kok:__dirname,uyandi:()=>wakes++,durum:s=>states.push(s),spawnFn:()=>{
    const p=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),kill(){}});
    procs.push(p);return p;
  }});
  listener.baslat();
  procs[0].emit('exit',0);
  procs[0].stdout.write('{"state":"wake"}\n');
  procs[0].emit('close',0);
  assert.equal(wakes,1);
  listener.baslat();
  procs[1].emit('close',1);
  assert.equal(states.at(-1),'retrying');
  t.mock.timers.tick(2000);
  assert.equal(procs.length,3);
  procs[2].emit('close',1);
  listener.durdur();
  t.mock.timers.tick(60000);
  assert.equal(procs.length,3);
});

test('Nova arka plan dinleme ayarla({arka:true}) ve oturum açılışı Nova ile çakışmadan çalışır', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-wake-test-'));
  const novaDosya = path.join(dir, 'nova-uyandirma.json');
  const aliceDosya = path.join(dir, 'alice-uyandirma.json');
  // Windows setLoginItemSettings aynı exe için args ile kayıtları ayırt eder.
  const loginKayitlari = new Map();
  const sahteSetLoginItemSettings = (ayar) => {
    const anahtar = `${ayar.path}::${(ayar.args || []).join(' ')}`;
    if (ayar.openAtLogin) loginKayitlari.set(anahtar, ayar);
    else loginKayitlari.delete(anahtar);
  };
  try {
    let novaTercih = ilkWindowsTercihiniKur(novaDosya, (acik) => sahteSetLoginItemSettings(
      loginOgeleriOlustur({ orchestra: true, uygulamaDizini: __dirname, execPath: 'C:\\app\\electron.exe', openAtLogin: acik }),
    ));
    let aliceTercih = ilkWindowsTercihiniKur(aliceDosya, (acik) => sahteSetLoginItemSettings(
      loginOgeleriOlustur({ orchestra: false, uygulamaDizini: __dirname, execPath: 'C:\\app\\electron.exe', openAtLogin: acik }),
    ));
    // İlk açılışta ikisi de kapalı başlar.
    assert.deepEqual(novaTercih, { arka: false, oturum: false });
    assert.deepEqual(aliceTercih, { arka: false, oturum: false });
    assert.equal(loginKayitlari.size, 0);

    const novaLogin = (acik) => sahteSetLoginItemSettings(
      loginOgeleriOlustur({ orchestra: true, uygulamaDizini: __dirname, execPath: 'C:\\app\\electron.exe', openAtLogin: acik }),
    );
    const aliceLogin = (acik) => sahteSetLoginItemSettings(
      loginOgeleriOlustur({ orchestra: false, uygulamaDizini: __dirname, execPath: 'C:\\app\\electron.exe', openAtLogin: acik }),
    );

    // Nova arka ve oturum açılır — hata atmaz ve --orchestra içeren ayrı giriş öğesi yazar.
    novaTercih = uyandirmaAyariniUygulaYordami({
      istek: { arka: true }, mevcut: novaTercih, dosya: novaDosya, loginAyarla: novaLogin, platform: 'win32',
    }).tercih;
    assert.deepEqual(novaTercih, { arka: true, oturum: false });
    assert.deepEqual(tercihOku(novaDosya), { arka: true, oturum: false });

    novaTercih = uyandirmaAyariniUygulaYordami({
      istek: { oturum: true }, mevcut: novaTercih, dosya: novaDosya, loginAyarla: novaLogin, platform: 'win32',
    }).tercih;
    assert.deepEqual(novaTercih, { arka: true, oturum: true });
    assert.deepEqual(tercihOku(novaDosya), { arka: true, oturum: true });

    // Nova de açılır — ikisi birden kayıtlıdır.
    aliceTercih = uyandirmaAyariniUygulaYordami({
      istek: { arka: true }, mevcut: aliceTercih, dosya: aliceDosya, loginAyarla: aliceLogin, platform: 'win32',
    }).tercih;
    aliceTercih = uyandirmaAyariniUygulaYordami({
      istek: { oturum: true }, mevcut: aliceTercih, dosya: aliceDosya, loginAyarla: aliceLogin, platform: 'win32',
    }).tercih;
    assert.equal(loginKayitlari.size, 2);

    const kayitlar = [...loginKayitlari.values()];
    const novaKayit = kayitlar.find((k) => k.args.includes('--orchestra'));
    const aliceKayit = kayitlar.find((k) => !k.args.includes('--orchestra'));
    assert.deepEqual(novaKayit.args, [__dirname, '--orchestra', '--uyandirma-bekle']);
    assert.deepEqual(aliceKayit.args, [__dirname, '--uyandirma-bekle']);

    // Nova kapatılınca Nova giriş öğesi silinmez.
    aliceTercih = uyandirmaAyariniUygulaYordami({
      istek: { oturum: false }, mevcut: aliceTercih, dosya: aliceDosya, loginAyarla: aliceLogin, platform: 'win32',
    }).tercih;
    assert.equal(loginKayitlari.size, 1);
    assert.ok([...loginKayitlari.values()][0].args.includes('--orchestra'));

    // Nova kapatılınca hepsi temizlenir.
    novaTercih = uyandirmaAyariniUygulaYordami({
      istek: { arka: false }, mevcut: novaTercih, dosya: novaDosya, loginAyarla: novaLogin, platform: 'win32',
    }).tercih;
    assert.deepEqual(novaTercih, { arka: false, oturum: false });
    assert.equal(loginKayitlari.size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dinleyiciOlustur varsayılan ve Nova için --wake-word nova ile işçiyi başlatır', () => {
  const cagrilanArglar = [];
  const spawnFn = (_cmd, args) => {
    cagrilanArglar.push(args);
    return Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill() {} });
  };
  const novaDinle = dinleyiciOlustur({ kok: __dirname, uyandirmaSozu: 'nova', uyandi: () => {}, durum: () => {}, spawnFn });
  const varsayilanDinle = dinleyiciOlustur({ kok: __dirname, uyandi: () => {}, durum: () => {}, spawnFn });
  novaDinle.baslat();
  varsayilanDinle.baslat();
  novaDinle.durdur();
  varsayilanDinle.durdur();

  assert.equal(cagrilanArglar.length, 2);
  assert.deepEqual(cagrilanArglar[0].slice(-2), ['--wake-word', 'nova']);
  assert.deepEqual(cagrilanArglar[1].slice(-2), ['--wake-word', 'nova']);
});
