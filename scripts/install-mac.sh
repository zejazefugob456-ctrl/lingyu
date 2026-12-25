#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
# Lingyu (灵驭) — macOS 终端一行命令免隔离一键安装脚本
# 用法（打开「终端」粘贴回车即可，天然无浏览器 quarantine 隔离标记，100% 不弹「已损坏」）：
#   curl -fsSL https://gh-proxy.com/https://raw.githubusercontent.com/zejazefugob456-ctrl/lingyu/main/scripts/install-mac.sh | bash
set -uo pipefail

REPO="zejazefugob456-ctrl/lingyu"
FALLBACK_TAG="v3.77.3"

echo "================================================================"
echo "     灵驭 (Lingyu) macOS — 免隔离一键安装程序（支持 M1-M4 / Intel）"
echo "----------------------------------------------------------------"
echo "  官方仓库：https://github.com/$REPO"
echo "  * 完全免费开源，自动解除隔离并签名，安装完直接打开可用"
echo "================================================================"
echo ""

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "[错误] 本脚本仅用于 macOS。"
  exit 1
fi

ARCH_RAW="$(uname -m)"
if [[ "$ARCH_RAW" == "arm64" ]]; then
  ARCH="arm64"
  echo "[1/5] 检测到 Apple Silicon (M 系列芯片)：arm64"
else
  ARCH="x64"
  echo "[1/5] 检测到 Intel 芯片：x64"
fi

# Close existing Lingyu process if running
if pgrep -x "Lingyu" >/dev/null 2>&1; then
  echo "      正在关闭旧版 Lingyu 进程..."
  pkill -x "Lingyu" || true
  sleep 1
fi

# Resolve latest release tag (fallback to FALLBACK_TAG if API is rate-limited)
TAG="${LINGYU_TAG:-}"
if [[ -z "$TAG" ]]; then
  TAG="$(curl -fsSL --connect-timeout 6 --max-time 10 "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null \
    | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
fi
if [[ -z "$TAG" ]]; then
  TAG="$FALLBACK_TAG"
fi
echo "[2/5] 目标版本：$TAG"

ZIP_NAME="Lingyu-${TAG}-mac-${ARCH}.zip"
GH_URL="https://github.com/$REPO/releases/download/$TAG/$ZIP_NAME"

TMP_DIR="$(mktemp -d /tmp/lingyu-install.XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT
ZIP_FILE="$TMP_DIR/$ZIP_NAME"

# Download via curl (curl NEVER attaches com.apple.quarantine!)
DL_OK=0
for url in \
  "https://gh-proxy.com/$GH_URL" \
  "https://gh-proxy.org/$GH_URL" \
  "https://v6.gh-proxy.org/$GH_URL" \
  "$GH_URL"; do
  echo "[3/5] 正在下载 $ZIP_NAME ..."
  echo "      节点：$url"
  rm -f "$ZIP_FILE"
  if curl -fL --connect-timeout 10 --speed-limit 65536 --speed-time 15 --progress-bar -o "$ZIP_FILE" "$url"; then
    SIZE="$(stat -f%z "$ZIP_FILE" 2>/dev/null || wc -c < "$ZIP_FILE")"
    if [[ "${SIZE:-0}" -gt 50000000 ]]; then
      DL_OK=1
      break
    fi
  fi
  echo "      当前节点较慢或不可达，自动切换下一个节点..."
done

if [[ "$DL_OK" -ne 1 ]]; then
  echo "[错误] 所有下载节点均失败，请检查网络后重试。"
  exit 1
fi

# Choose writable Applications directory
if [[ -w "/Applications" ]]; then
  TARGET_APP="/Applications/Lingyu.app"
else
  mkdir -p "$HOME/Applications"
  TARGET_APP="$HOME/Applications/Lingyu.app"
fi

echo "[4/5] 正在解压并安装到 $TARGET_APP ..."
ditto -xk "$ZIP_FILE" "$TMP_DIR/extracted"
SRC_APP="$(find "$TMP_DIR/extracted" -maxdepth 2 -name "Lingyu.app" -type d | head -n 1)"
if [[ -z "$SRC_APP" || ! -d "$SRC_APP" ]]; then
  echo "[错误] 解压后未找到 Lingyu.app。"
  exit 1
fi

rm -rf "$TARGET_APP"
ditto --norsrc "$SRC_APP" "$TARGET_APP"

# Strip any extended attributes & perform clean ad-hoc deep sign
xattr -cr "$TARGET_APP" 2>/dev/null || true
codesign --force --deep --sign - "$TARGET_APP" >/dev/null 2>&1 || true

# Verify signature
if codesign --verify --deep --strict "$TARGET_APP" 2>/dev/null; then
  echo "      签名校验通过：valid on disk"
fi

# Optional non-fatal local Chinese voice setup (stored outside .app bundle!)
echo "[5/5] 正在配置免费本地中文语音（SenseVoiceSmall，不影响主程序启动）..."
SETUP_SH="$TARGET_APP/Contents/Resources/scripts/setup-sensevoice.sh"
if [[ -f "$SETUP_SH" ]]; then
  bash "$SETUP_SH" || echo "[提示] 本地语音环境暂未完成（可在灵驭内随时重试，主程序现在即可正常使用）。"
fi

echo ""
echo "🎉 灵驭 (Lingyu) $TAG 已安装完成，正在为你打开！"
echo "   首次启动请按提示允许「辅助功能」「录屏」「麦克风」权限即可完美使用。"
echo ""
open "$TARGET_APP"
