// Anında yerel komutlar: saat, ses, medya, parlaklık, kilit ve izinli uygulamalar.
// Modele sorulmaz; Windows'ta PowerShell ile, yalnız sabit ve doğrulanmış argümanlarla çalışır.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
// @ts-expect-error Aynı ayrıştırıcı tarayıcıda uyandırma sözünden hemen sonra da kullanılır.
import { VARSAYILAN_UYGULAMALAR, yerelKomutAdi, yerelKomutCoz } from '../../public/yerel-komut.js';

export type YerelKomut =
  | { tur: 'saat' }
  | { tur: 'tarih' }
  | { tur: 'ses'; yon: 'yukari' | 'asagi'; adim: number }
  | { tur: 'sessiz'; ac?: true }
  | { tur: 'medya'; eylem: 'oynat' | 'git' | 'duraklat' | 'sonraki' | 'onceki'; uygulama?: string; sorgu?: string }
  | { tur: 'parlaklik'; deger?: number; fark?: number }
  | { tur: 'kilit' }
  | { tur: 'uygulama'; ad: string }
  | { tur: 'pencere'; eylem: 'masaustu' | 'tam_ekran' | 'yeni_sekme' | 'kucult' | 'odakla'; hedef?: string };

export class YerelKomutHatasi extends Error {
  constructor(readonly durumKodu: number, mesaj: string) {
    super(mesaj);
    this.name = 'YerelKomutHatasi';
  }
}

export type KomutCalistir = (dosya: string, argumanlar: readonly string[]) => Promise<void>;

export interface YerelKomutSecenek {
  platform?: NodeJS.Platform;
  calistir?: KomutCalistir;
  /** sesli asistan dosyası: { "figma": "C:\\...\\Figma.exe" } */
  uygulamaDosyasi?: string;
  simdi?: () => Date;
}

const HEDEF_DESEN = /^(?:[A-Za-z]:\\[^"'`$;&|<>\r\n]+|[\w.-]+\.exe|[\w-]+:[\w/.?=&-]*|[\w.-]+)$/u;
const SANAL_TUS = { yukari: 175, asagi: 174, sonraki: 176, onceki: 177 } as const;

const varsayilanCalistir: KomutCalistir = (dosya, argumanlar) => new Promise((coz, red) => {
  execFile(dosya, [...argumanlar], { windowsHide: true, timeout: 10_000 }, (hata) => (hata ? red(hata) : coz()));
});

function psTirnak(metin: string): string {
  return "'" + metin.replaceAll("'", "''") + "'";
}

export function yerelKomutMetniCoz(metin: string, uygulamalar: Record<string, string>): YerelKomut | undefined {
  return yerelKomutCoz(metin, uygulamalar) as YerelKomut | undefined;
}

export class YerelKomutlar {
  private readonly platform: NodeJS.Platform;
  private readonly calistir: KomutCalistir;
  private readonly simdi: () => Date;

  constructor(private readonly secenek: YerelKomutSecenek = {}) {
    this.platform = secenek.platform ?? process.platform;
    this.calistir = secenek.calistir ?? varsayilanCalistir;
    this.simdi = secenek.simdi ?? (() => new Date());
  }

  /** Varsayılan liste + operatörün dosyası. Geçersiz hedefler atlanır. */
  uygulamalar(): Record<string, string> {
    const liste: Record<string, string> = { ...VARSAYILAN_UYGULAMALAR };
    if (this.secenek.uygulamaDosyasi) {
      try {
        const ek = JSON.parse(readFileSync(this.secenek.uygulamaDosyasi, 'utf8')) as Record<string, unknown>;
        for (const [ad, hedef] of Object.entries(ek)) {
          if (typeof hedef === 'string' && ad.trim() && ad.length <= 40 && HEDEF_DESEN.test(hedef.trim())) {
            liste[ad.trim().toLocaleLowerCase('tr-TR')] = hedef.trim();
          }
        }
      } catch {
        /* dosya yoksa ya da bozuksa varsayılan liste */
      }
    }
    return liste;
  }

  coz(metin: string): YerelKomut | undefined {
    return yerelKomutMetniCoz(metin, this.uygulamalar());
  }

  adi(komut: YerelKomut): string {
    return yerelKomutAdi(komut) as string;
  }

  async yap(komut: YerelKomut): Promise<{ mesaj: string }> {
    const an = this.simdi();
    if (komut.tur === 'saat') {
      return { mesaj: 'Saat ' + an.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) + '.' };
    }
    if (komut.tur === 'tarih') {
      return { mesaj: 'Bugün ' + an.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.' };
    }
    if (this.platform !== 'win32') throw new YerelKomutHatasi(501, 'Bu yerel komut şimdilik yalnız Windows\'ta çalışır.');
    const ps = (betik: string) => this.calistir('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', betik]);
    const tus = (kod: number, adet = 1) =>
      ps(`$w = New-Object -ComObject WScript.Shell; 1..${Math.max(1, Math.min(25, Math.trunc(adet)))} | ForEach-Object { $w.SendKeys([char]${kod}) }`);
    // Win32 keybd_event: Chrome, Netflix, YouTube ve Spotify arka plandayken bile gerçek donanım medya tuşu üretir.
    const medyaTusu = (vk: number) =>
      ps(`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class AliceTus { [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo); }'; [AliceTus]::keybd_event(${vk}, 0, 1, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [AliceTus]::keybd_event(${vk}, 0, 3, [UIntPtr]::Zero)`);
    try {
      switch (komut.tur) {
        case 'ses':
          await tus(SANAL_TUS[komut.yon], komut.adim);
          return { mesaj: komut.yon === 'yukari' ? 'Sesi açtım.' : 'Sesi kıstım.' };
        case 'sessiz':
          // Sessiz tuşu aç/kapa çalışır; kesin durumu bilgisayar kataloğu uygular (api.ts).
          throw new YerelKomutHatasi(501, 'Sessiz durumu buradan ayarlanamaz.');
        case 'medya':
          // Oynat/duraklat tuşu aç/kapa çalışır; kesin durumu ve Spotify gezinmesini bilgisayar kataloğu uygular (api.ts).
          if (komut.eylem === 'oynat' || komut.eylem === 'duraklat' || komut.eylem === 'git') throw new YerelKomutHatasi(501, 'Oynatma buradan değiştirilemez.');
          await medyaTusu(SANAL_TUS[komut.eylem]);
          return { mesaj: komut.eylem === 'sonraki' ? 'Sonraki parçaya geçtim.' : 'Önceki parçaya döndüm.' };
        case 'pencere': {
          if (komut.eylem === 'masaustu') {
            await ps('(New-Object -ComObject Shell.Application).ToggleDesktop()');
            return { mesaj: 'Masaüstünü gösterdim.' };
          }
          if (komut.eylem === 'tam_ekran') {
            await ps('$w = New-Object -ComObject WScript.Shell; $w.SendKeys("{F11}")');
            return { mesaj: 'Tam ekranı değiştirdim.' };
          }
          if (komut.eylem === 'yeni_sekme') {
            await ps('$w = New-Object -ComObject WScript.Shell; $w.SendKeys("^t")');
            return { mesaj: 'Yeni sekme açtım.' };
          }
          if (komut.eylem === 'kucult') {
            await ps('$w = New-Object -ComObject WScript.Shell; $w.SendKeys("% "); Start-Sleep -Milliseconds 60; $w.SendKeys("n")');
            return { mesaj: 'Pencereyi küçülttüm.' };
          }
          if (komut.eylem === 'odakla' && komut.hedef && /^[A-Za-z0-9_.-]{1,32}$/.test(komut.hedef)) {
            await ps(`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class AliceWin { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e); }'; $p = Get-Process -Name ${psTirnak(komut.hedef)} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if (-not $p) { exit 4 }; $h = $p.MainWindowHandle; if ([AliceWin]::IsIconic($h)) { [AliceWin]::ShowWindow($h, 9) | Out-Null }; foreach ($i in 1..6) { if ([AliceWin]::GetForegroundWindow() -eq $h) { exit 0 }; [AliceWin]::mouse_event(1, 0, 0, 0, [UIntPtr]::Zero); [AliceWin]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 60 }; if ([AliceWin]::GetForegroundWindow() -ne $h) { exit 3 }`).catch(() => {
              throw new YerelKomutHatasi(409, `${komut.hedef} penceresini öne getiremedim; açık değil ya da Windows izin vermedi.`);
            });
            return { mesaj: `${komut.hedef} penceresini öne getirdim.` };
          }
          throw new YerelKomutHatasi(400, 'Pencere hedefi tanınmadı.');
        }
        case 'parlaklik': {
          const ata = (ifade: string) =>
            `$y = ${ifade}; $y = [Math]::Max(0, [Math]::Min(100, [int]$y)); ` +
            'Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | ' +
            'Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$y } | Out-Null';
          if (komut.deger !== undefined) {
            await ps(ata(String(Math.trunc(komut.deger))));
            return { mesaj: `Parlaklık yüzde ${Math.trunc(komut.deger)}.` };
          }
          const fark = Math.trunc(komut.fark ?? 0);
          await ps(ata(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness + (${fark})`));
          return { mesaj: fark > 0 ? 'Parlaklığı artırdım.' : 'Parlaklığı azalttım.' };
        }
        case 'kilit':
          await this.calistir('rundll32.exe', ['user32.dll,LockWorkStation']);
          return { mesaj: 'Bilgisayarı kilitledim.' };
        case 'uygulama': {
          const hedef = this.uygulamalar()[komut.ad];
          if (!hedef || !HEDEF_DESEN.test(hedef)) throw new YerelKomutHatasi(404, 'Bu uygulama listede yok.');
          await ps(`Start-Process -FilePath ${psTirnak(hedef)}`);
          return { mesaj: komut.ad + ' açıldı.' };
        }
      }
    } catch (hata) {
      if (hata instanceof YerelKomutHatasi) throw hata;
      throw new YerelKomutHatasi(500, komut.tur === 'parlaklik'
        ? 'Parlaklık ayarlanamadı; harici monitörde Windows izin vermeyebilir.'
        : 'Yerel komut çalıştırılamadı.');
    }
    throw new YerelKomutHatasi(400, 'Bilinmeyen yerel komut.');
  }
}
