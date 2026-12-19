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
  const dockBtn = document.getElementById("dock-btn");
  const drawer = document.getElementById("lingyu-drawer");
  const bar = document.getElementById("bar");
  if (!pill || !drawer || !window.sky?.invoke) return;

  function render(stats) {
    const s = stats || { commands: 0, variants: 0, items: [] };
    countEl.textContent = String(s.commands);
    totalEl.textContent = String(s.commands);
    varsEl.textContent = String(s.variants);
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
