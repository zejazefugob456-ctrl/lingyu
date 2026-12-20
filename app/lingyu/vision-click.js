// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Cross-platform OS-native Vision OCR Text Grounding (0-Token, ~60ms):
// - Windows: Built-in WinRT Windows.Media.Ocr (zero external downloads)
// - macOS:   Built-in Apple Vision VNRecognizeTextRequest (zero external downloads)

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const DIRECT_CLICK_TEXT_RE = /^(?:帮我)?(双击|右键(?:点击?)?|右击|点一下|点击|点|按一下|按下|double\s*click|right\s*click|click(?:\s+on)?)\s*[「「"']?([^\s，。！？,.!?「」"']{1,12})[」」"']?$/i;
// Words that should NOT be hijacked by pure OCR click (card game ranks/combos, abstract icons)
const OCR_SKIP_RE = /^(?:出牌|不出|要不起|管上|提示|托管|取消托管|炸弹|王炸|顺子|连对|飞机|三带一|三带二|对子|单张|左上角|右上角|左下角|右下角|中间|这里|那里|上面|下面|左边|右边|第一个|第二个|最后一个)$/;

function parseDirectTextClick(input) {
  const clean = String(input || "").trim();
  const m = DIRECT_CLICK_TEXT_RE.exec(clean);
  if (!m) return null;
  const verb = m[1].trim().toLowerCase();
  const target = m[2].trim();
  if (!target || target.length < 1 || OCR_SKIP_RE.test(target)) return null;
  if (/双击|double/.test(verb)) return { action: "double_click", text: target };
  if (/右|right/.test(verb)) return { action: "right_click", text: target };
  return target;
}

function normalizeOcrText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[\s·•.,!?，。！？:：;；()（）\[\]【】'"`]+/g, "");
}

/**
 * Find the best matching OCR box for targetText.
 * boxes: Array<{ text, x, y, width, height }> (pixel coordinates in image space)
 */
function findTextMatch(boxes, targetText) {
  const needle = normalizeOcrText(targetText);
  if (!needle || !Array.isArray(boxes) || !boxes.length) return null;

  let best = null;
  let bestScore = 0;

  for (const b of boxes) {
    const hay = normalizeOcrText(b.text);
    if (!hay) continue;
    let score = 0;
    if (hay === needle) {
      score = 1.0;
    } else if (hay.includes(needle)) {
      score = 0.72 + 0.25 * (needle.length / hay.length);
    } else if (needle.length >= 2 && needle.includes(hay) && hay.length >= 2) {
      score = 0.60 * (hay.length / needle.length);
    }
    if (score > bestScore) {
      bestScore = score;
      best = {
        text: b.text,
        x: Math.round(b.x + b.width / 2),
        y: Math.round(b.y + b.height / 2),
        width: Math.round(b.width),
        height: Math.round(b.height),
        score: Number(score.toFixed(3)),
      };
    }
  }
  return bestScore >= 0.70 ? best : null;
}

const WIN_OCR_PS = `
param([string]$ImgPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait() | Out-Null
  return $netTask.Result
}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImgPath)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hans-CN')) }
$res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
$out = @()
foreach ($line in $res.Lines) {
  $words = @($line.Words)
  $clusterText = ""
  $cMinX = 999999; $cMinY = 999999; $cMaxX = 0; $cMaxY = 0; $prevRight = -1; $prevH = 0
  foreach ($w in $words) {
    $r = $w.BoundingRect
    $out += @{ text = $w.Text; x = [int]$r.X; y = [int]$r.Y; width = [int]$r.Width; height = [int]$r.Height }
    if ($prevRight -ge 0 -and ($r.X - $prevRight) -gt [Math]::Max(18, $prevH * 0.9)) {
      if ($clusterText.Length -gt 1) {
        $out += @{ text = $clusterText; x = [int]$cMinX; y = [int]$cMinY; width = [int]($cMaxX - $cMinX); height = [int]($cMaxY - $cMinY) }
      }
      $clusterText = ""; $cMinX = 999999; $cMinY = 999999; $cMaxX = 0; $cMaxY = 0
    }
    $clusterText += $w.Text
    if ($r.X -lt $cMinX) { $cMinX = $r.X }
    if ($r.Y -lt $cMinY) { $cMinY = $r.Y }
    if (($r.X + $r.Width) -gt $cMaxX) { $cMaxX = $r.X + $r.Width }
    if (($r.Y + $r.Height) -gt $cMaxY) { $cMaxY = $r.Y + $r.Height }
    $prevRight = $r.X + $r.Width; $prevH = $r.Height
  }
  if ($clusterText.Length -gt 1) {
    $out += @{ text = $clusterText; x = [int]$cMinX; y = [int]$cMinY; width = [int]($cMaxX - $cMinX); height = [int]($cMaxY - $cMinY) }
  }
}
$out | ConvertTo-Json -Compress
`;

const MAC_OCR_SWIFT = `
import Foundation
import Vision
import AppKit

let args = CommandLine.arguments
guard args.count >= 2, let img = NSImage(contentsOfFile: args[1]),
      let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  print("[]"); exit(0)
}
let w = Double(cg.width), h = Double(cg.height)
let req = VNRecognizeTextRequest()
req.recognitionLevel = .fast
req.recognitionLanguages = ["zh-Hans", "en-US"]
let handler = VNImageRequestHandler(cgImage: cg, options: [:])
try? handler.perform([req])
var items: [[String: Any]] = []
for obs in req.results ?? [] {
  guard let cand = obs.topCandidates(1).first else { continue }
  let box = obs.boundingBox
  items.append([
    "text": cand.string,
    "x": Int(box.origin.x * w),
    "y": Int((1.0 - box.origin.y - box.size.height) * h),
    "width": Int(box.size.width * w),
    "height": Int(box.size.height * h)
  ])
}
if let data = try? JSONSerialization.data(withJSONObject: items), let str = String(data: data, encoding: .utf8) {
  print(str)
} else {
  print("[]")
}
`;

// Persistent WinRT OCR Worker (eliminates ~500ms PowerShell cold-start per call -> ~50-70ms warm!)
const WIN_OCR_WORKER_PS = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait() | Out-Null
  return $netTask.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hans-CN')) }
[Console]::Out.WriteLine('__OCR_READY__')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq '__EXIT__') { break }
  $imgPath = $line.Trim()
  if (-not $imgPath) { continue }
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imgPath)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $out = @()
    foreach ($ln in $res.Lines) {
      $words = @($ln.Words)
      $clusterText = ""
      $cMinX = 999999; $cMinY = 999999; $cMaxX = 0; $cMaxY = 0; $prevRight = -1; $prevH = 0
      foreach ($w in $words) {
        $r = $w.BoundingRect
        $out += @{ text = $w.Text; x = [int]$r.X; y = [int]$r.Y; width = [int]$r.Width; height = [int]$r.Height }
        if ($prevRight -ge 0 -and ($r.X - $prevRight) -gt [Math]::Max(18, $prevH * 0.9)) {
          if ($clusterText.Length -gt 1) {
            $out += @{ text = $clusterText; x = [int]$cMinX; y = [int]$cMinY; width = [int]($cMaxX - $cMinX); height = [int]($cMaxY - $cMinY) }
          }
          $clusterText = ""; $cMinX = 999999; $cMinY = 999999; $cMaxX = 0; $cMaxY = 0
        }
        $clusterText += $w.Text
        if ($r.X -lt $cMinX) { $cMinX = $r.X }
        if ($r.Y -lt $cMinY) { $cMinY = $r.Y }
        if (($r.X + $r.Width) -gt $cMaxX) { $cMaxX = $r.X + $r.Width }
        if (($r.Y + $r.Height) -gt $cMaxY) { $cMaxY = $r.Y + $r.Height }
        $prevRight = $r.X + $r.Width; $prevH = $r.Height
      }
      if ($clusterText.Length -gt 1) {
        $out += @{ text = $clusterText; x = [int]$cMinX; y = [int]$cMinY; width = [int]($cMaxX - $cMinX); height = [int]($cMaxY - $cMinY) }
      }
    }
    $stream.Dispose()
    $json = if ($out.Count -eq 0) { '[]' } else { ($out | ConvertTo-Json -Compress) }
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine('[]')
    [Console]::Out.Flush()
  }
}
`;

let _scriptReady = false;
let _scriptPath = "";
let _winWorker = null;
let _winWorkerReady = null;
let _winQueue = Promise.resolve();
let _winIdleTimer = null;

function closeOcrWorker() {
  clearTimeout(_winIdleTimer);
  _winIdleTimer = null;
  if (_winWorker) {
    try { _winWorker.stdin.write("__EXIT__\n"); } catch {}
    try { _winWorker.kill(); } catch {}
    _winWorker = null;
    _winWorkerReady = null;
  }
}

function ensureOcrScript() {
  if (_scriptReady && _scriptPath && fs.existsSync(_scriptPath)) return _scriptPath;
  if (process.platform === "win32") {
    _scriptPath = path.join(os.tmpdir(), "lingyu-winrt-ocr-worker-v2.ps1");
    fs.writeFileSync(_scriptPath, "\uFEFF" + WIN_OCR_WORKER_PS, "utf8");
  } else if (process.platform === "darwin") {
    _scriptPath = path.join(os.tmpdir(), "lingyu-apple-vision-ocr.swift");
    fs.writeFileSync(_scriptPath, MAC_OCR_SWIFT, "utf8");
  }
  _scriptReady = true;
  return _scriptPath;
}

function ensureWinWorker() {
  if (_winWorker && !_winWorker.killed && _winWorkerReady) return _winWorkerReady;
  const script = ensureOcrScript();
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  _winWorker = child;
  child.stdout.setEncoding("utf8");
  child.on("exit", () => {
    if (_winWorker === child) { _winWorker = null; _winWorkerReady = null; }
  });
  _winWorkerReady = new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => { closeOcrWorker(); reject(Error("OCR worker timeout")); }, 6000);
    const onData = (chunk) => {
      buf += chunk;
      if (buf.includes("__OCR_READY__")) {
        clearTimeout(timer);
        child.stdout.off("data", onData);
        resolve(child);
      }
    };
    child.stdout.on("data", onData);
    child.once("error", (err) => { clearTimeout(timer); reject(err); });
  });
  return _winWorkerReady;
}

function runWinWorkerOcr(imgPath, timeoutMs = 4500) {
  const job = _winQueue.then(async () => {
    const child = await ensureWinWorker();
    clearTimeout(_winIdleTimer);
    // Auto-release worker after 8 minutes of inactivity to keep hot-path instant
    _winIdleTimer = setTimeout(closeOcrWorker, 480000);
    _winIdleTimer.unref?.();
    return new Promise((resolve, reject) => {
      let buf = "";
      let settled = false;
      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.stdout.off("data", onData);
        child.off("exit", onExit);
        if (err) reject(err);
        else resolve(val);
      };
      const onExit = () => finish(Error("OCR worker exited"));
      const timer = setTimeout(() => {
        closeOcrWorker();
        finish(Error("OCR timeout"));
      }, timeoutMs);
      const onData = (chunk) => {
        buf += chunk;
        const nl = buf.indexOf("\n");
        if (nl !== -1) finish(null, buf.slice(0, nl).trim());
      };
      child.once("exit", onExit);
      child.stdout.on("data", onData);
      try {
        child.stdin.write(imgPath + "\n");
      } catch (e) {
        finish(e);
      }
    });
  });
  _winQueue = job.catch(() => {});
  return job;
}

/**
 * Run native OS OCR on a PNG/JPEG Buffer (or data URL) and return text boxes.
 */
async function recognizeScreenText(imageBufOrDataUrl, timeoutMs = 4500) {
  if (process.platform !== "win32" && process.platform !== "darwin") return [];
  let buf = imageBufOrDataUrl;
  let ext = "jpg";
  if (typeof imageBufOrDataUrl === "string") {
    const m = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(imageBufOrDataUrl);
    if (!m) return [];
    ext = m[1].toLowerCase() === "png" ? "png" : "jpg";
    buf = Buffer.from(m[2], "base64");
  }
  if (!Buffer.isBuffer(buf) || buf.length < 100) return [];

  const imgPath = path.join(os.tmpdir(), `lingyu-ocr-${process.pid}-${Date.now()}.${ext}`);
  fs.writeFileSync(imgPath, buf);
  try {
    let stdout = "";
    if (process.platform === "win32") {
      stdout = await runWinWorkerOcr(imgPath, timeoutMs);
    } else {
      const script = ensureOcrScript();
      ({ stdout } = await execFileAsync(
        "swift",
        [script, imgPath],
        { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 },
      ));
    }
    const raw = String(stdout || "").trim();
    if (!raw || raw === "null") return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  } finally {
    try { fs.unlinkSync(imgPath); } catch {}
  }
}

function warmupOcrWorker() {
  if (process.platform !== "win32") return;
  try {
    ensureWinWorker()
      .then(() => {
        clearTimeout(_winIdleTimer);
        _winIdleTimer = setTimeout(closeOcrWorker, 480000);
        _winIdleTimer.unref?.();
      })
      .catch(() => {});
  } catch {}
}

module.exports = {
  parseDirectTextClick,
  normalizeOcrText,
  findTextMatch,
  recognizeScreenText,
  warmupOcrWorker,
  closeOcrWorker,
};
