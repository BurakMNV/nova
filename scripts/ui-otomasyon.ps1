param(
    [Parameter(Mandatory = $true, ParameterSetName = 'Tek')]
    [string]$PayloadBase64,
    [Parameter(ParameterSetName = 'Tek')]
    [string]$OutFile = '',
    [Parameter(Mandatory = $true, ParameterSetName = 'Isci')]
    [int]$SunucuPid
)

$ErrorActionPreference = 'Stop'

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
        private const int MAX_DEPTH = 48;
        private const int MAX_TEXT = 120;
        private const int MAX_VISITED = 2500;
        private const int WALK_BUDGET_MS = 1900;

        private const int DWMWA_CLOAKED = 14;
        private const uint GA_ROOT = 2;
        private const int SW_RESTORE = 9;
        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;
        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;

        private static readonly HashSet<string> Tarayicilar = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "iexplore", "chromium", "arc", "waterfox"
        };

        private static readonly Regex TehlikeliEylemRe = new Regex(
            @"(?<![a-z0-9])(?:gonder(?!i(?:ler|len|lmis))\w*|sil(?!gi|ah|ik|ver|ent|inen|inmis)\w*|kaldir\w*|ode(?:me\w*|yin|y\w*|\b)|satin\s+al\w*|onayla\w*|yayinla(?!nan|nmis)\w*|paylas(?!ilan|ilmis)\w*|transfer\w*|send\w*|delete\w*|pay(?:ment\w*|now)?\b|buy\w*|publish\w*|confirm\w*)",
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
            public int AyniSurecSayisi;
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
            public OgeAday Ust;
            public int Sira;
            public int Puan;
            public bool Etkin;
            public bool Metin { get { return Tip == "Edit" || Tip == "Document"; } }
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

        // Otomasyon kimlikleri btnDelete, closeAccount veya send_message olabilir.
        private static string Etiket(string s) {
            return Sade(Regex.Replace(s ?? "", @"(?<=[\p{Ll}\d])(?=\p{Lu})", " ")).Replace('_', ' ').Replace('-', ' ');
        }

        private static readonly Regex EkOnay = new Regex(
            @"\b(?:abone\s*ol\w*|abonelig\w*\s+(?:baslat|iptal)\w*|uyelig\w*\s+(?:baslat|iptal)\w*|uye\s+ol\w*|(?:un)?subscribe\w*|hesa[bp]\w*\s+(?:kapat|sil|degistir|dondur)\w*|(?:close|deactivate|remove)\s+account|siparis\w*\s+(?:ver|tamamla|olustur)\w*|(?:place|complete)\s+(?:your\s+)?order|order\s+now|submit|checkout|remove\w*|purchase\w*|deploy\w*|formatla\w*|yayina\s+al\w*|basvur\w*|kaydol\w*|sign\s*up|install\w*|kabul\s+ediyorum|i\s+agree|agree|rezervasyon\s+yap\w*|book\s+now|git\s+push|harca\w*|yetki\s+(?:ver|kaldir)\w*|izin\s+degistir\w*|dns\s+(?:guncelle|degistir)\w*|butce\w*\s+(?:artir|degistir)\w*|reklam\s+(?:cik|ver|baslat)\w*)\b");

        private static bool TehlikeliMetinMi(string metin) {
            if (string.IsNullOrEmpty(metin)) return false;
            string etiket = Etiket(metin);
            return TehlikeliEylemRe.IsMatch(Sade(metin)) || TehlikeliEylemRe.IsMatch(etiket) || EkOnay.IsMatch(etiket);
        }

        private static bool HassasAlanMi(bool isPassword, string ad, string id, string yardim) {
            if (isPassword) return true;
            string birlesik = Sade((ad ?? "") + " " + (id ?? "") + " " + (yardim ?? ""));
            return HassasAlanRe.IsMatch(birlesik) || HassasAlanRe.IsMatch(Etiket(ad + " " + id + " " + yardim));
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

        // UIA çağrısı kilitlense bile sunucu öldüğünde bu süreç de kapanır.
        public static void SunucuyuIzle(int pid) {
            var sunucu = Process.GetProcessById(pid);
            if (sunucu.StartTime > Process.GetCurrentProcess().StartTime) throw new InvalidOperationException();
            var izle = new Thread(() => {
                sunucu.WaitForExit();
                Environment.Exit(0);
            });
            izle.IsBackground = true;
            izle.Start();
        }

        // Eylem sadece aynı isteğin denetlediği pencereyi kullanır.
        private static PencereBilgi seciliPencere;
        public static string IstenenKimlik;
        private static uint panoNo;
        public static void Temizle() {
            seciliPencere = null;
            panoNo = 0;
            IstenenKimlik = null;
        }
        public static string Karar(string surec, string baslik, string sinif, string eylem) {
            if (SifrePenceresiRe.IsMatch(Sade(baslik)) || SifrePenceresiRe.IsMatch(Sade(surec))) return "parola";
            if (eylem != "yaz" && eylem != "tus") return "serbest";
            if (Regex.IsMatch(Sade(surec), @"^(powershell|pwsh|cmd|windowsterminal|wt|bash|wsl|conhost|openconsole|mintty|putty|wezterm-gui|alacritty|warp)(\.exe)?$")
                || Regex.IsMatch(Sade(baslik).Trim(), "^(run|calistir)$")
                || (Sade(surec) == "explorer" && sinif == "#32770")) return "terminal";
            return "serbest";
        }

        public static Dictionary<string, object> Denetle(string eylem, string ad, string tus, string kimlik, bool onayli) {
            var istenen = IstenenKimlik;
            Temizle();
            IstenenKimlik = istenen;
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

        public static string PencereDogrula(string kimlik, string surec, string baslik) {
            var win = seciliPencere;
            if (win == null) return "pencere_bulunamadi";
            if (!String.IsNullOrEmpty(kimlik) && (kimlik != win.Hwnd + ":" + win.Pid || win.Baslik != baslik))
                return "pencere_degisti";
            if (!String.IsNullOrEmpty(surec)) {
                if (!String.Equals(win.Surec, surec, StringComparison.OrdinalIgnoreCase)) return "pencere_bulunamadi";
                if (win.AyniSurecSayisi != 1) return "secim_gerekli";
                var sinif = new StringBuilder(256);
                GetClassName(win.Hwnd, sinif, sinif.Capacity);
                if (Karar(win.Surec, win.Baslik, sinif.ToString(), "yaz") != "serbest"
                    || Regex.IsMatch(Sade(win.Surec), "^(nova|electron)$") || Regex.IsMatch(Sade(win.Baslik), @"^nova(?: · |$)|\bbank\b")
                    || BankaOdemeRe.IsMatch(Sade(win.Baslik)) || BankaOdemeRe.IsMatch(Sade(win.Surec))) return "yasak_pencere";
            }
            return "";
        }

        private static bool AyniPencere(PencereBilgi win) {
            if (win == null || win.Element.Current.Name != win.Baslik) return false;
            int pid;
            GetWindowThreadProcessId(win.Hwnd, out pid);
            return pid == win.Pid;
        }

        private static PencereBilgi PencereBul(string aranan) {
            if (seciliPencere != null) return seciliPencere;
            // Kimlik biliniyorsa ada bakılmaz: aynı adı taşıyan ikinci pencere hedefin yerine geçemez.
            if (!String.IsNullOrEmpty(IstenenKimlik)) return AcikPencereleriTopla().Find(p => p.Hwnd + ":" + p.Pid == IstenenKimlik);
            if (string.IsNullOrWhiteSpace(aranan)) return AcikPencereleriTopla().Find(p => p.OnPlanda);
            string sadeAranan = Sade(aranan.Trim());
            var pencereler = AcikPencereleriTopla();

            var terimler = new List<string> { sadeAranan };
            string[] ekler;
            if (UygulamaEsAnlam.TryGetValue(sadeAranan, out ekler)) {
                terimler.AddRange(ekler);
            }

            // Uygulama adını taşıyan bir sekme, uygulamanın kendi penceresinin önüne geçmesin.
            foreach (var p in pencereler) {
                if (terimler.Contains(Sade(p.Surec))) {
                    p.AyniSurecSayisi = pencereler.FindAll(w => w.Surec == p.Surec).Count;
                    return p;
                }
            }
            // 1. Tam başlık
            foreach (var p in pencereler) {
                string b = Sade(p.Baslik);
                if (terimler.Contains(b)) return p;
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

        private class Tarama {
            public List<OgeAday> Ogeler = new List<OgeAday>();
            public bool Eksik;
            public int Ziyaret;
        }

        // Tek UIA geçişi. Her özellik için ayrı süreçler arası çağrı yapma.
        private static Tarama Tara(AutomationElement root, Stopwatch saat) {
            var cache = new CacheRequest();
            foreach (var prop in new AutomationProperty[] {
                AutomationElement.NameProperty, AutomationElement.AutomationIdProperty, AutomationElement.HelpTextProperty,
                AutomationElement.IsEnabledProperty, AutomationElement.IsOffscreenProperty, AutomationElement.IsPasswordProperty,
                AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty,
                AutomationElement.IsInvokePatternAvailableProperty, AutomationElement.IsSelectionItemPatternAvailableProperty,
                AutomationElement.IsTogglePatternAvailableProperty, AutomationElement.IsExpandCollapsePatternAvailableProperty
            }) cache.Add(prop);

            var sonuc = new Tarama();
            var walker = TreeWalker.ControlViewWalker;
            var kuyruk = new Queue<OgeAday>();
            kuyruk.Enqueue(new OgeAday { Element = root });
            for (int derinlik = 1; kuyruk.Count > 0; derinlik++) {
                for (int kalan = kuyruk.Count; kalan > 0; kalan--) {
                    var ust = kuyruk.Dequeue();
                    try {
                        var node = walker.GetFirstChild(ust.Element, cache);
                        while (node != null) {
                            if (derinlik > MAX_DEPTH || sonuc.Ziyaret >= MAX_VISITED || saat.ElapsedMilliseconds >= WALK_BUDGET_MS) {
                                sonuc.Eksik = true;
                                return sonuc;
                            }
                            var bilgi = node.Cached;
                            var oge = new OgeAday { Element = node, Ust = ust, Sira = ++sonuc.Ziyaret };
                            kuyruk.Enqueue(oge);
                            if (bilgi.IsEnabled && !bilgi.IsOffscreen) {
                                oge.Tip = KisaTip(bilgi.ControlType);
                                oge.Ad = bilgi.Name ?? "";
                                oge.Id = bilgi.AutomationId ?? "";
                                oge.Yardim = bilgi.HelpText ?? "";
                                oge.Kutu = bilgi.BoundingRectangle;
                                oge.Parola = bilgi.IsPassword;
                                oge.Etkin = (bool)node.GetCachedPropertyValue(AutomationElement.IsInvokePatternAvailableProperty)
                                    || (bool)node.GetCachedPropertyValue(AutomationElement.IsSelectionItemPatternAvailableProperty)
                                    || (bool)node.GetCachedPropertyValue(AutomationElement.IsTogglePatternAvailableProperty)
                                    || (bool)node.GetCachedPropertyValue(AutomationElement.IsExpandCollapsePatternAvailableProperty);
                                if (oge.Ad.Length > 0 || oge.Id.Length > 0 || oge.Metin || oge.Parola) sonuc.Ogeler.Add(oge);
                            }
                            node = walker.GetNextSibling(node, cache);
                        }
                    } catch { sonuc.Eksik = true; }
                }
            }
            return sonuc;
        }

        private static Tarama Tara(AutomationElement root) {
            var saat = Stopwatch.StartNew();
            var ilk = Tara(root, saat);
            // Chromium erişilebilirlik sağlayıcısını ilk okumada uyandırabilir.
            if (!ilk.Eksik && ilk.Ziyaret < 25 && saat.ElapsedMilliseconds < 700) {
                Thread.Sleep(700 - (int)saat.ElapsedMilliseconds);
                return Tara(root, saat);
            }
            return ilk;
        }

        private static readonly Regex Ayir = new Regex(@"[^\p{L}\p{Nd}]+");
        private static readonly Regex Ek = new Regex(@"^(?:lar|ler)?(?:im|um|imiz|umuz|i|u|si|su)?(?:n?[aeiu]|y[aeiu]|n?[dt][ae]n?)?$");
        private static readonly Regex Tur = new Regex(@"^(?:sekme|menu|dugme|buton|liste|sohbet)(?:si|su|sine|sina|sunu|sini|ne|na|me|ma|mi|mu|m|u|i|une|una|ume|uma|ine|ini)?$");
        private static bool SozcukAyni(string a, string b) {
            if (a == b) return true;
            if (a.Length > b.Length) return SozcukAyni(b, a);
            return a.Length >= 4 && b.StartsWith(a, StringComparison.Ordinal) && Ek.IsMatch(b.Substring(a.Length));
        }

        // Adı sırasız karşılaştır. Başka bir eylem ekleyen "Çal X", "X'e ekle" gibi denetimler X değildir.
        private static List<string> ArananSozcukler(string hedef) {
            var aranan = new List<string>(Ayir.Split(hedef));
            aranan.RemoveAll(s => s.Length == 0);
            if (aranan.Count > 1 && Tur.IsMatch(aranan[aranan.Count - 1])) aranan.RemoveAt(aranan.Count - 1);
            return aranan;
        }

        private static int Eslesme(OgeAday oge, string hedef, List<string> aranan) {
            string ad = Sade(oge.Ad).Trim();
            if (ad == hedef || Sade(oge.Id) == hedef) return 4;
            if (aranan.Count == 0) return 0;
            var kalan = new List<string>(Ayir.Split(ad));
            kalan.RemoveAll(s => s.Length == 0);
            foreach (var kelime in aranan) {
                int i = kalan.FindIndex(s => SozcukAyni(kelime, s));
                if (i < 0) return 0;
                kalan.RemoveAt(i);
            }
            if (kalan.Exists(s => Regex.IsMatch(s, @"^(?:cal|calmayi|oynat|baslat|ekle|duraklat|play|add|pause|more|secenekler|fazla|shuffle|karistir)$"))) return 0;
            if (kalan.Count > 0 && aranan.Count == 1 && aranan[0].Length < 3) return 0;
            return kalan.Count == 0 ? 3 : 2;
        }

        private static int Oncelik(OgeAday a) {
            switch (a.Tip) {
                case "MenuItem": case "TabItem": case "TreeItem": case "Edit": case "ComboBox": return 50;
                case "Button": case "Hyperlink": case "CheckBox": case "RadioButton": return 40;
                case "ListItem": case "DataItem": return a.Etkin ? 35 : 15;
                default: return a.Etkin ? 30 : 0;
            }
        }

        private static Dictionary<string, object> OgeBilgisi(OgeAday a, bool oku) {
            var d = new Dictionary<string, object>();
            d["tip"] = a.Tip;
            d["ad"] = Kisalt(a.Ad, MAX_TEXT);
            if (a.Id.Length > 0) d["id"] = Kisalt(a.Id, MAX_TEXT);
            var kutu = KutuSozluk(a.Kutu);
            if (kutu != null) d["kutu"] = kutu;
            if (HassasAlanMi(a.Parola, a.Ad, a.Id, a.Yardim)) d["parola"] = true;
            else if (oku && a.Metin) {
                string val = MetinOkuGuvenli(a.Element, a.Element.Cached.ControlType, a.Parola, a.Ad, a.Id, a.Yardim);
                if (!string.IsNullOrEmpty(val)) d["metin"] = val;
            }
            return d;
        }

        public static Dictionary<string, object> Incele(string pencereAdi) {
            return Incele(pencereAdi, "");
        }

        public static Dictionary<string, object> Incele(string pencereAdi, string hedef) {
            var win = PencereBul(pencereAdi);
            if (win == null) return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
            if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, null, "Tarayıcıda ödeme veya banka sayfası algılandı.");
            }

            var tarama = Tara(win.Element);
            string aranan = Sade(hedef).Trim();
            var adaylar = aranan.Length > 0 ? HedefOgeleriBul(tarama, aranan, false, true) : null;
            var gorulen = new HashSet<string>();
            var alan = win.Element.Current.BoundingRectangle;
            foreach (var a in tarama.Ogeler) {
                a.Puan = a.Puan * 1000 + Oncelik(a);
                if (adaylar != null && adaylar.Contains(a)) a.Puan += 5000;
                if (!gorulen.Add(a.Tip + ":" + a.Ad)) a.Puan -= 60;
                if (a.Etkin && !alan.IsEmpty && !a.Kutu.IsEmpty && a.Kutu.X < alan.X + alan.Width * 0.25) a.Puan += 15;
            }
            tarama.Ogeler.Sort((a,b) => a.Puan != b.Puan ? b.Puan.CompareTo(a.Puan) : a.Sira.CompareTo(b.Sira));
            var ogeler = new List<object>();
            foreach (var a in tarama.Ogeler) {
                if (ogeler.Count == MAX_CONTROLS) break;
                ogeler.Add(OgeBilgisi(a, true));
            }
            if (!AyniPencere(win)) return Hata("odak_alinamadi", "Pencere değişti.");
            var p = new Dictionary<string, object> { {"baslik", win.Baslik}, {"surec", win.Surec}, {"pid", win.Pid} };
            return new Dictionary<string, object> {
                {"ok", true}, {"pencere", p}, {"ogeler", ogeler}, {"toplam", tarama.Ogeler.Count},
                {"ziyaret", tarama.Ziyaret}, {"kesildi", tarama.Eksik || tarama.Ogeler.Count > MAX_CONTROLS}
            };
        }

        /** Başlık çubuğundaki pencere menüsü (Taşı, Kapat) sayfadaki seçenek değildir; Türkçede adı "Sistem"dir. */
        private static bool PencereMenusuMu(OgeAday a) {
            if (a.Tip != "MenuItem" && a.Tip != "MenuBar") return false;
            for (var o = a; o != null; o = o.Ust) {
                if (o.Id == "SystemMenuBar" || o.Tip == "TitleBar") return true;
            }
            return false;
        }

        private static List<OgeAday> HedefOgeleriBul(Tarama tarama, string hedef, bool yaz, bool sadeceGoster = false) {
            string aranan = Sade(hedef).Trim();
            if (tarama.Eksik && !sadeceGoster) return null; // Görülmeyen ikinci bir aday olabilir.
            var sozcukler = ArananSozcukler(aranan);
            var adaylar = new List<OgeAday>();
            int enIyi = 0;
            foreach (var a in tarama.Ogeler) {
                if (yaz && !a.Metin && a.Tip != "ComboBox" && !a.Parola) continue;
                if (yaz && aranan.Length == 0) {
                    if (a.Metin) adaylar.Add(a);
                    continue;
                }
                int puan = Eslesme(a, aranan, sozcukler);
                a.Puan = puan;
                if (puan == 0) continue;
                if (!yaz && a.Etkin) puan += 10;
                if (puan < enIyi) continue;
                if (puan > enIyi) { adaylar.Clear(); enIyi = puan; }
                // Aynı satırın iç içe yinelenen etiketleri tek hedef, komşu satırlar ayrı kalır.
                bool tekrar = false;
                for (var ust = a.Ust; ust != null; ust = ust.Ust) {
                    if (ust.Ad == a.Ad && a.Ad.Length > 0 && adaylar.Contains(ust)
                        && (ust.Tip == "DataItem" || ust.Tip == "ListItem" || !a.Etkin)) { tekrar = true; break; }
                }
                if (!tekrar) adaylar.Add(a);
            }
            if (adaylar.Count > 1) {
                var sayfadakiler = adaylar.FindAll(a => !PencereMenusuMu(a));
                if (sayfadakiler.Count > 0) return sayfadakiler;
            }
            return adaylar;
        }

        private static Dictionary<string, object> TaramaEksik() {
            return Hata("tarama_eksik", "Tüm adayları kontrol edemedim. İşlem yapmadım.");
        }

        /** Windows arkadaki sürecin isteğini sessizce reddeder; boş bir fare olayı hakkı verir. Pencere öne geldi mi bakılır. */
        private static bool PencereyiOneGetir(IntPtr hwnd) {
            if (hwnd == IntPtr.Zero) return false;
            if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            for (int i = 0; i < 6; i++) {
                if (OndeMi(hwnd)) return true;
                var bos = new INPUT[1];
                bos[0].type = INPUT_MOUSE;
                bos[0].u.mi.dwFlags = 0x0001;
                SendInput(1, bos, Marshal.SizeOf(typeof(INPUT)));
                SetForegroundWindow(hwnd);
                Thread.Sleep(60);
            }
            return OndeMi(hwnd);
        }

        private static bool AyniOge(OgeAday a) {
            var bilgi = a.Element.Current;
            return bilgi.IsEnabled && !bilgi.IsOffscreen && bilgi.Name == a.Ad && bilgi.AutomationId == a.Id
                && bilgi.HelpText == a.Yardim && bilgi.IsPassword == a.Parola && KisaTip(bilgi.ControlType) == a.Tip;
        }

        private static string Durum(OgeAday a) {
            var el = a.Element;
            return el.Current.Name + "|" + el.GetCurrentPropertyValue(SelectionItemPattern.IsSelectedProperty, true)
                + "|" + el.GetCurrentPropertyValue(TogglePattern.ToggleStateProperty, true)
                + "|" + el.GetCurrentPropertyValue(ExpandCollapsePattern.ExpandCollapseStateProperty, true);
        }

        private static HashSet<string> Etiketler(Tarama tarama) {
            // Değerleri okumadan, sayaç ve oynatma süresi gibi hareketli sayıları yok sayarak karşılaştır.
            var adlar = new HashSet<string>();
            foreach (var a in tarama.Ogeler) {
                if (a.Ad.Length > 0 && !a.Parola && !a.Metin && (a.Etkin || a.Tip == "Text"))
                    adlar.Add(a.Tip + ":" + Regex.Replace(Kisalt(a.Ad, MAX_TEXT), @"\d+", "#"));
            }
            return adlar;
        }

        // Mağaza uygulaması arkadan basılınca kendini öne atar; operatörün penceresi hemen geri verilir.
        // Basışın açtığı başka bir pencereye (iletişim kutusu, tarayıcı) dokunulmaz.
        private static void OndekiniGeriVer(IntPtr onceki, IntPtr hedef, int sureMs) {
            if (onceki == IntPtr.Zero || onceki == hedef) return;
            var saat = Stopwatch.StartNew();
            do {
                if (GetForegroundWindow() == hedef) { PencereyiOneGetir(onceki); return; }
                Thread.Sleep(10);
            } while (saat.ElapsedMilliseconds < sureMs);
        }

        private static bool Degisti(PencereBilgi win, OgeAday a, string once, Tarama ilk) {
            // Invoke yalnızca isteğin iletildiğini bildirir. Yeni pencereye veya alana giriş gönderilmez.
            for (int i = 0; i < 4; i++) {
                Thread.Sleep(100);
                try {
                    int pid;
                    GetWindowThreadProcessId(win.Hwnd, out pid);
                    if (win.Pid != pid) return false;
                    if (win.Element.Current.Name != win.Baslik || Durum(a) != once) return true;
                } catch (ElementNotAvailableException) { break; }
                catch { return false; }
            }
            // Bazı tek sayfa uygulamalarında düğme ve başlık sabit, sadece içerik değişir.
            try {
                if (!AyniPencere(win)) return false;
                var son = Tara(win.Element, Stopwatch.StartNew());
                return !son.Eksik && AyniPencere(win) && !Etiketler(ilk).SetEquals(Etiketler(son));
            } catch { return false; }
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

            var ilk = Tara(win.Element);
            var adaylar = HedefOgeleriBul(ilk, hedef, false);
            if (adaylar == null) return TaramaEksik();
            if (adaylar.Count == 0) {
                var h = Hata("hedef_bulunamadi", "Hedef öğe bulunamadı.");
                h["pencere"] = win.Baslik;
                return h;
            }
            if (adaylar.Count > 1) {
                var liste = new List<object>();
                int limit = Math.Min(10, adaylar.Count);
                for (int i = 0; i < limit; i++) {
                    liste.Add(OgeBilgisi(adaylar[i], false));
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
            if (HassasAlanMi(secili.Parola, secili.Ad, secili.Id, secili.Yardim))
                return Hata("parola_reddedildi", "Hassas alana tıklanmadı.");
            if (TehlikeliMetinMi(secili.Ad) || TehlikeliMetinMi(secili.Id) || TehlikeliMetinMi(secili.Yardim))
                return OnayGerekli("kritik_oge", win.Baslik, win.Surec, Kisalt(secili.Ad, MAX_TEXT), "Bu öğeye tıklamak onay gerektirir.");

            string yontem = "";
            object pat;
            string once = Durum(secili);
            var ondeki = GetForegroundWindow();
            if (!AyniPencere(win) || !AyniOge(secili)) return Hata("pencere_degisti", "Pencere veya öğe değişti.");
            if (secili.Element.TryGetCurrentPattern(InvokePattern.Pattern, out pat)) {
                ((InvokePattern)pat).Invoke();
                yontem = "invoke";
            } else if (secili.Element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat)) {
                ((SelectionItemPattern)pat).Select();
                yontem = "selection";
            } else if (secili.Element.TryGetCurrentPattern(TogglePattern.Pattern, out pat)) {
                ((TogglePattern)pat).Toggle();
                yontem = "toggle";
            } else if (secili.Element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pat)
                && ((ExpandCollapsePattern)pat).Current.ExpandCollapseState == ExpandCollapseState.Collapsed) {
                ((ExpandCollapsePattern)pat).Expand();
                yontem = "expand";
            } else {
                var h = Hata("tiklanamadi", "Öğe arkadan tıklanamıyor.");
                h["pencere"] = win.Baslik;
                return h;
            }

            OndekiniGeriVer(ondeki, win.Hwnd, 120);
            var ok = new Dictionary<string, object>();
            ok["ok"] = true;
            ok["pencere"] = win.Baslik;
            ok["surec"] = win.Surec;
            ok["hedef"] = Kisalt(string.IsNullOrEmpty(secili.Ad) ? secili.Id : secili.Ad, MAX_TEXT);
            ok["degisti"] = Degisti(win, secili, once, ilk);
            OndekiniGeriVer(ondeki, win.Hwnd, 0);
            ok["yontem"] = yontem;
            return ok;
        }

        public static Dictionary<string, object> Yaz(string pencereAdi, string hedef, string metin) {
            var win = PencereBul(pencereAdi);
            if (win == null) return Hata("pencere_bulunamadi", "Hedef pencere bulunamadı.");
            if (TarayiciOdemeBankaMi(win.Surec, win.Baslik)) {
                return OnayGerekli("tarayici_odeme_banka", win.Baslik, win.Surec, hedef, "Tarayıcıda ödeme veya banka sayfası algılandı; onay kartı gerekli.");
            }
            // Yazılan söz işlem değildir; gönderen adım (Enter, Gönder düğmesi) ayrıca sorulur.
            if (TehlikeliMetinMi(hedef)) {
                return OnayGerekli("kritik_metin", win.Baslik, win.Surec, hedef, "Bu metin veya hedef onay gerektirir.");
            }

            OgeAday secili = null;
            if (!string.IsNullOrWhiteSpace(hedef)) {
                var adaylar = HedefOgeleriBul(Tara(win.Element), hedef, true);
                if (adaylar == null) return TaramaEksik();
                if (adaylar.Count == 0) {
                    var h = Hata("hedef_bulunamadi", "Yazılacak hedef alan bulunamadı.");
                    h["pencere"] = win.Baslik;
                    return h;
                }
                if (adaylar.Count > 1) {
                    var liste = new List<object>();
                    int limit = Math.Min(10, adaylar.Count);
                    for (int i = 0; i < limit; i++) {
                        liste.Add(OgeBilgisi(adaylar[i], false));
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
                    if (focused != null && focused.Current.ProcessId == win.Pid && GetForegroundWindow() == win.Hwnd) {
                        ControlType fct = focused.Current.ControlType;
                        if (fct == ControlType.Edit || fct == ControlType.Document) {
                            secili = new OgeAday {
                                Element = focused,
                                Tip = KisaTip(fct),
                                Ad = focused.Current.Name ?? "",
                                Id = focused.Current.AutomationId ?? "",
                                Kutu = focused.Current.BoundingRectangle,
                                Parola = focused.Current.IsPassword,
                                Yardim = focused.Current.HelpText ?? ""
                            };
                        }
                    }
                } catch { }

                if (secili == null) {
                    var metinAlanlari = HedefOgeleriBul(Tara(win.Element), null, true);
                    if (metinAlanlari == null) return TaramaEksik();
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
            if (TehlikeliMetinMi(secili.Ad) || TehlikeliMetinMi(secili.Id) || TehlikeliMetinMi(secili.Yardim)) {
                return OnayGerekli("kritik_oge", win.Baslik, win.Surec, secili.Ad, "Bu alana yazmak onay gerektirir.");
            }

            string yontem = "";
            object pat;
            bool valueYazildi = false;
            // Belgede SetValue eski yaziyi siler (Not Defteri onceki notu geri acar); belgeye hep sona eklenir.
            bool belge = secili.Tip == KisaTip(ControlType.Document);
            if (!AyniPencere(win) || !AyniOge(secili)) return Hata("pencere_degisti", "Pencere veya öğe değişti.");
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
                if (!PencereyiOneGetir(win.Hwnd)) return Hata("odak_alinamadi", "Pencere öne getirilemedi; yazılmadı.");
                bool odaklandi = false;
                try {
                    secili.Element.SetFocus();
                    odaklandi = true;
                } catch { }
                Thread.Sleep(60);
                if (!odaklandi || GetForegroundWindow() != win.Hwnd || !AyniPencere(win) || !AyniOge(secili)
                    || !Automation.Compare(AutomationElement.FocusedElement, secili.Element)) {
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
            ok["hedef"] = Kisalt(string.IsNullOrEmpty(secili.Ad) ? secili.Tip : secili.Ad, MAX_TEXT);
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

function Invoke-Ui($req) {
    $eylem = [string]$req.eylem
    if ($eylem -in @('incele', 'tikla', 'yaz', 'tus')) {
        $kimlik = if ($req.denetle) { '' } else { [string]$req.kimlik }
        [Orkestra.UiOtomasyon]::IstenenKimlik = [string]$req.pencereKimligi
        $kontrol = [Orkestra.UiOtomasyon]::Denetle($eylem, [string]$req.pencere, [string]$req.kisayol, $kimlik, ($req.onayli -eq $true))
        if ($null -ne $kontrol) {
            if ($kontrol.terminal -and $req.kisayol -eq 'ctrl+v') {
                $kontrol['pano'] = Get-Clipboard -Raw -Format Text
            }
            return $kontrol
        }
        $kod = [Orkestra.UiOtomasyon]::PencereDogrula([string]$req.pencereKimligi, [string]$req.beklenenSurec, [string]$req.pencere)
        if ($kod) {
            return @{ ok = $false; kod = $kod; hata = 'Hedef pencere tekil veya güvenli değil. Pencereyi seç.' }
        }
    }
    switch ($eylem) {
        'pencereler' {
            $sonuc = [Orkestra.UiOtomasyon]::Pencereler()
        }
        'incele' {
            $sonuc = [Orkestra.UiOtomasyon]::Incele([string]$req.pencere, [string]$req.hedef)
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
    return $sonuc
}

function Invoke-Istek([string]$veri, [string]$id) {
    try {
        $raw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($veri))
        $req = ConvertFrom-Json -InputObject $raw
    } catch {
        return @{ ok = $false; kod = 'gecersiz_istek'; hata = 'JSON girdi cozulmedi.' }
    }
    try {
        $sonuc = Invoke-Ui $req
    } catch {
        $sonuc = @{ ok = $false; kod = 'uia_hatasi'; hata = $_.Exception.Message }
    } finally {
        [Orkestra.UiOtomasyon]::Temizle()
    }
    if ($id) { return @{ id = $id; eylem = $req.eylem; sonuc = $sonuc } }
    return $sonuc
}

if (-not ('Orkestra.UiOtomasyon' -as [type])) {
    Add-Type -TypeDefinition $csCode -ReferencedAssemblies @('UIAutomationClient', 'UIAutomationTypes', 'WindowsBase')
}
$utf8 = New-Object Text.UTF8Encoding($false)
if ($PSCmdlet.ParameterSetName -eq 'Isci') {
    [Orkestra.UiOtomasyon]::SunucuyuIzle($SunucuPid)
    $okur = [IO.StreamReader]::new([Console]::OpenStandardInput(), $utf8)
    $yazar = [IO.StreamWriter]::new([Console]::OpenStandardOutput(), $utf8)
    $yazar.AutoFlush = $true
    while ($null -ne ($satir = $okur.ReadLine())) {
        if ($satir -notmatch '^([0-9a-f-]{36}) (.+)$') { exit 1 }
        $yazar.WriteLine((ConvertTo-Json -InputObject (Invoke-Istek $Matches[2] $Matches[1]) -Depth 9 -Compress))
    }
} else {
    $json = ConvertTo-Json -InputObject (Invoke-Istek $PayloadBase64 '') -Depth 8 -Compress
    if (-not [string]::IsNullOrWhiteSpace($OutFile)) {
        [IO.File]::WriteAllText($OutFile, $json, $utf8)
    } else {
        [Console]::OutputEncoding = $utf8
        [Console]::Out.Write($json)
    }
}
