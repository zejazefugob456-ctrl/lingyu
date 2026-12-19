// SPDX-License-Identifier: GPL-3.0-only
// 60fps 10-Action Live2D-Style Anime Chibi Cat Desktop Mascot
(() => {
  const stage = document.getElementById("stage");
  const sprite = document.getElementById("sprite");
  const aura = document.getElementById("aura");
  const shadow = document.getElementById("shadow");
  const bubble = document.getElementById("bubble");
  const fxCanvas = document.getElementById("fx");
  const ctx = fxCanvas.getContext("2d");

  let catName = "元气咪咪";
  let action = "idle"; // idle | walk | sleep | eat | purr | stretch | jump | laser | shock | wave
  let actionUntil = 0;
  let facing = 1; // 1 = right, -1 = left
  let patrolOn = false;
  let patrolDir = 1;
  let patrolSteps = 0;
  let particles = [];
  let bubbleTimer = null;

  const ACTIONS_POOL = ["sleep", "stretch", "wave", "laser", "jump", "purr"];
  const ACTION_QUOTES = {
    sleep: "呼呼… Zzz 充能打盹中~",
    stretch: "呜哇~ 伸个大大的懒腰！",
    eat: "啊呜啊呜！小鱼干最香啦！",
    purr: "呼噜呼噜~ ♥ 主人贴贴！",
    jump: "起飞啦喵！✨",
    laser: "抓到你啦！红点别跑！",
    shock: "哇呀！别晃晕本喵啦！",
    wave: "嗨~ 主人今天也要元气满满哦！",
    walk: "哒哒哒~ 桌面巡逻护卫中！",
  };

  function say(text, ms = 2600) {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove("show"), ms);
  }

  function spawnFx(chars, colors, count = 6) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x: 170 + (Math.random() - 0.5) * 110,
        y: 120 + (Math.random() - 0.5) * 50,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -1.1 - Math.random() * 1.4,
        alpha: 1,
        size: 16 + Math.random() * 10,
        char: chars[i % chars.length],
        color: colors[i % colors.length],
      });
    }
  }

  function setAction(next, durationMs = 3200, customText = "") {
    action = next;
    actionUntil = performance.now() + durationMs;
    if (next === "purr") spawnFx(["♥", "♡", "✦"], ["#ff7aa8", "#fda4af", "#5ef5d3"], 7);
    else if (next === "eat") spawnFx(["🐟", "✨", "♪"], ["#fbbf24", "#5ef5d3", "#fde68a"], 6);
    else if (next === "sleep") spawnFx(["Z", "z", "💤"], ["#93c5fd", "#c4b5fd", "#e2e8f0"], 4);
    else if (next === "jump") spawnFx(["★", "✦", "✨"], ["#fbbf24", "#5ef5d3", "#f472b6"], 8);
    else if (next === "laser") spawnFx(["●", "⚡"], ["#22d3ee", "#fb7185"], 5);
    else if (next === "shock") spawnFx(["!", "💦"], ["#fbbf24", "#60a5fa"], 4);
    else if (next === "wave") spawnFx(["♪", "♫", "♥"], ["#5ef5d3", "#fbbf24", "#ff7aa8"], 5);
    say(customText || ACTION_QUOTES[next] || "", Math.min(3000, durationMs));
  }

  // Autonomous playful behavior every 14-24s so the desktop cat feels genuinely alive!
  setInterval(() => {
    if (performance.now() < actionUntil || patrolOn) return;
    const pick = ACTIONS_POOL[Math.floor(Math.random() * ACTIONS_POOL.length)];
    setAction(pick, pick === "sleep" ? 5500 : 3000);
  }, 16000);

  // Smooth patrol movement across desktop when patrolOn is enabled
  setInterval(() => {
    if (!patrolOn) return;
    action = "walk";
    actionUntil = performance.now() + 500;
    patrolSteps++;
    if (patrolSteps > 45) {
      patrolSteps = 0;
      patrolDir *= -1;
      facing = patrolDir;
    }
    window.pet?.send("pet:dragMove", patrolDir * 3, 0);
  }, 60);

  let lastSleepFx = 0;
  function animate(now) {
    if (action !== "idle" && !patrolOn && now > actionUntil) {
      action = "idle";
    }
    const t = now * 0.004;
    let tx = 0, ty = 0, sx = 1, sy = 1, rot = 0;

    if (action === "idle") {
      sx = 1 + Math.sin(t) * 0.025;
      sy = 1 - Math.sin(t) * 0.03;
      rot = Math.sin(t * 0.6) * 1.5;
    } else if (action === "walk") {
      ty = -Math.abs(Math.sin(t * 3.2)) * 12;
      rot = Math.sin(t * 3.2) * 6;
      sx = 1 + Math.sin(t * 6.4) * 0.04;
      sy = 1 - Math.sin(t * 6.4) * 0.04;
    } else if (action === "sleep") {
      ty = 12;
      sx = 1.08 + Math.sin(t * 0.6) * 0.02;
      sy = 0.88 - Math.sin(t * 0.6) * 0.02;
      rot = -8;
      if (now - lastSleepFx > 1200) {
        lastSleepFx = now;
        spawnFx(["Z", "z"], ["#93c5fd", "#c4b5fd"], 1);
      }
    } else if (action === "eat") {
      ty = Math.abs(Math.sin(t * 4.5)) * 5;
      sx = 1 + Math.sin(t * 4.5) * 0.07;
      sy = 1 - Math.sin(t * 4.5) * 0.07;
      rot = Math.sin(t * 2.2) * 4;
    } else if (action === "purr") {
      ty = -Math.abs(Math.sin(t * 2.6)) * 7;
      sx = 1.05 + Math.sin(t * 3) * 0.05;
      sy = 0.95 - Math.sin(t * 3) * 0.05;
      rot = Math.sin(t * 2.6) * 7;
    } else if (action === "stretch") {
      const p = Math.sin(t * 1.2) * 0.5 + 0.5;
      sx = 1 + p * 0.16;
      sy = 1 - p * 0.14;
      ty = p * 8;
    } else if (action === "jump") {
      const hop = Math.abs(Math.sin(t * 3.4));
      ty = -hop * 28;
      sx = 1 - hop * 0.08;
      sy = 1 + hop * 0.10;
      rot = Math.sin(t * 3.4) * 10;
    } else if (action === "laser") {
      tx = Math.sin(t * 4.2) * 14;
      ty = -Math.abs(Math.cos(t * 4.2)) * 10;
      rot = Math.sin(t * 4.2) * 12;
    } else if (action === "shock") {
      tx = Math.sin(t * 12) * 5;
      sx = 0.94;
      sy = 1.08;
    } else if (action === "wave") {
      rot = Math.sin(t * 3.8) * 11;
      ty = -Math.abs(Math.sin(t * 1.9)) * 6;
    }

    sprite.style.transform = `translate(${tx}px, ${ty}px) scale(${facing * sx}, ${sy}) rotate(${rot}deg)`;
    shadow.style.transform = `scale(${Math.max(0.65, 1 + ty / 60)})`;

    // Render particles + laser dot on FX canvas
    ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    if (action === "laser") {
      const lx = 170 + Math.sin(t * 4.2 + 0.7) * 95;
      const ly = 255 + Math.cos(t * 3.1) * 18;
      ctx.save();
      ctx.fillStyle = "#22d3ee";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(lx, ly, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    particles = particles.filter((p) => p.alpha > 0.03);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 0.015;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.font = `bold ${p.size}px sans-serif`;
      ctx.fillText(p.char, p.x, p.y);
      ctx.restore();
    }

    requestAnimationFrame(animate);
  }

  function applySnapshot(snap) {
    if (!snap?.activeCat) return;
    const c = snap.activeCat;
    catName = c.nickname || c.name;
    if (c.stats?.evoAura) {
      aura.style.background = `radial-gradient(circle, ${c.stats.evoAura}, transparent 70%)`;
    }
  }

  // Smooth drag + startled shock reaction on fast shake
  let dragging = false, moved = false, startX = 0, startY = 0;
  stage.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    dragging = true; moved = false;
    startX = e.screenX; startY = e.screenY;
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const dx = e.screenX - startX;
    const dy = e.screenY - startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    if (moved) {
      if (Math.abs(dx) > 18 || Math.abs(dy) > 18) setAction("shock", 1200);
      startX = e.screenX; startY = e.screenY;
      window.pet?.send("pet:dragMove", dx, dy);
    }
  });
  window.addEventListener("mouseup", async () => {
    if (!dragging) return;
    dragging = false;
    if (!moved) {
      patrolOn = false;
      try {
        const res = await window.pet.invoke("pet:care", "pet");
        applySnapshot(res.snapshot);
        setAction("purr", 2400, "呼噜呼噜~ ♥ 亲密+6");
      } catch {
        setAction("purr", 2200);
      }
    }
  });
  stage.addEventListener("dblclick", () => {
    window.pet?.invoke("pet:openSanctuary", "care");
  });

  document.getElementById("btn-pet").onclick = async () => {
    patrolOn = false;
    try {
      const res = await window.pet.invoke("pet:care", "pet");
      applySnapshot(res.snapshot);
      setAction("purr", 2600, "喵~ 最喜欢主人了！");
    } catch {}
  };
  document.getElementById("btn-eat").onclick = async () => {
    patrolOn = false;
    try {
      const res = await window.pet.invoke("pet:care", "feed", "fish_dried");
      applySnapshot(res.snapshot);
      setAction("eat", 2800, "啊呜！小鱼干真香！");
    } catch {
      setAction("shock", 1800, "小鱼干不够啦，去打工吧~");
    }
  };
  let playIdx = 0;
  document.getElementById("btn-act").onclick = () => {
    patrolOn = false;
    const acts = ["laser", "stretch", "sleep", "jump", "wave"];
    const next = acts[playIdx++ % acts.length];
    setAction(next, next === "sleep" ? 5500 : 3200);
  };
  document.getElementById("btn-walk").onclick = () => {
    patrolOn = !patrolOn;
    document.getElementById("btn-walk").textContent = patrolOn ? "停下" : "巡逻";
    if (patrolOn) setAction("walk", 3000);
    else setAction("wave", 2000, "巡逻结束，原地待命喵！");
  };
  document.getElementById("btn-open").onclick = () => {
    window.pet?.invoke("pet:openSanctuary", "care");
  };

  window.pet?.on("pet:update", (snap) => applySnapshot(snap));
  window.pet?.on("pet:cheer", (msg) => {
    setAction("jump", 2600, msg || "主人太强啦！喵~");
  });

  window.pet?.invoke("pet:state").then((snap) => {
    applySnapshot(snap);
    setAction("wave", 2800, `${catName} 报道！双击进殿堂`);
  }).catch(() => {});

  requestAnimationFrame(animate);
})();
