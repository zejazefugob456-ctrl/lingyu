// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Universal Closed-Loop Game Learner (<0.3ms, 0 overhead on non-games):
// Automatically identifies any active game, tracks every executed action's visual outcome
// (effective state advance vs dead/no-op), learns the fastest working controls/hotspots &
// dead zones per game, persists mastery to disk, and feeds compact self-calibration back
// to the model every round until the match/level is 100% won or cleared.

const fs = require("node:fs");
const path = require("node:path");

function normalizeGameKey(windowTitle = "", profile = null) {
  const raw = String(windowTitle || "")
    .replace(/\s*[-—|]\s*(?:Google Chrome|Microsoft Edge|Mozilla Firefox|QQ游戏).*$/i, "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (raw && raw.length >= 2) return raw.slice(0, 32);
  return profile?.label || profile?.id || "unknown_game";
}

function summarizeActionKey(step) {
  if (!step || !step.action) return null;
  const a = step.action;
  if (a === "wait" || a === "move") return null;
  if (a === "press" && step.text) return { key: `key:${step.text}`, label: `快捷键[${step.text}]`, kind: "press" };
  if (a === "drag" && Number.isFinite(step.x) && Number.isFinite(step.to_x)) {
    const bx = Math.round(step.x / 20) * 20;
    const by = Math.round(step.y / 20) * 20;
    const tx = Math.round(step.to_x / 20) * 20;
    const ty = Math.round(step.to_y / 20) * 20;
    return { key: `drag:${bx},${by}->${tx},${ty}`, label: `拖拽(${bx},${by}→${tx},${ty})`, kind: "drag" };
  }
  if ((a === "click" || a === "double_click" || a === "right_click") && Number.isFinite(step.x) && Number.isFinite(step.y)) {
    const bx = Math.round(step.x / 20) * 20;
    const by = Math.round(step.y / 20) * 20;
    const hold = step.hold_ms ? `,hold=${Math.round(step.hold_ms / 50) * 50}ms` : "";
    return { key: `${a}:${bx},${by}${hold}`, label: `${a}(${bx},${by}${hold})`, kind: step.hold_ms ? "hold_click" : "click" };
  }
  return null;
}

class GameLearner {
  constructor(storagePath = "") {
    this.storagePath = storagePath;
    this.games = {}; // gameKey -> { label, profileId, wins, actions, effective, dead, kindStats, updatedAt }
    this.pending = null; // { gameKey, profileId, actionInfo, batchSize, at }
    this.lastFeedback = "";
    this._dirty = false;
    this._lastSaveAt = 0;
    this._load();
  }

  _load() {
    if (!this.storagePath) return;
    try {
      if (!fs.existsSync(this.storagePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.storagePath, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.games) {
        this.games = parsed.games;
      }
    } catch {}
  }

  _save(force = false) {
    if (!this.storagePath || !this._dirty) return;
    const now = Date.now();
    if (!force && now - this._lastSaveAt < 4000) return;
    this._dirty = false;
    this._lastSaveAt = now;
    try {
      fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
      // Keep most recent 40 games to stay lean
      const entries = Object.entries(this.games)
        .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
        .slice(0, 40);
      fs.writeFileSync(
        this.storagePath,
        JSON.stringify({ games: Object.fromEntries(entries) }, null, 2),
        "utf8",
      );
    } catch {}
  }

  _ensure(gameKey, profile) {
    if (!this.games[gameKey]) {
      this.games[gameKey] = {
        label: gameKey,
        profileId: profile?.id || "generic_game",
        wins: 0,
        totalActions: 0,
        effectiveHits: 0,
        effective: {}, // key -> { label, ok, fail }
        kindStats: {}, // kind -> { ok, fail }
        updatedAt: Date.now(),
      };
    }
    const g = this.games[gameKey];
    g.updatedAt = Date.now();
    if (profile?.id) g.profileId = profile.id;
    return g;
  }

  /**
   * Record the executed action batch for the active game so the next frame can evaluate its real effect.
   */
  recordAction(windowTitle, profile, steps) {
    if (!profile || !Array.isArray(steps) || !steps.length) return;
    const gameKey = normalizeGameKey(windowTitle, profile);
    const primary = steps.map(summarizeActionKey).find(Boolean);
    if (!primary) {
      this.pending = null;
      return;
    }
    this.pending = {
      gameKey,
      profile,
      actionInfo: primary,
      batchSize: steps.length,
      at: Date.now(),
    };
  }

  /**
   * Called after post-action screenshot delta is computed.
   * Updates per-game effective hotspots, dead zones, and fastest control kinds.
   */
  observeOutcome(windowTitle, profile, { unchanged = false, deltaRatio = 0, finished = false } = {}) {
    if (!profile) return "";
    const gameKey = normalizeGameKey(windowTitle, profile);
    const g = this._ensure(gameKey, profile);

    if (finished) {
      g.wins = (g.wins || 0) + 1;
      this._dirty = true;
      this._save(true);
      this.pending = null;
      return "";
    }

    if (this.pending && this.pending.gameKey === gameKey && Date.now() - this.pending.at < 30000) {
      const { actionInfo, batchSize } = this.pending;
      this.pending = null;
      g.totalActions = (g.totalActions || 0) + batchSize;
      const slot = (g.effective[actionInfo.key] ??= { label: actionInfo.label, ok: 0, fail: 0 });
      const ks = (g.kindStats[actionInfo.kind] ??= { ok: 0, fail: 0 });

      if (!unchanged) {
        g.effectiveHits = (g.effectiveHits || 0) + 1;
        slot.ok++;
        ks.ok++;
        this.lastFeedback = `上步有效(${actionInfo.label}→画面推进${deltaRatio ? `Δ${Math.round(deltaRatio * 100)}%` : ""})，继续乘胜追击！`;
      } else {
        slot.fail++;
        ks.fail++;
        this.lastFeedback = `⚠️ 上步无画面变化(${actionInfo.label})！严禁重复同一无效操作，立刻换坐标/换拖拽/换快捷键或调整蓄力力度！`;
      }

      // Prune map to top 24 entries
      const keys = Object.keys(g.effective);
      if (keys.length > 24) {
        keys
          .sort((a, b) => (g.effective[b].ok + g.effective[b].fail) - (g.effective[a].ok + g.effective[a].fail))
          .slice(24)
          .forEach((k) => delete g.effective[k]);
      }
      this._dirty = true;
      this._save(false);
    }

    return this.formatForLLM(windowTitle, profile);
  }

  formatForLLM(windowTitle, profile) {
    if (!profile) return "";
    const gameKey = normalizeGameKey(windowTitle, profile);
    const g = this.games[gameKey];
    const parts = [`【通用游戏闭环学习·${gameKey}】`];

    if (g) {
      const entries = Object.values(g.effective || {});
      const proven = entries
        .filter((e) => e.ok >= 2 && e.ok >= e.fail * 2)
        .sort((a, b) => b.ok - a.ok)
        .slice(0, 3)
        .map((e) => `${e.label}(成功${e.ok}次)`);
      const dead = entries
        .filter((e) => e.fail >= 2 && e.fail > e.ok)
        .sort((a, b) => b.fail - a.fail)
        .slice(0, 2)
        .map((e) => e.label);
      const bestKind = Object.entries(g.kindStats || {})
        .filter(([, s]) => s.ok >= 2)
        .sort((a, b) => b[1].ok / Math.max(1, b[1].ok + b[1].fail) - a[1].ok / Math.max(1, a[1].ok + a[1].fail))[0];

      if (bestKind) parts.push(`最快有效方式:${bestKind[0]}`);
      if (proven.length) parts.push(`已验证高频有效:${proven.join("、")}`);
      if (dead.length) parts.push(`避坑无效点:${dead.join("、")}`);
      if (g.wins > 0) parts.push(`历史通关:${g.wins}局`);
    }
    if (this.lastFeedback) parts.push(this.lastFeedback);
    parts.push("提速铁律:可确定连续动作单轮打包最多4步连发，每步无变化立刻换路学习，绝不中途停止直至通关/获胜！");
    return parts.join("｜");
  }
}

module.exports = {
  GameLearner,
  normalizeGameKey,
};
