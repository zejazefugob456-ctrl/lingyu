// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingVoice Hyper-Sensory Streaming Voice Optimizer (<0.1ms pure JS):
// 1. Semantic Adaptive End-of-Utterance (EOU): ultra-fast 140ms atomic triggers vs +360ms breath extension on continuation cues
// 2. Spoken Self-Correction ("打开微信，不对，打开网易云" -> "打开网易云")
// 3. ASR Artifact Stripper, Ambient Filler Guard & High-Frequency Chinese Command Homophone Repair
// 4. Streaming Emergency-Stop Detector

const ASR_TAG_RE = /<\|[^|<>]{1,24}\|>/g;
const ASR_EVENT_RE = /(?:\[(?:音乐|掌声|笑声|咳嗽|噪音|静音|背景音|music|applause|laughter|noise|silence)\]|\((?:音乐|掌声|笑声|咳嗽|噪音|静音|music|laughter)\))/gi;

// Pure filler / ambient noise / common ASR hallucination phrases that should NEVER trigger or interrupt
const PURE_FILLER_RE =
  /^(?:嗯+|啊+|哦+|喔+|呃+|额+|唉+|诶+|哎+|嘿+|哈+|呵呵|嘻嘻|那个|这个|就是|然后|嗯嗯|啊啊|哦哦|好吧|好的|行吧|没事|是的|对啊?|可以|谢谢(?:观看|大家|收看)?|感谢观看|字幕(?:由|提供)?|请订阅|点赞|关注|uh+|um+|hmm+|ah+|oh+|er+|ok+|okay|yes|yeah|thank you|thanks for watching)[。！!？?,.，、…~]*$/i;

// Multi-char emergency stop / pause phrases allowed to interrupt an actively running task
const STRICT_EXECUTION_STOP_RE =
  /^(?:停下|停止|停一下|先停|先停一下|停一下吧|暂停|暂停一下|暂停执行|暂停任务|别动|别动了|别点了|别做了|不要做了|不用做了|不用了|算了|算了吧|住手|住手吧|取消|取消操作|取消任务|立刻停止|马上停止|立即停止|停止操作|停止执行|停止任务|全部停止|打断|等一下|等等|stop|stop now|pause|cancel|cancel task|abort task)[。！!,.，]*$/i;

// Mid-task active steering / redirect patterns ("不对，打三万", "停一下，改成搜北京天气", "别点那个，打开微信")
const MID_TASK_STEER_RE =
  /^(?:不对|错了|不是这个|不是那个|别点(?:这个|那个)?|别(?:打开|搜|查|发|打)这个|停一下|等一下|等等|先别[做点动发搜打]|算了|换一个|改一下|重新|打断一下)[，,\s：:]+(.{2,})$/i;
const MID_TASK_DIRECT_STEER_RE =
  /^(?:改成|改为|换成|换做|直接改成|改去|先去|改帮我|改打)(.{2,})$/i;

// Emergency stop phrases (idle or explicit stop)
const EMERGENCY_STOP_RE =
  /^(?:停下|停一下|停止|别点了|别动|住手|先停|取消操作|立刻停止|马上停止|停止操作|停止执行|stop now|cancel task)[。！!,.，]*$/i;

// Complete atomic commands that can fire at ultra-fast 140ms (7 blocks) without waiting
const ATOMIC_FAST_RE =
  /^(?:停|停下|停止|住手|别点了|不出|不要|要不起|过|过了|过牌|出牌|打出去|管上|压死|提示|托管|取消托管|解除托管|静音|取消静音|返回桌面|最小化|最大化|刷新|复制|粘贴|撤回|保存|截屏|暂停|播放|下一首|上一首|继续任务|断点续跑|结束录制)[。！!,.，]*$/i;

// Trailing continuation cues: conjunctions, punctuation, and mid-sentence planning words
const CONTINUATION_TAIL_RE =
  /(?:然后再?|然后|接着|之后|随后|紧接着|并且|而且|顺便|或者|以及|如果|要是|但是|不过|首先|其次|最后|第一步|第二步|第三步|完了|弄完|打开|点击|输入|搜索|把|帮我|给我|再去|再到|，|,|、|；|;)$/;

// Full-utterance reset markers (explicitly discard everything said before)
const FULL_RESET_CORRECT_RE =
  /^.+?(?:[，,\s]*(?:重说|重新说|全部重来|重来一遍)[，,：:\s]+)(.+)$/;

// Clause-scoped spoken self-correction markers (only replace the immediately preceding clause!)
const CLAUSE_CORRECT_RE =
  /(?:^|([，。！？,;.；、]|然后|接着|之后|随后|并且|顺便)\s*)[^，。！？,;.；、]+?(?:[，,\s]*(?:不对|说错了|不不不|等等不对|算了改)[，,：:\s]+)([^，。！？,;.；、]+)/;

// High-frequency Chinese ASR homophone, dialect & mumbled-speech repairs (60+ entries)
const HOMOPHONE_FIXES = [
  // Apps & platforms
  [/网易云(?:阴乐|音月|音乐盒?的?音月)|网易运(?:音乐)?|云音月/g, "网易云音乐"],
  [/QQ(?:阴乐|音月)|扣扣音乐/gi, "QQ音乐"],
  [/酷狗(?:阴乐|音月)|苦狗音乐/g, "酷狗音乐"],
  [/腾讯视屏|腾迅视频|疼讯视频/g, "腾讯视频"],
  [/爱奇艺?|爱其艺|爱棋艺/g, "爱奇艺"],
  [/微新|威信|微心|为信|微星聊天/g, "微信"],
  [/扣扣|球球聊天/g, "QQ"],
  [/抖因|斗音|兜音|抖阴/g, "抖音"],
  [/快守|块手/g, "快手"],
  [/小红树|小洪书|小鸿书/g, "小红书"],
  [/比利比利|毕哩毕哩|逼站|B站|b站/g, "哔哩哔哩"],
  [/之乎|只呼|知呼/g, "知乎"],
  [/淘保|桃宝/g, "淘宝"],
  [/京冬|精东/g, "京东"],
  [/拼多躲|品多多/g, "拼多多"],
  [/百度往盘|百度网盼|白度网盘/g, "百度网盘"],
  [/高得地图|高德地涂/g, "高德地图"],
  [/夸客|垮克/g, "夸克"],
  [/剪硬|减映|简映/g, "剪映"],
  [/腾讯会意|腾迅会议/g, "腾讯会议"],
  [/丁丁|定定/g, "钉钉"],
  [/飞叔|非书/g, "飞书"],
  [/游览器|流览器|刘览器|浏览气/g, "浏览器"],
  [/谷哥浏览器|谷歌流览器|克罗姆|酷容/g, "Chrome"],
  [/爱知浏览器|爱吉浏览器/g, "Edge"],
  [/记事奔|计事本|记事笨/g, "记事本"],
  [/计算气|计蒜器/g, "计算器"],
  [/资源管理气|文件管理气/g, "资源管理器"],
  [/任务管理气/g, "任务管理器"],
  [/控制面版/g, "控制面板"],
  [/回收战/g, "回收站"],
  [/斗地猪|逗地主|豆地主/g, "斗地主"],
  [/斯蒂姆|四梯姆/g, "Steam"],
  // Actions & system commands
  [/保存工作留|保存工作刘/g, "保存工作流"],
  [/运行工作留|运行工作刘/g, "运行工作流"],
  [/执行工作留|执行工作刘/g, "执行工作流"],
  [/录制工作留|录制工作刘/g, "录制工作流"],
  [/查看工作留|查看工作刘/g, "查看工作流"],
  [/删除工作留|删除工作刘/g, "删除工作流"],
  [/断电续跑|断点须跑|断电须跑/g, "断点续跑"],
  [/灵域|灵玉|零驭|凌驭|领驭/g, "灵驭"],
  [/截平|结屏|接屏/g, "截屏"],
  [/结图|接图|街图/g, "截图"],
  [/刷心|耍新/g, "刷新"],
  [/进音|敬音|静因/g, "静音"],
  [/最小话|最晓化/g, "最小化"],
  [/最大话/g, "最大化"],
  [/全平|权屏/g, "全屏"],
  [/返回桌免|回到桌免/g, "返回桌面"],
  [/复至|负制/g, "复制"],
  [/粘帖|占贴/g, "粘贴"],
  [/撤毁|车回/g, "撤回"],
  [/下衣首|下艺首/g, "下一首"],
  [/上衣首|上艺首/g, "上一首"],
  [/战停|站停/g, "暂停"],
  [/播访|波放/g, "播放"],
  [/搜所|收索|搜素/g, "搜索"],
  [/翻意|反译/g, "翻译"],
  [/总节|宗结/g, "总结"],
];

// Mid-sentence hesitation filler pruning (keeps sentence intact while stripping mumbled fillers)
const INLINE_HESITATION_RE =
  /(?:[，,\s]*(?:嗯+|呃+|额+|啊+)[，,\s]+|(?:就是说|怎么说呢|那个啥|那啥|就是那个|呃那个|嗯那个)[，,\s]*)/g;

// Colloquial / vague Chinese intent normalizations for unambiguous direct desktop actions
const COLLOQUIAL_INTENT_MAP = [
  [/^(?:声音|音量)?(?:太吵了?|太大了?|有点吵|吵死了|弄小一点|调小一点|小声点|轻一点|声音小点)[。！!？?]*$/, "调小音量"],
  [/^(?:声音|音量)?(?:太小了?|听不见|听不清|弄大一点|调大一点|大声点|响一点|声音大点)[。！!？?]*$/, "调大音量"],
  [/^(?:别响了|闭嘴|消音|把声音关了?|关掉声音|静音一下)[。！!？?]*$/, "静音"],
  [/^(?:网页|页面)?(?:卡了?重来一下|重新加载一下?|刷一下页面|重刷一下)[。！!？?]*$/, "刷新"],
  [/^(?:全部收起来|退回桌面|回到桌面|把窗口全收了|显示桌面)[。！!？?]*$/, "返回桌面"],
  [/^(?:把这个叉掉|叉掉这个|把当前这个关了?|关掉当前窗口|关闭这个窗口)[。！!？?]*$/, "关闭当前窗口"],
  [/^(?:换一首歌?|切一首歌?|切歌|下一曲)[。！!？?]*$/, "下一首"],
  [/^(?:上一曲|放上一首|听上一首)[。！!？?]*$/, "上一首"],
  [/^(?:把音乐停了?|停一下音乐|先暂停一下?)[。！!？?]*$/, "暂停"],
  [/^(?:继续放音乐|继续播|把音乐放起来)[。！!？?]*$/, "播放"],
];

// Detects vague pronouns, indirect descriptions, or colloquial shorthand that benefit from screen-grounded disambiguation
const FUZZY_INTENT_RE =
  /(?:那个|这个|刚才那个|上面那个|下面那个|左边那个|右边那个|旁边那个|弄一下|搞一下|处理一下|帮我弄|帮我搞|什么软件|什么东西|发给他|发过去|点进去|太亮|太暗|太卡|它|那玩意|这玩意)/;

/**
 * Clean, sanitize, self-correct, and repair a raw ASR transcript (<0.1ms).
 * Returns "" if the utterance is pure ambient filler/noise and should be ignored.
 */
function cleanVoiceTranscript(raw) {
  if (typeof raw !== "string") return "";
  let s = raw
    .replace(ASR_TAG_RE, "")
    .replace(ASR_EVENT_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  if (PURE_FILLER_RE.test(s)) return "";

  // Strip mid-sentence mumbled hesitation fillers without losing real content
  if (s.length >= 6) {
    const pruned = s.replace(INLINE_HESITATION_RE, "").replace(/\s+/g, " ").trim();
    if (pruned.length >= 2 && !PURE_FILLER_RE.test(pruned)) s = pruned;
  }

  // Apply high-frequency command homophone fixes
  for (const [re, rep] of HOMOPHONE_FIXES) {
    s = s.replace(re, rep);
  }

  // Normalize unambiguous colloquial/vague shorthand into crisp canonical intents
  for (const [re, canonical] of COLLOQUIAL_INTENT_MAP) {
    if (re.test(s)) {
      s = canonical;
      break;
    }
  }

  // Spoken self-correction:
  // 1) Explicit full-reset ("打开微信，重说，打开浏览器") replaces the whole utterance
  const fullReset = FULL_RESET_CORRECT_RE.exec(s);
  if (fullReset && fullReset[1]) {
    const corrected = fullReset[1].trim();
    if (corrected.length >= 2 && !PURE_FILLER_RE.test(corrected)) {
      s = corrected;
    }
  } else {
    // 2) Clause-scoped repair ("打开浏览器，搜索天气，打开记事本，不对，打开微信，发消息")
    //    only replaces the immediately preceding clause while preserving earlier steps!
    let guard = 0;
    while (CLAUSE_CORRECT_RE.test(s) && guard++ < 4) {
      s = s.replace(CLAUSE_CORRECT_RE, (full, sep, replacement) => {
        const rep = String(replacement || "").trim();
        if (rep.length < 2 || PURE_FILLER_RE.test(rep)) return full;
        return (sep ? sep + " " : "") + rep;
      });
    }
  }

  // Strip stray leading polite filler commas
  s = s.replace(/^[，,、\s]+/, "").trim();
  if (!s || PURE_FILLER_RE.test(s)) return "";
  return s;
}

/**
 * Progressive Semantic Adaptive End-of-Utterance (EOU v2) block calculator (1 block = 20ms).
 * - Complete atomic commands ("停" / "静音" / "返回桌面") -> 7 blocks (140ms)
 * - Short single commands (<= 35 voiced blocks, <=0.7s) -> 11 blocks (220ms), or 36 blocks (720ms) on continuation tail
 * - Medium multi-step commands (36..110 voiced blocks, 0.7s..2.2s) -> 24 blocks (480ms), or 42 blocks (840ms) on continuation tail
 * - Long paragraph dictations (> 110 voiced blocks, >2.2s) -> 38 blocks (760ms), or 48 blocks (960ms) on continuation tail
 */
function computeAdaptivePauseBlocks(voicedBlocks, latestPartial, defaultPauseBlocks = 10) {
  const clean = typeof latestPartial === "string" ? latestPartial.trim() : "";
  const voiced = voicedBlocks || 0;
  const hasTailCue = Boolean(clean && CONTINUATION_TAIL_RE.test(clean));
  if (clean && ATOMIC_FAST_RE.test(clean)) return 7; // 140ms ultra-fast reflex!
  if (voiced <= 35) {
    return hasTailCue ? 36 : 11; // 220ms crisp short command, 720ms if mid-sentence
  }
  if (voiced <= 110) {
    return hasTailCue ? 42 : 24; // 480ms..840ms natural multi-step breath window
  }
  // Long paragraph dictation (>2.2s): generous 760ms..960ms thinking/breathing pause so we NEVER chop mid-paragraph!
  return hasTailCue ? 48 : Math.max(38, defaultPauseBlocks);
}

function isEmergencyStop(text) {
  const clean = cleanVoiceTranscript(text);
  return Boolean(clean && EMERGENCY_STOP_RE.test(clean));
}

function isStrictExecutionStop(text) {
  const clean = cleanVoiceTranscript(text);
  return Boolean(clean && STRICT_EXECUTION_STOP_RE.test(clean));
}

function classifyMidTaskUtterance(text) {
  const clean = cleanVoiceTranscript(text).replace(/[。！？.!,，]+$/g, "").trim();
  if (!clean) return { kind: "ignore", instruction: "" };
  if (STRICT_EXECUTION_STOP_RE.test(clean)) {
    return { kind: "stop", instruction: "" };
  }
  const m1 = MID_TASK_STEER_RE.exec(clean);
  if (m1 && m1[1] && m1[1].trim().length >= 2) {
    return { kind: "steer", instruction: m1[1].trim() };
  }
  const m2 = MID_TASK_DIRECT_STEER_RE.exec(clean);
  if (m2 && m2[1] && m2[1].trim().length >= 2) {
    return { kind: "steer", instruction: clean };
  }
  if (!isValidQueuedCommand(clean)) {
    return { kind: "ignore", instruction: "" };
  }
  return { kind: "queue", instruction: clean };
}

/**
 * Filter out ambient noise / short hallucinations during active task execution
 * so background sounds NEVER queue bogus commands or interrupt execution.
 */
function isValidQueuedCommand(text) {
  const clean = cleanVoiceTranscript(text);
  if (!clean) return false;
  const body = clean.replace(/[\s，。！？,.!?、~·“”"'`]+/g, "");
  if (body.length < 3) return false; // Ignore 1-2 char noise/filler hallucinations during execution
  if (/^(.)\1+$/.test(body)) return false; // Repeated single char ("哈哈哈", "啊啊啊")
  if (/^\d+$/.test(body)) return false; // Stray numbers from background audio
  return true;
}

/**
 * Build a compact screen-grounded phonetic & vague-intent disambiguation directive
 * so Cloud LLMs accurately understand mumbled ASR typos, dialect phrasing, and vague pronouns ("那个/弄一下").
 */
function buildFuzzyIntentHint(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  if (FUZZY_INTENT_RE.test(s)) {
    return "\n【模糊语音意图深度推断】用户语音含口语模糊指代或可能存在同音误识。请结合当前屏幕画面、前景窗口、可见按钮文字及历史上下文，按发音相近词与视觉焦点主动推断用户的真实目的并直接执行；仅在涉及删除/支付/发给陌生人等不可逆高危操作且无法确认时才简短询问。";
  }
  return "\n【语音同音容错】若指令中个别字词疑似语音识别同音错字，请优先匹配当前屏幕实际可见的软件名、按钮名或菜单文字直接执行。";
}

module.exports = {
  cleanVoiceTranscript,
  computeAdaptivePauseBlocks,
  buildFuzzyIntentHint,
  isEmergencyStop,
  isStrictExecutionStop,
  classifyMidTaskUtterance,
  isValidQueuedCommand,
  PURE_FILLER_RE,
  EMERGENCY_STOP_RE,
  STRICT_EXECUTION_STOP_RE,
  CONTINUATION_TAIL_RE,
  ATOMIC_FAST_RE,
};
