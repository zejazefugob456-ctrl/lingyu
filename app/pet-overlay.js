// SPDX-License-Identifier: GPL-3.0-only
// 60fps Interactive Chibi Desktop Cat Overlay (Canvas2D, zero dependencies)
(() => {
  const canvas = document.getElementById("cat");
  const ctx = canvas.getContext("2d");
  const bubble = document.getElementById("bubble");
  const W = canvas.width, H = canvas.height;

  let cat = {
    nickname: "元气咪咪",
    fur: "#f8fafc", belly: "#ffffff", ear: "#fda4af", eye: "#38bdf8", collar: "#38d9b5",
    evo: 0, evoAura: "rgba(56,217,181,0.35)", mood: 90,
  };
  let happyUntil = 0;
  let blinkUntil = 0;
  let nextBlink = performance.now() + 2600;
  let particles = [];
  let bubbleTimer = null;

  function say(text, ms = 2600) {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove("show"), ms);
  }

  function spawnHearts(count = 5) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x: W / 2 + (Math.random() - 0.5) * 90,
        y: H / 2 - 30 + (Math.random() - 0.5) * 30,
        vy: -1.1 - Math.random() * 1.0,
        vx: (Math.random() - 0.5) * 0.9,
        alpha: 1,
        size: 12 + Math.random() * 8,
        char: Math.random() < 0.7 ? "♥" : "✦",
        color: Math.random() < 0.7 ? "#ff7aa8" : "#5ef5d3",
      });
    }
  }

  function applySnapshot(snap) {
    if (!snap?.activeCat) return;
    const c = snap.activeCat;
    cat = {
      nickname: c.nickname || c.name,
      fur: c.fur || "#f8fafc",
      belly: c.belly || "#ffffff",
      ear: c.ear || "#fda4af",
      eye: c.eye || "#38bdf8",
      collar: c.collar || "#38d9b5",
      evo: c.evo || 0,
      evoAura: c.stats?.evoAura || "rgba(56,217,181,0.35)",
      mood: c.mood || 85,
    };
  }

  function drawCat(now) {
    ctx.clearRect(0, 0, W, H);
    const t = now * 0.003;
    const bob = Math.sin(t) * 4;
    const tailAngle = Math.sin(t * 1.4) * 0.35;
    const cx = W / 2;
    const cy = H / 2 + 16 + bob;

    if (now > nextBlink) {
      blinkUntil = now + 150;
      nextBlink = now + 2400 + Math.random() * 2800;
    }
    const isHappy = now < happyUntil;
    const isBlinking = now < blinkUntil;

    // Soft ground shadow
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(cx, H - 30, 62, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Evolution aura glow
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 108);
    grad.addColorStop(0, cat.evoAura || "rgba(56,217,181,0.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Wagging tail
    ctx.save();
    ctx.translate(cx + 44, cy + 44);
    ctx.rotate(tailAngle);
    ctx.strokeStyle = cat.fur;
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(42, -16, 36, -54);
    ctx.stroke();
    ctx.restore();

    // Body
    ctx.save();
    ctx.fillStyle = cat.fur;
    ctx.strokeStyle = "rgba(15,20,30,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 38, 52, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Belly patch
    ctx.fillStyle = cat.belly;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 46, 30, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute paws
    ctx.fillStyle = cat.belly;
    ctx.beginPath(); ctx.ellipse(cx - 24, cy + 76, 15, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + 24, cy + 76, 15, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Collar + golden bell
    ctx.strokeStyle = cat.collar;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy + 6, 40, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(cx, cy + 46, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Ears
    const drawEar = (side) => {
      ctx.save();
      ctx.translate(cx + side * 42, cy - 52);
      ctx.rotate(side * (0.28 + Math.sin(t * 1.2) * 0.04));
      ctx.fillStyle = cat.fur;
      ctx.beginPath();
      ctx.moveTo(-22, 16); ctx.lineTo(0, -30); ctx.lineTo(22, 16); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = cat.ear;
      ctx.beginPath();
      ctx.moveTo(-12, 12); ctx.lineTo(0, -16); ctx.lineTo(12, 12); ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawEar(-1);
    drawEar(1);

    // Head
    ctx.fillStyle = cat.fur;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 18, 64, 54, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Evolution crown / halo for stage >= 2
    if (cat.evo >= 2) {
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 78, 32, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cheek blush
    ctx.fillStyle = "rgba(255, 130, 170, 0.42)";
    ctx.beginPath(); ctx.ellipse(cx - 38, cy - 6, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 38, cy - 6, 12, 7, 0, 0, Math.PI * 2); ctx.fill();

    // Eyes
    if (isHappy) {
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(cx - 24, cy - 16, 11, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 24, cy - 16, 11, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    } else if (isBlinking) {
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx - 34, cy - 18); ctx.lineTo(cx - 14, cy - 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 14, cy - 18); ctx.lineTo(cx + 34, cy - 18); ctx.stroke();
    } else {
      for (const sx of [-24, 24]) {
        ctx.fillStyle = "#111827";
        ctx.beginPath(); ctx.ellipse(cx + sx, cy - 20, 11, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = cat.eye;
        ctx.beginPath(); ctx.ellipse(cx + sx, cy - 18, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(cx + sx - 3, cy - 24, 3.8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + sx + 3, cy - 15, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Cute nose & w-mouth
    ctx.fillStyle = "#fb7185";
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 5); ctx.lineTo(cx + 5, cy - 5); ctx.lineTo(cx, cy); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx - 6, cy + 2, 6, 0, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 6, cy + 2, 6, Math.PI * 0.15, Math.PI);
    ctx.stroke();
    ctx.restore();

    // Floating heart/sparkle particles
    particles = particles.filter((p) => p.alpha > 0.03);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 0.018;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.font = `bold ${p.size}px sans-serif`;
      ctx.fillText(p.char, p.x, p.y);
      ctx.restore();
    }

    requestAnimationFrame(drawCat);
  }

  // Smooth drag support
  let dragging = false, moved = false, startX = 0, startY = 0;
  canvas.addEventListener("mousedown", (e) => {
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
      startX = e.screenX; startY = e.screenY;
      window.pet?.send("pet:dragMove", dx, dy);
    }
  });
  window.addEventListener("mouseup", async () => {
    if (!dragging) return;
    dragging = false;
    if (!moved) {
      happyUntil = performance.now() + 1800;
      spawnHearts(6);
      try {
        const res = await window.pet.invoke("pet:care", "pet");
        applySnapshot(res.snapshot);
        say("呼噜呼噜~ ♥ 亲密+6");
      } catch {}
    }
  });
  canvas.addEventListener("dblclick", () => {
    window.pet?.invoke("pet:openSanctuary", "care");
  });

  document.getElementById("btn-pet").onclick = async () => {
    happyUntil = performance.now() + 1800;
    spawnHearts(6);
    try {
      const res = await window.pet.invoke("pet:care", "pet");
      applySnapshot(res.snapshot);
      say("喵~ 最喜欢主人了！");
    } catch {}
  };
  document.getElementById("btn-feed").onclick = async () => {
    happyUntil = performance.now() + 1800;
    spawnHearts(5);
    try {
      const res = await window.pet.invoke("pet:care", "feed", "fish_dried");
      applySnapshot(res.snapshot);
      say("啊呜！小鱼干真香！");
    } catch (e) {
      say("小鱼干不够啦，去打工吧~");
    }
  };
  document.getElementById("btn-open").onclick = () => {
    window.pet?.invoke("pet:openSanctuary", "care");
  };

  window.pet?.on("pet:update", (snap) => applySnapshot(snap));
  window.pet?.on("pet:cheer", (msg) => {
    happyUntil = performance.now() + 2200;
    spawnHearts(5);
    say(msg || "主人太强啦！喵~");
  });

  window.pet?.invoke("pet:state").then((snap) => {
    applySnapshot(snap);
    say(`${cat.nickname} 已就位！双击开殿堂`);
  }).catch(() => {});

  requestAnimationFrame(drawCat);
})();
