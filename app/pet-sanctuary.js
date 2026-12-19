// SPDX-License-Identifier: GPL-3.0-only
// Lingyu Cat Sanctuary RPG UI Controller (6 full tabs, live timers, battle arena, gacha)
(() => {
  let snap = null;
  let tab = "roguelike";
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

  function renderHeader() {
    if (!snap) return;
    const c = snap.currencies;
    $("res-strip").innerHTML = `
      <span class="res-pill" style="border-color:rgba(56,217,181,0.45)">🎖️ 铲屎官 <b>Lv.${snap.trainerLv || 1}</b></span>
      <span class="res-pill" title="使用灵驭语音/文字控电脑获得">⚡ <b>${c.spirit || 0}</b></span>
      <span class="res-pill">🐟 <b>${c.fish}</b></span>
      <span class="res-pill">💎 <b>${c.gem}</b></span>
      <span class="res-pill">🌟 <b>${c.stardust || 0}</b></span>
      <span class="res-pill">🔮 <b>${c.cores || 0}</b></span>
      <span class="res-pill">🎫 <b>${c.tickets}</b></span>
    `;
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
    const squadSet = new Set(rl.squadIds || []);
    const branches = [
      { id: "combat", title: "⚔️ 战斗分支" },
      { id: "econ", title: "💰 经济分支" },
      { id: "loot", title: "🎁 刷宝分支" },
      { id: "lingyu", title: "⚡ 灵驭共振分支" },
    ];
    return `
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card">
          <div class="card-title">
            <span>🗺️ 自由选图与无尽深渊（当前：${rl.playMode === "endless" ? `♾️ 无尽第 ${rl.endlessWave || 1} 波（最高 ${rl.bestEndless || 0}）` : `第 ${rl.wave || 1} 波（最高 ${rl.bestWave || 1}）`} · 芯片 🧩 ${rl.chips || 0}）</span>
            <div style="display:flex;gap:6px">
              <button class="${rl.playMode === "endless" ? "gold-btn" : "sm-btn"}" id="btn-rl-endless">♾️ 无尽深渊</button>
              <button class="sm-btn" id="btn-rl-offline">🌙 领离线</button>
              <button class="sm-btn" id="btn-rl-reset-run">🔄 转生</button>
              <button class="sm-btn" id="btn-rl-mode">${rl.overlayMode === "single" ? "切战带" : "切单猫"}</button>
            </div>
          </div>
          <div class="list-grid-3" style="margin-bottom:10px">
            ${(rl.maps || []).map((m) => `
              <div class="item-row" style="border-color:${m.active ? m.accent : "rgba(255,255,255,0.1)"};opacity:${m.unlocked ? 1 : 0.45}">
                <div>
                  <h4 style="color:${m.accent}">${m.icon} ${m.name} ${m.active ? "✅" : ""}</h4>
                  <p>${m.bonus} · Boss:${m.bossName}</p>
                </div>
                <button class="sm-btn" data-select-map="${m.id}" ${m.unlocked ? "" : "disabled"}>${m.unlocked ? (m.active ? "挂机中" : "切换") : `W${m.minWave}解锁`}</button>
              </div>
            `).join("")}
          </div>
          <p style="font-size:12px;color:#cfd8ea;margin-bottom:8px">
            当前小队战力：<b>DPS ${sq.dps || 45}</b> · 暴击 <b>${sq.critChance || 15}%</b> · 攻速 <b>×${sq.spdMult || 1}</b> · 每次用灵驭控电脑触发 <b>⚡超频×2狂暴</b>（点任务栏战场还能放 ⚡天降神雷）！
          </p>
          <div class="card-title" style="margin-top:4px"><span>🐱 点击编排任务栏 3 猫出战小队（已选 ${squadSet.size}/3，2猫+12% / 3猫+25% 协同伤害）</span></div>
          <div class="cat-strip">
            ${snap.cats.map((c) => `
              <div class="cat-mini ${squadSet.has(c.id) ? "active" : ""}" data-toggle-squad="${c.id}">
                <img src="../assets/pet/${c.portrait}" alt="${c.name}" />
                <div style="color:${rarityColor(c.rarity)};font-weight:700">${squadSet.has(c.id) ? "✅出战" : c.rarity} Lv.${c.lv}</div>
                <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.nickname}</div>
              </div>
            `).join("")}
          </div>
          ${(rl.relicObjs || []).length ? `
            <div style="margin-top:8px;display:flex;gap:5px;flex-wrap:wrap">
              ${rl.relicObjs.map((r) => `<span class="res-pill" style="font-size:11px">${r.icon} ${r.name}</span>`).join("")}
            </div>` : ""}
        </div>

        <div class="card">
          <div class="card-title">
            <span>🧩 局外符文科技树（消耗赛博芯片永久变强 · 随时免费洗点永不卡关！）</span>
            <button class="sm-btn" id="btn-rl-respec">♻️ 免费洗点</button>
          </div>
          <div class="list-grid">
            ${branches.map((br) => `
              <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px">
                <div style="font-size:12px;font-weight:700;color:#f6d38b;margin-bottom:6px">${br.title}</div>
                ${(rl.runeNodes || []).filter((n) => n.branch === br.id).map((n) => `
                  <div class="item-row" style="margin-bottom:6px;padding:7px">
                    <div>
                      <h4>${n.icon} ${n.name} <small style="color:#5ef5d3">Lv.${n.lv}/${n.maxLv}</small></h4>
                      <p>${n.desc}</p>
                    </div>
                    <button class="sm-btn" data-upgrade-rune="${n.id}" ${n.lv >= n.maxLv ? "disabled" : ""}>${n.lv >= n.maxLv ? "满级" : `${n.nextCost}🧩`}</button>
                  </div>
                `).join("")}
              </div>
            `).join("")}
          </div>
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
    document.querySelectorAll("[data-toggle-squad]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.toggleSquad;
        const cur = [...(snap.roguelike?.squadIds || [])];
        const idx = cur.indexOf(id);
        if (idx >= 0) {
          if (cur.length > 1) cur.splice(idx, 1);
        } else {
          if (cur.length >= 3) cur.shift();
          cur.push(id);
        }
        call("pet:rlSetSquad", cur);
      };
    });
    document.querySelectorAll("[data-upgrade-rune]").forEach((el) => {
      el.onclick = () => call("pet:rlUpgradeRune", el.dataset.upgradeRune);
    });
    document.querySelectorAll("[data-select-map]").forEach((el) => {
      el.onclick = () => call("pet:rlSelectMap", el.dataset.selectMap, "map");
    });
    if ($("btn-rl-endless")) {
      $("btn-rl-endless").onclick = () => call("pet:rlSelectMap", snap.roguelike?.mapId || "neon_market", "endless");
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

  window.pet.on("pet:update", (s) => { snap = s; render(); });
  window.pet.on("pet:tab", (nextTab) => { if (nextTab) { tab = nextTab; render(); } });

  setInterval(() => {
    if (tab === "jobs" && snap?.activeJobs?.length) call("pet:state");
  }, 2000);

  call("pet:state");
})();
