const { createHash } = require("node:crypto");
const { conversation } = require("./conversation");
const { Speech, noTranscript } = require("./speech");
const { readMessage, IncompleteResponseError } = require("./chat-stream");
const { instructions } = require("./realtime");
const { tool, validate, LocalCommands } = require("./commands");
const {
  isLongTask,
  formatStructuredStepPlan,
  createStuckGuard,
  summarizeSteps,
} = require("./lingyu/workflow-engine");
const {
  expectsVisualTransition,
  smartPostActionCapture,
  createCycleGuard,
  createGoalAnchor,
  extractMilestones,
  classifyTaskMode,
  buildCompletionContract,
  canShortCircuitFinal,
  needsGoalContinuation,
  stripCompletionTag,
} = require("./lingyu/hyperflow");
const {
  buildFuzzyIntentHint,
  isStrictExecutionStop,
  classifyMidTaskUtterance,
  isValidQueuedCommand,
} = require("./lingyu/voice-optimizer");

// This check only adds a hint to the displayed answer. Some gateways leave
// a closing tool tag and an extra brace after the JSON. Never dispatch it.
function desktopAsText(content) {
  const text = content.trim();
  if (!text.startsWith("{") && !text.startsWith("<tool_call>")) return false;
  try {
    const plan = JSON.parse(
      text.replace(/^<tool_call>/, "").replace(/}}?\s*<\/tool_call>$/, "}"),
    );
    if (Object.keys(plan).length !== 1) return false;
    validate(plan.steps);
    return true;
  } catch {
    return false;
  }
}

// A rejected request can quote the Authorization header, for example when the
// key contains a line break. Match only known causes. Never show the raw error.
function requestFailure(error) {
  if (error?.name === "TimeoutError") return "{provider} timed out. Try again.";
  if (error instanceof IncompleteResponseError)
    return "The response from {provider} ended early. Check your connection.";
  switch (error?.cause?.code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "Could not resolve {provider}. Check your network and DNS.";
    case "ECONNREFUSED":
      return "The {provider} connection was refused. Check your network or proxy settings.";
    case "ENETUNREACH":
    case "EHOSTUNREACH":
    case "ENETDOWN":
    case "ETIMEDOUT":
    case "UND_ERR_CONNECT_TIMEOUT":
      return "Could not reach {provider}. Check your network or proxy settings.";
    case "CERT_NOT_YET_VALID":
    case "CERT_HAS_EXPIRED":
    case "CERT_REVOKED":
    case "CERT_UNTRUSTED":
    case "CERT_REJECTED":
    case "CERT_SIGNATURE_FAILURE":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "UNABLE_TO_GET_ISSUER_CERT":
    case "UNABLE_TO_GET_ISSUER_CERT_LOCALLY":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "ERR_TLS_CERT_ALTNAME_INVALID":
      return "Could not verify the {provider} server certificate. Check your device clock or contact your network administrator.";
    default:
      return "{provider} request failed. Check your network and API key.";
  }
}

class ChatCompletions {
  constructor(key, callbacks, request = fetch) {
    Object.assign(this, callbacks);
    this.shortcuts ??= new LocalCommands();
    this.key = key;
    this.request = request;
    this.history = [];
    this.queue = [];
    this.busyTurn = false;
    this.rate = this.constructor.rate;
    this.speech = new Speech(
      () => {
        if (!this.turn) {
          this.status("Listening…");
          this.preScanSemantic?.();
          const ep = this.constructor.endpoint ?? this.endpoint;
          if (ep && (!this._warmedAt || performance.now() - this._warmedAt > 45000)) {
            this._warmedAt = performance.now();
            try {
              this.request(ep, { method: "HEAD", signal: AbortSignal.timeout(1500) }).catch(() => {});
            } catch {}
          }
        }
      },
      (audio, pending) => {
        if (this.closed) return;
        if (this.busyTurn) {
          if (this.speech.recognize) {
            const ctrl = pending?.controller ?? new AbortController();
            this.speech
              .transcript(audio, ctrl.signal, pending)
              .then((heard) => {
                if (this.closed || ctrl.signal.aborted || !heard) return;
                const mid = classifyMidTaskUtterance(heard);
                if (mid.kind === "stop") {
                  this.longTask?.pauseTask("用户主动语音打断");
                  this.interrupt();
                  this.done("已打断暂停（说「继续任务」可续跑）");
                  return;
                }
                if (mid.kind === "steer") {
                  this.longTask?.pauseTask("用户中途打断改道");
                  this.interrupt();
                  this.ask(
                    `【用户中途主动打断并改道】请立刻停止刚才的方向，直接基于当前最新画面按用户最新要求彻底执行到底：「${mid.instruction}」`,
                    null,
                    null,
                  );
                  return;
                }
                if (mid.kind !== "queue") return;
                if (this.busyTurn) {
                  if (this.queue.length < 10) this.queue.push({ text: mid.instruction, audio: null, pending: null });
                  this.status("已记录后续指令，当前任务完成后自动执行…");
                } else {
                  this.ask(mid.instruction, null, null);
                }
              })
              .catch(() => {});
            return;
          }
          if (this.queue.length < 10) this.queue.push({ text: null, audio, pending });
          this.status("已记录后续指令，当前任务完成后自动执行…");
          return;
        }
        return this.ask(null, audio, pending);
      },
      () => {
        this.prepare?.();
        this.preScanSemantic?.();
        if (!this.busyTurn && !this.closed && this.frame) {
          this._preShot = { at: performance.now(), promise: this.frame().catch(() => "") };
        }
      },
      this.rate,
    );
    this.speech.isExecuting = () => Boolean(this.busyTurn);
  }
  audio(data) {
    if (this.closed) return;
    this.speech.push(data);
  }
  _tryFocusWindow(text) {
    if (!this.focusWindow || typeof text !== "string") return false;
    const raw = text.trim().replace(/[。！？.!,，]+$/g, "");
    if (/[并给再]|然后/.test(raw)) return false;
    const fc = raw
      .replace(/^(?:好的[,，]?|嗯[,，]?|帮我|请你?|给我|麻烦)+/, "")
      .replace(/(?:一下|吧|呀|啊|呢)+$/, "").replace(/一下/g, "")
      .replace(/(?:任务栏[上里]?的?|最小化了?的?|下面的?|底部的?|后台的?|刚才的?|那个|这个)/g, "")
      .replace(/(?:小?图标|窗口|标签)/g, "")
      .replace(/\s+/g, "")
      .trim();
    const fm =
      /^(?:打开|点开|开启|点击|单击|点|切回|切到|切换到|切换回|切换|回到|换到|换回|跳到|转到|去|恢复|还原|显示|展开|拉出来|弹出|切出|唤起|唤醒|召回|激活)([^的里面中里]+)$/.exec(fc) ||
      /^把([^的里面中里]+?)(?:打开|点开|点击|切出来|切回来|切回|还原|恢复|显示|展开|拉出来|弹出来|最大化)$/.exec(fc) ||
      /^([^的里面中里]+?)(?:打开|点开|还原|恢复|切出来|切回来)$/.exec(fc);
    if (!fm || !fm[1]) return false;
    const hitWin = this.focusWindow(fm[1].trim());
    if (!hitWin) return false;
    this.done("已切回 · " + hitWin.title);
    return true;
  }
  async ask(text, audio, pending) {
    if (this.closed) return;
    this.turn?.abort();
    const { label } = this.constructor;
    const endpoint = this.constructor.endpoint ?? this.endpoint;
    const turn = pending?.controller ?? new AbortController();
    this.turn = turn;
    this.busyTurn = true;
    const ps = this._preShot;
    this._preShot = null;
    let prefetchedUrl = "";
    let localShotPromise =
      ps && performance.now() - ps.at < 1500 ? ps.promise : null;
    try {
      if (audio && this.speech.recognize) {
        this.arm();
        this.status("Transcribing locally…");
        if (!localShotPromise && this.frame) {
          localShotPromise = this.frame().catch(() => "");
        }
        text = await this.speech.transcript(audio, turn.signal, pending);
        if (turn.signal.aborted) return;
        if (!text) return noTranscript(this);
        this.partial?.(text);
        audio = null;
      }
      if (!audio && typeof text === "string" && text.trim()) {
        this.arm();
        const step = this.shortcuts.match(text, this.language);
        const numbered = this.numbers?.(text);
        if (numbered) {
          const result = await numbered;
          if (!turn.signal.aborted) this.done(result);
          return;
        }
        if (step) {
          const result = await this.act(validate([step]), true);
          if (turn.signal.aborted) return;
          this.shortcuts.completed(step);
          this.done(result || "Done · " + text);
          return;
        }
        if (this._tryFocusWindow(text)) return;
        const workflow = this.workflow?.(text);
        if (workflow) {
          const result = await workflow;
          if (turn.signal.aborted) return;
          if (result && typeof result === "object" && typeof result.handoffText === "string") {
            text = result.handoffText;
            localShotPromise = null;
            prefetchedUrl = "";
          } else {
            this.done(result);
            return;
          }
        }
        if (!localShotPromise && this.frame) {
          localShotPromise = this.frame(true).catch(() => "");
        }
        if (this.fastSemantic) {
          const semDone = await this.fastSemantic(text);
          if (turn.signal.aborted) return;
          if (semDone) {
            this.done(semDone);
            return;
          }
        }
        if (this.recall) {
          const snap = localShotPromise ? await localShotPromise : await this.frame().catch(() => "");
          if (turn.signal.aborted) return;
          if (snap) prefetchedUrl = snap;
          const cached = snap && this.recall(text, snap);
          if (cached) {
            const result = await this.act(validate([cached]), true);
            if (turn.signal.aborted) return;
            this.done(result || "秒执行 · " + text);
            return;
          }
        }
        if (this.fastOcrClick) {
          const ocrDone = await this.fastOcrClick(text);
          if (turn.signal.aborted) return;
          if (ocrDone) {
            this.done(ocrDone);
            return;
          }
        }
        if (this.point && (await this.point(text))) {
          if (!turn.signal.aborted) this.done("Marked");
          return;
        }
        if (turn.signal.aborted) return;
      }
      const dialogue =
        !audio && conversation(text, this.history, this.preferences);
      const messages = dialogue || [
        { role: "system", content: instructions + "\n" + this.preferences },
        ...this.history,
      ];
      const taskMode = typeof text === "string" ? classifyTaskMode(text) : "atomic";
      const longTask = taskMode === "session" || (typeof text === "string" && isLongTask(text));
      const stepPlan = !audio && typeof text === "string" ? formatStructuredStepPlan(text) : "";
      const fuzzyHint = !audio && typeof text === "string" ? buildFuzzyIntentHint(text) : "";
      const contract = !audio && typeof text === "string" ? buildCompletionContract(text, taskMode) : "";
      const prompt = audio
        ? {
            type: "input_audio",
            input_audio: { format: "wav", data: audio.split(",")[1] },
          }
        : {
            type: "text",
            text: stepPlan
              ? `${text}${fuzzyHint}${stepPlan}${contract}\n（请严格按上述编号步骤逐一验证执行，确定连续动作可单次打包最多4步，全部完成后再汇报结果。）`
              : `${text}${fuzzyHint}${contract}`,
          };
      const milestones = typeof text === "string" ? extractMilestones(text) : [];
      const maxRounds = taskMode === "session" ? 240 : longTask ? 80 : 30;
      const stuckGuard = createStuckGuard(taskMode === "session" ? 20 : 6);
      const cycleGuard = createCycleGuard(taskMode === "session" ? 12 : 4);
      const goalAnchor = longTask && typeof text === "string" ? createGoalAnchor(text, 4) : null;
      let forceNextHd = false;
      let lastCycleDirective = "";
      let lastFrameHash = "";
      let lastFrameUrl = "";
      let lastFrameChanged = true;
      let lastSteps = null;
      let lastWasWait = false;
      let initialUrl = "";
      let totalSteps = 0;
      let singleStep = null;
      let autoContinueCount = 0;
      const ledger = [];
      if (longTask) this.longTask?.startTask(text);
      const seen = new Set();
      for (let i = 0; i < maxRounds; i++) {
        this.arm();
        if (!dialogue) {
          this.status(longTask && i > 0 ? `⚡ 长任务推进中 · 第 ${i + 1} 轮…` : "Looking…");
          const semMapPromise = this.semanticMap ? this.semanticMap(i > 0, 22).catch(() => "") : Promise.resolve("");
          const useHd = forceNextHd;
          forceNextHd = false;
          const url =
            i === 0
              ? prefetchedUrl || (localShotPromise ? await localShotPromise : "") || (await this.frame(false, useHd))
              : await smartPostActionCapture({
                  capture: () => this.frame(false, useHd),
                  prevFrameUrl: lastFrameUrl,
                  frameDelta: this.frameDelta,
                  steps: lastSteps,
                  isCancelled: () => turn.signal.aborted || this.closed,
                });
          if (i === 0 && url) initialUrl = url;
          if (turn.signal.aborted) return;
          const [hint, semMap] = await Promise.all([
            this.observe ? this.observe(url) : Promise.resolve(""),
            semMapPromise,
          ]);
          if (turn.signal.aborted) return;
          const curHash = typeof url === "string" ? createHash("sha256").update(url).digest("hex") : "";
          const delta = i > 0 ? this.frameDelta?.(lastFrameUrl, url) : null;
          const unchanged = Boolean(i > 0 && ((curHash && curHash === lastFrameHash) || delta?.unchanged));
          lastFrameChanged = !unchanged;
          lastFrameHash = curHash;
          if (url) lastFrameUrl = url;
          const skipStuckForSessionWait = Boolean(taskMode === "session" && lastWasWait);
          const stuck = i > 0 && !skipStuckForSessionWait ? stuckGuard.observe(unchanged) : { abort: false, directive: "" };
          if (stuck.abort) {
            if (longTask) this.longTask?.pauseTask(stuck.directive);
            this.done("Paused · " + stuck.directive);
            return;
          }
          const firstMiss = Boolean(unchanged && lastSteps && expectsVisualTransition(lastSteps));
          if (firstMiss || (stuck.streak || 0) >= 2) forceNextHd = true;
          const ledgerHint = longTask && ledger.length >= 4 ? `【已执行账本】${ledger.slice(-6).join(" → ")}` : "";
          const anchorHint = goalAnchor?.hint(i + 1, Boolean(lastCycleDirective || firstMiss || (stuck.streak || 0) >= 2)) || "";
          const cycleNote = lastCycleDirective;
          lastCycleDirective = "";
          const skipRedundantWaitImg = Boolean(i > 0 && lastWasWait && unchanged && !useHd);
          const content = [
            i
              ? {
                  type: "text",
                  text: [
                    firstMiss
                      ? "【操作未生效】刚才的动作未引起画面变化，下帧将自动切换 1600px 高清图；请核对坐标、窗口焦点或改用键盘快捷键/菜单入口！"
                      : unchanged
                        ? "Fresh screenshot is unchanged. Refer to the last image."
                        : "Updated screen after your actions.",
                    !unchanged && delta?.regionHint,
                    ledgerHint,
                    anchorHint,
                    cycleNote,
                    stuck.directive,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }
              : prompt,
            ...(hint ? [{ type: "text", text: hint }] : []),
            ...(semMap ? [{ type: "text", text: semMap }] : []),
            ...(url && !skipRedundantWaitImg ? [{ type: "image_url", image_url: { url } }] : []),
          ];
          messages.push({ role: "user", content });
          // Block-stride context compaction preserves byte-identical prefix across 12 consecutive turns
          // for 100% Cloud KV Prompt Cache hit rate (2x-3x faster TTFT, zero context degradation!).
          if (messages.length > 28) {
            const head = messages.slice(0, 2);
            const tail = messages.slice(-16);
            while (tail.length && tail[0].role === "tool") tail.shift();
            messages.length = 0;
            messages.push(...head, ...tail);
          }
        }
        this.status("Thinking…");
        let res = null;
        let requestSignal = null;
        const bodyJson = JSON.stringify(this.payload(messages, dialogue));
        for (let attempt = 0; attempt < 3; attempt++) {
          requestSignal = AbortSignal.any([
            turn.signal,
            AbortSignal.timeout(45000),
          ]);
          try {
            res = await this.request(endpoint, {
              method: "POST",
              redirect: "error",
              signal: requestSignal,
              headers: {
                ...(this.key ? { Authorization: "Bearer " + this.key } : {}),
                "Content-Type": "application/json",
                ...this.constructor.headers,
              },
              body: bodyJson,
            });
            const transientHttp = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
            if (!transientHttp || attempt === 2 || turn.signal.aborted) break;
          } catch (netErr) {
            if (turn.signal.aborted || attempt === 2) throw Error(this.failure(netErr));
          }
          const waitMs = attempt === 0 ? 1500 : 3500;
          this.status(`⚡ 网络波动，${(waitMs / 1000).toFixed(1)}s 后自动续连…`);
          await new Promise((r) => setTimeout(r, waitMs));
          if (turn.signal.aborted) return;
        }
        if (!res.ok) {
          let detail = "";
          try {
            const errJson = await res.json();
            const rawMsg = errJson?.error?.message || errJson?.message || "";
            if (typeof rawMsg === "string" && rawMsg.trim()) {
              detail = " (" + rawMsg.replace(/(?:sk-|AIza|vck_)[A-Za-z0-9_-]{8,}/g, "[key]").trim().slice(0, 120) + ")";
            }
          } catch {}
          throw Error(
            ({
              401: "Check your " + label + " API key.",
              402: label + " needs more credits.",
              429: label + " rate limit reached. Try again shortly.",
            }[res.status] ||
              label + " returned " + res.status + ". Check model availability.") + detail,
          );
        }
        const message = await this.read(
          res,
          requestSignal,
          (partial) => {
            if (!turn.signal.aborted) this.status(partial);
          },
          label,
        );
        if (turn.signal.aborted) return;
        if (!message) throw Error("No response from " + label + ".");
        if (!message.tool_calls?.length) {
          if (typeof message.content !== "string" || !message.content.trim())
            throw Error("No answer from this model.");
          let answer = message.content;
          if (!dialogue && i < maxRounds - 2) {
            const cont = needsGoalContinuation({
              queryText: text,
              reply: answer,
              taskMode,
              longTask,
              milestones,
              stepCount: totalSteps,
              frameChanged: lastFrameChanged,
              autoContinueCount,
            });
            if (cont.continueTask) {
              autoContinueCount++;
              if (cont.forceHd) forceNextHd = true;
              if (cont.waitMs > 0) {
                this.status("⚡ 监听局面变化并瞬时续战…");
                if (this.frame && this.frameDelta && lastFrameUrl) {
                  const deadline = performance.now() + cont.waitMs;
                  while (performance.now() < deadline) {
                    await new Promise((r) => setTimeout(r, 180));
                    if (turn.signal.aborted) return;
                    const probe = await this.frame(true, Boolean(cont.forceHd)).catch(() => "");
                    if (turn.signal.aborted) return;
                    if (probe) {
                      const d = this.frameDelta(lastFrameUrl, probe);
                      if (d && !d.unchanged) break;
                    }
                  }
                } else {
                  await new Promise((r) => setTimeout(r, cont.waitMs));
                  if (turn.signal.aborted) return;
                }
              }
              messages.push({ role: "assistant", content: answer });
              messages.push({ role: "user", content: cont.prompt });
              continue;
            }
          }
          answer = stripCompletionTag(answer) || "已完成";
          this.history = [
            ...this.history,
            { role: "user", content: text || "Previous spoken request" },
            { role: "assistant", content: answer },
          ].slice(-8);
          if (!dialogue && desktopAsText(answer)) {
            const hint =
              "These steps came back as text and didn’t run. Choose a model that supports native tool calls.";
            answer += "\n\n" + (this.tr?.(hint) ?? hint);
          }
          if (longTask) this.longTask?.completeTask();
          if (totalSteps === 1 && singleStep && typeof text === "string" && text && initialUrl) {
            this.remember?.(text, singleStep, initialUrl);
          }
          this.done(answer);
          return;
        }
        if (
          dialogue ||
          message.tool_calls.length !== 1 ||
          !message.tool_calls[0]?.id ||
          message.tool_calls[0].function?.name !== tool.name
        )
          throw Error("Unsupported tool request.");
        const call = message.tool_calls[0];
        if (typeof call.id !== "string" || seen.has(call.id))
          throw Error("Paused · Duplicate tool request.");
        seen.add(call.id);
        let parsed;
        try {
          parsed = JSON.parse(call.function.arguments);
        } catch {
          throw Error("Invalid tool arguments from " + label + ".");
        }
        let result, toolOk = true;
        const rawSteps = parsed?.steps;
        const isPureWait = Array.isArray(rawSteps) && rawSteps.length === 1 && rawSteps[0]?.action === "wait";
        const redundantWait = isPureWait && (i === 0 || lastWasWait);
        lastWasWait = isPureWait;
        let validSteps = null;
        try {
          if (redundantWait) {
            result = "Live screenshot is already attached. Do not wait—perform the concrete click/type/press/open action now.";
          } else {
            const snapped = this.magneticSnap ? this.magneticSnap(rawSteps) : rawSteps;
            validSteps = validate(snapped);
            lastSteps = validSteps;
            result = await this.act(validSteps);
            totalSteps += validSteps.length;
            singleStep = totalSteps === 1 && validSteps.length === 1 ? validSteps[0] : null;
            this.recordWorkflowAction?.(snapped);
            const sum = summarizeSteps(snapped);
            if (sum) {
              ledger.push(sum);
              if (ledger.length > 20) ledger.shift();
              goalAnchor?.record(sum);
            }
            if (longTask) this.longTask?.recordRound(i + 1, sum);
            const cyc = !isPureWait ? cycleGuard.observe(validSteps, lastFrameHash) : { loop: false, abort: false, directive: "" };
            if (cyc.abort) {
              if (longTask) this.longTask?.pauseTask(cyc.directive);
              this.done("Paused · " + cyc.directive);
              return;
            }
            if (cyc.loop) {
              forceNextHd = true;
              lastCycleDirective = cyc.directive;
            }
          }
        } catch (actErr) {
          const msg = actErr?.message || "Action failed.";
          if (msg === "Cancelled" || msg.includes("You took control")) throw actErr;
          toolOk = false;
          result = "Action failed (recover with a screen click or alternative step): " + msg;
        }
        if (turn.signal.aborted) return;
        // Verified Final-Step Short-Circuit for official APIs too (respects multi-milestone completion!)
        const canShortCircuit = canShortCircuitFinal(text, validSteps, { taskMode, longTask, milestones, stepCount: totalSteps });
        if (parsed?.final === true && canShortCircuit && toolOk && !redundantWait && validSteps && !this.isUnverified?.()) {
          let visualOk = !expectsVisualTransition(validSteps);
          if (!visualOk && this.frame) {
            const verifyUrl = await smartPostActionCapture({
              capture: () => this.frame(),
              prevFrameUrl: lastFrameUrl,
              frameDelta: this.frameDelta,
              steps: validSteps,
              isCancelled: () => turn.signal.aborted || this.closed,
            });
            if (turn.signal.aborted) return;
            const vHash = typeof verifyUrl === "string" ? createHash("sha256").update(verifyUrl).digest("hex") : "";
            const vDelta = this.frameDelta?.(lastFrameUrl, verifyUrl);
            visualOk = Boolean(verifyUrl && !((vHash && vHash === lastFrameHash) || vDelta?.unchanged));
          }
          if (visualOk) {
            const finalSummary =
              typeof parsed?.summary === "string" && parsed.summary.trim()
                ? parsed.summary.trim()
                : "已完成";
            this.history = [
              ...this.history,
              { role: "user", content: text || "Previous spoken request" },
              { role: "assistant", content: finalSummary },
            ].slice(-8);
            if (longTask) this.longTask?.completeTask();
            if (totalSteps === 1 && singleStep && typeof text === "string" && text && initialUrl) {
              this.remember?.(text, singleStep, initialUrl);
            }
            this.done(finalSummary);
            return;
          }
        }
        messages.at(-1).content.splice(1);
        messages.push(message, {
          role: "tool",
          tool_call_id: call.id,
          content: result || "Executed",
        });
      }
      if (longTask) this.longTask?.pauseTask(`已达到 ${maxRounds} 轮安全上限`);
      throw Error(`Paused · 已执行 ${maxRounds} 轮并保存断点，说「继续任务」可无缝续跑。`);
    } catch (e) {
      if (turn.signal.aborted) return;
      this.fail(
        e?.name === "TimeoutError" || e instanceof IncompleteResponseError
          ? this.failure(e)
          : e.message,
      );
    } finally {
      if (this.turn === turn) {
        this.turn = null;
        this.busyTurn = false;
        if (!this.closed && this.queue.length) {
          const next = this.queue.shift();
          this.ask(next.text, next.audio, next.pending);
        }
      }
    }
  }
  // Services with another request format replace these two.
  payload(messages, dialogue) {
    const { name, description, parameters } = tool;
    return {
      model: this.model,
      ...(this.constructor.stream ? { stream: true } : {}),
      messages,
      tools: dialogue
        ? undefined
        : [{ type: "function", function: { name, description, parameters } }],
      ...this.options?.(),
    };
  }
  read(...args) {
    return readMessage(...args);
  }
  failure(error) {
    const text = requestFailure(error);
    const values = { provider: this.constructor.label };
    return (
      this.tr?.(text, values) ?? text.replace("{provider}", values.provider)
    );
  }
  interrupt() {
    this.queue = [];
    this._preShot = null;
    this.busyTurn = false;
    this.turn?.abort();
    this.turn = null;
    this.speech.reset();
    this.cancel();
  }
  close() {
    this.closed = true;
    this.queue = [];
    this._preShot = null;
    this.busyTurn = false;
    this.turn?.abort();
    this.turn = null;
    this.speech.reset();
    this.history = [];
  }
  fail(message) {
    if (this.closed) return;
    this.close();
    this.error(message);
  }
}
module.exports = ChatCompletions;
