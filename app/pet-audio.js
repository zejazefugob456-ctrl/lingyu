// SPDX-License-Identifier: GPL-3.0-only
// Lingyu Cyber-Cat Studio Audio Engine (v3.4.0)
// - 124 BPM Catchy 8-Bar Evolving Cyber-Synthwave BGM (Lead + Octaving Bass + Sparkle Arp + Electronic Drums)
// - Dynamic Boss / Overclock Intensity Shift
// - Layered 6-Class Weapon Attack SFX, Crisp Crit Chimes, Ultimate Shockwave & Treasure Fanfare
(() => {
  let ctx = null;
  let masterBgm = null;
  let masterSfx = null;
  let bgmFilter = null;
  let noiseBuf = null;
  let bgmEnabled = true;
  let sfxEnabled = true;
  let intenseMode = false;
  let step = 0;
  let timer = null;

  const NOTE = {
    A1: 55.0, F1: 43.65, C2: 65.41, G1: 49.0,
    A2: 110.0, F2: 87.31, C3: 130.81, G2: 98.0, D2: 73.42, E2: 82.41,
    A3: 220.0, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0,
    A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
    A5: 880.0, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51,
  };

  // 8-bar catchy heroic-cute cyber melody (128 sixteenth-note steps, 0 = rest)
  const CHORDS = [
    { bassLo: NOTE.A1, bassHi: NOTE.A2, arp: [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.G4] }, // Bar 1: Am7
    { bassLo: NOTE.F1, bassHi: NOTE.F2, arp: [NOTE.F4, NOTE.A4, NOTE.C5, NOTE.E5] }, // Bar 2: Fmaj7
    { bassLo: NOTE.C2, bassHi: NOTE.C3, arp: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.B4] }, // Bar 3: Cmaj7
    { bassLo: NOTE.G1, bassHi: NOTE.G2, arp: [NOTE.G4, NOTE.B4, NOTE.D5, NOTE.E5] }, // Bar 4: G6
    { bassLo: NOTE.A1, bassHi: NOTE.A2, arp: [NOTE.A4, NOTE.C5, NOTE.E5, NOTE.G5] }, // Bar 5: Am7 (Chorus)
    { bassLo: NOTE.F1, bassHi: NOTE.F2, arp: [NOTE.F4, NOTE.A4, NOTE.C5, NOTE.E5] }, // Bar 6: Fmaj7
    { bassLo: NOTE.C2, bassHi: NOTE.C3, arp: [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6] }, // Bar 7: Cmaj7
    { bassLo: NOTE.G1, bassHi: NOTE.G2, arp: [NOTE.G4, NOTE.B4, NOTE.D5, NOTE.G5] }, // Bar 8: G
  ];

  // Memorable catchy 128-step lead hook (each bar = 16 steps)
  const LEAD = [
    // Bar 1 (Am)
    NOTE.E5, 0, NOTE.G5, 0, NOTE.A5, 0, 0, NOTE.G5, NOTE.E5, 0, NOTE.D5, 0, NOTE.C5, 0, NOTE.D5, 0,
    // Bar 2 (F)
    NOTE.E5, 0, 0, NOTE.C5, NOTE.A4, 0, NOTE.C5, 0, NOTE.D5, 0, NOTE.E5, 0, NOTE.G5, 0, 0, 0,
    // Bar 3 (C)
    NOTE.G5, 0, NOTE.E5, 0, NOTE.C5, 0, NOTE.D5, 0, NOTE.E5, 0, NOTE.G5, 0, NOTE.A5, 0, NOTE.G5, 0,
    // Bar 4 (G)
    NOTE.D5, 0, 0, NOTE.E5, NOTE.G5, 0, NOTE.A5, 0, NOTE.B5, 0, NOTE.A5, 0, NOTE.G5, 0, NOTE.E5, 0,
    // Bar 5 (Am - soaring chorus!)
    NOTE.A5, 0, NOTE.C6, 0, NOTE.B5, 0, NOTE.A5, 0, NOTE.G5, 0, NOTE.E5, 0, NOTE.A5, 0, 0, 0,
    // Bar 6 (F)
    NOTE.A5, 0, NOTE.G5, 0, NOTE.F5, 0, NOTE.E5, 0, NOTE.C5, 0, NOTE.E5, 0, NOTE.G5, 0, 0, 0,
    // Bar 7 (C)
    NOTE.C6, 0, NOTE.B5, 0, NOTE.G5, 0, NOTE.E5, 0, NOTE.G5, 0, NOTE.A5, 0, NOTE.C6, 0, NOTE.D6, 0,
    // Bar 8 (G - turnaround)
    NOTE.B5, 0, 0, NOTE.A5, NOTE.G5, 0, NOTE.E5, 0, NOTE.D5, 0, NOTE.E5, 0, NOTE.G5, 0, 0, 0,
  ];

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);

      bgmFilter = ctx.createBiquadFilter();
      bgmFilter.type = "lowpass";
      bgmFilter.frequency.value = 4200;

      masterBgm = ctx.createGain();
      masterBgm.gain.value = bgmEnabled ? 0.22 : 0.0001;
      bgmFilter.connect(masterBgm);
      masterBgm.connect(comp);

      masterSfx = ctx.createGain();
      masterSfx.gain.value = sfxEnabled ? 0.42 : 0.0001;
      masterSfx.connect(comp);

      // Shared white noise buffer for drums, katana slash, lightning
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function playKick(t) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(145, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(g); g.connect(bgmFilter);
    o.start(t); o.stop(t + 0.14);
  }

  function playSnare(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = 2100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f); f.connect(g); g.connect(bgmFilter);
    src.start(t); src.stop(t + 0.1);
  }

  function playHat(t, accent = false) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 7800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(accent ? 0.08 : 0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    src.connect(f); f.connect(g); g.connect(bgmFilter);
    src.start(t); src.stop(t + 0.04);
  }

  function playTone(dest, type, freq, t, dur, vol, detune = 0) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (detune) o.detune.value = detune;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function tickBgm() {
    if (!bgmEnabled || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.02;
    const s = step % 128;
    const bar = Math.floor(s / 16);
    const beatStep = s % 16;
    const ch = CHORDS[bar];

    bgmFilter.frequency.setTargetAtTime(intenseMode ? 7800 : 3900, t, 0.08);

    // 1. Electronic Drums (124 BPM groove)
    if (beatStep === 0 || beatStep === 8 || (intenseMode && beatStep === 10)) playKick(t);
    if (beatStep === 4 || beatStep === 12) playSnare(t);
    if (beatStep % 2 === 0 || intenseMode) playHat(t, beatStep % 4 === 2);

    // 2. Driving Octaving Synthwave Bass (every 8th note)
    if (beatStep % 2 === 0) {
      const bf = beatStep % 4 === 0 ? ch.bassLo : ch.bassHi;
      playTone(bgmFilter, "triangle", bf, t, 0.20, 0.26);
      playTone(bgmFilter, "sawtooth", bf * 2, t, 0.14, 0.06);
    }

    // 3. Shimmering 16th-Note Crystal Arpeggio
    const arpNote = ch.arp[beatStep % 4];
    playTone(bgmFilter, "sine", arpNote * 2, t, 0.11, 0.055);

    // 4. Catchy Detuned Heroic Synth Lead
    const leadFreq = LEAD[s];
    if (leadFreq) {
      playTone(bgmFilter, "triangle", leadFreq, t, 0.24, 0.15, -6);
      playTone(bgmFilter, "sawtooth", leadFreq, t, 0.20, 0.055, +6);
      if (intenseMode) playTone(bgmFilter, "sine", leadFreq * 2, t, 0.16, 0.04);
    }

    step = (step + 1) % 128;
  }

  function startBgmLoop() {
    if (timer) return;
    // 124 BPM -> 16th note = 120.97ms
    timer = setInterval(tickBgm, 121);
  }

  // === LAYERED AAA COMBAT SFX ===
  function playAttack(heroId, isCrit) {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;

    if (heroId === "hero_blade") {
      // Razor katana slash: high-pass noise sweep + metallic ring
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = "bandpass";
      f.frequency.setValueAtTime(2800, t); f.frequency.exponentialRampToValueAtTime(8400, t + 0.07);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(f); f.connect(g); g.connect(masterSfx); src.start(t); src.stop(t + 0.09);
      playTone(masterSfx, "sine", 1920, t, 0.07, 0.07);
    } else if (heroId === "hero_mage") {
      // Arcane starlight bolt: plasma downward-upward shimmer
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(980, t); o.frequency.exponentialRampToValueAtTime(480, t + 0.09);
      g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(g); g.connect(masterSfx); o.start(t); o.stop(t + 0.11);
      playTone(masterSfx, "triangle", 1480, t + 0.01, 0.07, 0.06);
    } else if (heroId === "hero_ranger") {
      // Electric bow twang + laser zip
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(360, t); o.frequency.exponentialRampToValueAtTime(1120, t + 0.07);
      g.gain.setValueAtTime(0.11, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g); g.connect(masterSfx); o.start(t); o.stop(t + 0.09);
    } else if (heroId === "hero_berserker") {
      // Heavy magma impact sub-thump
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
      g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      o.connect(g); g.connect(masterSfx); o.start(t); o.stop(t + 0.14);
    } else if (heroId === "hero_priest") {
      // Sakura chime sparkle
      playTone(masterSfx, "sine", 880, t, 0.09, 0.08);
      playTone(masterSfx, "sine", 1318, t + 0.02, 0.09, 0.06);
    } else {
      // Paladin holy shield bash
      playTone(masterSfx, "triangle", 440, t, 0.09, 0.13);
      playTone(masterSfx, "sine", 659, t, 0.08, 0.08);
    }

    // Crisp golden harmonic crit layer!
    if (isCrit) {
      playTone(masterSfx, "triangle", 1568, t, 0.08, 0.11);
      playTone(masterSfx, "sine", 2093, t + 0.025, 0.09, 0.09);
    }
  }

  function playKill(isBoss) {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(isBoss ? 220 : 320, t);
    o.frequency.exponentialRampToValueAtTime(52, t + (isBoss ? 0.28 : 0.12));
    g.gain.setValueAtTime(isBoss ? 0.22 : 0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isBoss ? 0.3 : 0.14));
    o.connect(g); g.connect(masterSfx); o.start(t); o.stop(t + 0.32);
    if (isBoss) {
      [523, 659, 784, 1046].forEach((f, i) => playTone(masterSfx, "triangle", f, t + i * 0.055, 0.22, 0.12));
    }
  }

  function playLightning() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3200;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(f); f.connect(g); g.connect(masterSfx); src.start(t); src.stop(t + 0.18);
    const o = ctx.createOscillator(); const og = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(680, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.15);
    og.gain.setValueAtTime(0.15, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(og); og.connect(masterSfx); o.start(t); o.stop(t + 0.17);
  }

  function playUlt() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.22);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); g.connect(masterSfx); o.start(t); o.stop(t + 0.3);
    [NOTE.A4, NOTE.C5, NOTE.E5, NOTE.A5].forEach((f, i) => playTone(masterSfx, "triangle", f, t + 0.08 + i * 0.03, 0.32, 0.13));
  }

  function playChest() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.B5, NOTE.D6].forEach((f, i) => playTone(masterSfx, "triangle", f, t + i * 0.055, 0.22, 0.13));
  }

  function playDefeat() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    // Shield shatter noise + descending minor power-down
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2400;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f); f.connect(g); g.connect(masterSfx); src.start(t); src.stop(t + 0.2);
    [NOTE.A4, NOTE.F4, NOTE.D4, NOTE.A3].forEach((f0, i) => playTone(masterSfx, "triangle", f0, t + 0.06 + i * 0.09, 0.22, 0.13));
  }

  function playBossExplode() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    // 3 staggered core detonations + heroic victory fanfare
    [0, 0.22, 0.48].forEach((delay, idx) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(160 - idx * 20, t + delay);
      o.frequency.exponentialRampToValueAtTime(34, t + delay + 0.28);
      g.gain.setValueAtTime(0.26, t + delay);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.30);
      o.connect(g); g.connect(masterSfx); o.start(t + delay); o.stop(t + delay + 0.32);
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1800;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.18, t + delay); ng.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.22);
      src.connect(f); f.connect(ng); ng.connect(masterSfx); src.start(t + delay); src.stop(t + delay + 0.24);
    });
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6].forEach((freq, i) => {
      playTone(masterSfx, "triangle", freq, t + 0.56 + i * 0.06, 0.32, 0.14);
    });
  }

  function playRevive() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    [NOTE.E4, NOTE.A4, NOTE.C5, NOTE.E5, NOTE.A5].forEach((freq, i) => {
      playTone(masterSfx, "sine", freq, t + i * 0.05, 0.24, 0.11);
    });
  }

  function playLevelUp() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    [NOTE.G4, NOTE.B4, NOTE.D5, NOTE.G5, NOTE.B5].forEach((freq, i) => {
      playTone(masterSfx, "triangle", freq, t + i * 0.055, 0.26, 0.13);
    });
  }

  function playBossWarning() {
    if (!sfxEnabled || !ensureCtx()) return;
    const t = ctx.currentTime;
    // Dramatic twin sci-fi warning siren pulses
    [0, 0.42].forEach((delay) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(320, t + delay);
      o.frequency.linearRampToValueAtTime(540, t + delay + 0.18);
      o.frequency.linearRampToValueAtTime(280, t + delay + 0.34);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.14, t + delay + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.36);
      o.connect(g); g.connect(masterSfx);
      o.start(t + delay); o.stop(t + delay + 0.38);
    });
  }

  // Unlock AudioContext on first user gesture anywhere in the window
  window.addEventListener("pointerdown", () => { ensureCtx(); startBgmLoop(); }, { passive: true });
  startBgmLoop();

  window.petAudio = {
    sync({ bgm, sfx, intense }) {
      bgmEnabled = bgm !== false;
      sfxEnabled = sfx !== false;
      intenseMode = !!intense;
      if (ctx) {
        masterBgm?.gain.setTargetAtTime(bgmEnabled ? 0.22 : 0.0001, ctx.currentTime, 0.06);
        masterSfx?.gain.setTargetAtTime(sfxEnabled ? 0.42 : 0.0001, ctx.currentTime, 0.04);
      }
      if (bgmEnabled) { ensureCtx(); startBgmLoop(); }
    },
    playAttack,
    playKill,
    playLightning,
    playUlt,
    playChest,
    playDefeat,
    playBossExplode,
    playRevive,
    playLevelUp,
    playBossWarning,
  };
})();
