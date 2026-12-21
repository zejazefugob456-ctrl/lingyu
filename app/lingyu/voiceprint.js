// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Zero-dependency ultra-fast (<8ms) DSP Voiceprint Verification & Anti-Cough/Noise Filter.
// Works identically on Windows and macOS without external models or Python dependencies.

const fs = require("node:fs");
const path = require("node:path");

const NUM_MEL = 26;
const NUM_MFCC = 18; // c1..c18 (excluding c0 energy for volume invariance)
const THRESHOLDS = {
  loose: 0.62,
  normal: 0.72,
  strict: 0.80,
};

// Precomputed radix-2 FFT (in-place, real + imag Float64Array of power-of-2 length)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

const melCache = new Map();
function getMelBank(fftSize, sampleRate) {
  const key = `${fftSize}:${sampleRate}`;
  if (melCache.has(key)) return melCache.get(key);
  const hzToMel = (hz) => 2595 * Math.log10(1 + hz / 700);
  const melToHz = (mel) => 700 * (10 ** (mel / 2595) - 1);
  const lowMel = hzToMel(80);
  const highMel = hzToMel(Math.min(7600, sampleRate / 2 - 100));
  const bins = [];
  for (let i = 0; i < NUM_MEL + 2; i++) {
    const mel = lowMel + ((highMel - lowMel) * i) / (NUM_MEL + 1);
    bins.push(Math.floor(((fftSize + 1) * melToHz(mel)) / sampleRate));
  }
  const half = (fftSize >> 1) + 1;
  const filters = [];
  for (let m = 1; m <= NUM_MEL; m++) {
    const start = Math.max(0, bins[m - 1]);
    const center = Math.max(start + 1, bins[m]);
    const end = Math.min(half - 1, Math.max(center + 1, bins[m + 1]));
    const weights = [];
    for (let k = start; k <= end; k++) {
      let w = 0;
      if (k < center) w = (k - start) / (center - start);
      else if (k <= end) w = (end - k) / (end - center);
      if (w > 0) weights.push([k, w]);
    }
    filters.push(weights);
  }
  melCache.set(key, filters);
  return filters;
}

const dctTable = (() => {
  const table = [];
  for (let k = 1; k <= NUM_MFCC; k++) {
    const row = new Float64Array(NUM_MEL);
    for (let m = 0; m < NUM_MEL; m++) {
      row[m] = Math.cos((Math.PI * k * (m + 0.5)) / NUM_MEL);
    }
    table.push(row);
  }
  return table;
})();

function pcm16ToFloat(buf) {
  const n = buf.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(i << 1) / 32768;
  return out;
}

function decodeWavData(wavOrPcm, defaultRate = 24000) {
  if (typeof wavOrPcm === "string" && wavOrPcm.startsWith("data:audio/wav;base64,")) {
    const buf = Buffer.from(wavOrPcm.slice("data:audio/wav;base64,".length), "base64");
    return decodeWavData(buf, defaultRate);
  }
  const buf = Buffer.isBuffer(wavOrPcm) ? wavOrPcm : Buffer.from(wavOrPcm);
  if (buf.length > 44 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE") {
    const sampleRate = buf.readUInt32LE(24) || defaultRate;
    return { pcm: buf.subarray(44), sampleRate };
  }
  return { pcm: buf, sampleRate: defaultRate };
}

function computeFrameRms(pcm16Buf) {
  const n = pcm16Buf.length >> 1;
  if (n < 16) return 0;
  let power = 0;
  for (let i = 0; i < n; i++) {
    const s = pcm16Buf.readInt16LE(i << 1);
    power += s * s;
  }
  return Math.sqrt(power / n);
}

/**
 * Fast 20 ms frame-level speech gate (replaces naive raw-RMS VAD).
 * Supports real-time adaptive noise-floor minRms so every PC/mic self-calibrates automatically.
 * Rejects ultra-high-ZCR hiss/cough/clicks and extreme impulsive taps while keeping human speech.
 */
function isSpeechFrame(pcm16Buf, sampleRate = 24000, minRms = 220) {
  const n = pcm16Buf.length >> 1;
  if (n < 64) return false;
  let power = 0;
  let peak = 0;
  let zc = 0;
  let prev = pcm16Buf.readInt16LE(0);
  for (let i = 0; i < n; i++) {
    const s = pcm16Buf.readInt16LE(i << 1);
    const a = s < 0 ? -s : s;
    power += s * s;
    if (a > peak) peak = a;
    if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) zc++;
    prev = s;
  }
  const rms = Math.sqrt(power / n);
  const floorGate = Number.isFinite(minRms) && minRms > 0 ? minRms : 220;
  if (rms < floorGate) return false;
  const zcr = zc / n;
  const crest = peak / (rms + 1);
  // Reject sharp mechanical clicks / desk knocks / explosive cough transients / broadband hiss
  if (crest > 7.5 && rms < 2600) return false;
  if (zcr > 0.45) return false;
  if (zcr < 0.004 && rms < 1500) return false;
  return true;
}

/**
 * Estimate frame pitch periodicity via normalized autocorrelation in [75 Hz, 420 Hz].
 * Returns { corr: 0..1, f0: Hz (0 if unvoiced) }.
 */
function framePitch(samples, offset, len, sampleRate) {
  const minLag = Math.max(8, Math.floor(sampleRate / 420));
  const maxLag = Math.min(len - 4, Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return { corr: 0, f0: 0 };

  let mean = 0;
  for (let i = 0; i < len; i++) mean += samples[offset + i];
  mean /= len;

  let energy = 0;
  for (let i = 0; i < len; i++) {
    const d = samples[offset + i] - mean;
    energy += d * d;
  }
  if (energy < 1e-7) return { corr: 0, f0: 0 };

  let bestCorr = 0;
  let bestLag = 0;
  // Step by 2 for speed (~1ms total per utterance)
  for (let lag = minLag; lag <= maxLag; lag += 2) {
    let dot = 0;
    let e1 = 0;
    let e2 = 0;
    const lim = len - lag;
    for (let i = 0; i < lim; i++) {
      const a = samples[offset + i] - mean;
      const b = samples[offset + i + lag] - mean;
      dot += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2);
    if (denom > 1e-9) {
      const c = dot / denom;
      if (c > bestCorr) {
        bestCorr = c;
        bestLag = lag;
      }
    }
  }
  // Refine +/-1 around bestLag
  if (bestLag > minLag && bestLag < maxLag) {
    for (const lag of [bestLag - 1, bestLag + 1]) {
      let dot = 0, e1 = 0, e2 = 0;
      const lim = len - lag;
      for (let i = 0; i < lim; i++) {
        const a = samples[offset + i] - mean;
        const b = samples[offset + i + lag] - mean;
        dot += a * b;
        e1 += a * a;
        e2 += b * b;
      }
      const denom = Math.sqrt(e1 * e2);
      if (denom > 1e-9) {
        const c = dot / denom;
        if (c > bestCorr) {
          bestCorr = c;
          bestLag = lag;
        }
      }
    }
  }
  return {
    corr: bestCorr,
    f0: bestLag > 0 && bestCorr >= 0.30 ? sampleRate / bestLag : 0,
  };
}

/**
 * Analyze a complete utterance for coughs, sneezes, throat clearing, desk knocks,
 * keyboard clicks, and other non-speech bursts.
 * Returns { isSpeech, reason, activeMs, harmonicRatio, meanCorr, meanZcr, meanCrest }.
 */
function analyzeUtterance(wavOrPcm, defaultRate = 24000) {
  const { pcm, sampleRate } = decodeWavData(wavOrPcm, defaultRate);
  const samples = pcm16ToFloat(pcm);
  const frameLen = Math.max(256, Math.round(sampleRate * 0.025)); // 25 ms
  const hopLen = Math.max(128, Math.round(sampleRate * 0.010));   // 10 ms
  if (samples.length < frameLen) {
    return { isSpeech: false, reason: "too_short", activeMs: 0, harmonicRatio: 0, meanCorr: 0, meanZcr: 0, meanCrest: 0 };
  }

  let peakAll = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i] < 0 ? -samples[i] : samples[i];
    if (a > peakAll) peakAll = a;
  }
  // Adaptive active-frame floor (0.0048..0.011): never drops quiet speech on low-gain mics!
  const activeRmsFloor = Math.min(0.011, Math.max(0.0048, peakAll * 0.11));

  let activeFrames = 0;
  let harmonicFrames = 0;
  let corrSum = 0;
  let zcrSum = 0;
  let crestSum = 0;

  for (let pos = 0; pos + frameLen <= samples.length; pos += hopLen) {
    let power = 0;
    let peak = 0;
    let zc = 0;
    let prev = samples[pos];
    for (let i = 0; i < frameLen; i++) {
      const s = samples[pos + i];
      const a = s < 0 ? -s : s;
      power += s * s;
      if (a > peak) peak = a;
      if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) zc++;
      prev = s;
    }
    const rms = Math.sqrt(power / frameLen);
    if (rms < activeRmsFloor) continue;
    activeFrames++;
    const zcr = zc / frameLen;
    const crest = peak / (rms + 1e-6);
    const { corr } = framePitch(samples, pos, frameLen, sampleRate);
    corrSum += corr;
    zcrSum += zcr;
    crestSum += crest;
    if (corr >= 0.34) harmonicFrames++;
  }

  const activeMs = activeFrames * 10;
  if (activeFrames < 10) {
    return { isSpeech: false, reason: "too_short", activeMs, harmonicRatio: 0, meanCorr: 0, meanZcr: 0, meanCrest: 0 };
  }

  const harmonicRatio = harmonicFrames / activeFrames;
  const meanCorr = corrSum / activeFrames;
  const meanZcr = zcrSum / activeFrames;
  const meanCrest = crestSum / activeFrames;

  // Rule 1: Purely aperiodic broadband burst (cough, sneeze, clap, keyboard, rustle)
  if (harmonicRatio < 0.18 && meanCorr < 0.30) {
    return { isSpeech: false, reason: "cough_or_noise", activeMs, harmonicRatio, meanCorr, meanZcr, meanCrest };
  }
  // Rule 2: Short explosive impulse (single cough, throat clear, desk slam)
  if (activeMs < 460 && meanCrest > 4.6 && meanCorr < 0.40) {
    return { isSpeech: false, reason: "impulse_cough", activeMs, harmonicRatio, meanCorr, meanZcr, meanCrest };
  }
  // Rule 3: High-frequency turbulent hiss / cough / breath
  if (meanZcr > 0.34 && harmonicRatio < 0.32) {
    return { isSpeech: false, reason: "turbulent_noise", activeMs, harmonicRatio, meanCorr, meanZcr, meanCrest };
  }

  return { isSpeech: true, reason: "ok", activeMs, harmonicRatio, meanCorr, meanZcr, meanCrest };
}

/**
 * Extract speaker voiceprint embedding (36-dim L2-normalized MFCC mean+std + median F0).
 * Only uses voiced/harmonic frames so silence and background noise do not contaminate the print.
 */
function extractEmbedding(wavOrPcm, defaultRate = 24000) {
  const { pcm, sampleRate } = decodeWavData(wavOrPcm, defaultRate);
  const raw = pcm16ToFloat(pcm);
  const frameLen = Math.max(256, Math.round(sampleRate * 0.025));
  const hopLen = Math.max(128, Math.round(sampleRate * 0.010));
  if (raw.length < frameLen * 4) return null;

  // Pre-emphasis filter for vocal tract formant emphasis
  const samples = new Float32Array(raw.length);
  samples[0] = raw[0];
  for (let i = 1; i < raw.length; i++) samples[i] = raw[i] - 0.97 * raw[i - 1];

  let fftSize = 512;
  while (fftSize < frameLen) fftSize <<= 1;
  const melBank = getMelBank(fftSize, sampleRate);
  const win = new Float64Array(frameLen);
  for (let i = 0; i < frameLen; i++) {
    win[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (frameLen - 1));
  }

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const logMel = new Float64Array(NUM_MEL);
  const mfccFrames = [];
  const f0s = [];

  for (let pos = 0; pos + frameLen <= raw.length; pos += hopLen) {
    let power = 0;
    for (let i = 0; i < frameLen; i++) power += raw[pos + i] * raw[pos + i];
    const rms = Math.sqrt(power / frameLen);
    if (rms < 0.012) continue;

    // Check harmonicity on raw waveform (before pre-emphasis)
    const { corr, f0 } = framePitch(raw, pos, frameLen, sampleRate);
    if (corr < 0.28) continue;
    if (f0 >= 75 && f0 <= 420) f0s.push(f0);

    re.fill(0);
    im.fill(0);
    for (let i = 0; i < frameLen; i++) re[i] = samples[pos + i] * win[i];
    fft(re, im);

    for (let m = 0; m < NUM_MEL; m++) {
      let e = 0;
      for (const [k, w] of melBank[m]) {
        e += (re[k] * re[k] + im[k] * im[k]) * w;
      }
      logMel[m] = Math.log(e + 1e-10);
    }

    const coeffs = new Float64Array(NUM_MFCC);
    for (let k = 0; k < NUM_MFCC; k++) {
      const row = dctTable[k];
      let sum = 0;
      for (let m = 0; m < NUM_MEL; m++) sum += logMel[m] * row[m];
      coeffs[k] = sum;
    }
    mfccFrames.push(coeffs);
  }

  if (mfccFrames.length < 8) return null;

  const mean = new Float64Array(NUM_MFCC);
  for (const f of mfccFrames) {
    for (let k = 0; k < NUM_MFCC; k++) mean[k] += f[k];
  }
  for (let k = 0; k < NUM_MFCC; k++) mean[k] /= mfccFrames.length;

  const std = new Float64Array(NUM_MFCC);
  for (const f of mfccFrames) {
    for (let k = 0; k < NUM_MFCC; k++) {
      const d = f[k] - mean[k];
      std[k] += d * d;
    }
  }
  for (let k = 0; k < NUM_MFCC; k++) std[k] = Math.sqrt(std[k] / mfccFrames.length);

  // Pool mean (higher weight for speaker identity) + std (prosody/vocal tract variation)
  const vec = new Array(NUM_MFCC * 2);
  let normSq = 0;
  for (let k = 0; k < NUM_MFCC; k++) {
    vec[k] = mean[k];
    vec[NUM_MFCC + k] = std[k] * 0.45;
    normSq += vec[k] * vec[k] + vec[NUM_MFCC + k] * vec[NUM_MFCC + k];
  }
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < vec.length; i++) vec[i] = Number((vec[i] / norm).toFixed(6));

  f0s.sort((a, b) => a - b);
  const f0Median = f0s.length ? f0s[Math.floor(f0s.length / 2)] : 0;
  return {
    vec,
    f0Median: Number(f0Median.toFixed(2)),
    voicedFrames: mfccFrames.length,
  };
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const d = Math.sqrt(na * nb);
  return d > 1e-9 ? dot / d : 0;
}

function scoreSpeaker(embedding, profile) {
  if (!embedding || !profile?.centroid?.length) return 0;
  const cosCentroid = cosine(embedding.vec, profile.centroid);
  let cosMax = cosCentroid;
  if (Array.isArray(profile.samples)) {
    for (const s of profile.samples) {
      const c = cosine(embedding.vec, s.vec);
      if (c > cosMax) cosMax = c;
    }
  }
  let score = 0.55 * cosCentroid + 0.45 * cosMax;

  // Pitch compatibility penalty (protects against different-gender / different-timbre speakers)
  if (embedding.f0Median > 0 && profile.f0Median > 0) {
    const octaves = Math.abs(Math.log2(embedding.f0Median / profile.f0Median));
    if (octaves > 0.34) {
      score -= Math.min(0.38, (octaves - 0.34) * 0.58);
    }
  }
  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

class VoiceprintStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.profile = null;
    this.load();
  }

  load() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (data?.centroid?.length === NUM_MFCC * 2 && Array.isArray(data.samples) && data.samples.length > 0) {
          this.profile = data;
        }
      }
    } catch {
      this.profile = null;
    }
  }

  save() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    if (!this.profile) {
      try { fs.unlinkSync(this.filePath); } catch {}
      return;
    }
    fs.writeFileSync(tmp, JSON.stringify(this.profile, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  enrolled() {
    return Boolean(this.profile?.samples?.length >= 1);
  }

  summary() {
    return {
      enrolled: this.enrolled(),
      samples: this.profile?.samples?.length || 0,
      f0Median: this.profile?.f0Median || 0,
      updatedAt: this.profile?.updatedAt || "",
    };
  }

  clear() {
    this.profile = null;
    this.save();
  }

  /**
   * Add a voiceprint enrollment sample (up to 3 samples kept).
   * Returns { ok, count, needed, error }.
   */
  enrollSample(wavOrPcm, sampleRate = 24000, reset = false) {
    const analysis = analyzeUtterance(wavOrPcm, sampleRate);
    if (!analysis.isSpeech) {
      return { ok: false, error: "未检测到清晰人声（请避免咳嗽或环境杂音，正常说一句完整的话）" };
    }
    const emb = extractEmbedding(wavOrPcm, sampleRate);
    if (!emb || emb.voicedFrames < 12) {
      return { ok: false, error: "说话时间太短，请自然说出 2～3 秒的完整句子" };
    }
    const samples = reset || !this.profile?.samples ? [] : [...this.profile.samples];
    samples.push(emb);
    while (samples.length > 3) samples.shift();

    // Compute L2-normalized centroid & median F0 across samples
    const dim = emb.vec.length;
    const centroid = new Array(dim).fill(0);
    for (const s of samples) {
      for (let i = 0; i < dim; i++) centroid[i] += s.vec[i];
    }
    let normSq = 0;
    for (let i = 0; i < dim; i++) {
      centroid[i] /= samples.length;
      normSq += centroid[i] * centroid[i];
    }
    const norm = Math.sqrt(normSq) || 1;
    for (let i = 0; i < dim; i++) centroid[i] = Number((centroid[i] / norm).toFixed(6));

    const f0s = samples.map((s) => s.f0Median).filter((v) => v > 0).sort((a, b) => a - b);
    const f0Median = f0s.length ? f0s[Math.floor(f0s.length / 2)] : 0;

    this.profile = {
      version: 1,
      samples,
      centroid,
      f0Median,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return { ok: true, count: samples.length, needed: 3, done: samples.length >= 3 };
  }

  verify(wavOrPcm, sampleRate = 24000, level = "normal") {
    if (!this.enrolled()) return { ok: true, score: 1, reason: "not_enrolled" };
    const emb = extractEmbedding(wavOrPcm, sampleRate);
    if (!emb) return { ok: false, score: 0, reason: "insufficient_voice" };
    const threshold = THRESHOLDS[level] ?? THRESHOLDS.normal;
    const score = scoreSpeaker(emb, this.profile);
    return {
      ok: score >= threshold,
      score,
      threshold,
      reason: score >= threshold ? "match" : "other_speaker",
    };
  }
}

module.exports = {
  THRESHOLDS,
  computeFrameRms,
  isSpeechFrame,
  analyzeUtterance,
  extractEmbedding,
  scoreSpeaker,
  VoiceprintStore,
};
