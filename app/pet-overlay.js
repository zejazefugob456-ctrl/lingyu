// SPDX-License-Identifier: GPL-3.0-only
// Dual-Mode Desktop Companion:
// 1. Cyber-Cat Taskbar Hero Strip (60fps auto-battling 3-cat squad, Bosses, 3-pick relics, Voice Overclock)
// 2. Single 10-Action Anime Chibi Cat Mascot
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
  let enemyHp = 140;
  let enemyMaxHp = 140;
  let enemyName = "🤖 巡逻扫地机";
  let enemyBoss = false;
  let enemyHitFlash = 0;
  let clearing = false;
  let projectiles = [];
  let floatNums = [];
  let lootToast = "";
  let lootToastUntil = 0;
  let lastAttackAt = 0;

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

  function applySnapshot(s) {
    if (!s) return;
    snap = s;
    const rl = s.roguelike || {};
    mode = rl.overlayMode === "single" ? "single" : "taskbar";
    tbMode.hidden = mode !== "taskbar";
    singleMode.hidden = mode !== "single";

    const sq = rl.squad || {};
    const en = sq.enemy || { wave: 1, zoneName: "霓虹街区", name: "🤖 巡逻扫地机", hp: 140, maxHp: 140, isBoss: false };
    if (en.maxHp !== enemyMaxHp || en.name !== enemyName) {
      enemyMaxHp = en.maxHp;
      enemyHp = en.maxHp;
      enemyName = en.name;
      enemyBoss = !!en.isBoss;
    }

    document.getElementById("tb-wave").textContent = `W${rl.wave || 1}${enemyBoss ? "👑" : ""} · ${en.zoneName}`;
    document.getElementById("tb-dps").textContent = `DPS ${sq.dps || 45}`;
    document.getElementById("tb-chips").textContent = `🧩 ${rl.chips || 0}`;
    const ocEl = document.getElementById("tb-oc");
    const ocOn = !!sq.overclockActive;
    ocEl.hidden = !ocOn;
    tbMode.classList.toggle("overclock", ocOn);
    if (ocOn) ocEl.textContent = `⚡超频 ${sq.overclockRemainingSec || 8}s`;

    // Inline 3-pick Roguelike Relics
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

  // 60fps Taskbar Hero Battle Renderer
  function renderTaskbar(now) {
    const W = tbCanvas.width, H = tbCanvas.height;
    tctx.clearRect(0, 0, W, H);
    const t = now * 0.004;
    const rl = snap?.roguelike || {};
    const sq = rl.squad || { members: [{ id: "r_mimi", nickname: "咪咪" }], dps: 45, critChance: 15, spdMult: 1, overclockActive: false };

    // Scrolling neon cyberpunk grid floor
    tctx.save();
    tctx.strokeStyle = sq.overclockActive ? "rgba(251,191,36,0.22)" : "rgba(56,217,181,0.16)";
    tctx.lineWidth = 2;
    const scroll = (now * 0.08) % 48;
    tctx.beginPath();
    tctx.moveTo(0, H - 22);
    tctx.lineTo(W, H - 22);
    for (let x = -scroll; x < W + 48; x += 48) {
      tctx.moveTo(x, H - 22);
      tctx.lineTo(x - 18, H);
    }
    tctx.stroke();
    tctx.restore();

    // Draw 3-Cat Squad on the left
    const members = sq.members?.length ? sq.members : [{ nickname: "元气咪咪" }];
    const count = Math.min(3, members.length);
    for (let i = 0; i < count; i++) {
      const cx = 62 + i * 86;
      const hop = Math.abs(Math.sin(t * 2.2 + i * 1.1)) * 8;
      const cy = H - 26 - hop;
      if (mascotImg.complete && mascotImg.naturalWidth > 0) {
        tctx.save();
        if (sq.overclockActive) {
          tctx.shadowColor = "#fbbf24";
          tctx.shadowBlur = 16;
        }
        tctx.drawImage(mascotImg, cx - 44, cy - 84, 88, 88);
        tctx.restore();
      }
      tctx.fillStyle = "rgba(255,255,255,0.75)";
      tctx.font = "bold 18px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(members[i].nickname.slice(0, 4), cx, H - 4);
    }

    // Auto-fire projectiles based on squad speed (paused while picking relic)
    const interval = Math.max(240, Math.round(780 / (sq.spdMult || 1) / (sq.overclockActive ? 1.55 : 1)));
    if (!clearing && !(rl.pendingRelicObjs?.length) && now - lastAttackAt > interval) {
      lastAttackAt = now;
      const shooterIdx = Math.floor(Math.random() * count);
      const isCrit = Math.random() * 100 < (sq.critChance || 15);
      const dmg = Math.max(12, Math.round((sq.dps || 45) * (isCrit ? 1.65 : 1.0) * (0.9 + Math.random() * 0.2)));
      projectiles.push({
        x: 90 + shooterIdx * 86,
        y: H - 64,
        vx: 16,
        dmg,
        isCrit,
        color: sq.overclockActive ? "#fbbf24" : (isCrit ? "#f472b6" : "#38d9b5"),
      });
    }

    // Update & draw projectiles
    const enemyX = W - 150;
    const nextProj = [];
    for (const pr of projectiles) {
      pr.x += pr.vx;
      if (pr.x >= enemyX - 36) {
        enemyHp = Math.max(0, enemyHp - pr.dmg);
        enemyHitFlash = now + 110;
        floatNums.push({
          x: enemyX + (Math.random() - 0.5) * 44,
          y: 44,
          vy: -1.4,
          alpha: 1,
          text: pr.isCrit ? `-${pr.dmg}💥` : `-${pr.dmg}`,
          color: pr.isCrit ? "#fbbf24" : "#eef2ff",
        });
        if (enemyHp <= 0 && !clearing) {
          clearing = true;
          window.pet.invoke("pet:rlWaveClear").then((res) => {
            if (res?.note) {
              lootToast = res.note;
              lootToastUntil = performance.now() + 2800;
            }
            if (res?.snapshot) applySnapshot(res.snapshot);
            clearing = false;
          }).catch(() => { clearing = false; });
        }
        continue;
      }
      tctx.save();
      tctx.fillStyle = pr.color;
      tctx.shadowColor = pr.color;
      tctx.shadowBlur = 12;
      tctx.beginPath();
      tctx.roundRect(pr.x - 14, pr.y - 4, 28, 8, 4);
      tctx.fill();
      tctx.restore();
      nextProj.push(pr);
    }
    projectiles = nextProj;

    // Draw Cyber Enemy on the right
    const recoil = now < enemyHitFlash ? 8 : 0;
    const bob = Math.sin(t * 2) * 4;
    tctx.save();
    tctx.font = enemyBoss ? "68px sans-serif" : "56px sans-serif";
    tctx.textAlign = "center";
    const emoji = [...enemyName][0] || "🤖";
    tctx.fillText(emoji, enemyX + recoil, H - 36 + bob);
    // Enemy name & HP bar
    tctx.fillStyle = enemyBoss ? "#fbbf24" : "#fda4af";
    tctx.font = "bold 19px sans-serif";
    tctx.fillText(enemyName.slice(2, 10), enemyX, 24);
    const barW = 190, barX = enemyX - barW / 2, barY = 30;
    tctx.fillStyle = "rgba(255,255,255,0.12)";
    tctx.fillRect(barX, barY, barW, 12);
    tctx.fillStyle = enemyBoss ? "#fbbf24" : "#fb7185";
    tctx.fillRect(barX, barY, barW * Math.max(0, enemyHp / Math.max(1, enemyMaxHp)), 12);
    tctx.restore();

    // Floating damage numbers
    floatNums = floatNums.filter((f) => f.alpha > 0.04);
    for (const f of floatNums) {
      f.y += f.vy;
      f.alpha -= 0.025;
      tctx.save();
      tctx.globalAlpha = f.alpha;
      tctx.fillStyle = f.color;
      tctx.font = "bold 22px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(f.text, f.x, f.y);
      tctx.restore();
    }

    // Loot toast banner
    if (lootToast && now < lootToastUntil) {
      tctx.save();
      tctx.fillStyle = "rgba(8,14,26,0.88)";
      tctx.strokeStyle = "rgba(56,217,181,0.55)";
      tctx.lineWidth = 2;
      tctx.beginPath();
      tctx.roundRect(W / 2 - 210, 6, 420, 32, 10);
      tctx.fill();
      tctx.stroke();
      tctx.fillStyle = "#8efbe2";
      tctx.font = "bold 19px sans-serif";
      tctx.textAlign = "center";
      tctx.fillText(lootToast, W / 2, 29);
      tctx.restore();
    }
  }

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

  // Dragging for both taskbar top bar & single-cat stage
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

  document.getElementById("tb-rune").onclick = () => window.pet.invoke("pet:openSanctuary", "roguelike");
  document.getElementById("tb-sanctuary").onclick = () => window.pet.invoke("pet:openSanctuary", "care");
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
    try { const r = await window.pet.invoke("pet:care", "feed", "fish_dried"); say(r.message); } catch (e) { say("吃饱啦或没鱼干~"); }
  };
  document.getElementById("btn-act").onclick = () => {
    singleAction = "jump"; singleUntil = performance.now() + 2400;
    say("赛博灵猫起飞喵！✨");
  };
  stage.addEventListener("dblclick", () => window.pet.invoke("pet:openSanctuary", "care"));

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
