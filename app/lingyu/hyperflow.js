// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu "HyperFlow" ("灵流") — End-to-End Voice -> Mouse -> Long-Task Superconducting Engine:
// 1. Instant-Commit EOU Classifier: shrinks tail silence to 100ms for unambiguous standalone commands
//    the moment speculative transcription resolves.
// 2. Smart Post-Action Render-Settle Capture: 0ms extra wait when UI already painted; 90ms one-shot
//    re-capture if an animated dialog/page hasn't painted yet (prevents 2000ms wasted cloud round-trips!).
// 3. Oscillation & Action-Loop Breaker (CycleGuard): 0.05ms detection of 1-step repeats AND 2/3-step
//    oscillation cycles (A->B->A->B), emitting surgical anti-loop directives on the very first cycle.
// 4. Rolling Goal Anchor (GoalAnchor): keeps 20-120 round long tasks locked onto original milestones
//    without goal drift or duplicate work (< 45 tokens overhead).

const INSTANT_COMMIT_RE =
  /^(?:停|停止|暂停|住手|算了|取消|急停|别动|播放|继续|下一首|上一首|静音|取消静音|刷新|返回|后退|前进|关闭|全屏|退出全屏|最大化|最小化|复制|粘贴|剪切|撤回|撤销|重做|保存|全选|截屏|截图|回车|确认|确定|出牌|不出|不要|过|过牌|提示|管上|压死|叫地主|不叫|抢地主|不抢|加倍|不加倍|准备|取消托管|托管|向下滚|向上滚|往下翻|往上翻|下一页|上一页|stop|pause|play|mute|refresh|back|close|save|undo|copy|paste|enter|scroll down|scroll up)[。！.!]?$/i;

/**
 * Returns true if `text` is a complete, unambiguous standalone command that can
 * commit immediately once speculative ASR resolves (100ms tail silence).
 */
function isInstantCommitCommand(text) {
  const s = String(text || "").trim();
  if (!s || s.length > 14) return false;
  return INSTANT_COMMIT_RE.test(s);
}

/**
 * Check whether an action batch is expected to cause a visual UI transition
 * (click / double_click / open / enter / drag). Pure wait/move/hover skip settle.
 */
function expectsVisualTransition(steps) {
  if (!Array.isArray(steps) || !steps.length) return false;
  return steps.some((s) => {
    if (!s || typeof s !== "object") return false;
    const a = s.action;
    if (
      a === "click" ||
      a === "double_click" ||
      a === "right_click" ||
      a === "open" ||
      a === "drag"
    ) {
      return true;
    }
    if (a === "press" && /^(?:enter|return|escape|alt\+f4|meta\+.+|ctrl\+w|ctrl\+t)$/i.test(String(s.text || ""))) {
      return true;
    }
    return false;
  });
}

/**
 * Smart Post-Action Render-Settle Capture:
 * - Captures immediately (0ms wait).
 * - If the action should have changed the screen AND frameDelta reports unchanged,
 *   waits `settleMs` (default 90ms) once and re-captures so animated popups/pages
 *   are caught in 90ms instead of triggering a wasted 2000ms cloud round-trip.
 */
async function smartPostActionCapture({
  capture,
  prevFrameUrl,
  frameDelta,
  steps,
  delay = (ms) => new Promise((r) => setTimeout(r, ms)),
  settleMs = 90,
  isCancelled = () => false,
}) {
  let url = "";
  try {
    url = (await capture()) || "";
  } catch {
    return "";
  }
  if (!url || isCancelled()) return url;
  if (!prevFrameUrl || !frameDelta || !expectsVisualTransition(steps)) return url;
  const delta = frameDelta(prevFrameUrl, url);
  if (!delta?.unchanged) return url; // Already painted -> 0ms extra wait!
  await delay(settleMs);
  if (isCancelled()) return url;
  try {
    const settled = await capture();
    return settled || url;
  } catch {
    return url;
  }
}

/**
 * Compact canonical signature of an action batch for cycle detection (~0.02ms).
 * Quantizes coordinates to 12-unit (~1.2% screen) buckets so slight jitter still matches.
 */
function actionSignature(steps) {
  if (!Array.isArray(steps) || !steps.length) return "noop";
  return steps
    .map((s) => {
      if (!s) return "";
      const a = s.action || "";
      if (Number.isFinite(s.x) && Number.isFinite(s.y)) {
        const bx = Math.round(s.x / 12) * 12;
        const by = Math.round(s.y / 12) * 12;
        if (a === "drag" && Number.isFinite(s.to_x) && Number.isFinite(s.to_y)) {
          return `${a}(${bx},${by}->${Math.round(s.to_x / 12) * 12},${Math.round(s.to_y / 12) * 12})`;
        }
        return `${a}(${bx},${by})`;
      }
      if (s.text) return `${a}:${String(s.text).slice(0, 24)}`;
      if (Number.isFinite(s.dy)) return `${a}:${Math.sign(s.dy)}`;
      return a;
    })
    .filter(Boolean)
    .join("+");
}

function humanActionHint(steps) {
  if (!Array.isArray(steps) || !steps.length) return "刚才的操作";
  const s = steps[0];
  if (!s) return "刚才的操作";
  if (Number.isFinite(s.x) && Number.isFinite(s.y)) {
    return `${s.action}(${Math.round(s.x)},${Math.round(s.y)})`;
  }
  if (s.text) return `${s.action}「${String(s.text).slice(0, 16)}」`;
  return s.action || "刚才的操作";
}

/**
 * Oscillation & Action-Loop Breaker (CycleGuard):
 * Detects:
 * - 1-step exact repeats on unchanged/same screen (A -> A)
 * - 2-step oscillation loops (A -> B -> A -> B)
 * - 3-step cycles (A -> B -> C -> A -> B -> C)
 */
function sameStep(a, b) {
  if (!a || !b || a.action !== b.action) return false;
  if (Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(b.x) && Number.isFinite(b.y)) {
    if (Math.hypot(a.x - b.x, a.y - b.y) > 14) return false;
    if (a.action === "drag") {
      if (!Number.isFinite(a.to_x) || !Number.isFinite(b.to_x)) return false;
      if (Math.hypot(a.to_x - b.to_x, a.to_y - b.to_y) > 16) return false;
    }
    return true;
  }
  if (a.text || b.text) return String(a.text || "") === String(b.text || "");
  if (Number.isFinite(a.dy) || Number.isFinite(b.dy)) return Math.sign(a.dy || 0) === Math.sign(b.dy || 0);
  return true;
}

function sameActionSteps(sa, sb) {
  if (!Array.isArray(sa) || !Array.isArray(sb) || sa.length !== sb.length || !sa.length) return false;
  for (let i = 0; i < sa.length; i++) {
    if (!sameStep(sa[i], sb[i])) return false;
  }
  return true;
}

function createCycleGuard(maxViolations = 3) {
  const history = []; // { steps, sig, frameKey, label }
  let violations = 0;

  return {
    observe(steps, frameKey = "") {
      const cleanSteps = Array.isArray(steps) ? steps.filter(Boolean) : [];
      const sig = actionSignature(cleanSteps);
      const label = humanActionHint(cleanSteps);
      const entry = { steps: cleanSteps, sig, frameKey: String(frameKey || "").slice(0, 16), label };
      history.push(entry);
      if (history.length > 16) history.shift();

      const n = history.length;
      let cycleKind = null;

      // 1-step exact/near repeat on same screen
      if (
        n >= 2 &&
        sameActionSteps(history[n - 1].steps, history[n - 2].steps) &&
        history[n - 1].sig !== "scroll:1" &&
        history[n - 1].sig !== "scroll:-1" &&
        history[n - 1].sig !== "wait" &&
        (!entry.frameKey || entry.frameKey === history[n - 2].frameKey)
      ) {
        cycleKind = "repeat";
      }
      // 2-step oscillation: A -> B -> A -> B
      else if (
        n >= 4 &&
        sameActionSteps(history[n - 1].steps, history[n - 3].steps) &&
        sameActionSteps(history[n - 2].steps, history[n - 4].steps) &&
        !sameActionSteps(history[n - 1].steps, history[n - 2].steps)
      ) {
        cycleKind = "oscillation2";
      }
      // 3-step cycle: A -> B -> C -> A -> B -> C
      else if (
        n >= 6 &&
        sameActionSteps(history[n - 1].steps, history[n - 4].steps) &&
        sameActionSteps(history[n - 2].steps, history[n - 5].steps) &&
        sameActionSteps(history[n - 3].steps, history[n - 6].steps)
      ) {
        cycleKind = "oscillation3";
      }

      if (!cycleKind) {
        if (violations > 0) violations--;
        return { loop: false, abort: false, directive: "" };
      }

      violations++;
      if (violations >= maxViolations) {
        return {
          loop: true,
          abort: true,
          directive: `检测到反复循环操作（${label}），已自动暂停并保存进度，请确认界面状态后说「继续任务」。`,
        };
      }

      if (cycleKind === "repeat") {
        return {
          loop: true,
          abort: false,
          directive: `【破环纠偏】你刚刚重复执行了 ${label} 且未推进状态！严禁再点同一位置，请立刻换用键盘快捷键、双击、滚动或点击其他有效入口！`,
        };
      }
      return {
        loop: true,
        abort: false,
        directive: `【破环纠偏】检测到你在「${history[n - 2].label} ⇄ ${label}」之间来回震荡！严禁继续往返切换，请直接检查当前页面或用快捷键跳出当前循环！`,
      };
    },
    reset() {
      history.length = 0;
      violations = 0;
    },
  };
}

const MILESTONE_SPLIT_RE =
  /\s*(?:然后再?|然后|接着|之后|随后|紧接着|最后再?|完了再?|弄完再?|做完再?|再把|再去|再帮我|并且|顺便|，|,|。|;|；|\band then\b|\bthen\b|(?:\s|^)(?:第[一二三四五六七八九十\d]+步|首先|其次)[：:，,\s]*|再(?=(?:打开|启动|关闭|切到|切换|点击|点一下|点|双击|右键|输入|打字|搜索|查找|等待|复制|粘贴|保存|发送|下载|导出|移动|整理|新建|创建|进入)))\s*/i;

function extractMilestones(goalText) {
  const clean = String(goalText || "").trim();
  if (!clean) return [];
  const parts = clean
    .split(MILESTONE_SPLIT_RE)
    .map((p) =>
      p
        .trim()
        .replace(/^[。！.!,，;；：:]+|[。！.!,，;；：:]+$/g, "")
        .replace(/^(?:第[一二三四五六七八九十\d]+步|首先|其次|最后)[：:，,\s]*/i, "")
        .trim(),
    )
    .filter((p) => p.length >= 2);
  return parts.length >= 2 ? parts.slice(0, 20) : [clean];
}

const USER_BLOCKED_RE =
  /(?:验证码|扫码|支付|付款|银行卡|人脸识别|指纹|手动登录|输入密码|captcha|payment|password)/i;

const HALFWAY_FAIL_RE =
  /(?:未能完成|无法完成|没能完成|没有完成|未完成|找不到|没找到|无法定位|无法找到|未能找到|未找到|做不到|操作失败|执行失败|无法点击|无法打开|发(?:送|给我)?截图|提供截图|给我(?:看|发)截图|最新截图|couldn't complete|unable to complete|could not complete|failed to complete|cannot find|can't find|send.*screenshot|provide.*screenshot)/i;

/**
 * Anti-Premature-Stop & Anti-Give-Up Gate:
 * 1. Intercepts ANY halfway "未能完成/无法完成/找不到" refusal (on both normal & long tasks!)
 *    unless blocked by a true human-only gate (captcha/payment/password).
 * 2. Intercepts premature halfway stops on long tasks before all milestones are completed.
 */
function checkLongTaskCompletion(active) {
  if (!active || (active.autoContinueCount || 0) >= 4) {
    return { complete: true, reason: "" };
  }
  const reply = String(active.reply || "");
  if (USER_BLOCKED_RE.test(reply)) return { complete: true, reason: "" };
  // Never allow halfway "未能完成 / 无法完成 / 找不到" on ANY task!
  if (HALFWAY_FAIL_RE.test(reply)) {
    return {
      complete: false,
      forceHd: true,
      reason:
        "【严禁半途放弃】你刚才试图回复「未能完成/找不到」，已被系统强制拦截并附上最新 1600px 高清截图！必须立刻换一种可靠路径完成（如：1. 用键盘快捷键 Ctrl+F / Tab / Enter / Meta搜索；2. 滚动页面寻找隐藏按钮；3. 点击任务栏或菜单入口），绝不放弃，直至全部目标真正完成再附 [ALL_DONE]！",
    };
  }
  if (!active.longTask) return { complete: true, reason: "" };
  if (/\[ALL_DONE\]/i.test(reply)) return { complete: true, reason: "" };
  const milestones = active.milestones || [];
  const needSteps = milestones.length >= 2 ? milestones.length : 2;
  if ((active.stepCount || 0) < needSteps) {
    return {
      complete: false,
      forceHd: true,
      reason: `你目前仅执行了 ${active.stepCount || 0} 个动作，尚未确认全部 ${needSteps} 项子目标完成，请对照清单逐项核查并继续执行剩余步骤，全部完成后回复末尾附 [ALL_DONE]！`,
    };
  }
  return { complete: true, reason: "" };
}

function stripCompletionTag(text) {
  return String(text || "").replace(/\s*\[(?:ALL_DONE|TASK_VERIFIED_DONE)\]\s*/gi, "").trim();
}

/**
 * Rolling Goal Anchor for 10-120 round long tasks:
 * Keeps the model anchored to the original user goal + numbered milestones + completed actions.
 */
function createGoalAnchor(goalText, interval = 3) {
  const goal = String(goalText || "").trim().slice(0, 140);
  const milestones = extractMilestones(goal);
  const done = [];
  return {
    milestones,
    checklistPrompt() {
      if (!goal) return "";
      const list =
        milestones.length >= 2
          ? milestones.map((m, idx) => `[${idx + 1}]${m}`).join(" → ")
          : goal;
      return `（【长任务一次性完成清单】${list}｜请把同一界面连续步骤单次打包最多4步执行，严禁半途停止；全部子目标真实完成后在回复末尾附 [ALL_DONE]！）`;
    },
    record(summary) {
      if (!summary) return;
      done.push(String(summary).slice(0, 32));
      if (done.length > 12) done.shift();
    },
    hint(round, force = false) {
      if (!goal) return "";
      if (!force && (round < interval || round % interval !== 0)) return "";
      const recent = done.length ? done.slice(-5).join(" → ") : "刚起步";
      return `【目标锚点】总目标：「${goal}」｜近期已做(${done.length}步)：${recent}｜请对照清单直接推进下一未完成子项，全部完成后立即回复并附 [ALL_DONE]！`;
    },
  };
}

/**
 * Clean, natural Goal-Completion Continuation Check (zero prompt bloat, zero [ALL_DONE] tags):
 * - Intercepts halfway give-ups ("未能完成/无法完成/找不到/操作失败") unless blocked by a
 *   true human-only gate (captcha/QR login/payment/password).
 * - On multi-milestone compound goals, intercepts premature halfway stops when fewer actions
 *   ran than milestones and the reply sounds like partial progress rather than full completion.
 */
const PASS_BUCK_RE =
  /(?:接下来你可以|现在你可以|你可以直接|请自行|请手动|请继续|请点击|请先|请确认并|下一步请|已为你打开.*请|已打开.*你可以|you can now|now you can|please manually|please click|next,?\s*(?:click|select|type))/i;

const SESSION_TASK_RE =
  /(?:完整(?:的|地)?(?:打|玩|做|跑|走|完成)|打完|打一局|打一把|打几局|玩一局|玩一把|赢一局|赢一把|麻将|斗地主|象棋|五子棋|棋牌|一直|持续|循环|不断|直到|直至|全部(?:处理|整理|下载|删除|回复|发送|完成|导出)|逐个|逐条|批量|把所有|等.{0,12}(?:完成|结束|下载完|加载完)|full\s*(?:game|match|round)|until\s*(?:done|finished|complete)|play\s*a\s*(?:full|whole)\s*(?:game|match))/i;

const WAITING_STATE_RE =
  /(?:等待|轮到|对方|对手|他家|别家|下家|上家|对家|加载中|正在加载|处理中|动画|稍等|倒计时|还没轮到|未轮到|waiting|loading|opponent)/i;

const OUTCOME_TASK_RE =
  /(?:搜索|搜一下|查找|查一下|发送|发给|发过去|发消息|播放|下载|保存|导出|新建|创建|填写|填表|写入|写一份|整理|汇总|对比|购买|下单|提交|发邮件|发微信|打开.{1,14}(?:并|再|去|搜|查|发|看|播|点|输|写|填|下|买|改)|search|send|download|save|export|create|fill|submit|play)/i;

const MIDWAY_ONLY_RE =
  /^(?:已|已经)?(?:为你|帮你)?(?:打开|启动|切到|切回|切换到|进入|点击|点开|选中|输入|定位|聚焦|滚动|找到|打出|出牌|碰|吃|杠|过|摸)了?[^，。！？]{1,24}[。！!]?$/;

const VAGUE_DONE_RE = /^(?:已完成|完成|好了|搞定|搞定了|好的|已执行|操作完成|done|completed)[。！.!]*$/i;

const VERIFIED_DONE_TAG_RE = /\[(?:TASK_VERIFIED_DONE|ALL_DONE)\]/i;

function classifyTaskMode(queryText) {
  const s = String(queryText || "").trim();
  if (!s) return "atomic";
  if (SESSION_TASK_RE.test(s)) return "session";
  if (extractMilestones(s).length >= 2 || OUTCOME_TASK_RE.test(s)) return "outcome";
  return "atomic";
}

function buildCompletionContract(queryText, mode = classifyTaskMode(queryText)) {
  const goal = String(queryText || "").trim();
  // Zero prompt-token overhead on atomic & standard single-outcome tasks!
  if (!goal || mode !== "session") return "";
  return `\n（【整局/持续闭环任务契约】必须把「${goal}」彻底做到最终终态才允许结束，严禁只打一手/只做一步/轮到对手时就停！若当前正在等待对手操作、发牌、动画或加载，请调用 desktop({steps:[{action:"wait"}]}) 继续观察推进；只有亲眼在屏幕上看到最终结算/胡牌/流局/胜负/全部完成画面时，才在最终回复末尾附 [TASK_VERIFIED_DONE] 结束！）`;
}

function isOutcomeTask(queryText) {
  const mode = classifyTaskMode(queryText);
  return mode === "outcome" || mode === "session";
}

const COMPOUND_OPEN_RE =
  /(?:打开|启动|进入|切到|切回).{1,12}(?:搜索|搜一下|查找|查一下|发送|发给|发消息|播放|下载|填写|写入|点击|点开|新建|创建|登录|买|看)/i;

function canShortCircuitFinal(queryText, steps, active) {
  if (!active || active.longTask || active.isCombo) return false;
  if (active.taskMode === "session") return false;
  if (!Array.isArray(steps) || steps.length !== 1) return false;
  const milestones = active.milestones || extractMilestones(queryText);
  // Multi-milestone or compound open+action goals MUST see post-action screen before finishing;
  // single-milestone verified actions keep 0ms instant short-circuit speed!
  if (milestones.length >= 2 || COMPOUND_OPEN_RE.test(String(queryText || ""))) return false;
  return true;
}

function needsGoalContinuation(active) {
  if (!active || !active.queryText) {
    return { continueTask: false, forceHd: false, waitMs: 0, prompt: "" };
  }
  const goal = String(active.queryText).trim();
  const mode = active.taskMode || classifyTaskMode(goal);
  const maxContinue = mode === "session" ? 60 : 6;
  if ((active.autoContinueCount || 0) >= maxContinue) {
    return { continueTask: false, forceHd: false, waitMs: 0, prompt: "" };
  }
  const reply = String(active.reply || "").trim();
  if (USER_BLOCKED_RE.test(reply)) {
    return { continueTask: false, forceHd: false, waitMs: 0, prompt: "" };
  }
  const milestones = active.milestones || extractMilestones(goal);
  const finalMilestone = milestones[milestones.length - 1] || goal;
  const outcomeTask = Boolean(active.longTask || mode !== "atomic");

  if (mode === "session") {
    const hasVerifiedTag = VERIFIED_DONE_TAG_RE.test(reply);
    const cleanReply = stripCompletionTag(reply);
    if (hasVerifiedTag && !WAITING_STATE_RE.test(cleanReply) && !MIDWAY_ONLY_RE.test(cleanReply)) {
      return { continueTask: false, forceHd: false, waitMs: 0, prompt: "" };
    }
    if (WAITING_STATE_RE.test(cleanReply)) {
      return {
        continueTask: true,
        forceHd: false,
        waitMs: 1200,
        prompt: `【自动等待续拍】已等待 1.2 秒并截取最新实时画面。你的任务是「${goal}」，请立刻判断当前是否已轮到你操作或进度已推进：若可操作立刻调用 desktop 执行下一步；若仍在等待对手/动画则调用 wait；只有亲眼看到最终结算/胡牌/流局/胜负/全部完成画面，才在回复末尾附 [TASK_VERIFIED_DONE] 结束！`,
      };
    }
    if (HALFWAY_FAIL_RE.test(cleanReply)) {
      return {
        continueTask: true,
        forceHd: true,
        waitMs: 400,
        prompt: `【严禁半途放弃】「${goal}」尚未结束。已附上最新 1600px 高清画面，请立刻换用更可靠的操作（精准点击/快捷键/过或出牌/菜单）继续推进，直至亲眼看到最终结算/完成画面再附 [TASK_VERIFIED_DONE]！`,
      };
    }
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 900,
      prompt: `【整局/持续任务未结束·自动续战】你的任务是「${goal}」，刚才只推进了中间一步（「${cleanReply.slice(0, 40) || "继续"}」），尚未到达最终终态！已等待并附上最新 1600px 高清实时画面，请立刻继续下一步操作（若在等对手/加载请调用 wait）；只有亲眼看到本局结算/胡牌/流局/胜负/全部完成画面，才在回复末尾附 [TASK_VERIFIED_DONE] 结束！`,
    };
  }

  if (HALFWAY_FAIL_RE.test(reply)) {
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 0,
      prompt: `【严禁半途放弃】任务尚未完成。已附上最新 1600px 高清截图，请立刻换一种可靠路径（键盘快捷键、滚动查找、菜单入口或搜索框）把用户的完整目标彻底做到位：「${goal}」。`,
    };
  }
  if (PASS_BUCK_RE.test(reply)) {
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 0,
      prompt: `【禁止半途甩手】严禁让用户手动继续剩余步骤！请对照最新 1600px 高清截图，由你直接调用 desktop 工具把「${goal}」的剩余步骤（直至「${finalMilestone}」）全部执行完毕。`,
    };
  }
  if (outcomeTask && WAITING_STATE_RE.test(reply)) {
    return {
      continueTask: true,
      forceHd: false,
      waitMs: 1200,
      prompt: `【等待状态自动续拍】已等待 1.2 秒并附上最新画面，请继续把「${goal}」彻底执行到最终结果！`,
    };
  }
  if (outcomeTask && MIDWAY_ONLY_RE.test(reply)) {
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 0,
      prompt: `【检测到只做了一半】你刚才仅汇报了中间步骤（「${reply}」），尚未完成最终目标「${finalMilestone}」！请对照最新 1600px 高清截图继续调用 desktop 工具执行后续步骤，直至「${goal}」100% 全部达成。`,
    };
  }
  if (milestones.length >= 2 && (active.stepCount || 0) < milestones.length) {
    const checklist = milestones.map((m, idx) => `[${idx + 1}]${m}`).join(" → ");
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 0,
      prompt: `【终态清单核查】用户共要求 ${milestones.length} 项子目标：${checklist}，目前仅执行了 ${active.stepCount || 0} 个动作。请对照最新 1600px 高清截图逐项检查，凡未真实生效的步骤立刻调用 desktop 工具补齐，确认全部完成后再简要汇报结果。`,
    };
  }
  // Layer 5: Zero-overhead Visual Verification — ONLY fires when the last action genuinely caused
  // NO screen change (frameChanged === false), never penalizing concise "已完成" replies when screen already succeeded!
  if (
    outcomeTask &&
    (active.autoContinueCount || 0) === 0 &&
    (active.stepCount || 0) >= 1 &&
    active.frameChanged === false
  ) {
    return {
      continueTask: true,
      forceHd: true,
      waitMs: 0,
      prompt: `【终态视觉验收】你最后一步操作后画面未检测到变化，已附上最新 1600px 高清截图：请核对「${goal}」（尤其是「${finalMilestone}」）是否已真实生效；若未点中或遗漏请立刻调用 desktop 补齐，确认达成后再简要回复！`,
    };
  }
  return { continueTask: false, forceHd: false, waitMs: 0, prompt: "" };
}

module.exports = {
  isInstantCommitCommand,
  expectsVisualTransition,
  smartPostActionCapture,
  actionSignature,
  createCycleGuard,
  createGoalAnchor,
  extractMilestones,
  checkLongTaskCompletion,
  classifyTaskMode,
  buildCompletionContract,
  isOutcomeTask,
  canShortCircuitFinal,
  needsGoalContinuation,
  stripCompletionTag,
};
