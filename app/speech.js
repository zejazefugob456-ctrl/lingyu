const { isSpeechFrame, analyzeUtterance } = require("./lingyu/voiceprint");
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
  useLocalTranscription(recognize, onPartial) {
    this.pauseBlocks = 13;
    this.recognize = recognize;
    this.onPartial = onPartial;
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
    if (!this.onPartial || this.parts.length < 12 || this.parts.length > 150)
      return;
    const controller = new AbortController();
    const request = { controller };
    this.partialRequest = request;
    this.recognize(
      wave(Buffer.concat(this.parts), this.rate),
      controller.signal,
    )
      .then((text) => {
        if (this.partialRequest === request && text && text.trim())
          this.onPartial(text.trim());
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
      if (text) return text;
    }
    return this.recognize(audio, signal);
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
      if (this.parts.length > 14) this.parts.shift();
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
        if (this.partialBlocks >= 25) {
          this.partialBlocks = 0;
          this.startPartial();
        }
      }
      if (loud) this.voicedBlocks++;
      this.quiet = loud ? 0 : this.quiet + 1;
      const pauseLimit = this.recognize
        ? ((this.voicedBlocks || 0) <= 35 ? 9 : 12)
        : this.pauseBlocks;
      const specAt = this.recognize
        ? ((this.voicedBlocks || 0) <= 35 ? 6 : 8)
        : Math.max(4, pauseLimit - 4);
      // Hide the bar while waiting for the end of speech. Pre-transcribe &
      // pre-capture start here so both finish before pauseLimit.
      if (this.quiet === specAt) {
        this.prepare?.();
        // Only Whisper can start early. Keep every action, screenshot and
        // remote request behind the normal end-of-speech boundary.
        // Limit repeat work on the local server during longer dictation.
        if (this.recognize && this.parts.length <= 150 && this.attempts < 2) {
          this.attempts++;
          const controller = new AbortController();
          const clip = wave(Buffer.concat(this.parts), this.rate);
          // A timed-out clip already used the full Whisper budget. Report it
          // only if this pause ends the sentence. Other failures can retry.
          const pending = { controller };
          pending.result = this.recognize(clip, controller.signal).catch(
            (error) => {
              if (error?.cause?.name === "TimeoutError")
                pending.timeout = error;
            },
          );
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
        const trim = this.quiet > 8 ? Math.min(this.quiet - 8, 12) : 0;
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
