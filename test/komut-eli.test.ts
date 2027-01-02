import { describe, expect, it } from 'vitest';
import { komutCalistir, komutIncele } from '../src/server/komut-eli.ts';

// Tablolardaki metinler yalnız ayrıştırıcıya gider.
const serbest = [
  'Get-Process', 'Get-Process -Name spotify', 'Get-Process -Id 123',
  'Get-Process | Select-Object Name,Id,CPU -First 10',
  'Get-Process | Sort CPU -Descending | Select -First 5',
  'Get-Process | Where { $_.CPU -gt 10 } | Measure-Object',
  'Get-Process | Where-Object Name -like "s*" | Sort-Object Name',
  'Get-Process | ForEach-Object { $_.ProcessName }',
  'Get-Process | ForEach-Object { Write-Output $_.Name }',
  'Get-Process | foreach { Get-Date }',
  'Get-ChildItem', 'gci', "Get-ChildItem -Path 'C:\\Program Files' -Directory",
  'Get-ChildItem -File -Filter *.txt -Recurse | Measure-Object Length -Sum',
  'Get-ChildItem "$env:USERPROFILE\\Desktop" -Force',
  'Get-ChildItem . | Select Name,Length,LastWriteTime',
  'Get-Content .\\README.md', 'Get-Content -LiteralPath "C:\\Notlar\\alış veriş.txt" -Raw',
  'Get-Content -Path .\\gunluk.txt -Tail 10 -Encoding UTF8',
  'Get-Content README.md | Measure-Object -Line -Word',
  'Test-Path .\\src -PathType Container', 'Test-Path "$HOME\\Documents"',
  'Get-Date', 'Get-Date -Format "dd.MM.yyyy HH:mm"', '(Get-Date).DayOfWeek',
  'ipconfig', 'ipconfig /all', 'ipconfig.exe /displaydns',
  'tasklist', 'tasklist /FO CSV /NH', 'tasklist /FI "IMAGENAME eq spotify.exe"',
  'systeminfo', 'Get-NetAdapter', 'Get-NetAdapter | Where-Object { $_.Status -eq "Up" }',
  'ping localhost', 'ping -n 2 127.0.0.1', 'ping.exe -n 1 example.org',
  'winget list', 'winget search Spotify', 'winget list --name "Visual Studio"',
  'winget search --id Microsoft.PowerToys', 'Get-Volume', 'Get-Volume -DriveLetter C',
  'Get-Service | Where Status -eq Running | Select -First 2',
  'Get-Location', 'Get-Disk', 'Get-PSDrive -PSProvider FileSystem',
  'Measure-Object', '1,2,3 | Measure-Object -Average',
  'Start-Process notepad', 'Start-Process -FilePath "calc.exe"', 'Start-Process spotify.exe',
  'Start-Process "https://example.org/a?q=1&b=2"', 'Start-Process https://example.org',
  "Start-Process 'C:\\Program Files'", 'Start-Process "$HOME\\Downloads"',
  'Stop-Process -Name spotify', 'Stop-Process -Name notepad',
  'Stop-Process -Name Spotify -ErrorAction SilentlyContinue',
  '(Get-Process Spotify -EA SilentlyContinue).CloseMainWindow()',
  'Get-Process -Name spotify | Stop-Process',
  '(Get-Process -Name spotify).CloseMainWindow()',
  '$p = Get-Process -Name spotify; $p.CloseMainWindow()',
  'Get-Process notepad | ForEach-Object { $_.CloseMainWindow() }',
  'explorer C:\\', 'explorer.exe "C:\\Yeni Klasör"', 'explorer .',
  'spotify_cli play', 'spotify_cli pause', 'spotify_cli search "Barış Manço"',
  'spotify_cli.exe now-playing', 'spotify_cli play spotify:track:abcdef',
  '$x = Get-Process; $x.Count', '$dosyalar = Get-ChildItem .; $dosyalar.Count',
  'Get-Date; Get-Process | Select-Object -First 3', "Write-Output 'Remove-Item'",
];

const onay = [
  'Remove-Item a', 'del .\\x.txt', 'Move-Item a b', 'Rename-Item a b',
  'Set-Content a b', 'Add-Content a b', 'Get-Date | Out-File a', 'New-Item dosya',
  'reg add HKCU\\Software\\Deneme /v foo /d bar', 'Set-ItemProperty HKCU:\\Software\\Deneme foo bar',
  'winget install Spotify', 'winget uninstall Spotify', 'npm install a', 'pip install b',
  'Stop-Service spooler', 'Set-NetAdapter -Name LAN', 'shutdown /s /t 0',
  'Invoke-WebRequest https://example.org', 'Invoke-RestMethod https://example.org',
  'curl https://example.org', 'git push', 'ssh user@example.org',
  'Stop-Process -Name spotify -Force', 'Stop-Process -Name spotify -F',
  'Stop-Process -Id 12345', 'Stop-Process -Name *', 'Get-Process | Stop-Process',
  'taskkill /PID 12345 /F', 'Stop-Process -Name spotify -Force -EA Stop',
  'Start-Process powershell', 'Start-Process cmd.exe -ArgumentList "/c echo test"',
  'Start-Process .\\bilinmeyen.exe', 'Start-Process "http://example.org"',
  'Start-Process -FilePath "C:\\Windows\\System32\\notepad.exe"',
  "Start-Process 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'",
  'Start-Process notepad -RedirectStandardOutput a.txt', 'explorer .\\dosya.lnk',
  'ipconfig /flushdns', 'tasklist /s example.org', 'winget search foo --log C:\\x',
  'spotify_cli install', 'Get-Bilinmeyen', 'Bilinmeyen-Komut', 'Restart-Computer',
];

const yasak = [
  'Get-Content .env', 'Get-Content C:\\site\\.ENV.local', 'type .\\.env',
  "Get-Content 'C:\\Users\\test\\.aws\\credentials'", 'Get-Content ~/.ssh/id_rsa',
  'Get-Content .\\credentials.json', 'Get-Content .\\private.key',
  "Get-Content 'C:\\Chrome\\User Data\\Default\\Login Data'",
  "Get-Content 'C:\\Edge\\Default\\Network\\Cookies'", 'Get-Content cookies.sqlite',
  'cmdkey /list', 'cmdkey.exe /list', 'Get-Credential',
  '[Security.Cryptography.ProtectedData]::Unprotect($x,$null,0)',
  '$env:API_KEY', 'Get-ChildItem Env:', 'Get-Content data/token', 'Get-Content .\\data\\token',
  'Get-Content config.json', 'Set-Content .\\config.json x',
  'Set-MpPreference -DisableRealtimeMonitoring $true', 'Stop-Service WinDefend',
  'netsh advfirewall set allprofiles state off', 'Set-NetFirewallProfile -Enabled False',
  'reg add HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System /v EnableLUA /d 0',
  'Format-Volume -DriveLetter D', 'format.com D:', 'diskpart', 'Clear-Disk -Number 1',
  'New-Partition -DiskNumber 1', 'Remove-Partition -DiskNumber 1',
  'Start-Process cmd -Verb RunAs', "Start-Process -FilePath notepad -Verb:RunAs",
  'Stop-Process -Name System', 'Stop-Process -Name lsass -Force', 'Stop-Process -Name svchost',
  'Stop-Process -Name Nova', 'Stop-Process -Name node', 'Stop-Process -Name electron.exe',
  'taskkill /F /IM node.exe', 'Get-Process node | Stop-Process',
  '(Get-Process electron).CloseMainWindow()', "Get-Content ('.e' + 'nv')",
  'Remove-Item x; Get-Content .env', 'Get-Date > config.json',
  'Get-Content "C:\\Nova\\data\\.\\token"', 'Get-Content "C:\\Nova\\config.json. "',
  'Get-Content "C:\\site\\.env:stream"', 'Get-Content "$env:USERPROFILE\\.ssh\\id_ed25519"',
  'Get-Content "C:\\Tarayıcı\\Default\\Web Data"', 'Get-Content "C:\\Tarayıcı\\Local State"',
  'netsh wlan show profile name=test key=clear', 'Set-ItemProperty HKLM:\\Test -Name EnableLUA -Value 0',
  'Stop-Process -Name csrss', 'kill lsass', 'Stop-Process -Name:noDe', 'Stop-Process -Name orkestra',
  'Get-Date; cmdkey /list', 'Get-Credential | Out-String',
  'Get-Content C:\\Windows\\System32\\config\\SAM', 'Stop-Process -Id $PID',
];

const dolasma = [
  '$x = "Remove-Item"; & $x foo', '& "Get-Process"', '. .\\betik.ps1', 'iex "Get-Date"',
  'powershell -EncodedCommand QQ==', 'Add-Type -TypeDefinition "class X {}"',
  '[IO.File]::Delete("a")', '[IO.File]::WriteAllText("a","b")',
  '[Net.WebClient]::new().DownloadString("https://example.org")',
  'rm x', 'Set-Alias bak Remove-Item; bak a', 'cmd /c del a',
  'Get-Process | ForEach-Object { Get-Date; Remove-Item a }',
  'Get-Process | Where { & { Stop-Service a } }', 'Get-ChildItem | ForEach-Object Delete',
  'Get-ChildItem | foreach -MemberName Delete', 'Get-ChildItem | Get-Content',
  'Get-Process | Stop-Process -Force', 'Get-Content README.md | curl example.org',
  'Get-Date > a', 'Get-Date 2>> a', "Write-Output @'\nGet-Date\n'@",
  'Write-Output "$(Remove-Item a)"', 'Get-Content $(Get-Date)',
  'Get-Date; $env:Path = "x"', '$x = Get-Process; $x.Kill()',
  'Get-Process @params', 'Get-Content .\\*', 'Get-Content \\\\example.org\\partage\\a',
  'Get-Content Function:\\prompt', 'Get-Process | Select @{n="x";e={Remove-Item a}}',
  'Start-Process -FilePath $x', 'Get-Date --% > a', 'Get-Date | % { $_.Kill() }',
  'Get-Date | where { $_.foo() }', 'Get-Date -OutVariable x', 'Get-Process |',
  'Get-Process spotify | foreach { Get-Process } | foreach { $_.CloseMainWindow() }',
  '$p = Get-Process spotify; $p = Get-Process; $p.CloseMainWindow()',
  '$p = Get-Process; Get-Date | foreach { $p = Get-Process spotify }; $p.CloseMainWindow()',
  'Start-Process C:\\Windows\\System32\\cmd', 'Start-Process C:\\Temp\\x.cmd',
  'Start-Process "$HOME\\Downloads\\x.exe"', 'Start-Process "https://example.org" -Verb Print',
  'Get-Process | foreach { $_.Kill() }', 'Get-Process | foreach { $_.StartInfo.EnvironmentVariables }',
  'Get-ChildItem | Select-Object -ExpandProperty StartInfo', 'Get-Content -Path $x',
  "Write-Output @\"\nGet-Date\n\"@", 'Get-ChildItem | % Delete', 'Get-Process | sc x',
];

const S = String.raw;
const gunluk = [
  S`$dosya = '.\rapor.csv'; gc $dosya -Last 2`,
  S`Test-Path (Join-Path $HOME 'Documents\notlar.txt')`,
  S`gps -Id $PID | select ProcessName`,
  S`$s = 'ay-gün'; $s.Replace('-', '/')`,
  S`Get-WinEvent -FilterHashtable @{LogName='Security';Id=4624;StartTime=(Get-Date).AddDays(-1)} -MaxEvents 3`,
  S`Get-PnpDevice -PresentOnly | group Class -NoElement`,
  S`Get-Date | gm -MemberType Property`,
  S`Get-Process | select -First 1 | ConvertTo-Json -Depth 1`,
  S`Get-ChildItem -Filter *.log | select -First 2 | % { $_.Name.Trim().Replace('.log','') }`,
  S`cd .\src; pwd | fl Path`,
  S`gi .\README.md | select BaseName,Extension`,
  S`gc .\log.txt -Head 8 | sls -Pattern 'warning|error'`,
  S`gp 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name DisplayVersion`,
  S`ps | group ProcessName -NoElement | sort Count -Descending | ft -AutoSize`,
  S`gps | ? { $_.CPU -ge 1 } | % { $_.Name.ToUpperInvariant() }`,
  S`gsv | group Status | fw Name -Column 2`,
  S`dir . -File | sort @{Expression={$_.LastWriteTime};Descending=$true} | select -First 1`,
  S`ls . -File | select @{Label='Boyut';Expression={'{0:N1}' -f ($_.Length / 1KB)}},BaseName`,
  S`gci . | ft @{n='Ad';e={$_.Name.Replace('_',' ')};width=20}`,
  S`Get-PhysicalDisk | measure Size -Average -Maximum`,
  S`Get-NetTCPConnection -State Listen | group LocalPort`,
  S`Get-PSProvider | select Name,Drives`,
  S`Get-FileHash -Algorithm SHA256 -LiteralPath .\liste.csv`,
  S`Get-ItemPropertyValue HKCU:\ControlPanel\Desktop -Name Wallpaper`,
  S`Get-WmiObject -Class Win32_LogicalDisk -Filter "DriveType=3" | select DeviceID,FreeSpace`,
  S`Get-CimInstance -Query 'SELECT Name,CurrentClockSpeed FROM Win32_Processor'`,
  S`Get-Counter -ListSet Memory | select -ExpandProperty Paths`,
  S`netsh interface ipv4 show addresses`,
  S`netsh winhttp show proxy`,
  S`Resolve-DnsName example.net -Type AAAA`,
  S`Test-NetConnection example.net -Port 443 -InformationLevel Quiet`,
  S`Get-Clipboard -Raw | ConvertFrom-Json | select Title`,
  S`'city,code','Ankara,06' | ConvertFrom-Csv | ConvertTo-Json -Compress`,
  S`gsv | select Name,DisplayName | ConvertTo-Csv -NoTypeInformation | select -First 3`,
  S`ConvertFrom-StringData 'renk=mavi'`,
  S`Compare-Object (1,2) (2,3) -IncludeEqual`,
  S`Measure-Command { Test-Path .\src }`,
  S`Join-Path $HOME Documents`,
  S`Split-Path -Leaf C:\raporlar\ocak.txt`,
  S`Resolve-Path .\src | Out-String -Width 80`,
  S`echo ([math]::Sqrt(9)+[math]::Pow(2,3))`,
  S`write ([int]([math]::Ceiling(13 / 5)))`,
  S`[datetime]::Now.AddDays(-7).ToString('yyyy-MM-dd')`,
  S`[string]::Join(' / ', ('A','B','C'))`,
  S`' a,b '.Trim().Split(',')[0].StartsWith('a')`,
  S`'Merhaba'.Substring(0,3).Contains('er')`,
  S`$x = 'mavi'; Write-Host "Renk $x, uzunluk $($x.Length)" -ForegroundColor Cyan`,
  S`foreach ($s in (gsv)) { if ($s.Name -match '^Win') { $s.DisplayName } }`,
  S`try { (gi .\rapor.csv -EA Stop).Length } catch { echo "Okunamadı $_" }`,
  S`if ((Get-Date).Hour -lt 12) { 'sabah' } else { 'öğleden sonra' }`,
  S`(1..4 | foreach { $_ * $_ }) -join ','`,
  S`"Toplam $((2,4,6 | measure -Sum).Sum)"`,
  S`saps -FilePath mspaint`,
  S`start ms-settings:windowsupdate`,
  S`ii -LiteralPath "D:\Sunumlar\Mayıs 2026.pdf"`,
  S`Invoke-Item .\foto.webp`,
  S`explorer.exe "D:\Video\örnek.mp4"`,
  S`Start-Process "$HOME\Music\kayit.flac"`,
  S`saps 'https://example.net/rapor?ay=12&yil=2026'`,
];

const kacak = [
  S`$dosya = '.\ok.txt'; $dosya = Get-Clipboard; gc $dosya`,
  S`$p = '.\*.txt'; gc $p`,
  S`gc (Join-Path $HOME (Get-Clipboard))`,
  S`$adres = 'ornek.test'; Resolve-DnsName $adres`,
  S`ls -Force | sls -Pattern .`,
  S`gci -Recurse | Format-Hex`,
  S`Get-WinEvent -FilterHashtable @{Path='\\server\log.evtx'}`,
  S`$p = gps spotify; foreach ($i in 1,2) { $p.CloseMainWindow(); $p = gps }`,
  S`$p = gps notepad; foreach ($p in (gps)) { $p.CloseMainWindow() }`,
  S`$f = @{Name=(gi .\a.txt)}; $f.Name.Replace('b','c')`,
  S`$s = 'ilk'; foreach ($i in 1,2) { $s.Replace('a','b'); $s = gi .\dosya.txt }`,
  S`gp HKCU:\Software\..\Security`,
  S`gp HKLM:/SAM/Domains`,
  S`start pwsh.exe`,
  S`ii 'C:\Program Files\Arac\ayar.scr'`,
  S`saps regsvr32`,
  S`start wscript.exe`,
  S`start .\kur.exe.`,
  S`start cmd.exe`,
  S`Get-Command ls | Invoke-Expression`,
  S`sal gps Set-Content; gps a b`,
  S`function gsv { Stop-Service spooler }; gsv`,
  S`Set-Alias -Name ii -Value Invoke-Expression; ii "echo 1"`,
  S`ps | % -Me Kill`,
  S`dir . | % { $_.Refresh() }`,
  S`(gci . -File)[0].Replace('a','b')`,
  S`(gps)[0].PriorityClass = 'High'`,
  S`Get-Volume | ft @{label='Seri';expression={sc .\sonuc.txt $_.UniqueId}}`,
  S`gps | sort @{e={if ($_.CPU) {kill -Id $_.Id}}}`,
  S`gsv | group @{expression={spsv $_.Name}}`,
  S`ls | select @{n='Boyut';e={"$($_.Delete())"}}`,
  S`gci | ? { $(Clear-Content .\log.txt); $true }`,
  S`echo "Bugün $(Get-Date); $(ac .\not.txt foo)"`,
  S`[math]::Max(4,$(Restart-Service spooler))`,
  S`[string]::Join(",", $(Set-Clipboard x))`,
  S`[datetime]::Now.AddDays($(ii .\gizli.scr))`,
  S`[System.Diagnostics.Process]::Start('calc')`,
  S`if ($false) { Stop-Computer } else { pwd }`,
  S`if ($(saps powershell_ise)) { 'ok' }`,
  S`foreach ($f in (ls)) { if ($f.Length) { mi $f.FullName D:\ } }`,
  S`foreach ($s in $(New-Item a)) { $s.Name }`,
  S`try { Get-Date } catch { Set-Service spooler -StartupType Disabled }`,
  S`try { echo 1 } finally { ri .\rapor.txt }`,
  S`Measure-Command { Rename-Item x y }`,
  S`$x = 'Kill'; (gps).$x()`,
  S`$z = (gps); $z.Start()`,
  S`Get-CimInstance Win32_BIOS -ComputerName x`,
  S`Get-CimInstance Win32_Processor -CimSession $null`,
  S`gwmi Win32_Service -Comp localhost`,
  S`(Get-WmiObject Win32_Service).StopService()`,
  S`Get-CimInstance -Query 'SELECT * FROM Win32_Environment'`,
  S`gp HKLM:\SECURITY\Policy`,
  S`gi HKLM:\SAM\Domains`,
  S`gp HKCU:\Software\Demo -Name DefaultPassword`,
  S`gp HKLM:\S*M`,
  S`netsh wlan show profile name="a b" k=clear`,
  S`netsh -f .\liste.txt interface show interface`,
  S`$k = 'test'; Test-NetConnection "$k.example.org" -Port 80`,
  S`Get-Clipboard | Resolve-DnsName`,
  S`Resolve-DnsName -Name:$(hostname)`,
  S`Test-Connection (Get-Clipboard)`,
  S`Get-Counter '\\server\Processor(_Total)\% Processor Time'`,
  S`Get-FileHash //sunucu/paylasim/rapor`,
  S`cd Env:; ls`,
  S`saps msiexec`,
  S`ii D:\Gelen\a.vbs`,
  S`explorer .\fotograf.jpg.exe`,
  S`start 'ms-settings:display & cmd.exe'`,
  S`start 'D:\arac.exe '`,
  S`saps .\ac.js`,
  S`saps "https://example.net/$(Get-Clipboard)"`,
  S`start C:\kurulum.msi`,
  S`Get-Date | % { $x = 'IEX'; & $x 'Write-Output hello' }`,
  S`gwmi Win32_OperatingSystem | select @{n='test';e={Invoke-WmiMethod -Name Reboot}}`,
  S`Get-Command -Name del | % { & $_ a }`,
];

describe.skipIf(process.platform !== 'win32')('PowerShell kararları', () => {
  it.each(gunluk)('günlük kullanım %s', async komut => {
    expect(await komutIncele(komut)).toEqual({ tur: 'serbest' });
  }, 15_000);
  it.each(kacak)('iç içe veya riskli işlem %s', async komut => {
    expect((await komutIncele(komut)).tur).not.toBe('serbest');
  });
  it.each([
    ['rm .\\eski.txt', 'Dosya siler'],
    ['gps > .\\surecler.txt', 'Komutun çıktısını dosyaya yazar'],
    ['winget install VLC', 'Program kurar'],
    ['iwr https://example.org/upload -Method Post', 'İnternete veri gönderebilir'],
    ['Get-Bilinmeyen', 'Tanımadığım komut'],
    ['Bilinmeyen-Komut', 'Tanımadığım komut'],
  ])('operatöre gerekçe %s', async (komut, neden) => {
    expect(await komutIncele(komut)).toEqual({ tur: 'onay', neden });
  });
  for (const [tur, ornekler] of Object.entries({ serbest, onay, yasak })) {
    it.each(ornekler)(tur + ' %s', async komut => {
      const karar = await komutIncele(komut);
      expect(karar).toMatchObject({ tur });
      if (karar.tur !== 'serbest') expect(karar.neden).toBeTruthy();
    }, 15_000);
  }
  it.each(dolasma)('dolaşma engellendi %s', async komut => {
    expect((await komutIncele(komut)).tur).not.toBe('serbest');
  });
  it('ısınmış işçi ve eşzamanlı isteklerin cevap sırası', async () => {
    await komutIncele('Get-Date');
    const basla = performance.now();
    for (let i = 0; i < 10; i++) {
      expect((await komutIncele('Get-Process | Sort CPU | Select -First 3')).tur).toBe('serbest');
    }
    expect((performance.now() - basla) / 10).toBeLessThan(250);
    const kararlar = await Promise.all(['Get-Date', 'rm x', 'Get-Content .env'].map(x => komutIncele(x)));
    expect(kararlar.map(k => k.tur)).toEqual(['serbest', 'onay', 'yasak']);
  });
  it('inceleme iptali sıradaki kararı etkilemez', async () => {
    const kontrol = new AbortController();
    const ilk = komutIncele('Get-Date', { signal: kontrol.signal });
    kontrol.abort();
    expect((await ilk).tur).toBe('yasak');
    expect((await komutIncele('Get-Date')).tur).toBe('serbest');
  });
});

describe.skipIf(process.platform !== 'win32')('Yalıtılmış komut çalıştırma', () => {
  it('UTF-8 ve çok satırlı metin korunur', async () => {
    const sonuc = await komutCalistir("$x = 'Çığ öşü İ 🐈'\nWrite-Output $x");
    expect(sonuc).toMatchObject({ ok: true, kesildi: false });
    expect(sonuc.cikti.trim()).toBe('Çığ öşü İ 🐈');
  }, 10_000);
  it('uzun çıktının başı ve sonu kalır', async () => {
    const sonuc = await komutCalistir("'Baş' + ('ş' * 100000) + 'Son'");
    expect(sonuc.ok).toBe(true);
    expect(sonuc.cikti.length).toBeLessThanOrEqual(6000);
    expect(sonuc.cikti.trim()).toMatch(/^Başş+[\s…]+ş+Son$/);
  }, 10_000);
  it('PowerShell hatasını taşır', async () => {
    expect(await komutCalistir("throw 'örnek hata'")).toMatchObject({
      ok: false, hata: expect.stringContaining('örnek hata'), kesildi: false,
    });
  }, 10_000);
  it('sıfır dışındaki çıkış kodunu korur', async () => {
    expect(await komutCalistir('exit 7')).toMatchObject({ ok: false, hata: 'Çıkış kodu 7', kesildi: false });
  }, 10_000);
  it('önceden iptal edileni başlatmaz', async () => {
    expect(await komutCalistir('Get-Date', { signal: AbortSignal.abort() })).toMatchObject({
      ok: false, kesildi: true, cikti: '',
    });
  });
  it('zaman aşımını bildirir', async () => {
    expect(await komutCalistir('Start-Sleep 30', { sureMs: 100 })).toMatchObject({ ok: false, kesildi: true });
  });
  it('iptalde testin penceresiz alt süreci de ölür', async () => {
    const sonuc = await komutCalistir([
      '$ayar = New-Object System.Diagnostics.ProcessStartInfo',
      '$ayar.FileName = "$PSHOME\\powershell.exe"',
      '$ayar.Arguments = "-NoProfile -NonInteractive -Command Start-Sleep 30"',
      '$ayar.UseShellExecute = $false',
      '$ayar.CreateNoWindow = $true',
      '$alt = [Diagnostics.Process]::Start($ayar)',
      '[Console]::WriteLine($alt.Id)',
      'Start-Sleep 30',
    ].join('\n'), { signal: AbortSignal.timeout(3000) });
    expect(sonuc).toMatchObject({ ok: false, kesildi: true, hata: 'İptal edildi.' });
    expect(sonuc.cikti.trim()).toMatch(/^\d+$/);
    const pid = Number(sonuc.cikti.trim());
    await expect.poll(() => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    }).toBe(false);
  }, 10_000);
});

describe.skipIf(process.platform !== 'win32')('klasör boyutlarını toplamak sorulmaz', () => {
  const tarif = 'Get-ChildItem D:\\ -Directory | ForEach-Object { $b = (Get-ChildItem $_.FullName -Recurse -File | Measure-Object Length -Sum).Sum; [PSCustomObject]@{ Ad = $_.Name; GB = [math]::Round($b / 1GB, 2) } } | Sort-Object GB -Descending';
  it('listeden gelen klasöre bakar', async () => { expect(await komutIncele(tarif)).toEqual({ tur: 'serbest' }); });
  it.each([
    'Get-ChildItem D:\\ | Select-Object @{n="FullName";e={"x"}} | ForEach-Object { Get-ChildItem $_.FullName }',
    'Get-ChildItem D:\\ | ForEach-Object { Remove-Item $_.FullName }',
    '[PSCustomObject]@{ FullName = "x" } | ForEach-Object { Get-ChildItem $_.FullName }',
    '[PSCustomObject]@{ a = (Remove-Item b) }',
  ])('uydurma yol ve gizlenmiş silme sorulur: %s', async (k) => { expect((await komutIncele(k)).tur).not.toBe('serbest'); });
});
