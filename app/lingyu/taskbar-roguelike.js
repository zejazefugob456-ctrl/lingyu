// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cyber-Cat Taskbar Hero (v3.0.0) — Taskbar Idle Roguelike Engine:
// 3-Cat Cyber Squad, Infinite Waves + 5 Cyber Zones, 15 Roguelike Relics (3-pick),
// 12-Node 4-Branch Meta Rune Tree (free respec), Auto-Loot & Auto-Dismantle,
// Offline Idle Rewards, and Lingyu Voice Overclock Synergy.

const { GEAR_TEMPLATES, ELEMENTS } = require("./cat-data");

const CYBER_ZONES = [
  { id: 1, name: "霓虹街区", color: "#38d9b5", mobs: ["🤖 巡逻扫地机", "🐀 赛博机械鼠", "📡 故障无人机"], boss: "🦾 霓虹机械犬王" },
  { id: 2, name: "量子机房", color: "#60a5fa", mobs: ["💾 内存吞噬虫", "⚡ 高压电容怪", "🧊 液冷史莱姆"], boss: "🖥️ 过热机柜巨像" },
  { id: 3, name: "暗网回廊", color: "#c084fc", mobs: ["👾 木马蠕虫", "🕷️ 爬虫机器人", "🕶️ 幽灵防火墙"], boss: "🐺 暗网加密统帅" },
  { id: 4, name: "算力矩阵", color: "#fbbf24", mobs: ["🔋 显卡矿机魔", "🛰️ 轨道激光球", "⚙️ 齿轮哨兵"], boss: "🐉 千兆算力巨龙" },
  { id: 5, name: "终焉主脑", color: "#fb7185", mobs: ["👁️ 量子观测者", "☄️ 奇点脉冲体", "💀 递归死循环"], boss: "👑 赛博终焉主脑" },
];

const ROGUE_RELICS = [
  { id: "r_chain",   name: "连锁闪电链", rarity: "SSR", icon: "⚡", desc: "攻击额外触发 35% 连锁电击伤害",      stat: { dmgPct: 35 } },
  { id: "r_multi",   name: "多重爪影",   rarity: "SSR", icon: "🐾", desc: "攻速 +28%，每次攻击概率连击",        stat: { spdPct: 28, dmgPct: 12 } },
  { id: "r_vamp",    name: "纳米吸血核", rarity: "SR",  icon: "🩸", desc: "造成伤害的 12% 转化为护盾与回复",    stat: { leechPct: 12, hpPct: 15 } },
  { id: "r_crit",    name: "过载暴击镜", rarity: "SR",  icon: "🎯", desc: "暴击率 +18%，暴击伤害 +35%",         stat: { crit: 18, cdmg: 35 } },
  { id: "r_exec",    name: "斩杀协议",   rarity: "UR",  icon: "🗡️", desc: "对低血量 Boss 额外造成 45% 终结伤害", stat: { bossDmgPct: 45, dmgPct: 18 } },
  { id: "r_magnet",  name: "鱼干磁力场", rarity: "SR",  icon: "🧲", desc: "本轮挂机小鱼干与芯片掉落 +35%",      stat: { lootPct: 35 } },
  { id: "r_armor",   name: "量子破甲弹", rarity: "SR",  icon: "💥", desc: "无视敌方防御，最终伤害 +24%",        stat: { dmgPct: 24 } },
  { id: "r_shield",  name: "星穹力场盾", rarity: "R",   icon: "🛡️", desc: "每波开始获得 30% 最大生命护盾",      stat: { hpPct: 30 } },
  { id: "r_turbo",   name: "液氮超频器", rarity: "SR",  icon: "🚀", desc: "全队攻击速度 +22%",                  stat: { spdPct: 22 } },
  { id: "r_radar",   name: "神装掉落仪", rarity: "SSR", icon: "🎁", desc: "装备与星尘爆率 +40%",                stat: { gearDropPct: 40, lootPct: 20 } },
  { id: "r_fury",    name: "狂暴芯片",   rarity: "R",   icon: "🔥", desc: "全队基础攻击力 +22%",                stat: { dmgPct: 22 } },
  { id: "r_star",    name: "星灵共鸣器", rarity: "UR",  icon: "🌟", desc: "全属性 +25%，灵驭超频伤害翻倍",     stat: { dmgPct: 25, spdPct: 20, crit: 12 } },
];

const RUNE_TREE = [
  // Combat branch
  { id: "rune_atk",     branch: "combat", name: "赛博利爪", icon: "⚔️", maxLv: 20, baseCost: 15, desc: "全队任务栏伤害 +7%/级",       perLv: { dmgPct: 7 } },
  { id: "rune_spd",     branch: "combat", name: "超频核心", icon: "⚡", maxLv: 15, baseCost: 18, desc: "全队攻击速度 +5%/级",         perLv: { spdPct: 5 } },
  { id: "rune_crit",    branch: "combat", name: "致命算法", icon: "🎯", maxLv: 15, baseCost: 20, desc: "全队暴击率 +2.5%/级",         perLv: { crit: 2.5 } },
  // Economy branch
  { id: "rune_fish",    branch: "econ",   name: "鱼干挖矿", icon: "🐟", maxLv: 20, baseCost: 14, desc: "挂机小鱼干产出 +9%/级",       perLv: { fishPct: 9 } },
  { id: "rune_chip",    branch: "econ",   name: "芯片超采", icon: "🧩", maxLv: 20, baseCost: 16, desc: "赛博芯片掉落 +10%/级",        perLv: { chipPct: 10 } },
  { id: "rune_gem",     branch: "econ",   name: "星晶提纯", icon: "💎", maxLv: 12, baseCost: 25, desc: "Boss 星灵晶产出 +8%/级",      perLv: { gemPct: 8 } },
  // Loot branch
  { id: "rune_drop",    branch: "loot",   name: "暗黑爆率", icon: "🎁", maxLv: 15, baseCost: 22, desc: "精英/Boss 装备爆率 +8%/级",   perLv: { gearDropPct: 8 } },
  { id: "rune_dust",    branch: "loot",   name: "自动熔炼", icon: "🌟", maxLv: 15, baseCost: 18, desc: "自动分解低级装星尘 +12%/级",  perLv: { dustPct: 12 } },
  { id: "rune_core",    branch: "loot",   name: "灵核雷达", icon: "🔮", maxLv: 10, baseCost: 30, desc: "Boss 灵核碎片掉率 +4%/级",    perLv: { corePct: 4 } },
  // Lingyu Resonance branch
  { id: "rune_oc_dur",  branch: "lingyu", name: "超频延展", icon: "🎙️", maxLv: 10, baseCost: 20, desc: "语音超频持续时间 +2秒/级",    perLv: { ocSec: 2 } },
  { id: "rune_oc_pow",  branch: "lingyu", name: "声波增幅", icon: "🌊", maxLv: 10, baseCost: 24, desc: "语音超频伤害倍率 +15%/级",    perLv: { ocPct: 15 } },
  { id: "rune_offline", branch: "lingyu", name: "离线托管", icon: "🌙", maxLv: 12, baseCost: 18, desc: "离线挂机收益效率 +10%/级",    perLv: { offlinePct: 10 } },
];

function defaultRoguelikeState() {
  return {
    overlayMode: "taskbar", // "taskbar" | "single"
    squadIds: ["r_mimi"],
    wave: 1,
    bestWave: 1,
    chips: 40,
    totalKills: 0,
    relics: [], // Array<relicId> for current run
    pendingChoice: null, // Array<relicId> (3 options) when waiting for player pick
    runes: {}, // { runeId: level }
    overclockUntil: 0,
    autoDismantleBelow: "SR", // "R" | "SR" | "SSR"
    lastOfflineAt: Date.now(),
    recentLoot: [], // last 8 loot notifications
  };
}

function runeCost(rune, currentLv) {
  return Math.round(rune.baseCost * Math.pow(1.28, currentLv));
}

function computeRuneBonuses(runes = {}) {
  const out = {
    dmgPct: 0, spdPct: 0, crit: 0,
    fishPct: 0, chipPct: 0, gemPct: 0,
    gearDropPct: 0, dustPct: 0, corePct: 0,
    ocSec: 0, ocPct: 0, offlinePct: 0,
  };
  for (const r of RUNE_TREE) {
    const lv = runes[r.id] || 0;
    if (!lv) continue;
    for (const [k, v] of Object.entries(r.perLv)) {
      out[k] = (out[k] || 0) + v * lv;
    }
  }
  return out;
}

function computeRelicBonuses(relicIds = []) {
  const out = { dmgPct: 0, spdPct: 0, crit: 0, cdmg: 0, hpPct: 0, bossDmgPct: 0, lootPct: 0, gearDropPct: 0, leechPct: 0 };
  for (const id of relicIds) {
    const rel = ROGUE_RELICS.find((x) => x.id === id);
    if (!rel) continue;
    for (const [k, v] of Object.entries(rel.stat)) {
      out[k] = (out[k] || 0) + v;
    }
  }
  return out;
}

function waveEnemy(wave) {
  const zoneIdx = Math.floor((wave - 1) / 5) % CYBER_ZONES.length;
  const zone = CYBER_ZONES[zoneIdx];
  const isBoss = wave % 5 === 0;
  const scale = Math.pow(1.19, wave - 1);
  const name = isBoss ? zone.boss : zone.mobs[(wave - 1) % zone.mobs.length];
  const hp = Math.round(140 * scale * (isBoss ? 2.6 : 1.0));
  const atk = Math.round(18 * Math.pow(1.14, wave - 1) * (isBoss ? 1.35 : 1.0));
  return {
    wave,
    zoneName: zone.name,
    zoneColor: zone.color,
    name,
    isBoss,
    hp,
    maxHp: hp,
    atk,
  };
}

function rollThreeRelics(rng = Math.random) {
  const pool = [...ROGUE_RELICS];
  const picked = [];
  while (picked.length < 3 && pool.length) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked.map((r) => r.id);
}

/**
 * Resolve one wave clear (called by the Taskbar Hero live loop or offline simulator).
 * Integrates seamlessly with CatSanctuary currencies, gears, EXP, and Stardust!
 */
function resolveWaveClear(sanctuary, { rng = Math.random } = {}) {
  const rl = sanctuary.state.roguelike;
  const wave = rl.wave || 1;
  const isBoss = wave % 5 === 0;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);

  const scale = Math.pow(1.13, wave - 1);
  const lootMult = 1 + (relBonus.lootPct || 0) / 100;
  const fish = Math.round((16 + wave * 3.5) * scale * (1 + rBonus.fishPct / 100) * lootMult * (isBoss ? 2.4 : 1));
  const chips = Math.round((4 + wave * 0.9) * (1 + rBonus.chipPct / 100) * lootMult * (isBoss ? 2.6 : 1));
  const gem = isBoss ? Math.round((14 + wave * 0.8) * (1 + rBonus.gemPct / 100)) : (rng() < 0.25 ? 2 : 0);
  const exp = Math.round((18 + wave * 4) * (isBoss ? 2.2 : 1));

  sanctuary.state.currencies.fish += fish;
  sanctuary.state.currencies.gem += gem;
  rl.chips = (rl.chips || 0) + chips;
  rl.totalKills = (rl.totalKills || 0) + (isBoss ? 1 : 3);

  // Share wave EXP across squad cats!
  const squad = (rl.squadIds || [sanctuary.state.activeCatId]).filter((id) => sanctuary.state.cats[id]);
  for (const cid of squad) sanctuary.addExp(cid, exp);

  const drops = [];
  // Boss core drop
  if (isBoss && rng() < Math.min(0.85, 0.28 + rBonus.corePct / 100)) {
    sanctuary.state.currencies.cores = (sanctuary.state.currencies.cores || 0) + 1;
    drops.push("🔮+1灵核");
  }

  // Diablo-style gear loot drop + smart auto-dismantle
  const dropChance = (isBoss ? 0.55 : 0.14) * (1 + (rBonus.gearDropPct + relBonus.gearDropPct) / 100);
  if (rng() < Math.min(0.95, dropChance)) {
    const rRoll = rng();
    const rarity = rRoll < 0.03 + wave * 0.001 ? "UR"
      : rRoll < 0.14 + wave * 0.003 ? "SSR"
      : rRoll < 0.45 ? "SR" : "R";
    const rarityOrder = { R: 1, SR: 2, SSR: 3, UR: 4 };
    const threshold = rarityOrder[rl.autoDismantleBelow || "SR"] || 2;
    if (rarityOrder[rarity] < threshold) {
      const dust = Math.round((rarity === "R" ? 12 : 28) * (1 + rBonus.dustPct / 100));
      sanctuary.state.currencies.stardust = (sanctuary.state.currencies.stardust || 0) + dust;
      drops.push(`🌟+${dust}星尘(自动分解)`);
    } else {
      const cands = GEAR_TEMPLATES.filter((g) => g.rarity === rarity);
      const tpl = cands[Math.floor(rng() * cands.length)] || GEAR_TEMPLATES[0];
      const uid = `g-tb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      sanctuary.state.gears.push({ uid, templateId: tpl.id, plus: 0 });
      drops.push(`🎁[${rarity}]${tpl.name}`);
    }
  }

  // Advance wave & offer 3-pick Roguelike Relic on Boss clears!
  rl.wave = wave + 1;
  if (rl.wave > (rl.bestWave || 1)) rl.bestWave = rl.wave;
  if (isBoss && (rl.relics || []).length < 10) {
    rl.pendingChoice = rollThreeRelics(rng);
  }
  rl.lastOfflineAt = Date.now();

  const note = `W${wave}${isBoss ? "👑" : ""} +${fish}🐟 +${chips}🧩${gem ? ` +${gem}💎` : ""}${drops.length ? " " + drops.join(" ") : ""}`;
  rl.recentLoot = [note, ...(rl.recentLoot || [])].slice(0, 8);
  return { waveCleared: wave, isBoss, fish, chips, gem, exp, drops, pendingChoice: rl.pendingChoice, note };
}

function computeSquadStats(sanctuary) {
  const rl = sanctuary.state.roguelike;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);
  const ocActive = Date.now() < (rl.overclockUntil || 0);
  const ocMult = ocActive ? (2.0 + rBonus.ocPct / 100) : 1.0;

  const squadIds = (rl.squadIds || [sanctuary.state.activeCatId]).filter((id) => sanctuary.state.cats[id]);
  if (!squadIds.length) squadIds.push(sanctuary.state.activeCatId);

  let totalAtk = 0, totalHp = 0, maxCrit = 10, avgSpd = 100;
  const members = squadIds.slice(0, 3).map((id) => {
    const st = sanctuary.computeCatStats(id);
    const c = sanctuary.state.cats[id];
    totalAtk += st.atk;
    totalHp += st.hp;
    if (st.crit > maxCrit) maxCrit = st.crit;
    avgSpd += st.spd;
    return {
      id,
      nickname: c.nickname,
      lv: c.lv,
      power: st.power,
      atk: st.atk,
      hp: st.hp,
      element: sanctuary.snapshot ? undefined : "",
    };
  });
  avgSpd = Math.round(avgSpd / (members.length + 1));

  // Role Synergy bonus when fielding 2 or 3 cats
  const squadMult = members.length >= 3 ? 1.25 : members.length === 2 ? 1.12 : 1.0;
  const dmgMult = (1 + (rBonus.dmgPct + relBonus.dmgPct) / 100) * squadMult * ocMult;
  const spdMult = 1 + (rBonus.spdPct + relBonus.spdPct) / 100;
  const dps = Math.max(15, Math.round(totalAtk * dmgMult * spdMult));
  const critChance = ocActive ? 100 : Math.min(95, Number((maxCrit + rBonus.crit + relBonus.crit).toFixed(1)));

  return {
    members,
    squadCount: members.length,
    dps,
    totalHp: Math.round(totalHp * (1 + relBonus.hpPct / 100)),
    critChance,
    spdMult: Number(spdMult.toFixed(2)),
    overclockActive: ocActive,
    overclockRemainingSec: ocActive ? Math.max(0, Math.ceil((rl.overclockUntil - Date.now()) / 1000)) : 0,
    enemy: waveEnemy(rl.wave || 1),
  };
}

module.exports = {
  CYBER_ZONES,
  ROGUE_RELICS,
  RUNE_TREE,
  defaultRoguelikeState,
  runeCost,
  computeRuneBonuses,
  computeRelicBonuses,
  waveEnemy,
  resolveWaveClear,
  computeSquadStats,
};
