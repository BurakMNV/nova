param([string]$Ayar, [switch]$YalnizAyar)

$secilen = 4545
try {
    $port = (Get-Content -LiteralPath $Ayar -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop).port
    if (($port -is [int] -or $port -is [long] -or $port -is [double]) -and
        $port -ge 1024 -and $port -le 65535 -and $port -eq [int]$port) { $secilen = [int]$port }
} catch { }
if ($YalnizAyar) { return $secilen }

$data = Join-Path (Split-Path -Parent $Ayar) 'data'
try {
    $kayit = Get-Content -LiteralPath (Join-Path $data 'sunucu-surum.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    $eski = [int]$kayit.port
    if ($eski -ne $secilen -and $eski -ge 1024 -and $eski -le 65535) {
        $surec = [int](Get-Content -LiteralPath (Join-Path $data 'server.pid') -Raw -ErrorAction Stop)
        if ($surec -gt 0 -and $surec -eq $kayit.pid) {
            $dinleyen = Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort $eski -ErrorAction Stop
            if ($dinleyen.OwningProcess -eq $surec) {
                $komut = (Get-CimInstance Win32_Process -Filter "ProcessId=$surec" -ErrorAction Stop).CommandLine
                if ($komut -match 'src[\\/]server[\\/]index\.ts') { return $eski }
            }
        }
    }
} catch { }
return $secilen
