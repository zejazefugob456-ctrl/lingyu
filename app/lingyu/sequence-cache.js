// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Self-healing multi-step workflow memory (2-8 steps).
// Reuses ActionCache's in-memory frame ring buffer (zero extra RAM).

const { readFileSync, writeFile, writeFileSync, rename, renameSync, mkdirSync } = require("node:fs");
const { dirname } = require("node:path");
const { samplePatch, comparePatch, normalize } = require("./action-cache");
const { resolveSemanticAnchor } = require("./semantic-radar");

const MAX_SEQUENCES = 100;
const MIN_STEPS = 2;
const MAX_STEPS = 16;
const MAX_CONSECUTIVE_FAILS = 2;
const CLICK_ACTIONS = new Set(["click", "double_click", "right_click"]);
const SAFE_ACTIONS = new Set(["click", "double_click", "right_click", "press", "open", "scroll"]);
const HIGH_RISK_RE =
  /(?:支付|付款|付钱|买单|下单|购买|结账|结算|转账|汇款|提现|充值|发红包|打赏|删掉|删除|清空|移除|卸载|格式化|注销|退出登录|解绑|改密码|重置|提交订单|确认支付|发送|发给|发消息|发邮件|发微信|发朋友圈|回复|pay|purchase|checkout|buy|transfer|delete|remove|uninstall|format|send|submit)/i;

function normalizeSeqKey(text) {
  if (typeof text !== "string") return "";
  if (HIGH_RISK_RE.test(text)) return "";
  // Reuse ActionCache normalize (handles polite fillers, dynamic cards, ambiguous words, and open/launch)
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[\s,.!?;:'"`，。！？；：、‘’“”（）()【】\[\]]+/g, "")
    .replace(/^(?:好的|嗯|帮我|请你?|给我|麻烦)+/, "")
    .replace(/(?:一下|吧|呀|啊|呢|好吗|可以吗)+$/, "")
    .trim();
  if (clean.length < 3 || clean.length > 40) return "";
  if (HIGH_RISK_RE.test(clean)) return "";
  // Reject dynamic card/game-target phrases via ActionCache normalize (unless starts with 打开/进入/进)
  const stripped = clean.replace(/^(?:打开|进入|进)/, "");
  if (stripped.length >= 2 && normalize(stripped) === "") return "";
  return clean;
}

function describeStep(act) {
  if (!act) return "";
  if (act.action === "open") return `打开${act.text}`;
  if (act.action === "press") return `按${act.text}`;
  if (act.action === "scroll") return act.dy > 0 ? "向下滚动" : "向上滚动";
  if (act.action === "double_click") return `双击(${act.x},${act.y})`;
  if (act.action === "right_click") return `右键(${act.x},${act.y})`;
  return `点击(${act.x},${act.y})`;
}

class SequenceCache {
  constructor(filePath, actionCache) {
    this.filePath = filePath;
    this.actionCache = actionCache;
    this.entries = new Map(); // key -> { key, steps, fails, hits, ts }
    this._saveTimer = null;
    this._load();
  }
  _load() {
    if (!this.filePath) return;
    try {
      const raw = JSON.parse(readFileSync(this.filePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      for (const [k, v] of Object.entries(raw)) {
        if (!v || !Array.isArray(v.steps) || v.steps.length < MIN_STEPS || v.steps.length > MAX_STEPS) continue;
        const steps = [];
        let ok = true;
        for (const s of v.steps) {
          if (!s?.act || !SAFE_ACTIONS.has(s.act.action)) { ok = false; break; }
          const item = {
            act: s.act,
            maxWaitMs: Math.min(1200, Math.max(450, Number(s.maxWaitMs) || 700)),
            patch: typeof s.patch === "string" ? s.patch : null,
            buf: typeof s.patch === "string" ? Buffer.from(s.patch, "base64") : null,
            anchor: s.anchor && typeof s.anchor.name === "string" ? { name: s.anchor.name, role: s.anchor.role || "Control" } : null,
          };
          if (CLICK_ACTIONS.has(s.act.action) && (!item.buf || item.buf.length !== 256)) { ok = false; break; }
          steps.push(item);
        }
        if (ok) this.entries.set(k, { key: k, steps, fails: v.fails || 0, hits: v.hits || 0, ts: v.ts || Date.now() });
      }
    } catch {}
  }
  _serialize() {
    const obj = {};
    for (const [k, v] of this.entries) {
      obj[k] = {
        steps: v.steps.map(({ act, maxWaitMs, patch, anchor }) => ({
          act,
          maxWaitMs,
          ...(patch ? { patch } : {}),
          ...(anchor ? { anchor } : {}),
        })),
        fails: v.fails || 0,
        hits: v.hits || 0,
        ts: v.ts || Date.now(),
      };
    }
    return JSON.stringify(obj);
  }
  _scheduleSave() {
    if (!this.filePath) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      try {
        mkdirSync(dirname(this.filePath), { recursive: true });
        const tmp = this.filePath + ".tmp";
        writeFile(tmp, this._serialize(), (err) => {
          if (!err) rename(tmp, this.filePath, () => {});
        });
      } catch {}
    }, 500);
  }
  flush() {
    if (!this._saveTimer || !this.filePath) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const tmp = this.filePath + ".tmp";
      writeFileSync(tmp, this._serialize());
      renameSync(tmp, this.filePath);
    } catch {}
  }
  verifyStep(step, frameUrl, semanticSnap = null) {
    if (!step?.buf && !step?.anchor) return true; // non-click step (open/press/scroll)
    if (step.buf) {
      const frame = this.actionCache?._getFrame(frameUrl);
      if (frame) {
        const cur = samplePatch(frame.bitmap, frame.width, frame.height, step.act.x, step.act.y);
        if (comparePatch(cur, step.buf).ok) return true;
      }
    }
    // Cross-layout Neuro-Symbolic self-healing: even if window moved/resized/dark-mode toggled,
    // resolve the exact live UIA control by its saved semantic anchor!
    if (step.anchor && semanticSnap) {
      const healed = resolveSemanticAnchor(step.anchor, semanticSnap);
      if (healed) {
        step._healedAct = { ...step.act, x: healed.x, y: healed.y };
        return true;
      }
    }
    return false;
  }
  hasKey(text) {
    const key = normalizeSeqKey(text);
    return Boolean(key && this.entries.has(key));
  }
  // Instant (~0.2 ms) Step-0 gate: checks pixel patch first, then live Semantic Anchor fallback.
  match(text, frameUrl, semanticSnap = null) {
    const key = normalizeSeqKey(text);
    if (!key) return null;
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (!this.verifyStep(entry.steps[0], frameUrl, semanticSnap)) return null;
    return entry;
  }
  remember(text, recordedSteps) {
    if (!Array.isArray(recordedSteps) || recordedSteps.length < MIN_STEPS || recordedSteps.length > MAX_STEPS) return false;
    const key = normalizeSeqKey(text);
    if (!key) return false;

    const cleanSteps = [];
    const seenClicks = [];
    for (const r of recordedSteps) {
      const act = r?.act;
      if (!act || !SAFE_ACTIONS.has(act.action)) return false;
      const copyAct = { action: act.action };
      if (act.text != null) copyAct.text = act.text;
      if (act.dy != null) copyAct.dy = act.dy;
      let patch = null;
      let buf = null;
      if (CLICK_ACTIONS.has(act.action)) {
        if (!Number.isFinite(act.x) || !Number.isFinite(act.y)) return false;
        copyAct.x = Math.round(act.x);
        copyAct.y = Math.round(act.y);
        // Reject detour/toggle sequences that click the same coordinate twice
        if (seenClicks.some((p) => Math.hypot(p.x - copyAct.x, p.y - copyAct.y) <= 20)) return false;
        seenClicks.push({ x: copyAct.x, y: copyAct.y });
        const frame = this.actionCache?._getFrame(r.frameUrl);
        if (!frame) return false;
        const p = samplePatch(frame.bitmap, frame.width, frame.height, copyAct.x, copyAct.y);
        if (!p) return false;
        buf = Buffer.from(p);
        patch = buf.toString("base64");
      }
      const elapsed = Number(r.elapsedMs) || 400;
      const maxWaitMs = Math.min(1200, Math.max(450, Math.round(elapsed * 1.8)));
      const anchor = r.anchor && typeof r.anchor.name === "string"
        ? { name: String(r.anchor.name).slice(0, 48), role: String(r.anchor.role || "Control") }
        : null;
      cleanSteps.push({ act: copyAct, maxWaitMs, patch, buf, anchor });
    }
    // Require at least 1 click step with a visual anchor so we don't blindly replay pure blind key/open chains
    if (!seenClicks.length) return false;

    this.entries.delete(key);
    this.entries.set(key, { key, steps: cleanSteps, fails: 0, hits: 0, ts: Date.now() });
    while (this.entries.size > MAX_SEQUENCES) {
      this.entries.delete(this.entries.keys().next().value);
    }
    this._scheduleSave();
    return true;
  }
  report(key, ok) {
    const entry = this.entries.get(key);
    if (!entry) return;
    if (ok) {
      entry.fails = 0;
      entry.hits = (entry.hits || 0) + 1;
      entry.ts = Date.now();
      this.entries.delete(key);
      this.entries.set(key, entry);
    } else {
      entry.fails = (entry.fails || 0) + 1;
      if (entry.fails >= MAX_CONSECUTIVE_FAILS) {
        this.entries.delete(key);
      }
    }
    this._scheduleSave();
  }
  stats() {
    return { sequences: this.entries.size };
  }
  list() {
    return [...this.entries.values()].map((v) => ({
      key: v.key,
      steps: v.steps.length,
      hits: v.hits || 0,
      ts: v.ts || 0,
    }));
  }
  clear() {
    this.entries.clear();
    this._scheduleSave();
  }
}

module.exports = { SequenceCache, normalizeSeqKey, describeStep };
