// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Universal Game-Master Adaptive Engine (<0.05ms):
// Automatically recognizes ANY active game by foreground window title or user request,
// adapts vision resolution (1600x900 HD for precision games vs ultra-fast for reflex games),
// injects compact Grandmaster tactics (~45 tokens), and enables 200-round continuous play.
// Zero overhead (0ms, 0 tokens) when not in a game!

const GAME_PROFILES = [
  {
    id: "billiards",
    label: "台球/斯诺克",
    hd: true,
    match:
      /台球|桌球|斯诺克|苏诺克|苏做课|司诺克|思诺克|桌Q|8\s*ball|billiards?|snooker|pool\s*live|中八|黑八|美式八球|qq\s*2d/i,
    tactics:
      "QQ 2D桌球/斯诺克王者闭环铁律：1)【绝对禁止】先click再drag（QQ 2D默认悬停瞄准、按住左键原地蓄力、松手出杆）；2)【摆球/D区放球】手掌图标或聊天栏提示「开始放置自由球」时，必须用单批次三步 [move(x,y), wait, click(x,y)]（无hold_ms）把白球稳稳移进下方【斯诺克D区摆球最佳坐标】再单击落位，下轮再出杆；3)【闭环自校准1px必进】下方【1px光学物理精确解算】已通过前向物理推演与闭环偏差自校准算出必进坐标与蓄力hold_ms，直接照抄【规则必打首选】的 click(x,y, hold_ms=...) 单步出杆！4)【严格遵守斯诺克规则】严格照【斯诺克规则强制目标】击打（红1→高分彩黑7/粉6/蓝5/棕4/绿3/黄2→红1，红球清光后按黄→绿→棕→蓝→粉→黑顺序清彩）；对手回合或球在滚动时wait等待，绝不中途停止，打到获胜结算！",
  },
  {
    id: "card_board",
    label: "棋牌/卡牌/棋类",
    hd: true,
    match:
      /斗地主|麻将|雀魂|掼蛋|德州|扑克|象棋|围棋|五子棋|军棋|炉石|hearthstone|balatro|杀戮尖塔|slay\s*the\s*spire|三国杀|弈城|野狐/i,
    tactics:
      "王者级控牌/博弈：先看清手牌与场上局势再出招，不盲目浪费大炸弹或核心牌；选牌后核对高亮/弹起状态再点确认/出牌，单轮可打包选牌+出牌，严禁误点空白桌面！",
  },
  {
    id: "puzzle",
    label: "三消/益智/合成",
    hd: true,
    match:
      /消消乐|羊了个羊|抓大鹅|2048|扫雷|minesweeper|俄罗斯方块|tetris|合成大西瓜|candy\s*crush|连连看|找茬|数独|sudoku|华容道|推箱子/i,
    tactics:
      "王者级破局：优先观察底层与关键障碍物，优先凑4连/5连/T型/L型特效并触发底部连锁；三消交换用平滑 drag(x,y->to_x,to_y)，可确定连续步骤单轮打包最多4步连发！",
  },
  {
    id: "strategy_turn",
    label: "策略/自走棋/塔防/回合",
    hd: true,
    match:
      /金铲铲|云顶之弈|teamfight\s*tactics|植物大战僵尸|pvz|星穹铁道|明日方舟|arknights|阴阳师|文明|civilization|部落冲突|皇室战争|英雄无敌|全面战争|火纹|宝可梦|pok[eé]mon/i,
    tactics:
      "王者级运营：兼顾经济/费用/羁绊与阵型站位（前排承伤、后排输出），优先升星与核心技能释放顺序；可确定的连续购买/上阵/部署动作单轮打包执行！",
  },
  {
    id: "action_moba",
    label: "MOBA/动作/ARPG",
    hd: false,
    match:
      /英雄联盟|league\s*of\s*legends|王者荣耀|dota\s*2|原神|genshin|黑神话|wukong|鸣潮|绝区零|崩坏3|永劫无间|naraka|街头霸王|拳皇|hades|空洞骑士|艾尔登法环|elden\s*ring|怪物猎人|monster\s*hunter/i,
    tactics:
      "极速反应操作：优先用键盘快捷键释放技能/闪避/交互(q/w/e/r/f/space/1-4)配合精准点击/右键走位，动作干脆连贯，不拖泥带水！",
  },
  {
    id: "shooter",
    label: "FPS/射击",
    hd: false,
    match:
      /counter-strike|cs2|csgo|valorant|无畏契约|apex\s*legends|pubg|绝地求生|穿越火线|三角洲|overwatch|守望先锋|彩虹六号|战地|call\s*of\s*duty|使命召唤/i,
    tactics:
      "极速战术响应：优先用快捷键(1/2/3/r/g/b/tab/m)完成切枪、购买、换弹与界面切换，准星与菜单点击干脆精准！",
  },
  {
    id: "sim_idle",
    label: "模拟/放置/肉鸽/养成",
    hd: true,
    match:
      /星露谷|stardew|戴森球|factorio|缺氧|梦幻西游|剑与远征|放置奇兵|冒险岛|模拟城市|城市天际线|泰拉瑞亚|terraria|minecraft|我的世界|塔斯克巴|赛博猫|吸血鬼幸存者|vampire\s*survivors/i,
    tactics:
      "高效全自动推进：优先清理红点奖励/任务/升级，按最优性价比分配资源，同一界面多个确定点击单轮打包最多4步连点提速！",
  },
  {
    id: "generic_game",
    label: "通用游戏",
    hd: true,
    match:
      /steam|wegame|epic\s*games|4399|7k7k|poki|小游戏|雷电模拟器|mumu模拟器|夜神模拟器|bluestacks|ldplayer|unity|unreal|game|游戏/i,
    tactics:
      "王者级全自动游玩：先快速读懂当前关卡目标、可交互按钮与操作方式（点击/拖拽/方向键/快捷键），优先采取最高胜率与最高效率策略连续推进直至通关/获胜！",
  },
];

const CONTINUOUS_PLAY_RE =
  /(?:打完|玩完|通关|赢下|赢一局|帮我赢|完整(?:完成|打完|玩)|一直打|继续打|自动打|自动驾驶|全自动|自动玩|帮我玩|代打|托管|挂机打|打到底|打赢)/i;
const SINGLE_STEP_ONLY_RE =
  /^(?:看看|看一眼|分析|截图|暂停|停止|退出|关闭|校准|测一下|怎么玩|这是什么游戏|只打一|打一杆|点一下)/i;
const NON_GAME_DESKTOP_RE =
  /(?:打开|启动|关闭|退出|最小化|最大化|切到|切换|搜索|查一下|查询|天气|时间|几点|翻译|总结|写|发送|发消息|微信|浏览器|抖音|音乐|换歌|音量|静音|亮度|关机|重启|锁屏|桌面|文件|文件夹|设置|提醒|闹钟|定时|麦克风|声纹|你好|在吗|谢谢|帮我找|帮我看|帮我查)/i;
const NON_GAME_WINDOW_RE =
  /(?:visual studio|vscode|antigravity|cursor|chrome|edge|firefox|微信|wechat|qq音乐|powershell|cmd|terminal|记事本|notepad|资源管理器|explorer|设置|settings)/i;

/**
 * Detect active game profile from foreground window title and/or user utterance (<0.05ms).
 * Returns null if not in a game (0ms & 0 tokens overhead on normal desktop tasks).
 */
function detectActiveGame(windowTitle = "", userText = "") {
  const title = String(windowTitle || "").trim();
  const text = String(userText || "").trim();
  if (!title && !text) return null;

  // Never hijack normal desktop/chat/search commands into a game or long task!
  const explicitGameInText = GAME_PROFILES.some(
    (p) => p.id !== "generic_game" && text && p.match.test(text),
  );
  if (text && NON_GAME_DESKTOP_RE.test(text) && !explicitGameInText) return null;

  // Only enable 200-round continuous long-task mode when the user explicitly asks to keep playing/winning.
  const autoContinuous = Boolean(
    text && CONTINUOUS_PLAY_RE.test(text) && !SINGLE_STEP_ONLY_RE.test(text),
  );

  // 1. Check user utterance for explicit game names first
  for (const p of GAME_PROFILES) {
    if (p.id === "generic_game") continue;
    if (text && p.match.test(text)) {
      return {
        ...p,
        windowTitle: title,
        continuous: autoContinuous,
      };
    }
  }
  // 2. Check specific game genres against foreground window title (skip browsers/IDEs/chat apps)
  if (title && !NON_GAME_WINDOW_RE.test(title)) {
    for (const p of GAME_PROFILES) {
      if (p.id === "generic_game") continue;
      if (p.match.test(title)) {
        return {
          ...p,
          windowTitle: title,
          continuous: autoContinuous,
        };
      }
    }
  }
  // 3. Generic game / emulator / mini-game portal fallback
  const generic = GAME_PROFILES[GAME_PROFILES.length - 1];
  if (
    (title && !NON_GAME_WINDOW_RE.test(title) && generic.match.test(title)) ||
    (text && /这局|这关|通关|玩游戏|打游戏|代打/.test(text))
  ) {
    return {
      ...generic,
      windowTitle: title,
      continuous: autoContinuous,
    };
  }
  return null;
}

function formatGameDirective(profile) {
  if (!profile) return "";
  return `【王者适配·${profile.label}】${profile.tactics}${profile.continuous ? "（通用闭环铁律：每步根据画面变化自动学习最快有效玩法、避开无效操作，确定连招单轮打包最多4步极速推进，全程自主打到本局/本关真正获胜或通关为止，绝不中途停止！）" : ""}`;
}

function getGameProfileById(id, windowTitle = "", continuous = true) {
  const found = GAME_PROFILES.find((p) => p.id === id);
  if (!found) return null;
  return { ...found, windowTitle: String(windowTitle || ""), continuous: Boolean(continuous) };
}

module.exports = {
  GAME_PROFILES,
  detectActiveGame,
  getGameProfileById,
  formatGameDirective,
};
