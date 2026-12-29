# Installs Nova-Setup.exe silently, opens the app, waits for its server, then uninstalls while it is running.
# Usage: powershell -File scripts\kurulum-dene.ps1 -Setup dist\kurulum\Nova-Setup-1.0.0.exe [-Folder D:\test\Nova]
# Uses a throwaway profile (NOVA_APPDATA). Port 4545 must be free.
param([Parameter(Mandatory)][string]$Setup, [string]$Folder = "$env:LOCALAPPDATA\Programs\nova-app", [switch]$CheckShortcuts)
$ErrorActionPreference = 'Stop'
function Assert($ok, $text) { if (-not $ok) { throw "FAILED: $text" }; Write-Host "ok  $text" }
function Wait-Until($seconds, $test) { $end = (Get-Date).AddSeconds($seconds); do { if (& $test) { return $true }; Start-Sleep -Milliseconds 500 } while ((Get-Date) -lt $end); return $false }
function Test-Panel { try { (Invoke-RestMethod 'http://127.0.0.1:4545/api/durum' -TimeoutSec 2).hazir -eq $true } catch { $false } }

$links = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs')) | ForEach-Object { Join-Path $_ 'Nova.lnk' }
Assert (-not (Test-Panel)) 'port 4545 is free'
$profileDir = Join-Path ([IO.Path]::GetTempPath()) "nova-test-$PID"
$env:NOVA_APPDATA = $profileDir

function Find-UninstallKey($targetFolder) {
    $norm = $targetFolder.TrimEnd('\')
    Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
        ForEach-Object { Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue } |
        Where-Object {
            ($_.InstallLocation -and $_.InstallLocation.TrimEnd('\') -ieq $norm) -or
            ($_.DisplayName -like 'Nova*')
        } |
        Select-Object -First 1
}

$setupPath = (Resolve-Path $Setup).Path

# A folder with someone's files must never become the program folder: the uninstaller deletes that folder.
$busy = Join-Path ([IO.Path]::GetTempPath()) "nova-busy-$PID"
New-Item -ItemType Directory $busy | Out-Null
Set-Content (Join-Path $busy 'mine.txt') 'keep'
$busyProc = Start-Process $setupPath -ArgumentList '/S', "/D=$busy" -Wait -PassThru
Assert ($busyProc.ExitCode -eq 3) 'silent install into a folder with other files is refused'
Assert (((Get-ChildItem $busy).Name -join ',') -eq 'mine.txt') 'refused folder is untouched'
Remove-Item $busy -Recurse

$installProc = Start-Process $setupPath -ArgumentList '/S', "/D=$Folder" -Wait -PassThru
Assert ($installProc.ExitCode -eq 0) 'silent fresh install exits 0'
$exe = Join-Path $Folder 'Nova.exe'
Assert (Test-Path $exe) 'installed'
if ($CheckShortcuts) {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($link in $links) { Assert ((Test-Path $link) -and $shell.CreateShortcut($link).TargetPath -eq $exe) "shortcut $link" }
}

# Silent downgrade protection: pretend 99.0.0 is installed; older setup must refuse without touching anything.
$uninstKey = Find-UninstallKey $Folder
Assert ($null -ne $uninstKey) 'uninstall registry entry exists'
$origVersion = $uninstKey.DisplayVersion
Assert (-not [string]::IsNullOrWhiteSpace($origVersion)) "uninstall DisplayVersion recorded ($origVersion)"
Set-ItemProperty -Path $uninstKey.PSPath -Name 'DisplayVersion' -Value '99.0.0'
$rejectProc = Start-Process $setupPath -ArgumentList '/S', "/D=$Folder" -Wait -PassThru
Assert ($rejectProc.ExitCode -ne 0) "silent downgrade rejected with non-zero exit ($($rejectProc.ExitCode))"
Assert ((Get-ItemProperty -Path $uninstKey.PSPath).DisplayVersion -eq '99.0.0') 'rejected downgrade left registry untouched'
Assert (Test-Path $exe) 'rejected downgrade left installed app untouched'

# Explicit --allow-downgrade must succeed and restore the installer version.
$allowProc = Start-Process $setupPath -ArgumentList '/S', '--allow-downgrade', "/D=$Folder" -Wait -PassThru
Assert ($allowProc.ExitCode -eq 0) 'silent downgrade succeeds with --allow-downgrade'
$uninstKeyAfter = Find-UninstallKey $Folder
Assert ($null -ne $uninstKeyAfter -and $uninstKeyAfter.DisplayVersion -eq $origVersion) "downgrade restored DisplayVersion ($origVersion)"
if ($CheckShortcuts) {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($link in $links) { Assert ((Test-Path $link) -and $shell.CreateShortcut($link).TargetPath -eq $exe) "shortcut intact after downgrade $link" }
}

# PATH without Node.js: the app must bring its own.
$path = $env:PATH
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot;$env:SystemRoot\System32\WindowsPowerShell\v1.0"
$app = Start-Process $exe -PassThru
$env:PATH = $path
Assert (Wait-Until 240 { Test-Panel }) 'app opened and its server answers'
Assert (Test-Path (Join-Path $Folder 'resources\node_modules\@anthropic-ai\claude-agent-sdk\package.json')) 'Claude SDK downloaded'
$data = Join-Path $profileDir 'Nova\veri\data\token'
Assert (Test-Path $data) 'user data is in the profile folder'
Assert (-not (Test-Path (Join-Path $Folder 'resources\data'))) 'no user data in the program folder'

# Update: run the installer again while Nova is open.
$token = Get-Content $data -Raw
Start-Process $setupPath -ArgumentList '/S', "/D=$Folder" -Wait
Assert ((Test-Path $exe) -and (Wait-Until 30 { -not (Test-Panel) })) 'updated while running'
Assert ((Get-Content $data -Raw) -eq $token) 'user data survives the update'
if ($CheckShortcuts) { foreach ($link in $links) { Assert (Test-Path $link) "shortcut survives the update $link" } }
Start-Process $exe
Assert (Wait-Until 240 { Test-Panel }) 'updated app opens'
if ($CheckShortcuts) {
    # The in-app update runs the installer like this; Nova must come back by itself (with the real profile, so CI only).
    Start-Process $setupPath -ArgumentList '--updated', '/S', '--force-run', "/D=$Folder" -Wait
    Assert (Wait-Until 240 { Test-Panel }) 'in-app update reopens the app'
}

Start-Process (Join-Path $Folder 'Uninstall Nova.exe') -ArgumentList '/S' -Wait
Assert (Wait-Until 60 { -not (Test-Path $exe) }) 'uninstalled while running'
Assert (Wait-Until 30 { -not (Test-Panel) }) 'server stopped'
Assert (Wait-Until 30 { -not (Test-Path (Join-Path $Folder 'resources')) }) 'program folder is gone'
Assert (Test-Path $data) 'user data is kept'
if ($CheckShortcuts) { foreach ($link in $links) { Assert (-not (Test-Path $link)) "shortcut removed $link" } }
Remove-Item $profileDir -Recurse -Force
Write-Host 'Nova installer works.'
