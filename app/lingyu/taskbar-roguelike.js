// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cyber-Cat Taskbar Hero (v3.3.0 AAA Edition):
// - 7 Chapters x 12 Stages = 84 Balanced Stages + Endless Abyss Mode
// - 6 Distinct Cyber-Cat Hero Classes (unique studio sprites, stats, skills & 3-Piece Resonance)
// - 5 Treasure Chest Tiers -> 8 Diablo-Grade Equipment Rarities + Enhance (+1~+15) + Reforge + Lock + Auto-Equip
// - 33-Node Interconnected Constellation Rune Tree (1 Origin + 4 Paths + Keystones + Mythic Capstones + 3 Presets)
// - Lifetime Achievements + Lingyu Voice Overclock Synergy + Offline Idle Loot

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
  { id: "uncommon",  name: "优秀", color: "#4ade80", mult: 1.25, affixes: 1, dust: 16 },
  { id: "rare",      name: "精良", color: "#38bdf8", mult: 1.55, affixes: 2, dust: 30 },
  { id: "epic",      name: "史诗", color: "#c084fc", mult: 1.95, affixes: 2, dust: 60 },
  { id: "legendary", name: "传说", color: "#fbbf24", mult: 2.45, affixes: 3, dust: 120 },
  { id: "mythic",    name: "神话", color: "#fb7185", mult: 3.10, affixes: 3, dust: 240 },
  { id: "immortal",  name: "不朽", color: "#f97316", mult: 3.90, affixes: 4, dust: 450 },
  { id: "celestial", name: "星穹", color: "#2dd4bf", mult: 5.00, affixes: 4, dust: 800 },
];

const CHEST_TIERS = [
  { id: "wood",   name: "木质补给箱", icon: "📦", color: "#a8a29e", weights: [45, 35, 16, 4, 0, 0, 0, 0] },
  { id: "silver", name: "秘银战术箱", icon: "🧰", color: "#38bdf8", weights: [10, 32, 36, 17, 5, 0, 0, 0] },
  { id: "purple", name: "史诗量子箱", icon: "🟣", color: "#c084fc", weights: [0, 8, 30, 38, 18, 5, 1, 0] },
  { id: "gold",   name: "传说星辉箱", icon: "👑", color: "#fbbf24", weights: [0, 0, 10, 30, 36, 17, 6, 1] },
  { id: "star",   name: "星穹终焉箱", icon: "🌟", color: "#2dd4bf", weights: [0, 0, 0, 12, 28, 32, 20, 8] },
];

// Full 7-Slot Body Equipment System (balanced per-slot stat weights!)
const GEAR_SLOTS = [
  { slot: "weapon", label: "武器", icon: "⚔️", wAtk: 1.00, wHp: 0.12, wDef: 0.08, names: ["脉冲光刃", "等离子法杖", "量子双刀", "雷霆光弓", "熔核巨斧", "星穹圣剑"] },
  { slot: "helm",   label: "头盔", icon: "🪖", wAtk: 0.22, wHp: 0.52, wDef: 0.58, names: ["霓虹护目盔", "量子感知冠", "星辉猫耳盔", "暗影夜视帽", "极寒冰晶冠", "星穹神王冕"] },
  { slot: "armor",  label: "胸甲", icon: "🛡️", wAtk: 0.12, wHp: 1.00, wDef: 1.00, names: ["纳米战甲", "流光披风", "星盾胸铠", "暗影风衣", "极寒护甲", "宇宙猫神袍"] },
  { slot: "gloves", label: "护手", icon: "🧤", wAtk: 0.62, wHp: 0.24, wDef: 0.30, names: ["钛金爪套", "等离子拳套", "量子疾风手", "暗夜利爪", "熔核臂铠", "星穹圣手"] },
  { slot: "boots",  label: "战靴", icon: "👢", wAtk: 0.20, wHp: 0.48, wDef: 0.48, names: ["磁悬浮靴", "超频推进靴", "星影步履", "暗网疾行靴", "霜冻踏雪靴", "星穹流光靴"] },
  { slot: "ring",   label: "戒指", icon: "💍", wAtk: 0.58, wHp: 0.18, wDef: 0.16, names: ["脉冲指环", "量子共振戒", "暴击星钻戒", "暗影血玉戒", "极寒魔戒", "终焉星穹戒"] },
  { slot: "amulet", label: "项链", icon: "📿", wAtk: 0.42, wHp: 0.42, wDef: 0.38, names: ["超频芯片链", "翡翠铃铛链", "星核吊坠", "灵犀护符", "炽炎龙心坠", "终焉主脑核"] },
];
const ALL_SLOT_KEYS = GEAR_SLOTS.map((s) => s.slot);
const SLOT_BY_KEY = Object.fromEntries(GEAR_SLOTS.map((s) => [s.slot, s]));

function normalizeSlot(slot) {
  if (slot === "charm" || slot === "accessory") return "amulet";
  return SLOT_BY_KEY[slot] ? slot : "weapon";
}

function emptyHeroGear() {
  return { weapon: null, helm: null, armor: null, gloves: null, boots: null, ring: null, amulet: null };
}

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

// 33-Node Constellation Rune Tree (960x560 layout, strict prerequisite graph, balanced exponential costs)
const RUNE_TREE = [
  // === CENTER ORIGIN CORE (Tier 0) ===
  {
    id: "rune_origin", branch: "core", tier: 0, x: 480, y: 280, requires: [],
    name: "赛博灵核·原点", icon: "💠", maxLv: 10, baseCost: 10,
    desc: "激活星图原点：全队伤害 +4%、生命 +4%、鱼干 +4%/级",
    perLv: { dmgPct: 4, hpPct: 4, fishPct: 4 },
  },

  // === PATH 1: 锋刃星轨 (COMBAT — Top-Left, Crimson) ===
  {
    id: "rune_atk", branch: "combat", tier: 1, x: 375, y: 220, requires: ["rune_origin"],
    name: "赛博利爪", icon: "⚔️", maxLv: 20, baseCost: 14,
    desc: "全队攻击伤害 +6%/级", perLv: { dmgPct: 6 },
  },
  {
    id: "rune_spd", branch: "combat", tier: 1, x: 330, y: 145, requires: ["rune_atk"],
    name: "超频核心", icon: "⚡", maxLv: 15, baseCost: 18,
    desc: "全队攻击速度 +4.5%/级", perLv: { spdPct: 4.5 },
  },
  {
    id: "rune_crit", branch: "combat", tier: 1, x: 265, y: 220, requires: ["rune_atk"],
    name: "致命算法", icon: "🎯", maxLv: 15, baseCost: 18,
    desc: "全队暴击率 +2.2%/级", perLv: { crit: 2.2 },
  },
  {
    id: "rune_boss", branch: "combat", tier: 2, x: 235, y: 110, requires: ["rune_spd"],
    name: "弑神协议", icon: "🗡️", maxLv: 15, baseCost: 24,
    desc: "对精英与 Boss 伤害 +8%/级", perLv: { bossPct: 8 },
  },
  {
    id: "rune_ult", branch: "combat", tier: 2, x: 365, y: 62, requires: ["rune_spd"],
    name: "奥义蓄能", icon: "🔥", maxLv: 10, baseCost: 24,
    desc: "小队奥义怒气充能 +12%/级", perLv: { ultChargePct: 12 },
  },
  {
    id: "rune_cdmg", branch: "combat", tier: 2, x: 165, y: 195, requires: ["rune_crit"],
    name: "裂星暴伤", icon: "💥", maxLv: 15, baseCost: 24,
    desc: "全队暴击伤害 +9%/级", perLv: { cdmg: 9 },
  },
  {
    id: "key_tyrant", branch: "combat", tier: 3, x: 135, y: 112, requires: ["rune_boss", "rune_cdmg"],
    name: "核心·绝命暴君", icon: "👑", maxLv: 3, baseCost: 65,
    desc: "【关键核心】暴击伤害 +30%/级、暴击率 +6%/级，普攻附带顺劈伤害",
    perLv: { cdmg: 30, crit: 6, dmgPct: 10 },
  },
  {
    id: "cap_orbital", branch: "combat", tier: 4, x: 64, y: 58, requires: ["key_tyrant"],
    name: "终极·星穹轨道炮", icon: "☄️", maxLv: 1, baseCost: 180,
    desc: "【终极基石】全队最终伤害独立 ×1.28，每 5 次攻击降下轨道激光炮",
    perLv: { finalDmgMult: 28, orbitalLaser: 1 },
  },

  // === PATH 2: 铁壁星轨 (GUARD & GROWTH — Bottom-Left, Gold) ===
  {
    id: "rune_hp", branch: "guard", tier: 1, x: 375, y: 340, requires: ["rune_origin"],
    name: "纳米护盾", icon: "🛡️", maxLv: 20, baseCost: 14,
    desc: "全队生命上限 +8%/级", perLv: { hpPct: 8 },
  },
  {
    id: "rune_def", branch: "guard", tier: 1, x: 265, y: 340, requires: ["rune_hp"],
    name: "钛金装甲", icon: "🧱", maxLv: 15, baseCost: 18,
    desc: "全队防御力 +8%/级", perLv: { defPct: 8 },
  },
  {
    id: "rune_exp", branch: "guard", tier: 1, x: 330, y: 415, requires: ["rune_hp"],
    name: "量子悟性", icon: "📘", maxLv: 15, baseCost: 18,
    desc: "猫猫英雄经验获取 +12%/级", perLv: { expPct: 12 },
  },
  {
    id: "rune_synergy", branch: "guard", tier: 2, x: 165, y: 365, requires: ["rune_def"],
    name: "战阵共鸣", icon: "🤝", maxLv: 12, baseCost: 24,
    desc: "三人小队协同伤害 +6%/级", perLv: { dmgPct: 6 },
  },
  {
    id: "rune_forge", branch: "guard", tier: 2, x: 365, y: 498, requires: ["rune_exp"],
    name: "锻造大师", icon: "🔨", maxLv: 10, baseCost: 22,
    desc: "装备强化消耗 -4%/级，洗练词条下限 +3%/级", perLv: { forgeDiscountPct: 4, affixPct: 3 },
  },
  {
    id: "rune_set", branch: "guard", tier: 2, x: 235, y: 450, requires: ["rune_exp"],
    name: "神装共鸣", icon: "✨", maxLv: 12, baseCost: 24,
    desc: "穿戴装备基础属性 +7%/级", perLv: { gearStatPct: 7 },
  },
  {
    id: "key_aegis", branch: "guard", tier: 3, x: 135, y: 448, requires: ["rune_synergy", "rune_set"],
    name: "核心·圣盾转攻", icon: "⚜️", maxLv: 3, baseCost: 65,
    desc: "【关键核心】将全队总防御的 35%/级 转化为额外攻击力",
    perLv: { defToAtkPct: 35 },
  },
  {
    id: "cap_immortal", branch: "guard", tier: 4, x: 64, y: 502, requires: ["key_aegis"],
    name: "终极·不灭猫神阵", icon: "🦁", maxLv: 1, baseCost: 180,
    desc: "【终极基石】全队英雄经验 +40%、最终伤害独立 ×1.22",
    perLv: { expPct: 40, finalDmgMult: 22 },
  },

  // === PATH 3: 秘宝星轨 (LOOT & CHESTS — Top-Right, Violet) ===
  {
    id: "rune_chest", branch: "loot", tier: 1, x: 585, y: 220, requires: ["rune_origin"],
    name: "宝箱雷达", icon: "🎁", maxLv: 15, baseCost: 16,
    desc: "关卡宝箱掉率 +4%/级", perLv: { chestPct: 4 },
  },
  {
    id: "rune_ilv", branch: "loot", tier: 1, x: 630, y: 145, requires: ["rune_chest"],
    name: "精工升阶", icon: "📐", maxLv: 12, baseCost: 20,
    desc: "开箱装备装等 iLv +1/级", perLv: { ilvBonus: 1 },
  },
  {
    id: "rune_dust", branch: "loot", tier: 1, x: 695, y: 220, requires: ["rune_chest"],
    name: "星尘熔炼", icon: "🌟", maxLv: 15, baseCost: 16,
    desc: "装备分解星尘产出 +12%/级", perLv: { dustPct: 12 },
  },
  {
    id: "rune_upgrade", branch: "loot", tier: 2, x: 725, y: 110, requires: ["rune_ilv"],
    name: "宝箱升华", icon: "⬆️", maxLv: 12, baseCost: 26,
    desc: "掉落宝箱有 +4%/级 概率直接晋升更高一档", perLv: { chestUpgradePct: 4 },
  },
  {
    id: "rune_core", branch: "loot", tier: 2, x: 595, y: 62, requires: ["rune_ilv"],
    name: "灵核探测", icon: "🔮", maxLv: 10, baseCost: 26,
    desc: "Boss 灵核掉率 +4%/级", perLv: { corePct: 4 },
  },
  {
    id: "rune_affix", branch: "loot", tier: 2, x: 795, y: 195, requires: ["rune_dust"],
    name: "词条增幅", icon: "💎", maxLv: 12, baseCost: 24,
    desc: "所有装备随机词条数值 +6%/级", perLv: { affixPct: 6 },
  },
  {
    id: "key_hunter", branch: "loot", tier: 3, x: 825, y: 112, requires: ["rune_upgrade", "rune_affix"],
    name: "核心·暗黑寻宝者", icon: "🗝️", maxLv: 3, baseCost: 65,
    desc: "【关键核心】开箱传说~星穹高阶装备权重 +35%/级",
    perLv: { highRarityPct: 35 },
  },
  {
    id: "cap_celestial", branch: "loot", tier: 4, x: 896, y: 58, requires: ["key_hunter"],
    name: "终极·星穹锻造师", icon: "🌌", maxLv: 1, baseCost: 180,
    desc: "【终极基石】开箱保底 ≥2 条词条，星穹爆率额外 ×1.6",
    perLv: { minAffixes: 2, celestialBoost: 60 },
  },

  // === PATH 4: 灵驭星轨 (LINGYU & ECONOMY — Bottom-Right, Cyan) ===
  {
    id: "rune_fish", branch: "lingyu", tier: 1, x: 585, y: 340, requires: ["rune_origin"],
    name: "鱼干挖矿", icon: "🐟", maxLv: 20, baseCost: 14,
    desc: "关卡小鱼干产出 +9%/级", perLv: { fishPct: 9 },
  },
  {
    id: "rune_chip", branch: "lingyu", tier: 1, x: 695, y: 340, requires: ["rune_fish"],
    name: "芯片超采", icon: "🧩", maxLv: 20, baseCost: 16,
    desc: "赛博芯片产出 +10%/级", perLv: { chipPct: 10 },
  },
  {
    id: "rune_offline", branch: "lingyu", tier: 1, x: 630, y: 415, requires: ["rune_fish"],
    name: "离线托管", icon: "🌙", maxLv: 12, baseCost: 18,
    desc: "离线挂机收益 +10%/级", perLv: { offlinePct: 10 },
  },
  {
    id: "rune_oc_pow", branch: "lingyu", tier: 2, x: 795, y: 365, requires: ["rune_chip"],
    name: "声波增幅", icon: "🌊", maxLv: 10, baseCost: 24,
    desc: "灵驭语音超频倍率 +15%/级", perLv: { ocPct: 15 },
  },
  {
    id: "rune_gem", branch: "lingyu", tier: 2, x: 595, y: 498, requires: ["rune_offline"],
    name: "星晶提纯", icon: "💎", maxLv: 12, baseCost: 24,
    desc: "Boss 星灵晶产出 +8%/级", perLv: { gemPct: 8 },
  },
  {
    id: "rune_oc_dur", branch: "lingyu", tier: 2, x: 725, y: 450, requires: ["rune_offline"],
    name: "超频延展", icon: "🎙️", maxLv: 10, baseCost: 22,
    desc: "灵驭语音超频时长 +2秒/级", perLv: { ocSec: 2 },
  },
  {
    id: "key_resonance", branch: "lingyu", tier: 3, x: 825, y: 448, requires: ["rune_oc_pow", "rune_oc_dur"],
    name: "核心·人猫超频", icon: "⚡", maxLv: 3, baseCost: 65,
    desc: "【关键核心】语音超频期间宝箱爆率 +25%/级、芯片 +20%/级",
    perLv: { ocChestPct: 25, ocChipPct: 20 },
  },
  {
    id: "cap_singularity", branch: "lingyu", tier: 4, x: 896, y: 502, requires: ["key_resonance"],
    name: "终极·赛博奇点", icon: "🌀", maxLv: 1, baseCost: 180,
    desc: "【终极基石】点击天降神雷劈中全体敌人，并触发 3 秒迷你超频",
    perLv: { aoeLightning: 1 },
  },
];

const RUNE_BY_ID = Object.fromEntries(RUNE_TREE.map((r) => [r.id, r]));

const RL_ACHIEVEMENTS = [
  { id: "ach_ch1",     name: "霓虹破晓",     desc: "通关第 1 章（1-12）",      check: (rl) => (rl.maxStageIdx || 1) > 12,  gem: 120, chips: 60 },
  { id: "ach_ch3",     name: "暗网行者",     desc: "通关第 3 章（3-12）",      check: (rl) => (rl.maxStageIdx || 1) > 36,  gem: 260, chips: 150 },
  { id: "ach_ch7",     name: "终焉主脑终结者", desc: "通关全部 84 关（7-12）",   check: (rl) => (rl.maxStageIdx || 1) >= 84, gem: 680, chips: 400 },
  { id: "ach_chest10", name: "寻宝新秀",     desc: "累计开启 10 个关卡宝箱",   check: (rl) => (rl.chestsOpened || 0) >= 10, gem: 100, chips: 50 },
  { id: "ach_chest50", name: "暗黑欧皇",     desc: "累计开启 50 个关卡宝箱",   check: (rl) => (rl.chestsOpened || 0) >= 50, gem: 320, chips: 180 },
  { id: "ach_end10",   name: "深渊探险家",   desc: "无尽深渊达到第 10 层",     check: (rl) => (rl.bestEndless || 0) >= 10,  gem: 180, chips: 100 },
  { id: "ach_end30",   name: "深渊征服者",   desc: "无尽深渊达到第 30 层",     check: (rl) => (rl.bestEndless || 0) >= 30,  gem: 450, chips: 280 },
  { id: "ach_forge5",  name: "赛博铁匠",     desc: "任意装备强化达到 +5",      check: (rl) => (rl.maxGearPlus || 0) >= 5,   gem: 150, chips: 90 },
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
    playMode: "stage",
    battleSpeed: 1, // 1 | 2
    bgmEnabled: true,
    soundEnabled: true,
    chapter: 1,
    stage: 1,
    maxStageIdx: 1,
    autoAdvance: false, // Default: stay & farm current stage; unlock next stage for player to choose!
    chestPity: 0,       // Guaranteed chest at 18 dry normal clears
    dailyBonusDate: "",
    dailyBonusLeft: 5,  // 5 daily clears with 2x chest chance & 2x chips!
    endlessWave: 1,
    bestEndless: 0,
    heroes: {
      hero_paladin: { id: "hero_paladin", lv: 1, exp: 0, gear: emptyHeroGear() },
      hero_mage:    { id: "hero_mage",    lv: 1, exp: 0, gear: emptyHeroGear() },
      hero_priest:  { id: "hero_priest",  lv: 1, exp: 0, gear: emptyHeroGear() },
    },
    squadHeroIds: ["hero_paladin", "hero_mage", "hero_priest"],
    chests: { wood: 3, silver: 1, purple: 0, gold: 0, star: 0 },
    chestsOpened: 0,
    maxGearPlus: 0,
    lootBag: [],
    chips: 60,
    totalKills: 0,
    relics: [],
    pendingChoice: null,
    runes: { rune_origin: 1 },
    runePresets: {
      A: { name: "推关暴击流", runes: null },
      B: { name: "挂机刷箱流", runes: null },
      C: { name: "灵驭经济流", runes: null },
    },
    achievementsClaimed: {},
    overclockUntil: 0,
    lastOfflineAt: Date.now(),
    recentLoot: [],
  };
}

function runeCost(rune, currentLv) {
  // Smooth, balanced progression across 33 nodes (~24k total chips instead of 67k wall!)
  const mult = rune.tier >= 3 ? 1.35 : 1.21;
  return Math.round(rune.baseCost * Math.pow(mult, currentLv));
}

function isRuneUnlocked(runes = {}, runeId) {
  const node = RUNE_BY_ID[runeId];
  if (!node) return false;
  if (!node.requires || !node.requires.length) return true;
  return node.requires.every((pid) => (runes[pid] || 0) >= 1);
}

function computeRuneBonuses(runes = {}) {
  const out = {
    dmgPct: 0, spdPct: 0, crit: 0, cdmg: 0, bossPct: 0, ultChargePct: 0,
    hpPct: 0, defPct: 0, expPct: 0, forgeDiscountPct: 0, gearStatPct: 0, defToAtkPct: 0,
    chestPct: 0, dustPct: 0, ilvBonus: 0, chestUpgradePct: 0, corePct: 0, affixPct: 0, highRarityPct: 0,
    minAffixes: 0, celestialBoost: 0,
    fishPct: 0, chipPct: 0, gemPct: 0, ocSec: 0, ocPct: 0, offlinePct: 0,
    ocChestPct: 0, ocChipPct: 0, finalDmgMult: 0, orbitalLaser: 0, aoeLightning: 0,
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

function gearScore(g) {
  if (!g) return 0;
  const pMult = 1 + (g.plus || 0) * 0.12;
  const base = ((g.atk || 0) * 4.8 + (g.hp || 0) * 0.35 + (g.def || 0) * 2.5) * pMult;
  const af = (g.affixes || []).reduce((s, a) => s + (a.val || 0) * 6, 0);
  return Math.round(base + af + (g.rarityIdx || 0) * 35);
}

function computeHeroStats(rl, heroId, sanctuaryBoost = 1.0) {
  const tpl = HERO_CLASSES.find((h) => h.id === heroId);
  const inst = rl.heroes?.[heroId];
  if (!tpl || !inst) return null;
  const rBonus = computeRuneBonuses(rl.runes);
  const lvScale = 1 + (inst.lv - 1) * 0.11;
  let hp = tpl.base.hp * lvScale * sanctuaryBoost * (1 + (rBonus.hpPct || 0) / 100);
  let atk = tpl.base.atk * lvScale * sanctuaryBoost;
  let def = tpl.base.def * lvScale * sanctuaryBoost * (1 + (rBonus.defPct || 0) / 100);
  let spd = tpl.base.spd + Math.floor((inst.lv - 1) * 0.5);
  let crit = tpl.base.crit;
  let cdmg = tpl.base.cdmg + (rBonus.cdmg || 0);
  let bossPct = rBonus.bossPct || 0;
  let dropPct = 0;

  const gearMult = 1 + (rBonus.gearStatPct || 0) / 100;
  const afMult = 1 + (rBonus.affixPct || 0) / 100;
  let wornRarities = [];

  for (const slot of ALL_SLOT_KEYS) {
    const uid = inst.gear?.[slot] || (slot === "amulet" ? inst.gear?.charm : null);
    if (!uid) continue;
    const g = (rl.lootBag || []).find((x) => x.uid === uid);
    if (!g) continue;
    wornRarities.push(g.rarityIdx || 0);
    const pMult = (1 + (g.plus || 0) * 0.12) * gearMult;
    hp += Math.round((g.hp || 0) * pMult);
    atk += Math.round((g.atk || 0) * pMult);
    def += Math.round((g.def || 0) * pMult);
    for (const af of g.affixes || []) {
      const val = (af.val || 0) * afMult;
      if (af.key === "crit") crit += val;
      else if (af.key === "cdmg") cdmg += val;
      else if (af.key === "spdPct") spd += val;
      else if (af.key === "bossPct") bossPct += val;
      else if (af.key === "dropPct") dropPct += val;
      else if (af.key === "hpPct") hp *= (1 + val / 100);
    }
  }

  // 4-Piece & Full 7-Piece Equipment Set Resonance!
  let setResonance = null;
  if (wornRarities.length >= 7) {
    const minR = Math.min(...wornRarities);
    if (minR >= 5) { hp *= 1.55; atk *= 1.55; def *= 1.55; setResonance = "神话+7件满套共鸣 (+55%全属性)"; }
    else if (minR >= 4) { hp *= 1.36; atk *= 1.36; def *= 1.36; setResonance = "传说7件满套共鸣 (+36%全属性)"; }
    else if (minR >= 3) { hp *= 1.22; atk *= 1.22; def *= 1.22; setResonance = "史诗7件满套共鸣 (+22%全属性)"; }
  } else if (wornRarities.length >= 4) {
    const top4Min = [...wornRarities].sort((a, b) => b - a)[3];
    if (top4Min >= 5) { hp *= 1.28; atk *= 1.28; def *= 1.28; setResonance = "神话+4件共鸣 (+28%全属性)"; }
    else if (top4Min >= 4) { hp *= 1.18; atk *= 1.18; def *= 1.18; setResonance = "传说4件共鸣 (+18%全属性)"; }
    else if (top4Min >= 3) { hp *= 1.10; atk *= 1.10; def *= 1.10; setResonance = "史诗4件共鸣 (+10%全属性)"; }
  }

  // Keystone: 圣盾转攻 (DEF -> bonus ATK)
  if (rBonus.defToAtkPct > 0) {
    atk += def * (rBonus.defToAtkPct / 100);
  }

  hp = Math.round(hp); atk = Math.round(atk); def = Math.round(def); spd = Math.round(spd);
  crit = Math.min(95, Number(crit.toFixed(1)));
  cdmg = Math.round(cdmg);
  const power = Math.round(hp * 0.35 + atk * 4.5 + def * 2.5 + spd * 1.8 + crit * 9);
  return { hp, atk, def, spd, crit, cdmg, bossPct: Math.round(bossPct), dropPct: Math.round(dropPct), power, setResonance };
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

  // 30-Day True Idle-RPG Progression Curve across all 84 stages (1-1 -> 7-12):
  // Day 1: Ch1 | Week 1: Ch2-3 | Week 2: Ch4 | Week 3: Ch5-6 | Day 27-30: Ch7 Final Boss!
  const hpScale = Math.pow(1.176, Math.max(0, effIdx - 1));
  const atkScale = Math.pow(1.162, Math.max(0, effIdx - 1));
  const enemies = [];

  if (isBoss) {
    const bossHp = Math.round(2100 * hpScale * (isChapterBoss ? 1.65 : 1.05));
    enemies.push({
      id: `boss-${effIdx}`,
      sprite: "mon_boss.png",
      name: isChapterBoss ? `${chap.boss}` : `精英·${chap.name}守卫`,
      isBoss: true,
      hp: bossHp,
      maxHp: bossHp,
      atk: Math.round((isChapterBoss ? 112 : 76) * atkScale),
      affix: isChapterBoss ? "👑章节Boss" : "⚡精英首领",
      affixColor: isChapterBoss ? "#fbbf24" : "#c084fc",
    });
    for (let i = 0; i < 2; i++) {
      const isDrone = i % 2 === 1;
      const mhp = Math.round(460 * hpScale);
      enemies.push({
        id: `min-${effIdx}-${i}`,
        sprite: isDrone ? "mon_drone.png" : "mon_hound.png",
        name: isDrone ? "电磁蜂无人机" : "机甲猎犬",
        type: isDrone ? "drone" : "hound",
        hp: mhp, maxHp: mhp,
        atk: Math.round(42 * atkScale),
        affix: null,
      });
    }
  } else {
    const cnt = 3 + (effIdx >= 15 ? 1 : 0);
    const hasGoblin = rng() < 0.06; // Rare exciting 6% Golden Goblin spawn!
    for (let i = 0; i < cnt; i++) {
      if (hasGoblin && i === cnt - 1) {
        const ghp = Math.round(520 * hpScale);
        enemies.push({
          id: `gob-${effIdx}`,
          sprite: "mon_drone.png",
          name: "黄金宝箱运输机",
          type: "goblin",
          isGoblin: true,
          hp: ghp, maxHp: ghp, atk: Math.round(18 * atkScale),
          affix: "🎁必掉宝箱", affixColor: "#fde047",
        });
      } else {
        const isDrone = i % 2 === 1;
        const mhp = Math.round((isDrone ? 370 : 440) * hpScale);
        enemies.push({
          id: `mob-${effIdx}-${i}`,
          sprite: isDrone ? "mon_drone.png" : "mon_hound.png",
          name: isDrone ? "赛博蜂无人机" : "装甲机械犬",
          type: isDrone ? "drone" : "hound",
          hp: mhp, maxHp: mhp,
          atk: Math.round((isDrone ? 34 : 40) * atkScale),
          affix: null,
        });
      }
    }
  }

  return {
    playMode: isEndless ? "endless" : "stage",
    chapter: ch,
    stage: st,
    stageCode: isEndless ? `无尽 Lv.${st}` : `${ch}-${st}`,
    chapterName: chap.name,
    chapterIcon: chap.icon,
    bg1: chap.bg1,
    bg2: chap.bg2,
    accent: chap.accent,
    isBoss,
    isChapterBoss,
    isMiniBoss,
    enemies,
  };
}

function rollChestTier(ch, isChapterBoss, rBonus = {}, rng = Math.random) {
  const chap = CHAPTERS[ch - 1] || CHAPTERS[0];
  const bias = chap.chestBias + (isChapterBoss ? 2 : 0);
  const roll = rng() * 100 + bias * 14;
  let tierIdx = 0;
  if (roll >= 130) tierIdx = 4;
  else if (roll >= 102) tierIdx = 3;
  else if (roll >= 74) tierIdx = 2;
  else if (roll >= 42) tierIdx = 1;
  // Rune: 宝箱升华
  if (tierIdx < 4 && (rBonus.chestUpgradePct || 0) > 0 && rng() * 100 < rBonus.chestUpgradePct) {
    tierIdx++;
  }
  return CHEST_TIERS[tierIdx].id;
}

function rollAffixesForItem(rarityIdx, rBonus = {}, rng = Math.random) {
  const rar = EQUIP_RARITIES[rarityIdx] || EQUIP_RARITIES[0];
  const minCount = Math.max(rar.affixes, rBonus.minAffixes || 0);
  const pool = [...AFFIX_POOL];
  const affixes = [];
  for (let i = 0; i < minCount && pool.length; i++) {
    const pick = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const floorBoost = 1 + (rBonus.forgeDiscountPct || 0) * 0.008;
    const val = Number((pick.base * (0.85 * floorBoost + rng() * 0.4) * (1 + rarityIdx * 0.25)).toFixed(1));
    affixes.push({ key: pick.key, name: pick.label, label: pick.label, unit: pick.unit, val });
  }
  return affixes;
}

function openTreasureChest(rl, chestTierId, rng = Math.random) {
  const tier = CHEST_TIERS.find((c) => c.id === chestTierId);
  if (!tier) throw Error("宝箱类型无效");
  if ((rl.chests?.[chestTierId] || 0) <= 0) throw Error(`没有可开启的「${tier.name}」`);
  rl.chests[chestTierId]--;
  rl.chestsOpened = (rl.chestsOpened || 0) + 1;

  const rBonus = computeRuneBonuses(rl.runes);
  const weights = tier.weights.map((w, idx) => {
    let val = w;
    if (idx >= 4 && rBonus.highRarityPct > 0) val *= (1 + rBonus.highRarityPct / 100);
    if (idx === 7 && rBonus.celestialBoost > 0) val *= (1 + rBonus.celestialBoost / 100);
    return val;
  });
  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = rng() * totalW;
  let rarityIdx = 0;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) { rarityIdx = i; break; }
  }
  const rar = EQUIP_RARITIES[rarityIdx];
  const slotDef = GEAR_SLOTS[Math.floor(rng() * GEAR_SLOTS.length)];
  const iLv = Math.max(1, Math.min(120, (rl.maxStageIdx || 1) + (rBonus.ilvBonus || 0) + Math.floor(rng() * 3)));
  const name = slotDef.names[Math.min(slotDef.names.length - 1, Math.floor(rarityIdx / 1.4))];
  // 30-Day 7-slot exponential iLv curve cleanly matched to 1.168^idx stage curve!
  const lvFactor = Math.pow(1.115, Math.max(0, iLv - 1));
  const atk = Math.max(1, Math.round(11 * slotDef.wAtk * lvFactor * rar.mult));
  const hp = Math.max(6, Math.round(80 * slotDef.wHp * lvFactor * rar.mult));
  const def = Math.max(1, Math.round(10 * slotDef.wDef * lvFactor * rar.mult));

  const affixes = rollAffixesForItem(rarityIdx, rBonus, rng);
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
    locked: false,
  };
  rl.lootBag = [item, ...(rl.lootBag || [])];
  // Safe 120-slot cap: NEVER deletes equipped or locked gear, and auto-salvages overflow into Stardust + Fish!
  let overflowDust = 0;
  let overflowFish = 0;
  if (rl.lootBag.length > 120) {
    const equipped = new Set();
    for (const h of Object.values(rl.heroes || {})) {
      for (const uid of Object.values(h.gear || {})) if (uid) equipped.add(uid);
    }
    const protectedItems = [];
    const disposable = [];
    for (const g of rl.lootBag) {
      if (equipped.has(g.uid) || g.locked) protectedItems.push(g);
      else disposable.push(g);
    }
    disposable.sort((a, b) => (b.rarityIdx || 0) - (a.rarityIdx || 0) || gearScore(b) - gearScore(a));
    const keepCount = Math.max(0, 120 - protectedItems.length);
    const trimmed = disposable.slice(keepCount);
    const dustMult = 1 + (rBonus.dustPct || 0) / 100;
    for (const t of trimmed) {
      const rObj = EQUIP_RARITIES[t.rarityIdx || 0] || EQUIP_RARITIES[0];
      overflowDust += Math.round(rObj.dust * dustMult);
      overflowFish += Math.round(rObj.dust * 1.5);
    }
    rl.lootBag = [...protectedItems, ...disposable.slice(0, keepCount)];
  }
  return { tier, item, overflowDust, overflowFish };
}

function enhanceHeroGear(sanctuary, gearUid) {
  const rl = sanctuary.state.roguelike;
  const g = (rl.lootBag || []).find((x) => x.uid === gearUid);
  if (!g) throw Error("未找到该装备");
  const curPlus = g.plus || 0;
  if (curPlus >= 15) throw Error("该装备已强化至满级 +15！");
  const rBonus = computeRuneBonuses(rl.runes);
  const disc = Math.max(0.55, 1 - (rBonus.forgeDiscountPct || 0) / 100);
  const costFish = Math.round((80 + curPlus * 75) * (1 + (g.rarityIdx || 0) * 0.2) * disc);
  const costDust = Math.round((15 + curPlus * 18) * (1 + (g.rarityIdx || 0) * 0.18) * disc);
  if (sanctuary.state.currencies.fish < costFish) throw Error(`小鱼干不足（需要 ${costFish} 🐟）`);
  if ((sanctuary.state.currencies.stardust || 0) < costDust) throw Error(`星尘不足（需要 ${costDust} 🌟）`);
  sanctuary.state.currencies.fish -= costFish;
  sanctuary.state.currencies.stardust -= costDust;
  g.plus = curPlus + 1;
  rl.maxGearPlus = Math.max(rl.maxGearPlus || 0, g.plus);
  return {
    gear: g,
    message: `🔨 强化成功！[${g.rarityName}] ${g.name} 升至 +${g.plus}（基础属性 +${g.plus * 12}%）`,
  };
}

function reforgeHeroGear(sanctuary, gearUid, rng = Math.random) {
  const rl = sanctuary.state.roguelike;
  const g = (rl.lootBag || []).find((x) => x.uid === gearUid);
  if (!g) throw Error("未找到该装备");
  const costDust = Math.round(35 + (g.rarityIdx || 0) * 20);
  if ((sanctuary.state.currencies.stardust || 0) < costDust) throw Error(`星尘不足（洗练需要 ${costDust} 🌟）`);
  sanctuary.state.currencies.stardust -= costDust;
  const rBonus = computeRuneBonuses(rl.runes);
  g.affixes = rollAffixesForItem(g.rarityIdx || 0, rBonus, rng);
  return {
    gear: g,
    message: `🎲 洗练成功！[${g.rarityName}] ${g.name} 获得全新词条：${g.affixes.map((a) => `${a.name}+${a.val}${a.unit}`).join(" / ")}`,
  };
}

function autoEquipHero(rl, heroId) {
  const hero = rl.heroes?.[heroId];
  if (!hero) throw Error("该职业尚未解锁");
  const wornByOthers = new Set();
  for (const [hid, h] of Object.entries(rl.heroes || {})) {
    if (hid === heroId) continue;
    for (const uid of Object.values(h.gear || {})) if (uid) wornByOthers.add(uid);
  }
  hero.gear = { ...emptyHeroGear(), ...(hero.gear || {}) };
  let changed = 0;
  for (const slot of ALL_SLOT_KEYS) {
    const candidates = (rl.lootBag || [])
      .filter((g) => normalizeSlot(g.slot) === slot && !wornByOthers.has(g.uid))
      .sort((a, b) => gearScore(b) - gearScore(a));
    if (candidates.length && hero.gear[slot] !== candidates[0].uid) {
      hero.gear[slot] = candidates[0].uid;
      changed++;
    }
  }
  const tpl = HERO_CLASSES.find((h) => h.id === heroId);
  return {
    changed,
    message: changed > 0 ? `⚡ ${tpl?.name || heroId} 已一键穿戴全身最强 ${changed} 件装备！` : `${tpl?.name || heroId} 已穿戴当前最优 7 部位装备！`,
  };
}

function rollThreeRelics(rng = Math.random) {
  const pool = [...ROGUE_RELICS];
  const out = [];
  while (out.length < 3 && pool.length) {
    out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
  }
  return out;
}

function resolveStageClear(sanctuary, { rng = Math.random, hadGoblin = false } = {}) {
  const rl = sanctuary.state.roguelike;
  const isEndless = rl.playMode === "endless";
  const ch = rl.chapter || 1;
  const st = rl.stage || 1;
  const idx = isEndless ? (rl.endlessWave || 1) : stageIndex(ch, st);
  const isChapterBoss = !isEndless && st === 12;
  const isBoss = isChapterBoss || (isEndless ? st % 5 === 0 : (st === 4 || st === 8));
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);
  const ocActive = Date.now() < (rl.overclockUntil || 0);

  const scale = Math.pow(1.115, Math.max(0, idx - 1));
  const fish = Math.round((24 + idx * 5) * scale * (1 + (rBonus.fishPct + relBonus.lootPct) / 100) * (isBoss ? 2.1 : 1));
  const ocChipMult = ocActive ? (1 + (rBonus.ocChipPct || 0) / 100) : 1;
  const isFirstClear = !isEndless && idx >= (rl.maxStageIdx || 1);
  // Daily 5x double-bonus check
  const today = new Date().toISOString().slice(0, 10);
  if (rl.dailyBonusDate !== today) {
    rl.dailyBonusDate = today;
    rl.dailyBonusLeft = 5;
  }
  const hasDailyBonus = (rl.dailyBonusLeft || 0) > 0;
  if (hasDailyBonus) rl.dailyBonusLeft--;
  const dailyMult = hasDailyBonus ? 2.0 : 1.0;

  const firstClearChips = isFirstClear ? (isChapterBoss ? 70 + ch * 28 : isBoss ? 28 + ch * 10 : 10 + ch * 4) : 0;
  const chips = Math.round((5 + idx * 1.2) * (1 + (rBonus.chipPct + relBonus.lootPct) / 100) * ocChipMult * dailyMult * (isBoss ? 2.2 : 1)) + firstClearChips;
  const gem = isChapterBoss && isFirstClear ? Math.round((60 + ch * 25) * (1 + (rBonus.gemPct || 0) / 100)) : (isBoss ? Math.round(8 + idx * 0.4) : (rng() < 0.14 ? 2 : 0));

  sanctuary.state.currencies.fish += fish;
  sanctuary.state.currencies.gem += gem;
  rl.chips = (rl.chips || 0) + chips;
  rl.totalKills = (rl.totalKills || 0) + (isBoss ? 3 : 4);

  // 30-Day Hero EXP pace (Day 1: Lv.4-5, Week 1: Lv.18, Week 4: Lv.60+)
  const heroExpGain = Math.round((52 + idx * 14) * (isBoss ? 1.7 : 1) * (1 + (rBonus.expPct || 0) / 100));
  for (const hid of rl.squadHeroIds || []) {
    const h = rl.heroes?.[hid];
    if (!h) continue;
    h.exp = (h.exp || 0) + heroExpGain;
    while (h.lv < 100 && h.exp >= heroExpNext(h.lv)) {
      h.exp -= heroExpNext(h.lv);
      h.lv++;
    }
  }

  // Balanced 30-Day Chest Drop Rate + 18-Clear Anti-Bad-Luck Pity!
  let droppedChest = null;
  const ocChestAdd = ocActive ? (rBonus.ocChestPct || 0) : 0;
  const bonusRateMult = 1 + (rBonus.chestPct + relBonus.chestPct + ocChestAdd) / 100;
  let chestChance;
  if (hadGoblin || (isChapterBoss && isFirstClear)) {
    chestChance = 1.0;
  } else if (isChapterBoss) {
    chestChance = Math.min(0.75, 0.45 * bonusRateMult);
  } else if (isBoss) {
    chestChance = Math.min(0.65, 0.30 * bonusRateMult);
  } else {
    chestChance = Math.min(0.32, 0.065 * bonusRateMult * dailyMult);
  }
  rl.chestPity = (rl.chestPity || 0) + 1;
  const pityHit = rl.chestPity >= 18;
  if (pityHit || rng() < chestChance) {
    rl.chestPity = 0;
    const tierId = rollChestTier(ch, isChapterBoss, rBonus, rng);
    rl.chests = rl.chests || { wood: 0, silver: 0, purple: 0, gold: 0, star: 0 };
    rl.chests[tierId] = (rl.chests[tierId] || 0) + 1;
    droppedChest = CHEST_TIERS.find((t) => t.id === tierId);
  }

  let unlockedHero = null;
  let newlyUnlockedStage = null;
  if (!isEndless) {
    if (idx >= (rl.maxStageIdx || 1) && idx < 84) {
      rl.maxStageIdx = idx + 1;
      const nCh = Math.ceil(rl.maxStageIdx / 12);
      const nSt = ((rl.maxStageIdx - 1) % 12) + 1;
      newlyUnlockedStage = `${nCh}-${nSt}`;
    }
    const clearedCode = `${ch}-${st}`;
    for (const h of HERO_CLASSES) {
      if (h.unlockAt === clearedCode && !rl.heroes[h.id]) {
        rl.heroes[h.id] = { id: h.id, lv: Math.max(1, ch * 4), exp: 0, gear: emptyHeroGear() };
        unlockedHero = h;
      }
    }
    if (rl.autoAdvance && idx < 84) {
      const nextIdx = idx + 1;
      rl.chapter = Math.ceil(nextIdx / 12);
      rl.stage = ((nextIdx - 1) % 12) + 1;
    }
  } else {
    rl.bestEndless = Math.max(rl.bestEndless || 0, rl.endlessWave || 1);
    rl.endlessWave = (rl.endlessWave || 1) + 1;
  }

  if (isBoss && !rl.pendingChoice && (rl.relics?.length || 0) < 12) {
    rl.pendingChoice = rollThreeRelics(rng);
  }

  if (isBoss && rng() < 0.14 + (rBonus.corePct || 0) / 100) {
    sanctuary.state.currencies.cores = (sanctuary.state.currencies.cores || 0) + 1;
  }

  const parts = [`+${fish}🐟`, `+${chips}🧩`];
  if (gem) parts.push(`+${gem}💎`);
  if (droppedChest) parts.push(`🎁[${droppedChest.name}]`);
  if (newlyUnlockedStage && !rl.autoAdvance) parts.push(`🔓解锁${newlyUnlockedStage}(点选图进入)`);
  if (unlockedHero) parts.push(`🎉新职业【${unlockedHero.name}】`);
  const note = `${isEndless ? `♾️无尽Lv.${idx}` : `${ch}-${st}`} 胜利！${parts.join(" ")}`;
  rl.recentLoot = [{ at: Date.now(), text: note }, ...(rl.recentLoot || [])].slice(0, 10);

  return { fish, chips, gem, droppedChest, unlockedHero, note, pendingRelics: rl.pendingChoice };
}

function computeSquadStats(sanctuary) {
  const rl = sanctuary.state.roguelike;
  const rBonus = computeRuneBonuses(rl.runes);
  const relBonus = computeRelicBonuses(rl.relics);
  const ocActive = Date.now() < (rl.overclockUntil || 0);
  const ocMult = ocActive ? (2.0 + (rBonus.ocPct || 0) / 100) : 1.0;

  const activeCatPower = sanctuary.computeCatStats(sanctuary.state.activeCatId)?.power || 300;
  const sanctuaryBoost = 1 + Math.min(2.5, activeCatPower / 2500);

  const squadIds = (rl.squadHeroIds || ["hero_paladin", "hero_mage", "hero_priest"]).filter((id) => rl.heroes?.[id]);
  const hasPaladin = squadIds.includes("hero_paladin");
  const hasPriest = squadIds.includes("hero_priest");
  const priestAtkMult = hasPriest ? 1.14 : 1.0;
  const priestCritAdd = hasPriest ? 6 : 0;

  let totalAtk = 0, totalHp = 0, totalDef = 0, maxCrit = 10, maxCdmg = 150, bossPct = 0;
  const members = squadIds.slice(0, 3).map((id) => {
    const tpl = HERO_CLASSES.find((h) => h.id === id);
    const st = computeHeroStats(rl, id, sanctuaryBoost);
    const inst = rl.heroes[id];
    totalAtk += st.atk;
    totalHp += st.hp;
    totalDef += st.def;
    if (st.crit > maxCrit) maxCrit = st.crit;
    if (st.cdmg > maxCdmg) maxCdmg = st.cdmg;
    bossPct += st.bossPct || 0;
    return {
      id, name: tpl.name, role: tpl.role, roleIcon: tpl.roleIcon,
      sprite: tpl.sprite, projColor: tpl.projColor,
      lv: inst.lv, ...st,
    };
  });

  const finalMult = 1 + (rBonus.finalDmgMult || 0) / 100;
  const dmgMult = (1 + (rBonus.dmgPct + relBonus.dmgPct) / 100) * priestAtkMult * ocMult * finalMult;
  const spdMult = 1 + (rBonus.spdPct + relBonus.spdPct) / 100;
  const dps = Math.max(24, Math.round(totalAtk * dmgMult * spdMult));
  const critChance = ocActive ? 100 : Math.min(95, Number((maxCrit + priestCritAdd + rBonus.crit + relBonus.crit).toFixed(1)));
  const critMult = Number((Math.max(150, maxCdmg + (relBonus.cdmg || 0)) / 100).toFixed(2));
  // Stage-scaled Armor Mitigation matched to 30-day 1.158^idx enemy ATK curve!
  const curIdx = rl.playMode === "endless" ? Math.round((rl.endlessWave || 1) * 1.35) : stageIndex(rl.chapter || 1, rl.stage || 1);
  const stageArmorRef = 220 * Math.pow(1.142, Math.max(0, curIdx - 1));
  const defMit = totalDef / (totalDef + stageArmorRef);
  const dmgReduction = Math.min(0.75, Number((defMit + (hasPaladin ? 0.12 : 0)).toFixed(3)));
  // Balanced Priest passive heal (1.6%/s) + active skill burst heal
  const healPerSec = Math.round(totalHp * (hasPriest ? 0.016 : 0.006));
  const totalChests = Object.values(rl.chests || {}).reduce((a, b) => a + (b || 0), 0);
  const recommendedDps = Math.round(145 * Math.pow(1.176, Math.max(0, curIdx - 1)) * (curIdx % 12 === 0 ? 1.55 : (curIdx % 4 === 0 ? 1.2 : 1.0)));

  return {
    members,
    dps,
    recommendedDps,
    teamDmgMult: Number(dmgMult.toFixed(3)),
    sanctuaryBoostPct: Math.round((sanctuaryBoost - 1) * 100),
    totalHp,
    totalDef,
    dmgReduction,
    healPerSec,
    critChance,
    critMult,
    bossDmgMult: Number((1 + (bossPct + (relBonus.bossDmgPct || 0)) / 100).toFixed(2)),
    spdMult: Number(spdMult.toFixed(2)),
    ultChargeMult: Number((1 + (rBonus.ultChargePct || 0) / 100).toFixed(2)),
    orbitalLaser: rBonus.orbitalLaser > 0,
    aoeLightning: rBonus.aoeLightning > 0,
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
  GEAR_SLOTS,
  ALL_SLOT_KEYS,
  normalizeSlot,
  emptyHeroGear,
  ROGUE_RELICS,
  RUNE_TREE,
  RUNE_BY_ID,
  RL_ACHIEVEMENTS,
  stageIndex,
  parseStageCode,
  defaultRoguelikeState,
  runeCost,
  isRuneUnlocked,
  heroExpNext,
  gearScore,
  computeRuneBonuses,
  computeRelicBonuses,
  computeHeroStats,
  generateStagePack,
  openTreasureChest,
  enhanceHeroGear,
  reforgeHeroGear,
  autoEquipHero,
  resolveStageClear,
  computeSquadStats,
};
