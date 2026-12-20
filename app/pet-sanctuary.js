// SPDX-License-Identifier: GPL-3.0-only
// Lingyu Cat Sanctuary RPG UI Controller (6 full tabs, live timers, battle arena, gacha)
(() => {
  let snap = null;
  let tab = "roguelike";
  let rlSub = "map"; // "map" | "chests" | "heroes" | "ach"
  let rlChap = 1;
  let selectedHeroId = "hero_paladin";
  let bagSlotFilter = "all";
  let bagMinRarity = 0;
  let bagSort = "score"; // "score" | "rarity" | "ilv" | "plus"
  let selectedGearUid = null;
  let lastOpenedGear = [];
  let gachaBanner = "cat";
  let lastPulls = [];
  let battleSub = "story";
  let activeChapter = 1;
  let autoTimer = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function toast(msg) {
    if (!msg) return;
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  async function call(ch, ...args) {
    try {
      const res = await window.pet.invoke(ch, ...args);
      if (res?.snapshot) snap = res.snapshot;
      else if (ch === "pet:state" || ch === "pet:selectCat") snap = res;
      else if (ch === "pet:startBattle" || ch === "pet:battleAction") {
        snap = await window.pet.invoke("pet:state");
        snap.battle = res;
      }
      if (res?.message) toast(res.message);
      render();
      return res;
    } catch (e) {
      toast(e?.message?.replace(/^Error invoking remote method.*?:\s*/, "") || "操作失败");
      return null;
    }
  }

  function rarityColor(r) {
    return snap?.catalog?.rarities?.[r]?.color || "#7dd3fc";
  }

  function formatNum(n) {
    const v = Number(n) || 0;
    if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
    return String(Math.round(v));
  }

  // Complete Resource Acquisition Guide with 1-click navigation to every earning screen!
  const RESOURCE_GUIDES = {
    trainer: {
      icon: "🎖️", name: "铲屎官等级",
      use: "每升级 +50💎 +1🔮，并永久提升语音共振收益与全队上限。",
      sources: [
        { text: "每日签到与活跃度任务", label: "去签到", action: { tab: "welfare" } },
        { text: "任务栏挂机推关与灵猫互动", label: "去推关", action: { tab: "roguelike", sub: "map" } },
      ],
    },
    spirit: {
      icon: "⚡", name: "灵气",
      use: "用于灵猫特训（永久增加生命/攻击/防御/速度）与深度养成。",
      sources: [
        { text: "使用灵驭语音/文字控电脑（核心来源，每次 +14~22⚡）", label: "去领里程碑", action: { tab: "welfare" } },
        { text: "每日活跃度与语音任务", label: "去福利", action: { tab: "welfare" } },
      ],
    },
    fish: {
      icon: "🐟", name: "小鱼干",
      use: "装备强化（+1~+15）、灵猫喂食/特训/突破、商城道具与鱼干扭蛋。",
      sources: [
        { text: "任务栏挂机刷关 & 领取离线挂机收益", label: "去挂机", action: { tab: "roguelike", sub: "map" } },
        { text: "分解背包中多余的低阶装备", label: "去分解", action: { tab: "roguelike", sub: "chests" } },
        { text: "派遣灵猫打工赚取稳定鱼干", label: "去打工", action: { tab: "welfare" } },
      ],
    },
    gem: {
      icon: "💎", name: "星灵晶",
      use: "高级灵猫扭蛋、灵猫进化突破与稀有商城道具。",
      sources: [
        { text: "首通精英关 / 章节 Boss 获取高额首通💎", label: "去推关", action: { tab: "roguelike", sub: "map" } },
        { text: "领取赛博猫域生涯成就奖励", label: "去成就", action: { tab: "roguelike", sub: "ach" } },
        { text: "每日签到、活跃宝箱与语音里程碑", label: "去福利", action: { tab: "welfare" } },
      ],
    },
    stardust: {
      icon: "🌟", name: "星尘",
      use: "装备强化（+1~+15）、装备洗练词条、星尘商店兑换 SSR 与扭蛋券。",
      sources: [
        { text: "分解背包多余装备（最核心稳定来源！）", label: "去背包", action: { tab: "roguelike", sub: "chests" } },
        { text: "领取离线挂机收益产出星尘", label: "去领离线", action: { tab: "roguelike", sub: "map" } },
        { text: "星穹符文「星尘熔炼」大幅提升分解产出", label: "去符文窗", action: { openRunes: true } },
      ],
    },
    cores: {
      icon: "🔮", name: "灵核",
      use: "灵猫突破等级上限（20→40→60→80→100级）的珍贵核心。",
      sources: [
        { text: "击杀精英与章节 Boss 概率掉落（可用符文增幅）", label: "去打Boss", action: { tab: "roguelike", sub: "map" } },
        { text: "点亮「灵核探测」符文提升 Boss 爆率", label: "去符文窗", action: { openRunes: true } },
        { text: "活跃度宝箱与星尘商店兑换", label: "去兑换", action: { tab: "welfare" } },
      ],
    },
    tickets: {
      icon: "🎫", name: "扭蛋券",
      use: "免费抽取高级灵猫池（1 张等价 160💎）。",
      sources: [
        { text: "每日 7 日签到与活跃度 100 宝箱", label: "去福利", action: { tab: "welfare" } },
        { text: "使用灵驭语音里程碑奖励 & 星尘商店兑换", label: "去兑换", action: { tab: "welfare" } },
        { text: "前往扭蛋商店十连抽 SSR/UR 灵猫", label: "去抽卡", action: { tab: "gacha" } },
      ],
    },
    chips: {
      icon: "🧩", name: "赛博芯片",
      use: "在「独立星穹符文殿堂」点亮 33 节点星轨，永久倍增战力、爆率与收益。",
      sources: [
        { text: "刷关首通 + 每日首胜 5 关双倍芯片奖励", label: "去刷关", action: { tab: "roguelike", sub: "map" } },
        { text: "领取成就里程碑大额芯片奖励", label: "去成就", action: { tab: "roguelike", sub: "ach" } },
        { text: "打开独立星穹符文窗点亮「芯片超采」", label: "开符文窗", action: { openRunes: true } },
      ],
    },
  };

  let activeGuideKey = null;
  let guideHoverTimer = null;
  let guideHideTimer = null;

  function closeResourceGuide() {
    activeGuideKey = null;
    const pop = document.getElementById("res-guide-pop");
    if (pop) pop.remove();
  }

  function showResourceGuide(key, anchorEl) {
    const info = RESOURCE_GUIDES[key];
    if (!info) return;
    activeGuideKey = key;
    clearTimeout(guideHideTimer);
    let pop = document.getElementById("res-guide-pop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "res-guide-pop";
      pop.className = "res-guide-pop";
      pop.addEventListener("mouseenter", () => clearTimeout(guideHideTimer));
      pop.addEventListener("mouseleave", () => { guideHideTimer = setTimeout(closeResourceGuide, 260); });
      document.body.appendChild(pop);
    }
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      const left = Math.max(12, Math.min(window.innerWidth - 356, r.left - 80));
      pop.style.left = `${left}px`;
      pop.style.right = "auto";
      pop.style.top = `${Math.round(r.bottom + 6)}px`;
    }
    pop.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
        <b style="font-size:13.5px;color:#f6d38b">${info.icon} ${info.name} · 获取指引</b>
        <button class="sm-btn" id="close-res-guide" style="padding:1px 6px;font-size:10px">✕</button>
      </div>
      <div style="font-size:11px;color:#a7b4cc;margin-bottom:6px;line-height:1.4">用途：${info.use}</div>
      ${info.sources.map((s, idx) => `
        <div class="res-guide-src">
          <span style="color:#eef2ff;line-height:1.35">${idx + 1}. ${s.text}</span>
          <button class="gold-btn" style="padding:3px 8px;font-size:10.5px;white-space:nowrap;flex-shrink:0" data-guide-go="${idx}">${s.label} →</button>
        </div>
      `).join("")}`;
    pop.querySelector("#close-res-guide").onclick = closeResourceGuide;
    pop.querySelectorAll("[data-guide-go]").forEach((btn) => {
      btn.onclick = () => {
        const act = info.sources[Number(btn.dataset.guideGo)]?.action;
        closeResourceGuide();
        if (!act) return;
        if (act.openRunes) {
          window.pet.invoke("pet:openRunes");
        } else {
          if (act.tab) tab = act.tab;
          if (act.sub) rlSub = act.sub;
          render();
          toast(`✨ 已为你引导至「${info.name}」获取界面！`);
        }
      };
    });
  }

  function renderHeader() {
    if (!snap) return;
    window.petAudio?.sync({ bgm: false, sfx: snap.roguelike?.soundEnabled !== false, intense: false });
    const c = snap.currencies;
    const chips = snap.roguelike?.chips || 0;
    $("res-strip").innerHTML = `
      <span class="res-pill" data-res-key="trainer" style="border-color:rgba(56,217,181,0.45)" title="点击或悬停查看获取途径">🎖️ <b>Lv.${snap.trainerLv || 1}</b></span>
      <span class="res-pill" data-res-key="spirit" title="点击或悬停查看获取途径">⚡ <b>${formatNum(c.spirit || 0)}</b></span>
      <span class="res-pill" data-res-key="fish" title="点击或悬停查看获取途径">🐟 <b>${formatNum(c.fish)}</b></span>
      <span class="res-pill" data-res-key="gem" title="点击或悬停查看获取途径">💎 <b>${formatNum(c.gem)}</b></span>
      <span class="res-pill" data-res-key="stardust" title="点击或悬停查看获取途径">🌟 <b>${formatNum(c.stardust || 0)}</b></span>
      <span class="res-pill" data-res-key="cores" title="点击或悬停查看获取途径">🔮 <b>${formatNum(c.cores || 0)}</b></span>
      <span class="res-pill" data-res-key="tickets" title="点击或悬停查看获取途径">🎫 <b>${c.tickets}</b></span>
      <span class="res-pill" data-res-key="chips" style="border-color:rgba(192,132,252,0.45)" title="点击或悬停查看获取途径">🧩 <b>${formatNum(chips)}</b></span>
    `;
    $("res-strip").querySelectorAll("[data-res-key]").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        clearTimeout(guideHoverTimer);
        if (activeGuideKey === el.dataset.resKey) closeResourceGuide();
        else showResourceGuide(el.dataset.resKey, el);
      };
      el.onmouseenter = () => {
        clearTimeout(guideHideTimer);
        clearTimeout(guideHoverTimer);
        guideHoverTimer = setTimeout(() => showResourceGuide(el.dataset.resKey, el), 380);
      };
      el.onmouseleave = () => {
        clearTimeout(guideHoverTimer);
        guideHideTimer = setTimeout(closeResourceGuide, 280);
      };
    });
    $("toggle-desktop").textContent = snap.desktopVisible ? "桌面小猫：开" : "桌面小猫：关";
  }

  function renderCare() {
    const cat = snap.activeCat;
    const s = cat.stats;
    const elInfo = snap.catalog.elements[cat.element];
    const nextEvo = snap.catalog.evolutions[(cat.evo || 0) + 1];
    const inv = snap.inventory || {};
    const dl = snap.progress?.dailyLimits || {};
    const lim = snap.dailyLimits || { pet: 5, bathe: 3, play: 3, train: 5 };

    const bar = (label, val, color) => `
      <div class="bar-row">
        <span class="bar-label">${label}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.round(val))}%;background:${color}"></div></div>
        <span class="bar-val">${Math.round(val)}</span>
      </div>`;

    return `
      <div class="grid-2">
        <div class="card">
          <div class="portrait-box" style="border-color:${rarityColor(cat.rarity)}">
            <img src="../assets/pet/${cat.portrait}" alt="${cat.name}" />
            <span class="rarity-tag" style="background:${rarityColor(cat.rarity)}">${cat.rarity} ${"★".repeat(cat.stars || 0)}</span>
            <span class="elem-tag">${elInfo.icon} ${elInfo.name}</span>
            <div class="power-badge">
              <span>${cat.nickname} · Lv.${cat.lv}/${cat.maxLv || 20}</span>
              <span style="color:#5ef5d3">⚔️ ${s.power}</span>
            </div>
          </div>
          <div style="font-size:11px;color:#f6d38b;margin-bottom:8px;display:flex;justify-content:space-between">
            <span>形态：<b>${s.evoTitle}</b></span>
            <span>EXP ${cat.exp}/${cat.expNext}</span>
          </div>
          ${bar("饱食度", cat.hunger, "#fbbf24")}
          ${bar("心情值", cat.mood, "#f472b6")}
          ${bar("体力值", cat.stamina, "#38d9b5")}
          ${bar("清洁度", cat.hygiene, "#60a5fa")}
          ${bar("亲密度", Math.min(100, cat.bond), "#c084fc")}
          <div class="stats-grid">
            <div class="stat-chip"><span>生命</span><b>${s.hp}</b></div>
            <div class="stat-chip"><span>攻击</span><b>${s.atk}</b></div>
            <div class="stat-chip"><span>防御</span><b>${s.def}</b></div>
            <div class="stat-chip"><span>速度</span><b>${s.spd}</b></div>
            <div class="stat-chip"><span>暴击</span><b>${s.crit}%</b></div>
            <div class="stat-chip"><span>暴伤</span><b>${s.cdmg}%</b></div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card">
            <div class="card-title"><span>🍽️ 日常喂养与亲密互动（用灵驭控电脑可赚⚡灵气/回体/加速打工）</span><small style="color:#9aa6bf">被动：${cat.passive}</small></div>
            <div class="btn-grid">
              <button class="act-btn" data-care="pet">🤚 撸猫 (${dl.pet || 0}/${lim.pet})<small>30秒冷却 · 防连点</small></button>
              <button class="act-btn" data-care="bathe">🫧 洗澡 (${dl.bathe || 0}/${lim.bathe})<small>香波 ${inv.bubble_bath || 0}</small></button>
              <button class="act-btn" data-care="play">🪄 逗猫 (${dl.play || 0}/${lim.play})<small>逗猫棒 ${inv.catnip_toy || 0}</small></button>
              <button class="act-btn" data-care="feed" data-item="fish_dried">🐟 小鱼干<small>剩余 ${inv.fish_dried || 0} (饱食&lt;95)</small></button>
              <button class="act-btn" data-care="feed" data-item="salmon">🍣 三文鱼<small>剩余 ${inv.salmon || 0}</small></button>
              <button class="act-btn" data-care="feed" data-item="king_crab">🦀 帝王蟹罐<small>剩余 ${inv.king_crab || 0}</small></button>
              <button class="act-btn" data-care="exp" data-item="exp_small">📘 初级经验<small>剩余 ${inv.exp_small || 0}</small></button>
              <button class="act-btn" data-care="exp" data-item="exp_large">📙 大师秘籍<small>剩余 ${inv.exp_large || 0}</small></button>
            </div>
            <div class="card-title" style="margin-top:6px"><span>🏋️ 灵猫特训道场（今日 ${dl.train || 0}/${lim.train} · 120🐟 + 10⚡灵气 + 20体力）</span></div>
            <div class="btn-grid">
              <button class="act-btn" data-care="train" data-item="hp">❤️ 生命特训<small>永久HP +18</small></button>
              <button class="act-btn" data-care="train" data-item="atk">⚔️ 攻击特训<small>永久ATK +4</small></button>
              <button class="act-btn" data-care="train" data-item="def">🛡️ 防御特训<small>永久DEF +3</small></button>
              <button class="act-btn" data-care="train" data-item="spd">💨 速度特训<small>永久SPD +2</small></button>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);gap:8px;flex-wrap:wrap">
              <div style="font-size:11px;color:#9aa6bf">
                ${cat.maxLv < 100 && cat.lv >= cat.maxLv
                  ? `🔒 已达当前等级上限 Lv.${cat.maxLv}！需 <b style="color:#c084fc">${cat.ascGate.costCores}🔮</b> + ${cat.ascGate.costFish}🐟 突破至 Lv.${cat.ascGate.nextMaxLv}`
                  : (nextEvo ? `进化：<b style="color:#f6d38b">${nextEvo.title}</b>（Lv.${nextEvo.minLv} · ${nextEvo.costFish}🐟 ${nextEvo.costGem}💎）` : "✨ 已达最高进化形态【宇宙猫神】！")}
              </div>
              <div style="display:flex;gap:6px">
                ${cat.maxLv < 100 && cat.lv >= cat.maxLv ? `<button class="pri-btn" id="btn-ascend">🔮 突破上限</button>` : ""}
                ${nextEvo ? `<button class="gold-btn" data-care="evolve">✨ 突破进化</button>` : ""}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-title"><span>🐱 切换灵猫（${snap.cats.length}/16） & 🛡️ 快捷神装穿戴/强化</span></div>
            <div class="cat-strip" style="margin-bottom:8px">
              ${snap.cats.map((c) => `
                <div class="cat-mini ${c.id === cat.id ? "active" : ""}" data-select-cat="${c.id}">
                  <img src="../assets/pet/${c.portrait}" alt="${c.name}" />
                  <div style="color:${rarityColor(c.rarity)};font-weight:700">${c.rarity} Lv.${c.lv}</div>
                  <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.nickname}</div>
                </div>
              `).join("")}
            </div>
            <div class="list-grid">
              ${snap.gears.slice(0, 6).map((g) => `
                <div class="item-row" style="padding:7px">
                  <div>
                    <h4 style="font-size:12px;color:${rarityColor(g.template.rarity)}">[${g.template.rarity}] ${g.template.name} ${g.plus ? `+${g.plus}` : ""} ${g.equippedBy === cat.id ? "✅" : ""}</h4>
                    <p>ATK+${g.stats.atk} HP+${g.stats.hp} CRIT+${g.stats.crit}%</p>
                  </div>
                  <div style="display:flex;gap:4px">
                    <button class="sm-btn" data-equip="${g.uid}">穿</button>
                    <button class="sm-btn" data-enhance="${g.uid}">强</button>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderGacha() {
    const p = snap.pity;
    const pityCount = gachaBanner === "gear" ? p.gear : p.cat;
    const descMap = {
      cat: "🌟 灵猫召唤池：16 只元素灵猫（UR 3% / SSR 14% / SR 38%），50抽软保底、70抽硬保底必出 SSR/UR！重复自动升星！",
      gear: "⚔️ 神装锻造池：武器 / 护甲 / 饰品三槽神装，50抽软保底、70抽硬保底必出 SSR/UR 神装！",
      fish: "🐟 免费小鱼干池：纯消耗打工小鱼干（100🐟/抽，900🐟/十连），产出猫粮、经验书与强化石！",
    };
    return `
      <div class="card">
        <div class="sub-tabs">
          <button class="sub-btn ${gachaBanner === "cat" ? "active" : ""}" data-banner="cat">🌟 灵猫召唤池</button>
          <button class="sub-btn ${gachaBanner === "gear" ? "active" : ""}" data-banner="gear">⚔️ 神装锻造池</button>
          <button class="sub-btn ${gachaBanner === "fish" ? "active" : ""}" data-banner="fish">🐟 小鱼干福利池</button>
        </div>
        <p style="font-size:12px;color:#cfd8ea;margin-bottom:10px">${descMap[gachaBanner]}</p>
        ${gachaBanner !== "fish" ? `
          <div class="bar-row" style="margin-bottom:12px">
            <span class="bar-label" style="width:92px">保底进度</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (pityCount / 70) * 100)}%;background:linear-gradient(90deg,#38d9b5,#fbbf24)"></div></div>
            <span class="bar-val" style="width:60px">${pityCount}/70</span>
          </div>` : ""}
        <div style="display:flex;gap:10px">
          <button class="pri-btn" data-pull="1">${gachaBanner === "fish" ? "单抽（100🐟）" : "单抽（1🎫 或 160💎）"}</button>
          <button class="gold-btn" data-pull="10">${gachaBanner === "fish" ? "十连抽（900🐟）" : "十连必出 SR+（10🎫 或 1500💎）"}</button>
        </div>
        <div style="margin-top:14px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08)">
          <div class="card-title"><span>🌟 星尘保底兑换（当前：${snap.currencies.stardust || 0} 🌟） & 🛒 常用补给商店</span></div>
          <div class="list-grid" style="margin-bottom:8px">
            ${(snap.catalog.stardustShop || []).map((sd) => `
              <div class="item-row">
                <div><h4>${sd.icon} ${sd.name}</h4><p>${sd.desc}</p></div>
                <button class="sm-btn" data-stardust="${sd.id}">${sd.cost} 🌟</button>
              </div>
            `).join("")}
          </div>
          <div class="list-grid">
            ${snap.catalog.shop.slice(0, 6).map((it) => `
              <div class="item-row" style="padding:7px">
                <div><h4 style="font-size:12px">${it.icon} ${it.name}</h4><p>${it.desc}</p></div>
                <button class="sm-btn" data-buy="${it.id}">${it.priceFish ? `${it.priceFish}🐟` : `${it.priceGem}💎`}</button>
              </div>
            `).join("")}
          </div>
        </div>
        ${lastPulls.length ? `
          <div class="gacha-results">
            ${lastPulls.map((r, i) => `
              <div class="pull-card ${r.rarity}" style="animation-delay:${i * 45}ms">
                ${r.portrait ? `<img src="../assets/pet/${r.portrait}" />` : `<div style="font-size:34px;line-height:64px">${r.icon || "⚔️"}</div>`}
                <div style="font-size:11px;font-weight:800;color:${rarityColor(r.rarity)}">${r.rarity} ${r.isNew ? "NEW!" : r.starUp ? `★${r.stars}` : ""}</div>
                <div style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.name}</div>
              </div>
            `).join("")}
          </div>` : `<div style="margin-top:16px;text-align:center;color:#7e8ba3;font-size:12px">点击上方按钮开启星穹祈愿 ✨</div>`}
      </div>`;
  }

  function renderBattle() {
    const b = snap.battle;
    if (b) {
      const p = b.player, e = b.enemy;
      const pEl = snap.catalog.elements[p.element], eEl = snap.catalog.elements[e.element];
      return `
        <div class="card">
          <div class="card-title">
            <span>⚔️ 第 ${b.turn} 回合 · ${b.over ? (b.won ? "🎉 战斗胜利" : "😿 战斗结束") : "请选择本回合策略"}</span>
            <button class="sm-btn" id="exit-battle">返回副本列表</button>
          </div>
          <div class="arena">
            <div class="fighter">
              <img src="../assets/pet/${p.portrait}" />
              <div style="font-weight:700;margin:6px 0 4px">${pEl.icon} ${p.name}</div>
              <div class="bar-row"><span class="bar-label">HP</span><div class="bar-track"><div class="bar-fill" style="width:${(p.hp / p.maxHp) * 100}%;background:#38d9b5"></div></div><span class="bar-val">${p.hp}</span></div>
              <div class="bar-row"><span class="bar-label">灵力</span><div class="bar-track"><div class="bar-fill" style="width:${p.mp}%;background:#fbbf24"></div></div><span class="bar-val">${p.mp}</span></div>
              ${p.shield > 0 ? `<div style="font-size:11px;color:#60a5fa">🛡️ 护盾：${p.shield}</div>` : ""}
            </div>
            <div class="vs-text">VS</div>
            <div class="fighter">
              <div class="enemy-avatar">${e.icon}</div>
              <div style="font-weight:700;margin:6px 0 4px">${eEl.icon} ${e.name} (Lv.${e.lv})</div>
              <div class="bar-row"><span class="bar-label">HP</span><div class="bar-track"><div class="bar-fill" style="width:${(e.hp / e.maxHp) * 100}%;background:#fb7185"></div></div><span class="bar-val">${e.hp}</span></div>
              <div style="font-size:11px;color:#9aa6bf">累计伤害：${b.totalDamage}</div>
            </div>
          </div>
          ${!b.over ? `
            <div style="display:flex;gap:8px;justify-content:center">
              <button class="act-btn" style="flex:1" data-bact="attack">🐾 灵爪普攻<small>灵力 +30</small></button>
              <button class="act-btn" style="flex:1" data-bact="skill" ${p.mp < 35 ? "disabled" : ""}>✨ ${p.skill.name}<small>消耗 35 灵力</small></button>
              <button class="gold-btn" style="flex:1" data-bact="ult" ${p.mp < 100 ? "disabled" : ""}>💥 ${p.ult.name} (100灵力)</button>
              <button class="pri-btn" id="auto-battle">⚡ 自动战斗</button>
            </div>` : `
            <div style="display:flex;gap:10px;justify-content:center">
              <button class="pri-btn" data-start-battle="${b.mode}:${b.stageId}">再来一局</button>
              <button class="ghost-btn" id="exit-battle-2">返回副本选择</button>
            </div>`}
          <div class="battle-log">${b.logs.map((l) => `<div>${l}</div>`).join("")}</div>
        </div>`;
    }

    const ch = snap.catalog.chapters.find((c) => c.chapter === activeChapter) || snap.catalog.chapters[0];
    const cleared = new Set(snap.progress.clearedStages || []);
    return `
      <div class="card">
        <div class="sub-tabs">
          <button class="sub-btn ${battleSub === "story" ? "active" : ""}" data-bsub="story">🗺️ 主线冒险 (20关)</button>
          <button class="sub-btn ${battleSub === "daily" ? "active" : ""}" data-bsub="daily">🎁 每日资源本</button>
          <button class="sub-btn ${battleSub === "tower" ? "active" : ""}" data-bsub="tower">🗼 无尽通天猫塔</button>
          <button class="sub-btn ${battleSub === "boss" ? "active" : ""}" data-bsub="boss">👑 世界 Boss</button>
        </div>
        ${battleSub === "story" ? `
          <div class="sub-tabs">
            ${snap.catalog.chapters.map((c) => `<button class="sub-btn ${c.chapter === activeChapter ? "active" : ""}" data-chap="${c.chapter}">第${c.chapter}章·${c.name}</button>`).join("")}
          </div>
          <div class="list-grid">
            ${ch.stages.map((st) => `
              <div class="item-row">
                <div>
                  <h4>${st.icon} ${st.id} ${st.name} ${st.boss ? "👑" : ""} ${cleared.has(st.id) ? "✅" : ""}</h4>
                  <p>敌方：${st.enemy} (Lv.${st.lv}) · 奖励 ${st.fish}🐟 ${st.gem}💎</p>
                </div>
                <button class="sm-btn" data-start-battle="story:${st.id}">出战</button>
              </div>
            `).join("")}
          </div>` : ""}
        ${battleSub === "daily" ? `
          <div class="list-grid-3">
            ${snap.catalog.dailyDungeons.map((d) => {
              const used = snap.progress.dailyCleared?.[d.id] || 0;
              const cap = snap.dailyLimits?.dailyDungeon || 2;
              return `
                <div class="item-row" style="flex-direction:column;align-items:flex-start">
                  <h4>${d.icon} ${d.name}</h4>
                  <p>${d.desc}（今日 ${used}/${cap} 次）</p>
                  <button class="sm-btn" style="margin-top:6px" data-start-battle="daily:${d.id}" ${used >= cap ? "disabled" : ""}>${used >= cap ? "今日已满" : "立即挑战"}</button>
                </div>`;
            }).join("")}
          </div>` : ""}
        ${battleSub === "tower" ? `
          <div class="item-row">
            <div>
              <h4>🗼 无尽通天猫塔 · 当前第 ${snap.progress.towerFloor || 1} 层（历史最高：${snap.progress.bestTower || 0} 层）</h4>
              <p>每 5 层遭遇精英猫王，通关必掉灵猫扭蛋券 + 强化石！</p>
            </div>
            <button class="gold-btn" data-start-battle="tower:${snap.progress.towerFloor || 1}">挑战第 ${snap.progress.towerFloor || 1} 层</button>
          </div>` : ""}
        ${battleSub === "boss" ? `
          <div class="list-grid">
            ${snap.catalog.worldBosses.map((wb) => `
              <div class="item-row">
                <div>
                  <h4>${wb.icon} ${wb.name}</h4>
                  <p>${wb.desc} · 最高输出：<b>${snap.progress.bestBossDamage?.[wb.id] || 0}</b></p>
                </div>
                <button class="gold-btn" data-start-battle="boss:${wb.id}">讨伐</button>
              </div>
            `).join("")}
          </div>` : ""}
      </div>`;
  }

  function renderJobs() {
    const active = snap.activeJobs || [];
    const hasDone = active.some((j) => j.done);
    return `
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card">
          <div class="card-title">
            <span>⏱️ 进行中的打工工位（${active.length}/3）</span>
            <button class="pri-btn" id="claim-jobs" ${hasDone ? "" : "disabled"}>一键领取全部收益</button>
          </div>
          ${active.length ? `
            <div class="list-grid-3">
              ${active.map((j) => `
                <div class="item-row" style="flex-direction:column;align-items:flex-start">
                  <h4>${j.job.icon} ${j.job.name}</h4>
                  <p>打工猫：${j.catName}</p>
                  <p style="color:${j.done ? "#5ef5d3" : "#fbbf24"};font-weight:700">${j.done ? "✅ 已完成，可领薪！" : `剩余 ${j.remainingSec} 秒`}</p>
                </div>
              `).join("")}
            </div>` : `<p style="font-size:12px;color:#8e9bb4">当前无猫咪在打工，快派你的猫咪去赚小鱼干和灵晶吧！</p>`}
        </div>
        <div class="card">
          <div class="card-title"><span>💼 8 大趣味职业派遣（当前选定：${snap.activeCat.nickname} · Lv.${snap.activeCat.lv} · 体力 ${Math.round(snap.activeCat.stamina)}）</span></div>
          <div class="list-grid">
            ${snap.catalog.jobs.map((j) => `
              <div class="item-row">
                <div>
                  <h4>${j.icon} ${j.name} <small style="color:#f6d38b">Lv.${j.minLv}+</small></h4>
                  <p>${j.desc}</p>
                  <p style="color:#8efbe2">耗时 ${j.durSec}s · 耗体 ${j.staminaCost} · 产 ${j.fish}🐟 ${j.gem}💎${j.stone ? ` ${j.stone}💠` : ""}</p>
                </div>
                <button class="sm-btn" data-start-job="${j.id}">派遣</button>
              </div>
            `).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderGear() {
    const cat = snap.activeCat;
    return `
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card">
          <div class="card-title"><span>🛡️ 装备仓库与强化（当前为 ${cat.nickname} 穿戴）</span></div>
          <div class="list-grid">
            ${snap.gears.map((g) => `
              <div class="item-row">
                <div>
                  <h4 style="color:${rarityColor(g.template.rarity)}">[${g.template.rarity}] ${g.template.name} ${g.plus ? `+${g.plus}` : ""} ${g.equippedBy === cat.id ? "✅已穿戴" : ""}</h4>
                  <p>HP+${g.stats.hp} ATK+${g.stats.atk} DEF+${g.stats.def} SPD+${g.stats.spd} CRIT+${g.stats.crit}%</p>
                </div>
                <div style="display:flex;gap:5px">
                  <button class="sm-btn" data-equip="${g.uid}">穿戴</button>
                  <button class="sm-btn" data-enhance="${g.uid}">强化</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>🛒 灵猫集市商店</span></div>
          <div class="list-grid">
            ${snap.catalog.shop.map((it) => `
              <div class="item-row">
                <div>
                  <h4>${it.icon} ${it.name}</h4>
                  <p>${it.desc}</p>
                </div>
                <button class="sm-btn" data-buy="${it.id}">${it.priceFish ? `${it.priceFish}🐟` : `${it.priceGem}💎`}</button>
              </div>
            `).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderCodex() {
    const owned = new Set(snap.cats.map((c) => c.id));
    const actPts = snap.progress.dailyActivity || 0;
    const curDay = snap.progress.checkInDay || 0;
    return `
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card">
          <div class="card-title">
            <span>📅 7 日连续签到（第 7 天必送 SSR 灵猫 + 5🎫）</span>
            <button class="gold-btn" id="btn-checkin" ${snap.checkedInToday ? "disabled" : ""}>${snap.checkedInToday ? "✅ 今日已签" : `领取第 ${(curDay % 7) + 1} 天奖励`}</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:10px">
            ${(snap.catalog.checkInRewards || []).map((r) => `
              <div class="item-row" style="flex-direction:column;padding:6px;text-align:center;border-color:${r.day <= curDay ? "#38d9b5" : "rgba(255,255,255,0.1)"};opacity:${r.day <= curDay ? 0.65 : 1}">
                <b style="font-size:11px;color:#f6d38b">Day ${r.day}</b>
                <span style="font-size:10px;color:#cfd8ea">${r.label}</span>
              </div>
            `).join("")}
          </div>
          <div class="card-title"><span>🔥 今日活跃度宝箱（当前：${actPts}/100）</span></div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px">
            ${(snap.catalog.activityChests || []).map((ch) => {
              const claimed = !!snap.progress.activityClaimed?.[ch.pts];
              return `
                <div class="item-row" style="flex-direction:column;align-items:center;text-align:center">
                  <h4>${ch.label}</h4>
                  <p>${ch.fish}🐟 ${ch.gem}💎${ch.cores ? ` ${ch.cores}🔮` : ""}${ch.tickets ? ` ${ch.tickets}🎫` : ""}</p>
                  <button class="sm-btn" style="margin-top:4px" data-act-chest="${ch.pts}" ${claimed || actPts < ch.pts ? "disabled" : ""}>${claimed ? "已领" : "开启"}</button>
                </div>`;
            }).join("")}
          </div>
          <div style="display:flex;gap:8px;align-items:center;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08)">
            <span style="font-size:12px;color:#f6d38b;font-weight:700">🎁 官方礼包兑换：</span>
            <input id="gift-input" placeholder="输入礼包码（如 LINGYU666 / CAT2026）" style="flex:1;padding:6px 10px;border-radius:8px;border:1px solid rgba(232,199,130,0.35);background:rgba(8,12,20,0.85);color:#eef2ff;font-size:12px" />
            <button class="pri-btn" id="btn-redeem" type="button">兑换</button>
          </div>
        </div>
        <div class="card">
          <div class="card-title">
            <span>⚡ 灵驭人猫共振里程碑（累计控电脑 ${snap.progress.totalVoiceCount || 0} 次 · 打工收益永久 +${snap.voiceJobBonusPct || 0}%）</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">
            ${(snap.milestones || []).map((m) => `
              <div class="item-row" style="flex-direction:column;text-align:center;padding:8px">
                <b style="font-size:11px;color:#5ef5d3">${m.title}</b>
                <p>${m.count} 次 · 打工+${m.jobBonusPct}%</p>
                <p style="color:#f6d38b">${m.rewardTickets}🎫 ${m.rewardCores}🔮</p>
                <button class="sm-btn" style="margin-top:4px" data-milestone="${m.count}" ${m.claimed || !m.unlocked ? "disabled" : ""}>${m.claimed ? "已领" : m.unlocked ? "领取" : "未达"}</button>
              </div>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>🎯 每日任务（免费赚灵晶、活跃度与扭蛋券）</span></div>
          <div class="list-grid">
            ${snap.quests.map((q) => `
              <div class="item-row">
                <div>
                  <h4>${q.name} (${q.progress}/${q.target})</h4>
                  <p>${q.desc} · 奖 ${q.rewardFish}🐟 ${q.rewardGem}💎${q.rewardTicket ? ` ${q.rewardTicket}🎫` : ""}</p>
                </div>
                <button class="sm-btn" data-quest="${q.id}" ${q.claimed || q.progress < q.target ? "disabled" : ""}>${q.claimed ? "已领取" : "领取"}</button>
              </div>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>✨ 灵猫羁绊光环（收集即永久生效）</span></div>
          <div class="list-grid-3">
            ${snap.synergies.map((s) => `
              <div class="item-row" style="flex-direction:column;align-items:flex-start;opacity:${s.unlocked ? 1 : 0.55}">
                <h4>${s.unlocked ? "✨" : "🔒"} ${s.name}</h4>
                <p>${s.desc}</p>
              </div>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>📖 全灵猫图鉴（已收集 ${owned.size}/${snap.catalog.cats.length}）</span></div>
          <div class="list-grid-3">
            ${snap.catalog.cats.map((c) => `
              <div class="item-row" style="opacity:${owned.has(c.id) ? 1 : 0.45}">
                <div>
                  <h4 style="color:${rarityColor(c.rarity)}">[${c.rarity}] ${c.name}</h4>
                  <p>${snap.catalog.elements[c.element].icon} ${c.ult.name}</p>
                </div>
                <span style="font-size:11px">${owned.has(c.id) ? "✅" : "未获得"}</span>
              </div>
            `).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderRoguelike() {
    const rl = snap.roguelike || {};
    const sq = rl.squad || {};
    const chapters = rl.chapters || [];
    const chestTiers = rl.chestTiers || [];
    const heroList = rl.heroList || [];
    const lootBag = rl.lootBag || [];
    const maxIdx = rl.maxStageIdx || 1;
    const totalChests = sq.totalChests || 0;
    const curCh = rl.chapter || 1;
    const curSt = rl.stage || 1;
    if (!rlChap || rlChap < 1 || rlChap > 7) rlChap = curCh;

    const achReady = (rl.achievements || []).filter((a) => a.unlocked && !a.claimed).length;
    const subBar = `
      <div class="sub-tabs" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="sub-btn ${rlSub === "map" ? "active" : ""}" data-rlsub="map">🗺️ 7×12 章节选图</button>
          <button class="sub-btn ${rlSub === "chests" ? "active" : ""}" data-rlsub="chests" style="${totalChests > 0 ? "border-color:#fbbf24;color:#fde047" : ""}">🎁 宝箱锻造 (${totalChests})</button>
          <button class="sub-btn ${rlSub === "heroes" ? "active" : ""}" data-rlsub="heroes">🐱 6大猫猫职业</button>
          <button class="sub-btn ${rlSub === "ach" ? "active" : ""}" data-rlsub="ach" style="${achReady > 0 ? "border-color:#5ef5d3;color:#5ef5d3" : ""}">🏆 成就${achReady > 0 ? `(${achReady})` : ""}</button>
          <button class="gold-btn" id="btn-open-runes-win" style="padding:4px 10px;font-size:11px">✨ 独立星穹符文窗 (${rl.chips || 0}🧩)</button>
        </div>
        <div style="display:flex;gap:5px">
          <button class="${rl.autoAdvance ? "gold-btn" : "sm-btn"}" id="btn-rl-auto" style="padding:4px 9px;font-size:11px">${rl.autoAdvance ? "🚀 自动推关" : "🔁 刷当前关"}</button>
          <button class="${rl.playMode === "endless" ? "gold-btn" : "sm-btn"}" id="btn-rl-endless" style="padding:4px 9px;font-size:11px">♾️ 无尽 Lv.${rl.endlessWave || 1}</button>
          <button class="sm-btn" id="btn-rl-offline" style="padding:4px 9px;font-size:11px">🌙 离线</button>
          <button class="sm-btn" id="btn-rl-mode" style="padding:4px 9px;font-size:11px">${rl.overlayMode === "single" ? "切战带" : "切单猫"}</button>
        </div>
      </div>`;

    // --- SUB 1: 7x12 Chapter & Stage Picker ---
    if (rlSub === "map") {
      const chObj = chapters[rlChap - 1] || chapters[0] || { id: 1, name: "霓虹夜市", icon: "🌃", bonus: "", boss: "", accent: "#38d9b5" };
      const stagesHtml = Array.from({ length: 12 }, (_, i) => {
        const st = i + 1;
        const idx = (rlChap - 1) * 12 + st;
        const unlocked = idx <= maxIdx;
        const cleared = idx < maxIdx;
        const isCurrent = rl.playMode !== "endless" && curCh === rlChap && curSt === st;
        const isBoss = st === 12;
        const isElite = st === 4 || st === 8;
        const tag = isBoss ? "👑 Boss" : isElite ? "⚡ 精英" : "⚔️ 普通";
        const unlockHint = isBoss && rlChap === 1 ? "解锁影刃" : isBoss && rlChap === 2 ? "解锁猎手" : isBoss && rlChap === 3 ? "解锁焚天" : "";
        const recDps = Math.round(145 * Math.pow(1.176, Math.max(0, idx - 1)) * (isBoss ? 1.55 : isElite ? 1.2 : 1.0));
        const ratio = (sq.dps || 120) / Math.max(1, recDps);
        const diffDot = !unlocked ? "" : ratio >= 1.05 ? "🟢稳过" : ratio >= 0.72 ? "🟡苦战" : "🔴极险";
        return `
          <button class="item-row" data-select-stage="${rlChap}-${st}" ${unlocked ? "" : "disabled"}
            style="flex-direction:column;align-items:flex-start;gap:3px;padding:8px 10px;cursor:${unlocked ? "pointer" : "not-allowed"};
            border-color:${isCurrent ? chObj.accent : isBoss ? "rgba(251,191,36,0.45)" : "rgba(255,255,255,0.1)"};
            background:${isCurrent ? "rgba(56,217,181,0.14)" : "rgba(255,255,255,0.03)"};opacity:${unlocked ? 1 : 0.42};text-align:left">
            <div style="width:100%;display:flex;justify-content:space-between;align-items:center">
              <b style="font-size:13px;color:${isCurrent ? "#5ef5d3" : isBoss ? "#fde047" : "#eef2ff"}">${rlChap}-${st}</b>
              <span style="font-size:10px;color:${isBoss ? "#fbbf24" : isElite ? "#c084fc" : "#94a3b8"}">${tag} ${diffDot}</span>
            </div>
            <div style="font-size:10px;color:#94a3b8">推荐DPS ${formatNum(recDps)}${unlockHint ? ` · <span style="color:#5ef5d3">${unlockHint}</span>` : ""}</div>
            <div style="font-size:10.5px;color:#a7b4cc">
              ${isCurrent ? "🎯 挂机刷宝中" : cleared ? "✅ 已通(可刷)" : unlocked ? "🚀 点击挑战" : "🔒 未解锁"}
            </div>
          </button>`;
      }).join("");

      return `
        <div class="card">
          ${subBar}
          <div style="font-size:12px;color:#cfd8ea;margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
            <span>最高解锁 <b>${Math.ceil(maxIdx / 12)}-${((maxIdx - 1) % 12) + 1}</b> · 小队 DPS <b style="color:#f6d38b">${formatNum(sq.dps || 120)}</b> · 血量 <b style="color:#4ade80">${formatNum(sq.totalHp || 1350)}</b> · 减伤 <b>${Math.round((sq.dmgReduction || 0) * 100)}%</b> · 回复 <b>+${formatNum(sq.healPerSec || 25)}/s</b></span>
            <span style="color:#5ef5d3">🎁 宝箱保底 <b>${rl.chestPity || 0}/18</b> · 🔥 今日双倍爆率剩余 <b>${rl.dailyBonusLeft ?? 5}/5</b> 关</span>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px">
            ${chapters.map((c) => {
              const chUnlocked = (c.id - 1) * 12 + 1 <= maxIdx;
              const active = rlChap === c.id;
              return `<button class="sub-btn ${active ? "active" : ""}" data-rlchap="${c.id}" style="font-size:11px;padding:5px 9px;opacity:${chUnlocked ? 1 : 0.5};border-color:${active ? c.accent : ""}">
                ${c.icon} 第${c.id}章·${c.name}${chUnlocked ? "" : "🔒"}
              </button>`;
            }).join("")}
          </div>
          <div style="background:linear-gradient(135deg,${chObj.bg1},${chObj.bg2});border:1px solid ${chObj.accent}55;border-radius:10px;padding:9px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center">
            <div>
              <b style="color:${chObj.accent};font-size:13px">${chObj.icon} 第 ${chObj.id} 章：${chObj.name}</b>
              <div style="font-size:11px;color:#cfd8ea;margin-top:2px">章节加成：<b>${chObj.bonus}</b> · 守关 Boss：<b>${chObj.boss}</b></div>
            </div>
            <span style="font-size:11px;color:#fde047">🎁 过关随机掉宝箱 · 12关必掉高阶箱</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">
            ${stagesHtml}
          </div>
        </div>`;
    }

    // --- SUB 2: 5-Tier Chests & AAA Diablo-Grade Visual Split Backpack (120 Slots, 7 Body Parts, Live Stat Delta!) ---
    if (rlSub === "chests") {
      const equippedMap = {};
      for (const h of heroList) {
        for (const uid of Object.values(h.gear || {})) {
          if (uid) equippedMap[uid] = h;
        }
      }
      const unlockedHeroes = heroList.filter((h) => h.unlocked);
      if (!unlockedHeroes.some((h) => h.id === selectedHeroId) && unlockedHeroes.length) {
        selectedHeroId = unlockedHeroes[0].id;
      }
      const curHero = heroList.find((h) => h.id === selectedHeroId) || unlockedHeroes[0];
      const gearSlots = rl.gearSlots || [
        { slot: "weapon", label: "武器", icon: "⚔️" },
        { slot: "helm", label: "头盔", icon: "🪖" },
        { slot: "armor", label: "胸甲", icon: "🛡️" },
        { slot: "gloves", label: "护手", icon: "🧤" },
        { slot: "boots", label: "战靴", icon: "👢" },
        { slot: "ring", label: "戒指", icon: "💍" },
        { slot: "amulet", label: "项链", icon: "📿" },
      ];
      const slotMap = Object.fromEntries(gearSlots.map((s) => [s.slot, s]));
      const bagByUid = Object.fromEntries(lootBag.map((g) => [g.uid, g]));

      let filtered = lootBag.filter((g) => {
        if (bagSlotFilter !== "all" && g.slot !== bagSlotFilter) return false;
        if ((g.rarityIdx || 0) < bagMinRarity) return false;
        return true;
      });
      filtered.sort((a, b) => {
        if (bagSort === "rarity") return (b.rarityIdx || 0) - (a.rarityIdx || 0) || (b.score || 0) - (a.score || 0);
        if (bagSort === "ilv") return (b.ilv || 0) - (a.ilv || 0) || (b.score || 0) - (a.score || 0);
        if (bagSort === "plus") return (b.plus || 0) - (a.plus || 0) || (b.score || 0) - (a.score || 0);
        return (b.score || 0) - (a.score || 0);
      });

      const inspectGear = (selectedGearUid && bagByUid[selectedGearUid]) || filtered[0] || lootBag[0] || null;
      if (inspectGear) selectedGearUid = inspectGear.uid;
      const curSlotGear = inspectGear && curHero ? bagByUid[curHero.gear?.[inspectGear.slot]] : null;
      const fmtDelta = (val, base) => {
        const d = (val || 0) - (base || 0);
        if (d > 0) return `<span style="color:#4ade80">+${d}▲</span>`;
        if (d < 0) return `<span style="color:#fb7185">${d}▼</span>`;
        return `<span style="color:#94a3b8">±0</span>`;
      };

      return `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div class="card" style="padding:10px 12px">
            ${subBar}
            <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:7px">
              ${chestTiers.map((t) => {
                const cnt = rl.chests?.[t.id] || 0;
                return `
                  <div class="item-row" style="flex-direction:column;align-items:center;text-align:center;gap:4px;padding:7px 5px;border-color:${cnt > 0 ? t.color : "rgba(255,255,255,0.08)"}">
                    <div style="font-size:20px">${t.icon} <b style="font-size:11px;color:${t.color}">${t.name}</b></div>
                    <div style="font-size:11px;color:#eef2ff">库存 <b>${cnt}</b></div>
                    <div style="display:flex;gap:4px">
                      <button class="sm-btn" data-open-chest="${t.id}:1" ${cnt < 1 ? "disabled" : ""}>开1</button>
                      <button class="gold-btn" style="padding:2px 7px;font-size:10px" data-open-chest="${t.id}:10" ${cnt < 1 ? "disabled" : ""}>连开</button>
                    </div>
                  </div>`;
              }).join("")}
            </div>
            ${lastOpenedGear.length ? `
              <div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:rgba(56,217,181,0.08);border:1px solid rgba(56,217,181,0.35);font-size:11.5px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                <b style="color:#fde047">✨ 刚开出：</b>
                ${lastOpenedGear.slice(0, 5).map((g) => `
                  <button class="sm-btn" data-inspect-gear="${g.uid}" style="border-color:${g.rarityColor};color:${g.rarityColor};padding:2px 7px">
                    ${slotMap[g.slot]?.icon || "⚔️"}[${g.rarityName}]${g.name}
                  </button>`).join("")}
              </div>` : ""}
          </div>

          <div class="card" style="padding:10px 12px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
                <b style="font-size:12px;color:#f6d38b">🎒 神装背包 (${lootBag.length}/120)</b>
                <span style="font-size:11px;color:#94a3b8">目标：</span>
                ${unlockedHeroes.map((h) => `
                  <button class="sub-btn ${selectedHeroId === h.id ? "active" : ""}" data-pick-hero="${h.id}" style="padding:2px 7px;font-size:11px">${h.roleIcon}${h.name.split("·")[1] || h.name}</button>
                `).join("")}
              </div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                <button class="gold-btn" style="padding:3px 8px;font-size:11px" id="btn-rl-auto-squad">⚡ 全队一键最强</button>
                <button class="sm-btn" id="btn-rl-dismantle">♻️ 拆普通~精良</button>
                <button class="sm-btn" id="btn-rl-dismantle-epic">♻️ 拆普通~史诗</button>
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:5px;margin-bottom:8px">
              <div style="display:flex;gap:4px;flex-wrap:wrap">
                <button class="sub-btn ${bagSlotFilter === "all" ? "active" : ""}" data-bag-slot="all" style="padding:2px 7px;font-size:10.5px">全部</button>
                ${gearSlots.map((s) => `
                  <button class="sub-btn ${bagSlotFilter === s.slot ? "active" : ""}" data-bag-slot="${s.slot}" style="padding:2px 6px;font-size:10.5px">${s.icon}${s.label}</button>
                `).join("")}
              </div>
              <div style="display:flex;gap:4px">
                <button class="sub-btn ${bagMinRarity === 0 ? "active" : ""}" data-bag-rar="0" style="padding:2px 6px;font-size:10px">全品级</button>
                <button class="sub-btn ${bagMinRarity === 3 ? "active" : ""}" data-bag-rar="3" style="padding:2px 6px;font-size:10px;color:#c084fc">史诗+</button>
                <button class="sub-btn ${bagMinRarity === 4 ? "active" : ""}" data-bag-rar="4" style="padding:2px 6px;font-size:10px;color:#fbbf24">传说+</button>
                <button class="sub-btn ${bagSort === "score" ? "active" : ""}" data-bag-sort="score" style="padding:2px 6px;font-size:10px">评分↓</button>
                <button class="sub-btn ${bagSort === "ilv" ? "active" : ""}" data-bag-sort="ilv" style="padding:2px 6px;font-size:10px">装等↓</button>
              </div>
            </div>

            <div class="grid-2" style="grid-template-columns:1.3fr 1fr;gap:10px;align-items:start">
              <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;max-height:285px;overflow-y:auto;padding-right:3px">
                ${filtered.length ? filtered.map((g) => {
                  const wornBy = equippedMap[g.uid];
                  const isSel = inspectGear?.uid === g.uid;
                  const sInfo = slotMap[g.slot] || { icon: "⚔️", label: g.slot };
                  const curInSlot = curHero ? bagByUid[curHero.gear?.[g.slot]] : null;
                  const isUpgrade = !wornBy && (!curInSlot || (g.score || 0) > (curInSlot.score || 0));
                  return `
                    <div data-inspect-gear="${g.uid}"
                      style="position:relative;height:66px;border-radius:10px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;
                      background:radial-gradient(circle at 50% 35%, ${g.rarityColor}26, rgba(10,14,26,0.92));
                      border:${isSel ? "2px solid #ffffff" : `1.5px solid ${g.rarityColor}aa`};
                      box-shadow:${isSel ? `0 0 14px ${g.rarityColor}` : "none"}">
                      <span style="font-size:21px;line-height:1">${sInfo.icon}</span>
                      <span style="font-size:9.5px;color:${g.rarityColor};font-weight:700;margin-top:2px;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${g.rarityName}·${g.ilv}</span>
                      ${g.plus ? `<span style="position:absolute;top:2px;right:4px;font-size:9.5px;font-weight:800;color:#fde047">+${g.plus}</span>` : ""}
                      ${g.locked ? `<span style="position:absolute;top:2px;left:3px;font-size:9px">🔒</span>` : ""}
                      ${wornBy ? `<span style="position:absolute;bottom:2px;left:3px;font-size:8.5px;background:#38d9b5;color:#06121b;padding:0 3px;border-radius:3px;font-weight:800">穿</span>` : ""}
                      ${isUpgrade ? `<span style="position:absolute;bottom:2px;right:3px;font-size:10px;color:#4ade80;font-weight:900">▲</span>` : ""}
                    </div>`;
                }).join("") : `<div style="grid-column:1/-1;text-align:center;padding:30px 0;color:#94a3b8;font-size:12px">当前筛选无装备，请开宝箱或切换筛选条件~</div>`}
              </div>

              ${inspectGear ? (() => {
                const sInfo = slotMap[inspectGear.slot] || { icon: "⚔️", label: inspectGear.slot };
                const wornBy = equippedMap[inspectGear.uid];
                const pMult = 1 + (inspectGear.plus || 0) * 0.12;
                const effAtk = Math.round((inspectGear.atk || 0) * pMult);
                const effHp = Math.round((inspectGear.hp || 0) * pMult);
                const effDef = Math.round((inspectGear.def || 0) * pMult);
                const cMult = curSlotGear ? (1 + (curSlotGear.plus || 0) * 0.12) : 1;
                const curAtk = curSlotGear ? Math.round((curSlotGear.atk || 0) * cMult) : 0;
                const curHp = curSlotGear ? Math.round((curSlotGear.hp || 0) * cMult) : 0;
                const curDef = curSlotGear ? Math.round((curSlotGear.def || 0) * cMult) : 0;
                return `
                  <div style="background:rgba(8,12,24,0.92);border:1.5px solid ${inspectGear.rarityColor};border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:7px">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start">
                      <div>
                        <div style="font-size:14px;font-weight:800;color:${inspectGear.rarityColor}">${sInfo.icon} [${inspectGear.rarityName}] ${inspectGear.name}${inspectGear.plus ? ` +${inspectGear.plus}` : ""}</div>
                        <div style="font-size:11px;color:#94a3b8">部位：${sInfo.label} · 装等 iLv.${inspectGear.ilv} · 评分 <b style="color:#fde047">${inspectGear.score || 0}</b> ${curSlotGear && curSlotGear.uid !== inspectGear.uid ? fmtDelta(inspectGear.score, curSlotGear.score) : ""}</div>
                      </div>
                      <button class="sm-btn" data-lock-gear="${inspectGear.uid}" style="padding:2px 6px">${inspectGear.locked ? "🔒已锁" : "🔓未锁"}</button>
                    </div>
                    <div style="background:rgba(255,255,255,0.03);border-radius:8px;padding:7px;font-size:11.5px;display:grid;grid-template-columns:1fr;gap:3px">
                      <div>⚔️ 攻击：<b>+${effAtk}</b> ${curSlotGear && curSlotGear.uid !== inspectGear.uid ? fmtDelta(effAtk, curAtk) : ""}</div>
                      <div>❤️ 生命：<b>+${effHp}</b> ${curSlotGear && curSlotGear.uid !== inspectGear.uid ? fmtDelta(effHp, curHp) : ""}</div>
                      <div>🛡️ 防御：<b>+${effDef}</b> ${curSlotGear && curSlotGear.uid !== inspectGear.uid ? fmtDelta(effDef, curDef) : ""}</div>
                    </div>
                    <div style="font-size:11px;color:#93c5fd;line-height:1.45">
                      <b style="color:#f6d38b">随机词条：</b><br/>
                      ${(inspectGear.affixes || []).map((a) => `• ${a.name} <b>+${a.val}${a.unit}</b>`).join("<br/>")}
                    </div>
                    ${wornBy ? `<div style="font-size:11px;color:#5ef5d3">当前穿戴：${wornBy.roleIcon} ${wornBy.name}</div>` : ""}
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:2px">
                      ${wornBy ? `<button class="sm-btn" style="padding:5px;border-color:#5ef5d3;color:#5ef5d3" data-unequip-hero-gear="${inspectGear.uid}">🔓 卸下装备</button>` : `<button class="gold-btn" style="padding:5px" data-equip-hero-gear="${inspectGear.uid}">⚔️ 穿戴给${curHero?.name?.split("·")[1] || ""}</button>`}
                      <button class="sm-btn" style="padding:5px" data-enhance-hero-gear="${inspectGear.uid}" ${(inspectGear.plus || 0) >= 15 ? "disabled" : ""}>🔨 强化 (+${(inspectGear.plus || 0) + 1})</button>
                      <button class="sm-btn" style="padding:5px" data-reforge-hero-gear="${inspectGear.uid}">🎲 洗练词条</button>
                      <button class="sm-btn" style="padding:5px;color:#fb7185;border-color:rgba(251,113,133,0.4)" data-dismantle-single="${inspectGear.uid}" ${inspectGear.locked || wornBy ? "disabled" : ""}>♻️ 分解单件</button>
                    </div>
                  </div>`;
              })() : `<div style="padding:20px;color:#94a3b8;font-size:12px">点选左侧装备查看对比详情</div>`}
            </div>
          </div>
        </div>`;
    }

    // --- SUB 3: 6 Distinct Cyber-Cat Hero Classes & Full 7-Slot Body Inspector ---
    if (rlSub === "heroes") {
      const curHero = heroList.find((h) => h.id === selectedHeroId) || heroList[0];
      const st = curHero?.stats || {};
      const bagByUid = Object.fromEntries(lootBag.map((g) => [g.uid, g]));
      const gearSlots = rl.gearSlots || [
        { slot: "weapon", label: "武器", icon: "⚔️" },
        { slot: "helm", label: "头盔", icon: "🪖" },
        { slot: "armor", label: "胸甲", icon: "🛡️" },
        { slot: "gloves", label: "护手", icon: "🧤" },
        { slot: "boots", label: "战靴", icon: "👢" },
        { slot: "ring", label: "戒指", icon: "💍" },
        { slot: "amulet", label: "项链", icon: "📿" },
      ];
      return `
        <div class="card">
          ${subBar}
          <div style="font-size:11px;color:#5ef5d3;margin-bottom:8px;display:flex;justify-content:space-between">
            <span>✨ 灵猫殿堂共振加成：当前养成灵猫为全队提供 <b>+${sq.sanctuaryBoostPct || 0}%</b> 永久基础属性</span>
            <span style="color:#f6d38b">穿齐 4 件 / 7 件高阶装激活强力套装共鸣！</span>
          </div>
          <div class="grid-2" style="grid-template-columns:1.05fr 1.15fr;gap:12px">
            <div>
              <div class="card-title"><span>🐱 6 大赛博猫猫职业（最多 3 人出战）</span></div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
                ${heroList.map((h) => `
                  <div class="item-row" data-pick-hero="${h.id}"
                    style="flex-direction:column;align-items:center;text-align:center;gap:4px;padding:8px;cursor:pointer;
                    border-color:${selectedHeroId === h.id ? "#38d9b5" : h.inSquad ? "rgba(251,191,36,0.5)" : "rgba(255,255,255,0.08)"};
                    opacity:${h.unlocked ? 1 : 0.48}">
                    <img src="../assets/pet/${h.sprite}" alt="${h.name}" style="width:66px;height:66px;object-fit:contain;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.45))" />
                    <b style="font-size:12px;color:${h.unlocked ? "#eef2ff" : "#94a3b8"}">${h.roleIcon} ${h.name.split("·")[1] || h.name}</b>
                    <span style="font-size:10px;color:${h.inSquad ? "#5ef5d3" : "#f6d38b"}">${h.unlocked ? (h.inSquad ? "✅ 出战中" : `Lv.${h.lv} ${h.role}`) : `🔒 ${h.unlockAt}解锁`}</span>
                  </div>
                `).join("")}
              </div>
            </div>

            ${curHero ? `
              <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(56,217,181,0.3);border-radius:12px;padding:11px">
                <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px">
                  <img src="../assets/pet/${curHero.sprite}" alt="${curHero.name}" style="width:74px;height:74px;object-fit:contain;background:rgba(0,0,0,0.25);border-radius:10px;padding:4px" />
                  <div style="flex:1">
                    <div style="font-size:14px;font-weight:800;color:#f6d38b">${curHero.roleIcon} ${curHero.name}</div>
                    <div style="font-size:11px;color:#5ef5d3;margin:2px 0">职业：${curHero.role} · Lv.${curHero.lv} · 战力 ⚔️ ${st.power || 0}</div>
                    <div style="font-size:10.5px;color:#cfd8ea">技能【${curHero.skillName}】：${curHero.skillDesc}</div>
                    ${st.setResonance ? `<div style="font-size:10.5px;color:#fde047;margin-top:2px">✨ ${st.setResonance}</div>` : ""}
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:8px">
                  <div class="stat-box">❤️ 生命 <b>${formatNum(st.hp || 0)}</b></div>
                  <div class="stat-box">⚔️ 攻击 <b>${formatNum(st.atk || 0)}</b></div>
                  <div class="stat-box">🛡️ 防御 <b>${formatNum(st.def || 0)}</b></div>
                  <div class="stat-box">⚡ 速度 <b>${st.spd || 0}</b></div>
                  <div class="stat-box">💥 暴击 <b>${st.crit || 0}%</b></div>
                  <div class="stat-box">🔥 爆伤 <b>${st.cdmg || 150}%</b></div>
                </div>
                <div style="font-size:11px;color:#f6d38b;font-weight:700;margin-bottom:5px;display:flex;justify-content:space-between;align-items:center">
                  <span>全身 7 部位神装：</span>
                  <button class="sm-btn" id="btn-rl-auto-equip" ${curHero.unlocked ? "" : "disabled"}>⚡ 一键全身最强</button>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:8px">
                  ${gearSlots.map((s) => {
                    const g = bagByUid[curHero.gear?.[s.slot]];
                    return `<div class="item-row" style="padding:4px 7px;border-color:${g ? g.rarityColor : "rgba(255,255,255,0.08)"};cursor:pointer" data-jump-slot="${s.slot}">
                      <span style="font-size:10.5px;color:#a7b4cc">${s.icon}${s.label}</span>
                      <span style="font-size:10px;color:${g ? g.rarityColor : "#64748b"};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:112px">${g ? `[${g.rarityName}]${g.name}${g.plus ? `+${g.plus}` : ""}` : "空槽位"}</span>
                    </div>`;
                  }).join("")}
                </div>
                <button class="${curHero.inSquad ? "sm-btn" : "gold-btn"}" style="width:100%;padding:6px" data-toggle-hero-squad="${curHero.id}" ${curHero.unlocked ? "" : "disabled"}>
                  ${!curHero.unlocked ? `🔒 通关 ${curHero.unlockAt} 解锁该职业` : curHero.inSquad ? "移出任务栏出战阵容" : "⚔️ 派遣至任务栏 3 人小队"}
                </button>
              </div>` : ""}
          </div>
        </div>`;
    }

    // --- SUB 4: Achievements & Stats Hall ---
    const achs = rl.achievements || [];
    return `
      <div class="card">
        ${subBar}
        <div class="card-title">
          <span>🏆 赛博猫域成就里程碑（累计击杀 ${rl.totalKills || 0} · 已开箱 ${rl.chestsOpened || 0} · 最高强化 +${rl.maxGearPlus || 0}）</span>
          <button class="sm-btn" id="btn-rl-reset-run">🔄 转生领芯片</button>
        </div>
        <div class="list-grid">
          ${achs.map((a) => `
            <div class="item-row" style="border-color:${a.unlocked && !a.claimed ? "#38d9b5" : "rgba(255,255,255,0.08)"}">
              <div>
                <h4 style="color:${a.claimed ? "#94a3b8" : a.unlocked ? "#fde047" : "#eef2ff"}">${a.claimed ? "✅" : a.unlocked ? "🏆" : "🔒"} ${a.name}</h4>
                <p>${a.desc} · 奖励：<b>+${a.gem}💎 +${a.chips}🧩</b></p>
              </div>
              <button class="${a.unlocked && !a.claimed ? "gold-btn" : "sm-btn"}" data-claim-ach="${a.id}" ${a.claimed || !a.unlocked ? "disabled" : ""}>${a.claimed ? "已领取" : a.unlocked ? "领取" : "未达成"}</button>
            </div>
          `).join("")}
        </div>
      </div>`;
  }

  function renderWelfare() {
    return `${renderCodex()}<div style="margin-top:12px">${renderJobs()}</div>`;
  }

  function render() {
    if (!snap) return;
    renderHeader();
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    const views = { roguelike: renderRoguelike, care: renderCare, gacha: renderGacha, welfare: renderWelfare, battle: renderBattle, jobs: renderWelfare, gear: renderCare, codex: renderWelfare };
    $("content").innerHTML = (views[tab] || renderRoguelike)();
    bindEvents();
  }

  function bindEvents() {
    document.querySelectorAll("[data-care]").forEach((el) => {
      el.onclick = () => call("pet:care", el.dataset.care, el.dataset.item || "");
    });
    document.querySelectorAll("[data-select-cat]").forEach((el) => {
      el.onclick = () => call("pet:selectCat", el.dataset.selectCat);
    });
    document.querySelectorAll("[data-banner]").forEach((el) => {
      el.onclick = () => { gachaBanner = el.dataset.banner; lastPulls = []; render(); };
    });
    document.querySelectorAll("[data-pull]").forEach((el) => {
      el.onclick = async () => {
        const res = await call("pet:pullGacha", gachaBanner, Number(el.dataset.pull));
        if (res?.results) { lastPulls = res.results; render(); }
      };
    });
    document.querySelectorAll("[data-bsub]").forEach((el) => {
      el.onclick = () => { battleSub = el.dataset.bsub; render(); };
    });
    document.querySelectorAll("[data-chap]").forEach((el) => {
      el.onclick = () => { activeChapter = Number(el.dataset.chap); render(); };
    });
    document.querySelectorAll("[data-start-battle]").forEach((el) => {
      el.onclick = () => {
        clearInterval(autoTimer);
        const [mode, stageId] = el.dataset.startBattle.split(":");
        call("pet:startBattle", { mode, stageId });
      };
    });
    document.querySelectorAll("[data-bact]").forEach((el) => {
      el.onclick = () => call("pet:battleAction", el.dataset.bact);
    });
    const autoBtn = $("auto-battle");
    if (autoBtn) {
      autoBtn.onclick = () => {
        clearInterval(autoTimer);
        autoTimer = setInterval(async () => {
          if (!snap?.battle || snap.battle.over) { clearInterval(autoTimer); return; }
          await call("pet:battleAction", "auto");
        }, 380);
      };
    }
    const exitBattle = () => { clearInterval(autoTimer); if (snap) snap.battle = null; render(); };
    if ($("exit-battle")) $("exit-battle").onclick = exitBattle;
    if ($("exit-battle-2")) $("exit-battle-2").onclick = exitBattle;

    document.querySelectorAll("[data-start-job]").forEach((el) => {
      el.onclick = () => call("pet:startJob", el.dataset.startJob);
    });
    if ($("claim-jobs")) {
      $("claim-jobs").onclick = async () => {
        const res = await call("pet:claimJobs");
        if (res?.logs?.length) toast(res.logs[0]);
      };
    }
    document.querySelectorAll("[data-equip]").forEach((el) => {
      el.onclick = () => call("pet:equipGear", snap.activeCatId, el.dataset.equip);
    });
    document.querySelectorAll("[data-enhance]").forEach((el) => {
      el.onclick = () => call("pet:enhanceGear", el.dataset.enhance);
    });
    document.querySelectorAll("[data-buy]").forEach((el) => {
      el.onclick = () => call("pet:buyItem", el.dataset.buy, 1);
    });
    document.querySelectorAll("[data-quest]").forEach((el) => {
      el.onclick = () => call("pet:claimQuest", el.dataset.quest);
    });
    if ($("btn-ascend")) $("btn-ascend").onclick = () => call("pet:ascendCat", snap.activeCatId);
    if ($("btn-checkin")) $("btn-checkin").onclick = () => call("pet:claimCheckIn");
    document.querySelectorAll("[data-act-chest]").forEach((el) => {
      el.onclick = () => call("pet:claimActivity", Number(el.dataset.actChest));
    });
    document.querySelectorAll("[data-stardust]").forEach((el) => {
      el.onclick = () => call("pet:buyStardust", el.dataset.stardust);
    });
    document.querySelectorAll("[data-milestone]").forEach((el) => {
      el.onclick = () => call("pet:claimMilestone", Number(el.dataset.milestone));
    });
    document.querySelectorAll("[data-rlsub]").forEach((el) => {
      el.onclick = () => { rlSub = el.dataset.rlsub; render(); };
    });
    document.querySelectorAll("[data-rlchap]").forEach((el) => {
      el.onclick = () => { rlChap = Number(el.dataset.rlchap) || 1; render(); };
    });
    document.querySelectorAll("[data-select-stage]").forEach((el) => {
      el.onclick = () => {
        const [ch, st] = el.dataset.selectStage.split("-").map(Number);
        call("pet:rlSelectStage", ch, st, "stage");
      };
    });
    document.querySelectorAll("[data-open-chest]").forEach((el) => {
      el.onclick = async () => {
        const [tierId, cnt] = el.dataset.openChest.split(":");
        const res = await call("pet:rlOpenChest", tierId, Number(cnt) || 1);
        if (res?.items) { window.petAudio?.playChest(); lastOpenedGear = res.items; render(); }
      };
    });
    document.querySelectorAll("[data-pick-hero]").forEach((el) => {
      el.onclick = () => { selectedHeroId = el.dataset.pickHero; render(); };
    });
    document.querySelectorAll("[data-equip-hero-gear]").forEach((el) => {
      el.onclick = () => call("pet:rlEquipHeroGear", selectedHeroId, el.dataset.equipHeroGear);
    });
    document.querySelectorAll("[data-unequip-hero-gear]").forEach((el) => {
      el.onclick = () => call("pet:rlUnequipHeroGear", el.dataset.unequipHeroGear);
    });
    document.querySelectorAll("[data-enhance-hero-gear]").forEach((el) => {
      el.onclick = async () => {
        const r = await call("pet:rlEnhanceGear", el.dataset.enhanceHeroGear);
        if (r) window.petAudio?.playLevelUp();
      };
    });
    document.querySelectorAll("[data-reforge-hero-gear]").forEach((el) => {
      el.onclick = async () => {
        const r = await call("pet:rlReforgeGear", el.dataset.reforgeHeroGear);
        if (r) window.petAudio?.playAttack("hero_mage", true);
      };
    });
    document.querySelectorAll("[data-lock-gear]").forEach((el) => {
      el.onclick = () => call("pet:rlToggleLockGear", el.dataset.lockGear);
    });
    document.querySelectorAll("[data-claim-ach]").forEach((el) => {
      el.onclick = () => call("pet:rlClaimAchievement", el.dataset.claimAch);
    });
    document.querySelectorAll("[data-bag-slot]").forEach((el) => {
      el.onclick = () => { bagSlotFilter = el.dataset.bagSlot; render(); };
    });
    document.querySelectorAll("[data-bag-rar]").forEach((el) => {
      el.onclick = () => { bagMinRarity = Number(el.dataset.bagRar) || 0; render(); };
    });
    document.querySelectorAll("[data-bag-sort]").forEach((el) => {
      el.onclick = () => { bagSort = el.dataset.bagSort; render(); };
    });
    document.querySelectorAll("[data-inspect-gear]").forEach((el) => {
      el.onclick = () => { selectedGearUid = el.dataset.inspectGear; render(); };
    });
    document.querySelectorAll("[data-jump-slot]").forEach((el) => {
      el.onclick = () => { rlSub = "chests"; bagSlotFilter = el.dataset.jumpSlot; render(); };
    });
    document.querySelectorAll("[data-dismantle-single]").forEach((el) => {
      el.onclick = () => call("pet:rlDismantleSingle", el.dataset.dismantleSingle);
    });
    if ($("btn-rl-auto-equip")) $("btn-rl-auto-equip").onclick = () => call("pet:rlAutoEquip", selectedHeroId);
    if ($("btn-rl-auto-squad")) $("btn-rl-auto-squad").onclick = () => call("pet:rlAutoEquipSquad");
    if ($("btn-rl-dismantle-epic")) $("btn-rl-dismantle-epic").onclick = () => call("pet:rlDismantleLow", 3);
    if ($("btn-open-runes-win")) $("btn-open-runes-win").onclick = () => window.pet.invoke("pet:openRunes");
    document.querySelectorAll("[data-toggle-hero-squad]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.toggleHeroSquad;
        const cur = [...(snap.roguelike?.squadHeroIds || [])];
        const idx = cur.indexOf(id);
        if (idx >= 0) {
          if (cur.length > 1) cur.splice(idx, 1);
        } else {
          if (cur.length >= 3) cur.shift();
          cur.push(id);
        }
        call("pet:rlSetHeroSquad", cur);
      };
    });
    if ($("btn-rl-auto")) $("btn-rl-auto").onclick = () => call("pet:rlToggleAuto");
    if ($("btn-rl-dismantle")) $("btn-rl-dismantle").onclick = () => call("pet:rlDismantleLow", 2);
    document.querySelectorAll("[data-upgrade-rune]").forEach((el) => {
      el.onclick = () => call("pet:rlUpgradeRune", el.dataset.upgradeRune);
    });
    if ($("btn-rl-endless")) {
      $("btn-rl-endless").onclick = () => {
        const rl = snap.roguelike || {};
        call("pet:rlSelectStage", rl.chapter || 1, rl.stage || 1, rl.playMode === "endless" ? "stage" : "endless");
      };
    }
    if ($("btn-rl-respec")) $("btn-rl-respec").onclick = () => call("pet:rlResetRunes");
    if ($("btn-rl-reset-run")) $("btn-rl-reset-run").onclick = () => call("pet:rlResetRun");
    if ($("btn-rl-offline")) $("btn-rl-offline").onclick = () => call("pet:rlClaimOffline");
    if ($("btn-rl-mode")) {
      $("btn-rl-mode").onclick = async () => {
        const next = snap.roguelike?.overlayMode === "single" ? "taskbar" : "single";
        const s = await window.pet.invoke("pet:rlSetMode", next);
        if (s) { snap = s; render(); }
      };
    }
    if ($("btn-redeem")) {
      $("btn-redeem").onclick = () => {
        const code = ($("gift-input")?.value || "").trim();
        if (code) call("pet:redeemCode", code);
      };
    }
  }

  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.onclick = () => { clearInterval(autoTimer); tab = b.dataset.tab; render(); };
  });
  $("close-win").onclick = () => window.pet.invoke("pet:closeSanctuary");
  $("toggle-desktop").onclick = () => call("pet:toggleDesktop");
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#res-guide-pop") && !e.target.closest("[data-res-key]")) closeResourceGuide();
  });

  window.pet.on("pet:update", (s) => { snap = s; render(); });
  window.pet.on("pet:tab", (nextTab) => {
    if (!nextTab) return;
    const [mainTab, sub] = String(nextTab).split(":");
    tab = mainTab || "roguelike";
    if (tab === "roguelike" && sub) rlSub = sub;
    render();
  });

  setInterval(() => {
    if (tab === "jobs" && snap?.activeJobs?.length) call("pet:state");
  }, 2000);

  call("pet:state");
})();
