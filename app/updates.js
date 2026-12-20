// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Official Lingyu OTA auto-updater: fetches update-manifest.json + app.asar (~12 MB)
// from zejazefugob456-ctrl/lingyu Releases with China mirror fallback, strict SHA-256
// verification, and atomic swap + relaunch on Windows and macOS.

const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO = "zejazefugob456-ctrl/lingyu";
const RELEASE_PAGE = `https://github.com/${REPO}/releases/latest`;
const MANIFEST_URLS = [
  `https://gh-proxy.com/https://github.com/${REPO}/releases/latest/download/update-manifest.json`,
  `https://github.com/${REPO}/releases/latest/download/update-manifest.json`,
  `https://gh.llkk.cc/https://github.com/${REPO}/releases/latest/download/update-manifest.json`,
  `https://ghfast.top/https://github.com/${REPO}/releases/latest/download/update-manifest.json`,
];
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function defaultRequest() {
  try {
    const { net } = require("electron");
    if (net && typeof net.fetch === "function") {
      return (url, opts) => net.fetch(url, opts);
    }
  } catch {}
  return fetch;
}

function compareSemver(a, b) {
  const pa = String(a || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function findUpdate(currentVersion, manifest, targetKey = `${process.platform}-${process.arch}`) {
  if (!manifest || typeof manifest.version !== "string") return null;
  if (compareSemver(manifest.version, currentVersion) <= 0) return null;
  const ver = manifest.version.replace(/^v/i, "");
  const target = manifest.targets && typeof manifest.targets === "object"
    ? manifest.targets[targetKey]
    : null;
  const sha256 = target?.asarSha256 || manifest.asarSha256;
  const asarUrl = target?.asarUrl || manifest.asarUrl || `https://github.com/${REPO}/releases/download/v${ver}/app.asar`;
  if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(sha256)) {
    return null;
  }
  return {
    version: ver,
    sha256: sha256.toLowerCase(),
    asarUrl,
    notes: typeof manifest.notes === "string" ? manifest.notes : "",
    pageUrl: manifest.pageUrl || `https://github.com/${REPO}/releases/tag/v${ver}`,
  };
}

function verifyManifest(buffer, expectedSha256) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1024 * 100) {
    throw Error("Downloaded update package is incomplete.");
  }
  const actual = createHash("sha256").update(buffer).digest("hex").toLowerCase();
  if (actual !== String(expectedSha256 || "").toLowerCase()) {
    throw Error("Update integrity check (SHA-256) failed.");
  }
  return true;
}

function installsItself() {
  try {
    const resDir = process.resourcesPath || "";
    const asar = path.join(resDir, "app.asar");
    return Boolean(resDir && fs.existsSync(asar));
  } catch {
    return false;
  }
}

async function fetchWithFallback(urls, request = defaultRequest(), timeoutMs = 15000) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await request(url, {
        headers: { "User-Agent": "Lingyu-Updater" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return res;
      lastErr = Error("HTTP " + res.status);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || Error("Update server unreachable.");
}

async function fetchFastestJson(urls, request = defaultRequest(), timeoutMs = 12000) {
  // If a custom mock request is passed (e.g. unit test), preserve deterministic sequential fallback
  if (request !== fetch && !request._isElectronNet) {
    let lastErr;
    for (const url of urls) {
      try {
        const res = await request(url, {
          headers: { "User-Agent": "Lingyu-Updater" },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) { lastErr = Error("HTTP " + res.status); continue; }
        const json = await res.json();
        if (json && typeof json.version === "string") return json;
        lastErr = Error("Invalid manifest JSON");
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || Error("Update server unreachable.");
  }
  const attempts = urls.map(async (url) => {
    const res = await request(url, {
      headers: { "User-Agent": "Lingyu-Updater" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw Error("HTTP " + res.status);
    const json = await res.json();
    if (!json || typeof json.version !== "string") throw Error("Invalid manifest JSON");
    return json;
  });
  return Promise.any(attempts);
}

class Updates {
  constructor(opts = {}) {
    this.opts = opts;
    if (opts.request) {
      this.request = opts.request;
    } else {
      const fn = defaultRequest();
      if (fn !== fetch) fn._isElectronNet = true;
      this.request = fn;
    }
    this.currentVersion = opts.version || require("../package.json").version;
    this.ready = false;
    this.offer = null;
    this.getting = null;
    this.stagedPath = "";
    this.dismissedVersion = "";
    this._timer = null;
    this._initialTimer = null;
  }

  installs() {
    return installsItself();
  }

  shouldTell(setting) {
    return typeof setting !== "boolean" && !this.offer && this.installs();
  }

  later() {
    if (this.offer) this.dismissedVersion = this.offer.version;
    this.offer = null;
    this.opts.offered?.();
  }

  page() {
    const url = this.offer?.pageUrl || RELEASE_PAGE;
    try {
      (this.opts.shell || require("electron").shell).openExternal(url);
    } catch {}
    return url;
  }

  schedule(enabled = true) {
    this.close();
    if (enabled === false) return;
    // Check 12s after launch so startup latency stays 0ms
    this._initialTimer = setTimeout(() => {
      this.check(false).catch(() => {});
    }, 12000);
    this._initialTimer.unref?.();
    this._timer = setInterval(() => {
      this.check(false).catch(() => {});
    }, CHECK_INTERVAL_MS);
    this._timer.unref?.();
  }

  close() {
    clearTimeout(this._initialTimer);
    clearInterval(this._timer);
    this._initialTimer = null;
    this._timer = null;
  }

  async latest() {
    const bust = `?t=${Date.now()}`;
    const urls = MANIFEST_URLS.map((u) => u + bust);
    const json = await fetchFastestJson(urls, this.request, 12000);
    return findUpdate(this.currentVersion, json);
  }

  async check(manual = true) {
    if (this.getting) return this.getting;
    this.getting = (async () => {
      try {
        if (manual) {
          this.opts.progress?.("正在连接官方更新通道检查新版本…", 5);
        }
        const found = await this.latest();
        if (!found) {
          if (manual) {
            this.opts.progress?.(`当前 v${this.currentVersion} 已是最新版本`, undefined);
            await this.opts.ask?.({
              title: "已是最新版本",
              text: `当前灵驭 v${this.currentVersion} 已是最新官方版本。`,
            });
          }
          return null;
        }
        this.offer = found;
        const alreadyStaged =
          this.ready &&
          this.stagedPath &&
          fs.existsSync(this.stagedPath) &&
          this.stagedVersion === found.version;
        if (this.installs()) {
          if (!alreadyStaged) {
            this.opts.progress?.(`发现新版本 v${found.version}，正在下载…`, 10);
            await this.download(found);
            this.stagedVersion = found.version;
            this.ready = true;
          }
          this.opts.progress?.(`✅ 灵驭 v${found.version} 校验完成，即将自动重启升级…`, 100);
        } else {
          this.ready = false;
          this.opts.progress?.(`发现新版本 v${found.version}（请前往发布页下载）`, undefined);
        }
        this.opts.offered?.();
        if (manual && this.ready) {
          // User explicitly clicked "Check for Updates": auto-apply & restart smoothly after brief 1.2s confirmation toast!
          await new Promise((r) => setTimeout(r, 1200));
          await this.restart();
        } else if (manual && !this.ready) {
          const openPage = await this.opts.ask?.({
            title: `发现灵驭新版本 v${found.version}`,
            text: "当前运行模式不支持自动替换，点击前往官方发布页下载最新版。",
            action: "前往下载",
          });
          if (openPage) this.page();
        }
        return found;
      } catch (err) {
        this.opts.progress?.("检查更新失败，请稍后重试", undefined);
        if (manual) {
          const openPage = await this.opts.ask?.({
            title: "检查更新失败",
            text: "暂时无法连接灵驭更新通道（请检查网络或稍后再试），也可以直接前往 GitHub 发布页下载最新版。",
            action: "打开下载页",
          });
          if (openPage) this.page();
        }
        return null;
      }
    })().finally(() => {
      this.getting = null;
    });
    return this.getting;
  }

  async download(update) {
    const urls = [
      `https://gh-proxy.com/${update.asarUrl}`,
      update.asarUrl,
      `https://gh.llkk.cc/${update.asarUrl}`,
      `https://ghfast.top/${update.asarUrl}`,
    ];
    let lastErr;
    for (const url of urls) {
      try {
        const res = await this.request(url, {
          headers: { "User-Agent": "Lingyu-Updater" },
          signal: AbortSignal.timeout(75000),
        });
        if (!res.ok) { lastErr = Error("HTTP " + res.status); continue; }
        let buf;
        const total = parseInt(res.headers?.get?.("content-length") || "0", 10) || 0;
        if (res.body && typeof res.body.getReader === "function") {
          const reader = res.body.getReader();
          const chunks = [];
          let loaded = 0;
          let lastPct = 10;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(Buffer.from(value));
              loaded += value.byteLength;
              if (total > 0) {
                const pct = Math.min(95, Math.max(12, Math.round((loaded / total) * 85) + 10));
                if (pct >= lastPct + 4) {
                  lastPct = pct;
                  const mbDone = (loaded / 1048576).toFixed(1);
                  const mbTot = (total / 1048576).toFixed(1);
                  this.opts.progress?.(`正在下载灵驭 v${update.version} · ${pct}% (${mbDone}/${mbTot} MB)`, pct);
                }
              }
            }
          }
          buf = Buffer.concat(chunks);
        } else {
          buf = Buffer.from(await res.arrayBuffer());
        }
        this.opts.progress?.(`正在校验灵驭 v${update.version} SHA-256…`, 96);
        verifyManifest(buf, update.sha256);
        const staged = path.join(os.tmpdir(), `lingyu-ota-${update.version}.asar`);
        fs.writeFileSync(staged, buf);
        this.stagedPath = staged;
        return staged;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || Error("All update mirrors failed.");
  }

  async restart() {
    if (!this.ready || !this.stagedPath || !fs.existsSync(this.stagedPath)) {
      return this.page();
    }
    const app = this.opts.app || require("electron").app;
    try { this.opts.beforeRestart?.(); } catch {}
    const targetAsar = path.join(process.resourcesPath, "app.asar");
    const exePath = process.execPath;

    if (process.platform === "win32") {
      // UTF-8-with-BOM PowerShell script: 100% safe for Chinese paths, cleanly releases locked app.asar
      // from any lingering child processes, verifies swap, and relaunches Lingyu.exe!
      const psPath = path.join(os.tmpdir(), `lingyu-apply-${Date.now()}.ps1`);
      const esc = (p) => String(p).replace(/'/g, "''");
      const ps = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        `$staged = '${esc(this.stagedPath)}'`,
        `$target = '${esc(targetAsar)}'`,
        `$exe = '${esc(exePath)}'`,
        `$pidToWait = ${process.pid}`,
        "for ($i = 0; $i -lt 15; $i++) {",
        "  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }",
        "  Start-Sleep -Milliseconds 200",
        "}",
        "Get-Process -Name 'Lingyu' -ErrorAction SilentlyContinue | Stop-Process -Force",
        "Start-Sleep -Milliseconds 500",
        "$expectedLen = (Get-Item -LiteralPath $staged).Length",
        "for ($t = 0; $t -lt 20; $t++) {",
        "  try {",
        "    Copy-Item -LiteralPath $staged -Destination $target -Force -ErrorAction Stop",
        "    if ((Get-Item -LiteralPath $target).Length -eq $expectedLen) { break }",
        "  } catch {}",
        "  Get-Process -Name 'Lingyu' -ErrorAction SilentlyContinue | Stop-Process -Force",
        "  Start-Sleep -Milliseconds 500",
        "}",
        "Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue",
        "Start-Process -FilePath $exe",
        "Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue",
      ].join("\r\n");
      // Write UTF-8 with BOM so Windows PowerShell 5.1 always decodes Chinese paths accurately!
      fs.writeFileSync(psPath, "\uFEFF" + ps, "utf8");
      const child = spawn(
        "powershell.exe",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", psPath],
        {
          detached: true,
          windowsHide: true,
          stdio: "ignore",
        },
      );
      child.unref();
      app.exit(0);
      return;
    }

    // macOS / Linux: atomic overwrite works directly while running, then relaunch
    const tmpTarget = targetAsar + ".new";
    fs.copyFileSync(this.stagedPath, tmpTarget);
    fs.renameSync(tmpTarget, targetAsar);
    try { fs.unlinkSync(this.stagedPath); } catch {}
    app.relaunch();
    app.exit(0);
  }
}

module.exports = { findUpdate, installsItself, verifyManifest, compareSemver, Updates };
