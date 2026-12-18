$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$icon = Join-Path $root 'assets\orkestra.ico'
$launcher = Join-Path $PSScriptRoot 'orkestra.vbs'
$serverLauncher = Join-Path $PSScriptRoot 'orkestra-sunucu.vbs'
$windowLauncher = Join-Path $PSScriptRoot 'orkestra-pencere.ps1'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$taskName = 'Orkestra-Sunucu'

foreach ($path in @($icon, $launcher, $serverLauncher, $windowLauncher, $wscript)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Dosya bulunamadi: $path" }
}

$locations = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
foreach ($folder in $locations) {
    if (-not $folder -or -not (Test-Path -LiteralPath $folder -PathType Container)) {
        throw "Kisayol klasoru bulunamadi: $folder"
    }
}

$canSetAppId = $true
try {
    if (-not ('Orkestra.WindowsShell' -as [type])) {
        Add-Type -Path (Join-Path $PSScriptRoot 'windows-kabuk.cs')
    }
} catch {
    $canSetAppId = $false
    Write-Warning "AppUserModelID kullanilamadi: $($_.Exception.Message)"
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $wscript -Argument ('//B //NoLogo "{0}"' -f $serverLauncher) -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
# Bekci: sunucu herhangi bir sebeple kapanirsa en gec 1 dakikada geri gelir.
# baslat.ps1 sunucu ayaktaysa hemen cikar, yani maliyeti yok.
$bekci = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(1)) -RepetitionInterval (New-TimeSpan -Minutes 1)
$trigger = @($trigger, $bekci)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
Register-ScheduledTask -TaskName $taskName -TaskPath '\' -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings -Description 'Orkestra sunucusunu oturum acilisinda baslatir.' -Force | Out-Null

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in $locations) {
    $path = Join-Path $folder 'Orkestra.lnk'
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $wscript
    $link.Arguments = '"{0}"' -f $launcher
    $link.IconLocation = '{0},0' -f $icon
    $link.WorkingDirectory = $root
    $link.Description = 'Orkestra paneli'
    $link.WindowStyle = 1
    $link.Save()
    if ($canSetAppId) {
        try { [Orkestra.WindowsShell]::SetShortcutId($path) }
        catch { Write-Warning "AppUserModelID yazilamadi ($path): $($_.Exception.Message)" }
    }
    Write-Output $path
}
Write-Output "Gorev: $taskName ($user)"
