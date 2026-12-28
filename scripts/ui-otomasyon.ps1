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
    public static class UiOtomasyon {
        private const int MAX_WINDOWS = 25;
        private const int MAX_CONTROLS = 120;
        private const int MAX_DEPTH = 8;
        private const int MAX_TEXT = 120;
        private const int MAX_VISITED = 2500;
        private const int WALK_BUDGET_MS = 5000;

        private const int DWMWA_CLOAKED = 14;
        private const uint GA_ROOT = 2;
        private const int SW_RESTORE = 9;
        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;

        private static readonly HashSet<string> Tarayicilar = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "iexplore", "chromium", "arc", "waterfox"
        };

        private static readonly Regex TehlikeliEylemRe = new Regex(
            @"(?<![a-z0-9])(?:gonder\w*|sil\w*|kaldir\w*|ode(?:me\w*|yin|y\w*|\b)|satin\s+al\w*|onayla\w*|yayinla\w*|paylas\w*|transfer\w*|send\w*|delete\w*|pay(?:ment\w*|now)?\b|buy\w*|publish\w*|confirm\w*)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex BankaOdemeRe = new Regex(
            @"(?<![a-z0-9])(?:banka\w*|bankacilik\w*|internet\s+sube\w*|garanti|is\s*bank\w*|akbank|yapi\s*kredi|ziraat|vakifbank|halkbank|qnb|finansbank|denizbank|enpara|papara|teb\b|ing\s+bank|kuveyt\s+turk|odeabank|odeme\w*|checkout|payment\w*|kredi\s+kart\w*|3d\s*secure|3ds\b|iyzico|stripe|paypal|paytr|havale|eft\b|fatura\s+ode\w*|banking|billing)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Regex HassasAlanRe = new Regex(
            @"(?<![a-z0-9])(?:parola\w*|sifre\w*|password\w*|passwd\w*|passcode\w*|pin(?:\s*kod\w*)?\b|cvv2?|cvc2?|cid\b|kart\s*(?:no|numara\w*)|card\s*(?:no|number)|kredi\s+kart\w*|credit\s+card|son\s+kullanma|expir\w*|tc\s*kimlik\w*|tckn\b|kimlik\s*(?:no|numara\w*)|identity\s*(?:no|number)|ssn\b|iban\b|hesap\s*(?:no|numara\w*)|dogrulama\s+kod\w*|otp\b|2fa\b|guvenlik\s+kod\w*)",
            RegexOptions.Compiled | RegexOptions.CultureInvariant
        );

        private static readonly Dictionary<string, ushort[]> IzinliKisayollar = new Dictionary<string, ushort[]>(StringComparer.OrdinalIgnoreCase) {
            { "enter", new ushort[] { 0x0D } },
            { "tab", new ushort[] { 0x09 } },
            { "shift+tab", new ushort[] { 0x10, 0x09 } },
            { "escape", new ushort[] { 0x1B } },
            { "esc", new ushort[] { 0x1B } },
            { "space", new ushort[] { 0x20 } },
            { "backspace", new ushort[] { 0x08 } },
            { "up", new ushort[] { 0x26 } },
            { "down", new ushort[] { 0x28 } },
            { "left", new ushort[] { 0x25 } },
            { "right", new ushort[] { 0x27 } },
            { "home", new ushort[] { 0x24 } },
            { "end", new ushort[] { 0x23 } },
            { "pageup", new ushort[] { 0x21 } },
            { "pagedown", new ushort[] { 0x22 } },
            { "f5", new ushort[] { 0x74 } },
            { "f11", new ushort[] { 0x7A } },
            { "ctrl+a", new ushort[] { 0x11, 0x41 } },
            { "ctrl+c", new ushort[] { 0x11, 0x43 } },
            { "ctrl+v", new ushort[] { 0x11, 0x56 } },
            { "ctrl++", new ushort[] { 0x11, 0xBB } },
            { "ctrl+-", new ushort[] { 0x11, 0xBD } },
            { "win+left", new ushort[] { 0x5B, 0x25 } },
            { "win+right", new ushort[] { 0x5B, 0x27 } },
            { "ctrl+x", new ushort[] { 0x11, 0x58 } },
            { "ctrl+z", new ushort[] { 0x11, 0x5A } },
            { "ctrl+y", new ushort[] { 0x11, 0x59 } },
            { "ctrl+s", new ushort[] { 0x11, 0x53 } },
            { "ctrl+f", new ushort[] { 0x11, 0x46 } },
            { "ctrl+p", new ushort[] { 0x11, 0x50 } },
            { "ctrl+n", new ushort[] { 0x11, 0x4E } },
            { "ctrl+t", new ushort[] { 0x11, 0x54 } },
            { "ctrl+w", new ushort[] { 0x11, 0x57 } },
            { "ctrl+l", new ushort[] { 0x11, 0x4C } },
            { "ctrl+tab", new ushort[] { 0x11, 0x09 } },
            { "ctrl+shift+tab", new ushort[] { 0x11, 0x10, 0x09 } },
            { "ctrl+home", new ushort[] { 0x11, 0x24 } },
            { "ctrl+end", new ushort[] { 0x11, 0x23 } },
            { "alt+tab", new ushort[] { 0x12, 0x09 } },
            { "alt+left", new ushort[] { 0x12, 0x25 } },
            { "alt+right", new ushort[] { 0x12, 0x27 } }
        };

        private static readonly Dictionary<string, string[]> UygulamaEsAnlam = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase) {
            { "not defteri", new string[] { "notepad" } },
            { "notepad", new string[] { "not defteri" } },
            { "hesap makinesi", new string[] { "calculator", "calculatorapp", "calc" } },
            { "dosya gezgini", new string[] { "explorer", "file explorer" } },
            { "tarayici", new string[] { "chrome", "msedge", "firefox" } }
        };

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT {
            public uint type;
            public InputUnion u;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern uint GetClipboardSequenceNumber();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hwnd, StringBuilder sb, int maxCount);

        [DllImport("user32.dll")]
        private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hwnd, int cmd);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool SetCursorPos(int x, int y);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int maxCount);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);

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

        public static Dictionary<string, object> Ses(int seviye) {
            object enumObj = null;
            IMMDevice device = null;
            object volObj = null;
            try {
                enumObj = new MMDeviceEnumeratorCom();
                var enumerator = (IMMDeviceEnumerator)enumObj;
                // eRender = 0, eMultimedia = 1 (fallback eConsole = 0)
                int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device);
                if (hr != 0 || device == null) {
                    hr = enumerator.GetDefaultAudioEndpoint(0, 0, out device);
                }
                if (hr != 0 || device == null) {
                    return Hata("ses_aygiti_yok", "Varsayılan ses çıkış aygıtı bulunamadı.");
                }
                Guid iid = typeof(IAudioEndpointVolume).GUID;
                hr = device.Activate(ref iid, 23, IntPtr.Zero, out volObj);
                if (hr != 0 || volObj == null) {
                    return Hata("ses_hatasi", "Ses denetimi açılamadı.");
                }
                var vol = (IAudioEndpointVolume)volObj;
                Guid ctx = Guid.Empty;
                if (seviye >= 0) {
                    int hedef = Math.Max(0, Math.Min(100, seviye));
                    float scalar = hedef / 100.0f;
                    Marshal.ThrowExceptionForHR(vol.SetMasterVolumeLevelScalar(scalar, ref ctx));
                    if (hedef > 0) {
                        vol.SetMute(false, ref ctx);
                    }
                }
                float guncel = 0f;
                Marshal.ThrowExceptionForHR(vol.GetMasterVolumeLevelScalar(out guncel));
                bool sessiz = false;
                vol.GetMute(out sessiz);
                int yuzde = Math.Max(0, Math.Min(100, (int)Math.Round(guncel * 100.0)));
                var ok = new Dictionary<string, object>();
                ok["ok"] = true;
                ok["seviye"] = yuzde;
                ok["sessiz"] = sessiz;
                if (seviye >= 0) ok["ayarlandi"] = true;
                return ok;
            } catch (Exception ex) {
                return Hata("ses_hatasi", "Ses düzeyi ayarlanamadı: " + ex.Message);
            } finally {
                if (volObj != null) try { Marshal.ReleaseComObject(volObj); } catch { }
                if (device != null) try { Marshal.ReleaseComObject(device); } catch { }
                if (enumObj != null) try { Marshal.ReleaseComObject(enumObj); } catch { }
            }
        }

        private class PencereBilgi {
            public AutomationElement Element;
            public IntPtr Hwnd;
            public string Baslik;
            public string Surec;
            public int Pid;
            public bool OnPlanda;
        }

        private class OgeAday {
            public AutomationElement Element;
            public string Tip;
            public string Ad;
            public string Id;
            public Rect Kutu;
            public bool Parola;
            public string Yardim;
        }

        private static string Sade(string text) {
            if (string.IsNullOrEmpty(text)) return "";
            string lower = text.Replace('İ', 'i').Replace('I', 'i').Replace('ı', 'i').ToLowerInvariant();
            string formD = lower.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(formD.Length);
            foreach (char ch in formD) {
                if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark) {
                    sb.Append(ch);
                }
            }
            return sb.ToString();
        }

        private static string Kisalt(string text, int limit) {
            if (string.IsNullOrEmpty(text)) return "";
            string clean = text.Replace("\r\n", "\n").Replace('\r', '\n').Trim();
            if (clean.Length <= limit) return clean;
            return clean.Substring(0, limit);
        }

        private static bool IsCloaked(IntPtr hwnd) {
            if (hwnd == IntPtr.Zero) return false;
            try {
                int cloaked = 0;
                int hr = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int)));
                return hr == 0 && cloaked != 0;
            } catch {
                return false;
            }
        }

        private static string ProcessNameSafe(int pid) {
            if (pid <= 0) return "";
            try {
                using (Process p = Process.GetProcessById(pid)) {
                    return p.ProcessName ?? "";
                }
            } catch {
                return "";
            }
        }

        private static readonly Regex SifrePenceresiRe = new Regex("(?<![a-z0-9])(?:sifre|sfre|parola|passw|pasw|keepass|bitwarden|1password|lastpass)");

        private static bool TarayiciOdemeBankaMi(string surec, string baslik) {
            if (string.IsNullOrEmpty(surec) || !Tarayicilar.Contains(surec)) return false;
            return BankaOdemeRe.IsMatch(Sade(baslik));
        }

        private static bool TehlikeliMetinMi(string metin) {
            if (string.IsNullOrEmpty(metin)) return false;
            return TehlikeliEylemRe.IsMatch(Sade(metin));
        }

        private static bool HassasAlanMi(bool isPassword, string ad, string id, string yardim) {
            if (isPassword) return true;
            string birlesik = Sade((ad ?? "") + " " + (id ?? "") + " " + (yardim ?? ""));
            return HassasAlanRe.IsMatch(birlesik);
        }

        private static string KisaTip(ControlType ct) {
            if (ct == null || string.IsNullOrEmpty(ct.ProgrammaticName)) return "Unknown";
            string name = ct.ProgrammaticName;
            if (name.StartsWith("ControlType.", StringComparison.Ordinal)) {
                return name.Substring("ControlType.".Length);
            }
            return name;
        }

        private static Dictionary<string, object> KutuSozluk(Rect r) {
            if (r.IsEmpty || double.IsInfinity(r.X) || double.IsInfinity(r.Y) || double.IsNaN(r.X) || double.IsNaN(r.Y) || r.Width <= 0 || r.Height <= 0) {
                return null;
            }
            var d = new Dictionary<string, object>();
            d["x"] = (int)Math.Round(r.X);
            d["y"] = (int)Math.Round(r.Y);
            d["w"] = (int)Math.Round(r.Width);
            d["h"] = (int)Math.Round(r.Height);
            return d;
        }

        private static List<PencereBilgi> AcikPencereleriTopla() {
            IntPtr fg = GetForegroundWindow();
            IntPtr fgRoot = fg != IntPtr.Zero ? GetAncestor(fg, GA_ROOT) : IntPtr.Zero;
            var liste = new List<PencereBilgi>();
            AutomationElementCollection children;
            try {
                children = AutomationElement.RootElement.FindAll(TreeScope.Children, Condition.TrueCondition);
            } catch {
                return liste;
            }

            foreach (AutomationElement el in children) {
                try {
                    int handleVal = el.Current.NativeWindowHandle;
                    if (handleVal == 0) continue;
                    IntPtr hwnd = new IntPtr(handleVal);
                    if (!IsWindowVisible(hwnd) || IsCloaked(hwnd)) continue;

                    string baslik = el.Current.Name ?? "";
                    if (string.IsNullOrWhiteSpace(baslik)) {
                        var sb = new StringBuilder(256);
                        if (GetWindowText(hwnd, sb, sb.Capacity) > 0) baslik = sb.ToString();
                    }
                    if (string.IsNullOrWhiteSpace(baslik)) continue;

                    int pid;
                    GetWindowThreadProcessId(hwnd, out pid);
                    string surec = ProcessNameSafe(pid);
                    bool onPlanda = (hwnd == fg || hwnd == fgRoot);

                    liste.Add(new PencereBilgi {
                        Element = el,
                        Hwnd = hwnd,
                        Baslik = baslik,
                        Surec = surec,
                        Pid = pid,
                        OnPlanda = onPlanda
                    });
                } catch {
                    // Kapanan veya erisilemeyen pencereyi atla.
                }
            }

            liste.Sort(delegate(PencereBilgi a, PencereBilgi b) {
                if (a.OnPlanda == b.OnPlanda) return 0;
                return a.OnPlanda ? -1 : 1;
            });
            return liste;
        }

        // Her betik bir istek işler. Eylem, denetlenen pencereyi yeniden adıyla aramaz.
        private static PencereBilgi seciliPencere;
        private static uint panoNo;
        public static string Karar(string surec, string baslik, string sinif, string eylem) {
            if (SifrePenceresiRe.IsMatch(Sade(baslik)) || SifrePenceresiRe.IsMatch(Sade(surec))) return "parola";
            if (eylem != "yaz" && eylem != "tus") return "serbest";
            if (Regex.IsMatch(Sade(surec), @"^(powershell|pwsh|cmd|windowsterminal|wt|bash|wsl|conhost|openconsole|mintty|putty|wezterm-gui|alacritty|warp)(\.exe)?$")
                || Regex.IsMatch(Sade(baslik).Trim(), "^(run|calistir)$")
                || (Sade(surec) == "explorer" && sinif == "#32770")) return "terminal";
            return "serbest";
        }

        public static Dictionary<string, object> Denetle(string eylem, string ad, string tus, string kimlik, bool onayli) {
            var win = PencereBul(ad);
            if (win == null || String.IsNullOrWhiteSpace(win.Surec)) return Hata("pencere_bulunamadi", "Hedef pencere doğrulanamadı.");
            var sinif = new StringBuilder(256);
            GetClassName(win.Hwnd, sinif, sinif.Capacity);
            string karar = Karar(win.Surec, win.Baslik, sinif.ToString(), eylem);
            if (karar == "parola") return Hata("parola_reddedildi", "Şifre penceresinde işlem yapılamaz.");
            bool terminal = karar == "terminal";
            if (terminal && Regex.Replace(tus, @"\s+", "").ToLowerInvariant() == "ctrl+v") {
                panoNo = GetClipboardSequenceNumber();
                if (panoNo == 0) return Hata("parola_reddedildi", "Pano doğrulanamadı.");
            }
            string gercek = win.Hwnd + ":" + win.Pid + ":" + panoNo + ":" + win.Surec + ":" + win.Baslik;
            if (eylem == "yaz" || eylem == "tus") {
                if (gercek != kimlik || terminal != onayli) {
                    return new Dictionary<string, object> { {"denetim", true}, {"terminal", terminal},
                        {"kimlik", gercek}, {"pencere", win.Baslik}, {"surec", win.Surec} };
                }
            }
            seciliPencere = win;
            return null;
        }

        private static bool AyniPencere(PencereBilgi win) {
            if (win == null || win.Element.Current.Name != win.Baslik) return false;
            int pid;
            GetWindowThreadProcessId(win.Hwnd, out pid);
            return pid == win.Pid;
        }

        private static PencereBilgi PencereBul(string aranan) {
            if (seciliPencere != null) return seciliPencere;
            if (string.IsNullOrWhiteSpace(aranan)) return AcikPencereleriTopla().Find(p => p.OnPlanda);
            string sadeAranan = Sade(aranan.Trim());
            var pencereler = AcikPencereleriTopla();

            var terimler = new List<string> { sadeAranan };
            string[] ekler;
            if (UygulamaEsAnlam.TryGetValue(sadeAranan, out ekler)) {
                terimler.AddRange(ekler);
            }

            // 1. Tam eslesme (baslik veya surec)
            foreach (var p in pencereler) {
                string b = Sade(p.Baslik);
                string s = Sade(p.Surec);
                foreach (var t in terimler) {
                    if (b == t || s == t) return p;
                }
            }

            // 2. Alt dize eslesmesi (on plandaki pencereler liste basinda)
            foreach (var p in pencereler) {
                string b = Sade(p.Baslik);
                string s = Sade(p.Surec);
                foreach (var t in terimler) {
                    if (b.Contains(t) || (!string.IsNullOrEmpty(s) && s.Contains(t))) return p;
                }
            }
            return null;
        }

        public static Dictionary<string, object> Pencereler() {
            var pencereler = AcikPencereleriTopla();
            var sonuc = new List<object>();
            int limit = Math.Min(MAX_WINDOWS, pencereler.Count);
            for (int i = 0; i < limit; i++) {
                var p = pencereler[i];
                var item = new Dictionary<string, object>();
                item["baslik"] = Kisalt(p.Baslik, MAX_TEXT);
                item["surec"] = p.Surec;
                item["pid"] = p.Pid;
                item["onPlanda"] = p.OnPlanda;
                sonuc.Add(item);
            }
            var outObj = new Dictionary<string, object>();
            outObj["ok"] = true;
            outObj["pencereler"] = sonuc;
            return outObj;
        }

        private static string MetinOkuGuvenli(AutomationElement el, ControlType ct, bool isPassword, string ad, string id, string yardim) {
            if (HassasAlanMi(isPassword, ad, id, yardim)) return null;
            try {
                object patObj;
                if (el.TryGetCurrentPattern(ValuePattern.Pattern, out patObj)) {
                    var vp = (ValuePattern)patObj;
                    string v = vp.Current.Value;
                    if (!string.IsNullOrEmpty(v)) return Kisalt(v, MAX_TEXT);
                }
            } catch { }
            if (ct == ControlType.Document || ct == ControlType.Edit) {
                try {
                    object patObj;
                    if (el.TryGetCurrentPattern(TextPattern.Pattern, out patObj)) {
                        var tp = (TextPattern)patObj;
                        string v = tp.DocumentRange.GetText(MAX_TEXT + 1);
                        if (!string.IsNullOrEmpty(v)) return Kisalt(v, MAX_TEXT);
                    }
                } catch { }
            }
            return null;
        }

        public static Dictionary<string, object> Incele(string pencereAdi) {
            var win = PencereBul(pencereAdi);
            if (win == null) {
                return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
            }
            if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, null, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
            }

            var ogeler = new List<object>();
            var walker = TreeWalker.ControlViewWalker;
            var sw = Stopwatch.StartNew();
            var kuyruk = new Queue<KeyValuePair<AutomationElement, int>>();
            kuyruk.Enqueue(new KeyValuePair<AutomationElement, int>(win.Element, 0));
            int ziyaret = 0;
            bool kesildi = false;

            while (kuyruk.Count > 0) {
                if (ogeler.Count >= MAX_CONTROLS || ziyaret >= MAX_VISITED || sw.ElapsedMilliseconds >= WALK_BUDGET_MS) {
                    kesildi = true;
                    break;
                }
                var cur = kuyruk.Dequeue();
                AutomationElement node = cur.Key;
                int depth = cur.Value;
                ziyaret++;

                if (depth > 0) {
                    try {
                        bool offscreen = node.Current.IsOffscreen;
                        bool enabled = node.Current.IsEnabled;
                        if (!offscreen && enabled) {
                            ControlType ct = node.Current.ControlType;
                            string ad = Kisalt(node.Current.Name ?? "", MAX_TEXT);
                            string id = Kisalt(node.Current.AutomationId ?? "", MAX_TEXT);
                            string yardim = node.Current.HelpText ?? "";
                            bool isPwd = node.Current.IsPassword;
                            bool metinAlani = (ct == ControlType.Edit || ct == ControlType.Document);

                            if (!string.IsNullOrEmpty(ad) || metinAlani) {
                                var item = new Dictionary<string, object>();
                                item["tip"] = KisaTip(ct);
                                item["ad"] = ad;
                                if (!string.IsNullOrEmpty(id)) item["id"] = id;
                                var kutu = KutuSozluk(node.Current.BoundingRectangle);
                                if (kutu != null) item["kutu"] = kutu;
                                if (isPwd) {
                                    item["parola"] = true;
                                } else if (metinAlani) {
                                    string val = MetinOkuGuvenli(node, ct, isPwd, ad, id, yardim);
                                    if (!string.IsNullOrEmpty(val)) item["metin"] = val;
                                }
                                ogeler.Add(item);
                            }
                        }
                    } catch { }
                }

                if (depth < MAX_DEPTH) {
                    try {
                        AutomationElement child = walker.GetFirstChild(node);
                        while (child != null) {
                            kuyruk.Enqueue(new KeyValuePair<AutomationElement, int>(child, depth + 1));
                            child = walker.GetNextSibling(child);
                        }
                    } catch { }
                }
            }

            var pencereObj = new Dictionary<string, object>();
            if (!AyniPencere(win)) return Hata("odak_alinamadi", "Pencere değişti.");
            pencereObj["baslik"] = win.Baslik;
            pencereObj["surec"] = win.Surec;
            pencereObj["pid"] = win.Pid;

            var res = new Dictionary<string, object>();
            res["ok"] = true;
            res["pencere"] = pencereObj;
            res["ogeler"] = ogeler;
            res["kesildi"] = kesildi;
            return res;
        }

        private static List<OgeAday> HedefOgeleriBul(AutomationElement root, string hedef, bool yalnizMetin) {
            string sadeHedef = string.IsNullOrWhiteSpace(hedef) ? "" : Sade(hedef.Trim());
            var tamEslesen = new List<OgeAday>();
            var parcaEslesen = new List<OgeAday>();
            var walker = TreeWalker.ControlViewWalker;
            var sw = Stopwatch.StartNew();
            var kuyruk = new Queue<KeyValuePair<AutomationElement, int>>();
            kuyruk.Enqueue(new KeyValuePair<AutomationElement, int>(root, 0));
            int ziyaret = 0;

            while (kuyruk.Count > 0 && ziyaret < MAX_VISITED && sw.ElapsedMilliseconds < WALK_BUDGET_MS) {
                var cur = kuyruk.Dequeue();
                AutomationElement node = cur.Key;
                int depth = cur.Value;
                ziyaret++;

                if (depth > 0) {
                    try {
                        if (!node.Current.IsOffscreen && node.Current.IsEnabled) {
                            ControlType ct = node.Current.ControlType;
                            bool metinAlani = (ct == ControlType.Edit || ct == ControlType.Document);
                            string ad = Kisalt(node.Current.Name ?? "", MAX_TEXT);
                            string id = Kisalt(node.Current.AutomationId ?? "", MAX_TEXT);
                            string yardim = node.Current.HelpText ?? "";
                            bool isPwd = node.Current.IsPassword;
                            Rect rect = node.Current.BoundingRectangle;

                            bool uygun = false;
                            bool tam = false;
                            if (string.IsNullOrEmpty(sadeHedef)) {
                                if (yalnizMetin && metinAlani) {
                                    uygun = true;
                                    tam = true;
                                }
                            } else if (!yalnizMetin || metinAlani || ct == ControlType.ComboBox) {
                                string sAd = Sade(ad);
                                string sId = Sade(id);
                                if (sAd == sadeHedef || (!string.IsNullOrEmpty(sId) && sId == sadeHedef)) {
                                    uygun = true;
                                    tam = true;
                                } else if ((!string.IsNullOrEmpty(sAd) && sAd.Contains(sadeHedef)) || (!string.IsNullOrEmpty(sId) && sId.Contains(sadeHedef))) {
                                    uygun = true;
                                }
                            }

                            if (uygun) {
                                var aday = new OgeAday {
                                    Element = node,
                                    Tip = KisaTip(ct),
                                    Ad = ad,
                                    Id = id,
                                    Kutu = rect,
                                    Parola = isPwd,
                                    Yardim = yardim
                                };
                                if (tam) tamEslesen.Add(aday);
                                else parcaEslesen.Add(aday);
                            }
                        }
                    } catch { }
                }

                if (depth < MAX_DEPTH) {
                    try {
                        AutomationElement child = walker.GetFirstChild(node);
                        while (child != null) {
                            kuyruk.Enqueue(new KeyValuePair<AutomationElement, int>(child, depth + 1));
                            child = walker.GetNextSibling(child);
                        }
                    } catch { }
                }
            }

            var secilen = tamEslesen.Count > 0 ? tamEslesen : parcaEslesen;
            // Ayni adli bir butonun icindeki Text cocugunu tekil aday olarak birlestir.
            if (secilen.Count > 1 && !yalnizMetin) {
                var etkilesimli = new List<OgeAday>();
                foreach (var a in secilen) {
                    if (a.Tip != "Text") etkilesimli.Add(a);
                }
                if (etkilesimli.Count == 1) {
                    bool hepsiIcinde = true;
                    Rect dis = etkilesimli[0].Kutu;
                    foreach (var a in secilen) {
                        if (a == etkilesimli[0]) continue;
                        if (a.Tip != "Text" || dis.IsEmpty || a.Kutu.IsEmpty || !dis.IntersectsWith(a.Kutu)) {
                            hepsiIcinde = false;
                            break;
                        }
                    }
                    if (hepsiIcinde) return etkilesimli;
                }
            }
            return secilen;
        }

        private static void PencereyiOneGetir(IntPtr hwnd) {
            if (hwnd == IntPtr.Zero) return;
            if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
            Thread.Sleep(50);
        }

        private static void FareIleTikla(Rect kutu) {
            int cx = (int)Math.Round(kutu.X + kutu.Width / 2.0);
            int cy = (int)Math.Round(kutu.Y + kutu.Height / 2.0);
            SetCursorPos(cx, cy);
            Thread.Sleep(25);
            var inputs = new INPUT[2];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
            inputs[1].type = INPUT_MOUSE;
            inputs[1].u.mi.dwFlags = MOUSEEVENTF_LEFTUP;
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        // Yeni Not Defteri topluca gelen harfleri karistiriyor: harf harf, kisa arayla gider. Odak kayarsa durur.
        private static int UnicodeMetinGonder(string metin, IntPtr hwnd) {
            for (int i = 0; i < metin.Length; i++) {
                if (GetForegroundWindow() != hwnd) return i;
                var inputs = new List<INPUT>();
                char c = metin[i];
                if (c == '\r') {
                    if (i + 1 < metin.Length && metin[i + 1] == '\n') i++;
                    EkleSanalTus(inputs, 0x0D);
                    Gonder(inputs);
                    continue;
                }
                if (c == '\n') {
                    EkleSanalTus(inputs, 0x0D);
                    Gonder(inputs);
                    continue;
                }
                var down = new INPUT();
                down.type = INPUT_KEYBOARD;
                down.u.ki.wVk = 0;
                down.u.ki.wScan = (ushort)c;
                down.u.ki.dwFlags = KEYEVENTF_UNICODE;
                inputs.Add(down);

                var up = new INPUT();
                up.type = INPUT_KEYBOARD;
                up.u.ki.wVk = 0;
                up.u.ki.wScan = (ushort)c;
                up.u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
                inputs.Add(up);
                Gonder(inputs);
            }
            return metin.Length;
        }

        /// Ayni programin baska penceresi (acik baska not) sayilmaz; pencerenin kendi iletisi sayilir.
        private static bool OndeMi(IntPtr hwnd) {
            IntPtr on = GetForegroundWindow();
            return on != IntPtr.Zero && (on == hwnd || GetAncestor(on, 3) == hwnd);
        }

        private static string OndekiSurec() {
            int pid;
            GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            return ProcessNameSafe(pid);
        }

        private static void Gonder(List<INPUT> inputs) {
            var arr = inputs.ToArray();
            SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT)));
            Thread.Sleep(8);
        }

        private static void EkleSanalTus(List<INPUT> list, ushort vk) {
            var down = new INPUT();
            down.type = INPUT_KEYBOARD;
            down.u.ki.wVk = vk;
            list.Add(down);
            var up = new INPUT();
            up.type = INPUT_KEYBOARD;
            up.u.ki.wVk = vk;
            up.u.ki.dwFlags = KEYEVENTF_KEYUP;
            list.Add(up);
        }

        public static Dictionary<string, object> Tikla(string pencereAdi, string hedef) {
            var win = PencereBul(pencereAdi);
            if (win == null) return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
            if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, hedef, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
            }
            if (TehlikeliMetinMi(hedef)) {
                return OnayGerekli("kritik_hedef", win.Baslik, win.Surec, hedef, "Bu öğeye tıklamak onay gerektirir.");
            }

            var adaylar = HedefOgeleriBul(win.Element, hedef, false);
            if (adaylar.Count == 0) {
                var h = Hata("hedef_bulunamadi", "Hedef öğe bulunamadı.");
                h["pencere"] = win.Baslik;
                return h;
            }
            if (adaylar.Count > 1) {
                var liste = new List<object>();
                int limit = Math.Min(10, adaylar.Count);
                for (int i = 0; i < limit; i++) {
                    var a = adaylar[i];
                    var d = new Dictionary<string, object>();
                    d["tip"] = a.Tip;
                    d["ad"] = a.Ad;
                    if (!string.IsNullOrEmpty(a.Id)) d["id"] = a.Id;
                    var kutu = KutuSozluk(a.Kutu);
                    if (kutu != null) d["kutu"] = kutu;
                    liste.Add(d);
                }
                var res = new Dictionary<string, object>();
                res["ok"] = false;
                res["kod"] = "birden_cok_aday";
                res["hata"] = "Birden çok eşleşen öğe bulundu; hedefi netleştir.";
                res["pencere"] = win.Baslik;
                res["adaylar"] = liste;
                return res;
            }

            var secili = adaylar[0];
            if (TehlikeliMetinMi(secili.Ad) || TehlikeliMetinMi(secili.Id)) {
                return OnayGerekli("kritik_oge", win.Baslik, win.Surec, secili.Ad, "Bu öğeye tıklamak onay gerektirir.");
            }

            string yontem = "";
            object pat;
            if (!AyniPencere(win)) return Hata("odak_alinamadi", "Pencere değişti.");
            if (secili.Element.TryGetCurrentPattern(InvokePattern.Pattern, out pat)) {
                ((InvokePattern)pat).Invoke();
                yontem = "invoke";
            } else if (secili.Element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat)) {
                ((SelectionItemPattern)pat).Select();
                yontem = "selection";
            } else if (secili.Element.TryGetCurrentPattern(TogglePattern.Pattern, out pat)) {
                ((TogglePattern)pat).Toggle();
                yontem = "toggle";
            } else if (!secili.Kutu.IsEmpty && secili.Kutu.Width > 0 && secili.Kutu.Height > 0) {
                PencereyiOneGetir(win.Hwnd);
                FareIleTikla(secili.Kutu);
                yontem = "fare";
            } else {
                var h = Hata("tiklanamadi", "Öğe desteklenen bir tıklama yöntemi veya sınır kutusu sunmuyor.");
                h["pencere"] = win.Baslik;
                return h;
            }

            var ok = new Dictionary<string, object>();
            ok["ok"] = true;
            ok["pencere"] = win.Baslik;
            ok["surec"] = win.Surec;
            ok["hedef"] = string.IsNullOrEmpty(secili.Ad) ? secili.Id : secili.Ad;
            ok["yontem"] = yontem;
            return ok;
        }

        public static Dictionary<string, object> Yaz(string pencereAdi, string hedef, string metin) {
            var win = PencereBul(pencereAdi);
            if (win == null) return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
            if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, hedef, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
            }
            if (TehlikeliMetinMi(hedef) || TehlikeliMetinMi(metin)) {
                return OnayGerekli("kritik_metin", win.Baslik, win.Surec, hedef, "Bu metin veya hedef onay gerektirir.");
            }

            OgeAday secili = null;
            if (!string.IsNullOrWhiteSpace(hedef)) {
                var adaylar = HedefOgeleriBul(win.Element, hedef, false);
                if (adaylar.Count == 0) {
                    var h = Hata("hedef_bulunamadi", "Yazılacak hedef alan bulunamadı.");
                    h["pencere"] = win.Baslik;
                    return h;
                }
                if (adaylar.Count > 1) {
                    var liste = new List<object>();
                    int limit = Math.Min(10, adaylar.Count);
                    for (int i = 0; i < limit; i++) {
                        var a = adaylar[i];
                        var d = new Dictionary<string, object>();
                        d["tip"] = a.Tip;
                        d["ad"] = a.Ad;
                        if (!string.IsNullOrEmpty(a.Id)) d["id"] = a.Id;
                        liste.Add(d);
                    }
                    var res = new Dictionary<string, object>();
                    res["ok"] = false;
                    res["kod"] = "birden_cok_aday";
                    res["hata"] = "Birden çok eşleşen alan bulundu; hedefi netleştir.";
                    res["pencere"] = win.Baslik;
                    res["adaylar"] = liste;
                    return res;
                }
                secili = adaylar[0];
            } else {
                // Odakli oge ayni surecteyse ve metin alaniysa onu kullan.
                try {
                    AutomationElement focused = AutomationElement.FocusedElement;
                    if (focused != null && focused.Current.ProcessId == win.Pid) {
                        ControlType fct = focused.Current.ControlType;
                        if (fct == ControlType.Edit || fct == ControlType.Document) {
                            secili = new OgeAday {
                                Element = focused,
                                Tip = KisaTip(fct),
                                Ad = Kisalt(focused.Current.Name ?? "", MAX_TEXT),
                                Id = Kisalt(focused.Current.AutomationId ?? "", MAX_TEXT),
                                Kutu = focused.Current.BoundingRectangle,
                                Parola = focused.Current.IsPassword,
                                Yardim = focused.Current.HelpText ?? ""
                            };
                        }
                    }
                } catch { }

                if (secili == null) {
                    var metinAlanlari = HedefOgeleriBul(win.Element, null, true);
                    if (metinAlanlari.Count == 0) {
                        var h = Hata("hedef_bulunamadi", "Pencerede yazılabilir metin alanı bulunamadı.");
                        h["pencere"] = win.Baslik;
                        return h;
                    }
                    // En buyuk alana sahip metin alanini sec (orn. Not Defteri ana editoru).
                    secili = metinAlanlari[0];
                    double enBuyuk = secili.Kutu.IsEmpty ? 0 : secili.Kutu.Width * secili.Kutu.Height;
                    for (int i = 1; i < metinAlanlari.Count; i++) {
                        var a = metinAlanlari[i];
                        double alan = a.Kutu.IsEmpty ? 0 : a.Kutu.Width * a.Kutu.Height;
                        if (alan > enBuyuk) {
                            enBuyuk = alan;
                            secili = a;
                        }
                    }
                }
            }

            if (HassasAlanMi(secili.Parola, secili.Ad, secili.Id, secili.Yardim)) {
                var h = Hata("parola_reddedildi", "Parola, kart veya kimlik numarası alanına yazılamaz.");
                h["pencere"] = win.Baslik;
                return h;
            }
            if (TehlikeliMetinMi(secili.Ad) || TehlikeliMetinMi(secili.Id)) {
                return OnayGerekli("kritik_oge", win.Baslik, win.Surec, secili.Ad, "Bu alana yazmak onay gerektirir.");
            }

            string yontem = "";
            object pat;
            bool valueYazildi = false;
            // Belgede SetValue eski yaziyi siler (Not Defteri onceki notu geri acar); belgeye hep sona eklenir.
            bool belge = secili.Tip == KisaTip(ControlType.Document);
            if (!AyniPencere(win)) return Hata("odak_alinamadi", "Pencere değişti.");
            if (!belge && secili.Element.TryGetCurrentPattern(ValuePattern.Pattern, out pat)) {
                var vp = (ValuePattern)pat;
                if (!vp.Current.IsReadOnly) {
                    try {
                        vp.SetValue(metin);
                        valueYazildi = true;
                        yontem = "value";
                    } catch {
                        valueYazildi = false;
                    }
                }
            }

            if (!valueYazildi) {
                PencereyiOneGetir(win.Hwnd);
                bool odaklandi = false;
                try {
                    secili.Element.SetFocus();
                    odaklandi = true;
                } catch { }
                if (!odaklandi && !secili.Kutu.IsEmpty && secili.Kutu.Width > 0 && secili.Kutu.Height > 0) {
                    FareIleTikla(secili.Kutu);
                }
                Thread.Sleep(60);
                if (GetForegroundWindow() != win.Hwnd || !AyniPencere(win)) {
                    var h = Hata("odak_alinamadi", "Pencere öne getirilemedi; hiçbir şey yazılmadı.");
                    h["pencere"] = win.Baslik;
                    return h;
                }
                if (belge) {
                    TuslariGonder(IzinliKisayollar["ctrl+end"]);
                    Thread.Sleep(40);
                }
                int giden = UnicodeMetinGonder(metin, win.Hwnd);
                Thread.Sleep(120);
                if (giden < metin.Length) {
                    var h = Hata("odak_kaydi", "Yazarken başka pencere öne geldi; yazı yarım kaldı.");
                    h["pencere"] = win.Baslik;
                    h["yazilan"] = giden;
                    h["ondeki"] = OndekiSurec();
                    return h;
                }
                yontem = "sendinput";
            }

            var ok = new Dictionary<string, object>();
            ok["ok"] = true;
            ok["pencere"] = win.Baslik;
            ok["surec"] = win.Surec;
            ok["hedef"] = string.IsNullOrEmpty(secili.Ad) ? secili.Tip : secili.Ad;
            ok["yontem"] = yontem;
            ok["uzunluk"] = metin.Length;
            return ok;
        }

        private static void TuslariGonder(ushort[] vks) {
            var inputs = new List<INPUT>();
            for (int i = 0; i < vks.Length; i++) {
                var down = new INPUT();
                down.type = INPUT_KEYBOARD;
                down.u.ki.wVk = vks[i];
                inputs.Add(down);
            }
            for (int i = vks.Length - 1; i >= 0; i--) {
                var up = new INPUT();
                up.type = INPUT_KEYBOARD;
                up.u.ki.wVk = vks[i];
                up.u.ki.dwFlags = KEYEVENTF_KEYUP;
                inputs.Add(up);
            }
            var arr = inputs.ToArray();
            SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT)));
        }

        public static Dictionary<string, object> Tus(string kisayol, string pencereAdi) {
            string norm = (kisayol ?? "").Trim().ToLowerInvariant().Replace(" ", "");
            ushort[] vks;
            if (!IzinliKisayollar.TryGetValue(norm, out vks)) {
                return Hata("kisayol_izinsiz", "Bu klavye kısayoluna izin verilmiyor.");
            }

            string aktifBaslik = "";
            string aktifSurec = "";
            if (!string.IsNullOrWhiteSpace(pencereAdi)) {
                var win = PencereBul(pencereAdi);
                if (win == null) return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
                if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                    return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, norm, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
                }
                PencereyiOneGetir(win.Hwnd);
                Thread.Sleep(60);
                if (!OndeMi(win.Hwnd)) return Hata("odak_alinamadi", "Pencere öne getirilemedi; tuşa basılmadı.");
                aktifBaslik = win.Baslik;
                aktifSurec = win.Surec;
            } else {
                IntPtr fg = GetForegroundWindow();
                if (fg != IntPtr.Zero) {
                    int pid;
                    GetWindowThreadProcessId(fg, out pid);
                    var sb = new StringBuilder(256);
                    GetWindowText(fg, sb, sb.Capacity);
                    aktifBaslik = Kisalt(sb.ToString(), MAX_TEXT);
                    aktifSurec = ProcessNameSafe(pid);
                    if (TarayiciOdemeBankaMi(aktifSurec, aktifBaslik)) {
                        return OnayGerekli("tarayici_odeme_banka", aktifBaslik, aktifSurec, norm, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
                    }
                }
            }

            if (!AyniPencere(seciliPencere) || GetForegroundWindow() != seciliPencere.Hwnd ||
                (panoNo != 0 && GetClipboardSequenceNumber() != panoNo))
                return Hata("odak_alinamadi", "Pencere veya pano değişti, tuşa basılmadı.");
            TuslariGonder(vks);

            var ok = new Dictionary<string, object>();
            ok["ok"] = true;
            ok["kisayol"] = norm;
            if (!string.IsNullOrEmpty(aktifBaslik)) ok["pencere"] = aktifBaslik;
            if (!string.IsNullOrEmpty(aktifSurec)) ok["surec"] = aktifSurec;
            return ok;
        }

        private static Dictionary<string, object> Hata(string kod, string mesaj) {
            var d = new Dictionary<string, object>();
            d["ok"] = false;
            d["kod"] = kod;
            d["hata"] = mesaj;
            return d;
        }

        private static Dictionary<string, object> OnayGerekli(string neden, string pencere, string surec, string hedef, string mesaj) {
            var d = new Dictionary<string, object>();
            d["ok"] = false;
            d["kod"] = "onay_gerekli";
            d["onayGerekli"] = true;
            d["neden"] = neden;
            d["pencere"] = pencere ?? "";
            d["surec"] = surec ?? "";
            if (!string.IsNullOrEmpty(hedef)) d["hedef"] = hedef;
            d["hata"] = mesaj;
            return d;
        }
    }
}
'@

try {
    if (-not ('Orkestra.UiOtomasyon' -as [type])) {
        Add-Type -TypeDefinition $csCode -ReferencedAssemblies @('UIAutomationClient', 'UIAutomationTypes', 'WindowsBase')
    }
    $eylem = [string]$req.eylem
    if ($eylem -in @('incele', 'tikla', 'yaz', 'tus')) {
        $kimlik = if ($req.denetle) { '' } else { [string]$req.kimlik }
        $kontrol = [Orkestra.UiOtomasyon]::Denetle($eylem, [string]$req.pencere, [string]$req.kisayol, $kimlik, ($req.onayli -eq $true))
        if ($null -ne $kontrol) {
            if ($kontrol.terminal -and $req.kisayol -eq 'ctrl+v') {
                $kontrol['pano'] = Get-Clipboard -Raw -Format Text
            }
            Write-JsonOut $kontrol
            exit 0
        }
    }
    switch ($eylem) {
        'pencereler' {
            $sonuc = [Orkestra.UiOtomasyon]::Pencereler()
        }
        'incele' {
            $sonuc = [Orkestra.UiOtomasyon]::Incele([string]$req.pencere)
        }
        'tikla' {
            $sonuc = [Orkestra.UiOtomasyon]::Tikla([string]$req.pencere, [string]$req.hedef)
        }
        'yaz' {
            $hedef = if ($null -ne $req.hedef) { [string]$req.hedef } else { '' }
            $sonuc = [Orkestra.UiOtomasyon]::Yaz([string]$req.pencere, $hedef, [string]$req.metin)
        }
        'tus' {
            $pencere = if ($null -ne $req.pencere) { [string]$req.pencere } else { '' }
            $sonuc = [Orkestra.UiOtomasyon]::Tus([string]$req.kisayol, $pencere)
        }
        'ses' {
            $seviye = if ($null -ne $req.seviye) { [int]$req.seviye } else { -1 }
            $sonuc = [Orkestra.UiOtomasyon]::Ses($seviye)
        }
        default {
            $sonuc = @{ ok = $false; kod = 'bilinmeyen_eylem'; hata = 'Desteklenmeyen eylem.' }
        }
    }
    Write-JsonOut $sonuc
} catch {
    Write-JsonOut @{ ok = $false; kod = 'uia_hatasi'; hata = $_.Exception.Message }
}
