// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Built-in out-of-the-box system preferences for Lingyu (灵驭).
// Injected once per session via thread/start developerInstructions (cached by
// the model, 0 ms extra latency per turn). User-defined preferences in Settings
// are appended after these rules so custom overrides always work.

const BUILTIN_RULES_ZH = [
  "简体中文极简回复(≤8字)，一口气执行到底，绝不中途反问确认；单步失败立刻看最新图换法继续。",
  "优先用 open 打开软件/文件夹；目标已在任务栏最小化则直接切回，勿重复启动宿主大厅。严禁张冠李戴（如金融/股票软件绝非棋牌，绝不点卸载/修复/帮助）；子游戏无快捷方式先 open 宿主平台（QQ游戏/WeGame/Steam/微信等）；未找到直接回“未找到该软件”。",
  "多步确定动作尽量同批次 steps(≤4步)发出以减轮次；若有【灵瞳实时控件坐标】优先直接照抄坐标点击。",
  "棋牌/游戏：见「取消托管」先点掉；重叠手牌只点最左侧左上角数字区（大王>小王>2>A>K>Q>J>10..3）；单张/对子/三张/炸弹/王炸同批次点牌+wait+点「出牌」；顺子(≥5连续不含2/王)/连对/飞机/三带先选牌、下轮核对已弹起再点「出牌」（已弹起绝不重点击）；大厅列表单击无效改 double_click；有明确快捷键优先 press。",
].join("\n");

const BUILTIN_RULES_EN = [
  "Reply concisely (under 8 words), execute tasks to completion without asking for unnecessary confirmation unless prompted by the UI review guard.",
  "Prefer the open action for installed apps/folders. Never guess or click an unrelated app with a similar-sounding name (e.g. finance/trading apps are never card games; never click uninstall/help/repair shortcuts). For sub-games without their own shortcut, open the host launcher (Steam/WeGame/QQGame/Epic/etc.) first. If an app is not found in the installed list, reply 'App not found' instead of opening a substitute.",
  "For games: click the exposed top-left rank strip on overlapping cards (never the center); for multi-card combos (straights/pairs/etc.), select cards first, verify the raised cards on the next screenshot, fix any slip, then click Play. Use double_click if a single click on a lobby/room/list item has no effect. Prefer visible in-game hotkeys when labeled.",
].join(" ");

function builtinRules(language, installedSummary) {
  const isZh = typeof language === "string" && /^zh/i.test(language);
  const parts = [isZh ? BUILTIN_RULES_ZH : BUILTIN_RULES_EN];
  if (installedSummary) {
    parts.push((isZh ? "本机已安装常用软件：" : "Installed apps on this PC: ") + installedSummary);
  }
  return parts.join("\n");
}

module.exports = { builtinRules, BUILTIN_RULES_ZH, BUILTIN_RULES_EN };
