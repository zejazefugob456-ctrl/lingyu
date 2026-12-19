// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Voice Skill Engine, Compound Command Chainer, Safe Skill Pack Import/Export,
// and Real-Time Zero-Token Telemetry Tracker.

const fs = require("node:fs");
const path = require("node:path");

const ALLOWED_STEP_TYPES = new Set(["command", "open", "hotkey", "wait", "text"]);
const MAX_SKILLS = 80;
const MAX_STEPS_PER_SKILL = 12;

const COMPOUND_SPLIT_RE = /\s*(?:然后|接着|再把|再去|再帮我|然后再|并且|顺便|之后|再(?=(?:打开|关闭|切到|切换|静音|取消静音|刷新|全屏|返回|最小化|最大化|复制|粘贴|撤回|保存|截屏|暂停|播放|调大|调小))|，|,|;|；|\band then\b|\bthen\b)\s*/i;
const CREATE_SKILL_RE = /^(?:新建技能|创建技能|添加技能|记住口令|教灵驭)\s*([^\s:：,，]{1,16})\s*[:：,，\s]\s*(.+)$/;
const DELETE_SKILL_RE = /^(?:删除技能|移除技能|忘掉口令)\s*([^\s]{1,16})$/;
const SELECTION_MAGIC_RE = /^(?:帮我)?(翻译|总结|概括|润色|改写|解释|纠错)(?:一下)?(?:选中的|选中|这段|上面这段|刚才选的)(?:文字|内容|话|代码|句子)?$/;

const DEFAULT_SKILLS = [
  {
    id: "work-mode",
    name: "工作模式",
    aliases: ["开始工作", "上班模式"],
    builtin: true,
    steps: [
      { type: "command", value: "打开浏览器" },
      { type: "wait", ms: 200 },
      { type: "command", value: "打开微信" },
    ],
  },
  {
    id: "boss-key",
    name: "老板键",
    aliases: ["一键隐藏", "紧急切屏"],
    builtin: true,
    steps: [
      { type: "command", value: "静音" },
      { type: "command", value: "返回桌面" },
    ],
  },
  {
    id: "quick-screenshot",
    name: "快速截屏",
    aliases: ["截个图", "区域截图"],
    builtin: true,
    steps: [
      { type: "hotkey", value: process.platform === "darwin" ? "Command+Shift+4" : "Win+Shift+S" },
    ],
  },
];

function normTrigger(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[\s，。！？,.!?、~·“”"'`]+/g, "");
}

function splitCompoundCommand(text) {
  const clean = String(text || "").trim();
  if (!clean || clean.length > 120) return [clean];
  // Never split skill creation commands
  if (CREATE_SKILL_RE.test(clean) || DELETE_SKILL_RE.test(clean)) return [clean];
  const parts = clean
    .split(COMPOUND_SPLIT_RE)
    .map((p) => p.trim().replace(/^[再先并]+(?=(?:打开|关闭|切到|静音|取消静音|刷新|全屏|返回|最小化|最大化|复制|粘贴|撤回|保存|截屏))/, ""))
    .filter((p) => p.length >= 2);
  return parts.length >= 2 && parts.length <= 6 ? parts : [clean];
}

function parseVoiceSkillCommand(text) {
  const clean = String(text || "").trim();
  const createMatch = CREATE_SKILL_RE.exec(clean);
  if (createMatch) {
    const name = createMatch[1].trim();
    const rawBody = createMatch[2].trim();
    const parts = splitCompoundCommand(rawBody);
    const steps = parts.map((p) => ({ type: "command", value: p }));
    return { kind: "create", name, steps };
  }
  const delMatch = DELETE_SKILL_RE.exec(clean);
  if (delMatch) {
    return { kind: "delete", name: delMatch[1].trim() };
  }
  return null;
}

function matchSelectionMagic(text) {
  const clean = String(text || "").trim();
  const m = SELECTION_MAGIC_RE.exec(clean);
  if (!m) return null;
  const verb = m[1];
  const prompts = {
    翻译: "请直接把下面这段文字精准翻译成自然流畅的简体中文（若原本是中文则译为地道英文），只输出译文：",
    总结: "请用 3 条以内极简要点总结下面这段内容的核心信息：",
    概括: "请用一句话精准概括下面这段内容：",
    润色: "请将下面这段文字润色得更专业、清晰、自然，直接输出润色结果：",
    改写: "请将下面这段文字改写得更简洁有力，直接输出改写结果：",
    解释: "请用通俗易懂的中文简明解释下面这段内容或代码的作用：",
    纠错: "请检查并修正下面这段文字中的错别字、语法或逻辑问题，直接输出修正版：",
  };
  return { verb, instruction: prompts[verb] || prompts["总结"] };
}

function sanitizeSkill(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.name || "").trim().slice(0, 24);
  if (!name) return null;
  if (!Array.isArray(raw.steps) || !raw.steps.length) return null;
  const steps = [];
  for (const s of raw.steps.slice(0, MAX_STEPS_PER_SKILL)) {
    if (!s || typeof s !== "object" || !ALLOWED_STEP_TYPES.has(s.type)) continue;
    if (s.type === "wait") {
      const ms = Math.max(50, Math.min(5000, parseInt(s.ms, 10) || 250));
      steps.push({ type: "wait", ms });
    } else {
      const value = String(s.value || "").trim().slice(0, 200);
      if (!value) continue;
      steps.push({ type: s.type, value });
    }
  }
  if (!steps.length) return null;
  const aliases = Array.isArray(raw.aliases)
    ? raw.aliases.map((a) => String(a || "").trim().slice(0, 24)).filter(Boolean).slice(0, 6)
    : [];
  return {
    id: String(raw.id || `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    name,
    aliases,
    builtin: Boolean(raw.builtin),
    uses: Math.max(0, parseInt(raw.uses, 10) || 0),
    steps,
  };
}

class SkillStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.skills = [];
    this.stats = {
      zeroTokenHits: 0,
      tokensSaved: 0,
      totalMsSaved: 0,
      lastHitLabel: "",
      lastHitMs: 0,
    };
    this.load();
  }

  load() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (Array.isArray(data.skills)) {
          this.skills = data.skills.map(sanitizeSkill).filter(Boolean);
        }
        if (data.stats && typeof data.stats === "object") {
          this.stats = { ...this.stats, ...data.stats };
        }
      }
    } catch {
      this.skills = [];
    }
    if (!this.skills.length) {
      this.skills = DEFAULT_SKILLS.map(sanitizeSkill).filter(Boolean);
    }
  }

  save() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ version: 1, skills: this.skills, stats: this.stats }, null, 2),
      { mode: 0o600 },
    );
    fs.renameSync(tmp, this.filePath);
  }

  recordZeroTokenHit(label, elapsedMs = 5, estimatedTokens = 1800) {
    this.stats.zeroTokenHits = (this.stats.zeroTokenHits || 0) + 1;
    this.stats.tokensSaved = (this.stats.tokensSaved || 0) + estimatedTokens;
    this.stats.totalMsSaved = (this.stats.totalMsSaved || 0) + Math.max(0, 1800 - elapsedMs);
    this.stats.lastHitLabel = String(label || "").slice(0, 24);
    this.stats.lastHitMs = Math.max(0, Math.round(elapsedMs));
    try { this.save(); } catch {}
  }

  list() {
    return this.skills.map((s) => ({
      id: s.id,
      name: s.name,
      aliases: s.aliases,
      builtin: s.builtin,
      uses: s.uses || 0,
      steps: s.steps,
    }));
  }

  telemetry() {
    return {
      ...this.stats,
      skillCount: this.skills.length,
    };
  }

  match(text) {
    const key = normTrigger(text);
    if (!key) return null;
    for (const skill of this.skills) {
      if (normTrigger(skill.name) === key) return skill;
      if (skill.aliases.some((a) => normTrigger(a) === key)) return skill;
    }
    return null;
  }

  upsert(rawSkill) {
    const clean = sanitizeSkill(rawSkill);
    if (!clean) throw Error("技能格式无效：至少需要名称和一个有效步骤。");
    const key = normTrigger(clean.name);
    const idx = this.skills.findIndex((s) => normTrigger(s.name) === key || s.id === clean.id);
    if (idx >= 0) {
      this.skills[idx] = { ...clean, id: this.skills[idx].id, uses: this.skills[idx].uses || 0 };
    } else {
      if (this.skills.length >= MAX_SKILLS) throw Error(`最多支持保存 ${MAX_SKILLS} 个语音技能。`);
      this.skills.unshift(clean);
    }
    this.save();
    return clean;
  }

  remove(nameOrId) {
    const key = normTrigger(nameOrId);
    const before = this.skills.length;
    this.skills = this.skills.filter((s) => s.id !== nameOrId && normTrigger(s.name) !== key);
    if (this.skills.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  markUsed(skillId) {
    const found = this.skills.find((s) => s.id === skillId);
    if (found) {
      found.uses = (found.uses || 0) + 1;
      try { this.save(); } catch {}
    }
  }

  exportPack() {
    return JSON.stringify(
      {
        format: "lingyu-skill-pack",
        version: 1,
        exportedAt: new Date().toISOString(),
        skills: this.skills.map(({ name, aliases, steps }) => ({ name, aliases, steps })),
      },
      null,
      2,
    );
  }

  importPack(jsonString) {
    let parsed;
    try {
      parsed = JSON.parse(String(jsonString || ""));
    } catch {
      throw Error("技能包 JSON 格式错误，无法导入。");
    }
    const items = Array.isArray(parsed) ? parsed : parsed?.skills;
    if (!Array.isArray(items) || !items.length) {
      throw Error("技能包中未找到有效技能列表。");
    }
    let imported = 0;
    for (const item of items) {
      const clean = sanitizeSkill({ ...item, builtin: false });
      if (!clean) continue;
      this.upsert(clean);
      imported++;
    }
    if (!imported) throw Error("技能包中的所有步骤均未通过安全校验。");
    return { imported, total: this.skills.length };
  }
}

module.exports = {
  SkillStore,
  splitCompoundCommand,
  parseVoiceSkillCommand,
  matchSelectionMagic,
  sanitizeSkill,
};
