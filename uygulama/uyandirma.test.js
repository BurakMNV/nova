'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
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
test('Sustur yeni süreçte ve arka plan ayarı değişince de korunur', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-mik-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, 'wake.json');
  tercihYaz(f, { arka: true, oturum: true, mikrofon: false });
  assert.equal(ilkWindowsTercihiniKur(f, () => {}).mikrofon, false);
  tercihYaz(f, komutDogrula({ arka: false }, tercihOku(f)));
  assert.equal(tercihOku(f).mikrofon, false);
});
test('startup registration failure is not shown as enabled',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alice-wake-test-'));
 const f=path.join(dir,'wake.json');
 try{
  assert.deepEqual(ilkWindowsTercihiniKur(f,()=>{throw Error('blocked');},{oturumOnayli:true}),{arka:false,oturum:false});
  assert.equal(fs.existsSync(f),false);
 }finally{fs.rmdirSync(dir);}
});

test('first paint is stable and native standby does not expose IPC to a new origin',()=>{
 const m=fs.readFileSync(path.join(__dirname,'main.js'),'utf8');
 assert.match(m,/show: false/);
 assert.match(m,/once\('ready-to-show'/);
 assert.match(m,/if \(tepside\) return;/);
 assert.match(m,/const uyandirmaGoster = [^\n]*\n\s*if \(!panelIpcYetkiliMi/);
 assert.match(m,/const uyandirmaDurumuYaz = [^\n]*\n\s*if \(!panelIpcYetkiliMi/);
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
