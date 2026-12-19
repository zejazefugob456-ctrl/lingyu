// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Background Screen Watcher (Zero-Token Visual Sentinel):
// "盯着屏幕，出现 排队完成 就提醒我" / "盯着屏幕，出现 跳过广告 就自动点" / "停止盯屏"

const { findTextMatch, recognizeScreenText } = require("./vision-click");

const WATCH_START_RE = /^(?:帮我)?(?:盯着屏幕|盯屏|监控屏幕|看着屏幕)[，,\s]*(?:一旦|如果|只要)?(?:出现|看到)\s*[「「"']?([^\s，,。！？「」"']{1,16})[」」"']?\s*(?:就|马上|立刻)?\s*(提醒我|通知我|叫我|自动点|点一下|点击|点它|帮我点)$/;
const WATCH_STOP_RE = /^(?:停止盯屏|关闭盯屏|取消盯屏|别盯了|停止监控屏幕|取消屏幕哨兵)$/;

function parseWatchCommand(text) {
  const clean = String(text || "").trim().replace(/[。！!.?？]+$/, "");
  if (WATCH_STOP_RE.test(clean)) return { kind: "stop" };
  const m = WATCH_START_RE.exec(clean);
  if (!m) return null;
  const target = m[1].trim();
  const action = m[2].trim();
  const mode = /点/.test(action) ? "click" : "remind";
  return { kind: "start", target, mode };
}

class ScreenWatcher {
  constructor({ captureFrame, ocr = recognizeScreenText, onMatch, onStop, intervalMs = 1800, maxDurationMs = 30 * 60 * 1000 } = {}) {
    this.captureFrame = captureFrame;
    this.ocr = ocr;
    this.onMatch = onMatch;
    this.onStop = onStop;
    this.intervalMs = intervalMs;
    this.maxDurationMs = maxDurationMs;
    this.active = null;
    this._timer = null;
    this._busy = false;
  }

  status() {
    if (!this.active) return null;
    return {
      target: this.active.target,
      mode: this.active.mode,
      checks: this.active.checks,
      startedAt: this.active.startedAt,
    };
  }

  start({ target, mode = "remind" }) {
    this.stop();
    this.active = {
      target,
      mode,
      checks: 0,
      startedAt: Date.now(),
    };
    const tick = async () => {
      if (!this.active || this._busy) return;
      if (Date.now() - this.active.startedAt > this.maxDurationMs) {
        this.stop("timeout");
        return;
      }
      this._busy = true;
      try {
        this.active.checks++;
        const frame = await this.captureFrame?.();
        if (!this.active || !frame) return;
        const boxes = await this.ocr(frame.image || frame);
        if (!this.active) return;
        const hit = findTextMatch(boxes, this.active.target);
        if (hit) {
          const matched = {
            target: this.active.target,
            mode: this.active.mode,
            hit,
            frame,
          };
          this.stop("matched");
          await this.onMatch?.(matched);
        }
      } catch {
        // Ignore transient capture/OCR errors and keep watching
      } finally {
        this._busy = false;
      }
    };
    this._timer = setInterval(tick, this.intervalMs);
    this._timer.unref?.();
    return this.status();
  }

  stop(reason = "manual") {
    const wasActive = Boolean(this.active);
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.active = null;
    if (wasActive) this.onStop?.(reason);
    return wasActive;
  }
}

module.exports = {
  parseWatchCommand,
  ScreenWatcher,
};
