# Optional speaker model. The only voice feature that needs Python.
$ErrorActionPreference = 'Stop'
$root = if ($env:NOVA_VERI) { $env:NOVA_VERI } else { Split-Path -Parent $PSScriptRoot }
$python = if ($env:ORKESTRA_PYTHON) { $env:ORKESTRA_PYTHON } else { 'python' }
& $python -m pip install --disable-pip-version-check sherpa-onnx==2.0.4 sounddevice==0.5.6 numpy
if ($LASTEXITCODE -ne 0) { throw 'Speaker runtime installation failed.' }
$dir = Join-Path $root 'data/wake-speaker'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$model = Join-Path $dir 'wespeaker_en_voxceleb_resnet34_LM.onnx'
$tmp = "$model.download"
Invoke-WebRequest -Uri 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx' -OutFile $tmp
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $tmp).Hash -ne 'ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b') {
  throw 'Speaker model checksum mismatch.'
}
Move-Item -LiteralPath $tmp -Destination $model -Force
Write-Output 'Local speaker model installed. Enrollment remains opt-in.'
