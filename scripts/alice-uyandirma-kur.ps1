# Windows: uygulamanın mevcut Python ortamıyla isteğe bağlı yerel uyandırma bileşenlerini kurar.
# Ağ yalnız bu açık kurulum adımında kullanılır; normal dinlemede ağ ve ses dosyası yoktur.
$ErrorActionPreference = 'Stop'
$kok = Split-Path -Parent $PSScriptRoot
$python = if ($env:ORKESTRA_PYTHON) { $env:ORKESTRA_PYTHON } else { 'python' }
$deps = Join-Path $kok 'data/wake-python-deps'
$model = Join-Path $kok 'data/wake-model'
& $python -c "import faster_whisper, numpy"
if ($LASTEXITCODE -ne 0) { throw 'Önce Nova dikte Python ortamını (faster-whisper ve numpy) hazırlayın.' }
& $python -m pip install --disable-pip-version-check --only-binary=:all: --target $deps 'sounddevice==0.5.6'
if ($LASTEXITCODE -ne 0) { throw 'Mikrofon bileşeni kurulamadı.' }
& $python -c "from faster_whisper.utils import download_model; import sys; download_model('tiny.en', output_dir=sys.argv[1])" $model
if ($LASTEXITCODE -ne 0) { throw 'Yerel küçük model indirilemedi.' }
if (-not (Test-Path -LiteralPath (Join-Path $model 'model.bin')) -or -not (Test-Path -LiteralPath (Join-Path $model 'tokenizer.json'))) { throw 'Yerel model dosyaları eksik.' }
Write-Output 'Nova arka plan uyandırma bileşenleri hazır. Dinlemeyi yalnız Ayarlar > Hey Nova bölümünden açın.'
