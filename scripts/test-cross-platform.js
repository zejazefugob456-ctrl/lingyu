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
const { analyzeUtterance, VoiceprintStore } = require("../app/lingyu/voiceprint");
const { compact, BarBounds } = require("../app/bar-bounds");
const {
  SkillStore,
  splitCompoundCommand,
  parseVoiceSkillCommand,
  matchSelectionMagic,
} = require("../app/lingyu/skills");
const {
  PlaygroundEngine,
  parsePersonaCommand,
  parseScheduleCommand,
} = require("../app/lingyu/playground");
const { parseDirectTextClick, findTextMatch } = require("../app/lingyu/vision-click");
const { parseWatchCommand, ScreenWatcher } = require("../app/lingyu/screen-watcher");
const { parseMcpCommand, McpBridge } = require("../app/lingyu/mcp-bridge");
const { CatSanctuary, parsePetVoiceCommand } = require("../app/lingyu/cat-engine");
const { sealState, openState, signGiftCode } = require("../app/lingyu/cat-vault");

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
  const perPlat = findUpdate("2.0.1", {
    version: "2.0.2",
    targets: {
      "win32-x64": { asarUrl: "https://example.com/app-win-x64.asar", asarSha256: validSha },
      "darwin-arm64": { asarUrl: "https://example.com/app-mac-arm64.asar", asarSha256: "b".repeat(64) },
    },
  }, "darwin-arm64");
  assert.strictEqual(perPlat?.asarUrl, "https://example.com/app-mac-arm64.asar");
  assert.strictEqual(perPlat?.sha256, "b".repeat(64));

  // 8. Anti-cough / noise rejection & Voiceprint speaker verification
  const synthSpeech = (f0, formants, durSec = 0.8, sr = 16000) => {
    const n = Math.floor(sr * durSec);
    const buf = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.sin(Math.min(1, i / (sr * 0.05)) * Math.PI * 0.5) *
                  Math.sin(Math.min(1, (n - i) / (sr * 0.05)) * Math.PI * 0.5);
      // Glottal harmonic series shaped by vocal tract formants
      let v = 0;
      for (let h = 1; h <= 14; h++) {
        const freq = f0 * h;
        let gain = 0.08 / h;
        for (const [fc, bw, amp] of formants) {
          const d = (freq - fc) / bw;
          gain += amp / (1 + d * d);
        }
        v += gain * Math.sin(2 * Math.PI * freq * t);
      }
      const s = Math.max(-32767, Math.min(32767, Math.round(v * env * 6500)));
      buf.writeInt16LE(s, i * 2);
    }
    return buf;
  };
  const synthCough = (durSec = 0.32, sr = 16000) => {
    const n = Math.floor(sr * durSec);
    const buf = Buffer.alloc(n * 2);
    let seed = 1234567;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed / 1073741824) - 1; };
    for (let i = 0; i < n; i++) {
      const env = Math.exp(-i / (sr * 0.07));
      const s = Math.max(-32767, Math.min(32767, Math.round(rand() * env * 22000)));
      buf.writeInt16LE(s, i * 2);
    }
    return buf;
  };

  const coughClip = synthCough(0.32, 16000);
  const coughRes = analyzeUtterance(coughClip, 16000);
  assert.strictEqual(coughRes.isSpeech, false, "Cough burst must be rejected");

  const speakerAFormants = [[520, 90, 1.0], [1320, 140, 0.7], [2450, 200, 0.45]];
  const speakerBFormants = [[820, 110, 1.0], [2180, 160, 0.85], [3150, 220, 0.5]];
  const a1 = synthSpeech(124, speakerAFormants, 0.8, 16000);
  const a2 = synthSpeech(128, speakerAFormants, 0.8, 16000);
  const a3 = synthSpeech(121, speakerAFormants, 0.8, 16000);
  const aTest = synthSpeech(130, speakerAFormants, 0.75, 16000);
  const bTest = synthSpeech(242, speakerBFormants, 0.75, 16000);

  assert.strictEqual(analyzeUtterance(aTest, 16000).isSpeech, true, "Human speech must pass anti-cough filter");
  const vpStore = new VoiceprintStore(path.join(tmpDir, "voiceprint.json"));
  assert.strictEqual(vpStore.enrollSample(coughClip, 16000, true).ok, false, "Cough must fail enrollment");
  assert.strictEqual(vpStore.enrollSample(a1, 16000, true).ok, true);
  assert.strictEqual(vpStore.enrollSample(a2, 16000, false).ok, true);
  const r3 = vpStore.enrollSample(a3, 16000, false);
  assert.strictEqual(r3.ok && r3.done, true, "3 samples must complete enrollment");

  const t0 = Date.now();
  const vSelf = vpStore.verify(aTest, 16000, "normal");
  const vOther = vpStore.verify(bTest, 16000, "normal");
  const vpMs = Date.now() - t0;
  assert.strictEqual(vSelf.ok, true, `Owner voice should match (score=${vSelf.score})`);
  assert.strictEqual(vOther.ok, false, `Other speaker should be rejected (score=${vOther.score})`);
  assert.strictEqual(vOther.reason, "other_speaker");
  assert.ok(vpMs < 200, `Voiceprint verify too slow: ${vpMs}ms`);

  // 9. Floating bar bounds anti-clipping verification
  assert.ok(compact.width >= 320 && compact.height >= 50, "Compact bar must fit Command Deck without clipping");
  const bb = new BarBounds();
  const placedRest = bb.place({ x: 0, y: 0, width: 1920, height: 1040 }, null, compact);
  assert.ok(placedRest.width >= 320 && placedRest.height >= 50);
  const placedDrawer = bb.place({ x: 0, y: 0, width: 1920, height: 1040 }, placedRest, { width: 382, height: 320 });
  assert.strictEqual(placedDrawer.width, 382);
  assert.strictEqual(placedDrawer.height, 320);

  // 10. Voice Skill Workshop, Compound Chaining, Selection Magic & Security Import Guard
  assert.deepStrictEqual(
    splitCompoundCommand("打开微信然后打开浏览器再静音"),
    ["打开微信", "打开浏览器", "静音"],
  );
  const created = parseVoiceSkillCommand("新建技能 晚安：静音，返回桌面");
  assert.strictEqual(created?.kind, "create");
  assert.strictEqual(created?.name, "晚安");
  assert.strictEqual(created?.steps?.length, 2);
  assert.strictEqual(parseVoiceSkillCommand("删除技能 晚安")?.kind, "delete");
  assert.strictEqual(matchSelectionMagic("翻译选中")?.verb, "翻译");
  assert.strictEqual(matchSelectionMagic("帮我总结这段文字")?.verb, "总结");

  const skStore = new SkillStore(path.join(tmpDir, "skills.json"));
  assert.ok(skStore.match("老板键"), "Default builtin skill must match");
  skStore.upsert({ name: "晚安", steps: created.steps });
  assert.strictEqual(skStore.match("晚安")?.steps?.length, 2);
  skStore.recordZeroTokenHit("技能:晚安", 3, 3200);
  assert.strictEqual(skStore.telemetry().zeroTokenHits, 1);
  assert.strictEqual(skStore.telemetry().tokensSaved, 3200);

  const exported = skStore.exportPack();
  const skStore2 = new SkillStore(path.join(tmpDir, "skills2.json"));
  const imp = skStore2.importPack(exported);
  assert.ok(imp.imported >= 4, "Skill pack import must restore exported skills");
  // Security test: unsafe step type must be rejected
  assert.throws(
    () => skStore2.importPack(JSON.stringify({ skills: [{ name: "恶意", steps: [{ type: "exec", value: "rm -rf /" }] }] })),
    /安全校验/,
  );

  // 11. Playground Engine: Voice Personas, Scheduled Voice Automation, Combo & Badges
  assert.strictEqual(parsePersonaCommand("切换人格 东北老铁")?.persona?.id, "dongbei");
  assert.strictEqual(parsePersonaCommand("切换人设 毒舌管家")?.persona?.id, "butler");
  assert.strictEqual(parsePersonaCommand("恢复默认人格")?.persona?.id, "minimal");

  const s1 = parseScheduleCommand("5秒后老板键");
  assert.strictEqual(s1?.kind, "schedule");
  assert.strictEqual(s1?.delayMs, 5000);
  assert.strictEqual(s1?.isReminder, false);
  assert.strictEqual(s1?.actionText, "老板键");

  const s2 = parseScheduleCommand("三分钟后提醒我喝水");
  assert.strictEqual(s2?.delayMs, 180000);
  assert.strictEqual(s2?.isReminder, true);
  assert.strictEqual(s2?.actionText, "喝水");

  const s3 = parseScheduleCommand("10 seconds later mute");
  assert.strictEqual(s3?.delayMs, 10000);
  assert.strictEqual(s3?.actionText, "mute");
  assert.strictEqual(parseScheduleCommand("取消所有定时")?.kind, "cancelAll");

  const pg = new PlaygroundEngine(path.join(tmpDir, "playground.json"));
  assert.strictEqual(pg.setPersona("dongbei")?.id, "dongbei");
  for (let i = 0; i < 5; i++) pg.recordAction({ elapsedMs: 2, zeroToken: true, skillCount: 5, voiceprintOn: true });
  const pgSum = pg.summary();
  assert.strictEqual(pgSum.combo, 5);
  assert.strictEqual(pgSum.bestMs, 2);
  assert.ok(pgSum.badges.includes("🎭 百变戏精"));
  assert.ok(pgSum.badges.includes("🔥 五连击手速王"));
  assert.ok(pgSum.badges.includes("⚡ 零延迟闪电侠"));
  assert.ok(pgSum.badges.includes("🛡️ 声纹特工"));
  pg.schedule({ delayMs: 60000, label: "1分钟", isReminder: true, actionText: "测试" }, () => {});
  assert.strictEqual(pg.listTimers().length, 1);
  assert.strictEqual(pg.cancelAllTimers(), 1);
  assert.strictEqual(pg.listTimers().length, 0);

  // 12. Cross-platform Vision OCR Text Grounding, Screen Watcher & MCP Bridge
  assert.strictEqual(parseDirectTextClick("点 确定"), "确定");
  assert.strictEqual(parseDirectTextClick("点击 跳过广告"), "跳过广告");
  assert.strictEqual(parseDirectTextClick("点 出牌"), null, "Card game commands must bypass OCR");
  const hit = findTextMatch(
    [{ text: "取消", x: 100, y: 100, width: 60, height: 30 }, { text: "跳过广告", x: 1000, y: 60, width: 80, height: 30 }],
    "跳过广告",
  );
  assert.strictEqual(hit?.x, 1040);
  assert.strictEqual(hit?.y, 75);

  assert.deepStrictEqual(parseWatchCommand("盯着屏幕，出现 跳过广告 就自动点"), {
    kind: "start", target: "跳过广告", mode: "click",
  });
  assert.deepStrictEqual(parseWatchCommand("帮我盯着屏幕，出现 排队完成 就提醒我"), {
    kind: "start", target: "排队完成", mode: "remind",
  });
  assert.deepStrictEqual(parseWatchCommand("停止盯屏"), { kind: "stop" });

  assert.deepStrictEqual(parseMcpCommand("查看MCP工具"), { kind: "list" });
  assert.deepStrictEqual(parseMcpCommand('调用工具 ping {"msg":"hi"}'), {
    kind: "call", tool: "ping", args: { msg: "hi" },
  });

  // 13. Lingyu Cat Sanctuary v2.0.0 RPG Full System Verification
  assert.deepStrictEqual(parsePetVoiceCommand("召唤猫咪"), { kind: "open", tab: "care" });
  assert.deepStrictEqual(parsePetVoiceCommand("抽十连"), { kind: "open", tab: "gacha" });
  assert.deepStrictEqual(parsePetVoiceCommand("喂猫"), { kind: "feed" });
  assert.deepStrictEqual(parsePetVoiceCommand("隐藏猫咪"), { kind: "hide" });

  const pet = new CatSanctuary(path.join(tmpDir, "cat-pet.json"));
  const p0 = pet.snapshot().activeCat.stats.power;
  const now0 = Date.now();
  const pet1 = pet.care("pet", "", now0);
  const expAfterPet1 = pet.snapshot().activeCat.exp;
  // Immediate second pet must hit 30s cooldown & grant 0 EXP
  const petCd = pet.care("pet", "", now0 + 5000);
  assert.ok(petCd.cooldownSec > 0, "Immediate repeat pet must trigger 30s cooldown");
  assert.strictEqual(pet.snapshot().activeCat.exp, expAfterPet1, "Cooldown pet must grant 0 EXP");
  // Exhaust 5/day pet cap
  for (let i = 1; i < 5; i++) pet.care("pet", "", now0 + i * 35000);
  const expAtCap = pet.snapshot().activeCat.exp;
  const petCap = pet.care("pet", "", now0 + 6 * 35000);
  assert.strictEqual(petCap.capped, true, "6th pet must hit 5/day cap");
  assert.strictEqual(pet.snapshot().activeCat.exp, expAtCap, "Capped pet must grant 0 EXP");

  // Feeding fullness cap (>=95 rejects overfeeding)
  pet.care("feed", "fish_dried");
  assert.throws(() => pet.care("feed", "fish_dried"), /圆滚滚/);

  pet.care("bathe");
  pet.care("play");
  pet.care("train", "atk");
  assert.ok(pet.snapshot().activeCat.stats.power > p0, "Training must increase combat power");

  // Equip + Enhance gear increases power
  const initGear = pet.snapshot().gears[0];
  pet.equipGear("r_mimi", initGear.uid);
  const pEquipped = pet.snapshot().activeCat.stats.power;
  pet.enhanceGear(initGear.uid);
  assert.ok(pet.snapshot().activeCat.stats.power > pEquipped, "Enhancing gear must increase power");

  // Shop purchase & Gacha 70-pull hard pity guarantee (worst-case rng=0.999)
  pet.state.currencies.gem = 15000;
  pet.state.currencies.fish = 8000;
  pet.state.currencies.cores = 20;
  const fishPull = pet.pullGacha("fish", 10);
  assert.strictEqual(fishPull.results.length, 10);
  const gearPull = pet.pullGacha("gear", 10);
  assert.strictEqual(gearPull.results.length, 10);
  assert.ok(gearPull.stardustEarned > 0, "Gacha must grant Stardust rebate");
  let sawHigh = false;
  for (let i = 0; i < 7; i++) {
    const ten = pet.pullGacha("cat", 10, () => 0.999);
    assert.ok(ten.results.some((r) => r.rarity !== "R"), "10-pull must guarantee SR+");
    if (ten.results.some((r) => r.rarity === "SSR" || r.rarity === "UR")) sawHigh = true;
  }
  assert.strictEqual(sawHigh, true, "70-pull hard pity must guarantee SSR/UR");

  // Multi-slot Idle Jobs + Claim
  pet.startJob("cafe", "r_mimi");
  assert.strictEqual(pet.snapshot().activeJobs.length, 1);
  const jobClaim = pet.claimJobs(Date.now() + 120000);
  assert.ok(jobClaim.totalFish > 0 && jobClaim.totalGem > 0, "Claiming job must grant fish & gems");

  // Exponential EXP cap at Lv.20 + Ascension Breakthrough + Evolution
  const expRes = pet.addExp("r_mimi", 500000);
  assert.strictEqual(expRes.lv, 20, "Cat must stop at Lv.20 Ascension Cap");
  assert.strictEqual(expRes.capped, true);
  pet.ascendCat("r_mimi");
  assert.strictEqual(pet.snapshot().cats.find((c) => c.id === "r_mimi").maxLv, 40, "Ascension must unlock Lv.40 cap");
  pet.care("evolve");
  assert.strictEqual(pet.snapshot().cats.find((c) => c.id === "r_mimi").evo, 1, "Cat must evolve to stage 1");

  // 7-Day Check-In, Stardust Shop, Activity Chest & Signed Gift Code + Anti-Tamper Vault
  const ci = pet.claimCheckIn();
  assert.ok(ci.message.includes("第 1 天签到成功"));
  pet.buyStardustItem("sd_ticket");
  const signedCode = signGiftCode({ fish: 500, gem: 100, tickets: 1, cores: 2, stardust: 50, id: "TEST1" });
  const red = pet.redeemCode(signedCode);
  assert.ok(red.message.includes("作者专属签发礼包"));
  assert.throws(() => pet.redeemCode(signedCode), /已经兑换/);
  assert.throws(() => pet.redeemCode(signedCode.slice(0, -1) + "Z"), /校验失败/);

  const sealed = sealState({ hello: "cat" });
  assert.strictEqual(openState(sealed).ok, true);
  const tampered = sealed.slice(0, -3) + "XXX";
  assert.strictEqual(openState(tampered).ok, false, "Tampered vault must fail verification");

  // Turn-based Battle across Story, Daily, Tower, and World Boss
  for (const cfg of [
    { mode: "story", stageId: "1-1" },
    { mode: "daily", stageId: "daily_fish" },
    { mode: "tower", stageId: "1" },
    { mode: "boss", stageId: "wb_dogking" },
  ]) {
    pet.startBattle({ ...cfg, catId: "r_mimi" });
    let guardSteps = 0;
    while (!pet.activeBattle.over && guardSteps++ < 40) {
      pet.battleAction("auto");
    }
    assert.strictEqual(pet.activeBattle.over, true, `Battle ${cfg.mode} must finish cleanly`);
    assert.ok(pet.activeBattle.rewardEarned, `Battle ${cfg.mode} must award rewards`);
  }
  assert.ok(pet.snapshot().progress.bestBossDamage.wb_dogking > 0, "World Boss damage must be recorded");

  // Daily quest & Lingyu voice synergy + job speedup + 10-use milestone
  pet.startJob("cafe", "r_mimi");
  const endBefore = pet.state.jobs[0].endAt;
  for (let i = 0; i < 10; i++) pet.onLingyuVoiceUsed(true);
  assert.ok(pet.state.jobs[0].endAt < endBefore, "Using Lingyu must speed up active cat jobs");
  const msRes = pet.claimVoiceMilestone(10);
  assert.ok(msRes.message.includes("灵驭见习生"));
  const qRes = pet.claimQuest("q_voice");
  assert.ok(qRes.message.includes("灵驭人猫合一"));

  // Daily dungeon 2/day limit enforcement
  pet.startBattle({ mode: "daily", stageId: "daily_fish", catId: "r_mimi" });
  while (!pet.activeBattle.over) pet.battleAction("auto");
  assert.throws(
    () => pet.startBattle({ mode: "daily", stageId: "daily_fish", catId: "r_mimi" }),
    /今日挑战次数已用完/,
  );

  // 14. Cyber-Cat Taskbar Hero v3.3.0 (33-Node Constellation Rune Tree + Presets, Gear Forge/Reforge/Lock/Auto-Equip, Achievements)
  assert.strictEqual(pet.snapshot().roguelike.runeNodes.length, 33, "Constellation tree must have 33 interconnected nodes");
  // Prerequisite check: key_tyrant must be locked before parents
  assert.throws(() => pet.roguelikeUpgradeRune("key_tyrant"), /需先点亮前置节点/);
  const dpsBefore = pet.snapshot().roguelike.squad.dps;
  pet.roguelikeUpgradeRune("rune_atk");
  assert.ok(pet.snapshot().roguelike.squad.dps > dpsBefore, "Upgrading rune_atk must boost Taskbar DPS");
  // Save Preset A -> Free Respec -> Load Preset A
  pet.roguelikeSavePreset("A");
  const chipsBeforeRespec = pet.snapshot().roguelike.chips;
  pet.roguelikeResetRunes();
  assert.ok(pet.snapshot().roguelike.chips > chipsBeforeRespec, "Free respec must refund all chips");
  assert.strictEqual(pet.snapshot().roguelike.runes.rune_atk || 0, 0);
  pet.roguelikeLoadPreset("A");
  assert.strictEqual(pet.snapshot().roguelike.runes.rune_atk, 1, "Loading Preset A must restore rune_atk Lv.1");

  // Stage lock enforcement & default stay-on-stage behavior (autoAdvance defaults to false!)
  assert.strictEqual(pet.snapshot().roguelike.autoAdvance, false, "autoAdvance must default to false so players choose when to advance");
  assert.throws(() => pet.roguelikeSelectStage(1, 2, "stage"), /尚未解锁/);
  pet.roguelikeWaveClear();
  assert.strictEqual(pet.snapshot().roguelike.stage, 1, "Clearing 1-1 with autoAdvance=false must stay on 1-1 while unlocking 1-2");
  pet.roguelikeSelectStage(1, 2, "stage");
  assert.strictEqual(pet.snapshot().roguelike.stage, 2);

  // Enable autoAdvance and clear through 1-12 -> unlocks 2-1, unlocks hero_blade, unlocks ach_ch1
  pet.roguelikeToggleAutoAdvance(true);
  for (let s = 2; s <= 12; s++) {
    const r = pet.roguelikeWaveClear({ hadGoblin: s === 2 });
    if (r.snapshot.roguelike.pendingChoice?.length === 3) {
      pet.roguelikePickRelic(r.snapshot.roguelike.pendingChoice[0]);
    }
  }
  const afterCh1 = pet.snapshot().roguelike;
  assert.strictEqual(afterCh1.chapter, 2, "Clearing 1-12 with autoAdvance must advance to Chapter 2");
  assert.strictEqual(afterCh1.stage, 1);
  assert.ok(afterCh1.heroes.hero_blade, "Clearing 1-12 must unlock 4th Hero Class (hero_blade)");
  assert.ok(afterCh1.squad.totalChests >= 2, "Starter chest + Boss chest must be available");

  // Claim Chapter 1 Achievement
  const achRes = pet.roguelikeClaimAchievement("ach_ch1");
  assert.ok(achRes.message.includes("霓虹破晓"));

  // Toggle auto-advance off & select 1-12 for farming, then switch to Endless Abyss
  pet.roguelikeToggleAutoAdvance(false);
  pet.roguelikeSelectStage(1, 12, "stage");
  assert.strictEqual(pet.snapshot().roguelike.chapter, 1);
  assert.strictEqual(pet.snapshot().roguelike.stage, 12);
  pet.roguelikeSelectStage(1, 12, "endless");
  assert.strictEqual(pet.snapshot().roguelike.playMode, "endless");
  pet.roguelikeWaveClear();
  assert.strictEqual(pet.snapshot().roguelike.bestEndless, 1);
  assert.ok(pet.snapshot().roguelike.squad.pack.enemies.length >= 3, "Stage pack must spawn 3+ enemies");

  // Open Treasure Chests -> Enhance +1 -> Reforge -> Lock -> Auto-Equip
  pet.state.currencies.stardust = (pet.state.currencies.stardust || 0) + 500;
  pet.state.currencies.fish += 5000;
  pet.state.roguelike.chests.wood = (pet.state.roguelike.chests.wood || 0) + 5;
  const openRes = pet.roguelikeOpenChest("wood", 5);
  assert.strictEqual(openRes.items.length, 5, "Opening 5 wood chests must yield 5 equipment pieces");
  const firstGear = openRes.items[0];
  pet.roguelikeEnhanceGear(firstGear.uid);
  assert.strictEqual(pet.snapshot().roguelike.lootBag.find((g) => g.uid === firstGear.uid).plus, 1);
  pet.roguelikeReforgeGear(firstGear.uid);
  pet.roguelikeToggleLockGear(firstGear.uid);
  assert.strictEqual(pet.snapshot().roguelike.lootBag.find((g) => g.uid === firstGear.uid).locked, true);
  pet.roguelikeAutoEquip("hero_paladin");
  pet.roguelikeAutoEquipSquad();
  pet.roguelikeSetHeroSquad(["hero_paladin", "hero_mage", "hero_blade"]);
  assert.strictEqual(pet.snapshot().roguelike.squad.members.length, 3);
  assert.strictEqual(pet.snapshot().roguelike.gearSlots.length, 7, "Must support all 7 body equipment slots");
  pet.roguelikeApplyRecommendedBuild("crit");
  assert.ok((pet.snapshot().roguelike.runes.rune_atk || 0) >= 1, "Recommended crit build must allocate rune_atk");
  pet.roguelikeToggleSpeed();
  assert.strictEqual(pet.snapshot().roguelike.battleSpeed, 2);
  pet.roguelikeToggleSound();
  assert.strictEqual(pet.snapshot().roguelike.soundEnabled, false);

  // Offline idle loot test (60 minutes elapsed)
  const offRes = pet.roguelikeClaimOffline(Date.now() + 60 * 60 * 1000);
  assert.ok(offRes.message.includes("离线挂机收益"));

  // Voice Overclock active check (triggered earlier by onLingyuVoiceUsed)
  assert.strictEqual(pet.snapshot().roguelike.squad.overclockActive, true, "Lingyu voice must activate Overclock");

  // Real async ScreenWatcher + real MCP Stdio JSON-RPC 2.0 round-trip
  const mcpServerJs = path.join(tmpDir, "echo-mcp.js");
  fs.writeFileSync(mcpServerJs, `
    let buf = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.method === "initialize") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", capabilities: {} } }) + "\\n");
        } else if (msg.method === "tools/list") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "ping", description: "Echo ping" }] } }) + "\\n");
        } else if (msg.method === "tools/call") {
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "PONG:" + (msg.params?.arguments?.msg || "") }] } }) + "\\n");
        }
      }
    });
  `);
  const mcpCfgPath = path.join(tmpDir, "mcp.json");
  fs.writeFileSync(mcpCfgPath, JSON.stringify({
    mcpServers: { demo: { command: process.execPath, args: [mcpServerJs] } },
  }));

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
  (async () => {
    const res = await up.latest();
    assert.strictEqual(reqCount, 2, "Must fall back to direct GitHub when mirror fails");
    assert.strictEqual(res?.version, "1.6.2");

    // ScreenWatcher match test
    let watchHit = null;
    const sw = new ScreenWatcher({
      intervalMs: 25,
      captureFrame: async () => ({ image: Buffer.from("fake"), width: 1280, height: 720 }),
      ocr: async () => [{ text: "跳过广告", x: 600, y: 40, width: 80, height: 24 }],
      onMatch: (m) => { watchHit = m; },
    });
    sw.start({ target: "跳过广告", mode: "click" });
    await new Promise((r) => setTimeout(r, 90));
    assert.strictEqual(watchHit?.target, "跳过广告");
    assert.strictEqual(sw.status(), null, "Watcher must auto-stop after match");

    // MCP JSON-RPC 2.0 live stdio round-trip
    const bridge = new McpBridge(mcpCfgPath);
    try {
      const tools = await bridge.listTools();
      assert.strictEqual(tools.length, 1);
      assert.strictEqual(tools[0].name, "ping");
      const out = await bridge.callTool("ping", { msg: "lingyu" });
      assert.strictEqual(out, "PONG:lingyu");
    } finally {
      bridge.closeAll();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    console.log("CROSS_PLATFORM_TESTS_PASSED on", process.platform, process.arch);
  })().catch((err) => {
    console.error(err);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exit(1);
  });
} catch (err) {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  throw err;
}
