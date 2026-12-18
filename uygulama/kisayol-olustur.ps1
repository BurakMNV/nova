
$ErrorActionPreference = 'Stop'

$uygulamaDir = $PSScriptRoot
$repoDir = Split-Path -Parent $uygulamaDir
$hedef = Join-Path $uygulamaDir 'node_modules\electron\dist\electron.exe'
$ikon = Join-Path $repoDir 'assets\nova.ico'
foreach ($yol in @($hedef, $ikon)) {
    if (-not (Test-Path -LiteralPath $yol -PathType Leaf)) {
        throw "Dosya bulunamadı: $yol"
    }
}

$konumlar = @(
    [Environment]::GetFolderPath('DesktopDirectory'),
    [Environment]::GetFolderPath('Programs')
)
$kabuk = New-Object -ComObject WScript.Shell

# O isimde farklı bir program varsa üzerine yazma.
function Assert-NovaShortcut([string]$Yol) {
    if (Test-Path -LiteralPath $Yol) {
        if (-not (Test-Path -LiteralPath $Yol -PathType Leaf)) {
            throw "Kısayol yolu dolu: $Yol"
        }
        $varOlan = $kabuk.CreateShortcut($Yol)
        if ($varOlan.TargetPath -ine $hedef -or $varOlan.Arguments.Trim().Trim('"') -ine $uygulamaDir) {
            throw "Başka bir uygulamanın kısayoluna dokunulmadı: $Yol"
        }
    }
}
foreach ($klasor in $konumlar) {
    if (-not $klasor -or -not (Test-Path -LiteralPath $klasor -PathType Container)) {
        throw "Kısayol klasörü bulunamadı: $klasor"
    }
    Assert-NovaShortcut (Join-Path $klasor 'Nova.lnk')
}

foreach ($klasor in $konumlar) {
    $yeni = Join-Path $klasor 'Nova.lnk'
    $kisayol = $kabuk.CreateShortcut($yeni)
    $kisayol.TargetPath = $hedef
    $kisayol.Arguments = '"{0}"' -f $uygulamaDir
    $kisayol.WorkingDirectory = $uygulamaDir
    $kisayol.IconLocation = '{0},0' -f $ikon
    $kisayol.Description = 'Nova · Personal AI Assistant'
    $kisayol.WindowStyle = 1
    $kisayol.Save()
    Assert-NovaShortcut $yeni
    $dogrulanan = $kabuk.CreateShortcut($yeni)
    if ($dogrulanan.IconLocation -ine ("{0},0" -f $ikon)) { throw "Simge yolu doğrulanamadı: $yeni" }
    Write-Output "$yeni -> $($dogrulanan.IconLocation)"
}
