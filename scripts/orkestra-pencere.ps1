param([Parameter(Mandatory = $true)][string]$Chrome)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$port = & (Join-Path $PSScriptRoot 'panel-port.ps1') (Join-Path $root 'config.json')
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$launcher = Join-Path $PSScriptRoot 'orkestra.vbs'
$relaunch = '"{0}" "{1}"' -f $wscript, $launcher
$icon = Join-Path $root 'assets\orkestra.ico'

$shellReady = $false
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'windows-kabuk.cs')
    $existing = [Orkestra.WindowsShell]::FindPanelWindows()
    $shellReady = $true
} catch { Write-Warning $_.Exception.Message }

try {
    $profil = Join-Path $env:LOCALAPPDATA 'Orkestra\chrome-profil'
    New-Item -ItemType Directory -Force -Path $profil | Out-Null
    $bayrak = "--app=http://127.0.0.1:$port/ --window-size=1440,900 --user-data-dir=`"$profil`" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"
    Start-Process -FilePath $Chrome -ArgumentList $bayrak `
        -WorkingDirectory $root -WindowStyle Normal
} catch { exit 1 }

if ($shellReady) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    do {
        $opened = @([Orkestra.WindowsShell]::FindPanelWindows() | Where-Object { $existing -notcontains $_ })
        foreach ($window in $opened) {
            try { [Orkestra.WindowsShell]::SetWindowDetails($window, $relaunch, $icon) }
            catch { Write-Warning $_.Exception.Message }
        }
        if ($opened.Count) { break }
        Start-Sleep -Milliseconds 100
    } while ($clock.ElapsedMilliseconds -lt 8000)
}
exit 0
