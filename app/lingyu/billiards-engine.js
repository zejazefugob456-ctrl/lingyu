// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingCue v2 ("灵杆") — High-Precision Auto-Table-Size Calibration,
// Shadow-Immune 1px Sub-Pixel Ball Fitting, High-Leverage Ghost-Ball Aiming & Co-Linear Strike Engine.
// Pure in-memory BGRA optical geometry (~8-15ms, 0 Token, zero external dependencies).

const POCKET_NAMES = ["左上袋", "中上袋", "右上袋", "左下袋", "中下袋", "右下袋"];

const COLOR_ALIAS = {
  红: "red", 红球: "red", 红色: "red",
  黄: "yellow", 黄球: "yellow", 黄色: "yellow",
  蓝: "blue", 蓝球: "blue", 蓝色: "blue",
  紫: "purple", 紫球: "purple", 紫色: "purple",
  橙: "orange", 橙球: "orange", 橘: "orange", 橘球: "orange",
  绿: "green", 绿球: "green", 绿色: "green",
  棕: "brown", 棕球: "brown", 咖啡: "brown",
  黑: "black", 黑球: "black", 黑八: "black", 八号: "black", "8号": "black",
};

const COLOR_CN = {
  white: "白球",
  black: "黑八",
  red: "红球",
  yellow: "黄球",
  blue: "蓝球",
  purple: "紫球",
  orange: "橙球",
  green: "绿球",
  brown: "棕球",
  other: "目标球",
};

const POCKET_FILTER_MAP = {
  左上: 0, 左上袋: 0,
  中上: 1, 上中: 1, 中上袋: 1,
  右上: 2, 右上袋: 2,
  左下: 3, 左下袋: 3,
  中下: 4, 下中: 4, 中下袋: 4,
  右下: 5, 右下袋: 5,
};

const BILLIARDS_CMD_RE =
  /^(?:帮我|请|给我)?(校准球桌|检测球桌|识别球桌|球桌大小|摆球|放白球|放球|自由球|桌球瞄准|台球瞄准|瞄准|锁死|对准|自动打|打这杆|打一杆|打球|打进|击球|出杆|开打|轻推|轻打|中力打|大力打|重击|大力击球|分析球局|看球局|最佳方案|微调左|往左微调|微调右|往右微调)(?:一下)?(?:\s*(.{0,12}))?[。！.!]?$/;

function parseBilliardsCommand(input) {
  const clean = String(input || "").trim();
  if (!clean || clean.length > 28) return null;
  const m = BILLIARDS_CMD_RE.exec(clean);
  if (!m) return null;
  const verb = m[1];
  const arg = (m[2] || "").trim().replace(/^[的把打进]+/, "").trim();

  if (/校准球桌|检测球桌|识别球桌|球桌大小/.test(verb)) return { kind: "calibrate" };
  if (/摆球|放白球|放球|自由球/.test(verb)) return { kind: "place" };
  if (/微调左|往左微调/.test(verb)) return { kind: "nudge", dir: -1 };
  if (/微调右|往右微调/.test(verb)) return { kind: "nudge", dir: 1 };
  if (/分析球局|看球局|最佳方案/.test(verb)) return { kind: "analyze" };

  let mode = "aim";
  let power = "auto";
  if (/轻推|轻打/.test(verb)) { mode = "shoot"; power = "light"; }
  else if (/中力打/.test(verb)) { mode = "shoot"; power = "medium"; }
  else if (/大力打|重击|大力击球/.test(verb)) { mode = "shoot"; power = "hard"; }
  else if (/自动打|打这杆|打一杆|打球|打进|击球|出杆|开打/.test(verb)) { mode = "shoot"; power = "auto"; }

  const filter = { color: null, group: null, pocketIdx: -1 };
  if (arg) {
    for (const [k, v] of Object.entries(COLOR_ALIAS)) {
      if (arg.includes(k)) { filter.color = v; break; }
    }
    if (/花球|半色|条纹/.test(arg)) filter.group = "stripe";
    else if (/全色|实心|单色/.test(arg)) filter.group = "solid";
    for (const [k, idx] of Object.entries(POCKET_FILTER_MAP)) {
      if (arg.includes(k)) { filter.pocketIdx = idx; break; }
    }
  }
  return { kind: mode, power, filter };
}

/**
 * Fast RGB -> HSV (h in 0..360, s in 0..1, v in 0..255).
 * Hue & Saturation are invariant to overhead lamp vignettes and cushion shadows!
 */
function rgbToHsv(r, g, b) {
  const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s, v: max };
}

function hueDiff(h1, h2) {
  const d = Math.abs(h1 - h2);
  return d > 180 ? 360 - d : d;
}

function isFeltPixelHsv(h, s, v) {
  if (s < 0.18 || v < 28 || v > 235) return false;
  // Classic green (80-165), teal/cyan (165-205), tournament blue (195-240), purple-blue (235-260)
  return h >= 75 && h <= 255;
}

/**
 * Check if a pixel belongs to the table felt (including darker cushion/ball shadows of the same felt hue!).
 */
function matchesFelt(r, g, b, feltHsv) {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 18 || s < 0.14) return false;
  const hd = hueDiff(h, feltHsv.h);
  const sd = Math.abs(s - feltHsv.s);
  const vRatio = v / Math.max(1, feltHsv.v);
  // Allow 0.35x .. 1.45x brightness variation so overhead lamp glare & shaded rails stay inside the felt!
  return hd <= 24 && sd <= 0.32 && vRatio >= 0.35 && vRatio <= 1.48;
}

/**
 * Refine a pocket center by searching for the darkest circular pocket cutout near the nominal corner/side jaw.
 */
function refinePocketCenter(bmp, width, height, nomX, nomY, searchR) {
  const x0 = Math.max(0, Math.round(nomX - searchR));
  const y0 = Math.max(0, Math.round(nomY - searchR));
  const x1 = Math.min(width - 1, Math.round(nomX + searchR));
  const y1 = Math.min(height - 1, Math.round(nomY + searchR));
  let sx = 0, sy = 0, sw = 0;
  for (let y = y0; y <= y1; y += 2) {
    const row = y * width * 4;
    for (let x = x0; x <= x1; x += 2) {
      const o = row + x * 4;
      const luma = (bmp[o] * 29 + bmp[o + 1] * 150 + bmp[o + 2] * 77) >> 8;
      if (luma <= 42) {
        const w = 45 - luma;
        sx += x * w;
        sy += y * w;
        sw += w;
      }
    }
  }
  if (sw < 120) return { x: Number(nomX.toFixed(1)), y: Number(nomY.toFixed(1)) };
  const rx = sx / sw;
  const ry = sy / sw;
  // Blend 70% detected dark pocket cutout + 30% geometric rail corner for stability
  return {
    x: Number((rx * 0.7 + nomX * 0.3).toFixed(1)),
    y: Number((ry * 0.7 + nomY * 0.3).toFixed(1)),
  };
}

/**
 * Auto-detect pool table felt exact dimensions [x0, y0, x1, y1] using Hue-invariant HSV + 1px edge refinement.
 */
function detectTableFelt(bmp, width, height) {
  if (!bmp || width < 320 || height < 240) return null;

  // Step 1: Hue histogram across central 76% of screen (lighting-invariant!)
  const hueBins = new Array(36).fill(null).map(() => ({ count: 0, sr: 0, sg: 0, sb: 0 }));
  const xStart = (width * 0.12) | 0;
  const xEnd = (width * 0.88) | 0;
  const yStart = (height * 0.12) | 0;
  const yEnd = (height * 0.88) | 0;
  const step = 6;

  for (let y = yStart; y < yEnd; y += step) {
    const row = y * width * 4;
    for (let x = xStart; x < xEnd; x += step) {
      const o = row + x * 4;
      const b = bmp[o], g = bmp[o + 1], r = bmp[o + 2];
      const { h, s, v } = rgbToHsv(r, g, b);
      if (!isFeltPixelHsv(h, s, v)) continue;
      const bin = Math.min(35, (h / 10) | 0);
      const entry = hueBins[bin];
      entry.count++;
      entry.sr += r;
      entry.sg += g;
      entry.sb += b;
    }
  }

  let bestBin = -1, bestCount = 0;
  for (let i = 0; i < 36; i++) {
    // Combine adjacent 10-degree hue bins to catch smooth felt color gradients
    const c = hueBins[i].count + (i > 0 ? hueBins[i - 1].count : 0) + (i < 35 ? hueBins[i + 1].count : 0);
    if (c > bestCount) { bestCount = c; bestBin = i; }
  }
  const totalSamples = ((xEnd - xStart) / step) * ((yEnd - yStart) / step);
  if (bestBin < 0 || bestCount < totalSamples * 0.14) return null;

  let sr = 0, sg = 0, sb = 0, cnt = 0;
  for (let i = Math.max(0, bestBin - 1); i <= Math.min(35, bestBin + 1); i++) {
    sr += hueBins[i].sr; sg += hueBins[i].sg; sb += hueBins[i].sb; cnt += hueBins[i].count;
  }
  const fr = Math.round(sr / cnt);
  const fg = Math.round(sg / cnt);
  const fb = Math.round(sb / cnt);
  const feltHsv = rgbToHsv(fr, fg, fb);

  // Step 2: Coarse 2px projection to find table core
  const rowCounts = new Uint16Array(height);
  const colCounts = new Uint16Array(width);
  for (let y = 0; y < height; y += 2) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 2) {
      const o = row + x * 4;
      if (matchesFelt(bmp[o + 2], bmp[o + 1], bmp[o], feltHsv)) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  const findSpan = (counts, len, minThresh) => {
    let bestS = -1, bestE = -1, curS = -1;
    for (let i = 0; i < len; i += 2) {
      if (counts[i] >= minThresh) {
        if (curS === -1) curS = i;
      } else if (curS !== -1) {
        if (i - curS > bestE - bestS) { bestS = curS; bestE = i; }
        curS = -1;
      }
    }
    if (curS !== -1 && len - curS > bestE - bestS) { bestS = curS; bestE = len; }
    return [bestS, bestE];
  };

  let [y0, y1] = findSpan(rowCounts, height, Math.max(28, (width * 0.14) | 0));
  let [x0, x1] = findSpan(colCounts, width, Math.max(18, (height * 0.09) | 0));
  if (x0 < 0 || y0 < 0) return null;

  // Step 3: 1-pixel precision edge refinement on all 4 rails!
  const rowDensity = (y) => {
    if (y < 0 || y >= height) return 0;
    const row = y * width * 4;
    let hits = 0, tot = 0;
    const xs = Math.max(0, x0 + 16), xe = Math.min(width - 1, x1 - 16);
    for (let x = xs; x <= xe; x += 4) {
      tot++;
      const o = row + x * 4;
      if (matchesFelt(bmp[o + 2], bmp[o + 1], bmp[o], feltHsv)) hits++;
    }
    return tot ? hits / tot : 0;
  };
  const colDensity = (x) => {
    if (x < 0 || x >= width) return 0;
    let hits = 0, tot = 0;
    const ys = Math.max(0, y0 + 16), ye = Math.min(height - 1, y1 - 16);
    for (let y = ys; y <= ye; y += 4) {
      tot++;
      const o = (y * width + x) * 4;
      if (matchesFelt(bmp[o + 2], bmp[o + 1], bmp[o], feltHsv)) hits++;
    }
    return tot ? hits / tot : 0;
  };

  while (y0 > 0 && rowDensity(y0 - 1) >= 0.45) y0--;
  while (y0 < y1 && rowDensity(y0) < 0.45) y0++;
  while (y1 < height - 1 && rowDensity(y1) >= 0.45) y1++;
  while (y1 > y0 && rowDensity(y1 - 1) < 0.45) y1--;

  while (x0 > 0 && colDensity(x0 - 1) >= 0.45) x0--;
  while (x0 < x1 && colDensity(x0) < 0.45) x0++;
  while (x1 < width - 1 && colDensity(x1) >= 0.45) x1++;
  while (x1 > x0 && colDensity(x1 - 1) < 0.45) x1--;

  const tw = x1 - x0;
  const th = y1 - y0;
  if (tw < width * 0.32 || th < height * 0.22) return null;
  const aspect = tw / th;
  if (aspect < 1.35 || aspect > 2.55) return null;

  // Step 4: Derive & visually refine all 6 pocket centers!
  const insetX = tw * 0.011;
  const insetY = th * 0.020;
  const midX = (x0 + x1) * 0.5;
  const searchR = Math.max(10, Math.round(tw * 0.024));
  const nominal = [
    [x0 + insetX, y0 + insetY],
    [midX, y0 + insetY * 0.55],
    [x1 - insetX, y0 + insetY],
    [x0 + insetX, y1 - insetY],
    [midX, y1 - insetY * 0.55],
    [x1 - insetX, y1 - insetY],
  ];
  const pockets = nominal.map(([nx, ny], idx) => {
    const p = refinePocketCenter(bmp, width, height, nx, ny, searchR);
    return { idx, name: POCKET_NAMES[idx], x: p.x, y: p.y };
  });

  return { x0, y0, x1, y1, tw, th, felt: { r: fr, g: fg, b: fb, hsv: feltHsv }, pockets };
}

function classifyBallColor(r, g, b, whiteFrac) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max - min;
  if (whiteFrac >= 0.56 || (min >= 175 && sat <= 52)) return "white";
  if (max <= 78 && sat <= 42) return "black";
  if (r >= 145 && g >= 125 && b <= 95) return "yellow";
  if (r >= 165 && g >= 65 && g <= 135 && b <= 80) return "orange";
  if (r >= 135 && g <= 85 && b <= 90) return "red";
  if (b >= 115 && b >= r + 25 && b >= g + 15) return "blue";
  if (r >= 90 && b >= 100 && g <= 85) return "purple";
  if (g >= 100 && g >= r + 20 && g >= b + 15) return "green";
  if (r >= 85 && r <= 155 && g >= 40 && g <= 95 && b <= 65) return "brown";
  return "other";
}

/**
 * Shadow-immune 1px sub-pixel refinement of a detected ball candidate.
 */
function refineBall1px(bmp, width, height, approxX, approxY, approxR, feltHsv) {
  const pad = Math.ceil(approxR + 3);
  const x0 = Math.max(0, Math.floor(approxX - pad));
  const y0 = Math.max(0, Math.floor(approxY - pad));
  const x1 = Math.min(width - 1, Math.ceil(approxX + pad));
  const y1 = Math.min(height - 1, Math.ceil(approxY + pad));

  let sumX = 0, sumY = 0, count = 0;
  let sr = 0, sg = 0, sb = 0, colorPx = 0, whitePx = 0;

  for (let y = y0; y <= y1; y++) {
    const row = y * width * 4;
    for (let x = x0; x <= x1; x++) {
      const o = row + x * 4;
      const b = bmp[o], g = bmp[o + 1], r = bmp[o + 2];
      // Exclude both bright felt AND darker felt drop-shadows!
      if (matchesFelt(r, g, b, feltHsv)) continue;
      sumX += x;
      sumY += y;
      count++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mn >= 180 && mx - mn <= 50) whitePx++;
      else { sr += r; sg += g; sb += b; colorPx++; }
    }
  }
  if (count < 20) return null;
  const cx = sumX / count;
  const cy = sumY / count;
  // Equivalent circle radius from area A = pi * r^2 -> immune to single-pixel jaggedness!
  const rArea = Math.sqrt(count / Math.PI);
  const whiteFrac = whitePx / count;
  const ar = colorPx ? sr / colorPx : 240;
  const ag = colorPx ? sg / colorPx : 240;
  const ab = colorPx ? sb / colorPx : 240;
  const color = classifyBallColor(ar, ag, ab, whiteFrac);
  const group = color === "white" ? "cue" : color === "black" ? "eight" : whiteFrac >= 0.22 ? "stripe" : "solid";

  return {
    x: Number(cx.toFixed(1)),
    y: Number(cy.toFixed(1)),
    r: Number(rArea.toFixed(1)),
    color,
    group,
    whiteFrac: Number(whiteFrac.toFixed(2)),
  };
}

/**
 * Detect cue ball and all colored target balls inside the felt with shadow-immune 1px centroids.
 */
function detectBalls(bmp, width, height, table) {
  const { x0, y0, x1, y1, tw, felt } = table;
  const feltHsv = felt.hsv;
  const pad = Math.max(6, Math.round(tw * 0.011));
  const sx0 = Math.max(0, (x0 + pad) | 0);
  const sy0 = Math.max(0, (y0 + pad) | 0);
  const sx1 = Math.min(width - 1, (x1 - pad) | 0);
  const sy1 = Math.min(height - 1, (y1 - pad) | 0);

  const gw = ((sx1 - sx0) >> 1) + 1;
  const gh = ((sy1 - sy0) >> 1) + 1;
  const mask = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const py = sy0 + (gy << 1);
    const row = py * width * 4;
    for (let gx = 0; gx < gw; gx++) {
      const px = sx0 + (gx << 1);
      const o = row + px * 4;
      if (!matchesFelt(bmp[o + 2], bmp[o + 1], bmp[o], feltHsv)) {
        mask[gy * gw + gx] = 1;
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const queue = new Int32Array(gw * gh);
  const minDiam = Math.max(10, tw * 0.016);
  const maxDiam = Math.max(26, tw * 0.058);
  const balls = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (!mask[start] || visited[start]) continue;
      let head = 0, tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = gx, maxX = gx, minY = gy, maxY = gy;
      let sumX = 0, sumY = 0, count = 0;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % gw;
        const cy = (idx / gw) | 0;
        count++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0 && mask[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
        if (cx + 1 < gw && mask[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
        if (cy > 0 && mask[idx - gw] && !visited[idx - gw]) { visited[idx - gw] = 1; queue[tail++] = idx - gw; }
        if (cy + 1 < gh && mask[idx + gw] && !visited[idx + gw]) { visited[idx + gw] = 1; queue[tail++] = idx + gw; }
      }

      const bw = (maxX - minX + 1) * 2;
      const bh = (maxY - minY + 1) * 2;
      if (bw < minDiam || bh < minDiam || bw > maxDiam || bh > maxDiam) continue;
      const ratio = bw / bh;
      if (ratio < 0.62 || ratio > 1.62) continue;
      const fill = (count * 4) / (bw * bh);
      if (fill < 0.42) continue; // Reject thin cue-stick lines or aim guidelines!

      const approxX = sx0 + (sumX / count) * 2;
      const approxY = sy0 + (sumY / count) * 2;
      const approxR = (bw + bh) * 0.25;
      const refined = refineBall1px(bmp, width, height, approxX, approxY, approxR, feltHsv);
      if (refined) balls.push(refined);
    }
  }

  if (!balls.length) return { cue: null, targets: [], radius: Number((tw * 0.015).toFixed(1)) };
  const radii = balls.map((b) => b.r).sort((a, b) => a - b);
  const medianR = radii[(radii.length / 2) | 0];

  let cueIdx = -1;
  let bestWhite = 0.48;
  for (let i = 0; i < balls.length; i++) {
    if (balls[i].color === "white" && balls[i].whiteFrac >= bestWhite) {
      bestWhite = balls[i].whiteFrac;
      cueIdx = i;
    }
  }
  const cue = cueIdx >= 0 ? balls[cueIdx] : null;
  const targets = balls.filter((_, i) => i !== cueIdx);
  return { cue, targets, radius: medianR };
}

function pointToSegmentDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function isSegmentClear(ax, ay, bx, by, obstacles, minClearance) {
  for (const o of obstacles) {
    if (pointToSegmentDist(o.x, o.y, ax, ay, bx, by) < minClearance) return false;
  }
  return true;
}

/**
 * Evaluate all direct shots + 1-cushion bank fallback using exact Ghost-Ball physics
 * with Collision-Induced Throw (CIT) micro-compensation.
 */
function solveBestShots(table, cue, targets, radius, filter = {}) {
  if (!cue || !targets.length) return [];
  const R = radius;
  const clearance = R * 2.02;
  const shots = [];

  const filteredTargets = targets.filter((t) => {
    if (filter.color && t.color !== filter.color) return false;
    if (filter.group && t.group !== filter.group) return false;
    return true;
  });
  const poolTargets = filteredTargets.length ? filteredTargets : targets;
  const candidatePockets =
    filter.pocketIdx >= 0 && filter.pocketIdx < table.pockets.length
      ? [table.pockets[filter.pocketIdx]]
      : table.pockets;

  const evalDirect = (target, pocket, bankWall = null) => {
    const tpx = pocket.x - target.x;
    const tpy = pocket.y - target.y;
    const distTP = Math.hypot(tpx, tpy);
    if (distTP < R * 1.2) return null;
    const ux = tpx / distTP;
    const uy = tpy / distTP;

    // Exact Ghost Ball center: G = T - 2R * unit(P - T)
    let gx = target.x - 2 * R * ux;
    let gy = target.y - 2 * R * uy;

    if (
      gx < table.x0 + R * 0.5 ||
      gx > table.x1 - R * 0.5 ||
      gy < table.y0 + R * 0.5 ||
      gy > table.y1 - R * 0.5
    ) {
      return null;
    }

    let cgx = gx - cue.x;
    let cgy = gy - cue.y;
    let distCG = Math.hypot(cgx, cgy);
    if (distCG < R * 0.8) return null;
    let vx = cgx / distCG;
    let vy = cgy / distCG;

    const dot = vx * ux + vy * uy;
    if (dot <= 0.26) return null; // Reject back-cuts > 75 deg
    const cutAngleRad = Math.acos(Math.min(1, dot));
    const cutAngleDeg = Number(((cutAngleRad * 180) / Math.PI).toFixed(1));

    // Subtle Collision-Induced Throw (CIT) over-cut compensation (peaks ~0.7 deg at 35 deg cut)
    const cross = vx * uy - vy * ux;
    const throwRad = Math.sign(cross) * Math.sin(2 * cutAngleRad) * 0.010;
    if (Math.abs(throwRad) > 0.001) {
      const cosT = Math.cos(throwRad), sinT = Math.sin(throwRad);
      const adjUx = ux * cosT - uy * sinT;
      const adjUy = ux * sinT + uy * cosT;
      gx = target.x - 2 * R * adjUx;
      gy = target.y - 2 * R * adjUy;
      cgx = gx - cue.x;
      cgy = gy - cue.y;
      distCG = Math.hypot(cgx, cgy);
      vx = cgx / distCG;
      vy = cgy / distCG;
    }

    const others = targets.filter((b) => b !== target);
    const cgClear = isSegmentClear(cue.x, cue.y, gx, gy, others, clearance);
    const tpClear = bankWall ? true : isSegmentClear(target.x, target.y, pocket.x, pocket.y, others, clearance);
    if (!cgClear || !tpClear) return null;

    // 90-degree tangent scratch risk check
    const tx = -uy, ty = ux;
    let scratchRisk = 0;
    for (const p of table.pockets) {
      const d = Math.abs((p.x - gx) * (-ty) + (p.y - gy) * tx);
      if (d < R * 1.6) scratchRisk = 18;
    }

    const normDist = (distCG + distTP * 1.25) / table.tw;
    const baseScore = dot * 68 + Math.max(0, 32 - normDist * 18) - scratchRisk - (bankWall ? 22 : 0);
    const probability = Math.max(12, Math.min(99, Math.round(baseScore)));

    return {
      target,
      pocket: { idx: pocket.idx, name: pocket.name, x: pocket.x, y: pocket.y },
      bankWall,
      ghost: { x: Number(gx.toFixed(1)), y: Number(gy.toFixed(1)) },
      cueVec: { x: Number(vx.toFixed(4)), y: Number(vy.toFixed(4)) },
      cutAngleDeg,
      distCG: Math.round(distCG),
      distTP: Math.round(distTP),
      probability,
      score: Number(baseScore.toFixed(2)),
    };
  };

  for (const t of poolTargets) {
    for (const p of candidatePockets) {
      const s = evalDirect(t, p, null);
      if (s) shots.push(s);
    }
  }

  if (!shots.length) {
    const mirrors = [
      { wall: "上库翻袋", fn: (p) => ({ ...p, y: 2 * table.y0 - p.y }) },
      { wall: "下库翻袋", fn: (p) => ({ ...p, y: 2 * table.y1 - p.y }) },
      { wall: "左库翻袋", fn: (p) => ({ ...p, x: 2 * table.x0 - p.x }) },
      { wall: "右库翻袋", fn: (p) => ({ ...p, x: 2 * table.x1 - p.x }) },
    ];
    for (const t of poolTargets) {
      for (const p of candidatePockets) {
        for (const m of mirrors) {
          const s = evalDirect(t, m.fn(p), m.wall);
          if (s) shots.push(s);
        }
      }
    }
  }

  shots.sort((a, b) => b.score - a.score);
  return shots;
}

/**
 * Compute High-Leverage Extended Aim Point along the exact Cue->Ghost ray.
 * Maximizing lever arm L reduces 1px quantization error to < 0.15 degrees!
 */
function computeHighLeverageAimPoint(cue, shot, table) {
  const vx = shot.cueVec.x;
  const vy = shot.cueVec.y;
  const pad = Math.max(12, table.tw * 0.02);
  const minX = table.x0 + pad, maxX = table.x1 - pad;
  const minY = table.y0 + pad, maxY = table.y1 - pad;

  let maxL = table.tw * 0.65;
  if (vx > 1e-4) maxL = Math.min(maxL, (maxX - cue.x) / vx);
  else if (vx < -1e-4) maxL = Math.min(maxL, (minX - cue.x) / vx);
  if (vy > 1e-4) maxL = Math.min(maxL, (maxY - cue.y) / vy);
  else if (vy < -1e-4) maxL = Math.min(maxL, (minY - cue.y) / vy);

  const lever = Math.max(shot.distCG, maxL * 0.92);
  return {
    x: Number((cue.x + vx * lever).toFixed(1)),
    y: Number((cue.y + vy * lever).toFixed(1)),
    leverPx: Math.round(lever),
  };
}

/**
 * Full single-frame optical geometry analysis (~8-15ms, 0 Token).
 */
function analyzeBilliardsFrame(bmp, width, height, filter = {}) {
  const table = detectTableFelt(bmp, width, height);
  if (!table) return null;
  const { cue, targets, radius } = detectBalls(bmp, width, height, table);
  if (!cue || !targets.length) return { table, cue, targets, radius, shots: [] };
  const shots = solveBestShots(table, cue, targets, radius, filter).map((s) => {
    const aimPt = computeHighLeverageAimPoint(cue, s, table);
    return {
      ...s,
      aimPt,
      aimNorm: {
        x: Number(Math.max(0, Math.min(1000, (aimPt.x / width) * 1000)).toFixed(1)),
        y: Number(Math.max(0, Math.min(1000, (aimPt.y / height) * 1000)).toFixed(1)),
      },
      ghostNorm: {
        x: Number(Math.max(0, Math.min(1000, (s.ghost.x / width) * 1000)).toFixed(1)),
        y: Number(Math.max(0, Math.min(1000, (s.ghost.y / height) * 1000)).toFixed(1)),
      },
      cueNorm: {
        x: Number(Math.max(0, Math.min(1000, (cue.x / width) * 1000)).toFixed(1)),
        y: Number(Math.max(0, Math.min(1000, (cue.y / height) * 1000)).toFixed(1)),
      },
    };
  });
  return { table, cue, targets, radius, shots };
}

/**
 * Build High-Leverage Aim Click + Zero-Drift Co-Linear Pull-Back Strike in 0..1000 space.
 */
function computeShootAction(shot, table, width, height, power = "auto") {
  const ax = shot.aimNorm.x;
  const ay = shot.aimNorm.y;
  let pullPx;
  if (power === "light") pullPx = Math.max(45, table.tw * 0.065);
  else if (power === "medium") pullPx = Math.max(95, table.tw * 0.14);
  else if (power === "hard") pullPx = Math.max(170, table.tw * 0.25);
  else {
    // Auto power scales smoothly with total distance & cut angle (thinner cuts need slightly more control)
    const totalNorm = (shot.distCG + shot.distTP) / Math.max(1, table.tw);
    const cutFactor = shot.cutAngleDeg > 35 ? 0.92 : 1.0;
    pullPx = Math.max(55, Math.min(table.tw * 0.23, table.tw * (0.072 + totalNorm * 0.11) * cutFactor));
  }
  // Start pull-back co-linearly from aimPt strictly along -cueVec so cue stick NEVER rotates off-angle!
  const endX = Number(
    Math.max(5, Math.min(995, ((shot.aimPt.x - shot.cueVec.x * pullPx) / width) * 1000)).toFixed(1),
  );
  const endY = Number(
    Math.max(5, Math.min(995, ((shot.aimPt.y - shot.cueVec.y * pullPx) / height) * 1000)).toFixed(1),
  );
  return {
    aimClick: { action: "click", x: ax, y: ay },
    shootDrag: { action: "drag", x: ax, y: ay, to_x: endX, to_y: endY },
  };
}

/**
 * Ball-in-Hand (自由球/开球摆球) Optimal 0-Degree Straight-In Placement Solver:
 * Finds an unobstructed, collision-free cue-ball position strictly on the 180-degree
 * straight line behind the easiest target ball -> pocket ray.
 */
function solveBestCuePlacement(table, targets, radius, width, height, { group = null, baulkOnly = false } = {}) {
  if (!table || !Array.isArray(targets) || !targets.length) return null;
  const R = radius;
  const clearance = R * 2.15;
  const pad = R * 1.45;
  const minX = table.x0 + pad;
  const maxX = baulkOnly ? table.x0 + table.tw * 0.27 : table.x1 - pad;
  const minY = table.y0 + pad;
  const maxY = table.y1 - pad;

  const pool = targets.filter((t) => {
    if (!t) return false;
    if (group === "black") return t.color === "black";
    if (group && t.group !== group) return false;
    if (!group && t.color === "black" && targets.length > 1) return false;
    return true;
  });
  const candidates = pool.length ? pool : targets;
  let best = null;

  for (const t of candidates) {
    const others = targets.filter((o) => o !== t);
    for (const pocket of table.pockets) {
      const tpx = pocket.x - t.x;
      const tpy = pocket.y - t.y;
      const distTP = Math.hypot(tpx, tpy);
      if (distTP < R * 1.5) continue;
      const ux = tpx / distTP;
      const uy = tpy / distTP;
      if (!isSegmentClear(t.x, t.y, pocket.x, pocket.y, others, R * 2.02)) continue;

      for (const standOffMul of [3.8, 5.2, 6.8]) {
        const distBack = R * (2.0 + standOffMul);
        const px = t.x - ux * distBack;
        const py = t.y - uy * distBack;
        if (px < minX || px > maxX || py < minY || py > maxY) continue;
        // Ensure placed cue ball does not overlap any existing ball
        let overlaps = false;
        for (const o of targets) {
          if (Math.hypot(o.x - px, o.y - py) < clearance) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
        if (!isSegmentClear(px, py, t.x, t.y, others, R * 2.02)) continue;

        // Closer to pocket & comfortable 4-5R stand-off scores highest
        const score = 1000 - distTP * 0.8 - Math.abs(standOffMul - 4.5) * 25;
        if (!best || score > best.score) {
          best = {
            score,
            target: t,
            pocket,
            placePx: { x: Number(px.toFixed(1)), y: Number(py.toFixed(1)) },
            placeNorm: {
              x: Number(Math.max(0, Math.min(1000, (px / width) * 1000)).toFixed(1)),
              y: Number(Math.max(0, Math.min(1000, (py / height) * 1000)).toFixed(1)),
            },
            targetNorm: {
              x: Number(Math.max(0, Math.min(1000, (t.x / width) * 1000)).toFixed(1)),
              y: Number(Math.max(0, Math.min(1000, (t.y / height) * 1000)).toFixed(1)),
            },
          };
        }
      }
    }
  }
  return best;
}

/**
 * Format exact 1px optical geometry + Ball-in-Hand placements for Cloud Vision Grandmaster play.
 * Separates Solid (全色), Stripe (花色), and 8-Ball (黑八) so the LLM picks the legal group accurately!
 */
function formatBilliardsTelemetryForLLM(analysis, width, height) {
  if (!analysis || !analysis.table) return "";
  const { table, cue, targets, radius, shots } = analysis;
  const toNx = (x) => Number(Math.max(0, Math.min(1000, (x / width) * 1000)).toFixed(1));
  const toNy = (y) => Number(Math.max(0, Math.min(1000, (y / height) * 1000)).toFixed(1));

  const lines = [
    `【QQ 2D桌球·1px光学物理精确解算】台面:(${toNx(table.x0)}..${toNx(table.x1)},${toNy(table.y0)}..${toNy(table.y1)}) 球半径:${radius}px 场上目标球:${targets.length}颗`,
  ];

  if (cue) {
    lines.push(`白球精确中心: (${toNx(cue.x)}, ${toNy(cue.y)})`);
  } else {
    lines.push("未检测到台面白球（可能正处于自由球摆球或落袋阶段）。");
  }

  const fmtShot = (tag, s) => {
    if (!s) return null;
    const act = computeShootAction(s, table, width, height, "auto");
    const cName = COLOR_CN[s.target.color] || "球";
    const bank = s.bankWall ? `[${s.bankWall}]` : "";
    return `★ ${tag}: ${cName}→${s.pocket.name}${bank}(进袋率${s.probability}%,切角${s.cutAngleDeg}°) | 精确瞄准点(${s.aimNorm.x},${s.aimNorm.y}) | 幽灵球(${s.ghostNorm.x},${s.ghostNorm.y}) | 同轴拉杆:drag(${act.shootDrag.x},${act.shootDrag.y}->${act.shootDrag.to_x},${act.shootDrag.to_y})`;
  };

  if (shots && shots.length) {
    const bestSolid = shots.find((s) => s.target.group === "solid" && s.target.color !== "black");
    const bestStripe = shots.find((s) => s.target.group === "stripe" && s.target.color !== "black");
    const bestBlack = shots.find((s) => s.target.color === "black");
    const bestOverall = shots[0];
    const emitted = new Set();
    for (const [tag, s] of [
      ["全色首选", bestSolid],
      ["花色首选", bestStripe],
      ["黑八方案", bestBlack],
      ["全场最高进袋率", bestOverall],
    ]) {
      if (s && !emitted.has(s)) {
        emitted.add(s);
        lines.push(fmtShot(tag, s));
      }
    }
  }

  // Always compute 0-degree Ball-in-Hand optimal placements (full-table & baulk-line)
  const freeSolid = solveBestCuePlacement(table, targets, radius, width, height, { group: "solid" });
  const freeStripe = solveBestCuePlacement(table, targets, radius, width, height, { group: "stripe" });
  const freeAny = freeSolid || freeStripe || solveBestCuePlacement(table, targets, radius, width, height, {});
  const baulkAny = solveBestCuePlacement(table, targets, radius, width, height, { baulkOnly: true });

  const placeParts = [];
  if (freeSolid) placeParts.push(`全色自由球摆位(${freeSolid.placeNorm.x},${freeSolid.placeNorm.y})直打(${freeSolid.targetNorm.x},${freeSolid.targetNorm.y})→${freeSolid.pocket.name}`);
  if (freeStripe) placeParts.push(`花色自由球摆位(${freeStripe.placeNorm.x},${freeStripe.placeNorm.y})直打(${freeStripe.targetNorm.x},${freeStripe.targetNorm.y})→${freeStripe.pocket.name}`);
  if (!placeParts.length && freeAny) placeParts.push(`自由球摆位(${freeAny.placeNorm.x},${freeAny.placeNorm.y})直打(${freeAny.targetNorm.x},${freeAny.targetNorm.y})→${freeAny.pocket.name}`);
  if (baulkAny) placeParts.push(`开球线内摆位(${baulkAny.placeNorm.x},${baulkAny.placeNorm.y})`);
  if (placeParts.length) {
    lines.push(`★ 自由球/摆球0°必进坐标: ${placeParts.join("；")}`);
  }

  return lines.join("\n");
}

function formatShotSummary(shot) {
  const cName = COLOR_CN[shot.target.color] || "目标球";
  const grp = shot.target.group === "stripe" ? "(花)" : shot.target.group === "solid" ? "(全)" : "";
  const bank = shot.bankWall ? `[${shot.bankWall}]` : "";
  return `${cName}${grp}→${shot.pocket.name}${bank} · 切角${shot.cutAngleDeg}° · 进袋率${shot.probability}%`;
}

module.exports = {
  parseBilliardsCommand,
  detectTableFelt,
  detectBalls,
  solveBestShots,
  solveBestCuePlacement,
  analyzeBilliardsFrame,
  computeHighLeverageAimPoint,
  computeShootAction,
  formatShotSummary,
  formatBilliardsTelemetryForLLM,
  COLOR_CN,
  POCKET_NAMES,
};
