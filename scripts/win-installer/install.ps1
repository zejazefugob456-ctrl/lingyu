<#
.SYNOPSIS
  灵驭 (Lingyu) — 全通用 Windows 10/11 全自动一键安装与本地语音配置程序
  GPL-3.0-only | https://github.com/zejazefugob456-ctrl/lingyu | 微信: alpwdx
#>
param(
  [string]$InstallDir = "",
  [switch]$SkipVoice,
  [switch]$VoiceOnly,
  [switch]$NoLaunch,
  [switch]$Silent
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }

$VerFile = Join-Path $Here "resources\version.txt"
$Version = if (Test-Path $VerFile) { (Get-Content -Raw $VerFile).Trim() } else { "最新版" }
try { $Host.UI.RawUI.WindowTitle = "灵驭 (Lingyu) v$Version 一键安装程序" } catch {}

if (-not $Silent) { Clear-Host }
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "       灵驭 (Lingyu) v$Version  官方免费开源一键安装程序" -ForegroundColor White
Write-Host "----------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  官方仓库：https://github.com/zejazefugob456-ctrl/lingyu" -ForegroundColor Green
Write-Host "  开源协议：GPL-3.0-only（内置官方 OTA 自动更新通道）" -ForegroundColor Gray
Write-Host "  作者微信：alpwdx" -ForegroundColor Gray
Write-Host "  * 谨防倒卖：本软件完全免费，花钱买的请立即申请退款！" -ForegroundColor Yellow
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

$SourceDir = ""
if (Test-Path (Join-Path $Here "Lingyu.exe")) {
  $SourceDir = $Here
} else {
  $sub = Get-ChildItem -Path $Here -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName "Lingyu.exe") } |
    Select-Object -First 1
  if ($sub) { $SourceDir = $sub.FullName }
}

if (-not $VoiceOnly -and -not $SourceDir) {
  Write-Host "[错误] 未找到灵驭主程序 Lingyu.exe！" -ForegroundColor Red
  Write-Host "请先将压缩包完整解压到文件夹，再双击「0-一键全部安装灵驭.bat」。" -ForegroundColor Yellow
  exit 1
}

$DefaultDir = if ($VoiceOnly) { $Here } else { Join-Path $env:LOCALAPPDATA "Lingyu" }
if (-not $InstallDir) {
  if ($Silent -or $VoiceOnly) {
    $InstallDir = $DefaultDir
  } else {
    $inputDir = Read-Host "请输入安装目录（直接按回车默认安装到 $DefaultDir）"
    if ([string]::IsNullOrWhiteSpace($inputDir)) { $InstallDir = $DefaultDir } else { $InstallDir = $inputDir.Trim('"') }
  }
}

Write-Host ""
Write-Host "[1/6] 安装目录：$InstallDir" -ForegroundColor Cyan

if (-not $VoiceOnly) {
  # 2. Stop running Lingyu.exe / Opensky.exe if any
  $running = Get-Process -Name "Lingyu","Opensky" -ErrorAction SilentlyContinue
  if ($running) {
    Write-Host "[2/6] 检测到正在运行的旧进程，正在关闭..." -ForegroundColor Yellow
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 1000
  } else {
    Write-Host "[2/6] 未检测到旧进程，继续安装。" -ForegroundColor Green
  }

  # 3. Copy main application files
  Write-Host "[3/6] 正在部署主程序文件..." -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $NormInstall = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
  $NormSrc = [IO.Path]::GetFullPath($SourceDir).TrimEnd('\')
  if ($NormSrc -ieq $NormInstall) {
    Write-Host "      当前目录即目标安装目录，跳过重复复制。" -ForegroundColor Green
  } else {
    Copy-Item -Path (Join-Path $SourceDir "*") -Destination $InstallDir -Recurse -Force
    Write-Host "      主程序部署完成！" -ForegroundColor Green
  }

  # 4. Create Desktop & Start Menu shortcuts (RunAsAdmin) + default config + helper scripts
  Write-Host "[4/6] 正在创建桌面与开始菜单快捷方式（管理员模式）..." -ForegroundColor Cyan
  $ExePath = Join-Path $InstallDir "Lingyu.exe"
  $IcoCandidate = Join-Path $InstallDir "resources\lingyu.ico"
  $IconPath = if (Test-Path $IcoCandidate) { "$IcoCandidate,0" } else { "$ExePath,0" }
  function New-AdminShortcut($LnkPath) {
    $ws = New-Object -ComObject WScript.Shell
    $s = $ws.CreateShortcut($LnkPath)
    $s.TargetPath = $ExePath
    $s.WorkingDirectory = $InstallDir
    $s.IconLocation = $IconPath
    $s.Description = "灵驭 (Lingyu) - 官方免费开源低延迟 AI 语音控电脑"
    $s.Save()
    $bytes = [IO.File]::ReadAllBytes($LnkPath)
    $bytes[21] = $bytes[21] -bor 0x20
    [IO.File]::WriteAllBytes($LnkPath, $bytes)
  }
  $DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "灵驭.lnk"
  $StartMenuLnk = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\灵驭.lnk"
  New-AdminShortcut $DesktopLnk
  New-AdminShortcut $StartMenuLnk
  Write-Host "      已创建：$DesktopLnk" -ForegroundColor Green

  # Seed out-of-the-box preferences ONLY on fresh installs (preserve existing config/memory/voiceprint)
  $PrefDir = Join-Path $env:APPDATA "Opensky"
  $PrefFile = Join-Path $PrefDir "preferences.json"
  if (-not (Test-Path $PrefFile)) {
    New-Item -ItemType Directory -Force -Path $PrefDir | Out-Null
    $DefaultPref = @{
      localVoice = $true
      provider = "chatgpt"
      models = @{ chatgpt = "gpt-6.2-sol" }
      slow = $false
      reviewMode = "never"
      shareControls = $false
      speed = "priority"
      language = "zh-Hans"
      routerAudio = $false
      automaticUpdates = $true
      antiNoiseInterrupt = $true
      asksLess = $true
      autoListen = $true
    } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($PrefFile, $DefaultPref, [Text.UTF8Encoding]::new($false))
    Write-Host "      已写入首次极速推荐配置（本地中文识别 + 防咳嗽误打断 + 自动更新）。" -ForegroundColor Green
  } else {
    Write-Host "      检测到已有个人配置与声纹/记忆数据，已完整保留。" -ForegroundColor Gray
  }

  # Helper scripts (pure ASCII CRLF) — ensure install.ps1 is present in $InstallDir for 1-click voice repair
  $TargetInstallPs1 = Join-Path $InstallDir "install.ps1"
  if ($PSCommandPath -and (Test-Path $PSCommandPath) -and ([IO.Path]::GetFullPath($PSCommandPath) -ine [IO.Path]::GetFullPath($TargetInstallPs1))) {
    Copy-Item -Path $PSCommandPath -Destination $TargetInstallPs1 -Force -ErrorAction SilentlyContinue
  }
  $FixVoiceBat = "@echo off`r`nchcp 65001 >nul`r`npowershell -NoProfile -ExecutionPolicy Bypass -File `"%~dp0install.ps1`" -VoiceOnly`r`nif errorlevel 1 pause`r`n"
  [IO.File]::WriteAllText((Join-Path $InstallDir "1-一键修复本地语音.bat"), $FixVoiceBat, [Text.Encoding]::ASCII)

  $UninstBat = "@echo off`r`nchcp 65001 >nul`r`ntaskkill /F /IM Lingyu.exe >nul 2>&1`r`ndel /F /Q `"%USERPROFILE%\Desktop\灵驭.lnk`" >nul 2>&1`r`ndel /F /Q `"%APPDATA%\Microsoft\Windows\Start Menu\Programs\灵驭.lnk`" >nul 2>&1`r`necho Shortcuts removed. Delete this folder to finish uninstall.`r`npause`r`n"
  [IO.File]::WriteAllText((Join-Path $InstallDir "卸载灵驭.bat"), $UninstBat, [Text.UTF8Encoding]::new($false))
} else {
  $ExePath = Join-Path $InstallDir "Lingyu.exe"
}

# 5. Auto-configure Python & SenseVoiceSmall local Chinese ASR via China mirrors
if (-not $SkipVoice) {
  Write-Host "[5/6] 正在自动配置免费本地中文语音识别（SenseVoiceSmall int8）..." -ForegroundColor Cyan
  function Find-Python {
    $cands = @(
      $env:LINGYU_PYTHON,
      (Join-Path $InstallDir "resources\sensevoice\python\python.exe"),
      (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
      (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\python.exe"),
      (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
      (Join-Path $env:LOCALAPPDATA "Programs\Python\Python310\python.exe"),
      "C:\Python312\python.exe",
      "C:\Python311\python.exe",
      (Get-Command python -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
      (Get-Command python3 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
    ) | Where-Object { $_ -and (Test-Path $_) -and ($_ -notlike "*WindowsApps\python*.exe") }
    foreach ($c in $cands) {
      try {
        $ver = & $c --version 2>&1
        if ($ver -match "Python 3\.(9|1[0-3])\.") { return $c }
      } catch {}
    }
    return $null
  }

  $Py = Find-Python
  if (-not $Py) {
    $wg = Get-Command winget -ErrorAction SilentlyContinue
    if ($wg) {
      Write-Host "      未检测到 Python，正在通过 winget 自动安装 Python 3.12..." -ForegroundColor Yellow
      try {
        & winget install -e --id Python.Python.3.12 --scope user --silent --accept-package-agreements --accept-source-agreements
      } catch {}
      $Py = Find-Python
    }
  }
  if (-not $Py) {
    Write-Host "      正在从国内镜像下载 Python 3.12.8 官方安装包..." -ForegroundColor Yellow
    $PySetup = Join-Path ([IO.Path]::GetTempPath()) "lingyu-py312-setup.exe"
    $PyUrls = @(
      "https://mirrors.huaweicloud.com/python/3.12.8/python-3.12.8-amd64.exe",
      "https://www.python.org/ftp/python/3.12.8/python-3.12.8-amd64.exe"
    )
    $pyOk = $false
    foreach ($u in $PyUrls) {
      & curl.exe -L --fail --connect-timeout 15 --retry 2 --progress-bar -o $PySetup $u
      if ($LASTEXITCODE -eq 0 -and (Test-Path $PySetup) -and (Get-Item $PySetup).Length -gt 20000000) {
        $pyOk = $true
        break
      }
    }
    if ($pyOk) {
      Write-Host "      正在静默安装 Python 3.12.8（用户目录，约 1 分钟）..." -ForegroundColor Cyan
      Start-Process -FilePath $PySetup -ArgumentList "/quiet InstallAllUsers=0 PrependPath=1 Include_test=0" -Wait
      Remove-Item -Force -ErrorAction SilentlyContinue $PySetup
      $Py = Find-Python
    }
  }

  if ($Py) {
    Write-Host "      使用 Python：$Py" -ForegroundColor Gray
    $SvDir = Join-Path $InstallDir "resources\sensevoice"
    New-Item -ItemType Directory -Force -Path $SvDir | Out-Null
    [IO.File]::WriteAllText((Join-Path $SvDir "python_path.txt"), $Py, [Text.UTF8Encoding]::new($false))

    # Skip pip install if sherpa_onnx is already importable
    $hasSherpa = $false
    try {
      & $Py -c "import sherpa_onnx, numpy" 2>$null
      if ($LASTEXITCODE -eq 0) { $hasSherpa = $true }
    } catch {}

    if ($hasSherpa) {
      Write-Host "      sherpa-onnx 与 numpy 已就绪，跳过重复安装。" -ForegroundColor Green
    } else {
      Write-Host "      正在通过国内镜像安装 sherpa-onnx 与 numpy..." -ForegroundColor Cyan
      $pipOk = $false
      $pipMirrors = @(
        @("-i", "https://pypi.tuna.tsinghua.edu.cn/simple"),
        @("-i", "https://mirrors.aliyun.com/pypi/simple/"),
        @()
      )
      foreach ($m in $pipMirrors) {
        & $Py -m pip install @m --disable-pip-version-check --no-input --upgrade sherpa-onnx numpy
        if ($LASTEXITCODE -eq 0) { $pipOk = $true; break }
      }
      if (-not $pipOk) {
        Write-Host "      [提示] sherpa-onnx 安装遇到网络问题，可稍后双击 1-一键修复本地语音.bat 重试。" -ForegroundColor Yellow
      }
    }

    $ModelFile = Join-Path $SvDir "model.int8.onnx"
    $TokensFile = Join-Path $SvDir "tokens.txt"
    if ((Test-Path $ModelFile) -and (Test-Path $TokensFile) -and (Get-Item $ModelFile).Length -gt 180000000) {
      Write-Host "      SenseVoiceSmall 中文语音模型已存在，跳过下载。" -ForegroundColor Green
    } else {
      $dlOk = $false
      # Tier 1: Direct China CDN (ModelScope Alibaba Cloud ~30-60 MB/s, zero tar.bz2 extraction!)
      $DirectMirrors = @(
        @{ Name = "魔搭国内高速节点(2025-09-09)"; Base = "https://www.modelscope.cn/models/Mr7Cat/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/master" },
        @{ Name = "魔搭国内备用节点";            Base = "https://www.modelscope.cn/models/pengzhendong/sherpa-onnx-sense-voice-zh-en-ja-ko-yue/resolve/master" },
        @{ Name = "HF-Mirror 国内镜像";          Base = "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main" }
      )
      foreach ($dm in $DirectMirrors) {
        Write-Host ("      正在通过 " + $dm.Name + " 极速下载中文模型（免解压）...") -ForegroundColor Cyan
        $tmpModel = "$ModelFile.part"
        $tmpTokens = "$TokensFile.part"
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpModel, $tmpTokens
        & curl.exe -L --fail --connect-timeout 10 --speed-limit 204800 --speed-time 12 --progress-bar -o $tmpTokens ($dm.Base + "/tokens.txt")
        if ($LASTEXITCODE -eq 0 -and (Test-Path $tmpTokens) -and (Get-Item $tmpTokens).Length -gt 50000) {
          & curl.exe -L --fail --connect-timeout 10 --speed-limit 204800 --speed-time 12 --progress-bar -o $tmpModel ($dm.Base + "/model.int8.onnx")
          if ($LASTEXITCODE -eq 0 -and (Test-Path $tmpModel) -and (Get-Item $tmpModel).Length -gt 180000000) {
            Move-Item -Force $tmpModel $ModelFile
            Move-Item -Force $tmpTokens $TokensFile
            $dlOk = $true
            break
          }
        }
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpModel, $tmpTokens
        Write-Host ("      " + $dm.Name + " 较慢或不可用，自动切换下一高速节点...") -ForegroundColor Yellow
      }

      # Tier 2: Verified fast GitHub tarball mirrors fallback
      if (-not $dlOk) {
        $ArcName = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2"
        $Folder = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"
        $BaseUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ArcName"
        $ModelUrls = @(
          "https://hk.gh-proxy.org/$BaseUrl",
          "https://edgeone.gh-proxy.org/$BaseUrl",
          "https://gh-proxy.org/$BaseUrl",
          "https://gh-proxy.com/$BaseUrl",
          $BaseUrl
        )
        $TmpSv = Join-Path ([IO.Path]::GetTempPath()) ("lingyu-sv-" + [Guid]::NewGuid().ToString("N").Substring(0,8))
        New-Item -ItemType Directory -Force -Path $TmpSv | Out-Null
        $ArcPath = Join-Path $TmpSv $ArcName
        try {
          foreach ($u in $ModelUrls) {
            Write-Host "      正在通过备用压缩包镜像下载 SenseVoiceSmall 中文模型（约 158 MB）..." -ForegroundColor Cyan
            & curl.exe -L --fail --connect-timeout 12 --speed-limit 153600 --speed-time 12 --progress-bar -o $ArcPath $u
            if ($LASTEXITCODE -eq 0 -and (Test-Path $ArcPath) -and (Get-Item $ArcPath).Length -gt 100000000) {
              Write-Host "      正在解压模型权重..." -ForegroundColor Cyan
              & tar.exe -xjf $ArcPath -C $TmpSv
              if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $TmpSv "$Folder\model.int8.onnx"))) {
                Copy-Item -Force (Join-Path $TmpSv "$Folder\model.int8.onnx") $ModelFile
                Copy-Item -Force (Join-Path $TmpSv "$Folder\tokens.txt") $TokensFile
                $dlOk = $true
                break
              }
            }
            Remove-Item -Force -ErrorAction SilentlyContinue $ArcPath
          }
        } finally {
          Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpSv
        }
      }

      if ($dlOk) {
        Write-Host "      本地免费中文语音识别安装完成！" -ForegroundColor Green
      } else {
        Write-Host "      [提示] 模型下载失败，稍后可双击安装目录的 1-一键修复本地语音.bat 重试。" -ForegroundColor Yellow
      }
    }
  } else {
    Write-Host "      [提示] 未能自动安装 Python，已跳过本地中文语音。稍后安装 Python 3.12 后双击 1-一键修复本地语音.bat 即可。" -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "[6/6] 灵驭 (Lingyu) v$Version 全部安装完成！" -ForegroundColor Green
Write-Host "      已默认开启：本地中文识别 + 防咳嗽误打断 + 官方自动更新通道。" -ForegroundColor Gray
Write-Host "      进阶功能：在 设置 -> 语音 -> 声纹检测 中录 3 句话即可只听本人声音。" -ForegroundColor Gray
Write-Host ""

if (-not $NoLaunch -and -not $Silent -and (Test-Path $ExePath)) {
  $go = Read-Host "是否立即启动灵驭？(Y/n，默认回车立即启动)"
  if ([string]::IsNullOrWhiteSpace($go) -or $go -match '^[Yy]') {
    Start-Process -FilePath $ExePath -WorkingDirectory $InstallDir -Verb RunAs
  }
}
