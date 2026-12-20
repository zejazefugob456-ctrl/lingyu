const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { statSync, realpathSync } = require("node:fs");
const { win32: path } = require("node:path");

const office = (exe) => [
  "Microsoft Office/root/Office16/" + exe,
  "Microsoft Office/Office16/" + exe,
];
const apps = {
  edge: {
    label: "Microsoft Edge",
    paths: ["Microsoft/Edge/Application/msedge.exe"],
  },
  word: { label: "Word", paths: office("WINWORD.EXE") },
  excel: { label: "Excel", paths: office("EXCEL.EXE") },
  vscode: {
    label: "VS Code",
    paths: ["Microsoft VS Code/Code.exe"],
    user: "Programs/Microsoft VS Code/Code.exe",
  },
  whatsapp: {
    label: "WhatsApp",
    id: "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App",
  },
  teams: { label: "Teams", id: "MSTeams_8wekyb3d8bbwe!MSTeams" },
};
const windowsApps = Object.freeze(Object.keys(apps));

function isFile(file) {
  try {
    // Do not follow an install directory or executable redirected elsewhere.
    return (
      statSync(file).isFile() &&
      realpathSync.native(file).toLowerCase() === file.toLowerCase()
    );
  } catch {
    return false;
  }
}

let getPackages;
function registered(family) {
  // A size query checks registration for this user without listing their apps.
  getPackages ??= require("koffi")
    .load("kernel32.dll")
    .func(
      "int GetPackagesByPackageFamily(const char16_t *, void *, void *, void *, void *)",
    );
  const count = Buffer.alloc(4);
  const result = getPackages(family, count, null, Buffer.alloc(4), null);
  return result === 122 && count.readUInt32LE() > 0; // ERROR_INSUFFICIENT_BUFFER
}

// No PATH search. Only fixed locations or an exact packaged app ID can launch.
async function openWindowsApp(
  name,
  {
    env = process.env,
    exists = isFile,
    installed = registered,
    run = spawn,
  } = {},
) {
  if (!windowsApps.includes(name)) throw Error("Unsupported app");
  const app = apps[name];
  const candidates = [];
  const add = (root, relative) => {
    if (/^[a-z]:[\\/]/i.test(root) && !root.split(/[\\/]/).includes(".."))
      candidates.push(path.join(root, relative));
  };
  const args = [];
  if (app.id) {
    try {
      if (installed(app.id.split("!")[0])) add(env.SystemRoot, "explorer.exe");
    } catch {
      throw Error("Could not check whether " + app.label + " is installed.");
    }
    args.push("shell:AppsFolder\\" + app.id);
  } else {
    for (const root of new Set([
      env.ProgramFiles,
      env.ProgramW6432,
      env["ProgramFiles(x86)"],
    ]))
      for (const relative of app.paths) add(root, relative);
    if (app.user) add(env.LOCALAPPDATA, app.user);
  }
  const file = candidates.find(exists);
  if (!file)
    throw Error(
      app.label + " was not found in a standard Windows installation.",
    );
  try {
    const child = run(file, args, {
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    await once(child, "spawn");
    child.unref();
  } catch {
    // A spawn error can contain the user's full installation path.
    throw Error("Could not open " + app.label + ".");
  }
}


const { readdirSync, existsSync: _existsSync, watch: _fsWatch } = require("node:fs");
let _scanCache = null, _scanAt = 0, _watchersStarted = false, _watchTimer = null;
const _skipRe = /卸载|uninstall|readme|帮助|help|manual|website|debug|report|手册|使用说明|有哪些新功能|^desktop\.ini$/i;
const _desktopExts = new Set([".lnk", ".url", ".exe", ".txt", ".md", ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".csv", ".zip", ".rar", ".7z", ".png", ".jpg", ".jpeg", ".webp", ".mp4", ".mp3"]);
const _shellSpecials = {
  "此电脑": { name: "此电脑", path: "shell:MyComputerFolder", isShell: true, desktop: true },
  "我的电脑": { name: "此电脑", path: "shell:MyComputerFolder", isShell: true, desktop: true },
  "计算机": { name: "此电脑", path: "shell:MyComputerFolder", isShell: true, desktop: true },
  "this pc": { name: "此电脑", path: "shell:MyComputerFolder", isShell: true, desktop: true },
  "回收站": { name: "回收站", path: "shell:RecycleBinFolder", isShell: true, desktop: true },
  "recycle bin": { name: "回收站", path: "shell:RecycleBinFolder", isShell: true, desktop: true },
};
function _compactKey(s) {
  return s.toLowerCase().replace(/[\s:：\-_·•()（）【】\[\]]+/g, "");
}
function _walkDesktop(dir, out) {
  if (!dir || !_existsSync(dir)) return;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name.startsWith(".") || _skipRe.test(e.name)) continue;
    const full = path.join(dir, e.name);
    let base = "";
    let isDir = false;
    if (e.isDirectory()) {
      base = e.name.trim();
      isDir = true;
    } else {
      const ext = path.extname(e.name).toLowerCase();
      if (!_desktopExts.has(ext)) continue; // skips .bat/.cmd/.ps1/.vbs/.reg/.msi for safety
      base = e.name.slice(0, -ext.length).trim();
    }
    if (!base || _skipRe.test(base)) continue;
    const key = base.toLowerCase();
    // Desktop items always take priority over Start Menu items
    if (!out.has(key) || !out.get(key).desktop) {
      out.set(key, { name: base, path: full, desktop: true, isDir });
    }
  }
}
function _walkLnk(dir, out, depth = 0) {
  if (depth > 3 || !dir || !_existsSync(dir)) return;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { _walkLnk(full, out, depth + 1); continue; }
    if (!e.name.toLowerCase().endsWith(".lnk")) continue;
    const base = e.name.slice(0, -4).trim();
    if (!base || _skipRe.test(base)) continue;
    const key = base.toLowerCase();
    if (!out.has(key)) out.set(key, { name: base, path: full, desktop: false, isDir: false });
  }
}
function _startWatchers(dirs) {
  if (_watchersStarted || process.platform !== "win32") return;
  _watchersStarted = true;
  for (const d of dirs) {
    if (!d || !_existsSync(d)) continue;
    try {
      const w = _fsWatch(d, { persistent: false }, () => {
        clearTimeout(_watchTimer);
        _watchTimer = setTimeout(() => { _scanCache = null; _scanAt = 0; }, 300);
        _watchTimer.unref?.();
      });
      w.on("error", () => {});
    } catch {}
  }
}
function scanInstalledApps() {
  const now = Date.now();
  if (_scanCache && now - _scanAt < 60000) return _scanCache;
  const out = new Map();
  if (process.platform === "win32") {
    const home = process.env.USERPROFILE || "";
    const oneDrive = process.env.OneDrive || process.env.OneDriveConsumer || path.join(home, "OneDrive");
    const desktopDirs = [...new Set([
      path.join(home, "Desktop"),
      path.join(oneDrive, "Desktop"),
      path.join(oneDrive, "桌面"),
      path.join(process.env.PUBLIC || "C:\\Users\\Public", "Desktop"),
    ])];
    for (const d of desktopDirs) _walkDesktop(d, out);
    _startWatchers(desktopDirs);
    const startDirs = [
      path.join(process.env.APPDATA || "", "Microsoft\\Windows\\Start Menu\\Programs"),
      path.join(process.env.ProgramData || "C:\\ProgramData", "Microsoft\\Windows\\Start Menu\\Programs"),
    ];
    for (const d of startDirs) _walkLnk(d, out, 0);
    // Fallback direct executables for top Chinese apps even if Desktop/Start Menu shortcuts were deleted
    const commonFallbacks = [
      ["网易云音乐", ["Netease\\CloudMusic\\cloudmusic.exe", "CloudMusic\\cloudmusic.exe"]],
      ["qq音乐", ["Tencent\\QQMusic\\QQMusic.exe"]],
      ["酷狗音乐", ["KuGou\\KGMusic\\KuGou.exe"]],
      ["微信", ["Tencent\\WeChat\\WeChat.exe", "Tencent\\Weixin\\Weixin.exe"]],
      ["qq", ["Tencent\\QQNT\\QQ.exe", "Tencent\\QQ\\Bin\\QQ.exe"]],
      ["哔哩哔哩", ["bilibili\\哔哩哔哩.exe"]],
    ];
    const roots = [...new Set([
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA,
      "C:\\", "D:\\", "E:\\",
      "D:\\Program Files", "D:\\Program Files (x86)", "E:\\Program Files",
    ].filter(Boolean))];
    for (const [appKey, rels] of commonFallbacks) {
      if (out.has(appKey)) continue;
      for (const r of roots) {
        let hit = "";
        for (const rel of rels) {
          const cand = path.join(r, rel);
          if (_existsSync(cand)) { hit = cand; break; }
        }
        if (hit) {
          out.set(appKey, { name: appKey, path: hit, desktop: false, isDir: false });
          break;
        }
      }
    }
  }
  _scanCache = out;
  _scanAt = now;
  return out;
}
const _zhAliases = {
  "网易": "网易云音乐", "网易云": "网易云音乐", "网抑云": "网易云音乐", "网一云": "网易云音乐", "云音乐": "网易云音乐", "netease": "网易云音乐", "cloudmusic": "网易云音乐",
  "wechat": "微信", "weixin": "微信",
  "b站": "哔哩哔哩", "bilibili": "哔哩哔哩", "小破站": "哔哩哔哩",
  "douyin": "抖音", "tiktok": "抖音",
  "网盘": "百度网盘", "百度云": "百度网盘",
  "quark": "夸克", "wps": "wps office",
  "lol": "英雄联盟", "英雄联盟": "英雄联盟",
  "cs": "counter-strike 2", "cs2": "counter-strike 2", "csgo": "counter-strike 2", "反恐精英": "counter-strike 2",
  "瓦": "无畏契约", "瓦罗兰特": "无畏契约", "valorant": "valorant",
  "cf": "穿越火线", "完美": "完美世界竞技平台", "完美平台": "完美世界竞技平台",
  "clash": "clash verge", "梯子": "clash verge",
  "blender": "blender", "gpuz": "techpowerup gpu-z", "gpu-z": "techpowerup gpu-z",
  "任务管理器": "task manager", "控制面板": "control panel",
  "命令行": "command prompt", "终端": "command prompt", "cmd": "command prompt",
  "powershell": "windows powershell", "设备管理器": "computer management",
  "谷歌浏览器": "google chrome", "chrome浏览器": "google chrome",
  "电脑管家": "腾讯电脑管家", "雷神": "雷神加速器", "迅游": "迅游加速器",
  "小黑盒": "小黑盒", "黑盒": "小黑盒", "黑盒加速器": "小黑盒加速器", "图吧": "图吧工具箱",
  "qq游戏大厅": "qq游戏", "qqgame": "qq游戏", "游戏大厅": "qq游戏",
  "炒股": "同花顺", "股票": "同花顺", "证券": "同花顺", "委托": "委托交易",
  "tt": "tt语音", "梦幻": "梦幻西游", "奥创": "armoury crate",
  "远控": "todesk", "远程": "todesk", "串流": "moonlight",
  "技嘉": "gigabyte control center", "拳头": "riot client", "租号": "gg租号",
  "显卡驱动": "amd software꞉ adrenalin edition",
};
const _sysNoiseRe = /^(?:administrative tools|character map|component services|computer management|dfrgui|disk cleanup|event viewer|iscsi initiator|livecaptions|magnify|memory diagnostics|narrator|odbc |on-screen keyboard|performance monitor|print management|recoverydrive|registry editor|resource monitor|security configuration|services|steps recorder|system configuration|system information|task scheduler|voiceaccess|windows defender|windows media player|windows powershell ise|idle \(|python .* docs|git (?:cmd|gui|release)|fsdt |start couatl|新建 )/i;
function installedAppSummary(limit = 75) {
  const names = [];
  for (const v of scanInstalledApps().values()) {
    if (_sysNoiseRe.test(v.name)) continue;
    names.push(v.name);
    if (names.length >= limit) break;
  }
  return names.join("、");
}
function findInstalledApp(query, { desktopOnly = false } = {}) {
  if (process.platform !== "win32" || typeof query !== "string") return null;
  let q = query
    .trim()
    .toLowerCase()
    .replace(/^(?:桌面[上里]?的?|那个|这个)+/g, "")
    .replace(/\s+/g, " ")
    .replace(/(?:文件夹|文档|文件|压缩包|图片|软件|应用|程序|图标|app|\.exe|\.lnk|\.url)$/i, "")
    .trim();
  if (!q) return null;
  if (Object.hasOwn(_shellSpecials, q)) return _shellSpecials[q];
  if (Object.hasOwn(_zhAliases, q)) q = _zhAliases[q];
  const map = scanInstalledApps();
  const exact = map.get(q);
  if (exact && (!desktopOnly || exact.desktop)) return exact;
  const qc = _compactKey(q);
  if (qc.length < 2) return null;
  let best = null; // { rank, len, v }
  const consider = (rank, len, v) => {
    const deskBonus = v.desktop ? 0.5 : 0;
    const score = rank + deskBonus;
    if (!best || score > best.score || (score === best.score && len < best.len)) {
      best = { score, len, v };
    }
  };
  for (const [k, v] of map) {
    if (desktopOnly && !v.desktop) continue;
    const kc = _compactKey(k);
    if (kc === qc) consider(4, kc.length, v);
    else if (k.startsWith(q) || kc.startsWith(qc)) consider(3, kc.length, v);
    else if ((k.includes(q) || kc.includes(qc)) && (qc.length >= 3 || kc.length <= 10)) consider(2, kc.length, v);
  }
  return best ? best.v : null;
}
module.exports = { windowsApps, openWindowsApp, findInstalledApp, scanInstalledApps, installedAppSummary };
