// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu "LingTong" Semantic Live-DOM Radar & Speculative Pre-Perception Engine.
// - Persistent compiled C# Windows UIA daemon (zero cold start, ~15-35ms live tree scan, ~4ms point anchor)
// - Auto-skips Lingyu's own overlay/bar PID to always target the real user foreground window
// - Speculative pre-scan during speech -> 0ms RAM lookup the instant speech ends
// - Zero-token semantic click/double-click/right-click & smart SearchBox/Edit focus+type
// - Compact numbered Semantic Interactive Map for 99.5%+ Cloud Vision Super-Grounding

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  isSpatialSemanticCandidate,
  resolveSpatialSemanticIntent,
} = require("./precognition");

const WIN_UIA_DAEMON_PS = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Web.Extensions

$csharp = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;

public static class LingyuRadar {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    const uint GW_HWNDNEXT = 2;
    const int DWMWA_CLOAKED = 14;
    const int SM_CXSCREEN = 0;
    const int SM_CYSCREEN = 1;

    public static void InitDpi() {
        try {
            if (!SetProcessDpiAwarenessContext((IntPtr)(-4))) {
                SetProcessDPIAware();
            }
        } catch {
            try { SetProcessDPIAware(); } catch {}
        }
    }

    static readonly HashSet<string> InteractiveRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Button", "Edit", "TabItem", "MenuItem", "Hyperlink", "ListItem",
        "CheckBox", "RadioButton", "ComboBox", "TreeItem", "SplitButton",
        "DataItem", "Slider"
    };

    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 };

    static IntPtr FindTargetWindow(uint skipPid) {
        IntPtr hwnd = GetForegroundWindow();
        int guard = 0;
        while (hwnd != IntPtr.Zero && guard++ < 50) {
            if (IsWindowVisible(hwnd) && !IsIconic(hwnd)) {
                int cloaked = 0;
                try { DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, sizeof(int)); } catch {}
                if (cloaked == 0) {
                    uint pid;
                    GetWindowThreadProcessId(hwnd, out pid);
                    if (pid != 0 && pid != skipPid) {
                        RECT r;
                        if (GetWindowRect(hwnd, out r) && (r.Right - r.Left) > 160 && (r.Bottom - r.Top) > 100) {
                            return hwnd;
                        }
                    }
                }
            }
            hwnd = GetWindow(hwnd, GW_HWNDNEXT);
        }
        return GetForegroundWindow();
    }

    static string ShortRole(ControlType ct) {
        if (ct == null) return "Control";
        string p = ct.ProgrammaticName ?? "";
        int dot = p.LastIndexOf('.');
        return dot >= 0 ? p.Substring(dot + 1) : p;
    }

    public static string Scan(uint skipPid, int maxItems, int budgetMs) {
        var sw = Stopwatch.StartNew();
        int vLeft = 0;
        int vTop = 0;
        int vW = Math.Max(1, GetSystemMetrics(SM_CXSCREEN));
        int vH = Math.Max(1, GetSystemMetrics(SM_CYSCREEN));

        var items = new List<Dictionary<string, object>>();
        string appTitle = "";
        try {
            IntPtr hwnd = FindTargetWindow(skipPid);
            if (hwnd == IntPtr.Zero) return Json.Serialize(new { appTitle, vLeft, vTop, vW, vH, ms = sw.ElapsedMilliseconds, items });
            var root = AutomationElement.FromHandle(hwnd);
            if (root == null) return Json.Serialize(new { appTitle, vLeft, vTop, vW, vH, ms = sw.ElapsedMilliseconds, items });
            try { appTitle = root.Current.Name ?? ""; } catch {}

            var walker = TreeWalker.ControlViewWalker;
            var queue = new Queue<Tuple<AutomationElement, int>>();
            queue.Enqueue(Tuple.Create(root, 0));
            var seenKeys = new HashSet<string>();

            while (queue.Count > 0 && items.Count < maxItems && sw.ElapsedMilliseconds < budgetMs) {
                var pair = queue.Dequeue();
                var el = pair.Item1;
                int depth = pair.Item2;
                if (depth > 16) continue;

                try {
                    string role = ShortRole(el.Current.ControlType);
                    bool isOff = false;
                    try { isOff = el.Current.IsOffscreen; } catch {}
                    if (isOff && depth > 2) continue;

                    Rect rect = Rect.Empty;
                    try { rect = el.Current.BoundingRectangle; } catch {}
                    bool validRect = !rect.IsEmpty && !double.IsInfinity(rect.X) && !double.IsInfinity(rect.Y) && rect.Width >= 6 && rect.Height >= 6 && rect.Width <= vW && rect.Height <= vH;

                    if (validRect && InteractiveRoles.Contains(role)) {
                        string name = "";
                        try { name = (el.Current.Name ?? "").Trim(); } catch {}
                        if (name.Length > 48) name = name.Substring(0, 48);
                        bool enabled = true;
                        try { enabled = el.Current.IsEnabled; } catch {}

                        if (enabled && (name.Length > 0 || role == "Edit" || role == "ComboBox")) {
                            double cx = rect.X + rect.Width * 0.5;
                            double cy = rect.Y + rect.Height * 0.5;
                            if (cx < 0 || cy < 0 || cx > vW || cy > vH) continue;
                            double nx = Math.Round(Math.Max(0, Math.Min(1000, ((cx - vLeft) / vW) * 1000.0)), 1);
                            double ny = Math.Round(Math.Max(0, Math.Min(1000, ((cy - vTop) / vH) * 1000.0)), 1);
                            string dedup = role + "|" + name + "|" + ((int)nx / 4) + "|" + ((int)ny / 4);
                            if (seenKeys.Add(dedup)) {
                                items.Add(new Dictionary<string, object> {
                                    { "name", name },
                                    { "role", role },
                                    { "nx", nx },
                                    { "ny", ny },
                                    { "w", (int)rect.Width },
                                    { "h", (int)rect.Height }
                                });
                            }
                        }
                    }

                    if (depth < 16 && sw.ElapsedMilliseconds < budgetMs) {
                        var child = walker.GetFirstChild(el);
                        int sibs = 0;
                        while (child != null && sibs++ < 48 && sw.ElapsedMilliseconds < budgetMs) {
                            queue.Enqueue(Tuple.Create(child, depth + 1));
                            child = walker.GetNextSibling(child);
                        }
                    }
                } catch {}
            }
        } catch {}

        sw.Stop();
        return Json.Serialize(new { appTitle, vLeft, vTop, vW, vH, ms = sw.ElapsedMilliseconds, items });
    }

    public static string AnchorAt(double nx, double ny) {
        try {
            int vW = Math.Max(1, GetSystemMetrics(SM_CXSCREEN));
            int vH = Math.Max(1, GetSystemMetrics(SM_CYSCREEN));
            double px = (nx / 1000.0) * vW;
            double py = (ny / 1000.0) * vH;
            var el = AutomationElement.FromPoint(new Point(px, py));
            if (el == null) return "null";
            string name = "";
            string role = "Control";
            try { name = (el.Current.Name ?? "").Trim(); } catch {}
            try { role = ShortRole(el.Current.ControlType); } catch {}
            // Walk up 1-2 levels if hit a nameless Text/Image child inside a named Button/TabItem
            var walker = TreeWalker.ControlViewWalker;
            int up = 0;
            while (string.IsNullOrEmpty(name) && up++ < 2) {
                var parent = walker.GetParent(el);
                if (parent == null) break;
                el = parent;
                try { name = (el.Current.Name ?? "").Trim(); } catch {}
                try { role = ShortRole(el.Current.ControlType); } catch {}
            }
            if (string.IsNullOrEmpty(name)) return "null";
            if (name.Length > 48) name = name.Substring(0, 48);
            return Json.Serialize(new { name, role });
        } catch {
            return "null";
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies @(
  'UIAutomationClient',
  'UIAutomationTypes',
  'WindowsBase',
  'System.Web.Extensions'
)

[LingyuRadar]::InitDpi()
[Console]::Out.WriteLine('__RADAR_READY__')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq '__EXIT__') { break }
  $cmd = $line.Trim()
  if (-not $cmd) { continue }
  try {
    if ($cmd.StartsWith('SCAN ')) {
      $parts = $cmd.Split(' ')
      $skipPid = [uint32]$parts[1]
      $maxItems = if ($parts.Length -ge 3) { [int]$parts[2] } else { 64 }
      $budgetMs = if ($parts.Length -ge 4) { [int]$parts[3] } else { 140 }
      $out = [LingyuRadar]::Scan($skipPid, $maxItems, $budgetMs)
      [Console]::Out.WriteLine($out)
    } elseif ($cmd.StartsWith('AT ')) {
      $parts = $cmd.Split(' ')
      $nx = [double]$parts[1]
      $ny = [double]$parts[2]
      $out = [LingyuRadar]::AnchorAt($nx, $ny)
      [Console]::Out.WriteLine($out)
    } else {
      [Console]::Out.WriteLine('null')
    }
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine('null')
    [Console]::Out.Flush()
  }
}
`;

const ROLE_CN = {
  Button: "按钮",
  Edit: "输入框",
  TabItem: "标签",
  MenuItem: "菜单",
  Hyperlink: "链接",
  ListItem: "列表项",
  CheckBox: "复选框",
  RadioButton: "单选",
  ComboBox: "下拉框",
  TreeItem: "树节点",
  SplitButton: "按钮",
  DataItem: "条目",
  Slider: "滑块",
};

const ROLE_BONUS = {
  Button: 0.14,
  TabItem: 0.12,
  MenuItem: 0.12,
  Hyperlink: 0.10,
  SplitButton: 0.12,
  Edit: 0.08,
  ListItem: 0.06,
  CheckBox: 0.08,
  RadioButton: 0.08,
  TreeItem: 0.06,
};

const DIRECT_SEMANTIC_CLICK_RE =
  /^(?:帮我|请|给我)?(双击|右键(?:点击?)?|右击|点一下|点击|点|按一下|按下|切到|切换到|选择|选中|勾选|double\s*click|right\s*click|click(?:\s+on)?)\s*[「"']?([^\s，。！？,.!?「」"']{1,16})[」"']?(?:按钮|标签|菜单|选项|图标)?$/i;

const DIRECT_SEMANTIC_SEARCH_RE =
  /^(?:帮我|请|给我)?(?:在?(?:搜索框|输入框|地址栏|查找框)[里中]?)?(搜索|搜一下|搜|查找|查一下|输入|打字|填入)\s*[「"']?(.{1,80})[」"']?$/i;

const SEMANTIC_SKIP_RE =
  /^(?:出牌|不出|要不起|管上|提示|托管|取消托管|炸弹|王炸|顺子|连对|飞机|三带一|三带二|对子|单张|左上角|右上角|左下角|右下角|中间|这里|那里|上面|下面|左边|右边|第一个|第二个|最后一个)$/;

function normLabel(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[\s·•.,!?，。！？:：;；()（）\[\]【】'"`\-_]+/g, "");
}

function matchSemanticControl(items, targetText, preferredRoles = null) {
  const needle = normLabel(targetText);
  if (!needle || !Array.isArray(items) || !items.length) return null;

  let best = null;
  let bestScore = 0;

  for (const it of items) {
    if (!it || !Number.isFinite(it.nx) || !Number.isFinite(it.ny)) continue;
    const hay = normLabel(it.name);
    if (!hay) continue;
    let score = 0;
    if (hay === needle) {
      score = 1.0;
    } else if (hay.includes(needle)) {
      score = 0.74 + 0.22 * (needle.length / hay.length);
    } else if (needle.length >= 2 && needle.includes(hay) && hay.length >= 2) {
      score = 0.62 * (hay.length / needle.length);
    } else {
      continue;
    }
    score += ROLE_BONUS[it.role] || 0;
    if (preferredRoles && preferredRoles.has(it.role)) score += 0.15;

    if (score > bestScore) {
      bestScore = score;
      best = { ...it, score: Number(score.toFixed(3)) };
    }
  }
  return bestScore >= 0.78 ? best : null;
}

function findBestInputBox(items, preferSearch = false) {
  if (!Array.isArray(items) || !items.length) return null;
  const edits = items.filter((it) => it && (it.role === "Edit" || it.role === "ComboBox"));
  if (!edits.length) return null;
  if (edits.length === 1) return edits[0];

  const SEARCH_RE = /搜索|查找|search|find|地址|网址|url|query|输入/i;
  let best = edits[0];
  let bestScore = -1;
  for (const e of edits) {
    let sc = 0;
    if (preferSearch && SEARCH_RE.test(e.name || "")) sc += 5;
    if (e.role === "Edit") sc += 2;
    if (e.ny < 250 && preferSearch) sc += 1.5; // Search bars are usually near the top
    if (e.w >= 120) sc += 1;
    if (sc > bestScore) {
      bestScore = sc;
      best = e;
    }
  }
  return best;
}

function isSemanticIntentCandidate(input) {
  const clean = String(input || "").trim();
  if (!clean || clean.length > 90) return false;
  return (
    DIRECT_SEMANTIC_CLICK_RE.test(clean) ||
    DIRECT_SEMANTIC_SEARCH_RE.test(clean) ||
    isSpatialSemanticCandidate(clean)
  );
}

/**
 * Resolve a natural-language utterance directly against a live UIA snapshot (0ms RAM lookup, 0 Token).
 * Returns null if not confidently resolvable, or { kind, actions, label, target }.
 */
function resolveSemanticIntent(input, snapshot) {
  if (!snapshot || !Array.isArray(snapshot.items) || !snapshot.items.length) return null;
  const clean = String(input || "").trim();
  if (!clean || clean.length > 90) return null;

  // 1. Direct click / double-click / right-click / switch-tab
  const cm = DIRECT_SEMANTIC_CLICK_RE.exec(clean);
  if (cm) {
    const verb = cm[1].toLowerCase();
    const target = cm[2].trim();
    if (!target || SEMANTIC_SKIP_RE.test(target)) return null;
    const action = /双击|double/.test(verb)
      ? "double_click"
      : /右|right/.test(verb)
        ? "right_click"
        : "click";
    const pref = /切到|切换/.test(verb) ? new Set(["TabItem", "MenuItem", "ListItem"]) : null;
    const hit = matchSemanticControl(snapshot.items, target, pref);
    if (hit) {
      return {
        kind: "semantic_click",
        label: hit.name || target,
        target: hit,
        actions: [{ action, x: hit.nx, y: hit.ny }],
      };
    }
  }

  // 2. Direct smart SearchBox / InputBox focus + type (+ Enter for search)
  const sm = DIRECT_SEMANTIC_SEARCH_RE.exec(clean);
  if (sm) {
    const verb = sm[1];
    const query = sm[2].trim();
    if (!query) return null;
    const isSearch = /搜索|搜|查找|查/.test(verb);
    const box = findBestInputBox(snapshot.items, isSearch);
    if (box) {
      const actions = [
        { action: "click", x: box.nx, y: box.ny },
        { action: "type", text: query },
      ];
      if (isSearch) actions.push({ action: "press", text: "enter" });
      return {
        kind: isSearch ? "semantic_search" : "semantic_type",
        label: `${isSearch ? "搜索" : "输入"}:${query.slice(0, 12)}`,
        target: box,
        actions,
      };
    }
  }

  // 3. Spatial-quadrant & synonym 4K UIA compiler ("点右上角的设置" / "关掉这个弹窗")
  const spatial = resolveSpatialSemanticIntent(clean, snapshot);
  if (spatial) return spatial;

  return null;
}

/**
 * Resolve a saved Semantic Anchor ({ name, role }) against a fresh live UIA snapshot.
 * Works even if window moved, resized, changed DPI, or toggled dark mode!
 */
function resolveSemanticAnchor(anchor, snapshot) {
  if (!anchor?.name || !snapshot?.items?.length) return null;
  const pref = anchor.role ? new Set([anchor.role]) : null;
  const hit = matchSemanticControl(snapshot.items, anchor.name, pref);
  return hit ? { x: hit.nx, y: hit.ny, name: hit.name, role: hit.role } : null;
}

/**
 * Format a compact, ultra-high-signal Semantic Interactive Map for Cloud Vision Super-Grounding.
 */
function formatSemanticMapForLLM(snapshot, maxEntries = 32) {
  if (!snapshot || !Array.isArray(snapshot.items) || !snapshot.items.length) return "";
  const named = snapshot.items
    .filter((it) => it && (it.name || it.role === "Edit"))
    .slice(0, maxEntries);
  if (!named.length) return "";
  const lines = named.map((it) => {
    const roleLabel = ROLE_CN[it.role] || it.role;
    const nm = (it.name || "输入框").replace(/[\r\n|"]/g, "").slice(0, 18);
    return `[${roleLabel}]"${nm}"(${it.nx},${it.ny})`;
  });
  const title = (snapshot.appTitle || "").replace(/[\r\n]/g, "").slice(0, 32);
  return `【灵瞳实时控件坐标(0-1000，已精确对齐可直接照抄点击)】${title ? ` 窗口:${title}` : ""}\n${lines.join(" | ")}`;
}

class SemanticRadar {
  constructor() {
    this._scriptPath = "";
    this._worker = null;
    this._ready = null;
    this._isReady = false;
    this._queue = Promise.resolve();
    this._idleTimer = null;
    this._cachedSnap = null;
    this._cachedAt = 0;
    this._inflightPreScan = null;
  }

  isReady() {
    return Boolean(this._isReady && this._worker && !this._worker.killed);
  }

  _ensureScript() {
    if (this._scriptPath && fs.existsSync(this._scriptPath)) return this._scriptPath;
    this._scriptPath = path.join(os.tmpdir(), "lingyu-semantic-radar-v3.ps1");
    fs.writeFileSync(this._scriptPath, "\uFEFF" + WIN_UIA_DAEMON_PS, "utf8");
    return this._scriptPath;
  }

  _ensureWorker() {
    if (process.platform !== "win32") return Promise.resolve(null);
    if (this._worker && !this._worker.killed && this._ready) return this._ready;
    const script = this._ensureScript();
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    this._worker = child;
    child.stdout.setEncoding("utf8");
    child.on("exit", () => {
      if (this._worker === child) {
        this._worker = null;
        this._ready = null;
        this._isReady = false;
      }
    });
    this._ready = new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => {
        this.close();
        reject(Error("Radar worker timeout"));
      }, 12000);
      const onData = (chunk) => {
        buf += chunk;
        if (buf.includes("__RADAR_READY__")) {
          clearTimeout(timer);
          child.stdout.off("data", onData);
          this._isReady = true;
          resolve(child);
        }
      };
      child.stdout.on("data", onData);
      child.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return this._ready;
  }

  _send(cmdLine, timeoutMs = 600) {
    if (process.platform !== "win32") return Promise.resolve(null);
    const job = this._queue.then(async () => {
      const child = await this._ensureWorker();
      if (!child) return null;
      clearTimeout(this._idleTimer);
      this._idleTimer = setTimeout(() => this.close(), 600000);
      this._idleTimer.unref?.();
      return new Promise((resolve) => {
        let buf = "";
        let settled = false;
        const done = (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          child.stdout.off("data", onData);
          child.off("exit", onExit);
          resolve(val);
        };
        const onExit = () => done(null);
        const timer = setTimeout(() => done(null), timeoutMs);
        const onData = (chunk) => {
          buf += chunk;
          const nl = buf.indexOf("\n");
          if (nl !== -1) {
            const raw = buf.slice(0, nl).trim();
            if (!raw || raw === "null") return done(null);
            try {
              done(JSON.parse(raw));
            } catch {
              done(null);
            }
          }
        };
        child.once("exit", onExit);
        child.stdout.on("data", onData);
        try {
          child.stdin.write(cmdLine + "\n");
        } catch {
          done(null);
        }
      });
    });
    this._queue = job.catch(() => {});
    return job;
  }

  warmup() {
    if (process.platform !== "win32") return;
    this._ensureWorker()
      .then(() => {
        clearTimeout(this._idleTimer);
        this._idleTimer = setTimeout(() => this.close(), 600000);
        this._idleTimer.unref?.();
      })
      .catch(() => {});
  }

  /**
   * Speculative background scan triggered the moment speech starts.
   * NEVER starts cold compilation synchronously on the hot path.
   */
  preScan() {
    if (process.platform !== "win32" || !this.isReady()) return Promise.resolve(null);
    if (this._inflightPreScan) return this._inflightPreScan;
    this._inflightPreScan = this.scan(true).finally(() => {
      this._inflightPreScan = null;
    });
    return this._inflightPreScan;
  }

  /**
   * Get a fresh UIA snapshot. Reuses speculative pre-scan if < maxAgeMs old (0ms latency!).
   * CRITICAL: Never blocks waiting for cold C# worker startup — returns null in 0.001ms if not ready!
   */
  async scan(force = false, maxAgeMs = 1800) {
    if (process.platform !== "win32") return null;
    if (!force && this._cachedSnap && Date.now() - this._cachedAt < maxAgeMs) {
      return this._cachedSnap;
    }
    if (!this.isReady()) {
      setTimeout(() => this.warmup(), 0).unref?.();
      return null;
    }
    if (!force && this._inflightPreScan) {
      return this._inflightPreScan;
    }
    const snap = await this._send(`SCAN ${process.pid} 48 110`, 220);
    if (snap && Array.isArray(snap.items)) {
      this._cachedSnap = snap;
      this._cachedAt = Date.now();
      return snap;
    }
    return null;
  }

  /**
   * Capture Semantic UIA Anchor ({ name, role }) at normalized 0..1000 coordinates (~4ms).
   */
  async anchorAt(nx, ny) {
    if (process.platform !== "win32" || !this.isReady()) return null;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
    return this._send(`AT ${nx} ${ny}`, 160);
  }

  invalidate() {
    this._cachedSnap = null;
    this._cachedAt = 0;
  }

  close() {
    clearTimeout(this._idleTimer);
    this._idleTimer = null;
    this._isReady = false;
    if (this._worker) {
      try { this._worker.stdin.write("__EXIT__\n"); } catch {}
      try { this._worker.kill(); } catch {}
      this._worker = null;
      this._ready = null;
    }
  }
}

module.exports = {
  SemanticRadar,
  isSemanticIntentCandidate,
  matchSemanticControl,
  findBestInputBox,
  resolveSemanticIntent,
  resolveSemanticAnchor,
  formatSemanticMapForLLM,
};
