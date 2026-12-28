param(
    [Parameter(Mandatory = $true)]
    [string]$PayloadBase64,
    [Parameter(Mandatory = $false)]
    [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)

function Write-JsonOut($obj) {
    $json = ConvertTo-Json -InputObject $obj -Depth 8 -Compress
    if (-not [string]::IsNullOrWhiteSpace($OutFile)) {
        [System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false)))
    } else {
        [Console]::Out.Write($json)
    }
}

try {
    $rawBytes = [Convert]::FromBase64String($PayloadBase64)
    $rawJson = [System.Text.Encoding]::UTF8.GetString($rawBytes)
    $req = ConvertFrom-Json -InputObject $rawJson
} catch {
    Write-JsonOut @{ ok = $false; kod = 'gecersiz_istek'; hata = 'JSON girdi cozulmedi.' }
    exit 0
}

function Normalize-Tr([string]$s) {
    if ([string]::IsNullOrWhiteSpace($s)) { return '' }
    $t = $s.Replace([char]0x0130, 'i').Replace('I', 'i').Replace([char]0x0131, 'i').ToLowerInvariant()
    $d = $t.Normalize([System.Text.NormalizationForm]::FormD)
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $d.ToCharArray()) {
        if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($ch)
        }
    }
    return ([regex]::Replace($sb.ToString(), '[^a-z0-9]+', ' ')).Trim()
}

$winHelperCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Orkestra {
    public static class KatalogWin {
        public const uint INPUT_KEYBOARD = 1;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint WM_CLOSE = 0x0010;
        public const uint WM_SETTINGCHANGE = 0x001A;
        public const int SW_MAXIMIZE = 3;
        public const int SW_MINIMIZE = 6;
        public const int SW_RESTORE = 9;

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT { public uint type; public InputUnion u; }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT { public uint uMsg; public ushort wParamL, wParamH; }

        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
        [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int maxCount);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SendNotifyMessage(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam);
        [DllImport("user32.dll")] public static extern bool LockWorkStation();
        [DllImport("user32.dll")] public static extern bool ExitWindowsEx(uint uFlags, uint dwReason);
        [DllImport("powrprof.dll")] public static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);

        public static void SendCombo(ushort[] vks) {
            var list = new List<INPUT>();
            for (int i = 0; i < vks.Length; i++) {
                var down = new INPUT();
                down.type = INPUT_KEYBOARD;
                down.u.ki.wVk = vks[i];
                list.Add(down);
            }
            for (int i = vks.Length - 1; i >= 0; i--) {
                var up = new INPUT();
                up.type = INPUT_KEYBOARD;
                up.u.ki.wVk = vks[i];
                up.u.ki.dwFlags = KEYEVENTF_KEYUP;
                list.Add(up);
            }
            var arr = list.ToArray();
            SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT)));
        }

        public static void BroadcastThemeChange() {
            SendNotifyMessage(new IntPtr(0xFFFF), WM_SETTINGCHANGE, UIntPtr.Zero, "ImmersiveColorSet");
        }

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumeratorCom { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator {
            int NotImplEnumAudioEndpoints();
            [PreserveSig]
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice {
            [PreserveSig]
            int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioEndpointVolume {
            int RegisterControlChangeNotify(IntPtr pNotify);
            int UnregisterControlChangeNotify(IntPtr pNotify);
            int GetChannelCount(out uint pnChannelCount);
            int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
            int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
            int GetMasterVolumeLevel(out float pfLevelDB);
            int GetMasterVolumeLevelScalar(out float pfLevel);
            int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
            int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
            int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
            int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
            int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
            int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        public static Dictionary<string, object> SesIslem(int seviye, int fark, string sessizMod) {
            object enumObj = null;
            IMMDevice device = null;
            object volObj = null;
            try {
                enumObj = new MMDeviceEnumeratorCom();
                var enumerator = (IMMDeviceEnumerator)enumObj;
                int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device);
                if (hr != 0 || device == null) hr = enumerator.GetDefaultAudioEndpoint(0, 0, out device);
                if (hr != 0 || device == null) return new Dictionary<string, object> { { "ok", false }, { "kod", "ses_aygiti_yok" }, { "hata", "Varsayilan ses aygiti bulunamadi." } };
                Guid iid = typeof(IAudioEndpointVolume).GUID;
                hr = device.Activate(ref iid, 23, IntPtr.Zero, out volObj);
                if (hr != 0 || volObj == null) return new Dictionary<string, object> { { "ok", false }, { "kod", "ses_hatasi" }, { "hata", "Ses denetimi acilamadi." } };
                var vol = (IAudioEndpointVolume)volObj;
                Guid ctx = Guid.Empty;
                float oncekiScalar = 0f;
                vol.GetMasterVolumeLevelScalar(out oncekiScalar);
                bool oncekiSessiz = false;
                vol.GetMute(out oncekiSessiz);
                int onceki = Math.Max(0, Math.Min(100, (int)Math.Round(oncekiScalar * 100.0)));

                if (sessizMod == "ac") {
                    vol.SetMute(true, ref ctx);
                } else if (sessizMod == "kapat") {
                    vol.SetMute(false, ref ctx);
                } else if (sessizMod == "degistir") {
                    vol.SetMute(!oncekiSessiz, ref ctx);
                } else if (seviye >= 0) {
                    int hedef = Math.Max(0, Math.Min(100, seviye));
                    vol.SetMasterVolumeLevelScalar(hedef / 100.0f, ref ctx);
                    if (hedef > 0) vol.SetMute(false, ref ctx);
                } else if (fark != 0) {
                    int hedef = Math.Max(0, Math.Min(100, onceki + fark));
                    vol.SetMasterVolumeLevelScalar(hedef / 100.0f, ref ctx);
                    if (hedef > 0 && fark > 0) vol.SetMute(false, ref ctx);
                }

                float guncelScalar = 0f;
                vol.GetMasterVolumeLevelScalar(out guncelScalar);
                bool guncelSessiz = false;
                vol.GetMute(out guncelSessiz);
                int guncel = Math.Max(0, Math.Min(100, (int)Math.Round(guncelScalar * 100.0)));
                return new Dictionary<string, object> {
                    { "ok", true },
                    { "onceki", onceki },
                    { "oncekiSessiz", oncekiSessiz },
                    { "seviye", guncel },
                    { "sessiz", guncelSessiz }
                };
            } catch (Exception ex) {
                return new Dictionary<string, object> { { "ok", false }, { "kod", "ses_hatasi" }, { "hata", ex.Message } };
            } finally {
                if (volObj != null) try { Marshal.ReleaseComObject(volObj); } catch { }
                if (device != null) try { Marshal.ReleaseComObject(device); } catch { }
                if (enumObj != null) try { Marshal.ReleaseComObject(enumObj); } catch { }
            }
        }
    }
}
'@

function Ensure-WinHelper {
    if (-not ('Orkestra.KatalogWin' -as [type])) {
        Add-Type -TypeDefinition $winHelperCode
    }
}

function Find-TargetWindow([string]$name) {
    if ([string]::IsNullOrWhiteSpace($name)) { return $null }
    $norm = Normalize-Tr $name
    $aliasMap = @{
        'not defteri' = @('notepad', 'not defteri')
        'notepad' = @('notepad', 'not defteri')
        'hesap makinesi' = @('calculatorapp', 'calculator', 'hesap makinesi', 'calc')
        'calculator' = @('calculatorapp', 'calculator', 'hesap makinesi')
        'chrome' = @('chrome', 'google chrome')
        'tarayici' = @('chrome', 'msedge', 'firefox')
        'edge' = @('msedge', 'microsoft edge')
        'spotify' = @('spotify')
        'vs code' = @('code', 'visual studio code')
        'vscode' = @('code', 'visual studio code')
        'discord' = @('discord')
        'dosya gezgini' = @('explorer')
        'vlc' = @('vlc')
        'paint' = @('mspaint', 'paint')
    }
    $terms = @($norm)
    if ($aliasMap.ContainsKey($norm)) { $terms = $aliasMap[$norm] + $terms }
    $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }
    foreach ($p in $procs) {
        $pn = Normalize-Tr $p.ProcessName
        $wt = Normalize-Tr $p.MainWindowTitle
        foreach ($t in $terms) {
            if ($pn -eq $t -or $wt -eq $t) { return $p }
        }
    }
    foreach ($p in $procs) {
        $pn = Normalize-Tr $p.ProcessName
        $wt = Normalize-Tr $p.MainWindowTitle
        foreach ($t in $terms) {
            if (($pn -and $pn.Contains($t)) -or ($wt -and $wt.Contains($t))) { return $p }
        }
    }
    return $null
}

function TerminalMi([string]$hedef) {
    return (Normalize-Tr $hedef) -match '\b(powershell|pwsh|cmd|terminal|windowsterminal|wt|bash|wsl|conhost|openconsole|mintty|putty|wezterm|alacritty|warp|komut istemi|command prompt|ubuntu|debian)\b'
}

function BaslikEslesirMi([string]$baslik, [string]$ad) {
    return ($ad -replace ' ', '').Length -ge 3 -and $baslik -match ('\b' + [regex]::Escape($ad) + '\b')
}

function Handle-UygulamaAc($req) {
    $ad = [string]$req.ad
    $norm = Normalize-Tr $ad
    $dogrudanHedef = if ($null -ne $req.hedef) { [string]$req.hedef } else { '' }
    if (-not [string]::IsNullOrWhiteSpace($dogrudanHedef) -and $req.izin -notlike 'shell:AppsFolder\*') {
        if (((TerminalMi $dogrudanHedef) -or $req.izin) -and $req.izin -cne $dogrudanHedef) {
            return @{ ok = $false; onayGerekli = $true; hedef = $dogrudanHedef }
        }
        try {
            Start-Process -FilePath $dogrudanHedef
            return @{ ok = $true; ad = $ad; hedef = $dogrudanHedef; mesaj = "$ad actim." }
        } catch {
            # Fallback to Get-StartApps below
        }
    }

    $esAnlam = @{
        'not defteri' = @('notepad', 'not defteri')
        'hesap makinesi' = @('calculator', 'hesap makinesi')
        'ayarlar' = @('settings', 'ayarlar')
        'dosya gezgini' = @('file explorer', 'dosya gezgini')
        'gorev yoneticisi' = @('task manager', 'gorev yoneticisi')
        'ekran alintisi' = @('snipping tool', 'ekran alintisi')
        'medya oynatici' = @('media player', 'medya oynatici')
        'fotograflar' = @('photos', 'fotograflar')
        'takvim' = @('calendar', 'takvim')
        'posta' = @('mail', 'outlook', 'posta')
        'saat' = @('clock', 'saat')
        'kamera' = @('camera', 'kamera')
        'ses kaydedici' = @('sound recorder', 'ses kaydedici')
        'terminal' = @('terminal', 'windows terminal')
        'chrome' = @('google chrome', 'chrome')
        'tarayici' = @('google chrome', 'microsoft edge', 'chrome')
        'edge' = @('microsoft edge', 'edge')
        'vs code' = @('visual studio code', 'code')
        'vscode' = @('visual studio code', 'code')
    }
    $terimler = @($norm)
    if ($esAnlam.ContainsKey($norm)) { $terimler = @($norm) + $esAnlam[$norm] }

    $apps = Get-StartApps -ErrorAction SilentlyContinue
    $secilen = $null
    # 1. Exact normalized match
    foreach ($t in $terimler) {
        $secilen = $apps | Where-Object { (Normalize-Tr $_.Name) -eq $t } | Select-Object -First 1
        if ($secilen) { break }
    }
    # 2. StartsWith match
    if (-not $secilen) {
        foreach ($t in $terimler) {
            $secilen = $apps | Where-Object { (Normalize-Tr $_.Name).StartsWith($t) } | Select-Object -First 1
            if ($secilen) { break }
        }
    }
    # 3. Contains match
    if (-not $secilen) {
        foreach ($t in $terimler) {
            if ($t.Length -ge 3) {
                $secilen = $apps | Where-Object { (Normalize-Tr $_.Name).Contains($t) } | Select-Object -First 1
                if ($secilen) { break }
            }
        }
    }

    if ($secilen) {
        $hedef = "shell:AppsFolder\$($secilen.AppID)"
        if (((TerminalMi "$($secilen.Name) $hedef") -or $req.izin) -and $req.izin -cne $hedef) {
            return @{ ok = $false; onayGerekli = $true; hedef = $hedef }
        }
        Start-Process -FilePath $hedef
        return @{ ok = $true; ad = $secilen.Name; appId = $secilen.AppID; mesaj = "$($secilen.Name) actim." }
    }
    return @{ ok = $false; kod = 'uygulama_bulunamadi'; hata = "Baslat menusunde '$ad' bulunamadi." }
}

function Handle-UygulamaKapat($req) {
    $ad = [string]$req.ad
    $zorla = $req.zorla -eq $true
    $norm = Normalize-Tr $ad
    if (($norm -replace ' ', '').Length -lt 3) {
        return @{ ok = $false; kod = 'kisa_ad'; hata = 'En az uc harfli uygulama adi gerekli.' }
    }

    if ($norm -eq 'dosya gezgini' -or $norm -eq 'explorer' -or $norm -eq 'file explorer') {
        $shell = New-Object -ComObject Shell.Application
        $wins = @($shell.Windows())
        $kapatilan = 0
        foreach ($w in $wins) {
            try { $w.Quit(); $kapatilan++ } catch {}
        }
        if ($kapatilan -eq 0) {
            return @{ ok = $false; kod = 'uygulama_bulunamadi'; hata = 'Acik Dosya Gezgini penceresi bulunamadi.' }
        }
        return @{ ok = $true; ad = $ad; kapatilan = $kapatilan; mesaj = 'Dosya Gezgini pencerelerini kapattim.' }
    }

    $surecHaritasi = @{
        'not defteri' = @('notepad')
        'notepad' = @('notepad')
        'hesap makinesi' = @('calculatorapp', 'calc')
        'calculator' = @('calculatorapp', 'calc')
        'calc' = @('calculatorapp', 'calc')
        'chrome' = @('chrome')
        'google chrome' = @('chrome')
        'tarayici' = @('chrome', 'msedge', 'firefox')
        'edge' = @('msedge')
        'microsoft edge' = @('msedge')
        'firefox' = @('firefox')
        'spotify' = @('spotify')
        'vs code' = @('code')
        'vscode' = @('code')
        'visual studio code' = @('code')
        'discord' = @('discord')
        'telegram' = @('telegram')
        'whatsapp' = @('whatsapp')
        'vlc' = @('vlc')
        'paint' = @('mspaint')
        'ayarlar' = @('systemsettings')
        'settings' = @('systemsettings')
        'gorev yoneticisi' = @('taskmgr')
        'word' = @('winword')
        'excel' = @('excel')
        'powerpoint' = @('powerpnt')
        'medya oynatici' = @('microsoft.media.player', 'video.ui', 'wmplayer')
        'media player' = @('microsoft.media.player', 'video.ui', 'wmplayer')
        'fotograflar' = @('photos', 'microsoft.photos')
    }

    $arananSurecler = if ($surecHaritasi.ContainsKey($norm)) { $surecHaritasi[$norm] } else { @($norm.Replace(' ', '')) }
    $hedefler = New-Object System.Collections.Generic.List[System.Diagnostics.Process]
    $gorulen = New-Object System.Collections.Generic.HashSet[int]

    foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {
        $pn = $p.ProcessName.ToLowerInvariant()
        if ($pn -eq 'explorer' -or $pn -eq 'system' -or $pn -eq 'idle') { continue }
        $wt = Normalize-Tr $p.MainWindowTitle
        $eslesti = $false
        foreach ($s in $arananSurecler) {
            if ($pn -eq $s) { $eslesti = $true; break }
        }
        if (-not $eslesti -and $p.MainWindowHandle -ne [IntPtr]::Zero -and $wt) {
            if (-not $surecHaritasi.ContainsKey($norm) -and (BaslikEslesirMi $wt $norm)) { $eslesti = $true }
        }
        if ($eslesti -and $gorulen.Add($p.Id)) {
            $hedefler.Add($p)
        }
    }

    if (@($hedefler | Select-Object -ExpandProperty ProcessName -Unique).Count -gt 1) {
        return @{ ok = $false; kod = 'belirsiz'; hata = 'Birden fazla uygulama eslesti. Tam adini belirtin.' }
    }
    if ($hedefler.Count -eq 0) {
        return @{ ok = $false; kod = 'uygulama_bulunamadi'; hata = "$ad acik gorunmuyor." }
    }

    if ($zorla) {
        $say = 0
        foreach ($p in $hedefler) {
            try {
                if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; $say++ }
            } catch {}
        }
        return @{ ok = $true; ad = $ad; kapatilan = $say; zorla = $true; mesaj = "$ad zorla kapattim." }
    }

    # Nazik kapatma: CloseMainWindow -> en cok 5 sn bekle, kapanmazsa zorla kapatma!
    $pencereli = New-Object System.Collections.Generic.List[System.Diagnostics.Process]
    foreach ($p in $hedefler) {
        try {
            if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
                [void]$p.CloseMainWindow()
                $pencereli.Add($p)
            }
        } catch {}
    }

    if ($pencereli.Count -eq 0) {
        return @{
            ok = $false
            kod = 'kaydedilmemis_is_olabilir'
            onayGerekli = $true
            neden = 'zorla_kapat'
            ad = $ad
            hata = "$ad nazikce kapatilamadi; arka planda veya kaydedilmemis is olabilir. Zorla kapatmami ister misin?"
        }
    }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $kalan = @()
    while ($sw.ElapsedMilliseconds -lt 5000) {
        $kalan = @()
        foreach ($p in $pencereli) {
            try {
                $p.Refresh()
                if (-not $p.HasExited -and $p.MainWindowHandle -ne [IntPtr]::Zero) {
                    $kalan += $p.Id
                }
            } catch {}
        }
        if ($kalan.Count -eq 0) { break }
        Start-Sleep -Milliseconds 150
    }

    if ($kalan.Count -gt 0) {
        return @{
            ok = $false
            kod = 'kaydedilmemis_is_olabilir'
            onayGerekli = $true
            neden = 'zorla_kapat'
            ad = $ad
            kalanPidler = $kalan
            hata = "$ad 5 saniyede kapanmadi; kaydedilmemis is olabilir. Zorla kapatmami ister misin?"
        }
    }

    return @{ ok = $true; ad = $ad; kapatilan = $pencereli.Count; mesaj = "$ad kapattim." }
}

function Invoke-WinRtRadio([string]$kind, [string]$deger) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    function Await-WinRt($task, $resultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
        $netTask = $asTask.Invoke($null, @($task))
        [void]$netTask.Wait(4500)
        return $netTask.Result
    }
    [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioState,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioKind,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null

    $access = Await-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
    if ($access -ne [Windows.Devices.Radios.RadioAccessStatus]::Allowed) {
        return @{ ok = $false; kod = 'radyo_izni_yok'; hata = "Radyo erisim izni verilmedi ($access)." }
    }
    $radios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    $targetKind = if ($kind -eq 'wifi') { [Windows.Devices.Radios.RadioKind]::WiFi } else { [Windows.Devices.Radios.RadioKind]::Bluetooth }
    $radio = $radios | Where-Object { $_.Kind -eq $targetKind } | Select-Object -First 1
    $etiket = if ($kind -eq 'wifi') { 'Wi-Fi' } else { 'Bluetooth' }
    if (-not $radio) {
        return @{ ok = $false; kod = 'radyo_yok'; ayar = $kind; hata = "Bu bilgisayarda $etiket aygiti bulunamadi." }
    }
    $onceki = if ($radio.State -eq [Windows.Devices.Radios.RadioState]::On) { 'acik' } else { 'kapali' }
    if ($deger -eq 'oku') {
        return @{ ok = $true; ayar = $kind; onceki = $onceki; yeni = $onceki; mesaj = "$etiket su an $onceki." }
    }
    $hedefState = if ($deger -eq 'ac') { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
    [void](Await-WinRt ($radio.SetStateAsync($hedefState)) ([Windows.Devices.Radios.RadioAccessStatus]))
    $yeni = if ($deger -eq 'ac') { 'acik' } else { 'kapali' }
    return @{ ok = $true; ayar = $kind; onceki = $onceki; yeni = $yeni; mesaj = "$etiket $yeni yaptim, onceki: $onceki." }
}

function Handle-AyarDegistir($req) {
    $ayar = [string]$req.ayar
    $deger = [string]$req.deger
    switch ($ayar) {
        'karanlik_tema' {
            $path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
            $mevcut = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
            $oncekiLight = if ($null -ne $mevcut.AppsUseLightTheme) { [int]$mevcut.AppsUseLightTheme } else { 1 }
            $onceki = if ($oncekiLight -eq 0) { 'koyu' } else { 'acik' }
            if ($deger -eq 'oku') {
                return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Tema su an $onceki." }
            }
            $hedefLight = if ($deger -in @('ac', 'koyu')) { 0 } else { 1 }
            $yeni = if ($hedefLight -eq 0) { 'koyu' } else { 'acik' }
            Set-ItemProperty -Path $path -Name 'AppsUseLightTheme' -Value $hedefLight -Type DWord
            Set-ItemProperty -Path $path -Name 'SystemUsesLightTheme' -Value $hedefLight -Type DWord
            Ensure-WinHelper
            [Orkestra.KatalogWin]::BroadcastThemeChange()
            $yazi = if ($yeni -eq 'koyu') { "Karanlik temaya gectim, onceki: $onceki." } else { "Aydinlik temaya gectim, onceki: $onceki." }
            return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $yeni; mesaj = $yazi }
        }
        'gece_isigi' {
            $nlPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
            if (-not (Test-Path $nlPath)) {
                Start-Process 'ms-settings:nightlight'
                return @{ ok = $true; ayar = $ayar; onceki = 'bilinmiyor'; yeni = 'ayar_acildi'; mesaj = 'Gece isigi ayarlarini actim.' }
            }
            $data = [byte[]](Get-ItemProperty -Path $nlPath -Name Data).Data
            $acikMi = ($data.Length -gt 24 -and $data[23] -eq 0x10 -and $data[24] -eq 0x00)
            $onceki = if ($acikMi) { 'acik' } else { 'kapali' }
            if ($deger -eq 'oku') {
                return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Gece isigi su an $onceki." }
            }
            $hedefAcik = ($deger -in @('ac', 'koyu'))
            if ($hedefAcik -ne $acikMi) {
                $liste = New-Object System.Collections.Generic.List[byte]
                if ($hedefAcik) {
                    for ($i = 0; $i -lt $data.Length; $i++) {
                        if ($i -eq 23) { $liste.Add(0x10); $liste.Add(0x00) }
                        $liste.Add($data[$i])
                    }
                    $liste[18] = [byte]($liste[18] + 2)
                } else {
                    for ($i = 0; $i -lt $data.Length; $i++) {
                        if ($i -eq 23 -or $i -eq 24) { continue }
                        $liste.Add($data[$i])
                    }
                    $liste[18] = [byte]([Math]::Max(0, [int]$liste[18] - 2))
                }
                for ($k = 10; $k -le 14 -and $k -lt $liste.Count; $k++) {
                    if ($liste[$k] -lt 0xFE) {
                        $liste[$k] = [byte]($liste[$k] + 1)
                        break
                    }
                }
                Set-ItemProperty -Path $nlPath -Name Data -Value ([byte[]]$liste.ToArray()) -Type Binary
            }
            $yeni = if ($hedefAcik) { 'acik' } else { 'kapali' }
            $fiil = if ($hedefAcik) { 'actim' } else { 'kapattim' }
            return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $yeni; mesaj = "Gece isigini $fiil, onceki: $onceki." }
        }
        'rahatsiz_etme' {
            $nPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings'
            if (-not (Test-Path $nPath)) { New-Item -Path $nPath -Force | Out-Null }
            $mevcut = Get-ItemProperty -Path $nPath -Name 'NOC_GLOBAL_SETTING_TOASTS_ENABLED' -ErrorAction SilentlyContinue
            $toastsOn = if ($null -ne $mevcut -and $null -ne $mevcut.NOC_GLOBAL_SETTING_TOASTS_ENABLED) { [int]$mevcut.NOC_GLOBAL_SETTING_TOASTS_ENABLED } else { 1 }
            $onceki = if ($toastsOn -eq 0) { 'acik' } else { 'kapali' }
            if ($deger -eq 'oku') {
                return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Rahatsiz etme su an $onceki." }
            }
            $hedefAc = ($deger -eq 'ac')
            $toastDeger = if ($hedefAc) { 0 } else { 1 }
            Set-ItemProperty -Path $nPath -Name 'NOC_GLOBAL_SETTING_TOASTS_ENABLED' -Value $toastDeger -Type DWord
            $yeni = if ($hedefAc) { 'acik' } else { 'kapali' }
            $fiil = if ($hedefAc) { 'actim' } else { 'kapattim' }
            return @{ ok = $true; ayar = $ayar; onceki = $onceki; yeni = $yeni; mesaj = "Rahatsiz etme modunu $fiil, onceki: $onceki." }
        }
        'wifi' { return Invoke-WinRtRadio 'wifi' $deger }
        'bluetooth' { return Invoke-WinRtRadio 'bluetooth' $deger }
        'ucak_modu' {
            Start-Process 'ms-settings:network-airplanemode'
            return @{ ok = $true; ayar = 'ucak_modu'; onceki = 'bilinmiyor'; yeni = 'ayar_acildi'; mesaj = 'Ucak modu ayarlarini actim.' }
        }
        default {
            return @{ ok = $false; kod = 'bilinmeyen_ayar'; hata = 'Desteklenmeyen ayar.' }
        }
    }
}

function Handle-Parlaklik($req) {
    try {
        $mevcutObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1
        $methods = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
        if (-not $mevcutObj -or -not $methods) {
            return @{ ok = $false; kod = 'parlaklik_desteklenmiyor'; hata = 'Harici monitorde parlaklik Windows WMI ile degistirilemiyor.' }
        }
        $onceki = [int]$mevcutObj.CurrentBrightness
        if ($null -eq $req.seviye -and $null -eq $req.fark -and [string]::IsNullOrWhiteSpace([string]$req.yon)) {
            return @{ ok = $true; onceki = $onceki; seviye = $onceki; mesaj = "Ekran parlakligi yuzde $onceki." }
        }
        $hedef = $onceki
        if ($null -ne $req.seviye) { $hedef = [int]$req.seviye }
        elseif ($null -ne $req.fark) { $hedef = $onceki + [int]$req.fark }
        elseif ([string]$req.yon -eq 'yukari') { $hedef = $onceki + 15 }
        elseif ([string]$req.yon -eq 'asagi') { $hedef = $onceki - 15 }
        $hedef = [Math]::Max(0, [Math]::Min(100, $hedef))
        Invoke-CimMethod -InputObject $methods -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$hedef } | Out-Null
        return @{ ok = $true; onceki = $onceki; seviye = $hedef; mesaj = "Parlakligi yuzde $hedef yaptim, onceki: yuzde $onceki." }
    } catch {
        return @{ ok = $false; kod = 'parlaklik_desteklenmiyor'; hata = 'Parlaklik ayarlanamadi; harici monitorde Windows izin vermeyebilir.' }
    }
}

function Handle-Medya($req) {
    Ensure-WinHelper
    $vkMap = @{ 'oynat' = 179; 'duraklat' = 179; 'sonraki' = 176; 'onceki' = 177; 'durdur' = 178 }
    $islem = [string]$req.islem
    if (-not $vkMap.ContainsKey($islem)) {
        return @{ ok = $false; kod = 'gecersiz_medya'; hata = 'Gecersiz medya islemi.' }
    }
    $vk = [byte]$vkMap[$islem]
    [Orkestra.KatalogWin]::keybd_event($vk, 0, 1, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 35
    [Orkestra.KatalogWin]::keybd_event($vk, 0, 3, [UIntPtr]::Zero)
    $mesajlar = @{
        'oynat' = 'Medyayi oynat/duraklat yaptim.'
        'duraklat' = 'Medyayi duraklattim.'
        'sonraki' = 'Sonraki parcaya gectim.'
        'onceki' = 'Onceki parcaya dondum.'
        'durdur' = 'Medyayi durdurdum.'
    }
    return @{ ok = $true; islem = $islem; mesaj = $mesajlar[$islem] }
}

function Handle-Pencere($req) {
    Ensure-WinHelper
    $islem = [string]$req.islem
    $hedefAd = if ($null -ne $req.pencere) { [string]$req.pencere } else { '' }
    $hwnd = [IntPtr]::Zero
    if (-not [string]::IsNullOrWhiteSpace($hedefAd)) {
        $proc = Find-TargetWindow $hedefAd
        if (-not $proc) {
            return @{ ok = $false; kod = 'pencere_bulunamadi'; hata = "'$hedefAd' penceresi bulunamadi." }
        }
        $hwnd = $proc.MainWindowHandle
    } else {
        $hwnd = [Orkestra.KatalogWin]::GetForegroundWindow()
    }

    switch ($islem) {
        'odakla' {
            if ($hwnd -eq [IntPtr]::Zero) { return @{ ok = $false; kod = 'pencere_bulunamadi'; hata = 'Pencere bulunamadi.' } }
            if ([Orkestra.KatalogWin]::IsIconic($hwnd)) { [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_RESTORE) }
            [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd)
            return @{ ok = $true; islem = $islem; mesaj = "$hedefAd penceresini one getirdim." }
        }
        'kucult' {
            [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_MINIMIZE)
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereyi kuculttum.' }
        }
        'buyut' {
            [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_MAXIMIZE)
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereyi buyuttum.' }
        }
        'kapat' {
            [void][Orkestra.KatalogWin]::PostMessage($hwnd, [Orkestra.KatalogWin]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereye kapatma komutu gonderdim.' }
        }
        'tam_ekran' {
            if (-not [string]::IsNullOrWhiteSpace($hedefAd) -and $hwnd -ne [IntPtr]::Zero) { [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd); Start-Sleep -Milliseconds 60 }
            [Orkestra.KatalogWin]::SendCombo(@([uint16]0x7A))
            return @{ ok = $true; islem = $islem; mesaj = 'Tam ekrani degistirdim.' }
        }
        'masaustu' {
            (New-Object -ComObject Shell.Application).ToggleDesktop()
            return @{ ok = $true; islem = $islem; mesaj = 'Masaustunu gosterdim.' }
        }
        'tumunu_kucult' {
            (New-Object -ComObject Shell.Application).MinimizeAll()
            return @{ ok = $true; islem = $islem; mesaj = 'Tum pencereleri kuculttum.' }
        }
        'geri_al' {
            (New-Object -ComObject Shell.Application).UndoMinimizeALL()
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereleri geri getirdim.' }
        }
        'yeni_sekme' {
            if (-not [string]::IsNullOrWhiteSpace($hedefAd) -and $hwnd -ne [IntPtr]::Zero) { [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd); Start-Sleep -Milliseconds 60 }
            [Orkestra.KatalogWin]::SendCombo(@([uint16]0x11, [uint16]0x54))
            return @{ ok = $true; islem = $islem; mesaj = 'Yeni sekme actim.' }
        }
        'yan_yana_sol' {
            if (-not [string]::IsNullOrWhiteSpace($hedefAd) -and $hwnd -ne [IntPtr]::Zero) { [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd); Start-Sleep -Milliseconds 60 }
            [Orkestra.KatalogWin]::SendCombo(@([uint16]0x5B, [uint16]0x25))
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereyi sola yasladim.' }
        }
        'ekrani_bol' {
            if (-not [string]::IsNullOrWhiteSpace($hedefAd) -and $hwnd -ne [IntPtr]::Zero) { [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd); Start-Sleep -Milliseconds 60 }
            [Orkestra.KatalogWin]::SendCombo(@([uint16]0x5B, [uint16]0x25))
            return @{ ok = $true; islem = $islem; mesaj = 'Ekrani boldum.' }
        }
        'yan_yana_sag' {
            if (-not [string]::IsNullOrWhiteSpace($hedefAd) -and $hwnd -ne [IntPtr]::Zero) { [void][Orkestra.KatalogWin]::SetForegroundWindow($hwnd); Start-Sleep -Milliseconds 60 }
            [Orkestra.KatalogWin]::SendCombo(@([uint16]0x5B, [uint16]0x27))
            return @{ ok = $true; islem = $islem; mesaj = 'Pencereyi saga yasladim.' }
        }
        default {
            return @{ ok = $false; kod = 'gecersiz_pencere'; hata = 'Desteklenmeyen pencere islemi.' }
        }
    }
}

function Handle-EkranGoruntusu($req) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $mod = if ($req.mod -eq 'pencere') { 'pencere' } else { 'tam' }
    $resimler = [Environment]::GetFolderPath('MyPictures')
    $klasor = Join-Path $resimler 'Ekran Görüntüleri'
    if (-not (Test-Path $klasor)) { New-Item -ItemType Directory -Path $klasor -Force | Out-Null }
    $zaman = Get-Date -Format 'yyyyMMdd-HHmmss'
    $dosyaAdi = "Nova-$zaman.png"
    $tamYol = Join-Path $klasor $dosyaAdi

    if ($mod -eq 'pencere') {
        Ensure-WinHelper
        $fg = [Orkestra.KatalogWin]::GetForegroundWindow()
        $rect = New-Object Orkestra.KatalogWin+RECT
        if ($fg -ne [IntPtr]::Zero -and [Orkestra.KatalogWin]::GetWindowRect($fg, [ref]$rect) -and ($rect.Right - $rect.Left) -gt 20 -and ($rect.Bottom - $rect.Top) -gt 20) {
            $x = $rect.Left; $y = $rect.Top; $w = $rect.Right - $rect.Left; $h = $rect.Bottom - $rect.Top
        } else {
            $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
            $x = $b.X; $y = $b.Y; $w = $b.Width; $h = $b.Height
        }
    } else {
        $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
        $x = $b.X; $y = $b.Y; $w = $b.Width; $h = $b.Height
    }

    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
        $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size)
        $bmp.Save($tamYol, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose()
        $bmp.Dispose()
    }
    return @{ ok = $true; mod = $mod; yol = $tamYol; dosya = $dosyaAdi; genislik = $w; yukseklik = $h; mesaj = "Ekran goruntusunu kaydettim: $dosyaAdi." }
}

function Handle-Pano($req) {
    $islem = [string]$req.islem
    if ($islem -eq 'oku') {
        $metin = Get-Clipboard -Raw -ErrorAction SilentlyContinue
        if ($null -eq $metin) { $metin = '' }
        return @{ ok = $true; islem = 'oku'; metin = [string]$metin; uzunluk = ([string]$metin).Length }
    }
    if ($islem -eq 'yaz') {
        $metin = [string]$req.metin
        Set-Clipboard -Value $metin
        return @{ ok = $true; islem = 'yaz'; uzunluk = $metin.Length; mesaj = 'Panoya kopyaladim.' }
    }
    return @{ ok = $false; kod = 'gecersiz_pano'; hata = 'Pano islemi oku veya yaz olmali.' }
}

function Handle-Kisayol($req) {
    $ad = [string]$req.ad
    if ($ad -eq 'gorev_yoneticisi') {
        Start-Process 'taskmgr.exe'
        return @{ ok = $true; ad = $ad; mesaj = 'Gorev Yoneticisini actim.' }
    }
    Ensure-WinHelper
    $harita = @{
        'kopyala' = @([uint16]0x11, [uint16]0x43)
        'yapistir' = @([uint16]0x11, [uint16]0x56)
        'kes' = @([uint16]0x11, [uint16]0x58)
        'geri_al' = @([uint16]0x11, [uint16]0x5A)
        'yinele' = @([uint16]0x11, [uint16]0x59)
        'tumunu_sec' = @([uint16]0x11, [uint16]0x41)
        'kaydet' = @([uint16]0x11, [uint16]0x53)
        'yeni_sekme' = @([uint16]0x11, [uint16]0x54)
        'sekmeyi_kapat' = @([uint16]0x11, [uint16]0x57)
        'yenile' = @([uint16]0x74)
        'bul' = @([uint16]0x11, [uint16]0x46)
        'yakinlastir' = @([uint16]0x11, [uint16]0xBB)
        'uzaklastir' = @([uint16]0x11, [uint16]0xBD)
    }
    if (-not $harita.ContainsKey($ad)) {
        return @{ ok = $false; kod = 'kisayol_izinsiz'; hata = "Bu kisayola izin verilmiyor: $ad" }
    }
    [Orkestra.KatalogWin]::SendCombo([uint16[]]$harita[$ad])
    return @{ ok = $true; ad = $ad; mesaj = "$ad kisayolunu gonderdim." }
}

function Handle-SistemBilgi($req) {
    $konu = if ([string]::IsNullOrWhiteSpace([string]$req.konu)) { 'ozet' } else { [string]$req.konu }
    $sonuc = @{ ok = $true; konu = $konu }

    if ($konu -in @('ozet', 'pil')) {
        $bat = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($bat) {
            $sarjda = $bat.BatteryStatus -in @(2, 6, 7, 8, 9)
            $sonuc['pil'] = @{ yuzde = [int]$bat.EstimatedChargeRemaining; sarjda = $sarjda }
        } else {
            $sonuc['pil'] = $null
        }
    }
    if ($konu -in @('ozet', 'disk')) {
        $diskler = @()
        foreach ($d in [System.IO.DriveInfo]::GetDrives()) {
            try {
                if (-not $d.IsReady -or $d.TotalSize -le 0) { continue }
                $ad = $d.Name.TrimEnd('\', ':')
                $bosGb = [Math]::Round($d.AvailableFreeSpace / 1GB, 1)
                $toplamGb = [Math]::Round($d.TotalSize / 1GB, 1)
                $diskler += @{ ad = $ad; bosGb = $bosGb; toplamGb = $toplamGb }
            } catch {}
        }
        $sonuc['diskler'] = $diskler
    }
    if ($konu -in @('ozet', 'ram', 'sistem')) {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction SilentlyContinue
        if ($os) {
            $toplamGb = [Math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
            $bosGb = [Math]::Round($os.FreePhysicalMemory / 1MB, 1)
            $kullanilanGb = [Math]::Round($toplamGb - $bosGb, 1)
            $yuzde = if ($toplamGb -gt 0) { [Math]::Round(($kullanilanGb / $toplamGb) * 100) } else { 0 }
            if ($konu -in @('ozet', 'ram')) {
                $sonuc['ram'] = @{ kullanilanGb = $kullanilanGb; toplamGb = $toplamGb; yuzde = $yuzde }
            }
            if ($konu -in @('ozet', 'sistem')) {
                $calisma = (Get-Date) - $os.LastBootUpTime
                $sonuc['sistem'] = @{
                    ad = $os.Caption
                    surum = $os.Version
                    derleme = $os.BuildNumber
                    calismaSaati = [Math]::Round($calisma.TotalHours, 1)
                }
            }
        }
    }
    if ($konu -in @('ozet', 'cpu')) {
        $cpu = Get-CimInstance -ClassName Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($cpu) {
            $sonuc['cpu'] = @{ ad = $cpu.Name.Trim(); yuzde = if ($null -ne $cpu.LoadPercentage) { [int]$cpu.LoadPercentage } else { 0 } }
        }
    }
    if ($konu -in @('ozet', 'ag')) {
        $ssid = $null
        try {
            $wlan = & netsh wlan show interfaces 2>$null
            $ssidLine = $wlan | Where-Object { $_ -match '^\s*SSID\s*:\s*(.+)$' } | Select-Object -First 1
            if ($ssidLine -and $ssidLine -match ':\s*(.+)$') { $ssid = $Matches[1].Trim() }
        } catch {}
        $ipler = @()
        try {
            foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
                if ($nic.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
                if ($nic.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }
                foreach ($ua in $nic.GetIPProperties().UnicastAddresses) {
                    if ($ua.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
                        $ipStr = $ua.Address.ToString()
                        if (-not $ipStr.StartsWith('127.') -and -not $ipStr.StartsWith('169.254.')) {
                            $ipler += @{ arayuz = $nic.Name; ip = $ipStr }
                        }
                    }
                }
            }
        } catch {}
        $sonuc['ag'] = @{ wifi = $ssid; ipler = ($ipler | Select-Object -First 5) }
    }
    if ($konu -in @('pencereler', 'uygulamalar')) {
        $acik = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
            $_.MainWindowHandle -ne [IntPtr]::Zero -and -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle)
        } | Select-Object -First 25 | ForEach-Object {
            @{ surec = $_.ProcessName; baslik = $_.MainWindowTitle; pid = $_.Id; ramMb = [Math]::Round($_.WorkingSet64 / 1MB) }
        })
        if ($konu -eq 'pencereler') { $sonuc['pencereler'] = $acik } else { $sonuc['uygulamalar'] = $acik }
    }
    return $sonuc
}

function Handle-Guc($req) {
    $islem = [string]$req.islem
    Ensure-WinHelper
    switch ($islem) {
        'kilitle' {
            [void][Orkestra.KatalogWin]::LockWorkStation()
            return @{ ok = $true; islem = 'kilitle'; mesaj = 'Bilgisayari kilitledim.' }
        }
        'uyku' {
            [void][Orkestra.KatalogWin]::SetSuspendState($false, $false, $false)
            return @{ ok = $true; islem = 'uyku'; mesaj = 'Bilgisayari uyku moduna aldim.' }
        }
        'yeniden_baslat' {
            Start-Process 'shutdown.exe' -ArgumentList '/r /t 3' -WindowStyle Hidden
            return @{ ok = $true; islem = 'yeniden_baslat'; mesaj = 'Bilgisayar yeniden baslatiliyor.' }
        }
        'kapat' {
            Start-Process 'shutdown.exe' -ArgumentList '/s /t 3' -WindowStyle Hidden
            return @{ ok = $true; islem = 'kapat'; mesaj = 'Bilgisayar kapatiliyor.' }
        }
        'oturumu_kapat' {
            [void][Orkestra.KatalogWin]::ExitWindowsEx(0, 0)
            return @{ ok = $true; islem = 'oturumu_kapat'; mesaj = 'Oturum kapatiliyor.' }
        }
        default {
            return @{ ok = $false; kod = 'gecersiz_guc'; hata = 'Gecersiz guc islemi.' }
        }
    }
}

$calistirilabilirUzantilar = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($u in @(
    '.exe', '.com', '.bat', '.cmd', '.ps1', '.psm1', '.vbs', '.vbe',
    '.js', '.jse', '.wsf', '.wsh', '.msi', '.msp', '.msix', '.appx',
    '.appxbundle', '.scr', '.pif', '.cpl', '.hta', '.reg', '.jar',
    '.lnk', '.url', '.appref-ms', '.application', '.gadget', '.inf',
    '.scf', '.sct', '.chm', '.dll', '.sys', '.ps1xml', '.xll'
)) { [void]$calistirilabilirUzantilar.Add($u) }

try {
    $eylem = [string]$req.eylem
    switch ($eylem) {
        'uygulama_ac' { $sonuc = Handle-UygulamaAc $req }
        'uygulama_kapat' { $sonuc = Handle-UygulamaKapat $req }
        'ac' {
            $hedef = [string]$req.hedef
            $engelli = $false
            if ($hedef -notmatch '^https?://') {
                $klasorMu = $false
                try { $klasorMu = Test-Path -LiteralPath $hedef -PathType Container } catch { $klasorMu = $false }
                if (-not $klasorMu) {
                    $temizHedef = $hedef.Trim().TrimEnd('.', ' ')
                    $uzanti = [System.IO.Path]::GetExtension($temizHedef).ToLowerInvariant()
                    if ($uzanti -and $calistirilabilirUzantilar.Contains($uzanti)) {
                        $engelli = $true
                    }
                }
            }
            if ($engelli) {
                $sonuc = @{
                    ok = $false
                    kod = 'calistirilabilir_engel'
                    hata = 'Guvenlik: program ve betik dosyalari "ac" ile calistirilmaz. Uygulama acmak icin adini soyle.'
                }
            } else {
                Start-Process -FilePath $hedef
                $sonuc = @{ ok = $true; hedef = $hedef; mesaj = 'Actim.' }
            }
        }
        'ayar_ac' {
            $uri = [string]$req.uri
            Start-Process -FilePath $uri
            $sonuc = @{ ok = $true; uri = $uri; mesaj = 'Ayar sayfasini actim.' }
        }
        'ayar_degistir' { $sonuc = Handle-AyarDegistir $req }
        'ses' {
            Ensure-WinHelper
            $seviye = if ($null -ne $req.seviye) { [int]$req.seviye } else { -1 }
            $fark = if ($null -ne $req.fark) { [int]$req.fark } else { 0 }
            $sessizMod = if ($null -ne $req.sessizMod) { [string]$req.sessizMod } else { '' }
            $sonuc = [Orkestra.KatalogWin]::SesIslem($seviye, $fark, $sessizMod)
        }
        'parlaklik' { $sonuc = Handle-Parlaklik $req }
        'medya' { $sonuc = Handle-Medya $req }
        'pencere' { $sonuc = Handle-Pencere $req }
        'ekran_goruntusu' { $sonuc = Handle-EkranGoruntusu $req }
        'pano' { $sonuc = Handle-Pano $req }
        'kisayol' { $sonuc = Handle-Kisayol $req }
        'sistem_bilgi' { $sonuc = Handle-SistemBilgi $req }
        'guc' { $sonuc = Handle-Guc $req }
        default {
            $sonuc = @{ ok = $false; kod = 'bilinmeyen_eylem'; hata = "Desteklenmeyen katalog eylemi: $eylem" }
        }
    }
    Write-JsonOut $sonuc
} catch {
    Write-JsonOut @{ ok = $false; kod = 'katalog_hatasi'; hata = $_.Exception.Message }
}
