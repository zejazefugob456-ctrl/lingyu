// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cyber-Cat Taskbar Hero (v3.2.0):
// - 7 Chapters x 12 Stages = 84 Balanced Stages + Endless Abyss Mode
// - 6 Distinct Cyber-Cat Hero Classes (each with unique sprite, stats, role & skills)
// - 5 Tangible Treasure Chest Tiers -> 8 Diablo-Grade Equipment Rarities with Random Affixes
// - 12 Stacking Roguelike Relics + 12-Node 4-Branch Rune Tree (Free Respec)
// - Lingyu Voice Overclock Synergy & Offline Idle Loot

const HERO_CLASSES = [
  {
    id: "hero_paladin", name: "圣盾重猫·铁壁", role: "坦克", roleIcon: "🛡️", element: "light",
    sprite: "hero_paladin.png", unlockAt: "1-1", projColor: "#fbbf24",
    base: { hp: 520, atk: 34, def: 38, spd: 95, crit: 10, cdmg: 150 },
    skillName: "圣光壁垒", skillDesc: "前排承伤并为全队提供 +15% 减伤与反击",
  },
  {
    id: "hero_mage", name: "星穹法猫·灵犀", role: "法师", roleIcon: "🔮", element: "water",
    sprite: "hero_mage.png", unlockAt: "1-1", projColor: "#60a5fa",
    base: { hp: 310, atk: 58, def: 18, spd: 108, crit: 18, cdmg: 170 },
    skillName: "星穹奥术爆", skillDesc: "释放贯穿星光弹，同时伤害前排 2 名敌人",
  },
  {
    id: "hero_priest", name: "樱花牧猫·甜心", role: "牧师", roleIcon: "💚", element: "wind",
    sprite: "chibi_mascot.png", unlockAt: "1-1", projColor: "#38d9b5",
    base: { hp: 360, atk: 38, def: 24, spd: 112, crit: 12, cdmg: 155 },
    skillName: "樱舞祝福", skillDesc: "全队攻击力 +14%、暴击率 +6%，并持续回复",
  },
  {
    id: "hero_blade", name: "疾风剑猫·影刃", role: "刺客", roleIcon: "⚔️", element: "wind",
    sprite: "hero_blade.png", unlockAt: "1-12", projColor: "#22d3ee",
    base: { hp: 330, atk: 62, def: 20, spd: 132, crit: 26, cdmg: 185 },
    skillName: "瞬影双刀斩", skillDesc: "极高攻速与暴击，暴击时附加额外 30% 斩击",
  },
  {
    id: "hero_ranger", name: "霓虹游猫·猎手", role: "游侠", roleIcon: "🏹", element: "thunder",
    sprite: "hero_ranger.png", unlockAt: "2-12", projColor: "#c084fc",
    base: { hp: 320, atk: 60, def: 19, spd: 124, crit: 24, cdmg: 190 },
    skillName: "雷霆穿甲箭", skillDesc: "无视 25% 防御，对精英与 Boss 额外 +22% 伤害",
  },
  {
    id: "hero_berserker", name: "炼狱炎猫·焚天", role: "狂战", roleIcon: "🔥", element: "fire",
    sprite: "hero_berserker.png", unlockAt: "3-12", projColor: "#fb7185",
    base: { hp: 430, atk: 66, def: 26, spd: 110, crit: 20, cdmg: 180 },
    skillName: "熔核烈焰斩", skillDesc: "附带持续灼烧，Boss 战伤害提升 28%",
  },
];

const CHAPTERS = [
  { id: 1, name: "霓虹夜市",   icon: "🌃", bg1: "#0c1824", bg2: "#13293d", accent: "#38d9b5", bonus: "小鱼干 +25%",   boss: "霓虹机甲犬王",   chestBias: 0 },
  { id: 2, name: "量子机房",   icon: "💾", bg1: "#0e152b", bg2: "#182447", accent: "#60a5fa", bonus: "赛博芯片 +30%", boss: "过热机柜巨像",   chestBias: 1 },
  { id: 3, name: "暗网回廊",   icon: "🌌", bg1: "#18102b", bg2: "#291845", accent: "#c084fc", bonus: "宝箱掉率 +25%", boss: "幽灵防火墙领主", chestBias: 1 },
  { id: 4, name: "熔岩算力厂", icon: "🔥", bg1: "#261214", bg2: "#3d1a1e", accent: "#fb923c", bonus: "强化石 +35%",   boss: "熔核矿机巨龙",   chestBias: 2 },
  { id: 5, name: "极寒液冷库", icon: "❄️", bg1: "#0c1e2e", bg2: "#12324a", accent: "#22d3ee", bonus: "灵核掉率 +35%", boss: "绝对零度守卫",   chestBias: 2 },
  { id: 6, name: "星穹电网",   icon: "⚡", bg1: "#1a182c", bg2: "#2c2447", accent: "#fbbf24", bonus: "高阶箱 +40%",   boss: "雷霆矩阵皇",     chestBias: 3 },
  { id: 7, name: "终焉主脑核", icon: "👑", bg1: "#220e24", bg2: "#381533", accent: "#fb7185", bonus: "星穹装备高爆",  boss: "赛博终焉主脑",   chestBias: 4 },
];

const EQUIP_RARITIES = [
  { id: "common",    name: "普通", color: "#9ca3af", mult: 1.00, affixes: 1, dust: 8 },
  { id: "uncommon",  name: "优秀", color: "#4ade80", mult: 1.24, affixes: 1, dust: 16 },
  { id: "rare",      name: "精良", color: "#60a5fa", mult: 1.52, affixes: 2, dust: 28 },
  { id: "epic",      name: "史诗", color: "#c084fc", mult: 1.88, affixes: 2, dust: 50 },
  { id: "legendary", name: "传说", color: "#fbbf24", mult: 2.35, affixes: 3, dust: 90 },
  { id: "mythic",    name: "神话", color: "#fb7185", mult: 2.95, affixes: 3, dust: 150 },
  { id: "immortal",  name: "不朽", color: "#38d9b5", mult: 3.65, affixes: 4, dust: 240 },
  { id: "celestial", name: "星穹", color: "#f472b6", mult: 4.60, affixes: 4, dust: 400 },
];

const CHEST_TIERS = [
  { id: "wood",     name: "木质补给箱", icon: "📦", color: "#cbd5e1", weights: [45, 35, 16, 4,  0,  0,  0, 0] },
  { id: "silver",   name: "精良银宝箱", icon: "🧰", color: "#60a5fa", weights: [12, 28, 35, 19, 5,  1,  0, 0] },
  { id: "purple",   name: "史诗紫宝箱", icon: "🔮", color: "#c084fc", weights: [0,  10, 26, 36, 20, 6,  2, 0] },
  { id: "gold",     name: "传说金宝箱", icon: "👑", color: "#fbbf24", weights: [0,  0,  10, 26, 36, 19, 7, 2] },
  { id: "star",     name: "神话星穹箱", icon: "🌟", color: "#38d9b5", weights: [0,  0,  0,  12, 28, 32, 20,8] },
];

const GEAR_SLOTS = [
  { slot: "weapon", names: ["能量光刃", "赛博猫爪", "星穹法杖", "雷霆长弓", "熔核巨剑", "量子魔导炮"] },
  { slot: "armor",  names: ["纳米战甲", "流光披风", "星盾胸铠", "暗影风衣", "极寒护甲", "宇宙猫神袍"] },
  { slot: "charm",  names: ["超频芯片", "翡翠铃铛", "星核吊坠", "暴击目镜", "灵犀护符", "终焉核心"] },
];

const AFFIX_POOL = [
  { key: "crit",   label: "暴击率", unit: "%", base: 2.2 },
  { key: "cdmg",   label: "暴击伤害", unit: "%", base: 6.5 },
  { key: "spdPct", label: "攻击速度", unit: "%", base: 3.0 },
  { key: "bossPct",label: "Boss增伤", unit: "%", base: 5.5 },
  { key: "dropPct",label: "宝箱爆率", unit: "%", base: 4.0 },
  { key: "hpPct",  label: "生命加成", unit: "%", base: 5.0 },
];

const ROGUE_RELICS = [
  { id: "r_chain",  name: "连锁闪电链", rarity: "SSR", icon: "⚡", desc: "全队最终伤害 +32%",             stat: { dmgPct: 32 } },
  { id: "r_multi",  name: "多重爪影",   rarity: "SSR", icon: "🐾", desc: "攻速 +25%，伤害 +12%",           stat: { spdPct: 25, dmgPct: 12 } },
  { id: "r_crit",   name: "过载暴击镜", rarity: "SR",  icon: "🎯", desc: "暴击率 +16%，暴伤 +30%",         stat: { crit: 16, cdmg: 30 } },
  { id: "r_exec",   name: "斩杀协议",   rarity: "UR",  icon: "🗡️", desc: "对 Boss 伤害 +45%，伤害 +15%",   stat: { bossDmgPct: 45, dmgPct: 15 } },
  { id: "r_magnet", name: "宝箱磁力场", rarity: "SSR", icon: "🎁", desc: "关卡宝箱掉率 +30%，鱼干 +25%",   stat: { chestPct: 30, lootPct: 25 } },
  { id: "r_armor",  name: "量子破甲弹", rarity: "SR",  icon: "💥", desc: "穿透护甲，最终伤害 +22%",        stat: { dmgPct: 22 } },
  { id: "r_turbo",  name: "液氮超频器", rarity: "SR",  icon: "🚀", desc: "全队攻速 +20%",                  stat: { spdPct: 20 } },
  { id: "r_star",   name: "星灵共鸣器", rarity: "UR",  icon: "🌟", desc: "伤害 +24%，攻速 +18%，暴击 +10%", stat: { dmgPct: 24, spdPct: 18, crit: 10 } },
];

const RUNE_TREE = [
  { id: "rune_atk",     branch: "combat", name: "赛博利爪", icon: "⚔️", maxLv: 20, baseCost: 15, desc: "全队伤害 +7%/级",        perLv: { dmgPct: 7 } },
  { id: "rune_spd",     branch: "combat", name: "超频核心", icon: "⚡", maxLv: 15, baseCost: 18, desc: "全队攻速 +5%/级",        perLv: { spdPct: 5 } },
  { id: "rune_crit",    branch: "combat", name: "致命算法", icon: "🎯", maxLv: 15, baseCost: 20, desc: "全队暴击 +2.5%/级",      perLv: { crit: 2.5 } },
  { id: "rune_fish",    branch: "econ",   name: "鱼干挖矿", icon: "🐟", maxLv: 20, baseCost: 14, desc: "小鱼干产出 +9%/级",      perLv: { fishPct: 9 } },
  { id: "rune_chip",    branch: "econ",   name: "芯片超采", icon: "🧩", maxLv: 20, baseCost: 16, desc: "赛博芯片 +10%/级",       perLv: { chipPct: 10 } },
  { id: "rune_gem",     branch: "econ",   name: "星晶提纯", icon: "💎", maxLv: 12, baseCost: 25, desc: "Boss 星灵晶 +8%/级",     perLv: { gemPct: 8 } },
  { id: "rune_chest",   branch: "loot",   name: "宝箱雷达", icon: "🎁", maxLv: 15, baseCost: 22, desc: "关卡宝箱掉率 +4%/级",    perLv: { chestPct: 4 } },
  { id: "rune_dust",    branch: "loot",   name: "星尘熔炼", icon: "🌟", maxLv: 15, baseCost: 18, desc: "分解星尘 +12%/级",       perLv: { dustPct: 12 } },
  { id: "rune_core",    branch: "loot",   name: "灵核探测", icon: "🔮", maxLv: 10, baseCost: 30, desc: "Boss 灵核掉率 +4%/级",   perLv: { corePct: 4 } },
  { id: "rune_oc_dur",  branch: "lingyu", name: "超频延展", icon: "🎙️", maxLv: 10, baseCost: 20, desc: "语音超频 +2秒/级",       perLv: { ocSec: 2 } },
  { id: "rune_oc_pow",  branch: "lingyu", name: "声波增幅", icon: "🌊", maxLv: 10, baseCost: 24, desc: "超频倍率 +15%/级",       perLv: { ocPct: 15 } },
  { id: "rune_offline", branch: "lingyu", name: "离线托管", icon: "🌙", maxLv: 12, baseCost: 18, desc: "离线收益 +10%/级",       perLv: { offlinePct: 10 } },
];

function stageIndex(ch, st) {
  return (ch - 1) * 12 + st; // 1..84
}

function parseStageCode(code) {
  const m = /^(\d+)-(\d+)$/.exec(String(code || "1-1"));
  const ch = m ? Math.max(1, Math.min(7, parseInt(m[1], 10))) : 1;
  const st = m ? Math.max(1, Math.min(12, parseInt(m[2], 10))) : 1;
  return { ch, st, idx: stageIndex(ch, st), code: `${ch}-${st}` };
}

function defaultRoguelikeState() {
  return {
    overlayMode: "taskbar",
    playMode: "stage", // "stage" | "endless"
    chapter: 1,
    stage: 1,
    maxStageIdx: 1, // 1..84 unlocked progress
    autoAdvance: true,
    endlessWave: 1,
    bestEndless: 0,
    heroes: {
      hero_paladin: { id: "hero_paladin", lv: 1, exp: 0, gear: { weapon: null, armor: null, charm: null } },
      hero_mage:    { id: "hero_mage",    lv: 1, exp: 0, gear: { weapon: null, armor: null, charm: null } },
      hero_priest:  { id: "hero_priest",  lv: 1, exp: 0, gear: { weapon: null, armor: null, charm: null } },
    },
    squadHeroIds: ["hero_paladin", "hero_mage", "hero_priest"],
    chests: { wood: 2, silver: 1, purple: 0, gold: 0, star: 0 },
    lootBag: [], // Array<{ uid, name, slot, rarityIdx, rarityId, rarityName, color, iLv, atk, hp, def, affixes, plus }>
    chips: 50,
    totalKills: 0,
    relics: [],
    pendingChoice: null,
    runes: {},
    overclockUntil: 0,
    lastOfflineAt: Date.now(),
    recentLoot: [],
  };
}

function runeCost(rune, currentLv) {
  return Math.round(rune.baseCost * Math.pow(1.28, currentLv));
}

function computeRuneBonuses(runes = {}) {
  const out = {
    dmgPct: 0, spdPct: 0, crit: 0,
    fishPct: 0, chipPct: 0, gemPct: 0,
    chestPct: 0, dustPct: 0, corePct: 0,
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
  const out = { dmgPct: 0, spdPct: 0, crit: 0, cdmg: 0, bossDmgPct: 0, lootPct: 0, chestPct: 0 };
  for (const id of relicIds) {
    const rel = ROGUE_RELICS.find((x) => x.id === id);
    if (!rel) continue;
    for (const [k, v] of Object.entries(rel.stat)) out[k] = (out[k] || 0) + v;
  }
  return out;
}

function heroExpNext(lv) {
  return Math.round(140 * Math.pow(lv, 1.65) + lv * 60);
}

function computeHeroStats(rl, heroId, sanctuaryBoost = 1.0) {
  const tpl = HERO_CLASSES.find((h) => h.id === heroId);
  const inst = rl.heroes?.[heroId];
  if (!tpl || !inst) return null;
  const lvScale = 1 + (inst.lv - 1) * 0.11;
  let hp = tpl.base.hp * lvScale * sanctuaryBoost;
  let atk = tpl.base.atk * lvScale * sanctuaryBoost;
  let def = tpl.base.def * lvScale * sanctuaryBoost;
  let spd = tpl.base.spd + Math.floor((inst.lv - 1) * 0.5);
  let crit = tpl.base.crit;
  let cdmg = tpl.base.cdmg;
  let bossPct = 0, dropPct = 0;

  for (const slot of ["weapon", "armor", "charm"]) {
    const uid = inst.gear?.[slot];
    if (!uid) continue;
    const g = (rl.lootBag || []).find((x) => x.uid === uid);
    if (!g) continue;
    const pMult = 1 + (g.plus || 0) * 0.12;
    hp += Math.round((g.hp || 0) * pMult);
    atk += Math.round((g.atk || 0) * pMult);
    def += Math.round((g.def || 0) * pMult);
    for (const af of g.affixes || []) {
      if (af.key === "crit") crit += af.val;
      else if (af.key === "cdmg") cdmg += af.val;
      else if (af.key === "spdPct") spd += af.val;
      else if (af.key === "bossPct") bossPct += af.val;
      else if (af.key === "dropPct") dropPct += af.val;
      else if (af.key === "hpPct") hp *= (1 + af.val / 100);
    }
  }
  hp = Math.round(hp); atk = Math.round(atk); def = Math.round(def); spd = Math.round(spd);
  crit = Math.min(95, Number(crit.toFixed(1)));
  cdmg = Math.round(cdmg);
  const power = Math.round(hp * 0.35 + atk * 4.5 + def * 2.5 + spd * 1.8 + crit * 9);
  return { hp, atk, def, spd, crit, cdmg, bossPct, dropPct, power };
}

function generateStagePack(rl, rng = Math.random) {
  const isEndless = rl.playMode === "endless";
  const ch = isEndless ? (((Math.floor(((rl.endlessWave || 1) - 1) / 5)) % 7) + 1) : (rl.chapter || 1);
  const st = isEndless ? (rl.endlessWave || 1) : (rl.stage || 1);
  const chap = CHAPTERS[ch - 1] || CHAPTERS[0];
  const effIdx = isEndless ? Math.round(st * 1.35) : stageIndex(ch, st);
  const isChapterBoss = !isEndless && st === 12;
  const isMiniBoss = isEndless ? (st % 5 === 0) : (st === 4 || st === 8);
  const isBoss = isChapterBoss || isMiniBoss;

  // Carefully balanced exponential difficulty curve across 84 stages
  const scale = Math.pow(1.135, Math.max(0, effIdx - 1));
  const enemies = [];

  if (isBoss) {
    const bossHp = Math.round(290 * scale * (isChapterBoss ? 2.1 : 1.45));
    enemies.push({
      id: `boss-${effIdx}`,
      sprite: "mon_boss.png",
      name: isChapterBoss ? `${chap.boss}` : `精英·${chap.name}守卫`,
      isBoss: true,
      hp: bossHp,
      maxHp: bossHp,
      atk: Math.round(22 * Math.pow(1.11, effIdx)),
      affix: isChapterBoss ? "👑章节Boss" : "⚡精英首领",
      affixColor: isChapterBoss ? "#fbbf24" : "#c084fc",
    });
    for (let i = 0; i < 2; i++) {
      const isDrone = i % 2 === 1;
      const mhp = Math.round(90 * scale);
      enemies.push({
        id: `escort-${effIdx}-${i}`,
        sprite: isDrone ? "mon_drone.png" : "mon_hound.png",
        name: isDrone ? "浮游激光蜂" : "赛博机甲犬",
        isBoss: false,
        hp: mhp,
        maxHp: mhp,
        atk: Math.round(13 * Math.pow(1.10, effIdx)),
      });
    }
  } else {
    const count = effIdx >= 10 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const isDrone = i % 2 === 1;
      const isElite = i === 0 && rng() < 0.35;
      const hp = Math.round(100 * scale * (isElite ? 1.4 : 1.0));
      enemies.push({
        id: `mob-${effIdx}-${i}`,
        sprite: isDrone ? "mon_drone.png" : "mon_hound.png",
        name: isElite ? "精英机甲犬" : (isDrone ? "浮游激光蜂" : "赛博机甲犬"),
        isBoss: false,
        affix: isElite ? "🛡️铁壁" : "",
        affixColor: "#60a5fa",
        hp,
        maxHp: hp,
        atk: Math.round(13 * Math.pow(1.10, effIdx)),
      });
    }
  }

  return {
    playMode: rl.playMode || "stage",
    chapter: ch,
    stage: st,
    code: isEndless ? `♾️ 第${st}层` : `${ch}-${st}`,
    mapName: `${chap.icon} ${chap.name}`,
    bg1: chap.bg1,
    bg2: chap.bg2,
    accent: chap.accent,
    isBoss,
    isChapterBoss,
    enemies,
  };
}

function rollChestDrop(rl, isBoss, isChapterBoss, chestBonusPct, rng = Math.random) {
  const baseChance = isChapterBoss ? 0.95 : (isBoss ? 0.65 : 0.36);
  if (rng() > Math.min(0.98, baseChance * (1 + chestBonusPct / 100))) return null;
  const ch = rl.playMode === "endless" ? Math.min(7, 1 + Math.floor((rl.endlessWave || 1) / 8)) : (rl.chapter || 1);
  const bias = (CHAPTERS[ch - 1]?.chestBias || 0) + (isChapterBoss ? 2 : isBoss ? 1 : 0);
  const roll = rng() * 100 + bias * 14;
  if (roll >= 130) return "star";
  if (roll >= 102) return "gold";
  if (roll >= 74) return "purple";
  if (roll >= 42) return "silver";
  return "wood";
}

function openTreasureChest(rl, chestTierId, rng = Math.random) {
  const tier = CHEST_TIERS.find((c) => c.id === chestTierId);
  if (!tier) throw Error("宝箱类型无效");
  if ((rl.chests?.[chestTierId] || 0) <= 0) throw Error(`没有可开启的「${tier.name}」`);
  rl.chests[chestTierId]--;

  // Weighted rarity roll across 8 equipment tiers
  const totalW = tier.weights.reduce((a, b) => a + b, 0);
  let r = rng() * totalW;
  let rarityIdx = 0;
  for (let i = 0; i < tier.weights.length; i++) {
    r -= tier.weights[i];
    if (r <= 0) { rarityIdx = i; break; }
  }
  const rar = EQUIP_RARITIES[rarityIdx];
  const slotDef = GEAR_SLOTS[Math.floor(rng() * GEAR_SLOTS.length)];
  const iLv = Math.max(1, Math.min(100, (rl.maxStageIdx || 1) + Math.floor(rng() * 3)));
  const name = slotDef.names[Math.min(slotDef.names.length - 1, Math.floor(rarityIdx / 1.4))];
  const lvFactor = 1 + (iLv - 1) * 0.10;
  const atk = slotDef.slot === "weapon" ? Math.round(14 * lvFactor * rar.mult) : Math.round(4 * lvFactor * rar.mult);
  const hp = slotDef.slot === "armor" ? Math.round(85 * lvFactor * rar.mult) : Math.round(28 * lvFactor * rar.mult);
  const def = slotDef.slot === "armor" ? Math.round(12 * lvFactor * rar.mult) : Math.round(4 * lvFactor * rar.mult);

  // Roll 1-4 unique random sub-affixes
  const pool = [...AFFIX_POOL];
  const affixes = [];
  for (let i = 0; i < rar.affixes && pool.length; i++) {
    const pick = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const val = Number((pick.base * (0.85 + rng() * 0.4) * (1 + rarityIdx * 0.25)).toFixed(1));
    affixes.push({ key: pick.key, name: pick.label, label: pick.label, unit: pick.unit, val });
  }

  const item = {
    uid: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    slot: slotDef.slot,
    rarityIdx,
    rarity: rar.id,
    rarityId: rar.id,
    rarityName: rar.name,
    rarityColor: rar.color,
    color: rar.color,
    ilv: iLv,
    iLv,
    base: { atk, hp, def },
    atk, hp, def,
    affixes,
    plus: 0,
  };
  rl.lootBag = [item, ...(rl.lootBag || [])].slice(0, 80);
  return { tier, item };
}

function rollThreeRelics(rng = Math.random) {
  const pool = [...ROGUE_RELICS];
  const out = [];
  while (out.length < 3 && pool.length) {
    out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
  }
  return out;
}

function resolveStageClear(sanctuary, { rng = Math.random } = {}) {
  const rl = sanctuary.state.roguelike;
  const isEndless = rl.playMode === "endless";
  const ch = rl.chapter || 1;
  const st = rl.stage || 1;
  const idx = isEndless ? (rl.endlessWave || 1) : stageIndex(ch, st);
  const isChapterBoss = !isEndless && st === 12;
  const isBoss = isChapterBoss || (isEndless ? st % 5 === 0 : (st === 4 || st === 8));
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);

  const scale = Math.pow(1.11, Math.max(0, idx - 1));
  const fish = Math.round((20 + idx * 4) * scale * (1 + (rBonus.fishPct + relBonus.lootPct) / 100) * (isBoss ? 2.2 : 1));
  const chips = Math.round((5 + idx * 1.1) * (1 + (rBonus.chipPct + relBonus.lootPct) / 100) * (isBoss ? 2.5 : 1));
  const gem = isChapterBoss ? Math.round(45 + ch * 18) : (isBoss ? Math.round(14 + idx * 0.5) : (rng() < 0.25 ? 3 : 0));
  const heroExp = Math.round((24 + idx * 5) * (isBoss ? 2.0 : 1));

  sanctuary.state.currencies.fish += fish;
  sanctuary.state.currencies.gem += gem;
  rl.chips = (rl.chips || 0) + chips;
  rl.totalKills = (rl.totalKills || 0) + 3;

  // Level up active 3 squad heroes & active Sanctuary cat
  for (const hid of rl.squadHeroIds || []) {
    const h = rl.heroes?.[hid];
    if (!h) continue;
    h.exp += heroExp;
    while (h.lv < 100 && h.exp >= heroExpNext(h.lv)) {
      h.exp -= heroExpNext(h.lv);
      h.lv++;
    }
  }
  sanctuary.addExp(sanctuary.state.activeCatId, Math.round(heroExp * 0.8));

  // Unlock heroes on Chapter 1-12 / 2-12 / 3-12 clears!
  const unlockedMsg = [];
  if (!isEndless) {
    const curCode = `${ch}-${st}`;
    for (const hc of HERO_CLASSES) {
      if (hc.unlockAt === curCode && !rl.heroes[hc.id]) {
        rl.heroes[hc.id] = { id: hc.id, lv: Math.max(1, ch * 5), exp: 0, gear: { weapon: null, armor: null, charm: null } };
        unlockedMsg.push(`🎉解锁新职业【${hc.name}】`);
      }
    }
  }

  // Boss core drop
  const drops = [];
  if (isBoss && rng() < Math.min(0.85, 0.25 + rBonus.corePct / 100)) {
    sanctuary.state.currencies.cores = (sanctuary.state.currencies.cores || 0) + 1;
    drops.push("🔮+1灵核");
  }

  // Tangible Treasure Chest drop!
  const chestId = rollChestDrop(rl, isBoss, isChapterBoss, rBonus.chestPct + relBonus.chestPct, rng);
  if (chestId) {
    rl.chests = rl.chests || { wood: 0, silver: 0, purple: 0, gold: 0, star: 0 };
    rl.chests[chestId] = (rl.chests[chestId] || 0) + 1;
    const ct = CHEST_TIERS.find((x) => x.id === chestId);
    drops.push(`${ct.icon}${ct.name}`);
  }

  // Advance progress & stage
  if (isEndless) {
    rl.endlessWave = (rl.endlessWave || 1) + 1;
    if (idx > (rl.bestEndless || 0)) rl.bestEndless = idx;
  } else {
    const nextIdx = Math.min(84, idx + 1);
    if (nextIdx > (rl.maxStageIdx || 1)) rl.maxStageIdx = nextIdx;
    if (rl.autoAdvance !== false && idx < 84) {
      rl.chapter = Math.floor((nextIdx - 1) / 12) + 1;
      rl.stage = ((nextIdx - 1) % 12) + 1;
    }
  }

  if (isBoss && (rl.relics || []).length < 10) {
    rl.pendingChoice = rollThreeRelics(rng);
  }
  rl.lastOfflineAt = Date.now();

  const label = isEndless ? `♾️${idx}层` : `${ch}-${st}`;
  const note = `${label}${isBoss ? "👑" : ""} +${fish}🐟 +${chips}🧩${gem ? ` +${gem}💎` : ""}${drops.length ? " " + drops.join(" ") : ""}${unlockedMsg.length ? " " + unlockedMsg.join(" ") : ""}`;
  rl.recentLoot = [note, ...(rl.recentLoot || [])].slice(0, 8);
  return { stageCleared: label, isBoss, fish, chips, gem, chestId, drops, pendingChoice: rl.pendingChoice, note };
}

function computeSquadStats(sanctuary) {
  const rl = sanctuary.state.roguelike;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);
  const ocActive = Date.now() < (rl.overclockUntil || 0);
  const ocMult = ocActive ? (2.0 + rBonus.ocPct / 100) : 1.0;

  // Tie Sanctuary Cat Sanctuary power cleanly as a global resonance multiplier!
  const activeCatPower = sanctuary.computeCatStats(sanctuary.state.activeCatId)?.power || 300;
  const sanctuaryBoost = 1 + Math.min(2.5, activeCatPower / 2500);

  const squadIds = (rl.squadHeroIds || ["hero_paladin", "hero_mage", "hero_priest"]).filter((id) => rl.heroes?.[id]);
  const hasPriest = squadIds.includes("hero_priest");
  const priestAtkMult = hasPriest ? 1.14 : 1.0;
  const priestCritAdd = hasPriest ? 6 : 0;

  let totalAtk = 0, totalHp = 0, maxCrit = 10;
  const members = squadIds.slice(0, 3).map((id) => {
    const tpl = HERO_CLASSES.find((h) => h.id === id);
    const st = computeHeroStats(rl, id, sanctuaryBoost);
    const inst = rl.heroes[id];
    totalAtk += st.atk;
    totalHp += st.hp;
    if (st.crit > maxCrit) maxCrit = st.crit;
    return {
      id, name: tpl.name, role: tpl.role, roleIcon: tpl.roleIcon,
      sprite: tpl.sprite, projColor: tpl.projColor,
      lv: inst.lv, ...st,
    };
  });

  const dmgMult = (1 + (rBonus.dmgPct + relBonus.dmgPct) / 100) * priestAtkMult * ocMult;
  const spdMult = 1 + (rBonus.spdPct + relBonus.spdPct) / 100;
  const dps = Math.max(22, Math.round(totalAtk * dmgMult * spdMult));
  const critChance = ocActive ? 100 : Math.min(95, Number((maxCrit + priestCritAdd + rBonus.crit + relBonus.crit).toFixed(1)));

  const totalChests = Object.values(rl.chests || {}).reduce((a, b) => a + (b || 0), 0);

  return {
    members,
    dps,
    totalHp,
    critChance,
    spdMult: Number(spdMult.toFixed(2)),
    overclockActive: ocActive,
    overclockRemainingSec: ocActive ? Math.max(0, Math.ceil((rl.overclockUntil - Date.now()) / 1000)) : 0,
    totalChests,
    pack: generateStagePack(rl),
  };
}

module.exports = {
  HERO_CLASSES,
  CHAPTERS,
  EQUIP_RARITIES,
  CHEST_TIERS,
  ROGUE_RELICS,
  RUNE_TREE,
  stageIndex,
  parseStageCode,
  defaultRoguelikeState,
  runeCost,
  heroExpNext,
  computeRuneBonuses,
  computeRelicBonuses,
  computeHeroStats,
  generateStagePack,
  openTreasureChest,
  resolveStageClear,
  computeSquadStats,
};
