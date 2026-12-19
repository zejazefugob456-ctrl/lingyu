// SPDX-License-Identifier: GPL-3.0-only
// Cyber-Cat Taskbar Hero v3.1.0 — 60fps Multi-Enemy Action Strip + Custom Cyber Mechs + Loot Pillars + Click Lightning
(() => {
  const tbMode = document.getElementById("tb-mode");
  const singleMode = document.getElementById("single-mode");
  const tbCanvas = document.getElementById("tb-canvas");
  const tctx = tbCanvas.getContext("2d");
  const relicBar = document.getElementById("relic-bar");
  const mascotImg = new Image();
  mascotImg.src = "../assets/pet/chibi_mascot.png";

  let snap = null;
  let mode = "taskbar";
  let packKey = "";
  let mapTheme = { bg1: "#0c1824", bg2: "#122434", accent: "#38d9b5" };
  let enemies = []; // Array<{ id, type, name, affix, affixColor, isBoss, isGoblin, hp, maxHp, atk, color, x, targetX, hitUntil }>
  let hadGoblinInWave = false;
  let clearing = false;
  let projectiles = [];
  let enemyBolts = [];
  let sparks = [];
  let pillars = [];
  let lightnings = [];
  let floatNums = [];
  let lootToast = "";
  let lootToastUntil = 0;
  let lastAttackAt = 0;
  let lastEnemyActAt = 0;

  // Single-cat state
  const stage = document.getElementById("stage");
  const sprite = document.getElementById("sprite");
  const bubble = document.getElementById("bubble");
  const fxCanvas = document.getElementById("fx");
  const sctx = fxCanvas.getContext("2d");
  let singleAction = "idle", singleUntil = 0, singleFx = [], bubbleTimer = null;

  function say(text, ms = 2500) {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove("show"), ms);
  }

  function spawnShatter(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 2 + Math.random() * 4.5;
      sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 1.5, alpha: 1, r: 3 + Math.random() * 4, color });
    }
  }

  function spawnLootPillar(x, rarity) {
    const map = { R: "#60a5fa", SR: "#c084fc", SSR: "#fbbf24", UR: "#38d9b5" };
    pillars.push({ x, color: map[rarity] || "#fbbf24", alpha: 1, w: rarity === "UR" || rarity === "SSR" ? 26 : 16 });
  }

  function applySnapshot(s) {
    if (!s) return;
    snap = s;
    const rl = s.roguelike || {};
    mode = rl.overlayMode === "single" ? "single" : "taskbar";
    tbMode.hidden = mode !== "taskbar";
    singleMode.hidden = mode !== "single";

    const sq = rl.squad || {};
    const pack = sq.pack;
    if (pack) {
      mapTheme = { bg1: pack.bg1, bg2: pack.bg2, accent: pack.accent };
      const key = `${pack.playMode}:${pack.mapId}:${pack.wave}`;
      if (key !== packKey || !enemies.length) {
        packKey = key;
        hadGoblinInWave = pack.enemies.some((e) => e.isGoblin);
        enemies = pack.enemies.map((e, i) => ({
          ...e,
          x: tbCanvas.width + 60 + i * 95,
          targetX: tbCanvas.width - 110 - i * 115,
          hitUntil: 0,
        }));
      }
      document.getElementById("tb-wave").textContent = `${pack.mapName} · W${pack.wave}${pack.isBoss ? "👑" : ""}`;
    }

    document.getElementById("tb-dps").textContent = `DPS ${sq.dps || 45}`;
    document.getElementById("tb-chips").textContent = `🧩 ${rl.chips || 0}`;
    document.getElementById("tb-endless").textContent = rl.playMode === "endless" ? "🗺️地图" : "♾️无尽";
    const ocEl = document.getElementById("tb-oc");
    const ocOn = !!sq.overclockActive;
    ocEl.hidden = !ocOn;
    tbMode.classList.toggle("overclock", ocOn);
    if (ocOn) ocEl.textContent = `⚡超频 ${sq.overclockRemainingSec || 8}s`;

    const picks = rl.pendingRelicObjs || [];
    if (picks.length && mode === "taskbar") {
      relicBar.hidden = false;
      relicBar.innerHTML = picks.map((r) => `
        <button class="relic-opt" data-pick-relic="${r.id}" type="button">
          <b>${r.icon} [${r.rarity}] ${r.name}</b>
          <small>${r.desc}</small>
        </button>
      `).join("");
      relicBar.querySelectorAll("[data-pick-relic]").forEach((btn) => {
        btn.onclick = async () => {
          const res = await window.pet.invoke("pet:rlPickRelic", btn.dataset.pickRelic);
          if (res?.snapshot) applySnapshot(res.snapshot);
          lootToast = res?.message || "获得赛博遗物！";
          lootToastUntil = performance.now() + 2600;
        };
      });
    } else {
      relicBar.hidden = true;
    }
  }

  // Custom-drawn crisp cyberpunk monsters (no lazy emojis!)
  function drawMonster(ctx, en, now) {
    const t = now * 0.005;
    const hit = now < en.hitUntil;
    const x = en.x + (hit ? 7 : 0);
    const y = tbCanvas.height - 26;
    const scale = en.isBoss ? 1.48 : 1.0;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(0, 4, 28, 7, 0, 0, Math.PI * 2); ctx.fill();

    const bodyColor = hit ? "#ffffff" : en.color;
    if (en.type === "drone") {
      const hover = -26 + Math.sin(t * 2.2) * 7;
      ctx.fillStyle = bodyColor;
      ctx.beginPath(); ctx.ellipse(0, hover, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0b0f1a";
      ctx.fillRect(-14, hover - 5, 16, 8);
      ctx.fillStyle = "#ff4d6d";
      ctx.fillRect(-12, hover - 3, 10, 4);
      // Thruster flame
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath(); ctx.moveTo(18, hover - 4); ctx.lineTo(32 + Math.sin(t * 9) * 4, hover); ctx.lineTo(18, hover + 4); ctx.fill();
    } else if (en.type === "medic") {
      const hover = -22 + Math.sin(t * 1.8) * 6;
      ctx.fillStyle = bodyColor;
      ctx.beginPath(); ctx.arc(0, hover, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-3, hover - 9, 6, 18);
      ctx.fillRect(-9, hover - 3, 18, 6);
    } else if (en.type === "goblin") {
      const hop = -Math.abs(Math.sin(t * 3.5)) * 12;
      // Golden loot sack
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath(); ctx.arc(12, hop - 22, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bodyColor;
      ctx.beginPath(); ctx.roundRect(-16, hop - 30, 26, 28, 8); ctx.fill();
      ctx.fillStyle = "#111827";
      ctx.fillRect(-12, hop - 24, 14, 7);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(-10, hop - 22, 10, 3);
    } else if (en.type === "rat") {
      const dash = Math.sin(t * 4) * 3;
      ctx.fillStyle = bodyColor;
      ctx.beginPath(); ctx.ellipse(dash, -14, 22, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-14 + dash, -24, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(-20 + dash, -17, 7, 4);
    } else {
      // Armored Cyber Hound / Giant Mech Boss
      const bob = Math.sin(t * 2) * 3;
      ctx.fillStyle = bodyColor;
      ctx.beginPath(); ctx.roundRect(-24, -44 + bob, 48, 38, 10); ctx.fill();
      // Horns / Ears
      ctx.beginPath(); ctx.moveTo(-18, -44 + bob); ctx.lineTo(-24, -58 + bob); ctx.lineTo(-8, -44 + bob); ctx.fill();
      ctx.beginPath(); ctx.moveTo(18, -44 + bob); ctx.lineTo(24, -58 + bob); ctx.lineTo(8, -44 + bob); ctx.fill();
      // Glowing cyber visor
      ctx.fillStyle = "#090d16";
      ctx.fillRect(-20, -34 + bob, 32, 11);
      ctx.fillStyle = en.isBoss ? "#fde047" : "#38d9b5";
      ctx.fillRect(-17, -31 + bob, 24, 5);
      // Legs
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-18, -8, 10, 10);
      ctx.fillRect(8, -8, 10, 10);
    }
    ctx.restore();

    // Affix / Boss tag + HP bar above enemy
    const barW = en.isBoss ? 120 : 68;
    const topY = y - (en.isBoss ? 92 : 62);
    if (en.affix) {
      ctx.fillStyle = en.affixColor || "#fbbf24";
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(en.affix, x, topY - 6);
    }
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(x - barW / 2, topY, barW, 8);
    ctx.fillStyle = en.isBoss ? "#fbbf24" : (en.isGoblin ? "#fde047" : "#fb7185");
    ctx.fillRect(x - barW / 2, topY, barW * Math.max(0, en.hp / Math.max(1, en.maxHp)), 8);
  }

  function damageEnemy(en, dmg, isCrit, now) {
    en.hp = Math.max(0, en.hp - dmg);
    en.hitUntil = now + 100;
    floatNums.push({
      x: en.x + (Math.random() - 0.5) * 34,
      y: tbCanvas.height - (en.isBoss ? 96 : 70),
      vy: -1.5, alpha: 1,
      text: isCrit ? `-${dmg}💥` : `-${dmg}`,
      color: isCrit ? "#fde047" : "#eef2ff",
    });
    if (en.hp <= 0) {
      spawnShatter(en.x, tbCanvas.height - 46, en.color, en.isBoss ? 22 : 12);
      if (en.isGoblin || en.isBoss) spawnLootPillar(en.x, en.isBoss ? "SSR" : "SR");
    }
  }

  function renderTaskbar(now) {
    const W = tbCanvas.width, H = tbCanvas.height;
    const t = now * 0.004;
    const rl = snap?.roguelike || {};
    const sq = rl.squad || { members: [{ nickname: "元气咪咪" }], dps: 45, critChance: 15, spdMult: 1, overclockActive: false };

    // Dynamic map-themed cyberpunk gradient + parallax skyline
    const bg = tctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, mapTheme.bg1);
    bg.addColorStop(1, mapTheme.bg2);
    tctx.fillStyle = bg;
    tctx.fillRect(0, 0, W, H);

    // Parallax neon buildings
    tctx.fillStyle = "rgba(255,255,255,0.04)";
    const bScroll = (now * 0.025) % 120;
    for (let x = -bScroll; x < W + 120; x += 60) {
      const bh = 28 + ((Math.floor((x + bScroll) / 60) * 37) % 44);
      tctx.fillRect(x, H - 22 - bh, 42, bh);
    }

    // Scrolling neon road
    tctx.strokeStyle = sq.overclockActive ? "rgba(251,191,36,0.32)" : (mapTheme.accent + "44");
    tctx.lineWidth = 2;
    const scroll = (now * 0.09) % 44;
    tctx.beginPath();
    tctx.moveTo(0, H - 22); tctx.lineTo(W, H - 22);
    for (let x = -scroll; x < W + 44; x += 44) {
      tctx.moveTo(x, H - 22); tctx.lineTo(x - 16, H);
    }
    tctx.stroke();

    // Loot light pillars
    pillars = pillars.filter((p) => p.alpha > 0.03);
    for (const p of pillars) {
      p.alpha -= 0.015;
      tctx.save();
      tctx.globalAlpha = p.alpha * 0.65;
      const pg = tctx.createLinearGradient(p.x, 0, p.x, H);
      pg.addColorStop(0, "transparent");
      pg.addColorStop(1, p.color);
      tctx.fillStyle = pg;
      tctx.fillRect(p.x - p.w / 2, 0, p.w, H - 18);
      tctx.restore();
    }

    // Draw 3-Cat Squad on the left
    const members = sq.members?.length ? sq.members : [{ nickname: "元气咪咪" }];
    const count = Math.min(3, members.length);
    for (let i = 0; i < count; i++) {
      const cx = 62 + i * 82;
      const hop = Math.abs(Math.sin(t * 2.4 + i * 1.1)) * 8;
      if (mascotImg.complete && mascotImg.naturalWidth > 0) {
        tctx.save();
        if (sq.overclockActive) { tctx.shadowColor = "#fbbf24"; tctx.shadowBlur = 16; }
        tctx.drawImage(mascotImg, cx - 42, H - 108 - hop, 84, 84);
        tctx.restore();
      }
      tctx.fillStyle = "rgba(255,255,255,0.78)";
      tctx.font = "bold 16px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(members[i].nickname.slice(0, 4), cx, H - 4);
    }

    // Move living enemies toward their battle positions
    const alive = enemies.filter((e) => e.hp > 0);
    for (const en of alive) {
      if (en.x > en.targetX) en.x = Math.max(en.targetX, en.x - 4.5);
      drawMonster(tctx, en, now);
    }

    // Enemy actions: drones shoot back & medics heal injured allies!
    if (alive.length && now - lastEnemyActAt > 1400) {
      lastEnemyActAt = now;
      const drone = alive.find((e) => e.type === "drone" || e.isBoss);
      if (drone) {
        enemyBolts.push({ x: drone.x - 24, y: H - 56, vx: -11, color: "#fb7185" });
      }
      const medic = alive.find((e) => e.type === "medic");
      const hurt = alive.find((e) => e.hp < e.maxHp);
      if (medic && hurt) {
        const heal = Math.round(hurt.maxHp * 0.08);
        hurt.hp = Math.min(hurt.maxHp, hurt.hp + heal);
        floatNums.push({ x: hurt.x, y: H - 72, vy: -1.1, alpha: 1, text: `+${heal}💚`, color: "#34d399" });
      }
    }
    enemyBolts = enemyBolts.filter((b) => b.x > 160);
    for (const b of enemyBolts) {
      b.x += b.vx;
      tctx.fillStyle = b.color;
      tctx.beginPath(); tctx.arc(b.x, b.y, 5, 0, Math.PI * 2); tctx.fill();
    }

    // Squad auto-fire
    const interval = Math.max(210, Math.round(700 / (sq.spdMult || 1) / (sq.overclockActive ? 1.55 : 1)));
    if (alive.length && !clearing && !(rl.pendingRelicObjs?.length) && now - lastAttackAt > interval) {
      lastAttackAt = now;
      const shooterIdx = Math.floor(Math.random() * count);
      const target = alive[0];
      const isCrit = Math.random() * 100 < (sq.critChance || 15);
      const dmg = Math.max(14, Math.round((sq.dps || 45) * (isCrit ? 1.7 : 1.0) * (0.9 + Math.random() * 0.2)));
      projectiles.push({
        x: 92 + shooterIdx * 82, y: H - 62, vx: 18,
        targetId: target.id, dmg, isCrit,
        color: sq.overclockActive ? "#fbbf24" : (isCrit ? "#f472b6" : mapTheme.accent),
      });
    }

    const nextProj = [];
    for (const pr of projectiles) {
      pr.x += pr.vx;
      const tgt = alive.find((e) => e.id === pr.targetId) || alive[0];
      if (!tgt || pr.x >= tgt.x - 24) {
        if (tgt) damageEnemy(tgt, pr.dmg, pr.isCrit, now);
        continue;
      }
      tctx.save();
      tctx.fillStyle = pr.color;
      tctx.shadowColor = pr.color;
      tctx.shadowBlur = 12;
      tctx.beginPath(); tctx.roundRect(pr.x - 14, pr.y - 4, 28, 8, 4); tctx.fill();
      tctx.restore();
      nextProj.push(pr);
    }
    projectiles = nextProj;

    // Check wave clear when all enemies defeated!
    if (enemies.length && !enemies.some((e) => e.hp > 0) && !clearing) {
      clearing = true;
      window.pet.invoke("pet:rlWaveClear", { hadGoblin: hadGoblinInWave }).then((res) => {
        if (res?.dropRarity) spawnLootPillar(W - 220, res.dropRarity);
        if (res?.note) { lootToast = res.note; lootToastUntil = performance.now() + 2800; }
        if (res?.snapshot) applySnapshot(res.snapshot);
        clearing = false;
      }).catch(() => { clearing = false; });
    }

    // Click lightning VFX
    lightnings = lightnings.filter((l) => l.alpha > 0.05);
    for (const l of lightnings) {
      l.alpha -= 0.08;
      tctx.save();
      tctx.globalAlpha = l.alpha;
      tctx.strokeStyle = "#5ef5d3";
      tctx.lineWidth = 5;
      tctx.shadowColor = "#38d9b5";
      tctx.shadowBlur = 18;
      tctx.beginPath();
      tctx.moveTo(l.x, 0);
      tctx.lineTo(l.x - 12, H * 0.35);
      tctx.lineTo(l.x + 10, H * 0.65);
      tctx.lineTo(l.x, H - 24);
      tctx.stroke();
      tctx.restore();
    }

    // Shatter sparks
    sparks = sparks.filter((p) => p.alpha > 0.04);
    for (const p of sparks) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.alpha -= 0.03;
      tctx.save(); tctx.globalAlpha = p.alpha; tctx.fillStyle = p.color;
      tctx.beginPath(); tctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); tctx.fill(); tctx.restore();
    }

    // Floating damage numbers
    floatNums = floatNums.filter((f) => f.alpha > 0.04);
    for (const f of floatNums) {
      f.y += f.vy; f.alpha -= 0.026;
      tctx.save(); tctx.globalAlpha = f.alpha; tctx.fillStyle = f.color;
      tctx.font = "bold 20px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(f.text, f.x, f.y); tctx.restore();
    }

    // Loot toast
    if (lootToast && now < lootToastUntil) {
      tctx.save();
      tctx.fillStyle = "rgba(8,14,26,0.90)";
      tctx.strokeStyle = mapTheme.accent;
      tctx.lineWidth = 2;
      tctx.beginPath(); tctx.roundRect(W / 2 - 220, 4, 440, 30, 9); tctx.fill(); tctx.stroke();
      tctx.fillStyle = "#8efbe2"; tctx.font = "bold 18px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(lootToast, W / 2, 26); tctx.restore();
    }
  }

  // Click anywhere on battlefield to drop Cyber-Lightning AoE Strike!
  tbCanvas.addEventListener("click", () => {
    const alive = enemies.filter((e) => e.hp > 0);
    if (!alive.length || clearing) return;
    const sq = snap?.roguelike?.squad || { dps: 45 };
    const tgt = alive[0];
    lightnings.push({ x: tgt.x, alpha: 1 });
    const now = performance.now();
    for (const en of alive.slice(0, 2)) {
      damageEnemy(en, Math.round((sq.dps || 45) * 0.75), true, now);
    }
  });

  function renderSingle(now) {
    if (singleAction !== "idle" && now > singleUntil) singleAction = "idle";
    const t = now * 0.004;
    let tx = 0, ty = 0, sx = 1, sy = 1, rot = 0;
    if (singleAction === "idle") { sx = 1 + Math.sin(t) * 0.025; sy = 1 - Math.sin(t) * 0.03; }
    else if (singleAction === "purr") { ty = -Math.abs(Math.sin(t * 2.8)) * 8; rot = Math.sin(t * 2.8) * 7; }
    else if (singleAction === "eat") { sx = 1 + Math.sin(t * 4.5) * 0.07; sy = 1 - Math.sin(t * 4.5) * 0.07; }
    else if (singleAction === "jump") { ty = -Math.abs(Math.sin(t * 3.4)) * 26; }
    sprite.style.transform = `translate(${tx}px, ${ty}px) scale(${sx}, ${sy}) rotate(${rot}deg)`;

    sctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    singleFx = singleFx.filter((p) => p.alpha > 0.03);
    for (const p of singleFx) {
      p.x += p.vx; p.y += p.vy; p.alpha -= 0.016;
      sctx.save(); sctx.globalAlpha = p.alpha; sctx.fillStyle = p.color;
      sctx.font = "bold 20px sans-serif"; sctx.fillText(p.char, p.x, p.y); sctx.restore();
    }
  }

  function loop(now) {
    if (mode === "taskbar") renderTaskbar(now);
    else renderSingle(now);
    requestAnimationFrame(loop);
  }

  function bindDrag(el) {
    let drag = false, sx = 0, sy = 0;
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      drag = true; sx = e.screenX; sy = e.screenY;
    });
    window.addEventListener("mousemove", (e) => {
      if (!drag) return;
      const dx = e.screenX - sx, dy = e.screenY - sy;
      sx = e.screenX; sy = e.screenY;
      if (dx || dy) window.pet?.send("pet:dragMove", dx, dy);
    });
    window.addEventListener("mouseup", () => { drag = false; });
  }
  bindDrag(document.getElementById("tb-drag"));
  bindDrag(stage);

  document.getElementById("tb-map").onclick = async () => {
    const maps = (snap?.roguelike?.maps || []).filter((m) => m.unlocked);
    if (!maps.length) return;
    const curIdx = maps.findIndex((m) => m.id === snap.roguelike.mapId);
    const next = maps[(curIdx + 1) % maps.length];
    const r = await window.pet.invoke("pet:rlSelectMap", next.id, "map");
    if (r?.message) { lootToast = r.message; lootToastUntil = performance.now() + 2400; }
  };
  document.getElementById("tb-endless").onclick = async () => {
    const isEndless = snap?.roguelike?.playMode === "endless";
    const r = await window.pet.invoke("pet:rlSelectMap", snap?.roguelike?.mapId || "neon_market", isEndless ? "map" : "endless");
    if (r?.message) { lootToast = r.message; lootToastUntil = performance.now() + 2400; }
  };
  document.getElementById("tb-sanctuary").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike");
  document.getElementById("tb-to-single").onclick = () => window.pet.invoke("pet:rlSetMode", "single");
  document.getElementById("btn-tb").onclick = () => window.pet.invoke("pet:rlSetMode", "taskbar");
  document.getElementById("btn-open").onclick = () => window.pet.invoke("pet:openSanctuary", "care");
  document.getElementById("btn-pet").onclick = async () => {
    singleAction = "purr"; singleUntil = performance.now() + 2400;
    for (let i = 0; i < 6; i++) singleFx.push({ x: 170 + (Math.random() - 0.5) * 90, y: 120, vx: (Math.random() - 0.5), vy: -1.4, alpha: 1, char: "♥", color: "#ff7aa8" });
    try { const r = await window.pet.invoke("pet:care", "pet"); say(r.message); } catch {}
  };
  document.getElementById("btn-eat").onclick = async () => {
    singleAction = "eat"; singleUntil = performance.now() + 2400;
    try { const r = await window.pet.invoke("pet:care", "feed", "fish_dried"); say(r.message); } catch { say("吃饱啦或没鱼干~"); }
  };
  document.getElementById("btn-act").onclick = () => { singleAction = "jump"; singleUntil = performance.now() + 2400; say("赛博灵猫起飞喵！✨"); };
  stage.addEventListener("dblclick", () => window.pet.invoke("pet:openSanctuary", "roguelike"));

  window.pet?.on("pet:update", (s) => applySnapshot(s));
  window.pet?.on("pet:cheer", (msg) => {
    lootToast = msg || "⚡ 语音超频狂暴 ×2 DPS！";
    lootToastUntil = performance.now() + 3000;
    singleAction = "jump"; singleUntil = performance.now() + 2500;
    say(msg || "⚡ 超频起飞喵！");
  });

  window.pet?.invoke("pet:state").then(applySnapshot).catch(() => {});
  requestAnimationFrame(loop);
})();
