// Settings, one page at a time inside the bar. Changes apply at once. If one
// can't be saved, the control goes back and the page says why.
let page = "";
const here = () =>
  tr(
    prefs.platform === "darwin"
      ? "this Mac"
      : prefs.platform === "win32"
        ? "this PC"
        : "this computer",
  );
const set = async (name, value) =>
  applyPrefs(await sky.invoke("set", name, value));
// Run something from a page and show its problem there, not over it.
const attempt = (fn) => async (value) => {
  $("settings").querySelector(".problem")?.remove();
  try {
    await fn(value);
  } catch (error) {
    const text = tr(reason(error));
    $("settings").append(h("p.problem", { role: "alert" }, text));
    throw error;
  }
};
const quietly = (fn) => (value) => attempt(fn)(value).catch(() => {});
const languageName = (id) => {
  const entry = prefs.languages.find((l) => l.id === id);
  return entry?.native || entry?.label || tr("Automatic");
};
const askNames = {
  matters: "Moving, sending, buying, deleting",
  all: "Every click and keystroke",
  never: "Never asks",
};
function accessRows() {
  const { input, screen, mic } = prefs.permissions;
  const fix = (action) => () =>
    prefs.platform === "darwin" && action !== "mic"
      ? sky.invoke("openSetup", "access").catch(fail)
      : sky.invoke("permissions", action).then(watchAccess, fail);
  const rows = [];
  const add = (title, detail, state, action) => {
    const off = ["allow", "settings", "help", "restricted"].includes(state);
    rows.push({
      off,
      node: off
        ? h(
            "button.ln",
            { onclick: fix(action), disabled: state === "restricted" },
            h("span.st.no"),
            words(
              title,
              state === "restricted"
                ? tr("Turned off by whoever manages this computer")
                : detail,
            ),
            h(
              "span.r",
              null,
              h(
                "span.btn.sec.sm",
                null,
                tr(state === "help" ? "Help" : "Turn on"),
              ),
            ),
          )
        : row(title, detail, tr("On"), "ok"),
    });
  };
  if (prefs.voice) add(tr("Microphone"), tr("To hear you"), mic, "mic");
  if (prefs.platform === "win32") return rows;
  const action = prefs.platform === "linux" ? "help" : "input";
  add(
    tr("Click and type"),
    tr("Only when you ask for something"),
    input,
    action,
  );
  add(
    tr("See your screen"),
    tr("To find the right button"),
    screen,
    prefs.platform === "linux" ? "help" : "screen",
  );
  return rows;
}
// Access changes in System Settings. Notice when people come back.
async function watchAccess() {
  applyPrefs(await sky.invoke("settings"));
}
window.addEventListener("focus", () => {
  if (page === "access" || page === "main") watchAccess().catch(() => {});
});

function aiLine() {
  if (!prefs.configured) return tr("Not set up yet");
  const name = modelName(prefs.model);
  return tr(serviceName(prefs.provider)) + (name ? ", " + name : "");
}
function aiStatus() {
  const id = prefs.provider;
  if (id === "chatgpt") return tr("Signed in");
  if (["here", "ollama", "studio", "minicpm"].includes(id))
    return tr("On {computer}", { computer: here() });
  const saved = prefs.credentials[id];
  if (id === "custom") return prefs.customBaseUrl;
  return saved?.env
    ? tr("Key from {variable}", { variable: saved.env })
    : tr("Key saved on {computer}", { computer: here() });
}
// Where the sound goes. Only ChatGPT works both ways without a live
// conversation, so only there it's a choice.
function hearing() {
  const computer = { computer: here() };
  if (prefs.provider !== "chatgpt")
    return tip(
      prefs.hears === "ai"
        ? tr("{service} hears you directly while you talk.", {
            service: tr(serviceName(prefs.provider)),
          })
        : tr(
            "Speech is turned into text on {computer}. The sound is never saved or sent.",
            computer,
          ),
    );
  return (
    prefs.voice &&
    toggles(
      tr("Turn speech into text on {computer}", computer),
      tr(
        prefs.hears === "here"
          ? "The sound is never saved or sent"
          : "Off. ChatGPT hears you directly.",
      ),
      prefs.hears === "here",
      attempt((on) => set("localVoice", on)),
    )
  );
}
const connect = (connection, model) =>
  sky.invoke("connect", { connection, model }).then(applyPrefs);

// Identify the destination even when a model or permission changes the rows.
const section = (name, title, detail, props) =>
  opens(title, detail, () => go(name), { ...props, "data-page": name });

const pages = {
  main() {
    const off = accessRows().some((r) => r.off);
    const places =
      prefs.platform === "darwin" ? ["Menu bar", "Dock"] : ["Tray", "Taskbar"];
    return [
      section("ai", tr("Your AI"), aiLine()),
      section(
        "voice",
        tr("Voice"),
        !prefs.voice
          ? tr("Off")
          : prefs.hears === "ai"
            ? tr("Heard by {service}", {
                service: tr(serviceName(prefs.provider)),
              })
            : tr("Turned into text on {computer}", { computer: here() }),
      ),
      section("ask", tr("Ask before"), tr(askNames[prefs.reviewMode])),
      section(
        "access",
        tr("Access"),
        tr(off ? "Something is off" : "Everything is on"),
        { warn: off },
      ),
      section(
        "shortcut",
        tr("Shortcut"),
        prefs.shortcutKeys.join(" ") || tr("Not set"),
        { warn: !prefs.shortcutKeys.length && !prefs.shortcutFixed },
      ),
      prefs.platform !== "linux" &&
        row(
          tr("Show Opensky in"),
          "",
          segments(
            tr("Show Opensky in"),
            [
              ["bar", tr(places[0])],
              ["dock", tr(places[1])],
              ["both", tr("Both")],
            ],
            prefs.show,
            attempt((value) => set("show", value)),
          ),
        ),
      prefs.startAtLoginAvailable &&
        toggles(
          tr("Open at login"),
          "",
          prefs.startAtLogin,
          attempt((on) => sky.invoke("startAtLogin", on).then(applyPrefs)),
        ),
      section("more", tr("More"), "", {
        value: tr("Version {version}", { version: prefs.version }),
      }),
    ];
  },
  ai() {
    const service = serviceFor(prefs.provider);
    const chat = prefs.provider === "chatgpt";
    const list = chat
      ? chatModels.map((m) => ({ ...m, connection: "chatgpt" }))
      : (service?.models || []).filter((m) => !m.live || m.id === prefs.model);
    const current = prefs.provider + " " + prefs.model;
    const key = (m) => m.connection + " " + m.id;
    if (prefs.model && !list.some((m) => key(m) === current))
      list.push({
        connection: prefs.provider,
        id: prefs.model,
        name: modelName(prefs.model),
        detail: tr("The one you chose"),
      });
    const pair = livePair(prefs.provider);
    const live = isLive(prefs.provider);
    const name = tr(serviceName(prefs.provider));
    return [
      section(
        "switch",
        name,
        prefs.configured ? aiStatus() : tr("Not set up yet"),
        { value: tr("Switch") },
      ),
      list.length > 0 && h(".lab", null, tr("Model")),
      list.length > 0 &&
        choices(
          tr("Model"),
          list.map((m, i) => ({
            value: key(m),
            title: m.name,
            detail: tr(m.detail),
            badge: !i && list.length > 1 && !live && tr("Suggested"),
          })),
          current,
          attempt((value) => {
            const at = value.indexOf(" ");
            return connect(value.slice(0, at), value.slice(at + 1));
          }),
        ),
      (chat ||
        browsable.includes(prefs.provider) ||
        ["custom", "ollama"].includes(prefs.provider)) &&
        section("models", tr("More models"), ""),
      chat &&
        row(
          tr("Speed"),
          tr("Fast uses more of your plan"),
          segments(
            tr("Speed"),
            [
              ["", tr("Normal")],
              ["priority", tr("Fast")],
            ],
            prefs.speed === "ultrafast" ? "priority" : prefs.speed,
            attempt((value) => set("speed", value)),
          ),
        ),
      pair &&
        toggles(
          tr("Live conversation"),
          live
            ? tr("Your voice and screen go to {service} while you talk", {
                service: name,
              })
            : tr("Follows along as you talk. Costs more."),
          live,
          attempt((on) => {
            const next = on ? pair.live : pair.quiet;
            return connect(next.connection, next.id);
          }),
        ),
    ];
  },
  models() {
    const list = h("div", null, tip(tr("Looking…")));
    const find = h("input.find", {
      placeholder: tr("Search models"),
      "aria-label": tr("Search models"),
    });
    sky.invoke("models").then(
      (models) => {
        find.oninput = () => {
          const query = find.value.trim().toLowerCase();
          const shown = models
            .filter((m) => m.id.toLowerCase().includes(query))
            .slice(0, 60);
          list.replaceChildren(
            shown.length
              ? choices(
                  tr("Model"),
                  shown.map((m) => ({
                    value: m.id,
                    title: modelName(m.id),
                    detail: modelName(m.id) === m.id ? "" : m.id,
                  })),
                  prefs.model,
                  attempt(async (id) => {
                    await connect(prefs.provider, id);
                    go("ai");
                  }),
                )
              : tip(tr("Nothing found. Only models that can see are listed.")),
          );
          refresh();
        };
        find.oninput();
      },
      (error) => {
        list.replaceChildren(tip(tr(reason(error)), "warn"));
        refresh();
      },
    );
    return [find, list];
  },
  switch() {
    const setup = (step) => () => sky.invoke("openSetup", step).catch(fail);
    return [
      opens("ChatGPT", tr("Uses the plan you already have"), setup("chatgpt")),
      opens(
        tr("On {computer}", { computer: here() }),
        tr("Private and free. One 1.9 GB download."),
        setup("local"),
      ),
      opens(
        tr("API key"),
        tr("OpenAI, Google, OpenRouter, Vercel and more"),
        setup("key"),
      ),
      opens(
        tr("Your own server"),
        tr("On your network or online"),
        setup("server"),
      ),
      tip(tr("Your current AI stays connected until the new one works.")),
    ];
  },
  voice() {
    const vp = prefs.voiceprint || {};
    const vpLevelNames = { loose: "宽松", normal: "标准", strict: "严格" };
    const vpDetail = !vp.enrolled
      ? "未录入（点击录入只听本人说话）"
      : prefs.voiceprintEnabled
        ? `已开启 · ${vpLevelNames[prefs.voiceprintLevel] || "标准"}`
        : "已录入 · 暂未开启";
    return [
      toggles(
        tr("Voice"),
        tr(prefs.voice ? "Say it instead of typing" : "You can still type"),
        prefs.voice,
        attempt((on) => set("voice", on)),
      ),
      section("language", tr("Language"), languageName(prefs.language)),
      prefs.voice &&
        toggles(
          "防咳嗽与杂音误打断",
          "自动过滤咳嗽、清嗓、敲键盘和突发杂音，不打断正在执行的任务",
          prefs.antiNoiseInterrupt !== false,
          attempt((on) => set("antiNoiseInterrupt", on)),
        ),
      prefs.voice && section("voiceprint", "声纹检测（防他人干扰）", vpDetail),
      prefs.voice &&
        toggles(
          tr("Start listening when Opensky opens"),
          prefs.hears === "ai" &&
            tr(
              "Your voice and screen go to {service} until you stop. This can cost money.",
              { service: tr(serviceName(prefs.provider)) },
            ),
          prefs.autoListen,
          attempt((on) => set("autoListen", on)),
        ),
      hearing(),
    ];
  },
  voiceprint() {
    const vp = prefs.voiceprint || { enrolled: false, samples: 0 };
    const prompts = [
      "灵驭你好，帮我打开浏览器",
      "今天天气不错，查一下最新消息",
      "关闭当前窗口，回到桌面",
    ];
    let step = vp.samples >= 3 ? 0 : vp.samples || 0;
    let busyRec = false;
    const statusEl = h("p.sp2", null, vp.enrolled
      ? `已录入 ${vp.samples} 段声纹样本，旁人说话或电视声音将自动忽略。`
      : "录制 3 句简短语音（每句约 2.6 秒），灵驭将只响应你本人的声音。");
    const promptEl = h("div.vp-prompt", null, `第 ${step + 1}/3 句：「${prompts[step]}」`);
    const dots = [0, 1, 2].map((i) =>
      h("span.vp-dot" + (i < (vp.samples || 0) ? ".ok" : "")),
    );
    const recBtn = btn("pri", vp.enrolled ? "重新录入声纹 (第 1/3 句)" : `开始录制第 ${step + 1}/3 句`, async () => {
      if (busyRec) return;
      busyRec = true;
      const isReset = step === 0;
      recBtn.disabled = true;
      recBtn.textContent = "正在录制 (请清晰朗读 2.6 秒)…";
      statusEl.textContent = `请朗读：「${prompts[step]}」`;
      try {
        let mic;
        try {
          mic = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch {
          mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        let ctx;
        try {
          ctx = new AudioContext({ sampleRate: 16000, sinkId: { type: "none" } });
        } catch {
          ctx = new AudioContext({ sampleRate: 16000 });
        }
        const chunks = [];
        try {
          await ctx.audioWorklet.addModule("audio.js");
          const node = new AudioWorkletNode(ctx, "pcm", {
            processorOptions: { targetRate: 16000 },
          });
          node.port.onmessage = ({ data }) => chunks.push(new Uint8Array(data));
          ctx.createMediaStreamSource(mic).connect(node).connect(ctx.destination);
          await ctx.resume();
          await new Promise((r) => setTimeout(r, 2600));
        } finally {
          ctx.close().catch(() => {});
          mic.getTracks().forEach((t) => t.stop());
        }
        const total = chunks.reduce((s, c) => s + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let off = 0;
        for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
        const res = await sky.invoke("voiceprintEnroll", {
          audio: merged,
          rate: 16000,
          reset: isReset,
        });
        if (!res?.ok) {
          statusEl.textContent = res?.error || "录制失败，请靠近麦克风重试。";
          recBtn.textContent = `重试第 ${step + 1}/3 句`;
        } else if (res.done) {
          statusEl.textContent = "声纹录入完成并已自动开启！";
          if (res.prefs) applyPrefs(res.prefs);
          go("voiceprint");
        } else {
          step = res.count;
          dots.forEach((d, idx) => d.classList.toggle("ok", idx < res.count));
          promptEl.textContent = `第 ${step + 1}/3 句：「${prompts[step]}」`;
          statusEl.textContent = `已完成 ${res.count}/3 句，请继续录制下一句。`;
          recBtn.textContent = `开始录制第 ${step + 1}/3 句`;
        }
      } catch (e) {
        statusEl.textContent = "无法访问麦克风：" + reason(e);
        recBtn.textContent = `重试第 ${step + 1}/3 句`;
      } finally {
        busyRec = false;
        recBtn.disabled = false;
      }
    });
    const clearBtn = vp.enrolled && btn("sec", "清除声纹", async () => {
      applyPrefs(await sky.invoke("voiceprintClear"));
    });
    const levelNames = [
      ["loose", "宽松（环境嘈杂或感冒时推荐）"],
      ["normal", "标准（平衡防误拒与防他人干扰）"],
      ["strict", "严格（多人近距离办公环境推荐）"],
    ];
    return [
      vp.enrolled &&
        toggles(
          "启用声纹检测",
          "仅响应已录入的本人声纹，自动忽略他人说话",
          prefs.voiceprintEnabled,
          attempt((on) => set("voiceprintEnabled", on)),
        ),
      h(
        "div.vp-card",
        null,
        h("div.vp-dots", null, ...dots),
        promptEl,
        statusEl,
        h("div.vp-row", null, recBtn, clearBtn),
      ),
      vp.enrolled &&
        choices(
          "匹配严格度",
          levelNames.map(([value, label]) => ({ value, title: label })),
          prefs.voiceprintLevel || "normal",
          attempt((v) => set("voiceprintLevel", v)),
        ),
      tip("所有声纹特征均以数学向量形式保存在本机，永不上传任何录音。"),
    ];
  },
  language() {
    const find = h("input.find", {
      placeholder: tr("Search {count} languages", {
        count: prefs.languages.length,
      }),
      "aria-label": tr("Search languages"),
    });
    const list = h("div");
    const all = [
      {
        value: "auto",
        title: tr("Automatic"),
        detail: tr("Switches as you do"),
        badge: tr("Suggested"),
      },
      ...prefs.languages.map((l) => ({
        value: l.id,
        title: l.native || l.label,
        detail:
          l.whisper === false && prefs.hears === "here"
            ? tr("Typing only")
            : l.native && l.native !== l.label
              ? l.label
              : "",
      })),
    ];
    find.oninput = () => {
      const query = find.value.trim().toLowerCase();
      const shown = all.filter(
        (l) =>
          // Some have no name on this computer. A search by code finds them.
          (query || l.title !== l.value) &&
          (l.value + " " + l.title + " " + l.detail)
            .toLowerCase()
            .includes(query),
      );
      list.replaceChildren(
        shown.length
          ? choices(
              tr("Language"),
              shown,
              prefs.language,
              attempt((id) => set("language", id)),
            )
          : tip(tr("No language with that name.")),
      );
    };
    find.oninput();
    return [find, list];
  },
  ask() {
    const never = prefs.reviewMode === "never";
    return [
      choices(
        tr("Ask before"),
        [
          {
            value: "matters",
            title: tr("Only when it matters"),
            detail: tr("Moving, sending, buying, deleting or recording."),
            badge: tr("Suggested"),
          },
          {
            value: "all",
            title: tr("Every click and keystroke"),
            detail: tr("Slower. You approve each step."),
          },
          {
            value: "never",
            title: tr("Never"),
            detail: tr("Opensky acts without checking with you."),
          },
        ],
        prefs.reviewMode,
        attempt((mode) => set("reviewMode", mode)),
      ),
      tip(
        tr(
          never
            ? "A wrong click could send, buy or delete something. Stop still works at any time."
            : "You can always say or press Stop.",
        ),
        never && "warn",
      ),
    ];
  },
  access() {
    const note = tip(tr("The test stays on {computer}.", { computer: here() }));
    const test = btn("sec", tr("Test everything"), async () => {
      test.disabled = true;
      test.textContent = tr("Testing…");
      try {
        prefs.permissions = await sky.invoke("testAccess");
        note.textContent = tr("Tested just now. Everything works.");
        note.className = "tip ok";
      } catch (error) {
        note.textContent = tr(reason(error));
        note.className = "tip warn";
      } finally {
        test.disabled = false;
        test.textContent = tr("Test everything");
      }
    });
    return [...accessRows().map((r) => r.node), note, two(test)];
  },
  shortcut() {
    if (prefs.shortcutFixed)
      return [
        tip(
          tr(
            "Your desktop doesn’t let apps set this. Add a shortcut in its keyboard settings that opens Opensky.",
          ),
        ),
      ];
    return [
      caps(prefs.shortcutKeys),
      tip(tr("Opens and hides Opensky from any app.")),
      two(btn("sec", tr("Change"), () => recordShortcut())),
    ];
  },
  more() {
    return [
      section(
        "commands",
        tr("What you can say"),
        tr("Quick commands that skip your AI"),
      ),
      section(
        "instructions",
        tr("Instructions"),
        tr("How Opensky should work with you"),
      ),
      // Elsewhere Opensky has its own pointer, so there is nothing to pause.
      prefs.platform === "linux" &&
        row(
          tr("Pause when I move the mouse"),
          "",
          segments(
            tr("Pause when I move the mouse"),
            [
              ["sensitive", tr("Easily")],
              ["standard", tr("Normal")],
              ["controller", tr("Less")],
            ],
            prefs.pointerMode,
            attempt((mode) => set("pointerMode", mode)),
          ),
        ),
      toggles(
        tr("Slower mouse"),
        tr("So you can follow along"),
        prefs.slow,
        attempt((on) => set("slow", on)),
      ),
      prefs.controlNames &&
        prefs.provider !== "minicpm" &&
        toggles(
          tr("Share button names"),
          tr("Helps your AI find things. Names can include private text."),
          prefs.shareControls,
          attempt((on) => set("shareControls", on)),
        ),
      
      opens(tr("Set up again"), "", () =>
        sky.invoke("openSetup", "welcome").catch(fail),
      ),
      opens(
        "灵驭 · 官方免费开源（GPL-3.0）",
        "github.com/zejazefugob456-ctrl/lingyu",
        () =>
          sky
            .invoke("openLink", "https://github.com/zejazefugob456-ctrl/lingyu")
            .catch(fail),
      ),
      tip("本软件为官方免费开源项目，若你是花钱购买的请谨防倒卖并及时退款。作者微信：alpwdx"),
    ];
  },
  commands() {
    const own = prefs.languages.find((l) => l.id === prefs.language)?.examples;
    return [
      h(
        ".cmds",
        null,
        ...[
          ...(own && prefs.language !== "en"
            ? own.map((text) => ["“" + text + "”", ""])
            : []),
          ["“Scroll down”", "Any page"],
          ["“Open Calculator”", "Any app"],
          ["“Press Command A”", "Any keys"],
          ["“Type Hello”", "Where you’re typing"],
          ["“Show numbers”", "Then “Click 6”"],
          ["“Point to the Search button”", ""],
          ["“Take a screenshot”", "To the clipboard"],
          ["“Record 10”", "Seconds of video"],
        ].map(([say, what]) =>
          h("div", null, h("bdi", null, say), h("span", null, tr(what))),
        ),
      ),
      tip(tr("These happen right away, without your AI.")),
    ];
  },
  instructions() {
    const area = h("textarea.area", {
      "aria-label": tr("Instructions"),
      placeholder: tr("For example: use metric units, and keep emails short."),
      maxlength: 3000,
      dir: "auto",
    });
    area.value = prefs.preferences;
    return [
      area,
      tip(
        tr("Sent to {service} with your requests. Don’t put passwords here.", {
          service: tr(serviceName(prefs.provider)),
        }),
      ),
      two(
        btn(
          "pri",
          tr("Save"),
          quietly(async () => {
            await set("preferences", area.value);
            go("more");
          }),
        ),
      ),
    ];
  },
  updates() {
    const checkBtn = btn("sec", tr("Check now"), async () => {
      if (checkBtn.disabled) return;
      checkBtn.disabled = true;
      checkBtn.textContent = "正在检查更新…";
      try {
        await sky.invoke("checkUpdates");
      } catch {
      } finally {
        checkBtn.disabled = false;
        checkBtn.textContent = tr("Check now");
      }
    });
    return [
      row("灵驭 " + (prefs.version || "1.0"), prefs.updateProgress, ""),
      prefs.packaged &&
        toggles(
          tr(prefs.updatesItself ? "Update automatically" : "Check every day"),
          "",
          prefs.automaticUpdates,
          attempt((on) => set("automaticUpdates", on)),
        ),
      two(
        checkBtn,
        prefs.updateReady &&
          btn(
            "pri",
            "立即重启更新",
            quietly(() => sky.invoke("restartUpdate")),
          ),
      ),
    ];
  },
};
const titles = {
  ai: ["Your AI", "main"],
  models: ["More models", "ai"],
  switch: ["Switch AI", "ai"],
  voice: ["Voice", "main"],
  voiceprint: ["声纹检测", "voice"],
  language: ["Language", "voice"],
  ask: ["Ask before", "main"],
  access: ["Access", "main"],
  shortcut: ["Shortcut", "main"],
  more: ["More", "main"],
  commands: ["What you can say", "more"],
  instructions: ["Instructions", "more"],
  updates: ["Updates", "more"],
};

let recording = false;
function stopRecording() {
  if (!recording) return;
  recording = false;
  window.removeEventListener("keydown", onShortcutKey, true);
}
// Electron's names for the keys. The physical key counts, so the shortcut
// stays the same on every keyboard layout.
function keyOf({ code }) {
  if (code === "Space") return "Space";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F\d{1,2}$/.test(code)) return code;
  return {
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Enter: "Enter",
    Tab: "Tab",
  }[code];
}
async function onShortcutKey(event) {
  event.preventDefault();
  event.stopPropagation();
  if (event.code === "Escape") return cancelRecording();
  const key = keyOf(event);
  if (!key || event.repeat) return;
  const held = [
    event.metaKey && (prefs.platform === "darwin" ? "Command" : "Super"),
    event.ctrlKey && "Control",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
  ].filter(Boolean);
  stopRecording();
  const result = await sky
    .invoke("shortcut", "change", [...held, key].join("+"))
    .catch(() => ({ error: "unsuitable" }));
  if (!result?.error) return go("shortcut");
  const owner =
    result.owner === "input"
      ? tr("switching keyboards")
      : result.owner === "system" || !result.owner
        ? ""
        : result.owner;
  draw1(
    "Shortcut",
    "shortcut",
    result.keys?.length ? caps(result.keys) : caps([]),
    tip(
      result.error === "unsuitable"
        ? tr("Hold Control, Option or Command and press another key with it.")
        : owner
          ? tr("{app} already uses this one. Pick another.", { app: owner })
          : tr("Another app already uses this one. Pick another."),
      "warn",
    ),
    two(
      btn(
        "sec",
        tr("Keep {keys}", { keys: prefs.shortcutKeys.join(" ") }),
        () => go("shortcut"),
      ),
      btn("pri", tr("Try again"), () => recordShortcut()),
    ),
  );
}
function cancelRecording() {
  stopRecording();
  sky.invoke("shortcut", "cancel");
  go("shortcut");
}
async function recordShortcut() {
  await sky.invoke("shortcut", "record");
  recording = true;
  const box = caps([], "rec");
  box.append(tr("Press the keys you want"));
  draw1(
    "Shortcut",
    "shortcut",
    box,
    tip(
      tr(
        prefs.platform === "darwin"
          ? "Use Control, Option or Command with another key."
          : "Use Ctrl or Alt with another key.",
      ),
    ),
    two(btn("sec", tr("Cancel"), cancelRecording)),
  );
  window.addEventListener("keydown", onShortcutKey, true);
}

// Draw a page under its title. The main page keeps the bar on top instead.
function draw1(title, back, ...nodes) {
  const main = !title;
  panel.classList.toggle("paged", !main);
  $("settings").replaceChildren(
    ...(main
      ? []
      : [
          h(
            ".head",
            null,
            round("", tr("Back"), "back", () => go(back)),
            h(
              "span",
              { role: "heading", "aria-level": "1", tabindex: "-1" },
              tr(title),
            ),
            round("", tr("Close"), "close", closeSettings),
          ),
        ]),
    ...nodes.flat().filter(Boolean),
  );
}
const positions = new Map();
function go(next) {
  stopRecording();
  const settings = $("settings");
  const from = page;
  const [title, back] = titles[next] || [];
  if (back === from) positions.set(from, settings.scrollTop);
  page = next;
  draw1(title, back, pages[next]());
  const opener = settings.querySelector(`[data-page="${from}"]`);
  settings.scrollTop = opener ? (positions.get(next) ?? 0) : 0;
  refresh();
  if (opener) return opener.focus();
  // Start at the search field or the title, so Tab reaches the controls next.
  if (next !== "main")
    settings.querySelector("input.find, [role=heading]").focus();
}
let settingsOpenedAt = 0;
async function openSettings(next = "main") {
  if (prefs?.wayland) return;
  if (!prefs) {
    try {
      prefs = await sky.invoke("settings");
    } catch {
      return;
    }
    if (prefs?.wayland) return;
  }
  if (typeof voice !== "undefined" && voice) {
    try { stopVoice?.(); } catch {}
  }
  const memDrawer = document.getElementById("memDrawer");
  if (memDrawer) memDrawer.hidden = true;
  closeSheet();
  positions.clear();
  page = "";
  settingsOpenedAt = performance.now();
  $("settings").hidden = false;
  go(Object.hasOwn(pages, next) ? next : "main");
}
function closeSettings() {
  if (recording) sky.invoke("shortcut", "cancel");
  stopRecording();
  $("settings").hidden = true;
  $("settings").replaceChildren();
  panel.classList.remove("paged");
  page = "";
  refresh();
  input.focus();
}
function settingsBack() {
  const back = titles[page]?.[1];
  if (back) go(back);
  else closeSettings();
}
// Draw the open page again when something changed, but keep the place, what
// is being typed and the focused control.
function applyPrefs(next) {
  prefs = next;
  input.lang = prefs.language === "auto" ? "" : prefs.language;
  refresh();
  if (
    !page ||
    recording ||
    ["instructions", "models", "language", "voiceprint"].includes(page)
  )
    return;
  const top = $("settings").scrollTop;
  const list = () => [...$("settings").querySelectorAll("button, input")];
  const at = list().indexOf(document.activeElement);
  const [title, back] = titles[page] || [];
  draw1(title, back, pages[page]());
  $("settings").scrollTop = top;
  list()[at]?.focus({ preventScroll: true });
}

$("gear").onclick = () =>
  $("settings").hidden ? openSettings() : closeSettings();
// Clicking anywhere else closes Settings, in the bar or in another app. Not
// while that would lose something: text that isn't saved, keys being recorded
// or a permission people are turning on in the system's own settings.
function leaveSettings(ev) {
  if ($("settings").hidden || recording) return;
  // Ignore transient window blur events within 220ms of opening Settings on Windows
  if (ev?.type === "blur" && performance.now() - settingsOpenedAt < 220) return;
  const area = $("settings").querySelector("textarea");
  if (area && area.value !== prefs?.preferences) return;
  if (page === "access" && accessRows().some((r) => r.off)) return;
  closeSettings();
}
window.addEventListener("blur", leaveSettings);
panel.addEventListener("pointerdown", ({ target }) => {
  if (!$("settings").contains(target) && !$("gear").contains(target))
    leaveSettings();
});
sky
  .invoke("settings")
  .then(async (saved) => {
    setPlatform(saved.platform);
    setUiLanguage(saved.locale);
    applyPrefs(saved);
    // A login launch stays quiet: no microphone, screen or ChatGPT process
    // until the bar is opened and the person asks.
    if (
      !saved.wayland &&
      !saved.startedAtLogin &&
      saved.onboarded &&
      !saved.autoListen &&
      saved.provider === "chatgpt"
    )
      sky.send("warm");
    settled = true;
    offer();
    await listenOnOpen();
  })
  .catch(fail);
