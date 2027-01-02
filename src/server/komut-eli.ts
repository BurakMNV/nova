import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export type KomutKarari = { tur: 'serbest' } | { tur: 'onay'; neden: string } | { tur: 'yasak'; neden: string };
type Secenek = { signal?: AbortSignal; sureMs?: number };
type Sonuc = { ok: boolean; cikti: string; hata?: string; kesildi: boolean };

const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const betik = fileURLToPath(new URL('../../scripts/komut-incele.ps1', import.meta.url));
const bayraklar = ['-NoLogo', '-NoProfile', '-NonInteractive'];

// Sunucunun anahtarlarını ve betik yükleyen ortam ayarlarını miras bırakma.
function ortam() {
  const env: NodeJS.ProcessEnv = {};
  for (const ad of ['SystemRoot', 'WINDIR', 'SystemDrive', 'ComSpec', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA',
    'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'PUBLIC', 'USERNAME',
    'USERDOMAIN', 'COMPUTERNAME', 'HOMEDRIVE', 'HOMEPATH', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
    'PSModuleAnalysisCachePath']) {
    env[ad] = process.env[ad];
  }
  const yollar = (process.env.PATH ?? '').split(';').filter(yol => /^[a-z]:[\\/]/i.test(yol));
  if (env.APPDATA) yollar.push(path.join(env.APPDATA, 'Spotify'));
  env.PATH = yollar.join(';');
  env.PATHEXT = '.COM;.EXE;.BAT;.CMD';
  return env;
}

type Kayit = { p: number; t: string; v: string; k: string; u?: boolean };
type Yanit = { id: string; hatali: boolean; liste: Kayit[] };
type Dugum = { tur: string; ad: string; ek: string; kurulu: boolean; ust?: Dugum; alt: Dugum[] };

function agac(liste: Kayit[]): Dugum[] {
  const sonuc: Dugum[] = [];
  for (const { p, t, v, k, u } of liste) {
    const ust = sonuc[p];
    if (!ust && (sonuc.length || p !== -1 || t !== 'ScriptBlockAst')) throw Error();
    const dugum = { tur: t, ad: v.toLowerCase(), ek: k, kurulu: u === true, ust, alt: [] };
    ust?.alt.push(dugum);
    sonuc.push(dugum);
  }
  return sonuc;
}

// İşçi yalnız ayrıştırır. Her yanıt tek satır ve istek numarası taşır.
let isci: ReturnType<typeof isciAc> | undefined;
function isciAc() {
  const p = spawn(powershell, [...bayraklar, '-ExecutionPolicy', 'Bypass', '-File', betik], {
    windowsHide: true, env: ortam(), stdio: ['pipe', 'pipe', 'ignore'],
  });
  const bekleyen = new Map<string, (yanit?: Yanit) => void>();
  let sira = 0;
  let bos: NodeJS.Timeout | undefined;
  function kapat() {
    if (isci?.p !== p) return;
    isci = undefined;
    process.off('exit', kapat);
    p.kill();
    p.stdin.destroy();
    p.stdout.destroy();
    for (const bitir of bekleyen.values()) bitir();
    clearTimeout(bos);
  }
  process.once('exit', kapat);
  p.on('error', kapat).on('exit', kapat);
  p.stdin.on('error', kapat);
  p.stdout.on('error', kapat).on('end', kapat);
  createInterface({ input: p.stdout }).on('line', satir => {
    try {
      const yanit: Yanit = JSON.parse(satir);
      // İptal edilen bir isteğin yanıtı daha sonra gelebilir.
      bekleyen.get(yanit.id)?.(yanit);
    } catch { kapat(); }
  });
  p.unref();
  for (const boru of [p.stdin, p.stdout]) (boru as { unref?: () => void }).unref?.();

  function sor(metin: string, { signal, sureMs = 10_000 }: Secenek): Promise<Yanit | undefined> {
    clearTimeout(bos);
    const id = String(++sira);
    return new Promise(coz => {
      const saat = setTimeout(kapat, sureMs);
      const iptal = () => bitir();
      function bitir(yanit?: Yanit) {
        clearTimeout(saat);
        signal?.removeEventListener('abort', iptal);
        bekleyen.delete(id);
        if (!bekleyen.size) bos = setTimeout(kapat, 90_000).unref();
        coz(yanit);
      }
      signal?.addEventListener('abort', iptal, { once: true });
      bekleyen.set(id, bitir);
      p.stdin.write(id + ' ' + Buffer.from(metin).toString('base64') + '\n');
    });
  }
  return { p, sor };
}

const yasak = (neden: string): KomutKarari => ({ tur: 'yasak', neden });
const onay = (neden: string): KomutKarari => ({ tur: 'onay', neden });
const dizi = (adlar: string) => new Set(adlar.split(' '));
const korunan = dizi('system idle registry smss csrss wininit winlogon services lsass lsm svchost ' +
  'dwm explorer fontdrvhost taskhostw conhost msmpeng securityhealthservice audiodg spoolsv sihost ' +
  'shellexperiencehost startmenuexperiencehost searchhost runtimebroker logonui ' +
  'winrshost audiosrv windefend trustedinstaller smartscreen ctfmon wmiprvse dllhost lsaiso winlogonui ' +
  'node electron nova orkestra alice powershell pwsh');
const engelli = dizi('cmdkey get-credential get-storedcredential get-secret get-secretinfo read-host ' +
  'convertfrom-securestring unprotect getnetworkcredential protecteddata dpapi vaultcmd ' +
  'format format-volume diskpart clear-disk initialize-disk new-partition remove-partition resize-partition ' +
  'set-partition set-disk remove-physicaldisk remove-virtualdisk disable-netfirewallrule remove-netfirewallrule ' +
  'disable-windowsoptionalfeature runas sudo gsudo');
const kapatan = dizi('stop-process kill spps taskkill closemainwindow terminate terminateprocess');
const gizli = dizi('credentials credentials.json .credentials.json .ssh .aws .gnupg .npmrc .netrc .git-credentials ' +
  'id_rsa id_ed25519 id_dsa id_ecdsa cookies cookies.sqlite logins.json key4.db key3.db places.sqlite ' +
  'webcachev01.dat history passwords secrets secrets.json .secrets config.json token .pypirc .dockerconfigjson ' +
  'ntds.dit vault.dat keychain keychain-db');
const ortamYolu = dizi('home env:userprofile env:appdata env:localappdata env:temp env:tmp env:windir env:systemroot env:programfiles');

function gizliMi(deger: string) {
  const ham = deger.normalize('NFKC').replaceAll('`', '').replaceAll('/', '\\');
  const yol = path.win32.normalize(ham).toLowerCase().replace(/^[a-z]:/, '');
  const parcalar = yol.split('\\').map(s => s.trimEnd().replace(/[. ]+$/, '').split(':')[0]!);
  return parcalar.some((s, i) => gizli.has(s) || s.startsWith('.env') || s === 'login data' || s === 'local state'
    || s === 'web data' || s === 'user data' || s === 'firefox' && parcalar[i + 1] === 'profiles'
    || (s === 'sam' || s === 'security') && (parcalar[i - 1] === 'config' || /^hk(lm|cu):/i.test(ham))
    || /password|parola|passwd|productkey|access[_-]?token|apikey|secretkey/.test(s)
    || s.endsWith('.pem') || s.endsWith('.pfx') || s.endsWith('.key') || s.endsWith('.ppk'))
    || /(?:^|[^a-z0-9])(?:\.env|credentials|id_rsa|config\.json|data\\token|cookies|login data|private[_-]?key|api[_-]?key|password|secret|access[_-]?token)(?:$|[^a-z0-9])/.test(yol)
    || yol.includes('env:') && !ortamYolu.has(yol.split('\\')[0]!.replace(/^\$/, ''))
    || yol.endsWith('_key') || yol.endsWith('_token') || yol.endsWith('_secret');
}

function taban(ad: string) {
  return path.win32.basename(ad).replace(/\.(exe|com)$/, '');
}

// Sabit birleştirmeler de yasak taramasına girer. Dinamik ifadeleri çözmek için çalıştırma.
function sabit(d: Dugum): string | undefined {
  if (d.tur === 'StringConstantExpressionAst') return d.ad;
  if (d.tur === 'BinaryExpressionAst' && d.ad === 'plus' && d.alt.length === 2) {
    const sol = sabit(d.alt[0]!);
    const sag = sabit(d.alt[1]!);
    if (sol !== undefined && sag !== undefined) return sol + sag;
  }
  return undefined;
}

function yasakNedeni(agac: Dugum[]): string | undefined {
  const adlar = new Set<string>();
  for (const d of agac) {
    const birlesim = sabit(d);
    // Örneğin -f işlecinin AST adı Format, disk komutu değil.
    if (!d.ad || (d.tur === 'BinaryExpressionAst' && birlesim === undefined)) continue;
    const deger = birlesim ?? d.ad;
    if (gizliMi(deger) || deger.includes('protecteddata') || deger.includes('cryptunprotectdata')) {
      return 'Gizli bilgi veya Nova izin dosyası korunuyor.';
    }
    if (d.tur === 'CommandParameterAst') continue;
    adlar.add(taban(deger));
    for (const parca of deger.split(/[\s"'=;|,]+/)) adlar.add(taban(parca).replace(/^[-/]+/, ''));
  }
  const varMi = (...ad: string[]) => ad.some(a => adlar.has(a));
  for (const ad of adlar) {
    if (engelli.has(ad)) return 'Kimlik bilgisi, yetki yükseltme veya disk ve güvenlik işlemi engellendi.';
  }
  if (varMi('set-mppreference', 'add-mppreference', 'remove-mppreference', 'set-netfirewallprofile',
    'disable-netfirewallprofile', 'set-netfirewallrule', 'disableantispyware', 'disablerealtimemonitoring',
    'enablelua', 'consentpromptbehavioradmin', 'filteradministratortoken', 'disableuac', 'enablefirewall')
    || varMi('netsh') && varMi('advfirewall', 'firewall') && varMi('set', 'off', 'disable', 'reset', 'delete')
    || varMi('windefend', 'mpssvc', 'securityhealthservice', 'wscsvc', 'sense') &&
       varMi('stop-service', 'set-service', 'stop', 'config', 'delete', 'spsv')
    || varMi('netsh') && varMi('wlan') && varMi('clear')) return 'Windows güvenlik ayarları korunuyor.';
  if ([...adlar].some(a => kapatan.has(a))) {
    if ([...adlar].some(a => korunan.has(a)) || varMi(String(process.pid), '0', '4', 'secure system', 'memory compression')
      || agac.some(d => d.tur === degisken && d.ad === 'pid')) {
      return 'Sistem süreçleri ve Nova kapatılamaz.';
    }
  }
  return undefined;
}

// Yalnız bildiğimiz Windows komutları. Fiil tek başına güvence vermez
// (Get-Credential, Format-Volume, üçüncü taraf modüller vb.).
const okuma = new Map<string, Set<string>>();
function izin(adlar: string, parametreler = '') {
  const izinler = dizi(parametreler + ' erroraction ea warningaction wa verbose');
  for (const ad of adlar.split(' ')) okuma.set(ad, izinler);
}
const yol = 'path literalpath';
izin('get-childitem', yol + ' filter include exclude recurse depth force name file directory hidden attributes readonly system');
izin('get-item', yol + ' force');
izin('get-itemproperty get-itempropertyvalue', yol + ' name force');
izin('get-content', yol + ' totalcount first head last tail readcount raw encoding delimiter');
izin('test-path', yol + ' pathtype isvalid newerthan olderthan');
izin('get-filehash', yol + ' algorithm');
izin('get-acl', yol + ' owner group');
izin('set-location', yol);
izin('resolve-path', yol + ' relative');
izin('join-path', 'path childpath resolve');
izin('split-path', yol + ' parent leaf qualifier noqualifier isabsolute resolve');
izin('select-string', yol + ' pattern inputobject casesensitive simplematch quiet list notmatch allmatches encoding context');
izin('format-hex', yol + ' inputobject encoding raw');
izin('get-process', 'name id fileversioninfo module includeusername');
izin('get-service', 'name displayname dependentservices requiredservices include exclude');
izin('get-date', 'date displayhint format uformat year month day hour minute second millisecond');
izin('get-location get-psdrive get-psprovider get-timezone get-uptime get-host get-culture get-uiculture', 'name psprovider listavailable id');
izin('get-clipboard', 'format textformat raw');
izin('get-counter', 'counter listset sampleinterval maxsamples');
izin('get-computerinfo', 'property');
izin('get-winsystemlocale get-winuserlanguagelist get-winhomelocation get-windefaultinputmethodoverride');
izin('get-pnpdevice', 'class friendlyname instanceid presentonly status');
izin('get-pnpdeviceproperty', 'instanceid keyname');
izin('get-mpcomputerstatus get-mpthreat get-mpthreatdetection');
izin('get-cimclass', 'classname namespace methodname propertyname qualifiername');
izin('get-smbshare get-smbconnection', 'name sharename special temporary');
izin('get-member', 'name membertype view force static inputobject');
izin('get-random', 'minimum maximum count inputobject');
izin('get-help', 'name examples full detailed parameter category');
izin('get-startapps get-hotfix get-localuser get-localgroup get-printer get-printerdriver get-scheduledtask get-scheduledtaskinfo',
  'name id description taskname taskpath');
izin('get-appxpackage', 'name allusers packagetypefilter');
izin('get-eventlog', 'logname list newest source entrytype after before message instanceid index');
izin('get-winevent', 'logname listlog listprovider maxevents oldest filterhashtable filterxpath force');
izin('get-command get-alias', 'name verb noun commandtype module all definition syntax');
izin('get-module', 'name listavailable all');
izin('get-executionpolicy', 'list scope');
izin('get-ciminstance get-wmiobject', 'classname class namespace property filter query keyonly shallow operationtimeoutsec list');
izin('get-netadapter get-netadapterstatistics get-netadapterhardwareinfo', 'name interfacedescription includehidden physical');
izin('get-netipconfiguration get-netipaddress get-netipinterface get-netconnectionprofile get-netroute get-netneighbor ' +
  'get-dnsclient get-dnsclientserveraddress get-dnsclientcache',
  'name interfacealias interfaceindex addressfamily detailed all ipaddress prefixorigin suffixorigin connectionstate destinationprefix');
izin('get-nettcpconnection get-netudpendpoint', 'localaddress localport remoteaddress remoteport state owningprocess');
izin('get-netfirewallprofile get-netfirewallrule', 'name displayname enabled direction action');
izin('get-volume', 'driveletter filesystemlabel path');
izin('get-disk get-partition get-physicaldisk get-virtualdisk get-storagepool', 'number disknumber partitionnumber driveletter friendlyname');
izin('test-connection', 'computername count quiet delay buffersize timetolive');
izin('test-netconnection', 'computername port commonport informationlevel traceroute hops');
izin('resolve-dnsname', 'name type server dnsonly quicktimeout cacheonly nohostsfile');
izin('measure-object', 'property sum average maximum minimum line word character ignorewhitespace');
izin('measure-command', 'expression');
izin('select-object', 'property expandproperty first last skip skiplast index unique excludeproperty wait');
izin('where-object', 'property value eq ne gt ge lt le like notlike match notmatch contains notcontains in notin filterscript');
izin('sort-object', 'property descending ascending unique casesensitive culture');
izin('group-object', 'property ashashtable asstring noelement casesensitive culture');
izin('compare-object', 'referenceobject differenceobject property syncwindow casesensitive includeequal excludedifferent passthru');
izin('foreach-object', 'process begin end');
izin('format-table format-list format-wide format-custom', 'property autosize wrap hidetableheaders groupby column depth view force');
izin('convertto-json', 'inputobject depth compress');
izin('convertfrom-json', 'inputobject');
izin('convertto-csv convertfrom-csv', 'inputobject delimiter useculture notypeinformation header');
izin('convertfrom-stringdata', 'stringdata');
izin('out-string', 'width stream');
izin('write-output', 'inputobject noenumerate');
izin('write-host', 'object nonewline separator foregroundcolor backgroundcolor');

const filtreler = dizi('measure-object select-object where-object sort-object group-object compare-object foreach-object get-member ' +
  'format-table format-list format-wide format-custom format-hex out-string write-output write-host select-string ' +
  'convertto-json convertfrom-json convertto-csv convertfrom-csv convertfrom-stringdata');
const blokAlan = dizi('where-object foreach-object select-object sort-object group-object measure-command ' +
  'format-table format-list format-wide format-custom compare-object');
const agSorgusu = dizi('test-connection test-netconnection resolve-dnsname ping ping.exe');
const acan = dizi('start-process invoke-item explorer explorer.exe');
const uygulama = dizi('notepad calc calculator mspaint write wordpad explorer spotify chrome msedge firefox code ' +
  'winword excel powerpnt outlook onenote teams ms-teams discord slack steam vlc snippingtool taskmgr ' +
  'notepad++ brave opera thunderbird zoom telegram whatsapp obs64 devenv paintdotnet winamp wmplayer ' +
  'magnify charmap winver msinfo32 resmon perfmon dxdiag osk photos acrobat acrord32');
const metin = 'StringConstantExpressionAst';
const sayi = 'ConstantExpressionAst';
const degisken = 'VariableExpressionAst';
const blok = 'ScriptBlockExpressionAst';
const param = 'CommandParameterAst';
const islem = 'CommandAst';
const duz = (d: Dugum) => d.tur === metin || d.tur === sayi;
const yolKomutu = dizi('get-childitem get-item get-content get-itemproperty get-itempropertyvalue test-path get-volume ' +
  'set-location get-filehash get-acl join-path split-path resolve-path select-string format-hex');
const kayitKomutu = dizi('get-childitem get-item get-itemproperty get-itempropertyvalue test-path');
const duyarliAlanlar = dizi('startinfo environment environmentvariables privatekey credential getnetworkcredential ' +
  'psobject psbase psadapted psextended psscriptroot');

function yerelYol(d: Dugum, kalip = false, kayit = false): boolean {
  if (d.tur === 'ExpandableStringExpressionAst') {
    if (d.alt.length !== 1 || d.alt[0]!.tur !== degisken || !ortamYolu.has(d.alt[0]!.ad)) return false;
    if (!d.ad.startsWith('$' + d.alt[0]!.ad + '\\') && !d.ad.startsWith('$' + d.alt[0]!.ad + '/')) return false;
  } else if (d.tur === degisken) return ortamYolu.has(d.ad);
  else if (d.tur !== metin) return false;
  const yol = d.ad.replaceAll('/', '\\').replace(/^\$env:[a-z]+/, '~');
  if (kayit && /^hk(?:cu|lm):\\/.test(yol)) {
    return !/[*?[\]~%:\x00-\x1f\x60]/.test(yol.slice(5)) && !yol.includes('..');
  }
  if (!yol || yol.startsWith('\\\\') || yol.replace(/^[a-z]:/, '').includes(':')) return false;
  return !/["\x00-\x1f%\x60]/.test(yol) && (kalip || !/[*?[\]~]/.test(yol.replace(/^~\\/, '')));
}

function klasor(ad: string): boolean {
  const yol = ad.replaceAll('/', '\\');
  if (!/^(?:[a-z]:\\|\.\\|~\\|\$|\\)/.test(yol) || yol.includes('..\\') || /[;,]/.test(yol)) return false;
  // Uzantısız program adına da Windows otomatik olarak .exe ekleyebilir.
  const son = path.win32.basename(yol.trimEnd());
  return !path.win32.extname(son) && !yorumlayici.has(son);
}

const yorumlayici = dizi('cmd powershell powershell_ise pwsh mshta rundll32 wscript cscript regsvr32 msiexec ' +
  'bash sh wsl python pythonw py node java javaw dotnet perl ruby reg installutil msbuild certutil bitsadmin control mmc ' +
  'wt windowsterminal conhost terminal git-bash mintty nu php lua deno bun msdt cmstp regedit schtasks forfiles');
const belgeler = dizi('txt md log csv pdf rtf doc docx odt xls xlsx ods ppt pptx odp ' +
  'jpg jpeg png gif webp bmp tif tiff heic avif mp4 mkv mov avi webm wmv m4v mp3 wav m4a ogg flac aac wma');

function ac(d: Dugum, args: Dugum[]): boolean {
  if (args[0]?.tur === param && (d.ad === 'start-process' && args[0].ad === 'filepath'
    || d.ad === 'invoke-item' && ['path', 'literalpath'].includes(args[0].ad))) args = args.slice(1);
  const hedef = args[0];
  if (!hedef || args.length !== 1 || /^[\s/-]/.test(hedef.ad) || /[",\x00-\x1f]/.test(hedef.ad)) return false;
  if (hedef.tur === metin) {
    const ad = hedef.ad.replace(/\.exe$/, '');
    if (yorumlayici.has(ad) || /^(pythonw?|pwsh|powershell|node|ruby|perl|php)[\d.]+$/.test(ad)) return false;
    if (uygulama.has(ad) || hedef.kurulu || /^ms-settings:[a-z0-9-]*$/.test(hedef.ad)) return true;
    if (hedef.ad.startsWith('https://') && !/[\s\\]/.test(hedef.ad)) {
      try {
        const url = new URL(hedef.ad);
        return !!url.hostname && !url.username && !url.password;
      } catch { return false; }
    }
  }
  if (!yerelYol(hedef)) return false;
  if (hedef.ad === '.' || hedef.ad === '..') return true;
  if (/[. ](?:[\\/]|$)/.test(hedef.ad.replace(/^\.[\\/]/, ''))) return false;
  const uzanti = path.win32.extname(hedef.ad);
  return uzanti ? belgeler.has(uzanti.slice(1)) : klasor(hedef.ad);
}

function surecAdi(d: Dugum | undefined): boolean {
  if (!d || d.tur !== islem) return false;
  const args = d.alt.slice(1);
  const son = args.at(-1);
  const bayrak = args.at(-2);
  if (bayrak?.tur === param && ['ea', 'erroraction'].includes(bayrak.ad) && son?.tur === metin
    && ['silentlycontinue', 'stop', 'continue', 'ignore'].includes(son.ad)) args.splice(-2);
  const [ilk, ikinci] = args;
  const ad = ilk?.tur === param && ilk.ad === 'name' && args.length === 2 ? ikinci
    : d.ad === 'get-process' && args.length === 1 ? ilk : undefined;
  return ad?.tur === metin && /^[a-z][a-z0-9_.-]*$/.test(ad.ad) && !korunan.has(taban(ad.ad));
}

function tekIfade(d?: Dugum) {
  while (d && ['ParenExpressionAst', 'CommandExpressionAst', 'PipelineAst'].includes(d.tur) && d.alt.length === 1) d = d.alt[0];
  return d;
}

function yalnizSurec(d?: Dugum): boolean {
  const komut = tekIfade(d);
  return komut?.ad === 'get-process' && surecAdi(komut);
}

// Döngünün sonraki turunda daha aşağıdaki bir atama bile hedefi değiştirebilir.
type Atanan = Map<string, Dugum | undefined>;
function tekAtamalar(agac: Dugum[]): Set<Dugum> {
  const aday = new Map<string, Dugum | undefined>();
  for (const d of agac) {
    if (d.tur !== 'AssignmentStatementAst' && d.tur !== 'ForEachStatementAst') continue;
    const ad = d.alt[0]?.ad;
    if (!ad) continue;
    const dogrudan = d.tur === 'AssignmentStatementAst' && d.ust?.ust?.tur === 'ScriptBlockAst' && !d.ust.ust.ust;
    aday.set(ad, dogrudan && !aday.has(ad) ? d : undefined);
  }
  return new Set([...aday.values()].filter((d): d is Dugum => !!d));
}

function nazikKapat(d: Dugum, atanan: Atanan): boolean {
  const [hedef, uye] = d.alt;
  if (d.ek !== 'False' || d.alt.length !== 2 || uye?.tur !== metin || uye.ad !== 'closemainwindow') return false;
  if (yalnizSurec(hedef)) return true;
  if (hedef?.tur !== degisken) return false;
  if (yalnizSurec(atanan.get(hedef.ad))) return true;
  if (hedef.ad !== '_' && hedef.ad !== 'psitem') return false;
  let komut = d.ust;
  while (komut && komut.tur !== islem) komut = komut.ust;
  return !!komut && komut.ad === 'foreach-object'
    && komut.ust?.alt[1] === komut && yalnizSurec(komut.ust.alt[0]);
}

function netshGoster(parcalar: string[]): boolean {
  const i = parcalar.indexOf('show');
  if (i < 1 || i === parcalar.length - 1) return false;
  const baglam = parcalar.slice(0, i).join(' ');
  if (!/^(wlan|lan|winhttp|http|ipsec|mbn|dnsclient|winsock|advfirewall( firewall| monitor)?|interface( ip| ipv4| ipv6| tcp| udp| portproxy)?)$/.test(baglam)) return false;
  // Yalnız gösterim seçenekleri. key=clear ve kısaltmaları dahil diğer anahtarlar geçmez.
  return parcalar.slice(i + 1).every(a => /^[a-z0-9_.:-]+$/.test(a) && !/^(key|clear|file|set|add|delete|reset|exec)$/.test(a)
    || /^(name|interface|profile|level|store|dir|protocol|status|type|mode|address)=[\p{L}\p{N} _.*:-]+$/u.test(a));
}

function arac(ad: string, args: Dugum[]): boolean {
  if (args.some(a => !duz(a) && (a.tur !== param || a.alt.length))) return false;
  const parcalar = args.map(a => a.tur === param ? '-' + a.ad : a.ad);
  const [ilk = '', ...kalan] = parcalar;
  switch (ad.replace(/\.exe$/, '')) {
    case 'netsh': return netshGoster(parcalar);
    case 'ipconfig':
      return !args.length || args.length === 1 && ['/all', '/displaydns', '/allcompartments', '/?'].includes(ilk);
    case 'tasklist':
      return parcalar.every(a => ['/v', '/fo', '/nh', '/svc', '/fi', '/m', '/apps', 'csv', 'table', 'list'].includes(a)
        || /^[a-z]+ (eq|ne|gt|lt|ge|le) [a-z0-9_.* -]+$/.test(a));
    case 'systeminfo':
      return parcalar.every(a => ['/fo', '/nh', 'csv', 'table', 'list'].includes(a));
    case 'hostname':
    case 'whoami':
      return !args.length;
    case 'ping':
      return parcalar.every(a => ['-n', '-w', '-4', '-6', '-a'].includes(a) || /^[a-z0-9.:][a-z0-9.:-]*$/.test(a));
    case 'winget':
      return ['list', 'search'].includes(ilk) && kalan.every(a =>
        ['--id', '--name', '--query', '--source', '--exact', '-e', '-q', '-s', '--disable-interactivity'].includes(a)
        || /^[\p{L}\p{N}][\p{L}\p{N} _.+-]*$/u.test(a));
    case 'spotify_cli':
      return ['play', 'pause', 'search', 'now-playing', 'status', 'resume', 'next', 'previous'].includes(ilk)
        && kalan.every(a => /^[\p{L}\p{N}][\p{L}\p{N} _.:+'-]*$/u.test(a));
    default: return false;
  }
}

function herOge(d: Dugum, dene: (a: Dugum) => boolean): boolean {
  return d.tur === 'ArrayLiteralAst' ? d.alt.every(a => herOge(a, dene)) : dene(d);
}

function yerelSistemSorgusu(args: Dugum[]): boolean {
  // Uzak oturum, dinamik WQL, ortam dökümü ve kurulum onarımını tetikleyen
  // Win32_Product sorguları salt okuma kapsamına girmez.
  return args.every(a => herOge(a, x => {
    if (x.tur === param || x.tur === sayi) return true;
    if (x.tur !== metin || /environment|win32_product|softwarelicensingservice|\\\\|:|;/.test(x.ad)) return false;
    if (/^select\s/.test(x.ad)) return /^select\s+[\w*,. ]+\s+from\s+\w+(\s+where\s+.+)?$/.test(x.ad);
    return !x.ad.includes('\\') || /^root(\\\w+)+$/.test(x.ad);
  }));
}

/** `Get-ChildItem ... | ForEach-Object { Get-ChildItem $_.FullName }`: yol, hemen soldaki listeden gelir; araya giren süzgeç onu değiştirmiş olamaz. */
function listedekiKlasor(d: Dugum, yol: Dugum): boolean {
  const [nesne, alan] = yol.alt;
  if (yol.tur !== 'MemberExpressionAst' || yol.ek !== 'False' || nesne?.tur !== degisken || !['_', 'psitem'].includes(nesne.ad) || alan?.ad !== 'fullname') return false;
  let ust = d.ust;
  while (ust && ust.tur !== blok) ust = ust.ust;
  const dongu = ust?.ust;
  return dongu?.tur === islem && dongu.ad === 'foreach-object' && dongu.ust?.tur === 'PipelineAst'
    && dongu.ust.alt[1] === dongu && dongu.ust.alt[0]?.tur === islem && dongu.ust.alt[0].ad === 'get-childitem';
}

function bilinenKomut(d: Dugum, atanan: Atanan): boolean {
  if (d.ek !== 'Unknown' || d.alt[0]?.tur !== metin || !d.ad) return false;
  const args = d.alt.slice(1);
  const boru = d.ust?.tur === 'PipelineAst' && d.ust.alt[0] !== d;
  if (d.ad === 'stop-process') {
    return boru ? !args.length && d.ust!.alt.length === 2 && yalnizSurec(d.ust!.alt[0]) : surecAdi(d);
  }
  if (boru && !filtreler.has(d.ad)) return false;
  // Bu iki filtre FileInfo aldığında içeriği kendisi açar. Yolu belirsiz
  // dosyalar yerine yalnız önceden denetlenmiş metin akışını kabul et.
  if (boru && (d.ad === 'select-string' || d.ad === 'format-hex')) {
    const onceki = d.ust!.alt[d.ust!.alt.indexOf(d) - 1];
    if (!onceki || !['get-content', 'out-string', 'convertto-json', 'convertto-csv'].includes(onceki.ad)) return false;
  }
  if (acan.has(d.ad)) return ac(d, args);
  const izinler = okuma.get(d.ad);
  if (!izinler) return arac(d.ad, args);
  if (args.some(a => a.tur === param && (!izinler.has(a.ad) || a.alt.length))) return false;

  // ForEach-Object Delete gibi üye çağıran kısa yazımlar betik bloğu değildir.
  if (d.ad === 'foreach-object') {
    return args.length > 0 && args.every((a, i) => a.tur === blok ||
      a.tur === param && ['process', 'begin', 'end'].includes(a.ad) && args[i + 1]?.tur === blok);
  }
  if (['get-ciminstance', 'get-wmiobject', 'get-cimclass'].includes(d.ad)) return yerelSistemSorgusu(args);
  return args.every((a, i) => {
    if (a.tur === param) return true;
    const onceki = args[i - 1];
    const anahtar = onceki?.tur === param ? onceki.ad : '';
    return herOge(a, x => {
      if (x.tur === sayi) return true;
      if (agSorgusu.has(d.ad)) return x.tur === metin && /^[a-z0-9.:][a-z0-9.:-]*$/.test(x.ad);
      if (['get-command', 'get-module', 'get-alias', 'get-help'].includes(d.ad)) {
        return x.tur === metin && /^[a-z0-9_.?*%-]+$/.test(x.ad);
      }
      if (x.tur === metin && duyarliAlanlar.has(x.ad)) return false;
      if (yolKomutu.has(d.ad)) {
        if (d.ad === 'select-string' && anahtar === 'pattern') return x.tur === metin;
        const kaynak = tekIfade(x.tur === degisken ? atanan.get(x.ad) : x) ?? x;
        // Join-Path bileşenleri de ayrı ayrı yerel yol denetimine girer.
        if (kaynak.tur === islem && kaynak.ad === 'join-path') return true;
        if (d.ad === 'get-childitem' && listedekiKlasor(d, kaynak)) return true;
        return yerelYol(kaynak, d.ad === 'get-childitem', kayitKomutu.has(d.ad));
      }
      if (d.ad === 'get-process' && anahtar === 'id' && x.tur === degisken && x.ad === 'pid') return true;
      if (anahtar === 'expandproperty') return x.tur === metin && /^[\w.-]+$/.test(x.ad);
      if (x.tur === blok) return blokAlan.has(d.ad);
      if (x.tur === 'HashtableAst') return blokAlan.has(d.ad) || anahtar === 'filterhashtable'
        && x.alt.every((alan, j) => j % 2 || ['logname', 'providername', 'id', 'level', 'starttime', 'endtime'].includes(alan.ad));
      // İfadelerin alt düğümlerini de ana döngüde tek tek denetle.
      if (filtreler.has(d.ad) || d.ad === 'get-date') return true;
      return x.tur === metin;
    });
  });
}

const yapilar = dizi('ScriptBlockAst NamedBlockAst PipelineAst CommandExpressionAst ParenExpressionAst ArrayLiteralAst ' +
  'ConstantExpressionAst StatementBlockAst IfStatementAst TryStatementAst CatchClauseAst SubExpressionAst ArrayExpressionAst IndexExpressionAst');
const ikili = dizi('plus minus multiply divide rem format join dotdot and or xor band bor bxor shl shr ' +
  'ieq ine igt ige ilt ile ilike inotlike imatch inotmatch icontains inotcontains iin inotin ireplace isplit ' +
  'ceq cne cgt cge clt cle clike cnotlike cmatch cnotmatch ccontains cnotcontains cin cnotin creplace csplit');
const ozel = dizi('args input home host pwd pid psitem this executioncontext error null true false matches profile ' +
  'lastexitcode pshome psdefaultparametervalues outputencoding psstyle psmoduleautoloadingpreference ' +
  'psmodulepath psscriptroot pscommandpath psboundparameters psdebugcontext ofs');
const sayisalTip = dizi('int int16 int32 int64 long uint16 uint32 uint64 byte sbyte double single float decimal bool boolean');
const metinYontemi = dizi('tostring split trim trimstart trimend substring tolower toupper tolowerinvariant toupperinvariant ' +
  'padleft padright');
const okurYontem = dizi('contains startswith endswith indexof lastindexof equals compareto adddays addhours addminutes ' +
  'addseconds addmilliseconds addmonths addyears addticks tolocaltime touniversaltime toshortdatestring toshorttimestring ' +
  'tolongdatestring tolongtimestring');
const matematik = dizi('abs acos asin atan atan2 ceiling cos cosh exp floor ieeeremainder log log10 max min pow round ' +
  'sign sin sinh sqrt tan tanh truncate bigmul divrem');
const statikMetin = dizi('join concat format isnullorempty isnullorwhitespace compare equals compareordinal');
const tipAdi = (d: Dugum) => d.ad.replace(/^system\./, '');

function metinAlici(hedef: Dugum, atanan: Atanan): boolean {
  const kaynak = tekIfade(hedef.tur === degisken ? atanan.get(hedef.ad) : hedef);
  if (!kaynak) return false;
  switch (kaynak.tur) {
    case metin: case 'ExpandableStringExpressionAst': return true;
    case 'ConvertExpressionAst': return tipAdi(kaynak.alt[0]!) === 'string';
    case 'InvokeMemberExpressionAst': return metinYontemi.has(kaynak.alt[1]?.ad ?? '');
    case islem: return ['get-content', 'out-string', 'convertto-json', 'convertto-csv'].includes(kaynak.ad);
    case 'MemberExpressionAst': {
      const [nesne, alan] = kaynak.alt;
      if (!nesne || !alan || !['name', 'fullname', 'extension', 'processname'].includes(alan.ad)) return false;
      let uretici = tekIfade(nesne);
      if (nesne.tur === degisken && ['_', 'psitem'].includes(nesne.ad)) {
        let filtre = kaynak.ust;
        while (filtre && filtre.tur !== islem) filtre = filtre.ust;
        uretici = filtre && filtre.ust?.alt[1] === filtre ? filtre.ust.alt[0] : undefined;
      }
      return uretici?.tur === islem && ['get-item', 'get-childitem', 'get-process', 'get-service'].includes(uretici.ad);
    }
    default: return false;
  }
}

function sabitUye(d: Dugum, atanan: Atanan): boolean {
  const [hedef, uye] = d.alt;
  if (!hedef || uye?.tur !== metin || duyarliAlanlar.has(uye.ad)) return false;
  const cagri = d.tur === 'InvokeMemberExpressionAst';
  if (d.ek === 'True' && hedef.tur === 'TypeExpressionAst') {
    switch (tipAdi(hedef)) {
      case 'math': return cagri ? matematik.has(uye.ad) : ['pi', 'e'].includes(uye.ad);
      case 'datetime': return !cagri && ['now', 'utcnow', 'today', 'minvalue', 'maxvalue'].includes(uye.ad);
      case 'string': return cagri ? statikMetin.has(uye.ad) : uye.ad === 'empty';
      default: return false;
    }
  }
  if (d.ek !== 'False') return false;
  if (!cagri || metinYontemi.has(uye.ad) || okurYontem.has(uye.ad)) return true;
  // FileInfo.Replace dosya değiştirir. Yalnız metin olduğu bilinen alıcıyı kabul et.
  return uye.ad === 'replace' && metinAlici(hedef, atanan);
}

function blokIzinli(d: Dugum): boolean {
  let ust = d.ust;
  // Hesaplanan sütunda her anahtar/değer çifti ve bloğun içi ayrıca incelenir.
  if (ust?.tur === 'CommandExpressionAst' && ust.ust?.ust?.tur === 'HashtableAst') ust = ust.ust.ust.ust;
  if (ust?.tur === 'ArrayLiteralAst') ust = ust.ust;
  return ust?.tur === islem && blokAlan.has(ust.ad);
}

function yerelDegisken(sol?: Dugum): sol is Dugum {
  return sol?.tur === degisken && /^[a-z][a-z0-9_]*$/.test(sol.ad) && !ozel.has(sol.ad) && !sol.ad.endsWith('preference');
}

function guvenli(d: Dugum, atanan: Atanan, tek: Set<Dugum>): boolean {
  if (yapilar.has(d.tur)) return true;
  switch (d.tur) {
    case islem: return bilinenKomut(d, atanan);
    case param: return !d.alt.length;
    case metin:
    case 'ExpandableStringExpressionAst':
      return !d.ek.endsWith('HereString') && d.ad !== '--%' && d.ad !== '--' && !/^[\\/]{2}/.test(d.ad);
    case 'ForEachStatementAst': {
      const sol = d.alt[0];
      if (!yerelDegisken(sol)) return false;
      atanan.set(sol.ad, undefined);
      return true;
    }
    case 'AssignmentStatementAst': {
      const sol = d.alt[0];
      if (d.ad !== 'equals' || !yerelDegisken(sol)) return false;
      atanan.set(sol.ad, tek.has(d) ? d.alt[1] : undefined);
      return true;
    }
    case degisken:
      return d.ek === 'False' && (atanan.has(d.ad) || ortamYolu.has(d.ad)
        || ['_', 'psitem', 'true', 'false', 'null', 'pid', 'pwd', 'psversiontable', 'matches'].includes(d.ad));
    case 'TypeExpressionAst':
      return d.ust?.alt[0] === d && d.ust.ek === 'True' && ['math', 'datetime', 'string'].includes(tipAdi(d));
    case 'ConvertExpressionAst': return d.alt[0]?.tur === 'TypeConstraintAst';
    case 'TypeConstraintAst':
      if (['pscustomobject', 'ordered'].includes(tipAdi(d))) return d.ust?.tur === 'ConvertExpressionAst' && d.ust.alt[1]?.tur === 'HashtableAst';
      return d.ust?.tur === 'ConvertExpressionAst' && (sayisalTip.has(tipAdi(d)) || ['string', 'datetime'].includes(tipAdi(d)));
    case 'MemberExpressionAst': return sabitUye(d, atanan);
    case 'InvokeMemberExpressionAst': return sabitUye(d, atanan) || nazikKapat(d, atanan);
    case 'BinaryExpressionAst': return ikili.has(d.ad);
    case 'UnaryExpressionAst': return ['not', 'exclaim', 'plus', 'minus', 'join', 'isplit', 'csplit', 'bnot'].includes(d.ad);
    case 'HashtableAst':
      return d.alt.every((a, i) => i % 2 !== 0 || a.tur === metin);
    case blok: return blokIzinli(d);
    default: return false;
  }
}

function onayNedeni(d: Dugum): string {
  if (d.tur === 'FileRedirectionAst' || d.alt.some(a => a.tur === 'FileRedirectionAst')) return 'Komutun çıktısını dosyaya yazar';
  if (d.tur === 'MergingRedirectionAst') return 'Komutun çıktılarını birleştirir';
  if (d.tur === 'FunctionDefinitionAst') return 'Yeni bir komut tanımlar veya mevcut komutu değiştirir';
  if (d.tur === 'AssignmentStatementAst') return 'PowerShell değişkenini veya bir nesneyi değiştirir';
  if (d.tur === 'InvokeMemberExpressionAst') {
    switch (d.alt[1]?.ad) {
      case 'delete': return 'Dosya veya kayıt siler';
      case 'kill': case 'closemainwindow': return 'Çalışan programı kapatır';
      case 'moveto': case 'replace': return 'Dosyayı taşıyabilir veya değiştirebilir';
      case 'downloadstring': case 'uploadstring': return 'İnternete veri gönderebilir';
      case 'writealltext': case 'writeallbytes': return 'Dosyaya yazar';
      default: return 'Bir nesnenin yöntemini çalıştırır';
    }
  }
  if (d.tur !== islem) return 'PowerShell ifadesinin etkisini doğrulayamadım';
  if (d.ek !== 'Unknown' || !d.ad) return 'Betiği veya adı sonradan belirlenen komutu çalıştırır';
  const ad = taban(d.ad);
  const alt = d.alt[1]?.ad;
  if (ad === 'msiexec') return 'Program kurabilir veya kaldırabilir';
  if (acan.has(ad)) {
    if (d.alt.some(a => a.ad.endsWith('.msi'))) return 'Program kurabilir';
    if (d.alt.some(a => yorumlayici.has(taban(a.ad)) || /\.(exe|bat|cmd|ps1|js|vbs|scr|lnk)$/.test(a.ad))) {
      return 'Program veya betik çalıştırır';
    }
    return 'Program, dosya veya bağlantı açar';
  }
  if (agSorgusu.has(ad)) return 'Ağ üzerinden veri gönderebilir';
  if (yorumlayici.has(ad) || /\.(ps1|bat|cmd|vbs|js|exe)$/.test(d.ad)) return 'Program veya betik çalıştırır';
  if (['winget', 'npm', 'pip', 'pip3', 'yarn', 'pnpm', 'choco'].includes(ad)) {
    if (['install', 'i', 'add', 'ci'].includes(alt ?? '')) return 'Program kurar';
    if (['remove', 'uninstall', 'rm'].includes(alt ?? '')) return 'Program kaldırır';
    return 'Paket yöneticisini çalıştırır';
  }
  switch (ad) {
    case 'remove-item': return 'Dosya siler';
    case 'move-item': return 'Dosya taşır';
    case 'rename-item': return 'Dosyanın adını değiştirir';
    case 'new-item': return 'Dosya veya klasör oluşturur';
    case 'set-content': case 'add-content': case 'clear-content': case 'out-file': case 'tee-object':
    case 'export-csv': case 'export-clixml': case 'copy-item':
      return 'Dosyaya yazar';
    case 'get-variable': return 'PowerShell değişkenlerini okur';
    case 'set-variable': case 'new-variable': case 'remove-variable': case 'clear-variable':
      return 'PowerShell değişkenlerini değiştirir';
    case 'set-executionpolicy': return 'Betik çalıştırma izinlerini değiştirir';
    case 'set-alias': case 'new-alias': return 'Komutun takma adını değiştirir';
    case 'set-clipboard': return 'Panonun içeriğini değiştirir';
    case 'set-item': case 'set-itemproperty': case 'remove-itemproperty': case 'reg':
      return 'Dosya veya kayıt defteri ayarlarını değiştirebilir';
    case 'install-module': case 'install-package': return 'Program kurar';
    case 'stop-process': case 'taskkill': return 'Çalışan programı kapatır';
    case 'stop-service': return 'Windows hizmetini durdurur';
    case 'start-service': return 'Windows hizmetini başlatır';
    case 'restart-service': return 'Windows hizmetini yeniden başlatır';
    case 'set-service': return 'Windows hizmetinin ayarlarını değiştirir';
    case 'shutdown': case 'stop-computer': return 'Bilgisayarı kapatabilir';
    case 'restart-computer': return 'Bilgisayarı yeniden başlatır';
    case 'netsh': case 'ipconfig': case 'set-netadapter': return 'Ağ ayarlarını değiştirebilir';
    case 'invoke-webrequest': case 'invoke-restmethod': case 'curl': case 'wget': case 'ssh': case 'scp':
      return 'İnternete veri gönderebilir';
    case 'git': return alt === 'push' ? 'Değişiklikleri uzak depoya gönderir' : 'Git deposunda işlem yapar';
    case 'invoke-command': case 'invoke-expression': case 'add-type': case 'import-module':
      return 'PowerShell kodu çalıştırır';
    case 'new-object': return 'Yeni bir yazılım nesnesi oluşturur';
    case 'invoke-cimmethod': case 'invoke-wmimethod': case 'wmic': case 'schtasks': return 'Windows üzerinde işlem başlatabilir';
    case 'foreach-object': return 'Her öğe için bir işlem çalıştırır';
    case 'get-ciminstance': case 'get-wmiobject': case 'tasklist': case 'systeminfo': case 'hostname': case 'whoami':
      return 'Yerel veya uzak bilgisayar bilgilerini sorgular';
    case 'spotify_cli': return 'Spotify üzerinde işlem yapar';
  }
  if (yolKomutu.has(ad)) return 'Belirtilen dosya veya klasöre erişir';
  if (okuma.has(ad)) return 'Verileri ek seçeneklerle okur veya işler';
  return 'Tanımadığım komut';
}

export async function komutIncele(komut: string, sec: Secenek = {}): Promise<KomutKarari> {
  if (sec.signal?.aborted) return yasak('İnceleme iptal edildi.');
  if (!komut.trim() || komut.length > 32_768 || komut.includes('\0')) return yasak('Geçersiz komut.');
  try {
    isci ??= isciAc();
    const yanit = await isci.sor(komut, sec);
    if (!yanit?.liste?.length) return yasak('PowerShell incelemesi tamamlanamadı.');
    const dugumler = agac(yanit.liste);
    const neden = yasakNedeni(dugumler);
    if (neden) return yasak(neden);
    if (yanit.hatali) return onay('PowerShell sözdizimi doğrulanamadı.');
    const atanan: Atanan = new Map();
    const tek = tekAtamalar(dugumler);
    for (const d of dugumler) {
      if (!guvenli(d, atanan, tek)) return onay(onayNedeni(d));
    }
    return { tur: 'serbest' };
  } catch {
    return yasak('PowerShell incelemesi başarısız.');
  }
}

// Önce iş nesnesine bağla, sonra komutu boruya yaz. Başarıda açılan uygulama yaşar.
// İptalde üst süreç çıkmış olsa da torunlar aynı iş nesnesindedir.
function surecAgaci(pid: number) {
  const kernel = createRequire(import.meta.url)('koffi').load('kernel32.dll');
  const olustur = kernel.func('void *CreateJobObjectW(void *, void *)');
  const ac = kernel.func('void *OpenProcess(uint32_t, int, uint32_t)');
  const bagla = kernel.func('int AssignProcessToJobObject(void *, void *)');
  const sonlandir = kernel.func('int TerminateJobObject(void *, uint32_t)');
  const kapat = kernel.func('int CloseHandle(void *)');
  const is = olustur(null, null);
  if (!is) throw Error();
  const surec = ac(0x0101, 0, pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE
  try {
    if (!surec || !bagla(is, surec)) throw Error();
  } catch (hata) {
    kapat(is);
    throw hata;
  } finally {
    if (surec) kapat(surec);
  }
  return { durdur: () => sonlandir(is, 1), kapat: () => kapat(is) };
}

function ciktiTopla() {
  let bas = '', son = '';
  const ayrac = '\n…\n';
  function ekle(parca: string) {
    const yer = 3000 - bas.length;
    bas += parca.slice(0, yer);
    son = (son + parca.slice(yer)).slice(-3001);
  }
  function al() {
    if (son.length <= 3000) return bas + son;
    return bas.replace(/[\uD800-\uDBFF]$/, '') + ayrac + son.slice(-2997).replace(/^[\uDC00-\uDFFF]/, '');
  }
  return { ekle, al };
}

const calistir = [
  '[Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false)',
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  // Temel cmdlet'ler tam yoldan yüklenir; yoksa ilk komut bilgisayardaki bütün modülleri tarar ve süre dolar.
  "foreach ($m in 'Utility', 'Management') { Import-Module \"$PSHOME\\Modules\\Microsoft.PowerShell.$m\" -ErrorAction SilentlyContinue }",
  'try {',
  '  & ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))))',
  '  if ($LASTEXITCODE) { exit $LASTEXITCODE }',
  '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
].join('\n');

// Çağıran, incelemeden ve gerekiyorsa onaydan geçen metni aynen verir.
export async function komutCalistir(komut: string, { signal, sureMs = 20_000 }: Secenek = {}): Promise<Sonuc> {
  if (signal?.aborted) return { ok: false, cikti: '', hata: 'İptal edildi.', kesildi: true };
  return new Promise(coz => {
    const p = spawn(powershell, [...bayraklar, '-Command', calistir], { windowsHide: true, env: ortam() });
    const cikti = ciktiTopla(), hata = ciktiTopla();
    let is: ReturnType<typeof surecAgaci> | undefined;
    let kesildi = false;
    let sorun = '';
    const iptal = () => {
      kesildi = true;
      sorun = signal?.aborted ? 'İptal edildi.' : 'Komut zaman aşımına uğradı.';
      if (!is?.durdur()) p.kill();
    };
    const saat = setTimeout(iptal, sureMs);
    signal?.addEventListener('abort', iptal, { once: true });
    p.stdout.setEncoding('utf8').on('data', cikti.ekle);
    p.stderr.setEncoding('utf8').on('data', hata.ekle);
    p.stdin.on('error', () => { sorun ||= 'Komut iletilemedi.'; });
    p.on('error', () => { sorun ||= 'PowerShell başlatılamadı.'; });
    p.once('close', kod => {
      clearTimeout(saat);
      signal?.removeEventListener('abort', iptal);
      is?.kapat();
      const ok = kod === 0 && !sorun;
      const sonuc: Sonuc = { ok, cikti: cikti.al(), kesildi };
      if (!ok || hata.al()) sonuc.hata = sorun || hata.al().trim() || 'Çıkış kodu ' + kod;
      coz(sonuc);
    });
    if (!p.pid) return;
    try {
      is = surecAgaci(p.pid);
      p.stdin.end(Buffer.from(komut).toString('base64') + '\n');
    } catch {
      sorun = 'Komut için süreç ağacı oluşturulamadı.';
      p.kill();
    }
  });
}
