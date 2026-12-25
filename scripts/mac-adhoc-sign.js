// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// electron-builder afterPack hook:
// Bottom-up ad-hoc code signing for macOS (arm64 + x64) so every nested .dylib/.so/.node
// (e.g. koffi.node), Electron Helper .app, Framework, and the outer Lingyu.app bundle has a
// clean, strictly valid Mach-O signature before DMG/ZIP creation.

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function walk(dir, files = [], dirs = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      dirs.push(full);
      walk(full, files, dirs);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return { files, dirs };
}

function signTarget(target) {
  execFileSync("codesign", ["--force", "--sign", "-", target], { stdio: "inherit" });
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`[mac-adhoc-sign] Cleaning extended attributes & bottom-up ad-hoc signing: ${appPath}`);
  try {
    execFileSync("xattr", ["-cr", appPath], { stdio: "inherit" });
  } catch {}

  const { files, dirs } = walk(appPath);

  // 1. Sign nested native libraries & addons (.node, .dylib, .so) deepest-first
  const nativeBins = files
    .filter((f) => /\.(?:node|dylib|so)$/i.test(f))
    .sort((a, b) => b.length - a.length);
  for (const bin of nativeBins) {
    signTarget(bin);
  }

  // 2. Sign nested helper .app and .framework bundles deepest-first
  const nestedBundles = dirs
    .filter((d) => /\.(?:app|framework|xpc|appex)$/i.test(d))
    .sort((a, b) => b.length - a.length);
  for (const bundle of nestedBundles) {
    signTarget(bundle);
  }

  // 3. Sign the outer Lingyu.app bundle
  signTarget(appPath);

  // 4. Strictly verify the entire bundle signature
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    stdio: "inherit",
  });
  console.log(`[mac-adhoc-sign] Verified valid deep signature (${nativeBins.length} native libs, ${nestedBundles.length} nested bundles): ${appPath}`);
};
