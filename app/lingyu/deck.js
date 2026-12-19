// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Command Deck controller: Action Memory drawer & dock toggle.
(() => {
  const pill = document.getElementById("mem-pill");
  const countEl = document.getElementById("mem-count");
  const totalEl = document.getElementById("mem-total");
  const varsEl = document.getElementById("mem-vars");
  const listEl = document.getElementById("mem-list");
  const clearBtn = document.getElementById("mem-clear");
  const petBtn = document.getElementById("pet-btn");
  const dockBtn = document.getElementById("dock-btn");
  const drawer = document.getElementById("lingyu-drawer");
  const hudHits = document.getElementById("hud-hits");
  const hudTokens = document.getElementById("hud-tokens");
  const hudVp = document.getElementById("hud-vp");
  const skillListEl = document.getElementById("skill-list");
  const skillMsgEl = document.getElementById("skill-msg");
  const skillExportBtn = document.getElementById("skill-export");
  const skillImportBtn = document.getElementById("skill-import");
  const personaListEl = document.getElementById("persona-list");
  const hudCombo = document.getElementById("hud-combo");
  const timerBar = document.getElementById("timer-bar");
  const timerText = document.getElementById("timer-text");
  const timerCancelBtn = document.getElementById("timer-cancel");
  const watcherBar = document.getElementById("watcher-bar");
  const watcherText = document.getElementById("watcher-text");
  const watcherStopBtn = document.getElementById("watcher-stop");
  const badgeListEl = document.getElementById("badge-list");
  if (!pill || !drawer || !window.sky?.invoke) return;

  function showSkillMsg(text) {
    if (!skillMsgEl) return;
    skillMsgEl.textContent = text;
    skillMsgEl.hidden = !text;
    if (text) setTimeout(() => { skillMsgEl.hidden = true; requestAnimationFrame(syncHeight); }, 3000);
    requestAnimationFrame(syncHeight);
  }

  function render(stats) {
    const s = stats || { commands: 0, variants: 0, items: [] };
    countEl.textContent = String(s.commands);
    totalEl.textContent = String(s.commands);
    varsEl.textContent = String(s.variants);

    if (s.telemetry && hudHits && hudTokens) {
      hudHits.textContent = String(s.telemetry.zeroTokenHits || 0);
      const tk = s.telemetry.tokensSaved || 0;
      hudTokens.textContent = tk >= 1000 ? `${(tk / 1000).toFixed(1)}k` : String(tk);
    }
    if (hudVp) {
      hudVp.textContent = s.voiceprintOn ? "声纹护盾开" : "声纹未启";
      hudVp.classList.toggle("on", !!s.voiceprintOn);
    }
    if (s.playground) {
      const pg = s.playground;
      if (hudCombo) {
        const best = pg.bestMs ? ` · 最快 ${pg.bestMs}ms` : "";
        hudCombo.textContent = `连击 ×${pg.combo || 0}${best}`;
      }
      if (personaListEl && Array.isArray(pg.personas)) {
        personaListEl.innerHTML = "";
        for (const p of pg.personas) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ly-persona-chip" + (pg.persona?.id === p.id ? " active" : "");
          btn.textContent = `${p.icon} ${p.name}`;
          btn.onclick = async () => {
            try {
              await window.sky.invoke("personaSet", p.id);
              await refresh();
              showSkillMsg(`已切换灵魂人格：${p.icon} ${p.name}`);
            } catch {}
          };
          personaListEl.appendChild(btn);
        }
      }
      if (timerBar && timerText) {
        const timers = pg.activeTimers || [];
        if (timers.length) {
          timerBar.hidden = false;
          timerText.textContent = `⏰ ${timers[0].remainingSec}s 后${timers[0].isReminder ? "提醒" : "执行"}「${timers[0].actionText}」` + (timers.length > 1 ? ` 等${timers.length}项` : "");
        } else {
          timerBar.hidden = true;
        }
      }
      if (watcherBar && watcherText) {
        if (s.watcher) {
          watcherBar.hidden = false;
          watcherText.textContent = `👀 哨兵盯屏：「${s.watcher.target}」(${s.watcher.mode === "click" ? "自动点" : "提醒"})`;
        } else {
          watcherBar.hidden = true;
        }
      }
      if (badgeListEl) {
        const badges = pg.badges || [];
        badgeListEl.hidden = !badges.length;
        badgeListEl.innerHTML = "";
        for (const b of badges) {
          const el = document.createElement("span");
          el.className = "ly-badge";
          el.textContent = b;
          badgeListEl.appendChild(el);
        }
      }
    }
    if (skillListEl && Array.isArray(s.skills)) {
      skillListEl.innerHTML = "";
      for (const sk of s.skills) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "ly-skill-chip";
        chip.textContent = sk.uses > 0 ? `▶ ${sk.name} ×${sk.uses}` : `▶ ${sk.name}`;
        chip.title = `点击立即零Token执行（${sk.steps?.length || 1} 步）`;
        chip.onclick = async () => {
          try {
            drawer.hidden = true;
            requestAnimationFrame(syncHeight);
            await window.sky.invoke("skillRun", sk.id);
          } catch {}
        };
        skillListEl.appendChild(chip);
      }
    }

    listEl.innerHTML = "";
    if (!s.items || !s.items.length) {
      const empty = document.createElement("span");
      empty.className = "ly-empty";
      empty.textContent = "暂无已学动作。成功语音点击任意按钮后将自动记住。";
      listEl.appendChild(empty);
      return;
    }
    for (const item of s.items) {
      const chip = document.createElement("span");
      chip.className = "ly-chip";
      chip.textContent =
        item.count > 1 ? `${item.command} ×${item.count}` : item.command;
      listEl.appendChild(chip);
    }
  }

  skillExportBtn?.addEventListener("click", async () => {
    try {
      const res = await window.sky.invoke("skillExport");
      showSkillMsg(`已复制 ${res.count} 个技能包 JSON 到剪贴板，可直接分享！`);
    } catch {
      showSkillMsg("导出失败");
    }
  });

  skillImportBtn?.addEventListener("click", async () => {
    try {
      const res = await window.sky.invoke("skillImport");
      await refresh();
      showSkillMsg(`成功安全导入 ${res.imported} 个社区技能！`);
    } catch (e) {
      showSkillMsg(e?.message || "请先复制有效的 .lingyu-skill.json 再点导入");
    }
  });

  timerCancelBtn?.addEventListener("click", async () => {
    try {
      const res = await window.sky.invoke("timersCancel");
      await refresh();
      showSkillMsg(`已取消 ${res.cancelled} 个定时任务`);
    } catch {}
  });

  watcherStopBtn?.addEventListener("click", async () => {
    try {
      await window.sky.invoke("watcherStop");
      await refresh();
      showSkillMsg("已停止后台视觉哨兵");
    } catch {}
  });

  function syncHeight() {
    window.__lingyuFit?.();
  }

  async function refresh() {
    try {
      render(await window.sky.invoke("memoryStats"));
    } catch {}
  }

  pill.addEventListener("click", async () => {
    const settingsEl = document.getElementById("settings");
    const sheetEl = document.getElementById("sheet");
    if (settingsEl && !settingsEl.hidden) settingsEl.hidden = true;
    if (sheetEl && !sheetEl.hidden) sheetEl.hidden = true;
    drawer.hidden = !drawer.hidden;
    if (!drawer.hidden) await refresh();
    requestAnimationFrame(syncHeight);
  });

  clearBtn?.addEventListener("click", async () => {
    try {
      render(await window.sky.invoke("memoryClear"));
      requestAnimationFrame(syncHeight);
    } catch {}
  });

  petBtn?.addEventListener("click", () => {
    window.sky.invoke("openPet", "care").catch(() => {});
  });

  dockBtn?.addEventListener("click", async () => {
    try {
      const edge = await window.sky.invoke("dock");
      dockBtn.textContent = edge === "bottom" ? "↑" : "↓";
      dockBtn.title = edge === "bottom" ? "停靠到顶部" : "停靠到底部";
    } catch {}
  });

  // Refresh badge count periodically when app is running
  refresh();
  setInterval(refresh, 5000);
})();
