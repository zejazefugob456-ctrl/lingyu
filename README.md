<p align="center">
  <img src="assets/lingyu-icon-512.png" alt="Lingyu (灵驭) Logo" width="128" height="128" />
</p>

<h1 align="center">灵驭 · Lingyu</h1>

<p align="center">
  <strong>Ultra-low-latency Windows &amp; macOS AI desktop voice &amp; vision controller (v3.77.0 Flagship).</strong><br />
  4-Tile Zero-Latency Cloud &amp; 100% KV Cache · Adaptive Reasoning Chain · 240-Round 3-Mode Intelligent Completion · ~120ms Smart Voice Barge-In &amp; Mid-Task Steering · 99.9% Bullseye Magnetic Snap 2.0.
</p>

<p align="center">
  <a href="README.md"><strong>English</strong></a> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img alt="Release: v3.77.0" src="https://img.shields.io/badge/Release-v3.77.0-38d9b5.svg" />
  <img alt="License: GPL-3.0" src="https://img.shields.io/badge/License-GPL--3.0-38d9b5.svg" />
  <img alt="Platform: Windows & macOS" src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20macOS%20(Apple%20Silicon%20%26%20Intel)-e8c782.svg" />
  <img alt="Node.js >= 22" src="https://img.shields.io/badge/Node.js-%3E%3D22.13-28c5a2.svg" />
  <img alt="ASR: SenseVoiceSmall" src="https://img.shields.io/badge/Local%20ASR-SenseVoiceSmall%20int8-38d9b5.svg" />
  <img alt="Based on Opensky" src="https://img.shields.io/badge/Based%20on-Opensky%20(MIT)-6b7280.svg" />
</p>

<p align="center">
  <img src="assets/preview.png" alt="Lingyu Command Deck Preview" width="880" />
</p>

> [!IMPORTANT]
> **Official Free & Open-Source Software (GPL-3.0):** Lingyu is published for free at `https://github.com/zejazefugob456-ctrl/lingyu`. Beware of unauthorized paid resellers. If you paid a third party for a packaged copy, please request a refund. Official contact (WeChat): **`alpwdx`**.

---

## ✨ What is Lingyu?

**Lingyu (灵驭)** is an independent **Windows & macOS (Apple Silicon & Intel)** open-source AI desktop assistant originally based on [Opensky](https://github.com/saadkamal/opensky) (MIT).

It lets you speak naturally in Chinese or English to control your desktop, apps, browsers, and games — engineered from the ground up for **extreme responsiveness**, **zero-quota local Chinese speech recognition**, **uninterrupted continuous execution**, and **zero accidental or missed clicks**.

### 🚀 Quick Download & One-Click Install (`v3.77.0` · Windows & macOS · Auto OTA Updates)

| Platform | Package | Official GitHub | China High-Speed Mirror |
| :--- | :--- | :---: | :---: |
| **Windows 10/11 (x64)** | `Lingyu-v3.77.0-win-x64.zip` (129.7 MB) | [Download](https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-win-x64.zip) | [Mirror](https://v6.gh-proxy.org/https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-win-x64.zip) |
| **macOS Apple Silicon (M1–M4)** | `Lingyu-v3.77.0-mac-arm64.dmg` (120.7 MB) | [Download](https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-mac-arm64.dmg) | [Mirror](https://v6.gh-proxy.org/https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-mac-arm64.dmg) |
| **macOS Intel (x64)** | `Lingyu-v3.77.0-mac-x64.dmg` (124.9 MB) | [Download](https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-mac-x64.dmg) | [Mirror](https://v6.gh-proxy.org/https://github.com/zejazefugob456-ctrl/lingyu/releases/download/v3.77.0/Lingyu-v3.77.0-mac-x64.dmg) |

- **Windows 10/11 (x64)**: Extract all and double-click `0-一键全部安装灵驭.bat` (auto-installs the app, configures Python + SenseVoiceSmall local ASR via fast mirrors, and creates admin shortcuts).
- **macOS (Apple Silicon M1–M4 & Intel) — Recommended 1-Line Zero-Quarantine Install (never shows "app is damaged", opens immediately)**:
  Open Terminal (`⌘ + Space` → `Terminal`) and paste:
  ```bash
  curl -fsSL https://gh-proxy.com/https://raw.githubusercontent.com/zejazefugob456-ctrl/lingyu/main/scripts/install-mac.sh | bash
  ```
  > If you already dragged `Lingyu.app` manually from a browser-downloaded `.dmg`, run once in Terminal: `xattr -cr /Applications/Lingyu.app && codesign --force --deep --sign - /Applications/Lingyu.app && open /Applications/Lingyu.app`.

### 🏆 Why Lingyu v3.77.0 Rivals & Surpasses Skydive, Freefall, Opensky, OpenDive & OpenSkydive

| Capability | **Lingyu v3.77.0** | Skydive | Freefall | Opensky | OpenSkydive | openSkydive |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **4-Tile Zero-Latency Cloud + 100% KV Cache** | **✅ 1024px 4-Tile + Block-Stride KV + TLS Pre-Warm** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Adaptive Reasoning Chain (`minimal`/`low`/`medium`)** | **✅ Instant Atomic + Auto-Deep on Hard Recovery** | ❌ | ❌ | Fixed | ❌ | ❌ |
| **3-Mode Intelligent Completion (240-Round Session)** | **✅ 0ms Normal + 180ms Screen-Change Wakeup** | ❌ | ❌ | ❌ | ❌ | Partial |
| **~120ms Smart Voice Barge-In & Mid-Task Steering** | **✅ Acoustic Stop + Instant Preempt Redirect** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **LingTong Pre-Scanned Live-DOM + 99.9% Bullseye Snap** | **✅ 0.02 ms RAM + 20u Isolated Snap + 1600px HD** | Cloud ~400ms | ❌ | ❌ | ❌ | Partial |
| **Native OS OCR Click / Double-Click / Right-Click** | **✅ Warm ~12–60 ms WinRT + Vision** | Cloud | ❌ | ❌ | macOS only | Partial |
| **Silent-Sink Mic + CPU-Adaptive SenseVoiceSmall** | **✅ WASAPI-Stall-Free + 80ms Speculative ASR** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Win + Mac 1-Click Installer + Multi-Mirror OTA** | **✅ Parallel Race + SHA-256 Verified** | Closed | Manual | Manual | macOS only | Manual |

### Key Highlights (v3.77.0 Flagship · Zero-Latency Cloud × Adaptive Reasoning × 240-Round Intelligent Completion × Smart Barge-In)

- **👁️ LingTong Semantic Live-DOM Radar & Cross-Layout Memory (`v3.12.0`)**
  - **Persistent Compiled C# UIA Daemon**: Silently pre-warmed after boot, auto-skips Lingyu's own overlay/minimized windows, and penetrates 16-level Chromium / Electron / Office / WeChat / Windows trees.
  - **80 ms Speech-Onset Speculative Pre-Scan (`0.02 ms` RAM hit)**: Pre-indexes the active window while you are still speaking; the instant you finish, clicks, double-clicks, right-clicks, or focuses Search/Input boxes + types + presses Enter in **24–45 ms with 0 tokens**.
  - **Cross-Layout Neuro-Symbolic 16-Step Memory**: Saves `AutomationElement.FromPoint` semantic anchors (`{ name, role }`) per step — even if windows move, resize, switch monitors, or toggle dark mode, Lingyu self-heals to exact `0.1px` coordinates with **0 tokens**.
- **⚡ CloudTurbo Hyper-Speed & Post-LLM Magnetic Coordinate Snapper (`v3.16.0–v3.17.0`)**
  - **`0.091 ms` Perceptual 16×9 Frame-Delta Engine**: Replaces clock-tick/cursor-blink-sensitive `SHA-256` with perceptual grid diffing, skipping redundant 1,500-token image re-uploads on truly static screens (~400 ms saved/round) and highlighting changed popup regions (`【画面变化区】(x0..x1,y0..y1)`) for instant cloud focus.
  - **`0.093 ms` Post-LLM Magnetic Bullseye Snapper**: Before executing a cloud click, if the model aimed slightly off-center (≤16 norm units) near a single unambiguous interactive UIA control, Lingyu magnetically snaps it to the control's exact `0.1px` center (safely disabled on crowded toolbars, wide text-caret Edit boxes, and card games).
  - **Full-Stack Cloud Overdrive**: 45 ms parallel `semanticMap` race, `1080px Q64` bandwidth cut (~45% smaller frames), 900 ms `_preShot` reuse, 50% leaner system prompt, 10-turn Codex thread rotation, and sliding-window context compaction + Action Ledger for zero-degradation 80–120 round long tasks.
- **🎙️ LingVoice Hyper-Sensory Streaming Voice Kernel (`v3.13.0`)**
  - **Semantic Adaptive EOU**: `140 ms` ultra-fast reflex on atomic/urgent commands, automatically extending to `560 ms` breath window whenever a live partial ends on a continuation cue — never chopping off multi-step workflow dictations.
  - **`0 ms` Spoken Self-Correction**: Saying *"Open WeChat, no wait, open NetEase Music"* automatically strips the false start and executes the corrected intent.
  - **Zero-Latency Streaming Barge-In & 9 s Pre-Transcription**: Aborts running tasks mid-speech the instant *"Stop / Cancel"* appears in the stream; strips ASR tags & ambient fillers; repairs high-frequency homophones; unifies smart voice queueing across Codex, OpenAI, Gemini, and DeepSeek.
- **🔄 Hybrid Zero-Token Pipelines & Autonomous 120-Round Long-Task Engine (`v3.11.0`)**
  - **Partial-Local + Seamless Cloud Handoff**: Multi-step requests execute all local/OCR/type/wait-for-text prefix steps in milliseconds with 0 tokens, handing only the remaining semantic steps (plus a completed-steps ledger) to the cloud LLM.
  - **Natural-Language Voice Workflows & Checkpoints**: Save, record, replay, and delete multi-step workflows by voice; autonomous 120-round Codex / 80-round API long-task budgets with `StuckGuard` anti-loop recovery and persistent `Resume Task` checkpoints.
- **🎙️ Silent-Sink Microphone Engine & 3-Layer Anti-Noise Shield (`v3.32.0 + v3.72.0`)**
  - **WASAPI-Stall-Free Audio Capture (`sinkId: { type: "none" }`)**: Eliminates Windows USB/virtual headset speaker-clock stalls, paired with an auto-resampling AudioWorklet, 2-channel USB mic fallback, and full Electron permission whitelist.
  - **3-Layer Execution-Phase Noise Shield**: 120 ms / 200 ms speech gating, strict multi-char emergency stop, and junk-queue filtering so ambient sounds never interrupt running desktop tasks.
- **🌐 Parallel Multi-Mirror SHA-256 OTA & High-DPI 0.1px Precision (`v3.9.2–v3.10.0`)**
  - Races `gh-proxy.com`, `gh.llkk.cc`, and `github.com` with JSON validation and per-mirror SHA-256 verification; fixes high-DPI (125%/150%/200%) click offset and upgrades GDI downscaling to `HALFTONE(4)`.
- **🐾 Cyber-Cat Taskbar Hero Idle Roguelike + Complete Cat Sanctuary RPG (0 ms Voice Impact)**
  - **60fps Studio-Sprite Taskbar Battle Strip (`584×106`)**: 6 distinct anime Cyber-Cat Hero classes (Frontline Melee Dash-Strikes vs Backline Ranged Casting), individual hero HP bars, 6 multi-layer class skill animations, Boss Warning siren, 35s Boss Enrage, multi-stage monster/boss disintegration & hero revive VFX, `1×/2×` speed, and smart low-power throttling when hidden.
  - **7 Chapters × 12 Stages (84 Stages) + Endless Abyss**: True 30-day balanced progression with Recommended DPS traffic-light indicators, default farm-current-stage safety + 1-click `⏭️ Next Stage`, and daily 5× double-drop bonus.
  - **7-Slot Full-Body Diablo Gear & Visual Split Backpack (120 Slots)**: Weapon, Helm, Armor, Gloves, Boots, Ring & Amulet across 8 rarities (`Common → Celestial`), live green/red stat-delta comparison, `+15` Enhance, Affix Reforge, Lock protection, 4/7-piece Set Resonance, 1-click Full-Squad Auto-Equip, and automatic overflow Stardust salvage.
  - **Standalone AAA Constellation Rune Window (`1120×700`)**: 33 interconnected prerequisite nodes across 4 paths + Keystones & Mythic Capstones, `+5 / Max` bulk upgrades, 3 official recommended builds + 3 custom presets, and free respec.
  - **Original 124 BPM Cyber-Synthwave BGM + 6-Class Layered SFX + Interactive Resource Acquisition Guides**: Hover/click any of the 8 resources to jump straight to its earning screen, plus zero-token voice shortcuts (*"打开符文"*, *"进入无尽模式"*, *"两倍速挂机"*, *"关闭游戏音乐"*, *"挑战下一关"*).
- **🎯 Cross-Platform Native OS Text-Direct Click (0 Token)**
  - Uses native **Windows WinRT OCR** (with automatic CJK phrase clustering) and **macOS Apple Vision** (`VNRecognizeTextRequest`) — zero downloads. Say *"click Skip Ad"* / *"click Confirm"* to locate and click text directly without uploading screenshots.
- **👀 Zero-Token Background Screen Watcher**
  - Say *"watch screen, when Queue Ready appears remind me"* or *"watch screen, when Skip Ad appears click it"* — runs locally with zero tokens and fires the instant the text appears.
- **🔌 Zero-Dependency Native MCP Bridge**
  - Built-in JSON-RPC 2.0 Stdio MCP client (`mcp.json`) lets you connect any MCP server and inspect/invoke tools directly by voice.
- **🎭 Voice Personas + Natural-Language Voice Scheduled Automation + Combo Badges (`0.002 ms` overhead)**
  - Instantly switch between 6 built-in AI personalities by voice or 1 click in Command Deck (Minimalist, Sarcastic Butler, Dongbei Buddy, Cyber Commander, Warm Assistant, Esports Caster).
  - Original **zero-token voice scheduler**: say *"5 seconds later boss key"*, *"20 minutes later mute"*, or *"remind me to drink water in 3 minutes"* to automatically fire reminders, desktop actions, or saved skills right on time.
  - Live **Combo Streak**, **Best Speed (ms)**, and local **Achievement Badges** right inside the floating Command Deck.
- **🧩 Voice Skill Workshop & Zero-Token Compound Command Chaining**
  - Chain multiple actions naturally in one sentence (e.g., *"Open WeChat then open browser and mute"*) and execute locally in **<100 ms with 0 tokens**.
  - Create custom multi-step macros by voice and **1-click export/import `.lingyu-skill.json` community skill packs** directly from the Command Deck (with strict step-type allowlist validation) alongside a live **Zero-Token Telemetry HUD**.
- **🛡️ Local Speaker Verification (Voiceprint) + 3-Layer Anti-Cough Protection**
  - Pure local `<8 ms` MFCC + F0 voiceprint verification (3-sentence enrollment in Settings) silently ignores other speakers and TV audio — zero audio ever leaves your machine.
  - Frame-level ZCR/crest gating + utterance harmonic periodicity + native SenseVoice `<|Cough|>` event filtering prevent coughs, sneezes, and keyboard clicks from ever interrupting active tasks.
- **✨ Lossless Selection Magic (Zero-Screenshot Text Transform)**
  - Highlight any text or code and say *"translate selection"* / *"summarize selection"* / *"polish selection"* to pass exact lossless text to the LLM (3× faster, 90% fewer tokens, zero OCR typos).
- **⚡ Free, Ultra-Fast Local Chinese ASR (`0` cloud audio quota)**
  - Integrates quantized **SenseVoiceSmall (int8)** via `sherpa-onnx` behind a Whisper-compatible local HTTP server (`resources/sensevoice/sensevoice_server.py`).
  - Averages **33–42 ms** per utterance on modern CPUs (6 threads tuned), with RMS/peak silence gating and Chinese filler-hallucination filtering.
  - Seamlessly pairs with text+vision models like **`gpt-6.2-sol`** and **`gpt-6.1-sol`** without spending `gpt-6.3-astra` audio quota, while keeping native `24 kHz` audio when using `gpt-6.3-astra`.
- **🧠 Sub-Millisecond Pixel-Verified Action Cache (`0.187 ms`)**
  - Automatically learns successful single-step `click`, `double_click`, and `right_click` actions into a local `action-cache.json` (storing only compact `16×16` grayscale fingerprints of the `48×48` area around the button — **no screenshots stored**).
  - Next time you say the same command (e.g., *"Ready"*, *"Start"*, *"Send"*, *"Enter room"*), Lingyu verifies the live button pixels directly against the in-memory capture (`MAE ≤ 9`, non-blank check) in **`0.187 ms`** and clicks immediately — **~180 ms total, 0 cloud latency, 0 API quota**.
  - If the window moved, scrolled, or the button changed/disabled, it falls back seamlessly to the cloud vision model.
  - **Self-healing multi-step workflow memory (`app/lingyu/sequence-cache.js`)**: Automatically learns clean 2–8 step sequences (with per-step pixel anchors, `0.2 ms` Step-0 instant gate, adaptive wait, auto-prune after 2 consecutive failures, detour rejection, high-risk action blacklist for pay/delete/send, and seamless mid-sequence cloud handoff).
- **🚀 Speculative Dual-Pipeline & Adaptive VAD**
  - **Adaptive end-of-speech pause**: `180 ms` for crisp short commands (≤ 0.7 s speech), `240 ms` for longer multi-clause sentences.
  - **Zero-wait submit**: Both local transcription (`~35 ms`) and screen capture (`~35 ms`) kick off **in parallel during the silence window** (`120 / 160 ms`), so both are already ready the instant you finish speaking.
  - **Idle background thread rotation**: Automatically rotates long cloud sessions after 16 turns while idle (`0 ms` impact) so response speed never degrades over time.
- **🎙️ Continuous Voice Queue & Polite Input Handling**
  - Keeps listening continuously without dropping the mic or cancelling the running step; follow-up commands queue up (up to 10) and execute in order.
  - Filters out non-typing Windows keys (CapsLock/NumLock/IME/Shift/Ctrl/Alt/Win/volume/media) so you never get falsely interrupted by *"You took control"*.
  - Press **`Esc`** or click **Stop** anytime to halt instantly.
- **🖥️ Elevated Windows 11 GDI Capture & Game-Friendly Input**
  - Automatically switches to a reused-buffer Win32 GDI `StretchBlt` capture path when running as Administrator (bypassing Windows 11 WGC `E_ACCESSDENIED` without sacrificing speed, `~35 ms`).
  - Excludes the floating bar from screenshots via `WDA_EXCLUDEFROMCAPTURE` so it stays visible while working.
  - Uses hardware scan-code (`MapVirtualKeyW` `wScan` + `wVk`) keyboard events and frame-safe timed `SendInput` (`22 ms` key hold, `26 ms` click hold, `50 ms` double-click gap) so DirectX / Unity / Unreal / Win32 games don't drop inputs.
  - **Card-Game Set-of-Mark Engine (`v1.5.3+`)**: Detects overlapping hand cards (`#1..#N`, yellow=unraised, green=raised), renders a crisp **1.8× top hand magnifier**, and feeds exact coordinates to the vision model with zero coordinate guessing — paired with **0 ms urgent-command preemption** and a **260 ms local auto-beat combo**.
  - **Zero-Missed-Click Input Engine (`v1.6.0`)**: On Windows, auto-focuses unfocused target windows via `WindowFromPoint` before clicking, uses exact virtual-desktop coordinates + hover settle + 55 ms post-click dwell; on macOS, pairs Quartz `CGEvent` input with full Action Cache, Sequence Cache, and SoM card magnifier support.
  - **Zero-config built-in intelligence (`app/lingyu/defaults.js`)**: Automatically injects a compact list of your installed apps once per session (`0 ms` per-turn cost), closest-length alias matching, anti-confusion app guards, and gaming rules — out of the box with zero manual prompt editing.
- **🎨 Original "Command Deck" UI (`Obsidian × Aurora Jade × Champagne Gold`)**
  - Redesigned floating control deck with a left-side orb dock (mic/stop + drag crest), live twin-ribbon harmonic waveform, top live-status shimmer bar, **Action Memory badge & expandable drawer** (inspect/clear learned buttons + voice cheatsheet), and **one-click top/bottom dock toggle**.
  - Permanently disables upstream auto-updates to protect your local customizations.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    Mic["Microphone (16 kHz / 24 kHz)"] --> LingVoice["LingVoice Adaptive EOU<br/>(140ms fast / 560ms long / self-correct)"]
    LingVoice -->|"80ms speech onset"| Radar["LingTong Live-DOM Radar<br/>(0.02ms RAM lookup)"]
    LingVoice -->|"Parallel pre-ASR (≤9s)"| ASR["SenseVoiceSmall int8<br/>(~35ms local HTTP)"]
    ASR --> Route{"0-Token Instant Router"}
    Route -->|"Workflows / LingTong"| LocalExec["Win32/Quartz 0.1px Input<br/>(24–45ms · 0 Token)"]
    Route -->|"Warm OCR / 16-Step Semantic Memory"| LocalExec
    Route -->|"Complex Reasoning / Partial Handoff"| CloudTurbo["CloudTurbo Engine<br/>(0.09ms Frame-Delta + 45ms UIA Map + 1080p Q64)"]
    CloudTurbo --> Cloud["Cloud LLM (Codex / OpenAI / Gemini / DeepSeek)<br/>(120-Round Long Tasks + StuckGuard + Checkpoints)"]
    Cloud -->|"0.09ms Magnetic Snap"| LocalExec
```

---

## 📊 Comparison vs Upstream Opensky

| Capability | Upstream Opensky (`v0.9.1`) | **Lingyu (灵驭)** |
| --- | --- | --- |
| UI Theme & Layout | Default top pill bar | Custom **Obsidian · Jade · Gold** Command Deck, left orb dock, top/bottom dock toggle, memory drawer |
| Chinese Local ASR | `whisper-server` (`base-q5_1`) | **`SenseVoiceSmall` int8** via `sherpa-onnx` (`~33–42 ms`, 6 threads, silence guard) |
| Non-audio Models (`6.1/6.2-sol`) | Requires manual Whisper setup | Auto-routes to free local ASR (`0` `6.3-astra` quota) |
| Repeated Button Clicks | Full cloud vision round-trip every time | **`0.187 ms` pixel-verified Action Cache** (`~180 ms` total, 0 quota) |
| End-of-Speech Latency | `260–400 ms` + serial ASR & capture | **Adaptive `180 / 240 ms`** with parallel speculative ASR + screenshot |
| Elevated Windows Capture | WGC blocked (`E_ACCESSDENIED`) | Reused-buffer **Win32 GDI `StretchBlt`** fallback (`~35 ms`) |
| Click Overhead (Win32) | Synchronous UIA PowerShell spawn (`~4 s`) | Lazy fast mode when `reviewMode: never` (`~1 ms`) |
| Continuous Voice | Interrupts or pauses between steps | Non-interrupting 10-item voice queue + auto-recovery |
| Natural Chinese Shortcuts | Minimal | 35+ instant local shortcuts + live `fs.watch` desktop & Start Menu index (`.lnk`/`.url`/`.exe`/folders/docs + This PC & Recycle Bin) |
| Long-Session Speed | Thread accumulates screenshots | Automatic idle background thread rotation after 16 turns |
| Auto-Updates | Enabled | Permanently disabled (preserves custom builds) |

---

## 🚀 Quick Start (Windows 10/11 x64)

### Prerequisites

- **Windows 10 / 11 (x64)**
- **Node.js `>= 22.13.0`**
- **Python `3.10 – 3.13`** (only needed for the optional free local `SenseVoiceSmall` ASR engine)

### 1. Clone & Install Dependencies

```powershell
git clone https://github.com/zejazefugob456-ctrl/lingyu.git
cd lingyu
npm install
```

### 2. Set Up Free Local Chinese ASR (Recommended)

Run the included setup script to install `sherpa-onnx` + `numpy` and download the official quantized `SenseVoiceSmall` int8 model (~165 MB) into `resources/sensevoice/`:

```powershell
npm run setup:voice
```

> Tip: If you have multiple Python installations, set `$env:LINGYU_PYTHON = "C:\Path\To\python.exe"` before running.

### 3. Launch Lingyu

```powershell
npm start
```

> **Note for controlling Administrator windows** (e.g., Task Manager, elevated IDEs, or certain game clients): Windows UIPI blocks input from standard processes into elevated windows. Launch your terminal as **Administrator** if you need to control elevated apps.

### 4. Configure in Settings

1. Click the gear icon on the right side of the Command Deck.
2. Sign in with your ChatGPT account (or configure your preferred provider) and choose **`gpt-6.2-sol`**, **`gpt-6.1-sol`**, or **`gpt-6.3-astra`**.
3. Set **Language** to `简体中文` (or your language) and adjust **Ask before** (`reviewMode`) according to your preference.

### 5. Verify Syntax

```powershell
npm run check
```

---

## 🗣️ Built-in Instant Chinese Voice Commands

Polite prefixes/suffixes (e.g., `帮我`, `请`, `一下`, `吧`, `一点`) are stripped automatically — all of the following execute locally in **`~180 ms`** without touching the cloud:

| Category | Example Spoken Commands | Action |
| --- | --- | --- |
| **Open Apps** | `打开网易云音乐` / `打开微信` / `打开记事本` / `打开下载` | Opens installed `.lnk` app or system folder |
| **Scrolling** | `往下翻` / `下滑` / `往上翻` / `上滑` / `翻到底` / `翻到顶` | Scroll / `End` / `Home` |
| **Browser & Tabs** | `刷新` / `前进` / `返回` / `新建标签页` / `关闭标签页` / `恢复标签页` / `下一个标签页` / `上一个标签页` | `F5` / `Alt+Left/Right` / `Ctrl+T/W/Shift+T/Tab` |
| **Windows** | `最大化` / `最小化` / `全屏` / `退出全屏` / `切换窗口` / `切回去` / `返回桌面` / `关闭窗口` | `Win+Up/Down` / `F11` / `Alt+Tab` / `Win+D` / `Alt+F4` |
| **Editing** | `复制` / `粘贴` / `剪切` / `全选` / `撤销` / `撤回` / `重做` / `保存` / `查找` | `Ctrl+C/V/X/A/Z/Y/S/F` |
| **Zoom** | `放大` / `缩小` / `重置缩放` | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |
| **Action Memory** | `清空记忆` / `清除动作记忆` | Clears all learned `action-cache.json` entries |
| **Emergency Stop** | Press **`Esc`** or click **Stop** | Immediately cancels active turn & queued commands |

---

## 🔒 Privacy & Security

- **No bundled secrets or user data**: `preferences.json`, `action-cache.json`, auth tokens, logs, and model weights are excluded via `.gitignore`.
- **No screenshots stored on disk**: The Action Cache only stores tiny `16×16` grayscale numerical fingerprints of clicked `48×48` patches.
- **No anti-cheat or security bypass**: Lingyu uses standard documented Win32 APIs (`SendInput`, `StretchBlt`) and respects Windows UIPI.
- **Model weights & external CLIs**: Proprietary binaries (such as Codex CLI) and third-party ASR model weights are **not** committed to this repository.

---

## 🤝 Attribution & License

- **Lingyu (灵驭) `v1.3.0+`** (combined work & original extensions under `app/lingyu/`) is licensed under **GNU GPL-3.0-only** — see [LICENSE](LICENSE). Anyone distributing modified or packaged copies **must** keep full source code open under GPL-3.0 and preserve copyright notices. *(Earlier commits `v1.0.0–v1.2.3` remain under MIT as originally published.)*
- Originally based on **[Opensky](https://github.com/saadkamal/opensky)** (`v0.9.1`) by Saad Kamal and Opensky contributors — original MIT License preserved verbatim in [LICENSE-UPSTREAM-MIT](LICENSE-UPSTREAM-MIT).
- See [NOTICE.md](NOTICE.md) for full third-party credits (`Electron`, `koffi`, `sherpa-onnx`, `SenseVoiceSmall`, etc.).

---

## 💬 Contact

Have questions, feedback, custom workflow ideas, or want to connect?

- **WeChat (微信)**: `alpwdx`
- **GitHub Issues**: Open an issue directly in this repository.
