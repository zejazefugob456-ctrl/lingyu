// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cat Sanctuary (v2.0.0) — Complete RPG Content Catalog:
// 16 Cats, 6 Elements, 5 Evolutions, 18 Gears, 8 Jobs, 20 Story Stages, 3 Daily Dungeons,
// Endless Tower, World Bosses, 6 Synergies, Shop & Quests.

const ELEMENTS = {
  fire:  { id: "fire",  name: "炽炎", icon: "🔥", color: "#ff7b54", beats: "wind" },
  wind:  { id: "wind",  name: "疾风", icon: "🌪️", color: "#5ef5d3", beats: "thunder" },
  thunder:{ id: "thunder", name: "雷霆", icon: "⚡", color: "#f6d365", beats: "water" },
  water: { id: "water", name: "沧澜", icon: "💧", color: "#64b5f6", beats: "fire" },
  light: { id: "light", name: "星光", icon: "✨", color: "#ffe599", beats: "dark" },
  dark:  { id: "dark",  name: "幽影", icon: "🌙", color: "#b388ff", beats: "light" },
};

const RARITIES = {
  R:   { id: "R",   label: "R",   color: "#7dd3fc", mult: 1.00, shardBonus: 0.10 },
  SR:  { id: "SR",  label: "SR",  color: "#c084fc", mult: 1.18, shardBonus: 0.12 },
  SSR: { id: "SSR", label: "SSR", color: "#fbbf24", mult: 1.40, shardBonus: 0.14 },
  UR:  { id: "UR",  label: "UR",  color: "#38d9b5", mult: 1.65, shardBonus: 0.16 },
};

const EVOLUTIONS = [
  { stage: 0, minLv: 1,  title: "幼猫期",   mult: 1.00, aura: "rgba(125,211,252,0.25)", costFish: 0,    costGem: 0 },
  { stage: 1, minLv: 10, title: "少年灵猫", mult: 1.15, aura: "rgba(94,245,211,0.35)",  costFish: 600,  costGem: 40 },
  { stage: 2, minLv: 25, title: "觉醒妖猫", mult: 1.35, aura: "rgba(192,132,252,0.45)", costFish: 2000, costGem: 120 },
  { stage: 3, minLv: 45, title: "圣域猫尊", mult: 1.62, aura: "rgba(251,191,36,0.55)",  costFish: 6000, costGem: 300 },
  { stage: 4, minLv: 70, title: "宇宙猫神", mult: 2.00, aura: "rgba(56,217,181,0.75)",  costFish: 15000,costGem: 680 },
];

const CAT_CATALOG = [
  // UR (2)
  {
    id: "ur_lingyu", name: "灵驭九尾玄猫", rarity: "UR", element: "dark", portrait: "cat_ur_lingyu.jpg",
    fur: "#1e2436", belly: "#38d9b5", ear: "#e8c782", eye: "#5ef5d3", collar: "#e8c782",
    base: { hp: 360, atk: 68, def: 32, spd: 126, crit: 22, cdmg: 175 },
    skill: { name: "灵犀碎影爪", mult: 1.65, mpCost: 35, effect: "defDown", desc: "造成165%伤害并降低目标20%防御2回合" },
    ult:   { name: "九尾星穹裁决", mult: 2.85, mpCost: 100, effect: "lifesteal", desc: "爆发285%幽影巨伤并回复30%伤害生命" },
    passive: "每次释放技能额外回复15灵力",
  },
  {
    id: "ur_solaris", name: "天照黄金圣猫", rarity: "UR", element: "light", portrait: "cat_ssr_ragdoll.jpg",
    fur: "#fff4d2", belly: "#ffffff", ear: "#f59e0b", eye: "#fbbf24", collar: "#38d9b5",
    base: { hp: 390, atk: 64, def: 36, spd: 120, crit: 20, cdmg: 170 },
    skill: { name: "圣光猫爪盾", mult: 1.45, mpCost: 35, effect: "shield", desc: "造成145%伤害并获得25%最大生命护盾" },
    ult:   { name: "太阳神殿降临", mult: 2.65, mpCost: 100, effect: "heal", desc: "造成265%星光伤害并回复自身35%最大生命" },
    passive: "回合开始回复5%最大生命",
  },
  // SSR (4)
  {
    id: "ssr_ragdoll", name: "星穹布偶法师", rarity: "SSR", element: "water", portrait: "cat_ssr_ragdoll.jpg",
    fur: "#eef2ff", belly: "#ffffff", ear: "#818cf8", eye: "#60a5fa", collar: "#c084fc",
    base: { hp: 310, atk: 59, def: 27, spd: 118, crit: 18, cdmg: 165 },
    skill: { name: "星海潮汐球", mult: 1.55, mpCost: 35, effect: "atkUp", desc: "造成155%伤害并提升自身20%攻击2回合" },
    ult:   { name: "银河流星暴雨", mult: 2.55, mpCost: 100, effect: "critBoost", desc: "本次暴击率+35%，造成255%沧澜爆发" },
    passive: "暴击时额外获得10灵力",
  },
  {
    id: "ssr_cyber", name: "赛博黑客大橘", rarity: "SSR", element: "thunder", portrait: "cat_ssr_cyber.jpg",
    fur: "#f59e0b", belly: "#fef3c7", ear: "#d97706", eye: "#38d9b5", collar: "#22d3ee",
    base: { hp: 330, atk: 61, def: 28, spd: 122, crit: 20, cdmg: 168 },
    skill: { name: "超频雷电冲刺", mult: 1.60, mpCost: 35, effect: "defDown", desc: "160%雷霆突袭并破防20%" },
    ult:   { name: "量子过载百万伏", mult: 2.60, mpCost: 100, effect: "stun", desc: "260%雷霆巨伤，50%概率眩晕目标1回合" },
    passive: "打工收益额外+18%",
  },
  {
    id: "ssr_crimson", name: "赤焰武士黑猫", rarity: "SSR", element: "fire", portrait: "cat_ur_lingyu.jpg",
    fur: "#27272a", belly: "#52525b", ear: "#ef4444", eye: "#f97316", collar: "#ef4444",
    base: { hp: 300, atk: 64, def: 26, spd: 124, crit: 22, cdmg: 172 },
    skill: { name: "居合炎爪斩", mult: 1.68, mpCost: 35, effect: "burn", desc: "168%炽炎斩击并附加灼烧" },
    ult:   { name: "红莲业火一闪", mult: 2.72, mpCost: 100, effect: "critBoost", desc: "272%超高暴击炽炎斩" },
    passive: "生命低于50%时攻击+20%",
  },
  {
    id: "ssr_zephyr", name: "翠风剑圣白猫", rarity: "SSR", element: "wind", portrait: "cat_sr_calico.jpg",
    fur: "#f8fafc", belly: "#ffffff", ear: "#34d399", eye: "#10b981", collar: "#34d399",
    base: { hp: 305, atk: 58, def: 28, spd: 132, crit: 21, cdmg: 165 },
    skill: { name: "疾风连环踢", mult: 1.58, mpCost: 35, effect: "atkUp", desc: "158%疾风连击并强化攻击" },
    ult:   { name: "风神真空破", mult: 2.58, mpCost: 100, effect: "lifesteal", desc: "258%疾风斩击并吸取25%生命" },
    passive: "先手必攻，首回合伤害+15%",
  },
  // SR (5)
  {
    id: "sr_calico", name: "樱花三花折耳", rarity: "SR", element: "light", portrait: "cat_sr_calico.jpg",
    fur: "#fde68a", belly: "#fffbeb", ear: "#f472b6", eye: "#10b981", collar: "#f472b6",
    base: { hp: 270, atk: 49, def: 24, spd: 112, crit: 15, cdmg: 155 },
    skill: { name: "鲷鱼烧祝福", mult: 1.35, mpCost: 35, effect: "heal", desc: "造成135%伤害并回复20%生命" },
    ult:   { name: "樱舞治愈风暴", mult: 2.25, mpCost: 100, effect: "heal", desc: "225%光属性伤害并大幅回血" },
    passive: "抚摸与喂食亲密度+25%",
  },
  {
    id: "sr_siamese", name: "雷鸣暹罗刺客", rarity: "SR", element: "thunder", portrait: "cat_ssr_cyber.jpg",
    fur: "#e7e5e4", belly: "#f5f5f4", ear: "#44403c", eye: "#38bdf8", collar: "#facc15",
    base: { hp: 255, atk: 53, def: 21, spd: 121, crit: 18, cdmg: 160 },
    skill: { name: "电光背刺", mult: 1.52, mpCost: 35, effect: "defDown", desc: "152%雷击并降防" },
    ult:   { name: "千鸟猫影杀", mult: 2.35, mpCost: 100, effect: "critBoost", desc: "235%高暴击雷霆突刺" },
    passive: "速度越快暴击越高",
  },
  {
    id: "sr_british", name: "蓝胖骑士团长", rarity: "SR", element: "water", portrait: "cat_ssr_ragdoll.jpg",
    fur: "#94a3b8", belly: "#cbd5e1", ear: "#64748b", eye: "#fbbf24", collar: "#3b82f6",
    base: { hp: 315, atk: 46, def: 31, spd: 102, crit: 12, cdmg: 150 },
    skill: { name: "铁壁肉垫撞", mult: 1.38, mpCost: 35, effect: "shield", desc: "138%伤害并生成22%生命护盾" },
    ult:   { name: "圆桌喵王冲锋", mult: 2.20, mpCost: 100, effect: "shield", desc: "220%重击并附加厚重护盾" },
    passive: "受到伤害减少10%",
  },
  {
    id: "sr_ginger", name: "火锅赤焰奶牛", rarity: "SR", element: "fire", portrait: "cat_ssr_cyber.jpg",
    fur: "#fb923c", belly: "#ffffff", ear: "#ea580c", eye: "#facc15", collar: "#ef4444",
    base: { hp: 268, atk: 52, def: 22, spd: 110, crit: 16, cdmg: 158 },
    skill: { name: "麻辣猫尾鞭", mult: 1.50, mpCost: 35, effect: "burn", desc: "150%火系伤害并灼烧" },
    ult:   { name: "爆辣干饭冲击", mult: 2.32, mpCost: 100, effect: "atkUp", desc: "232%爆发并强化攻击" },
    passive: "饱食度>80时攻击+12%",
  },
  {
    id: "sr_jade", name: "青竹仙风狸花", rarity: "SR", element: "wind", portrait: "cat_sr_calico.jpg",
    fur: "#a8a29e", belly: "#e7e5e4", ear: "#57534e", eye: "#34d399", collar: "#10b981",
    base: { hp: 265, atk: 51, def: 24, spd: 116, crit: 16, cdmg: 155 },
    skill: { name: "竹影旋风爪", mult: 1.48, mpCost: 35, effect: "atkUp", desc: "148%风刃并加攻" },
    ult:   { name: "翠竹万里破", mult: 2.30, mpCost: 100, effect: "lifesteal", desc: "230%疾风破敌并吸血" },
    passive: "中华田园守护：防御+10%",
  },
  // R (5) — Starter & Common Cats
  {
    id: "r_mimi", name: "元气奶白咪咪", rarity: "R", element: "light", portrait: "cat_sr_calico.jpg",
    fur: "#f8fafc", belly: "#ffffff", ear: "#fda4af", eye: "#38bdf8", collar: "#38d9b5",
    base: { hp: 240, atk: 44, def: 20, spd: 108, crit: 12, cdmg: 150 },
    skill: { name: "软萌肉垫拍", mult: 1.40, mpCost: 35, effect: "heal", desc: "140%伤害并回复15%生命" },
    ult:   { name: "元气喵喵拳", mult: 2.05, mpCost: 100, effect: "atkUp", desc: "205%连打并振奋士气" },
    passive: "初始挚友：全经验获取+15%",
  },
  {
    id: "r_tuxedo", name: "燕尾服警长", rarity: "R", element: "dark", portrait: "cat_ur_lingyu.jpg",
    fur: "#1f2937", belly: "#f9fafb", ear: "#111827", eye: "#fbbf24", collar: "#ef4444",
    base: { hp: 235, atk: 46, def: 21, spd: 111, crit: 14, cdmg: 150 },
    skill: { name: "正义猫爪铐", mult: 1.42, mpCost: 35, effect: "defDown", desc: "142%暗影打击并破甲" },
    ult:   { name: "黑猫警长突击", mult: 2.08, mpCost: 100, effect: "stun", desc: "208%伤害，35%概率眩晕" },
    passive: "抓鼠打工收益+15%",
  },
  {
    id: "r_orange", name: "干饭小橘子", rarity: "R", element: "fire", portrait: "cat_ssr_cyber.jpg",
    fur: "#fbbf24", belly: "#fef3c7", ear: "#d97706", eye: "#f59e0b", collar: "#f97316",
    base: { hp: 255, atk: 43, def: 22, spd: 100, crit: 12, cdmg: 150 },
    skill: { name: "吨吨泰山压顶", mult: 1.45, mpCost: 35, effect: "shield", desc: "145%重量级撞击并获护盾" },
    ult:   { name: "十橘九胖冲击", mult: 2.10, mpCost: 100, effect: "burn", desc: "210%火热冲撞" },
    passive: "生命上限+8%",
  },
  {
    id: "r_mist", name: "雾蓝小美短", rarity: "R", element: "water", portrait: "cat_ssr_ragdoll.jpg",
    fur: "#cbd5e1", belly: "#f1f5f9", ear: "#64748b", eye: "#38bdf8", collar: "#60a5fa",
    base: { hp: 238, atk: 44, def: 21, spd: 109, crit: 13, cdmg: 150 },
    skill: { name: "水花扑腾", mult: 1.40, mpCost: 35, effect: "atkUp", desc: "140%水花攻击" },
    ult:   { name: "泡泡浪潮", mult: 2.05, mpCost: 100, effect: "heal", desc: "205%水系攻击并微回血" },
    passive: "洗澡清洁度保持更久",
  },
  {
    id: "r_leaf", name: "抹茶小起司", rarity: "R", element: "wind", portrait: "cat_sr_calico.jpg",
    fur: "#d9f99d", belly: "#fefce8", ear: "#84cc16", eye: "#22c55e", collar: "#34d399",
    base: { hp: 232, atk: 45, def: 19, spd: 114, crit: 14, cdmg: 150 },
    skill: { name: "草坪飞扑", mult: 1.42, mpCost: 35, effect: "atkUp", desc: "142%疾风扑击" },
    ult:   { name: "猫草旋风", mult: 2.08, mpCost: 100, effect: "critBoost", desc: "208%高暴击风旋" },
    passive: "速度+5",
  },
];

const SHOP_ITEMS = [
  { id: "fish_dried",  name: "香酥小鱼干",   icon: "🐟", kind: "food",  priceFish: 40,  priceGem: 0,  hunger: 28, mood: 8,  bond: 4,  stamina: 8,  desc: "饱食+28 心情+8 亲密+4" },
  { id: "salmon",      name: "厚切三文鱼",   icon: "🍣", kind: "food",  priceFish: 120, priceGem: 0,  hunger: 55, mood: 22, bond: 12, stamina: 18, desc: "饱食+55 心情+22 体力+18" },
  { id: "king_crab",   name: "帝王蟹猫罐头", icon: "🦀", kind: "food",  priceFish: 280, priceGem: 0,  hunger: 100,mood: 45, bond: 28, stamina: 40, desc: "饱食回满 心情+45 亲密+28" },
  { id: "cat_strip",   name: "灵泉猫条",     icon: "✨", kind: "food",  priceFish: 0,   priceGem: 15, hunger: 40, mood: 50, bond: 45, stamina: 50, desc: "亲密+45 体力+50 心情+50" },
  { id: "bubble_bath", name: "樱花香波泡泡", icon: "🫧", kind: "care",  priceFish: 60,  priceGem: 0,  hygiene: 60, mood: 15, bond: 8, desc: "清洁+60 心情+15" },
  { id: "catnip_toy",  name: "赛博激光逗猫棒",icon: "🪄", kind: "care",  priceFish: 90,  priceGem: 0,  mood: 45, bond: 18, stamina: 25, desc: "心情+45 体力+25 亲密+18" },
  { id: "exp_small",   name: "初级经验猫粮", icon: "📘", kind: "exp",   priceFish: 100, priceGem: 0,  exp: 180, desc: "指定猫咪经验 +180" },
  { id: "exp_large",   name: "大师特训秘籍", icon: "📙", kind: "exp",   priceFish: 350, priceGem: 0,  exp: 800, desc: "指定猫咪经验 +800" },
  { id: "stone",       name: "星晶强化石",   icon: "💎", kind: "mat",   priceFish: 180, priceGem: 0,  desc: "用于强化武器/护甲/饰品" },
  { id: "ticket",      name: "灵猫扭蛋券",   icon: "🎫", kind: "gacha", priceFish: 0,   priceGem: 120,desc: "可在灵猫池或神装池抽卡1次" },
];

const GEAR_TEMPLATES = [
  // Weapons
  { id: "w_wood_claw",   name: "猫抓板指套",   slot: "weapon", rarity: "R",   atk: 12, crit: 2,  hp: 0,  def: 0,  spd: 2 },
  { id: "w_fish_blade",  name: "咸鱼大宝剑",   slot: "weapon", rarity: "SR",  atk: 24, crit: 4,  hp: 20, def: 0,  spd: 4 },
  { id: "w_cyber_claw",  name: "赛博激光猫爪", slot: "weapon", rarity: "SSR", atk: 44, crit: 9,  hp: 40, def: 4,  spd: 8 },
  { id: "w_star_scepter",name: "灵驭星穹法杖", slot: "weapon", rarity: "UR",  atk: 70, crit: 14, hp: 80, def: 8,  spd: 12 },
  // Armor
  { id: "a_cardboard",   name: "快递纸箱甲",   slot: "armor",  rarity: "R",   hp: 65,  def: 10, atk: 0,  crit: 0, spd: 0 },
  { id: "a_hoodie",      name: "鲨鱼连帽卫衣", slot: "armor",  rarity: "SR",  hp: 130, def: 18, atk: 4,  crit: 0, spd: 3 },
  { id: "a_nano_cape",   name: "纳米流光披风", slot: "armor",  rarity: "SSR", hp: 230, def: 32, atk: 10, crit: 3, spd: 6 },
  { id: "a_cosmos_robe", name: "宇宙猫神圣袍", slot: "armor",  rarity: "UR",  hp: 380, def: 52, atk: 18, crit: 6, spd: 10 },
  // Charm
  { id: "c_bell",        name: "铜质小铃铛",   slot: "charm",  rarity: "R",   hp: 30,  atk: 6,  def: 5,  spd: 5,  crit: 3 },
  { id: "c_lucky_coin",  name: "招财金币坠",   slot: "charm",  rarity: "SR",  hp: 65,  atk: 14, def: 10, spd: 8,  crit: 6 },
  { id: "c_jade_orb",    name: "翡翠灵犀玉佩", slot: "charm",  rarity: "SSR", hp: 120, atk: 24, def: 18, spd: 14, crit: 10 },
  { id: "c_galaxy_core", name: "星核永恒吊坠", slot: "charm",  rarity: "UR",  hp: 210, atk: 40, def: 28, spd: 20, crit: 16 },
];

const JOBS = [
  { id: "cafe",      name: "猫咖迎宾员",     icon: "☕", minLv: 1,  durSec: 45,  staminaCost: 10, prefStat: "mood", fish: 120,  gem: 12,  exp: 60,  stone: 0, desc: "卖萌迎客，稳定赚小鱼干与亲密" },
  { id: "box_qa",    name: "快递盒质检员",   icon: "📦", minLv: 3,  durSec: 75,  staminaCost: 14, prefStat: "spd",  fish: 210,  gem: 20,  exp: 110, stone: 1, desc: "钻盒踩奶测承重，顺带摸强化石" },
  { id: "dev_watch", name: "程序员监督员",   icon: "💻", minLv: 6,  durSec: 120, staminaCost: 18, prefStat: "hp",   fish: 340,  gem: 38,  exp: 190, stone: 1, desc: "趴键盘暖手监工，防代码写Bug" },
  { id: "mouse_ops", name: "深夜抓鼠特工",   icon: "🕵️", minLv: 10, durSec: 180, staminaCost: 22, prefStat: "atk",  fish: 560,  gem: 55,  exp: 310, stone: 2, desc: "高攻击猫咪收益+30%，掉落强化石" },
  { id: "streamer",  name: "网红带货大橘",   icon: "📱", minLv: 15, durSec: 240, staminaCost: 26, prefStat: "bond", fish: 820,  gem: 95,  exp: 460, stone: 2, desc: "全网吸猫直播，高额灵晶收入" },
  { id: "smuggler",  name: "星际鱼干船长",   icon: "🚀", minLv: 22, durSec: 360, staminaCost: 30, prefStat: "crit", fish: 1350, gem: 145, exp: 720, stone: 4, desc: "高暴击走私稀有鱼干，惊喜奇遇多" },
  { id: "miner",     name: "量子算力挖矿猫", icon: "⛏️", minLv: 30, durSec: 480, staminaCost: 35, prefStat: "def",  fish: 2100, gem: 220, exp: 1100,stone: 6, desc: "硬核挖灵晶，有概率直接爆扭蛋券" },
  { id: "bounty",    name: "赛博赏金猎猫",   icon: "🗡️", minLv: 40, durSec: 600, staminaCost: 40, prefStat: "atk",  fish: 3400, gem: 340, exp: 1700,stone: 9, desc: "顶级高薪职业，必得大量灵晶与材料" },
];

const JOB_EVENTS = [
  { text: "打工途中捡到一条金鱼干！小鱼干 ×1.5", fishMult: 1.5, gemMult: 1.0, moodDelta: 8 },
  { text: "被热心路人疯狂夸可爱，心情大涨 +15！", fishMult: 1.15, gemMult: 1.2, moodDelta: 15 },
  { text: "意外触发「老板赏识」暴击，灵晶 ×1.6！", fishMult: 1.2, gemMult: 1.6, moodDelta: 10 },
  { text: "顺手帮隔壁猫咖赶跑恶犬，额外获赠强化石 +1！", fishMult: 1.1, gemMult: 1.1, extraStone: 1, moodDelta: 6 },
  { text: "平稳认真完成全套班次，口碑极佳！", fishMult: 1.0, gemMult: 1.0, moodDelta: 4 },
];

const STORY_CHAPTERS = [
  {
    chapter: 1, name: "阳光阳台", elemList: ["wind", "fire", "water", "thunder"],
    stages: [
      { id: "1-1", name: "纸箱伏击战",   enemy: "淘气扫地机",   icon: "🤖", lv: 1,  hp: 210,  atk: 30,  def: 10, spd: 95,  fish: 120, gem: 30,  exp: 100 },
      { id: "1-2", name: "窗台鸽子王",   enemy: "嚣张肥鸽王",   icon: "🕊️", lv: 3,  hp: 310,  atk: 38,  def: 14, spd: 102, fish: 180, gem: 35,  exp: 140 },
      { id: "1-3", name: "喷水壶危机",   enemy: "高压喷水怪",   icon: "💦", lv: 5,  hp: 430,  atk: 46,  def: 18, spd: 106, fish: 250, gem: 45,  exp: 200 },
      { id: "1-4", name: "阳台霸主决战", enemy: "暴走吸尘器",   icon: "🌪️", lv: 8,  hp: 620,  atk: 58,  def: 24, spd: 110, fish: 400, gem: 90,  exp: 320, boss: true },
    ],
  },
  {
    chapter: 2, name: "赛博鱼市", elemList: ["water", "thunder", "fire", "dark"],
    stages: [
      { id: "2-1", name: "霓虹摊位",     enemy: "机械河豚",     icon: "🐡", lv: 11, hp: 820,  atk: 70,  def: 30, spd: 112, fish: 520, gem: 50,  exp: 420 },
      { id: "2-2", name: "冷库潜行",     enemy: "冰霜章鱼哥",   icon: "🐙", lv: 14, hp: 1060, atk: 84,  def: 36, spd: 115, fish: 680, gem: 60,  exp: 540 },
      { id: "2-3", name: "电鳗拍卖行",   enemy: "高压电鳗王",   icon: "⚡", lv: 17, hp: 1350, atk: 98,  def: 42, spd: 118, fish: 850, gem: 75,  exp: 680 },
      { id: "2-4", name: "鱼市大亨",     enemy: "装甲鲨鱼领主", icon: "🦈", lv: 20, hp: 1850, atk: 120, def: 52, spd: 122, fish: 1300,gem: 150, exp: 980, boss: true },
    ],
  },
  {
    chapter: 3, name: "暗影屋顶", elemList: ["dark", "wind", "fire", "light"],
    stages: [
      { id: "3-1", name: "月下烟囱",     enemy: "暗夜乌鸦帮",   icon: "🐦‍⬛", lv: 24, hp: 2300, atk: 142, def: 62, spd: 124, fish: 1600,gem: 85,  exp: 1250 },
      { id: "3-2", name: "霓虹广告牌",   enemy: "幽灵浣熊侠",   icon: "🦝", lv: 28, hp: 2850, atk: 168, def: 74, spd: 128, fish: 2000,gem: 95,  exp: 1550 },
      { id: "3-3", name: "钟楼对决",     enemy: "发条机械犬",   icon: "🐕", lv: 32, hp: 3500, atk: 196, def: 86, spd: 130, fish: 2500,gem: 115, exp: 1900 },
      { id: "3-4", name: "午夜猫王座",   enemy: "暗影恶犬统帅", icon: "🐺", lv: 36, hp: 4600, atk: 235, def: 102,spd: 134, fish: 3600,gem: 220, exp: 2600, boss: true },
    ],
  },
  {
    chapter: 4, name: "星穹遗迹", elemList: ["light", "thunder", "water", "dark"],
    stages: [
      { id: "4-1", name: "引力回廊",     enemy: "星尘守卫",     icon: "🛰️", lv: 42, hp: 5800, atk: 280, def: 122,spd: 136, fish: 4400,gem: 130, exp: 3300 },
      { id: "4-2", name: "光年猫砂盆",   enemy: "流星石魔",     icon: "☄️", lv: 48, hp: 7200, atk: 330, def: 145,spd: 140, fish: 5400,gem: 150, exp: 4200 },
      { id: "4-3", name: "黑洞鱼缸",     enemy: "虚空水母皇",   icon: "🪼", lv: 54, hp: 8900, atk: 390, def: 170,spd: 144, fish: 6600,gem: 180, exp: 5200 },
      { id: "4-4", name: "星神试炼",     enemy: "星穹机械狮",   icon: "🦁", lv: 60, hp: 11800,atk: 460, def: 200,spd: 148, fish: 9200,gem: 320, exp: 7200, boss: true },
    ],
  },
  {
    chapter: 5, name: "混沌猫域", elemList: ["fire", "dark", "light", "thunder"],
    stages: [
      { id: "5-1", name: "量子裂缝",     enemy: "薛定谔幻影",   icon: "👁️", lv: 66, hp: 14500,atk: 530, def: 230,spd: 152, fish: 11000,gem: 210,exp: 8800 },
      { id: "5-2", name: "代码深渊",     enemy: "千兆Bug巨龙",  icon: "🐉", lv: 72, hp: 18000,atk: 620, def: 268,spd: 156, fish: 13500,gem: 250,exp: 10800 },
      { id: "5-3", name: "时间尽头",     enemy: "永恒沙漏卫",   icon: "⏳", lv: 78, hp: 22500,atk: 720, def: 310,spd: 160, fish: 16800,gem: 300,exp: 13200 },
      { id: "5-4", name: "宇宙猫神巅",   enemy: "终焉机械犬皇", icon: "👑", lv: 85, hp: 30000,atk: 860, def: 370,spd: 168, fish: 25000,gem: 580,exp: 18500, boss: true },
    ],
  },
];

const DAILY_DUNGEONS = [
  { id: "daily_fish",  name: "黄金鱼塘",   icon: "🐟", desc: "产出海量小鱼干",     enemy: "贪吃黄金鲤", iconEnemy: "🐠", rewardType: "fish" },
  { id: "daily_exp",   name: "通天猫爬架", icon: "📘", desc: "产出大量经验秘籍",   enemy: "木桩大师猫", iconEnemy: "🪵", rewardType: "exp" },
  { id: "daily_stone", name: "星晶矿脉",   icon: "💎", desc: "产出大量装备强化石", enemy: "晶石守护兽", iconEnemy: "🪨", rewardType: "stone" },
];

const WORLD_BOSSES = [
  { id: "wb_dogking", name: "机械狗王 Mk-IX", icon: "🤖", element: "thunder", hp: 25000, atk: 140, def: 45, spd: 115, desc: "单场伤害越高奖励越丰厚！" },
  { id: "wb_vacuum",  name: "暗影吸尘器领主", icon: "🌪️", element: "dark",    hp: 32000, atk: 165, def: 52, spd: 120, desc: "吸走一切灰尘的终极宿敌！" },
];

const SYNERGIES = [
  { id: "syn_starter", name: "元气初心",   need: ["r_mimi", "r_orange"],              bonus: { hpPct: 8,  atkPct: 6  }, desc: "全队生命+8% 攻击+6%" },
  { id: "syn_cyber",   name: "赛博双星",   need: ["ssr_cyber", "sr_siamese"],         bonus: { atkPct: 10, crit: 5   }, desc: "全队攻击+10% 暴击+5%" },
  { id: "syn_cosmos",  name: "星穹守望",   need: ["ssr_ragdoll", "ur_solaris"],       bonus: { hpPct: 12, defPct: 12 }, desc: "全队生命+12% 防御+12%" },
  { id: "syn_shadow",  name: "夜幕神殿",   need: ["ur_lingyu", "ssr_crimson"],        bonus: { atkPct: 15, crit: 8   }, desc: "全队攻击+15% 暴击+8%" },
  { id: "syn_sakura",  name: "春风治愈",   need: ["sr_calico", "ssr_zephyr"],         bonus: { hpPct: 10, spd: 8     }, desc: "全队生命+10% 速度+8" },
  { id: "syn_mythic",  name: "双神临世",   need: ["ur_lingyu", "ur_solaris"],         bonus: { hpPct: 18, atkPct: 18, crit: 10 }, desc: "全队全属性+18% 暴击+10%" },
];

const DAILY_QUESTS = [
  { id: "q_care",   name: "贴心铲屎官",   desc: "喂食或抚摸猫咪 3 次",     target: 3, rewardFish: 300, rewardGem: 60,  rewardTicket: 0, actPts: 20 },
  { id: "q_job",    name: "勤劳致富喵",   desc: "派遣或领取打工 1 次",     target: 1, rewardFish: 400, rewardGem: 80,  rewardTicket: 0, actPts: 20 },
  { id: "q_battle", name: "勇闯猫域副本", desc: "完成任意战斗 2 次",       target: 2, rewardFish: 500, rewardGem: 100, rewardTicket: 1, actPts: 25 },
  { id: "q_gacha",  name: "欧皇祈愿时刻", desc: "进行任意扭蛋 1 次",       target: 1, rewardFish: 300, rewardGem: 80,  rewardTicket: 0, actPts: 15 },
  { id: "q_voice",  name: "灵驭人猫合一", desc: "使用灵驭语音控电脑 3 次", target: 3, rewardFish: 500, rewardGem: 120, rewardTicket: 1, actPts: 20 },
];

const ASCENSION_GATES = [
  { tier: 0, maxLv: 20, nextMaxLv: 40, costCores: 4,  costFish: 1200, costGem: 80,  title: "一阶觉醒", mult: 1.00 },
  { tier: 1, maxLv: 40, nextMaxLv: 60, costCores: 10, costFish: 3600, costGem: 200, title: "二阶超凡", mult: 1.18 },
  { tier: 2, maxLv: 60, nextMaxLv: 80, costCores: 22, costFish: 9000, costGem: 420, title: "三阶圣灵", mult: 1.40 },
  { tier: 3, maxLv: 80, nextMaxLv: 100,costCores: 45, costFish: 20000,costGem: 800, title: "终阶神域", mult: 1.68 },
  { tier: 4, maxLv: 100,nextMaxLv: 100,costCores: 0,  costFish: 0,    costGem: 0,   title: "满阶巅峰", mult: 2.00 },
];

const CHECKIN_REWARDS = [
  { day: 1, label: "300🐟 + 60💎",       fish: 300, gem: 60,  tickets: 0, cores: 0, stardust: 0 },
  { day: 2, label: "500🐟 + 2强化石",    fish: 500, gem: 80,  tickets: 0, cores: 1, stardust: 30, stones: 2 },
  { day: 3, label: "2🎫 扭蛋券 + 120💎", fish: 0,   gem: 120, tickets: 2, cores: 0, stardust: 40 },
  { day: 4, label: "700🐟 + 3🔮 灵核",   fish: 700, gem: 100, tickets: 0, cores: 3, stardust: 50 },
  { day: 5, label: "300💎 + 100🌟 星尘", fish: 0,   gem: 300, tickets: 1, cores: 2, stardust: 100 },
  { day: 6, label: "3🎫 扭蛋券 + 4🔮",   fish: 800, gem: 160, tickets: 3, cores: 4, stardust: 80 },
  { day: 7, label: "🌟SSR随机猫 + 5🎫",  fish: 1200,gem: 500, tickets: 5, cores: 6, stardust: 200, ssrBox: true },
];

const ACTIVITY_CHESTS = [
  { pts: 20,  label: "20 活跃",  fish: 250, gem: 40,  cores: 0, tickets: 0 },
  { pts: 50,  label: "50 活跃",  fish: 450, gem: 80,  cores: 2, tickets: 0 },
  { pts: 80,  label: "80 活跃",  fish: 700, gem: 120, cores: 3, tickets: 0 },
  { pts: 100, label: "100 活跃", fish: 1000,gem: 180, cores: 4, tickets: 1 },
];

const STARDUST_SHOP = [
  { id: "sd_ticket", name: "灵猫扭蛋券 ×1",  icon: "🎫", cost: 80,  desc: "用抽卡返还的星尘稳定换券" },
  { id: "sd_cores",  name: "灵核碎片 ×3",    icon: "🔮", cost: 90,  desc: "Lv.20/40/60/80 等级突破刚需" },
  { id: "sd_stones", name: "星晶强化石 ×5",  icon: "💠", cost: 60,  desc: "快速强化神装至 +15" },
  { id: "sd_ssr",    name: "SSR 灵猫召唤箱", icon: "🎁", cost: 680, desc: "必得一只随机 SSR 稀有灵猫！" },
];

const VOICE_MILESTONES = [
  { count: 10,   title: "灵驭见习生", jobBonusPct: 5,  rewardFish: 400,  rewardGem: 120, rewardTickets: 1, rewardCores: 1 },
  { count: 50,   title: "声控达人",   jobBonusPct: 10, rewardFish: 900,  rewardGem: 260, rewardTickets: 2, rewardCores: 2 },
  { count: 150,  title: "零延迟大师", jobBonusPct: 15, rewardFish: 1800, rewardGem: 450, rewardTickets: 4, rewardCores: 4 },
  { count: 500,  title: "人猫合一境", jobBonusPct: 20, rewardFish: 3500, rewardGem: 800, rewardTickets: 6, rewardCores: 8 },
  { count: 1500, title: "灵驭至尊",   jobBonusPct: 25, rewardFish: 8000, rewardGem: 1600,rewardTickets: 10,rewardCores: 15 },
];

const DAILY_LIMITS = {
  pet: 5,
  petCooldownMs: 30 * 1000,
  bathe: 3,
  play: 3,
  train: 5,
  dailyDungeon: 2,
};

module.exports = {
  ELEMENTS,
  RARITIES,
  EVOLUTIONS,
  CAT_CATALOG,
  SHOP_ITEMS,
  GEAR_TEMPLATES,
  JOBS,
  JOB_EVENTS,
  STORY_CHAPTERS,
  DAILY_DUNGEONS,
  WORLD_BOSSES,
  SYNERGIES,
  DAILY_QUESTS,
  ASCENSION_GATES,
  CHECKIN_REWARDS,
  ACTIVITY_CHESTS,
  STARDUST_SHOP,
  VOICE_MILESTONES,
  DAILY_LIMITS,
};
