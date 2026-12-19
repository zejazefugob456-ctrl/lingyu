// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cyber-Cat Taskbar Hero (v3.1.0):
// 6 Selectable Cyber Maps + Endless Abyss Mode, 5 Enemy Archetypes + Diablo Elite Affixes
// + Rare Treasure Goblin, 12 Stacking Roguelike Relics, 12-Node Rune Tree (free respec),
// Auto-Loot & Auto-Dismantle, Offline Idle Rewards, and Lingyu Voice Overclock.

const { GEAR_TEMPLATES } = require("./cat-data");

const CYBER_MAPS = [
  { id: "neon_market",  index: 1, name: "霓虹夜市",   icon: "🌃", minWave: 1,  bg1: "#0c1824", bg2: "#122434", accent: "#38d9b5", bonus: "小鱼干 +30%",    fishMult: 1.30, chipMult: 1.00, dropMult: 1.00, baseLv: 1,  bossName: "霓虹机甲犬王" },
  { id: "quantum_lab",  index: 2, name: "量子机房",   icon: "💾", minWave: 6,  bg1: "#0e1428", bg2: "#162040", accent: "#60a5fa", bonus: "赛博芯片 +35%",  fishMult: 1.10, chipMult: 1.35, dropMult: 1.10, baseLv: 8,  bossName: "过热机柜巨像" },
  { id: "darknet_hall", index: 3, name: "暗网回廊",   icon: "🌌", minWave: 12, bg1: "#181028", bg2: "#26163f", accent: "#c084fc", bonus: "神装爆率 +35%",  fishMult: 1.15, chipMult: 1.15, dropMult: 1.35, baseLv: 16, bossName: "幽灵防火墙领主" },
  { id: "lava_foundry", index: 4, name: "熔岩算力厂", icon: "🔥", minWave: 20, bg1: "#241114", bg2: "#38181b", accent: "#fb923c", bonus: "强化石 +40%",    fishMult: 1.25, chipMult: 1.25, dropMult: 1.25, baseLv: 26, bossName: "熔核矿机巨龙" },
  { id: "cryo_vault",   index: 5, name: "极寒液冷库", icon: "❄️", minWave: 30, bg1: "#0c1d2c", bg2: "#122d42", accent: "#22d3ee", bonus: "灵核掉率 +40%",  fishMult: 1.30, chipMult: 1.30, dropMult: 1.35, baseLv: 38, bossName: "绝对零度守卫" },
  { id: "omega_core",   index: 6, name: "终焉主脑核", icon: "👑", minWave: 42, bg1: "#1f0e22", bg2: "#33142e", accent: "#fb7185", bonus: "全掉落 +50%",    fishMult: 1.50, chipMult: 1.50, dropMult: 1.55, baseLv: 52, bossName: "赛博终焉主脑" },
];

const ELITE_AFFIXES = [
  { id: "shield",  label: "🛡️铁壁", hpMult: 1.45, atkMult: 1.0,  lootMult: 1.4, color: "#60a5fa" },
  { id: "berserk", label: "⚡狂暴", hpMult: 1.15, atkMult: 1.35, lootMult: 1.4, color: "#fbbf24" },
  { id: "vamp",    label: "🩸吸血", hpMult: 1.25, atkMult: 1.15, lootMult: 1.45,color: "#fb7185" },
  { id: "frost",   label: "❄️极寒", hpMult: 1.30, atkMult: 1.10, lootMult: 1.4, color: "#22d3ee" },
  { id: "goblin",  label: "💎寻宝哥布林", hpMult: 0.90, atkMult: 0.4, lootMult: 3.2, color: "#fde047", isGoblin: true },
];

const ENEMY_TYPES = [
  { id: "hound",  name: "机甲犬",   role: "tank",   hpMult: 1.25, atkMult: 0.95, spd: 1.0, color: "#f97316" },
  { id: "drone",  name: "激光蜂",   role: "ranged", hpMult: 0.85, atkMult: 1.15, spd: 1.1, color: "#ef4444" },
  { id: "rat",    name: "暗影鼠",   role: "fast",   hpMult: 0.78, atkMult: 1.10, spd: 1.5, color: "#a855f7" },
  { id: "medic",  name: "维修球",   role: "healer", hpMult: 0.90, atkMult: 0.65, spd: 0.9, color: "#34d399" },
];

const ROGUE_RELICS = [
  { id: "r_chain",   name: "连锁闪电链", rarity: "SSR", icon: "⚡", desc: "攻击额外触发 35% 连锁电击",          stat: { dmgPct: 35 } },
  { id: "r_multi",   name: "多重爪影",   rarity: "SSR", icon: "🐾", desc: "攻速 +28%，伤害 +12%",               stat: { spdPct: 28, dmgPct: 12 } },
  { id: "r_vamp",    name: "纳米吸血核", rarity: "SR",  icon: "🩸", desc: "护盾与生命 +20%，伤害 +10%",         stat: { leechPct: 12, hpPct: 20, dmgPct: 10 } },
  { id: "r_crit",    name: "过载暴击镜", rarity: "SR",  icon: "🎯", desc: "暴击率 +18%，暴击伤害 +35%",         stat: { crit: 18, cdmg: 35 } },
  { id: "r_exec",    name: "斩杀协议",   rarity: "UR",  icon: "🗡️", desc: "对 Boss 伤害 +45%，基础伤害 +18%",   stat: { bossDmgPct: 45, dmgPct: 18 } },
  { id: "r_magnet",  name: "鱼干磁力场", rarity: "SR",  icon: "🧲", desc: "小鱼干与芯片掉落 +35%",              stat: { lootPct: 35 } },
  { id: "r_armor",   name: "量子破甲弹", rarity: "SR",  icon: "💥", desc: "穿透护甲，最终伤害 +24%",            stat: { dmgPct: 24 } },
  { id: "r_shield",  name: "星穹力场盾", rarity: "R",   icon: "🛡️", desc: "最大生命与护盾 +30%",                stat: { hpPct: 30 } },
  { id: "r_turbo",   name: "液氮超频器", rarity: "SR",  icon: "🚀", desc: "全队攻击速度 +22%",                  stat: { spdPct: 22 } },
  { id: "r_radar",   name: "神装掉落仪", rarity: "SSR", icon: "🎁", desc: "装备与星尘爆率 +40%",                stat: { gearDropPct: 40, lootPct: 20 } },
  { id: "r_fury",    name: "狂暴芯片",   rarity: "R",   icon: "🔥", desc: "全队基础伤害 +22%",                  stat: { dmgPct: 22 } },
  { id: "r_star",    name: "星灵共鸣器", rarity: "UR",  icon: "🌟", desc: "全属性 +25%，暴击 +12%",             stat: { dmgPct: 25, spdPct: 20, crit: 12 } },
];

const RUNE_TREE = [
  { id: "rune_atk",     branch: "combat", name: "赛博利爪", icon: "⚔️", maxLv: 20, baseCost: 15, desc: "任务栏伤害 +7%/级",        perLv: { dmgPct: 7 } },
  { id: "rune_spd",     branch: "combat", name: "超频核心", icon: "⚡", maxLv: 15, baseCost: 18, desc: "全队攻速 +5%/级",          perLv: { spdPct: 5 } },
  { id: "rune_crit",    branch: "combat", name: "致命算法", icon: "🎯", maxLv: 15, baseCost: 20, desc: "全队暴击 +2.5%/级",        perLv: { crit: 2.5 } },
  { id: "rune_fish",    branch: "econ",   name: "鱼干挖矿", icon: "🐟", maxLv: 20, baseCost: 14, desc: "小鱼干产出 +9%/级",        perLv: { fishPct: 9 } },
  { id: "rune_chip",    branch: "econ",   name: "芯片超采", icon: "🧩", maxLv: 20, baseCost: 16, desc: "赛博芯片 +10%/级",         perLv: { chipPct: 10 } },
  { id: "rune_gem",     branch: "econ",   name: "星晶提纯", icon: "💎", maxLv: 12, baseCost: 25, desc: "Boss 星灵晶 +8%/级",       perLv: { gemPct: 8 } },
  { id: "rune_drop",    branch: "loot",   name: "暗黑爆率", icon: "🎁", maxLv: 15, baseCost: 22, desc: "装备爆率 +8%/级",          perLv: { gearDropPct: 8 } },
  { id: "rune_dust",    branch: "loot",   name: "自动熔炼", icon: "🌟", maxLv: 15, baseCost: 18, desc: "分解星尘 +12%/级",         perLv: { dustPct: 12 } },
  { id: "rune_core",    branch: "loot",   name: "灵核雷达", icon: "🔮", maxLv: 10, baseCost: 30, desc: "Boss 灵核掉率 +4%/级",     perLv: { corePct: 4 } },
  { id: "rune_oc_dur",  branch: "lingyu", name: "超频延展", icon: "🎙️", maxLv: 10, baseCost: 20, desc: "语音超频 +2秒/级",         perLv: { ocSec: 2 } },
  { id: "rune_oc_pow",  branch: "lingyu", name: "声波增幅", icon: "🌊", maxLv: 10, baseCost: 24, desc: "超频倍率 +15%/级",         perLv: { ocPct: 15 } },
  { id: "rune_offline", branch: "lingyu", name: "离线托管", icon: "🌙", maxLv: 12, baseCost: 18, desc: "离线收益 +10%/级",         perLv: { offlinePct: 10 } },
];

function defaultRoguelikeState() {
  return {
    overlayMode: "taskbar",
    playMode: "map", // "map" | "endless"
    mapId: "neon_market",
    squadIds: ["r_mimi"],
    wave: 1,
    bestWave: 1,
    endlessWave: 1,
    bestEndless: 0,
    chips: 45,
    totalKills: 0,
    relics: [],
    pendingChoice: null,
    runes: {},
    overclockUntil: 0,
    autoDismantleBelow: "SR",
    lastOfflineAt: Date.now(),
    recentLoot: [],
  };
}

function getMap(mapId) {
  return CYBER_MAPS.find((m) => m.id === mapId) || CYBER_MAPS[0];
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
    for (const [k, v] of Object.entries(r.perLv)) out[k] = (out[k] || 0) + v * lv;
  }
  return out;
}

function computeRelicBonuses(relicIds = []) {
  const out = { dmgPct: 0, spdPct: 0, crit: 0, cdmg: 0, hpPct: 0, bossDmgPct: 0, lootPct: 0, gearDropPct: 0, leechPct: 0 };
  for (const id of relicIds) {
    const rel = ROGUE_RELICS.find((x) => x.id === id);
    if (!rel) continue;
    for (const [k, v] of Object.entries(rel.stat)) out[k] = (out[k] || 0) + v;
  }
  return out;
}

/**
 * Generate a rich multi-enemy wave (3-4 distinct enemies, elite affixes, rare Treasure Goblin, or Boss + minions).
 */
function generateWavePack(rl, rng = Math.random) {
  const isEndless = rl.playMode === "endless";
  const wave = isEndless ? (rl.endlessWave || 1) : (rl.wave || 1);
  const map = isEndless ? CYBER_MAPS[(Math.floor((wave - 1) / 5)) % CYBER_MAPS.length] : getMap(rl.mapId);
  const isBoss = wave % 5 === 0;
  const effLv = isEndless ? (wave * 1.35) : (map.baseLv + wave - 1);
  const scale = Math.pow(1.16, Math.max(0, effLv - 1));

  const enemies = [];
  if (isBoss) {
    const affix = ELITE_AFFIXES[Math.floor(rng() * 4)];
    const bossHp = Math.round(280 * scale * affix.hpMult * (isEndless ? 1.25 : 1));
    enemies.push({
      id: `boss-${wave}`,
      type: "boss",
      name: map.bossName,
      affix: affix.label,
      affixColor: affix.color,
      isBoss: true,
      isGoblin: false,
      hp: bossHp,
      maxHp: bossHp,
      atk: Math.round(26 * Math.pow(1.12, effLv) * affix.atkMult),
      color: map.accent,
      lootMult: 2.6 * affix.lootMult,
    });
    // Add 2 support minions alongside Boss
    for (let i = 0; i < 2; i++) {
      const et = ENEMY_TYPES[(wave + i) % ENEMY_TYPES.length];
      const mhp = Math.round(85 * scale * et.hpMult);
      enemies.push({
        id: `min-${wave}-${i}`,
        type: et.id,
        role: et.role,
        name: et.name,
        isBoss: false,
        isGoblin: false,
        hp: mhp,
        maxHp: mhp,
        atk: Math.round(14 * Math.pow(1.11, effLv) * et.atkMult),
        color: et.color,
        lootMult: 1.0,
      });
    }
  } else {
    const count = wave >= 4 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const et = ENEMY_TYPES[(wave + i) % ENEMY_TYPES.length];
      const rollElite = i === 0 && rng() < (isEndless ? 0.55 : 0.35);
      const affix = rollElite
        ? (rng() < 0.22 ? ELITE_AFFIXES[4] : ELITE_AFFIXES[Math.floor(rng() * 4)])
        : null;
      const hp = Math.round(95 * scale * et.hpMult * (affix ? affix.hpMult : 1));
      enemies.push({
        id: `mob-${wave}-${i}`,
        type: affix?.isGoblin ? "goblin" : et.id,
        role: et.role,
        name: affix?.isGoblin ? "寻宝哥布林" : et.name,
        affix: affix ? affix.label : "",
        affixColor: affix ? affix.color : "",
        isBoss: false,
        isGoblin: !!affix?.isGoblin,
        hp,
        maxHp: hp,
        atk: Math.round(14 * Math.pow(1.11, effLv) * et.atkMult * (affix ? affix.atkMult : 1)),
        color: affix?.isGoblin ? "#fde047" : et.color,
        lootMult: affix ? affix.lootMult : 1.0,
      });
    }
  }

  return {
    playMode: rl.playMode || "map",
    mapId: map.id,
    mapName: isEndless ? `♾️ 无尽深渊·${map.name}` : `${map.icon} ${map.name}`,
    bg1: map.bg1,
    bg2: map.bg2,
    accent: map.accent,
    wave,
    isBoss,
    enemies,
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

function resolveWaveClear(sanctuary, { rng = Math.random, hadGoblin = false } = {}) {
  const rl = sanctuary.state.roguelike;
  const isEndless = rl.playMode === "endless";
  const wave = isEndless ? (rl.endlessWave || 1) : (rl.wave || 1);
  const map = isEndless ? CYBER_MAPS[Math.floor((wave - 1) / 5) % CYBER_MAPS.length] : getMap(rl.mapId);
  const isBoss = wave % 5 === 0;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);

  const effLv = isEndless ? wave * 1.35 : (map.baseLv + wave - 1);
  const scale = Math.pow(1.12, Math.max(0, effLv - 1));
  const goblinMult = hadGoblin ? 2.4 : 1.0;
  const lootMult = (1 + (relBonus.lootPct || 0) / 100) * goblinMult;

  const fish = Math.round((18 + wave * 4) * scale * map.fishMult * (1 + rBonus.fishPct / 100) * lootMult * (isBoss ? 2.5 : 1));
  const chips = Math.round((5 + wave * 1.1) * map.chipMult * (1 + rBonus.chipPct / 100) * lootMult * (isBoss ? 2.8 : 1));
  const gem = isBoss
    ? Math.round((16 + wave * 1.0) * (1 + rBonus.gemPct / 100) * (isEndless ? 1.35 : 1))
    : (hadGoblin ? 12 : (rng() < 0.28 ? 3 : 0));
  const exp = Math.round((20 + effLv * 4.5) * (isBoss ? 2.2 : 1));

  sanctuary.state.currencies.fish += fish;
  sanctuary.state.currencies.gem += gem;
  rl.chips = (rl.chips || 0) + chips;
  rl.totalKills = (rl.totalKills || 0) + (isBoss ? 3 : 4);

  const squad = (rl.squadIds || [sanctuary.state.activeCatId]).filter((id) => sanctuary.state.cats[id]);
  for (const cid of squad) sanctuary.addExp(cid, exp);

  const drops = [];
  let dropRarity = "";
  if (isBoss && rng() < Math.min(0.90, 0.30 + rBonus.corePct / 100)) {
    sanctuary.state.currencies.cores = (sanctuary.state.currencies.cores || 0) + 1;
    drops.push("🔮+1灵核");
  }

  const dropChance = (isBoss ? 0.62 : (hadGoblin ? 0.85 : 0.16)) * map.dropMult * (1 + (rBonus.gearDropPct + relBonus.gearDropPct) / 100);
  if (rng() < Math.min(0.96, dropChance)) {
    const rRoll = rng();
    const rarity = rRoll < 0.035 + effLv * 0.0012 ? "UR"
      : rRoll < 0.15 + effLv * 0.003 ? "SSR"
      : rRoll < 0.48 ? "SR" : "R";
    dropRarity = rarity;
    const rarityOrder = { R: 1, SR: 2, SSR: 3, UR: 4 };
    const threshold = rarityOrder[rl.autoDismantleBelow || "SR"] || 2;
    if (rarityOrder[rarity] < threshold) {
      const dust = Math.round((rarity === "R" ? 14 : 32) * (1 + rBonus.dustPct / 100));
      sanctuary.state.currencies.stardust = (sanctuary.state.currencies.stardust || 0) + dust;
      drops.push(`🌟+${dust}星尘`);
    } else {
      const cands = GEAR_TEMPLATES.filter((g) => g.rarity === rarity);
      const tpl = cands[Math.floor(rng() * cands.length)] || GEAR_TEMPLATES[0];
      const uid = `g-tb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      sanctuary.state.gears.push({ uid, templateId: tpl.id, plus: 0 });
      drops.push(`🎁[${rarity}]${tpl.name}`);
    }
  }

  if (isEndless) {
    rl.endlessWave = wave + 1;
    if (wave > (rl.bestEndless || 0)) rl.bestEndless = wave;
  } else {
    rl.wave = wave + 1;
    if (rl.wave > (rl.bestWave || 1)) rl.bestWave = rl.wave;
  }

  if (isBoss && (rl.relics || []).length < 12) {
    rl.pendingChoice = rollThreeRelics(rng);
  }
  rl.lastOfflineAt = Date.now();

  const note = `${isEndless ? "♾️" : ""}W${wave}${isBoss ? "👑" : ""} +${fish}🐟 +${chips}🧩${gem ? ` +${gem}💎` : ""}${drops.length ? " " + drops.join(" ") : ""}`;
  rl.recentLoot = [note, ...(rl.recentLoot || [])].slice(0, 8);
  return { waveCleared: wave, isBoss, fish, chips, gem, exp, drops, dropRarity, pendingChoice: rl.pendingChoice, note };
}

function computeSquadStats(sanctuary) {
  const rl = sanctuary.state.roguelike;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);
  const ocActive = Date.now() < (rl.overclockUntil || 0);
  const ocMult = ocActive ? (2.0 + rBonus.ocPct / 100) : 1.0;

  const squadIds = (rl.squadIds || [sanctuary.state.activeCatId]).filter((id) => sanctuary.state.cats[id]);
  if (!squadIds.length) squadIds.push(sanctuary.state.activeCatId);

  let totalAtk = 0, totalHp = 0, maxCrit = 10;
  const members = squadIds.slice(0, 3).map((id) => {
    const st = sanctuary.computeCatStats(id);
    const c = sanctuary.state.cats[id];
    totalAtk += st.atk;
    totalHp += st.hp;
    if (st.crit > maxCrit) maxCrit = st.crit;
    return { id, nickname: c.nickname, lv: c.lv, power: st.power, atk: st.atk, hp: st.hp };
  });

  const squadMult = members.length >= 3 ? 1.25 : members.length === 2 ? 1.12 : 1.0;
  const dmgMult = (1 + (rBonus.dmgPct + relBonus.dmgPct) / 100) * squadMult * ocMult;
  const spdMult = 1 + (rBonus.spdPct + relBonus.spdPct) / 100;
  const dps = Math.max(18, Math.round(totalAtk * dmgMult * spdMult));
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
    pack: generateWavePack(rl),
  };
}

module.exports = {
  CYBER_MAPS,
  ELITE_AFFIXES,
  ENEMY_TYPES,
  ROGUE_RELICS,
  RUNE_TREE,
  defaultRoguelikeState,
  getMap,
  runeCost,
  computeRuneBonuses,
  computeRelicBonuses,
  generateWavePack,
  resolveWaveClear,
  computeSquadStats,
};
