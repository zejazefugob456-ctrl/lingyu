<p align="center">
  <img src="assets/lingyu-icon-512.png" alt="灵驭 (Lingyu) Logo" width="128" height="128" />
</p>

<h1 align="center">灵驭 · Lingyu</h1>

<p align="center">
  <strong>极低延迟的 Windows &amp; macOS AI 桌面语音与视觉控制系统</strong><br />
  免费本地 <code>SenseVoiceSmall</code> 中文识别（~33–42 ms） · <code>0.1 ms</code> 像素校验动作记忆 · 自愈多步连放 · 棋牌手牌放大镜
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p align="center">
  <img alt="License: GPL-3.0" src="https://img.shields.io/badge/License-GPL--3.0-38d9b5.svg" />
  <img alt="Platform: Windows & macOS" src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20macOS%20(Apple%20Silicon%20%26%20Intel)-e8c782.svg" />
  <img alt="Node.js >= 22" src="https://img.shields.io/badge/Node.js-%3E%3D22.13-28c5a2.svg" />
  <img alt="ASR: SenseVoiceSmall" src="https://img.shields.io/badge/Local%20ASR-SenseVoiceSmall%20int8-38d9b5.svg" />
  <img alt="Based on Opensky" src="https://img.shields.io/badge/Based%20on-Opensky%20(MIT)-6b7280.svg" />
</p>

<p align="center">
  <img src="assets/preview.png" alt="灵驭 Command Deck 界面预览" width="880" />
</p>

> [!IMPORTANT]
> **官方免费开源声明（GPL-3.0 · 谨防倒卖）：** **灵驭（Lingyu）** 官方唯一免费开源仓库为 `https://github.com/zejazefugob456-ctrl/lingyu`。如果你是通过第三方花钱购买的打包版，请立即申请退款。作者唯一联系微信：**`alpwdx`**。

---

## ✨ 什么是灵驭（Lingyu）？

**灵驭（Lingyu）** 是基于开源项目 [Opensky](https://github.com/saadkamal/opensky)（MIT 协议）深度重构的 **Windows & macOS（Apple Silicon & Intel）双平台独立开源发行版**。

你可以直接用自然中文或英文语音操控电脑桌面、常用软件、浏览器与客户端——核心围绕 **“极致响应速度”“免费高精度本地中文耳朵”“不中断的连续执行”“绝不误点/漏点”** 四个目标进行了全面工程化升级。

### 🚀 快速下载与一键安装（Windows & macOS · 支持自动 OTA 更新）

前往 **[GitHub Releases](https://github.com/zejazefugob456-ctrl/lingyu/releases)** 免费下载对应系统的最新版（约 120 MB，支持国内加速镜像与后续 22 MB 无感自动更新）：

- **Windows 10/11 (x64)**：下载 `Lingyu-v*-win-x64.zip`，**右键全部解压缩**后双击 `0-一键全部安装灵驭.bat`，自动完成主程序安装、国内镜像配置 Python + SenseVoice 本地中文语音与桌面快捷方式。
- **macOS (Apple Silicon M1–M4 & Intel)**：下载 `Lingyu-v*-mac-arm64.dmg`（M 芯片）或 `Lingyu-v*-mac-x64.dmg`（Intel 芯片），打开后直接双击内置的 **`一键安装灵驭与本地语音.command`**（自动装入应用程序、解除未公证拦截、创建独立 venv 并配好免费本地中文识别）。

### 🏆 为什么灵驭 v1.9.0 全面超越 Freefall / Opensky / OpenDive / OpenSkydive / openSkydive？

| 核心能力 | **灵驭 (Lingyu v1.9.0)** | Freefall | Opensky | OpenDive | OpenSkydive | openSkydive |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **原生文字直达点击（0 Token）** | **✅ WinRT + Apple Vision 双端** | ❌ | ❌ | ❌ | 仅 macOS | 部分 |
| **后台视觉哨兵（盯屏自动点/提醒）** | **✅ 零 Token 本地盯屏** | 需云端看屏 | ❌ | 仅后台 | ❌ | ❌ |
| **原生 MCP 协议工具扩展** | **✅ 零依赖 JSON-RPC 2.0** | ❌ | ❌ | ❌ | ❌ | ✅ |
| **本地声纹检测 + 防咳嗽误打断** | **✅ <8ms 纯本地零依赖** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **0.18ms 像素记忆 + 复合口令连发** | **✅ 技能工坊 + `.json` 社区包** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **灵魂人格 + 语音定时自动化** | **✅ 6 种人设 + 自然语言定时** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **双端一键装机 + 22MB 自动更新** | **✅ Win + Mac 全自动 OTA** | 手动 | 手动 | Linux 为主 | 仅 Mac | 手动 |

### 核心亮点（v1.9.0 全能超越版）

- **🎯 跨平台原生文字直达点击（0 Token，超越 OpenSkydive 仅限 Mac）**
  - Windows 原生调用 WinRT OCR、macOS 原生调用 Apple Vision，零模型下载。说 `点 跳过广告` / `点 确认发送` / `点击 设置`，自动词组聚类精准定位文字中心并直接点击（0 Token、不传云端截图）。
- **👀 零 Token 后台视觉哨兵（超越 Freefall / OpenDive）**
  - 直接说 `盯着屏幕，出现 排队完成 就提醒我` 或 `盯着屏幕，出现 跳过广告 就自动点`，后台纯本地低功耗盯屏，目标一出现瞬间弹窗提醒或自动点击；说 `停止盯屏` 或点悬浮窗按钮随时停止。
- **🔌 零依赖原生 MCP 协议桥接（对标并轻量化超越 openSkydive）**
  - 内置标准 JSON-RPC 2.0 Stdio MCP 客户端，在用户目录 `mcp.json` 中即可接入任意 MCP 服务器，语音说 `查看MCP工具` / `调用工具 <名称>` 即可联动全网工具生态。
- **🎭 百变灵魂人格 + 自然语言语音定时自动化 + 连击成就徽章（`0.002 ms` 零损耗）**
  - 一句话秒切 6 种灵魂人格（`切换人格 东北老铁` / `毒舌管家` / `赛博黑客` / `温柔御姐` / `电竞解说` / `极简模式`），所有大模型立刻切换对应人设，日常使用和录屏演示趣味拉满。
  - 全网独创**自然语言语音定时自动化**（0 Token 本地解析）：直接说 `5秒后老板键`、`20分钟后静音`、`三分钟后提醒我喝水`，到点自动弹窗提醒或直接触发桌面操作与语音技能；支持 `查看定时` / `取消所有定时`。
  - 悬浮窗 Command Deck 实时记录**极速连击（Combo）**、**历史最快响应（ms）**并自动解锁趣味成就徽章（`⚡ 零延迟闪电侠`、`🔥 五连击手速王`、`🎭 百变戏精`、`🛡️ 声纹特工`、`⏰ 时间管理大师`）。
- **🧩 语音技能工坊 + 复合口令 0ms 零 Token 连发**
  - 一句复合口令（如 `打开微信然后打开浏览器再静音`）自动本地拆解连发，**<100 ms、0 Token**。
  - 直接用语音创建/删除多步宏（如 `新建技能 晚安：静音，返回桌面`），并支持在悬浮窗 Command Deck 中**一键执行、一键导出/导入 `.lingyu-skill.json` 社区技能包**（严格安全白名单校验，杜绝恶意命令注入）。
  - 悬浮窗内置 **实时省钱仪表盘**，直观展示零 Token 直达次数、节省 Token 数与声纹护盾状态。
- **🛡️ 本地声纹检测（只听本人说话）+ 三层防咳嗽/杂音误打断**
  - 纯本地 `<8 ms` MFCC + 基频 F0 声纹校验（设置 → 语音 → 3 句录入），旁人说话或电视声音自动静默忽略，永不上传任何录音。
  - 帧级过零率/波峰门控 + 整句谐波周期检测 + SenseVoice 原生 `<|Cough|>` 事件标签三层联防，咳嗽、清嗓、敲键盘绝不再误打断正在执行的任务。
- **✨ 选区文字无损瞬移（0 截图翻译 / 总结 / 润色 / 解释）**
  - 选中任意软件中的文字或代码后，说出 `翻译选中` / `总结选中` / `润色选中` / `解释选中`，直接无损抓取精确文本交给 AI 处理，速度提升 3 倍、省 90% Token 且零辨字错误。
- **⚡ 免费、极速本地中文语音识别（`0` 云端音频额度）**
  - 基于 `sherpa-onnx` 集成量化版 **SenseVoiceSmall（int8）**，通过 Whisper 兼容本地 HTTP 服务运行（`resources/sensevoice/sensevoice_server.py`）。
  - 现代 CPU（6 线程调优）平均仅 **`33–42 ms`**，内置 RMS/峰值静音拦截与中文单字语气词幻觉过滤（不会把纯静音误识别为“嗯”）。
  - 与 **`gpt-6.2-sol`**、**`gpt-6.1-sol`** 等纯图文模型无缝衔接，**完全不消耗 `gpt-6.3-astra` 音频额度**；切换到 `gpt-6.3-astra` 时自动保留原生 `24 kHz` 音频通道。
- **🧠 亚毫秒级像素校验动作记忆缓存（`0.187 ms`）**
  - 云端每次成功完成单步 `click` / `double_click` / `right_click` 后，自动将 `归一化指令 + 目标周围 48×48 区域的 16×16 灰度指纹` 写入本地 `action-cache.json`（**不保存任何隐私截图**，最多 200 条指令 × 每条 3 个不同界面变体）。
  - 下次再说同一句指令（如“准备”“开始”“发送”“进入房间”“确定”），直接复用内存位图进行像素校验（`MAE ≤ 9`、非纯色空白区校验），**`0.187 ms`** 内确认并点击——**全程仅约 `180 ms`，0 云端延迟、0 API 额度**。
  - 只要窗口移动、翻页、按钮变灰或消失，立即无感回退给云端视觉模型重新看图执行，**绝不误点**。
  - **自愈式多步流程记忆（`app/lingyu/sequence-cache.js`）**：自动学习 2–8 步干净连环流程（每步绑定像素指纹），首步 `0.2 ms` 秒判零回退惩罚、自适应等待、连续失败 2 次自动淘汰、拒绝弯路/重复点击、黑名单严禁支付/删除/发送等高风险词，中途界面变化时携带已完成进度无缝交回云端续接。
- **🚀 停顿期双路抢跑 + 自适应 VAD**
  - **自适应判停**：短指令（有效发声 ≤ `0.7 s`，如“刷新”“打开微信”）**`180 ms`** 极速提交；长句（> `0.7 s`）保持 **`240 ms`**，避免句中换气被截断。
  - **提交瞬间 `0 ms` 等待**：停顿 `120 / 160 ms` 时，**本地语音识别（`~35 ms`）与屏幕截屏（`~35 ms`）同步提前启动**，判停瞬间两者均已就绪。
  - **长会话后台自动轮转**：连续执行 16 轮云端任务后，在空闲时后台静默新建线程（`0 ms` 阻塞），避免历史截图越积越多导致越用越慢。
- **🎙️ 连续语音队列 & 礼让防误断**
  - 持续监听不掉麦，说话不会粗暴打断正在执行的动作；后续指令自动排队（最多 10 条）按顺序执行。
  - 过滤 Windows 非打字按键（`CapsLock/NumLock/IME/Shift/Ctrl/Alt/Win/音量/媒体键`），并支持悬浮条意外抢焦点自动失焦归还，彻底告别频繁误报“你已接管操作”。
  - 按 **`Esc`** 或点击 **停止** 按钮随时秒停。
- **🖥️ Windows 11 提权 GDI 截屏 & 游戏客户端友好输入**
  - 管理员权限运行时自动切换至复用缓冲区的 Win32 GDI `StretchBlt` 截屏（`~35 ms`），避免 Windows 11 WGC 的 `E_ACCESSDENIED` 报错。
  - 通过 `WDA_EXCLUDEFROMCAPTURE` 让悬浮条不被截进屏幕画面，工作期间始终常驻可见。
  - 通过 `MapVirtualKeyW` 为键盘事件同时写入 `wVk` 与硬件扫描码 `wScan`，并采用跨帧安全驻留时长（按键 `22 ms`、点击 `26 ms`、双击间隔 `50 ms`），全面兼容 DirectX / Unity / Unreal / Win32 游戏不吞键、不丢点击。
  - **棋牌/斗地主 Set-of-Mark 手牌引擎（`v1.5.3+`）**：自动检测底部重叠手牌左边缘并编号 `#1..#N`（黄标=未选、绿标=已弹起），在截图顶部自动拼贴 **1.8× 超清手牌放大镜** 并将精确坐标表直喂模型（0 像素估算误差）；支持 **0ms 紧急游戏口令抢占打断**（不出/取消托管/提示/管上/出牌）与 **260ms 本地一键管上连招**。
  - **零丢点输入引擎（`v1.6.0`）**：Windows 端点击前通过 `WindowFromPoint` 自动激活非前台目标窗口、精确虚拟桌面绝对坐标 + 悬停就位等待 + 点后 55ms 防吞点击驻留；macOS 端通过 Quartz `CGEvent` + 动作记忆/手牌放大镜全栈打通。
  - **开箱即用的内置智能（`app/lingyu/defaults.js`）**：每次启动会话自动注入精简后的本机常用软件清单（会话级缓存，每轮 `0 ms` 损耗）、智能最短匹配、全类目防张冠李戴规则（绝不把炒股软件当棋牌游戏，子游戏优先开宿主大厅，找不到直接提示不乱点替代品）与通用游戏规则——任何人下载即可直接生效，无需手动配置。
- **🎨 原创「玄曜 · 青金」Command Deck 控制台**
  - 全新布局：左侧品牌操作舱（麦克风/停止按钮 + 可拖动徽章）、顶部双色状态光带、居中实时双丝带谐波波形、右侧 **动作记忆计数徽章** 与 **顶部/底部一键停靠按钮**。
  - 点击记忆徽章即可展开 **动作记忆与快捷口令抽屉**，随时查看已学按钮、一键清空记忆或查阅常用直达词。
  - 永久关闭上游自动更新，保护你的本地自定义修改不被覆盖。

---

## 🏗️ 系统架构

```mermaid
flowchart LR
    Mic["麦克风 (16 kHz / 24 kHz)"] --> VAD["自适应 VAD<br/>(短指令 180 ms / 长句 240 ms)"]
    VAD -->|"停顿 120/160 ms 抢跑"| ASR["SenseVoiceSmall int8<br/>(~35 ms, 本地 HTTP)"]
    VAD -->|"停顿 120/160 ms 抢跑"| GDI["Win32 GDI 截屏<br/>(~35 ms, 缓冲复用)"]
    ASR --> Route{"极速路由器"}
    GDI --> Cache["动作记忆缓存<br/>(0.187 ms 像素校验)"]
    Route -->|"本地直达词 / 打开软件"| Exec["Win32 SendInput<br/>(全程 ~180 ms)"]
    Route -->|"查询已学按钮"| Cache
    Cache -->|"命中 (MAE ≤ 9)"| Exec
    Cache -->|"未命中"| Cloud["云端视觉模型 (Codex)<br/>(gpt-6.2-sol / 6.1-sol / 6.3-astra)"]
    Cloud -->|"工具调用"| Exec
    Exec -->|"单步成功"| Cache
```

---

## 📊 与上游 Opensky 的核心对比

| 能力维度 | 上游 Opensky（`v0.9.1`） | **灵驭（Lingyu）** |
| --- | --- | --- |
| 界面主题与布局 | 默认顶部细长胶囊条 | 原创 **玄曜 · 青金** Command Deck：左侧操作舱、顶部/底部停靠切换、记忆管理抽屉 |
| 本地中文语音识别 | `whisper-server`（`base-q5_1`） | **`SenseVoiceSmall` int8**（`sherpa-onnx`，`~33–42 ms`，6 线程，静音防幻觉） |
| 纯图文模型（`6.1/6.2-sol`） | 需手动配置本地 Whisper | 自动挂载免费本地识别，**0 消耗 `6.3-astra` 额度** |
| 重复按钮点击 | 每次都要完整走云端看图 | **`0.187 ms` 像素校验动作记忆**（全程 `~180 ms`，0 额度） |
| 说完后判停延迟 | `260–400 ms` + 串行识别与截屏 | **自适应 `180 / 240 ms`** + 识别与截屏并行抢跑 |
| Windows 管理员截屏 | WGC 报 `E_ACCESSDENIED` | 复用缓冲区 **Win32 GDI `StretchBlt`**（`~35 ms`） |
| 点击前 UIA 开销 | 每步拉起 PowerShell UIA（`~4 s`） | `reviewMode: never` 时自动跳过后台空跑（`~1 ms`） |
| 连续语音与防误断 | 易中断或单步暂停 | 10 条连续语音队列 + 非打字键过滤 + 仅手动暂停 |
| 中文直达快捷指令 | 极少 | 35+ 口语直达词 + `fs.watch` 桌面实时全类型索引（`.lnk`/`.url`/`.exe`/文件夹/文档/此电脑/回收站，`< 1 ms` 瞬间打开） |
| 长会话速度保持 | 历史截图持续堆积 | 16 轮后空闲后台静默轮转线程 |
| 自动更新 | 默认开启 | 永久锁定关闭，保护本地修改 |

---

## 🚀 快速开始（Windows 10/11 x64）

### 环境要求

- **Windows 10 / 11（64 位）**
- **Node.js `>= 22.13.0`**
- **Python `3.10 – 3.13`**（仅启用免费本地 `SenseVoiceSmall` 识别时需要）

### 1. 克隆并安装依赖

```powershell
git clone https://github.com/zejazefugob456-ctrl/lingyu.git
cd lingyu
npm install
```

### 2. 一键安装免费本地中文耳朵（推荐）

运行脚本自动安装 `sherpa-onnx` 与 `numpy`，并从官方 Release 下载量化版 `SenseVoiceSmall` int8 模型（约 165 MB）到 `resources/sensevoice/`：

```powershell
npm run setup:voice
```

> 提示：如果本机安装了多个 Python，可先指定 `$env:LINGYU_PYTHON = "你的python.exe路径"`。

### 3. 启动灵驭

```powershell
npm start
```

> **提示（控制管理员权限窗口）**：由于 Windows UIPI 安全机制，普通权限程序无法向管理员权限窗口（如任务管理器、部分 IDE 或游戏客户端）发送点击。如需控制此类窗口，请使用 **管理员身份** 运行终端启动。

### 4. 设置模型与语言

1. 点击悬浮控制台右侧的齿轮按钮打开设置。
2. 登录你的 ChatGPT 账号（或配置其他支持的模型服务），选择 **`gpt-6.2-sol`**、**`gpt-6.1-sol`** 或 **`gpt-6.3-astra`**。
3. 将语言设为 **简体中文**，并按需调整 **执行前确认**（`reviewMode`）。

### 5. 语法自检

```powershell
npm run check
```

---

## 🗣️ 内置免云端中文直达口令

自动剥离 `帮我`、`请`、`好的`、`一下`、`吧`、`一点` 等常见口语前后缀，以下指令全部在本地约 **`180 ms`** 秒执行：

| 分类 | 示例口令 | 执行动作 |
| --- | --- | --- |
| **打开应用/目录** | `打开网易云音乐` / `打开微信` / `打开记事本` / `打开下载` | 启动已安装软件或系统文件夹 |
| **页面滚动** | `往下翻` / `下滑` / `往上翻` / `上滑` / `翻到底` / `翻到顶` | 滚动 / `End` / `Home` |
| **浏览器与标签** | `刷新` / `前进` / `返回` / `新建标签页` / `关闭标签页` / `恢复标签页` / `下一个标签页` / `上一个标签页` | `F5` / `Alt+Left/Right` / `Ctrl+T/W/Shift+T/Tab` |
| **窗口管理** | `最大化` / `最小化` / `全屏` / `退出全屏` / `切换窗口` / `切回去` / `返回桌面` / `关闭窗口` | `Win+Up/Down` / `F11` / `Alt+Tab` / `Win+D` / `Alt+F4` |
| **常用编辑** | `复制` / `粘贴` / `剪切` / `全选` / `撤销` / `撤回` / `重做` / `保存` / `查找` | `Ctrl+C/V/X/A/Z/Y/S/F` |
| **缩放** | `放大` / `缩小` / `重置缩放` | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |
| **动作记忆** | `清空记忆` / `清除动作记忆` | 清空已学习的 `action-cache.json` |
| **紧急停止** | 按 **`Esc`** 或点击 **停止** | 立即中止当前任务与排队指令 |

---

## 🔒 隐私与安全说明

- **零个人隐私与密钥**：`preferences.json`、`action-cache.json`、登录凭据、日志和模型权重均已通过 `.gitignore` 排除。
- **不存储屏幕截图**：动作记忆缓存仅保存按钮周围 `48×48` 区域的 `16×16` 灰度数值指纹。
- **不绕过任何安全/反作弊机制**：仅使用标准公开的 Windows API（`SendInput`、`StretchBlt`），严格遵守 Windows UIPI。
- **外部依赖与模型权重**：本仓库**不包含**任何闭源二进制文件（如 Codex CLI）及第三方大模型权重文件。

---

## 🤝 致谢与开源协议

- **灵驭（Lingyu）`v1.3.0` 及以后版本**（整体发行版及 `app/lingyu/` 原创模块）采用 **GNU GPL-3.0-only** 开源，详见 [LICENSE](LICENSE)。任何人如对本项目进行修改、打包或分发，**必须**同步以 GPL-3.0 开放全部源码并保留版权声明。*（`v1.0.0–v1.2.3` 历史提交按原发布时的 MIT 协议保留。）*
- 本项目基于 Saad Kamal 及社区贡献者的开源项目 **[Opensky](https://github.com/saadkamal/opensky)**（`v0.9.1`），其原始 MIT 协议完整保留于 [LICENSE-UPSTREAM-MIT](LICENSE-UPSTREAM-MIT)。
- 完整第三方组件与协议声明见 [NOTICE.md](NOTICE.md)。

---

## 💬 联系作者

如果你在使用中遇到问题、有功能建议、定制需求或想交流合作，欢迎联系：

- **微信**：`alpwdx`
- **GitHub Issues**：直接在本仓库提交 Issue。
