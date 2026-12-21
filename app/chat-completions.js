const { createHash } = require("node:crypto");
const { conversation } = require("./conversation");
const { Speech, noTranscript } = require("./speech");
const { readMessage, IncompleteResponseError } = require("./chat-stream");
const { instructions } = require("./realtime");
const { tool, validate, LocalCommands } = require("./commands");
const {
  isLongTask,
  createStuckGuard,
  summarizeSteps,
} = require("./lingyu/workflow-engine");
const {
  expectsVisualTransition,
  smartPostActionCapture,
  needsGoalContinuation,
} = require("./lingyu/hyperflow");
const {
  isStrictExecutionStop,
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
                if (isStrictExecutionStop(heard)) {
                  this.interrupt();
                  this.done("已急停");
                  return;
                }
                if (!isValidQueuedCommand(heard)) return;
                if (this.busyTurn) {
                  if (this.queue.length < 10) this.queue.push({ text: heard, audio: null, pending: null });
                  this.status("已记录后续指令，当前任务完成后自动执行…");
                } else {
                  this.ask(heard, null, null);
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
      ps && performance.now() - ps.at < 900 ? ps.promise : null;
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
      const prompt = audio
        ? {
            type: "input_audio",
            input_audio: { format: "wav", data: audio.split(",")[1] },
          }
        : { type: "text", text };
      let gameProfile = typeof text === "string" ? this.detectGame?.(text) || null : null;
      const wantsBilliardsProbe =
        gameProfile?.id === "billiards" ||
        gameProfile?.id === "generic_game" ||
        (typeof text === "string" && /台球|桌球|斯诺克|苏诺克|司诺克|思诺克|snooker|billiards|红球|彩球|白球|出杆|瞄准|摆球/i.test(text));
      if (wantsBilliardsProbe && (!gameProfile || gameProfile.id === "generic_game") && this.probeBilliardsOnScreen) {
        const probed = await this.probeBilliardsOnScreen().catch(() => null);
        if (probed?.profile) gameProfile = { ...probed.profile, continuous: Boolean(gameProfile?.continuous) };
      }
      const gameDirective = gameProfile ? this.formatGameDirective?.(gameProfile) || "" : "";
      const gameMastery = gameProfile ? this.gameLearnStart?.(gameProfile) || "" : "";
      const longTask = Boolean((typeof text === "string" && isLongTask(text)) || gameProfile?.continuous);
      const maxRounds = longTask || gameProfile ? 200 : 60;
      const stuckGuard = createStuckGuard(longTask || gameProfile ? 60 : 18);
      let lastFrameHash = "";
      let lastFrameUrl = "";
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
          const semMapPromise = this.semanticMap ? this.semanticMap(i > 0, 45).catch(() => "") : Promise.resolve("");
          const url =
            i === 0
              ? prefetchedUrl || (localShotPromise ? await localShotPromise : "") || (await this.frame())
              : await smartPostActionCapture({
                  capture: () => this.frame(),
                  prevFrameUrl: lastFrameUrl,
                  frameDelta: this.frameDelta,
                  steps: lastSteps,
                  isCancelled: () => turn.signal.aborted || this.closed,
                });
          if (i === 0 && url) initialUrl = url;
          if (turn.signal.aborted) return;
          const [hint, semMap, billiardsInfo] = await Promise.all([
            this.observe ? this.observe(url) : Promise.resolve(""),
            semMapPromise,
            gameProfile?.id === "billiards" && this.billiardsTelemetry
              ? this.billiardsTelemetry(url).catch(() => "")
              : Promise.resolve(""),
          ]);
          if (turn.signal.aborted) return;
          const curHash = typeof url === "string" ? createHash("sha256").update(url).digest("hex") : "";
          const delta = i > 0 ? this.frameDelta?.(lastFrameUrl, url) : null;
          const unchanged = Boolean(i > 0 && ((curHash && curHash === lastFrameHash) || delta?.unchanged));
          lastFrameHash = curHash;
          if (url) lastFrameUrl = url;
          const stuck = i > 0 ? stuckGuard.observe(Boolean(unchanged && !lastWasWait)) : { abort: false, directive: "" };
          const gameLearnHint =
            i > 0 && gameProfile && !lastWasWait
              ? this.gameLearnStep?.(gameProfile, { unchanged, deltaRatio: delta?.ratio || 0 }) || ""
              : "";
          if (stuck.abort) {
            if (longTask) this.longTask?.pauseTask(stuck.directive);
            this.done("Paused · " + stuck.directive);
            return;
          }
          const ledgerHint = longTask && ledger.length >= 4 ? `【已执行账本】${ledger.slice(-6).join(" → ")}` : "";
          const content = [
            i
              ? {
                  type: "text",
                  text: [
                    unchanged ? "Fresh screenshot is unchanged. Refer to the last image." : "Updated screen after your actions.",
                    !unchanged && delta?.regionHint,
                    ledgerHint,
                    stuck.directive,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }
              : prompt,
            ...(hint ? [{ type: "text", text: hint }] : []),
            ...(semMap ? [{ type: "text", text: semMap }] : []),
            ...(i === 0 && gameDirective ? [{ type: "text", text: gameDirective }] : []),
            ...(i === 0 && gameMastery ? [{ type: "text", text: gameMastery }] : []),
            ...(gameLearnHint ? [{ type: "text", text: gameLearnHint }] : []),
            ...(billiardsInfo ? [{ type: "text", text: billiardsInfo }] : []),
            // Always attach fresh screenshot so the model never asks the user for screenshots
            ...(url ? [{ type: "image_url", image_url: { url } }] : []),
          ];
          messages.push({ role: "user", content });
          // Sliding-window context compaction for long tasks: keep system + initial goal + latest 14 messages
          if (messages.length > 18) {
            const head = messages.slice(0, 2);
            const tail = messages.slice(-14);
            // Ensure tail starts on a clean user/assistant boundary (never an orphan tool message)
            while (tail.length && tail[0].role === "tool") tail.shift();
            messages.length = 0;
            messages.push(...head, ...tail);
          }
        }
        this.status("Thinking…");
        const requestSignal = AbortSignal.any([
          turn.signal,
          AbortSignal.timeout(45000),
        ]);
        const res = await this.request(endpoint, {
          method: "POST",
          redirect: "error",
          signal: requestSignal,
          headers: {
            ...(this.key ? { Authorization: "Bearer " + this.key } : {}),
            "Content-Type": "application/json",
            ...this.constructor.headers,
          },
          body: JSON.stringify(this.payload(messages, dialogue)),
        }).catch((e) => {
          throw Error(this.failure(e));
        });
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
          const cont = !dialogue
            ? needsGoalContinuation({
                queryText: typeof text === "string" ? text : "",
                reply: message.content,
                longTask,
                gameProfile,
                stepCount: totalSteps,
                autoContinueCount,
              })
            : { continueTask: false };
          if (cont.continueTask && i + 1 < maxRounds) {
            autoContinueCount++;
            stuckGuard.reset();
            messages.push({ role: "assistant", content: message.content });
            const freshUrl = await this.frame(false, Boolean(cont.forceHd || gameProfile?.hd)).catch(() => "");
            const billiardsInfo =
              gameProfile?.id === "billiards" && this.billiardsTelemetry
                ? await this.billiardsTelemetry(freshUrl).catch(() => "")
                : "";
            messages.push({
              role: "user",
              content: [
                ...(freshUrl ? [{ type: "image_url", image_url: { url: freshUrl } }] : []),
                { type: "text", text: [billiardsInfo, cont.prompt].filter(Boolean).join("\n") },
              ],
            });
            this.status("⚡ 本局未结束，自动继续推进…");
            continue;
          }
          this.history = [
            ...this.history,
            { role: "user", content: text || "Previous spoken request" },
            { role: "assistant", content: message.content },
          ].slice(-8);
          let answer = message.content;
          if (!dialogue && desktopAsText(answer)) {
            const hint =
              "These steps came back as text and didn’t run. Choose a model that supports native tool calls.";
            answer += "\n\n" + (this.tr?.(hint) ?? hint);
          }
          if (gameProfile) this.gameLearnFinish?.(gameProfile);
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
        const redundantWait = isPureWait && !gameProfile && (i === 0 || lastWasWait);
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
            }
            if (longTask) this.longTask?.recordRound(i + 1, sum);
          }
        } catch (actErr) {
          const msg = actErr?.message || "Action failed.";
          if (msg === "Cancelled" || msg.includes("You took control")) throw actErr;
          toolOk = false;
          result = "Action failed (recover with a screen click or alternative step): " + msg;
        }
        if (turn.signal.aborted) return;
        // Verified Final-Step Short-Circuit for official APIs too
        if (
          parsed?.final === true &&
          toolOk &&
          !redundantWait &&
          !gameProfile?.continuous &&
          validSteps &&
          !this.isUnverified?.()
        ) {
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
            if (gameProfile) this.gameLearnFinish?.(gameProfile);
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
