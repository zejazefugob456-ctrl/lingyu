// Lingyu symmetric twin-ribbon aurora harmonic wave.
function drawWave(canvas, level, time) {
  const ratio = Math.min(2, devicePixelRatio) || 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return;
  if (canvas.width !== Math.round(width * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const mid = height / 2;
  const amp = 1.6 + Math.pow(level, 0.85) * (height * 0.42);
  const t = time * 0.0038;

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, "rgba(56, 217, 181, 0.15)");
  grad.addColorStop(0.28, "#38d9b5");
  grad.addColorStop(0.55, "#e8c782");
  grad.addColorStop(0.78, "#7cf8dc");
  grad.addColorStop(1, "rgba(232, 199, 130, 0.15)");

  // Subtle center luminous filament
  ctx.strokeStyle = "rgba(232, 199, 130, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(2, mid);
  ctx.lineTo(width - 2, mid);
  ctx.stroke();

  // Two symmetric opposing harmonic ribbons
  for (const [freq, phase, scale, alpha, lw] of [
    [2.6, 0, 1.0, 0.92, 2.0],
    [4.1, 1.4, 0.62, 0.50, 1.4],
  ]) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    for (const sign of [1, -1]) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 2) {
        const u = x / width;
        const env = Math.pow(Math.sin(Math.PI * u), 1.45);
        const y =
          mid +
          sign *
            env *
            amp *
            scale *
            (0.55 * Math.sin(u * Math.PI * 2 * freq + t * (sign > 0 ? 1 : -0.85) + phase) +
              0.45 * Math.cos(u * Math.PI * 2 * (freq * 1.55) - t * 1.3 + phase));
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
class Wave {
  constructor(canvas) {
    this.canvas = canvas;
    this.level = this.target = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
  }
  set(level) {
    this.target = Math.max(0, Math.min(1, level));
  }
  start() {
    if (this.frame) return;
    const step = (time) => {
      this.level += (this.target - this.level) * 0.24;
      drawWave(this.canvas, this.level, this.still.matches ? 0 : time);
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.level = this.target = 0;
  }
}
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function ridge(x, seed = 0) {
  const f = (t, s) => {
    const i = Math.floor(t);
    const u = t - i;
    const w = u * u * (3 - 2 * u);
    return hash(i + s) * (1 - w) + hash(i + 1 + s) * w;
  };
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let o = 0; o < 4; o++) {
    sum += (1 - Math.abs(f(x * freq, seed + o * 31) * 2 - 1)) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return Math.max(0, Math.min(1, sum));
}
function loudness(bytes) {
  const samples = new Int16Array(bytes.buffer ?? bytes);
  let power = 0;
  for (const sample of samples) power += sample * sample;
  const db = 10 * Math.log10(power / samples.length / 2 ** 30 + 1e-9);
  return Math.max(0, Math.min(1, (db + 52) / 36));
}
if (typeof module !== "undefined") module.exports = { loudness, ridge, hash };
