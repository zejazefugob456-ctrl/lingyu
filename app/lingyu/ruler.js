// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Fast (~2.5 ms) Set-of-Mark (SoM) card slot detector + 1.8x top hand magnifier +
// fallback precision coordinate ruler drawn onto an in-memory BGRA copy.
// The user's real screen is never modified.

const FONT = {
  "0": [0b111, 0b101, 0b101, 0b101, 0b111],
  "1": [0b010, 0b110, 0b010, 0b010, 0b111],
  "2": [0b111, 0b001, 0b111, 0b100, 0b111],
  "3": [0b111, 0b001, 0b111, 0b001, 0b111],
  "4": [0b101, 0b101, 0b111, 0b001, 0b001],
  "5": [0b111, 0b100, 0b111, 0b001, 0b111],
  "6": [0b111, 0b100, 0b111, 0b101, 0b111],
  "7": [0b111, 0b001, 0b010, 0b010, 0b010],
  "8": [0b111, 0b101, 0b111, 0b101, 0b111],
  "9": [0b111, 0b101, 0b111, 0b001, 0b111],
};

function blendPx(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const o = (y * width + x) * 4;
  if (a >= 0.999) {
    buf[o] = b;
    buf[o + 1] = g;
    buf[o + 2] = r;
    return;
  }
  const inv = 1 - a;
  buf[o] = (buf[o] * inv + b * a) | 0;
  buf[o + 1] = (buf[o + 1] * inv + g * a) | 0;
  buf[o + 2] = (buf[o + 2] * inv + r * a) | 0;
}

function fillRect(buf, width, height, x0, y0, rw, rh, r, g, b, a) {
  const xs = Math.max(0, x0 | 0);
  const ys = Math.max(0, y0 | 0);
  const xe = Math.min(width, (x0 + rw) | 0);
  const ye = Math.min(height, (y0 + rh) | 0);
  for (let y = ys; y < ye; y++) {
    for (let x = xs; x < xe; x++) {
      blendPx(buf, width, height, x, y, r, g, b, a);
    }
  }
}

function drawBadge(buf, width, height, cx, cy, text, bg, fg, scale = 2) {
  const str = String(text);
  const cw = 3 * scale;
  const ch = 5 * scale;
  const gap = scale;
  const tw = str.length * (cw + gap) - gap;
  const padX = scale + 2;
  const padY = scale + 1;
  const bw = tw + padX * 2;
  const bh = ch + padY * 2;
  const bx = Math.max(0, Math.min(width - bw, (cx - bw / 2) | 0));
  const by = Math.max(0, Math.min(height - bh, (cy - bh / 2) | 0));
  // Thin dark border for crisp legibility against any background
  fillRect(buf, width, height, bx - 1, by - 1, bw + 2, bh + 2, 10, 14, 22, 0.95);
  fillRect(buf, width, height, bx, by, bw, bh, bg[0], bg[1], bg[2], 0.96);
  let ox = bx + padX;
  const oy = by + padY;
  for (const chKey of str) {
    const glyph = FONT[chKey];
    if (glyph) {
      for (let row = 0; row < 5; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 3; col++) {
          if (bits & (1 << (2 - col))) {
            fillRect(buf, width, height, ox + col * scale, oy + row * scale, scale, scale, fg[0], fg[1], fg[2], 1);
          }
        }
      }
    }
    ox += cw + gap;
  }
}

function pxLuma(bmp, off) {
  return (bmp[off] * 29 + bmp[off + 1] * 150 + bmp[off + 2] * 77) >> 8;
}

function isWhiteCardPx(bmp, off) {
  const b = bmp[off], g = bmp[off + 1], r = bmp[off + 2];
  const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
  return max >= 195 && min >= 165 && max - min <= 46;
}

// Detect overlapping white-backed playing cards in the bottom hand band.
function detectCardSlots(bmp, width, height) {
  const yScanStart = (height * 0.64) | 0;
  const yScanEnd = (height * 0.97) | 0;
  const xScanStart = (width * 0.04) | 0;
  const xScanEnd = (width * 0.96) | 0;
  const scanH = yScanEnd - yScanStart;
  if (scanH < 60 || xScanEnd - xScanStart < 120) return null;

  const whiteCount = new Uint16Array(width);
  const topY = new Int16Array(width).fill(-1);

  for (let x = xScanStart; x < xScanEnd; x++) {
    let wc = 0;
    let run = 0;
    let firstTop = -1;
    for (let y = yScanStart; y < yScanEnd; y += 2) {
      const off = (y * width + x) * 4;
      if (isWhiteCardPx(bmp, off)) {
        wc++;
        run++;
        if (firstTop === -1 && run >= 3) firstTop = y - 4;
      } else {
        run = 0;
      }
    }
    whiteCount[x] = wc;
    topY[x] = firstTop;
  }

  // Find longest contiguous horizontal band of white card columns (allow small 8px gaps for red/black rank ink)
  const minWhiteRows = Math.max(12, (scanH / 2) * 0.24);
  let bestL = -1, bestR = -1, curL = -1, gap = 0;
  for (let x = xScanStart; x < xScanEnd; x++) {
    const ok = whiteCount[x] >= minWhiteRows && topY[x] !== -1;
    if (ok) {
      if (curL === -1) curL = x;
      gap = 0;
    } else if (curL !== -1) {
      gap++;
      if (gap > 10) {
        const curR = x - gap;
        if (curR - curL > bestR - bestL) { bestL = curL; bestR = curR; }
        curL = -1;
        gap = 0;
      }
    }
  }
  if (curL !== -1) {
    const curR = xScanEnd - 1 - gap;
    if (curR - curL > bestR - bestL) { bestL = curL; bestR = curR; }
  }

  const bandW = bestR - bestL;
  if (bandW < width * 0.14) return null;

  // Estimate baseline (unraised) topY using 70th percentile of topY inside the band
  const tops = [];
  for (let x = bestL; x <= bestR; x += 2) {
    if (topY[x] > 0) tops.push(topY[x]);
  }
  if (tops.length < 20) return null;
  tops.sort((a, b) => a - b);
  const baseTopY = tops[Math.floor(tops.length * 0.7)];
  const minTopY = tops[Math.floor(tops.length * 0.02)];

  // Score vertical card left-edges inside [bestL, bestR]
  // A real card edge has a vertical dark/shadow line with bright white card interior immediately to its right.
  const score = new Float32Array(width);
  const probeY0 = Math.max(yScanStart, baseTopY + 12);
  const probeY1 = Math.min(yScanEnd - 4, baseTopY + Math.max(70, (height * 0.14) | 0));
  const probeRows = Math.max(1, ((probeY1 - probeY0) / 2) | 0);

  for (let x = bestL + 2; x <= bestR - 6; x++) {
    let darkBorderHits = 0;
    let rightWhiteHits = 0;
    let contrastSum = 0;
    for (let y = probeY0; y < probeY1; y += 2) {
      const o0 = (y * width + x) * 4;
      const l0 = pxLuma(bmp, o0);
      const lL = pxLuma(bmp, o0 - 4);
      const lR1 = pxLuma(bmp, o0 + 8);
      const lR2 = pxLuma(bmp, o0 + 16);
      const minEdge = Math.min(l0, lL);
      const rightBright = Math.max(lR1, lR2);
      const diff = rightBright - minEdge;
      if (diff >= 18 && rightBright >= 185) {
        darkBorderHits++;
        contrastSum += diff;
      }
      if (isWhiteCardPx(bmp, o0 + 8) || isWhiteCardPx(bmp, o0 + 16)) {
        rightWhiteHits++;
      }
    }
    const borderRatio = darkBorderHits / probeRows;
    const whiteRatio = rightWhiteHits / probeRows;
    if (borderRatio >= 0.42 && whiteRatio >= 0.55) {
      score[x] = borderRatio * 100 + contrastSum / probeRows;
    }
  }

  // Non-maximum suppression to find candidate left edges
  const minPitch = Math.max(18, Math.round(width * 0.014)); // ~22px at 1600w
  const edges = [bestL];
  for (let x = bestL + minPitch; x <= bestR - minPitch; x++) {
    if (score[x] <= 0) continue;
    let isPeak = true;
    for (let d = -6; d <= 6; d++) {
      if (d !== 0 && score[x + d] > score[x]) { isPeak = false; break; }
    }
    if (!isPeak) continue;
    const prev = edges[edges.length - 1];
    if (x - prev >= minPitch) {
      edges.push(x);
    } else if (score[x] > score[prev] && edges.length > 1) {
      edges[edges.length - 1] = x;
    }
  }

  if (edges.length < 2) return null;

  // Refine with median card pitch: interpolate missed faint edges & drop false interior edges
  const diffs = [];
  for (let i = 1; i < edges.length; i++) diffs.push(edges[i] - edges[i - 1]);
  diffs.sort((a, b) => a - b);
  const medianPitch = diffs[Math.floor(diffs.length / 2)];
  if (medianPitch < minPitch || medianPitch > width * 0.12) return null;

  const refined = [edges[0]];
  for (let i = 1; i < edges.length; i++) {
    const prev = refined[refined.length - 1];
    const gapPx = edges[i] - prev;
    if (gapPx < medianPitch * 0.55) continue; // false split inside a card
    if (gapPx > medianPitch * 1.65 && gapPx < medianPitch * 4.5) {
      const missing = Math.round(gapPx / medianPitch) - 1;
      for (let m = 1; m <= missing; m++) {
        refined.push(Math.round(prev + (gapPx * m) / (missing + 1)));
      }
    }
    refined.push(edges[i]);
  }

  // Drop trailing edge if too close to right border (not a full card)
  while (refined.length > 1 && bestR - refined[refined.length - 1] < medianPitch * 0.6) {
    refined.pop();
  }

  if (refined.length < 2 || refined.length > 22) return null;

  const slots = refined.map((ex, idx) => {
    const nextX = idx + 1 < refined.length ? refined[idx + 1] : Math.min(bestR, ex + Math.round(medianPitch * 1.6));
    const exposedW = Math.max(12, nextX - ex);
    // Click right in the middle of the exposed left strip (guaranteed safe inside this card)
    const clickPxX = Math.round(ex + Math.min(exposedW * 0.48, medianPitch * 0.5));
    // A card is truly raised ONLY if its own left vertical border extends into the raised zone
    // above baseTopY (prevents an adjacent left raised card's white top from causing false positives).
    let raised = false;
    let cardTop = baseTopY;
    const sampleYs = [];
    for (let sx = ex + 4; sx < Math.min(bestR, ex + Math.min(exposedW - 2, 24)); sx += 2) {
      if (topY[sx] > 0) sampleYs.push(topY[sx]);
    }
    if (sampleYs.length) {
      sampleYs.sort((a, b) => a - b);
      const observedTop = sampleYs[Math.floor(sampleYs.length * 0.3)];
      if (observedTop <= baseTopY - 12) {
        const rzStart = Math.max(yScanStart, observedTop + 4);
        const rzEnd = Math.max(rzStart + 4, baseTopY - 3);
        let rzHits = 0, rzTotal = 0;
        for (let y = rzStart; y < rzEnd; y += 2) {
          rzTotal++;
          const o = (y * width + ex) * 4;
          const lEdge = Math.min(pxLuma(bmp, o), pxLuma(bmp, o - 4), pxLuma(bmp, o + 4));
          const lRight = Math.max(pxLuma(bmp, o + 8), pxLuma(bmp, o + 16));
          if (lRight - lEdge >= 16 && lRight >= 185) rzHits++;
        }
        if (rzTotal > 0 && rzHits / rzTotal >= 0.45) {
          raised = true;
          cardTop = observedTop;
        }
      }
    }
    const clickPxY = Math.min(height - 16, cardTop + Math.max(46, Math.round(height * 0.065)));
    return {
      index: idx + 1,
      pxX: clickPxX,
      pxY: clickPxY,
      topY: cardTop,
      leftX: ex,
      nx: Math.round((clickPxX * 1000) / width),
      ny: Math.round((clickPxY * 1000) / height),
      raised,
    };
  });

  return { slots, bestL, bestR, baseTopY, minTopY, medianPitch };
}

// Draw zoomed 1.75x copy of the hand strip at the top of the image so small card ranks (6/8/9/10/Q/K)
// are crystal clear to the vision model.
function drawTopHandZoom(out, src, width, height, det) {
  const srcX0 = Math.max(0, det.bestL - 12);
  const srcX1 = Math.min(width, det.bestR + 16);
  const srcY0 = Math.max(0, det.minTopY - 26);
  const srcY1 = Math.min(height, det.baseTopY + Math.round(height * 0.135));
  const sw = srcX1 - srcX0;
  const sh = srcY1 - srcY0;
  if (sw < 80 || sh < 40) return;

  const maxDstW = width - 24;
  const maxDstH = Math.round(height * 0.25);
  const scale = Math.min(1.85, maxDstW / sw, maxDstH / sh);
  if (scale < 1.1) return;

  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  const dx0 = Math.round((width - dw) / 2);
  const dy0 = 8;

  // Frame border around zoomed hand strip
  fillRect(out, width, height, dx0 - 4, dy0 - 4, dw + 8, dh + 8, 12, 18, 28, 0.94);

  // Nearest-neighbor 2x/1.8x blit keeps crisp rank ink edges without blur
  for (let dy = 0; dy < dh; dy++) {
    const sy = srcY0 + Math.min(sh - 1, Math.floor(dy / scale));
    const dstRow = (dy0 + dy) * width * 4;
    const srcRow = sy * width * 4;
    for (let dx = 0; dx < dw; dx++) {
      const sx = srcX0 + Math.min(sw - 1, Math.floor(dx / scale));
      const dOff = dstRow + (dx0 + dx) * 4;
      const sOff = srcRow + sx * 4;
      out[dOff] = src[sOff];
      out[dOff + 1] = src[sOff + 1];
      out[dOff + 2] = src[sOff + 2];
      out[dOff + 3] = 255;
    }
  }

  // Mirror the exact slot badges onto the zoomed strip so the model reads big ranks + big numbers together
  for (const s of det.slots) {
    const zx = dx0 + Math.round((s.pxX - srcX0) * scale);
    const zy = dy0 + Math.max(12, Math.round((s.topY - srcY0) * scale) - 10);
    const bg = s.raised ? [64, 235, 130] : [255, 214, 64];
    drawBadge(out, width, height, zx, zy, s.index, bg, [10, 14, 22], 2);
  }
}

function drawFallbackRuler(out, width, height) {
  const yStart = (height * 0.58) | 0;
  const yEnd = (height * 0.99) | 0;
  const yTopA = (height * 0.64) | 0;
  const yTopB = yTopA + 16;
  const yBotA = (height * 0.955) | 0;
  const yBotB = yBotA + 16;

  for (let nx = 100, idx = 0; nx <= 900; nx += 20, idx++) {
    const px = Math.round((nx * width) / 1000);
    const major = nx % 100 === 0;
    const alpha = major ? 0.52 : 0.28;
    const r = major ? 255 : 70;
    const g = major ? 230 : 235;
    const b = major ? 110 : 220;
    for (let y = yStart; y < yEnd; y += major ? 1 : 2) {
      blendPx(out, width, height, px, y, r, g, b, alpha);
    }
    drawBadge(out, width, height, px, idx % 2 === 0 ? yTopA : yTopB, nx, [12, 18, 28], [255, 224, 96], 2);
    drawBadge(out, width, height, px, idx % 2 === 0 ? yBotA : yBotB, nx, [12, 18, 28], [255, 224, 96], 2);
  }
  for (let ny = 600; ny <= 950; ny += 50) {
    const py = Math.round((ny * height) / 1000);
    for (let x = (width * 0.08) | 0; x < (width * 0.92) | 0; x += 4) {
      blendPx(out, width, height, x, py, 90, 220, 255, 0.26);
    }
    drawBadge(out, width, height, (width * 0.065) | 0, py, ny, [12, 18, 28], [110, 240, 255], 2);
    drawBadge(out, width, height, (width * 0.935) | 0, py, ny, [12, 18, 28], [110, 240, 255], 2);
  }
}

function annotateCards(bitmap, width, height) {
  const out = Buffer.from(bitmap);
  const det = detectCardSlots(bitmap, width, height);
  if (!det || !det.slots.length) {
    drawFallbackRuler(out, width, height);
    return { bitmap: out, slots: [], slotText: "" };
  }

  // 1. Draw top 1.8x magnified hand strip BEFORE annotating bottom cards (keeps source pixels clean)
  drawTopHandZoom(out, bitmap, width, height, det);

  // 2. Annotate each detected bottom card with crisp badge (yellow=unraised, green=raised) + tiny crosshair
  for (const s of det.slots) {
    const bg = s.raised ? [64, 235, 130] : [255, 214, 64];
    const badgeY = Math.max(12, s.topY - 12 - ((s.index % 2) * 2));
    // Subtle vertical guide tick from badge to card click point
    for (let y = badgeY + 8; y < s.pxY; y += 2) {
      blendPx(out, width, height, s.pxX, y, bg[0], bg[1], bg[2], 0.55);
    }
    drawBadge(out, width, height, s.pxX, badgeY, s.index, bg, [10, 14, 22], 2);
    // Tiny target dot at exact click point
    fillRect(out, width, height, s.pxX - 2, s.pxY - 2, 5, 5, bg[0], bg[1], bg[2], 0.9);
  }

  const slotList = det.slots
    .map((s) => `#${s.index}:(${s.nx},${s.ny}${s.raised ? ",已弹起" : ""})`)
    .join(" ");
  const slotText =
    `【手牌精确编号坐标表（图顶已放1.8倍手牌放大镜；黄标=未选，绿标=已弹起；从左到右共${det.slots.length}张，直接看放大图找目标牌对应的编号并原样照抄坐标点击，严禁自己估算坐标！）】\n` +
    slotList;

  return { bitmap: out, slots: det.slots, slotText };
}

function applyCardRuler(bitmap, width, height) {
  return annotateCards(bitmap, width, height).bitmap;
}

module.exports = { applyCardRuler, annotateCards, detectCardSlots };
