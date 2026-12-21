// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Transcendent Workflow Engine, Hybrid Zero-Token Pipeline,
// Autonomous Long-Task Checkpoint/Resume & Stuck-Screen Anti-Loop Guard.

const fs = require("node:fs");
const path = require("node:path");
const { parseDirectTextClick, findTextMatch } = require("./vision-click");

const MAX_WORKFLOWS = 80;
const MAX_STEPS_PER_WORKFLOW = 30;

// Splitters for multi-step Chinese/English compound instructions & long spoken paragraphs
const PIPELINE_SPLIT_RE =
  /\s*(?:然后再?|然后|接着|之后|随后|紧接着|最后再?|完了再?|弄完再?|做完再?|再把|再去|再帮我|并且|顺便|，|,|。|;|；|\band then\b|\bthen\b|(?:\s|^)(?:第[一二三四五六七八九十\d]+步|首先|其次)[：:，,\s]*|再(?=(?:打开|启动|关闭|切到|切换|点击|点一下|点|双击|右键|右击|输入|打字|搜索|查找|查一下|等待|等|静音|取消静音|刷新|全屏|返回|最小化|最大化|复制|粘贴|撤回|保存|截屏|暂停|播放|调大|调小|向下|向上|滚动|发送|下载|整理|新建|创建|进入)))\s*/i;

// Workflow management voice/text triggers
const SAVE_WF_RE = /^(?:保存|创建|新建|添加)工作流\s*([^\s:：,，]{1,20})\s*[:：,，\s]\s*(.+)$/;
const RUN_WF_RE = /^(?:运行|执行|启动|跑一下|跑)工作流\s*([^\s，。！？,.!?]{1,20})[。！.!]?$/;
const DEL_WF_RE = /^(?:删除|移除|忘掉)工作流\s*([^\s，。！？,.!?]{1,20})[。！.!]?$/;
const LIST_WF_RE = /^(?:查看|列出|所有|我的)?工作流(?:列表)?[？?。！.!]?$/;
const REC_START_RE = /^(?:开始)?录制工作流\s*([^\s，。！？,.!?]{1,20})[。！.!]?$/;
const REC_STOP_RE = /^(?:结束|停止|完成|保存)录制(?:工作流)?[。！.!]?$/;

// Long-task checkpoint voice/text triggers
const RESUME_TASK_RE = /^(?:继续任务|恢复任务|断点续跑|继续刚才的任务|继续上次任务|接着做|继续执行)[。！.!]?$/;
const TASK_STATUS_RE = /^(?:任务进度|查看任务进度|当前进度|长任务状态)[？?。！.!]?$/;
const CLEAR_TASK_RE = /^(?:清空|清除|重置)(?:任务)?断点[。！.!]?$/;

// Heuristic detector for complex / multi-stage / batch long tasks
const LONG_TASK_RE =
  /(?:依次|逐个|逐条|批量|全部|所有|每一个|循环|一直|持续|直到|整理|汇总|收集|调研|搜索并|对比|填写|填表|表单|完整|整个流程|工作流|多步|一步步|帮我完成|自动刷|挂机|下载全部|导出|批处理|batch|workflow|all of|every|research|summarize all)/i;

// Step-level parsers for Hybrid Local Pipeline
const WAIT_TEXT_RE = /^(?:等待|等)(?:出现|看到|加载出?|显示)?\s*[「"']?([^\s，。！？,.!?「」"']{1,16})[」"']?(?:出现|显示)?$/;
const WAIT_MS_RE = /^(?:等待|等|停顿)\s*(\d+(?:\.\d+)?)\s*(秒|s|毫秒|ms)$/i;
const TYPE_STEP_RE = /^(?:输入|打字|键入|写入|填入|填)\s*[「"']?(.{1,120})[」"']?$/;
const SEARCH_STEP_RE = /^(?:搜索|搜一下|搜|查找|查一下)\s*[「"']?(.{1,80})[」"']?$/;
const FOCUS_WIN_STEP_RE =
  /^(?:帮我|请|给我)?(?:切回|切到|切换到|切换回|回到|恢复|还原|唤起|激活)\s*([^\s，。！？,.!?]{2,18})$/;

function normName(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[\s，。！？,.!?、~·“”"'`]+/g, "");
}

function isLongTask(text) {
  const s = String(text || "").trim();
  if (!s) return false;
  if (s.length >= 26) return true;
  if (LONG_TASK_RE.test(s)) return true;
  const parts = splitPipelineSteps(s);
  return parts.length >= 3;
}

function splitPipelineSteps(text) {
  const clean = String(text || "").trim();
  if (!clean || clean.length > 2000) return [clean].filter(Boolean);
  if (
    SAVE_WF_RE.test(clean) ||
    RUN_WF_RE.test(clean) ||
    DEL_WF_RE.test(clean) ||
    REC_START_RE.test(clean)
  ) {
    return [clean];
  }
  const parts = clean
    .split(PIPELINE_SPLIT_RE)
    .map((p) =>
      p
        .trim()
        .replace(/^[。！.!,，;；：:]+|[。！.!,，;；：:]+$/g, "")
        .replace(/^(?:第[一二三四五六七八九十\d]+步|首先|其次|最后|请帮我|帮我先|你先|先帮我)[：:，,\s]*/i, "")
        .replace(
          /^[再先并]+(?=(?:打开|启动|关闭|切到|切换|点击|点一下|点|双击|右键|右击|输入|打字|搜索|查找|等待|等|静音|取消静音|刷新|全屏|返回|最小化|最大化|复制|粘贴|撤回|保存|截屏|发送|下载|整理|新建|创建|进入))/,
          "",
        )
        .trim(),
    )
    .filter((p) => p.length >= 2);
  return parts.length >= 2 && parts.length <= MAX_STEPS_PER_WORKFLOW ? parts : [clean];
}

/**
 * Compile a long multi-step spoken paragraph into an explicit numbered execution checklist
 * so Cloud LLMs (Codex / OpenAI / Gemini / DeepSeek) never skip, merge, or forget steps!
 */
function formatStructuredStepPlan(text) {
  const parts = splitPipelineSteps(text);
  if (parts.length < 2) return "";
  const lines = parts.map((step, idx) => `${idx + 1}. ${step}`).join("\n");
  return `\n【用户长语音结构化分步清单（共 ${parts.length} 步，必须严格按序逐一验证完成，严禁跳步、遗漏或中途提前结束）】\n${lines}`;
}

/**
 * Compile a single natural-language sub-step into a typed hybrid step.
 * resolveLocalStep(text) -> { action, ... } | null
 */
function compileHybridStep(rawText, resolveLocalStep) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  // 1. Explicit wait duration: "等2秒" / "等待500毫秒"
  const wm = WAIT_MS_RE.exec(text);
  if (wm) {
    const val = parseFloat(wm[1]);
    const unit = wm[2].toLowerCase();
    const ms = Math.max(50, Math.min(10000, Math.round(unit === "s" || unit === "秒" ? val * 1000 : val)));
    return { kind: "wait", ms, raw: text };
  }

  // 2. Smart wait-for-text: "等出现登录" / "等待设置出现"
  const wt = WAIT_TEXT_RE.exec(text);
  if (wt && wt[1]) {
    return { kind: "wait_text", text: wt[1].trim(), raw: text };
  }

  // 2.5. Instant 3ms focusWindow step ("切回微信" / "切到Chrome")
  const fw = FOCUS_WIN_STEP_RE.exec(text);
  if (fw && fw[1]) {
    return { kind: "focus_window", target: fw[1].trim(), raw: text };
  }

  // 3. Direct local shortcut / open / hotkey / scroll
  const localStep = resolveLocalStep ? resolveLocalStep(text) : null;
  if (localStep) {
    return { kind: "local", step: localStep, raw: text };
  }

  // 4. Direct OCR click / double_click / right_click
  const direct = parseDirectTextClick(text);
  if (direct) {
    const targetText = typeof direct === "string" ? direct : direct.text;
    const action = typeof direct === "string" ? "click" : (direct.action || "click");
    return { kind: "ocr_click", action, text: targetText, raw: text };
  }

  // 5. Direct type text into focused input
  const tm = TYPE_STEP_RE.exec(text);
  if (tm && tm[1]) {
    return { kind: "type", text: tm[1].trim(), submit: false, raw: text };
  }

  // 6. Search (type + enter) when already inside an app/search box
  const sm = SEARCH_STEP_RE.exec(text);
  if (sm && sm[1]) {
    return { kind: "type", text: sm[1].trim(), submit: true, raw: text };
  }

  // 7. Semantic / visual step that needs cloud AI
  return { kind: "cloud", raw: text };
}

/**
 * Compile a full compound utterance into hybrid steps.
 * Returns null if it's not a multi-step pipeline or if Step 0 cannot run locally.
 */
function compileCompoundPipeline(input, resolveLocalStep) {
  const parts = splitPipelineSteps(input);
  if (parts.length < 2) return null;
  const steps = parts.map((p) => compileHybridStep(p, resolveLocalStep)).filter(Boolean);
  if (steps.length < 2) return null;
  // Require at least the first step to be locally executable so we gain real speed
  if (steps[0].kind === "cloud") return null;
  return steps;
}

/**
 * Execute a compiled hybrid pipeline locally until completion OR until the first
 * semantic/unmatched step, returning either:
 *   { done: true, message, stepsRun, elapsedMs }
 * or:
 *   { done: false, handoffText, stepsRun, elapsedMs }
 */
async function executeHybridPipeline(steps, originalText, deps) {
  const {
    act,
    focusWindow,
    semanticClick,
    captureScreenForOcr,
    recognizeScreenText,
    status,
    signal,
    delay,
  } = deps;

  const t0 = Date.now();
  const completedDescs = [];
  let prevWasTransition = false;

  const waitForOcrTarget = async (targetText, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    let tries = 0;
    while (Date.now() <= deadline) {
      if (signal?.aborted) return null;
      const frame = await captureScreenForOcr();
      if (signal?.aborted) return null;
      if (frame?.image && frame.width && frame.height) {
        const boxes = await recognizeScreenText(frame.image);
        if (signal?.aborted) return null;
        const hit = findTextMatch(boxes, targetText);
        if (hit) {
          return {
            hit,
            nx: Math.max(0, Math.min(1000, Math.round((hit.x / frame.width) * 10000) / 10)),
            ny: Math.max(0, Math.min(1000, Math.round((hit.y / frame.height) * 10000) / 10)),
          };
        }
      }
      tries++;
      if (Date.now() >= deadline) break;
      await delay(tries <= 2 ? 120 : 180);
    }
    return null;
  };

  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) return { done: true, message: "已停止", stepsRun: i, elapsedMs: Date.now() - t0 };
    const st = steps[i];

    if (st.kind === "cloud") {
      // Seamless handoff of remaining steps to cloud AI!
      const remaining = steps.slice(i).map((s) => s.raw).join("，然后");
      const elapsedMs = Math.max(1, Date.now() - t0);
      return {
        done: false,
        stepsRun: i,
        elapsedMs,
        handoffText: `${originalText}（极速续接：本地已 0 Token 完成前 ${i}/${steps.length} 步：${completedDescs.join(" → ")}；请直接基于当前最新截图继续完成剩余步骤：「${remaining}」，切勿重复已完成步骤！）`,
      };
    }

    status?.(`⚡ 流水线 ${i + 1}/${steps.length}：${st.raw}`);

    if (st.kind === "wait") {
      await delay(st.ms);
      completedDescs.push(st.raw);
      prevWasTransition = false;
      continue;
    }

    if (st.kind === "wait_text") {
      const found = await waitForOcrTarget(st.text, 6000);
      if (!found) {
        const remaining = steps.slice(i).map((s) => s.raw).join("，然后");
        return {
          done: false,
          stepsRun: i,
          elapsedMs: Math.max(1, Date.now() - t0),
          handoffText: `${originalText}（续接：本地已完成前 ${i}/${steps.length} 步：${completedDescs.join(" → ")}；等待界面出现「${st.text}」超时，请直接查看当前截图完成剩余步骤：「${remaining}」）`,
        };
      }
      completedDescs.push(`等到「${st.text}」`);
      prevWasTransition = false;
      continue;
    }

    if (st.kind === "focus_window") {
      const hit = typeof focusWindow === "function" ? focusWindow(st.target) : null;
      if (hit) {
        completedDescs.push(`切回「${hit.title}」`);
        prevWasTransition = true;
        if (i + 1 < steps.length) await delay(90);
        continue;
      }
      const remaining = steps.slice(i).map((s) => s.raw).join("，然后");
      return {
        done: false,
        stepsRun: i,
        elapsedMs: Math.max(1, Date.now() - t0),
        handoffText: `${originalText}（续接：未在任务栏直接找到窗口「${st.target}」，请基于当前最新截图完成剩余步骤：「${remaining}」）`,
      };
    }

    if (st.kind === "local") {
      try {
        await act([st.step], true);
        completedDescs.push(st.raw);
        prevWasTransition = st.step.action === "open" || st.step.action === "press";
        // Give app launch / window switch a brief breath before next non-OCR step
        if (prevWasTransition && i + 1 < steps.length && steps[i + 1].kind !== "ocr_click" && steps[i + 1].kind !== "wait_text") {
          await delay(st.step.action === "open" ? 450 : 140);
        }
      } catch {
        const remaining = steps.slice(i).map((s) => s.raw).join("，然后");
        return {
          done: false,
          stepsRun: i,
          elapsedMs: Math.max(1, Date.now() - t0),
          handoffText: `${originalText}（续接：本地已完成前 ${i}/${steps.length} 步：${completedDescs.join(" → ")}；步骤「${st.raw}」需要视觉定位，请直接基于当前截图完成剩余步骤：「${remaining}」）`,
        };
      }
      continue;
    }

    if (st.kind === "ocr_click") {
      // HyperFlow UIA-First: try 20ms live Semantic Radar click BEFORE 350ms OCR polling!
      if (typeof semanticClick === "function") {
        try {
          const semHit = await semanticClick(st.raw);
          if (signal?.aborted) return { done: true, message: "已停止", stepsRun: i, elapsedMs: Date.now() - t0 };
          if (semHit) {
            completedDescs.push(st.raw);
            prevWasTransition = true;
            continue;
          }
        } catch {}
      }
      // After an app open or click transition, poll up to 3.2s for the button text to appear!
      const pollTimeout = prevWasTransition ? 3200 : 400;
      const found = await waitForOcrTarget(st.text, pollTimeout);
      if (!found) {
        const remaining = steps.slice(i).map((s) => s.raw).join("，然后");
        return {
          done: false,
          stepsRun: i,
          elapsedMs: Math.max(1, Date.now() - t0),
          handoffText: `${originalText}（续接：本地已完成前 ${i}/${steps.length} 步：${completedDescs.join(" → ")}；OCR 未直接定位到「${st.text}」，请基于当前最新截图完成剩余步骤：「${remaining}」）`,
        };
      }
      await act([{ action: st.action, x: found.nx, y: found.ny }], true);
      completedDescs.push(st.raw);
      prevWasTransition = true;
      continue;
    }

    if (st.kind === "type") {
      const actions = [{ action: "type", text: st.text }];
      if (st.submit) actions.push({ action: "press", text: "enter" });
      await act(actions, true);
      completedDescs.push(st.raw);
      prevWasTransition = Boolean(st.submit);
      continue;
    }
  }

  const elapsedMs = Math.max(1, Date.now() - t0);
  return {
    done: true,
    stepsRun: steps.length,
    elapsedMs,
    message: `⚡ 混合流水线完成 ${steps.length} 步 (${elapsedMs}ms · 0 Token)`,
  };
}

/**
 * Parse Chinese workflow management / recording / long-task commands.
 */
function parseWorkflowEngineCommand(input) {
  const clean = String(input || "").trim();
  if (!clean) return null;

  if (RESUME_TASK_RE.test(clean)) return { kind: "resume_task" };
  if (TASK_STATUS_RE.test(clean)) return { kind: "task_status" };
  if (CLEAR_TASK_RE.test(clean)) return { kind: "clear_task" };

  if (LIST_WF_RE.test(clean)) return { kind: "list_wf" };
  if (REC_STOP_RE.test(clean)) return { kind: "rec_stop" };

  const rs = REC_START_RE.exec(clean);
  if (rs) return { kind: "rec_start", name: rs[1].trim() };

  const sw = SAVE_WF_RE.exec(clean);
  if (sw) return { kind: "save_wf", name: sw[1].trim(), body: sw[2].trim() };

  const rw = RUN_WF_RE.exec(clean);
  if (rw) return { kind: "run_wf", name: rw[1].trim() };

  const dw = DEL_WF_RE.exec(clean);
  if (dw) return { kind: "del_wf", name: dw[1].trim() };

  return null;
}

class WorkflowStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.workflows = new Map(); // normKey -> { name, steps: string[], recordedActs?: [], uses, ts }
    this.recording = null; // { name, steps: [] }
    this._load();
  }

  _load() {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      for (const item of Object.values(raw)) {
        if (!item?.name || (!Array.isArray(item.steps) && !Array.isArray(item.recordedActs))) continue;
        this.workflows.set(normName(item.name), {
          name: String(item.name).slice(0, 24),
          steps: Array.isArray(item.steps) ? item.steps.slice(0, MAX_STEPS_PER_WORKFLOW) : [],
          recordedActs: Array.isArray(item.recordedActs) ? item.recordedActs.slice(0, MAX_STEPS_PER_WORKFLOW) : [],
          uses: Number(item.uses) || 0,
          ts: Number(item.ts) || Date.now(),
        });
      }
    } catch {}
  }

  save() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const obj = {};
      for (const [k, v] of this.workflows) obj[k] = v;
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch {}
  }

  upsertTextWorkflow(name, bodyText) {
    const key = normName(name);
    if (!key) throw Error("工作流名称不能为空。");
    const steps = splitPipelineSteps(bodyText);
    if (!steps.length) throw Error("工作流至少需要 1 个有效步骤。");
    if (!this.workflows.has(key) && this.workflows.size >= MAX_WORKFLOWS) {
      this.workflows.delete(this.workflows.keys().next().value);
    }
    const entry = {
      name: String(name).trim().slice(0, 24),
      steps,
      recordedActs: [],
      uses: this.workflows.get(key)?.uses || 0,
      ts: Date.now(),
    };
    this.workflows.set(key, entry);
    this.save();
    return entry;
  }

  startRecording(name) {
    const clean = String(name || "").trim().slice(0, 24);
    if (!clean) throw Error("请指定要录制的工作流名称。");
    this.recording = { name: clean, recordedActs: [] };
    return clean;
  }

  recordAction(actList) {
    if (!this.recording || !Array.isArray(actList)) return;
    for (const a of actList) {
      if (!a || !a.action || a.action === "wait") continue;
      if (this.recording.recordedActs.length >= MAX_STEPS_PER_WORKFLOW) break;
      const clean = { action: a.action };
      if (Number.isFinite(a.x)) clean.x = a.x;
      if (Number.isFinite(a.y)) clean.y = a.y;
      if (a.text != null) clean.text = String(a.text).slice(0, 200);
      if (a.dy != null) clean.dy = a.dy;
      if (Array.isArray(a.keys)) clean.keys = a.keys.slice(0, 5);
      this.recording.recordedActs.push(clean);
    }
  }

  stopRecording() {
    if (!this.recording) return null;
    const rec = this.recording;
    this.recording = null;
    if (!rec.recordedActs.length) return { name: rec.name, count: 0 };
    const key = normName(rec.name);
    const entry = {
      name: rec.name,
      steps: [],
      recordedActs: rec.recordedActs,
      uses: 0,
      ts: Date.now(),
    };
    this.workflows.set(key, entry);
    this.save();
    return { name: rec.name, count: rec.recordedActs.length };
  }

  get(name) {
    return this.workflows.get(normName(name)) || null;
  }

  remove(name) {
    const key = normName(name);
    const existed = this.workflows.delete(key);
    if (existed) this.save();
    return existed;
  }

  markUsed(name) {
    const entry = this.get(name);
    if (entry) {
      entry.uses = (entry.uses || 0) + 1;
      entry.ts = Date.now();
      this.save();
    }
  }

  list() {
    return [...this.workflows.values()].sort((a, b) => (b.uses || 0) - (a.uses || 0));
  }
}

/**
 * Autonomous Long-Task Checkpoint & Stuck-Screen Anti-Loop Guard.
 */
class LongTaskManager {
  constructor(filePath) {
    this.filePath = filePath;
    this.checkpoint = null; // { goal, rounds, steps: string[], status, updatedAt }
    this._load();
  }

  _load() {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (raw && typeof raw.goal === "string" && raw.goal.trim()) {
        this.checkpoint = raw;
      }
    } catch {}
  }

  _persist() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.checkpoint || {}, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch {}
  }

  startTask(goal) {
    const clean = String(goal || "").trim();
    if (!clean) return;
    this.checkpoint = {
      goal: clean.slice(0, 400),
      rounds: 0,
      steps: [],
      status: "running",
      updatedAt: Date.now(),
    };
    this._persist();
  }

  recordRound(round, stepDesc) {
    if (!this.checkpoint) return;
    this.checkpoint.rounds = round;
    if (stepDesc) {
      this.checkpoint.steps.push(String(stepDesc).slice(0, 80));
      if (this.checkpoint.steps.length > 30) {
        this.checkpoint.steps = this.checkpoint.steps.slice(-30);
      }
    }
    this.checkpoint.updatedAt = Date.now();
    if (round % 2 === 0 || round === 1) this._persist();
  }

  completeTask() {
    if (!this.checkpoint) return;
    this.checkpoint.status = "completed";
    this.checkpoint.updatedAt = Date.now();
    this._persist();
  }

  pauseTask(reason) {
    if (!this.checkpoint) return;
    this.checkpoint.status = "paused";
    this.checkpoint.pauseReason = String(reason || "").slice(0, 120);
    this.checkpoint.updatedAt = Date.now();
    this._persist();
  }

  clear() {
    this.checkpoint = null;
    this._persist();
  }

  getStatusText() {
    if (!this.checkpoint || !this.checkpoint.goal) return "当前没有进行中或暂停的长任务断点。";
    const c = this.checkpoint;
    const stateLabel = c.status === "completed" ? "已完成" : c.status === "paused" ? "已暂停（可说「继续任务」续跑）" : "执行中";
    const recent = c.steps.slice(-3).join(" → ");
    return `📋 长任务【${stateLabel}】目标：「${c.goal.slice(0, 40)}」· 已执行 ${c.rounds} 轮${recent ? ` · 最近：${recent}` : ""}`;
  }

  buildResumePrompt() {
    if (!this.checkpoint || !this.checkpoint.goal) return null;
    const c = this.checkpoint;
    const recent = c.steps.slice(-8).join(" → ");
    return `【断点续跑】继续完成未结束的长任务：「${c.goal}」。此前已执行 ${c.rounds} 轮${recent ? `（最近步骤：${recent}）` : ""}。请直接查看当前最新屏幕状态，接着完成剩余部分，不要重复已完成的操作！`;
  }
}

/**
 * Per-turn Stuck-Screen Anti-Loop Guard.
 * Tracks consecutive identical frame hashes and emits escalating recovery directives.
 */
function createStuckGuard(maxStreak = 5) {
  let streak = 0;
  return {
    observe(unchanged) {
      if (unchanged) streak++;
      else streak = 0;
      if (streak >= maxStreak) {
        return {
          abort: true,
          streak,
          directive: `连续 ${streak} 轮画面无变化，已自动保存任务断点暂停。可手动调整后说「继续任务」断点续跑。`,
        };
      }
      if (streak >= 2) {
        return {
          abort: false,
          streak,
          directive: `⚠️ 破局提示：画面已连续 ${streak} 轮未变化！严禁再次点击刚才的坐标，请立刻换用快捷键（如 Enter/Esc/Tab/Ctrl+L/Alt+Tab）、滚动页面，或改点界面中其他清晰可见的按钮/标签页。`,
        };
      }
      return { abort: false, streak, directive: "" };
    },
    reset() {
      streak = 0;
    },
  };
}

function summarizeSteps(steps) {
  if (!Array.isArray(steps) || !steps.length) return "";
  return steps
    .slice(0, 3)
    .map((s) => {
      if (!s) return "";
      if (s.action === "open") return `打开${s.text || ""}`;
      if (s.action === "type") return `输入「${String(s.text || "").slice(0, 12)}」`;
      if (s.action === "press") return `按${s.text || (Array.isArray(s.keys) ? s.keys.join("+") : "")}`;
      if (s.action === "scroll") return s.dy > 0 ? "下滚" : "上滚";
      if (s.action === "double_click") return `双击(${Math.round(s.x)},${Math.round(s.y)})`;
      if (s.action === "right_click") return `右键(${Math.round(s.x)},${Math.round(s.y)})`;
      if (s.action === "click") return `点(${Math.round(s.x)},${Math.round(s.y)})`;
      return s.action;
    })
    .filter(Boolean)
    .join("+");
}

module.exports = {
  WorkflowStore,
  LongTaskManager,
  createStuckGuard,
  isLongTask,
  splitPipelineSteps,
  formatStructuredStepPlan,
  compileHybridStep,
  compileCompoundPipeline,
  executeHybridPipeline,
  parseWorkflowEngineCommand,
  summarizeSteps,
};
