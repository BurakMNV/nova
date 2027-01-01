# Windows PowerShell 5.1. Kurulum ve onarim ayni yolu kullanir.
param(
    [ValidatePattern('^[a-f0-9]{32}$')][string]$GeriAl,
    [switch]$Deneme
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$kaynak = Join-Path $root 'assets\nova.ico'
$uygulama = Join-Path $root 'uygulama'
$electron = Join-Path $uygulama 'node_modules\electron\dist\electron.exe'
$appUserModelId = 'Nova.Panel'
$arguman = '"{0}"' -f $uygulama
$depo = Join-Path $root '.orkestra'
$yerler = [ordered]@{ Masaustu = [Environment]::GetFolderPath('DesktopDirectory'); Programlar = [Environment]::GetFolderPath('Programs') }
if ($Deneme) {
    $depo = Join-Path $depo 'simge-deneme\kurulum'
    $appUserModelId = 'Nova.SimgeDeneme.P10101'
    $arguman = '"{0}\simge-deneme.js"' -f $uygulama
    foreach ($ad in @($yerler.Keys)) {
        $yerler[$ad] = Join-Path $depo $ad
        [void][IO.Directory]::CreateDirectory($yerler[$ad])
    }
}
$simgeDizini = Join-Path $depo 'nova-simge'
$kod = if ($GeriAl) { $GeriAl } else { [guid]::NewGuid().ToString('N') }
$yedek = Join-Path $depo "simge-yedek\$kod"

if (-not ('OrchestraShortcutAumid' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class OrchestraShortcutAumid
{
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
    public static extern void SHChangeNotify(int change, uint flags, string item, IntPtr unused);

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PROPERTYKEY
    {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct PROPVARIANT
    {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr ptr;
        [FieldOffset(16)] public IntPtr pad;
    }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    private class ShellLink { }

    [ComImport, Guid("0000010B-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPersistFile
    {
        void GetClassID(out Guid pClassID);
        [PreserveSig] int IsDirty();
        void Load([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, uint dwMode);
        void Save([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, [MarshalAs(UnmanagedType.Bool)] bool fRemember);
        void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string pszFileName);
        void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string ppszFileName);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint cProps);
        [PreserveSig] int GetAt(uint iProp, out PROPERTYKEY pkey);
        [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        [PreserveSig] int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
        [PreserveSig] int Commit();
    }

    [DllImport("ole32.dll", PreserveSig = true)]
    private static extern int PropVariantClear(ref PROPVARIANT pvar);

    private static PROPERTYKEY AppUserModelIdKey()
    {
        return new PROPERTYKEY
        {
            fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
            pid = 5
        };
    }

    public static void Set(string lnkPath, string aumid)
    {
        object link = new ShellLink();
        try
        {
            IPersistFile pf = (IPersistFile)link;
            pf.Load(lnkPath, 2u /* STGM_READWRITE */);
            IPropertyStore store = (IPropertyStore)link;
            PROPERTYKEY key = AppUserModelIdKey();
            PROPVARIANT pv = new PROPVARIANT { vt = 31 /* VT_LPWSTR */, ptr = Marshal.StringToCoTaskMemUni(aumid) };
            try
            {
                int hr = store.SetValue(ref key, ref pv);
                if (hr != 0) Marshal.ThrowExceptionForHR(hr);
                hr = store.Commit();
                if (hr != 0) Marshal.ThrowExceptionForHR(hr);
            }
            finally
            {
                PropVariantClear(ref pv);
            }
            pf.Save(lnkPath, true);
        }
        finally
        {
            Marshal.ReleaseComObject(link);
        }
    }

    public static string Get(string lnkPath)
    {
        object link = new ShellLink();
        try
        {
            IPersistFile pf = (IPersistFile)link;
            pf.Load(lnkPath, 0u /* STGM_READ */);
            IPropertyStore store = (IPropertyStore)link;
            PROPERTYKEY key = AppUserModelIdKey();
            PROPVARIANT pv;
            int hr = store.GetValue(ref key, out pv);
            if (hr != 0) Marshal.ThrowExceptionForHR(hr);
            try
            {
                return pv.vt == 31 && pv.ptr != IntPtr.Zero ? Marshal.PtrToStringUni(pv.ptr) : "";
            }
            finally
            {
                PropVariantClear(ref pv);
            }
        }
        finally
        {
            Marshal.ReleaseComObject(link);
        }
    }
}
"@ -Language CSharp
}

$shell = New-Object -ComObject WScript.Shell
function Bildir-Nova([string]$yol, [int]$olay = 0x2000) {
    # SHCNE_UPDATEITEM / CREATE / DELETE, SHCNF_PATHW
    [OrchestraShortcutAumid]::SHChangeNotify($olay, 5, $yol, [IntPtr]::Zero)
}
function Test-NovaLink([string]$yol, [switch]$Tam) {
    $link = $shell.CreateShortcut($yol)
    $id = [OrchestraShortcutAumid]::Get($yol)
    if ($Tam) {
        return $link.TargetPath -eq $electron -and $link.Arguments -eq $arguman -and
            $id -ceq $appUserModelId -and $link.IconLocation -eq "$icon,0"
    }
    return ($link.TargetPath -eq $electron -and ($link.Arguments -eq $arguman -or $id -eq $appUserModelId)) -or
        ($id -eq $appUserModelId -and $link.Arguments -eq $arguman)
}

foreach ($ad in $yerler.Keys) {
    if (!$yerler[$ad] -or !(Test-Path -LiteralPath $yerler[$ad] -PathType Container)) { throw "Klasor yok: $ad" }
    $yol = Join-Path $yerler[$ad] 'Nova.lnk'
    if ((Test-Path -LiteralPath $yol) -and !(Test-NovaLink $yol)) { throw "Baska kurulum veya tanimsiz kisayol: $yol" }
}
if ($GeriAl) {
    foreach ($ad in $yerler.Keys) {
        if (!(Test-Path -LiteralPath "$yedek\$ad.bak") -and !(Test-Path -LiteralPath "$yedek\$ad.yok")) { throw "Eksik yedek: $yedek" }
    }
    $kopya = Join-Path $yedek 'geri-oncesi'
    [void](New-Item -ItemType Directory -Path $kopya)
    foreach ($ad in $yerler.Keys) {
        $yol = Join-Path $yerler[$ad] 'Nova.lnk'
        if (Test-Path -LiteralPath $yol) { Move-Item -LiteralPath $yol -Destination "$kopya\$ad.bak" }
        if (Test-Path -LiteralPath "$yedek\$ad.bak") {
            Copy-Item -LiteralPath "$yedek\$ad.bak" -Destination $yol
            Bildir-Nova $yol
        } else { Bildir-Nova $yol 4 }
    }
    if ((Test-Path -LiteralPath "$yedek\simge.yok") -and (Test-Path -LiteralPath "$simgeDizini\etkin")) {
        Move-Item -LiteralPath "$simgeDizini\etkin" -Destination "$kopya\etkin"
    }
    Write-Output "Geri alindi: $yedek"
    return
}

foreach ($dosya in @($kaynak, $electron)) {
    if (!(Test-Path -LiteralPath $dosya -PathType Leaf)) { throw "Dosya yok: $dosya" }
}
Add-Type -AssemblyName System.Drawing
$test = [Drawing.Icon]::new($kaynak, 32, 32)
$test.Dispose()
$hash = (Get-FileHash -LiteralPath $kaynak -Algorithm SHA256).Hash.ToLowerInvariant()
$icon = Join-Path $simgeDizini ('nova-' + $hash.Substring(0,16) + '.ico')
[void][IO.Directory]::CreateDirectory($yedek)
foreach ($ad in $yerler.Keys) {
    $yol = Join-Path $yerler[$ad] 'Nova.lnk'
    if (Test-Path -LiteralPath $yol) { Copy-Item -LiteralPath $yol -Destination "$yedek\$ad.bak" }
    else { [void][IO.Directory]::CreateDirectory("$yedek\$ad.yok") }
}
if (!(Test-Path -LiteralPath "$simgeDizini\etkin")) { [void][IO.Directory]::CreateDirectory("$yedek\simge.yok") }
Write-Output "Yedek: $yedek"
Write-Output "Geri almak icin: -GeriAl $kod"
[void][IO.Directory]::CreateDirectory($simgeDizini)
if (!(Test-Path -LiteralPath $icon)) { [IO.File]::Copy($kaynak,$icon,$false) }
if ((Get-FileHash -LiteralPath $icon).Hash -ne $hash) { throw "Bozuk simge: $icon" }
Bildir-Nova $icon
foreach ($ad in $yerler.Keys) {
    $yol = Join-Path $yerler[$ad] 'Nova.lnk'
    $var = Test-Path -LiteralPath $yol
    if (!$var -or !(Test-NovaLink $yol -Tam)) {
        $link = $shell.CreateShortcut($yol)
        $link.TargetPath = $electron
        $link.Arguments = $arguman
        $link.IconLocation = "$icon,0"
        $link.WorkingDirectory = $root
        $link.Description = 'Nova · Personal AI Assistant'
        $link.WindowStyle = 1
        $link.Save()
        [OrchestraShortcutAumid]::Set($yol, $appUserModelId)
        if (!(Test-NovaLink $yol -Tam)) { throw "Kisayol dogrulanamadi: $yol" }
    }
    if ($var) { Bildir-Nova $yol } else { Bildir-Nova $yol 2 }
    Write-Output "$yol -> $icon,0 ($appUserModelId)"
}
[void][IO.Directory]::CreateDirectory("$simgeDizini\etkin")
