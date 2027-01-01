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

        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);

        /** Windows arkadaki sürecin öne getirme isteğini sessizce reddeder; boş bir fare olayı hakkı verir. Sonuç gerçekten bakılarak söylenir. */
        public static bool OneGetir(IntPtr hWnd) {
            if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
            if (IsIconic(hWnd)) ShowWindow(hWnd, SW_RESTORE);
            for (int i = 0; i < 6; i++) {
                if (GetForegroundWindow() == hWnd) return true;
                var bos = new INPUT[1];
                bos[0].type = 0;
                bos[0].u.mi.dwFlags = 0x0001;
                SendInput(1, bos, Marshal.SizeOf(typeof(INPUT)));
                SetForegroundWindow(hWnd);
                System.Threading.Thread.Sleep(60);
            }
            return GetForegroundWindow() == hWnd;
        }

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

function Find-TargetWindow([string]$name, [switch]$uygulama, [string]$exe, [string[]]$haric) {
    if ([string]::IsNullOrWhiteSpace($name)) { return $null }
    $norm = Normalize-Tr $name
    if (-not $norm) { return $null }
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
    if ($exe -match '\.exe$') { $terms += Normalize-Tr ([IO.Path]::GetFileNameWithoutExtension($exe)) }
    # Süreç adından gidilmez: explorer.exe'nin "ana penceresi" görev çubuğudur. Görünen gerçek pencerelere, öndekinden başlayarak bakılır.
    if (-not ('Orkestra.Diz' -as [type])) { Add-Type -TypeDefinition $dizKodu }
    $pencereler = @([Orkestra.Diz]::Oku()['pencereler'] | Where-Object { $haric -notcontains $_['id'] } | ForEach-Object {
        [pscustomobject]@{ hwnd = [IntPtr][long]$_['id']; surec = (Normalize-Tr $_['surec']); baslik = (Normalize-Tr $_['baslik']) }
    })
    # Bir ürünün tam adı, aynı adlı sürecin farklı başlıklı başka bir penceresinden önce gelir.
    if ($norm.Contains(' ') -and -not $aliasMap.ContainsKey($norm)) {
        foreach ($p in $pencereler) { if ($norm -eq $p.baslik) { return $p.hwnd } }
        if ($uygulama) {
            $pencereler = @($pencereler | Where-Object { -not $_.baslik.StartsWith("$norm ") })
        }
    }
    foreach ($p in $pencereler) { if ($terms -contains $p.surec) { return $p.hwnd } }
    foreach ($p in $pencereler) { if ($terms -contains $p.baslik) { return $p.hwnd } }
    if ($uygulama) {
        # Bir başlığın ortasındaki ad başka bir uygulama, oyun veya tarayıcı sekmesi olabilir.
        foreach ($p in $pencereler) {
            foreach ($t in $terms) {
                if ($p.surec -eq ($t -replace ' ', '') -or ($t.Length -ge 3 -and $p.baslik.EndsWith(" $t"))) { return $p.hwnd }
            }
        }
        return $null
    }
    foreach ($p in $pencereler) {
        foreach ($t in $terms) { if (($p.surec -and $p.surec.Contains($t)) -or ($p.baslik -and $p.baslik.Contains($t))) { return $p.hwnd } }
    }
    return $null
}

function TerminalMi([string]$hedef) {
    return (Normalize-Tr $hedef) -match '\b(powershell|pwsh|cmd|terminal|windowsterminal|wt|bash|wsl|conhost|openconsole|mintty|putty|wezterm|alacritty|warp|komut istemi|command prompt|ubuntu|debian)\b'
}

function BaslikEslesirMi([string]$baslik, [string]$ad) {
    return ($ad -replace ' ', '').Length -ge 3 -and $baslik -match ('\b' + [regex]::Escape($ad) + '\b')
}

function Open-TargetWindow($ad, $hedef, $req, $acilisSaati) {
    Ensure-WinHelper
    $hwnd = Find-TargetWindow $ad -uygulama -exe $hedef
    $zaten = [bool]$hwnd
    if ($hedef -and (-not $hwnd -or $req.yeni)) {
        if (-not ('Orkestra.Diz' -as [type])) { Add-Type -TypeDefinition $dizKodu }
        $onceki = @([Orkestra.Diz]::Oku()['pencereler'] | ForEach-Object { $_['id'] })
        $haric = if ($req.yeni) { $onceki } else { @() }
        try { Start-Process -FilePath $hedef }
        catch { return @{ ok = $false; kod = 'baslatilamadi'; hata = 'Uygulama başlatılamadı.' } }
        do {
            $hwnd = Find-TargetWindow $ad -uygulama -exe $hedef -haric $haric
            if ($hwnd) { break }
            # Başlığı adından farklı uygulama: açılıştan sonra doğup öne geçen pencere onundur.
            if ($acilisSaati.ElapsedMilliseconds -gt 3500) {
                $ondeki = [Orkestra.KatalogWin]::GetForegroundWindow()
                $yeniler = @([Orkestra.Diz]::Oku()['pencereler'] | Where-Object { $onceki -notcontains $_['id'] -and $_['id'] -eq $ondeki.ToString() })
                if ($yeniler.Count) { $hwnd = $ondeki; break }
            }
            Start-Sleep -Milliseconds 180
        } while ($acilisSaati.ElapsedMilliseconds -lt 9000)
        if (-not $hwnd -and $zaten) { $hwnd = Find-TargetWindow $ad -uygulama -exe $hedef }
    }
    if (-not $hwnd) {
        return @{ ok = $false; ad = $ad; onde = $false; kod = 'pencere_bulunamadi'; hata = "$ad penceresi görünmedi." }
    }
    [void][Orkestra.KatalogWin]::OneGetir($hwnd)
    $pencere = $null
    if ($req.yeni) {
        $pencere = [Orkestra.Diz]::Oku()['pencereler'] | Where-Object { $_['id'] -eq $hwnd.ToString() } | Select-Object -First 1
    }
    if (-not [Orkestra.KatalogWin]::IsWindowVisible($hwnd) -or ($req.yeni -and -not $pencere)) {
        return @{ ok = $false; ad = $ad; onde = $false; kod = 'pencere_bulunamadi'; hata = "$ad penceresi kayboldu." }
    }
    if ([Orkestra.KatalogWin]::IsIconic($hwnd) -or [Orkestra.KatalogWin]::GetForegroundWindow() -ne $hwnd) {
        return @{ ok = $false; ad = $ad; onde = $false; kod = 'one_gelmedi'; mesaj = "$ad açık ama öne gelmedi." }
    }
    return @{ ok = $true; ad = $ad; onde = $true; zatenAcik = $zaten; pencere = $pencere; mesaj = "$ad açık ve önde." }
}

function Handle-UygulamaAc($req) {
    $acilisSaati = [Diagnostics.Stopwatch]::StartNew()
    $ad = [string]$req.ad
    $norm = Normalize-Tr $ad
    if (-not $norm) { return @{ ok = $false; kod = 'gecersiz_istek'; hata = 'Uygulama adi anlasilamadi.' } }
    $dogrudanHedef = if ($null -ne $req.hedef) { [string]$req.hedef } else { '' }
    if (-not [string]::IsNullOrWhiteSpace($dogrudanHedef) -and $req.izin -notlike 'shell:AppsFolder\*') {
        if (((TerminalMi $dogrudanHedef) -or $req.izin) -and $req.izin -cne $dogrudanHedef) {
            return @{ ok = $false; onayGerekli = $true; hedef = $dogrudanHedef }
        }
        $sonuc = Open-TargetWindow $ad $dogrudanHedef $req $acilisSaati
        if ($sonuc.kod -ne 'baslatilamadi') { return $sonuc }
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
    # 2. Kismi eslesme: once basindan, sonra icinden. Birden cok ad uyuyorsa tahmin edilmez, secim istenir.
    foreach ($bastan in $true, $false) {
        foreach ($t in $terimler) {
            if ($secilen -or (-not $bastan -and $t.Length -lt 3)) { continue }
            $uyan = @($apps | Where-Object {
                $n = Normalize-Tr $_.Name
                if ($bastan) { $n.StartsWith($t) } else { $n.Contains($t) }
            })
            $adlar = @($uyan | ForEach-Object { [string]$_.Name } | Select-Object -Unique)
            if ($adlar.Count -gt 1) {
                return @{ ok = $false; kod = 'secim_gerekli'; secenekler = @($adlar | Select-Object -First 6) }
            }
            if ($uyan.Count) { $secilen = $uyan[0] }
        }
    }

    if ($secilen) {
        $hedef = "shell:AppsFolder\$($secilen.AppID)"
        if (((TerminalMi "$($secilen.Name) $hedef") -or $req.izin) -and $req.izin -cne $hedef) {
            return @{ ok = $false; onayGerekli = $true; hedef = $hedef }
        }
        return Open-TargetWindow $secilen.Name $hedef $req $acilisSaati
    }
    if (-not $req.izin -and -not (TerminalMi $ad)) {
        $acik = Open-TargetWindow $ad $null $req $acilisSaati
        if ($acik.kod -ne 'pencere_bulunamadi') { return $acik }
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
    $surecler = @{}
    $cerceveler = @()
    $gorulen = New-Object System.Collections.Generic.HashSet[int]

    foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {
        $pn = $p.ProcessName.ToLowerInvariant()
        if ($pn -eq 'applicationframehost') { $cerceveler += $p.Id; continue }
        if ($pn -eq 'explorer' -or $pn -eq 'system' -or $pn -eq 'idle') { continue }
        $surecler[$p.Id] = $p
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

    $barindirilan = @(if (-not $zorla -and $cerceveler.Count) {
        if (-not ('Orkestra.Diz' -as [type])) { Add-Type -TypeDefinition $dizKodu }
        $pencereler = @([Orkestra.Diz]::Oku()['pencereler'] | Where-Object { $cerceveler -contains $_['pid'] })
        if ($pencereler.Count -and -not ('Orkestra.KapatmaCercevesi' -as [type])) {
            Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
namespace Orkestra {
    public static class KapatmaCercevesi {
        delegate bool Ziyaret(IntPtr h, IntPtr veri);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Ziyaret ziyaret, IntPtr veri);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder ad, int kapasite);
        public static int[] UygulamaPidleri(IntPtr h) {
            var pidler = new HashSet<int>();
            EnumChildWindows(h, delegate(IntPtr cocuk, IntPtr veri) {
                var sinif = new StringBuilder(64);
                GetClassName(cocuk, sinif, sinif.Capacity);
                if (sinif.ToString() == "Windows.UI.Core.CoreWindow") {
                    int pid;
                    GetWindowThreadProcessId(cocuk, out pid);
                    if (pid != 0) pidler.Add(pid);
                }
                return true;
            }, IntPtr.Zero);
            var sonuc = new int[pidler.Count];
            pidler.CopyTo(sonuc);
            return sonuc;
        }
    }
}
'@
        }
        foreach ($w in $pencereler) {
            $hwnd = [IntPtr][long]$w['id']
            $pidler = @([Orkestra.KapatmaCercevesi]::UygulamaPidleri($hwnd) | Where-Object { $surecler.ContainsKey($_) })
            if ($pidler.Count -ne 1) { continue }
            $p = $surecler[$pidler[0]]
            if ($arananSurecler -contains $p.ProcessName -or
                (-not $surecHaritasi.ContainsKey($norm) -and (BaslikEslesirMi (Normalize-Tr $w['baslik']) $norm))) {
                [pscustomobject]@{ Hwnd = $hwnd; HostId = $w['pid']; Surec = $p }
            }
        }
    })

    $uygulamalar = @($hedefler | ForEach-Object { $_.ProcessName })
    $uygulamalar += @($barindirilan | ForEach-Object { $_.Surec.ProcessName })
    if (@($uygulamalar | Sort-Object -Unique).Count -gt 1) {
        return @{ ok = $false; kod = 'belirsiz'; hata = 'Birden fazla uygulama eslesti. Tam adini belirtin.' }
    }
    if ($hedefler.Count -eq 0 -and $barindirilan.Count -eq 0) {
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

    # Barindirilan pencereyi paylasilan sureci durdurmadan kapat.
    if ($barindirilan.Count) { Ensure-WinHelper }
    foreach ($w in $barindirilan) {
        $sahip = 0
        [void][Orkestra.KatalogWin]::GetWindowThreadProcessId($w.Hwnd, [ref]$sahip)
        if ($sahip -eq $w.HostId -and
            [Orkestra.KapatmaCercevesi]::UygulamaPidleri($w.Hwnd) -contains $w.Surec.Id) {
            [void][Orkestra.KatalogWin]::PostMessage($w.Hwnd, [Orkestra.KatalogWin]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
        }
    }

    $pencereli = @()
    $barindirilanPidler = @($barindirilan | ForEach-Object { $_.Surec.Id })
    foreach ($p in $hedefler) {
        if ($barindirilanPidler -contains $p.Id) { continue }
        try {
            if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
                [void]$p.CloseMainWindow()
                $pencereli += $p
            }
        } catch {}
    }

    if ($pencereli.Count -eq 0 -and $barindirilan.Count -eq 0) {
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
        foreach ($w in $barindirilan) {
            $sahip = 0
            [void][Orkestra.KatalogWin]::GetWindowThreadProcessId($w.Hwnd, [ref]$sahip)
            if ($sahip -eq $w.HostId -and [Orkestra.KatalogWin]::IsWindowVisible($w.Hwnd)) {
                $kalan += $w.Surec.Id
            }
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

    return @{ ok = $true; ad = $ad; kapatilan = ($pencereli.Count + $barindirilan.Count); mesaj = "$ad kapattim." }
}

function Invoke-WinRtRadio([string]$kind, [string]$deger) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    function Await-WinRt($task, $resultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
        $netTask = $asTask.Invoke($null, @($task))
        if (-not $netTask.Wait(4500)) { return $null }
        return $netTask.Result
    }
    function RadyoDurumu([object]$st) {
        switch ([string]$st) {
            'On' { return 'acik' }
            'Off' { return 'kapali' }
            'Disabled' { return 'devre_disi' }
            default { return 'bilinmiyor' }
        }
    }
    [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioState,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioKind,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null

    $access = Await-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
    if ($access -ne [Windows.Devices.Radios.RadioAccessStatus]::Allowed) {
        return @{ ok = $false; dogrulandi = $false; kod = 'radyo_izni_yok'; ayar = $kind; hata = "Radyo erisim izni verilmedi ($access)." }
    }
    $radios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    $targetKind = if ($kind -eq 'wifi') { [Windows.Devices.Radios.RadioKind]::WiFi } else { [Windows.Devices.Radios.RadioKind]::Bluetooth }
    $radio = $radios | Where-Object { $_.Kind -eq $targetKind } | Select-Object -First 1
    $etiket = if ($kind -eq 'wifi') { 'Wi-Fi' } else { 'Bluetooth' }
    if (-not $radio) {
        return @{ ok = $false; dogrulandi = $false; kod = 'radyo_yok'; ayar = $kind; hata = "Bu bilgisayarda $etiket aygiti bulunamadi." }
    }
    $onceki = RadyoDurumu $radio.State
    if ($deger -eq 'oku') {
        if ($onceki -eq 'bilinmiyor') {
            return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $kind; onceki = 'bilinmiyor'; yeni = 'bilinmiyor'; hata = "$etiket durumu okunamadi." }
        }
        return @{ ok = $true; dogrulandi = $true; ayar = $kind; onceki = $onceki; yeni = $onceki; mesaj = "$etiket su an $onceki." }
    }
    $hedefState = if ($deger -eq 'ac') { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
    $beklenen = if ($deger -eq 'ac') { 'acik' } else { 'kapali' }
    $sonucDurum = Await-WinRt ($radio.SetStateAsync($hedefState)) ([Windows.Devices.Radios.RadioAccessStatus])
    if ($sonucDurum -ne [Windows.Devices.Radios.RadioAccessStatus]::Allowed) {
        return @{ ok = $false; dogrulandi = $false; kod = 'radyo_izni_yok'; ayar = $kind; onceki = $onceki; yeni = $onceki; hata = "$etiket degistirilemedi ($sonucDurum)." }
    }
    # Degisiklik gercekten olmus mu diye radyo durumunu yeniden oku; yalniz dogrulanan sonucu bildir.
    $gercekYeni = 'bilinmiyor'
    for ($deneme = 0; $deneme -lt 6; $deneme++) {
        $guncelRadios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        $guncelRadio = if ($guncelRadios) { $guncelRadios | Where-Object { $_.Kind -eq $targetKind } | Select-Object -First 1 } else { $radio }
        $gercekYeni = if ($guncelRadio) { RadyoDurumu $guncelRadio.State } else { 'bilinmiyor' }
        if ($gercekYeni -eq $beklenen) { break }
        Start-Sleep -Milliseconds 100
    }
    if ($gercekYeni -eq 'bilinmiyor') {
        return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $kind; onceki = $onceki; yeni = 'bilinmiyor'; hata = "$etiket komutunu gonderdim ama gercek durumu okunamadi." }
    }
    if ($gercekYeni -ne $beklenen) {
        return @{ ok = $false; dogrulandi = $false; kod = 'degismedi'; ayar = $kind; onceki = $onceki; yeni = $gercekYeni; hata = "$etiket degismedi; su an hala $gercekYeni." }
    }
    return @{ ok = $true; dogrulandi = $true; ayar = $kind; onceki = $onceki; yeni = $gercekYeni; mesaj = "$etiket $gercekYeni yaptim, onceki: $onceki." }
}

function Handle-AyarDegistir($req) {
    $ayar = [string]$req.ayar
    $deger = [string]$req.deger
    switch ($ayar) {
        'karanlik_tema' {
            $path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
            $mevcut = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
            $onceki = if ($null -ne $mevcut -and $null -ne $mevcut.AppsUseLightTheme) {
                if ([int]$mevcut.AppsUseLightTheme -eq 0) { 'koyu' } else { 'acik' }
            } else { 'bilinmiyor' }
            if ($deger -eq 'oku') {
                if ($onceki -eq 'bilinmiyor') {
                    return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $ayar; onceki = 'bilinmiyor'; yeni = 'bilinmiyor'; hata = 'Tema durumu okunamadi.' }
                }
                return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Tema su an $onceki." }
            }
            $hedefLight = if ($deger -in @('ac', 'koyu')) { 0 } else { 1 }
            $beklenen = if ($hedefLight -eq 0) { 'koyu' } else { 'acik' }
            Set-ItemProperty -Path $path -Name 'AppsUseLightTheme' -Value $hedefLight -Type DWord
            Set-ItemProperty -Path $path -Name 'SystemUsesLightTheme' -Value $hedefLight -Type DWord
            Ensure-WinHelper
            [Orkestra.KatalogWin]::BroadcastThemeChange()
            $sonra = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
            $gercekYeni = if ($null -ne $sonra -and $null -ne $sonra.AppsUseLightTheme) {
                if ([int]$sonra.AppsUseLightTheme -eq 0) { 'koyu' } else { 'acik' }
            } else { 'bilinmiyor' }
            if ($gercekYeni -eq 'bilinmiyor') {
                return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $ayar; onceki = $onceki; yeni = 'bilinmiyor'; hata = 'Tema degistirildi ama guncel durumu okunamadi.' }
            }
            if ($gercekYeni -ne $beklenen) {
                return @{ ok = $false; dogrulandi = $false; kod = 'degismedi'; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; hata = "Tema degismedi; su an hala $gercekYeni." }
            }
            $yazi = if ($gercekYeni -eq 'koyu') { "Karanlik temaya gectim, onceki: $onceki." } else { "Aydinlik temaya gectim, onceki: $onceki." }
            return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; mesaj = $yazi }
        }
        'gece_isigi' {
            $nlPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
            $geceDurumuOku = {
                param($hamVeri)
                if ($null -eq $hamVeri) { return 'bilinmiyor' }
                $bytes = [byte[]]$hamVeri
                if ($bytes.Length -lt 25 -or $bytes[0] -ne 0x43 -or $bytes[1] -ne 0x42) { return 'bilinmiyor' }
                if ($bytes[23] -eq 0x10 -and $bytes[24] -eq 0x00) { return 'acik' }
                return 'kapali'
            }
            if (-not (Test-Path $nlPath)) {
                if ($deger -eq 'oku') {
                    return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $ayar; onceki = 'bilinmiyor'; yeni = 'bilinmiyor'; hata = 'Gece isiginin durumu okunamadi.' }
                }
                Start-Process 'ms-settings:nightlight'
                return @{ ok = $true; dogrulandi = $false; ayar = $ayar; onceki = 'bilinmiyor'; yeni = 'ayar_acildi'; mesaj = 'Gece isiginin durumu okunamadigi icin dogrudan degistirmedim; ayar sayfasini actim.' }
            }
            $kayit = Get-ItemProperty -Path $nlPath -Name Data -ErrorAction SilentlyContinue
            $data = if ($null -ne $kayit -and $null -ne $kayit.Data) { [byte[]]$kayit.Data } else { $null }
            $onceki = & $geceDurumuOku $data
            if ($onceki -eq 'bilinmiyor') {
                return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $ayar; onceki = 'bilinmiyor'; yeni = 'bilinmiyor'; hata = 'Gece isigi kaydi okunamadi; tahmin etmeden durdum.' }
            }
            if ($deger -eq 'oku') {
                return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Gece isigi su an $onceki." }
            }
            $acikMi = ($onceki -eq 'acik')
            $hedefAcik = ($deger -in @('ac', 'koyu'))
            $beklenen = if ($hedefAcik) { 'acik' } else { 'kapali' }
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
            $sonraKayit = Get-ItemProperty -Path $nlPath -Name Data -ErrorAction SilentlyContinue
            $sonraData = if ($null -ne $sonraKayit -and $null -ne $sonraKayit.Data) { [byte[]]$sonraKayit.Data } else { $null }
            $gercekYeni = & $geceDurumuOku $sonraData
            if ($gercekYeni -eq 'bilinmiyor') {
                return @{ ok = $false; dogrulandi = $false; kod = 'durum_okunamadi'; ayar = $ayar; onceki = $onceki; yeni = 'bilinmiyor'; hata = 'Gece isigi yazildi ama guncel durumu okunamadi.' }
            }
            if ($gercekYeni -ne $beklenen) {
                return @{ ok = $false; dogrulandi = $false; kod = 'degismedi'; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; hata = "Gece isigi degismedi; su an hala $gercekYeni." }
            }
            $fiil = if ($gercekYeni -eq 'acik') { 'actim' } else { 'kapattim' }
            return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; mesaj = "Gece isigini $fiil, onceki: $onceki." }
        }
        'rahatsiz_etme' {
            $nPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings'
            if (-not (Test-Path $nPath)) { New-Item -Path $nPath -Force | Out-Null }
            $mevcut = Get-ItemProperty -Path $nPath -Name 'NOC_GLOBAL_SETTING_TOASTS_ENABLED' -ErrorAction SilentlyContinue
            $onceki = if ($null -ne $mevcut -and $null -ne $mevcut.NOC_GLOBAL_SETTING_TOASTS_ENABLED) {
                if ([int]$mevcut.NOC_GLOBAL_SETTING_TOASTS_ENABLED -eq 0) { 'acik' } else { 'kapali' }
            } else { 'kapali' }
            if ($deger -eq 'oku') {
                return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $onceki; mesaj = "Rahatsiz etme su an $onceki." }
            }
            $hedefAc = ($deger -eq 'ac')
            $toastDeger = if ($hedefAc) { 0 } else { 1 }
            $beklenen = if ($hedefAc) { 'acik' } else { 'kapali' }
            Set-ItemProperty -Path $nPath -Name 'NOC_GLOBAL_SETTING_TOASTS_ENABLED' -Value $toastDeger -Type DWord
            $sonra = Get-ItemProperty -Path $nPath -Name 'NOC_GLOBAL_SETTING_TOASTS_ENABLED' -ErrorAction SilentlyContinue
            $gercekYeni = if ($null -ne $sonra -and $null -ne $sonra.NOC_GLOBAL_SETTING_TOASTS_ENABLED) {
                if ([int]$sonra.NOC_GLOBAL_SETTING_TOASTS_ENABLED -eq 0) { 'acik' } else { 'kapali' }
            } else { 'bilinmiyor' }
            if ($gercekYeni -ne $beklenen) {
                return @{ ok = $false; dogrulandi = $false; kod = 'degismedi'; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; hata = "Rahatsiz etme modu degismedi; su an $gercekYeni." }
            }
            $fiil = if ($gercekYeni -eq 'acik') { 'actim' } else { 'kapattim' }
            return @{ ok = $true; dogrulandi = $true; ayar = $ayar; onceki = $onceki; yeni = $gercekYeni; mesaj = "Rahatsiz etme modunu $fiil, onceki: $onceki." }
        }
        'wifi' { return Invoke-WinRtRadio 'wifi' $deger }
        'bluetooth' { return Invoke-WinRtRadio 'bluetooth' $deger }
        'ucak_modu' {
            Start-Process 'ms-settings:network-airplanemode'
            return @{ ok = $true; dogrulandi = $false; ayar = 'ucak_modu'; onceki = 'bilinmiyor'; yeni = 'ayar_acildi'; mesaj = 'Ucak modu dogrudan degistirilemedigi icin ayar sayfasini actim.' }
        }
        default {
            return @{ ok = $false; dogrulandi = $false; kod = 'bilinmeyen_ayar'; hata = 'Desteklenmeyen ayar.' }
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

function Medya-Sekmeleri {
    $sekme = @{}
    try {
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
        $ui = [Windows.Automation.AutomationElement]
        $kosul = [Windows.Automation.PropertyCondition]::new($ui::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
        $surecler = @{}
        Get-Process -Name chrome, msedge, firefox, brave, opera -ErrorAction SilentlyContinue |
            ForEach-Object { $surecler[$_.Id] = $_.ProcessName }
        $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
        foreach ($win in $ui::RootElement.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)) {
            $ad = $surecler[$win.Current.ProcessId]
            if (!$ad) { continue }
            foreach ($tab in $win.FindAll([Windows.Automation.TreeScope]::Descendants, $kosul)) {
                # Sayfa icindeki ARIA sekmelerini tarayici sekmesi sayma.
                $ust = $walker.GetParent($tab)
                while ($ust -and ![Windows.Automation.Automation]::Compare($win, $ust)) {
                    if ($ust.Current.ControlType -eq [Windows.Automation.ControlType]::Document) { $ust = $null; break }
                    $ust = $walker.GetParent($ust)
                }
                if ($ust) { $sekme[$ad] = @($sekme[$ad]) + @($tab.Current.Name) }
            }
        }
    } catch { return @{} }
    return $sekme
}

function Medya-Sitesi($kimlik, $baslik, $sekme) {
    if ([string]::IsNullOrWhiteSpace($baslik)) { return }
    $ad = switch -Regex ($kimlik) {
        'chrome' { 'chrome'; break }
        'msedge|microsoftedge' { 'msedge'; break }
        'firefox|^[0-9a-f]{16}$' { 'firefox'; break }
        'brave' { 'brave'; break }
        'opera' { 'opera'; break }
    }
    if (!$ad) { return }
    $uyan = @(foreach ($satir in $sekme[$ad]) {
        $isim = $satir -replace '^\(\d+\)\s+', ''
        if ($isim -match '^(.+?)\s+[-|]\s+(youtube|netflix|spotify)$' -and
            [string]::Equals($Matches[1].Trim(), $baslik.Trim(), [StringComparison]::OrdinalIgnoreCase)) {
            $Matches[2].ToLowerInvariant()
        }
    })
    if ($uyan.Count -eq 1) { return $uyan[0] }
}

# Windows medya oturumlari: durum okunur, yalniz istenen uygulamaya kesin oynat/duraklat gider.
function Medya-Oturumlari($req) {
    $islem = [string]$req.islem
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $yonetici = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $ozellik = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    $gorev = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    function Bekle($islemi, $tip) {
        $t = $gorev.MakeGenericMethod($tip).Invoke($null, @($islemi))
        if (-not $t.Wait(3000)) { throw 'zaman asimi' }
        return $t.Result
    }
    $oturumlar = @((Bekle ($yonetici::RequestAsync()) $yonetici).GetSessions())

    if ($islem -eq 'listele') {
        $sekmeler = if ($oturumlar.Count) { Medya-Sekmeleri } else { @{} }
        $liste = @(foreach ($o in $oturumlar) {
            $baslik = ''; $sanatci = ''
            try { $b = Bekle ($o.TryGetMediaPropertiesAsync()) $ozellik; $baslik = [string]$b.Title; $sanatci = [string]$b.Artist } catch { }
            $siteler = @(Medya-Sitesi $o.SourceAppUserModelId $baslik $sekmeler)
            $parca = (@($sanatci, $baslik) | Where-Object { $_ }) -join ' - '
            if ($parca.Length -gt 120) { $parca = $parca.Substring(0, 120) }
            @{ kimlik = [string]$o.SourceAppUserModelId; durum = [string]$o.GetPlaybackInfo().PlaybackStatus; siteler = $siteler; parca = $parca }
        })
        $acik = @(Get-Process -Name spotify, vlc, itunes, applemusic, tidal, deezer -ErrorAction SilentlyContinue |
            Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | ForEach-Object {
                $yas = 9999
                try { $yas = [int]((Get-Date) - $_.StartTime).TotalSeconds } catch { }
                @{ ad = $_.ProcessName.ToLowerInvariant(); yasSn = $yas }
            })
        return @{ ok = $true; oturumlar = $liste; acik = $acik }
    }

    $kabul = $false
    $aday = @($oturumlar | Where-Object { $_.SourceAppUserModelId -ceq $req.kimlik })
    if ($aday.Count -ne 1) { return @{ ok = $false } }
    if ($req.site) {
        $b = Bekle ($aday[0].TryGetMediaPropertiesAsync()) $ozellik
        if ((Medya-Sitesi $req.kimlik $b.Title (Medya-Sekmeleri)) -ne $req.site) { return @{ ok = $false } }
    }
    foreach ($o in $oturumlar) {
        if ([string]$o.SourceAppUserModelId -cne [string]$req.kimlik) { continue }
        $caliyor = [string]$o.GetPlaybackInfo().PlaybackStatus -eq 'Playing'
        if ($islem -eq 'duraklat' -and $caliyor) { if (Bekle ($o.TryPauseAsync()) ([bool])) { $kabul = $true } }
        if ($islem -eq 'oynat' -and -not $caliyor) { if (Bekle ($o.TryPlayAsync()) ([bool])) { $kabul = $true } }
    }
    return @{ ok = $kabul }
}

function Handle-Medya($req) {
    $islem = [string]$req.islem
    if ($islem -in @('listele', 'oynat', 'duraklat')) { return Medya-Oturumlari $req }
    Ensure-WinHelper
    if ($islem -eq 'oynat_komutu') {
        # WM_APPCOMMAND / APPCOMMAND_MEDIA_PLAY (46): yalniz o uygulamanin penceresine, ac/kapa degil.
        $gonderilen = 0
        foreach ($p in @(Get-Process -Name ([string]$req.surec) -ErrorAction SilentlyContinue)) {
            if ($p.MainWindowHandle -eq [IntPtr]::Zero) { continue }
            [void][Orkestra.KatalogWin]::PostMessage($p.MainWindowHandle, 0x0319, $p.MainWindowHandle, [IntPtr](46 -shl 16))
            $gonderilen++
        }
        return @{ ok = $gonderilen -gt 0 }
    }
    $vkMap = @{ 'sonraki' = 176; 'onceki' = 177 }
    if (-not $vkMap.ContainsKey($islem)) {
        return @{ ok = $false; kod = 'gecersiz_medya'; hata = 'Gecersiz medya islemi.' }
    }
    $vk = [byte]$vkMap[$islem]
    [Orkestra.KatalogWin]::keybd_event($vk, 0, 1, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 35
    [Orkestra.KatalogWin]::keybd_event($vk, 0, 3, [UIntPtr]::Zero)
    return @{ ok = $true; islem = $islem }
}

function Desktop-State($islem) {
    $geri = $islem -eq 'geri_al'
    $once = @([Orkestra.Diz]::Oku()['pencereler'] | Where-Object { $_['kucuk'] -eq $geri })
    if ($once.Count) {
        $kabuk = New-Object -ComObject Shell.Application
        if ($geri) { $kabuk.UndoMinimizeALL() } else { $kabuk.MinimizeAll() }
    }
    foreach ($i in 1..12) {
        if ($once.Count) { Start-Sleep -Milliseconds 100 }
        $son = @([Orkestra.Diz]::Oku()['pencereler'] | Where-Object { -not $_['kucuk'] })
        if (-not $geri) {
            if (-not $son.Count) { return @{ ok = $true; masaustu = $true } }
        } else {
            $donen = @($son | Where-Object {
                $p = $_
                $once | Where-Object { $_['id'] -eq $p['id'] -and $_['pid'] -eq $p['pid'] }
            })
            if ($donen.Count) { return @{ ok = $true; donen = $donen.Count } }
        }
        if (-not $once.Count) { break }
    }
    return @{ ok = $false; kod = 'degismedi'; hata = 'İstenen masaüstü düzenini doğrulayamadım.' }
}

function Tab-Count($hwnd) {
    try {
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
        $el = [Windows.Automation.AutomationElement]::FromHandle($hwnd)
        $kosul = [Windows.Automation.PropertyCondition]::new(
            [Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
        return $el.FindAll([Windows.Automation.TreeScope]::Descendants, $kosul).Count
    } catch { return $null }
}

function Handle-Pencere($req) {
    Ensure-WinHelper
    if (-not ('Orkestra.Diz' -as [type])) { Add-Type -TypeDefinition $dizKodu }
    $islem = [string]$req.islem
    $ad = [string]$req.pencere
    if ($islem -in @('masaustu','tumunu_kucult') -or ($islem -eq 'geri_al' -and -not $ad)) {
        return Desktop-State $islem
    }
    $hwnd = if ($req.sonra) { [IntPtr][long]$req.id }
            elseif ($ad) { Find-TargetWindow $ad }
            else { [Orkestra.KatalogWin]::GetForegroundWindow() }
    if (-not $hwnd -or $hwnd -eq [IntPtr]::Zero) {
        return @{ ok = $false; kod = 'pencere_bulunamadi'; hata = 'Pencere bulunamadı.' }
    }
    $durum = [Orkestra.Diz]::Durum($hwnd)
    if (-not $durum -or ($req.sonra -and $durum['pid'] -ne $req.pid)) {
        return @{ ok = $false; kod = 'pencere_degisti'; hata = 'Hedef pencere değişti.' }
    }
    $ilkPid = $durum['pid']
    switch ($islem) {
        'odakla' { [void][Orkestra.KatalogWin]::OneGetir($hwnd) }
        'kucult' { [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_MINIMIZE) }
        'buyut' { [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_MAXIMIZE) }
        'kapat' {
            [void][Orkestra.KatalogWin]::PostMessage($hwnd, [Orkestra.KatalogWin]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
            foreach ($i in 1..30) {
                if (-not [Orkestra.KatalogWin]::IsWindow($hwnd) -or -not [Orkestra.KatalogWin]::IsWindowVisible($hwnd)) {
                    return @{ ok = $true; kapandi = $true }
                }
                Start-Sleep -Milliseconds 100
            }
            return @{ ok = $false; kod = 'kapanmadi'; hata = 'Pencere hâlâ açık, kaydetmeyi soruyor olabilir.' }
        }
        { $_ -in @('tam_ekran','geri_al','yan_yana_sol','yan_yana_sag','ekrani_bol','yeni_sekme') } {
            # Tuşlar yalnız onay ve güvenlik kontrolü yapan UI katmanından gider.
            if (-not $req.sonra) {
                if ($islem -eq 'yeni_sekme') { $durum['sekme'] = Tab-Count $hwnd }
                if ($islem -notin @('tam_ekran','geri_al')) { return $durum }
                if ($durum['kucuk']) {
                    [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_RESTORE)
                } elseif ($islem -eq 'tam_ekran' -or $durum['tamEkran']) { return $durum }
            }
        }
        default { return @{ ok = $false; kod = 'gecersiz_pencere'; hata = 'Desteklenmeyen pencere işlemi.' } }
    }
    $geriIstendi = $false
    foreach ($i in 1..14) {
        Start-Sleep -Milliseconds 90
        $durum = [Orkestra.Diz]::Durum($hwnd)
        if (-not $durum -or $durum['pid'] -ne $ilkPid) {
            return @{ ok = $false; kod = 'pencere_degisti'; hata = 'Hedef pencere değişti.' }
        }
        switch ($islem) {
            'odakla' { if ($durum['onde']) { return $durum } }
            'kucult' { if ($durum['kucuk']) { return $durum } }
            'buyut' { if ($durum['buyuk'] -and -not $durum['kucuk']) { return $durum } }
            'tam_ekran' { if ($durum['tamEkran'] -or (-not $req.sonra -and -not $durum['kucuk'])) { return $durum } }
            'geri_al' {
                if ($durum['tamEkran']) {
                    if (-not $req.sonra) { return $durum }
                } elseif (-not $durum['kucuk']) {
                    if (-not $durum['buyuk']) { return $durum }
                    if (-not $geriIstendi) {
                        [void][Orkestra.KatalogWin]::ShowWindow($hwnd, [Orkestra.KatalogWin]::SW_RESTORE)
                        $geriIstendi = $true
                    }
                }
            }
            'yeni_sekme' {
                $durum['sekme'] = Tab-Count $hwnd
                if ($null -ne $req.sekme -and $durum['sekme'] -gt $req.sekme) { return $durum }
            }
            'yan_yana_sag' { if ($durum['yan'] -eq 'sag') { return $durum } }
            default { if ($durum['yan'] -eq 'sol') { return $durum } }
        }
        if ($islem -eq 'yeni_sekme' -and $i -ge 3) { break }
    }
    $durum['ok'] = $false
    $durum['kod'] = if ($islem -eq 'odakla') { 'one_gelmedi' } else { 'degismedi' }
    return $durum
}

$dizKodu = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Orkestra {
    public static class Diz {
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] public struct WINDOWPLACEMENT { public int length, flags, showCmd; public POINT min, max; public RECT normal; }
        [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }
        delegate bool EnumWin(IntPtr h, IntPtr l);
        delegate bool EnumMon(IntPtr m, IntPtr dc, ref RECT r, IntPtr l);
        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumWin f, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumMon f, IntPtr l);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
        [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
        [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmInt(IntPtr h, int a, out int v, int n);

        // Her ekranin kendi olcegiyle gercek piksel: karisik DPI'da da yer dogru cikar.
        static void Dpi() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }
        static IntPtr Tut(string h) { return new IntPtr(long.Parse(h)); }
        static Dictionary<string, object> Kutu(RECT r) {
            return new Dictionary<string, object> { { "x", r.Left }, { "y", r.Top }, { "w", r.Right - r.Left }, { "h", r.Bottom - r.Top } };
        }
        static RECT Gorunen(IntPtr h) {
            RECT r;
            if (DwmGetWindowAttribute(h, 9, out r, 16) != 0 || r.Right <= r.Left) GetWindowRect(h, out r);
            return r;
        }
        static List<IntPtr> Monitorler(List<Dictionary<string, object>> alanlar) {
            var liste = new List<IntPtr>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref RECT r, IntPtr l) {
                var i = new MONITORINFO(); i.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (GetMonitorInfo(m, ref i)) { liste.Add(m); alanlar.Add(Kutu(i.rcWork)); }
                return true;
            }, IntPtr.Zero);
            return liste;
        }

        public static bool TamEkran(RECT g, RECT ic, RECT e) {
            // Görev çubuğu gizliyken bile başlık çubuğu olan büyük pencereyi tam ekran sayma.
            return Math.Abs(g.Left - e.Left) <= 2 && Math.Abs(g.Top - e.Top) <= 2 &&
                Math.Abs(g.Right - e.Right) <= 2 && Math.Abs(g.Bottom - e.Bottom) <= 2 &&
                Math.Abs(ic.Right - (e.Right - e.Left)) <= 2 && Math.Abs(ic.Bottom - (e.Bottom - e.Top)) <= 2;
        }

        public static string Yari(RECT g, RECT a) {
            int orta = a.Left + (a.Right - a.Left) / 2;
            if (Math.Abs(g.Top - a.Top) > 12 || Math.Abs(g.Bottom - a.Bottom) > 12) return "";
            if (Math.Abs(g.Left - a.Left) <= 12 && Math.Abs(g.Right - orta) <= 12) return "sol";
            if (Math.Abs(g.Right - a.Right) <= 12 && Math.Abs(g.Left - orta) <= 12) return "sag";
            return "";
        }

        public static Dictionary<string, object> Durum(IntPtr h) {
            Dpi();
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == 0 || !IsWindowVisible(h)) return null;
            var m = new MONITORINFO(); m.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            RECT ic;
            if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref m) || !GetClientRect(h, out ic)) return null;
            RECT g = Gorunen(h);
            bool kucuk = IsIconic(h), buyuk = IsZoomed(h);
            if (!kucuk && (g.Right <= g.Left || g.Bottom <= g.Top)) return null;
            bool tam = !kucuk && TamEkran(g, ic, m.rcMonitor);
            string yan = kucuk || buyuk ? "" : Yari(g, m.rcWork);
            var b = new StringBuilder(512); GetWindowText(h, b, b.Capacity);
            return new Dictionary<string, object> {
                { "ok", true }, { "id", h.ToInt64().ToString() }, { "pid", (int)pid }, { "baslik", b.ToString() },
                { "onde", !kucuk && GetForegroundWindow() == h }, { "kucuk", kucuk },
                { "buyuk", buyuk }, { "tamEkran", tam }, { "yan", yan }
            };
        }

        public static Dictionary<string, object> Oku() {
            Dpi();
            var alanlar = new List<Dictionary<string, object>>();
            var monitorler = Monitorler(alanlar);
            var pencereler = new List<Dictionary<string, object>>();
            EnumWindows(delegate(IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
                if ((GetWindowLong(h, -20) & 0x80) != 0) return true;
                int gizli; if (DwmInt(h, 14, out gizli, 4) == 0 && gizli != 0) return true;
                var b = new StringBuilder(300); GetWindowText(h, b, 300);
                if (b.Length == 0) return true;
                var s = new StringBuilder(120); GetClassName(h, s, 120);
                string sinif = s.ToString();
                if (sinif == "Progman" || sinif == "WorkerW" || sinif == "Shell_TrayWnd") return true;
                uint pid; GetWindowThreadProcessId(h, out pid);
                string surec = "";
                try { using (var p = Process.GetProcessById((int)pid)) surec = p.ProcessName; } catch { }
                pencereler.Add(new Dictionary<string, object> {
                    { "id", h.ToInt64().ToString() }, { "pid", (int)pid }, { "surec", surec }, { "baslik", b.ToString() },
                    { "ekran", Math.Max(0, monitorler.IndexOf(MonitorFromWindow(h, 2))) }, { "kucuk", IsIconic(h) }
                });
                return true;
            }, IntPtr.Zero);
            return new Dictionary<string, object> { { "ok", true }, { "pencereler", pencereler }, { "ekranlar", alanlar } };
        }

        public static Dictionary<string, object> Yerlestir(string tutamak, int x, int y, int w, int hh, int beklenenPid = 0) {
            Dpi();
            IntPtr h = Tut(tutamak);
            var sonuc = new Dictionary<string, object> { { "id", tutamak }, { "ok", false } };
            if (!IsWindow(h) || IsHungAppWindow(h)) return sonuc;
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == 0 || (beklenenPid > 0 && pid != (uint)beklenenPid)) return sonuc;
            var p = new WINDOWPLACEMENT(); p.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
            RECT ilk;
            if (!GetWindowPlacement(h, ref p) || !GetWindowRect(h, out ilk)) return sonuc;
            var eski = new Dictionary<string, object> {
                { "pid", (int)pid },
                { "goster", p.showCmd }, { "bayrak", p.flags }, { "sol", p.normal.Left }, { "ust", p.normal.Top }, { "sag", p.normal.Right }, { "alt", p.normal.Bottom },
                { "yer", Kutu(ilk) }
            };
            for (int i = 0; i < 3 && (IsIconic(h) || IsZoomed(h)); i++) { ShowWindow(h, 9); Thread.Sleep(120); }
            bool tamam = false;
            for (int i = 0; i < 4; i++) {
                RECT r; GetWindowRect(h, out r);
                RECT g = Gorunen(h);
                // Golge ve gorunmez kenar payi: pencere, gorunen kismi tam yerine otursun diye o kadar buyuk istenir.
                int sol = g.Left - r.Left, ust = g.Top - r.Top, sag = r.Right - g.Right, alt = r.Bottom - g.Bottom;
                tamam = SetWindowPos(h, IntPtr.Zero, x - sol, y - ust, w + sol + sag, hh + ust + alt, 0x0014);
                if (!tamam) break;
                Thread.Sleep(90);
                g = Gorunen(h);
                if (Math.Abs(g.Left - x) <= 1 && Math.Abs(g.Top - y) <= 1 && Math.Abs(g.Right - g.Left - w) <= 1 && Math.Abs(g.Bottom - g.Top - hh) <= 1) break;
            }
            if (tamam && (GetWindowLong(h, -20) & 0x8) == 0) {
                // Baska pencerenin arkasinda kalmasin; hep ustte kalmasi da istenmez.
                SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0013);
                SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0013);
            }
            if (tamam) sonuc["eski"] = eski;
            sonuc["ok"] = tamam;
            sonuc["gercek"] = Kutu(Gorunen(h));
            return sonuc;
        }

        public static Dictionary<string, object> Geri(string tutamak, int beklenenPid, int goster, int bayrak, int sol, int ust, int sag, int alt, int x, int y, int w, int hh) {
            Dpi();
            IntPtr h = Tut(tutamak);
            var sonuc = new Dictionary<string, object> { { "id", tutamak }, { "ok", false } };
            if (!IsWindow(h) || IsHungAppWindow(h)) return sonuc;
            uint mevcutPid; GetWindowThreadProcessId(h, out mevcutPid);
            if (beklenenPid <= 0 || mevcutPid != (uint)beklenenPid) return sonuc;
            var p = new WINDOWPLACEMENT(); p.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
            p.flags = bayrak; p.showCmd = goster == 2 ? 7 : goster; p.normal.Left = sol; p.normal.Top = ust; p.normal.Right = sag; p.normal.Bottom = alt;
            GetSabit(h, ref p);
            if (!SetWindowPlacement(h, ref p)) return sonuc;
            Thread.Sleep(80);
            if (goster != 2 && goster != 3) {
                for (int i = 0; i < 3; i++) {
                    SetWindowPos(h, IntPtr.Zero, x, y, w, hh, 0x0014); Thread.Sleep(60);
                    RECT r; GetWindowRect(h, out r);
                    if (Math.Abs(r.Left - x) <= 2 && Math.Abs(r.Top - y) <= 2 && Math.Abs(r.Right - r.Left - w) <= 2 && Math.Abs(r.Bottom - r.Top - hh) <= 2) { sonuc["ok"] = true; break; }
                }
            } else sonuc["ok"] = goster == 2 ? IsIconic(h) : IsZoomed(h);
            return sonuc;
        }
        // Buyutulmus pencerenin kose noktasi simdiki degerinden alinir.
        static void GetSabit(IntPtr h, ref WINDOWPLACEMENT p) {
            var s = new WINDOWPLACEMENT(); s.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
            if (GetWindowPlacement(h, ref s)) { p.min = s.min; p.max = s.max; }
        }
    }
}
'@

function Handle-PencereDiz($req) {
    $islem = [string]$req.islem
    if ($islem -eq 'site_ac') {
        $url = [string]$req.url
        if ($url -notmatch '^https?://[^\s"]+$') { return @{ ok = $false; hata = 'Gecersiz adres.' } }
        $progId = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -ErrorAction SilentlyContinue).ProgId
        $komut = if ($progId) { [string](Get-ItemProperty "Registry::HKEY_CLASSES_ROOT\$progId\shell\open\command" -ErrorAction SilentlyContinue).'(default)' } else { '' }
        $exe = if ($komut -match '^"([^"]+\.exe)"' -or $komut -match '^(\S+\.exe)') { $Matches[1] } else { '' }
        if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { return @{ ok = $false; hata = 'Varsayilan tarayici bulunamadi.' } }
        $surec = [IO.Path]::GetFileNameWithoutExtension($exe)
        if ($surec -notin @('chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi')) { return @{ ok = $false; hata = "Varsayilan tarayici ($surec) ayri pencere acma komutunu desteklemiyor." } }
        $secenek = if ($surec -eq 'firefox') { '-new-window' } else { '--new-window' }
        Start-Process -FilePath $exe -ArgumentList @($secenek, "`"$url`"")
        return @{ ok = $true; surec = $surec }
    }
    if (-not ('Orkestra.Diz' -as [type])) { Add-Type -TypeDefinition $dizKodu }
    switch ($islem) {
        'oku' { return [Orkestra.Diz]::Oku() }
        'bekle' {
            $once = @($req.once | ForEach-Object { [string]$_ })
            $terimler = @($req.terimler | ForEach-Object { [string]$_ })
            $saat = [System.Diagnostics.Stopwatch]::StartNew()
            while ($saat.ElapsedMilliseconds -lt [int]$req.sureMs) {
                foreach ($p in [Orkestra.Diz]::Oku()['pencereler']) {
                    if ($once -contains $p['id']) { continue }
                    $s = Normalize-Tr $p['surec']; $b = Normalize-Tr $p['baslik']
                    foreach ($t in $terimler) {
                        if ($s -eq $t -or ($t.Length -ge 3 -and " $b ".Contains(" $t "))) { return @{ ok = $true; pencere = $p } }
                    }
                }
                Start-Sleep -Milliseconds 200
            }
            return @{ ok = $true; pencere = $null }
        }
        'yerlestir' {
            return @{ ok = $true; sonuc = @(foreach ($p in @($req.liste)) {
                $beklenenPid = if ($null -ne $p.pid) { [int]$p.pid } else { 0 }
                [Orkestra.Diz]::Yerlestir([string]$p.id, [int]$p.x, [int]$p.y, [int]$p.w, [int]$p.h, $beklenenPid)
            }) }
        }
        'geri_al' {
            return @{ ok = $true; sonuc = @(foreach ($p in @($req.liste)) {
                $e = $p.eski
                $beklenenPid = if ($null -ne $e.pid) { [int]$e.pid } else { 0 }
                [Orkestra.Diz]::Geri([string]$p.id, $beklenenPid, [int]$e.goster, [int]$e.bayrak, [int]$e.sol, [int]$e.ust, [int]$e.sag, [int]$e.alt, [int]$e.yer.x, [int]$e.yer.y, [int]$e.yer.w, [int]$e.yer.h)
            }) }
        }
        default { return @{ ok = $false; hata = 'Desteklenmeyen dizme islemi.' } }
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
        if ($fg -ne [IntPtr]::Zero -and -not [Orkestra.KatalogWin]::IsIconic($fg) -and [Orkestra.KatalogWin]::GetWindowRect($fg, [ref]$rect) -and ($rect.Right - $rect.Left) -gt 20 -and ($rect.Bottom - $rect.Top) -gt 20) {
            $x = $rect.Left; $y = $rect.Top; $w = $rect.Right - $rect.Left; $h = $rect.Bottom - $rect.Top
        } else {
            # Yalniz pencere istendi: butun masaustu kaydedilmez.
            return @{ ok = $false; kod = 'pencere_okunamadi'; hata = 'Pencere okunamadi.' }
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
        'pencere_diz' { $sonuc = Handle-PencereDiz $req }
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
