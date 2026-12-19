#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Lingyu (灵驭) — macOS one-click local Chinese ASR setup (SenseVoiceSmall int8)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SV_DIR="$ROOT_DIR/resources/sensevoice"
mkdir -p "$SV_DIR"

echo "================================================================"
echo "  灵驭 (Lingyu) macOS — 一键安装免费本地中文语音识别 (SenseVoiceSmall)"
echo "================================================================"

PY=""
for cand in "${LINGYU_PYTHON:-}" "/opt/homebrew/bin/python3" "/usr/local/bin/python3" "$(command -v python3 || true)"; do
  if [[ -n "$cand" && -x "$cand" ]]; then
    if "$cand" -c "import sys; assert sys.version_info >= (3, 9)" 2>/dev/null; then
      PY="$cand"
      break
    fi
  fi
done

if [[ -z "$PY" ]]; then
  echo "[错误] 未找到 Python 3.9+。请先运行: brew install python@3.12"
  exit 1
fi

echo "[1/3] 使用 Python: $PY"
printf '%s' "$PY" > "$SV_DIR/python_path.txt"

echo "[2/3] 安装 sherpa-onnx 与 numpy..."
if ! "$PY" -m pip install --disable-pip-version-check --upgrade sherpa-onnx numpy 2>/dev/null; then
  echo "      切换清华镜像源重试..."
  "$PY" -m pip install --disable-pip-version-check -i https://pypi.tuna.tsinghua.edu.cn/simple --upgrade sherpa-onnx numpy
fi

MODEL_FILE="$SV_DIR/model.int8.onnx"
TOKENS_FILE="$SV_DIR/tokens.txt"
if [[ -f "$MODEL_FILE" && -f "$TOKENS_FILE" ]]; then
  echo "[3/3] SenseVoiceSmall 模型已存在，跳过下载。"
else
  ARC="sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2"
  FOLDER="sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"
  BASE_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ARC"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  echo "[3/3] 下载 SenseVoiceSmall 中文模型（约 165 MB）..."
  if ! curl -L --fail --progress-bar -o "$TMP_DIR/$ARC" "https://ghfast.top/$BASE_URL"; then
    curl -L --fail --progress-bar -o "$TMP_DIR/$ARC" "$BASE_URL"
  fi
  tar -xjf "$TMP_DIR/$ARC" -C "$TMP_DIR"
  cp -f "$TMP_DIR/$FOLDER/model.int8.onnx" "$MODEL_FILE"
  cp -f "$TMP_DIR/$FOLDER/tokens.txt" "$TOKENS_FILE"
fi

"$PY" -c "import numpy, sherpa_onnx; print('SenseVoice runtime OK:', sherpa_onnx.__version__)"
echo "✅ macOS 本地中文语音识别安装完成！重新打开灵驭即可使用。"
