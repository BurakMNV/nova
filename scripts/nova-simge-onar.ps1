param(
    [ValidatePattern('^[a-f0-9]{32}$')][string]$GeriAl,
    [switch]$Deneme
)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'orchestra-kur.ps1') @PSBoundParameters
