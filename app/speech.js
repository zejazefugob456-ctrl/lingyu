const { computeFrameRms, isSpeechFrame, analyzeUtterance } = require("./lingyu/voiceprint");
const {
  cleanVoiceTranscript,
  computeAdaptivePauseBlocks,
  isEmergencyStop,
  isStrictExecutionStop,
} = require("./lingyu/voice-optimizer");
const { isInstantCommitCommand } = require("./lingyu/hyperflow");
let speechGuard = null;
function setSpeechGuard(fn) {
  speechGuard = typeof fn === "function" ? fn : null;
}

// The renderer sends 20 ms mono PCM16 blocks at the provider’s native rate.
function wave(data, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(data.length + 36, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return "data:audio/wav;base64," + Buffer.concat([h, data]).toString("base64");
}
function isLoud(data, rate = 24000, minRms = 220) {
  return isSpeechFrame(data, rate, minRms);
}
function noTranscript(client) {
  // Clear any provisional words so they don't look like an accepted command.
  client.partial?.("");
  if (client.missed) return client.missed();
  const message = "Whisper didn’t recognize a command. Try again or type it.";
  client.done(client.tr?.(message) ?? message);
}
class Speech {
  constructor(start, submit, prepare, rate = 24000) {
    this.rate = rate;
    this.pauseBlocks = 18;
    this.noiseFloor = 80; // Real-time adaptive ambient noise floor (int16 RMS)
    this.prepare = prepare;
    this.start = start;
    this.submit = submit;
    this.reset();
  }
  useLocalTranscription(recognize, onPartial, onEmergencyStop) {
    this.pauseBlocks = 8;
    this.recognize = recognize;
    this.onPartial = onPartial;
    if (typeof onEmergencyStop === "function") this.onEmergencyStop = onEmergencyStop;
  }
  discardTranscript() {
    this.pending?.controller.abort();
    this.pending = null;
  }
  discardPartial() {
    this.partialRequest?.controller.abort();
    this.partialRequest = null;
  }
  startPartial() {
    if ((!this.onPartial && !this.onEmergencyStop) || this.parts.length < 10 || this.parts.length > 1500)
      return;
    const controller = new AbortController();
    const request = { controller };
    this.partialRequest = request;
    // For very long dictations (>10s), preview the latest 10s tail for fast low-CPU live captions & EOU tail cues
    const slice = this.parts.length > 500 ? this.parts.slice(-500) : this.parts;
    const rawSlice = Buffer.concat(slice);
    this.recognize(
      wave(rawSlice, this.rate),
      controller.signal,
    )
      .then((text) => {
        if (this.partialRequest !== request || !text) return;
        const cleaned = cleanVoiceTranscript(text);
        if (!cleaned) return;
        this.lastPartial = cleaned;
        if (this.isExecuting?.()) {
          // Zero-latency (~120ms) Active Voice Barge-In during execution:
          // Fires only when BOTH strict multi-char stop phrase matches AND acoustic speech verifier confirms real human voice!
          if (this.onEmergencyStop && isStrictExecutionStop(cleaned) && analyzeUtterance(rawSlice, this.rate).isSpeech) {
            this.reset();
            this.onEmergencyStop(cleaned);
          }
          return;
        }
        this.onPartial?.(cleaned);
      })
      .catch(() => {})
      .finally(() => {
        if (this.partialRequest === request) this.partialRequest = null;
      });
  }
  async transcript(audio, signal, pending) {
    if (pending) {
      const text = await pending.result;
      signal.throwIfAborted();
      if (pending.timeout) throw pending.timeout;
      if (text) return cleanVoiceTranscript(text);
    }
    const raw = await this.recognize(audio, signal);
    return cleanVoiceTranscript(raw);
  }
  reset() {
    this.discardTranscript();
    this.discardPartial();
    this.partialBlocks = 0;
    this.attempts = 0;
    this.parts = [];
    this.loud = 0;
    this.quiet = 0;
    this.voicedBlocks = 0;
    this.lastPartial = "";
    this.active = false;
  }
  push(bytes) {
    const data = Buffer.from(bytes);
    if (data.length !== this.rate / 25) {
      if (data.length === 640 || data.length === 960) {
        this.rate = data.length * 25;
        this.reset();
      } else return;
    }
    const executing = Boolean(this.isExecuting?.());
    const frameRms = computeFrameRms(data);
    // Adaptive SNR-locked speech gate: self-calibrates to ANY PC, mic gain, quiet room or noisy laptop fan!
    const dynamicMinRms = Math.max(155, Math.round(this.noiseFloor * (executing ? 3.1 : 2.35)));
    const loud = isLoud(data, this.rate, dynamicMinRms);
    if (!loud) {
      const alpha = this.active ? 0.02 : 0.06;
      const clampedRms = Math.max(25, Math.min(900, frameRms));
      this.noiseFloor = this.noiseFloor * (1 - alpha) + clampedRms * alpha;
    }
    this.parts.push(data);
    if (!this.active) {
      if (this.parts.length > 16) this.parts.shift();
      this.loud = loud ? this.loud + 1 : 0;
      // During active task execution, require 120ms continuous speech (6 blocks) instead of 80ms
      // to physically reject keyboard clacks, mouse clicks, coughs, and ambient spikes!
      if (this.loud >= (executing ? 6 : 4)) {
        const prefix = this.parts;
        this.start();
        this.parts = prefix;
        this.active = true;
        this.voicedBlocks = executing ? 6 : 4;
        this.partialBlocks = 0;
      }
    } else {
      if (loud && this.pending) this.discardTranscript();
      if (!loud) this.discardPartial();
      if (loud && !this.partialRequest) {
        this.partialBlocks++;
        const partialInterval = this.parts.length > 450 ? 35 : 18;
        if (this.partialBlocks >= partialInterval) {
          this.partialBlocks = 0;
          this.startPartial();
        }
      }
      if (loud) this.voicedBlocks++;
      this.quiet = loud ? 0 : this.quiet + 1;
      const basePauseLimit = this.recognize
        ? computeAdaptivePauseBlocks(this.voicedBlocks, this.lastPartial, this.pauseBlocks)
        : this.pauseBlocks;
      const pauseLimit =
        this.recognize && this.voicedBlocks <= 60 && isInstantCommitCommand(this.lastPartial)
          ? Math.min(basePauseLimit, 5)
          : basePauseLimit;
      const specAt = this.recognize
        ? Math.max(4, Math.min(pauseLimit - 2, (this.voicedBlocks || 0) <= 45 ? 4 : 10))
        : Math.max(4, pauseLimit - 4);
      // Hide the bar while waiting for the end of speech. Pre-transcribe &
      // pre-capture start here so both finish before pauseLimit.
      if (this.quiet === specAt) {
        this.prepare?.();
        // Only Whisper can start early. Keep every action, screenshot and
        // remote request behind the normal end-of-speech boundary.
        // Support up to 18s (900 blocks) long workflow dictations with speculative pre-transcription.
        if (this.recognize && this.parts.length <= 900 && this.attempts < 4) {
          this.attempts++;
          const controller = new AbortController();
          const clip = wave(Buffer.concat(this.parts), this.rate);
          // A timed-out clip already used the full Whisper budget. Report it
          // only if this pause ends the sentence. Other failures can retry.
          const pending = { controller };
          pending.result = this.recognize(clip, controller.signal)
            .then((txt) => {
              if (txt) {
                const cleaned = cleanVoiceTranscript(txt);
                if (cleaned) this.lastPartial = cleaned;
              }
              return txt;
            })
            .catch((error) => {
              if (error?.cause?.name === "TimeoutError")
                pending.timeout = error;
            });
          this.pending = pending;
        }
      }
      if (this.quiet >= pauseLimit || this.parts.length >= 3000) {
        const voiced = this.voicedBlocks || 0;
        const pending = this.pending;
        this.pending = null;
        if (voiced < (executing ? 10 : 6)) {
          pending?.controller?.abort();
          this.reset();
          return;
        }
        const trim = this.quiet > 6 ? Math.min(this.quiet - 6, 16) : 0;
        const slice = trim ? this.parts.slice(0, this.parts.length - trim) : this.parts;
        const rawPcm = Buffer.concat(slice);
        if (speechGuard) {
          const verdict = speechGuard(rawPcm, this.rate);
          if (verdict && verdict.ok === false) {
            pending?.controller?.abort();
            this.reset();
            return;
          }
        } else {
          const analysis = analyzeUtterance(rawPcm, this.rate);
          if (!analysis.isSpeech) {
            pending?.controller?.abort();
            this.reset();
            return;
          }
        }
        const audio = wave(rawPcm, this.rate);
        this.reset();
        this.submit(audio, pending);
      }
    }
  }
}
module.exports = { Speech, wave, isLoud, noTranscript, setSpeechGuard };
