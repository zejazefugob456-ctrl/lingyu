const { quickCommand } = require("./languages");
const { shortcut } = require("./shortcuts");
const { windowsApps, findInstalledApp } = require("./windows-apps");
const folders = ["desktop", "downloads", "documents", "pictures", "videos"];
const programs = {
  calendar: ["Calendar", "outlookcal:"],
  mail: ["Mail", "mailto:"],
  calculator: ["Calculator", "calc.exe"],
  notes: ["Notes", "notepad.exe"],
  files: ["Finder", "explorer.exe"],
  browser: ["Safari", "https://www.google.com"],
  settings: ["System Settings", "ms-settings:"],
  music: ["Music", "spotify:"],
  camera: ["Photo Booth", "microsoft.windows.camera:"],
  spotify: ["Spotify", "spotify:"],
  chrome: ["Google Chrome", "chrome.exe"],
  slack: ["Slack", "slack:"],
  textedit: ["TextEdit", "notepad.exe"],
  notepad: ["TextEdit", "notepad.exe"],
};
const appNames = [...Object.keys(programs), ...folders];
if (process.platform === "win32") appNames.push(...windowsApps);
// Names models often use for the same programs.
const aliases = {
  safari: "browser",
  "web browser": "browser",
  "default browser": "browser",
  "google chrome": "chrome",
  "microsoft edge": "edge",
  "microsoft word": "word",
  "microsoft excel": "excel",
  "microsoft teams": "teams",
  "visual studio code": "vscode",
  "vs code": "vscode",
  finder: "files",
  "file explorer": "files",
  "system settings": "settings",
  "system preferences": "settings",
  "photo booth": "camera",
  "apple music": "music",
  "桌面": "desktop", "下载": "downloads", "下载文件夹": "downloads",
  "文档": "documents", "文档文件夹": "documents", "图片": "pictures", "视频": "videos",
  "计算器": "calculator", "记事本": "notepad", "便签": "notes",
  "设置": "settings", "系统设置": "settings", "浏览器": "chrome",
  "谷歌浏览器": "chrome", "chrome浏览器": "chrome", "edge浏览器": "edge",
  "文件": "files", "资源管理器": "files", "文件资源管理器": "files",
  "日历": "calendar", "邮件": "mail", "相机": "camera",
  "百度": "https://www.baidu.com", "知乎": "https://www.zhihu.com",
  "淘宝": "https://www.taobao.com", "京东": "https://www.jd.com",
  "微博": "https://weibo.com", "小红书": "https://www.xiaohongshu.com",
  "豆瓣": "https://www.douban.com", "github": "https://github.com",
  "谷歌": "https://www.google.com", "google": "https://www.google.com",
  "youtube": "https://www.youtube.com", "油管": "https://www.youtube.com",
};
// "Chrome", "Google Chrome.app" and "Safari" mean listed programs.
function appName(text) {
  const name = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\.app$/, "");
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}
// Every desktop driver accepts these chords.
const chordPattern =
  "(?:(?:primary|ctrl|alt|shift|meta)\\s*\\+\\s*){0,4}(?:[a-z0-9,./=[\\]-]|space|enter|tab|escape|backspace|delete|home|end|left|right|up|down|pageup|pagedown|f[1-9]|f1[0-2])";
const chordOnly = new RegExp("^" + chordPattern + "$", "i");
// Models and people spell the same keys many ways. Map every alias onto a
// canonical chord the drivers and chordPattern already accept.
const aliasKeys = {
  control: "ctrl",
  ctl: "ctrl",
  cmd: "primary",
  command: "primary",
  win: "meta",
  windows: "meta",
  super: "meta",
  os: "meta",
  gui: "meta",
  option: "alt",
  opt: "alt",
  return: "enter",
  cr: "enter",
  esc: "escape",
  del: "delete",
  bs: "backspace",
  spacebar: "space",
  "space bar": "space",
  arrowup: "up",
  arrow_up: "up",
  "arrow up": "up",
  arrowdown: "down",
  arrow_down: "down",
  "arrow down": "down",
  arrowleft: "left",
  arrow_left: "left",
  "arrow left": "left",
  arrowright: "right",
  arrow_right: "right",
  "arrow right": "right",
  pgup: "pageup",
  page_up: "pageup",
  "page up": "pageup",
  prior: "pageup",
  pgdn: "pagedown",
  page_down: "pagedown",
  "page down": "pagedown",
  next: "pagedown",
  equal: "=",
  equals: "=",
  minus: "-",
  dash: "-",
  hyphen: "-",
  comma: ",",
  period: ".",
  dot: ".",
  slash: "/",
  forwardslash: "/",
  bracketleft: "[",
  leftbracket: "[",
  bracketright: "]",
  rightbracket: "]",
};
// Empty components stay in the result so chordOnly and the drivers reject
// "+delete", "ctrl++a" and "ctrl+enter+" instead of dropping them. A literal
// plus stays unsupported: unshifted "=" types "=" on a US layout.
function normalizeShortcut(value) {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split("+")
    .map((part) => (Object.hasOwn(aliasKeys, part) ? aliasKeys[part] : part))
    .join("+");
}

// Workflows also accept these prefixes but their values are case-sensitive.
function withoutCommandPrefix(input) {
  return input
    .replace(/^(?:hey,?\s+)?open\s*sky,?\s+/i, "")
    .replace(/^(?:please,?\s+)?(?:can|could)\s+you\s+/i, "")
    .replace(/^please,?\s+/i, "");
}
function spoken(input) {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .trim()
    .replace(/\s+/g, " ");
  return withoutCommandPrefix(text).replace(/,? please$/, "");
}
const chineseCommands = (language = "auto") =>
  ["auto", "zh", "zh-Hans", "zh-Hant"].includes(language);
const arrows = { 左: "left", 右: "right", 上: "up", 下: "down" };

function local(input, language, platform = process.platform) {
  const typed = /^type ([\s\S]+)$/i.exec(input.trimStart());
  if (typed && typed[1].trim()) return { action: "type", text: typed[1] };
  const label = /^label ([\s\S]+)$/i.exec(input.trim());
  if (label) return { action: "label", text: label[1], x: 500, y: 400 };
  if (chineseCommands(language)) {
    if (
      /^(?:打开|打開|开启|開啟) *(?:Google +)?Chrome[。！.!]?$/i.test(
        input.trim(),
      )
    )
      return { action: "open", text: "chrome" };
    const arrow = /^按下?向([左右上下])[键鍵][。！.!]?$/.exec(input.trim());
    if (arrow) return { action: "press", text: arrows[arrow[1]] };
    const clean = input.trim().replace(/[。！？.!,，]+$/g, "");
    const zhOpen = /^(?:好的[,，]?|嗯[,，]?|帮我|请你?|给我|麻烦)?(?:打开|打開|开启|開啟|启动|啟動|运行|運行|点开|进一下|进入)\s*(.+)$/.exec(clean);
    if (zhOpen && zhOpen[1] && !/[并给再]|然后/.test(zhOpen[1])) {
      let rawT = zhOpen[1].replace(/一下/g, "").replace(/(?:吧|呀|啊|呢)+$/, "").trim();
      const desktopOnly = /^(?:桌面[上里]?的?|桌面上|桌面里)/.test(rawT);
      rawT = rawT.replace(/^(?:桌面[上里]?的?|那个|这个)+/, "").trim();
      if (rawT && (rawT === "控制面板" || rawT === "控制面板应用" || !/(?:的|里面|中|里)/.test(rawT))) {
        const target = appName(rawT.replace(/(?:文件夹|文档|文件|压缩包|图片|软件|应用|程序|图标)+$/, "").trim());
        if (!desktopOnly && (appNames.includes(target) || /^https?:\/\/[^\s]+$/i.test(target))) return { action: "open", text: target };
        const found = findInstalledApp(target || rawT, { desktopOnly });
        if (found) return { action: "open", text: found.name };
      }
    }
    const zhQuick = {
      "向下滚动": { action: "scroll", dy: 500 }, "往下滚": { action: "scroll", dy: 500 }, "往下滚动": { action: "scroll", dy: 500 }, "下滑": { action: "scroll", dy: 500 }, "往下翻": { action: "scroll", dy: 500 }, "向下翻": { action: "scroll", dy: 500 }, "下拉": { action: "scroll", dy: 500 },
      "向上滚动": { action: "scroll", dy: -500 }, "往上滚": { action: "scroll", dy: -500 }, "往上滚动": { action: "scroll", dy: -500 }, "上滑": { action: "scroll", dy: -500 }, "往上翻": { action: "scroll", dy: -500 }, "向上翻": { action: "scroll", dy: -500 }, "上拉": { action: "scroll", dy: -500 },
      "复制": { action: "press", text: "primary+c" }, "粘贴": { action: "press", text: "primary+v" }, "剪切": { action: "press", text: "primary+x" },
      "全选": { action: "press", text: "primary+a" }, "撤销": { action: "press", text: "primary+z" }, "撤回": { action: "press", text: "primary+z" }, "重做": { action: "press", text: "primary+y" },
      "保存": { action: "press", text: "primary+s" }, "查找": { action: "press", text: "primary+f" },
      "恢复标签页": { action: "press", text: "ctrl+shift+t" },
      "下一个标签页": { action: "press", text: "ctrl+tab" }, "上一个标签页": { action: "press", text: "ctrl+shift+tab" },
      "切回去": { action: "press", text: "alt+tab" }, "上一个窗口": { action: "press", text: "alt+tab" },
      "放大": { action: "press", text: "primary+=" }, "缩小": { action: "press", text: "primary+-" }, "重置缩放": { action: "press", text: "primary+0" },
      "翻到底": { action: "press", text: "end" }, "滚到底": { action: "press", text: "end" },
      "翻到顶": { action: "press", text: "home" }, "滚到顶": { action: "press", text: "home" },
      "关闭标签页": { action: "press", text: "primary+w" }, "关掉标签页": { action: "press", text: "primary+w" },
      "新建标签页": { action: "press", text: "primary+t" },
      "返回桌面": { action: "press", text: "meta+d" }, "显示桌面": { action: "press", text: "meta+d" }, "回到桌面": { action: "press", text: "meta+d" },
      "切换窗口": { action: "press", text: "alt+tab" },
      "回车": { action: "press", text: "enter" }, "按回车": { action: "press", text: "enter" },
      "返回": { action: "press", text: "alt+left" }, "后退": { action: "press", text: "alt+left" }, "前进": { action: "press", text: "alt+right" },
      "关闭窗口": { action: "press", text: "alt+f4" }, "关掉窗口": { action: "press", text: "alt+f4" },
      "全屏": { action: "press", text: "f11" }, "退出全屏": { action: "press", text: "f11" },
      "刷新": { action: "press", text: "f5" }, "刷新页面": { action: "press", text: "f5" },
      "最大化": { action: "press", text: "meta+up" }, "窗口最大化": { action: "press", text: "meta+up" },
      "最小化": { action: "press", text: "meta+down" }, "窗口最小化": { action: "press", text: "meta+down" },
      "回到顶部": { action: "press", text: "home" }, "到底部": { action: "press", text: "end" },
    };
    const quickKey = clean
      .replace(/^(?:好的[,，]?|嗯[,，]?|帮我|请你?|给我|麻烦|把当前|当前|把|这个)+/, "")
      .replace(/(?:一下|吧|呀|啊|一点|一些|好吗|可以吗|呢)+$/, "")
      .trim();
    if (Object.hasOwn(zhQuick, clean)) return zhQuick[clean];
    if (quickKey && Object.hasOwn(zhQuick, quickKey)) return zhQuick[quickKey];
  }
  const text = spoken(input);
  // "Open up Safari", "open the calculator app" and "open my pictures folder".
  const open =
    /^open (?:up )?(?:(?:my|the) )?([a-z ]+?)(?: (app|folder))?$/.exec(text);
  if (open) {
    const name = appName(open[1]);
    const kind = open[2];
    if (
      (kind !== "app" && folders.includes(name)) ||
      (kind !== "folder" &&
        (Object.hasOwn(programs, name) ||
          (platform === "win32" && windowsApps.includes(name))))
    )
      return { action: "open", text: name };
  }
  const step = shortcut(text, platform);
  if (step) return step;
  // Keep punctuation keys (press primary+.) intact and accept key aliases.
  // Normalize and validate each candidate in order: the raw text, then
  // prefixes stripped with the literal period kept, then the spoken form.
  // An invalid candidate falls through, so negations and added actions that
  // merely contain "press ..." stay rejected.
  const key = /^press ([\s\S]+)$/i;
  const spaced = input.trim().replace(/\s+/g, " ");
  for (const candidate of [input.trim(), withoutCommandPrefix(spaced), text]) {
    const chord = key.exec(candidate);
    if (!chord) continue;
    const press = normalizeShortcut(chord[1]);
    if (chordOnly.test(press)) return { action: "press", text: press };
  }
  if (text === "click") return { action: "click" };
  const record = /^record (\d+)(?: seconds?)?$/.exec(text);
  if (record) return { action: "record", seconds: +record[1] };
  return quickCommand(input, language);
}

// Resolve a short follow-up only after a successful local scroll. Never infer
// clicks, target coordinates, or a direction from a model's previous actions.
class LocalCommands {
  constructor(now = () => performance.now()) {
    this.now = now;
  }
  reset() {
    this.previous = null;
  }
  match(input, language = "auto") {
    const previous = this.previous;
    this.reset();
    if (
      previous &&
      this.now() - previous.at < 15000 &&
      (/^(?:a little more|a bit more|scroll a little more)$/.test(
        spoken(input),
      ) ||
        (chineseCommands(language) &&
          /^(?:再滚动一点|再滾動一點|再捲動一點)[。！？.!?]?$/.test(
            input.trim(),
          )))
    )
      return { action: "scroll", dy: previous.direction * 200 };
    return local(input, language);
  }
  completed(step) {
    if (step.action === "scroll" && step.dy)
      this.previous = { at: this.now(), direction: Math.sign(step.dy) };
  }
}
const actions = [
  "open",
  "move",
  "click",
  "double_click",
  "right_click",
  "drag",
  "scroll",
  "press",
  "type",
  "label",
  "box",
  "line",
  "copy_region",
  "record",
  "wait",
];
const { effects } = require("./controls/cost");
const number = { type: "number", minimum: 0, maximum: 1000 };
const maxSteps = 12;
const tool = {
  type: "function",
  name: "desktop",
  description: `Perform 1–${maxSteps} ordered actions per call, including waits. All positions and dimensions use 0 to 1000 on each axis. Inspect the new screen before the next batch.`,
  parameters: {
    type: "object",
    required: ["steps"],
    properties: {
      steps: {
        type: "array",
        minItems: 1,
        maxItems: maxSteps,
        items: {
          type: "object",
          required: ["action", "effect"],
          properties: {
            action: { type: "string", enum: actions },
            x: number,
            y: number,
            to_x: number,
            to_y: number,
            w: number,
            h: number,
            text: {
              type: "string",
              description:
                "Literal typing, label, shortcut or any installed app/folder name (e.g. 网易云音乐, 微信, QQ, Steam, 哔哩哔哩, 抖音, 百度网盘, WPS Office, Chrome, Edge, " +
                appNames.join(", ") + ").",
            },
            dy: {
              type: "integer",
              description: "Scroll amount. Positive down.",
            },
            seconds: {
              type: "number",
              description: "Recording length, 1–15 seconds",
            },
            hold_ms: {
              type: "integer",
              description:
                "Optional stationary press-and-hold duration in ms (40–2500) for click (e.g. QQ 2D Billiards power-bar charge: 240 light, 460 medium, 760 hard).",
            },
            effect: {
              type: "string",
              enum: effects,
              description:
                "What this step itself causes. pay: buys, books or orders. delete: removes anything. send: sends, posts, publishes or shares. move: moves or renames files. run: runs a command. agree: accepts terms, installs or grants access. Otherwise none. Opensky asks the person first.",
            },
          },
        },
      },
      final: {
        type: "boolean",
        description:
          "Set true ONLY when this batch completes the ENTIRE user request and no further steps are needed if it succeeds.",
      },
      summary: {
        type: "string",
        description:
          "Brief 2-8 word completion reply when final is true.",
      },
    },
  },
};
function validate(steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > maxSteps)
    throw Error(`Expected 1–${maxSteps} actions`);
  for (const s of steps) {
    if (!s || !actions.includes(s.action)) throw Error("Unsupported action");
    const { action: a, x, y, w, h } = s;
    if (
      ["open", "type", "press", "label"].includes(a) &&
      (typeof s.text !== "string" || !s.text || s.text.length > 5000)
    )
      throw Error("Invalid text");
    if (a === "open") {
      const name = appName(s.text);
      if (/^https?:\/\/[^\s]+$/i.test(name)) {
        s.text = name;
      } else if (appNames.includes(name)) {
        s.text = name;
      } else {
        const found = findInstalledApp(s.text);
        if (!found) throw Error("Unsupported app");
        s.text = found.name;
      }
    }
    if (a === "press") {
      s.text = normalizeShortcut(s.text);
      if (!chordOnly.test(s.text)) throw Error("Unsupported shortcut");
    }
    if (a === "scroll" && (!Number.isInteger(s.dy) || Math.abs(s.dy) > 3000))
      throw Error("Invalid scroll amount");
    if (
      a === "record" &&
      (!Number.isInteger(s.seconds) || s.seconds < 1 || s.seconds > 15)
    )
      throw Error("Record 1–15 seconds");
    if (
      s.hold_ms != null &&
      (!Number.isInteger(s.hold_ms) || s.hold_ms < 0 || s.hold_ms > 3000)
    )
      throw Error("Invalid hold duration");
    if (
      ["move", "drag", "label", "line", "box", "copy_region"].includes(a) ||
      x != null ||
      y != null
    ) {
      if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000))
        throw Error("Invalid position");
    }
    if (a === "drag") {
      if (![s.to_x, s.to_y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000))
        throw Error("Invalid drag destination");
    }
    if (
      ["box", "line", "copy_region"].includes(a) &&
      (![w, h].every((n) => Number.isFinite(n) && n > 0) ||
        x + w > 1000 ||
        y + h > 1000)
    )
      throw Error("Invalid region");
  }
  return steps;
}
module.exports = {
  chineseCommands,
  spoken,
  withoutCommandPrefix,
  local,
  normalizeShortcut,
  LocalCommands,
  programs,
  folders,
  validate,
  tool,
  maxSteps,
};
