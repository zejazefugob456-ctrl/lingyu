// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lightweight (~0.5 ms) 0-1000 numeric coordinate ruler drawn onto a BGRA
// screenshot copy before sending to the vision model for dense card/hand layouts.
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
  const inv = 1 - a;
  buf[o] = (buf[o] * inv + b * a) | 0;
  buf[o + 1] = (buf[o + 1] * inv + g * a) | 0;
  buf[o + 2] = (buf[o + 2] * inv + r * a) | 0;
}

function fillRect(buf, width, height, x0, y0, rw, rh, r, g, b, a) {
  const xe = Math.min(width, x0 + rw);
  const ye = Math.min(height, y0 + rh);
  for (let y = Math.max(0, y0); y < ye; y++) {
    for (let x = Math.max(0, x0); x < xe; x++) {
      blendPx(buf, width, height, x, y, r, g, b, a);
    }
  }
}

function drawLabel(buf, width, height, cx, cy, text, r, g, b, scale = 2) {
  const str = String(text);
  const cw = 3 * scale;
  const ch = 5 * scale;
  const gap = scale;
  const tw = str.length * (cw + gap) - gap;
  const pad = 2;
  const bx = Math.max(0, Math.min(width - tw - pad * 2, (cx - tw / 2 - pad) | 0));
  const by = Math.max(0, Math.min(height - ch - pad * 2, (cy - ch / 2 - pad) | 0));
  fillRect(buf, width, height, bx, by, tw + pad * 2, ch + pad * 2, 8, 12, 20, 0.86);
  let ox = bx + pad;
  const oy = by + pad;
  for (const chKey of str) {
    const glyph = FONT[chKey];
    if (glyph) {
      for (let row = 0; row < 5; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 3; col++) {
          if (bits & (1 << (2 - col))) {
            fillRect(buf, width, height, ox + col * scale, oy + row * scale, scale, scale, r, g, b, 1);
          }
        }
      }
    }
    ox += cw + gap;
  }
}

function applyCardRuler(bitmap, width, height) {
  const out = Buffer.from(bitmap);
  const yStart = (height * 0.56) | 0;
  const yEnd = (height * 0.99) | 0;
  const yTopA = (height * 0.62) | 0;
  const yTopB = yTopA + 16;
  const yBotA = (height * 0.955) | 0;
  const yBotB = yBotA + 16;

  // Vertical X grid lines every 20 normalized units (100..900)
  for (let nx = 100, idx = 0; nx <= 900; nx += 20, idx++) {
    const px = Math.round((nx * width) / 1000);
    const major = nx % 100 === 0;
    const alpha = major ? 0.52 : 0.30;
    const r = major ? 255 : 70;
    const g = major ? 230 : 235;
    const b = major ? 110 : 220;
    for (let y = yStart; y < yEnd; y += major ? 1 : 2) {
      blendPx(out, width, height, px, y, r, g, b, alpha);
    }
    const labelYTop = idx % 2 === 0 ? yTopA : yTopB;
    const labelYBot = idx % 2 === 0 ? yBotA : yBotB;
    drawLabel(out, width, height, px, labelYTop, nx, 255, 224, 96, 2);
    drawLabel(out, width, height, px, labelYBot, nx, 255, 224, 96, 2);
  }

  // Horizontal Y grid lines every 50 normalized units (600..950)
  const xStart = (width * 0.08) | 0;
  const xEnd = (width * 0.92) | 0;
  for (let ny = 600; ny <= 950; ny += 50) {
    const py = Math.round((ny * height) / 1000);
    for (let x = xStart; x < xEnd; x += 4) {
      blendPx(out, width, height, x, py, 90, 220, 255, 0.28);
    }
    drawLabel(out, width, height, (width * 0.065) | 0, py, ny, 110, 240, 255, 2);
    drawLabel(out, width, height, (width * 0.935) | 0, py, ny, 110, 240, 255, 2);
  }
  return out;
}

module.exports = { applyCardRuler };
