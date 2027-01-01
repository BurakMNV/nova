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

$uri = if ($null -ne $req.uri) { [string]$req.uri } else { '' }
$gecerliUri = ($uri -match "^spotify:search:[A-Za-z0-9%._~+\-()!*']+$") -or
    ($uri -match "^spotify:collection:(?:tracks|albums|artists|podcasts|your-episodes)$") -or
    ($uri -eq "spotify:home") -or
    ($uri -match "^spotify:(?:track|album|artist|playlist|episode|show):[A-Za-z0-9]{10,40}$")
if (-not $gecerliUri) {
    Write-JsonOut @{ ok = $false; kod = 'gecersiz_uri'; hata = 'Gecersiz Spotify adresi.' }
    exit 0
}

$mod = if ($null -ne $req.mod -and [string]$req.mod -eq 'git') { 'git' } else { 'cal' }
$tur = if ($null -ne $req.tur -and [string]$req.tur -in @('parca', 'koleksiyon', 'liste', 'sanatci')) { [string]$req.tur } else { 'parca' }

$kelimeler = @()
if ($null -ne $req.kelimeler) {
    foreach ($k in @($req.kelimeler)) {
        $s = [string]$k
        if (-not [string]::IsNullOrWhiteSpace($s)) { $kelimeler += $s.Trim() }
    }
}
$ipuclari = @()
if ($null -ne $req.ipuclari) {
    foreach ($p in @($req.ipuclari)) {
        $s = [string]$p
        if (-not [string]::IsNullOrWhiteSpace($s)) { $ipuclari += $s.Trim() }
    }
}
$tiklaZorla = ($req.tiklaZorla -eq $true)

$csCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Automation;

namespace Orkestra {
    public static class SpotifyUia {
        private const int SW_RESTORE = 9;
        private const uint INPUT_MOUSE = 0;
        private const uint MOUSEEVENTF_MOVE = 0x0001;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;

        private static readonly Regex YasakDugmeRe = new Regex(
            @"(?<![a-z0-9])(?:premium|upgrade|yukselt\w*|abone\w*|subscrib\w*|satin\s*al\w*|buy\w*|ode(?:me\w*|yin|y\w*)?|pay(?:ment\w*|now)?\b|checkout|fatura\w*|billing|hesap\w*|account\w*|profil\w*|profile\w*|oturum\w*|log\s*(?:out|in)|sign\s*(?:out|in|up)|kaydol\w*|ayar\w*|setting\w*|sil\w*|delete\w*|kaldir\w*|remove\w*|kapat\w*|close\w*|paylas\w*|share\w*|bildirim\w*|notification\w*|arkadas\w*|friend\w*|destek\w*|support\w*|indir\w*|download\w*|install\w*|kur\b|plan\w*|fiyat\w*|price\w*|ucret\w*|trial|deneme|kampanya\w*|reklam\w*|sponsor\w*)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex CalmaDisiKontrolRe = new Regex(
            @"(?<![a-z0-9])(?:pause|duraklat\w*|durdur\w*|shuffle|karistir\w*|repeat|tekrarla\w*|like|begen\w*|follow|takip\w*|ekle|add|save|kaydet\w*|queue|siraya|more|daha\s*fazla|secenek\w*|options?|menu|next|sonraki|previous|onceki|geri|ileri|back|forward|mute|sessiz|volume|ses|connect|baglan\w*|lyrics|sozler|now\s*playing|su\s*an\s*calan|fullscreen|tam\s*ekran|search|ara\b|home|ana\s*sayfa|library|kitaplig\w*)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex CalFiiliRe = new Regex(
            @"(?<![a-z0-9])(?:play|cal|oynat)(?![a-z0-9])",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex KoleksiyonCalAdRe = new Regex(
            @"(?<![a-z0-9])(?:begenilen\w*|liked\s*songs?|kitaplig\w*|library|album\w*|sanatci\w*|artist\w*|podcast\w*|bolum\w*|episode\w*)(?![a-z0-9])",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex BaskaSurumRe = new Regex(
            @"(?<![a-z0-9])(?:akustik|acoustic|live|canli|remix|cover|karaoke|enstrumantal|instrumental|sped\s*up|slowed)(?![a-z0-9])",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        /// Istenmeyen surum (akustik, canli, remix...) asil parcanin arkasina duser.
        private static int SurumCezasi(string sadeAd, string[] kelimeler) {
            foreach (Match m in BaskaSurumRe.Matches(sadeAd)) {
                if (kelimeler == null || Array.IndexOf(kelimeler, m.Value) < 0) return 60;
            }
            return 0;
        }

        private static readonly Regex OturumKapaliRe = new Regex(
            @"(?<![a-z0-9])(?:log\s*in|sign\s*in|sign\s*up|oturum\s*ac|giris\s*yap|kaydol)(?![a-z0-9])",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex SifreBankaRe = new Regex(
            @"(?<![a-z0-9])(?:banka\w*|odeme\w*|checkout|payment\w*|parola\w*|sifre\w*|password\w*|keepass|bitwarden|1password)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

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

        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
        [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int maxCount);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);

        private class Aday {
            public AutomationElement Element;
            public string Ad;
            public Rect Kutu;
            public int Skor;
            public int Tier;
        }

        private static string Sade(string text) {
            if (string.IsNullOrEmpty(text)) return "";
            string lower = text.Replace('\u0130', 'i').Replace('I', 'i').Replace('\u0131', 'i').ToLowerInvariant();
            string formD = lower.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(formD.Length);
            foreach (char ch in formD) {
                if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark) {
                    sb.Append(ch);
                }
            }
            return sb.ToString();
        }

        private static bool SpotifyPenceresiDogrula(IntPtr hwnd, int beklenenPid) {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd) || !IsWindowVisible(hwnd)) return false;
            int pid = 0;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid <= 0 || (beklenenPid > 0 && pid != beklenenPid)) return false;
            try {
                using (Process p = Process.GetProcessById(pid)) {
                    if (!string.Equals(p.ProcessName, "Spotify", StringComparison.OrdinalIgnoreCase)) return false;
                }
            } catch {
                return false;
            }
            var sb = new StringBuilder(256);
            GetWindowText(hwnd, sb, sb.Capacity);
            string baslik = Sade(sb.ToString());
            if (SifreBankaRe.IsMatch(baslik)) return false;
            return true;
        }

        public static bool OneGetir(IntPtr hwnd, int pid) {
            if (!SpotifyPenceresiDogrula(hwnd, pid)) return false;
            if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            for (int i = 0; i < 6; i++) {
                if (GetForegroundWindow() == hwnd) return true;
                var bos = new INPUT[1];
                bos[0].type = INPUT_MOUSE;
                bos[0].u.mi.dwFlags = MOUSEEVENTF_MOVE;
                SendInput(1, bos, Marshal.SizeOf(typeof(INPUT)));
                SetForegroundWindow(hwnd);
                Thread.Sleep(60);
            }
            return GetForegroundWindow() == hwnd && SpotifyPenceresiDogrula(hwnd, pid);
        }

        private static void TiklaNokta(int x, int y, bool cift) {
            SetCursorPos(x, y);
            Thread.Sleep(30);
            var inputs = new INPUT[2];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
            inputs[1].type = INPUT_MOUSE;
            inputs[1].u.mi.dwFlags = MOUSEEVENTF_LEFTUP;
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
            if (cift) {
                Thread.Sleep(45);
                SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
            }
        }

        private static int KelimeEslesmeSayisi(string sadeAd, string[] kelimeler) {
            if (string.IsNullOrEmpty(sadeAd) || kelimeler == null || kelimeler.Length == 0) return 0;
            int sayi = 0;
            for (int i = 0; i < kelimeler.Length; i++) {
                string k = kelimeler[i];
                if (string.IsNullOrEmpty(k) || k.Length < 2) continue;
                if (sadeAd.Contains(k)) sayi++;
            }
            return sayi;
        }

        private static bool IpucuEslesir(string sadeAd, string[] ipuclari) {
            if (string.IsNullOrEmpty(sadeAd) || ipuclari == null || ipuclari.Length == 0) return false;
            for (int i = 0; i < ipuclari.Length; i++) {
                string ip = Sade(ipuclari[i]);
                if (!string.IsNullOrEmpty(ip) && ip.Length >= 2 && sadeAd.Contains(ip)) return true;
            }
            return false;
        }

        public static Dictionary<string, object> GorunumDogrula(long hwndLong, int pid, string[] ipuclari, int beklemeMs) {
            IntPtr hwnd = new IntPtr(hwndLong);
            if (!SpotifyPenceresiDogrula(hwnd, pid)) {
                return Hata("spotify_dogrulanamadi", "Spotify penceresi dogrulanamadi.");
            }
            var sw = Stopwatch.StartNew();
            bool oturumKapaliGorundu = false;

            while (sw.ElapsedMilliseconds < beklemeMs) {
                if (!SpotifyPenceresiDogrula(hwnd, pid)) {
                    return Hata("spotify_degisti", "Spotify penceresi kapandi veya degisti.");
                }
                RECT wr;
                if (!GetWindowRect(hwnd, out wr) || (wr.Right - wr.Left) < 200 || (wr.Bottom - wr.Top) < 200) {
                    Thread.Sleep(250);
                    continue;
                }
                double winW = wr.Right - wr.Left;
                double winH = wr.Bottom - wr.Top;
                double ustSinir = wr.Top + Math.Max(48.0, winH * 0.06);
                double altSinir = wr.Bottom - Math.Max(90.0, winH * 0.12);
                double solSinir = winW >= 700.0 ? wr.Left + Math.Min(240.0, winW * 0.15) : wr.Left + 8.0;

                AutomationElement root = null;
                try { root = AutomationElement.FromHandle(hwnd); } catch { root = null; }
                if (root == null) {
                    Thread.Sleep(300);
                    continue;
                }

                Condition kosul = new OrCondition(
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink)
                );

                AutomationElementCollection ogeler = null;
                try { ogeler = root.FindAll(TreeScope.Descendants, kosul); } catch { ogeler = null; }

                int loginSayisi = 0;
                if (ogeler != null) {
                    int sinir = Math.Min(ogeler.Count, 900);
                    for (int i = 0; i < sinir; i++) {
                        AutomationElement el = ogeler[i];
                        try {
                            if (el.Current.IsOffscreen) continue;
                            string ad = el.Current.Name ?? "";
                            string sadeAd = Sade(ad);
                            if (string.IsNullOrEmpty(sadeAd)) continue;
                            if (OturumKapaliRe.IsMatch(sadeAd)) loginSayisi++;

                            Rect r = el.Current.BoundingRectangle;
                            if (r.IsEmpty || double.IsInfinity(r.X) || double.IsNaN(r.X)) continue;
                            double cx = r.X + r.Width / 2.0;
                            double cy = r.Y + r.Height / 2.0;
                            if (cx < solSinir || cx > wr.Right - 8.0 || cy < ustSinir || cy > altSinir) continue;

                            if (IpucuEslesir(sadeAd, ipuclari)) {
                                var ok = new Dictionary<string, object>();
                                ok["ok"] = true;
                                ok["aramaAcildi"] = true;
                                ok["gorunumDogrulandi"] = true;
                                ok["yontem"] = "uri";
                                ok["hedef"] = ad.Length > 100 ? ad.Substring(0, 100) : ad;
                                return ok;
                            }
                        } catch { }
                    }
                }
                if (loginSayisi >= 1) oturumKapaliGorundu = true;
                Thread.Sleep(350);
            }

            if (oturumKapaliGorundu) {
                return Hata("oturum_kapali", "Spotify oturumu acik gorunmuyor; once giris yapman gerekiyor.");
            }
            var sonuc = Hata("gorunum_dogrulanamadi", "Spotify acildi ama istenen bolumun yuklendigi dogrulanamadi.");
            sonuc["gorunumDogrulandi"] = false;
            return sonuc;
        }

        public static Dictionary<string, object> IlkSonucuCal(long hwndLong, int pid, string[] kelimeler, bool tiklaZorla, int beklemeMs) {
            return IlkSonucuCal(hwndLong, pid, kelimeler, tiklaZorla, beklemeMs, "parca", null);
        }

        public static Dictionary<string, object> IlkSonucuCal(long hwndLong, int pid, string[] kelimeler, bool tiklaZorla, int beklemeMs, string tur, string[] ipuclari) {
            IntPtr hwnd = new IntPtr(hwndLong);
            if (!SpotifyPenceresiDogrula(hwnd, pid)) {
                return Hata("spotify_dogrulanamadi", "Spotify penceresi dogrulanamadi.");
            }

            var sw = Stopwatch.StartNew();
            bool oturumKapaliGorundu = false;
            bool koleksiyonMu = string.Equals(tur, "koleksiyon", StringComparison.OrdinalIgnoreCase);

            while (sw.ElapsedMilliseconds < beklemeMs) {
                if (!SpotifyPenceresiDogrula(hwnd, pid)) {
                    return Hata("spotify_degisti", "Spotify penceresi kapandi veya degisti.");
                }
                RECT wr;
                if (!GetWindowRect(hwnd, out wr) || (wr.Right - wr.Left) < 200 || (wr.Bottom - wr.Top) < 200) {
                    Thread.Sleep(300);
                    continue;
                }
                double winW = wr.Right - wr.Left;
                double winH = wr.Bottom - wr.Top;
                double ustSinir = wr.Top + Math.Max(68.0, winH * 0.09);
                double altSinir = wr.Bottom - Math.Max(105.0, winH * 0.14);
                double solSinir = winW >= 700.0 ? wr.Left + Math.Min(260.0, winW * 0.17) : wr.Left + 8.0;

                AutomationElement root = null;
                try { root = AutomationElement.FromHandle(hwnd); } catch { root = null; }
                if (root == null) {
                    Thread.Sleep(350);
                    continue;
                }

                Condition kosul = koleksiyonMu
                    ? new OrCondition(
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.DataItem)
                    )
                    : new OrCondition(
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.DataItem)
                    );

                AutomationElementCollection ogeler = null;
                try { ogeler = root.FindAll(TreeScope.Descendants, kosul); } catch { ogeler = null; }

                var adaylar = new List<Aday>();
                int loginSayisi = 0;
                bool arananGorundu = false;

                if (ogeler != null) {
                    int sinir = Math.Min(ogeler.Count, 850);
                    for (int i = 0; i < sinir; i++) {
                        AutomationElement el = ogeler[i];
                        try {
                            if (el.Current.IsOffscreen) continue;
                            ControlType ct = el.Current.ControlType;
                            string ad = el.Current.Name ?? "";
                            string id = el.Current.AutomationId ?? "";
                            string yardim = el.Current.HelpText ?? "";
                            string sadeAd = Sade(ad);
                            string sadeTum = Sade(ad + " " + id + " " + yardim);

                            if (OturumKapaliRe.IsMatch(sadeAd)) loginSayisi++;
                            if (string.IsNullOrEmpty(sadeAd)) continue;

                            Rect r = el.Current.BoundingRectangle;
                            if (r.IsEmpty || double.IsInfinity(r.X) || double.IsNaN(r.X) || r.Width < 12 || r.Height < 12) continue;
                            double cx = r.X + r.Width / 2.0;
                            double cy = r.Y + r.Height / 2.0;
                            if (cx < solSinir || cx > wr.Right - 8.0 || cy < ustSinir || cy > altSinir) continue;

                            if (koleksiyonMu && IpucuEslesir(sadeAd, ipuclari)) arananGorundu = true;
                            if (ct == ControlType.Text || !el.Current.IsEnabled) continue;

                            if (YasakDugmeRe.IsMatch(sadeTum)) continue;
                            bool buton = (ct == ControlType.Button);
                            bool calDugmesi = buton && CalFiiliRe.IsMatch(sadeAd);
                            bool koleksiyonCal = calDugmesi && KoleksiyonCalAdRe.IsMatch(sadeAd);
                            if (!koleksiyonCal && CalmaDisiKontrolRe.IsMatch(sadeAd)) continue;

                            int eslesen = KelimeEslesmeSayisi(sadeAd, kelimeler);
                            bool ipucuTam = koleksiyonMu && IpucuEslesir(sadeAd, ipuclari);
                            bool yeterli = eslesen > 0 && (kelimeler.Length == 1 || eslesen >= Math.Min(2, kelimeler.Length));
                            if (eslesen > 0 || ipucuTam) arananGorundu = true;
                            int ceza = koleksiyonMu ? 0 : SurumCezasi(sadeAd, kelimeler);

                            if (calDugmesi && (eslesen > 0 || ipucuTam)) {
                                int yPayi = (int)Math.Max(0, 25 - ((cy - ustSinir) / Math.Max(1.0, altSinir - ustSinir)) * 25.0);
                                adaylar.Add(new Aday { Element = el, Ad = ad, Kutu = r, Tier = 1, Skor = 120 + Math.Max(1, eslesen) * 30 + yPayi - ceza });
                            } else if (calDugmesi && sadeAd.Trim().Length <= 18) {
                                int yPayi = (int)Math.Max(0, 20 - ((cy - ustSinir) / Math.Max(1.0, altSinir - ustSinir)) * 20.0);
                                adaylar.Add(new Aday { Element = el, Ad = ad, Kutu = r, Tier = 2, Skor = 65 + yPayi });
                            } else if (!buton && yeterli) {
                                int yPayi = (int)Math.Max(0, 15 - ((cy - ustSinir) / Math.Max(1.0, altSinir - ustSinir)) * 15.0);
                                adaylar.Add(new Aday { Element = el, Ad = ad, Kutu = r, Tier = 3, Skor = 30 + eslesen * 15 + yPayi - ceza });
                            }
                        } catch { }
                    }
                }

                // Adsiz "Cal" dugmesi, aranan parca ekranda yokken alakasiz sarki baslatir.
                if (!arananGorundu) adaylar.RemoveAll(delegate(Aday a) { return a.Tier == 2; });

                if (adaylar.Count > 0) {
                    adaylar.Sort(delegate(Aday a, Aday b) {
                        int fark = b.Skor.CompareTo(a.Skor);
                        if (fark != 0) return fark;
                        return a.Kutu.Y.CompareTo(b.Kutu.Y);
                    });
                    Aday secili = adaylar[0];
                    if (!SpotifyPenceresiDogrula(hwnd, pid)) {
                        return Hata("spotify_degisti", "Spotify penceresi degisti; tiklanmadi.");
                    }

                    string yontem = "";
                    if (secili.Tier <= 2 && !tiklaZorla) {
                        object pat;
                        if (secili.Element.TryGetCurrentPattern(InvokePattern.Pattern, out pat)) {
                            try {
                                ((InvokePattern)pat).Invoke();
                                yontem = "invoke";
                            } catch {
                                yontem = "";
                            }
                        }
                    }

                    if (string.IsNullOrEmpty(yontem)) {
                        if (!OneGetir(hwnd, pid)) {
                            return Hata("odak_alinamadi", "Spotify penceresi one getirilemedi; tiklanmadi.");
                        }
                        Thread.Sleep(60);
                        RECT guncelWr;
                        if (GetForegroundWindow() != hwnd || !SpotifyPenceresiDogrula(hwnd, pid) || !GetWindowRect(hwnd, out guncelWr)) {
                            return Hata("odak_kaydi", "Spotify onde degil; yanlis pencereye tiklanmadi.");
                        }
                        Rect k = secili.Kutu;
                        int cx = (int)Math.Round(k.X + k.Width / 2.0);
                        int cy = (int)Math.Round(k.Y + k.Height / 2.0);
                        if (cx <= guncelWr.Left + 8 || cx >= guncelWr.Right - 8 || cy <= guncelWr.Top + 40 || cy >= guncelWr.Bottom - 80) {
                            return Hata("konum_disi", "Cal dugmesi guvenli alan disinda kaldi; tiklanmadi.");
                        }
                        TiklaNokta(cx, cy, secili.Tier == 3);
                        yontem = secili.Tier == 3 ? "cift_tikla" : "fare";
                    }

                    var ok = new Dictionary<string, object>();
                    ok["ok"] = true;
                    ok["aramaAcildi"] = true;
                    ok["gorunumDogrulandi"] = arananGorundu;
                    ok["yontem"] = yontem;
                    ok["tier"] = secili.Tier;
                    ok["hedef"] = secili.Ad.Length > 100 ? secili.Ad.Substring(0, 100) : secili.Ad;
                    return ok;
                }

                if (loginSayisi >= 1) oturumKapaliGorundu = true;
                Thread.Sleep(450);
            }

            if (oturumKapaliGorundu) {
                return Hata("oturum_kapali", "Spotify oturumu acik gorunmuyor; once giris yapman gerekiyor.");
            }
            return Hata("dugme_bulunamadi", "Spotify acildi ama cal dugmesini bulamadim.");
        }

        private static Dictionary<string, object> Hata(string kod, string mesaj) {
            var d = new Dictionary<string, object>();
            d["ok"] = false;
            d["aramaAcildi"] = true;
            d["kod"] = kod;
            d["hata"] = mesaj;
            return d;
        }
    }
}
'@

try {
    if (-not ('Orkestra.SpotifyUia' -as [type])) {
        Add-Type -TypeDefinition $csCode -ReferencedAssemblies @('UIAutomationClient', 'UIAutomationTypes', 'WindowsBase')
    }

    function Get-SpotifyWindow {
        return @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
            $_.ProcessName -eq 'Spotify' -and $_.MainWindowHandle -ne [IntPtr]::Zero
        }) | Select-Object -First 1
    }

    $onceAcik = $null -ne (Get-SpotifyWindow)
    if (-not ($tiklaZorla -and $onceAcik)) {
        try {
            Start-Process -FilePath $uri
        } catch {
            Write-JsonOut @{ ok = $false; aramaAcildi = $false; kod = 'spotify_yok'; hata = 'Spotify uygulamasi acilamadi; kurulu olmayabilir.' }
            exit 0
        }
    }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $proc = $null
    while ($sw.ElapsedMilliseconds -lt 8000) {
        $proc = Get-SpotifyWindow
        if ($null -ne $proc) { break }
        Start-Sleep -Milliseconds 250
    }
    if ($null -eq $proc) {
        Write-JsonOut @{ ok = $false; aramaAcildi = $false; kod = 'spotify_acilmadi'; hata = 'Spotify penceresi acilmadi.' }
        exit 0
    }

    [void][Orkestra.SpotifyUia]::OneGetir($proc.MainWindowHandle, $proc.Id)
    if (-not $tiklaZorla) {
        Start-Sleep -Milliseconds $(if ($onceAcik) { 1100 } else { 2400 })
    } else {
        Start-Sleep -Milliseconds 250
    }

    if ($mod -eq 'git') {
        $hedefIpucu = if ($ipuclari.Count -gt 0) { $ipuclari } else { $kelimeler }
        $sonuc = [Orkestra.SpotifyUia]::GorunumDogrula($proc.MainWindowHandle.ToInt64(), $proc.Id, [string[]]$hedefIpucu, 5000)
    } else {
        $sonuc = [Orkestra.SpotifyUia]::IlkSonucuCal($proc.MainWindowHandle.ToInt64(), $proc.Id, [string[]]$kelimeler, $tiklaZorla, 6000, $tur, [string[]]$ipuclari)
    }
    Write-JsonOut $sonuc
} catch {
    Write-JsonOut @{ ok = $false; kod = 'spotify_hatasi'; hata = $_.Exception.Message }
}
