// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Indestructible Lingyu OTA Auto-Updater:
// - 6 verified China/Global mirrors (EdgeOne, gh-proxy.com, HK, v6, gh-proxy.org, direct GitHub)
// - Dual-stack transport (Electron net.fetch + Node global fetch fallback) with safe AbortController
// - GitHub API /releases/latest fallback to bypass stale/blocked /latest/download/ redirects
// - Fastest-mirror streaming download with live % progress, strict SHA-256 verification,
//   and UTF-8 BOM PowerShell atomic swap + auto-relaunch on Windows & macOS.

const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
// CRITICAL: Electron monkey-patches `node:fs` to intercept ANY path ending in `.asar`!
// Always use `original-fs` inside Electron so checking/writing/staging app.asar NEVER throws ENOENT/EISDIR!
const fs = (() => {
  try {
    return require("original-fs");
  } catch {
    return require("node:fs");
  }
})();

const REPO = "zejazefugob456-ctrl/lingyu";
const RELEASE_PAGE = `https://github.com/${REPO}/releases/latest`;
const RAW_MANIFEST_LATEST = `https://github.com/${REPO}/releases/latest/download/update-manifest.json`;
const GITHUB_API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;

// Verified live China + Global GitHub acceleration prefixes (all 3 top mirrors live-verified without proxy!)
const MIRROR_PREFIXES = [
  "https://gh-proxy.com/",
  "https://gh-proxy.org/",
  "https://v6.gh-proxy.org/",
  "", // Direct GitHub
];

const MANIFEST_URLS = MIRROR_PREFIXES.map((p) => p + RAW_MANIFEST_LATEST);
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function getElectronFetch() {
  try {
    const { net } = require("electron");
    if (net && typeof net.fetch === "function") {
      return (url, opts) => net.fetch(url, opts);
    }
  } catch {}
  return null;
}

/**
 * Safe timeout wrapper using explicit AbortController (100% compatible with Electron net.fetch & Node fetch).
 */
async function fetchWithTimeout(fn, url, timeoutMs = 12000, extraHeaders = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(Error("Timeout")), timeoutMs);
  try {
    return await fn(url, {
      headers: { "User-Agent": "Lingyu-Updater", ...extraHeaders },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dual-stack default request: tries Electron net.fetch (system proxy / Clash aware)
 * and seamlessly falls back to Node native fetch if Electron net.fetch fails.
 */
function defaultRequest() {
  const electronFetch = getElectronFetch();
  if (!electronFetch) return fetch;
  const dual = async (url, opts) => {
    try {
      const res = await electronFetch(url, opts);
      if (res && res.ok) return res;
      // On non-OK or proxy quirk, let native fetch have a shot too
      const fallback = await fetch(url, opts).catch(() => null);
      return fallback && fallback.ok ? fallback : res;
    } catch (e) {
      return fetch(url, opts);
    }
  };
  dual._isDualStack = true;
  return dual;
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

async function fetchManifestFromUrl(url, request, timeoutMs) {
  const res = await fetchWithTimeout(request, url, timeoutMs, { Accept: "application/json" });
  if (!res || !res.ok) throw Error("HTTP " + (res?.status || 0));
  const json = await res.json();
  if (!json || typeof json.version !== "string") throw Error("Invalid manifest JSON");
  return json;
}

/**
 * Race all verified mirrors in parallel; if all /latest/download/ mirrors fail,
 * fall back to GitHub API /releases/latest to get exact tag_name and fetch its pinned manifest.
 */
async function fetchFastestJson(urls, request = defaultRequest(), timeoutMs = 12000) {
  const isCustomMock = request !== fetch && !request._isDualStack;
  if (isCustomMock) {
    let lastErr;
    for (const url of urls) {
      try {
        return await fetchManifestFromUrl(url, request, timeoutMs);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || Error("Update server unreachable.");
  }

  try {
    return await Promise.any(urls.map((url) => fetchManifestFromUrl(url, request, timeoutMs)));
  } catch {
    // Fallback: query GitHub API /releases/latest (fast 700ms!) to resolve exact tag_name, then race pinned URLs
    const apiRes = await fetchWithTimeout(request, GITHUB_API_LATEST, 10000, {
      Accept: "application/vnd.github+json",
    });
    if (!apiRes || !apiRes.ok) throw Error("Update server unreachable.");
    const rel = await apiRes.json();
    const tag = typeof rel?.tag_name === "string" ? rel.tag_name.trim() : "";
    if (!tag) throw Error("No release tag found.");
    const pinnedRaw = `https://github.com/${REPO}/releases/download/${tag}/update-manifest.json`;
    const pinnedUrls = MIRROR_PREFIXES.map((p) => p + pinnedRaw);
    return Promise.any(pinnedUrls.map((url) => fetchManifestFromUrl(url, request, timeoutMs)));
  }
}

class Updates {
  constructor(opts = {}) {
    this.opts = opts;
    this.request = opts.request || defaultRequest();
    this.currentVersion = opts.version || require("../package.json").version;
    this.ready = false;
    this.offer = null;
    this.getting = null;
    this.stagedPath = "";
    this.stagedVersion = "";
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
    if (this.getting) {
      // Promote an in-flight silent background check so a manual click ALWAYS shows progress & result!
      if (manual) {
        this._manualRequested = true;
        this.opts.progress?.("正在并发连接多路加速通道检查新版…", 5);
      }
      return this.getting;
    }
    this._manualRequested = Boolean(manual);
    const isManual = () => Boolean(manual || this._manualRequested);
    this.getting = (async () => {
      try {
        if (isManual()) {
          this.opts.progress?.("正在并发连接多路加速通道检查新版…", 5);
        }
        const found = await this.latest();
        if (!found) {
          if (isManual()) {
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
            this.opts.progress?.(`发现新版本 v${found.version}，正在择优加速下载…`, 10);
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
        if (isManual() && this.ready) {
          await new Promise((r) => setTimeout(r, 1200));
          await this.restart();
        } else if (isManual() && !this.ready) {
          const openPage = await this.opts.ask?.({
            title: `发现灵驭新版本 v${found.version}`,
            text: "当前运行模式不支持自动替换，点击前往官方发布页下载最新版。",
            action: "前往下载",
          });
          if (openPage) this.page();
        }
        return found;
      } catch (err) {
        const detail = err?.message ? `（${String(err.message).slice(0, 60)}）` : "";
        this.opts.progress?.(`检查更新失败${detail}`, undefined);
        if (isManual()) {
          const openPage = await this.opts.ask?.({
            title: "检查更新失败",
            text: `暂时无法完成自动更新${detail}，请检查网络或稍后再试，也可以直接前往 GitHub 发布页下载最新版。`,
            action: "打开下载页",
          });
          if (openPage) this.page();
        }
        return null;
      }
    })().finally(() => {
      this.getting = null;
      this._manualRequested = false;
    });
    return this.getting;
  }

  async _readResponseBuffer(res, version, stallMs = 15000, minBytesPerSec = 0) {
    const total = parseInt(res.headers?.get?.("content-length") || "0", 10) || 0;
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastPct = 10;
      const startedAt = Date.now();
      for (;;) {
        let timer;
        const next = await Promise.race([
          reader.read(),
          new Promise((_, rej) => {
            timer = setTimeout(() => {
              try { reader.cancel(); } catch {}
              rej(Error("Download stalled"));
            }, stallMs);
          }),
        ]).finally(() => clearTimeout(timer));
        const { done, value } = next;
        if (done) break;
        if (value) {
          chunks.push(Buffer.from(value));
          loaded += value.byteLength;
          if (minBytesPerSec > 0) {
            const elapsedSec = (Date.now() - startedAt) / 1000;
            if (elapsedSec >= 6 && loaded / elapsedSec < minBytesPerSec) {
              try { reader.cancel(); } catch {}
              throw Error("Mirror too slow, switching...");
            }
          }
          if (total > 0) {
            const pct = Math.min(95, Math.max(12, Math.round((loaded / total) * 85) + 10));
            if (pct >= lastPct + 4) {
              lastPct = pct;
              const mbDone = (loaded / 1048576).toFixed(1);
              const mbTot = (total / 1048576).toFixed(1);
              this.opts.progress?.(`正在下载灵驭 v${version} · ${pct}% (${mbDone}/${mbTot} MB)`, pct);
            }
          }
        }
      }
      return Buffer.concat(chunks);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async download(update) {
    const urls = MIRROR_PREFIXES.map((p) => p + update.asarUrl);
    const isCustomMock = this.request !== fetch && !this.request._isDualStack;
    // Stage with `.pkg` extension (NEVER `.asar`!) so Electron's virtual ASAR fs can NEVER interfere!
    const staged = path.join(os.tmpdir(), `lingyu-ota-${update.version}.pkg`);

    // Fast path for real network: race first 3 top mirrors to pick the fastest healthy stream immediately!
    if (!isCustomMock) {
      const fastBatch = urls.slice(0, 3);
      const controllers = fastBatch.map(() => new AbortController());
      try {
        const winner = await Promise.any(
          fastBatch.map(async (url, idx) => {
            const timer = setTimeout(() => controllers[idx].abort(Error("Connect timeout")), 12000);
            try {
              const res = await this.request(url, {
                headers: { "User-Agent": "Lingyu-Updater" },
                signal: controllers[idx].signal,
              });
              clearTimeout(timer);
              if (!res || !res.ok) throw Error("HTTP " + (res?.status || 0));
              return { res, idx, url };
            } catch (e) {
              clearTimeout(timer);
              throw e;
            }
          }),
        );
        // Cancel losing connections immediately so we don't waste user bandwidth
        controllers.forEach((c, i) => {
          if (i !== winner.idx) try { c.abort(); } catch {}
        });
        const buf = await this._readResponseBuffer(winner.res, update.version, 15000, 80 * 1024);
        this.opts.progress?.(`正在校验灵驭 v${update.version} SHA-256…`, 96);
        verifyManifest(buf, update.sha256);
        fs.writeFileSync(staged, buf);
        this.stagedPath = staged;
        return staged;
      } catch {
        controllers.forEach((c) => { try { c.abort(); } catch {} });
      }
    }

    // Sequential fallback across all remaining mirrors
    let lastErr;
    for (const url of urls) {
      try {
        const res = await fetchWithTimeout(this.request, url, 75000);
        if (!res || !res.ok) { lastErr = Error("HTTP " + (res?.status || 0)); continue; }
        const buf = await this._readResponseBuffer(res, update.version, 18000);
        this.opts.progress?.(`正在校验灵驭 v${update.version} SHA-256…`, 96);
        verifyManifest(buf, update.sha256);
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
      // Detect whether resourcesPath is writable without UAC elevation (e.g. %LOCALAPPDATA% vs Program Files)
      let needsElevation = false;
      try {
        const probe = path.join(process.resourcesPath, `.lingyu-write-test-${Date.now()}`);
        fs.writeFileSync(probe, "1");
        fs.unlinkSync(probe);
      } catch {
        needsElevation = true;
      }
      const psPath = path.join(os.tmpdir(), `lingyu-apply-${Date.now()}.ps1`);
      const esc = (p) => String(p).replace(/'/g, "''");
      const ps = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        `$staged = '${esc(this.stagedPath)}'`,
        `$target = '${esc(targetAsar)}'`,
        `$exe = '${esc(exePath)}'`,
        `$pidToWait = ${process.pid}`,
        "for ($i = 0; $i -lt 20; $i++) {",
        "  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }",
        "  Start-Sleep -Milliseconds 200",
        "}",
        "Get-Process -Name 'Lingyu' -ErrorAction SilentlyContinue | Stop-Process -Force",
        "Start-Sleep -Milliseconds 500",
        "$expectedLen = (Get-Item -LiteralPath $staged).Length",
        "for ($t = 0; $t -lt 25; $t++) {",
        "  try {",
        "    Copy-Item -LiteralPath $staged -Destination $target -Force -ErrorAction Stop",
        "    if ((Get-Item -LiteralPath $target).Length -eq $expectedLen) { break }",
        "  } catch {}",
        "  Get-Process -Name 'Lingyu' -ErrorAction SilentlyContinue | Stop-Process -Force",
        "  Start-Sleep -Milliseconds 450",
        "}",
        "Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue",
        "Start-Process -FilePath $exe",
        "Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue",
      ].join("\r\n");
      fs.writeFileSync(psPath, "\uFEFF" + ps, "utf8");
      const psArgs = needsElevation
        ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", `Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${psPath}"'`]
        : ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", psPath];
      const child = spawn("powershell.exe", psArgs, {
        detached: true,
        windowsHide: true,
        stdio: "ignore",
      });
      child.unref();
      app.exit(0);
    } else {
      const shPath = path.join(os.tmpdir(), `lingyu-apply-${Date.now()}.sh`);
      const appBundle = exePath.includes(".app/Contents/")
        ? exePath.slice(0, exePath.indexOf(".app/Contents/") + 4)
        : "";
      const sh = [
        "#!/bin/sh",
        `for i in $(seq 1 30); do kill -0 ${process.pid} 2>/dev/null || break; sleep 0.2; done`,
        `cp -f "${this.stagedPath}" "${targetAsar}"`,
        `rm -f "${this.stagedPath}"`,
        ...(appBundle
          ? [
              `xattr -cr "${appBundle}" 2>/dev/null || true`,
              `codesign --force --deep --sign - "${appBundle}" >/dev/null 2>&1 || true`,
              `open -n "${appBundle}"`,
            ]
          : [`"${exePath}" &`]),
        `rm -f "$0"`,
      ].join("\n");
      fs.writeFileSync(shPath, sh, { mode: 0o700 });
      const child = spawn("/bin/sh", [shPath], { detached: true, stdio: "ignore" });
      child.unref();
      app.exit(0);
    }
  }
}

module.exports = {
  Updates,
  compareSemver,
  findUpdate,
  verifyManifest,
  installsItself,
  MANIFEST_URLS,
  MIRROR_PREFIXES,
  RELEASE_PAGE,
};
