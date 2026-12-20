// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// LingVoice Hyper-Sensory Streaming Voice Optimizer (<0.1ms pure JS):
// 1. Semantic Adaptive End-of-Utterance (EOU): ultra-fast 140ms atomic triggers vs +360ms breath extension on continuation cues
// 2. Spoken Self-Correction ("打开微信，不对，打开网易云" -> "打开网易云")
// 3. ASR Artifact Stripper, Ambient Filler Guard & High-Frequency Chinese Command Homophone Repair
// 4. Streaming Emergency-Stop Detector

const ASR_TAG_RE = /<\|[^|<>]{1,24}\|>/g;
const ASR_EVENT_RE = /(?:\[(?:音乐|掌声|笑声|咳嗽|噪音|静音|背景音|music|applause|laughter|noise|silence)\]|\((?:音乐|掌声|笑声|咳嗽|噪音|静音|music|laughter)\))/gi;

// Pure filler / ambient noise words that should NEVER trigger an AI turn
const PURE_FILLER_RE =
  /^(?:嗯+|啊+|哦+|喔+|呃+|额+|唉+|诶+|哎+|嘿+|哈+|呵呵|嘻嘻|那个|这个|就是|然后|嗯嗯|啊啊|哦哦|好吧|呃呃|uh+|um+|hmm+|ah+|oh+|er+)[。！!？?,.，、…~]*$/i;

// Emergency stop phrases (for streaming instant barge-in)
const EMERGENCY_STOP_RE =
  /^(?:停|停下|停一下|停止|别点了|别动|住手|先停|算了|取消操作|立刻停止|马上停止|stop|cancel)[。！!,.，]*$/i;

// Complete atomic commands that can fire at ultra-fast 140ms (7 blocks) without waiting
const ATOMIC_FAST_RE =
  /^(?:停|停下|停止|住手|别点了|不出|不要|要不起|过|过了|过牌|出牌|打出去|管上|压死|提示|托管|取消托管|解除托管|静音|取消静音|返回桌面|最小化|最大化|刷新|复制|粘贴|撤回|保存|截屏|暂停|播放|下一首|上一首|继续任务|断点续跑|结束录制|校准球桌|检测球桌|瞄准|桌球瞄准|自动打|打这杆|打球|打进|击球|出杆|轻推|中力打|大力打|微调左|微调右|分析球局)[。！!,.，]*$/i;

// Trailing continuation cues: user is mid-breath in a compound/workflow sentence -> extend pauseLimit!
const CONTINUATION_TAIL_RE =
  /(?:然后再?|然后|接着|之后|随后|并且|顺便|或者|以及|如果|要是|先把|再把|再去|再帮我|帮我|给我|请你?|把|打开|启动|关闭|切到|切换|点击|点一下|双击|右键|输入|打字|搜索|查找|等待|等出现|保存工作流|运行工作流|录制工作流|新建技能|，|,|、|；|;)$/;

// Spoken self-correction markers: keep ONLY the corrected clause after the marker
const SELF_CORRECT_RE =
  /^.+?(?:[，,\s]*(?:不对|不是|说错了|重说|算了改|改成|换成|改一下|不不不|等等不对|应该是|我的意思是)[，,：:\s]*)(.+)$/;

// High-frequency Chinese ASR homophone repairs for desktop commands & workflows
const HOMOPHONE_FIXES = [
  [/网易云(?:阴乐|音月|音乐盒?的?音月)/g, "网易云音乐"],
  [/腾讯视屏|腾迅视频|疼讯视频/g, "腾讯视频"],
  [/微新|威信|微心|为信/g, "微信"],
  [/斗地猪|逗地主|豆地主/g, "斗地主"],
  [/小红树|小洪书/g, "小红书"],
  [/比利比利|毕哩毕哩|逼站/g, "哔哩哔哩"],
  [/保存工作留|保存工作刘/g, "保存工作流"],
  [/运行工作留|运行工作刘/g, "运行工作流"],
  [/执行工作留|执行工作刘/g, "执行工作流"],
  [/录制工作留|录制工作刘/g, "录制工作流"],
  [/查看工作留|查看工作刘/g, "查看工作流"],
  [/删除工作留|删除工作刘/g, "删除工作流"],
  [/断电续跑|断点须跑|断电须跑/g, "断点续跑"],
  [/灵域|灵玉|零驭|凌驭/g, "灵驭"],
];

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

  // Apply high-frequency command homophone fixes
  for (const [re, rep] of HOMOPHONE_FIXES) {
    s = s.replace(re, rep);
  }

  // Spoken self-correction: "打开微信，不对，打开网易云音乐" -> "打开网易云音乐"
  const sc = SELF_CORRECT_RE.exec(s);
  if (sc && sc[1]) {
    const corrected = sc[1].trim();
    if (corrected.length >= 2 && !PURE_FILLER_RE.test(corrected)) {
      s = corrected;
    }
  }

  // Strip stray leading polite filler commas
  s = s.replace(/^[，,、\s]+/, "").trim();
  if (!s || PURE_FILLER_RE.test(s)) return "";
  return s;
}

/**
 * Semantic Adaptive End-of-Utterance (EOU) block calculator (1 block = 20ms).
 * - Complete atomic commands ("点播放" / "不出" / "停") -> 7 blocks (140ms)
 * - Normal short commands (<= 35 voiced blocks) -> 9 blocks (180ms)
 * - Normal longer commands -> 12 blocks (240ms)
 * - Mid-breath continuation tail ("打开微信，然后…") -> 28 blocks (560ms!)
 */
function computeAdaptivePauseBlocks(voicedBlocks, latestPartial, defaultPauseBlocks = 12) {
  const clean = typeof latestPartial === "string" ? latestPartial.trim() : "";
  if (clean) {
    if (ATOMIC_FAST_RE.test(clean)) return 7; // 140ms ultra-fast reflex!
    if (CONTINUATION_TAIL_RE.test(clean)) return 28; // 560ms breath window!
  }
  if ((voicedBlocks || 0) <= 35) return 9; // 180ms crisp short command
  return Math.max(12, Math.min(16, defaultPauseBlocks));
}

function isEmergencyStop(text) {
  const clean = cleanVoiceTranscript(text);
  return Boolean(clean && EMERGENCY_STOP_RE.test(clean));
}

module.exports = {
  cleanVoiceTranscript,
  computeAdaptivePauseBlocks,
  isEmergencyStop,
  PURE_FILLER_RE,
  EMERGENCY_STOP_RE,
  CONTINUATION_TAIL_RE,
  ATOMIC_FAST_RE,
};
