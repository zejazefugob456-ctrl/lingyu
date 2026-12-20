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
  captureTableMotionSample,
  diffTableMotionSamples,
  measureAimGuidelineErrorDeg,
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
  focusGame,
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
  let prevSample = null;
  let settledStreak = 0;
  let seenTurnArrow = false;
  let unknownTurnStreak = 0;
  let noShotStreak = 0;
  let lastShotCue = null;
  let lastShotAimPx = null;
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

  // Silently focus PocketRPG via Win32 SetForegroundWindow (NEVER click the top toolbar where [播放/录像] buttons live!)
  const initTitle = getTitle?.() || "";
  if (!/桌球|台球|斯诺克|pocketrpg/i.test(initTitle)) {
    try {
      focusGame?.();
      trace("silent_focus_window", { initTitle });
      await delay(180);
    } catch {}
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

    // 1. HARD 2-FRAME INDEPENDENT-MEMORY MOTION SETTLING GATE:
    // Uses standalone ~130KB table RGB snapshot so driver.capture(0)'s mutable GDI buffer can NEVER overwrite prevSample!
    const curSample = captureTableMotionSample(raw.bitmap, raw.width, analysis.table);
    if (!prevSample) {
      prevSample = curSample;
      settledStreak = 0;
      await delay(360);
      continue;
    }
    const motion = diffTableMotionSamples(prevSample, curSample);
    prevSample = curSample;
    // Live PocketRPG still-table micro-shimmer is 0..16px; any rolling ball produces 40..1900px!
    if (motion > 22) {
      if (settledStreak === 0 && cycle % 4 === 0) {
        trace("balls_rolling", { cycle, motionPx: motion });
      }
      settledStreak = 0;
      onStatus?.(`🎱 球体滚动中，等待完全停稳…`);
      await delay(360);
      continue;
    }
    if (++settledStreak < 2) {
      await delay(360);
      continue;
    }

    // 1b. STRICT 1v1 TURN GATE (from cycle 0!):
    // In QQ 2D Snooker 1v1, the left yellow arrow ("left") is ALWAYS lit ONLY during our turn.
    // Never place ball or shoot during opening countdown, opponent break-off, or opponent's turn!
    const title = getTitle?.() || "2D桌球";
    const snooker = isSnookerFrame(analysis.targets, title, analysis.redPack);
    const turnSide = detectTurnSide(raw.bitmap, raw.width, raw.height, analysis.table);
    if (turnSide === "left" || turnSide === "right") {
      seenTurnArrow = true;
      unknownTurnStreak = 0;
    }
    const is1v1Snooker = snooker && /pocketrpg|2d桌球|斯诺克/i.test(title);
    if (turnSide === "right" || ((seenTurnArrow || is1v1Snooker) && turnSide !== "left")) {
      unknownTurnStreak++;
      // If we waited for opponent's turn/break-off, opening placement belongs to opponent — never misclick D-zone!
      if (unknownTurnStreak >= 3 && placements === 0) placements = 1;
      if (unknownTurnStreak === 1 || unknownTurnStreak % 8 === 0) {
        trace("wait_opponent", { cycle, turnSide, unknownTurnStreak });
      }
      onStatus?.(`🎱 对手回合 / 等待轮到我方出杆…（已进 ${learner.hits} 球）`);
      await delay(550);
      continue;
    }

    const feedback = learner.observeFrame(analysis, raw.width, raw.height, title, snooker);

    // 2. D-Zone / Ball-in-Hand placement & Ball-Following-Mouse Detection:
    // In QQ 2D Snooker, during opening Ball-in-Hand (redPack intact) or after an opponent foul,
    // the white ball FOLLOWS the mouse cursor until left-clicked cleanly inside the D-zone!
    const t = analysis.table;
    let needsBallPlacement = false;
    let placementReason = "";

    if (!analysis.cue) {
      needsBallPlacement = true;
      placementReason = "no_cue";
    } else if (snooker && analysis.redPack && placements === 0) {
      // Opening rack with intact 15-red triangle: ALWAYS place cue ball cleanly in D-zone first!
      needsBallPlacement = true;
      placementReason = "opening_dzone";
    } else if (lastShotCue && analysis.cue) {
      const movedFromLast = Math.hypot(analysis.cue.x - lastShotCue.x, analysis.cue.y - lastShotCue.y);
      const jumpedToMouse = lastShotAimPx
        ? Math.hypot(analysis.cue.x - lastShotAimPx.x, analysis.cue.y - lastShotAimPx.y) < analysis.radius * 3.2
        : false;
      if (movedFromLast < 5 || jumpedToMouse) {
        // Shot did NOT actually fire — game is still in Ball-in-Hand! Roll back phantom shot counter.
        if (shotsFired > 0) shotsFired--;
        stuckCueStreak++;
        needsBallPlacement = true;
        placementReason = jumpedToMouse ? "cue_followed_mouse" : "cue_unmoved";
        trace("ball_in_hand_detected", { cycle, placementReason, movedFromLast: Number(movedFromLast.toFixed(1)), stuckCueStreak });
      } else {
        stuckCueStreak = 0;
      }
      lastShotCue = null;
      lastShotAimPx = null;
    }

    if (needsBallPlacement) {
      let place = solveBestCuePlacement(
        analysis.table,
        analysis.targets,
        analysis.radius,
        raw.width,
        raw.height,
        { snookerD: snooker, color: snooker ? "red" : null },
      );
      // Guaranteed rock-solid fallback spot strictly inside the D-zone semicircle if solver returns null
      if (!place && snooker) {
        const baulkX = t.x0 + t.tw * 0.2266;
        const midY = (t.y0 + t.y1) * 0.5;
        const dRadius = t.th * 0.1613;
        const px = baulkX - dRadius * 0.42;
        const py = midY - dRadius * 0.32;
        place = {
          placePx: { x: px, y: py },
          placeNorm: {
            x: Number(((px / raw.width) * 1000).toFixed(3)),
            y: Number(((py / raw.height) * 1000).toFixed(3)),
          },
        };
      }
      if (place) {
        // ZERO-CLICK BALL-IN-HAND PROBE:
        // Move cursor to D-zone WITHOUT clicking first! Only if the white ball ACTUALLY follows the cursor
        // (or no cue ball existed) do we left-click to place it. Prevents EVER misfiring during normal play!
        if (analysis.cue && placementReason !== "no_cue") {
          const probeSt = await safeAct([
            { action: "move", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
            { action: "wait", ms: 160, effect: "none" },
          ], "probe_ball_in_hand");
          if (probeSt === "cancelled") {
            return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
          }
          const probeRaw = await captureFrame();
          const probeA = probeRaw?.bitmap
            ? analyzeBilliardsFrame(probeRaw.bitmap, probeRaw.width, probeRaw.height, {}, cal)
            : null;
          const cueFollowed =
            !probeA?.cue ||
            Math.hypot(probeA.cue.x - place.placePx.x, probeA.cue.y - place.placePx.y) < analysis.radius * 2.8;
          if (!cueFollowed) {
            placements = Math.max(1, placements);
            trace("probe_not_ball_in_hand", { cycle, placementReason, cuePos: probeA.cue });
            // Cue ball is already locked on table — proceed directly to real shot calculation!
            needsBallPlacement = false;
          }
        }
      }
      if (needsBallPlacement && place) {
        placements++;
        trace("place_cue", { cycle, placeNorm: place.placeNorm, placementReason });
        onStatus?.(`🎱 ${snooker ? "斯诺克D区" : "自由球"}精准落位确认中…`);
        if (placementReason !== "opening_dzone") {
          try { focusGame?.(); } catch {}
          await delay(120);
        }
        // Move cleanly into D-zone -> wait 160ms -> left-click to lock ball -> nudge cursor 90px right to verify lock!
        const verifyX = Number(Math.min(990, ((place.placePx.x + analysis.radius * 6) / raw.width) * 1000).toFixed(3));
        const verifyY = place.placeNorm.y;
        const steps = [
          { action: "move", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
          { action: "wait", ms: 160, effect: "none" },
          { action: "click", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
          { action: "wait", ms: 120, effect: "none" },
          { action: "move", x: verifyX, y: verifyY, effect: "none" },
        ];
        const st = await safeAct(steps, "place_cue");
        if (st === "cancelled") {
          return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
        }
        await delay(450);
        prevSample = null;
        settledStreak = 0;
        continue;
      }
      if (needsBallPlacement) {
        await delay(500);
        continue;
      }
    }

    // 3. Determine legally required target ball (prefer real bottom-left UI icon on QQ 2D Snooker!)
    const iconColor = snooker ? detectTargetBallIcon(raw.bitmap, raw.width, raw.height, analysis.table) : null;
    const redBalls = analysis.targets.filter((b) => b.color === "red");
    const nonRedBalls = analysis.targets.filter((b) => b.color !== "red");
    // In Snooker clearance (no redPack, <=6 balls total, and no real red balls), strictly enforce yellow->green->brown->blue->pink->black!
    const inClearance =
      snooker &&
      !analysis.redPack &&
      (redBalls.length === 0 || (analysis.targets.length <= 6 && iconColor && iconColor !== "red" && nonRedBalls.some((b) => b.color === iconColor)));
    let reqColor = null;
    if (snooker) {
      if (inClearance) {
        const lowest = SNOOKER_CLEAR_ORDER.find((c) => analysis.targets.some((b) => b.color === c));
        reqColor = (iconColor && iconColor !== "red" && analysis.targets.some((b) => b.color === iconColor) ? iconColor : null) || lowest || null;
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

    // Aggressive-yet-Safe Must-Win Shot Selection:
    // T1: Any physics-verified zero-scratch/zero-foul pot <= 38° (straightest & highest margin first — NEVER pass up 5°/21° easy pots!)
    // T2: Clean unobstructed geometric pot <= 32° with wide real pocket-mouth window (feasibleArcDeg >= 1.2°)
    // T3: Controlled soft safety / escape ONLY when NO clean pot exists!
    const tier1 = legalShots.filter(
      (s) =>
        s.physicsVerified &&
        (s.bankWall === "开球" || s.cutAngleDeg <= 38),
    );
    const tier2 = tier1.length
      ? []
      : legalShots.filter(
          (s) =>
            !s.bankWall &&
            s.cutAngleDeg <= 32 &&
            (s.feasibleArcDeg || 0) >= 1.2 &&
            (s.probability || 0) >= 72,
        );
    let chosen = tier1[0] || tier2[0] || null;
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

    // 4. Visual-Servoing White-Guideline Closed-Loop Alignment + Real Power-Bar Strike!
    const actCfg = computeShootAction(chosen, analysis.table, raw.width, raw.height, "auto", cal);
    let finalHoldStep = { ...actCfg.shootHold, effect: "none", tableBox: analysis.table };

    // Move mouse to aimPt first, read the game's OWN white dashed guideline, and servo-correct any angle drift (>0.18°)!
    if (chosen.aimPt) {
      const preSt = await safeAct([
        { action: "move", x: finalHoldStep.x, y: finalHoldStep.y, effect: "none" },
        { action: "wait", ms: 130, effect: "none" },
      ], "servo_aim_move");
      if (preSt === "cancelled") {
        return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
      }
      const servoRaw = await captureFrame();
      if (servoRaw?.bitmap) {
        const gErr = measureAimGuidelineErrorDeg(servoRaw.bitmap, servoRaw.width, servoRaw.height, analysis.cue, chosen.aimPt);
        if (gErr && Math.abs(gErr.errDeg) > 0.18 && Math.abs(gErr.errDeg) < 4.5) {
          const corrRad = (-gErr.errDeg * Math.PI) / 180;
          const dx = chosen.aimPt.x - analysis.cue.x;
          const dy = chosen.aimPt.y - analysis.cue.y;
          const nxPx = analysis.cue.x + dx * Math.cos(corrRad) - dy * Math.sin(corrRad);
          const nyPx = analysis.cue.y + dx * Math.sin(corrRad) + dy * Math.cos(corrRad);
          finalHoldStep.x = Number(Math.max(0, Math.min(1000, (nxPx / raw.width) * 1000)).toFixed(3));
          finalHoldStep.y = Number(Math.max(0, Math.min(1000, (nyPx / raw.height) * 1000)).toFixed(3));
          trace("guideline_servo_adjust", { cycle, errDeg: gErr.errDeg, dots: gErr.count, corrected: { x: finalHoldStep.x, y: finalHoldStep.y } });
        }
      }
    }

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
      powerPct: actCfg.targetPowerPct,
      cuePx: { x: Number(analysis.cue.x.toFixed(1)), y: Number(analysis.cue.y.toFixed(1)) },
      tgtPx: { x: Number(chosen.target.x.toFixed(1)), y: Number(chosen.target.y.toFixed(1)) },
      pktPx: { x: Number(chosen.pocket.x.toFixed(1)), y: Number(chosen.pocket.y.toFixed(1)) },
      aimPx: chosen.aimPt ? { x: chosen.aimPt.x, y: chosen.aimPt.y } : null,
      aim: finalHoldStep,
    });
    onStatus?.(
      `${fbTag}🎱 自动驾驶 · 第${shotsFired}杆 · ${cName}→${chosen.pocket.name}(${chosen.probability}%) · 力度${Math.round((actCfg.targetPowerPct || 0.46) * 100)}%`,
    );

    lastShotCue = { x: analysis.cue.x, y: analysis.cue.y };
    lastShotAimPx = chosen.aimPt ? { x: chosen.aimPt.x, y: chosen.aimPt.y } : null;
    learner.recordExecutedShot([finalHoldStep], chosen);
    const st = await safeAct([finalHoldStep], "shoot");
    if (st === "cancelled") {
      return { done: true, message: `🎱 已停止自动驾驶（共击球 ${shotsFired} 杆 · 进袋 ${learner.hits}/${learner.hits + learner.misses}）` };
    }

    // Force full motion settling wait after every shot: wait 650ms for strike launch,
    // then monitor independent table snapshots until ALL balls come to a dead stop for 2 consecutive frames!
    prevSample = null;
    settledStreak = 0;
    unknownTurnStreak = 0;
    await delay(650);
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
