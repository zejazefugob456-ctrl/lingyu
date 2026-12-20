#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
# Lingyu (灵驭) — macOS one-click local Chinese ASR setup (SenseVoiceSmall int8)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Auto-detect packaged Lingyu.app/Contents/Resources vs source repo
if [[ -f "$ROOT_DIR/sensevoice/sensevoice_server.py" ]]; then
  SV_DIR="$ROOT_DIR/sensevoice"
elif [[ -f "/Applications/Lingyu.app/Contents/Resources/sensevoice/sensevoice_server.py" ]]; then
  SV_DIR="/Applications/Lingyu.app/Contents/Resources/sensevoice"
else
  SV_DIR="$ROOT_DIR/resources/sensevoice"
fi
mkdir -p "$SV_DIR"

echo "================================================================"
echo "  灵驭 (Lingyu) macOS — 一键配置免费本地中文语音识别 (SenseVoice)"
echo "----------------------------------------------------------------"
echo "  官方仓库：https://github.com/zejazefugob456-ctrl/lingyu"
echo "  * 谨防倒卖：本软件完全免费开源，花钱买的请立即申请退款！"
echo "================================================================"
echo ""

# 1. Locate Python 3.9+ (Homebrew, python.org, or system)
BASE_PY=""
for cand in "${LINGYU_PYTHON:-}" \
  "/opt/homebrew/bin/python3.12" \
  "/opt/homebrew/bin/python3.11" \
  "/opt/homebrew/bin/python3" \
  "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3" \
  "/Library/Frameworks/Python.framework/Versions/3.11/bin/python3" \
  "/usr/local/bin/python3" \
  "$(command -v python3 || true)"; do
  if [[ -n "$cand" && -x "$cand" ]]; then
    if "$cand" -c "import sys; assert sys.version_info >= (3, 9)" 2>/dev/null; then
      BASE_PY="$cand"
      break
    fi
  fi
done

if [[ -z "$BASE_PY" ]]; then
  if command -v brew >/dev/null 2>&1; then
    echo "[1/4] 未检测到 Python 3.9+，正在通过 Homebrew 自动安装 python@3.12..."
    brew install python@3.12 || true
    BASE_PY="$(brew --prefix python@3.12 2>/dev/null)/bin/python3.12"
  fi
fi

if [[ -z "$BASE_PY" || ! -x "$BASE_PY" ]]; then
  echo "[错误] 未找到 Python 3.9+。"
  echo "请先安装 Python 3.12（https://www.python.org/downloads/macos/ 或运行 brew install python@3.12），然后重新双击本脚本。"
  exit 1
fi

echo "[1/4] 基础 Python: $BASE_PY"

# 2. Create/reuse isolated venv under ~/Library/Application Support/Lingyu/venv
#    Avoids macOS Homebrew PEP 668 externally-managed-environment errors and survives app updates.
VENV_DIR="$HOME/Library/Application Support/Lingyu/venv"
VENV_PY="$VENV_DIR/bin/python3"
if [[ ! -x "$VENV_PY" ]]; then
  echo "[2/4] 正在创建独立语音运行环境 ($VENV_DIR)..."
  mkdir -p "$(dirname "$VENV_DIR")"
  "$BASE_PY" -m venv "$VENV_DIR"
else
  echo "[2/4] 复用已有独立语音环境：$VENV_DIR"
fi

printf '%s' "$VENV_PY" > "$SV_DIR/python_path.txt"

# 3. Install sherpa-onnx & numpy (China mirrors first)
if "$VENV_PY" -c "import sherpa_onnx, numpy" 2>/dev/null; then
  echo "[3/4] sherpa-onnx 与 numpy 已就绪，跳过重复安装。"
else
  echo "[3/4] 正在安装 sherpa-onnx 与 numpy（优先清华国内镜像）..."
  "$VENV_PY" -m pip install --disable-pip-version-check -i https://pypi.tuna.tsinghua.edu.cn/simple --upgrade sherpa-onnx numpy \
    || "$VENV_PY" -m pip install --disable-pip-version-check -i https://mirrors.aliyun.com/pypi/simple/ --upgrade sherpa-onnx numpy \
    || "$VENV_PY" -m pip install --disable-pip-version-check --upgrade sherpa-onnx numpy
fi

# 4. Download SenseVoiceSmall int8 multilingual model (China ModelScope CDN ~50MB/s first, zero tar extraction!)
MODEL_FILE="$SV_DIR/model.int8.onnx"
TOKENS_FILE="$SV_DIR/tokens.txt"
if [[ -f "$MODEL_FILE" && -f "$TOKENS_FILE" ]]; then
  echo "[4/4] SenseVoiceSmall 中文模型已存在，跳过下载。"
else
  DL_OK=0
  for base in \
    "https://www.modelscope.cn/models/Mr7Cat/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/master" \
    "https://www.modelscope.cn/models/pengzhendong/sherpa-onnx-sense-voice-zh-en-ja-ko-yue/resolve/master" \
    "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main"; do
    echo "[4/4] 正在通过国内高速节点极速下载 SenseVoiceSmall 中文模型（免解压）..."
    rm -f "$MODEL_FILE.part" "$TOKENS_FILE.part"
    if curl -L --fail --connect-timeout 10 --speed-limit 204800 --speed-time 12 --progress-bar -o "$TOKENS_FILE.part" "$base/tokens.txt" \
      && curl -L --fail --connect-timeout 10 --speed-limit 204800 --speed-time 12 --progress-bar -o "$MODEL_FILE.part" "$base/model.int8.onnx"; then
      MSIZE=$(stat -f%z "$MODEL_FILE.part" 2>/dev/null || wc -c < "$MODEL_FILE.part")
      TSIZE=$(stat -f%z "$TOKENS_FILE.part" 2>/dev/null || wc -c < "$TOKENS_FILE.part")
      if [[ "${MSIZE:-0}" -gt 180000000 && "${TSIZE:-0}" -gt 50000 ]]; then
        mv -f "$MODEL_FILE.part" "$MODEL_FILE"
        mv -f "$TOKENS_FILE.part" "$TOKENS_FILE"
        DL_OK=1
        break
      fi
    fi
    rm -f "$MODEL_FILE.part" "$TOKENS_FILE.part"
  done

  if [[ "$DL_OK" -ne 1 ]]; then
    ARC="sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2"
    FOLDER="sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"
    BASE_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ARC"
    TMP_DIR="$(mktemp -d)"
    trap 'rm -rf "$TMP_DIR"' EXIT
    echo "[4/4] 正在通过备用高速镜像下载 SenseVoiceSmall 压缩包（约 158 MB）..."
    for url in \
      "https://hk.gh-proxy.org/$BASE_URL" \
      "https://edgeone.gh-proxy.org/$BASE_URL" \
      "https://gh-proxy.org/$BASE_URL" \
      "https://gh-proxy.com/$BASE_URL" \
      "$BASE_URL"; do
      rm -f "$TMP_DIR/$ARC"
      if curl -L --fail --connect-timeout 12 --speed-limit 153600 --speed-time 12 --progress-bar -o "$TMP_DIR/$ARC" "$url"; then
        SIZE=$(stat -f%z "$TMP_DIR/$ARC" 2>/dev/null || wc -c < "$TMP_DIR/$ARC")
        if [[ "${SIZE:-0}" -gt 100000000 ]]; then
          echo "      正在解压模型权重..."
          tar -xjf "$TMP_DIR/$ARC" -C "$TMP_DIR"
          cp -f "$TMP_DIR/$FOLDER/model.int8.onnx" "$MODEL_FILE"
          cp -f "$TMP_DIR/$FOLDER/tokens.txt" "$TOKENS_FILE"
          DL_OK=1
          break
        fi
      fi
    done
  fi
  if [[ "$DL_OK" -ne 1 ]]; then
    echo "[错误] 模型下载失败，请检查网络连接后重试。"
    exit 1
  fi
fi

# Seed clean default preferences ONLY on fresh macOS machines
PREF_DIR="$HOME/Library/Application Support/Opensky"
PREF_FILE="$PREF_DIR/preferences.json"
if [[ ! -f "$PREF_FILE" ]]; then
  mkdir -p "$PREF_DIR"
  cat > "$PREF_FILE" <<'EOF'
{"localVoice":true,"provider":"chatgpt","models":{"chatgpt":"gpt-6.2-sol"},"slow":false,"reviewMode":"never","shareControls":false,"speed":"priority","language":"zh-Hans","routerAudio":false,"automaticUpdates":true,"antiNoiseInterrupt":true,"asksLess":true,"autoListen":true}
EOF
fi

"$VENV_PY" -c "import numpy, sherpa_onnx; print('SenseVoice runtime OK:', sherpa_onnx.__version__)"
echo ""
echo "✅ macOS 本地免费中文语音识别安装完成！"
