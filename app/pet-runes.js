// SPDX-License-Identifier: GPL-3.0-only
// Lingyu AAA Constellation Rune Tree Controller (v3.3.0)
(() => {
  let snap = null;
  let selectedId = "rune_origin";
  let toastTimer = null;

  const BRANCH_COLORS = {
    core: "#38d9b5",
    combat: "#fb7185",
    guard: "#fbbf24",
    loot: "#c084fc",
    lingyu: "#22d3ee",
  };
  const TIER_LABELS = ["💠 星图原点", "⭐ 基础星位", "🌟 专精星位", "👑 关键核心", "☄️ 终极基石"];

  const $ = (id) => document.getElementById(id);

  // Subtle zero-dependency Web Audio crystal chime
  let audioCtx = null;
  function playChime(freq = 660, dur = 0.14) {
    if (snap?.roguelike?.soundEnabled === false) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.45, audioCtx.currentTime + dur);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch {}
  }

  function toast(msg) {
    if (!msg) return;
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  async function call(ch, ...args) {
    try {
      const res = await window.pet.invoke(ch, ...args);
      if (res?.snapshot) snap = res.snapshot;
      else if (ch === "pet:state") snap = res;
      if (res?.message) toast(res.message);
      render();
      return res;
    } catch (e) {
      toast(e?.message?.replace(/^Error invoking remote method.*?:\s*/, "") || "操作失败");
      return null;
    }
  }

  function formatNum(n) {
    const v = Number(n) || 0;
    if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
    return String(Math.round(v));
  }

  function render() {
    if (!snap) return;
    const rl = snap.roguelike || {};
    const nodes = rl.runeNodes || [];
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const totalLv = nodes.reduce((s, n) => s + (n.lv || 0), 0);

    $("chip-pill").textContent = `🧩 ${formatNum(rl.chips || 0)} 芯片`;
    $("dps-pill").textContent = `⚔️ DPS ${formatNum(rl.squad?.dps || 0)}`;
    $("pts-pill").textContent = `✨ 已点 ${totalLv} 级`;

    // 1. Draw SVG glowing constellation conduits
    const svgLines = [];
    for (const n of nodes) {
      const nc = BRANCH_COLORS[n.branch] || "#38d9b5";
      for (const pid of n.requires || []) {
        const p = byId[pid];
        if (!p) continue;
        const bothLit = p.lv > 0 && n.lv > 0;
        const avail = p.lv > 0 && n.lv === 0;
        const stroke = bothLit ? nc : avail ? `${nc}88` : "rgba(148,163,184,0.22)";
        const w = bothLit ? 3.4 : avail ? 2.2 : 1.5;
        const dash = bothLit ? "" : avail ? "6 4" : "3 5";
        if (bothLit) {
          svgLines.push(`<line x1="${p.x}" y1="${p.y}" x2="${n.x}" y2="${n.y}" stroke="${nc}" stroke-opacity="0.28" stroke-width="9" stroke-linecap="round" />`);
        }
        svgLines.push(`<line x1="${p.x}" y1="${p.y}" x2="${n.x}" y2="${n.y}" stroke="${stroke}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round" />`);
      }
    }
    $("constellation-svg").innerHTML = svgLines.join("");

    // 2. Render 33 interactive constellation nodes
    const layer = $("nodes-layer");
    layer.innerHTML = nodes.map((n) => {
      const nc = BRANCH_COLORS[n.branch] || "#38d9b5";
      const cls = [
        "rnode",
        `tier-${n.tier || 1}`,
        n.lv > 0 ? "lit" : n.unlocked ? "available" : "locked",
        selectedId === n.id ? "selected" : "",
      ].join(" ");
      const leftPct = ((n.x / 960) * 100).toFixed(2);
      const topPct = ((n.y / 560) * 100).toFixed(2);
      return `
        <div class="${cls}" data-nid="${n.id}" style="left:${leftPct}%;top:${topPct}%;--nc:${nc}" title="${n.name} (Lv.${n.lv}/${n.maxLv})">
          <span>${n.icon}</span>
          <span class="rnode-lv">${n.lv}/${n.maxLv}</span>
        </div>`;
    }).join("");

    layer.querySelectorAll("[data-nid]").forEach((el) => {
      el.onclick = () => {
        selectedId = el.dataset.nid;
        playChime(520, 0.08);
        render();
      };
      el.ondblclick = async () => {
        selectedId = el.dataset.nid;
        const res = await call("pet:rlUpgradeRune", selectedId);
        if (res) playChime(780, 0.16);
      };
    });

    // 3. Inspector Panel
    const cur = byId[selectedId] || nodes[0];
    if (cur) {
      const nc = BRANCH_COLORS[cur.branch] || "#38d9b5";
      const reqText = (cur.requires || []).length
        ? (cur.requires.map((id) => {
            const p = byId[id];
            const ok = (p?.lv || 0) >= 1;
            return `<span style="color:${ok ? "#5ef5d3" : "#fb7185"}">${ok ? "✅" : "🔒"} ${p?.name || id}</span>`;
          }).join(" + "))
        : `<span style="color:#5ef5d3">✅ 初始核心节点</span>`;
      const isMax = cur.lv >= cur.maxLv;
      const canAfford = (rl.chips || 0) >= cur.nextCost;
      $("inspector").innerHTML = `
        <div class="panel-title">
          <span style="color:${nc}">${cur.icon} ${cur.name}</span>
          <span style="font-size:10.5px;color:#94a3b8">${TIER_LABELS[cur.tier || 0]}</span>
        </div>
        <div style="font-size:12px;color:#e2e8f0;line-height:1.45;margin-bottom:8px">${cur.desc}</div>
        <div style="font-size:11px;color:#a7b4cc;margin-bottom:6px">等级进度：<b style="color:#fff">Lv.${cur.lv} / ${cur.maxLv}</b></div>
        <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:99px;overflow:hidden;margin-bottom:8px">
          <div style="height:100%;width:${Math.round((cur.lv / cur.maxLv) * 100)}%;background:${nc}"></div>
        </div>
        <div style="font-size:11px;margin-bottom:10px">前置条件：${reqText}</div>
        <div style="display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:5px">
          <button class="btn btn-gold" id="btn-upgrade-cur" style="padding:7px 4px" ${isMax || !cur.unlocked || !canAfford ? "disabled" : ""}>
            ${isMax ? "已满级" : !cur.unlocked ? "🔒 未解锁" : `+1 (${cur.nextCost}🧩)`}
          </button>
          <button class="btn" id="btn-upgrade-5" style="padding:7px 4px" ${isMax || !cur.unlocked || !canAfford ? "disabled" : ""}>+5 级</button>
          <button class="btn" id="btn-upgrade-max" style="padding:7px 4px" ${isMax || !cur.unlocked || !canAfford ? "disabled" : ""}>升满</button>
        </div>`;
      if ($("btn-upgrade-cur")) {
        $("btn-upgrade-cur").onclick = async () => {
          const res = await call("pet:rlUpgradeRune", cur.id, 1);
          if (res) playChime(820, 0.16);
        };
      }
      if ($("btn-upgrade-5")) {
        $("btn-upgrade-5").onclick = async () => {
          const res = await call("pet:rlUpgradeRune", cur.id, 5);
          if (res) playChime(920, 0.18);
        };
      }
      if ($("btn-upgrade-max")) {
        $("btn-upgrade-max").onclick = async () => {
          const res = await call("pet:rlUpgradeRune", cur.id, cur.maxLv);
          if (res) playChime(1040, 0.22);
        };
      }
    }

    // 4. Official Recommended Builds + 3 Custom Presets Panel
    const presets = rl.runePresets || {};
    $("presets-box").innerHTML = `
      <div class="panel-title"><span>🌟 官方推荐流派（一键免费洗点套用）</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-bottom:9px">
        <button class="btn btn-gold" style="padding:4px 2px;font-size:10.5px" data-rec-build="crit">⚔️暴击推关</button>
        <button class="btn" style="padding:4px 2px;font-size:10.5px;border-color:#c084fc;color:#e9d5ff" data-rec-build="loot">🎁挂机刷箱</button>
        <button class="btn" style="padding:4px 2px;font-size:10.5px;border-color:#38d9b5;color:#5ef5d3" data-rec-build="econ">⚡灵驭经济</button>
      </div>
      <div class="panel-title"><span>📐 自定义保存方案</span></div>
      ${["A", "B", "C"].map((slot) => {
        const p = presets[slot] || { name: `方案${slot}`, runes: null };
        return `
          <div class="preset-row">
            <span style="color:#cfd8ea"><b>方案${slot}</b> · ${p.name}</span>
            <button class="btn" style="padding:3px 7px;font-size:10.5px" data-save-preset="${slot}">保存</button>
            <button class="btn btn-gold" style="padding:3px 7px;font-size:10.5px" data-load-preset="${slot}" ${p.runes ? "" : "disabled"}>切换</button>
          </div>`;
      }).join("")}`;
    document.querySelectorAll("[data-rec-build]").forEach((b) => {
      b.onclick = async () => {
        const res = await call("pet:rlApplyBuild", b.dataset.recBuild);
        if (res) playChime(880, 0.2);
      };
    });
    document.querySelectorAll("[data-save-preset]").forEach((b) => {
      b.onclick = () => call("pet:rlSavePreset", b.dataset.savePreset);
    });
    document.querySelectorAll("[data-load-preset]").forEach((b) => {
      b.onclick = async () => {
        const res = await call("pet:rlLoadPreset", b.dataset.loadPreset);
        if (res) playChime(700, 0.15);
      };
    });

    // 5. Total Active Bonuses Summary
    const b = rl.runeBonuses || {};
    const rows = [
      ["全队伤害", `+${Math.round(b.dmgPct || 0)}%`],
      ["攻击速度", `+${Number((b.spdPct || 0).toFixed(1))}%`],
      ["暴击率", `+${Number((b.crit || 0).toFixed(1))}%`],
      ["暴击伤害", `+${Math.round(b.cdmg || 0)}%`],
      ["Boss增伤", `+${Math.round(b.bossPct || 0)}%`],
      ["宝箱爆率", `+${Math.round(b.chestPct || 0)}%`],
      ["装等加成", `+${Math.round(b.ilvBonus || 0)} iLv`],
      ["词条增幅", `+${Math.round(b.affixPct || 0)}%`],
      ["芯片产出", `+${Math.round(b.chipPct || 0)}%`],
      ["离线收益", `+${Math.round(b.offlinePct || 0)}%`],
    ];
    $("summary-box").innerHTML = `
      <div class="panel-title"><span>📊 当前星图生效总览</span></div>
      <div class="stat-grid">
        ${rows.map(([k, v]) => `<div class="stat-chip"><span>${k}</span><b>${v}</b></div>`).join("")}
      </div>
      ${b.orbitalLaser || b.aoeLightning || b.minAffixes ? `
        <div style="margin-top:8px;font-size:10.5px;color:#fde047;line-height:1.45">
          ${b.orbitalLaser ? "☄️ 已激活：星穹轨道炮 (×1.28独立增伤)<br/>" : ""}
          ${b.minAffixes ? "🌌 已激活：星穹锻造师 (保底2词条)<br/>" : ""}
          ${b.aoeLightning ? "🌀 已激活：赛博奇点 (全体天雷+超频)" : ""}
        </div>` : ""}`;
  }

  // Animated Starfield background
  const sf = $("starfield");
  const sctx = sf.getContext("2d");
  const stars = Array.from({ length: 85 }, () => ({
    x: Math.random() * sf.width,
    y: Math.random() * sf.height,
    r: 0.6 + Math.random() * 1.6,
    sp: 0.08 + Math.random() * 0.25,
    ph: Math.random() * Math.PI * 2,
  }));
  function animStars(now) {
    sctx.clearRect(0, 0, sf.width, sf.height);
    for (const s of stars) {
      s.y -= s.sp;
      if (s.y < 0) { s.y = sf.height; s.x = Math.random() * sf.width; }
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.002 + s.ph));
      sctx.fillStyle = `rgba(180, 235, 255, ${a.toFixed(2)})`;
      sctx.beginPath();
      sctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      sctx.fill();
    }
    requestAnimationFrame(animStars);
  }
  requestAnimationFrame(animStars);

  $("btn-respec").onclick = async () => {
    const res = await call("pet:rlResetRunes");
    if (res) playChime(440, 0.18);
  };
  const chipPill = $("chip-pill");
  if (chipPill) {
    chipPill.style.cursor = "pointer";
    chipPill.title = "点击查看如何快速获取赛博芯片并前往对应界面";
    chipPill.onclick = () => {
      toast("🧩 赛博芯片来源：刷关首通 / 每日5关双倍 / 成就里程碑 / 离线收益 → 已为你打开选图界面！");
      window.pet.invoke("pet:openSanctuary", "roguelike:map");
    };
  }
  $("btn-close").onclick = () => window.pet.invoke("pet:closeRunes");
  window.pet.on("pet:update", (s) => { snap = s; render(); });
  call("pet:state");
})();
