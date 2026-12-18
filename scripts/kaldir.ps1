$ErrorActionPreference = 'Stop'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$launcher = Join-Path $PSScriptRoot 'orkestra.vbs'
$serverLauncher = Join-Path $PSScriptRoot 'orkestra-sunucu.vbs'

$task = Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -EQ 'Orkestra-Sunucu'
if ($task -and $task.Actions.Execute -eq $wscript -and $task.Actions.Arguments -eq ('//B //NoLogo "{0}"' -f $serverLauncher)) {
    Unregister-ScheduledTask -InputObject $task -Confirm:$false
}

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))) {
    if (-not $folder) { continue }
    $path = Join-Path $folder 'Orkestra.lnk'
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        $link = $shell.CreateShortcut($path)
        if ($link.TargetPath -eq $wscript -and $link.Arguments -eq ('"{0}"' -f $launcher)) {
            Remove-Item -LiteralPath $path
        }
    }
}
Write-Output 'Orkestra kaldirma tamamlandi.'
