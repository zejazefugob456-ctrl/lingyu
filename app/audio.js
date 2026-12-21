class PCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const requested = options?.processorOptions?.targetRate;
    this.targetRate =
      Number.isFinite(requested) && requested > 0 ? requested : sampleRate;
    // Send 20 ms blocks at the target rate for this provider.
    this.chunk = new Int16Array(Math.round(this.targetRate / 50));
    this.offset = 0;
    this.step = sampleRate / this.targetRate;
    this.phase = 0;
    this.prev = 0;
  }
  pushSample(sample) {
    this.chunk[this.offset++] = Math.max(-1, Math.min(1, sample)) * 32767;
    if (this.offset === this.chunk.length) {
      this.port.postMessage(this.chunk.buffer.slice(0));
      this.offset = 0;
    }
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || !channel.length) return true;
    if (this.targetRate === sampleRate) {
      for (let i = 0; i < channel.length; i++) this.pushSample(channel[i]);
    } else {
      let p = this.phase;
      const step = this.step;
      while (p < channel.length) {
        const i0 = Math.floor(p);
        const frac = p - i0;
        const s0 = i0 === 0 && frac > 0 ? this.prev : channel[i0];
        const s1 = i0 + 1 < channel.length ? channel[i0 + 1] : channel[i0];
        this.pushSample(s0 + (s1 - s0) * frac);
        p += step;
      }
      this.phase = p - channel.length;
      this.prev = channel[channel.length - 1];
    }
    return true;
  }
}
registerProcessor("pcm", PCM);
