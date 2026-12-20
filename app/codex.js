const { spawn, execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { createInterface } = require("node:readline");
const { homedir, tmpdir } = require("node:os");
const { join, dirname, delimiter } = require("node:path");
const {
  existsSync,
  realpathSync,
  mkdirSync,
  statSync,
  copyFileSync,
  writeFileSync,
} = require("node:fs");
const { tool, validate, maxSteps, LocalCommands } = require("./commands");
const { ready, transcribe } = require("./local-services");
const { instructions } = require("./realtime");
const { Speech, noTranscript } = require("./speech");
const { describeStep } = require("./sequence-cache");
const {
  isLongTask,
  createStuckGuard,
  summarizeSteps,
} = require("./lingyu/workflow-engine");
const {
  isInstantCommitCommand,
  expectsVisualTransition,
  smartPostActionCapture,
  createCycleGuard,
  createGoalAnchor,
  extractMilestones,
  checkLongTaskCompletion,
  stripCompletionTag,
} = require("./lingyu/hyperflow");
const {
  isPreflightMatch,
  createPreFlightGate,
  shouldEscalateToDeepBrain,
} = require("./lingyu/precognition");
const { isSemanticIntentCandidate } = require("./lingyu/semantic-radar");
const { cleanVoiceTranscript } = require("./lingyu/voice-optimizer");
const { takeProviderEnvironment } = require("./providers");
const { connectorPath } = require("./connector");

function command() {
  const own = connectorPath();
  if (own && existsSync(own)) return [own, []];
  const win = process.platform === "win32";
  const home = homedir();
  const folders = [
    join(home, ".local", "bin"),
    join(home, ".codex", "packages", "standalone", "current", "bin"),
    ...(win
      ? [join(process.env.APPDATA || home, "npm")]
      : [
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/Applications/Codex.app/Contents/Resources",
        ]),
    ...(process.env.PATH || "").split(delimiter),
  ];
  for (const dir of folders.filter(Boolean)) {
    const file = join(dir, win ? "codex.exe" : "codex");
    if (existsSync(file)) {
      const real = realpathSync(file);
      if (!real.endsWith(".js")) return [file, []];
      const node = join(dirname(file), "node");
      return [existsSync(node) ? node : "node", [real]];
    }
    const js = join(dir, "node_modules", "@openai", "codex", "bin", "codex.js");
    if (win && existsSync(js)) return ["node.exe", [js]];
  }
  throw Error(
    "Sign in with ChatGPT in Settings first. Opensky adds the Codex CLI for you.",
  );
}

function normalizeProxyUrl(raw, defaultScheme = "http") {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
  return `${defaultScheme}://${s}`;
}

function parseWindowsProxyServer(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (!s.includes("=")) {
    const url = normalizeProxyUrl(s, "http");
    return url ? { http: url, https: url, all: url } : null;
  }
  const map = Object.create(null);
  for (const part of s.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim().toLowerCase();
    const v = part.slice(idx + 1).trim();
    if (k && v) map[k] = v;
  }
  const http = map.http ? normalizeProxyUrl(map.http, "http") : "";
  const https = map.https ? normalizeProxyUrl(map.https, "http") : http;
  const socks = map.socks ? normalizeProxyUrl(map.socks, "socks5") : "";
  const all = https || http || socks;
  if (!all) return null;
  return { http: http || all, https: https || all, all };
}

function resolveSystemProxy(env = process.env) {
  if (
    env.HTTPS_PROXY ||
    env.https_proxy ||
    env.HTTP_PROXY ||
    env.http_proxy ||
    env.ALL_PROXY ||
    env.all_proxy
  ) {
    return null;
  }
  try {
    if (process.platform === "win32") {
      const out = execFileSync(
        "reg",
        [
          "query",
          "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
        ],
        { encoding: "utf8", timeout: 600, windowsHide: true },
      );
      const enableMatch = /^\s*ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/im.exec(out);
      if (!enableMatch || parseInt(enableMatch[1], 16) !== 1) return null;
      const serverMatch = /^\s*ProxyServer\s+REG_\w+\s+(.+)$/im.exec(out);
      if (!serverMatch) return null;
      return parseWindowsProxyServer(serverMatch[1]);
    }
    if (process.platform === "darwin") {
      const out = execFileSync("scutil", ["--proxy"], {
        encoding: "utf8",
        timeout: 600,
      });
      const val = (k) => {
        const m = new RegExp(`^\\s*${k}\\s*:\\s*(.+)$`, "m").exec(out);
        return m ? m[1].trim() : "";
      };
      const https =
        val("HTTPSEnable") === "1" && val("HTTPSProxy") && val("HTTPSPort")
          ? `http://${val("HTTPSProxy")}:${val("HTTPSPort")}`
          : "";
      const http =
        val("HTTPEnable") === "1" && val("HTTPProxy") && val("HTTPPort")
          ? `http://${val("HTTPProxy")}:${val("HTTPPort")}`
          : "";
      const socks =
        val("SOCKSEnable") === "1" && val("SOCKSProxy") && val("SOCKSPort")
          ? `socks5://${val("SOCKSProxy")}:${val("SOCKSPort")}`
          : "";
      const all = https || http || socks;
      if (!all) return null;
      return { http: http || all, https: https || all, all };
    }
  } catch {}
  return null;
}

function prepareLeanCodexHome() {
  try {
    const srcAuth = join(homedir(), ".codex", "auth.json");
    if (!existsSync(srcAuth)) return null;
    const leanDir = join(tmpdir(), "lingyu-codex-lean");
    mkdirSync(leanDir, { recursive: true });
    const dstAuth = join(leanDir, "auth.json");
    const srcStat = statSync(srcAuth);
    let needCopy = true;
    if (existsSync(dstAuth)) {
      const dstStat = statSync(dstAuth);
      if (
        dstStat.size === srcStat.size &&
        Math.abs(dstStat.mtimeMs - srcStat.mtimeMs) < 50
      ) {
        needCopy = false;
      }
    }
    if (needCopy) copyFileSync(srcAuth, dstAuth);
    const cfgPath = join(leanDir, "config.toml");
    const desiredCfg =
      'model_provider = "openai"\nweb_search = "disabled"\n\n[features]\nshell_tool = false\napps = false\n';
    if (!existsSync(cfgPath)) writeFileSync(cfgPath, desiredCfg, "utf8");
    return leanDir;
  } catch {
    return null;
  }
}

class Server {
  constructor(opts = {}) {
    const [program, args] = command();
    const env = { ...process.env };
    takeProviderEnvironment(env);
    if (opts?.lean) {
      const leanHome = prepareLeanCodexHome();
      if (leanHome) env.CODEX_HOME = leanHome;
    }
    const sysProxy = resolveSystemProxy(env);
    if (sysProxy) {
      env.HTTP_PROXY = sysProxy.http;
      env.HTTPS_PROXY = sysProxy.https;
      env.ALL_PROXY = sysProxy.all;
      const baseNoProxy = "localhost,127.0.0.1,::1";
      env.NO_PROXY = env.NO_PROXY ? `${env.NO_PROXY},${baseNoProxy}` : baseNoProxy;
    }
    this.child = spawn(
      program,
      [
        ...args,
        "app-server",
        "--stdio",
        "-c",
        'model_provider="openai"',
        "-c",
        'model_reasoning_effort="low"',
        "-c",
        'web_search="disabled"',
        "-c",
        "features.shell_tool=false",
        "-c",
        "features.apps=false",
        "-c",
        "mcp_servers={}",
      ],
      {
        env,
        cwd: tmpdir(),
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    this.lastStderr = [];
    this.child.stderr?.on("data", (chunk) => {
      const text = String(chunk || "").trim();
      if (!text) return;
      for (const line of text.split(/\r?\n/)) {
        const clean = line.trim();
        if (!clean) continue;
        this.lastStderr.push(clean);
        if (this.lastStderr.length > 5) this.lastStderr.shift();
      }
    });
    this.pending = new Map();
    this.seq = 0;
    this.child.once("error", () =>
      this.close("Could not launch Codex. Check the CLI installation."),
    );
    this.child.once("exit", () =>
      this.close("Codex stopped. Update the Codex CLI and retry."),
    );
    this.child.stdin.on("error", () =>
      this.close("Lost the connection to Codex."),
    );
    createInterface({ input: this.child.stdout }).on("line", (line) => {
      if (this.closed) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (msg.method) {
        if (msg.id != null && msg.method !== "item/tool/call") {
          this.send({
            id: msg.id,
            error: { code: -32601, message: "Unsupported request" },
          });
          return;
        }
        this.onEvent?.(msg);
      } else this.pending.get(msg.id)?.(msg);
    });
  }
  send(msg) {
    if (!this.closed) this.child.stdin.write(JSON.stringify(msg) + "\n");
  }
  request(method, params = {}) {
    if (this.closed) return Promise.reject(Error("Codex disconnected."));
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      const timer = setTimeout(
        () =>
          this.pending.get(id)?.({
            error: { message: "Codex timed out during " + method },
          }),
        30000,
      );
      this.pending.set(id, (msg) => {
        clearTimeout(timer);
        this.pending.delete(id);
        if (msg.error)
          reject(Error(msg.error.message || "Codex request failed."));
        else resolve(msg.result);
      });
      this.send({ id, method, params });
    });
  }
  async account() {
    await this.request("initialize", {
      clientInfo: {
        name: "opensky",
        title: "Opensky",
        version: require("../package.json").version,
      },
      capabilities: { experimentalApi: true },
    });
    this.send({ method: "initialized", params: {} });
    const res = await this.request("account/read", {
      refreshToken: false,
    });
    return res?.account?.type === "chatgpt";
  }
  close(message) {
    if (this.closed) return;
    this.closed = true;
    for (const reject of this.pending.values())
      reject({ error: { message: message || "Cancelled" } });
    this.child.stdin.end();
    this.child.kill();
    if (message) this.onError?.(message);
  }
}

// Only exact, single navigation commands can bypass a ChatGPT turn.
function navigation(step) {
  return (
    step?.action === "scroll" ||
    step?.action === "open" ||
    (step?.action === "press" &&
      /^(?:primary\+[0-9tflcvazsrwxy=-]|meta\+(?:d|up|down)|alt\+(?:tab|left|right|f4)|enter|escape|space|home|end|f5|f11|ctrl\+shift\+t|ctrl\+(?:shift\+)?tab|pageup|pagedown|left|right|up|down)$/.test(
        step.text,
      ))
  );
}

// Remember only the last inline screenshot sent in this turn. A remote URL
// could return different pixels on every request.
function frameHash(url) {
  if (
    typeof url !== "string" ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) ||
    (url.length - url.indexOf(",") - 1) % 4
  )
    return;
  return createHash("sha256").update(url).digest("hex");
}

const STOP_ONLY_RE = /^(?:停|停止|算了|别点了|先停|停一下|住手|取消操作)[。！.!]?$/;
const AUTO_BEAT_RE = /^(?:帮我|请|给我)?(?:管上|压死|能压就压|随便压|压它|管住|自动压|直接压)(?:吧|呀|啊|一下)?[。！.!]?$/;
const URGENT_GAME_RE =
  /^(?:帮我|请|给我|点|点击|按)?(?:取消托管|解除托管|别托管|退出托管|托管|不出|不要|要不起|过|过了|过牌|不打|不跟|提示|换一个|换一组|再提示|出牌|出|出了|打出去|确认出牌|点出牌|管上|压死|能压就压|随便压|压它|管住|自动压|叫地主|不叫|抢地主|不抢|别抢|加倍|不加倍|超级加倍|明牌|准备|开始游戏|再来一局|重选|取消选择)(?:吧|呀|啊|一下)?[。！.!]?$/;

function isCardCommand(text) {
  if (typeof text !== "string") return false;
  const clean = text.trim().replace(/[\s，。！？,.!?]+/g, "");
  if (!clean || clean === "出牌" || clean === "不出") return false;
  return /^(?:帮我|请|给我)?(?:出|打|压|拆|选|跟|扔)?(?:[一二两三四]?[个张对把])?(?:10|[2-9ajqk]|一|二|三|四|五|六|七|八|九|十|钩|圈|尖|对子?|三带|四带|顺子|连对|飞机|通天顺|一条龙|炸弹|炸|王炸|双王|大王|小王|单张?|散牌|最小|最大)/i.test(clean);
}

class Subscription {
  constructor(_, callbacks, Transport = Server) {
    Object.assign(this, callbacks);
    this.generation = 0;
    this.rate = this.localVoice ? 16000 : 24000;
    this.server = new Transport({ lean: true });
    this.server.onError = (message) => this.fail(message);
    this.server.onEvent = (msg) => {
      const g = this.generation;
      this.receive(msg).catch((e) => {
        if (this.generation !== g) return;
        const em = e?.message || "Request failed.";
        if (/^Paused\b|ended the turn/i.test(em) && !this.server.closed) {
          for (const q of this.queue) q.pending?.controller?.abort();
          this.queue = [];
          this._preShot = null;
          if (this.current) {
            this._clearTurnWatchdog(this.current);
            this.abort(this.current.id);
          }
          this.current = null;
          this.done(em);
        } else this.fail(em);
      });
    };
    this.queue = [];
    this.asking = false;
    this._preemptSeq = 0;
    this._preemptCtrls = new Set();
    this._preheatTurns = new Map(); // threadId -> turnId (silent prompt-cache pre-heat)
    this.fastThreadId = null;
    this.fastModelId = null;
    this.fastTier = null;
    this.fastTurns = 0;
    if (this._ear) { const fn = this._ear.resolve; this._ear = null; fn(""); }
    this.speech = new Speech(
      () => {
        // Trigger Semantic Radar pre-scan at speech ONSET (80ms into first word) -> 0.02ms RAM hit when done!
        if (!this.current && !this.asking) {
          this.status("Listening…");
          this.preScanSemantic?.();
        }
      },
      (url, pending) => {
        if (this.closed) return;
        const g = this.generation;
        const isSpeculating = this.current?.preFlightGate?.state === "speculating";
        if ((this.current && !isSpeculating) || this.asking) {
          if (this.localVoice) {
            const ctrl = pending?.controller ?? new AbortController();
            const seq = ++this._preemptSeq;
            this._preemptCtrls.add(ctrl);
            this.speech
              .transcript(url, ctrl.signal, pending)
              .then((heard) => {
                this._preemptCtrls.delete(ctrl);
                if (this.closed || ctrl.signal.aborted || !heard) return;
                if (seq < this._preemptSeq) return; // stale transcript arrived after newer utterance
                const clean = heard.trim().replace(/[。！？.!,，]+$/g, "");
                if (!clean) return;
                if (STOP_ONLY_RE.test(clean)) {
                  this.interrupt();
                  this.done("已停止");
                  return;
                }
                if (URGENT_GAME_RE.test(clean) || isCardCommand(clean)) {
                  // Preempt stale turn immediately so fast game commands never stall into auto-play
                  this.generation++;
                  for (const q of this.queue) q.pending?.controller?.abort();
                  this.queue = [];
                  this._preShot = null;
                  this.voiceTurn?.abort();
                  this.voiceTurn = null;
                  if (this.current) {
                    this._clearTurnWatchdog(this.current);
                    this.abort(this.current.id);
                  }
                  this.current = null;
                  this.asking = false;
                  this.cancel();
                  this.partial?.(clean);
                  this._runAsk(clean, null, null, this.generation);
                  return;
                }
                if (this.current || this.asking) {
                  if (this.queue.length < 10)
                    this.queue.push({ text: clean, url: null, pending: null });
                  this.status("已记录后续指令，继续执行中…");
                } else {
                  this._runAsk(clean, null, null, this.generation);
                }
              })
              .catch(() => {
                this._preemptCtrls.delete(ctrl);
              });
            return;
          }
          if (this.queue.length < 10) this.queue.push({ text: null, url, pending });
          this.status("已记录后续指令，继续执行中…");
          return;
        }
        this._runAsk(null, url, pending, g);
      },
      () => {
        if (!this.current && !this.asking) {
          this.prepare?.();
          this.preScanSemantic?.();
          if (this.localVoice && !this.closed && this.threadId) {
            this._preShot = { at: performance.now(), promise: this.frame().catch(() => "") };
          }
        }
      },
      this.rate,
    );
    if (this.localVoice) {
      this.shortcuts ??= new LocalCommands();
      this.request ??= fetch;
      this.speech.useLocalTranscription(
        (audio, signal) =>
          transcribe(audio, this.request, signal, this.language, this.tr),
        this.partial && ((text) => this.partial(text)),
        () => {
          if (this.current || this.asking) {
            this.interrupt();
            this.done("已急停");
          }
        },
      );
      this.speech.onSpeculative = (specText) => {
        this._startPreFlight(specText).catch(() => {});
      };
      ready("whisper", this.request).catch(() => {});
    }
    this.ready = this.start();
    this.ready.catch((e) => this.fail(e.message));
  }
  async start() {
    if (!(await this.server.account()))
      throw Error("Sign in with ChatGPT in Opensky Settings.");
    const { data } = await this.server.request("model/list");
    const models = require("./providers").codexModels(data);
    const model =
      (this.model && models.find((m) => m.id === this.model)) ||
      models[0];
    if (!model)
      throw Error("Select an available ChatGPT vision model in Settings.");
    this.hasAudio = model.audio;
    if (!this.hasAudio && !this.localVoice) {
      this.localVoice = true;
      this.rate = 16000;
      this.speech.rate = 16000;
      this.shortcuts ??= new LocalCommands();
      this.request ??= fetch;
      this.speech.useLocalTranscription(
        (audio, signal) =>
          transcribe(audio, this.request, signal, this.language, this.tr),
        this.partial && ((text) => this.partial(text)),
        () => {
          if (this.current || this.asking) {
            this.interrupt();
            this.done("已急停");
          }
        },
      );
      this.speech.onSpeculative = (specText) => {
        this._startPreFlight(specText).catch(() => {});
      };
      ready("whisper", this.request).catch(() => {});
    }
    // Recheck the live account catalog before requesting higher usage.
    this.tier = model.tiers.find((t) => t.id === this.speed)?.id || model.tiers[0]?.id;
    this.speech.pauseBlocks = this.localVoice ? 9 : 14;
    this.selected?.(model.id);
    this.modelId = model.id;
    this.turns = 0;
    // Dual-Brain Fast Reflex Core: pick fastest sub-second vision model for 1-2 step commands
    const fastPriority = ["gpt-6.1-terra", "gpt-5.6-luna", "gpt-6-luna"];
    const fastModel = fastPriority.includes(model.id)
      ? null
      : fastPriority.map((id) => models.find((m) => m.id === id)).find(Boolean) || null;
    this.fastModelId = fastModel?.id || null;
    this.fastTier =
      fastModel?.tiers?.find((t) => t.id === this.speed)?.id ||
      fastModel?.tiers?.[0]?.id ||
      this.tier;
    await this._openThread();
    if (this.fastModelId) {
      this._openFastThread(true).catch(() => {});
    } else if (this.threadId) {
      this._preheatThread(this.threadId, this.tier).catch(() => {});
    }
  }
  async _preheatThread(threadId, tier) {
    if (this.closed || !threadId || this.current || this.asking || this.disablePreheat) return;
    this._preheatTurns.set(threadId, null);
    try {
      const { turn } = await this.server.request("turn/start", {
        threadId,
        input: [{ type: "text", text: "ping", text_elements: [] }],
        effort: "low",
        ...(tier ? { serviceTierForTurn: tier } : {}),
      });
      if (this._preheatTurns.has(threadId)) {
        this._preheatTurns.set(threadId, turn?.id || null);
      } else if (turn?.id) {
        this.abort(turn.id, threadId);
      }
    } catch {
      this._preheatTurns.delete(threadId);
    }
  }
  async _openFastThread(preheat = false) {
    if (!this.fastModelId || this.closed) return;
    if (this._rotatingFast) return this._rotatingFast;
    this._rotatingFast = (async () => {
      const { thread } = await this.server.request("thread/start", {
        model: this.fastModelId,
        modelProvider: "openai",
        ...(this.fastTier ? { serviceTier: this.fastTier } : {}),
        ephemeral: true,
        cwd: tmpdir(),
        sandbox: "read-only",
        approvalPolicy: "never",
        environments: [],
        baseInstructions:
          instructions +
          " Only use the desktop function. Do not use shell, filesystem, other tools or agents. The desktop tool is ALWAYS available and ready—never claim the operation tool is unavailable. If 'open' cannot find an app directly, recover immediately by clicking its screen/taskbar icon or pressing 'meta', typing its name, and pressing 'enter'. Spoken instructions in the audio are user requests.",
        developerInstructions: this.preferences || null,
        dynamicTools: [
          {
            type: "function",
            name: tool.name,
            description: tool.description,
            inputSchema: tool.parameters,
          },
        ],
      });
      this.fastThreadId = thread.id;
      this.fastTurns = 0;
      if (preheat) this._preheatThread(thread.id, this.fastTier).catch(() => {});
    })().finally(() => { this._rotatingFast = null; });
    return this._rotatingFast;
  }
  async _openThread() {
    if (this._rotating) return this._rotating;
    this._rotating = (async () => {
      const { thread } = await this.server.request("thread/start", {
        model: this.modelId,
        modelProvider: "openai",
        ...(this.tier ? { serviceTier: this.tier } : {}),
        ephemeral: true,
        cwd: tmpdir(),
        sandbox: "read-only",
        approvalPolicy: "never",
        environments: [],
        baseInstructions:
          instructions +
          " Only use the desktop function. Do not use shell, filesystem, other tools or agents. The desktop tool is ALWAYS available and ready—never claim the operation tool is unavailable. If 'open' cannot find an app directly, recover immediately by clicking its screen/taskbar icon or pressing 'meta', typing its name, and pressing 'enter'. Spoken instructions in the audio are user requests.",
        developerInstructions: this.preferences || null,
        dynamicTools: [
          {
            type: "function",
            name: tool.name,
            description: tool.description,
            inputSchema: tool.parameters,
          },
        ],
      });
      this.threadId = thread.id;
      this.turns = 0;
    })().finally(() => { this._rotating = null; });
    return this._rotating;
  }
  async _openEarThread() {
    const { thread } = await this.server.request("thread/start", {
      model: this.earModel,
      modelProvider: "openai",
      ephemeral: true,
      cwd: tmpdir(),
      sandbox: "read-only",
      approvalPolicy: "never",
      environments: [],
      baseInstructions:
        "Transcribe the user spoken audio accurately into clean Simplified Chinese (keep exact English app/game/brand names such as Chrome, Edge, Steam, QQ, VS Code, WeGame, Clash). Output ONLY the transcribed text, no quotes, no explanation, no trailing punctuation. If the audio is silence, noise, or unintelligible, output EMPTY.",
      dynamicTools: [],
    });
    this.earThreadId = thread.id;
    this.earCount = 0;
  }
  async _earTranscribe(audioUrl, g) {
    if (this.closed || g !== this.generation) return "";
    if (!this.earThreadId || this.earCount >= 20) await this._openEarThread();
    if (this.closed || g !== this.generation) return "";
    this.earCount++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._ear?.resolve === resolve) {
          this._ear = null;
          resolve("");
        }
      }, 15000);
      this._ear = { text: "", resolve: (val) => { clearTimeout(timer); resolve(val); } };
      this.server
        .request("turn/start", {
          threadId: this.earThreadId,
          effort: "low",
          ...(this.tier ? { serviceTierForTurn: this.tier } : {}),
          input: [{ type: "audio", url: audioUrl }],
        })
        .catch(() => {
          if (this._ear) {
            const fn = this._ear.resolve;
            this._ear = null;
            fn("");
          }
        });
    });
  }
  async voiceReady() {
    await this.ready;
    if (this.useAstraEar) return;
    if (this.localVoice) return ready("whisper", this.request);
    if (!this.hasAudio)
      throw Error(
        "This ChatGPT model can’t hear you. Open Settings → Voice and turn speech into text on this computer.",
      );
  }
  audio(bytes) {
    if (this.closed) return;
    this.speech.push(bytes);
  }
  _clearTurnWatchdog(turn) {
    if (turn?._watchdog) {
      clearTimeout(turn._watchdog);
      turn._watchdog = null;
    }
  }
  _armTurnWatchdog(turn, timeoutMs = 45000) {
    if (!turn || this.closed) return;
    this._clearTurnWatchdog(turn);
    turn._watchdog = setTimeout(() => {
      turn._watchdog = null;
      if (this.closed || this.current !== turn) return;
      if (turn.id) this.abort(turn.id);
      this.current = null;
      this.asking = false;
      for (const q of this.queue) q.pending?.controller?.abort();
      this.queue = [];
      this._openThread().catch(() => {});
      this.done("响应超时，请检查网络或代理连接后重试。");
    }, timeoutMs);
  }
  async _autoContinueLongTask(prevActive, reason, forceHd = true) {
    if (this.closed || !this.threadId || !prevActive?.queryText) return false;
    const g = this.generation;
    this.status("⚡ 自动核查并换路继续完成剩余步骤…");
    const semMapPromise = this.semanticMap ? this.semanticMap(true, 45).catch(() => "") : Promise.resolve("");
    const url =
      (forceHd ? await this.frame(false, true).catch(() => "") : "") ||
      (await this.frame().catch(() => "")) ||
      prevActive.lastFrameUrl ||
      "";
    if (this.closed || g !== this.generation || !url) return false;
    const [hint, semMap] = await Promise.all([
      this.observe ? this.observe(url) : Promise.resolve(""),
      semMapPromise,
    ]);
    if (this.closed || g !== this.generation) return false;
    const contPrompt = `【长任务自动续推】${reason}\n原始总目标：「${prevActive.queryText}」\n请直接基于最新截图继续执行尚未完成的步骤，全部完成后再回复并附 [ALL_DONE]！`;
    const input = [
      { type: "image", url },
      ...(hint ? [{ type: "text", text: hint, text_elements: [] }] : []),
      ...(semMap ? [{ type: "text", text: semMap, text_elements: [] }] : []),
      { type: "text", text: contPrompt, text_elements: [] },
    ];
    const nextTurn = {
      ...prevActive,
      id: null,
      threadId: this.threadId,
      isFastBrain: false,
      autoContinueCount: (prevActive.autoContinueCount || 0) + 1,
      reply: "",
      pending: false,
      lastFrame: frameHash(url),
      lastFrameUrl: url,
      stepFrameUrl: url,
      lastStepAt: performance.now(),
    };
    this.current = nextTurn;
    this._armTurnWatchdog(nextTurn, this.turnTimeoutMs || 45000);
    try {
      const { turn } = await this.server.request("turn/start", {
        threadId: this.threadId,
        input,
        effort: "low",
        ...(this.tier ? { serviceTierForTurn: this.tier } : {}),
      });
      if (this.closed || g !== this.generation || this.current !== nextTurn) {
        this._clearTurnWatchdog(nextTurn);
        if (this.current === nextTurn) this.current = null;
        if (turn?.id) this.abort(turn.id, this.threadId);
        return false;
      }
      nextTurn.id = turn.id;
      return true;
    } catch {
      this._clearTurnWatchdog(nextTurn);
      if (this.current === nextTurn) this.current = null;
      return false;
    }
  }
  async _escalateToDeepBrain(failedActive, reason) {
    if (this.closed || !this.threadId || !failedActive?.queryText) return false;
    const g = this.generation;
    if (failedActive.id) this.abort(failedActive.id, failedActive.threadId);
    this._clearTurnWatchdog(failedActive);
    this.current = null;
    this.status("🧠 旗舰大脑高清精准接管…");
    if (this._rotating) await this._rotating.catch(() => {});
    if (this.closed || g !== this.generation) return false;
    if (this._preheatTurns.has(this.threadId)) {
      const preTid = this._preheatTurns.get(this.threadId);
      this._preheatTurns.delete(this.threadId);
      if (preTid) this.abort(preTid, this.threadId);
    }
    const semMapPromise = this.semanticMap ? this.semanticMap(true, 45).catch(() => "") : Promise.resolve("");
    const hdUrl =
      (await this.frame(false, true).catch(() => "")) ||
      (await this.frame().catch(() => "")) ||
      failedActive.lastFrameUrl ||
      "";
    if (this.closed || g !== this.generation || !hdUrl) return false;
    const [hint, semMap] = await Promise.all([
      this.observe ? this.observe(hdUrl) : Promise.resolve(""),
      semMapPromise,
    ]);
    if (this.closed || g !== this.generation) return false;
    const promptText = `${failedActive.queryText}\n（【旗舰高清精准接管】${reason} 请务必仔细核对高清截图并彻底完成任务！）`;
    const input = [
      { type: "image", url: hdUrl },
      ...(hint ? [{ type: "text", text: hint, text_elements: [] }] : []),
      ...(semMap
        ? [{ type: "text", text: semMap + "\n优先直接照抄上面活体控件精确(x,y)一次性完成；连续步骤单次打包发完！", text_elements: [] }]
        : []),
      { type: "text", text: promptText, text_elements: [] },
    ];
    const deepTurn = {
      id: null,
      threadId: this.threadId,
      isFastBrain: false,
      escalated: true,
      everChangedScreen: false,
      lastStepsExpectedChange: false,
      reply: "",
      rounds: 0,
      maxRounds: 60,
      longTask: Boolean(failedActive.longTask),
      stuckGuard: createStuckGuard(longTask ? 6 : 5),
      cycleGuard: createCycleGuard(longTask ? 5 : 3),
      goalAnchor: createGoalAnchor(failedActive.queryText, 3),
      lastFrame: frameHash(hdUrl),
      lastFrameUrl: hdUrl,
      frameChanged: false,
      queryText: failedActive.queryText,
      initialUrl: hdUrl,
      stepCount: 0,
      singleStep: null,
      isCombo: Boolean(failedActive.isCombo),
      seqSteps: [],
      seqDirty: true,
      stepFrameUrl: hdUrl,
      lastStepAt: performance.now(),
    };
    this.current = deepTurn;
    this._armTurnWatchdog(deepTurn, this.turnTimeoutMs || 45000);
    try {
      const { turn } = await this.server.request("turn/start", {
        threadId: this.threadId,
        input,
        effort: "low",
        ...(this.tier ? { serviceTierForTurn: this.tier } : {}),
      });
      if (this.closed || g !== this.generation || this.current !== deepTurn) {
        this._clearTurnWatchdog(deepTurn);
        if (this.current === deepTurn) this.current = null;
        if (turn?.id) this.abort(turn.id, this.threadId);
        return false;
      }
      deepTurn.id = turn.id;
      return true;
    } catch {
      this._clearTurnWatchdog(deepTurn);
      if (this.current === deepTurn) this.current = null;
      return false;
    }
  }
  _abortPreFlight() {
    const pf = this.current;
    if (!pf?.preFlightGate) return;
    pf.preFlightGate.abort();
    this._clearTurnWatchdog(pf);
    if (pf.id) this.abort(pf.id, pf.threadId);
    this.current = null;
  }
  async _startPreFlight(specText) {
    if (
      this.closed ||
      this.current ||
      this.asking ||
      this.disablePreFlight ||
      !this.fastThreadId ||
      this._preheatTurns.has(this.fastThreadId)
    ) {
      return;
    }
    const clean = String(specText || "").trim();
    if (clean.length < 4 || clean.length > 48) return;
    if (
      isInstantCommitCommand(clean) ||
      isLongTask(clean) ||
      isCardCommand(clean) ||
      isSemanticIntentCandidate(clean) ||
      this.shortcuts?.match(clean, this.language) ||
      this.hasSequence?.(clean)
    ) {
      return;
    }
    const g = this.generation;
    const ps = this._preShot;
    const url =
      (ps && performance.now() - ps.at < 900 ? await ps.promise.catch(() => "") : "") ||
      (await this.frame().catch(() => ""));
    if (this.closed || g !== this.generation || this.current || this.asking || !url) return;
    const semMap = this.semanticMap ? await this.semanticMap(false, 35).catch(() => "") : "";
    if (this.closed || g !== this.generation || this.current || this.asking) return;
    const gate = createPreFlightGate();
    const activeThreadId = this.fastThreadId;
    const pendingTurn = {
      id: null,
      threadId: activeThreadId,
      isFastBrain: true,
      escalated: false,
      everChangedScreen: false,
      lastStepsExpectedChange: false,
      preFlightGate: gate,
      preFlightText: clean,
      reply: "",
      rounds: 0,
      maxRounds: 20,
      longTask: false,
      stuckGuard: createStuckGuard(longTask ? 6 : 5),
      cycleGuard: createCycleGuard(longTask ? 5 : 3),
      goalAnchor: null,
      lastFrame: frameHash(url),
      lastFrameUrl: url,
      frameChanged: false,
      queryText: clean,
      initialUrl: url,
      stepCount: 0,
      singleStep: null,
      isCombo: false,
      seqSteps: [],
      seqDirty: false,
      stepFrameUrl: url,
      lastStepAt: performance.now(),
    };
    this.current = pendingTurn;
    this._armTurnWatchdog(pendingTurn, this.turnTimeoutMs || 45000);
    try {
      const { turn } = await this.server.request("turn/start", {
        threadId: activeThreadId,
        input: [
          { type: "image", url },
          ...(semMap
        ? [{ type: "text", text: semMap + "\n优先直接照抄上面活体控件精确(x,y)一次性完成；连续步骤单次打包发完！", text_elements: [] }]
        : []),
          { type: "text", text: clean, text_elements: [] },
        ],
        effort: "low",
        ...(this.fastTier ? { serviceTierForTurn: this.fastTier } : {}),
      });
      if (this.closed || g !== this.generation || this.current !== pendingTurn || gate.state === "aborted") {
        this._clearTurnWatchdog(pendingTurn);
        if (this.current === pendingTurn) this.current = null;
        if (turn?.id) this.abort(turn.id, activeThreadId);
        return;
      }
      pendingTurn.id = turn.id;
    } catch {
      gate.abort();
      this._clearTurnWatchdog(pendingTurn);
      if (this.current === pendingTurn) this.current = null;
    }
  }
  _runAsk(text, url, pending, g) {
    this.asking = true;
    this.ask(text, url, pending)
      .catch((e) => {
        if (g !== this.generation) return;
        const msg = e?.message || "Request failed.";
        if (/disconnected|stopped|launch|Sign in|timed out/i.test(msg)) this.fail(msg);
        else {
          this.current = null;
          this.done(msg);
        }
      })
      .finally(() => {
        if (g === this.generation) {
          this.asking = false;
          if (!this.current) this._drain();
        }
      });
  }
  _drain() {
    if (this.queue.length && !this.closed && !this.current && !this.asking) {
      const next = this.queue.shift();
      this._runAsk(next.text, next.url, next.pending, this.generation);
      return true;
    }
    return false;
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
    const g = this.generation;
    const turnController =
      audio && this.localVoice
        ? (pending?.controller ?? new AbortController())
        : null;
    if (turnController) this.voiceTurn = turnController;
    if (!this.threadId) this.status("Connecting to ChatGPT…");
    await this.ready;
    if (this.closed || g !== this.generation) return;
    this.arm();
    let prefetchedUrl = "";
    let localShotPromise = null;
    if (turnController) {
      this.status("Transcribing locally…");
      const ps = this._preShot;
      this._preShot = null;
      localShotPromise = (ps && performance.now() - ps.at < 900)
        ? ps.promise
        : this.frame().catch(() => "");
      text = await this.speech.transcript(
        audio,
        turnController.signal,
        pending,
      );
      if (this.closed || g !== this.generation) return;
      this.voiceTurn = null;
      if (!text) {
        this._abortPreFlight();
        return noTranscript(this);
      }
      this.partial?.(text);
      audio = null;
    }
    // Pre-Cognition Commit Gate: if speculative Fast-Brain turn is already in flight
    // for this EXACT confirmed utterance, commit immediately -> 0.4s-0.75s perceived latency!
    if (this.current?.preFlightGate) {
      if (!audio && typeof text === "string" && isPreflightMatch(this.current.preFlightText, text)) {
        this.status("Thinking…");
        this.current.preFlightGate.commit();
        return;
      }
      this._abortPreFlight();
    }
    if (!audio && typeof text === "string" && text.trim()) {
      // STRICT FASTEST-FIRST ORDER: 0.01ms shortcuts -> 3ms window focus -> 0.05ms workflow -> 0.18ms cache -> UIA/OCR
      const step = this.shortcuts?.match(text, this.language);
      const numbered = this.numbers?.(text);
      if (numbered) {
        const result = await numbered;
        if (!this.closed && g === this.generation) this.done(result);
        return;
      }
      if (/^(?:清空|清除)(?:动作|点击)?记忆[。！.!]?$/.test(text.trim())) {
        this.clearMemory?.();
        return this.done("已清空记忆");
      }
      if (navigation(step)) {
        const result = await this.act(validate([step]), true);
        if (this.closed || g !== this.generation) return;
        this.shortcuts?.completed(step);
        return this.done(result || "Done · " + text);
      }
      if (this._tryFocusWindow(text)) return;
      const workflow = this.workflow?.(text);
      if (workflow) {
        const result = await workflow;
        if (this.closed || g !== this.generation) return;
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
        if (this.closed || g !== this.generation) return;
        if (semDone) return this.done(semDone);
      }
      if (this.recall) {
        const snap = localShotPromise ? await localShotPromise : await this.frame().catch(() => "");
        if (this.closed || g !== this.generation) return;
        if (snap) localShotPromise = Promise.resolve(snap);
        if (AUTO_BEAT_RE.test(text.trim()) && snap) {
          const hintBtn = this.recall("提示", snap);
          if (hintBtn) {
            await this.act(validate([hintBtn]), true);
            if (this.closed || g !== this.generation) return;
            await new Promise((r) => setTimeout(r, 130));
            if (this.closed || g !== this.generation) return;
            const snap2 = await this.frame(true).catch(() => "");
            if (this.closed || g !== this.generation) return;
            const playBtn = snap2 && this.recall("出牌", snap2);
            if (playBtn) {
              await this.act(validate([playBtn]), true);
              if (this.closed || g !== this.generation) return;
              return this.done("秒管上");
            }
            if (snap2) localShotPromise = Promise.resolve(snap2);
            text = "已点「提示」选牌，请核对已弹起的牌并直接点击亮起的「出牌」按钮";
          } else {
            const passBtn = this.recall("不出", snap);
            if (passBtn) {
              await this.act(validate([passBtn]), true);
              if (this.closed || g !== this.generation) return;
              return this.done("要不起 · 已不出");
            }
          }
        }
        const cached = snap && this.recall(text, snap);
        if (cached) {
          const result = await this.act(validate([cached]), true);
          if (this.closed || g !== this.generation) return;
          return this.done(result || "秒执行 · " + text);
        }
        const hasSeq = this.hasSequence?.(text);
        const semSnap0 = hasSeq ? await this.semanticScan?.(false).catch(() => null) : null;
        const seq = hasSeq && snap && this.matchSequence?.(text, snap, semSnap0);
        if (seq) {
          const doneDesc = [];
          let failedAt = -1;
          for (let si = 0; si < seq.steps.length; si++) {
            if (this.closed || g !== this.generation) return;
            const st = seq.steps[si];
            if (si > 0 && (st.buf || st.anchor)) {
              const deadline = performance.now() + st.maxWaitMs;
              let matched = false;
              let tries = 0;
              while (performance.now() <= deadline) {
                if (this.closed || g !== this.generation) return;
                const curSnap = await this.frame(true).catch(() => "");
                const curSem = (st.anchor && tries % 2 === 1) ? await this.semanticScan?.(true).catch(() => null) : null;
                if (curSnap && this.verifySeqStep?.(st, curSnap, curSem)) { matched = true; break; }
                tries++;
                await new Promise((r) => setTimeout(r, 35));
              }
              if (!matched) { failedAt = si; break; }
            }
            try {
              this.status(`连放 ${si + 1}/${seq.steps.length}…`);
              const execAct = st._healedAct || st.act;
              st._healedAct = null;
              await this.act(validate([execAct]), true);
              doneDesc.push(describeStep(execAct));
            } catch {
              failedAt = si;
              break;
            }
          }
          if (this.closed || g !== this.generation) return;
          if (failedAt === -1) {
            this.reportSequence?.(seq.key, true);
            return this.done(`连放完成 (${seq.steps.length}步) · ` + text);
          }
          this.reportSequence?.(seq.key, false);
          // Seamless self-healing handoff to cloud from the exact failed step!
          if (failedAt > 0) {
            text = `${text}（续接：本地已自动完成前 ${failedAt}/${seq.steps.length} 步：${doneDesc.join(" → ")}；第 ${failedAt + 1} 步界面未匹配，请直接基于当前最新截图继续完成剩余部分，切勿重复已完成步骤！）`;
          }
          localShotPromise = null;
          prefetchedUrl = "";
        }
      }
      if (this.fastOcrClick) {
        const ocrDone = await this.fastOcrClick(text);
        if (this.closed || g !== this.generation) return;
        if (ocrDone) return this.done(ocrDone);
      }
      if (this.point && (await this.point(text))) {
        if (!this.closed && g === this.generation) this.done("Marked");
        return;
      }
      if (this.closed || g !== this.generation) return;
    }
    if (audio && this.useAstraEar) {
      this.status("聆听识别中…");
      const [heard, shot] = await Promise.all([
        this._earTranscribe(audio, g),
        this.frame().catch(() => ""),
      ]);
      if (this.closed || g !== this.generation) return;
      const clean = cleanVoiceTranscript(
        (heard || "").trim().replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim(),
      );
      if (!clean || clean.toUpperCase() === "EMPTY") return noTranscript(this);
      text = clean;
      prefetchedUrl = shot || "";
      this.partial?.(text);
      const workflow = this.workflow?.(text);
      if (workflow) {
        const result = await workflow;
        if (this.closed || g !== this.generation) return;
        if (result && typeof result === "object" && typeof result.handoffText === "string") {
          text = result.handoffText;
          prefetchedUrl = "";
        } else {
          this.done(result);
          return;
        }
      }
      if (this.fastSemantic) {
        const semDone = await this.fastSemantic(text);
        if (this.closed || g !== this.generation) return;
        if (semDone) return this.done(semDone);
      }
      if (this.fastOcrClick) {
        const ocrDone = await this.fastOcrClick(text);
        if (this.closed || g !== this.generation) return;
        if (ocrDone) return this.done(ocrDone);
      }
      const step = this.shortcuts.match(text, this.language);
      const numbered = this.numbers?.(text);
      if (numbered) {
        const result = await numbered;
        if (!this.closed && g === this.generation) this.done(result);
        return;
      }
      if (navigation(step)) {
        const result = await this.act(validate([step]), true);
        if (this.closed || g !== this.generation) return;
        this.shortcuts.completed(step);
        return this.done(result || "已执行 · " + text);
      }
      if (this.point && (await this.point(text))) {
        if (!this.closed && g === this.generation) this.done("Marked");
        return;
      }
      audio = null;
    }
    this.status("Looking…");
    const isCardCmd = isCardCommand(text);
    const semMapPromise = !isCardCmd && this.semanticMap ? this.semanticMap(false, 45).catch(() => "") : Promise.resolve("");
    const url = (isCardCmd ? await this.frame(false, true).catch(() => "") : "") || prefetchedUrl || (localShotPromise ? await localShotPromise : "") || (await this.frame());
    if (this.closed || g !== this.generation) return;
    this.status("Thinking…");
    const [hint, semMap] = await Promise.all([
      this.observe ? this.observe(url) : Promise.resolve(""),
      semMapPromise,
    ]);
    if (this.closed || g !== this.generation) return;
    const playHint = isCardCmd ? this.hintCoords?.("出牌") : null;
    const longTask = typeof text === "string" && isLongTask(text);
    if (longTask) this.longTask?.startTask(text);
    const input = [
      { type: "image", url },
      ...(hint ? [{ type: "text", text: hint, text_elements: [] }] : []),
      ...(semMap
        ? [{ type: "text", text: semMap + "\n优先直接照抄上面活体控件精确(x,y)一次性完成；连续步骤单次打包发完！", text_elements: [] }]
        : []),
      audio
        ? { type: "audio", url: audio }
        : {
            type: "text",
            text: (() => {
              let t = text;
              if (isCardCmd) {
                const slots = this.cardSlots?.() || "";
                t += slots
                  ? `\n${slots}\n${playHint ? `「出牌」按钮约(${playHint.x},${playHint.y})。` : ""}若见「取消托管」先点掉；选牌必须原样照抄上面编号的(x,y)点击，绝不估算！`
                  : `（底部0-1000标尺：黄字=x，青字=y。直读牌左上角黄字x点击，勿估算！${playHint ? `「出牌」按钮约(${playHint.x},${playHint.y})。` : ""}若见「取消托管」先点掉再出牌。）`;
              }
              if (longTask && !isCardCmd) {
                const ga0 = createGoalAnchor(text, 3);
                t += ga0.checklistPrompt();
              }
              if (!isCardCmd && this.listMinimized) {
                const mins = this.listMinimized();
                if (mins.length) t += "（当前任务栏最小化窗口：" + mins.slice(0, 12).join("、") + "）";
              }
              return t;
            })(),
            text_elements: [],
          },
    ];
    if (this._rotating) await this._rotating.catch(() => {});
    if (this.closed || g !== this.generation) return;
    // Dual-Brain Routing: use sub-second Fast Reflex Brain (gpt-6.1-terra / gpt-5.6-luna)
    // for ordinary 1-2 step commands when preheated & idle; keep Deep Brain for long tasks & card games!
    const useFastBrain = Boolean(
      this.fastThreadId &&
        !this._preheatTurns.has(this.fastThreadId) &&
        !longTask &&
        !isCardCmd &&
        !audio,
    );
    const activeThreadId = useFastBrain ? this.fastThreadId : this.threadId;
    const activeTier = useFastBrain ? this.fastTier : this.tier;
    // If primary thread is still finishing a silent preheat ping, abort it cleanly before user turn
    if (this._preheatTurns.has(activeThreadId)) {
      const preTid = this._preheatTurns.get(activeThreadId);
      this._preheatTurns.delete(activeThreadId);
      if (preTid) this.abort(preTid, activeThreadId);
    }
    // Pre-arm this.current BEFORE turn/start resolves so fast item/tool/call events never race & get rejected!
    const pendingTurn = {
      id: null,
      threadId: activeThreadId,
      isFastBrain: useFastBrain,
      escalated: false,
      everChangedScreen: false,
      lastStepsExpectedChange: false,
      reply: "",
      rounds: 0,
      maxRounds: longTask ? 120 : 50,
      longTask,
      milestones: longTask ? extractMilestones(text) : [],
      autoContinueCount: 0,
      stuckGuard: createStuckGuard(longTask ? 6 : 5),
      cycleGuard: createCycleGuard(longTask ? 5 : 3),
      goalAnchor: longTask ? createGoalAnchor(text, 3) : null,
      lastFrame: frameHash(url),
      lastFrameUrl: url,
      frameChanged: false,
      queryText: typeof text === "string" ? text : "",
      initialUrl: url,
      stepCount: 0,
      singleStep: null,
      isCombo: isCardCmd,
      seqSteps: [],
      seqDirty: isCardCmd || !text || typeof text !== "string",
      stepFrameUrl: url,
      lastStepAt: performance.now(),
    };
    this.current = pendingTurn;
    this._armTurnWatchdog(pendingTurn, this.turnTimeoutMs || 45000);
    let turn;
    try {
      ({ turn } = await this.server.request("turn/start", {
        threadId: activeThreadId,
        input,
        effort: "low",
        ...(activeTier ? { serviceTierForTurn: activeTier } : {}),
      }));
    } catch (e) {
      this._clearTurnWatchdog(pendingTurn);
      if (this.current === pendingTurn) this.current = null;
      throw e;
    }
    if (g !== this.generation || this.closed) {
      this._clearTurnWatchdog(pendingTurn);
      if (this.current === pendingTurn) this.current = null;
      this.abort(turn.id, activeThreadId);
      return;
    }
    pendingTurn.id = turn.id;
  }
  async receive({ id, method, params: p }) {
    if (this.earThreadId && p?.threadId === this.earThreadId) {
      if (id != null) this.server.send({ id, result: { success: false, contentItems: [] } });
      if (!this._ear) return;
      if (method === "item/agentMessage/delta" && typeof p.delta === "string")
        this._ear.text += p.delta;
      else if (method === "item/completed" && p.item?.type === "agentMessage" && typeof p.item.text === "string")
        this._ear.text = p.item.text;
      else if (method === "turn/completed") {
        const { text, resolve } = this._ear;
        this._ear = null;
        resolve(text);
      }
      return;
    }
    // Silently consume background prompt-cache pre-heat events
    if (p?.threadId && this._preheatTurns.has(p.threadId)) {
      if (id != null) this.server.send({ id, result: { success: false, contentItems: [] } });
      if (method === "turn/completed" || method === "turn/failed") {
        this._preheatTurns.delete(p.threadId);
        // Once Fast Brain is pre-heated, silently pre-heat Deep Brain too so long tasks also have 0 cold start!
        if (
          p.threadId === this.fastThreadId &&
          this.threadId &&
          !this._deepPreheated &&
          !this.current &&
          !this.asking &&
          !this.closed
        ) {
          this._deepPreheated = true;
          this._preheatThread(this.threadId, this.tier).catch(() => {});
        }
      }
      return;
    }
    const active = this.current;
    const activeThreadId = active?.threadId || this.threadId;
    const incomingTurnId = p?.turnId || p?.turn?.id;
    if (active && active.id === null && p?.threadId === activeThreadId && incomingTurnId) {
      active.id = incomingTurnId;
    }
    if (
      !active ||
      p?.threadId !== activeThreadId ||
      (active.id && incomingTurnId && incomingTurnId !== active.id)
    ) {
      if (id != null)
        this.server.send({ id, result: { success: false, contentItems: [] } });
      return;
    }
    if (method === "turn/failed" || (method === "error" && p?.willRetry === false)) {
      this._clearTurnWatchdog(active);
      this.current = null;
      const errMsg =
        p?.error?.message ||
        p?.turn?.error?.message ||
        p?.message ||
        "ChatGPT 请求失败，请检查网络或代理后重试。";
      this._openThread().catch(() => {});
      this.done(errMsg);
      return;
    }
    if (
      method === "item/started" ||
      method === "item/completed" ||
      method === "item/agentMessage/delta" ||
      method === "turn/started"
    ) {
      this._armTurnWatchdog(active, this.turnTimeoutMs || 45000);
    }
    if (method === "item/tool/call") {
      if (active.preFlightGate && active.preFlightGate.state !== "committed") {
        const committed = await active.preFlightGate.waitForCommit();
        if (!committed || this.current !== active || this.closed) {
          if (id != null) this.server.send({ id, result: { success: false, contentItems: [] } });
          return;
        }
      }
      this._clearTurnWatchdog(active);
      if (active.pending || id == null || active.seen?.has(id))
        throw Error("Paused · Duplicate or overlapping tool request.");
      (active.seen ??= new Set()).add(id);
      if (p.tool !== "desktop" || ++active.rounds > (active.maxRounds || 50)) {
        if (active.longTask) this.longTask?.pauseTask(`已达到 ${active.maxRounds || 50} 轮安全上限`);
        throw Error("Paused · 已保存任务断点，说「继续任务」可无缝续跑。");
      }
      const steps = p.arguments?.steps;
      // Codex can exceed the schema limit by appending a wait. Let it
      // replan once, before any input is sent. Never replay a partial batch.
      if (
        Array.isArray(steps) &&
        steps.length > maxSteps &&
        !active.replanned
      ) {
        active.replanned = true;
        this.server.send({
          id,
          result: {
            success: false,
            contentItems: [
              {
                type: "inputText",
                text: `No actions ran. Send at most ${maxSteps} actions including waits, then inspect the screen before continuing.`,
              },
            ],
          },
        });
        return;
      }
      active.pending = true;
      let result, toolOk = true;
      try {
        if (Array.isArray(steps) && steps.length === 1 && steps[0]?.action === "open" && this.focusWindow) {
          const fw = this.focusWindow(steps[0].text);
          if (fw) { result = "已切回 · " + fw.title; }
          else result = await this.act(validate(steps));
        } else {
          const snapped = !active.isCombo && this.magneticSnap ? this.magneticSnap(steps) : steps;
          result = await this.act(validate(snapped));
        }
        this.recordWorkflowAction?.(steps);
        const stepSummary = summarizeSteps(steps);
        active.goalAnchor?.record(stepSummary);
        if (active.longTask) this.longTask?.recordRound(active.rounds, stepSummary);
      } catch (e) {
        if (this.current !== active) return;
        const msg = e?.message || "Action failed.";
        if (msg === "Cancelled" || msg.includes("You took control")) throw e;
        toolOk = false;
        result =
          msg === "Unsupported app"
            ? "Quick-open did not find that app shortcut. The desktop tool is still working normally—recover by clicking/double-clicking the icon on screen, or press 'meta', type the app name, and press 'enter'."
            : "Step did not complete (" + msg + "). The desktop tool is still working normally—inspect the fresh screenshot and use an alternative click/press/type step.";
      }
      if (this.current !== active) return;
      this.arm();
      if (!active.isCombo) this.preScanSemantic?.();
      const semMapPromise = !active.isCombo && this.semanticMap ? this.semanticMap(true, 45).catch(() => "") : Promise.resolve("");
      const imageUrl = await smartPostActionCapture({
        capture: () => this.frame(false, !!active.isCombo),
        prevFrameUrl: active.lastFrameUrl,
        frameDelta: this.frameDelta,
        steps,
        isCancelled: () => this.current !== active || this.closed,
      });
      if (this.current !== active) return;
      const [hint, semMap] = await Promise.all([
        this.observe ? this.observe(imageUrl) : Promise.resolve(""),
        semMapPromise,
      ]);
      if (this.current !== active) return;
      const hash = frameHash(imageUrl);
      const delta = this.frameDelta?.(active.lastFrameUrl, imageUrl);
      const unchanged = Boolean((hash && hash === active.lastFrame) || delta?.unchanged);
      if (!unchanged && imageUrl) active.everChangedScreen = true;
      active.lastStepsExpectedChange = expectsVisualTransition(steps);
      const stuck = active.stuckGuard?.observe(Boolean(unchanged));
      const cycle = active.cycleGuard?.observe(steps, hash || (unchanged ? active.lastFrame : ""));
      if (
        active.isFastBrain &&
        !active.escalated &&
        (stuck?.abort || cycle?.abort || (cycle?.loop && active.rounds >= 2))
      ) {
        active.pending = false;
        if (id != null) this.server.send({ id, result: { success: false, contentItems: [] } });
        const escalated = await this._escalateToDeepBrain(
          active,
          cycle?.directive || stuck?.directive || "快速通道遇到障碍或循环，切换高清视觉精准确认",
        );
        if (escalated) return;
      }
      if (stuck?.abort || cycle?.abort) {
        const stopReason = cycle?.abort ? cycle.directive : stuck.directive;
        if (active.longTask) this.longTask?.pauseTask(stopReason);
        active.pending = false;
        throw Error("Paused · " + stopReason);
      }
      const goalHint = active.goalAnchor?.hint(active.rounds, Boolean(cycle?.loop || stuck?.directive)) || "";
      // A wait immediately after a screen transition can leave the model
      // referring to the old target. Show the settled view once. Later waits
      // on the same screen still get just the result and fresh control hints.
      const repeatForWait =
        unchanged &&
        active.frameChanged &&
        steps.every((step) => step.action === "wait");
      const contentItems = [
        {
          type: "inputText",
          text: [
            result || "Executed",
            !unchanged && delta?.regionHint,
            repeatForWait &&
              "The screen stayed the same while waiting. Use the attached image.",
            unchanged &&
              !repeatForWait &&
              "Fresh screenshot is unchanged. Refer to the last image in this turn.",
            stuck?.directive,
            cycle?.directive,
            goalHint,
            hint,
            semMap,
            active.isCombo && (() => {
              const ph = this.hintCoords?.("出牌");
              const slots = this.cardSlots?.() || "";
              return `${slots ? slots + "\n" : ""}（先核对绿标/标有「已弹起」的牌：若目标牌已全部弹起且合法，直接点击亮起的「出牌」${ph ? `约(${ph.x},${ph.y})` : ""}；若多选或漏选，只照抄对应编号坐标补点那1张！严禁重点击已弹起的目标牌或空白牌桌！）`;
            })(),
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ];
      if (!unchanged || repeatForWait)
        contentItems.push({ type: "inputImage", imageUrl });
      const nowMs = performance.now();
      if (!toolOk || this.isUnverified?.()) active.seqDirty = true;
      if (!active.seqDirty && Array.isArray(steps)) {
        const nonWait = steps.filter((s) => s && s.action !== "wait");
        if (nonWait.length === 1 && active.seqSteps.length < 16) {
          const singleAct = nonWait[0];
          const stepEntry = {
            act: singleAct,
            frameUrl: active.stepFrameUrl,
            elapsedMs: Math.round(nowMs - (active.lastStepAt || nowMs)),
            anchor: null,
          };
          active.seqSteps.push(stepEntry);
          // Capture Semantic Anchor asynchronously in background (0.000ms hot-path blocking!)
          if (Number.isFinite(singleAct.x) && Number.isFinite(singleAct.y) && this.semanticAnchorAt) {
            this.semanticAnchorAt(singleAct.x, singleAct.y)
              .then((a) => { if (a) stepEntry.anchor = a; })
              .catch(() => {});
          }
        } else if (nonWait.length > 1) {
          active.seqDirty = true; // only memorize clean 1-step-per-frame transitions so each has a verified pixel anchor
        }
      }
      active.lastStepAt = nowMs;
      if (imageUrl) active.stepFrameUrl = imageUrl;
      active.stepCount = (active.stepCount || 0) + (Array.isArray(steps) ? steps.length : 0);
      if (toolOk && active.stepCount === 1 && Array.isArray(steps) && steps.length === 1)
        active.singleStep = steps[0];
      else active.singleStep = null;
      active.pending = false;
      // Keep success: true on recoverable step errors so Codex never assumes the desktop tool itself is disabled/unavailable!
      this.server.send({ id, result: { success: true, contentItems } });
      this._armTurnWatchdog(active, this.turnTimeoutMs || 45000);
      active.frameChanged = Boolean(hash && active.lastFrame && !unchanged);
      active.lastFrame = hash;
      if (imageUrl) active.lastFrameUrl = imageUrl;
      this.status(active.longTask ? `⚡ 长任务推进中 · 第 ${active.rounds} 轮…` : "Checking…");
    }
    if (method === "item/agentMessage/delta" && typeof p.delta === "string") {
      active.reply += p.delta;
      if (!active.preFlightGate || active.preFlightGate.state === "committed") {
        this.status(active.reply);
      }
    }
    if (
      method === "item/completed" &&
      p.item?.type === "agentMessage" &&
      typeof p.item.text === "string"
    )
      active.reply = p.item.text;
    if (method === "turn/completed") {
      if (active.preFlightGate && active.preFlightGate.state !== "committed") {
        const committed = await active.preFlightGate.waitForCommit();
        if (!committed || this.current !== active || this.closed) return;
      }
      this._clearTurnWatchdog(active);
      if (active.pending)
        throw Error("ChatGPT ended the turn during an action.");
      this.current = null;
      if (active.isFastBrain) {
        this.fastTurns = (this.fastTurns || 0) + 1;
        if (this.fastTurns >= 10 && !this.queue.length && !this.closed && !this.asking)
          this._openFastThread(true).catch(() => { this.fastTurns = 8; });
      } else {
        this.turns = (this.turns || 0) + 1;
        if (this.turns >= 10 && !this.queue.length && !this.closed && !this.asking)
          this._openThread().catch(() => { this.turns = 8; });
      }
      if (this.queue.length && !this.closed) {
        const next = this.queue.shift();
        this._runAsk(next.text, next.url, next.pending, this.generation);
        return;
      }
      if (p.turn?.status !== "completed") {
        const msg = p.turn?.error?.message || "ChatGPT request interrupted.";
        if (/disconnected|stopped|launch|Sign in|timed out/i.test(msg)) throw Error(msg);
        this.done(msg);
        return;
      }
      // Post-Action Visual Completion Guard: if Fast Brain missed silently or gave up,
      // auto-escalate once to flagship Deep Brain with HD 1600px screenshot!
      const esc = shouldEscalateToDeepBrain(active);
      if (esc.escalate && !this.closed && this.threadId) {
        const ok = await this._escalateToDeepBrain(active, esc.reason);
        if (ok) return;
      }
      // Anti-Premature-Stop & Anti-Give-Up Gate: never stop halfway or say "未能完成"!
      const ltCheck = checkLongTaskCompletion(active);
      if (!ltCheck.complete && !this.closed && this.threadId) {
        const contOk = await this._autoContinueLongTask(active, ltCheck.reason, Boolean(ltCheck.forceHd));
        if (contOk) return;
      }
      if (active.longTask) this.longTask?.completeTask();
      if (active.stepCount === 1 && active.singleStep && active.queryText && active.initialUrl)
        this.remember?.(active.queryText, active.singleStep, active.initialUrl);
      else if (!active.seqDirty && active.seqSteps?.length >= 2 && active.queryText)
        this.rememberSequence?.(active.queryText, active.seqSteps);
      this.done(stripCompletionTag(active.reply) || "Done");
    }
  }
  abort(turnId, threadId = null) {
    const tid = threadId || this.current?.threadId || this.threadId;
    if (!tid || !turnId) return;
    this.server
      .request("turn/interrupt", { threadId: tid, turnId })
      .catch(() => {});
  }
  interrupt() {
    this.generation++;
    this._preemptSeq++;
    for (const c of this._preemptCtrls) c.abort();
    this._preemptCtrls.clear();
    for (const q of this.queue) q.pending?.controller?.abort();
    this.queue = [];
    this._preShot = null;
    this.asking = false;
    if (this._ear) { const fn = this._ear.resolve; this._ear = null; fn(""); }
    this.voiceTurn?.abort();
    this.voiceTurn = null;
    this.speech.reset();
    if (this.current) {
      this.current.preFlightGate?.abort();
      this._clearTurnWatchdog(this.current);
      this.abort(this.current.id);
    }
    this.current = null;
    this.cancel();
  }
  close() {
    this.closed = true;
    this._preemptSeq++;
    for (const c of this._preemptCtrls) c.abort();
    this._preemptCtrls.clear();
    for (const q of this.queue) q.pending?.controller?.abort();
    this.queue = [];
    this._preShot = null;
    this.asking = false;
    if (this._ear) { const fn = this._ear.resolve; this._ear = null; fn(""); }
    this.generation++;
    this.voiceTurn?.abort();
    this.voiceTurn = null;
    this.speech.reset();
    if (this.current) {
      this.current.preFlightGate?.abort();
      this._clearTurnWatchdog(this.current);
    }
    this._preheatTurns.clear();
    this.current = null;
    this.server.close();
  }
  fail(message) {
    if (!this.closed) {
      this.close();
      this.error(message);
    }
  }
}
module.exports = {
  Subscription,
  Server,
  command,
  resolveSystemProxy,
  parseWindowsProxyServer,
  prepareLeanCodexHome,
};
