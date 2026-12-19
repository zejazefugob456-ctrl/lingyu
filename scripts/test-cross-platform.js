// SPDX-License-Identifier: GPL-3.0-only
// Cross-platform automated test suite (runs on Windows and macOS CI runners).
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { ActionCache, normalize } = require("../app/lingyu/action-cache");
const { SequenceCache } = require("../app/lingyu/sequence-cache");
const { annotateCards } = require("../app/lingyu/ruler");
const { WhisperServer } = require("../app/whisper");
const { local, validate } = require("../app/commands");
const { createHash } = require("node:crypto");
const { compareSemver, findUpdate, verifyManifest, Updates } = require("../app/updates");

// 1. ActionCache synonyms + atomic flush
assert.strictEqual(normalize("取消托管"), "取消托管");
assert.strictEqual(normalize("开启托管"), "托管");
assert.strictEqual(normalize("要不起"), "不出");
assert.strictEqual(normalize("打出去"), "出牌");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingyu-xplat-"));
try {
  const acFile = path.join(tmpDir, "ac.json");
  const ac = new ActionCache(acFile);
  const w = 1280, h = 720;
  const bmp = Buffer.alloc(w * h * 4);
  for (let i = 0; i < bmp.length; i += 4) {
    bmp[i] = (i * 13) & 255; bmp[i + 1] = (i * 29) & 255; bmp[i + 2] = (i * 53) & 255; bmp[i + 3] = 255;
  }
  ac.setFrame("data:image/jpeg;base64,TEST", bmp, w, h);
  assert.strictEqual(ac.remember("出牌", { action: "click", x: 560, y: 640 }, "data:image/jpeg;base64,TEST"), true);
  assert.deepStrictEqual(ac.match("打出去", "data:image/jpeg;base64,TEST"), { action: "click", x: 560, y: 640 });
  ac.flush();
  assert.ok(fs.existsSync(acFile));

  // 2. SequenceCache instantiation & safety guard
  const sc = new SequenceCache(path.join(tmpDir, "sc.json"), ac);
  assert.strictEqual(sc.remember("确认支付", [{ act: { action: "click", x: 500, y: 500 }, frameUrl: "data:image/jpeg;base64,TEST" }]), false);

  // 3. Set-of-Mark card slot detector + 1.8x magnifier
  const W = 1600, H = 900;
  const hand = Buffer.alloc(W * H * 4);
  for (let i = 0; i < hand.length; i += 4) { hand[i] = 45; hand[i + 1] = 105; hand[i + 2] = 35; hand[i + 3] = 255; }
  const rect = (x0, y0, rw, rh, r, g, b) => {
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + rh); y++)
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + rw); x++) {
        const o = (y * W + x) * 4;
        hand[o] = b; hand[o + 1] = g; hand[o + 2] = r; hand[o + 3] = 255;
      }
  };
  const N = 12, pitch = 46, cardW = 128, cardH = 185, startX = 480, baseY = 690;
  for (let i = 0; i < N; i++) {
    const x = startX + i * pitch;
    const y = i >= 3 && i <= 7 ? baseY - 26 : baseY;
    rect(x - 2, y, 2, cardH, 110, 120, 115);
    rect(x, y, cardW, cardH, 165, 165, 165);
    rect(x + 2, y + 2, cardW - 4, cardH - 4, 248, 248, 245);
  }
  const ann = annotateCards(hand, W, H);
  assert.strictEqual(ann.slots.length, N, "Expected 12 detected cards");
  assert.deepStrictEqual(ann.slots.filter((s) => s.raised).map((s) => s.index), [4, 5, 6, 7, 8]);

  // 4. macOS WhisperServer SenseVoice detection
  const fakeRes = path.join(tmpDir, "res");
  fs.mkdirSync(path.join(fakeRes, "sensevoice"), { recursive: true });
  fs.mkdirSync(path.join(fakeRes, "whisper"), { recursive: true });
  fs.writeFileSync(path.join(fakeRes, "sensevoice", "sensevoice_server.py"), "# ok\n");
  fs.writeFileSync(path.join(fakeRes, "sensevoice", "model.int8.onnx"), "dummy");
  const wsMac = new WhisperServer(path.join(fakeRes, "whisper"), { platform: "darwin" });
  assert.strictEqual(wsMac.available(), true, "macOS must detect SenseVoiceSmall");

  // 5. Commands validation (platform-aware)
  assert.strictEqual(local("打开计算器", "zh-Hans", process.platform)?.action, "open");
  assert.strictEqual(validate([{ action: "click", x: 500, y: 500, effect: "none" }]).length, 1);

  // 6. Native module load check on macOS CI
  if (process.platform === "darwin") {
    const native = require("../app/native");
    assert.strictEqual(typeof native.click, "function");
    assert.strictEqual(typeof native.move, "function");
  }

  // 7. OTA Auto-Updater (compareSemver, findUpdate, SHA-256 verification, mirror fallback)
  assert.strictEqual(compareSemver("1.6.1", "1.6.0") > 0, true);
  assert.strictEqual(compareSemver("v1.6.1", "1.6.1"), 0);
  assert.strictEqual(compareSemver("1.5.4", "1.6.1") < 0, true);
  const fakeAsar = Buffer.alloc(120 * 1024, 0x42);
  const validSha = createHash("sha256").update(fakeAsar).digest("hex");
  assert.strictEqual(verifyManifest(fakeAsar, validSha), true);
  assert.throws(() => verifyManifest(fakeAsar, "0".repeat(64)), /SHA-256/);
  assert.throws(() => verifyManifest(Buffer.alloc(1024), validSha), /incomplete/);
  assert.strictEqual(findUpdate("1.6.1", { version: "1.6.1", asarSha256: validSha }), null);
  assert.strictEqual(findUpdate("1.6.0", { version: "1.6.1", asarSha256: "bad" }), null);
  const found = findUpdate("1.6.0", { version: "1.6.1", asarSha256: validSha });
  assert.strictEqual(found?.version, "1.6.1");
  assert.strictEqual(found?.sha256, validSha);

  let reqCount = 0;
  const mockReq = async (url) => {
    reqCount++;
    if (reqCount === 1) throw Error("mirror timeout");
    return {
      ok: true,
      json: async () => ({ version: "1.6.2", asarSha256: validSha }),
    };
  };
  const up = new Updates({ version: "1.6.1", request: mockReq });
  up.latest().then((res) => {
    assert.strictEqual(reqCount, 2, "Must fall back to direct GitHub when mirror fails");
    assert.strictEqual(res?.version, "1.6.2");
    console.log("CROSS_PLATFORM_TESTS_PASSED on", process.platform, process.arch);
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
