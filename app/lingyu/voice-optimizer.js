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

// Strict multi-char emergency stop phrases allowed to interrupt an actively running task
// (Single-char "停" or casual "算了" are excluded to prevent cough/noise false aborts!)
const STRICT_EXECUTION_STOP_RE =
  /^(?:立刻停止|马上停止|立即停止|停止操作|停止执行|停止任务|全部停止|别点了|别动了|先停一下|停一下吧|取消操作|取消任务|住手吧?|stop now|cancel task|abort task)[。！!,.，]*$/i;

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

module.exports = {
  cleanVoiceTranscript,
  computeAdaptivePauseBlocks,
  isEmergencyStop,
  isStrictExecutionStop,
  isValidQueuedCommand,
  PURE_FILLER_RE,
  EMERGENCY_STOP_RE,
  STRICT_EXECUTION_STOP_RE,
  CONTINUATION_TAIL_RE,
  ATOMIC_FAST_RE,
};
