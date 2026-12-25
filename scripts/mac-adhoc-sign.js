// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// electron-builder afterPack hook:
// Bottom-up ad-hoc code signing for macOS (arm64 + x64) that detects EVERY Mach-O binary
// by magic header (including koffi.node, .dylib, .so, chrome_crashpad_handler, ShipIt, etc.),
// signs all nested bundles deepest-first, signs Lingyu.app, and runs strict deep verification.

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const MACHO_MAGICS = new Set([
  0xfeedface, // MH_MAGIC
  0xcefaedfe, // MH_CIGAM
  0xfeedfacf, // MH_MAGIC_64
  0xcffaedfe, // MH_CIGAM_64
  0xcafebabe, // FAT_MAGIC
  0xbebafeca, // FAT_CIGAM
  0xcafebabf, // FAT_MAGIC_64
  0xbfbafeca, // FAT_CIGAM_64
]);

function isMachO(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(4);
    const n = fs.readSync(fd, buf, 0, 4, 0);
    if (n < 4) return false;
    return MACHO_MAGICS.has(buf.readUInt32BE(0));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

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

function signTarget(target, deep = false) {
  const args = deep ? ["--force", "--deep", "--sign", "-", target] : ["--force", "--sign", "-", target];
  execFileSync("codesign", args, { stdio: "inherit" });
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`[mac-adhoc-sign] Cleaning extended attributes & bottom-up Mach-O signing: ${appPath}`);
  try {
    execFileSync("xattr", ["-cr", appPath], { stdio: "inherit" });
  } catch {}

  const { files, dirs } = walk(appPath);

  // 1. Sign every standalone Mach-O binary deepest-first (covers .node, .dylib, .so, chrome_crashpad_handler, etc.)
  const machOBins = files
    .filter((f) => isMachO(f))
    .sort((a, b) => b.length - a.length);
  for (const bin of machOBins) {
    signTarget(bin, false);
  }

  // 2. Sign nested helper .app / .framework / .xpc / .appex bundles deepest-first
  const nestedBundles = dirs
    .filter((d) => /\.(?:app|framework|xpc|appex)$/i.test(d))
    .sort((a, b) => b.length - a.length);
  for (const bundle of nestedBundles) {
    signTarget(bundle, true);
  }

  // 3. Sign the outer Lingyu.app bundle
  signTarget(appPath, true);

  // 4. Strictly verify the entire bundle signature
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    stdio: "inherit",
  });
  console.log(`[mac-adhoc-sign] Verified valid deep signature (${machOBins.length} Mach-O binaries, ${nestedBundles.length} nested bundles): ${appPath}`);
};
