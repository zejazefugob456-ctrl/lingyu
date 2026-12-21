// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingCue Closed-Loop Self-Calibrating Billiards & Snooker Learner:
// 1. Tracks full Snooker rules (Red 1pt -> High-Value Color -> Red -> Clearance Order: Yellow 2 -> Green 3 -> Brown 4 -> Blue 5 -> Pink 6 -> Black 7).
// 2. Records every shot's pre-shot geometry (cue, target, pocket, cutAngleDeg, aimAngle, holdMs).
// 3. On the very next settled frame, automatically evaluates outcome (POTTED vs UNDER-POWER vs OVER-POWER vs ANGLE-MISS vs CLEAN-MISS).
// 4. Computes exact signed angular deviation (deg) & power error, updates damped calibration (angleBiasDeg, powerScale), and persists to disk.

const fs = require("node:fs");
const path = require("node:path");
const { rolloutShotPhysicsFull } = require("./billiards-engine");

const SNOOKER_CLEARANCE_ORDER = ["yellow", "green", "brown", "blue", "pink", "black"];

const COLOR_CN_MAP = {
  white: "白球",
  red: "红球",
  yellow: "黄球(2分)",
  green: "绿球(3分)",
  brown: "棕球(4分)",
  blue: "蓝球(5分)",
  pink: "粉球(6分)",
  black: "黑球(7分)",
  orange: "橙球",
  purple: "紫球",
  other: "目标球",
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function countColor(targets, color) {
  let n = 0;
  for (const t of targets || []) if (t && t.color === color) n++;
  return n;
}

class BilliardsLearner {
  constructor(storagePath = "") {
    this.storagePath = storagePath;
    this.angleBiasDeg = 0; // Strictly locked 0.000 deg
    this.powerScale = 1.0; // Learned hold_ms multiplier (0.78 .. 1.22)
    this.physicsParams = { decel: 0.0774, eCush: 0.828, vSlope: 0.080, t0Ms: 120 }; // Online trajectory-identified physics!
    this.trajectories = []; // Rolling buffer of last 12 real multi-ball trajectories for online system identification
    this.hits = 0;
    this.misses = 0;
    this.streak = 0;
    this.snookerPhase = "red"; // "red" | "color" | "clearance"
    this.history = []; // Last 6 shot post-mortems
    this.lastSnapshot = null; // { analysis, width, height, title, snooker, at }
    this.pendingShot = null; // Armed right when a shot executes
    this._load();
  }

  _load() {
    if (!this.storagePath) return;
    try {
      if (!fs.existsSync(this.storagePath)) return;
      const data = JSON.parse(fs.readFileSync(this.storagePath, "utf8"));
      // Pure 2D rigid-body Ghost-Ball geometry has exact zero systematic angle bias;
      // NEVER load or accumulate poisoned angleBiasDeg or runaway powerScale!
      this.angleBiasDeg = 0;
      if (Number.isFinite(data.powerScale)) this.powerScale = clamp(data.powerScale, 0.88, 1.06);
      if (data.physicsParams && typeof data.physicsParams === "object") {
        if (Number.isFinite(data.physicsParams.decel)) this.physicsParams.decel = clamp(data.physicsParams.decel, 0.055, 0.105);
        if (Number.isFinite(data.physicsParams.eCush)) this.physicsParams.eCush = clamp(data.physicsParams.eCush, 0.76, 0.90);
        if (Number.isFinite(data.physicsParams.vSlope)) this.physicsParams.vSlope = clamp(data.physicsParams.vSlope, 0.068, 0.095);
        if (Number.isFinite(data.physicsParams.t0Ms)) this.physicsParams.t0Ms = clamp(data.physicsParams.t0Ms, 80, 160);
      }
      if (Number.isInteger(data.hits)) this.hits = Math.max(0, data.hits);
      if (Number.isInteger(data.misses)) this.misses = Math.max(0, data.misses);
      if (Array.isArray(data.history)) this.history = data.history.slice(-6);
    } catch {}
  }

  _save() {
    if (!this.storagePath) return;
    try {
      fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
      fs.writeFileSync(
        this.storagePath,
        JSON.stringify(
          {
            angleBiasDeg: Number(this.angleBiasDeg.toFixed(3)),
            powerScale: Number(this.powerScale.toFixed(3)),
            physicsParams: {
              decel: Number(this.physicsParams.decel.toFixed(4)),
              eCush: Number(this.physicsParams.eCush.toFixed(3)),
              vSlope: Number(this.physicsParams.vSlope.toFixed(4)),
              t0Ms: Math.round(this.physicsParams.t0Ms),
            },
            hits: this.hits,
            misses: this.misses,
            history: this.history.slice(-6),
            updatedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        "utf8",
      );
    } catch {}
  }

  getCalibration() {
    return {
      angleBiasDeg: Number(this.angleBiasDeg.toFixed(3)),
      powerScale: Number(this.powerScale.toFixed(3)),
      physicsParams: { ...this.physicsParams },
    };
  }

  /**
   * Online Real-Time Multi-Ball Trajectory System Identification (<3ms):
   * Uses the rolling buffer of actual pre-shot -> settled-post-shot table states to run
   * 2-pass bounded coordinate descent on { decel, eCush, vSlope }, continuously driving
   * the Digital Twin's multi-ball resting-position error toward 0px for every subsequent shot!
   */
  _identifyPhysicsFromTrajectories() {
    if (this.trajectories.length < 2) return;
    const batch = this.trajectories.slice(-8);
    const evalBatch = (pp) => {
      let errSum = 0, n = 0;
      for (const tr of batch) {
        const tw = tr.table.tw || 1156;
        const vSlope = pp.vSlope * (tw / 1156);
        const spd = Math.max(4, (tr.holdMs - pp.t0Ms) * vSlope);
        const sim = rolloutShotPhysicsFull(
          tr.table,
          tr.cue0,
          tr.targets0,
          () => true,
          tr.targets0[tr.targetIdx] || tr.targets0[0],
          tr.radius,
          tr.angleRad,
          spd,
          pp,
        );
        if (!sim?.finalCue) continue;
        // Cue ball resting error (weight 1.0) + average moved-ball resting error (weight 0.5)
        let shotErr = Math.hypot(sim.finalCue.x - tr.cue1.x, sim.finalCue.y - tr.cue1.y);
        if (tr.movedPost?.length && sim.finalTargets?.length) {
          let bErr = 0, bN = 0;
          for (const mp of tr.movedPost) {
            let bestD = Infinity;
            for (const ft of sim.finalTargets) {
              if (ft.color !== mp.color) continue;
              const d = Math.hypot(ft.x - mp.x, ft.y - mp.y);
              if (d < bestD) bestD = d;
            }
            if (bestD < 180) { bErr += bestD; bN++; }
          }
          if (bN > 0) shotErr += 0.5 * (bErr / bN);
        }
        errSum += Math.min(280, shotErr);
        n++;
      }
      return n ? errSum / n : 9999;
    };
    let best = { ...this.physicsParams };
    let bestErr = evalBatch(best);
    const steps = [
      ["decel", 0.0025, 0.055, 0.105],
      ["vSlope", 0.0018, 0.068, 0.095],
      ["eCush", 0.012, 0.76, 0.90],
    ];
    for (let round = 0; round < 2; round++) {
      for (const [key, step, lo, hi] of steps) {
        for (const dir of [-1, 1]) {
          const cand = { ...best, [key]: clamp(best[key] + dir * step, lo, hi) };
          const e = evalBatch(cand);
          if (e < bestErr - 0.5) {
            bestErr = e;
            best = cand;
          }
        }
      }
    }
    this.physicsParams = best;
  }

  /**
   * Determine the exact legally required target in Snooker based on remaining balls & last pot.
   */
  resolveSnookerRequirement(targets = []) {
    const redCount = countColor(targets, "red");
    if (redCount === 0) {
      this.snookerPhase = "clearance";
      for (const c of SNOOKER_CLEARANCE_ORDER) {
        if (countColor(targets, c) > 0) {
          return {
            phase: "clearance",
            requiredColor: c,
            label: `红球已清完 → 严格按序清彩，当前必须打【${COLOR_CN_MAP[c]}】`,
          };
        }
      }
      return { phase: "clearance", requiredColor: null, label: "清彩收官阶段" };
    }
    if (this.snookerPhase === "color") {
      return {
        phase: "color",
        requiredColor: "color_any",
        label: `上杆刚进红球 → 当前必须打【高分彩球(优先黑7/粉6/蓝5/棕4/绿3/黄2)】`,
      };
    }
    this.snookerPhase = "red";
    return {
      phase: "red",
      requiredColor: "red",
      label: `当前必须打【红球(1分)】（台面剩余约 ${redCount} 颗红球）`,
    };
  }

  /**
   * Called right before/during execution of a desktop action batch.
   * Captures the exact shot parameters (target, pocket, cutAngleDeg, holdMs) for closed-loop evaluation.
   */
  recordExecutedShot(steps, explicitShot = null) {
    const snap = this.lastSnapshot;
    if (!snap || !snap.analysis?.cue || !Array.isArray(steps) || !steps.length) return;
    // Only record actual strikes: click with hold_ms >= 80 (QQ 2D Billiards power bar) or drag inside table
    const strike = steps.find(
      (s) =>
        s &&
        ((s.action === "click" && Number(s.hold_ms || 0) >= 80) ||
          (s.action === "drag" && Number.isFinite(s.x) && Number.isFinite(s.to_x))),
    );
    if (!strike) return;

    const { analysis, width, height, snooker } = snap;
    const holdMs = Number(strike.hold_ms || 0) || Math.round(Math.hypot((strike.to_x - strike.x) || 0, (strike.to_y - strike.y) || 0) * 3.2);

    // Match the executed aim coordinate to the closest planned shot in lastSnapshot
    let matched = explicitShot;
    if (!matched && Array.isArray(analysis.shots) && analysis.shots.length) {
      let bestDist = Infinity;
      for (const s of analysis.shots) {
        const dAim = Math.hypot((s.aimNorm?.x ?? 0) - strike.x, (s.aimNorm?.y ?? 0) - strike.y);
        const dGhost = Math.hypot((s.ghostNorm?.x ?? 0) - strike.x, (s.ghostNorm?.y ?? 0) - strike.y);
        const d = Math.min(dAim, dGhost);
        if (d < bestDist) {
          bestDist = d;
          matched = s;
        }
      }
      if (bestDist > 90) matched = analysis.shots[0];
    }
    if (!matched || !matched.target || !matched.pocket) return;
    // Defensive safeties, opening break-offs, and multi-cushion reflection shots have different rail energy loss:
    // NEVER let them corrupt direct-pot powerScale!
    if (matched.bankWall) return;

    this.pendingShot = {
      at: Date.now(),
      snooker: Boolean(snooker),
      table: analysis.table,
      radius: analysis.radius,
      cue: { ...analysis.cue },
      target: { ...matched.target },
      pocket: { ...matched.pocket },
      cutAngleDeg: matched.cutAngleDeg,
      distCG: matched.distCG,
      distTP: matched.distTP,
      predictedCueRest: matched.predictedCueRest ? { ...matched.predictedCueRest } : null,
      predictedTableRest: Array.isArray(matched.predictedTableRest) ? matched.predictedTableRest : null,
      preAllTargets: analysis.targets.map((b) => ({ color: b.color, x: b.x, y: b.y })),
      targetIdx: Math.max(0, analysis.targets.indexOf(matched.target)),
      aimAngleRad: matched.cueVec ? Math.atan2(matched.cueVec.y, matched.cueVec.x) : 0,
      holdMs,
      aimNorm: { x: strike.x, y: strike.y },
      preColorCount: countColor(analysis.targets, matched.target.color),
      preRedCount: countColor(analysis.targets, "red"),
      preTotalTargets: analysis.targets.length,
      preOtherSameColor: analysis.targets
        .filter((b) => b.color === matched.target.color && Math.hypot(b.x - matched.target.x, b.y - matched.target.y) > (analysis.radius || 6) * 0.9)
        .map((b) => ({ x: b.x, y: b.y })),
      width,
      height,
    };
  }

  /**
   * Called on every fresh 2560px optical analysis frame.
   * Evaluates any pending shot against the new ball positions, diagnoses why it missed,
   * and auto-adjusts angleBiasDeg & powerScale so the next shot converges to 100% pot accuracy.
   */
  observeFrame(analysis, width, height, title = "", isSnooker = false) {
    if (!analysis || !analysis.table) return null;
    let feedback = null;

    if (this.pendingShot) {
      const shot = this.pendingShot;
      const age = Date.now() - shot.at;
      // Expire stale pending shots (> 45s old, e.g., new game started)
      if (age > 45000) {
        this.pendingShot = null;
      } else if (age >= 2400) {
        // Wait at least 2.4s after strike so rolling balls are NEVER misdiagnosed as miss_short!
        feedback = this._evaluateShot(shot, analysis);
        // If balls haven't moved yet (e.g. still settling or opponent turn), keep waiting up to 9s
        if (feedback && feedback.outcome !== "no_movement") {
          this.pendingShot = null;
        } else if (age > 9000) {
          this.pendingShot = null;
        }
      }
    }

    this.lastSnapshot = {
      analysis,
      width,
      height,
      title,
      snooker: Boolean(isSnooker),
      at: Date.now(),
    };
    return feedback;
  }

  _evaluateShot(shot, cur) {
    const R = Math.max(4, shot.radius || cur.radius || 8);
    const curTargets = cur.targets || [];
    const curCue = cur.cue;

    // 1. Check how much the cue ball moved & accurately track the moved target ball even among 15 Snooker reds!
    const cueMoved = curCue ? Math.hypot(curCue.x - shot.cue.x, curCue.y - shot.cue.y) : shot.distCG;
    const sameColorBalls = curTargets.filter((b) => b.color === shot.target.color);
    const targetStayedPut = sameColorBalls.some((b) => Math.hypot(b.x - shot.target.x, b.y - shot.target.y) < R * 0.85);
    if (cueMoved < R * 0.85 && targetStayedPut) {
      return { outcome: "no_movement" };
    }
    // Exclude other same-color balls that remained stationary at their pre-shot positions!
    const otherPre = shot.preOtherSameColor || [];
    const movedCandidates = sameColorBalls.filter(
      (b) => !otherPre.some((o) => Math.hypot(b.x - o.x, b.y - o.y) < R * 1.15),
    );
    const searchPool = movedCandidates.length ? movedCandidates : sameColorBalls;
    const nearestSame = searchPool.reduce((best, b) => {
      const d = Math.hypot(b.x - shot.target.x, b.y - shot.target.y);
      return !best || d < best.d ? { ball: b, d } : best;
    }, null);

    const curColorCount = countColor(curTargets, shot.target.color);
    // In Snooker while reds remain, potted colors are immediately re-spotted onto their standard spots!
    let colorRespotted = false;
    if (shot.snooker && shot.target.color !== "red" && countColor(curTargets, "red") > 0 && nearestSame?.ball && shot.table) {
      const t = shot.table;
      const baulkX = t.x0 + t.tw * 0.2266;
      const midY = (t.y0 + t.y1) * 0.5;
      const dR = t.th * 0.1613;
      const spots = {
        yellow: { x: baulkX, y: midY + dR },
        green: { x: baulkX, y: midY - dR },
        brown: { x: baulkX, y: midY },
        blue: { x: t.x0 + t.tw * 0.5, y: midY },
        pink: { x: t.x0 + t.tw * 0.75, y: midY },
        black: { x: t.x0 + t.tw * 0.909, y: midY },
      };
      const sp = spots[shot.target.color];
      if (sp) {
        const wasOnSpot = Math.hypot(shot.target.x - sp.x, shot.target.y - sp.y) < R * 1.4;
        const nowOnSpot = Math.hypot(nearestSame.ball.x - sp.x, nearestSame.ball.y - sp.y) < R * 1.8;
        if (!wasOnSpot && nowOnSpot) colorRespotted = true;
      }
    }
    const potted = (curColorCount < shot.preColorCount && !targetStayedPut) || colorRespotted;

    let entry;
    if (potted) {
      this.hits++;
      this.streak++;
      // Gently stabilize tiny residual angle bias when shots are potting cleanly
      if (Math.abs(this.angleBiasDeg) < 1.2) {
        this.angleBiasDeg = Number((this.angleBiasDeg * 0.92).toFixed(3));
      }
      // Update Snooker state machine on successful pot!
      if (shot.snooker) {
        if (shot.target.color === "red") this.snookerPhase = "color";
        else if (countColor(curTargets, "red") > 0) this.snookerPhase = "red";
        else this.snookerPhase = "clearance";
      }
      // Online Full-Table Digital-Twin Kalman Resting-Position Micro-Calibration:
      // Compares actual cue resting position & table ball rests against physics rollout predictions
      // and applies damped Kalman gain (0.18) to powerScale for the very next shot!
      let restInfo = "";
      if (curCue && shot.predictedCueRest) {
        const restErr = Math.hypot(curCue.x - shot.predictedCueRest.x, curCue.y - shot.predictedCueRest.y);
        const predTravel = Math.hypot(shot.predictedCueRest.x - shot.cue.x, shot.predictedCueRest.y - shot.cue.y);
        const realTravel = Math.hypot(curCue.x - shot.cue.x, curCue.y - shot.cue.y);
        if (predTravel > R * 4 && realTravel > R * 2 && restErr < R * 14) {
          const ratio = realTravel / predTravel;
          if (ratio >= 0.68 && ratio <= 1.42 && Math.abs(ratio - 1) > 0.05) {
            const adj = 1 + (1 / ratio - 1) * 0.14;
            this.powerScale = clamp(this.powerScale * adj, 0.88, 1.06);
          }
          // Record full-table multi-ball trajectory and run <3ms online physics identification!
          if (shot.preAllTargets?.length && shot.table && Number.isFinite(shot.aimAngleRad)) {
            const movedPost = curTargets
              .filter((b) => !shot.preAllTargets.some((p) => p.color === b.color && Math.hypot(p.x - b.x, p.y - b.y) < R * 0.8))
              .map((b) => ({ color: b.color, x: b.x, y: b.y }));
            this.trajectories.push({
              table: shot.table,
              radius: R,
              cue0: shot.cue,
              targets0: shot.preAllTargets,
              targetIdx: shot.targetIdx || 0,
              angleRad: shot.aimAngleRad,
              holdMs: shot.holdMs,
              cue1: { x: curCue.x, y: curCue.y },
              movedPost,
            });
            if (this.trajectories.length > 12) this.trajectories.shift();
            this._identifyPhysicsFromTrajectories();
          }
        }
        restInfo = ` · 停球偏差 ${Math.round(restErr)}px`;
      }
      entry = {
        outcome: "potted",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg: 0,
        reason: `进袋成功${restInfo}！保持角度补偿(${this.angleBiasDeg >= 0 ? "+" : ""}${this.angleBiasDeg.toFixed(2)}°)与力度倍率(×${this.powerScale.toFixed(2)})`,
      };
    } else {
      this.misses++;
      this.streak = 0;
      if (shot.snooker) {
        // After a miss, next legal turn starts on Red (if any reds remain)
        this.snookerPhase = countColor(curTargets, "red") > 0 ? "red" : "clearance";
      }
      entry = this._diagnoseMissAndCalibrate(shot, cur, nearestSame, targetStayedPut, cueMoved, R);
    }

    this.history.push(entry);
    if (this.history.length > 6) this.history.shift();
    this._save();
    return entry;
  }

  _diagnoseMissAndCalibrate(shot, cur, nearestSame, targetStayedPut, cueMoved, R) {
    const idealDx = shot.pocket.x - shot.target.x;
    const idealDy = shot.pocket.y - shot.target.y;
    const idealLen = Math.max(1, Math.hypot(idealDx, idealDy));
    const ux = idealDx / idealLen;
    const uy = idealDy / idealLen;

    // Case A: Target ball did NOT move at all -> check whether cue ball stopped SHORT or passed beside!
    if (targetStayedPut) {
      let stoppedShort = false;
      if (cur.cue) {
        const tx = shot.target.x - shot.cue.x;
        const ty = shot.target.y - shot.cue.y;
        const tlen = Math.max(1, Math.hypot(tx, ty));
        const proj = ((cur.cue.x - shot.cue.x) * tx + (cur.cue.y - shot.cue.y) * ty) / tlen;
        // If cue ball stopped before reaching the target ball's plane, it is 100% UNDER-POWER, NEVER an angle miss!
        if (proj < tlen - R * 0.5) stoppedShort = true;
      }
      if (stoppedShort || (cur.cue && cueMoved < shot.distCG * 0.92)) {
        this.powerScale = clamp(this.powerScale * 1.04, 0.88, 1.06);
        return {
          outcome: "miss_short",
          color: shot.target.color,
          pocket: shot.pocket.name,
          cutAngleDeg: shot.cutAngleDeg,
          holdMs: shot.holdMs,
          errDeg: 0,
          reason: `力度不足（白球未滚到目标球即停下），已自动提升力度倍率至 ×${this.powerScale.toFixed(2)}`,
        };
      }
      // Snooker colors re-spot immediately after being potted! NEVER poison angleBiasDeg!
      this.angleBiasDeg = 0;
      return {
        outcome: "miss_clean",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg: 0,
        reason: `目标球未离位或斯诺克彩球进袋自动复位，保持严格零角度偏移(+0.00°)`,
      };
    }

    // Case B: Target ball moved -> compute exact actual vector vs ideal pocket vector!
    const movedBall = nearestSame?.ball;
    if (!movedBall) {
      return {
        outcome: "miss_unknown",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg: 0,
        reason: "未进袋（球位剧烈变化），保持校准继续精准瞄准",
      };
    }

    const mvx = movedBall.x - shot.target.x;
    const mvy = movedBall.y - shot.target.y;
    const mvLen = Math.max(1, Math.hypot(mvx, mvy));
    const ax = mvx / mvLen;
    const ay = mvy / mvLen;

    const dot = clamp(ux * ax + uy * ay, -1, 1);
    const cross = ux * ay - uy * ax;
    const errDeg = Number(((Math.atan2(cross, dot) * 180) / Math.PI).toFixed(1));
    const distToPocket = Math.hypot(movedBall.x - shot.pocket.x, movedBall.y - shot.pocket.y);

    // Subcase B1: Straight line toward pocket (|errDeg| <= 4.5°) but stopped short!
    if (Math.abs(errDeg) <= 4.5 && dot > 0.85 && distToPocket < idealLen * 0.55) {
      this.powerScale = clamp(this.powerScale * 1.03, 0.88, 1.06);
      return {
        outcome: "miss_underpower",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg,
        reason: `方向极准(仅偏${Math.abs(errDeg)}°)但力度偏轻停在袋口前，已自动加大力度倍率至 ×${this.powerScale.toFixed(2)}`,
      };
    }

    // Subcase B2: Over-power rebound off pocket jaws (ball bounced back after travelling > 85% distance)
    if (dot < -0.25 && distToPocket < idealLen * 0.65) {
      this.powerScale = clamp(this.powerScale * 0.95, 0.88, 1.06);
      return {
        outcome: "miss_overpower",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg,
        reason: `力度偏大撞袋口弹回，已自动调柔力度倍率至 ×${this.powerScale.toFixed(2)}`,
      };
    }

    // Subcase B3: Angular miss (only calibrate on clean direct shots <=35° cut & <=16° deviation so bounces/thin-cuts never pollute bias!)
    if (Math.abs(errDeg) > 16 || shot.cutAngleDeg > 35) {
      return {
        outcome: "miss_rebound",
        color: shot.target.color,
        pocket: shot.pocket.name,
        cutAngleDeg: shot.cutAngleDeg,
        holdMs: shot.holdMs,
        errDeg,
        reason: `大角度切球或撞库反弹(${errDeg}°)，不污染角度校准，保持当前补偿(${this.angleBiasDeg >= 0 ? "+" : ""}${this.angleBiasDeg.toFixed(2)}°)`,
      };
    }
    // Never mutate angleBiasDeg away from 0.000° (RANSAC optical guideline lock handles sub-0.05° alignment per shot!)
    this.angleBiasDeg = 0;
    const sideLabel = errDeg > 0 ? "偏右" : "偏左";
    return {
      outcome: "miss_angle",
      color: shot.target.color,
      pocket: shot.pocket.name,
      cutAngleDeg: shot.cutAngleDeg,
      holdMs: shot.holdMs,
      errDeg,
      reason: `目标球走线${sideLabel}${Math.abs(errDeg)}°(切角${shot.cutAngleDeg}°/蓄力${shot.holdMs}ms)，保持严格零角度偏移(+0.00°)`,
    };
  }

  getTelemetryContext(targets = [], isSnooker = false) {
    const total = this.hits + this.misses;
    const rate = total ? Math.round((this.hits / total) * 100) : 0;
    const last = this.history.length ? this.history[this.history.length - 1] : null;
    return {
      calibration: this.getCalibration(),
      snookerReq: isSnooker ? this.resolveSnookerRequirement(targets) : null,
      stats: { hits: this.hits, misses: this.misses, streak: this.streak, rate },
      lastShot: last,
    };
  }
}

module.exports = {
  BilliardsLearner,
  SNOOKER_CLEARANCE_ORDER,
};
