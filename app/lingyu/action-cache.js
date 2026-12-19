// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
const { readFileSync, writeFile, writeFileSync, rename, renameSync, mkdirSync } = require("node:fs");
const { dirname } = require("node:path");

const GRID = 16; // 16x16 = 256 grayscale samples
const HALF = 24; // 48x48 pixel window around target (at ~1280x720)
const MAX_COMMANDS = 200;
const MAX_VARIANTS = 3;
const MAX_MAE = 9;
const MIN_STD = 12;
const ALLOWED_ACTIONS = new Set(["click", "double_click", "right_click"]);
const AMBIGUOUS_RE =
  /^(?:这|那|这里|那里|这个|那个|它|上面|下面|左边|右边|继续|好|好的|可以|行|确定吧|再点一次|重试|here|there|this|that|it|yes|ok|管上|压死|能压就压|随便出|随便压|压它|管住|自动压|打左边|打右边|打中间|打上面|打下面|打这个|打那个|打小兵|买这个|买那个|选第一个|选第二个|选第三个|往左走|往右走|往前走|往后走|放技能|闪现|大招)$/i;
const DYNAMIC_CARD_RE =
  /^(?:出|打|压|管上?|拆|留|选|跟|扔|放|配)?(?:[一二两三四]?[个张对把])?(?:10|[2-9ajqk]|一|二|三|四|五|六|七|八|九|十|钩|圈|尖|对子?|三带|四带|顺子|连对|飞机|通天顺|一条龙|炸弹|炸|王炸|双王|大王|小王|单张?|散牌|最小|最大)/i;
const FIXED_SYNONYMS = {
  "要不起": "不出", "不要": "不出", "过": "不出", "过了": "不出", "过牌": "不出", "不打": "不出", "不跟": "不出",
  "出": "出牌", "出了": "出牌", "打出去": "出牌", "确认出牌": "出牌", "点出牌": "出牌", "就这个": "出牌", "出吧": "出牌",
  "帮我选": "提示", "给个提示": "提示", "换一个": "提示", "换一组": "提示", "再提示": "提示", "换牌": "提示",
  "叫": "叫地主", "叫牌": "叫地主", "不叫地主": "不叫",
  "抢": "抢地主", "不抢地主": "不抢", "别抢": "不抢",
  "加倍": "加倍", "不加倍": "不加倍", "超级加倍": "超级加倍", "明牌": "明牌",
  "取消托管": "取消托管", "解除托管": "取消托管", "别托管": "取消托管", "退出托管": "取消托管",
  "开启托管": "托管", "自动托管": "托管", "帮我托管": "托管",
  "碰": "碰牌", "杠": "杠牌", "吃": "吃牌", "胡": "胡牌", "听": "听牌", "自摸": "自摸",
  "再来一局": "再来一局", "继续游戏": "继续", "跳过剧情": "跳过", "接受对局": "接受",
};

function normalize(text) {
  if (typeof text !== "string") return "";
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[\s,.!?;:'"`，。！？；：、‘’“”（）()【】\[\]]+/g, "")
    .replace(/^(?:好的|嗯|帮我|请你?|给我|麻烦|把|去|点击|点一下|按一下|点|按)+/, "")
    .replace(/(?:按钮|图标|一下|吧|呀|啊|呢|好吗|可以吗)+$/, "")
    .trim();
  if (Object.hasOwn(FIXED_SYNONYMS, clean)) return FIXED_SYNONYMS[clean];
  if (clean.length < 2 || clean.length > 16) return "";
  if (AMBIGUOUS_RE.test(clean)) return "";
  if (/^(?:打开|开启|启动|运行|open|launch)/i.test(clean)) return "";
  if (clean !== "出牌" && clean !== "不出" && DYNAMIC_CARD_RE.test(clean)) return "";
  return clean;
}

function samplePatch(bitmap, width, height, nx, ny) {
  if (!bitmap || !width || !height) return null;
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  const half = Math.max(16, Math.round(width * 0.015));
  const cx = Math.round((nx * width) / 1000);
  const cy = Math.round((ny * height) / 1000);
  const x0 = Math.max(0, Math.min(width - half * 2, cx - half));
  const y0 = Math.max(0, Math.min(height - half * 2, cy - half));
  if (x0 < 0 || y0 < 0 || x0 + half * 2 > width || y0 + half * 2 > height)
    return null;

  const out = new Uint8Array(GRID * GRID);
  const step = (half * 2) / GRID;
  let sum = 0;
  let sumSq = 0;
  let k = 0;
  for (let gy = 0; gy < GRID; gy++) {
    const py = y0 + Math.floor((gy + 0.5) * step);
    const row = py * width * 4;
    for (let gx = 0; gx < GRID; gx++) {
      const px = x0 + Math.floor((gx + 0.5) * step);
      const off = row + px * 4;
      // Electron/Windows bitmap is BGRA
      const luma =
        (bitmap[off] * 29 + bitmap[off + 1] * 150 + bitmap[off + 2] * 77) >> 8;
      out[k++] = luma;
      sum += luma;
      sumSq += luma * luma;
    }
  }
  const mean = sum / out.length;
  const variance = sumSq / out.length - mean * mean;
  if (variance < MIN_STD * MIN_STD) return null;
  return out;
}

function comparePatch(a, b) {
  if (!a || !b || a.length !== b.length) return { ok: false, mae: 255 };
  let diff = 0;
  let close = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    diff += d;
    if (d <= 18) close++;
  }
  const mae = diff / a.length;
  return { ok: mae <= MAX_MAE && close >= a.length * 0.85, mae };
}

class ActionCache {
  constructor(filePath) {
    this.filePath = filePath;
    this.frames = []; // tiny ring buffer of last 3 { url, bitmap, width, height }
    this.entries = new Map(); // key -> [{ action, x, y, patchB64, patchBuf, ts }]
    this._saveTimer = null;
    this._load();
  }
  _load() {
    if (!this.filePath) return;
    try {
      const raw = JSON.parse(readFileSync(this.filePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      for (const [k, list] of Object.entries(raw)) {
        if (!Array.isArray(list)) continue;
        const valid = [];
        for (const v of list) {
          if (
            v &&
            ALLOWED_ACTIONS.has(v.action) &&
            Number.isFinite(v.x) &&
            Number.isFinite(v.y) &&
            typeof v.patch === "string"
          ) {
            const buf = Buffer.from(v.patch, "base64");
            if (buf.length === GRID * GRID) {
              valid.push({
                action: v.action,
                x: v.x,
                y: v.y,
                patch: v.patch,
                buf,
                ts: v.ts || Date.now(),
              });
            }
          }
        }
        if (valid.length) this.entries.set(k, valid.slice(0, MAX_VARIANTS));
      }
    } catch {}
  }
  _scheduleSave() {
    if (!this.filePath) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      try {
        mkdirSync(dirname(this.filePath), { recursive: true });
        const obj = {};
        for (const [k, list] of this.entries) {
          obj[k] = list.map(({ action, x, y, patch, ts }) => ({
            action,
            x,
            y,
            patch,
            ts,
          }));
        }
        const tmp = this.filePath + ".tmp";
        writeFile(tmp, JSON.stringify(obj), (err) => {
          if (!err) rename(tmp, this.filePath, () => {});
        });
      } catch {}
    }, 500);
  }
  setFrame(url, bitmap, width, height) {
    if (!url || !bitmap) return;
    const copy = Buffer.from(bitmap);
    this.frames.push({ url, bitmap: copy, width, height });
    if (this.frames.length > 10) this.frames.shift();
  }
  _getFrame(url) {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (this.frames[i].url === url) return this.frames[i];
    }
    return null;
  }
  match(text, url) {
    const key = normalize(text);
    if (!key) return null;
    const list = this.entries.get(key);
    if (!list || !list.length) return null;
    const frame = this._getFrame(url);
    if (!frame) return null;
    let best = null;
    let bestMae = Infinity;
    for (const item of list) {
      const cur = samplePatch(
        frame.bitmap,
        frame.width,
        frame.height,
        item.x,
        item.y,
      );
      const cmp = comparePatch(cur, item.buf);
      if (cmp.ok && cmp.mae < bestMae) {
        bestMae = cmp.mae;
        best = item;
      }
    }
    if (!best) return null;
    best.ts = Date.now();
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, list);
    return { action: best.action, x: best.x, y: best.y };
  }
  remember(text, step, url) {
    if (!step || !ALLOWED_ACTIONS.has(step.action)) return false;
    const key = normalize(text);
    if (!key) return false;
    const frame = this._getFrame(url);
    if (!frame) return false;
    const patch = samplePatch(
      frame.bitmap,
      frame.width,
      frame.height,
      step.x,
      step.y,
    );
    if (!patch) return false;
    const buf = Buffer.from(patch);
    const b64 = buf.toString("base64");
    const list = (this.entries.get(key) || []).filter(
      (v) => Math.hypot(v.x - step.x, v.y - step.y) > 25,
    );
    list.unshift({
      action: step.action,
      x: Math.round(step.x),
      y: Math.round(step.y),
      patch: b64,
      buf,
      ts: Date.now(),
    });
    if (list.length > MAX_VARIANTS) list.length = MAX_VARIANTS;
    this.entries.delete(key);
    this.entries.set(key, list);
    while (this.entries.size > MAX_COMMANDS) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
    }
    this._scheduleSave();
    return true;
  }
  flush() {
    if (!this._saveTimer || !this.filePath) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const obj = {};
      for (const [k, list] of this.entries) {
        obj[k] = list.map(({ action, x, y, patch, ts }) => ({
          action, x, y, patch, ts,
        }));
      }
      const tmp = this.filePath + ".tmp";
      writeFileSync(tmp, JSON.stringify(obj));
      renameSync(tmp, this.filePath);
    } catch {}
  }
  stats() {
    let variants = 0;
    const items = [];
    for (const [key, list] of this.entries) {
      variants += list.length;
      items.push({ command: key, action: list[0]?.action || "click", count: list.length });
    }
    return { commands: this.entries.size, variants, items: items.reverse().slice(0, 12) };
  }
  hintCoords(text) {
    const key = normalize(text);
    if (!key) return null;
    const list = this.entries.get(key);
    if (!list || !list.length) return null;
    return { x: list[0].x, y: list[0].y };
  }
  clear() {
    this.entries.clear();
    this._scheduleSave();
  }
}

module.exports = { ActionCache, normalize, samplePatch, comparePatch };
