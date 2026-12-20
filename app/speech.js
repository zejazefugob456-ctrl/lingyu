const { isSpeechFrame, analyzeUtterance } = require("./lingyu/voiceprint");
const {
  cleanVoiceTranscript,
  computeAdaptivePauseBlocks,
  isEmergencyStop,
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
function isLoud(data, rate = 24000) {
  return isSpeechFrame(data, rate);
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
    this.prepare = prepare;
    this.start = start;
    this.submit = submit;
    this.reset();
  }
  useLocalTranscription(recognize, onPartial, onEmergencyStop) {
    this.pauseBlocks = 10;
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
    if ((!this.onPartial && !this.onEmergencyStop) || this.parts.length < 10 || this.parts.length > 450)
      return;
    const controller = new AbortController();
    const request = { controller };
    this.partialRequest = request;
    this.recognize(
      wave(Buffer.concat(this.parts), this.rate),
      controller.signal,
    )
      .then((text) => {
        if (this.partialRequest !== request || !text) return;
        const cleaned = cleanVoiceTranscript(text);
        if (!cleaned) return;
        this.lastPartial = cleaned;
        // Zero-latency streaming emergency stop: abort running task mid-speech without waiting for tail silence!
        if (this.onEmergencyStop && isEmergencyStop(cleaned)) {
          const cb = this.onEmergencyStop;
          this.reset();
          cb();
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
    const loud = isLoud(data, this.rate);
    this.parts.push(data);
    if (!this.active) {
      if (this.parts.length > 16) this.parts.shift();
      this.loud = loud ? this.loud + 1 : 0;
      if (this.loud >= 4) {
        const prefix = this.parts;
        this.start();
        this.parts = prefix;
        this.active = true;
        this.voicedBlocks = 4;
        this.partialBlocks = 0;
      }
    } else {
      if (loud && this.pending) this.discardTranscript();
      if (!loud) this.discardPartial();
      if (loud && !this.partialRequest) {
        this.partialBlocks++;
        if (this.partialBlocks >= 18) {
          this.partialBlocks = 0;
          this.startPartial();
        }
      }
      if (loud) this.voicedBlocks++;
      this.quiet = loud ? 0 : this.quiet + 1;
      let pauseLimit = this.recognize
        ? computeAdaptivePauseBlocks(this.voicedBlocks, this.lastPartial, this.pauseBlocks)
        : this.pauseBlocks;
      // HyperFlow Instant-Commit EOU: once speculative ASR has resolved an unambiguous
      // standalone command, commit at 100ms tail silence instead of waiting 140-180ms!
      if (this.pending?.resolved && isInstantCommitCommand(this.lastPartial)) {
        pauseLimit = Math.min(pauseLimit, 5);
      }
      const specAt = this.recognize
        ? Math.min(pauseLimit - 2, (this.voicedBlocks || 0) <= 35 ? 3 : 6)
        : Math.max(4, pauseLimit - 4);
      // Hide the bar while waiting for the end of speech. Pre-transcribe &
      // pre-capture start here so both finish before pauseLimit.
      if (this.quiet === specAt) {
        this.prepare?.();
        // Only Whisper can start early. Keep every action, screenshot and
        // remote request behind the normal end-of-speech boundary.
        // Support up to 9s (450 blocks) long workflow dictations with speculative pre-transcription.
        if (this.recognize && this.parts.length <= 450 && this.attempts < 3) {
          this.attempts++;
          const controller = new AbortController();
          const clip = wave(Buffer.concat(this.parts), this.rate);
          // A timed-out clip already used the full Whisper budget. Report it
          // only if this pause ends the sentence. Other failures can retry.
          const pending = { controller };
          pending.result = this.recognize(clip, controller.signal)
            .then((txt) => {
              pending.resolved = true;
              if (txt) {
                const cleaned = cleanVoiceTranscript(txt);
                if (cleaned) {
                  this.lastPartial = cleaned;
                  pending.text = cleaned;
                  if (this.pending === pending && !controller.signal.aborted) {
                    this.onSpeculative?.(cleaned);
                  }
                }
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
      if (this.quiet >= pauseLimit || this.parts.length >= 1500) {
        const voiced = this.voicedBlocks || 0;
        const pending = this.pending;
        this.pending = null;
        if (voiced < 6) {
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
        // Zero-reencode fast commit: if speculative ASR already resolved clean text
        // with no new speech since specAt, skip redundant WAV base64 encoding!
        const audio = pending?.resolved && pending?.text ? "data:audio/wav;base64," : wave(rawPcm, this.rate);
        this.reset();
        this.submit(audio, pending);
      }
    }
  }
}
module.exports = { Speech, wave, isLoud, noTranscript, setSpeechGuard };
