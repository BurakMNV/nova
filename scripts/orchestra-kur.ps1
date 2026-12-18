$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$icon = Join-Path $root 'assets\nova.ico'
$uygulama = Join-Path $root 'uygulama'
$electron = Join-Path $uygulama 'node_modules\electron\dist\electron.exe'
$appUserModelId = 'Nova.Panel'

foreach ($path in @($icon, $electron)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Dosya bulunamadi: $path" }
}

$aumidHazir = $false
try {
    if (-not ('OrchestraShortcutAumid' -as [type])) {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class OrchestraShortcutAumid
{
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
    $aumidHazir = $true
} catch {
    Write-Warning "System.AppUserModel.ID yardimcisi yuklenemedi; kisayol yalniz hedef/ikon ile kurulacak: $($_.Exception.Message)"
}

$locations = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in $locations) {
    if (-not $folder -or -not (Test-Path -LiteralPath $folder -PathType Container)) { continue }
    $path = Join-Path $folder 'Nova.lnk'
    $link = $shell.CreateShortcut($path)
    # Nova · Personal AI Assistant kısayolu (Nova.Panel)
    $link.TargetPath = $electron
    $link.Arguments = '"{0}"' -f $uygulama
    $link.IconLocation = '{0},0' -f $icon
    $link.WorkingDirectory = $root
    $link.Description = 'Nova · Personal AI Assistant'
    $link.WindowStyle = 1
    $link.Save()
    if ($aumidHazir) {
        try {
            [OrchestraShortcutAumid]::Set($path, $appUserModelId)
        } catch {
            Write-Warning "AppUserModelId yazilamadi ($path): $($_.Exception.Message)"
        }
    }
    Write-Output $path
}
