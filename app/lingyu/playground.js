// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Playground Engine (v1.8.0):
// 1. Voice Personas (instant personality switcher, 0ms overhead)
// 2. Natural-Language Voice Scheduled Automation ("5秒后老板键", "3分钟后提醒我喝水")
// 3. Combo Streak & Achievement Badges (local-only, zero telemetry)

const fs = require("node:fs");
const path = require("node:path");

const PERSONAS = [
  {
    id: "minimal",
    name: "极简模式",
    icon: "⚡",
    aliases: ["默认", "极简", "正常", "默认人格"],
    greeting: "已切回极简模式。",
    prompt: "",
  },
  {
    id: "butler",
    name: "毒舌管家",
    icon: "🧐",
    aliases: ["毒舌", "管家", "傲娇管家"],
    greeting: "行吧，本管家已上线，有话快说。",
    prompt: "人设风格：毒舌傲娇英伦管家。回答保持极简（≤14字），略带优雅吐槽但高效完成任务。",
  },
  {
    id: "dongbei",
    name: "东北老铁",
    icon: "🥟",
    aliases: ["东北", "老铁", "东北话"],
    greeting: "得嘞老铁，整起！有啥事儿直接吱声！",
    prompt: "人设风格：热情豪爽的东北老铁。回答保持极简（≤14字），带点东北味儿（如妥妥的、整好了、老铁）。",
  },
  {
    id: "cyber",
    name: "赛博黑客",
    icon: "🕶️",
    aliases: ["赛博", "黑客", "贾维斯", "jarvis"],
    greeting: "神经链路已同步，指令就绪。",
    prompt: "人设风格：冷静酷炫的赛博 AI 指挥官（类似贾维斯）。回答极简（≤14字），带科技感术语。",
  },
  {
    id: "gentle",
    name: "温柔御姐",
    icon: "🌙",
    aliases: ["温柔", "御姐", "贴心"],
    greeting: "我在呢，随时听你吩咐～",
    prompt: "人设风格：温柔体贴、从容优雅的御姐助手。回答简短暖心（≤14字）。",
  },
  {
    id: "gamer",
    name: "电竞解说",
    icon: "🎮",
    aliases: ["电竞", "解说", "热血"],
    greeting: "全军出击！这波操作看我的！",
    prompt: "人设风格：激情热血的电竞王牌解说。回答简短带感（≤14字），给足情绪价值。",
  },
];

const SWITCH_PERSONA_RE = /^(?:切换人格|切换人设|换个人格|变成|开启)\s*(.+)$/;
const RESET_PERSONA_RE = /^(?:恢复默认人格|重置人格|关闭人格|恢复默认人设)$/;
const LIST_TIMERS_RE = /^(?:查看定时|查看定时任务|有什么定时|倒计时列表)$/;
const CANCEL_TIMERS_RE = /^(?:取消所有定时|清空定时|取消全部定时|取消倒计时)$/;
const SCHEDULE_CN_RE = /^(\d+(?:\.\d+)?|[零一二两三四五六七八九十百]+)\s*(秒钟?|分钟?|分|小时|个小时)\s*(?:后|以后|之后)\s*(.+)$/;
const SCHEDULE_EN_RE = /^(?:in\s+)?(\d+(?:\.\d+)?)\s*(sec(?:ond)?s?|min(?:ute)?s?|hours?|hr?s?)\s*(?:later\s+)?(.+)$/i;

function parseCnNumber(raw) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return parseFloat(raw);
  const map = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (raw === "十") return 10;
  if (raw.includes("十")) {
    const [a, b] = raw.split("十");
    const tens = a ? (map[a] ?? 1) : 1;
    const ones = b ? (map[b] ?? 0) : 0;
    return tens * 10 + ones;
  }
  return map[raw] ?? NaN;
}

function findPersona(query) {
  const q = String(query || "").trim().toLowerCase().replace(/[模式人格人设]/g, "");
  if (!q) return null;
  for (const p of PERSONAS) {
    if (p.id === q || p.name.toLowerCase().includes(q)) return p;
    if (p.aliases.some((a) => a.toLowerCase() === q || q.includes(a.toLowerCase()))) return p;
  }
  return null;
}

function parsePersonaCommand(text) {
  const clean = String(text || "").trim().replace(/[。！!.?？]+$/, "");
  if (RESET_PERSONA_RE.test(clean)) return { kind: "set", persona: PERSONAS[0] };
  const m = SWITCH_PERSONA_RE.exec(clean);
  if (!m) return null;
  const p = findPersona(m[1]);
  return p ? { kind: "set", persona: p } : null;
}

function parseScheduleCommand(text) {
  const clean = String(text || "").trim().replace(/[。！!.?？]+$/, "");
  if (LIST_TIMERS_RE.test(clean)) return { kind: "list" };
  if (CANCEL_TIMERS_RE.test(clean)) return { kind: "cancelAll" };

  let amount = NaN;
  let unit = "";
  let actionText = "";

  const cn = SCHEDULE_CN_RE.exec(clean);
  if (cn) {
    amount = parseCnNumber(cn[1]);
    unit = cn[2];
    actionText = cn[3].trim();
  } else {
    const en = SCHEDULE_EN_RE.exec(clean);
    if (en) {
      amount = parseFloat(en[1]);
      unit = en[2].toLowerCase();
      actionText = en[3].trim();
    }
  }
  if (!Number.isFinite(amount) || amount <= 0 || !actionText) return null;

  let mult = 1000;
  if (/^(?:分|min)/i.test(unit)) mult = 60 * 1000;
  else if (/^(?:小时|个小时|h)/i.test(unit)) mult = 3600 * 1000;

  const delayMs = Math.round(amount * mult);
  // Cap at 12 hours to avoid runaway timers
  if (delayMs < 1000 || delayMs > 12 * 3600 * 1000) return null;

  const remindMatch = /^(?:提醒我?|叫我|通知我?|remind(?:\s+me)?\s+(?:to\s+)?)\s*(.+)$/i.exec(actionText);
  const label = delayMs >= 3600000
    ? `${(delayMs / 3600000).toFixed(delayMs % 3600000 ? 1 : 0)}小时`
    : delayMs >= 60000
      ? `${(delayMs / 60000).toFixed(delayMs % 60000 ? 1 : 0)}分钟`
      : `${Math.round(delayMs / 1000)}秒`;

  return {
    kind: "schedule",
    delayMs,
    label,
    isReminder: Boolean(remindMatch),
    actionText: remindMatch ? remindMatch[1].trim() : actionText,
  };
}

class PlaygroundEngine {
  constructor(filePath) {
    this.filePath = filePath;
    this.timers = new Map();
    this.nextTimerId = 1;
    this.state = {
      personaId: "minimal",
      combo: 0,
      maxCombo: 0,
      lastCommandAt: 0,
      bestMs: 0,
      scheduledCount: 0,
      badges: [],
    };
    this.load();
  }

  load() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (data && typeof data === "object") {
          this.state = { ...this.state, ...data };
        }
      }
    } catch {}
  }

  save() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch {}
  }

  persona() {
    return PERSONAS.find((p) => p.id === this.state.personaId) || PERSONAS[0];
  }

  setPersona(idOrQuery) {
    const found = findPersona(idOrQuery) || PERSONAS.find((p) => p.id === idOrQuery);
    if (!found) return null;
    this.state.personaId = found.id;
    if (found.id !== "minimal") this.unlockBadge("🎭 百变戏精");
    this.save();
    return found;
  }

  unlockBadge(name) {
    if (!this.state.badges.includes(name)) {
      this.state.badges.push(name);
    }
  }

  recordAction({ elapsedMs = 0, zeroToken = false, skillCount = 0, voiceprintOn = false } = {}) {
    const now = Date.now();
    if (now - (this.state.lastCommandAt || 0) <= 20000) {
      this.state.combo = (this.state.combo || 0) + 1;
    } else {
      this.state.combo = 1;
    }
    this.state.lastCommandAt = now;
    if (this.state.combo > (this.state.maxCombo || 0)) {
      this.state.maxCombo = this.state.combo;
    }
    if (elapsedMs > 0 && (!this.state.bestMs || elapsedMs < this.state.bestMs)) {
      this.state.bestMs = Math.round(elapsedMs);
    }
    if (zeroToken) this.unlockBadge("⚡ 零延迟闪电侠");
    if (this.state.maxCombo >= 5) this.unlockBadge("🔥 五连击手速王");
    if (skillCount >= 4) this.unlockBadge("🧩 技能工坊大师");
    if (voiceprintOn) this.unlockBadge("🛡️ 声纹特工");
    if (this.state.scheduledCount >= 1) this.unlockBadge("⏰ 时间管理大师");
    this.save();
    return this.summary();
  }

  schedule(parsed, onFire) {
    if (this.timers.size >= 16) throw Error("最多同时运行 16 个定时任务。");
    const id = this.nextTimerId++;
    const fireAt = Date.now() + parsed.delayMs;
    const handle = setTimeout(() => {
      this.timers.delete(id);
      try {
        onFire({ id, ...parsed });
      } catch {}
    }, parsed.delayMs);
    handle.unref?.();
    const entry = {
      id,
      delayMs: parsed.delayMs,
      label: parsed.label,
      isReminder: parsed.isReminder,
      actionText: parsed.actionText,
      fireAt,
      handle,
    };
    this.timers.set(id, entry);
    this.state.scheduledCount = (this.state.scheduledCount || 0) + 1;
    this.unlockBadge("⏰ 时间管理大师");
    this.save();
    return entry;
  }

  listTimers() {
    const now = Date.now();
    return [...this.timers.values()].map((t) => ({
      id: t.id,
      actionText: t.actionText,
      isReminder: t.isReminder,
      remainingSec: Math.max(0, Math.ceil((t.fireAt - now) / 1000)),
    }));
  }

  cancelAllTimers() {
    const count = this.timers.size;
    for (const t of this.timers.values()) clearTimeout(t.handle);
    this.timers.clear();
    return count;
  }

  summary() {
    const p = this.persona();
    return {
      persona: { id: p.id, name: p.name, icon: p.icon },
      personas: PERSONAS.map(({ id, name, icon }) => ({ id, name, icon })),
      combo: this.state.combo || 0,
      maxCombo: this.state.maxCombo || 0,
      bestMs: this.state.bestMs || 0,
      badges: this.state.badges || [],
      activeTimers: this.listTimers(),
    };
  }
}

module.exports = {
  PERSONAS,
  findPersona,
  parsePersonaCommand,
  parseScheduleCommand,
  PlaygroundEngine,
};
