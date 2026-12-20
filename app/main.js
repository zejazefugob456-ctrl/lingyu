const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  screen,
  desktopCapturer,
  session,
  systemPreferences,
  safeStorage,
  clipboard,
  ClipboardItem,
  nativeImage,
  shell,
} = require("electron");
app.setPath("userData", require("node:path").join(app.getPath("appData"), "Opensky"));
app.setName("灵驭");
try { require("node:os").setPriority(process.pid, -7); } catch {}
// The request must survive failed session detection. Exit before registering
// provider handlers or loading saved auto-listen preferences on any fallback.
const waylandOnly = process.env.OPENSKY_WAYLAND_LOCAL === "1";
const linux = process.platform === "linux";
const driver = linux ? require("./linux").linux() : require("./native");
const { wayland } = driver;
if (waylandOnly && !wayland) {
  console.error(
    "OPENSKY_WAYLAND_LOCAL requires a niri or Sway Wayland session.",
  );
  return app.exit(1);
}

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const {
  languageCatalog,
  languageCode,
  languageInstructions,
  whisperLanguage,
} = require("./languages");
const { LocalCommands, folders, programs, validate } = require("./commands");
const { ActionCache } = require("./action-cache");
const { SequenceCache } = require("./sequence-cache");
const { annotateCards } = require("./ruler");
let lastCardSlots = "";
let actionCache, sequenceCache;
const { windowsApps, openWindowsApp, findInstalledApp, installedAppSummary } = require("./windows-apps");
const { builtinRules } = require("./lingyu/defaults");
const Live = require("./realtime");
const { Gemini } = require("./gemini");
const LocalVision = require("./local-vision");
const MiniCPM = require("./minicpm");
const { Vercel, CustomGateway, gatewayModels } = require("./vercel");
const { DeepSeek, deepseekModels } = require("./deepseek");
const {
  ready,
  discover,
  transcribe,
  endpoint,
  usePackagedWhisper,
  WhisperUnavailable,
} = require("./local-services");
const { WhisperServer } = require("./whisper");
const { Subscription, Server } = require("./codex");
const { OpenRouter, OpenRouterText, catalog } = require("./openrouter");
const { OpenAI, Google } = require("./openai");
const { TrustedRouter, trustedRouterModels } = require("./trustedrouter");
const {
  takeProviderEnvironment,
  availableKey,
  modelSettings,
  credentials,
  readKey,
  saveConfig,
  codexModels,
  liveModels,
  slots,
  reviewLevel,
  askLess,
  listensOnOpen,
} = require("./providers");
const { setOption } = require("./options");
const { checkKey, inspectServer } = require("./connections");
const { trouble, unanswered, unsure } = require("./trouble");
const { serviceName, isLive } = require("./ai");
const { Hotkey, labels } = require("./hotkey");
const { useConnectorFolder, installConnector } = require("./connector");
const codex = require("./codex");
const { OnDevice } = require("./on-device");
const { Setup } = require("./setup-window");
const { Presence } = require("./presence");
const { normalizeBaseUrl } = require("./gateway-url");
const { Updates } = require("./updates");
const { setSpeechGuard } = require("./speech");
const { VoiceprintStore, analyzeUtterance } = require("./lingyu/voiceprint");
const {
  SkillStore,
  splitCompoundCommand,
  parseVoiceSkillCommand,
  matchSelectionMagic,
} = require("./lingyu/skills");
const {
  PlaygroundEngine,
  parsePersonaCommand,
  parseScheduleCommand,
} = require("./lingyu/playground");
const {
  parseDirectTextClick,
  findTextMatch,
  recognizeScreenText,
  warmupOcrWorker,
  closeOcrWorker,
} = require("./lingyu/vision-click");
const {
  WorkflowStore,
  LongTaskManager,
  compileCompoundPipeline,
  executeHybridPipeline,
  parseWorkflowEngineCommand,
} = require("./lingyu/workflow-engine");
const {
  SemanticRadar,
  isSemanticIntentCandidate,
  resolveSemanticIntent,
  formatSemanticMapForLLM,
} = require("./lingyu/semantic-radar");
const {
  parseBilliardsCommand,
  analyzeBilliardsFrame,
  computeShootAction,
  computeSafetyShot,
  formatShotSummary,
  formatBilliardsTelemetryForLLM,
  solveBestCuePlacement,
  isSnookerFrame,
  detectTargetBallIcon,
  samplePolarPowerArc,
  countPowerBarDarkPx,
} = require("./lingyu/billiards-engine");
const { BilliardsLearner } = require("./lingyu/billiards-learner");
const { runBilliardsAutopilot } = require("./lingyu/billiards-autopilot");
let billiardsLearner = null;
const getBilliardsLearner = () =>
  (billiardsLearner ??= new BilliardsLearner(path.join(app.getPath("userData"), "billiards-calibration.json")));
const {
  detectActiveGame,
  getGameProfileById,
  formatGameDirective,
} = require("./lingyu/game-master");
const { GameLearner } = require("./lingyu/game-learner");
let gameLearner = null;
let activeGameRef = null;
const getGameLearner = () =>
  (gameLearner ??= new GameLearner(path.join(app.getPath("userData"), "game-mastery.json")));
const {
  sampleFrameSignature,
  compareFrameSignatures,
  snapStepsToSemantic,
} = require("./lingyu/cloud-turbo");
let lastBilliardsLock = null;
const frameSignatures = new Map();
function recordFrameSignature(url, bitmap, width, height) {
  if (!url || !bitmap) return;
  const sig = sampleFrameSignature(bitmap, width, height);
  if (!sig) return;
  frameSignatures.set(url, sig);
  if (frameSignatures.size > 6) {
    frameSignatures.delete(frameSignatures.keys().next().value);
  }
}
const {
  parseWatchCommand,
  ScreenWatcher,
} = require("./lingyu/screen-watcher");
const {
  parseMcpCommand,
  McpBridge,
} = require("./lingyu/mcp-bridge");
const {
  CatSanctuary,
  parsePetVoiceCommand,
} = require("./lingyu/cat-engine");
const voiceprint = new VoiceprintStore(
  path.join(app.getPath("userData"), "voiceprint.json"),
);
const skillStore = new SkillStore(
  path.join(app.getPath("userData"), "skills.json"),
);
const playground = new PlaygroundEngine(
  path.join(app.getPath("userData"), "playground.json"),
);
const workflowStore = new WorkflowStore(
  path.join(app.getPath("userData"), "lingyu-workflows.json"),
);
const longTaskManager = new LongTaskManager(
  path.join(app.getPath("userData"), "long-task-checkpoint.json"),
);
const semanticRadar = new SemanticRadar();
const mcpBridge = new McpBridge(
  path.join(app.getPath("userData"), "mcp.json"),
);
const catSanctuary = new CatSanctuary(
  path.join(app.getPath("userData"), "cat-pet.json"),
);
let screenWatcher;
let petOverlayWin = null;
let petSanctuaryWin = null;
const { permissions, requestMicrophone, OldAccess } = require("./permissions");
const { compact, BarBounds } = require("./bar-bounds");
const {
  Visibility,
  everywhere,
  letGo,
  mail,
  watchActiveWindow,
} = require("./visibility");
const { Pointer, Unseen } = require("./pointer");
const { Guard, needsReview } = require("./controls/guard");
const { Answer } = require("./controls/answer");
const { frontApp, frontWindow, settledWindow } = require("./controls/front");
const { Numbers, numberCommand } = require("./controls/numbers");
const { platformAccess } = require("./controls/platform");
const { pointTarget } = require("./controls/map");
const { closeLabelWorker } = require("./pointing");
const { isWorkflow, managesWorkflows, workflow } = require("./workflows");
const {
  approve,
  patchMatches,
  reviewing,
  reviewCount,
} = require("./controls/review");
const { paste } = require("./paste");
const { portalDisplay, portalSource } = require("./gnome");
const { createShare, primarySource } = require("./share");
const { Login, LOGIN_FLAG } = require("./login");
const {
  pointerMode,
  movedDuringAction,
  watchMovement,
  typeWindowsText,
} = require("./input-guard");
const { language, translate } = require("./i18n");
let locale = "en";
const tr = (text, values) => translate(locale, text, values);
let visibility;
const provider = () =>
  config.provider || availableKey(config, providerEnv) || "chatgpt";
let auth;
async function account(login) {
  auth?.close("Sign-in cancelled.");
  const client = (auth = new Server());
  try {
    const list = async () =>
      codexModels((await client.request("model/list")).data);
    if (await client.account()) return await list();
    if (!login) return [];
    const { authUrl, loginId } = await client.request("account/login/start", {
      type: "chatgpt",
    });
    const url = new URL(authUrl);
    if (url.origin !== "https://auth.openai.com")
      throw Error("Unexpected sign-in location.");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Sign-in timed out. Try again.")),
        180000,
      );
      client.onError = (message) => {
        clearTimeout(timer);
        reject(Error(message));
      };
      client.onEvent = ({ method, params }) => {
        if (method !== "account/login/completed" || params.loginId !== loginId)
          return;
        clearTimeout(timer);
        if (params.success) resolve(true);
        else reject(Error("Sign-in was cancelled."));
      };
      shell.openExternal(authUrl).catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    return await list();
  } finally {
    client.close();
    if (auth === client) auth = null;
  }
}
const localOnlyMessage = "Try scroll, screenshot, open or label.";
function setupHandler(name, fn) {
  if (!waylandOnly) ipcMain.handle(name, fn);
}
const shortcuts = new LocalCommands();
actionCache = new ActionCache(path.join(app.getPath("userData"), "action-cache.json"));
sequenceCache = new SequenceCache(path.join(app.getPath("userData"), "sequence-cache.json"), actionCache);
app.on("before-quit", () => {
  actionCache?.flush();
  sequenceCache?.flush();
  screenWatcher?.stop("quit");
  closeOcrWorker?.();
  semanticRadar?.close();
  mcpBridge?.closeAll();
  try { catSanctuary?.save(); } catch {}
  try { if (petRunesWin && !petRunesWin.isDestroyed()) petRunesWin.destroy(); } catch {}
  try { if (petSanctuaryWin && !petSanctuaryWin.isDestroyed()) petSanctuaryWin.destroy(); } catch {}
  try { if (petOverlayWin && !petOverlayWin.isDestroyed()) petOverlayWin.destroy(); } catch {}
});
// Keep overlay bounds and input transparency under XWayland. Hyprland handles
// actual input and capture, including native Wayland clients.
// GNOME does the same through its desktop portal.
const compositor = Boolean(driver.hypr || driver.gnome);
const winGdi = process.platform === "win32" && typeof driver.isElevated === "function" && driver.isElevated();
if (compositor) app.commandLine.appendSwitch("ozone-platform", "x11");
// Electron selects Wayland or X11 before running this file. Let the GNOME
// relaunch pass the original environment to Opensky itself, once.
const relaunch =
  driver.gnome &&
  !process.argv.includes("--stop") &&
  !process.argv.some((arg) => arg.startsWith("--ozone-platform="));
const providerEnv = relaunch ? {} : takeProviderEnvironment(process.env);
const mac = process.platform === "darwin";
let bar,
  overlay,
  presence,
  setup,
  hotkey,
  onDevice,
  live,
  voice = false,
  busy = false,
  epoch = 0,
  previous,
  escapeTime = 0,
  escapeTimer,
  idleTimer,
  clearMarks,
  stopActiveWatch;
// A custom port means someone runs their own speech server.
let whisper = null;
const packagedPrograms = (name) =>
  app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(
        __dirname,
        "../vendor",
        name,
        (mac ? "mac" : "win") + "-" + process.arch,
      );
function packagedWhisper() {
  if (linux || process.env.OPENSKY_WHISPER_PORT) return;
  const server = new WhisperServer(packagedPrograms("whisper"));
  server.incomplete = !server.available();
  // From source, people may not have built it. An installed app always has it.
  if (server.incomplete && !app.isPackaged) return;
  whisper = server;
  usePackagedWhisper(server);
}
let config = {},
  configPath,
  shortcut,
  barReady = false,
  startedAtLogin = false;
let toBar = (...message) => bar.webContents.send(...message);
const ui = (name, data) => bar && !bar.isDestroyed() && toBar("ui", name, data);
// What the menu says while something happens.
let doingNow = "";
const status = (text) => {
  doingNow = text;
  ui("status", text);
};
// Show how a request ended: “done”, “reply”, “paused”, “missed” or “notice”.
function end(kind, data) {
  ui("end", {
    kind,
    ...(kind === "notice" ? { notice: data } : { text: data }),
  });
  // The practice in setup moves on when a request has worked.
  setup?.ended(kind);
}
// Messages reach us translated. Keep the original to tell what went wrong.
const originals = new Map();
const trace = (text, values) => {
  const out = tr(text, values);
  if (originals.size > 200) originals.clear();
  originals.set(out, text);
  return out;
};
// The request as it was typed or heard, so nobody has to repeat it.
let request = "",
  acted = false;
function problem(message) {
  const original = originals.get(message) || message;
  if (original === "Action cancelled") {
    if (!answered || answered.why === "stop") return;
    return end("notice", unanswered(answered.why, answered.effect, tr));
  }
  if (original === "Paused · You took control")
    return end("paused", tr("Paused. You took over."));
  // There is nothing to carry on, set up or switch to in local-only mode.
  if (waylandOnly)
    return end("notice", {
      title: tr(
        original.startsWith("Paused · ") ? "Paused" : "That didn’t work",
      ),
      text: original.startsWith("Paused · ")
        ? tr(message).replace(/^[^·]+· /, "")
        : tr(message),
      right: { label: tr("OK"), act: "dismiss" },
    });
  if (original.startsWith("Paused · ") || original === "Cancelled")
    return end("notice", {
      title: tr("Paused"),
      text: tr(message).replace(/^[^·]+· /, ""),
      left: { label: tr("Stop"), act: "dismiss" },
      right: { label: tr("Carry on"), act: "carry" },
    });
  end(
    "notice",
    trouble(message, {
      original,
      connection: provider(),
      platform: process.platform,
      tr,
    }),
  );
}
const primary = () => screen.getPrimaryDisplay();
// On GNOME the person picks which display to share.
const shared = () => {
  if (!driver.gnome) return primary();
  const display = portalDisplay(screen.getAllDisplays(), driver.portal.bounds);
  if (!display) throw Error("Can't verify the display selected in GNOME.");
  return display;
};
const apiKey = () => readKey(provider(), config, safeStorage, providerEnv);
const guard = new Guard({
  access: platformAccess(),
  bounds: () => {
    if (
      compositor ||
      (mac && !systemPreferences.isTrustedAccessibilityClient(false))
    )
      return null;
    const display = primary();
    if (mac) return display.bounds;
    if (linux && display.scaleFactor !== 1) return null;
    return linux
      ? display.bounds
      : screen.dipToScreenRect(null, display.bounds);
  },
  showLabel: mark,
  read: () => media("frame"),
  front: frontApp,
  approve: async (proposal) => {
    let keyboard = false;
    const spoken = await canHearAnswer(proposal.signal);
    const allowed = await approve(proposal, tr, {
      locale,
      display: shared(),
      anchor: driver.gnome ? undefined : layout.anchor(),
      globalKeys: !driver.gnome,
      listen: spoken ? listenForAnswer : undefined,
      onEnd: (why, question) => {
        answered = { why, question, effect: proposal.kind };
      },
      onStop: () => stop(),
      onVisible: (visible) => {
        ui("review", visible);
        visibility.review(visible);
      },
      onShortcut: () => {
        keyboard = true;
      },
    });
    if (allowed && keyboard && driver.waitForApprovalRelease) {
      const origin = screen.getCursorScreenPoint();
      const window = driver.active();
      await driver.waitForApprovalRelease({
        signal: proposal.signal,
        interrupted: () =>
          bar.isDestroyed() ||
          bar.isFocused() ||
          !window ||
          driver.active() !== window ||
          tookMouse(origin, screen.getCursorScreenPoint()),
      });
    }
    // The click on Allow belongs to the review. Subsequent input still pauses.
    if (allowed && driver.gnome && !proposal.signal.aborted)
      await driver.reviewed();
    return allowed;
  },
  reviewMode,
  patchMatches,
});
function reviewMode() {
  return reviewLevel(config);
}
// The answer to a question is always recognized on this computer. Without a
// speech server here, people click or use the keys. It never goes to an AI.
let answer, answered;
async function canHearAnswer(signal) {
  if (!voice || !whisperLanguage(config.language)) return false;
  return Promise.race([
    ready("whisper", fetch, signal).then(
      () => true,
      () => false,
    ),
    delay(600).then(() => false),
  ]);
}
function listenForAnswer({ words, answer: reply, level }) {
  const language = languageCode(config.language);
  const heard = new Answer({
    rate: live?.rate || 24000,
    words,
    level,
    answer: reply,
    transcribe: (audio, signal) =>
      transcribe(audio, fetch, signal, language, tr),
  });
  answer = heard;
  return {
    close() {
      heard.close();
      if (answer === heard) answer = null;
    },
  };
}
const numbers = new Numbers({
  guard,
  size: () => primary().bounds,
  show: (points) => mark({ action: "numbers", points }),
  hide: clearOverlay,
  click: (step) => act([step]),
  expire: () => {
    if (!busy && !voice) globalShortcut.unregister("Escape");
    if (!busy) end("note", tr("Numbers hidden."));
  },
});
let numberedEpoch;
async function navigate(command) {
  shortcuts.reset();
  if (command === "show" && voice && !live?.speech?.recognize)
    return tr("Stop live sharing before showing numbers.");
  const token = (numberedEpoch = epoch);
  try {
    if (command === "show" || Number.isInteger(command)) visibility.park();
    return tr(await numbers.run(command));
  } finally {
    if (numberedEpoch === token) numberedEpoch = undefined;
  }
}
const permissionState = () =>
  permissions(
    process.platform,
    systemPreferences,
    driver.hypr,
    undefined,
    undefined,
    driver.gnome,
  );
const login = new Login({ app });
const updates = new Updates({
  tr,
  app,
  shell,
  busy: () => busy || voice,
  beforeRestart: () => stop(),
  // The bar asks, so the answer is one of its two buttons.
  ask: async ({ title, text, action }) => {
    await show();
    confirmUpdate?.(false);
    return new Promise((resolve) => {
      confirmUpdate = resolve;
      end("notice", {
        title,
        text,
        ...(action && { left: { label: tr("Later"), act: "dismiss" } }),
        right: action
          ? { label: action, act: "update" }
          : { label: tr("OK"), act: "dismiss" },
      });
    });
  },
  // An update is waiting, or was taken back.
  offered: () => {
    presence?.refresh();
    refreshSettings();
    if (bar?.isVisible()) updates.offer ? tellNews() : ui("offer");
  },
  progress: (text, percent) => {
    updateProgress = text;
    if (percent !== undefined)
      ui("update", { title: text, text: tr("You can keep working."), percent });
    refreshSettings();
  },
});
let updateProgress = "";
// What the bar mentions when it has nothing else to say, one at a time. That it
// asks less since the update, that it keeps itself up to date, and then each
// update that’s waiting.
let quietOpen = false;
function tellNews() {
  if (waylandOnly || !config.onboarded || setup?.active) return;
  // They’ve read enough when setup closes. It waits for the next time.
  if (quietOpen) return void (quietOpen = false);
  if (config.asksLess === false)
    return ui("offer", {
      title: tr("Opensky asks less now"),
      text: tr(
        "It checks with you only when it matters, like before paying or deleting. You can go back to approving every step.",
      ),
      seen: "asks:seen",
      left: { label: tr("Change"), act: "settings", page: "ask" },
      right: { label: tr("OK"), act: "dismiss" },
    });
  if (updates.shouldTell(config.automaticUpdates))
    return ui("offer", {
      ...(updates.installs()
        ? {
            title: "灵驭自动更新已开启",
            text: "灵驭会定期通过官方更新通道（含国内加速节点）自动拉取新版并校验 SHA-256，重启即可无感升级。",
          }
        : {
            title: "灵驭更新提醒已开启",
            text: "灵驭会定期检查官方是否有新版本发布。",
          }),
      seen: "daily:on",
      left: { label: tr("Turn off"), act: "daily:off" },
      right: { label: tr("Keep on"), act: "dismiss" },
    });
  const update = updates.offer;
  if (!update) return;
  const { version } = update;
  ui("offer", {
    ...(updates.ready
      ? {
          title: `灵驭 v${version} 已就绪`,
          text: "重启只需几秒钟，你的登录状态、动作记忆和本地语音模型都会完整保留。",
          right: { label: "立即重启更新", act: "update:restart" },
        }
      : {
          title: `发现灵驭新版本 v${version}`,
          text: "当前运行模式不支持自替换，请点击前往官方发布页下载。",
          right: { label: "前往下载", act: "update:page" },
        }),
    close: "update:later",
    left: { label: tr("Later"), act: "update:later" },
  });
}
async function checkForUpdates() {
  await updates.check();
}
function write(next) {
  fs.writeFileSync(configPath, JSON.stringify(next), { mode: 0o600 });
  config = next;
}
// The text of a setting's window never decides more than that setting.
function change(name, value) {
  const next = setOption(config, name, value);
  if (name === "autoListen" && value && config.voice === false)
    throw Error("Turn on Voice first.");
  write(next);
  if (name === "automaticUpdates") updates.schedule(value);
  if (name === "show") applyPresence();
  // These shape a session, so the next request starts a new one.
  if (
    ["language", "preferences", "speed", "localVoice", "voice"].includes(name)
  )
    stop();
  refreshSettings();
  return settings();
}
function settings() {
  if (waylandOnly)
    return {
      wayland: true,
      locale,
      platform: process.platform,
      language: languageCode(config.language),
      languages: languageCatalog(),
    };
  // A broken autostart path must not stop the rest of Settings from loading.
  const loginStatus = login.status();
  const connection = provider();
  return {
    version: app.getVersion(),
    packaged: app.isPackaged,
    automaticUpdates: config.automaticUpdates !== false,
    updatesItself: updates.installs(),
    updateProgress,
    updateReady: !!updates.ready,
    provider: connection,
    configured: configured(),
    model: modelSettings(config, providerEnv)[connection] || chosen,
    models: modelSettings(config, providerEnv),
    locale,
    credentials: credentials(config, providerEnv),
    customBaseUrl: config.customBaseUrl || "",
    // Who turns speech into text: this computer or the AI itself.
    hears: hearsDirectly() ? "ai" : "here",
    language: languageCode(config.language),
    languages: languageCatalog(),
    preferences: config.preferences || "",
    slow: !!config.slow,
    reviewMode: reviewMode(),
    shareControls: config.shareControls === true,
    // Only these desktops can name their buttons.
    controlNames: !driver.hypr && !driver.gnome,
    pointerMode: pointerMode(config.pointerMode),
    speed: config.speed || "",
    shortcut,
    shortcutKeys: labels(shortcut),
    shortcutFixed: !!driver.gnome,
    show: config.show || "both",
    startAtLogin: loginStatus.enabled,
    startAtLoginAvailable: loginStatus.available,
    startAtLoginError: loginStatus.error,
    startedAtLogin,
    voice: config.voice !== false,
    antiNoiseInterrupt: config.antiNoiseInterrupt !== false,
    voiceprintEnabled: config.voiceprintEnabled === true && voiceprint.enrolled(),
    voiceprintLevel: config.voiceprintLevel || "normal",
    voiceprint: voiceprint.summary(),
    autoListen: listensOnOpen(config, {
      voiceHere: !!whisper,
      direct: hearsDirectly(),
    }),
    packagedVoice: !!whisper,
    onboarded: !!config.onboarded,
    setupStep: config.setupStep || "",
    platform: process.platform,
    hypr: !!driver.hypr,
    gnome: !!driver.gnome,
    permissions: permissionState(),
  };
}
function hearsDirectly() {
  const id = provider();
  return (
    isLive(id) ||
    (id === "openrouter" && !!config.routerAudio) ||
    (id === "chatgpt" && !config.localVoice)
  );
}
function refreshSettings() {
  if (waylandOnly) return;
  const data = settings();
  ui("prefs", data);
  setup?.send("prefs", data);
}
// Handlers answer only Opensky's own bar and setup window, never a frame
// inside them.
const ours = (event) =>
  setup?.owns(event) ||
  (bar &&
    !bar.isDestroyed() &&
    event.sender === bar.webContents &&
    event.senderFrame === bar.webContents.mainFrame);
function handle(name, fn) {
  setupHandler(name, (event, ...args) => {
    if (!ours(event)) throw Error("Unknown window.");
    return fn(...args);
  });
}
handle("set", change);
handle("account", (login) => account(login === true));
handle("checkUpdates", checkForUpdates);
handle("restartUpdate", () => updates.restart());
handle("voiceprintEnroll", ({ audio, rate, reset } = {}) => {
  const res = voiceprint.enrollSample(audio, rate || 24000, !!reset);
  if (res.ok && res.done) {
    write({ ...config, voiceprintEnabled: true });
  }
  refreshSettings();
  return { ...res, prefs: settings() };
});
handle("voiceprintClear", () => {
  voiceprint.clear();
  write({ ...config, voiceprintEnabled: false });
  refreshSettings();
  return settings();
});
setSpeechGuard((rawPcm, rate) => {
  if (config.antiNoiseInterrupt !== false) {
    const analysis = analyzeUtterance(rawPcm, rate);
    if (!analysis.isSpeech) {
      return { ok: false, reason: analysis.reason };
    }
  }
  if (config.voiceprintEnabled === true && voiceprint.enrolled()) {
    const check = voiceprint.verify(
      rawPcm,
      rate,
      config.voiceprintLevel || "normal",
    );
    if (!check.ok) {
      if (!busy && bar?.isVisible()) {
        ui("partial", `已过滤非本人声音 (${Math.round(check.score * 100)}%)`);
        setTimeout(() => {
          if (!busy) ui("partial", "");
        }, 1800);
      }
      return { ok: false, reason: check.reason, score: check.score };
    }
  }
  return { ok: true };
});
handle("startAtLogin", (enabled) => {
  if (typeof enabled !== "boolean") throw Error("Choose on or off.");
  login.set(enabled);
  refreshSettings();
  return settings();
});
handle("openLink", (address) => {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.username || url.password)
    throw Error("Opensky only opens secure web addresses.");
  return shell.openExternal(url.href);
});
handle("openSetup", (step) => setup.open(step));
// Setup reports where it is. Once somebody reaches the practice, Opensky is
// ready to use, so closing the window there doesn't start it over next time.
const onboard = (next) => ({
  ...next,
  onboarded: true,
  reviewMode: next.reviewMode || reviewMode(),
});
function remember(step) {
  const next = setOption(config, "setupStep", step);
  write(["practice", "ready"].includes(step) ? onboard(next) : next);
  presence?.refresh();
}
handle("setup", async (action, value) => {
  if (action === "begin") return setup.begin();
  if (action === "card") return setup.card;
  if (action === "helperKind") return setup.kind;
  if (action === "helper" && ["ctl", "scr"].includes(value))
    return setup.showHelper(value);
  if (action === "listen") {
    if (!whisperLanguage(config.language)) throw Error("Typing only.");
    await ready("whisper");
    // Loading takes a moment. Never listen once they've left that screen.
    if (setup.step !== "voice") return;
    setup.startTrial();
    bar.showInactive();
    return ui("listen");
  }
  if (action === "quiet") return setup.stopTrial();
  if (action === "showBar") return show();
  if (action === "finish") {
    const next = onboard(config);
    delete next.setupStep;
    write(next);
    setup.close();
    refreshSettings();
    quietOpen = true;
    return show();
  }
});
// ChatGPT's own sign-in program. People who already have one keep it.
handle("connector", async () => {
  try {
    return void codex.command();
  } catch {
    let last = 0;
    await installConnector({
      progress: (done, total) => {
        if (done < total && Date.now() - last < 150) return;
        last = Date.now();
        setup.send("connector", { done, total });
      },
    }).catch((error) => {
      throw Error(
        {
          space: "There isn’t enough free space for the ChatGPT connector.",
          changed:
            "The ChatGPT connector didn’t arrive intact, so Opensky threw it away. Try again.",
        }[error.kind] ||
          "The ChatGPT connector couldn’t be downloaded. Check your internet connection.",
      );
    });
  }
});
handle("onDevice", (action) => {
  if (action === "download") onDevice.download();
  else if (action === "cancel") onDevice.cancel();
  return onDevice.state();
});
handle("shortcut", async (action, value) => {
  if (action === "record") hotkey.pause();
  else if (action === "cancel") hotkey.resume();
  else if (action === "change") {
    const result = await hotkey.change(value);
    if (result.value) {
      shortcut = result.value;
      write({ ...config, shortcut });
      refreshSettings();
    }
    return result.error ? { ...result, keys: labels(value) } : result;
  }
});
// Connect only after the service accepted the key. Until then, the AI that
// worked before stays in place.
handle("connect", async (choice) => {
  const { connection, model, key = "", address } = choice || {};
  if (typeof key !== "string" || typeof model !== "string")
    throw Error("Choose a model first.");
  const same = connection === provider() && config.provider;
  const prefs = {
    ...config,
    provider: connection,
    model,
    key: key.trim(),
    baseUrl: address ?? config.customBaseUrl,
    preferences: config.preferences || "",
    reviewMode: reviewMode(),
    // A new AI never inherits permission to read names, or to be sent sound
    // as soon as the bar opens. A “no” to listening stays a no.
    autoListen: same || !config.autoListen ? config.autoListen : undefined,
    shareControls: same ? config.shareControls : false,
  };
  // Check the form first, so a key is only ever sent to its own service.
  const next = saveConfig(config, prefs, safeStorage, providerEnv);
  const secret = readKey(connection, next, safeStorage, providerEnv);
  if (slots[connection] && connection !== "custom" && (key || !same))
    await checkKey(connection, model, secret).catch((error) => {
      throw error.text ? Error(tr(error.text, error.values)) : error;
    });
  // Speech stays here whenever Opensky brings its own speech server.
  next.routerAudio =
    connection === "openrouter" &&
    !whisper &&
    !!routerList?.find((m) => m.id === model)?.audio;
  next.onboarded = !!config.onboarded;
  const before = reviewMode();
  write(next);
  chosen = "";
  stop();
  refreshSettings();
  // “Never ask” was a choice for the AI they had. Say that it ended.
  if (next.reviewMode !== before)
    end("notice", {
      title: tr("Opensky asks again"),
      text: tr(
        "You switched AI, so it checks with you before anything that matters.",
      ),
      left: { label: tr("Change"), act: "settings", page: "ask" },
      right: { label: tr("OK"), act: "dismiss" },
    });
  return settings();
});
handle("forgetKey", () => {
  const slot = slots[provider()];
  if (!slot) return settings();
  const next = { ...config };
  if (next.autoListen) delete next.autoListen;
  delete next[slot];
  write(next);
  stop();
  refreshSettings();
  return settings();
});
handle("inspectServer", (address, key, name) =>
  inspectServer(
    address,
    typeof key === "string" && key ? key.trim() : readSavedServerKey(address),
    fetch,
    name,
  ).catch((error) => {
    throw error.text ? Error(tr(error.text, error.values)) : error;
  }),
);
// A saved key belongs to one address and is never sent to another.
function readSavedServerKey(address) {
  const next = { ...config, customBaseUrl: normalizeBaseUrl(address) };
  return readKey("custom", next, safeStorage, providerEnv) || "";
}
let routerList;
// Everything the current service offers, for people who want another model.
handle("models", async () => {
  const id = provider();
  const list = {
    openrouter: async () => (routerList = await catalog()),
    trustedrouter: trustedRouterModels,
    vercel: gatewayModels,
    deepseek: async () =>
      deepseekModels(readKey("deepseek", config, safeStorage, providerEnv)),
    chatgpt: () => account(false),
    ollama: async () =>
      (await discover("ollama", fetch, false)).models.map((id) => ({ id })),
    custom: async () =>
      (
        await inspectServer(
          config.customBaseUrl,
          readSavedServerKey(config.customBaseUrl),
        )
      ).models.filter((m) => m.sees !== false),
  }[id];
  return list ? (await list()).map((m) => ({ id: m.id })) : [];
});
const openMicrophone = () =>
  shell.openExternal(
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
  );
const oldAccess =
  mac && app.isPackaged
    ? new OldAccess(path.join(process.resourcesPath, "../Info.plist"))
    : null;
handle("permissions", async (action) => {
  // Only for something that's off, and only after a press on its button.
  const off = { input: "allow", screen: "allow", mic: "settings" }[action];
  const cleared =
    off && oldAccess && permissionState()[action] === off
      ? await oldAccess.clear(action)
      : false;
  if (action === "input" && mac) {
    systemPreferences.isTrustedAccessibilityClient(true);
    if (!systemPreferences.isTrustedAccessibilityClient(false))
      shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
      );
  }
  if (action === "input" && driver.gnome) await testSharing();
  if (action === "screen" && mac)
    shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    );
  // Ask with the system's own prompt. A “no” comes back as the new state.
  if (action === "askMic" && mac)
    await requestMicrophone(systemPreferences, null).catch(() => {});
  if (action === "mic" && mac)
    // With the old entry gone, macOS can ask again in its own window.
    await requestMicrophone(
      systemPreferences,
      cleared && permissionState().mic === "allow" ? null : openMicrophone,
    ).catch(() => {});
  if (action === "mic" && process.platform === "win32")
    shell.openExternal("ms-settings:privacy-microphone");
  if (action === "help" && linux)
    shell.openExternal(
      "https://github.com/saadkamal/opensky/blob/main/docs/linux.md",
    );
  return permissionState();
});
// One check for everything. The picture is measured here and then dropped.
handle("testAccess", async () => {
  if (driver.gnome) await testSharing();
  const frame = await media("frame");
  const image = nativeImage.createFromDataURL(frame);
  if (image.isEmpty()) throw Error("Opensky couldn’t see the screen.");
  if (!busy && !voice) ui("release");
  const state = permissionState();
  if (config.voice !== false && !hearsDirectly() && !linux)
    await ready("whisper");
  refreshSettings();
  return state;
});
const layout = new BarBounds();
function position(size) {
  const bounds = bar.getBounds();
  const next = layout.fit(screen, bounds, size);
  if (Object.keys(next).some((key) => next[key] !== bounds[key]))
    bar.setBounds(next);
  // macOS draws the shadow from the shape of the window's contents.
  if (mac) bar.invalidateShadow();
}
// The icon, the shortcut and a second launch all lead here.
function open() {
  if (waylandOnly || config.onboarded) return show();
  if (setup.active) return setup.returnToWindow();
  return setup.open(config.setupStep || "welcome");
}
// What the menu says. Trouble comes first, with the way to fix it.
function presenceState() {
  const state = {
    tr,
    keys: labels(shortcut),
    busy: busy || reviewing(),
    listening: waylandOnly || config.voice === false ? undefined : voice,
    updates: !waylandOnly,
    updateReady: !!updates.ready,
    settings: !waylandOnly,
    text: tr("Ready"),
  };
  if (waylandOnly) return state;
  const off = (text, label, id) =>
    Object.assign(state, { kind: "warn", text: tr(text), fix: { id, label } });
  const { mic, input, screen } = permissionState();
  if (reviewing())
    Object.assign(state, { kind: "warn", text: tr("Waiting for you") });
  else if (busy)
    Object.assign(state, { kind: "busy", text: doingNow || tr("Working") });
  else if (voice) Object.assign(state, { kind: "busy", text: tr("Listening") });
  else if (!config.onboarded)
    off("Setup isn’t finished", tr("Finish setup"), "setup");
  else if (config.voice !== false && ["settings", "restricted"].includes(mic)) {
    off("Microphone is off", tr("Turn on microphone"), "mic");
    state.listening = undefined;
  } else if (mac && (input !== "ready" || screen !== "ready"))
    off("Some access is off", tr("Turn on access"), "access");
  return state;
}
function applyPresence() {
  presence.apply(config.show || "both");
}
function choose(id) {
  if (id === "stop") return stop();
  if (id === "quit") return app.quit();
  if (id === "updates") return checkForUpdates();
  if (id === "setup") return open();
  if (id === "access") return setup.open("access");
  if (id === "mic") return openMicrophone();
  if (id === "show") return open();
  show({ listen: false });
  if (id === "listen") ui("listen");
  if (id === "settings") ui("open", "main");
}
// Opening the bar starts listening. Coming back to one that was only out of
// the way, or opening it for something else, doesn't.
async function show({ listen = true } = {}) {
  if (!bar || bar.isDestroyed()) return;
  const opened =
    listen && !bar.isVisible() && !visibility?.parked && !setup?.active;
  if (visibility) visibility.parked = false;
  if (!bar.isFocused()) {
    if (waylandOnly) {
      if (busy) stop();
      const { signal } = guard;
      const target = await wayland.target(signal).catch((error) => ({ error }));
      if (signal.aborted || bar.isDestroyed()) return;
      previous = target;
    } else previous = driver.active?.();
  }
  bar.show();
  bar.focus();
  ui("focus");
  if (waylandOnly && previous?.error) problem(previous.error.message);
  tellNews();
  if (opened && !busy && !voice) ui("opened");
}
// The bar stays above other windows, so it would cover GNOME's dialog.
async function share() {
  if (!driver.gnome) return;
  const token = epoch;
  if (!driver.ready() && bar.isVisible()) {
    visibility.parked = true;
    bar.hide();
  }
  try {
    await driver.open();
  } finally {
    // After Stop, the bar may be hidden for the next request instead.
    if (token === epoch) visibility.restore();
  }
}
// Checking the permission isn't a reason to keep sharing.
async function testSharing() {
  const token = epoch;
  try {
    await share();
    await capture();
  } finally {
    if (token === epoch) {
      if (!busy && !voice) driver.close();
      show({ listen: false });
    }
  }
}
// While Opensky waits for the first words, the bar keeps the keyboard, so
// people can type instead. It hands it back as soon as they speak.
let holding = false;
function handBack() {
  if (!holding) return;
  holding = false;
  if (!bar || bar.isDestroyed() || !bar.isFocused()) return;
  letGo(bar, previous, driver.focus);
}
async function release() {
  await share();
  if (!bar || bar.isDestroyed()) return;
  if (!bar.isFocused()) {
    if (driver.gnome) await driver.release();
    return;
  }
  if (driver.hypr) {
    await driver.release();
    return;
  }
  if (linux) {
    bar.hide();
    bar.showInactive();
    if (driver.gnome) await driver.release();
    return;
  }
  return letGo(bar, previous, driver.focus);
}
function watchEscape() {
  if (!globalShortcut.isRegistered("Escape"))
    globalShortcut.register("Escape", () => {
      const now = Date.now();
      if (now - escapeTime < 1000) {
        stop();
        bar.hide();
      } else {
        stop();
        watchEscape();
        clearTimeout(escapeTimer);
        escapeTimer = setTimeout(() => {
          if (!busy && !voice && !numbers.active)
            globalShortcut.unregister("Escape");
        }, 1050);
        end("note", tr("Stopped. Press Esc again to hide."));
      }
      escapeTime = now;
    });
}
let autopilotBadgeActive = false;
function clearOverlay() {
  clearTimeout(clearMarks);
  clearTimeout(pointerTimer);
  if (overlay && !overlay.isDestroyed()) {
    if (autopilotBadgeActive) {
      overlay.webContents.send("clear");
      return;
    }
    overlay.hide();
    if (pointing) overlay.setContentProtection(false);
    pointing = false;
    overlay.webContents.send("clear");
  }
}
const sharing = createShare(async () => {
  const selected = driver.gnome && driver.portal.bounds;
  if (driver.gnome && !selected) return null;
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 0, height: 0 },
  });
  if (!driver.gnome)
    return primarySource(sources, primary().id, driver.primaryScreen);
  return selected === driver.portal.bounds
    ? portalSource(sources, screen.getAllDisplays(), selected)
    : null;
});
function cancel() {
  // Whisper interrupts at speech onset, before we know the next command.
  guard.reset(numbers.active);
  disarm();
  epoch++;
  executing = undefined;
  ui("cancel");
  if (!numbers.active) clearOverlay();
}
function stop(message = "") {
  numbers.clear();
  shortcuts.reset();
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  cancel();
  sharing.end();
  live?.close();
  live = null;
  // Ends GNOME's screen sharing. Only a new command or voice session opens it.
  driver.close?.();
  // Release the OCR pool with the session; a new one is built on demand.
  closeLabelWorker();
  voice = busy = holding = false;
  visibility?.restore();
  presence?.setToolTip("灵驭");
  globalShortcut.unregister("Escape");
  ui("reset");
  if (message) problem(message);
}
function listeningTip() {
  return liveModels[provider()] || provider() === "minicpm"
    ? tr("Opensky · Sharing screen and microphone")
    : tr("Opensky · Listening");
}
function finish(message, kind = "done") {
  if (guard.unverified || guard.unverifiedClick) {
    kind = "notice";
    message = unsure(tr);
  }
  guard.reset(numbers.active);
  restPointer();
  visibility?.restore();
  presence?.setToolTip(voice ? listeningTip() : "Opensky");
  disarm();
  busy = false;
  if (kind === "done" || kind === "reply") {
    try { cheerPet("", String(message || "").includes("0 Token")); } catch {}
  }
  end(kind, message);
  ui("busy", false);
  if (!voice) {
    if (!numbers.active) globalShortcut.unregister("Escape");
    ui("release");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      live?.close();
      live = null;
    }, 600000);
  }
}
// Only monitor physical input while a model is deciding what to do.
const cursor = () =>
  compositor ? driver.cursor() : screen.getCursorScreenPoint();
// On a Mac and on Windows, Opensky has its own pointer, so people can keep
// using their mouse. On Linux it still drives the only one there is, and
// moving that takes over.
const ownPointer = !linux;
const pointer = new Pointer({
  driver,
  cursor: () => screen.getCursorScreenPoint(),
  toScreen: (p) => (mac ? p : screen.dipToScreenPoint(p)),
});
const tookMouse = (from, to) =>
  !ownPointer && movedDuringAction(config.pointerMode, from, to);
let monitor;
function disarm() {
  clearInterval(monitor);
  monitor = null;
}
function arm() {
  handBack();
  disarm();
  const moved = watchMovement(config.pointerMode);
  let reading = false;
  const id = (monitor = setInterval(
    async () => {
      if (reading) return;
      reading = true;
      let current;
      try {
        current = await cursor();
      } catch (e) {
        if (id === monitor) stop(e.message);
        return;
      } finally {
        reading = false;
      }
      if (id !== monitor) return;
      if (bar.isDestroyed()) return disarm();
      if (
        (!ownPointer && moved(current)) ||
        (!(voice && ownPointer) && driver.typing())
      ) {
        live?.interrupt();
        finish(tr("Paused. You took over."), "paused");
      }
    },
    driver.hypr ? 140 : 45,
  ));
}
let requestId = 0;
const requests = new Map();
ipcMain.on("result", (_, id, value, error) => requests.get(id)?.(value, error));
async function capture() {
  const output = await driver.monitor();
  const shot = await driver.screenshot(output.name);
  const img = driver.gnome
    ? nativeImage.createFromBitmap(shot.image, {
        width: shot.width,
        height: shot.height,
      })
    : nativeImage.createFromBuffer(shot);
  if (img.isEmpty()) throw Error("No screen image from the desktop.");
  return img;
}
// Every picture of the screen, without Opensky's own pointer in it.
const media = (kind, arg) =>
  unseen && kind !== "record"
    ? unseen.read(() => takeMedia(kind, arg))
    : takeMedia(kind, arg);
async function takeMedia(kind, arg) {
  if (driver.gnome && kind === "record") shared();
  if (winGdi && kind !== "record") {
    const isHd = kind === "frame_hd";
    // 1366x768 matches OpenAI's exact 3x2 (6-tile, 768px short-edge) vision grid: +14% sharper CJK pixels with 0 extra tokens!
    const raw = driver.capture(kind === "crop" ? 0 : isHd ? 1600 : 1366);
    const { width, height } = raw;
    let bmp = raw.bitmap;
    if (isHd) {
      const ann = annotateCards(raw.bitmap, width, height);
      bmp = ann.bitmap;
      lastCardSlots = ann.slotText || "";
    }
    const img = nativeImage.createFromBitmap(bmp, { width, height });
    if (kind === "crop") {
      const x = Math.max(0, Math.min(width - 1, Math.floor((width * arg.x) / 1000)));
      const y = Math.max(0, Math.min(height - 1, Math.floor((height * arg.y) / 1000)));
      const w = Math.max(1, Math.min(width - x, Math.floor((width * arg.w) / 1000)));
      const h = Math.max(1, Math.min(height - y, Math.floor((height * arg.h) / 1000)));
      return img.crop({ x, y, width: w, height: h }).toDataURL();
    }
    const dataUrl = "data:image/jpeg;base64," + img.toJPEG(isHd ? 82 : 78).toString("base64");
    // Copy raw.bitmap before caching so subsequent GDI captures reusing the scratch buffer never corrupt ActionCache/SequenceCache!
    actionCache?.setFrame(dataUrl, Buffer.from(raw.bitmap), width, height);
    recordFrameSignature(dataUrl, raw.bitmap, width, height);
    return dataUrl;
  }
  if (compositor && kind !== "record") {
    let img = await capture();
    const { width, height } = img.getSize();
    if (kind === "crop") {
      const x = Math.floor((width * arg.x) / 1000),
        y = Math.floor((height * arg.y) / 1000);
      return img
        .crop({
          x,
          y,
          width: Math.max(1, Math.floor((width * arg.w) / 1000)),
          height: Math.max(1, Math.floor((height * arg.h) / 1000)),
        })
        .toDataURL();
    }
    if (Math.max(width, height) > 1280)
      img = img.resize(width >= height ? { width: 1280 } : { height: 1280 });
    return "data:image/jpeg;base64," + img.toJPEG(68).toString("base64");
  }
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timer = setTimeout(
      () => requests.get(id)?.(null, "Screen capture timed out."),
      25000,
    );
    requests.set(id, (value, error) => {
      clearTimeout(timer);
      requests.delete(id);
      if (error) return reject(Error(error));
      if (
        mac &&
        typeof value === "string" &&
        value.startsWith("data:image/") &&
        (kind === "frame" || kind === "frame_hd")
      ) {
        try {
          const img = nativeImage.createFromDataURL(value);
          const { width, height } = img.getSize();
          if (width > 0 && height > 0) {
            const rawBmp = img.toBitmap();
            if (kind === "frame_hd") {
              const ann = annotateCards(rawBmp, width, height);
              lastCardSlots = ann.slotText || "";
              const outImg = nativeImage.createFromBitmap(ann.bitmap, { width, height });
              const outUrl = "data:image/jpeg;base64," + outImg.toJPEG(78).toString("base64");
              actionCache?.setFrame(outUrl, rawBmp, width, height);
              return resolve(outUrl);
            }
            actionCache?.setFrame(value, rawBmp, width, height);
          }
        } catch {}
      }
      resolve(value);
    });
    ui("media", { id, kind: kind === "frame_hd" ? "frame" : kind, arg, fresh: driver.gnome && kind === "record" });
  });
}
function mark(s) {
  if (!overlay || overlay.isDestroyed()) return;
  if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
  overlay.showInactive();
  overlay.webContents.send("mark", s);
  clearTimeout(clearMarks);
  clearTimeout(pointerTimer);
  if (s.action !== "numbers") clearMarks = setTimeout(clearOverlay, 7000);
}
// Opensky's own pointer glides to where it's about to act. It's kept out of
// screenshots, or the check that nothing changed there would see it.
let pointing = false,
  pointerTimer,
  unseen;
async function showPointer({ x, y }) {
  if (!overlay || overlay.isDestroyed()) return;
  clearTimeout(pointerTimer);
  clearTimeout(clearMarks);
  if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
  pointing = true;
  overlay.setContentProtection(true);
  overlay.showInactive();
  const slow = !!config.slow;
  overlay.webContents.send("mark", { action: "pointer", x, y, slow });
  await delay(slow ? 500 : 12);
}
function tapPointer() {
  if (pointing) overlay.webContents.send("mark", { action: "tap" });
}
// It stays between steps and leaves soon after the work ends.
function restPointer() {
  if (!pointing) return;
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(clearOverlay, 900);
}
async function openProgram(name) {
  if (/^https?:\/\/[^\s]+$/i.test(String(name || ""))) {
    await shell.openExternal(name);
    return;
  }
  if (folders.includes(name)) {
    const error = await shell.openPath(app.getPath(name));
    if (error) throw Error("Could not open the " + name + " folder.");
    return;
  }
  if (linux) return driver.launch(name);
  if (process.platform === "win32") {
    if (driver.focusWindow?.(name)) return;
    const found = findInstalledApp(name);
    if (found) {
      if (found.isShell) {
        execFile("explorer.exe", [found.path], { windowsHide: true }, () => {});
        return;
      }
      if (/\.(?:lnk|url)$/i.test(found.path)) {
        let sc = null;
        if (/\.lnk$/i.test(found.path)) {
          try { sc = shell.readShortcutLink(found.path); } catch {}
        }
        const targetExe = sc?.target || "";
        if (targetExe && driver.focusByExe?.(targetExe)) return;
        const { spawn } = require("node:child_process");
        if (targetExe && /\.exe$/i.test(targetExe) && fs.existsSync(targetExe)) {
          // Spawn the shortcut's real .exe directly with its working dir & args so
          // single-instance tray apps (QQLive, WeChat, QQ, NetEase, WPS, Chrome) always wake reliably.
          const args = sc?.args
            ? (sc.args.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((a) => a.replace(/^"|"$/g, ""))
            : [];
          const cwd = sc?.cwd && fs.existsSync(sc.cwd) ? sc.cwd : path.dirname(targetExe);
          const child = spawn(targetExe, args, { cwd, detached: true, stdio: "ignore" });
          child.on("error", () => {
            const fb = spawn("explorer.exe", ['"' + found.path + '"'], { windowsVerbatimArguments: true, detached: true, stdio: "ignore" });
            fb.unref();
          });
          child.unref();
        } else {
          // UWP shortcuts, .url (Steam/Epic), or shell links -> explorer.exe with verbatim quotes
          const child = spawn(
            "explorer.exe",
            ['"' + found.path + '"'],
            { windowsVerbatimArguments: true, detached: true, stdio: "ignore" },
          );
          child.unref();
        }
        if (targetExe && driver.focusByExe) {
          setTimeout(() => { try { driver.focusByExe(targetExe); } catch {} }, 400);
          setTimeout(() => { try { driver.focusByExe(targetExe); } catch {} }, 1000);
        }
        return;
      }
      const err = await shell.openPath(found.path);
      if (err) {
        const child = require("node:child_process").spawn(
          "explorer.exe",
          ['"' + found.path + '"'],
          { windowsVerbatimArguments: true, detached: true, stdio: "ignore" },
        );
        child.unref();
      }
      return;
    }
    if (windowsApps.includes(name)) return openWindowsApp(name);
    if (!Object.hasOwn(programs, name)) throw Error("Could not find " + name + ".");
  }
  const target = programs[name]?.[mac ? 0 : 1] || name;
  if (mac) {
    const macAliases = {
      "微信": "WeChat", "qq": "QQ", "网易云音乐": "NeteaseMusic", "网易云": "NeteaseMusic",
      "谷歌浏览器": "Google Chrome", "chrome": "Google Chrome", "edge": "Microsoft Edge",
      "safari": "Safari", "访达": "Finder", "终端": "Terminal", "备忘录": "Notes",
      "日历": "Calendar", "计算器": "Calculator", "系统设置": "System Settings",
      "设置": "System Settings", "steam": "Steam", "vscode": "Visual Studio Code",
      "wps": "wpsoffice", "腾讯视频": "TencentVideo", "哔哩哔哩": "哔哩哔哩",
    };
    const appTarget = macAliases[String(target).toLowerCase()] || target;
    await promisify(execFile)("/usr/bin/open", ["-a", appTarget]);
  }
  else if (target.endsWith(".exe"))
    await new Promise((resolve, reject) => {
      const child = require("node:child_process").spawn(target, [], {
        detached: true,
        stdio: "ignore",
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  else await shell.openExternal(target);
}
// What the bar says while something happens. Never the words being typed.
function doing({ action, text }) {
  if (action === "open")
    return tr("Opening {name}", {
      name: text.replace(/^\w/, (c) => c.toUpperCase()),
    });
  return tr(
    {
      move: "Moving the mouse",
      click: "Clicking",
      double_click: "Clicking",
      right_click: "Clicking",
      type: "Typing",
      press: "Pressing keys",
      scroll: "Scrolling",
      copy_region: "Taking a screenshot",
      record: "Recording",
    }[action] || "Working",
  );
}
// Connections report these steps in English. Anything else is a reply that
// is still being written.
const steps = {
  "Transcribing locally…": "Working",
  "Looking…": "Looking at your screen",
  "Thinking…": "Thinking",
  "Thinking locally…": "Thinking",
  "Checking…": "Checking the result",
  "Connecting to ChatGPT…": "Connecting to ChatGPT",
};
function progress(text) {
  if (text === "Listening…") return ui("listening");
  if (Object.hasOwn(steps, text)) return status(tr(steps[text]));
  ui("answering", text);
}
let executing;
async function act(steps, localOnly = false) {
  validate(steps);
  if (!steps.every((s) => ["label", "line", "box", "wait"].includes(s.action)))
    acted = true;
  return runBatch(steps, localOnly);
}
// A workflow resolves names as the desktop changes. Keep ownership of the
// desktop and the expected pointer for the entire sequence, including waits.
async function runBatch(steps, localOnly, resolveStep) {
  if (executing === epoch || reviewing())
    throw Error("Paused · Another action is pending.");
  const token = (executing = epoch);
  try {
    return await execute(steps, localOnly, resolveStep);
  } finally {
    if (executing === token) executing = undefined;
  }
}
async function keyboardTarget(signal, expected) {
  signal.throwIfAborted();
  let target;
  if (process.platform === "win32") target = driver.active();
  else if (mac) target = await settledWindow(frontWindow, expected, delay);
  else if (driver.keyboardTarget) target = await driver.keyboardTarget(signal);
  else return null;
  signal.throwIfAborted();
  if (!target) throw Error(tr("Paused · The target changed. Ask again."));
  return target;
}
async function execute(steps, localOnly, resolveStep) {
  disarm();
  if (!localOnly) shortcuts.reset();
  const token = epoch;
  const { signal } = guard;
  const bounds = compositor ? await driver.monitor() : primary().bounds;
  let last = await cursor(),
    result = "";
  const check = async (reviewed = false) => {
    if (token !== epoch) throw Error("Cancelled");
    const current = await cursor();
    if (reviewed && !ownPointer) last = current;
    if (token !== epoch) throw Error("Cancelled");
    if (bar && !bar.isDestroyed() && bar.isFocused()) bar.blur();
    if (tookMouse(last, current) || (!(voice && ownPointer) && driver.typing()))
      throw Error("Paused · You took control");
    if (voice && ownPointer && driver.typing()) {
      for (let w = 0; w < 20 && driver.typing(); w++) {
        if (token !== epoch) throw Error("Cancelled");
        await delay(20);
      }
    }
    return current;
  };
  for (const [index, step] of steps.entries()) {
    let s = step;
    if (resolveStep) {
      await check();
      s = await resolveStep(step, check);
      await check();
      if (!s) continue;
      validate([s]);
    }
    const a = s.action;
    if (token !== epoch) throw Error("Cancelled");
    const pointerInput = a.includes("click") || a === "scroll";
    if (!["label", "line", "box", "open", "record"].includes(a)) await check();
    status(doing(s));
    // Approval may move the pointer. Preserve the original destination for
    // model clicks that omitted a position. Explicit built-in commands keep
    // their existing behavior, including the local scroll shortcut.
    if (!localOnly && a.includes("click") && s.x == null) {
      const x = ((last.x - bounds.x) * 1000) / bounds.width,
        y = ((last.y - bounds.y) * 1000) / bounds.height;
      if (!(x >= 0 && y >= 0 && x < 1000 && y < 1000))
        throw Error("Pointer outside the primary display.");
      s = { ...s, x, y };
    }
    // Bind each key step before review. An earlier click may legitimately
    // select a window, but approval must never transfer to another one.
    const target =
      a === "type" || a === "press" ? await keyboardTarget(signal) : null;
    const checkKeys = async () => {
      if (
        target &&
        process.platform !== "win32" &&
        (await keyboardTarget(signal, target)) !== target
      )
        throw Error(tr("Paused · The target changed. Ask again."));
      // A focus lookup can itself await a helper. Check takeover again.
      await check();
      if (process.platform === "win32" && driver.active() !== target)
        throw Error(tr("Paused · The target changed. Ask again."));
    };
    // It arrives while the target is checked, and before any question.
    const shown =
      ownPointer && s.x != null && (a === "move" || pointerInput)
        ? showPointer(s)
        : null;
    const before = localOnly
      ? {}
      : await guard.before(s, check, { requireReview: !!resolveStep });
    if (token !== epoch) throw Error("Cancelled");
    let arrived = false;
    const nextStep = steps[index + 1];
    const nextIsClick = Boolean(
      nextStep &&
        (nextStep.action?.includes("click") ||
          (nextStep.action === "wait" && steps[index + 2]?.action?.includes("click"))),
    );
    const verify = async () => {
      if (localOnly) return;
      if (token !== epoch) throw Error("Cancelled");
      const feedback = await guard.after(s, index < steps.length - 1, {
        arrived,
        settle: true,
        nextIsClick,
      });
      if (feedback) result = [result, feedback].filter(Boolean).join(" ");
    };
    if (before.pressed) {
      tapPointer();
      await delay(10);
      await verify();
      if (guard.unverified) break;
      continue;
    }
    if (["label", "box", "line"].includes(a)) {
      mark(s);
      continue;
    }
    if (a === "copy_region") {
      const data = await media("crop", s);
      await check();
      const prefix = "data:image/png;base64,";
      if (!data.startsWith(prefix)) throw Error("Expected a PNG screenshot");
      const image = new Blob(
        [Buffer.from(data.slice(prefix.length), "base64")],
        {
          type: "image/png",
        },
      );
      await clipboard.write([new ClipboardItem({ "image/png": image })]);
      result = localOnly ? tr("Screenshot copied") : "Screenshot copied";
      continue;
    }
    if (a === "record") {
      ui("record", s.seconds);
      const data = await media("record", s.seconds);
      if (token !== epoch) return;
      const file = path.join(
        app.getPath("videos"),
        "Opensky-" + Date.now() + ".webm",
      );
      await fs.promises.writeFile(file, Buffer.from(data));
      result = localOnly
        ? tr(mac ? "Saved to Movies" : "Saved to Videos")
        : "Saved " + path.basename(file);
      continue;
    }
    if (a === "open") {
      await openProgram(s.text);
      if (!localOnly) await delay(20);
      await verify();
      if (guard.unverified) break;
      continue;
    }
    if (a === "wait") {
      await delay(150);
      continue;
    }
    if (a === "drag" && s.x != null && s.y != null && s.to_x != null && s.to_y != null) {
      if (mac && !systemPreferences.isTrustedAccessibilityClient(false))
        throw Error("Allow Accessibility in Settings to control apps.");
      const fromDip = {
        x: bounds.x + Math.min(bounds.width - 1, Math.round((s.x * bounds.width) / 1000)),
        y: bounds.y + Math.min(bounds.height - 1, Math.round((s.y * bounds.height) / 1000)),
      };
      const toDip = {
        x: bounds.x + Math.min(bounds.width - 1, Math.round((s.to_x * bounds.width) / 1000)),
        y: bounds.y + Math.min(bounds.height - 1, Math.round((s.to_y * bounds.height) / 1000)),
      };
      const fromPt = compositor ? fromDip : screen.dipToScreenPoint(fromDip);
      const toPt = compositor ? toDip : screen.dipToScreenPoint(toDip);
      if (typeof driver.drag === "function") {
        await driver.drag(fromPt, toPt, 14);
      } else {
        await driver.move(fromPt);
        await driver.move(toPt);
      }
      last = toDip;
      continue;
    }
    if (mac && !systemPreferences.isTrustedAccessibilityClient(false))
      throw Error("Allow Accessibility in Settings to control apps.");
    const p = s.x != null &&
      (a === "move" || pointerInput) && {
        x:
          bounds.x +
          Math.min(bounds.width - 1, Math.round((s.x * bounds.width) / 1000)),
        y:
          bounds.y +
          Math.min(bounds.height - 1, Math.round((s.y * bounds.height) / 1000)),
      };
    if (ownPointer && (a === "move" || pointerInput)) {
      // Without a place, it means where the person is pointing.
      const at = p || (await check());
      if (p) last = p;
      await shown;
      await check();
      if (pointerInput && visibility.park(at)) await delay(45);
      if (a.includes("click") && !localOnly) await guard.recheck(before, s);
      const send = (place) => {
        if (a === "scroll") return driver.scroll(s.dy);
        tapPointer();
        return driver.click(
          place,
          a === "right_click" ? "right" : "left",
          a === "double_click" ? 2 : 1,
          a === "click" ? s.hold_ms || 0 : 0,
        );
      };
      if (p && pointerInput) {
        await pointer.borrow(at, check, send);
        arrived = true;
      } else {
        await pointer.free(check);
        // Hovering only works while the real pointer stays there.
        if (pointerInput) await send(pointer.toScreen(at));
        else await driver.move(pointer.toScreen(at));
      }
    } else if (p) {
      const start = last;
      const frames = config.slow ? 16 : 1;
      for (let i = 1; i <= frames; i++) {
        await check();
        last = {
          x: Math.round(start.x + ((p.x - start.x) * i) / frames),
          y: Math.round(start.y + ((p.y - start.y) * i) / frames),
        };
        await driver.move(compositor ? last : screen.dipToScreenPoint(last));
        if (frames > 1) await delay(12);
      }
      if (a.includes("click")) await check();
    }
    if (!ownPointer && pointerInput) {
      if (visibility.park(last)) {
        await delay(35);
        await check();
      }
      if (a.includes("click")) {
        if (!localOnly) {
          await guard.recheck(before, s);
          await check();
        }
        await driver.click(
          compositor ? last : screen.dipToScreenPoint(last),
          a === "right_click" ? "right" : "left",
          a === "double_click" ? 2 : 1,
          a === "click" ? s.hold_ms || 0 : 0,
        );
      }
      if (a === "scroll") {
        await check();
        await driver.scroll(s.dy);
      }
    }
    if (a === "press") {
      await checkKeys();
      // Otherwise our global stop shortcut intercepts Escape before it
      // reaches the active app (e.g. leaving a text box in Excalidraw).
      const sendEscape =
        s.text.trim().toLowerCase() === "escape" &&
        globalShortcut.isRegistered("Escape");
      if (sendEscape) globalShortcut.unregister("Escape");
      try {
        await driver.press(s.text, signal);
      } finally {
        if (sendEscape && token === epoch && (busy || voice)) watchEscape();
      }
    }
    if (a === "type" && driver.gnome && !(await driver.typable(s.text)))
      // Terminals paste from the selection, other apps from the clipboard.
      await paste(s.text, {
        places: [clipboard, clipboard.selection],
        ClipboardItem,
        signal,
        beforeSend: async () => {
          await delay(60);
          await checkKeys();
        },
        send: async () => {
          await driver.paste();
          await delay(250);
        },
      });
    else if (a === "type" && process.platform === "win32")
      await typeWindowsText(
        s.text,
        driver,
        check,
        (ms) => {
          if (!localOnly && token === epoch) live?.typingPause?.(ms);
          return delay(ms);
        },
        target,
      );
    else if (a === "type") {
      for (const chunk of linux && !driver.gnome
        ? [s.text]
        : s.text.match(/.{1,60}/gsu)) {
        await checkKeys();
        await driver.type(chunk, signal);
        await delay(12);
      }
    }
    if (a === "type") guard.wrote(s.text);
    if (!localOnly) await delay(config.slow ? 220 : 18);
    await verify();
    if (guard.unverified) break;
  }
  return result;
}
// The model ChatGPT picked when nobody chose one.
let chosen = "";
function configured() {
  return Boolean(config.provider || availableKey(config, providerEnv));
}
function connect() {
  if (waylandOnly) throw Error(tr(localOnlyMessage));
  if (!configured())
    throw Error(
      tr(
        "Choose a connection in Settings and save before sharing your screen.",
      ),
    );
  clearTimeout(idleTimer);
  if (live) return live;
  const mode = provider();
  const key = apiKey();
  if (slots[mode] && mode !== "custom" && !key)
    throw Error("Check your " + serviceName(mode) + " API key.");
  const Client = {
    chatgpt: Subscription,
    openai: OpenAI,
    google: Google,
    api: Live,
    gemini: Gemini,
    routerlive: Gemini,
    here: LocalVision,
    ollama: LocalVision,
    studio: LocalVision,
    minicpm: MiniCPM,
    openrouter: config.routerAudio ? OpenRouter : OpenRouterText,
    trustedrouter: TrustedRouter,
    vercel: Vercel,
    deepseek: DeepSeek,
    custom: CustomGateway,
  }[mode];
  let settled;
  function prepare() {
    handBack();
    if (!reviewing()) {
      if (process.platform !== "win32" && visibility.park()) settled = delay(25);
      presence?.setToolTip(voice ? listeningTip() : tr("Opensky · Working"));
    }
  }
  return (live = new Client(key, {
    prepare,
    tr: trace,
    provider: mode,
    model: modelSettings(config, providerEnv)[mode],
    ...(mode === "custom" ? { baseUrl: config.customBaseUrl } : {}),
    ...(mode === "here" ? { server: () => onDevice.start() } : {}),
    speed: config.speed,
    selected: (model) => {
      chosen = model;
      refreshSettings();
    },
    audioEnabled: !!config.routerAudio,
    localVoice: mode === "chatgpt" && !!config.localVoice,
    language: languageCode(config.language),
    preferences: [
      languageInstructions(config.language),
      playground.persona().prompt,
      builtinRules(config.language, process.platform === "win32" ? installedAppSummary(45) : ""),
      config.preferences,
    ]
      .filter(Boolean)
      .join("\n"),
    cancel,
    shortcuts,
    workflow: (text) => {
      request = text;
      acted = false;
      const skillPromise = tryLingyuSkillOrCompound(text);
      if (skillPromise) return skillPromise;
      return isWorkflow(text) ? runWorkflow(text, true) : undefined;
    },
    fastSemantic: (text) => trySemanticDirect(text),
    fastOcrClick: (text) => tryDirectOcrClick(text),
    preScanSemantic: () => semanticRadar.preScan(),
    semanticScan: (force = false) => semanticRadar.scan(force),
    semanticMap: async (force = false, maxWaitMs = 45) => {
      // Never block cloud requests on slow UIA trees: race live scan against tight 45ms budget
      const scanPromise = semanticRadar.scan(force, 1800).then((snap) => formatSemanticMapForLLM(snap)).catch(() => "");
      if (!maxWaitMs) return scanPromise;
      return Promise.race([
        scanPromise,
        new Promise((r) => setTimeout(() => r(""), maxWaitMs)),
      ]);
    },
    semanticAnchorAt: (nx, ny) => semanticRadar.anchorAt(nx, ny),
    frameDelta: (prevUrl, curUrl) => {
      const a = frameSignatures.get(prevUrl);
      const b = frameSignatures.get(curUrl);
      return a && b ? compareFrameSignatures(a, b) : null;
    },
    magneticSnap: (steps) => {
      // Zero-latency (0.02ms) post-LLM magnetic bullseye snap using already-cached live UIA controls
      if (!semanticRadar._cachedSnap || Date.now() - semanticRadar._cachedAt > 2500) return steps;
      return snapStepsToSemantic(steps, semanticRadar._cachedSnap);
    },
    longTask: longTaskManager,
    recordWorkflowAction: (steps) => workflowStore.recordAction(steps),
    observe: (frame, share = true) =>
      guard.observe(frame, share && config.shareControls === true),
    point: (text) => guard.point(text, config.language),
    partial: (text) => ui("partial", text),
    recall: (text, url) => (actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).match(text, url),
    hintCoords: (text) => (actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).hintCoords(text),
    cardSlots: () => lastCardSlots,
    remember: (text, step, url) => (guard.unverified || guard.unverifiedClick) ? false : (actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).remember(text, step, url),
    clearMemory: () => {
      (actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).clear();
      (sequenceCache ??= new SequenceCache(path.join(app.getPath("userData"), "sequence-cache.json"), actionCache)).clear();
    },
    hasSequence: (text) => sequenceCache?.hasKey(text) ?? false,
    matchSequence: (text, url, semSnap) => (sequenceCache ??= new SequenceCache(path.join(app.getPath("userData"), "sequence-cache.json"), actionCache)).match(text, url, semSnap),
    verifySeqStep: (step, url, semSnap) => sequenceCache?.verifyStep(step, url, semSnap) ?? false,
    rememberSequence: (text, steps) => (guard.unverified || guard.unverifiedClick) ? false : sequenceCache?.remember(text, steps),
    reportSequence: (key, ok) => sequenceCache?.report(key, ok),
    isUnverified: () => !!(guard.unverified || guard.unverifiedClick),
    focusWindow: (q) => driver.focusWindow?.(q) || null,
    listMinimized: () => driver.listMinimizedWindows?.() || [],
    detectGame: (text) => {
      const prof = detectActiveGame(driver.activeTitle?.() || "", text);
      activeGameRef = prof;
      return prof;
    },
    probeBilliardsOnScreen: async (frameUrl = "") => {
      try {
        let raw = null;
        if (typeof frameUrl === "string" && frameUrl.startsWith("data:image/")) {
          const img = nativeImage.createFromDataURL(frameUrl);
          const sz = img.getSize();
          if (sz.width > 0 && sz.height > 0) raw = { bitmap: img.toBitmap(), width: sz.width, height: sz.height };
        }
        if (!raw?.bitmap) raw = await captureRawBitmapForVision(2560);
        if (!raw?.bitmap || !raw.width || !raw.height) return null;
        const learner = getBilliardsLearner();
        const analysis = analyzeBilliardsFrame(raw.bitmap, raw.width, raw.height, {}, learner.getCalibration());
        if (!analysis || !analysis.table || (analysis.targets?.length || 0) < 2) return null;
        const prof = getGameProfileById("billiards", driver.activeTitle?.() || "2D桌球", true);
        activeGameRef = prof;
        const title = driver.activeTitle?.() || "2D桌球";
        const snooker = isSnookerFrame(analysis.targets, title, analysis.redPack);
        learner.observeFrame(analysis, raw.width, raw.height, title, snooker);
        const telemetry = formatBilliardsTelemetryForLLM(
          analysis,
          raw.width,
          raw.height,
          title,
          learner.getTelemetryContext(analysis.targets, snooker),
        );
        try {
          const diagPath = path.join(app.getPath("userData"), "billiards-live-diag.jsonl");
          let lines = fs.existsSync(diagPath) ? fs.readFileSync(diagPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-29) : [];
          lines.push(JSON.stringify({
            at: new Date().toISOString(),
            status: "OK",
            source: frameUrl ? "visual_probe_url" : "visual_probe_gdi",
            title,
            rawSize: `${raw.width}x${raw.height}`,
            snooker,
            table: { tw: analysis.table.tw, th: analysis.table.th },
            cue: analysis.cue ? { x: analysis.cue.x, y: analysis.cue.y } : null,
            targets: analysis.targets.length,
            shots: analysis.shots.length,
            topShot: analysis.shots[0] ? { color: analysis.shots[0].target.color, pocket: analysis.shots[0].pocket.name, prob: analysis.shots[0].probability, pv: analysis.shots[0].physicsVerified, aim: analysis.shots[0].aimNorm } : null,
          }));
          fs.writeFileSync(diagPath, lines.join("\n") + "\n", "utf8");
        } catch {}
        return { profile: prof, telemetry };
      } catch {
        return null;
      }
    },
    formatGameDirective,
    gameLearnStart: (profile) => {
      if (!profile) return "";
      activeGameRef = profile;
      return getGameLearner().formatForLLM(driver.activeTitle?.() || profile.windowTitle || "", profile);
    },
    gameLearnStep: (profile, outcome) => {
      if (!profile) return "";
      return getGameLearner().observeOutcome(driver.activeTitle?.() || profile.windowTitle || "", profile, outcome || {});
    },
    gameLearnFinish: (profile) => {
      if (!profile) return;
      getGameLearner().observeOutcome(driver.activeTitle?.() || profile.windowTitle || "", profile, { finished: true });
      activeGameRef = null;
    },
    billiardsTelemetry: async (frameUrl = "") => {
      const diagPath = path.join(app.getPath("userData"), "billiards-live-diag.jsonl");
      const writeDiag = (obj) => {
        try {
          const line = JSON.stringify({ at: new Date().toISOString(), ...obj });
          let lines = [];
          if (fs.existsSync(diagPath)) {
            lines = fs.readFileSync(diagPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-29);
          }
          lines.push(line);
          fs.writeFileSync(diagPath, lines.join("\n") + "\n", "utf8");
        } catch {}
      };
      try {
        let raw = null;
        let capSrc = "gdi_4k";
        // Prefer native 4K 1:1 physical pixels (R=15.7px, 8x sharper aiming!) when on Windows; fall back to frame_url
        if (process.platform === "win32" && typeof driver.capture === "function") {
          try {
            const full = driver.capture(0);
            if (full?.bitmap && full.width >= 1600) {
              raw = full;
            }
          } catch {}
        }
        const learner = getBilliardsLearner();
        let analysis = raw ? analyzeBilliardsFrame(raw.bitmap, raw.width, raw.height, {}, learner.getCalibration()) : null;
        if (!analysis && typeof frameUrl === "string" && frameUrl.startsWith("data:image/")) {
          const img = nativeImage.createFromDataURL(frameUrl);
          const sz = img.getSize();
          if (sz.width > 0 && sz.height > 0) {
            raw = { bitmap: img.toBitmap(), width: sz.width, height: sz.height };
            capSrc = "frame_url";
            analysis = analyzeBilliardsFrame(raw.bitmap, raw.width, raw.height, {}, learner.getCalibration());
          }
        }
        if (!raw?.bitmap || !raw.width || !raw.height) {
          writeDiag({ status: "NO_RAW_BITMAP", capSrc });
          return "";
        }
        const title = driver.activeTitle?.() || "";
        if (!analysis) {
          writeDiag({ status: "NO_TABLE_DETECTED", capSrc, title, rawSize: `${raw.width}x${raw.height}` });
          return "";
        }
        const snooker = isSnookerFrame(analysis.targets, title, analysis.redPack);
        const iconColor = snooker ? detectTargetBallIcon(raw.bitmap, raw.width, raw.height, analysis.table) : null;
        if (snooker && iconColor === "red") learner.snookerPhase = "red";
        else if (snooker && iconColor && iconColor !== "red" && analysis.targets.some((b) => b.color === "red")) {
          learner.snookerPhase = "color";
        }
        learner.observeFrame(analysis, raw.width, raw.height, title, snooker);
        writeDiag({
          status: "OK",
          source: capSrc,
          title,
          rawSize: `${raw.width}x${raw.height}`,
          snooker,
          iconColor,
          phase: learner.snookerPhase,
          table: { tw: analysis.table.tw, th: analysis.table.th },
          cue: analysis.cue ? { x: analysis.cue.x, y: analysis.cue.y } : null,
          targets: analysis.targets.length,
          shots: analysis.shots.length,
          topShot: analysis.shots[0] ? { color: analysis.shots[0].target.color, pocket: analysis.shots[0].pocket.name, prob: analysis.shots[0].probability, pv: analysis.shots[0].physicsVerified, aim: analysis.shots[0].aimNorm } : null,
        });
        return formatBilliardsTelemetryForLLM(
          analysis,
          raw.width,
          raw.height,
          title,
          learner.getTelemetryContext(analysis.targets, snooker),
        );
      } catch (e) {
        writeDiag({ status: "ERROR", error: String(e?.message || e) });
        return "";
      }
    },
    numbers: (text) => {
      const command = numberCommand(text, numbers.active, config.language);
      if (command !== undefined) return navigate(command);
      numbers.clear();
    },
    act: (steps, localOnly) => {
      semanticRadar.invalidate();
      let execSteps = steps;
      // Hard 1px Physics-Engine Snap for QQ 2D Billiards/Snooker:
      // Eliminates LLM eye-balling & coordinate drift on both D-zone placement and hold_ms strikes!
      if (activeGameRef?.id === "billiards" && billiardsLearner?.lastSnapshot?.analysis?.table && Array.isArray(steps)) {
        const snap = billiardsLearner.lastSnapshot;
        const { analysis, width, height, snooker } = snap;
        const t = analysis.table;
        const tx0 = (t.x0 / width) * 1000, tx1 = (t.x1 / width) * 1000;
        const ty0 = (t.y0 / height) * 1000, ty1 = (t.y1 / height) * 1000;
        const inTable = (s) =>
          s && Number.isFinite(s.x) && Number.isFinite(s.y) &&
          s.x >= tx0 - 15 && s.x <= tx1 + 15 && s.y >= ty0 - 15 && s.y <= ty1 + 15;
        const cal = billiardsLearner.getCalibration();
        const ctx = billiardsLearner.getTelemetryContext(analysis.targets, snooker);
        const reqColor = snooker ? (ctx.snookerReq?.requiredColor || "red") : null;
        const legalShots = (analysis.shots || []).filter((sh) => {
          if (!snooker) return true;
          if (reqColor === "red") return sh.target.color === "red";
          if (reqColor === "color_any") return sh.target.color !== "red";
          return sh.target.color === reqColor;
        });
        const verifiedLegal = legalShots.filter(
          (sh) =>
            sh.physicsVerified &&
            (sh.bankWall === "开球" || (sh.cutAngleDeg <= 36 && (sh.robustMargin || 0) >= 4)),
        );
        let bestShot = verifiedLegal[0] || null;
        // CRITICAL: In Snooker, NEVER attack impossible >36° thin cuts or illegal colors! Play legal safety touch instead!
        if (!bestShot && snooker && analysis.cue) {
          bestShot = computeSafetyShot(t, analysis.cue, analysis.targets, analysis.radius, reqColor, width, height);
        }
        if (!bestShot) {
          bestShot = legalShots.find((sh) => sh.physicsVerified) || legalShots[0] || (!snooker ? (analysis.shots || [])[0] : null) || null;
        }

        execSteps = [];
        for (const s of steps) {
          if (!s || s.action !== "click" || !inTable(s)) {
            execSteps.push(s);
            continue;
          }
          // 1. D-Zone / Ball-in-Hand placement snap when cue ball is not yet on the table:
          // Expand into 3-step [move, wait, click] so QQ 2D Billiards moves the white ball into the D-zone before dropping!
          if (!analysis.cue && !s.hold_ms) {
            const place = solveBestCuePlacement(t, analysis.targets, analysis.radius, width, height, {
              snookerD: snooker,
              color: snooker ? "red" : null,
            });
            if (place) {
              execSteps.push(
                { action: "move", x: place.placeNorm.x, y: place.placeNorm.y, effect: "none" },
                { action: "wait", effect: "none" },
                { ...s, x: place.placeNorm.x, y: place.placeNorm.y },
              );
              continue;
            }
          }
          // 2. Strike snap: snap any hold_ms strike inside the table to the exact 1px physics-verified LEGAL shot!
          if (Number(s.hold_ms || 0) >= 80 && bestShot) {
            const actCfg = computeShootAction(bestShot, t, width, height, "auto", cal);
            execSteps.push({ ...s, x: actCfg.shootHold.x, y: actCfg.shootHold.y, hold_ms: actCfg.holdMs });
            continue;
          }
          execSteps.push(s);
        }
      }
      billiardsLearner?.recordExecutedShot(execSteps);
      if (activeGameRef) {
        gameLearner?.recordAction(driver.activeTitle?.() || activeGameRef.windowTitle || "", activeGameRef, execSteps);
      }
      return act(execSteps, !!localOnly && !execSteps.some((s) => needsReview(s)));
    },
    // After doing something, a few words are enough. An answer stays open.
    done: (message) =>
      message.startsWith("Paused · ")
        ? (voice ? finish(tr(message), "paused") : stop(message))
        : finish(
            tr(message),
            acted && message.length <= 48 && !/[\n?]/.test(message)
              ? "done"
              : "reply",
          ),
    missed: () => finish(tr("Didn’t catch that. Try again?"), "missed"),
    preview: () => visibility?.restore(),
    error: (message) => {
      if (voice && live && !live.closed && message && !/disconnected|stopped|launch|Sign in|microphone|couldn’t see|timed out/i.test(message)) {
        finish(tr(message), "paused");
        return;
      }
      stop(message);
    },
    status: (text) => {
      busy = true;
      ui("busy", true);
      watchEscape();
      progress(text);
    },
    frame: async (background = false, hd = false) => {
      const token = epoch;
      // Keep the sharing indicator and Stop button visible between commands.
      if (background !== true) prepare();
      await settled;
      if (token !== epoch || reviewing()) return "";
      const count = reviewCount();
      const frame =
        (!hd && background !== true && guard.takeFrame()) ||
        (await media(hd && (winGdi || mac) ? "frame_hd" : "frame"));
      return token === epoch && count === reviewCount() && !reviewing()
        ? frame
        : "";
    },
    arm,
  }));
}
ipcMain.handle("settings", settings);
ipcMain.handle("memoryStats", () =>
  ({
    ...(actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).stats(),
    ...(sequenceCache?.stats() || { sequences: 0 }),
    telemetry: skillStore.telemetry(),
    skills: skillStore.list(),
    voiceprintOn: config.voiceprintEnabled === true && voiceprint.enrolled(),
    playground: playground.summary(),
    watcher: screenWatcher?.status() || null,
    mcpServers: mcpBridge.configuredServers().length,
  }),
);
handle("watcherStop", () => {
  const stopped = screenWatcher?.stop("manual") || false;
  return { ok: true, stopped };
});

function broadcastPet(snap) {
  const s = snap || catSanctuary.snapshot();
  if (petOverlayWin && !petOverlayWin.isDestroyed()) petOverlayWin.webContents.send("pet:update", s);
  if (petSanctuaryWin && !petSanctuaryWin.isDestroyed()) petSanctuaryWin.webContents.send("pet:update", s);
  if (petRunesWin && !petRunesWin.isDestroyed()) petRunesWin.webContents.send("pet:update", s);
}

let _lastPetCheerAt = 0;
function cheerPet(msg, zeroToken = false) {
  const now = Date.now();
  if (now - _lastPetCheerAt < 3000) return;
  _lastPetCheerAt = now;
  const gain = catSanctuary.onLingyuVoiceUsed(zeroToken);
  if (petOverlayWin && !petOverlayWin.isDestroyed()) {
    const tip = msg || `⚡共振 +${gain.fishGain}🐟 +${gain.spiritGain}⚡${gain.bonusDrop} (打工-15s)`;
    petOverlayWin.webContents.send("pet:cheer", tip);
  }
  broadcastPet();
}

function applyOverlayBounds(mode) {
  if (!petOverlayWin || petOverlayWin.isDestroyed()) return;
  const area = screen.getPrimaryDisplay().workArea;
  if (mode === "single") {
    petOverlayWin.setBounds({
      width: 200,
      height: 210,
      x: area.x + area.width - 220,
      y: area.y + area.height - 222,
    });
  } else {
    petOverlayWin.setBounds({
      width: 584,
      height: 106,
      x: area.x + area.width - 600,
      y: area.y + area.height - 114,
    });
  }
}

function openPetOverlay() {
  if (waylandOnly) return;
  const mode = catSanctuary.state.roguelike?.overlayMode || "taskbar";
  if (petOverlayWin && !petOverlayWin.isDestroyed()) {
    applyOverlayBounds(mode);
    petOverlayWin.showInactive();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const isSingle = mode === "single";
  petOverlayWin = new BrowserWindow({
    width: isSingle ? 200 : 584,
    height: isSingle ? 210 : 106,
    x: area.x + area.width - (isSingle ? 220 : 600),
    y: area.y + area.height - (isSingle ? 222 : 114),
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, "pet-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  petOverlayWin.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
  petOverlayWin.loadFile(path.join(__dirname, "pet-overlay.html"));
  petOverlayWin.on("closed", () => { petOverlayWin = null; });
}

function openPetSanctuary(tab = "care") {
  if (waylandOnly) return;
  if (petSanctuaryWin && !petSanctuaryWin.isDestroyed()) {
    petSanctuaryWin.show();
    petSanctuaryWin.focus();
    petSanctuaryWin.webContents.send("pet:tab", tab);
    broadcastPet();
    return;
  }
  petSanctuaryWin = new BrowserWindow({
    width: 960,
    height: 700,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "pet-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  petSanctuaryWin.loadFile(path.join(__dirname, "pet-sanctuary.html"));
  petSanctuaryWin.once("ready-to-show", () => {
    if (!petSanctuaryWin || petSanctuaryWin.isDestroyed()) return;
    petSanctuaryWin.show();
    petSanctuaryWin.webContents.send("pet:tab", tab);
  });
  petSanctuaryWin.on("closed", () => { petSanctuaryWin = null; });
}

let petRunesWin = null;
function openPetRunes() {
  if (waylandOnly) return;
  if (petRunesWin && !petRunesWin.isDestroyed()) {
    petRunesWin.show();
    petRunesWin.focus();
    broadcastPet();
    return;
  }
  petRunesWin = new BrowserWindow({
    width: 1120,
    height: 700,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "pet-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  petRunesWin.loadFile(path.join(__dirname, "pet-runes.html"));
  petRunesWin.once("ready-to-show", () => {
    if (!petRunesWin || petRunesWin.isDestroyed()) return;
    petRunesWin.show();
    broadcastPet();
  });
  petRunesWin.on("closed", () => { petRunesWin = null; });
}

handle("openPet", (tab = "care") => {
  openPetSanctuary(tab);
  return { ok: true };
});
if (!waylandOnly) {
  ipcMain.handle("pet:state", () => catSanctuary.snapshot());
  ipcMain.handle("pet:selectCat", (_, id) => { const s = catSanctuary.selectCat(id); broadcastPet(s); return s; });
  ipcMain.handle("pet:care", (_, actName, itemId) => { const r = catSanctuary.care(actName, itemId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:buyItem", (_, itemId, qty) => { const r = catSanctuary.buyItem(itemId, qty); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:pullGacha", (_, banner, count) => { const r = catSanctuary.pullGacha(banner, count); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:equipGear", (_, catId, uid) => { const r = catSanctuary.equipGear(catId, uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:enhanceGear", (_, uid) => { const r = catSanctuary.enhanceGear(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:startJob", (_, jobId, catId) => { const r = catSanctuary.startJob(jobId, catId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:claimJobs", () => { const r = catSanctuary.claimJobs(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:startBattle", (_, opts) => { const b = catSanctuary.startBattle(opts); broadcastPet(); return b; });
  ipcMain.handle("pet:battleAction", (_, actName) => { const b = catSanctuary.battleAction(actName); broadcastPet(); return b; });
  ipcMain.handle("pet:claimQuest", (_, qid) => { const r = catSanctuary.claimQuest(qid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:ascendCat", (_, catId) => { const r = catSanctuary.ascendCat(catId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:claimCheckIn", () => { const r = catSanctuary.claimCheckIn(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:claimActivity", (_, pts) => { const r = catSanctuary.claimActivityChest(pts); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:buyStardust", (_, itemId) => { const r = catSanctuary.buyStardustItem(itemId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:redeemCode", (_, code) => { const r = catSanctuary.redeemCode(code); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:claimMilestone", (_, count) => { const r = catSanctuary.claimVoiceMilestone(count); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlWaveClear", (_, opts) => { const r = catSanctuary.roguelikeWaveClear(opts || {}); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSelectMap", (_, mapId, playMode) => { const r = catSanctuary.roguelikeSelectMap(mapId, playMode); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSelectStage", (_, ch, st, playMode) => { const r = catSanctuary.roguelikeSelectStage(ch, st, playMode); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlToggleAuto", (_, enabled) => { const r = catSanctuary.roguelikeToggleAutoAdvance(enabled); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlOpenChest", (_, tierId, count) => { const r = catSanctuary.roguelikeOpenChest(tierId, count); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlEquipHeroGear", (_, heroId, uid) => { const r = catSanctuary.roguelikeEquipHeroGear(heroId, uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlUnequipHeroGear", (_, uid) => { const r = catSanctuary.roguelikeUnequipHeroGear(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlEnhanceGear", (_, uid) => { const r = catSanctuary.roguelikeEnhanceGear(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlReforgeGear", (_, uid) => { const r = catSanctuary.roguelikeReforgeGear(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlToggleLockGear", (_, uid) => { const r = catSanctuary.roguelikeToggleLockGear(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlAutoEquip", (_, heroId) => { const r = catSanctuary.roguelikeAutoEquip(heroId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlAutoEquipSquad", () => { const r = catSanctuary.roguelikeAutoEquipSquad(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlDismantleSingle", (_, uid) => { const r = catSanctuary.roguelikeDismantleSingle(uid); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlDismantleLow", (_, maxIdx) => { const r = catSanctuary.roguelikeDismantleLow(maxIdx); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSetHeroSquad", (_, ids) => { const r = catSanctuary.roguelikeSetHeroSquad(ids); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlPickRelic", (_, id) => { const r = catSanctuary.roguelikePickRelic(id); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSetSquad", (_, ids) => { const r = catSanctuary.roguelikeSetSquad(ids); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlUpgradeRune", (_, id, count) => { const r = catSanctuary.roguelikeUpgradeRune(id, count || 1); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlResetRunes", () => { const r = catSanctuary.roguelikeResetRunes(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSavePreset", (_, slot) => { const r = catSanctuary.roguelikeSavePreset(slot); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlLoadPreset", (_, slot) => { const r = catSanctuary.roguelikeLoadPreset(slot); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlApplyBuild", (_, buildKey) => { const r = catSanctuary.roguelikeApplyRecommendedBuild(buildKey); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlToggleSpeed", () => { const r = catSanctuary.roguelikeToggleSpeed(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlClaimAchievement", (_, achId) => { const r = catSanctuary.roguelikeClaimAchievement(achId); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlToggleSound", () => { const r = catSanctuary.roguelikeToggleSound(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlToggleBgm", () => { const r = catSanctuary.roguelikeToggleBgm(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlMiniOverclock", () => { const s = catSanctuary.roguelikeTriggerMiniOverclock(); broadcastPet(s); return s; });
  ipcMain.handle("pet:rlResetRun", () => { const r = catSanctuary.roguelikeResetRun(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlClaimOffline", () => { const r = catSanctuary.roguelikeClaimOffline(); broadcastPet(r.snapshot); return r; });
  ipcMain.handle("pet:rlSetMode", (_, mode) => {
    const s = catSanctuary.roguelikeSetOverlayMode(mode);
    applyOverlayBounds(mode);
    broadcastPet(s);
    return s;
  });
  ipcMain.handle("pet:openSanctuary", (_, tab) => { openPetSanctuary(tab); return { ok: true }; });
  ipcMain.handle("pet:closeSanctuary", () => { petSanctuaryWin?.close(); return { ok: true }; });
  ipcMain.handle("pet:openRunes", () => { openPetRunes(); return { ok: true }; });
  ipcMain.handle("pet:closeRunes", () => { petRunesWin?.close(); return { ok: true }; });
  ipcMain.handle("pet:toggleDesktop", () => {
    catSanctuary.state.desktopVisible = !catSanctuary.state.desktopVisible;
    catSanctuary.save();
    if (catSanctuary.state.desktopVisible) openPetOverlay();
    else petOverlayWin?.close();
    const s = catSanctuary.snapshot();
    broadcastPet(s);
    return { snapshot: s, message: catSanctuary.state.desktopVisible ? "桌面小猫已召唤！" : "桌面小猫已收起休息" };
  });
  ipcMain.on("pet:dragMove", (_, dx, dy) => {
    if (!petOverlayWin || petOverlayWin.isDestroyed()) return;
    const b = petOverlayWin.getBounds();
    petOverlayWin.setPosition(b.x + Math.round(dx), b.y + Math.round(dy));
  });
}
handle("personaSet", (id) => {
  const p = playground.setPersona(id);
  if (!p) throw Error("未找到该人格");
  if (!voice && !busy) { live?.close(); live = null; }
  return { ok: true, persona: p, playground: playground.summary() };
});
handle("timersCancel", () => {
  const n = playground.cancelAllTimers();
  return { ok: true, cancelled: n, playground: playground.summary() };
});
handle("skillList", () => ({ skills: skillStore.list(), telemetry: skillStore.telemetry() }));
handle("skillRun", async (nameOrId) => {
  const found = skillStore.list().find((s) => s.id === nameOrId || s.name === nameOrId);
  if (!found) throw Error("未找到该技能");
  const msg = await executeLingyuSkill(found);
  finish(msg, "done");
  return { ok: true, message: msg, telemetry: skillStore.telemetry() };
});
handle("skillDelete", (nameOrId) => {
  skillStore.remove(nameOrId);
  return { skills: skillStore.list(), telemetry: skillStore.telemetry() };
});
handle("skillExport", () => {
  const pack = skillStore.exportPack();
  clipboard.writeText(pack);
  return { ok: true, count: skillStore.list().length };
});
handle("skillImport", () => {
  const text = clipboard.readText();
  const res = skillStore.importPack(text);
  return { ok: true, ...res, skills: skillStore.list(), telemetry: skillStore.telemetry() };
});
ipcMain.handle("memoryClear", () => {
  (actionCache ??= new ActionCache(path.join(app.getPath("userData"), "action-cache.json"))).clear();
  sequenceCache?.clear();
  return { commands: 0, variants: 0, items: [], sequences: 0 };
});
let _dockEdge = "top";
ipcMain.handle("dock", () => {
  if (!bar || bar.isDestroyed()) return _dockEdge;
  const wa = screen.getDisplayMatching(bar.getBounds()).workArea;
  const b = bar.getBounds();
  _dockEdge = _dockEdge === "top" ? "bottom" : "top";
  const x = Math.round(wa.x + (wa.width - b.width) / 2);
  const y = _dockEdge === "top" ? wa.y + 10 : wa.y + wa.height - b.height - 14;
  bar.setPosition(x, y, true);
  return _dockEdge;
});
const links = {
  openai: "https://platform.openai.com/api-keys",
  google: "https://aistudio.google.com/apikey",
  openrouter: "https://openrouter.ai/settings/keys",
  vercel:
    "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys",
  deepseek: "https://platform.deepseek.com/api_keys",
  trustedrouter: "https://trustedrouter.com/console/api-keys",
  voiceGuide: "https://github.com/saadkamal/opensky/blob/main/docs/linux.md",
};
handle("getKey", (id) => {
  if (Object.hasOwn(links, id)) return shell.openExternal(links[id]);
});
ipcMain.on("resize", (event, width, height) => {
  if (
    !bar ||
    bar.isDestroyed() ||
    event.sender !== bar.webContents ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    return;
  position({ width, height });
});
ipcMain.on("stop", (event, reason) => {
  if (setup?.trial) return setup.failedTrial();
  if (event.sender === bar?.webContents && reason === "microphone")
    return stop("Voice stopped. Check your microphone and try again.");
  stop();
});
ipcMain.on("quit", (event) => {
  if (event.sender === bar?.webContents) app.quit();
});
ipcMain.on("hide", () => {
  stop();
  if (!bar.isDestroyed()) bar.hide();
});
let _lastTypedAt = 0;
ipcMain.on("audio", (_, bytes) => {
  if (setup?.trial) return setup.audio(bytes);
  if (!voice) return;
  if (driver.typing?.()) {
    _lastTypedAt = Date.now();
    if (live?.speech?.active && (live.speech.voicedBlocks || 0) < 5) live.speech.reset();
    return;
  }
  if (Date.now() - _lastTypedAt < 220) return;
  // While a question is open, nothing said reaches the AI.
  if (reviewing()) answer?.audio(bytes);
  else live?.audio(bytes);
});
ipcMain.handle("voice", async (event, automatic = false) => {
  if (event.sender !== bar?.webContents) return;
  // Trying the voice in setup uses the same microphone, and nothing else.
  if (setup?.trial) {
    if (mac) {
      const { trial } = setup;
      const allowed = await requestMicrophone(systemPreferences, null).then(
        () => true,
        () => false,
      );
      if (setup.trial !== trial) return;
      if (!allowed) return setup.failedTrial("microphone");
    }
    return { capture: false, rate: 16000 };
  }
  const requested = epoch;
  try {
    return await startListening(requested, automatic === true);
  } catch (error) {
    if (requested === epoch) stop(error.message);
  }
});
async function startListening(requested, automatic) {
  if (waylandOnly) throw Error(localOnlyMessage);
  if (config.voice === false) return;
  if (!configured()) {
    setup.open("ai");
    return;
  }
  if (!hearsDirectly() && !whisperLanguage(config.language))
    throw Error(
      "Opensky can’t turn this language into text on this computer yet. Type instead, or choose another language.",
    );
  if (mac)
    await requestMicrophone(systemPreferences, null).catch((error) => {
      // Opening at login shouldn't greet anyone with a problem.
      if (automatic) return Promise.reject(Error("Cancelled"));
      throw error;
    });
  if (requested !== epoch) return;
  request = "";
  const client = connect();
  if (requested !== epoch) return;
  if (!client.speech?.recognize) numbers.clear();
  if (client.voiceReady) {
    watchEscape();
    busy = true;
    ui("busy", true);
    status(
      hearsDirectly()
        ? tr("Connecting to {service}", { service: serviceName(provider()) })
        : tr("Starting voice…"),
    );
    try {
      await client.voiceReady();
    } catch (error) {
      if (requested !== epoch) return;
      stop();
      if (!(error instanceof WhisperUnavailable)) throw error;
      end("notice", {
        title: tr("Voice couldn’t start"),
        text: tr(error.text, { url: endpoint("whisper") }),
        left: { label: tr("Type instead"), act: "dismiss" },
        right: { label: tr("Try again"), act: "listen" },
      });
      return;
    }
    busy = false;
  }
  if (requested !== epoch) return;
  const target = previous;
  holding = automatic && !linux && !hearsDirectly() && bar.isFocused();
  let forced = false;
  try {
    if (!holding) forced = await release();
  } catch (e) {
    // Stop closes the GNOME session that release() was waiting for.
    if (requested === epoch) throw e;
  }
  if (requested !== epoch) return;
  // Windows wouldn't let go of the bar at first. Make sure that the window
  // people came from has the keyboard. A later refocus still interrupts.
  if (forced && (!target || bar.isFocused() || driver.active() !== target)) {
    stop("Paused · Click the window you want to use, then try again.");
    return;
  }
  voice = true;
  ui("busy", false);
  presence?.setToolTip(listeningTip());
  watchEscape();
  return { capture: !compositor && !winGdi, rate: client.rate || 24000 };
}
// Prepare the local CLI during typing. No microphone, frames or prompt are sent.
ipcMain.on("warm", () => {
  semanticRadar.preScan();
  if (
    waylandOnly ||
    !configured() ||
    provider() !== "chatgpt" ||
    live ||
    busy ||
    voice
  )
    return;
  try {
    const candidate = connect();
    const report = candidate.error;
    candidate.error = (message) => {
      if (busy || voice) report(message);
      else if (live === candidate) {
        live = null;
      }
    };
    idleTimer = setTimeout(() => {
      if (live === candidate) {
        candidate.close();
        live = null;
      }
    }, 600000);
  } catch {
    // Reported when they send the request.
  }
});
function runWorkflow(input, voice, failed) {
  shortcuts.reset();
  numbers.clear();
  return workflow(input, {
    directory: app.getPath("userData"),
    voice,
    guard,
    run: (steps, resolveStep) => {
      // The bar can retain focus on Windows when no other window is open.
      // Pure labels use the same validated path as a direct overlay command.
      // Even one non-label step requires takeover checks from the start.
      if (steps.every((step) => step.action === "label")) return act(steps);
      return runBatch(steps, false, resolveStep);
    },
  }).catch((error) => {
    failed?.();
    return error.message;
  });
}
// Only direct bar submissions can run these commands. Never fall through
// to model requests, numbered controls or the normal desktop driver.
async function waylandCommand(event, input) {
  if (!bar?.isFocused() || event.sender !== bar.webContents) return;
  const step = shortcuts.match(input, config.language);
  if (!["scroll", "copy_region", "open", "label"].includes(step?.action))
    return end("note", tr(localOnlyMessage));
  cancel();
  const token = epoch;
  busy = true;
  ui("busy", true);
  try {
    validate([step]);
    if (step.action === "open" || step.action === "label") {
      bar.hide();
      if (step.action === "open") await openProgram(step.text);
      else mark(step);
    } else {
      if (previous?.error) throw previous.error;
      if (!previous) throw Error("Focus a window before opening Opensky.");
      await wayland.send(step, previous, guard.signal, () => {
        if (!bar.isFocused() || !previous)
          throw Error("Paused · The target changed. Ask again.");
        bar.hide();
      });
    }
    if (token !== epoch) return;
    shortcuts.completed(step);
    finish(tr(step.action === "copy_region" ? "Screenshot copied" : "Done"));
  } catch (e) {
    if (token === epoch) stop(e.message);
  }
}
async function waitInputRelease(token) {
  const origin = screen.getCursorScreenPoint();
  const window = driver.active?.();
  await driver.waitForEnterRelease({
    signal: guard.signal,
    interrupted: () =>
      token !== epoch ||
      bar?.isDestroyed() ||
      bar?.isFocused() ||
      !window ||
      driver.active?.() !== window ||
      tookMouse(origin, screen.getCursorScreenPoint()),
  });
}
ipcMain.on("command", (event, input) => {
  if (event.sender !== bar?.webContents || typeof input !== "string") return;
  if (!input.trim()) return;
  if (waylandOnly) return waylandCommand(event, input);
  request = input;
  return run(input);
});
// Buttons in the bar only name a step. They never carry a request or approve.
let confirmUpdate;
ipcMain.on("next", (event, act) => {
  if (event.sender !== bar?.webContents || typeof act !== "string") return;
  const answer = confirmUpdate;
  confirmUpdate = null;
  answer?.(act === "update");
  if (waylandOnly) return;
  if (act === "asks:seen") return write({ ...config, asksLess: true });
  if (act === "daily:on") {
    // The message is on screen, so checks can start. Seeing an old one must
    // not undo a choice made in Settings since.
    if (typeof config.automaticUpdates !== "boolean")
      change("automaticUpdates", true);
    return;
  }
  if (act === "daily:off") return void change("automaticUpdates", false);
  if (act === "update:later") return updates.later();
  if (act === "update:page") return updates.page();
  if (act === "update:restart") return updates.restart();
  if (act.startsWith("setup:")) return setup.open(act.slice(6));
  if (act === "listen") return ui("listen");
  if (act !== "retry" && act !== "carry") return;
  // A live conversation has no words to repeat.
  if (!request) return ui("listen");
  const local =
    shortcuts.match(request, config.language) || isWorkflow(request);
  run(
    act === "retry" || local
      ? request
      : "Carry on with this request. Part of it may already be done, so look at the screen first: " +
          request,
  );
});
function resolveLocalStep(cmdText) {
  const matched = shortcuts.match(cmdText, config.language);
  if (matched) return matched;
  const openMatch = /^(?:打开|启动|切到|切换到)\s*(.+)$/.exec(String(cmdText || "").trim());
  if (openMatch && process.platform === "win32") {
    const appName = openMatch[1].trim();
    if (findInstalledApp(appName)) {
      return { action: "open", text: appName };
    }
  }
  return null;
}

async function executeLingyuSkill(skill) {
  const t0 = Date.now();
  const batch = [];
  for (const s of skill.steps) {
    if (s.type === "wait") {
      batch.push({ action: "wait", ms: s.ms || 250 });
    } else if (s.type === "open") {
      batch.push({ action: "open", text: s.value });
    } else if (s.type === "hotkey") {
      batch.push({ action: "press", keys: s.value.split("+").map((k) => k.trim()).filter(Boolean) });
    } else if (s.type === "text") {
      batch.push({ action: "type", text: s.value });
    } else if (s.type === "command") {
      const localStep = resolveLocalStep(s.value);
      if (localStep) batch.push(localStep);
    }
  }
  if (!batch.length) return `技能「${skill.name}」无可执行的本地步骤`;
  await act(batch, true);
  skillStore.markUsed(skill.id);
  const elapsed = Math.max(1, Date.now() - t0);
  skillStore.recordZeroTokenHit(`技能:${skill.name}`, elapsed, batch.length * 1600);
  cheerPet(`技能「${skill.name}」⚡共振！打工-15s`, true);
  playground.recordAction({
    elapsedMs: elapsed,
    zeroToken: true,
    skillCount: skillStore.list().length,
    voiceprintOn: config.voiceprintEnabled === true && voiceprint.enrolled(),
  });
  return `已完成「${skill.name}」(${elapsed}ms · 0 Token)`;
}

async function captureRawBitmapForVision(maxDim = 1280) {
  // On Windows, GetDC(null) + StretchBlt works WITHOUT admin elevation and ALWAYS captures
  // the real primary monitor (immune to Todesk / virtual display adapters in desktopCapturer)!
  if (process.platform === "win32" && typeof driver.capture === "function") {
    try {
      const raw = driver.capture(maxDim);
      if (raw?.bitmap) return { bitmap: raw.bitmap, width: raw.width, height: raw.height };
    } catch {}
  }
  const h = Math.max(720, Math.round((maxDim * 9) / 16));
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: maxDim, height: h },
  });
  const thumb = sources?.[0]?.thumbnail;
  if (!thumb || thumb.isEmpty()) return null;
  const sz = thumb.getSize();
  return { bitmap: thumb.toBitmap(), width: sz.width, height: sz.height };
}

async function captureScreenForOcr() {
  if (winGdi) {
    const raw = driver.capture(1280);
    if (!raw?.bitmap) return null;
    const img = nativeImage.createFromBitmap(raw.bitmap, { width: raw.width, height: raw.height });
    return { image: img.toJPEG(85), width: raw.width, height: raw.height };
  }
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 1280, height: 720 },
  });
  const thumb = sources?.[0]?.thumbnail;
  if (!thumb || thumb.isEmpty()) return null;
  const sz = thumb.getSize();
  return { image: thumb.toJPEG(85), width: sz.width, height: sz.height };
}

function getScreenWatcher() {
  return (screenWatcher ??= new ScreenWatcher({
    captureFrame: captureScreenForOcr,
    onMatch: async ({ target, mode, hit, frame }) => {
      try { shell.beep?.(); } catch {}
      if (mode === "click" && frame?.width && frame?.height) {
        const nx = Math.max(0, Math.min(1000, Math.round((hit.x / frame.width) * 1000)));
        const ny = Math.max(0, Math.min(1000, Math.round((hit.y / frame.height) * 1000)));
        await act([{ action: "click", x: nx, y: ny }], true);
        skillStore.recordZeroTokenHit(`哨兵自动点:${target}`, 65, 2200);
        playground.recordAction({ elapsedMs: 65, zeroToken: true, skillCount: skillStore.list().length });
        finish(`👀 哨兵发现并已自动点击「${target}」`, "done");
      } else {
        await show();
        end("notice", {
          title: "👀 灵驭视觉哨兵提醒",
          text: `屏幕已出现「${target}」！`,
          right: { label: "知道了", act: "dismiss" },
        });
      }
    },
  }));
}

function tryLingyuSkillOrCompound(input) {
  const petCmd = parsePetVoiceCommand(input);
  if (petCmd) {
    return (async () => {
      if (petCmd.kind === "hide") {
        catSanctuary.state.desktopVisible = false;
        catSanctuary.save();
        petOverlayWin?.close();
        return "🐾 桌面小猫已回窝休息~";
      }
      if (petCmd.kind === "feed") {
        const res = catSanctuary.care("feed", "fish_dried");
        broadcastPet(res.snapshot);
        cheerPet("啊呜！小鱼干真香！");
        return res.message;
      }
      if (petCmd.kind === "pet") {
        const res = catSanctuary.care("pet");
        broadcastPet(res.snapshot);
        cheerPet("呼噜呼噜~ ♥");
        return res.message;
      }
      if (petCmd.kind === "runes") {
        openPetRunes();
        return "✨ 已打开独立「星穹符文殿堂」！";
      }
      if (petCmd.kind === "endless") {
        const rl = catSanctuary.state.roguelike;
        const r = catSanctuary.roguelikeSelectStage(rl.chapter || 1, rl.stage || 1, "endless");
        broadcastPet(r.snapshot);
        return r.message;
      }
      if (petCmd.kind === "speed") {
        const r = catSanctuary.roguelikeToggleSpeed();
        broadcastPet(r.snapshot);
        return r.message;
      }
      if (petCmd.kind === "bgm") {
        catSanctuary.state.roguelike.bgmEnabled = !!petCmd.on;
        catSanctuary.save();
        broadcastPet();
        return petCmd.on ? "🎵 已开启赛博猫域背景音乐！" : "🔇 已关闭游戏背景音乐！";
      }
      if (petCmd.kind === "nextStage") {
        const rl = catSanctuary.state.roguelike;
        const curIdx = ((rl.chapter || 1) - 1) * 12 + (rl.stage || 1);
        if (curIdx >= (rl.maxStageIdx || 1)) return "当前已在最高已解锁关卡，先打赢当前关再前进哦！";
        const nextIdx = curIdx + 1;
        const r = catSanctuary.roguelikeSelectStage(Math.ceil(nextIdx / 12), ((nextIdx - 1) % 12) + 1, "stage");
        broadcastPet(r.snapshot);
        return r.message;
      }
      openPetSanctuary(petCmd.tab || "care");
      if (catSanctuary.state.desktopVisible) openPetOverlay();
      return "🐾 已打开灵猫殿堂！";
    })();
  }
  const watchCmd = parseWatchCommand(input);
  if (watchCmd) {
    return (async () => {
      const w = getScreenWatcher();
      if (watchCmd.kind === "stop") {
        const stopped = w.stop("manual");
        return stopped ? "👀 已停止后台视觉哨兵。" : "当前没有运行中的盯屏哨兵。";
      }
      w.start({ target: watchCmd.target, mode: watchCmd.mode });
      skillStore.recordZeroTokenHit(`哨兵:${watchCmd.target}`, 2, 1800);
      playground.recordAction({ elapsedMs: 2, zeroToken: true, skillCount: skillStore.list().length });
      return `👀 哨兵已启动：盯屏发现「${watchCmd.target}」将${watchCmd.mode === "click" ? "立即自动点击" : "第一时间提醒你"}（0 Token）`;
    })();
  }
  const mcpCmd = parseMcpCommand(input);
  if (mcpCmd) {
    return (async () => {
      if (mcpCmd.kind === "list") {
        const servers = mcpBridge.configuredServers();
        if (!servers.length) {
          return `尚未配置 MCP 服务。可在 ${path.join(app.getPath("userData"), "mcp.json")} 中添加 mcpServers。`;
        }
        const tools = await mcpBridge.listTools();
        if (!tools.length) return `已配置 ${servers.length} 个 MCP 服务，暂未发现可用工具。`;
        return `可用 MCP 工具（${tools.length}）：` + tools.slice(0, 10).map((t) => `${t.server}.${t.name}`).join("、");
      }
      return await mcpBridge.callTool(mcpCmd.tool, mcpCmd.args);
    })();
  }
  const personaCmd = parsePersonaCommand(input);
  if (personaCmd?.kind === "set") {
    return (async () => {
      const p = playground.setPersona(personaCmd.persona.id);
      skillStore.recordZeroTokenHit(`人格:${p.name}`, 1, 1000);
      playground.recordAction({ elapsedMs: 1, zeroToken: true, skillCount: skillStore.list().length });
      return `${p.icon} ${p.greeting}`;
    })();
  }
  const schedCmd = parseScheduleCommand(input);
  if (schedCmd) {
    return (async () => {
      if (schedCmd.kind === "list") {
        const list = playground.listTimers();
        if (!list.length) return "当前没有运行中的定时任务。";
        return list.map((t, i) => `${i + 1}. ${t.remainingSec}秒后 ${t.isReminder ? "提醒" : "执行"}「${t.actionText}」`).join("；");
      }
      if (schedCmd.kind === "cancelAll") {
        const n = playground.cancelAllTimers();
        return n ? `已取消全部 ${n} 个定时任务。` : "当前没有可取消的定时任务。";
      }
      playground.schedule(schedCmd, async (fired) => {
        try { shell.beep?.(); } catch {}
        if (fired.isReminder) {
          await show();
          end("notice", {
            title: "⏰ 灵驭定时提醒",
            text: fired.actionText,
            right: { label: "知道了", act: "dismiss" },
          });
        } else {
          await run(fired.actionText);
        }
      });
      skillStore.recordZeroTokenHit(`定时:${schedCmd.label}`, 1, 1500);
      playground.recordAction({ elapsedMs: 1, zeroToken: true, skillCount: skillStore.list().length });
      return `⏰ 已设好：${schedCmd.label}后${schedCmd.isReminder ? "提醒你" : "自动执行"}「${schedCmd.actionText}」`;
    })();
  }
  let poolCmd = parseBilliardsCommand(input);
  // If QQ 2D Billiards (PocketRPG) is already in the foreground, allow ANY short play/start/ASR-truncated
  // utterance (e.g. "帮我打", "开始打", "托管", "洛客", "诺克") to launch 0-Token Autopilot directly!
  if (!poolCmd) {
    const fgTitle = driver.activeTitle?.() || "";
    const cleanIn = String(input || "").trim();
    if (
      /桌球|台球|斯诺克|pocketrpg/i.test(fgTitle) &&
      cleanIn.length > 0 &&
      cleanIn.length <= 24 &&
      !/(?:停|退出|关闭|设置|音量|最小化|换歌|打开|微信|浏览器|截图|看看)/i.test(cleanIn) &&
      /(?:打|玩|练|托管|自动|开|诺|洛|克|球|帮我|来一|继续)/i.test(cleanIn)
    ) {
      poolCmd = { kind: "autopilot", raw: cleanIn };
    }
  }
  if (poolCmd) {
    return (async () => {
      const t0 = Date.now();
      if (poolCmd.kind === "nudge") {
        if (!lastBilliardsLock) return "🎱 尚未锁球，请先说「瞄准」锁定目标球。";
        const { shot, width, height } = lastBilliardsLock;
        const pt = shot.aimPt || shot.ghost;
        const perpX = -shot.cueVec.y * poolCmd.dir * 1.6;
        const perpY = shot.cueVec.x * poolCmd.dir * 1.6;
        pt.x = Number((pt.x + perpX).toFixed(1));
        pt.y = Number((pt.y + perpY).toFixed(1));
        const nx = Number(Math.max(0, Math.min(1000, (pt.x / width) * 1000)).toFixed(1));
        const ny = Number(Math.max(0, Math.min(1000, (pt.y / height) * 1000)).toFixed(1));
        if (shot.aimNorm) { shot.aimNorm.x = nx; shot.aimNorm.y = ny; }
        await act([{ action: "move", x: nx, y: ny }], true);
        const elapsed = Math.max(1, Date.now() - t0);
        return `🎱 已向${poolCmd.dir < 0 ? "左" : "右"}微调 0.2° (${elapsed}ms · 0 Token)`;
      }
      if (poolCmd.kind === "autopilot") {
        const myEpoch = epoch;
        let useNative4k = null;
        const captureHdForBilliards = async () => {
          // Prefer native 1:1 full-resolution physical screen capture (3840x2160 -> R=15.7px, 8x sharper aiming!)
          // Probe once and cache for the session so we never run analyzeBilliardsFrame twice per frame!
          if (useNative4k !== false && process.platform === "win32" && typeof driver.capture === "function") {
            try {
              const full = driver.capture(0);
              if (full?.bitmap && full.width >= 1600) {
                if (useNative4k === true) return full;
                const probe = analyzeBilliardsFrame(full.bitmap, full.width, full.height, {});
                if (probe?.table) {
                  useNative4k = true;
                  return full;
                }
                useNative4k = false;
              }
            } catch {
              useNative4k = false;
            }
          }
          try {
            const url = await media(winGdi || mac ? "frame_hd" : "frame");
            if (typeof url === "string" && url.startsWith("data:image/")) {
              const img = nativeImage.createFromDataURL(url);
              const sz = img.getSize();
              if (sz.width > 0 && sz.height > 0) {
                return { bitmap: img.toBitmap(), width: sz.width, height: sz.height };
              }
            }
          } catch {}
          return captureRawBitmapForVision(2560);
        };
        const learner = getBilliardsLearner();
        const autopilotLogPath = path.join(app.getPath("userData"), "billiards-autopilot.log");
        const setAutopilotBadge = (msg) => {
          try {
            if (!overlay || overlay.isDestroyed()) return;
            if (!msg) {
              autopilotBadgeActive = false;
              overlay.webContents.send("mark", { action: "autopilot_badge", text: "" });
              if (!pointing) {
                overlay.setContentProtection(false);
                overlay.hide();
              }
              return;
            }
            autopilotBadgeActive = true;
            if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
            overlay.setContentProtection(true);
            overlay.showInactive();
            overlay.webContents.send("mark", { action: "autopilot_badge", text: msg });
          } catch {}
        };
        // Direct 1:1 physical-pixel mouse driver for billiards autopilot:
        // Zero DIP->Physical 1.5px rounding drift, zero pointer.borrow() snap-back, zero overlay flicker!
        const billiardsAct = async (steps) => {
          const physRect = process.platform === "win32"
            ? screen.dipToScreenRect(null, primary().bounds)
            : primary().bounds;
          for (const s of steps) {
            if (epoch !== myEpoch) throw Error("Cancelled");
            if (s.action === "wait") {
              await delay(s.ms || 120);
              continue;
            }
            const pt = {
              x: physRect.x + Math.min(physRect.width - 1, Math.max(0, Math.round((s.x * physRect.width) / 1000))),
              y: physRect.y + Math.min(physRect.height - 1, Math.max(0, Math.round((s.y * physRect.height) / 1000))),
            };
            if (s.action === "move") {
              await driver.move(pt);
              await delay(60);
            } else if (s.action === "click") {
              await driver.move(pt);
              await delay(s.hold_ms > 0 ? 160 : 80);
              if (epoch !== myEpoch) throw Error("Cancelled");
              if (s.hold_ms > 0) {
                try {
                  let curDip = screen.getCursorScreenPoint();
                  let curPhys = process.platform === "win32" ? screen.dipToScreenPoint(curDip) : curDip;
                  // Guard against transient mouse nudge before strike: re-snap if cursor drifted > 4px!
                  if (Math.hypot(curPhys.x - pt.x, curPhys.y - pt.y) > 4) {
                    await driver.move(pt);
                    await delay(60);
                    curDip = screen.getCursorScreenPoint();
                    curPhys = process.platform === "win32" ? screen.dipToScreenPoint(curDip) : curDip;
                  }
                  fs.appendFileSync(
                    autopilotLogPath,
                    JSON.stringify({ at: new Date().toISOString(), event: "cursor_verify", wantedPhys: pt, curDip, curPhys, physRect }) + "\n",
                    "utf8",
                  );
                  const snap = driver.capture?.(0);
                  if (snap?.bitmap && snap.width > 0 && snap.height > 0) {
                    const cw = Math.min(1400, snap.width), ch = Math.min(900, snap.height);
                    const ox = Math.max(0, Math.min(snap.width - cw, Math.round(pt.x - cw / 2)));
                    const oy = Math.max(0, Math.min(snap.height - ch, Math.round(pt.y - ch / 2)));
                    const crop = Buffer.allocUnsafe(cw * ch * 4);
                    for (let y = 0; y < ch; y++) {
                      const srcOff = ((oy + y) * snap.width + ox) * 4;
                      const dstOff = y * cw * 4;
                      snap.bitmap.copy(crop, dstOff, srcOff, srcOff + cw * 4);
                      for (let x = 3; x < cw * 4; x += 4) crop[dstOff + x] = 255;
                    }
                    // Draw a bright red 15px crosshair at exact mouse pt inside crop
                    const mx = Math.max(0, Math.min(cw - 1, pt.x - ox));
                    const my = Math.max(0, Math.min(ch - 1, pt.y - oy));
                    for (let d = -12; d <= 12; d++) {
                      const x1 = mx + d, y1 = my + d;
                      if (x1 >= 0 && x1 < cw) { const o = (my * cw + x1) * 4; crop[o] = 0; crop[o + 1] = 0; crop[o + 2] = 255; crop[o + 3] = 255; }
                      if (y1 >= 0 && y1 < ch) { const o = (y1 * cw + mx) * 4; crop[o] = 0; crop[o + 1] = 0; crop[o + 2] = 255; crop[o + 3] = 255; }
                    }
                    const proofPng = nativeImage.createFromBitmap(crop, { width: cw, height: ch }).toPNG();
                    fs.writeFileSync(path.join(app.getPath("userData"), "last_shot_aim_proof.png"), proofPng);
                  }
                } catch {}
              }
              if (s.hold_ms > 0 && typeof driver.mouseDown === "function" && typeof driver.mouseUp === "function") {
                // POLAR-ARC 64-BIN PREDICTIVE ZERO-LATENCY OPTICAL POWER SERVO:
                // Reads the game's OWN curved power track at ~80Hz with 1st-derivative +14ms lead-time
                // prediction so every strike releases at the EXACT physical energy (with 1:1 targetMs guardrail)!
                const targetMs = Math.max(200, Math.min(900, Math.round(s.hold_ms)));
                const targetPct = Math.max(0.18, Math.min(0.84, Number(s.power_pct) || targetMs / 1080));
                const baseSnap = s.tableBox && typeof driver.capture === "function" ? driver.capture(0) : null;
                const baseArc = baseSnap?.bitmap ? samplePolarPowerArc(baseSnap.bitmap, baseSnap.width, baseSnap.height, s.tableBox) : null;
                const useOptical = Boolean(baseArc && baseArc.darkBins >= 42);
                const minOpticalMs = Math.max(150, Math.round(targetMs * 0.55));
                const maxOpticalMs = Math.min(960, Math.round(targetMs * 1.18));
                const tStart = Date.now();
                let prevT = tStart;
                let prevFill = 0;
                let curFill = 0;
                let peakFill = 0;
                let opticalActive = false;
                let releasedReason = "target_ms";
                driver.mouseDown(pt, "left");
                try {
                  while (true) {
                    if (epoch !== myEpoch) break;
                    const now = Date.now();
                    const elapsed = now - tStart;
                    if (!useOptical) {
                      if (elapsed >= targetMs) break;
                      await delay(Math.min(12, Math.max(1, targetMs - elapsed)));
                      continue;
                    }
                    if (elapsed >= (opticalActive ? maxOpticalMs : targetMs)) {
                      releasedReason = opticalActive ? "max_guard_ms" : "target_ms";
                      break;
                    }
                    await delay(12);
                    const tNow = Date.now();
                    const snap = driver.capture(0);
                    if (!snap?.bitmap) continue;
                    const arc = samplePolarPowerArc(snap.bitmap, snap.width, snap.height, s.tableBox, baseArc.binMeans);
                    if (!arc) continue;
                    curFill = arc.fillPct;
                    if (curFill >= 0.06) opticalActive = true;
                    if (curFill > peakFill) peakFill = curFill;
                    const dt = Math.max(1, tNow - prevT);
                    const ratePerMs = Math.max(0, (curFill - prevFill) / dt);
                    // First-derivative lead-time prediction (+14ms compensates GDI capture + Win32 mouseUp latency!)
                    const predFill = curFill + Math.min(0.06, ratePerMs * 14);
                    prevFill = curFill;
                    prevT = tNow;
                    if (opticalActive && tNow - tStart >= minOpticalMs && predFill >= targetPct) {
                      releasedReason = "polar_arc_hit";
                      break;
                    }
                    if (opticalActive && peakFill >= 0.25 && curFill < peakFill - 0.045) {
                      releasedReason = "peak_rebound_guard";
                      break;
                    }
                  }
                } finally {
                  driver.mouseUp("left");
                }
                try {
                  fs.appendFileSync(
                    autopilotLogPath,
                    JSON.stringify({
                      at: new Date().toISOString(),
                      event: "polar_power_servo",
                      elapsedMs: Date.now() - tStart,
                      targetMs,
                      targetPct: Number(targetPct.toFixed(3)),
                      finalFill: Number(curFill.toFixed(3)),
                      peakFill: Number(peakFill.toFixed(3)),
                      baseDarkBins: baseArc ? baseArc.darkBins : 0,
                      releasedReason,
                    }) + "\n",
                    "utf8",
                  );
                } catch {}
              } else {
                await driver.click(pt, "left", 1, s.hold_ms || 0);
              }
            }
          }
        };
        let res;
        try {
          res = await runBilliardsAutopilot({
            captureFrame: captureHdForBilliards,
            act: billiardsAct,
            focusGame: () => {
              try {
                driver.focusWindow?.("PocketRPG") || driver.focusWindow?.("桌球") || driver.focusWindow?.("斯诺克");
              } catch {}
            },
            learner,
            getTitle: () => driver.activeTitle?.() || "2D桌球",
            onStatus: (msg) => {
              ui("status", msg);
              setAutopilotBadge(msg);
            },
            isCancelled: () => epoch !== myEpoch,
            delay,
            log: (entry) => {
              try {
                fs.appendFileSync(autopilotLogPath, JSON.stringify(entry) + "\n", "utf8");
              } catch {}
            },
            maxShots: 80,
          });
        } finally {
          setAutopilotBadge("");
        }
        if (res?.handoffToCloud) {
          return { handoffText: input };
        }
        return res?.message || "🎱 斯诺克自动驾驶已完成。";
      }
      const raw = await captureRawBitmapForVision(2560);
      if (!raw?.bitmap) return "🎱 未能读取当前画面。";
      const learner = getBilliardsLearner();
      const cal = learner.getCalibration();
      const analysis = analyzeBilliardsFrame(raw.bitmap, raw.width, raw.height, poolCmd.filter || {}, cal);
      if (!analysis) return "🎱 未检测到桌球台面（请确保桌球窗口在前台可见）。";
      const title = driver.activeTitle?.() || "";
      const snooker = isSnookerFrame(analysis.targets, title);
      learner.observeFrame(analysis, raw.width, raw.height, title, snooker);
      if (poolCmd.kind === "calibrate") {
        const t = analysis.table;
        const elapsed = Math.max(1, Date.now() - t0);
        skillStore.recordZeroTokenHit("灵杆:球桌校准", elapsed, 2000);
        return `🎱 已精准锁死球桌：内框 ${t.tw}×${t.th}px · 球半径 R=${analysis.radius}px · 白球${analysis.cue ? "已定位" : "未见"} · 目标球 ${analysis.targets.length} 颗 (${elapsed}ms · 0 Token)`;
      }
      if (poolCmd.kind === "place") {
        const snooker = isSnookerFrame(analysis.targets, driver.activeTitle?.() || "");
        const placement = solveBestCuePlacement(
          analysis.table,
          analysis.targets,
          analysis.radius,
          raw.width,
          raw.height,
          {
            snookerD: snooker,
            color: snooker ? "red" : null,
            group: snooker ? null : (poolCmd.filter?.group || null),
          },
        );
        if (!placement) return "🎱 未找到无遮挡摆球位，请手动调整或换视角。";
        await act(
          [
            { action: "move", x: placement.placeNorm.x, y: placement.placeNorm.y },
            { action: "wait" },
            { action: "click", x: placement.placeNorm.x, y: placement.placeNorm.y },
          ],
          true,
        );
        const elapsed = Math.max(1, Date.now() - t0);
        skillStore.recordZeroTokenHit("灵杆:自由球摆位", elapsed, 2500);
        return `🎱 已将白球精准摆至${snooker ? "斯诺克D区" : "0°必进"}位 (${placement.placeNorm.x},${placement.placeNorm.y}) → 直打${placement.pocket?.name || "袋口"} (${elapsed}ms · 0 Token)`;
      }
      if (!analysis.cue) return `🎱 已锁定球桌(${analysis.table.tw}×${analysis.table.th})，但未找到白球位置。`;
      if (!analysis.shots.length) return `🎱 已锁定球桌(${analysis.table.tw}×${analysis.table.th})，当前无直接或一库可进方案，建议防球。`;

      const best = analysis.shots[0];
      lastBilliardsLock = { shot: best, table: analysis.table, width: raw.width, height: raw.height };

      if (poolCmd.kind === "analyze") {
        const top3 = analysis.shots.slice(0, 3).map((s, i) => `${i + 1}. ${formatShotSummary(s)}`).join(" | ");
        const elapsed = Math.max(1, Date.now() - t0);
        skillStore.recordZeroTokenHit("灵杆:球局分析", elapsed, 2500);
        return `🎱 球桌${analysis.table.tw}×${analysis.table.th} 推荐 (${elapsed}ms)：${top3}`;
      }

      const { aimMove, shootHold, holdMs } = computeShootAction(best, analysis.table, raw.width, raw.height, poolCmd.power, cal);
      if (poolCmd.kind === "aim") {
        await act([aimMove], true);
        const elapsed = Math.max(1, Date.now() - t0);
        skillStore.recordZeroTokenHit("灵杆:高杠杆瞄准", elapsed, 2500);
        return `🎱 灵杆锁死[${analysis.table.tw}×${analysis.table.th}]：${formatShotSummary(best)} (${elapsed}ms · 0 Token)`;
      }
      // Shoot mode: QQ 2D Billiards native hover-aim + stationary zero-drift power-bar charge & release
      learner.recordExecutedShot([shootHold], best);
      await act([shootHold], true);
      const elapsed = Math.max(1, Date.now() - t0);
      skillStore.recordZeroTokenHit("灵杆:精准击球", elapsed, 3000);
      return `🎱 灵杆蓄力出杆[${holdMs}ms]：${formatShotSummary(best)} (${elapsed}ms · 0 Token)`;
    })();
  }
  const wfCmd = parseWorkflowEngineCommand(input);
  if (wfCmd) {
    return (async () => {
      if (wfCmd.kind === "task_status") return longTaskManager.getStatusText();
      if (wfCmd.kind === "clear_task") {
        longTaskManager.clear();
        return "已清空长任务断点。";
      }
      if (wfCmd.kind === "resume_task") {
        const prompt = longTaskManager.buildResumePrompt();
        if (!prompt) return "当前没有可续跑的长任务断点。";
        return { handoffText: prompt };
      }
      if (wfCmd.kind === "list_wf") {
        const savedList = workflowStore.list();
        const learnedList = sequenceCache?.list?.() || [];
        const parts = [];
        if (savedList.length) {
          parts.push("已保存工作流：" + savedList.slice(0, 12).map((w) => `${w.name}(${w.steps.length || w.recordedActs.length}步)`).join("、"));
        }
        if (learnedList.length) {
          parts.push("自愈记忆流程：" + learnedList.slice(0, 8).map((s) => `${s.key}(${s.steps}步)`).join("、"));
        }
        return parts.length ? parts.join("；") : "暂无工作流。可说「保存工作流 办公：打开微信，然后打开浏览器」或「录制工作流 名称」。";
      }
      if (wfCmd.kind === "rec_start") {
        const name = workflowStore.startRecording(wfCmd.name);
        return `🔴 已开始录制工作流「${name}」，正常执行操作后说「结束录制」即可保存。`;
      }
      if (wfCmd.kind === "rec_stop") {
        const res = workflowStore.stopRecording();
        if (!res) return "当前未在录制工作流。";
        if (!res.count) return `录制已结束，未捕获到有效操作步骤。`;
        skillStore.recordZeroTokenHit(`录制:${res.name}`, 2, 1800);
        return `✅ 工作流「${res.name}」已保存（共 ${res.count} 步），随时说「运行工作流 ${res.name}」回放！`;
      }
      if (wfCmd.kind === "save_wf") {
        const saved = workflowStore.upsertTextWorkflow(wfCmd.name, wfCmd.body);
        skillStore.recordZeroTokenHit(`工作流:${saved.name}`, 2, 1800);
        return `✅ 已保存工作流「${saved.name}」（${saved.steps.length} 步），随时说「${saved.name}」或「运行工作流 ${saved.name}」执行！`;
      }
      if (wfCmd.kind === "del_wf") {
        const ok = workflowStore.remove(wfCmd.name);
        return ok ? `已删除工作流「${wfCmd.name}」。` : `未找到工作流「${wfCmd.name}」。`;
      }
      if (wfCmd.kind === "run_wf") {
        const wf = workflowStore.get(wfCmd.name);
        if (!wf) return `未找到工作流「${wfCmd.name}」，说「查看工作流」可查看列表。`;
        return runSavedLingyuWorkflow(wf);
      }
      return null;
    })();
  }
  const directWf = workflowStore.get(input);
  if (directWf) return runSavedLingyuWorkflow(directWf);

  const manage = parseVoiceSkillCommand(input);
  if (manage) {
    return (async () => {
      if (manage.kind === "create") {
        const saved = skillStore.upsert({ name: manage.name, steps: manage.steps });
        skillStore.recordZeroTokenHit(`新建:${saved.name}`, 2, 1200);
        return `已保存技能「${saved.name}」（${saved.steps.length} 步）`;
      }
      const removed = skillStore.remove(manage.name);
      return removed ? `已删除技能「${manage.name}」` : `未找到技能「${manage.name}」`;
    })();
  }
  const skill = skillStore.match(input);
  if (skill) return executeLingyuSkill(skill);

  const hybridSteps = compileCompoundPipeline(input, resolveLocalStep);
  if (hybridSteps) {
    return (async () => {
      const res = await executeHybridPipeline(hybridSteps, input, {
        act,
        focusWindow: (q) => driver.focusWindow?.(q) || null,
        semanticClick: trySemanticFastAction,
        captureScreenForOcr,
        recognizeScreenText,
        status,
        signal: guard?.signal,
        delay,
      });
      if (res.done) {
        skillStore.recordZeroTokenHit(`流水线×${res.stepsRun}`, res.elapsedMs, res.stepsRun * 1800);
        playground.recordAction({
          elapsedMs: res.elapsedMs,
          zeroToken: true,
          skillCount: skillStore.list().length,
          voiceprintOn: config.voiceprintEnabled === true && voiceprint.enrolled(),
        });
        return res.message;
      }
      if (res.stepsRun > 0) {
        skillStore.recordZeroTokenHit(`半本地×${res.stepsRun}`, res.elapsedMs, res.stepsRun * 1500);
      }
      return { handoffText: res.handoffText };
    })();
  }
  return null;
}

async function runSavedLingyuWorkflow(wf) {
  const t0 = Date.now();
  workflowStore.markUsed(wf.name);
  if (Array.isArray(wf.recordedActs) && wf.recordedActs.length) {
    for (let i = 0; i < wf.recordedActs.length; i++) {
      status(`⚡ 回放「${wf.name}」 ${i + 1}/${wf.recordedActs.length}…`);
      await act([wf.recordedActs[i]], true);
      if (i + 1 < wf.recordedActs.length) await delay(120);
    }
    const elapsed = Math.max(1, Date.now() - t0);
    skillStore.recordZeroTokenHit(`工作流:${wf.name}`, elapsed, wf.recordedActs.length * 1800);
    return `⚡ 工作流「${wf.name}」完成 ${wf.recordedActs.length} 步 (${elapsed}ms · 0 Token)`;
  }
  const joined = (wf.steps || []).join("，然后");
  const compiled = compileCompoundPipeline(joined, resolveLocalStep);
  if (compiled) {
    const res = await executeHybridPipeline(compiled, joined, {
      act,
      focusWindow: (q) => driver.focusWindow?.(q) || null,
      semanticClick: trySemanticFastAction,
      captureScreenForOcr,
      recognizeScreenText,
      status,
      signal: guard?.signal,
      delay,
    });
    if (res.done) {
      skillStore.recordZeroTokenHit(`工作流:${wf.name}`, res.elapsedMs, res.stepsRun * 1800);
      return `⚡ 工作流「${wf.name}」完成 ${res.stepsRun} 步 (${res.elapsedMs}ms · 0 Token)`;
    }
    return { handoffText: res.handoffText };
  }
  return { handoffText: `请完整执行工作流「${wf.name}」：${joined}` };
}

async function trySemanticDirect(input) {
  if (process.platform !== "win32") return null;
  if (!input || !isSemanticIntentCandidate(input) || !semanticRadar.isReady()) return null;
  if (shortcuts.match(input, config.language)) return null;
  try {
    const t0 = Date.now();
    const snap = await semanticRadar.scan(false, 1800);
    const resolved = resolveSemanticIntent(input, snap);
    if (!resolved) return null;
    semanticRadar.invalidate();
    await act(resolved.actions, true);
    const elapsed = Math.max(1, Date.now() - t0);
    skillStore.recordZeroTokenHit(`灵瞳:${resolved.label}`, elapsed, 2200);
    playground.recordAction({
      elapsedMs: elapsed,
      zeroToken: true,
      skillCount: skillStore.list().length,
      voiceprintOn: config.voiceprintEnabled === true && voiceprint.enrolled(),
    });
    return `👁️ 灵瞳直达「${resolved.label}」(${elapsed}ms · 0 Token)`;
  } catch {
    return null;
  }
}

async function tryDirectOcrClick(input) {
  const directText = parseDirectTextClick(input);
  if (!directText || shortcuts.match(input, config.language)) return null;
  try {
    const t0 = Date.now();
    const targetText = typeof directText === "string" ? directText : directText.text;
    const targetAction = typeof directText === "string" ? "click" : (directText.action || "click");
    const frame = await captureScreenForOcr();
    if (frame?.image && frame.width && frame.height) {
      const boxes = await recognizeScreenText(frame.image);
      const hit = findTextMatch(boxes, targetText);
      if (hit) {
        const nx = Math.max(0, Math.min(1000, Math.round((hit.x / frame.width) * 10000) / 10));
        const ny = Math.max(0, Math.min(1000, Math.round((hit.y / frame.height) * 10000) / 10));
        await act([{ action: targetAction, x: nx, y: ny }], true);
        const elapsed = Math.max(1, Date.now() - t0);
        skillStore.recordZeroTokenHit(`文字直达:${targetText}`, elapsed, 2000);
        playground.recordAction({
          elapsedMs: elapsed,
          zeroToken: true,
          skillCount: skillStore.list().length,
          voiceprintOn: config.voiceprintEnabled === true && voiceprint.enrolled(),
        });
        return `🎯 文字直达「${targetText}」(${elapsed}ms · 0 Token)`;
      }
    }
  } catch {}
  return null;
}

async function grabSelectionForMagic(input) {
  const magic = matchSelectionMagic(input);
  if (!magic) return input;
  try {
    const prev = clipboard.readText();
    const copyKeys = process.platform === "darwin" ? ["Command", "c"] : ["Ctrl", "c"];
    await driver.press?.(copyKeys);
    await delay(90);
    const next = clipboard.readText();
    if (next && next.trim() && next !== prev) {
      return `${magic.instruction}\n\n${next.trim().slice(0, 4000)}`;
    }
    if (prev && prev.trim()) {
      return `${magic.instruction}\n\n${prev.trim().slice(0, 4000)}`;
    }
  } catch {}
  return input;
}

async function run(input) {
  acted = false;
  const skillExec = tryLingyuSkillOrCompound(input);
  if (skillExec) {
    const res = await skillExec;
    if (typeof res === "string") {
      finish(res, "done");
      return;
    }
    if (res && typeof res === "object" && typeof res.handoffText === "string") {
      input = res.handoffText;
    }
  }
  input = await grabSelectionForMagic(input);
  const semMsg = await trySemanticDirect(input);
  if (semMsg) {
    finish(semMsg, "done");
    return;
  }
  const ocrMsg = await tryDirectOcrClick(input);
  if (ocrMsg) {
    finish(ocrMsg, "done");
    return;
  }
  const command = numberCommand(input, numbers.active, config.language);
  if (command === undefined) numbers.clear();
  const step =
    command === undefined
      ? shortcuts.match(input, config.language)
      : { action: "numbers", command };
  const target = !step && pointTarget(input, config.language);
  const saved = isWorkflow(input);
  // File operations stay local on GNOME. Replay still requests sharing.
  const localWorkflow = driver.gnome && saved && managesWorkflows(input);
  if (!saved && !step && !configured() && !target) {
    ui("draft", input);
    setup.open("ai");
    return;
  }
  if (live) live.interrupt();
  else cancel();
  watchEscape();
  clearTimeout(idleTimer);
  const token = epoch;
  busy = true;
  ui("busy", true);
  try {
    // Only grant a release window to Enter already held at submission.
    // A button submit or a later keypress must use the normal input guard.
    const enterHeld = driver.enterHeld?.();
    // Wayland has no local control map. Don't open GNOME's screen-sharing
    // dialog just to report that a number command has no matching control.
    if (!localWorkflow && (command === undefined || !compositor))
      await release();
    if (token !== epoch) return;
    if (enterHeld) {
      await waitInputRelease(token);
      if (token !== epoch) return;
    }

    if (saved) {
      await delay(35);
      if (token !== epoch) return;
      const { signal } = guard;
      let kind = "done";
      const result = await runWorkflow(input, false, () => (kind = "reply"));
      if (token !== epoch || signal.aborted) return;
      // Taking over pauses a workflow like any other request.
      if (result.startsWith("Paused · ")) stop(result);
      else finish(tr(result), kind);
    } else if (step) {
      if (!["label", "open", "record"].includes(step.action)) await delay(35);
      if (token !== epoch) return;
      const result =
        step.action === "numbers"
          ? await navigate(step.command)
          : await act([step], true);
      if (token === epoch) {
        shortcuts.completed(step);
        const done = tr("Done");
        // Advice about the numbers isn't a success. It goes in the bar.
        const note = step.action === "numbers" && result && result !== done;
        finish(result || done, note ? "note" : "done");
      }
    } else {
      if (target) {
        arm();
        status(tr("Looking at your screen"));
      }
      if (await guard.point(input, config.language)) {
        if (token === epoch) finish(tr("Marked"));
        return;
      }
      if (token !== epoch) return;
      const skillPromise = tryLingyuSkillOrCompound(input);
      if (skillPromise) {
        const skillRes = await skillPromise;
        if (token !== epoch) return;
        if (!(skillRes && typeof skillRes === "object" && typeof skillRes.handoffText === "string")) {
          finish(String(skillRes || tr("Done")), "done");
          return;
        }
      }
      if (!configured()) {
        finish(tr("Couldn’t find that on your screen."), "reply");
        return;
      }
      const client = connect();
      const request = client.ask(input);
      // Realtime starts its own epoch synchronously inside ask().
      const requestEpoch = epoch;
      await request.catch((e) => {
        if (requestEpoch === epoch) client.fail(e.message);
      });
    }
  } catch (e) {
    if (token === epoch) stop(e.message);
  }
}
function windowFor(file, options) {
  const win = new BrowserWindow({
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
    },
    ...options,
  });
  win.setAlwaysOnTop(true, "floating");
  everywhere(win);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, file + ".html"));
  return win;
}
function cleanup() {
  numbers.clear();
  guard.reset();
  epoch++;
  disarm();
  stopActiveWatch?.();
  stopActiveWatch = null;
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  clearTimeout(clearMarks);
  updates.close();
  driver.close?.();
  closeLabelWorker();
  live?.close();
  live = null;
  auth?.close();
  auth = null;
  whisper?.close();
  onDevice?.close();
  setup?.close();
}
if (relaunch) {
  app.relaunch({
    // An AppImage unmounts its own executable when it exits.
    execPath: process.env.APPIMAGE || process.execPath,
    args: [...process.argv.slice(1), "--ozone-platform=x11"],
  });
  app.exit();
} else if (
  !app.requestSingleInstanceLock({ waylandOnly }) ||
  process.argv.includes("--stop")
)
  app.quit();
else
  app.whenReady().then(() => {
    startedAtLogin = login.launchedAtLogin();
    locale = language(app.getPreferredSystemLanguages()[0] || app.getLocale());
    configPath = path.join(app.getPath("userData"), "preferences.json");
    if (driver.gnome) {
      const file = path.join(app.getPath("userData"), "gnome-session");
      driver.portal.token = {
        load: () => {
          try {
            return fs.readFileSync(file, "utf8");
          } catch {
            return null;
          }
        },
        save: (token) => fs.writeFileSync(file, token, { mode: 0o600 }),
      };
      // GNOME has its own stop button. Stop listening too, not just sharing.
      driver.portal.ended = (message) => {
        if (busy || voice) stop(message);
      };
    }
    if (fs.existsSync(configPath)) {
      try {
        const saved = JSON.parse(fs.readFileSync(configPath, "utf8"));
        if (saved && typeof saved === "object")
          config = waylandOnly ? { language: saved.language } : askLess(saved);
      } catch {
        console.warn("Could not read preferences. Using defaults.");
      }
    }
    packagedWhisper();
    useConnectorFolder(path.join(app.getPath("userData"), "connector"));
    // Silently pre-warm Semantic Radar & WinRT OCR workers after startup so even the first click is instant
    const radarWarmTimer = setTimeout(() => semanticRadar.warmup(), 1800);
    radarWarmTimer.unref?.();
    const ocrWarmTimer = setTimeout(() => warmupOcrWorker?.(), 2500);
    ocrWarmTimer.unref?.();
    // Voice works with every model here. Keep the choice of anyone who made one.
    if (whisper) config = { localVoice: true, ...config };
    session.defaultSession.setDisplayMediaRequestHandler((req, callback) => {
      if (waylandOnly || req.frame !== bar.webContents.mainFrame)
        return callback(null);
      sharing.answer(callback);
    });
    // GNOME forgets skipTaskbar when a window hides, then announces that it
    // “is ready” each time it returns. A toolbar never gets that notification.
    const type = driver.gnome ? { type: "toolbar" } : {};
    overlay = windowFor("overlay", {
      focusable: false,
      ...(mac ? { type: "panel" } : type),
      ...primary().bounds,
    });
    overlay.setIgnoreMouseEvents(true);
    if (process.platform === "win32") {
      overlay.setContentProtection(true);
      const needed = !driver.leftOut(overlay.getNativeWindowHandle());
      overlay.setContentProtection(false);
      unseen = new Unseen({ win: overlay, needed, showing: () => pointing });
    }
    bar = windowFor("bar", {
      ...compact,
      ...(mac ? { type: "panel" } : type),
    });
    if (process.platform === "win32") { bar.setContentProtection(true); try { bar.setIcon(require("node:path").join(process.resourcesPath, "lingyu.ico")); } catch {} }
    toBar = mail(bar.webContents);
    visibility = new Visibility(bar);
    if (waylandOnly)
      bar.on("blur", () => {
        previous = undefined;
      });
    bar.setBounds(layout.place(primary().workArea, null));
    if (process.platform === "win32")
      stopActiveWatch = watchActiveWindow(bar, () => {
        previous = driver.active();
      });
    if (!waylandOnly) {
      onDevice = new OnDevice({
        programs: packagedPrograms("llama"),
        folder: path.join(app.getPath("userData"), "models"),
        changed: (state) => setup?.send("onDevice", state),
      });
      setup = new Setup({
        permissions: permissionState,
        transcribe: (audio, signal) =>
          transcribe(audio, fetch, signal, languageCode(config.language), tr),
        isScroll: (text) =>
          shortcuts.match(text, config.language)?.action === "scroll",
        stopListening: () => {
          ui("reset");
          bar.hide();
        },
        showBar: show,
        remember,
      });
    }
    const toggle = () => {
      if (!bar.isVisible() && setup?.pressed()) return;
      if (bar.isVisible() && bar.isFocused()) {
        stop();
        bar.hide();
      } else {
        open();
      }
    };
    hotkey = new Hotkey(globalShortcut, toggle);
    // GNOME and the Wayland-only mode set their shortcut in the desktop.
    if (!driver.gnome && !waylandOnly)
      hotkey.start(config.shortcut).then((value) => {
        shortcut = value;
        refreshSettings();
        presence.refresh();
      });
    presence = new Presence({ state: presenceState, choose, open: show, tr });
    applyPresence();
    if (!waylandOnly) updates.schedule(config.automaticUpdates);
    if (!waylandOnly && catSanctuary.state.desktopVisible !== false) {
      setTimeout(() => { try { openPetOverlay(); } catch {} }, 2500).unref?.();
    }
    // macOS activates the app on its first launch. That must not reveal a
    // login start; a later Dock click still opens the bar.
    app.on("activate", (_, visible) => {
      if (setup?.active) return visible ? undefined : setup.returnToWindow();
      if (!startedAtLogin || barReady) open();
    });
    app.on("second-instance", (_, argv, _cwd, data) => {
      if (argv.includes("--stop")) {
        stop();
        if (!bar.isDestroyed()) bar.hide();
      } else if (argv.includes("--settings") && !waylandOnly)
        choose("settings");
      else if (
        !argv.includes(LOGIN_FLAG) &&
        Boolean(data?.waylandOnly) === waylandOnly
      )
        open();
    });
    function displayChanged() {
      if (bar.isDestroyed()) return;
      if (busy || reviewing() || numbers.active || numberedEpoch === epoch)
        stop(tr("Display changed. Ask again."));
      position();
    }
    screen.on("display-metrics-changed", displayChanged);
    screen.on("display-removed", displayChanged);
    if (waylandOnly) screen.on("display-added", displayChanged);
    // A login launch waits in the tray; the shortcut and tray menu still work.
    bar.once("ready-to-show", () => {
      barReady = true;
      if (startedAtLogin) return;
      if (!waylandOnly && !config.onboarded)
        return setup.open(config.setupStep || "welcome");
      if (process.argv.includes("--settings") && !waylandOnly)
        return choose("settings");
      visibility.showOnReady(show, voice);
      setTimeout(() => {
        if (!waylandOnly && config.onboarded && configured()) {
          try { connect(); } catch {}
        }
      }, 300);
    });
    bar.on("closed", () => {
      cleanup();
      app.quit();
    });
  });
app.on("will-quit", () => {
  cleanup();
  globalShortcut.unregisterAll();
});
