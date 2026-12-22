// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// electron-builder afterPack hook:
// Ensures every macOS arm64 & x64 app bundle (including unpacked native addons like koffi.node
// and Electron frameworks) has a clean, strictly valid deep ad-hoc code signature before DMG/ZIP
// creation so Apple Silicon macOS never rejects the binary as corrupt/damaged!

const { execFileSync } = require("node:child_process");
const path = require("node:path");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`[mac-adhoc-sign] Cleaning extended attributes & deep ad-hoc signing: ${appPath}`);
  try {
    execFileSync("xattr", ["-cr", appPath], { stdio: "inherit" });
  } catch {}
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], {
    stdio: "inherit",
  });
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    stdio: "inherit",
  });
  console.log(`[mac-adhoc-sign] Verified valid deep signature: ${appPath}`);
};
