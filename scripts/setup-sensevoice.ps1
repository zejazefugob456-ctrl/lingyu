<#
.SYNOPSIS
  Download and set up the free local SenseVoiceSmall (int8) ASR engine for Lingyu (灵驭).
.DESCRIPTION
  Installs sherpa-onnx + numpy via Python pip, downloads the official quantized
  SenseVoiceSmall multilingual (zh/en/ja/ko/yue) model tarball from k2-fsa/sherpa-onnx
  releases, and extracts model.int8.onnx + tokens.txt into resources/sensevoice/.
#>
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$TargetDir = Join-Path $RepoRoot "resources\sensevoice"
$ArchiveName = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2"
$ModelUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ArchiveName"
$ExtractedFolder = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"

# 1. Locate Python 3.10+
$Py = $env:LINGYU_PYTHON
if (-not $Py -or -not (Test-Path $Py)) {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
    (Get-Command python -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
  ) | Where-Object { $_ -and (Test-Path $_) }
  $Py = $candidates | Select-Object -First 1
}
if (-not $Py) {
  Write-Error "Python 3.10+ not found. Install Python 3.12 or set LINGYU_PYTHON to your python.exe path."
}
Write-Host "[1/3] Using Python: $Py" -ForegroundColor Cyan

# 2. Install sherpa-onnx & numpy
Write-Host "[2/3] Installing sherpa-onnx and numpy..." -ForegroundColor Cyan
& $Py -m pip install --upgrade sherpa-onnx numpy
if ($LASTEXITCODE -ne 0) { Write-Error "pip install failed." }

# 3. Download & extract SenseVoiceSmall int8
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
$ModelFile = Join-Path $TargetDir "model.int8.onnx"
$TokensFile = Join-Path $TargetDir "tokens.txt"

if ((Test-Path $ModelFile) -and (Test-Path $TokensFile)) {
  Write-Host "[3/3] SenseVoiceSmall model already exists in $TargetDir. Skipping download." -ForegroundColor Green
  exit 0
}

$TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("lingyu-sv-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
$ArchivePath = Join-Path $TmpDir $ArchiveName

try {
  Write-Host "[3/3] Downloading SenseVoiceSmall int8 (~165 MB) from k2-fsa/sherpa-onnx..." -ForegroundColor Cyan
  curl.exe -L --fail --progress-bar -o $ArchivePath $ModelUrl
  if ($LASTEXITCODE -ne 0) { Write-Error "Download failed. Check your network connection or proxy." }

  Write-Host "Extracting model weights..." -ForegroundColor Cyan
  tar.exe -xjf $ArchivePath -C $TmpDir
  if ($LASTEXITCODE -ne 0) { Write-Error "Extraction failed." }

  Copy-Item -Force (Join-Path $TmpDir "$ExtractedFolder\model.int8.onnx") $ModelFile
  Copy-Item -Force (Join-Path $TmpDir "$ExtractedFolder\tokens.txt") $TokensFile
  Write-Host "Done! SenseVoiceSmall is ready at $TargetDir" -ForegroundColor Green
} finally {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpDir
}
