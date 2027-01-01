param([switch]$SadeceSunucu)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$port = & (Join-Path $PSScriptRoot 'panel-port.ps1') (Join-Path $root 'config.json')
$url = "http://127.0.0.1:$port/api/durum"

if (-not $SadeceSunucu) {
    $shell = New-Object -ComObject WScript.Shell
    $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $launcher = Join-Path $PSScriptRoot 'orkestra.vbs'
    exit $shell.Run(('"{0}" //NoLogo "{1}"' -f $wscript, $launcher), 1, $true)
}

function Test-Server {
    try {
        $request = [Net.HttpWebRequest][Net.WebRequest]::Create($url)
        $request.Proxy = $null
        $request.AllowAutoRedirect = $false
        $request.Timeout = 2000
        $response = $request.GetResponse()
        try { return [int]$response.StatusCode -eq 200 }
        finally { $response.Dispose() }
    } catch [Net.WebException] {
        if ($_.Exception.Response) { $_.Exception.Response.Dispose() }
        return $false
    }
}

$clock = [Diagnostics.Stopwatch]::StartNew()
$data = Join-Path $root 'data'
$errorLog = Join-Path $data 'sunucu.err.log'
$mutex = New-Object Threading.Mutex($false, "Local\Nova.Panel.$port")
$locked = $false
try {
    if (Test-Server) { exit 0 }
    if ($port -ne (& (Join-Path $PSScriptRoot 'panel-port.ps1') (Join-Path $root 'config.json') -YalnizAyar)) {
        throw 'Onceki sunucu yanit vermiyor. Isleri korumak icin ikinci sunucu acilmadi.'
    }
    try { $locked = $mutex.WaitOne(19000) }
    catch [Threading.AbandonedMutexException] { $locked = $true }

    if (Test-Server) { exit 0 }
    if (-not $locked -or $clock.ElapsedMilliseconds -ge 19500) {
        throw 'Sunucu icin bekleme suresi doldu.'
    }

    [void][IO.Directory]::CreateDirectory($data)
    $node = (Get-Command node.exe -CommandType Application).Source
    # Yeni konsol açma: Windows Terminal varsayılanken gizli pencere isteği yok sayılır ve açılışta CMD yanıp söner.
    # Node, açıcının görünmez (conhost --headless) konsolunu kullanır.
    $server = Start-Process -FilePath $node -ArgumentList 'node_modules\tsx\dist\cli.mjs src/server/index.ts' `
        -WorkingDirectory $root -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $data 'sunucu.log') -RedirectStandardError $errorLog

    while ($clock.ElapsedMilliseconds -lt 19500) {
        if (Test-Server) { exit 0 }
        if ($server.HasExited) { throw ('Sunucu kapandi (kod {0}).' -f $server.ExitCode) }
        Start-Sleep -Milliseconds 150
    }
    throw 'Sunucu icin bekleme suresi doldu.'
} catch {
    $message = $_.Exception.Message
    try {
        [void][IO.Directory]::CreateDirectory($data)
        [IO.File]::AppendAllText($errorLog, ('{0:o} {1}' -f [DateTime]::Now, $message) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    } catch { }
    [Console]::Error.WriteLine($message)
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
