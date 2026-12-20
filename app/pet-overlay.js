// SPDX-License-Identifier: GPL-3.0-only
// Cyber-Cat Taskbar Hero v3.5.0 — AAA Tactical Combat Engine:
// - Individual Hero HP Bars, Frontline Melee Dash-Strikes vs Backline Ranged Casting
// - 6 Signature Class Skill Animations (Shield Dome, Arcane Star, Sakura Heal, X-Slash, Thunder Pierce, Flame Pillar)
// - Boss Approaching Warning Banner + Multi-Stage Monster/Boss Death & Hero Wipe/Revive Sequences
// - Physical Coin/Chip Magnet Pickups, Micro Screen Shake, Combo Counter & Level-Up Pillars
(() => {
  const tbMode = document.getElementById("tb-mode");
  const singleMode = document.getElementById("single-mode");
  const tbCanvas = document.getElementById("tb-canvas");
  const tctx = tbCanvas.getContext("2d");
  const relicBar = document.getElementById("relic-bar");

  const MELEE_IDS = new Set(["hero_paladin", "hero_blade", "hero_berserker"]);
  const SPRITE_FILES = [
    "hero_paladin.png", "hero_mage.png", "chibi_mascot.png",
    "hero_blade.png", "hero_ranger.png", "hero_berserker.png",
    "mon_hound.png", "mon_drone.png", "mon_boss.png",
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

  // Dynamic Hero actors (individual HP, formation x, dash state, KO & revive!)
  let heroActors = [];
  let prevHeroLevels = {};

  // Dynamic Enemy actors (alive -> dying multi-stage animation -> removed)
  let enemies = [];
  let hadGoblinInWave = false;
  let clearing = false;

  // Dramatic 연출 (VFX & Sequences)
  let bossWarning = null; // { until, name, isChapterBoss }
  let bossEnrageAt = 0;   // 35s Boss enrage timer
  let wipeState = null;   // { phase: "ko"|"revive", startAt, until }
  let shakeAmp = 0;
  let comboCount = 0;
  let comboUntil = 0;
  let ultEnergy = 0;
  let attackCounter = 0;
  let lastAttackAt = 0;
  let lastEnemyActAt = 0;
  let lastHealAt = 0;
  let lootToast = "";
  let lootToastUntil = 0;

  let projectiles = [];
  let enemyBolts = [];
  let skillFx = [];      // Class-specific skill animations (slashes, star-rings, flame pillars, shield domes, heal ribbons)
  let afterimages = [];  // Melee dash ghost trails
  let sparks = [];
  let rings = [];        // Shockwave rings
  let pickups = [];      // Physical bouncing coins/chips/chests magnet-flying to UI
  let pillars = [];
  let lightnings = [];
  let orbitalBeams = [];
  let shockwaves = [];
  let floatNums = [];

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

  function addShake(amp) {
    shakeAmp = Math.max(shakeAmp, amp);
  }

  function formatNum(n) {
    const v = Number(n) || 0;
    if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
    return String(Math.round(v));
  }

  function spawnShatter(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.45;
      const sp = 2.4 + Math.random() * 5.2;
      sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 2.0, alpha: 1, r: 2.8 + Math.random() * 4, color });
    }
  }

  function spawnRing(x, y, color, maxR = 64) {
    rings.push({ x, y, r: 10, maxR, alpha: 1, color });
  }

  function spawnPickups(x, y, isBoss) {
    const n = isBoss ? 8 : 3;
    for (let i = 0; i < n; i++) {
      const isChip = i % 2 === 1;
      pickups.push({
        x, y,
        vx: (Math.random() - 0.5) * 6.5,
        vy: -4.5 - Math.random() * 3.5,
        kind: isChip ? "chip" : "fish",
        bornAt: performance.now(),
        alpha: 1,
      });
    }
  }

  function spawnLootPillar(x, color) {
    pillars.push({ x, color: color || "#fbbf24", alpha: 1, w: 28 });
  }

  function syncHeroActors(members, fullHeal = false) {
    const list = members?.length
      ? members.slice(0, 3)
      : [
          { id: "hero_paladin", name: "圣盾重猫·铁壁", roleIcon: "🛡️", sprite: "hero_paladin.png", projColor: "#fbbf24", lv: 1, hp: 520, atk: 34 },
          { id: "hero_mage", name: "星穹法猫·灵犀", roleIcon: "🔮", sprite: "hero_mage.png", projColor: "#60a5fa", lv: 1, hp: 310, atk: 58 },
          { id: "hero_priest", name: "樱花牧猫·甜心", roleIcon: "💚", sprite: "chibi_mascot.png", projColor: "#38d9b5", lv: 1, hp: 360, atk: 38 },
        ];

    // Tactical formation: Ranged in Backline (x: 68..178), Melee in Frontline (x: 240..325)!
    const ranged = list.filter((m) => !MELEE_IDS.has(m.id));
    const melee = list.filter((m) => MELEE_IDS.has(m.id));
    const ordered = [...ranged, ...melee];

    const oldMap = Object.fromEntries(heroActors.map((h) => [h.id, h]));
    const now = performance.now();

    heroActors = ordered.map((m, idx) => {
      const isMelee = MELEE_IDS.has(m.id);
      // Compute crisp non-overlapping tactical homeX
      let homeX;
      if (isMelee) {
        const mIdx = melee.findIndex((x) => x.id === m.id);
        homeX = 248 + mIdx * 66;
      } else {
        const rIdx = ranged.findIndex((x) => x.id === m.id);
        homeX = 62 + rIdx * 76;
      }
      const prev = oldMap[m.id];
      const maxHp = Math.max(150, m.hp || 360);

      // Detect Hero Level-Up -> trigger celebratory pillar & fanfare!
      if (prevHeroLevels[m.id] && m.lv > prevHeroLevels[m.id]) {
        spawnLootPillar(homeX, "#fbbf24");
        floatNums.push({ x: homeX, y: tbCanvas.height - 115, vy: -1.1, alpha: 1, text: `⬆️ LV.${m.lv}!`, color: "#fde047" });
        window.petAudio?.playLevelUp();
      }
      prevHeroLevels[m.id] = m.lv;

      const curHp = fullHeal || !prev ? maxHp : Math.min(maxHp, prev.hp);
      return {
        ...m,
        isMelee,
        homeX,
        x: prev ? prev.x : homeX,
        yOffset: prev ? prev.yOffset : 0,
        hp: curHp,
        maxHp,
        ko: curHp <= 0,
        koAt: prev?.koAt || 0,
        hitUntil: prev?.hitUntil || 0,
        shieldUntil: prev?.shieldUntil || 0,
        atkCount: prev?.atkCount || 0,
        dash: prev?.dash || null, // { targetX, startAt, dur, phase, hitDone, skillMode }
        reviveUntil: fullHeal && prev?.ko ? now + 700 : (prev?.reviveUntil || 0),
      };
    });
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
      const isNewWave = key !== packKey || !enemies.length;
      syncHeroActors(sq.members, isNewWave);

      if (isNewWave) {
        packKey = key;
        hadGoblinInWave = pack.enemies.some((e) => e.isGoblin);
        enemyBolts = [];
        wipeState = null;
        enemies = pack.enemies.map((e, i) => ({
          ...e,
          x: tbCanvas.width + 85 + i * 100,
          targetX: tbCanvas.width - 115 - i * 116,
          hitUntil: 0,
          dying: false,
          deadAt: 0,
          deathDur: e.isBoss ? 1350 : 620,
          deathBooms: 0,
          removed: false,
        }));

        // Boss Approaching Warning Sequence + 35s Enrage Timer!
        if (pack.isBoss) {
          const bossEn = pack.enemies.find((e) => e.isBoss);
          bossWarning = {
            until: performance.now() + 1450,
            name: bossEn?.name || "精英首领",
            isChapterBoss: !!pack.isChapterBoss,
          };
          bossEnrageAt = performance.now() + 1450 + 35000;
          addShake(4);
          window.petAudio?.playBossWarning();
        } else {
          bossEnrageAt = 0;
        }
      }
      const badge = pack.playMode === "endless"
        ? `♾️ 无尽 Lv.${rl.endlessWave || 1}${pack.isBoss ? "👑" : ""}`
        : `${pack.stageCode} · ${pack.chapterName}${pack.isBoss ? "👑" : pack.isMiniBoss ? "⚡" : ""}`;
      document.getElementById("tb-wave").textContent = badge;
    }

    document.getElementById("tb-dps").textContent = `DPS ${formatNum(sq.dps || 120)}`;
    const chestBtn = document.getElementById("tb-chests");
    const totalChests = sq.totalChests || 0;
    chestBtn.textContent = `🎁箱${totalChests}`;
    chestBtn.classList.toggle("chest-hot", totalChests > 0);

    document.getElementById("tb-endless").textContent = rl.playMode === "endless" ? "🗺️推关" : "♾️无尽";
    const curStageIdx = ((rl.chapter || 1) - 1) * 12 + (rl.stage || 1);
    const nextBtn = document.getElementById("tb-next");
    if (nextBtn) {
      const canAdvance = rl.playMode !== "endless" && curStageIdx < (rl.maxStageIdx || 1);
      nextBtn.hidden = !canAdvance;
    }
    const spBtn = document.getElementById("tb-speed");
    if (spBtn) {
      spBtn.textContent = rl.battleSpeed === 2 ? "2×" : "1×";
      spBtn.classList.toggle("chest-hot", rl.battleSpeed === 2);
    }
    document.getElementById("tb-bgm").textContent = rl.bgmEnabled === false ? "🔇" : "🎵";
    document.getElementById("tb-sound").textContent = rl.soundEnabled === false ? "🔕" : "🔊";
    window.petAudio?.sync({
      bgm: mode === "taskbar" && rl.bgmEnabled !== false,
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

  function damageEnemy(en, dmg, isCrit, now) {
    if (!en || en.dying || en.removed) return;
    en.hp = Math.max(0, en.hp - dmg);
    en.hitUntil = now + 110;
    comboCount++;
    comboUntil = now + 2600;
    if (isCrit) addShake(2.2);

    floatNums.push({
      x: en.x + (Math.random() - 0.5) * 34,
      y: tbCanvas.height - (en.isBoss ? 106 : 78),
      vy: -1.65, alpha: 1,
      text: isCrit ? `-${formatNum(dmg)}💥` : `-${formatNum(dmg)}`,
      color: isCrit ? "#fde047" : "#eef2ff",
    });

    // Multi-Stage Death Sequence trigger!
    if (en.hp <= 0) {
      en.dying = true;
      en.deadAt = now;
      en.deathBooms = 0;
      spawnPickups(en.x, tbCanvas.height - 54, !!en.isBoss);
      if (en.isBoss) {
        addShake(7.5);
        window.petAudio?.playBossExplode();
        spawnRing(en.x, tbCanvas.height - 62, "#fbbf24", 110);
        spawnShatter(en.x, tbCanvas.height - 62, "#fb7185", 26);
        lootToast = `👑 BOSS【${en.name}】击破！！`;
        lootToastUntil = now + 2200;
      } else {
        addShake(2.8);
        window.petAudio?.playKill(false);
        spawnRing(en.x, tbCanvas.height - 50, en.affixColor || "#38d9b5", 52);
        spawnShatter(en.x, tbCanvas.height - 50, "#38d9b5", 14);
      }
    }
  }

  function triggerHeroSkillVfx(hero, target, dmg, isCrit, now, aliveEnemies) {
    const H = tbCanvas.height;
    const tx = target.x;
    const ty = H - (target.isBoss ? 72 : 56);

    // Floating signature skill callout!
    const skillLabels = {
      hero_paladin: "【圣光壁垒】",
      hero_blade: "【瞬影双刀斩】",
      hero_berserker: "【熔核烈焰斩】",
      hero_mage: "【星穹奥术爆】",
      hero_ranger: "【雷霆穿甲箭】",
      hero_priest: "【樱舞祝福】",
    };
    floatNums.push({
      x: hero.x, y: H - 122, vy: -0.9, alpha: 1,
      text: skillLabels[hero.id] || "【奥义】",
      color: hero.projColor || "#fde047",
    });

    if (hero.id === "hero_paladin") {
      // 🛡️ 圣光壁垒: Ascending Holy Light Shaft + Hexagonal Golden Aegis Seal + Team Shield Dome!
      skillFx.push({ kind: "shield_slam", x: tx, y: ty, bornAt: now, dur: 520, color: "#fbbf24" });
      for (const h of heroActors) {
        if (!h.ko) h.shieldUntil = now + 2400;
      }
      spawnShatter(tx, ty, "#fde047", 14);
      damageEnemy(target, Math.round(dmg * 1.35), isCrit, now);
      addShake(3.8);
    } else if (hero.id === "hero_blade") {
      // ⚔️ 瞬影双刀斩: Curved Twin Crescent Katana X-Cross + White-Hot Core + Steel Sparks!
      skillFx.push({ kind: "x_slash", x: tx, y: ty, bornAt: now, dur: 440, color: "#22d3ee" });
      spawnShatter(tx, ty, "#67e8f9", 18);
      damageEnemy(target, Math.round(dmg * 1.45), true, now);
      addShake(4.2);
    } else if (hero.id === "hero_berserker") {
      // 🔥 熔核烈焰斩: 3-Layer Magma Volcano Eruption + Ground Fissure + 16 Lava Embers!
      skillFx.push({ kind: "flame_pillar", x: tx, y: H - 20, bornAt: now, dur: 580, color: "#fb7185" });
      spawnShatter(tx, H - 30, "#fb923c", 20);
      for (const en of aliveEnemies.slice(0, 2)) {
        damageEnemy(en, Math.round(dmg * 1.25), isCrit, now);
      }
      addShake(5.2);
    } else if (hero.id === "hero_mage") {
      // 🔮 星穹奥术爆: Rotating 6-Point Arcane Magic Circle + Plasma Starburst hitting front 2!
      skillFx.push({ kind: "arcane_star", x: tx, y: ty, bornAt: now, dur: 560, color: "#60a5fa" });
      spawnShatter(tx, ty, "#93c5fd", 16);
      for (const en of aliveEnemies.slice(0, 2)) {
        damageEnemy(en, Math.round(dmg * 1.2), isCrit, now);
      }
    } else if (hero.id === "hero_ranger") {
      // 🏹 雷霆穿甲箭: Twin-Helix Violet-White Piercing Thunder Spear across ALL enemies!
      skillFx.push({ kind: "thunder_pierce", x1: hero.x + 28, y1: H - 68, x2: tbCanvas.width - 24, y2: ty, bornAt: now, dur: 420, color: "#c084fc" });
      for (const en of aliveEnemies.slice(0, 3)) {
        spawnShatter(en.x, ty, "#e879f9", 8);
        damageEnemy(en, Math.round(dmg * 1.1), isCrit, now);
      }
    } else if (hero.id === "hero_priest") {
      // 💚 樱舞祝福: 14 Swirling Sakura Petals + Emerald Healing Ribbon Beam to lowest-HP ally!
      const petals = Array.from({ length: 14 }, (_, i) => ({
        ox: (Math.random() - 0.5) * 90, oy: (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 2.4, vy: -1.4 - Math.random() * 1.8,
        rot: i * 0.6,
      }));
      skillFx.push({ kind: "sakura_burst", x: tx, y: ty, petals, bornAt: now, dur: 620, color: "#f472b6" });
      damageEnemy(target, dmg, isCrit, now);
      const injured = heroActors.filter((h) => !h.ko && h.hp < h.maxHp).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (injured) {
        const healAmt = Math.round(injured.maxHp * 0.14);
        injured.hp = Math.min(injured.maxHp, injured.hp + healAmt);
        skillFx.push({ kind: "heal_beam", x1: hero.x, y1: H - 66, x2: injured.x, y2: H - 60, bornAt: now, dur: 580, color: "#4ade80" });
        floatNums.push({ x: injured.x, y: H - 106, vy: -1.2, alpha: 1, text: `+${formatNum(healAmt)}💚`, color: "#4ade80" });
      }
    }
  }

  function drawHeroActor(ctx, h, now, ocActive) {
    const H = tbCanvas.height;
    const t = now * 0.004;
    const hit = now < h.hitUntil;
    const hop = h.ko ? 0 : Math.abs(Math.sin(t * 2.5 + h.homeX * 0.03)) * 6;
    const x = h.x + (hit ? -6 : 0);
    const y = H - 20;

    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath(); ctx.ellipse(x, y + 2, 26, 6, 0, 0, Math.PI * 2); ctx.fill();

    const img = SPRITES[h.sprite] || SPRITES["chibi_mascot.png"];
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.translate(x, y - 42 - hop + (h.yOffset || 0));
      if (h.ko) {
        // Knocked-out hero: tilted flat on the ground, dimmed with dizzy stars!
        ctx.translate(0, 22);
        ctx.rotate(-Math.PI * 0.44);
        ctx.globalAlpha = 0.65;
        ctx.filter = "grayscale(0.65) brightness(0.75)";
      } else {
        if (ocActive) { ctx.shadowColor = "#fbbf24"; ctx.shadowBlur = 18; }
        else if (h.dash) { ctx.shadowColor = h.projColor || "#38d9b5"; ctx.shadowBlur = 14; }
        if (hit) ctx.filter = "brightness(2.0)";
      }
      ctx.drawImage(img, -45, -45, 90, 90);
      ctx.restore();
    }

    // Paladin Golden Shield Dome around protected allies
    if (!h.ko && now < h.shieldUntil) {
      ctx.save();
      ctx.strokeStyle = "rgba(251,191,36,0.72)";
      ctx.fillStyle = "rgba(251,191,36,0.10)";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y - 46 - hop, 46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // Quantum Revive Pillar on hero
    if (now < h.reviveUntil) {
      const p = (h.reviveUntil - now) / 700;
      ctx.save();
      ctx.globalAlpha = p * 0.75;
      const rg = ctx.createLinearGradient(x, 0, x, H);
      rg.addColorStop(0, "transparent"); rg.addColorStop(1, "#5ef5d3");
      ctx.fillStyle = rg;
      ctx.fillRect(x - 24, 0, 48, H - 16);
      ctx.restore();
    }

    // Dizzy stars when KO
    if (h.ko) {
      const ang = now * 0.008;
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("💫", x - 18 + Math.cos(ang) * 14, y - 34 + Math.sin(ang) * 5);
      ctx.fillText("⭐", x - 18 - Math.cos(ang) * 14, y - 34 - Math.sin(ang) * 5);
    }

    // Individual Hero HP Bar above head!
    const barW = 66;
    const barY = h.ko ? (y - 54) : (y - 98 - hop);
    const ratio = Math.max(0, Math.min(1, h.hp / Math.max(1, h.maxHp)));
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.beginPath(); ctx.roundRect(x - barW / 2, barY, barW, 8, 4); ctx.fill();
    ctx.fillStyle = h.ko ? "#64748b" : ratio > 0.45 ? "#38d9b5" : ratio > 0.2 ? "#fbbf24" : "#fb7185";
    ctx.beginPath(); ctx.roundRect(x - barW / 2, barY, Math.max(0, barW * ratio), 8, 4); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - barW / 2, barY, barW, 8);

    // Name + Role tag below feet
    const shortName = (h.name || "").split("·")[1] || (h.name || "").slice(0, 3);
    ctx.fillStyle = h.ko ? "#94a3b8" : "rgba(240,246,255,0.9)";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${h.roleIcon || ""}${shortName}${h.ko ? "(倒地)" : ""}`, x, H - 4);
  }

  function drawMonsterSprite(ctx, en, now) {
    if (en.removed) return;
    const t = now * 0.005;
    const groundY = tbCanvas.height - 20;
    const size = en.isBoss ? 122 : en.isGoblin ? 84 : 92;
    const img = SPRITES[en.sprite] || SPRITES["mon_hound.png"];

    // === MULTI-STAGE DYING ANIMATION ===
    if (en.dying) {
      const elapsed = now - en.deadAt;
      const prog = Math.min(1, elapsed / en.deathDur);
      if (prog >= 1) { en.removed = true; return; }

      // Boss staggered core explosions at 25%, 55%, 82%
      if (en.isBoss) {
        if (en.deathBooms === 0 && prog > 0.22) {
          en.deathBooms = 1; addShake(6);
          spawnRing(en.x - 24, groundY - 70, "#fb7185", 85);
          spawnShatter(en.x - 24, groundY - 70, "#fbbf24", 18);
        } else if (en.deathBooms === 1 && prog > 0.52) {
          en.deathBooms = 2; addShake(7);
          spawnRing(en.x + 20, groundY - 50, "#fbbf24", 105);
          spawnShatter(en.x + 20, groundY - 50, "#38d9b5", 22);
        } else if (en.deathBooms === 2 && prog > 0.80) {
          en.deathBooms = 3; addShake(8);
          spawnLootPillar(en.x, "#fbbf24");
          spawnRing(en.x, groundY - 60, "#5ef5d3", 130);
        }
      }

      ctx.save();
      const knockX = en.x + (en.isBoss ? Math.sin(now * 0.08) * 10 : prog * 48);
      const liftY = en.isBoss ? (groundY - size / 2 - prog * 18) : (groundY - size / 2 - Math.sin(prog * Math.PI) * 34);
      ctx.translate(knockX, liftY);
      if (!en.isBoss) ctx.rotate(prog * 1.65);
      const sc = en.isBoss ? (1 + prog * 0.14) : (1 - prog * 0.45);
      ctx.scale(sc, sc);
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.filter = prog < 0.18 ? "brightness(3.2)" : "brightness(1.7) hue-rotate(140deg)";
      if (img && img.complete && img.naturalWidth > 0) {
        // Cyber hologram glitch slice effect during disintegration
        const slices = 5;
        const sh = img.naturalHeight / slices;
        const dh = size / slices;
        for (let s = 0; s < slices; s++) {
          const jitter = (Math.sin(now * 0.09 + s * 2.1) * prog * 26);
          ctx.drawImage(img, 0, s * sh, img.naturalWidth, sh, -size / 2 + jitter, -size / 2 + s * dh, size, dh);
        }
      }
      ctx.restore();
      return;
    }

    // === LIVING MONSTER RENDER ===
    const hit = now < en.hitUntil;
    const x = en.x + (hit ? 8 : 0);
    const isHover = en.type === "drone";
    const bob = isHover ? (-16 + Math.sin(t * 2.6) * 7) : (-Math.abs(Math.sin(t * 2.2 + en.targetX)) * 5);

    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath(); ctx.ellipse(x, groundY + 2, en.isBoss ? 44 : 28, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (en.isBoss || en.isGoblin) { ctx.shadowColor = en.isBoss ? "#fb7185" : "#fbbf24"; ctx.shadowBlur = 18; }
    if (hit) ctx.filter = "brightness(2.3) saturate(1.4)";
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, x - size / 2, groundY - size + bob + 8, size, size);
    }
    ctx.restore();

    const barW = en.isBoss ? 128 : 74;
    const topY = groundY - size + bob + (en.isBoss ? 2 : 6);
    if (en.affix) {
      ctx.fillStyle = en.affixColor || "#fbbf24";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(en.affix, x, Math.max(14, topY - 4));
    }
    const barY = Math.max(18, topY + 2);
    ctx.fillStyle = "rgba(0,0,0,0.68)";
    ctx.fillRect(x - barW / 2, barY, barW, 8);
    ctx.fillStyle = en.isBoss ? "#fbbf24" : (en.isGoblin ? "#fde047" : "#fb7185");
    ctx.fillRect(x - barW / 2, barY, barW * Math.max(0, en.hp / Math.max(1, en.maxHp)), 8);
  }

  function renderSkillVfx(ctx, now) {
    const H = tbCanvas.height;
    skillFx = skillFx.filter((fx) => now - fx.bornAt < fx.dur);
    for (const fx of skillFx) {
      const p = (now - fx.bornAt) / fx.dur;
      const a = 1 - p;
      ctx.save();
      ctx.globalAlpha = a;
      if (fx.kind === "x_slash") {
        // Twin Curved Crescent Katana X-Cross with White-Hot Core + Cyan Outer Glow!
        const len = 38 + p * 36;
        ctx.lineCap = "round";
        ctx.strokeStyle = fx.color; ctx.lineWidth = 14 * a; ctx.shadowColor = fx.color; ctx.shadowBlur = 22;
        ctx.beginPath(); ctx.moveTo(fx.x - len, fx.y - len * 0.85); ctx.quadraticCurveTo(fx.x, fx.y - 12, fx.x + len, fx.y + len * 0.85); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx.x + len, fx.y - len * 0.85); ctx.quadraticCurveTo(fx.x, fx.y - 12, fx.x - len, fx.y + len * 0.85); ctx.stroke();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4.5 * a;
        ctx.beginPath(); ctx.moveTo(fx.x - len, fx.y - len * 0.85); ctx.quadraticCurveTo(fx.x, fx.y - 12, fx.x + len, fx.y + len * 0.85); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx.x + len, fx.y - len * 0.85); ctx.quadraticCurveTo(fx.x, fx.y - 12, fx.x - len, fx.y + len * 0.85); ctx.stroke();
      } else if (fx.kind === "flame_pillar") {
        // 3-Layer Roaring Magma Volcano Column + Fiery Ground Fissure!
        const w = 64 * (1 - p * 0.32);
        const g1 = ctx.createLinearGradient(fx.x, H, fx.x, 0);
        g1.addColorStop(0, "#ef4444"); g1.addColorStop(0.55, "#f97316"); g1.addColorStop(1, "transparent");
        ctx.fillStyle = g1; ctx.fillRect(fx.x - w / 2, 0, w, H - 14);
        const g2 = ctx.createLinearGradient(fx.x, H, fx.x, 12);
        g2.addColorStop(0, "#fef08a"); g2.addColorStop(0.65, "#fbbf24"); g2.addColorStop(1, "transparent");
        ctx.fillStyle = g2; ctx.fillRect(fx.x - w * 0.24, 10, w * 0.48, H - 24);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(fx.x - w * 0.08, 30, w * 0.16, H - 44);
        ctx.strokeStyle = "#fde047"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(fx.x, H - 18, 42 + p * 26, 9, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (fx.kind === "arcane_star") {
        // Multi-Ring Rotating 6-Point Glowing Arcane Magic Circle!
        ctx.translate(fx.x, fx.y);
        const r = 22 + p * 54;
        ctx.strokeStyle = fx.color; ctx.lineWidth = 3.5; ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 20;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2); ctx.stroke();
        ctx.rotate(p * 3.2);
        for (let tri = 0; tri < 2; tri++) {
          ctx.beginPath();
          for (let i = 0; i < 3; i++) {
            const ang = (i * Math.PI * 2) / 3 + tri * (Math.PI / 3);
            const px = Math.cos(ang) * r * 0.92;
            const py = Math.sin(ang) * r * 0.92;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
        }
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath(); ctx.arc(0, 0, 10 * a, 0, Math.PI * 2); ctx.fill();
      } else if (fx.kind === "thunder_pierce") {
        // Twin-Helix Violet-White Crackling Lightning Spear!
        ctx.lineCap = "round";
        for (const [col, lw, amp] of [["#c084fc", 10 * a, 12], ["#ffffff", 3.5 * a, 6]]) {
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.shadowColor = "#e879f9"; ctx.shadowBlur = 20;
          ctx.beginPath(); ctx.moveTo(fx.x1, fx.y1);
          for (let i = 1; i <= 8; i++) {
            const lx = fx.x1 + ((fx.x2 - fx.x1) * i) / 8;
            const ly = fx.y1 + ((fx.y2 - fx.y1) * i) / 8 + (i < 8 ? (i % 2 === 0 ? -amp : amp) : 0);
            ctx.lineTo(lx, ly);
          }
          ctx.stroke();
        }
      } else if (fx.kind === "shield_slam") {
        // Ascending Golden Holy Light Shaft + Hexagonal Aegis Seal!
        const g = ctx.createLinearGradient(fx.x, H, fx.x, 0);
        g.addColorStop(0, "#fbbf24"); g.addColorStop(1, "transparent");
        ctx.fillStyle = g; ctx.fillRect(fx.x - 22, 0, 44, H - 16);
        ctx.translate(fx.x, fx.y);
        const r = 20 + p * 46;
        ctx.strokeStyle = "#fef08a"; ctx.lineWidth = 4 * a; ctx.shadowColor = "#fbbf24"; ctx.shadowBlur = 18;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 + p;
          const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
      } else if (fx.kind === "sakura_burst") {
        // 14 Swirling Pink Sakura Petals!
        for (const pt of fx.petals || []) {
          const px = fx.x + pt.ox + pt.vx * p * 38;
          const py = fx.y + pt.oy + pt.vy * p * 38;
          ctx.save(); ctx.translate(px, py); ctx.rotate(pt.rot + p * 4);
          ctx.fillStyle = "#f9a8d4"; ctx.shadowColor = "#f472b6"; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.ellipse(0, 0, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      } else if (fx.kind === "heal_beam") {
        // Emerald Healing Ribbon Beam + Expanding Ring!
        ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 5 * a; ctx.shadowColor = "#34d399"; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.moveTo(fx.x1, fx.y1);
        ctx.quadraticCurveTo((fx.x1 + fx.x2) / 2, Math.min(fx.y1, fx.y2) - 34, fx.x2, fx.y2);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(fx.x2, fx.y2, 16 + p * 38, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function renderTaskbar(now) {
    const W = tbCanvas.width, H = tbCanvas.height;
    const rl = snap?.roguelike || {};
    const sq = rl.squad || { members: [], dps: 120, critChance: 15, spdMult: 1, overclockActive: false };

    tctx.save();
    // Apply damped micro screen-shake
    if (shakeAmp > 0.25) {
      tctx.translate((Math.random() - 0.5) * shakeAmp * 2, (Math.random() - 0.5) * shakeAmp * 2);
      shakeAmp *= 0.84;
    } else {
      shakeAmp = 0;
    }

    // Chapter cyberpunk gradient + skyline + scrolling neon road
    const bg = tctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, mapTheme.bg1); bg.addColorStop(1, mapTheme.bg2);
    tctx.fillStyle = bg; tctx.fillRect(0, 0, W, H);

    tctx.fillStyle = "rgba(255,255,255,0.045)";
    const bScroll = (now * 0.025) % 120;
    for (let x = -bScroll; x < W + 120; x += 60) {
      const bh = 28 + ((Math.floor((x + bScroll) / 60) * 37) % 44);
      tctx.fillRect(x, H - 22 - bh, 42, bh);
    }

    tctx.strokeStyle = sq.overclockActive ? "rgba(251,191,36,0.38)" : (mapTheme.accent + "48");
    tctx.lineWidth = 2;
    const scroll = (now * 0.09) % 44;
    tctx.beginPath(); tctx.moveTo(0, H - 22); tctx.lineTo(W, H - 22);
    for (let x = -scroll; x < W + 44; x += 44) { tctx.moveTo(x, H - 22); tctx.lineTo(x - 16, H); }
    tctx.stroke();

    // Loot light pillars
    pillars = pillars.filter((p) => p.alpha > 0.03);
    for (const p of pillars) {
      p.alpha -= 0.013;
      tctx.save(); tctx.globalAlpha = p.alpha * 0.72;
      const pg = tctx.createLinearGradient(p.x, 0, p.x, H);
      pg.addColorStop(0, "transparent"); pg.addColorStop(1, p.color);
      tctx.fillStyle = pg; tctx.fillRect(p.x - p.w / 2, 0, p.w, H - 18); tctx.restore();
    }

    // Melee dash afterimage ghosts
    afterimages = afterimages.filter((g) => g.alpha > 0.05);
    for (const g of afterimages) {
      g.alpha -= 0.09;
      const img = SPRITES[g.sprite];
      if (img && img.complete && img.naturalWidth > 0) {
        tctx.save(); tctx.globalAlpha = g.alpha * 0.55;
        tctx.filter = "hue-rotate(150deg) brightness(1.6)";
        tctx.drawImage(img, g.x - 45, H - 108 + (g.yOffset || 0), 90, 90);
        tctx.restore();
      }
    }

    const alive = enemies.filter((e) => !e.dying && !e.removed);
    const livingHeroes = heroActors.filter((h) => !h.ko);

    // Handle Squad Wipe & Quantum Revival sequence (ALSO resets Boss Enrage timer cleanly!)
    if (wipeState) {
      if (wipeState.phase === "ko" && now >= wipeState.until) {
        wipeState = { phase: "revive", startAt: now, until: now + 650 };
        window.petAudio?.playRevive();
        if (bossEnrageAt > 0) bossEnrageAt = now + 650 + 35000;
        for (const h of heroActors) {
          h.hp = h.maxHp; h.ko = false; h.x = h.homeX; h.dash = null; h.reviveUntil = now + 700;
        }
        for (const en of enemies) {
          en.hp = en.maxHp; en.dying = false; en.removed = false; en.x = en.targetX + 80;
        }
      } else if (wipeState.phase === "revive" && now >= wipeState.until) {
        wipeState = null;
      }
    }

    // Pause Boss Enrage countdown while 3-pick Relic bar is open!
    if (bossEnrageAt > 0 && rl.pendingRelicObjs?.length) {
      bossEnrageAt += 17;
    }

    // Update Melee Hero Dash-Strike physics!
    for (const h of heroActors) {
      if (h.dash && !h.ko) {
        const elapsed = now - h.dash.startAt;
        const half = h.dash.dur * 0.45;
        if (elapsed < half) {
          // Dash forward to melee target!
          const p = elapsed / half;
          h.x = h.homeX + (h.dash.targetX - h.homeX) * p;
          h.yOffset = -Math.sin(p * Math.PI) * 18;
          if (Math.random() < 0.55) afterimages.push({ x: h.x, yOffset: h.yOffset, sprite: h.sprite, alpha: 0.9 });
        } else {
          if (!h.dash.hitDone) {
            h.dash.hitDone = true;
            const tgt = alive.find((e) => e.id === h.dash.targetId) || alive[0];
            if (tgt) {
              window.petAudio?.playAttack(h.id, h.dash.isCrit);
              if (h.dash.skillMode) triggerHeroSkillVfx(h, tgt, h.dash.dmg, h.dash.isCrit, now, alive);
              else {
                spawnRing(tgt.x - 16, H - 54, h.projColor || "#fbbf24", 34);
                damageEnemy(tgt, h.dash.dmg, h.dash.isCrit, now);
              }
            }
          }
          const backP = Math.min(1, (elapsed - half) / (h.dash.dur - half));
          h.x = h.dash.targetX + (h.homeX - h.dash.targetX) * backP;
          h.yOffset = -Math.sin(backP * Math.PI) * 10;
          if (backP >= 1) { h.x = h.homeX; h.yOffset = 0; h.dash = null; }
        }
      } else if (!h.dash) {
        h.x += (h.homeX - h.x) * 0.2;
        h.yOffset = 0;
      }
      drawHeroActor(tctx, h, now, !!sq.overclockActive);
    }

    // Passive / Priest Healing per second on lowest-HP living hero
    if (alive.length && livingHeroes.length && !wipeState && now - lastHealAt > 1000) {
      lastHealAt = now;
      const heal = sq.healPerSec || 25;
      const lowest = livingHeroes.filter((h) => h.hp < h.maxHp).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (lowest) {
        lowest.hp = Math.min(lowest.maxHp, lowest.hp + heal);
        floatNums.push({ x: lowest.x, y: H - 104, vy: -1.1, alpha: 0.9, text: `+${heal}💚`, color: "#4ade80" });
      }
    }

    // Move & draw ALL enemies (both living and multi-stage dying!)
    for (const en of enemies) {
      if (!en.dying && !en.removed && en.x > en.targetX) en.x = Math.max(en.targetX, en.x - 5.0);
      drawMonsterSprite(tctx, en, now);
    }

    const warningActive = bossWarning && now < bossWarning.until;
    const speedMult = rl.battleSpeed === 2 ? 2 : 1;
    const bossEnraged = bossEnrageAt > 0 && now >= bossEnrageAt && alive.some((e) => e.isBoss);

    // Real Enemy Counter-Fire prioritizing Frontline Tank/Melee first!
    if (alive.length && livingHeroes.length && !clearing && !wipeState && !warningActive && now - lastEnemyActAt > Math.round(1350 / speedMult)) {
      lastEnemyActAt = now;
      for (const en of alive.slice(0, 2)) {
        enemyBolts.push({
          x: en.x - 28,
          y: H - 56 + (Math.random() - 0.5) * 18,
          vx: -11.5 * (speedMult === 2 ? 1.35 : 1),
          atk: Math.round((en.atk || 25) * (bossEnraged ? 3.0 : 1.0)),
          color: bossEnraged ? "#ef4444" : (en.isBoss ? "#fbbf24" : "#fb7185"),
        });
      }
    }
    const nextEnemyBolts = [];
    for (const b of enemyBolts) {
      b.x += b.vx;
      // Pick frontline living hero (rightmost real-time x first = Tank/Melee absorbs hits!)
      const frontTarget = [...livingHeroes].sort((a, b2) => b2.x - a.x)[0];
      if (!frontTarget) continue;
      if (b.x <= frontTarget.x + 26) {
        const shieldBonus = now < frontTarget.shieldUntil ? 0.20 : 0;
        const dr = Math.min(0.85, (sq.dmgReduction || 0) + shieldBonus);
        const taken = Math.max(3, Math.round((b.atk || 25) * (1 - dr)));
        frontTarget.hp = Math.max(0, frontTarget.hp - taken);
        frontTarget.hitUntil = now + 110;
        floatNums.push({ x: frontTarget.x, y: H - 96, vy: -1.3, alpha: 1, text: `-${taken}`, color: "#fb7185" });
        if (frontTarget.hp <= 0 && !frontTarget.ko) {
          frontTarget.ko = true;
          frontTarget.koAt = now;
          frontTarget.dash = null;
          spawnShatter(frontTarget.x, H - 50, "#fb7185", 16);
          addShake(4);
          // Check if ALL heroes are KO -> Full Wipe & Revival Sequence!
          if (!heroActors.some((h) => !h.ko)) {
            wipeState = { phase: "ko", startAt: now, until: now + 1100 };
            enemyBolts = [];
            ultEnergy = 0;
            window.petAudio?.playDefeat();
            lootToast = "💀 战阵瓦解！请开箱换装 / 强化装备 / 点亮星穹符文！";
            lootToastUntil = now + 3400;
            break;
          }
        }
        continue;
      }
      tctx.fillStyle = b.color;
      tctx.beginPath(); tctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2); tctx.fill();
      nextEnemyBolts.push(b);
    }
    enemyBolts = nextEnemyBolts;

    // Squad Auto-Combat: True Per-Hero Individual Damage + Melee Dash vs Backline Ranged + 1x/2x Speed!
    const interval = Math.max(130, Math.round(680 / (sq.spdMult || 1) / (sq.overclockActive ? 1.55 : 1) / speedMult));
    if (alive.length && livingHeroes.length && !clearing && !wipeState && !warningActive && !(rl.pendingRelicObjs?.length) && now - lastAttackAt > interval) {
      lastAttackAt = now;
      attackCounter++;
      const ready = livingHeroes.filter((h) => !h.dash);
      const shooter = ready.length ? ready[attackCounter % ready.length] : livingHeroes[0];
      shooter.atkCount = (shooter.atkCount || 0) + 1;
      const skillMode = shooter.atkCount % 3 === 0;
      const target = alive[0];
      const heroCritChance = sq.overclockActive ? 100 : Math.min(95, (shooter.crit || 15) + ((sq.critChance || 15) - 15) * 0.5);
      const isCrit = Math.random() * 100 < heroCritChance;
      const critM = isCrit ? Math.max(1.5, (shooter.cdmg || 160) / 100) : 1.0;
      const bossM = target.isBoss ? (sq.bossDmgMult || 1.0) : 1.0;
      // Individual hero ATK drives their own damage numbers (DPS carries hit 2-3x harder than Tank!)
      const heroBaseHit = (shooter.atk || 40) * (sq.teamDmgMult || 1.2) * 1.45;
      const dmg = Math.max(12, Math.round(heroBaseHit * critM * bossM * (0.92 + Math.random() * 0.16)));

      if (shooter.isMelee) {
        // MELEE HERO: Physically dash right up to the enemy!
        shooter.dash = {
          targetId: target.id,
          targetX: Math.max(shooter.homeX + 70, target.x - 62),
          startAt: now,
          dur: Math.round(360 / (speedMult === 2 ? 1.35 : 1)),
          hitDone: false,
          dmg,
          isCrit,
          skillMode,
        };
      } else {
        // RANGED HERO: Cast/shoot from Backline!
        window.petAudio?.playAttack(shooter.id, isCrit);
        projectiles.push({
          x: shooter.x + 28, y: H - 64, vx: 21 * (speedMult === 2 ? 1.35 : 1),
          hero: shooter, targetId: target.id, dmg, isCrit, skillMode,
          color: sq.overclockActive ? "#fbbf24" : (shooter.projColor || mapTheme.accent),
        });
      }

      // Capstone: 星穹轨道炮 (every 5th attack)
      if (sq.orbitalLaser && attackCounter % 5 === 0) {
        orbitalBeams.push({ x: target.x, alpha: 1 });
        addShake(4.5);
        damageEnemy(target, Math.round((sq.dps || 120) * 1.9), true, now);
      }

      // Charge Squad Ultimate Energy Bar
      ultEnergy = Math.min(100, ultEnergy + 8 * (sq.ultChargeMult || 1));
      if (ultEnergy >= 100) {
        ultEnergy = 0;
        addShake(6.5);
        window.petAudio?.playUlt();
        shockwaves.push({ x: 180, alpha: 1 });
        const ultDmg = Math.round((sq.dps || 120) * 2.1);
        for (const en of alive) damageEnemy(en, ultDmg, true, now);
        lootToast = "⚡ 终极奥义 · 星穹猫神连携斩！";
        lootToastUntil = now + 1700;
      }
    }

    // Update Ranged Projectiles with distinct class visuals
    const nextProj = [];
    for (const pr of projectiles) {
      pr.x += pr.vx;
      const tgt = alive.find((e) => e.id === pr.targetId) || alive[0];
      if (!tgt || pr.x >= tgt.x - 24) {
        if (tgt) {
          if (pr.skillMode) triggerHeroSkillVfx(pr.hero, tgt, pr.dmg, pr.isCrit, now, alive);
          else damageEnemy(tgt, pr.dmg, pr.isCrit, now);
        }
        continue;
      }
      tctx.save();
      tctx.fillStyle = pr.color; tctx.shadowColor = pr.color; tctx.shadowBlur = 14;
      if (pr.hero?.id === "hero_mage") {
        tctx.beginPath(); tctx.arc(pr.x, pr.y, pr.skillMode ? 11 : 7, 0, Math.PI * 2); tctx.fill();
      } else if (pr.hero?.id === "hero_priest") {
        tctx.beginPath(); tctx.ellipse(pr.x, pr.y, 11, 6, 0.3, 0, Math.PI * 2); tctx.fill();
      } else {
        tctx.beginPath(); tctx.roundRect(pr.x - 16, pr.y - 3.5, 32, 7, 3.5); tctx.fill();
      }
      tctx.restore();
      nextProj.push(pr);
    }
    projectiles = nextProj;

    // Wait until ALL enemies finish their multi-stage death animations before clearing wave!
    if (enemies.length && enemies.every((e) => e.removed) && !clearing) {
      clearing = true;
      window.pet.invoke("pet:rlWaveClear", { hadGoblin: hadGoblinInWave }).then((res) => {
        if (res?.droppedChest) { spawnLootPillar(W - 220, res.droppedChest.color); window.petAudio?.playChest(); }
        if (res?.note) { lootToast = res.note; lootToastUntil = performance.now() + 3000; }
        if (res?.snapshot) applySnapshot(res.snapshot);
        clearing = false;
      }).catch(() => { clearing = false; });
    }

    // Class Skill VFX, Rings, Orbital Beams, Shockwaves, Lightnings, Sparks & Physical Pickups
    renderSkillVfx(tctx, now);

    rings = rings.filter((r) => r.alpha > 0.04);
    for (const r of rings) {
      r.r += (r.maxR - r.r) * 0.18; r.alpha -= 0.06;
      tctx.save(); tctx.globalAlpha = r.alpha; tctx.strokeStyle = r.color; tctx.lineWidth = 4;
      tctx.beginPath(); tctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); tctx.stroke(); tctx.restore();
    }

    pickups = pickups.filter((p) => p.alpha > 0.05);
    for (const p of pickups) {
      const age = now - p.bornAt;
      if (age < 420) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.35;
        if (p.y > H - 22) { p.y = H - 22; p.vy *= -0.45; p.vx *= 0.7; }
      } else {
        // Magnet-fly toward top bar!
        p.x += (180 - p.x) * 0.16; p.y += (12 - p.y) * 0.16;
        if (p.y < 24) p.alpha = 0;
      }
      tctx.save();
      tctx.fillStyle = p.kind === "chip" ? "#c084fc" : "#fde047";
      tctx.shadowColor = tctx.fillStyle; tctx.shadowBlur = 10;
      tctx.beginPath(); tctx.arc(p.x, p.y, 5, 0, Math.PI * 2); tctx.fill();
      tctx.restore();
    }

    orbitalBeams = orbitalBeams.filter((b) => b.alpha > 0.04);
    for (const b of orbitalBeams) {
      b.alpha -= 0.055;
      tctx.save(); tctx.globalAlpha = b.alpha;
      const og = tctx.createLinearGradient(b.x - 18, 0, b.x + 18, 0);
      og.addColorStop(0, "transparent"); og.addColorStop(0.5, "#fb7185"); og.addColorStop(1, "transparent");
      tctx.fillStyle = og; tctx.fillRect(b.x - 18, 0, 36, H - 18);
      tctx.fillStyle = "#fef08a"; tctx.fillRect(b.x - 4, 0, 8, H - 18); tctx.restore();
    }

    shockwaves = shockwaves.filter((w) => w.alpha > 0.04);
    for (const w of shockwaves) {
      w.x += 34; w.alpha -= 0.045;
      tctx.save(); tctx.globalAlpha = w.alpha;
      const sg = tctx.createLinearGradient(w.x - 60, 0, w.x + 16, 0);
      sg.addColorStop(0, "transparent"); sg.addColorStop(0.7, "#38d9b5"); sg.addColorStop(1, "#fef08a");
      tctx.fillStyle = sg; tctx.fillRect(w.x - 60, 0, 76, H); tctx.restore();
    }

    lightnings = lightnings.filter((l) => l.alpha > 0.05);
    for (const l of lightnings) {
      l.alpha -= 0.08;
      tctx.save(); tctx.globalAlpha = l.alpha; tctx.strokeStyle = "#5ef5d3"; tctx.lineWidth = 5;
      tctx.shadowColor = "#38d9b5"; tctx.shadowBlur = 18;
      tctx.beginPath(); tctx.moveTo(l.x, 0); tctx.lineTo(l.x - 12, H * 0.35); tctx.lineTo(l.x + 10, H * 0.65); tctx.lineTo(l.x, H - 24);
      tctx.stroke(); tctx.restore();
    }

    sparks = sparks.filter((p) => p.alpha > 0.04);
    for (const p of sparks) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.alpha -= 0.03;
      tctx.save(); tctx.globalAlpha = p.alpha; tctx.fillStyle = p.color;
      tctx.beginPath(); tctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); tctx.fill(); tctx.restore();
    }

    floatNums = floatNums.filter((f) => f.alpha > 0.04);
    for (const f of floatNums) {
      f.y += f.vy; f.alpha -= 0.025;
      tctx.save(); tctx.globalAlpha = f.alpha; tctx.fillStyle = f.color;
      tctx.font = "bold 19px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(f.text, f.x, f.y); tctx.restore();
    }

    // Boss 35s Enrage Countdown Badge
    if (bossEnrageAt > 0 && !warningActive && alive.some((e) => e.isBoss)) {
      const rem = Math.max(0, Math.ceil((bossEnrageAt - now) / 1000));
      tctx.save();
      tctx.fillStyle = rem === 0 ? "#ef4444" : rem <= 10 ? "#fb7185" : "#fbbf24";
      tctx.font = "900 15px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(rem === 0 ? "🔥 BOSS 已狂暴 (攻击×3)!" : `⏳ BOSS 狂暴倒计时 ${rem}s`, W / 2, 22);
      tctx.restore();
    }

    // Live Combo Counter on top-right
    if (comboCount >= 3 && now < comboUntil) {
      tctx.save();
      tctx.fillStyle = "#fde047"; tctx.shadowColor = "#f59e0b"; tctx.shadowBlur = 12;
      tctx.font = "900 20px sans-serif"; tctx.textAlign = "right";
      tctx.fillText(`🔥 ${comboCount} COMBO!`, W - 16, 26);
      tctx.restore();
    } else if (now >= comboUntil) {
      comboCount = 0;
    }

    // === EPIC BOSS WARNING OVERLAY ===
    if (warningActive) {
      const pulse = 0.55 + 0.45 * Math.sin(now * 0.022);
      tctx.save();
      tctx.fillStyle = `rgba(180, 20, 45, ${(0.24 * pulse).toFixed(2)})`;
      tctx.fillRect(0, 0, W, H);
      // Hazard stripes top & bottom
      tctx.fillStyle = "#fbbf24";
      const stScroll = (now * 0.18) % 48;
      for (let x = -stScroll; x < W + 48; x += 48) {
        tctx.fillRect(x, 0, 24, 9);
        tctx.fillRect(W - x, H - 13, 24, 9);
      }
      tctx.fillStyle = "rgba(10, 8, 18, 0.88)";
      tctx.fillRect(W / 2 - 280, H / 2 - 26, 560, 52);
      tctx.strokeStyle = "#fb7185"; tctx.lineWidth = 2.5;
      tctx.strokeRect(W / 2 - 280, H / 2 - 26, 560, 52);
      tctx.fillStyle = "#fde047"; tctx.font = "900 24px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(`⚠️ WARNING · ${bossWarning.isChapterBoss ? "👑章节BOSS" : "⚡精英首领"}【${bossWarning.name}】来袭！`, W / 2, H / 2 + 8);
      tctx.restore();
    }

    // Wipe Red Vignette
    if (wipeState?.phase === "ko") {
      tctx.fillStyle = "rgba(220, 38, 38, 0.22)";
      tctx.fillRect(0, 0, W, H);
    }

    // Ultimate Energy Bar along bottom edge
    tctx.fillStyle = "rgba(0,0,0,0.55)"; tctx.fillRect(0, H - 4, W, 4);
    const ug = tctx.createLinearGradient(0, 0, W, 0);
    ug.addColorStop(0, "#38d9b5"); ug.addColorStop(1, "#fbbf24");
    tctx.fillStyle = ug; tctx.fillRect(0, H - 4, W * (ultEnergy / 100), 4);

    // Loot Toast
    if (lootToast && now < lootToastUntil && !warningActive) {
      tctx.save();
      tctx.fillStyle = "rgba(8,14,26,0.92)"; tctx.strokeStyle = mapTheme.accent; tctx.lineWidth = 2;
      tctx.beginPath(); tctx.roundRect(W / 2 - 240, 4, 480, 30, 9); tctx.fill(); tctx.stroke();
      tctx.fillStyle = "#8efbe2"; tctx.font = "bold 17px sans-serif"; tctx.textAlign = "center";
      tctx.fillText(lootToast, W / 2, 25); tctx.restore();
    }

    tctx.restore();
  }

  // Click battlefield -> Cyber-Lightning Strike!
  tbCanvas.addEventListener("click", () => {
    const alive = enemies.filter((e) => !e.dying && !e.removed);
    if (!alive.length || clearing || wipeState) return;
    const sq = snap?.roguelike?.squad || { dps: 120 };
    window.petAudio?.playLightning();
    addShake(3.2);
    const now = performance.now();
    const targets = sq.aoeLightning ? alive : alive.slice(0, 2);
    for (const en of targets) {
      lightnings.push({ x: en.x, alpha: 1 });
      damageEnemy(en, Math.round((sq.dps || 120) * (sq.aoeLightning ? 0.9 : 0.55)), true, now);
    }
    if (sq.aoeLightning) window.pet.invoke("pet:rlMiniOverclock").catch(() => {});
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
    // Smart low-power guard: pause GPU rendering when window is hidden/locked
    if (!document.hidden) {
      if (mode === "taskbar") renderTaskbar(now);
      else renderSingle(now);
    }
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

  document.getElementById("tb-next").onclick = async () => {
    const rl = snap?.roguelike || {};
    const curIdx = ((rl.chapter || 1) - 1) * 12 + (rl.stage || 1);
    if (curIdx >= (rl.maxStageIdx || 1)) return;
    const nextIdx = curIdx + 1;
    const nCh = Math.ceil(nextIdx / 12);
    const nSt = ((nextIdx - 1) % 12) + 1;
    const r = await window.pet.invoke("pet:rlSelectStage", nCh, nSt, "stage");
    if (r?.message) { lootToast = r.message; lootToastUntil = performance.now() + 2400; }
  };
  document.getElementById("tb-map").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike:map");
  document.getElementById("tb-runes").onclick = () => window.pet.invoke("pet:openRunes");
  document.getElementById("tb-chests").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike:chests");
  document.getElementById("tb-speed").onclick = () => window.pet.invoke("pet:rlToggleSpeed");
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
