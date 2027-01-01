param(
    [ValidateSet('tani', 'dns_temizle', 'wifi_baglan')]
    [string]$Islem = 'tani',
    [guid]$Wifi = [guid]::Empty
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

function Baglantilari-Oku {
    foreach ($kart in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($kart.OperationalStatus -ne 'Up' -or $kart.NetworkInterfaceType -eq 'Loopback') { continue }
        $tur = switch -Regex ([string]$kart.NetworkInterfaceType) {
            '80211' { 'wifi'; break }
            'Ethernet' { 'kablo'; break }
            default { 'diger' }
        }
        $gecitler = @($kart.GetIPProperties().GatewayAddresses | ForEach-Object { $_.Address } |
            Where-Object { $_ -ne [Net.IPAddress]::Any -and $_ -ne [Net.IPAddress]::IPv6Any })
        [pscustomobject]@{ id = $kart.Id; tur = $tur; gecitler = $gecitler }
    }
}

function Tani-Koy {
    $kartlar = @(Baglantilari-Oku)
    $gecitler = @($kartlar.gecitler | Where-Object { $_ })
    $gecit = if ($gecitler.Count) { 'yanitsiz' } else { 'yok' }
    $wifiKartlar = @($kartlar | Where-Object { $_.tur -eq 'wifi' })
    $kablo = @($kartlar | Where-Object { $_.tur -eq 'kablo' }).Count -gt 0
    $baskaGuzergah = @($kartlar | Where-Object { $_.tur -ne 'wifi' -and $_.gecitler.Count }).Count -gt 0
    $wifiId = if (-not $baskaGuzergah -and $wifiKartlar.Count -eq 1) { $wifiKartlar[0].id } else { $null }
    $dns = $false
    $disAdres = $false
    $web = $false
    $cozumler = @()
    $soketler = @()
    $pingler = @()
    $istemci = $null
    try {
        Add-Type -AssemblyName System.Net.Http
        $istemci = [Net.Http.HttpClient]::new()
        $istemci.Timeout = [TimeSpan]::FromSeconds(3)
        $webYanitlari = @(
            $istemci.GetAsync('https://www.gstatic.com/generate_204')
            $istemci.GetAsync('https://www.cloudflare.com/cdn-cgi/trace')
        )
        foreach ($ad in 'cloudflare.com', 'dns.google') {
            try { $cozumler += [Net.Dns]::GetHostAddressesAsync($ad) } catch {}
        }
        foreach ($adres in '1.1.1.1', '8.8.8.8', '2606:4700:4700::1111', '2001:4860:4860::8888') {
            $ip = [Net.IPAddress]::Parse($adres)
            $soket = [Net.Sockets.TcpClient]::new($ip.AddressFamily)
            $soketler += $soket
            try { [void]$soket.ConnectAsync($ip, 443) } catch {}
        }
        $yanitlar = @(foreach ($adres in $gecitler) {
            $ping = [Net.NetworkInformation.Ping]::new()
            $pingler += $ping
            try { $ping.SendPingAsync($adres, 1800) } catch {}
        })
        $saat = [Diagnostics.Stopwatch]::StartNew()
        do {
            $dns = @($cozumler | Where-Object { $_.Status -eq 'RanToCompletion' -and $_.Result.Length }).Count -gt 0
            $disAdres = @($soketler | Where-Object Connected).Count -gt 0
            $web = @($webYanitlari | Where-Object { $_.Status -eq 'RanToCompletion' -and $_.Result.IsSuccessStatusCode }).Count -gt 0
            if (@($yanitlar | Where-Object { $_.Status -eq 'RanToCompletion' -and $_.Result.Status -eq 'Success' }).Count) {
                $gecit = 'yanit_var'
            }
            if (($web -or ($dns -and $disAdres)) -and ($gecit -ne 'yanitsiz' -or $saat.ElapsedMilliseconds -ge 1800)) { break }
            Start-Sleep -Milliseconds 100
        } while ($saat.ElapsedMilliseconds -lt 2200)
    } finally {
        if ($istemci) { $istemci.Dispose() }
        foreach ($soket in $soketler) { $soket.Dispose() }
        foreach ($ping in $pingler) { $ping.Dispose() }
    }
    return @{ kablo = $kablo; wifi = [bool]$wifiKartlar.Count; wifiId = $wifiId; gecit = $gecit; dns = $dns; disAdres = $disAdres; web = $web }
}

function Wifi-YenidenBagla {
    param([guid]$Kart)
    $tani = Tani-Koy
    if ($tani.web -or ($tani.dns -and $tani.disAdres)) { return @{ durum = 'internet_var' } }
    if (-not $tani.wifiId -or [guid]$tani.wifiId -ne $Kart) { return @{ durum = 'atlanmis' } }

    # Windows WLAN API: yerellestirilmis netsh ciktisina veya ag adinin profil adi olmasina bagli degil.
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class AgOnarWlan {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Baglanti {
        public int Mod;
        [MarshalAs(UnmanagedType.LPWStr)] public string Profil;
        public IntPtr Ssid, Bssid;
        public int BssTuru;
        public uint Bayraklar;
    }
    [DllImport("wlanapi.dll")] static extern uint WlanOpenHandle(uint surum, IntPtr ayrilmis, out uint gecerli, out IntPtr el);
    [DllImport("wlanapi.dll")] static extern uint WlanCloseHandle(IntPtr el, IntPtr ayrilmis);
    [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr veri);
    [DllImport("wlanapi.dll")] static extern uint WlanQueryInterface(IntPtr el, ref Guid kart, int alan, IntPtr ayrilmis, out uint boyut, out IntPtr veri, IntPtr alanTuru);
    [DllImport("wlanapi.dll")] static extern uint WlanDisconnect(IntPtr el, ref Guid kart, IntPtr ayrilmis);
    [DllImport("wlanapi.dll")] static extern uint WlanConnect(IntPtr el, ref Guid kart, ref Baglanti baglanti, IntPtr ayrilmis);

    static string Profil(IntPtr el, Guid kart) {
        uint boyut;
        IntPtr veri;
        // wlan_intf_opcode_current_connection: durum, mod, WCHAR profil[256], ...
        if (WlanQueryInterface(el, ref kart, 7, IntPtr.Zero, out boyut, out veri, IntPtr.Zero) != 0) return null;
        try {
            return boyut >= 520 && Marshal.ReadInt32(veri) == 1
                ? Marshal.PtrToStringUni(IntPtr.Add(veri, 8), 256).TrimEnd('\0') : null;
        } finally { WlanFreeMemory(veri); }
    }

    public static string YenidenBaglan(Guid kart) {
        IntPtr el;
        uint surum;
        if (WlanOpenHandle(2, IntPtr.Zero, out surum, out el) != 0) return "atlanmis";
        try {
            string profil = Profil(el, kart);
            if (String.IsNullOrWhiteSpace(profil)) return "atlanmis";
            var ayniAg = new Baglanti { Mod = 0, Profil = profil, BssTuru = 1 };
            if (WlanDisconnect(el, ref kart, IntPtr.Zero) != 0) return "atlanmis";
            for (int i = 0; i < 8 && Profil(el, kart) == profil; i++) Thread.Sleep(250);
            if (WlanConnect(el, ref kart, ref ayniAg, IntPtr.Zero) == 0) {
                for (int i = 0; i < 40; i++) {
                    Thread.Sleep(250);
                    if (Profil(el, kart) == profil) return "baglandi";
                }
            }
            return Profil(el, kart) == profil ? "baglandi" : "geri_gelmedi";
        } finally { WlanCloseHandle(el, IntPtr.Zero); }
    }
}
'@
    return @{ durum = [AgOnarWlan]::YenidenBaglan($Kart) }
}

$sonuc = switch ($Islem) {
    'tani' { Tani-Koy }
    'dns_temizle' {
        & "$env:SystemRoot\System32\ipconfig.exe" /flushdns | Out-Null
        @{ temizlendi = ($LASTEXITCODE -eq 0) }
    }
    'wifi_baglan' { Wifi-YenidenBagla -Kart $Wifi }
}
ConvertTo-Json -InputObject $sonuc -Compress
