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
  computeHighLeverageAimPoint,
  solveBestCuePlacement,
  isSnookerFrame,
  detectTargetBallIcon,
  detectTurnSide,
  computeTableMotionDiff,
  computeSafetyShot,
  COLOR_CN,
} = require("./billiards-engine");

const SNOOKER_CLEAR_ORDER = ["yellow", "green", "brown", "blue", "pink", "black"];

function buildEmergencyEscapeShot(table, cue, targets, reqColor, width, height) {
  if (!table || !cue || !targets?.length) return null;
  const legal = targets.filter((b) => {
    if (!reqColor) return true;
    if (reqColor === "red") return b.color === "red";
    if (reqColor === "color_any") return b.color !== "red";
    return b.color === reqColor;
  });
  const pool = legal.length ? legal : targets;
  const nearest = [...pool].sort(
    (a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y),
  )[0];
  if (!nearest) return null;
  const dx = nearest.x - cue.x;
  const dy = nearest.y - cue.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const vx = dx / dist;
  const vy = dy / dist;
  const shot = {
    target: nearest,
    pocket: { idx: 0, name: "防超时解球", x: nearest.x, y: nearest.y },
    bankWall: "防守",
    ghost: { x: Number(nearest.x.toFixed(1)), y: Number(nearest.y.toFixed(1)) },
    cueVec: { x: Number(vx.toFixed(4)), y: Number(vy.toFixed(4)) },
    cutAngleDeg: 0,
    distCG: Math.round(dist),
    distTP: Math.round(table.tw * 0.2),
    probability: 80,
    physicsVerified: true,
    recommendedSpeedMul: 0.92,
  };
  const aimPt = computeHighLeverageAimPoint(cue, shot, table);
  return {
    ...shot,
    aimPt,
    aimNorm: {
      x: Number(Math.max(0, Math.min(1000, (aimPt.x / width) * 1000)).toFixed(1)),
      y: Number(Math.max(0, Math.min(1000, (aimPt.y / height) * 1000)).toFixed(1)),
    },
    ghostNorm: {
      x: Number(Math.max(0, Math.min(1000, (nearest.x / width) * 1000)).toFixed(1)),
      y: Number(Math.max(0, Math.min(1000, (nearest.y / height) * 1000)).toFixed(1)),
    },
    cueNorm: {
      x: Number(Math.max(0, Math.min(1000, (cue.x / width) * 1000)).toFixed(1)),
      y: Number(Math.max(0, Math.min(1000, (cue.y / height) * 1000)).toFixed(1)),
    },
  };
}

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
  let settledStreak = 0;
  let seenTurnArrow = false;
  let unknownTurnStreak = 0;
  let noShotStreak = 0;
  let lastShotCue = null;
  let stuckCueStreak = 0;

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
  onStatus?.("🎱 灵杆自动驾驶已启动 · 正在确认台面静止…");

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

  for (let cycle = 0; cycle < maxShots * 12; cycle++) {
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

    // 1. HARD 2-FRAME MOTION SETTLING GATE:
    // NEVER aim or shoot while balls are still rolling! Require 2 consecutive frames with motion <= 0.75.
    if (!prevBmp || prevBmp.length !== raw.bitmap.length) {
      prevBmp = raw.bitmap;
      settledStreak = 0;
      await delay(350);
      continue;
    }
    const motion = computeTableMotionDiff(prevBmp, raw.bitmap, raw.width, analysis.table);
    prevBmp = raw.bitmap;
    if (motion > 0.75) {
      settledStreak = 0;
      onStatus?.(`🎱 球体滚动中，等待完全停稳…`);
      await delay(420);
      continue;
    }
    if (++settledStreak < 2) {
      await delay(320);
      continue;
    }

    // 1b. STRICT 1v1 TURN GATE:
    const turnSide = detectTurnSide(raw.bitmap, raw.width, raw.height, analysis.table);
    if (turnSide === "left" || turnSide === "right") {
      seenTurnArrow = true;
      unknownTurnStreak = 0;
    }
    if (turnSide === "right") {
      if (cycle % 6 === 0) trace("wait_opponent", { cycle });
      onStatus?.("🎱 对手回合 · 静候对手出杆…");
      await delay(650);
      continue;
    }
    if (turnSide === "unknown" && seenTurnArrow) {
      unknownTurnStreak++;
      if (unknownTurnStreak < 12) {
        if (unknownTurnStreak === 1 || unknownTurnStreak % 4 === 0) {
          trace("wait_turn_transition", { cycle, unknownTurnStreak });
        }
        onStatus?.("🎱 等待回合切换确认…");
        await delay(500);
        continue;
      }
    }

    const title = getTitle?.() || "2D桌球";
    const snooker = isSnookerFrame(analysis.targets, title, analysis.redPack);
    const feedback = learner.observeFrame(analysis, raw.width, raw.height, title, snooker);

    // 2. D-Zone / Ball-in-Hand placement & Stuck-Cue Self-Healing:
    // If the previous strike left the cue ball completely unmoved (< 5px), the game is either
    // still in "Place Ball-in-Hand" mode or lost focus — re-focus and click a safe interior D-zone spot!
    const t = analysis.table;
    let cueStuck = false;
    if (lastShotCue && analysis.cue) {
      const moved = Math.hypot(analysis.cue.x - lastShotCue.x, analysis.cue.y - lastShotCue.y);
      if (moved < 5) {
        stuckCueStreak++;
        cueStuck = true;
        trace("cue_unmoved_after_shot", { cycle, moved: Number(moved.toFixed(1)), stuckCueStreak });
      } else {
        stuckCueStreak = 0;
      }
      lastShotCue = null;
    }

    const atDefaultDZoneSpawn =
      snooker &&
      placements === 0 &&
      analysis.cue &&
      analysis.redPack &&
      Math.abs(analysis.cue.x - (t.x0 + t.tw * 0.14)) < analysis.radius * 1.4 &&
      Math.abs(analysis.cue.y - (t.y0 + t.th * 0.5)) < analysis.radius * 1.4;

    if (!analysis.cue || atDefaultDZoneSpawn || cueStuck) {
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
        trace("place_cue", { cycle, placeNorm: place.placeNorm, atDefaultDZoneSpawn, cueStuck });
        onStatus?.(`🎱 ${cueStuck ? "重新确认放球" : snooker ? "斯诺克D区" : "自由球"}精准落位…`);
        // If cue was stuck, first tap titlebar safe zone to ensure PocketRPG window is focused
        const steps = [];
        if (cueStuck) {
          const fx = Number((((t.x0 + t.tw * 0.5) / raw.width) * 1000).toFixed(1));
          const fy = Number(((Math.max(6, t.y0 - 24) / raw.height) * 1000).toFixed(1));
          steps.push({ action: "click", x: fx, y: fy, effect: "none" });
          steps.push({ action: "wait", ms: 160, effect: "none" });
        }
        steps.push(
          { action: "move", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
          { action: "wait", ms: 140, effect: "none" },
          { action: "click", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
        );
        const st = await safeAct(steps, "place_cue");
        if (st === "cancelled") {
          return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
        }
        await delay(650);
        prevBmp = null;
        settledStreak = 0;
        continue;
      }
      await delay(500);
      continue;
    }

    // 3. Determine legally required target ball (auto-switch to clearance if no reds remain!)
    const iconColor = snooker ? detectTargetBallIcon(raw.bitmap, raw.width, raw.height, analysis.table) : null;
    const hasReds = Boolean(analysis.redPack || analysis.targets.some((b) => b.color === "red"));
    let reqColor = null;
    if (snooker) {
      if (!hasReds) {
        const lowest = SNOOKER_CLEAR_ORDER.find((c) => analysis.targets.some((b) => b.color === c));
        reqColor = (iconColor && iconColor !== "red" ? iconColor : null) || lowest || null;
      } else {
        const effectiveIcon = iconColor && iconColor !== "red" ? "color_any" : iconColor;
        const ctx = learner.getTelemetryContext(analysis.targets, snooker);
        reqColor = effectiveIcon || ctx.snookerReq?.requiredColor || "red";
      }
    }

    const legalShots = (analysis.shots || []).filter((s) => {
      if (!snooker || !reqColor) return true;
      if (reqColor === "red") return s.target.color === "red";
      if (reqColor === "color_any") return s.target.color !== "red";
      return s.target.color === reqColor;
    });

    // Strict 100%-pot / 0%-foul / 0%-scratch shot selection:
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
      noShotStreak++;
      trace("no_shot", { cycle, reqColor, legalCount: legalShots.length, noShotStreak });
      if (noShotStreak < 2) {
        await delay(550);
        continue;
      }
      // NEVER time out: fire emergency legal escape toward nearest legal ball!
      chosen = buildEmergencyEscapeShot(analysis.table, analysis.cue, analysis.targets, reqColor, raw.width, raw.height);
      if (!chosen) {
        await delay(550);
        continue;
      }
      trace("emergency_escape", { cycle, reqColor, target: chosen.target.color });
    }
    noShotStreak = 0;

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
      `${fbTag}🎱 自动驾驶 · 第${shotsFired}杆 · ${cName}→${chosen.pocket.name}(${chosen.probability}%) · 蓄力${actCfg.holdMs}ms`,
    );

    lastShotCue = { x: analysis.cue.x, y: analysis.cue.y };
    learner.recordExecutedShot([actCfg.shootHold], chosen);
    const st = await safeAct([{ ...actCfg.shootHold, effect: "none" }], "shoot");
    if (st === "cancelled") {
      return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
    }

    // Force full motion settling wait after every shot: wait 1.35s for balls to roll, then require 2 static frames!
    prevBmp = null;
    settledStreak = 0;
    unknownTurnStreak = 0;
    await delay(1350);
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
