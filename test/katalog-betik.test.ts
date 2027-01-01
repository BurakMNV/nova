import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';

const calistir = promisify(execFile);
const betik = readFileSync('scripts/bilgisayar-katalog.ps1', 'utf8').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
const islev = (ad: string) => { const b = betik.indexOf(`function ${ad}`); return betik.slice(b, betik.indexOf('\n}\n', b) + 3); };

/** Betiğin gerçek işlevi, sahte Windows komutlarıyla: hiçbir uygulama açılmaz, görüntü alınmaz. */
async function kos(kod: string): Promise<Record<string, any>> {
  const tam = `$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8\n${kod} | ConvertTo-Json -Compress -Depth 5`;
  const { stdout } = await calistir('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(tam, 'utf16le').toString('base64')], { windowsHide: true });
  return JSON.parse(stdout.trim());
}
const ac = (ad: string, ...uygulamalar: string[]) => kos(`${islev('Normalize-Tr')}${islev('TerminalMi')}${islev('Handle-UygulamaAc')}
function Open-TargetWindow($ad, $hedef, $req) {
    if (-not $hedef) { return @{ ok = $false; kod = 'pencere_bulunamadi' } }
    return @{ ok = $true; ad = $ad; onde = $true }
}
function Get-StartApps { ${uygulamalar.map((u, i) => `[pscustomobject]@{Name='${u}';AppID='id${i}'}`).join(';')} }
function Start-Process { }
Handle-UygulamaAc ([pscustomobject]@{ad='${ad}'})`);

describe.runIf(process.platform === 'win32')('katalog betiği', () => {
  it('kısmi ad birden çok uygulamaya uyuyorsa açmaz, seçenekleri verir; tek eşleşmeyi ve tam adı açar', async () => {
    expect(await ac('paint', 'Paint 3D', 'Paint Studio')).toMatchObject({ ok: false, kod: 'secim_gerekli', secenekler: ['Paint 3D', 'Paint Studio'] });
    expect(await ac('shop', 'Photoshop', 'PaintShop')).toMatchObject({ ok: false, kod: 'secim_gerekli' });
    expect(await ac('paint', 'Paint 3D', 'Paint')).toMatchObject({ ok: true, ad: 'Paint' });
    expect(await ac('blend', 'Blender', 'Paint')).toMatchObject({ ok: true, ad: 'Blender' });
    expect(await ac('yok boyle', 'Paint')).toMatchObject({ ok: false, kod: 'uygulama_bulunamadi' });
  }, 60_000);

  it('açık istemciyi oyun ve başlatıcıdan ayırır, yeni pencereyi bekler ve gerçek odağı okur', async () => {
    const sonuc = await kos(`$ErrorActionPreference = 'Stop'
${islev('Normalize-Tr')}${islev('Find-TargetWindow')}${islev('TerminalMi')}${islev('Open-TargetWindow')}${islev('Handle-UygulamaAc')}
Add-Type -TypeDefinition 'using System; using System.Collections; namespace Orkestra {
  public static class Diz {
    public static int Bekle;
    public static Hashtable Oku() {
      var liste = new ArrayList();
      liste.Add(new Hashtable { {"id", "1"}, {"surec", "League of Legends"}, {"baslik", "League of Legends (TM) Client"} });
      liste.Add(new Hashtable { {"id", "2"}, {"surec", "launcher"}, {"baslik", "Riot Client"} });
      if (Bekle-- <= 0) liste.Add(new Hashtable { {"id", "3"}, {"surec", "client"}, {"baslik", "League of Legends"} });
      return new Hashtable { {"pencereler", liste} };
    }
  }
  public static class KatalogWin {
    public static IntPtr Hedef, Onde;
    public static bool OneGetir(IntPtr h) { Hedef = h; return true; }
    public static IntPtr GetForegroundWindow() { return Onde; }
    public static bool IsWindowVisible(IntPtr h) { return true; }
    public static bool IsIconic(IntPtr h) { return false; }
  }
}'
function Ensure-WinHelper {}
function Get-StartApps { [pscustomobject]@{Name='League of Legends';AppID='launcher'} }
function Start-Process { $script:acildi++ }
function Start-Sleep {}
$script:acildi = 0
$istek = @{ ad = 'League of Legends' }
$arka = Handle-UygulamaAc $istek
$adet = $script:acildi
[Orkestra.KatalogWin]::Onde = [IntPtr]3
[Orkestra.Diz]::Bekle = 3
$yeni = Handle-UygulamaAc $istek
@{ arka = $arka; adet = $adet; yeni = $yeni; toplam = $script:acildi; hedef = [int][Orkestra.KatalogWin]::Hedef }`);
    expect(sonuc).toMatchObject({ arka: { ok: false, onde: false, kod: 'one_gelmedi' }, adet: 0,
      yeni: { ok: true, onde: true, zatenAcik: false }, toplam: 1, hedef: 3 });
  }, 30_000);

  it('pencere adı görev çubuğuna değil gerçek pencereye gider; öne gelmeyen ve kapanmayan pencere yapıldı denmez', async () => {
    const pencere = (istek: string, ek: string) => kos(`${islev('Normalize-Tr')}${islev('Find-TargetWindow')}${islev('Handle-Pencere')}
Add-Type -TypeDefinition 'using System; using System.Collections.Generic; namespace Orkestra {
  public static class Diz { public static Dictionary<string, object> Durum(IntPtr h) { return new Dictionary<string, object> { {"ok", true}, {"onde", ${ek}}, {"pid", 77} }; }
    static Dictionary<string, object> P(string id, string s, string b) { return new Dictionary<string, object> { { "id", id }, { "surec", s }, { "baslik", b } }; }
    public static Dictionary<string, object> Oku() { return new Dictionary<string, object> { { "pencereler", new List<object> { P("11", "electron", "Nova"), P("22", "explorer", "Belgeler - Dosya Gezgini") } } }; } }
  public static class KatalogWin { public static long Son; public static IntPtr GetForegroundWindow() { return new IntPtr(11); } public const uint WM_CLOSE = 16;
    public static bool OneGetir(IntPtr h) { Son = h.ToInt64(); return ${ek}; } public static bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l) { Son = h.ToInt64(); return true; }
    public static bool IsWindow(IntPtr h) { return ${ek}; } public static bool IsWindowVisible(IntPtr h) { return ${ek}; } } }'
function Ensure-WinHelper { }
function Start-Sleep {}
$s = Handle-Pencere ([pscustomobject]${istek}); $s['hedef'] = [Orkestra.KatalogWin]::Son; $s`);
    const odakla = "@{ islem = 'odakla'; pencere = 'Dosya Gezgini' }";
    const kapat = "@{ islem = 'kapat'; pencere = 'Dosya Gezgini' }";
    const [geldi, gelmedi, kapandi, kapanmadi] = await Promise.all([pencere(odakla, 'true'), pencere(odakla, 'false'), pencere(kapat, 'false'), pencere(kapat, 'true')]);
    expect(geldi).toMatchObject({ ok: true, hedef: 22 });
    expect(gelmedi).toMatchObject({ ok: false, kod: 'one_gelmedi', hedef: 22 });
    expect(kapandi).toMatchObject({ ok: true, hedef: 22 });
    expect(kapanmadi).toMatchObject({ ok: false, kod: 'kapanmadi', hedef: 22 });
  }, 60_000);

  it('ikinci monitörde çalışma alanı, tam ekran ve iki yarıyı gerçek ölçüm koduyla ayırır', async () => {
    const sonuc = await kos(`$ErrorActionPreference = 'Stop'
$ast = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path scripts/bilgisayar-katalog.ps1), [ref]$null, [ref]$null)
$cs = $ast.Find({param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$dizKodu'}, $true)
Add-Type -TypeDefinition $cs.Right.Expression.Value
function Kutu($x, $sag, $alt) {
    [Orkestra.Diz+RECT]@{ Left = $x; Right = $sag; Top = 0; Bottom = $alt }
}
$ekran = Kutu -1920 0 1080
$alan = Kutu -1920 0 1040
$ic = Kutu 0 1920 1080
@{
    tam = [Orkestra.Diz]::TamEkran($ekran, $ic, $ekran)
    buyuk = [Orkestra.Diz]::TamEkran($alan, $ic, $ekran)
    baslikli = [Orkestra.Diz]::TamEkran($ekran, (Kutu 0 1920 1050), $ekran)
    sol = [Orkestra.Diz]::Yari((Kutu -1920 -960 1040), $alan)
    sag = [Orkestra.Diz]::Yari((Kutu -960 0 1040), $alan)
    kose = [Orkestra.Diz]::Yari((Kutu -960 0 520), $alan)
}`);
    expect(sonuc).toEqual({ tam: true, buyuk: false, baslikli: false, sol: 'sol', sag: 'sag', kose: '' });
  }, 30_000);

  it('adlı geri_al yalnız hedefi normal boyuta döndürür, çıkış gerçekleşmezse başarısızdır', async () => {
    const sonuc = await kos(`$ErrorActionPreference = 'Stop'
${islev('Handle-Pencere')}
Add-Type -TypeDefinition 'using System; using System.Collections; namespace Orkestra {
  public static class Diz {
    public static bool Tam = true, Buyuk = true;
    public static Hashtable Durum(IntPtr h) { return new Hashtable {
      {"id", "5"}, {"pid", 23}, {"tamEkran", Tam}, {"buyuk", Buyuk}, {"kucuk", false}, {"ok", true} }; }
  }
  public static class KatalogWin {
    public const int SW_RESTORE = 9;
    public static long Hedef;
    public static void ShowWindow(IntPtr h, int komut) { Hedef = h.ToInt64(); Diz.Buyuk = false; }
  }
}'
function Ensure-WinHelper {}
function Find-TargetWindow { [IntPtr]5 }
function Start-Sleep {}
function Desktop-State { throw 'Masaüstüne dokunulmamalı' }
$istek = @{ islem = 'geri_al'; pencere = 'Spotify' }
$ilk = Handle-Pencere $istek
$istek += @{ sonra = $true; id = '5'; pid = 23 }
$kaldi = Handle-Pencere $istek
$once = [Orkestra.KatalogWin]::Hedef
[Orkestra.Diz]::Tam = $false
$normal = Handle-Pencere $istek
$istek.pid = 99
$degisti = Handle-Pencere $istek
@{ ilk = $ilk; kaldi = $kaldi; once = $once; normal = $normal; hedef = [Orkestra.KatalogWin]::Hedef; degisti = $degisti }`);
    expect(sonuc).toMatchObject({ ilk: { tamEkran: true }, kaldi: { ok: false, tamEkran: true }, once: 0,
      normal: { ok: true, buyuk: false, tamEkran: false }, hedef: 5, degisti: { ok: false, kod: 'pencere_degisti' } });
  }, 30_000);

  it('pencere görüntüsü istenip pencere okunamazsa bütün masaüstünü kaydetmez', async () => {
    const sonuc = await kos(`${islev('Handle-EkranGoruntusu')}
Add-Type -TypeDefinition 'using System; namespace Orkestra { public static class KatalogWin { public struct RECT { public int Left, Top, Right, Bottom; } public static IntPtr GetForegroundWindow() { return IntPtr.Zero; } public static bool GetWindowRect(IntPtr h, out RECT r) { r = new RECT(); return false; } public static bool IsIconic(IntPtr h) { return false; } } }'
function Ensure-WinHelper { }
function New-Item { }
function New-Object { param($TypeName) if ($TypeName -like '*Bitmap*') { throw 'goruntu alindi' }; Microsoft.PowerShell.Utility\\New-Object $TypeName }
Handle-EkranGoruntusu ([pscustomobject]@{mod='pencere'})`);
    expect(sonuc).toMatchObject({ ok: false, kod: 'pencere_okunamadi' });
  }, 30_000);

  it('pencere-diz eski kaydına PID yazar; Geri yanlış veya eksik PID ile pencereye dokunmaz (bulgu 7)', async () => {
    const sonuc = await kos(`$b = [IO.File]::ReadAllText('scripts/bilgisayar-katalog.ps1', [Text.Encoding]::UTF8) -replace "\`r\`n", "\`n"
$i = $b.IndexOf("\$dizKodu = @'")
$j = $b.IndexOf("function Handle-EkranGoruntusu", $i)
Invoke-Expression $b.Substring($i, $j - $i)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition $dizKodu
$f = New-Object System.Windows.Forms.Form
$f.StartPosition = 'Manual'
$f.SetBounds(-3000, -3000, 320, 240)
$f.ShowInTaskbar = $false
$f.Show()
$sonuc = $null
try {
  $h = $f.Handle.ToInt64().ToString()
  $y = [Orkestra.Diz]::Yerlestir($h, -2900, -2900, 400, 300)
  $konumOnce = @{ x = $f.Left; y = $f.Top; w = $f.Width; h = $f.Height }
  $yanlis = Handle-PencereDiz ([pscustomobject]@{ islem = 'geri_al'; liste = @([pscustomobject]@{ id = $h; eski = [pscustomobject]@{ pid = ($PID + 99999); goster = $y['eski']['goster']; bayrak = $y['eski']['bayrak']; sol = $y['eski']['sol']; ust = $y['eski']['ust']; sag = $y['eski']['sag']; alt = $y['eski']['alt']; yer = [pscustomobject]$y['eski']['yer'] } }) })
  $konumSonra = @{ x = $f.Left; y = $f.Top; w = $f.Width; h = $f.Height }
  $eksik = Handle-PencereDiz ([pscustomobject]@{ islem = 'geri_al'; liste = @([pscustomobject]@{ id = $h; eski = [pscustomobject]@{ goster = $y['eski']['goster']; bayrak = $y['eski']['bayrak']; sol = $y['eski']['sol']; ust = $y['eski']['ust']; sag = $y['eski']['sag']; alt = $y['eski']['alt']; yer = [pscustomobject]$y['eski']['yer'] } }) })
  $dogru = Handle-PencereDiz ([pscustomobject]@{ islem = 'geri_al'; liste = @([pscustomobject]@{ id = $h; eski = [pscustomobject]@{ pid = $y['eski']['pid']; goster = $y['eski']['goster']; bayrak = $y['eski']['bayrak']; sol = $y['eski']['sol']; ust = $y['eski']['ust']; sag = $y['eski']['sag']; alt = $y['eski']['alt']; yer = [pscustomobject]$y['eski']['yer'] } }) })
  $sonuc = @{ beklenenPid = $PID; kayitliPid = $y['eski']['pid']; yanlisOk = $yanlis.sonuc[0]['ok']; eksikOk = $eksik.sonuc[0]['ok']; dogruOk = $dogru.sonuc[0]['ok']; konumOnce = $konumOnce; konumSonra = $konumSonra }
} finally { $f.Close(); $f.Dispose() }
$sonuc`);
    expect(sonuc.kayitliPid).toBe(sonuc.beklenenPid);
    expect(sonuc.yanlisOk).toBe(false);
    expect(sonuc.eksikOk).toBe(false);
    expect(sonuc.konumSonra).toEqual(sonuc.konumOnce);
    expect(sonuc.dogruOk).toBe(true);
  }, 30_000);
});

it('katalog seçim gereken uygulamayı ve alınamayan pencere görüntüsünü açıkça söyler', async () => {
  const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async (p) => (p.eylem === 'uygulama_ac'
    ? { ok: false, kod: 'secim_gerekli', secenekler: ['Paint 3D', 'Paint Studio'] } : { ok: false, kod: 'pencere_okunamadi' }) });
  await expect(servis.calistir({ eylem: 'uygulama_ac', ad: 'pain' })).rejects.toMatchObject({ durumKodu: 409, kod: 'secim_gerekli', message: 'Birden çok uygulama uyuyor: Paint 3D, Paint Studio. Hangisini açayım?' });
  await expect(servis.calistir({ eylem: 'ekran_goruntusu', mod: 'pencere' })).rejects.toThrow(/Pencerenin görüntüsü alınamadı/);
});
