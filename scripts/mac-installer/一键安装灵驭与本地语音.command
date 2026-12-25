#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
# macOS 双击一键安装：部署 Lingyu.app 到应用程序、解除未签名隔离、自动配置免费本地中文语音并启动
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
if [[ -w "/Applications" ]]; then
  TARGET_APP="/Applications/Lingyu.app"
else
  mkdir -p "$HOME/Applications"
  TARGET_APP="$HOME/Applications/Lingyu.app"
fi

clear || true
echo "================================================================"
echo "       灵驭 (Lingyu) macOS — 官方免费开源一键安装程序"
echo "----------------------------------------------------------------"
echo "  官方仓库：https://github.com/zejazefugob456-ctrl/lingyu"
echo "  开源协议：GPL-3.0-only（内置官方 OTA 自动更新通道）"
echo "  作者微信：alpwdx"
echo "  * 谨防倒卖：本软件完全免费，花钱买的请立即申请退款！"
echo "================================================================"
echo ""

# 1. Close running Lingyu if any
if pgrep -x "Lingyu" >/dev/null 2>&1; then
  echo "[步骤 1/4] 检测到正在运行的灵驭，正在关闭..."
  pkill -x "Lingyu" || true
  sleep 1
else
  echo "[步骤 1/4] 未检测到旧进程，准备安装..."
fi

# 2. Copy Lingyu.app into Applications without quarantine/resource forks
if [[ -d "$HERE/Lingyu.app" ]]; then
  echo "[步骤 2/4] 正在安装 Lingyu.app 到 $TARGET_APP ..."
  rm -rf "$TARGET_APP"
  ditto --norsrc "$HERE/Lingyu.app" "$TARGET_APP"
  echo "      主程序已安装到：$TARGET_APP"
elif [[ -d "$TARGET_APP" ]]; then
  echo "[步骤 2/4] 检测到 $TARGET_APP 已安装，直接修复签名与语音..."
else
  echo "[错误] 未找到 Lingyu.app，请先把 Lingyu.app 拖入「应用程序」文件夹后再运行本脚本。"
  read -r -p "按回车键退出..." _
  exit 1
fi

# 3. Remove macOS Gatekeeper quarantine attribute & refresh clean local ad-hoc signature
echo "[步骤 3/4] 正在解除 macOS 隔离标记并刷新本地签名（彻底杜绝「已损坏」弹窗）..."
xattr -cr "$TARGET_APP" 2>/dev/null || true
codesign --force --deep --sign - "$TARGET_APP" >/dev/null 2>&1 || true

# 4. Run local Chinese ASR setup (stored in ~/Library/Application Support/Lingyu/sensevoice, NEVER modifies Lingyu.app!)
echo "[步骤 4/4] 正在配置免费本地中文语音识别（SenseVoiceSmall）..."
SETUP_SH="$TARGET_APP/Contents/Resources/scripts/setup-sensevoice.sh"
if [[ -f "$SETUP_SH" ]]; then
  bash "$SETUP_SH" || echo "[提示] 本地语音环境暂未完成配置（不影响主程序打开与使用，可随时在设置里重试或用云端语音）。"
else
  echo "[提示] 未找到内置语音脚本，跳过本地语音安装。"
fi

echo ""
echo "🎉 灵驭 (Lingyu) 已安装就绪！正在为你启动..."
echo "   首次打开请按系统提示允许「麦克风」「录屏」「辅助功能」权限。"
echo ""
open "$TARGET_APP"
read -r -p "安装已完成，按回车键关闭本窗口..." _
