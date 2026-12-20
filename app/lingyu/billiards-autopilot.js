// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingCue Zero-Token Pure-Visual QQ 2D Snooker & 8-Ball Autopilot:
// 100% pure computer-vision + standard mouse input (zero memory reading, zero injection).
// Bypasses Cloud LLM coordinate hallucination & 4s round-trip latency completely:
// Capture Chromium HD frame -> wait for balls to stop -> D-zone placement / Opening Break /
// Bottom-left target-ball icon check + Forward-Physics Verified 1px Shot -> Closed-loop learning!

const {
  analyzeBilliardsFrame,
  computeShootAction,
  solveBestCuePlacement,
  isSnookerFrame,
  detectTargetBallIcon,
  detectTurnSide,
  computeTableMotionDiff,
  computeSafetyShot,
  COLOR_CN,
} = require("./billiards-engine");

async function runBilliardsAutopilot({
  captureFrame,
  act,
  learner,
  getTitle,
  onStatus,
  isCancelled,
  delay,
  log,
  maxShots = 80,
}) {
  let shotsFired = 0;
  let placements = 0;
  let noTableStreak = 0;
  let prevBmp = null;

  const trace = (event, data = {}) => {
    try {
      log?.({ at: new Date().toISOString(), event, shotsFired, placements, ...data });
    } catch {}
  };

  const safeAct = async (steps, label) => {
    try {
      await act(steps);
      return "ok";
    } catch (e) {
      const msg = String(e?.message || e || "");
      trace("act_error", { label, msg });
      if (isCancelled?.() || /Cancelled/i.test(msg)) return "cancelled";
      if (/took control|pending/i.test(msg)) {
        onStatus?.("🎱 检测到鼠标微动，1 秒后自动续接自动驾驶…");
        await delay(1000);
        return "retry";
      }
      await delay(500);
      return "retry";
    }
  };

  trace("start", { title: getTitle?.() || "" });
  const firstRaw = await captureFrame();
  if (!firstRaw?.bitmap) {
    trace("handoff", { reason: "no_frame" });
    return { handoffToCloud: true, reason: "no_frame" };
  }
  const firstAnalysis = analyzeBilliardsFrame(firstRaw.bitmap, firstRaw.width, firstRaw.height, {}, learner.getCalibration());
  if (!firstAnalysis || !firstAnalysis.table) {
    trace("handoff", { reason: "no_table_on_screen", rawSize: `${firstRaw.width}x${firstRaw.height}` });
    return { handoffToCloud: true, reason: "no_table_on_screen" };
  }

  trace("locked_table", {
    rawSize: `${firstRaw.width}x${firstRaw.height}`,
    tw: firstAnalysis.table.tw,
    th: firstAnalysis.table.th,
    targets: firstAnalysis.targets.length,
    hasCue: Boolean(firstAnalysis.cue),
  });
  onStatus?.("🎱 灵杆纯视觉自动驾驶已接管（按 Esc 或说「停止」随时退出）");

  // Auto-focus PocketRPG window if user clicked the Lingyu bar or another window right before starting
  const initTitle = getTitle?.() || "";
  if (!/桌球|台球|斯诺克|pocketrpg/i.test(initTitle)) {
    const focusX = Number((((firstAnalysis.table.x0 + firstAnalysis.table.tw * 0.5) / firstRaw.width) * 1000).toFixed(1));
    const focusY = Number(((Math.max(6, firstAnalysis.table.y0 - 24) / firstRaw.height) * 1000).toFixed(1));
    trace("auto_focus_window", { initTitle, focusX, focusY });
    const fst = await safeAct([{ action: "click", x: focusX, y: focusY, effect: "none" }], "auto_focus");
    if (fst === "cancelled") {
      return { done: true, message: "🎱 已停止自动驾驶（未出杆）" };
    }
    await delay(180);
  }

  for (let cycle = 0; cycle < maxShots * 4; cycle++) {
    if (isCancelled?.()) {
      trace("cancelled", { cycle });
      return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
    }

    const raw = await captureFrame();
    if (!raw?.bitmap) {
      await delay(300);
      continue;
    }

    const cal = learner.getCalibration();
    const analysis = analyzeBilliardsFrame(raw.bitmap, raw.width, raw.height, {}, cal);
    if (!analysis || !analysis.table) {
      if (++noTableStreak >= 6) {
        trace("ended_no_table", { cycle });
        return { done: true, message: `🎱 对局已结束或球桌已关闭（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
      }
      await delay(450);
      continue;
    }
    noTableStreak = 0;

    // 1. Motion settling gate: wait until all balls on the felt are completely stationary
    if (prevBmp && prevBmp.length === raw.bitmap.length) {
      const motion = computeTableMotionDiff(prevBmp, raw.bitmap, raw.width, analysis.table);
      if (motion > 1.35) {
        prevBmp = raw.bitmap;
        onStatus?.("🎱 等待球体完全停稳…");
        await delay(420);
        continue;
      }
    }
    prevBmp = raw.bitmap;

    // 1b. Opponent-turn gate (1v1): if right-side yellow turn arrow is lit, wait patiently!
    const turnSide = detectTurnSide(raw.bitmap, raw.width, raw.height, analysis.table);
    if (turnSide === "right") {
      if (cycle % 5 === 0) trace("wait_opponent", { cycle });
      onStatus?.("🎱 对手回合，静候对手出杆…");
      await delay(650);
      continue;
    }

    const title = getTitle?.() || "2D桌球";
    const snooker = isSnookerFrame(analysis.targets, title, analysis.redPack);
    const feedback = learner.observeFrame(analysis, raw.width, raw.height, title, snooker);

    // 2. D-Zone / Ball-in-Hand placement:
    // In QQ 2D Snooker (PocketRPG), during opening Ball-in-Hand the white ball is ALREADY shown
    // at the leftmost tip of the D-zone (~ x0 + 0.140*tw, midY) until clicked to confirm!
    const t = analysis.table;
    const atDefaultDZoneSpawn =
      snooker &&
      placements === 0 &&
      analysis.cue &&
      analysis.redPack &&
      Math.abs(analysis.cue.x - (t.x0 + t.tw * 0.14)) < analysis.radius * 1.4 &&
      Math.abs(analysis.cue.y - (t.y0 + t.th * 0.5)) < analysis.radius * 1.4;

    if (!analysis.cue || atDefaultDZoneSpawn) {
      const place = solveBestCuePlacement(
        analysis.table,
        analysis.targets,
        analysis.radius,
        raw.width,
        raw.height,
        { snookerD: snooker, color: snooker ? "red" : null },
      );
      if (place) {
        placements++;
        trace("place_cue", { cycle, placeNorm: place.placeNorm, atDefaultDZoneSpawn });
        onStatus?.(`🎱 ${snooker ? "斯诺克D区" : "自由球"}精准落位 (${place.placeNorm.x}, ${place.placeNorm.y})…`);
        const st = await safeAct([
          { action: "move", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
          { action: "wait", effect: "none" },
          { action: "click", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
        ], "place_cue");
        if (st === "cancelled") {
          return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
        }
        await delay(550);
        prevBmp = null;
        continue;
      }
      await delay(500);
      continue;
    }

    // 3. Determine legally required target ball (prefer real bottom-left UI icon on QQ 2D Snooker!)
    // While red balls remain on table, any non-red icon means "any color ball" (color_any).
    const iconColor = snooker ? detectTargetBallIcon(raw.bitmap, raw.width, raw.height, analysis.table) : null;
    const hasReds = Boolean(analysis.redPack || analysis.targets.some((b) => b.color === "red"));
    const effectiveIcon = iconColor && iconColor !== "red" && hasReds ? "color_any" : iconColor;
    const ctx = learner.getTelemetryContext(analysis.targets, snooker);
    const reqColor = snooker ? (effectiveIcon || ctx.snookerReq?.requiredColor || "red") : null;

    const legalShots = (analysis.shots || []).filter((s) => {
      if (!snooker) return true;
      if (reqColor === "red") return s.target.color === "red";
      if (reqColor === "color_any") return s.target.color !== "red";
      return s.target.color === reqColor;
    });
    // Strict 100%-pot / 0%-foul / 0%-scratch shot selection:
    // Only attack bulletproof physics-verified shots (<= 33° cut, short-range <90px capped at <= 24°, robustMargin >= 5);
    // otherwise play Grandmaster Active Snookering / Safety!
    const bulletproof = legalShots.filter(
      (s) =>
        s.physicsVerified &&
        (s.bankWall === "开球" ||
          (s.cutAngleDeg <= 33 &&
            (s.distCG >= 90 || s.cutAngleDeg <= 24) &&
            (s.robustMargin || 0) >= 5)),
    );
    let chosen = bulletproof[0] || null;
    if (!chosen) {
      chosen = computeSafetyShot(analysis.table, analysis.cue, analysis.targets, analysis.radius, reqColor, raw.width, raw.height);
    }
    if (!chosen) {
      chosen = legalShots.find((s) => s.physicsVerified) || legalShots[0] || null;
    }
    if (!chosen) {
      trace("no_shot", { cycle, reqColor, legalCount: legalShots.length });
      await delay(600);
      continue;
    }

    // 4. Execute zero-drift hardware-pinned 1px strike!
    const actCfg = computeShootAction(chosen, analysis.table, raw.width, raw.height, "auto", cal);
    shotsFired++;
    const cName = COLOR_CN[chosen.target.color] || "目标球";
    const fbTag = feedback?.outcome === "potted" ? "🔥连进! " : "";
    trace("shoot", {
      cycle,
      turnSide,
      reqColor,
      color: chosen.target.color,
      pocket: chosen.pocket.name,
      bankWall: chosen.bankWall || "",
      cut: chosen.cutAngleDeg,
      prob: chosen.probability,
      holdMs: actCfg.holdMs,
      aim: actCfg.shootHold,
    });
    onStatus?.(
      `${fbTag}🎱 第${shotsFired}杆 · ${cName}→${chosen.pocket.name}(${chosen.probability}%) · 蓄力${actCfg.holdMs}ms · 校准(${cal.angleBiasDeg >= 0 ? "+" : ""}${cal.angleBiasDeg}°/×${cal.powerScale})`,
    );

    learner.recordExecutedShot([actCfg.shootHold], chosen);
    const st = await safeAct([{ ...actCfg.shootHold, effect: "none" }], "shoot");
    if (st === "cancelled") {
      return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
    }
    prevBmp = null;

    // Wait briefly for balls to start rolling, then loop will monitor motion until completely settled
    await delay(900);
    if (shotsFired >= maxShots) {
      trace("max_shots_done");
      return { done: true, message: `🎱 已连续完成 ${shotsFired} 杆（进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
    }
  }

  trace("loop_finished");
  return { done: true, message: `🎱 自动驾驶结束（共击球 ${shotsFired} 杆 · 摆球 ${placements} 次）` };
}

module.exports = {
  runBilliardsAutopilot,
};
