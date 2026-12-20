// SPDX-License-Identifier: GPL-3.0-only
// Cyber-Cat Taskbar Hero v3.2.0 — 60fps Real Studio PNG Sprites (6 Hero Classes + 3 Cyber Monsters/Bosses)
(() => {
  const tbMode = document.getElementById("tb-mode");
  const singleMode = document.getElementById("single-mode");
  const tbCanvas = document.getElementById("tb-canvas");
  const tctx = tbCanvas.getContext("2d");
  const relicBar = document.getElementById("relic-bar");

  // Preload all 9 studio transparent PNG sprites
  const SPRITE_FILES = [
    "hero_paladin.png",
    "hero_mage.png",
    "chibi_mascot.png",
    "hero_blade.png",
    "hero_ranger.png",
    "hero_berserker.png",
    "mon_hound.png",
    "mon_drone.png",
    "mon_boss.png",
  ];
  const SPRITES = {};
  for (const fn of SPRITE_FILES) {
    const img = new Image();
    img.src = `../assets/pet/${fn}`;
    SPRITES[fn] = img;
  }

  let snap = null;
  let mode = "taskbar";
  let packKey = "";
  let mapTheme = { bg1: "#0c1824", bg2: "#13293d", accent: "#38d9b5" };
  let enemies = [];
  let hadGoblinInWave = false;
  let clearing = false;
  let heroLungeUntil = [0, 0, 0];
  let projectiles = [];
  let enemyBolts = [];
  let sparks = [];
  let pillars = [];
  let lightnings = [];
  let orbitalBeams = [];
  let shockwaves = [];
  let floatNums = [];
  let ultEnergy = 0;
  let attackCounter = 0;
  let squadHp = 1350;
  let squadMaxHp = 1350;
  let lastHealAt = 0;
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

  function spawnShatter(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 2.2 + Math.random() * 4.5;
      sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 1.6, alpha: 1, r: 3 + Math.random() * 4, color });
    }
  }

  function spawnLootPillar(x, color) {
    pillars.push({ x, color: color || "#fbbf24", alpha: 1, w: 26 });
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
      const key = `${pack.playMode}:${pack.stageCode}:${rl.totalKills || 0}`;
      if (key !== packKey || !enemies.length) {
        packKey = key;
        hadGoblinInWave = pack.enemies.some((e) => e.isGoblin);
        squadMaxHp = Math.max(400, sq.totalHp || 1350);
        squadHp = squadMaxHp;
        enemyBolts = [];
        enemies = pack.enemies.map((e, i) => ({
          ...e,
          x: tbCanvas.width + 65 + i * 96,
          targetX: tbCanvas.width - 118 - i * 116,
          hitUntil: 0,
        }));
      } else {
        squadMaxHp = Math.max(400, sq.totalHp || squadMaxHp);
        squadHp = Math.min(squadMaxHp, squadHp);
      }
      const badge = pack.playMode === "endless"
        ? `♾️ 无尽 Lv.${rl.endlessWave || 1}${pack.isBoss ? "👑" : ""}`
        : `${pack.stageCode} · ${pack.chapterName}${pack.isBoss ? "👑" : pack.isMiniBoss ? "⚡" : ""}`;
      document.getElementById("tb-wave").textContent = badge;
    }

    document.getElementById("tb-dps").textContent = `DPS ${sq.dps || 120}`;
    const chestBtn = document.getElementById("tb-chests");
    const totalChests = sq.totalChests || 0;
    chestBtn.textContent = `🎁箱${totalChests}`;
    chestBtn.classList.toggle("chest-hot", totalChests > 0);

    document.getElementById("tb-endless").textContent = rl.playMode === "endless" ? "🗺️推关" : "♾️无尽";
    document.getElementById("tb-bgm").textContent = rl.bgmEnabled === false ? "🔇" : "🎵";
    document.getElementById("tb-sound").textContent = rl.soundEnabled === false ? "🔕" : "🔊";
    window.petAudio?.sync({
      bgm: rl.bgmEnabled !== false,
      sfx: rl.soundEnabled !== false,
      intense: !!(pack?.isBoss || sq.overclockActive),
    });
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

  function drawMonsterSprite(ctx, en, now) {
    const t = now * 0.005;
    const hit = now < en.hitUntil;
    const x = en.x + (hit ? 8 : 0);
    const groundY = tbCanvas.height - 22;
    const isHover = en.type === "drone";
    const bob = isHover ? (-16 + Math.sin(t * 2.6) * 7) : (-Math.abs(Math.sin(t * 2.2 + en.targetX)) * 5);
    const size = en.isBoss ? 122 : en.isGoblin ? 84 : 92;

    // Ground shadow
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath();
    ctx.ellipse(x, groundY + 2, en.isBoss ? 44 : 28, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boss or Goblin glowing aura
    if (en.isBoss || en.isGoblin) {
      ctx.shadowColor = en.isBoss ? "#fb7185" : "#fbbf24";
      ctx.shadowBlur = 18;
    }
    if (hit) ctx.filter = "brightness(2.3) saturate(1.4)";

    const img = SPRITES[en.sprite] || SPRITES["mon_hound.png"];
    if (img && img.complete && img.naturalWidth > 0) {
      // Flip horizontally if needed so monsters face left toward heroes
      ctx.drawImage(img, x - size / 2, groundY - size + bob + 8, size, size);
    }
    ctx.restore();

    // Affix / Name tag + HP bar
    const barW = en.isBoss ? 126 : 74;
    const topY = groundY - size + bob + (en.isBoss ? 2 : 6);
    if (en.affix) {
      ctx.fillStyle = en.affixColor || "#fbbf24";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(en.affix, x, Math.max(14, topY - 4));
    }
    const barY = Math.max(18, topY + 2);
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(x - barW / 2, barY, barW, 8);
    ctx.fillStyle = en.isBoss ? "#fbbf24" : (en.isGoblin ? "#fde047" : "#fb7185");
    ctx.fillRect(x - barW / 2, barY, barW * Math.max(0, en.hp / Math.max(1, en.maxHp)), 8);
  }

  function damageEnemy(en, dmg, isCrit, now) {
    en.hp = Math.max(0, en.hp - dmg);
    en.hitUntil = now + 100;
    floatNums.push({
      x: en.x + (Math.random() - 0.5) * 36,
      y: tbCanvas.height - (en.isBoss ? 104 : 78),
      vy: -1.6, alpha: 1,
      text: isCrit ? `-${dmg}💥` : `-${dmg}`,
      color: isCrit ? "#fde047" : "#eef2ff",
    });
    if (en.hp <= 0) {
      spawnShatter(en.x, tbCanvas.height - 52, en.color, en.isBoss ? 24 : 13);
      window.petAudio?.playKill(!!en.isBoss);
      if (en.isGoblin || en.isBoss) spawnLootPillar(en.x, en.isBoss ? "#fbbf24" : "#c084fc");
    }
  }

  function renderTaskbar(now) {
    const W = tbCanvas.width, H = tbCanvas.height;
    const t = now * 0.004;
    const rl = snap?.roguelike || {};
    const sq = rl.squad || { members: [], dps: 120, critChance: 15, spdMult: 1, overclockActive: false };

    // Chapter-themed cyberpunk gradient
    const bg = tctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, mapTheme.bg1);
    bg.addColorStop(1, mapTheme.bg2);
    tctx.fillStyle = bg;
    tctx.fillRect(0, 0, W, H);

    // Parallax neon skyline
    tctx.fillStyle = "rgba(255,255,255,0.045)";
    const bScroll = (now * 0.025) % 120;
    for (let x = -bScroll; x < W + 120; x += 60) {
      const bh = 28 + ((Math.floor((x + bScroll) / 60) * 37) % 44);
      tctx.fillRect(x, H - 22 - bh, 42, bh);
    }

    // Scrolling neon road
    tctx.strokeStyle = sq.overclockActive ? "rgba(251,191,36,0.38)" : (mapTheme.accent + "48");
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
      p.alpha -= 0.014;
      tctx.save();
      tctx.globalAlpha = p.alpha * 0.72;
      const pg = tctx.createLinearGradient(p.x, 0, p.x, H);
      pg.addColorStop(0, "transparent");
      pg.addColorStop(1, p.color);
      tctx.fillStyle = pg;
      tctx.fillRect(p.x - p.w / 2, 0, p.w, H - 18);
      tctx.restore();
    }

    // Draw 3-Hero Cyber-Cat Squad using their REAL unique studio PNG sprites!
    const members = sq.members?.length
      ? sq.members
      : [
          { name: "圣盾重猫·铁壁", roleIcon: "🛡️", sprite: "hero_paladin.png", projColor: "#fbbf24", lv: 1 },
          { name: "星穹法猫·灵犀", roleIcon: "🔮", sprite: "hero_mage.png", projColor: "#60a5fa", lv: 1 },
          { name: "樱花牧猫·甜心", roleIcon: "💚", sprite: "chibi_mascot.png", projColor: "#38d9b5", lv: 1 },
        ];
    const count = Math.min(3, members.length);
    for (let i = 0; i < count; i++) {
      const m = members[i];
      const lunging = now < (heroLungeUntil[i] || 0);
      const cx = 64 + i * 90 + (lunging ? 12 : 0);
      const hop = Math.abs(Math.sin(t * 2.4 + i * 1.15)) * 7;

      // Ground shadow
      tctx.fillStyle = "rgba(0,0,0,0.38)";
      tctx.beginPath();
      tctx.ellipse(cx, H - 18, 28, 6, 0, 0, Math.PI * 2);
      tctx.fill();

      const img = SPRITES[m.sprite] || SPRITES["chibi_mascot.png"];
      if (img && img.complete && img.naturalWidth > 0) {
        tctx.save();
        if (sq.overclockActive) {
          tctx.shadowColor = "#fbbf24";
          tctx.shadowBlur = 18;
        } else if (lunging) {
          tctx.shadowColor = m.projColor || "#38d9b5";
          tctx.shadowBlur = 12;
        }
        tctx.drawImage(img, cx - 48, H - 114 - hop, 96, 96);
        tctx.restore();
      }
      const shortName = (m.name || "").split("·")[1] || (m.name || "").slice(0, 3);
      tctx.fillStyle = "rgba(240,246,255,0.88)";
      tctx.font = "bold 14px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(`${m.roleIcon || ""}${shortName} Lv.${m.lv || 1}`, cx, H - 4);
    }

    const alive = enemies.filter((e) => e.hp > 0);

    // Squad HP Bar above heroes (real survivability & gear check!)
    const hpRatio = Math.max(0, Math.min(1, squadHp / Math.max(1, squadMaxHp)));
    tctx.fillStyle = "rgba(0,0,0,0.62)";
    tctx.beginPath(); tctx.roundRect(18, 6, 250, 12, 6); tctx.fill();
    tctx.fillStyle = hpRatio > 0.45 ? "#38d9b5" : hpRatio > 0.2 ? "#fbbf24" : "#fb7185";
    tctx.beginPath(); tctx.roundRect(18, 6, Math.max(0, 250 * hpRatio), 12, 6); tctx.fill();
    tctx.fillStyle = "#ffffff";
    tctx.font = "bold 11px sans-serif";
    tctx.textAlign = "left";
    tctx.fillText(`❤️ ${Math.ceil(squadHp)} / ${Math.ceil(squadMaxHp)} (减伤${Math.round((sq.dmgReduction || 0) * 100)}%)`, 26, 16);

    // Passive / Priest Healing per second
    if (alive.length && now - lastHealAt > 1000) {
      lastHealAt = now;
      const heal = sq.healPerSec || 25;
      if (squadHp > 0 && squadHp < squadMaxHp) {
        squadHp = Math.min(squadMaxHp, squadHp + heal);
        floatNums.push({ x: 150, y: H - 108, vy: -1.1, alpha: 0.9, text: `+${heal}💚`, color: "#4ade80" });
      }
    }

    // Move & render living enemies
    for (const en of alive) {
      if (en.x > en.targetX) en.x = Math.max(en.targetX, en.x - 4.8);
      drawMonsterSprite(tctx, en, now);
    }

    // Real Enemy Counter-Fire dealing real damage to Squad HP!
    if (alive.length && !clearing && now - lastEnemyActAt > 1350) {
      lastEnemyActAt = now;
      for (const en of alive.slice(0, 2)) {
        enemyBolts.push({
          x: en.x - 28,
          y: H - 56 + (Math.random() - 0.5) * 18,
          vx: -11.5,
          atk: en.atk || 25,
          color: en.isBoss ? "#fbbf24" : "#fb7185",
        });
      }
    }
    const nextEnemyBolts = [];
    for (const b of enemyBolts) {
      b.x += b.vx;
      if (b.x <= 245) {
        const taken = Math.max(3, Math.round((b.atk || 25) * (1 - (sq.dmgReduction || 0))));
        squadHp = Math.max(0, squadHp - taken);
        floatNums.push({ x: 110 + Math.random() * 120, y: H - 94, vy: -1.3, alpha: 1, text: `-${taken}`, color: "#fb7185" });
        if (squadHp <= 0 && !clearing) {
          // Defeated! Gear-check wall: reset current wave & prompt player to upgrade gear/runes
          window.petAudio?.playDefeat();
          lootToast = "⚠️ 战力不足！请开箱换装 / 强化装备 / 点亮星穹符文！";
          lootToastUntil = now + 3600;
          squadHp = squadMaxHp;
          ultEnergy = 0;
          enemyBolts = [];
          for (const en of enemies) { en.hp = en.maxHp; en.x = en.targetX + 90; }
          break;
        }
        continue;
      }
      tctx.fillStyle = b.color;
      tctx.beginPath(); tctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2); tctx.fill();
      nextEnemyBolts.push(b);
    }
    enemyBolts = nextEnemyBolts;

    // Squad auto-fire with true balanced per-hit damage, 6-class SFX, Ultimate Energy Bar & Orbital Laser Capstone
    const interval = Math.max(220, Math.round(700 / (sq.spdMult || 1) / (sq.overclockActive ? 1.55 : 1)));
    if (alive.length && !clearing && !(rl.pendingRelicObjs?.length) && now - lastAttackAt > interval) {
      lastAttackAt = now;
      attackCounter++;
      const shooterIdx = Math.floor(Math.random() * count);
      const shooter = members[shooterIdx];
      heroLungeUntil[shooterIdx] = now + 130;
      const target = alive[0];
      const isCrit = Math.random() * 100 < (sq.critChance || 15);
      const critM = isCrit ? (sq.critMult || 1.65) : 1.0;
      const bossM = target.isBoss ? (sq.bossDmgMult || 1.0) : 1.0;
      const dmg = Math.max(12, Math.round((sq.dps || 120) * 0.52 * critM * bossM * (0.92 + Math.random() * 0.16)));
      window.petAudio?.playAttack(shooter?.id, isCrit);
      projectiles.push({
        x: 96 + shooterIdx * 90, y: H - 66, vx: 20,
        targetId: target.id, dmg, isCrit,
        color: sq.overclockActive ? "#fbbf24" : (shooter?.projColor || mapTheme.accent),
      });

      // Capstone: 星穹轨道炮 (every 5th attack)
      if (sq.orbitalLaser && attackCounter % 5 === 0) {
        orbitalBeams.push({ x: target.x, alpha: 1 });
        damageEnemy(target, Math.round((sq.dps || 120) * 1.9), true, now);
      }

      // Charge Squad Ultimate Energy Bar (0 -> 100%)
      ultEnergy = Math.min(100, ultEnergy + 8 * (sq.ultChargeMult || 1));
      if (ultEnergy >= 100) {
        ultEnergy = 0;
        window.petAudio?.playUlt();
        shockwaves.push({ x: 180, alpha: 1 });
        const ultDmg = Math.round((sq.dps || 120) * 2.1);
        for (const en of alive) damageEnemy(en, ultDmg, true, now);
        lootToast = "⚡ 终极奥义 · 星穹猫神连携斩！";
        lootToastUntil = now + 1700;
      }
    }

    const nextProj = [];
    for (const pr of projectiles) {
      pr.x += pr.vx;
      const tgt = alive.find((e) => e.id === pr.targetId) || alive[0];
      if (!tgt || pr.x >= tgt.x - 26) {
        if (tgt) damageEnemy(tgt, pr.dmg, pr.isCrit, now);
        continue;
      }
      tctx.save();
      tctx.fillStyle = pr.color;
      tctx.shadowColor = pr.color;
      tctx.shadowBlur = 14;
      tctx.beginPath(); tctx.roundRect(pr.x - 16, pr.y - 4, 32, 8, 4); tctx.fill();
      tctx.restore();
      nextProj.push(pr);
    }
    projectiles = nextProj;

    // Stage clear -> settle rewards, chest drop & next stage!
    if (enemies.length && !enemies.some((e) => e.hp > 0) && !clearing) {
      clearing = true;
      window.pet.invoke("pet:rlWaveClear", { hadGoblin: hadGoblinInWave }).then((res) => {
        if (res?.droppedChest) { spawnLootPillar(W - 220, res.droppedChest.color); window.petAudio?.playChest(); }
        if (res?.note) { lootToast = res.note; lootToastUntil = performance.now() + 3000; }
        if (res?.snapshot) applySnapshot(res.snapshot);
        clearing = false;
      }).catch(() => { clearing = false; });
    }

    // Orbital Laser Beams (Capstone VFX)
    orbitalBeams = orbitalBeams.filter((b) => b.alpha > 0.04);
    for (const b of orbitalBeams) {
      b.alpha -= 0.055;
      tctx.save();
      tctx.globalAlpha = b.alpha;
      const og = tctx.createLinearGradient(b.x - 18, 0, b.x + 18, 0);
      og.addColorStop(0, "transparent");
      og.addColorStop(0.5, "#fb7185");
      og.addColorStop(1, "transparent");
      tctx.fillStyle = og;
      tctx.fillRect(b.x - 18, 0, 36, H - 18);
      tctx.fillStyle = "#fef08a";
      tctx.fillRect(b.x - 4, 0, 8, H - 18);
      tctx.restore();
    }

    // Team Ultimate Shockwave Sweep
    shockwaves = shockwaves.filter((w) => w.alpha > 0.04);
    for (const w of shockwaves) {
      w.x += 34; w.alpha -= 0.045;
      tctx.save();
      tctx.globalAlpha = w.alpha;
      const sg = tctx.createLinearGradient(w.x - 60, 0, w.x + 16, 0);
      sg.addColorStop(0, "transparent");
      sg.addColorStop(0.7, "#38d9b5");
      sg.addColorStop(1, "#fef08a");
      tctx.fillStyle = sg;
      tctx.fillRect(w.x - 60, 0, 76, H);
      tctx.restore();
    }

    // Ultimate Energy Progress Bar along bottom edge
    tctx.fillStyle = "rgba(0,0,0,0.5)";
    tctx.fillRect(0, H - 4, W, 4);
    const ug = tctx.createLinearGradient(0, 0, W, 0);
    ug.addColorStop(0, "#38d9b5");
    ug.addColorStop(1, "#fbbf24");
    tctx.fillStyle = ug;
    tctx.fillRect(0, H - 4, W * (ultEnergy / 100), 4);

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
      tctx.fillStyle = "rgba(8,14,26,0.92)";
      tctx.strokeStyle = mapTheme.accent;
      tctx.lineWidth = 2;
      tctx.beginPath(); tctx.roundRect(W / 2 - 240, 4, 480, 30, 9); tctx.fill(); tctx.stroke();
      tctx.fillStyle = "#8efbe2"; tctx.font = "bold 17px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(lootToast, W / 2, 25); tctx.restore();
    }
  }

  // Click anywhere on battlefield to drop Cyber-Lightning AoE Strike (Capstone: all enemies + 3s mini-overclock!)
  tbCanvas.addEventListener("click", () => {
    const alive = enemies.filter((e) => e.hp > 0);
    if (!alive.length || clearing) return;
    const sq = snap?.roguelike?.squad || { dps: 120 };
    window.petAudio?.playLightning();
    const now = performance.now();
    const targets = sq.aoeLightning ? alive : alive.slice(0, 2);
    for (const en of targets) {
      lightnings.push({ x: en.x, alpha: 1 });
      damageEnemy(en, Math.round((sq.dps || 120) * (sq.aoeLightning ? 0.9 : 0.55)), true, now);
    }
    if (sq.aoeLightning) {
      window.pet.invoke("pet:rlMiniOverclock").catch(() => {});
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

  // Clicking 🗺️选图 opens the 7x12 Chapter & Stage Selector Modal in Sanctuary!
  document.getElementById("tb-map").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike:map");
  // Clicking ✨符文 opens the standalone Constellation Rune Tree Window!
  document.getElementById("tb-runes").onclick = () => window.pet.invoke("pet:openRunes");
  // Clicking 🎁箱 opens the Chest Opener in Sanctuary!
  document.getElementById("tb-chests").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike:chests");
  document.getElementById("tb-bgm").onclick = () => window.pet.invoke("pet:rlToggleBgm");
  document.getElementById("tb-sound").onclick = () => window.pet.invoke("pet:rlToggleSound");
  document.getElementById("tb-endless").onclick = async () => {
    const isEndless = snap?.roguelike?.playMode === "endless";
    const ch = snap?.roguelike?.chapter || 1;
    const st = snap?.roguelike?.stage || 1;
    const r = await window.pet.invoke("pet:rlSelectStage", ch, st, isEndless ? "stage" : "endless");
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
