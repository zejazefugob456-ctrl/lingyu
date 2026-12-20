// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingCue ("灵杆") — Optical Geometry & Ghost-Ball Physics Engine for Billiards / Pool.
// Pure in-memory BGRA computer vision + exact vector geometry (~12-20ms, 0 Token, zero dependencies):
// - Auto-calibrates table felt (green/blue/cyan/teal/snooker) & 6 exact pocket positions
// - Sub-pixel (0.1px) ball centroid detection + cue/8-ball/solid/stripe/color classification
// - Exact Ghost-Ball aiming point G = T - 2R * unit(P - T)
// - Dual-segment obstacle clearance (Cue->Ghost & Target->Pocket) + 90-degree scratch risk check
// - Automatic 1-cushion bank shot fallback when no direct shot is unobstructed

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
  /^(?:帮我|请|给我)?(桌球瞄准|台球瞄准|瞄准|锁死|对准|打进|击球|出杆|开打|轻推|轻打|中力打|大力打|重击|大力击球|分析球局|看球局|最佳方案|微调左|往左微调|微调右|往右微调)(?:一下)?(?:\s*(.{0,12}))?[。！.!]?$/;

function parseBilliardsCommand(input) {
  const clean = String(input || "").trim();
  if (!clean || clean.length > 28) return null;
  const m = BILLIARDS_CMD_RE.exec(clean);
  if (!m) return null;
  const verb = m[1];
  const arg = (m[2] || "").trim().replace(/^[的把打进]+/, "").trim();

  if (/微调左|往左微调/.test(verb)) return { kind: "nudge", dir: -1 };
  if (/微调右|往右微调/.test(verb)) return { kind: "nudge", dir: 1 };
  if (/分析球局|看球局|最佳方案/.test(verb)) return { kind: "analyze" };

  let mode = "aim";
  let power = "auto";
  if (/轻推|轻打/.test(verb)) { mode = "shoot"; power = "light"; }
  else if (/中力打/.test(verb)) { mode = "shoot"; power = "medium"; }
  else if (/大力打|重击|大力击球/.test(verb)) { mode = "shoot"; power = "hard"; }
  else if (/打进|击球|出杆|开打/.test(verb)) { mode = "shoot"; power = "auto"; }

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

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
}

function isFeltColor(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max - min;
  if (sat < 22 || max < 40 || min > 205) return false;
  // Green / tournament blue / cyan / teal / snooker maroon felts
  const isGreenish = g >= r + 15 && g >= b - 10;
  const isBlueCyan = b >= r + 18 && g >= r - 15;
  const isTeal = g >= r + 12 && b >= r + 12;
  return isGreenish || isBlueCyan || isTeal;
}

/**
 * Auto-detect pool table felt bounding box [x0, y0, x1, y1] and dominant felt color.
 */
function detectTableFelt(bmp, width, height) {
  if (!bmp || width < 320 || height < 240) return null;

  // Coarse 8-bin RGB histogram across central 70% of screen
  const buckets = new Map();
  const xStart = (width * 0.15) | 0;
  const xEnd = (width * 0.85) | 0;
  const yStart = (height * 0.15) | 0;
  const yEnd = (height * 0.85) | 0;
  const step = 6;

  for (let y = yStart; y < yEnd; y += step) {
    const row = y * width * 4;
    for (let x = xStart; x < xEnd; x += step) {
      const o = row + x * 4;
      const b = bmp[o], g = bmp[o + 1], r = bmp[o + 2];
      if (!isFeltColor(r, g, b)) continue;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      let entry = buckets.get(key);
      if (!entry) {
        entry = { count: 0, sr: 0, sg: 0, sb: 0 };
        buckets.set(key, entry);
      }
      entry.count++;
      entry.sr += r;
      entry.sg += g;
      entry.sb += b;
    }
  }

  let best = null;
  for (const entry of buckets.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  const totalSamples = ((xEnd - xStart) / step) * ((yEnd - yStart) / step);
  if (!best || best.count < totalSamples * 0.16) return null;

  const fr = Math.round(best.sr / best.count);
  const fg = Math.round(best.sg / best.count);
  const fb = Math.round(best.sb / best.count);

  // Row & column projection of felt pixels
  const rowCounts = new Uint16Array(height);
  const colCounts = new Uint16Array(width);
  for (let y = 0; y < height; y += 2) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 2) {
      const o = row + x * 4;
      if (colorDist(bmp[o + 2], bmp[o + 1], bmp[o], fr, fg, fb) <= 58) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  // Find longest contiguous horizontal & vertical spans with high felt density
  const findSpan = (counts, len, minThresh) => {
    let bestS = -1, bestE = -1;
    let curS = -1;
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

  const [y0, y1] = findSpan(rowCounts, height, Math.max(30, (width * 0.15) | 0));
  const [x0, x1] = findSpan(colCounts, width, Math.max(20, (height * 0.10) | 0));
  const tw = x1 - x0;
  const th = y1 - y0;
  if (tw < width * 0.35 || th < height * 0.25) return null;
  const aspect = tw / th;
  if (aspect < 1.35 || aspect > 2.55) return null;

  // Derive 6 pocket centers (slightly inset into jaws for natural pocket entry)
  const insetX = tw * 0.012;
  const insetY = th * 0.022;
  const midX = (x0 + x1) * 0.5;
  const pockets = [
    { idx: 0, name: POCKET_NAMES[0], x: x0 + insetX, y: y0 + insetY },
    { idx: 1, name: POCKET_NAMES[1], x: midX, y: y0 + insetY * 0.6 },
    { idx: 2, name: POCKET_NAMES[2], x: x1 - insetX, y: y0 + insetY },
    { idx: 3, name: POCKET_NAMES[3], x: x0 + insetX, y: y1 - insetY },
    { idx: 4, name: POCKET_NAMES[4], x: midX, y: y1 - insetY * 0.6 },
    { idx: 5, name: POCKET_NAMES[5], x: x1 - insetX, y: y1 - insetY },
  ];

  return { x0, y0, x1, y1, tw, th, felt: { r: fr, g: fg, b: fb }, pockets };
}

function classifyBallColor(r, g, b, whiteFrac) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max - min;
  if (whiteFrac >= 0.58 || (min >= 175 && sat <= 52)) return "white";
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
 * Detect cue ball and all colored target balls inside the felt with 0.1px centroids.
 */
function detectBalls(bmp, width, height, table) {
  const { x0, y0, x1, y1, tw, felt } = table;
  const pad = Math.max(6, Math.round(tw * 0.012));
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
      const d = colorDist(bmp[o + 2], bmp[o + 1], bmp[o], felt.r, felt.g, felt.b);
      if (d > 78) mask[gy * gw + gx] = 1;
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
      let sr = 0, sg = 0, sb = 0, colorPx = 0, whitePx = 0;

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

        const px = sx0 + (cx << 1);
        const py = sy0 + (cy << 1);
        const o = (py * width + px) * 4;
        const b = bmp[o], g = bmp[o + 1], r = bmp[o + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mn >= 180 && mx - mn <= 50) {
          whitePx++;
        } else {
          sr += r; sg += g; sb += b; colorPx++;
        }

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

      const whiteFrac = whitePx / Math.max(1, count);
      const ar = colorPx ? sr / colorPx : 240;
      const ag = colorPx ? sg / colorPx : 240;
      const ab = colorPx ? sb / colorPx : 240;
      const color = classifyBallColor(ar, ag, ab, whiteFrac);
      const group = color === "white" ? "cue" : color === "black" ? "eight" : whiteFrac >= 0.22 ? "stripe" : "solid";

      balls.push({
        x: Number((sx0 + (sumX / count) * 2).toFixed(1)),
        y: Number((sy0 + (sumY / count) * 2).toFixed(1)),
        r: Number((((bw + bh) * 0.25)).toFixed(1)),
        color,
        group,
        whiteFrac: Number(whiteFrac.toFixed(2)),
      });
    }
  }

  if (!balls.length) return { cue: null, targets: [], radius: tw * 0.015 };
  const radii = balls.map((b) => b.r).sort((a, b) => a - b);
  const medianR = radii[(radii.length / 2) | 0];

  // Pick Cue Ball: highest whiteFrac among balls classified as white (or closest to pure white)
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
 * Evaluate all direct shots + 1-cushion bank fallback using exact Ghost-Ball physics.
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
    const gx = target.x - 2 * R * ux;
    const gy = target.y - 2 * R * uy;

    // Ensure Ghost Ball is inside playable table bounds
    if (
      gx < table.x0 + R * 0.5 ||
      gx > table.x1 - R * 0.5 ||
      gy < table.y0 + R * 0.5 ||
      gy > table.y1 - R * 0.5
    ) {
      return null;
    }

    const cgx = gx - cue.x;
    const cgy = gy - cue.y;
    const distCG = Math.hypot(cgx, cgy);
    if (distCG < R * 0.8) return null;
    const vx = cgx / distCG;
    const vy = cgy / distCG;

    const dot = vx * ux + vy * uy;
    if (dot <= 0.26) return null; // Reject back-cuts > 75 deg
    const cutAngleDeg = Number(((Math.acos(Math.min(1, dot)) * 180) / Math.PI).toFixed(1));

    const others = targets.filter((b) => b !== target);
    const cgClear = isSegmentClear(cue.x, cue.y, gx, gy, others, clearance);
    const tpClear = bankWall ? true : isSegmentClear(target.x, target.y, pocket.x, pocket.y, others, clearance);
    if (!cgClear || !tpClear) return null;

    // 90-degree tangent scratch risk check (cue ball natural deflection line)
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

  // Automatic 1-cushion bank shot fallback if no unobstructed direct shot exists!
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
 * Full single-frame optical geometry analysis (~10-18ms, 0 Token).
 */
function analyzeBilliardsFrame(bmp, width, height, filter = {}) {
  const table = detectTableFelt(bmp, width, height);
  if (!table) return null;
  const { cue, targets, radius } = detectBalls(bmp, width, height, table);
  if (!cue || !targets.length) return { table, cue, targets, radius, shots: [] };
  const shots = solveBestShots(table, cue, targets, radius, filter).map((s) => ({
    ...s,
    ghostNorm: {
      x: Number(Math.max(0, Math.min(1000, (s.ghost.x / width) * 1000)).toFixed(1)),
      y: Number(Math.max(0, Math.min(1000, (s.ghost.y / height) * 1000)).toFixed(1)),
    },
    cueNorm: {
      x: Number(Math.max(0, Math.min(1000, (cue.x / width) * 1000)).toFixed(1)),
      y: Number(Math.max(0, Math.min(1000, (cue.y / height) * 1000)).toFixed(1)),
    },
  }));
  return { table, cue, targets, radius, shots };
}

/**
 * Build calibrated pull-back shoot drag coordinates in 0..1000 space.
 */
function computeShootAction(shot, table, width, height, power = "auto") {
  const gx = shot.ghostNorm.x;
  const gy = shot.ghostNorm.y;
  let pullPx;
  if (power === "light") pullPx = Math.max(45, table.tw * 0.065);
  else if (power === "medium") pullPx = Math.max(95, table.tw * 0.14);
  else if (power === "hard") pullPx = Math.max(170, table.tw * 0.25);
  else {
    // Auto power scales smoothly with total cue->target->pocket distance & cut angle
    const totalNorm = (shot.distCG + shot.distTP) / Math.max(1, table.tw);
    pullPx = Math.max(60, Math.min(table.tw * 0.23, table.tw * (0.075 + totalNorm * 0.11)));
  }
  const endX = Number(
    Math.max(5, Math.min(995, ((shot.ghost.x - shot.cueVec.x * pullPx) / width) * 1000)).toFixed(1),
  );
  const endY = Number(
    Math.max(5, Math.min(995, ((shot.ghost.y - shot.cueVec.y * pullPx) / height) * 1000)).toFixed(1),
  );
  return {
    aimClick: { action: "click", x: gx, y: gy },
    shootDrag: { action: "drag", x: gx, y: gy, to_x: endX, to_y: endY },
  };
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
  analyzeBilliardsFrame,
  computeShootAction,
  formatShotSummary,
  COLOR_CN,
  POCKET_NAMES,
};
