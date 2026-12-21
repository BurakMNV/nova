# Installs Nova as a Windows desktop app: dependencies, Start menu and desktop shortcuts, then opens it.
# Usage (inside the cloned nova folder): powershell -ExecutionPolicy Bypass -File scripts\install.ps1
param([switch]$DependenciesOnly)  # CI: install without shortcuts or opening the app
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$app = Join-Path $repo 'uygulama'

foreach ($tool in 'node', 'npm', 'git') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool is not installed. Install Node.js 24+ (https://nodejs.org) and Git (https://git-scm.com), then run this again."
    }
}
$major = [int]((node --version).TrimStart('v').Split('.')[0])
if ($major -lt 24) { throw "Node.js 24 or newer is required (found $(node --version))." }

Write-Host 'Installing Nova...'
Push-Location $repo
try { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm ci failed in the nova folder.' } } finally { Pop-Location }
Push-Location $app
try {
    npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm ci failed in the uygulama folder.' }
    # npm ci no longer downloads the Electron program itself.
    node node_modules\electron\install.js; if ($LASTEXITCODE) { throw 'Electron download failed. Check the internet connection and run this again.' }
} finally { Pop-Location }

if (-not (Test-Path (Join-Path $app 'node_modules\electron\dist\electron.exe'))) { throw 'Electron is missing after the install.' }
if ($DependenciesOnly) { return }

Write-Host 'Creating the Nova shortcuts (desktop and Start menu)...'
& (Join-Path $app 'kisayol-olustur.ps1')

Write-Host 'Starting Nova. Next time, open it from the Nova shortcut.'
Start-Process -FilePath (Join-Path $app 'node_modules\electron\dist\electron.exe') -ArgumentList "`"$app`"" -WorkingDirectory $app
