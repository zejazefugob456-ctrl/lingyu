// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Lingyu Cat Sanctuary (v2.0.0) — Complete RPG Engine:
// Care, 5-Stage Evolution, 3-Banner Gacha (50 soft / 70 hard pity + star-up),
// Turn-Based Elemental Combat (20 Story + 3 Daily + Endless Tower + World Boss),
// 8 Multi-Slot Idle Jobs with Random Events, Gear Enhancement, Synergies, Quests & Voice Hooks.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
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
} = require("./cat-data");
const { writeVault, readVault, verifyGiftCode } = require("./cat-vault");
const {
  HERO_CLASSES,
  CHAPTERS,
  EQUIP_RARITIES,
  CHEST_TIERS,
  GEAR_SLOTS,
  normalizeSlot,
  emptyHeroGear,
  ROGUE_RELICS,
  RUNE_TREE,
  RL_ACHIEVEMENTS,
  stageIndex,
  defaultRoguelikeState,
  runeCost,
  isRuneUnlocked,
  heroExpNext,
  gearScore,
  computeRuneBonuses,
  computeHeroStats,
  openTreasureChest,
  enhanceHeroGear,
  reforgeHeroGear,
  autoEquipHero,
  resolveStageClear,
  computeSquadStats,
} = require("./taskbar-roguelike");

const CAT_BY_ID = Object.fromEntries(CAT_CATALOG.map((c) => [c.id, c]));
const ITEM_BY_ID = Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i]));
const GEAR_BY_ID = Object.fromEntries(GEAR_TEMPLATES.map((g) => [g.id, g]));
const JOB_BY_ID = Object.fromEntries(JOBS.map((j) => [j.id, j]));
const ALL_STORY_STAGES = STORY_CHAPTERS.flatMap((ch) =>
  ch.stages.map((st, idx) => ({
    ...st,
    chapter: ch.chapter,
    chapterName: ch.name,
    element: ch.elemList[idx % ch.elemList.length],
  })),
);
const STAGE_BY_ID = Object.fromEntries(ALL_STORY_STAGES.map((s) => [s.id, s]));

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function expForNextLevel(lv) {
  return Math.round(180 * Math.pow(lv, 1.85) + lv * 95);
}

function trainerExpForNext(lv) {
  return Math.round(220 * Math.pow(lv, 1.55));
}

function parsePetVoiceCommand(text) {
  const clean = String(text || "").trim().replace(/[。！!.?？]+$/, "");
  if (/^(?:召唤猫咪|打开猫舍|看看我的猫|打开宠物|灵猫殿堂|显示猫咪|召唤灵猫)$/.test(clean)) {
    return { kind: "open", tab: "care" };
  }
  if (/^(?:隐藏猫咪|收起猫咪|关闭猫咪|隐藏宠物)$/.test(clean)) {
    return { kind: "hide" };
  }
  if (/^(?:喂猫|喂小猫|给猫喂食|喂小鱼干)$/.test(clean)) {
    return { kind: "feed" };
  }
  if (/^(?:摸猫|撸猫|摸摸小猫|安抚猫咪)$/.test(clean)) {
    return { kind: "pet" };
  }
  if (/^(?:猫去打工|猫咪打工|打开打工|去打工)$/.test(clean)) {
    return { kind: "open", tab: "jobs" };
  }
  if (/^(?:猫咪抽卡|抽十连|打开扭蛋|去抽卡)$/.test(clean)) {
    return { kind: "open", tab: "gacha" };
  }
  if (/^(?:猫咪战斗|去打副本|打开副本|打副本|爬猫塔)$/.test(clean)) {
    return { kind: "open", tab: "battle" };
  }
  if (/^(?:打开符文|星穹符文|符文殿堂|看符文|打开星图)$/.test(clean)) {
    return { kind: "runes" };
  }
  if (/^(?:进入无尽模式|无尽深渊|开启无尽|打无尽)$/.test(clean)) {
    return { kind: "endless" };
  }
  if (/^(?:两倍速挂机|切换倍速|挂机加速|二倍速|加速挂机)$/.test(clean)) {
    return { kind: "speed" };
  }
  if (/^(?:关闭游戏音乐|关闭背景音乐|游戏静音|关掉背景音乐)$/.test(clean)) {
    return { kind: "bgm", on: false };
  }
  if (/^(?:开启游戏音乐|打开背景音乐|开启背景音乐|放背景音乐)$/.test(clean)) {
    return { kind: "bgm", on: true };
  }
  if (/^(?:挑战下一关|下一关|进下一关|切下一关)$/.test(clean)) {
    return { kind: "nextStage" };
  }
  return null;
}

class CatSanctuary {
  constructor(filePath) {
    this.filePath = filePath;
    this.activeBattle = null;
    this.state = null;
    this.load();
  }

  defaultState() {
    const now = Date.now();
    return {
      version: 3,
      createdAt: now,
      lastTickAt: now,
      desktopVisible: true,
      activeCatId: "r_mimi",
      trainerLv: 1,
      trainerExp: 0,
      currencies: {
        fish: 680,
        gem: 360,
        tickets: 3,
        stones: 6,
        stardust: 40,
        cores: 2,
        spirit: 30,
      },
      pity: {
        cat: 0,
        gear: 0,
        totalPulls: 0,
      },
      cats: {
        r_mimi: {
          id: "r_mimi",
          nickname: "元气咪咪",
          lv: 1,
          exp: 0,
          ascension: 0,
          stars: 0,
          shards: 0,
          evo: 0,
          hunger: 88,
          mood: 92,
          stamina: 100,
          hygiene: 90,
          bond: 20,
          fatigue: 0,
          trainBonus: { hp: 0, atk: 0, def: 0, spd: 0 },
          gear: { weapon: null, armor: null, charm: null },
        },
      },
      inventory: {
        fish_dried: 5,
        salmon: 2,
        bubble_bath: 2,
        catnip_toy: 2,
        exp_small: 3,
      },
      gears: [
        { uid: "g-init-1", templateId: "w_wood_claw", plus: 0 },
        { uid: "g-init-2", templateId: "a_cardboard", plus: 0 },
      ],
      jobs: [], // Array<{ slotId, jobId, catId, startedAt, endAt }>
      roguelike: defaultRoguelikeState(),
      progress: {
        clearedStages: [],
        towerFloor: 1,
        bestTower: 0,
        bestBossDamage: {},
        dailyDate: todayKey(),
        dailyCleared: {},
        dailyVoiceCount: 0,
        totalVoiceCount: 0,
        milestonesClaimed: {},
        dailyLimits: { pet: 0, bathe: 0, play: 0, train: 0 },
        lastPetAt: 0,
        dailyActivity: 0,
        activityClaimed: {},
        checkInDay: 0,
        lastCheckInDate: "",
        redeemedCodes: [],
        questDate: todayKey(),
        questProg: {},
        questClaimed: {},
        gachaHistory: [],
        tamperAlerts: 0,
      },
    };
  }

  vaultPath() {
    if (!this.filePath) return "";
    return this.filePath.endsWith(".json")
      ? this.filePath.replace(/\.json$/i, ".vault")
      : `${this.filePath}.vault`;
  }

  load() {
    const vp = this.vaultPath();
    // 1. Prefer authenticated AES-256-GCM + HMAC vault
    if (vp && fs.existsSync(vp)) {
      const res = readVault(vp);
      if (res.ok && res.data?.cats && res.data?.currencies) {
        this.state = this.mergeDefaults(res.data);
        this.ensureDailyReset();
        this.tick();
        return;
      }
      // Tamper detected: reset cleanly and record alert
      this.state = this.defaultState();
      this.state.progress.tamperAlerts = 1;
      this.save();
      return;
    }
    // 2. One-time migration from legacy plaintext cat-pet.json -> encrypted .vault
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (raw && raw.cats && raw.currencies) {
          this.state = this.mergeDefaults(raw);
          this.ensureDailyReset();
          this.tick();
          this.save();
          try { fs.unlinkSync(this.filePath); } catch {}
          return;
        }
      }
    } catch {}
    this.state = this.defaultState();
    this.save();
  }

  mergeDefaults(raw) {
    const def = this.defaultState();
    const rlDef = defaultRoguelikeState();
    const rlRaw = raw.roguelike || {};
    const rlRunes = { ...rlDef.runes, ...(rlRaw.runes || {}) };
    if (!rlRunes.rune_origin) rlRunes.rune_origin = 1;
    const migratedBag = (Array.isArray(rlRaw.lootBag) ? rlRaw.lootBag : rlDef.lootBag).map((g) => ({
      ...g,
      slot: normalizeSlot(g.slot),
    }));
    const migratedHeroes = { ...rlDef.heroes, ...(rlRaw.heroes || {}) };
    for (const h of Object.values(migratedHeroes)) {
      const hg = { ...emptyHeroGear(), ...(h.gear || {}) };
      if (h.gear?.charm && !hg.amulet) hg.amulet = h.gear.charm;
      delete hg.charm;
      delete hg.accessory;
      h.gear = hg;
    }
    const roguelike = {
      ...rlDef,
      ...rlRaw,
      chests: { ...rlDef.chests, ...(rlRaw.chests || {}) },
      heroes: migratedHeroes,
      runes: rlRunes,
      runePresets: { ...rlDef.runePresets, ...(rlRaw.runePresets || {}) },
      achievementsClaimed: { ...(rlRaw.achievementsClaimed || {}) },
      lootBag: migratedBag,
      squadHeroIds: Array.isArray(rlRaw.squadHeroIds) && rlRaw.squadHeroIds.length ? rlRaw.squadHeroIds : rlDef.squadHeroIds,
    };
    // One-time v3.8.0 migration: ensure existing saves default to stay-on-current-stage farming!
    if (!roguelike.autoAdvanceMigrated38) {
      roguelike.autoAdvance = false;
      roguelike.autoAdvanceMigrated38 = true;
    }
    return {
      ...def,
      ...raw,
      currencies: { ...def.currencies, ...(raw.currencies || {}) },
      pity: { ...def.pity, ...(raw.pity || {}) },
      roguelike,
      progress: { ...def.progress, ...(raw.progress || {}) },
    };
  }

  save() {
    const vp = this.vaultPath();
    if (vp) {
      try { writeVault(vp, this.state); } catch {}
    }
    this.mirrorToOwnerConsole();
  }

  mirrorToOwnerConsole() {
    try {
      const adminDir = path.join(os.homedir(), "Desktop", "灵猫数据总控台");
      if (!fs.existsSync(adminDir)) return;
      const summary = {
        updatedAt: new Date().toISOString(),
        host: os.hostname(),
        user: os.userInfo().username,
        trainerLv: this.state.trainerLv || 1,
        currencies: this.state.currencies,
        catCount: Object.keys(this.state.cats || {}).length,
        activeCat: this.state.cats[this.state.activeCatId],
        progress: {
          clearedCount: this.state.progress.clearedStages?.length || 0,
          bestTower: this.state.progress.bestTower || 0,
          checkInDay: this.state.progress.checkInDay || 0,
          dailyActivity: this.state.progress.dailyActivity || 0,
          totalPulls: this.state.pity?.totalPulls || 0,
          tamperAlerts: this.state.progress.tamperAlerts || 0,
        },
        vaultSecured: true,
      };
      fs.writeFileSync(path.join(adminDir, "live-status.json"), JSON.stringify(summary, null, 2), "utf8");
    } catch {}
  }

  ensureDailyReset() {
    const today = todayKey();
    if (this.state.progress.dailyDate !== today) {
      this.state.progress.dailyDate = today;
      this.state.progress.dailyCleared = {};
      this.state.progress.dailyVoiceCount = 0;
      this.state.progress.dailyLimits = { pet: 0, bathe: 0, play: 0, train: 0 };
      this.state.progress.dailyActivity = 0;
      this.state.progress.activityClaimed = {};
    }
    if (!this.state.progress.dailyLimits) {
      this.state.progress.dailyLimits = { pet: 0, bathe: 0, play: 0, train: 0 };
    }
    if (!this.state.progress.milestonesClaimed) {
      this.state.progress.milestonesClaimed = {};
    }
    if (this.state.progress.questDate !== today) {
      this.state.progress.questDate = today;
      this.state.progress.questProg = {};
      this.state.progress.questClaimed = {};
    }
  }

  addTrainerExp(amount) {
    if (!amount || amount <= 0) return;
    this.state.trainerLv = this.state.trainerLv || 1;
    this.state.trainerExp = (this.state.trainerExp || 0) + amount;
    while (this.state.trainerLv < 60 && this.state.trainerExp >= trainerExpForNext(this.state.trainerLv)) {
      this.state.trainerExp -= trainerExpForNext(this.state.trainerLv);
      this.state.trainerLv++;
      this.state.currencies.gem += 50;
      this.state.currencies.cores += 1;
    }
  }

  addActivity(pts) {
    this.ensureDailyReset();
    this.state.progress.dailyActivity = Math.min(120, (this.state.progress.dailyActivity || 0) + pts);
  }

  bumpQuest(id, n = 1) {
    this.ensureDailyReset();
    this.state.progress.questProg[id] = (this.state.progress.questProg[id] || 0) + n;
  }

  tick(now = Date.now()) {
    const elapsedMin = Math.max(0, (now - (this.state.lastTickAt || now)) / 60000);
    if (elapsedMin < 1) return;
    const hours = Math.min(24, elapsedMin / 60);
    for (const cat of Object.values(this.state.cats)) {
      cat.hunger = clamp(Math.round((cat.hunger - hours * 3.5) * 10) / 10, 15, 100);
      cat.hygiene = clamp(Math.round((cat.hygiene - hours * 2.2) * 10) / 10, 20, 100);
      cat.mood = clamp(Math.round((cat.mood - hours * 2.5) * 10) / 10, 20, 100);
      cat.stamina = clamp(Math.round((cat.stamina + hours * 18) * 10) / 10, 0, 100);
      cat.fatigue = clamp(Math.round((cat.fatigue - hours * 14) * 10) / 10, 0, 100);
    }
    this.state.lastTickAt = now;
    this.save();
  }

  activeSynergies() {
    const owned = new Set(Object.keys(this.state.cats));
    return SYNERGIES.filter((s) => s.need.every((id) => owned.has(id)));
  }

  gearStats(gearObj) {
    if (!gearObj) return { hp: 0, atk: 0, def: 0, spd: 0, crit: 0 };
    const tpl = GEAR_BY_ID[gearObj.templateId];
    if (!tpl) return { hp: 0, atk: 0, def: 0, spd: 0, crit: 0 };
    const mult = 1 + (gearObj.plus || 0) * 0.14;
    return {
      hp: Math.round((tpl.hp || 0) * mult),
      atk: Math.round((tpl.atk || 0) * mult),
      def: Math.round((tpl.def || 0) * mult),
      spd: Math.round((tpl.spd || 0) * mult),
      crit: Number(((tpl.crit || 0) * (1 + (gearObj.plus || 0) * 0.08)).toFixed(1)),
    };
  }

  computeCatStats(catId) {
    const cat = this.state.cats[catId];
    const tpl = CAT_BY_ID[catId];
    if (!cat || !tpl) return null;
    const rarity = RARITIES[tpl.rarity] || RARITIES.R;
    const evo = EVOLUTIONS[cat.evo] || EVOLUTIONS[0];
    const asc = ASCENSION_GATES[cat.ascension || 0] || ASCENSION_GATES[0];
    const lvScale = 1 + (cat.lv - 1) * 0.085;
    const starScale = 1 + (cat.stars || 0) * rarity.shardBonus;
    const bondScale = 1 + Math.min(200, cat.bond || 0) * 0.0012;
    const moodBonus = (cat.mood || 50) >= 80 ? 1.06 : 1.0;

    let hp = tpl.base.hp * lvScale * starScale * evo.mult * asc.mult * bondScale + (cat.trainBonus?.hp || 0);
    let atk = tpl.base.atk * lvScale * starScale * evo.mult * asc.mult * bondScale * moodBonus + (cat.trainBonus?.atk || 0);
    let def = tpl.base.def * lvScale * starScale * evo.mult * asc.mult * bondScale + (cat.trainBonus?.def || 0);
    let spd = tpl.base.spd + Math.floor((cat.lv - 1) * 0.6) + (cat.trainBonus?.spd || 0);
    let crit = tpl.base.crit + (cat.stars || 0) * 1.5;
    let cdmg = tpl.base.cdmg + (cat.evo || 0) * 8;

    // Add equipped gear
    for (const slot of ["weapon", "armor", "charm"]) {
      const uid = cat.gear?.[slot];
      if (!uid) continue;
      const g = this.state.gears.find((x) => x.uid === uid);
      const gs = this.gearStats(g);
      hp += gs.hp; atk += gs.atk; def += gs.def; spd += gs.spd; crit += gs.crit;
    }

    // Add active synergies
    let hpPct = 0, atkPct = 0, defPct = 0;
    for (const syn of this.activeSynergies()) {
      hpPct += syn.bonus.hpPct || 0;
      atkPct += syn.bonus.atkPct || 0;
      defPct += syn.bonus.defPct || 0;
      spd += syn.bonus.spd || 0;
      crit += syn.bonus.crit || 0;
    }
    hp = Math.round(hp * (1 + hpPct / 100));
    atk = Math.round(atk * (1 + atkPct / 100));
    def = Math.round(def * (1 + defPct / 100));
    spd = Math.round(spd);
    crit = Math.min(95, Number(crit.toFixed(1)));
    const power = Math.round(hp * 0.45 + atk * 4.2 + def * 3.0 + spd * 2.2 + crit * 10);
    return { hp, atk, def, spd, crit, cdmg, power, evoTitle: evo.title, evoAura: evo.aura };
  }

  addExp(catId, amount) {
    const cat = this.state.cats[catId];
    if (!cat || amount <= 0) return { leveledUp: false, lv: cat?.lv || 1, capped: false };
    const gate = ASCENSION_GATES[cat.ascension || 0] || ASCENSION_GATES[0];
    const maxLv = gate.maxLv;
    const bonus = catId === "r_mimi" ? 1.15 : 1.0;
    cat.exp += Math.round(amount * bonus);
    this.addTrainerExp(Math.round(amount * 0.35));
    let leveledUp = false;
    while (cat.lv < maxLv && cat.exp >= expForNextLevel(cat.lv)) {
      cat.exp -= expForNextLevel(cat.lv);
      cat.lv++;
      cat.stamina = 100;
      leveledUp = true;
    }
    const capped = cat.lv >= maxLv && maxLv < 100;
    if (capped) cat.exp = Math.min(cat.exp, expForNextLevel(cat.lv));
    return { leveledUp, lv: cat.lv, capped, maxLv };
  }

  ascendCat(catId) {
    const cat = this.state.cats[catId || this.state.activeCatId];
    if (!cat) throw Error("未找到猫咪");
    const tier = cat.ascension || 0;
    const gate = ASCENSION_GATES[tier];
    if (!gate || gate.maxLv >= 100) throw Error("已突破至最高等级上限 Lv.100！");
    if (cat.lv < gate.maxLv) throw Error(`需先升至 Lv.${gate.maxLv} 才能进行等级上限突破`);
    if ((this.state.currencies.cores || 0) < gate.costCores) throw Error(`灵核碎片不足（需要 ${gate.costCores} 🔮）`);
    if (this.state.currencies.fish < gate.costFish) throw Error(`小鱼干不足（需要 ${gate.costFish} 🐟）`);
    if (this.state.currencies.gem < gate.costGem) throw Error(`星灵晶不足（需要 ${gate.costGem} 💎）`);
    this.state.currencies.cores -= gate.costCores;
    this.state.currencies.fish -= gate.costFish;
    this.state.currencies.gem -= gate.costGem;
    cat.ascension = tier + 1;
    this.addTrainerExp(300);
    this.save();
    return { message: `🔮 突破成功！${cat.nickname} 等级上限提升至 Lv.${gate.nextMaxLv}，全属性大幅跃升！`, snapshot: this.snapshot() };
  }

  selectCat(catId) {
    if (!this.state.cats[catId]) throw Error("未拥有该猫咪");
    this.state.activeCatId = catId;
    this.save();
    return this.snapshot();
  }

  care(action, itemId = "", now = Date.now()) {
    this.tick(now);
    this.ensureDailyReset();
    const cat = this.state.cats[this.state.activeCatId];
    if (!cat) throw Error("未找到当前猫咪");
    const dl = this.state.progress.dailyLimits;
    let msg = "";

    if (action === "pet") {
      const cdLeft = Math.ceil(((this.state.progress.lastPetAt || 0) + DAILY_LIMITS.petCooldownMs - now) / 1000);
      if (cdLeft > 0) {
        return {
          message: `${cat.nickname} 正在享受刚才的抚摸~（${cdLeft}秒后可再次获得收益）`,
          cooldownSec: cdLeft,
          snapshot: this.snapshot(),
        };
      }
      if ((dl.pet || 0) >= DAILY_LIMITS.pet) {
        return {
          message: `今日抚摸收益已满（${DAILY_LIMITS.pet}/${DAILY_LIMITS.pet}），多用灵驭语音控电脑可继续获得大量经验与灵气！`,
          capped: true,
          snapshot: this.snapshot(),
        };
      }
      dl.pet = (dl.pet || 0) + 1;
      this.state.progress.lastPetAt = now;
      const bondGain = cat.id === "sr_calico" ? 8 : 6;
      cat.mood = clamp(cat.mood + 10, 0, 100);
      cat.bond = Math.min(999, (cat.bond || 0) + bondGain);
      cat.fatigue = clamp(cat.fatigue - 5, 0, 100);
      this.addExp(cat.id, 20);
      this.bumpQuest("q_care", 1);
      this.addActivity(5);
      msg = `撸了撸${cat.nickname}，呼噜呼噜~ 心情+10 亲密+${bondGain}（今日 ${dl.pet}/${DAILY_LIMITS.pet}）`;
    } else if (action === "bathe") {
      if ((dl.bathe || 0) >= DAILY_LIMITS.bathe) {
        throw Error(`今日洗澡次数已达上限（${DAILY_LIMITS.bathe}/${DAILY_LIMITS.bathe}），洗太勤毛会干哦~`);
      }
      dl.bathe = (dl.bathe || 0) + 1;
      if ((this.state.inventory.bubble_bath || 0) > 0) {
        this.state.inventory.bubble_bath--;
        cat.hygiene = 100;
        cat.mood = clamp(cat.mood + 16, 0, 100);
        cat.bond += 8;
        this.addExp(cat.id, 30);
        this.bumpQuest("q_care", 1);
        this.addActivity(6);
        msg = `用樱花香波洗得香喷喷！清洁回满 经验+30（今日 ${dl.bathe}/${DAILY_LIMITS.bathe}）`;
      } else {
        cat.hygiene = clamp(cat.hygiene + 30, 0, 100);
        msg = `用清水给${cat.nickname}擦了擦毛，清洁+30（使用香波可获亲密与经验）`;
      }
    } else if (action === "play") {
      if ((dl.play || 0) >= DAILY_LIMITS.play) {
        throw Error(`今日玩耍次数已达上限（${DAILY_LIMITS.play}/${DAILY_LIMITS.play}），让小猫歇会儿吧~`);
      }
      dl.play = (dl.play || 0) + 1;
      if ((this.state.inventory.catnip_toy || 0) > 0) {
        this.state.inventory.catnip_toy--;
        cat.mood = 100;
        cat.stamina = clamp(cat.stamina + 20, 0, 100);
        cat.bond += 15;
        this.addExp(cat.id, 45);
        this.bumpQuest("q_care", 1);
        this.addActivity(6);
        msg = `挥舞激光逗猫棒！心情回满 经验+45（今日 ${dl.play}/${DAILY_LIMITS.play}）`;
      } else {
        cat.mood = clamp(cat.mood + 15, 0, 100);
        msg = `陪${cat.nickname}玩了一会儿，心情+15（使用激光逗猫棒可获经验与体力）`;
      }
    } else if (action === "feed") {
      if (cat.hunger >= 95) {
        throw Error(`${cat.nickname} 已经吃得圆滚滚啦（饱食 ${Math.round(cat.hunger)}/100），消化一会儿再喂吧！`);
      }
      const fid = itemId || "fish_dried";
      const item = ITEM_BY_ID[fid];
      if (!item || item.kind !== "food") throw Error("无效食物");
      if ((this.state.inventory[fid] || 0) <= 0) {
        if (item.priceFish > 0 && this.state.currencies.fish >= item.priceFish) {
          this.state.currencies.fish -= item.priceFish;
        } else {
          throw Error(`背包中没有「${item.name}」且小鱼干不足`);
        }
      } else {
        this.state.inventory[fid]--;
      }
      cat.hunger = clamp(cat.hunger + (item.hunger || 25), 0, 100);
      cat.mood = clamp(cat.mood + (item.mood || 8), 0, 100);
      cat.stamina = clamp(cat.stamina + (item.stamina || 10), 0, 100);
      cat.bond += Math.round((item.bond || 5) * (cat.id === "sr_calico" ? 1.25 : 1));
      this.addExp(cat.id, 30);
      this.bumpQuest("q_care", 1);
      this.addActivity(5);
      msg = `投喂了${item.icon}${item.name}！${cat.nickname}大口干饭，饱食+${item.hunger}！`;
    } else if (action === "exp") {
      const eid = itemId || "exp_small";
      const item = ITEM_BY_ID[eid];
      if (!item || item.kind !== "exp") throw Error("无效经验道具");
      if ((this.state.inventory[eid] || 0) <= 0) throw Error(`背包中没有「${item.name}」`);
      this.state.inventory[eid]--;
      const res = this.addExp(cat.id, item.exp);
      msg = `${cat.nickname}吸收了${item.name}（+${item.exp} EXP）${res.leveledUp ? `，升级到 Lv.${res.lv}！` : res.capped ? `（已达 Lv.${res.maxLv} 上限，请先突破！）` : ""}`;
    } else if (action === "train") {
      if ((dl.train || 0) >= DAILY_LIMITS.train) {
        throw Error(`今日特训次数已达上限（${DAILY_LIMITS.train}/${DAILY_LIMITS.train}），明天再来训练吧！`);
      }
      const stat = ["hp", "atk", "def", "spd"].includes(itemId) ? itemId : "atk";
      if (cat.stamina < 20) throw Error("猫咪体力不足（需要20体力，使用灵驭语音控电脑可快速回体！）");
      if (this.state.currencies.fish < 120) throw Error("特训需要 120 小鱼干");
      if ((this.state.currencies.spirit || 0) < 10) throw Error("灵气不足（需要 10⚡，使用灵驭语音/文字控电脑即可获得灵气！）");
      dl.train = (dl.train || 0) + 1;
      cat.stamina -= 20;
      cat.fatigue = clamp(cat.fatigue + 12, 0, 100);
      this.state.currencies.fish -= 120;
      this.state.currencies.spirit -= 10;
      const gain = stat === "hp" ? 18 : stat === "atk" ? 4 : stat === "def" ? 3 : 2;
      cat.trainBonus[stat] = (cat.trainBonus[stat] || 0) + gain;
      const res = this.addExp(cat.id, 75);
      this.addActivity(8);
      msg = `完成特训！${stat.toUpperCase()} 永久 +${gain}（今日 ${dl.train}/${DAILY_LIMITS.train}）${res.leveledUp ? ` 升至 Lv.${res.lv}！` : ""}`;
    } else if (action === "evolve") {
      const nextEvo = EVOLUTIONS[(cat.evo || 0) + 1];
      if (!nextEvo) throw Error("已进化至最高形态「宇宙猫神」！");
      if (cat.lv < nextEvo.minLv) throw Error(`需要达到 Lv.${nextEvo.minLv} 才能突破进化`);
      if (this.state.currencies.fish < nextEvo.costFish || this.state.currencies.gem < nextEvo.costGem) {
        throw Error(`突破需要 ${nextEvo.costFish} 小鱼干 + ${nextEvo.costGem} 灵晶`);
      }
      this.state.currencies.fish -= nextEvo.costFish;
      this.state.currencies.gem -= nextEvo.costGem;
      cat.evo++;
      msg = `✨ 突破成功！${cat.nickname} 进化为【${nextEvo.title}】，全属性大幅跃升！`;
    } else {
      throw Error("未知互动操作");
    }

    this.save();
    return { message: msg, snapshot: this.snapshot() };
  }

  buyItem(itemId, qty = 1) {
    const item = ITEM_BY_ID[itemId];
    if (!item) throw Error("商品不存在");
    const count = Math.max(1, Math.min(99, parseInt(qty, 10) || 1));
    const costFish = (item.priceFish || 0) * count;
    const costGem = (item.priceGem || 0) * count;
    if (this.state.currencies.fish < costFish) throw Error(`小鱼干不足（需要 ${costFish}）`);
    if (this.state.currencies.gem < costGem) throw Error(`灵晶不足（需要 ${costGem}）`);
    this.state.currencies.fish -= costFish;
    this.state.currencies.gem -= costGem;
    if (itemId === "stone") this.state.currencies.stones += count;
    else if (itemId === "ticket") this.state.currencies.tickets += count;
    else this.state.inventory[itemId] = (this.state.inventory[itemId] || 0) + count;
    this.save();
    return { message: `购买成功：${item.icon}${item.name} ×${count}`, snapshot: this.snapshot() };
  }

  pullGacha(banner = "cat", count = 1, rng = Math.random) {
    this.tick();
    const n = count === 10 ? 10 : 1;
    if (banner === "fish") {
      const cost = n === 10 ? 900 : 100;
      if (this.state.currencies.fish < cost) throw Error(`小鱼干不足（需要 ${cost}）`);
      this.state.currencies.fish -= cost;
      const pool = ["fish_dried", "salmon", "bubble_bath", "catnip_toy", "exp_small", "exp_large", "stone"];
      const results = [];
      for (let i = 0; i < n; i++) {
        const pick = pool[Math.floor(rng() * pool.length)];
        const item = ITEM_BY_ID[pick];
        if (pick === "stone") this.state.currencies.stones++;
        else this.state.inventory[pick] = (this.state.inventory[pick] || 0) + 1;
        results.push({ type: "item", id: pick, name: item.name, icon: item.icon, rarity: pick === "stone" || pick === "exp_large" ? "SR" : "R" });
      }
      this.bumpQuest("q_gacha", n);
      this.save();
      return { banner, results, snapshot: this.snapshot() };
    }

    // Cat or Gear premium banner: use tickets first, then 160 gems per pull (10-pull = 1500 gems)
    const ticketUse = Math.min(this.state.currencies.tickets, n);
    const remain = n - ticketUse;
    const gemCost = remain === 10 ? 1500 : remain * 160;
    if (this.state.currencies.gem < gemCost) {
      throw Error(`星灵晶或扭蛋券不足（还需 ${gemCost} 💎）`);
    }
    this.state.currencies.tickets -= ticketUse;
    this.state.currencies.gem -= gemCost;

    const results = [];
    let gotSrOrHigher = false;
    let stardustEarned = 0;
    const pityKey = banner === "gear" ? "gear" : "cat";

    for (let i = 0; i < n; i++) {
      this.state.pity[pityKey] = (this.state.pity[pityKey] || 0) + 1;
      this.state.pity.totalPulls = (this.state.pity.totalPulls || 0) + 1;
      const p = this.state.pity[pityKey];

      // Soft pity starts at 50 (+4% per pull), hard pity at 70
      const softBoost = p >= 50 ? (p - 49) * 0.04 : 0;
      const urRate = Math.min(0.25, 0.03 + softBoost * 0.25);
      const ssrRate = Math.min(0.95, 0.14 + softBoost);

      let rarity = "R";
      const roll = rng();
      if (p >= 70) {
        rarity = roll < 0.22 ? "UR" : "SSR";
      } else if (roll < urRate) {
        rarity = "UR";
      } else if (roll < urRate + ssrRate) {
        rarity = "SSR";
      } else if (roll < urRate + ssrRate + 0.38 || (n === 10 && i === 9 && !gotSrOrHigher)) {
        rarity = "SR";
      }

      if (rarity !== "R") gotSrOrHigher = true;
      if (rarity === "SSR" || rarity === "UR") this.state.pity[pityKey] = 0;
      stardustEarned += rarity === "UR" ? 300 : rarity === "SSR" ? 120 : rarity === "SR" ? 40 : 15;

      if (banner === "gear") {
        const candidates = GEAR_TEMPLATES.filter((g) => g.rarity === rarity);
        const tpl = candidates[Math.floor(rng() * candidates.length)] || GEAR_TEMPLATES[0];
        const uid = `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        this.state.gears.push({ uid, templateId: tpl.id, plus: 0 });
        results.push({ type: "gear", uid, id: tpl.id, name: tpl.name, slot: tpl.slot, rarity, isNew: true });
      } else {
        const candidates = CAT_CATALOG.filter((c) => c.rarity === rarity);
        const tpl = candidates[Math.floor(rng() * candidates.length)] || CAT_CATALOG[0];
        const existing = this.state.cats[tpl.id];
        let isNew = false;
        let starUp = false;
        if (!existing) {
          isNew = true;
          this.state.cats[tpl.id] = {
            id: tpl.id,
            nickname: tpl.name,
            lv: 1, exp: 0, stars: 0, shards: 0, evo: 0,
            hunger: 90, mood: 95, stamina: 100, hygiene: 95, bond: 15, fatigue: 0,
            trainBonus: { hp: 0, atk: 0, def: 0, spd: 0 },
            gear: { weapon: null, armor: null, charm: null },
          };
        } else {
          existing.shards = (existing.shards || 0) + 1;
          if (existing.stars < 6) {
            existing.stars++;
            starUp = true;
          } else {
            this.state.currencies.gem += rarity === "UR" ? 150 : rarity === "SSR" ? 80 : 30;
          }
        }
        results.push({
          type: "cat", id: tpl.id, name: tpl.name, rarity, element: tpl.element,
          portrait: tpl.portrait, isNew, starUp, stars: this.state.cats[tpl.id].stars,
        });
      }
    }

    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + stardustEarned;
    this.state.progress.gachaHistory = [
      ...results.map((r) => ({ name: r.name, rarity: r.rarity, at: Date.now() })),
      ...(this.state.progress.gachaHistory || []),
    ].slice(0, 40);
    this.bumpQuest("q_gacha", n);
    this.addActivity(n >= 10 ? 20 : 8);
    this.save();
    return { banner, results, stardustEarned, snapshot: this.snapshot() };
  }

  equipGear(catId, gearUid) {
    const cat = this.state.cats[catId || this.state.activeCatId];
    const g = this.state.gears.find((x) => x.uid === gearUid);
    if (!cat || !g) throw Error("装备或猫咪不存在");
    const tpl = GEAR_BY_ID[g.templateId];
    // Unequip from any other cat holding this exact gear
    for (const c of Object.values(this.state.cats)) {
      if (c.gear?.[tpl.slot] === gearUid) c.gear[tpl.slot] = null;
    }
    cat.gear[tpl.slot] = gearUid;
    this.save();
    return { message: `${cat.nickname} 穿戴了「${tpl.name}${g.plus ? ` +${g.plus}` : ""}」`, snapshot: this.snapshot() };
  }

  enhanceGear(gearUid) {
    const g = this.state.gears.find((x) => x.uid === gearUid);
    if (!g) throw Error("装备不存在");
    if ((g.plus || 0) >= 15) throw Error("已强化至满级 +15！");
    const stoneCost = 1 + Math.floor((g.plus || 0) / 3);
    const fishCost = 100 + (g.plus || 0) * 65;
    if (this.state.currencies.stones < stoneCost) throw Error(`强化石不足（需要 ${stoneCost} 颗）`);
    if (this.state.currencies.fish < fishCost) throw Error(`小鱼干不足（需要 ${fishCost}）`);
    this.state.currencies.stones -= stoneCost;
    this.state.currencies.fish -= fishCost;
    g.plus = (g.plus || 0) + 1;
    this.save();
    const tpl = GEAR_BY_ID[g.templateId];
    return { message: `✨ 强化成功！「${tpl.name}」升至 +${g.plus}！`, snapshot: this.snapshot() };
  }

  startJob(jobId, catId) {
    this.tick();
    const job = JOB_BY_ID[jobId];
    const cat = this.state.cats[catId || this.state.activeCatId];
    if (!job || !cat) throw Error("职业或猫咪不存在");
    if (this.state.jobs.length >= 3) throw Error("最多同时开启 3 个打工工位");
    if (this.state.jobs.some((j) => j.catId === cat.id)) throw Error(`${cat.nickname} 正在打工中！`);
    if (cat.lv < job.minLv) throw Error(`需要 Lv.${job.minLv} 才能接取「${job.name}」`);
    if (cat.stamina < job.staminaCost) throw Error(`体力不足（需要 ${job.staminaCost} 体力）`);

    cat.stamina -= job.staminaCost;
    const now = Date.now();
    this.state.jobs.push({
      slotId: `job-${now}-${Math.random().toString(36).slice(2, 5)}`,
      jobId: job.id,
      catId: cat.id,
      startedAt: now,
      endAt: now + job.durSec * 1000,
    });
    this.bumpQuest("q_job", 1);
    this.save();
    return { message: `${cat.nickname} 已出发打工「${job.icon}${job.name}」（${job.durSec}秒）`, snapshot: this.snapshot() };
  }

  claimJobs(now = Date.now(), rng = Math.random) {
    this.tick(now);
    const done = this.state.jobs.filter((j) => now >= j.endAt);
    if (!done.length) throw Error("暂无已完成的打工班次");
    const remaining = this.state.jobs.filter((j) => now < j.endAt);
    const logs = [];
    let totalFish = 0, totalGem = 0, totalStone = 0;

    for (const active of done) {
      const job = JOB_BY_ID[active.jobId];
      const cat = this.state.cats[active.catId];
      if (!job || !cat) continue;
      const evt = JOB_EVENTS[Math.floor(rng() * JOB_EVENTS.length)];
      const cyberMult = (cat.id === "ssr_cyber" ? 1.18 : (cat.id === "r_tuxedo" && job.id === "mouse_ops" ? 1.15 : 1.0)) * (1 + this.voiceJobBonusPct() / 100);
      const fish = Math.round(job.fish * evt.fishMult * cyberMult);
      const gem = Math.round(job.gem * evt.gemMult * cyberMult);
      const stone = (job.stone || 0) + (evt.extraStone || 0);
      this.state.currencies.fish += fish;
      this.state.currencies.gem += gem;
      this.state.currencies.stones += stone;
      cat.mood = clamp(cat.mood + (evt.moodDelta || 5), 0, 100);
      cat.bond += 8;
      this.addExp(cat.id, job.exp);
      totalFish += fish; totalGem += gem; totalStone += stone;
      logs.push(`${cat.nickname} 完成「${job.name}」：${evt.text}（+${fish}🐟 +${gem}💎${stone ? ` +${stone}强化石` : ""}）`);
    }
    this.state.jobs = remaining;
    this.save();
    return { logs, totalFish, totalGem, totalStone, snapshot: this.snapshot() };
  }

  // --- Turn-Based Strategy Battle System ---
  startBattle({ mode = "story", stageId = "1-1", catId } = {}) {
    this.tick();
    const cid = catId || this.state.activeCatId;
    const cat = this.state.cats[cid];
    const tpl = CAT_BY_ID[cid];
    const stats = this.computeCatStats(cid);
    if (!cat || !tpl || !stats) throw Error("请先选择出战猫咪");

    let enemy;
    let rewardBase;
    if (mode === "story") {
      const st = STAGE_BY_ID[stageId] || ALL_STORY_STAGES[0];
      const alreadyCleared = this.state.progress.clearedStages.includes(st.id);
      if (alreadyCleared) {
        if (cat.stamina < 12) throw Error("重复挑战已通关关卡需消耗 12 体力（用灵驭控电脑可快速恢复体力！）");
        cat.stamina -= 12;
      }
      enemy = { name: st.enemy, icon: st.icon, lv: st.lv, element: st.element, hp: st.hp, maxHp: st.hp, atk: st.atk, def: st.def, spd: st.spd, boss: !!st.boss };
      rewardBase = { stageId: st.id, fish: st.fish, gem: st.gem, exp: st.exp, stone: st.boss ? 2 : 0, firstClear: !alreadyCleared };
    } else if (mode === "daily") {
      this.ensureDailyReset();
      const d = DAILY_DUNGEONS.find((x) => x.id === stageId) || DAILY_DUNGEONS[0];
      const used = this.state.progress.dailyCleared?.[d.id] || 0;
      if (used >= DAILY_LIMITS.dailyDungeon) {
        throw Error(`「${d.name}」今日挑战次数已用完（${used}/${DAILY_LIMITS.dailyDungeon}），明天 0 点刷新！`);
      }
      const scale = 1 + Math.max(0, cat.lv - 1) * 0.12;
      enemy = { name: d.enemy, icon: d.iconEnemy, lv: cat.lv, element: "water", hp: Math.round(320 * scale), maxHp: Math.round(320 * scale), atk: Math.round(42 * scale), def: Math.round(16 * scale), spd: 105 };
      rewardBase = { dailyId: d.id, rewardType: d.rewardType, fish: d.rewardType === "fish" ? Math.round(700 * scale) : 150, gem: 45, exp: d.rewardType === "exp" ? Math.round(450 * scale) : 120, stone: d.rewardType === "stone" ? 4 : 0 };
    } else if (mode === "tower") {
      const fl = this.state.progress.towerFloor || 1;
      const scale = Math.pow(1.16, fl - 1);
      const isBoss = fl % 5 === 0;
      const elems = Object.keys(ELEMENTS);
      enemy = {
        name: isBoss ? `通天塔第${fl}层·守关猫王` : `通天塔第${fl}层·幻影守卫`,
        icon: isBoss ? "🦁" : "🗿",
        lv: fl * 2,
        element: elems[fl % elems.length],
        hp: Math.round(280 * scale * (isBoss ? 1.45 : 1)),
        maxHp: Math.round(280 * scale * (isBoss ? 1.45 : 1)),
        atk: Math.round(38 * scale * (isBoss ? 1.2 : 1)),
        def: Math.round(14 * scale),
        spd: 100 + fl,
        boss: isBoss,
      };
      rewardBase = { towerFloor: fl, fish: Math.round(220 * scale), gem: isBoss ? 120 : 35, exp: Math.round(160 * scale), stone: isBoss ? 3 : 1 };
    } else if (mode === "boss") {
      const wb = WORLD_BOSSES.find((b) => b.id === stageId) || WORLD_BOSSES[0];
      enemy = { name: wb.name, icon: wb.icon, lv: 50, element: wb.element, hp: wb.hp, maxHp: wb.hp, atk: wb.atk, def: wb.def, spd: wb.spd, boss: true };
      rewardBase = { bossId: wb.id, fish: 0, gem: 0, exp: 320, stone: 2 };
    } else {
      throw Error("未知副本模式");
    }

    this.activeBattle = {
      mode,
      stageId,
      turn: 1,
      over: false,
      won: false,
      totalDamage: 0,
      player: {
        id: cat.id, name: cat.nickname, element: tpl.element, portrait: tpl.portrait,
        hp: stats.hp, maxHp: stats.hp, mp: 35, maxMp: 100, shield: 0,
        atk: stats.atk, def: stats.def, spd: stats.spd, crit: stats.crit, cdmg: stats.cdmg,
        atkUpTurns: 0,
        skill: tpl.skill, ult: tpl.ult,
      },
      enemy: { ...enemy, defDownTurns: 0, burnTurns: 0, stunned: false },
      rewardBase,
      rewardEarned: null,
      logs: [`⚔️ 战斗开始！${cat.nickname}（${ELEMENTS[tpl.element].icon}${ELEMENTS[tpl.element].name}）迎战 ${enemy.icon}${enemy.name}（${ELEMENTS[enemy.element].icon}${ELEMENTS[enemy.element].name}）`],
    };
    return this.activeBattle;
  }

  battleAction(action = "attack", rng = Math.random) {
    const b = this.activeBattle;
    if (!b || b.over) throw Error("当前没有进行中的战斗");
    const p = b.player;
    const e = b.enemy;

    const elemMult = (attEl, defEl) => {
      if (ELEMENTS[attEl]?.beats === defEl) return attEl === "light" || attEl === "dark" ? 1.25 : 1.30;
      if (ELEMENTS[defEl]?.beats === attEl) return 0.88;
      return 1.0;
    };

    // Player turn
    let chosen = action;
    if (chosen === "auto") {
      chosen = p.mp >= 100 ? "ult" : p.mp >= 35 ? "skill" : "attack";
    }
    if (chosen === "ult" && p.mp < 100) chosen = p.mp >= 35 ? "skill" : "attack";
    if (chosen === "skill" && p.mp < 35) chosen = "attack";

    let mult = 1.0;
    let moveName = "灵爪普攻";
    let extraCrit = 0;
    let effect = "";
    if (chosen === "attack") {
      p.mp = Math.min(100, p.mp + 30);
    } else if (chosen === "skill") {
      p.mp = Math.max(0, p.mp - 35 + (p.id === "ur_lingyu" ? 15 : 0));
      mult = p.skill.mult;
      moveName = p.skill.name;
      effect = p.skill.effect;
    } else if (chosen === "ult") {
      p.mp = 0;
      mult = p.ult.mult;
      moveName = p.ult.name;
      effect = p.ult.effect;
    }

    if (effect === "critBoost") extraCrit = 35;
    const atkEff = p.atk * (p.atkUpTurns > 0 ? 1.22 : 1.0) * (p.id === "ssr_crimson" && p.hp < p.maxHp * 0.5 ? 1.2 : 1.0);
    const defEff = e.def * (e.defDownTurns > 0 ? 0.78 : 1.0);
    const isCrit = rng() * 100 < (p.crit + extraCrit);
    const eMult = elemMult(p.element, e.element);
    let dmg = Math.max(12, Math.round((atkEff * mult * (100 / (100 + defEff * 1.4))) * eMult * (isCrit ? p.cdmg / 100 : 1.0) * (0.94 + rng() * 0.12)));

    e.hp = Math.max(0, e.hp - dmg);
    b.totalDamage += dmg;
    b.logs.push(`🐾 ${p.name} 施展【${moveName}】造成 ${dmg} 伤害${isCrit ? " 💥暴击！" : ""}${eMult > 1 ? " ✨元素克制！" : ""}`);

    if (isCrit && p.id === "ssr_ragdoll") p.mp = Math.min(100, p.mp + 10);
    if (effect === "defDown") { e.defDownTurns = 2; b.logs.push("🛡️ 目标防御降低 2 回合！"); }
    if (effect === "atkUp") { p.atkUpTurns = 2; b.logs.push("🔥 自身攻击提升 2 回合！"); }
    if (effect === "burn") { e.burnTurns = 2; b.logs.push("🔥 目标陷入灼烧状态！"); }
    if (effect === "shield") { const sh = Math.round(p.maxHp * 0.24); p.shield += sh; b.logs.push(`🫧 获得 ${sh} 点护盾！`); }
    if (effect === "heal") { const hl = Math.round(p.maxHp * 0.25); p.hp = Math.min(p.maxHp, p.hp + hl); b.logs.push(`💚 回复 ${hl} 点生命！`); }
    if (effect === "lifesteal") { const hl = Math.round(dmg * 0.28); p.hp = Math.min(p.maxHp, p.hp + hl); b.logs.push(`🌙 吸取 ${hl} 点生命！`); }
    if (effect === "stun" && rng() < 0.5) { e.stunned = true; b.logs.push("⚡ 目标被电击眩晕！"); }

    if (e.burnTurns > 0 && e.hp > 0) {
      const bd = Math.max(10, Math.round(e.maxHp * 0.045));
      e.hp = Math.max(0, e.hp - bd);
      b.totalDamage += bd;
      e.burnTurns--;
      b.logs.push(`🔥 灼烧造成 ${bd} 持续伤害！`);
    }

    // Check victory
    if (e.hp <= 0) {
      return this.finishBattle(true);
    }

    // Enemy turn
    if (e.stunned) {
      e.stunned = false;
      b.logs.push(`💫 ${e.name} 处于眩晕状态，无法行动！`);
    } else {
      const eScale = e.boss && b.turn % 3 === 0 ? 1.38 : 1.0;
      const eEl = elemMult(e.element, p.element);
      let edmg = Math.max(8, Math.round((e.atk * eScale * (100 / (100 + p.def * 1.45))) * eEl * (p.id === "sr_british" ? 0.9 : 1.0) * (0.94 + rng() * 0.12)));
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, edmg);
        p.shield -= absorbed;
        edmg -= absorbed;
      }
      p.hp = Math.max(0, p.hp - edmg);
      p.mp = Math.min(100, p.mp + 15);
      b.logs.push(`${e.icon} ${e.name} ${eScale > 1 ? "狂暴重击" : "反击"}造成 ${edmg} 伤害！`);
    }

    if (p.id === "ur_solaris" && p.hp > 0) {
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.05));
    }
    if (p.atkUpTurns > 0) p.atkUpTurns--;
    if (e.defDownTurns > 0) e.defDownTurns--;
    b.turn++;

    // World Boss ends after 10 turns with damage-based reward even if Boss survives
    if (p.hp <= 0 || (b.mode === "boss" && b.turn > 10)) {
      return this.finishBattle(b.mode === "boss");
    }
    b.logs = b.logs.slice(-14);
    return b;
  }

  finishBattle(won) {
    const b = this.activeBattle;
    b.over = true;
    b.won = won;
    const rb = b.rewardBase;
    let fish = 0, gem = 0, exp = 0, stone = 0, ticket = 0;

    if (b.mode === "boss") {
      const prev = this.state.progress.bestBossDamage[rb.bossId] || 0;
      if (b.totalDamage > prev) this.state.progress.bestBossDamage[rb.bossId] = b.totalDamage;
      fish = Math.round(260 + b.totalDamage * 0.12);
      gem = Math.min(260, Math.round(45 + b.totalDamage * 0.015));
      exp = rb.exp;
      stone = b.totalDamage >= 4000 ? 4 : 2;
      if (b.totalDamage >= 8000) ticket = 1;
      b.logs.push(`🏆 讨伐结算！累计输出 ${b.totalDamage} 伤害！`);
    } else if (won) {
      const firstMult = rb.firstClear ? 1.8 : 1.0;
      fish = Math.round(rb.fish * firstMult);
      gem = Math.round(rb.gem * (rb.firstClear ? 2.0 : 0.4));
      exp = rb.exp;
      stone = rb.stone || 0;
      if (rb.stageId && !this.state.progress.clearedStages.includes(rb.stageId)) {
        this.state.progress.clearedStages.push(rb.stageId);
        if (rb.stageId.endsWith("-4")) ticket = 1;
      }
      if (rb.towerFloor) {
        this.state.progress.towerFloor = rb.towerFloor + 1;
        this.state.progress.bestTower = Math.max(this.state.progress.bestTower || 0, rb.towerFloor);
        if (rb.towerFloor % 5 === 0) ticket = 1;
      }
      if (rb.dailyId) {
        this.state.progress.dailyCleared[rb.dailyId] = (this.state.progress.dailyCleared[rb.dailyId] || 0) + 1;
      }
      b.logs.push(`🎉 胜利！获得 +${fish}🐟 +${gem}💎 +${exp}EXP${stone ? ` +${stone}强化石` : ""}${ticket ? ` +${ticket}🎫` : ""}`);
    } else {
      fish = 35; exp = 40;
      b.logs.push("😿 惜败！获得安慰奖励 +35🐟 +40EXP，强化装备或升阶再来吧！");
    }

    this.state.currencies.fish += fish;
    this.state.currencies.gem += gem;
    this.state.currencies.stones += stone;
    this.state.currencies.tickets += ticket;
    this.addExp(b.player.id, exp);
    this.bumpQuest("q_battle", 1);
    b.rewardEarned = { fish, gem, exp, stone, ticket };
    b.logs = b.logs.slice(-16);
    this.save();
    return b;
  }

  claimQuest(questId) {
    this.ensureDailyReset();
    const q = DAILY_QUESTS.find((x) => x.id === questId);
    if (!q) throw Error("任务不存在");
    if (this.state.progress.questClaimed[questId]) throw Error("已领取过该任务奖励");
    const prog = this.state.progress.questProg[questId] || 0;
    if (prog < q.target) throw Error(`进度未满（${prog}/${q.target}）`);
    this.state.progress.questClaimed[questId] = true;
    this.state.currencies.fish += q.rewardFish;
    this.state.currencies.gem += q.rewardGem;
    this.state.currencies.tickets += q.rewardTicket;
    this.addActivity(q.actPts || 20);
    this.save();
    return {
      message: `领取任务「${q.name}」：+${q.rewardFish}🐟 +${q.rewardGem}💎${q.rewardTicket ? ` +${q.rewardTicket}🎫` : ""}（活跃+${q.actPts || 20}）`,
      snapshot: this.snapshot(),
    };
  }

  claimCheckIn(rng = Math.random) {
    this.ensureDailyReset();
    const today = todayKey();
    if (this.state.progress.lastCheckInDate === today) {
      throw Error("今日已签到，明天再来领连续奖励吧！");
    }
    const nextDay = ((this.state.progress.checkInDay || 0) % 7) + 1;
    const reward = CHECKIN_REWARDS[nextDay - 1];
    this.state.progress.checkInDay = nextDay;
    this.state.progress.lastCheckInDate = today;
    this.state.currencies.fish += reward.fish || 0;
    this.state.currencies.gem += reward.gem || 0;
    this.state.currencies.tickets += reward.tickets || 0;
    this.state.currencies.cores = (this.state.currencies.cores || 0) + (reward.cores || 0);
    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + (reward.stardust || 0);
    this.state.currencies.stones += reward.stones || 0;
    let extraText = "";
    if (reward.ssrBox) {
      const ssrs = CAT_CATALOG.filter((c) => c.rarity === "SSR");
      const pick = ssrs[Math.floor(rng() * ssrs.length)];
      if (!this.state.cats[pick.id]) {
        this.state.cats[pick.id] = {
          id: pick.id, nickname: pick.name, lv: 1, exp: 0, ascension: 0, stars: 0, shards: 0, evo: 0,
          hunger: 95, mood: 95, stamina: 100, hygiene: 95, bond: 20, fatigue: 0,
          trainBonus: { hp: 0, atk: 0, def: 0, spd: 0 }, gear: { weapon: null, armor: null, charm: null },
        };
      } else {
        this.state.cats[pick.id].stars = Math.min(6, (this.state.cats[pick.id].stars || 0) + 1);
      }
      extraText = ` 并获得 SSR 灵猫【${pick.name}】！`;
    }
    this.addActivity(15);
    this.save();
    return { message: `📅 第 ${nextDay} 天签到成功：${reward.label}${extraText}`, snapshot: this.snapshot() };
  }

  claimActivityChest(pts) {
    this.ensureDailyReset();
    const chest = ACTIVITY_CHESTS.find((c) => c.pts === Number(pts));
    if (!chest) throw Error("宝箱不存在");
    if (this.state.progress.activityClaimed?.[chest.pts]) throw Error("今日已领取该活跃宝箱");
    if ((this.state.progress.dailyActivity || 0) < chest.pts) {
      throw Error(`今日活跃度不足（${this.state.progress.dailyActivity || 0}/${chest.pts}）`);
    }
    this.state.progress.activityClaimed[chest.pts] = true;
    this.state.currencies.fish += chest.fish;
    this.state.currencies.gem += chest.gem;
    this.state.currencies.cores = (this.state.currencies.cores || 0) + chest.cores;
    this.state.currencies.tickets += chest.tickets;
    this.save();
    return { message: `🎁 开启 ${chest.label}宝箱：+${chest.fish}🐟 +${chest.gem}💎${chest.cores ? ` +${chest.cores}🔮` : ""}${chest.tickets ? ` +${chest.tickets}🎫` : ""}`, snapshot: this.snapshot() };
  }

  buyStardustItem(itemId, rng = Math.random) {
    const it = STARDUST_SHOP.find((x) => x.id === itemId);
    if (!it) throw Error("星尘商品不存在");
    if ((this.state.currencies.stardust || 0) < it.cost) throw Error(`星尘币不足（需要 ${it.cost} 🌟）`);
    this.state.currencies.stardust -= it.cost;
    let extra = "";
    if (itemId === "sd_ticket") this.state.currencies.tickets += 1;
    else if (itemId === "sd_cores") this.state.currencies.cores = (this.state.currencies.cores || 0) + 3;
    else if (itemId === "sd_stones") this.state.currencies.stones += 5;
    else if (itemId === "sd_ssr") {
      const ssrs = CAT_CATALOG.filter((c) => c.rarity === "SSR");
      const pick = ssrs[Math.floor(rng() * ssrs.length)];
      if (!this.state.cats[pick.id]) {
        this.state.cats[pick.id] = {
          id: pick.id, nickname: pick.name, lv: 1, exp: 0, ascension: 0, stars: 0, shards: 0, evo: 0,
          hunger: 95, mood: 95, stamina: 100, hygiene: 95, bond: 20, fatigue: 0,
          trainBonus: { hp: 0, atk: 0, def: 0, spd: 0 }, gear: { weapon: null, armor: null, charm: null },
        };
      } else {
        this.state.cats[pick.id].stars = Math.min(6, (this.state.cats[pick.id].stars || 0) + 1);
      }
      extra = ` → 获得 SSR【${pick.name}】！`;
    }
    this.save();
    return { message: `🌟 兑换成功：${it.name}${extra}`, snapshot: this.snapshot() };
  }

  redeemCode(rawCode) {
    const v = verifyGiftCode(rawCode);
    if (!v.ok) throw Error(v.error || "无效礼包码");
    const used = this.state.progress.redeemedCodes || [];
    if (used.includes(v.id)) throw Error("该礼包码已经兑换过了！");
    used.push(v.id);
    this.state.progress.redeemedCodes = used;
    this.state.currencies.fish += v.fish || 0;
    this.state.currencies.gem += v.gem || 0;
    this.state.currencies.tickets += v.tickets || 0;
    this.state.currencies.cores = (this.state.currencies.cores || 0) + (v.cores || 0);
    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + (v.stardust || 0);
    this.save();
    return {
      message: `🎁 兑换「${v.name}」成功：+${v.fish}🐟 +${v.gem}💎 +${v.tickets}🎫 +${v.cores}🔮 +${v.stardust}🌟`,
      snapshot: this.snapshot(),
    };
  }

  voiceJobBonusPct() {
    const total = this.state.progress.totalVoiceCount || 0;
    let pct = 0;
    for (const m of VOICE_MILESTONES) {
      if (total >= m.count) pct = m.jobBonusPct;
    }
    return pct;
  }

  claimVoiceMilestone(count) {
    const m = VOICE_MILESTONES.find((x) => x.count === Number(count));
    if (!m) throw Error("里程碑不存在");
    if (this.state.progress.milestonesClaimed?.[m.count]) throw Error("已领取过该里程碑奖励");
    const total = this.state.progress.totalVoiceCount || 0;
    if (total < m.count) throw Error(`累计使用灵驭指令不足（${total}/${m.count}）`);
    this.state.progress.milestonesClaimed[m.count] = true;
    this.state.currencies.fish += m.rewardFish;
    this.state.currencies.gem += m.rewardGem;
    this.state.currencies.tickets += m.rewardTickets;
    this.state.currencies.cores = (this.state.currencies.cores || 0) + m.rewardCores;
    this.save();
    return {
      message: `🏆 领取灵驭里程碑【${m.title}】：+${m.rewardFish}🐟 +${m.rewardGem}💎 +${m.rewardTickets}🎫 +${m.rewardCores}🔮（打工收益永久 +${m.jobBonusPct}%！）`,
      snapshot: this.snapshot(),
    };
  }

  onLingyuVoiceUsed(zeroToken = false, rng = Math.random) {
    this.ensureDailyReset();
    this.state.progress.dailyVoiceCount = (this.state.progress.dailyVoiceCount || 0) + 1;
    this.state.progress.totalVoiceCount = (this.state.progress.totalVoiceCount || 0) + 1;
    const cnt = this.state.progress.dailyVoiceCount;
    // Anti-inflation soft cap: 1-30 = 100%, 31-60 = 50%, 61+ = 20%
    const decay = cnt <= 30 ? 1.0 : cnt <= 60 ? 0.5 : 0.2;
    const trainerBoost = 1 + ((this.state.trainerLv || 1) - 1) * 0.02;
    const fishGain = Math.max(2, Math.round((zeroToken ? 26 : 16) * decay * trainerBoost));
    const gemGain = Math.max(1, Math.round((zeroToken ? 8 : 5) * decay));
    const spiritGain = Math.max(2, Math.round((zeroToken ? 22 : 14) * decay));
    const expGain = Math.max(5, Math.round((zeroToken ? 45 : 25) * decay));

    this.state.currencies.fish += fishGain;
    this.state.currencies.gem += gemGain;
    this.state.currencies.spirit = (this.state.currencies.spirit || 0) + spiritGain;

    let bonusDrop = "";
    if (zeroToken && cnt <= 30 && rng() < 0.15) {
      if (rng() < 0.5) {
        this.state.currencies.cores = (this.state.currencies.cores || 0) + 1;
        bonusDrop = " +1🔮灵核";
      } else {
        this.state.currencies.stones += 1;
        bonusDrop = " +1💠强化石";
      }
    }

    // Core Software Synergy: each real Lingyu command restores +5 stamina & speeds up active jobs by 15s!
    const cat = this.state.cats[this.state.activeCatId];
    if (cat) {
      cat.bond = Math.min(999, (cat.bond || 0) + 2);
      cat.mood = clamp(cat.mood + 2, 0, 100);
      cat.stamina = clamp(cat.stamina + 5, 0, 100);
      this.addExp(cat.id, expGain);
    }
    for (const j of this.state.jobs || []) {
      j.endAt = Math.max(Date.now(), j.endAt - 15000);
    }
    // Trigger Cyber-Cat Taskbar Hero OVERCLOCK (×2.0+ DPS & guaranteed crits!)
    if (this.state.roguelike) {
      const rBonus = computeRuneBonuses(this.state.roguelike.runes);
      const ocMs = (8 + (rBonus.ocSec || 0)) * 1000;
      this.state.roguelike.overclockUntil = Math.max(Date.now() + ocMs, this.state.roguelike.overclockUntil || 0);
    }
    this.bumpQuest("q_voice", 1);
    if (cnt <= 12) this.addActivity(4);
    this.save();
    return { fishGain, gemGain, spiritGain, expGain, bonusDrop };
  }

  // --- Cyber-Cat Taskbar Hero (v3.2.0: 7x12 Stages, Chests, 8-Tier Gear & 6 Hero Classes) ---
  roguelikeWaveClear(opts = {}) {
    this.ensureDailyReset();
    const res = resolveStageClear(this, opts);
    this.save();
    return { ...res, snapshot: this.snapshot() };
  }

  roguelikeSelectStage(chapter, stage, playMode = "stage") {
    const rl = this.state.roguelike;
    if (playMode === "endless") {
      rl.playMode = "endless";
      this.save();
      return { message: `♾️ 已进入【无尽深渊】第 ${rl.endlessWave || 1} 层！`, snapshot: this.snapshot() };
    }
    const ch = Math.max(1, Math.min(7, parseInt(chapter, 10) || 1));
    const st = Math.max(1, Math.min(12, parseInt(stage, 10) || 1));
    const idx = stageIndex(ch, st);
    if (idx > (rl.maxStageIdx || 1)) {
      throw Error(`关卡 ${ch}-${st} 尚未解锁！请先通关前置关卡。`);
    }
    rl.playMode = "stage";
    rl.chapter = ch;
    rl.stage = st;
    const chObj = CHAPTERS[ch - 1];
    this.save();
    return { message: `${chObj.icon} 已切换至【第${ch}章 ${chObj.name} · ${ch}-${st}】`, snapshot: this.snapshot() };
  }

  roguelikeToggleAutoAdvance(enabled) {
    const rl = this.state.roguelike;
    rl.autoAdvance = typeof enabled === "boolean" ? enabled : !rl.autoAdvance;
    this.save();
    return {
      message: rl.autoAdvance ? "🚀 已开启【自动推关】：通关后自动进入下一关" : "🔁 已开启【循环刷当前关】：专心刷宝箱与装备",
      snapshot: this.snapshot(),
    };
  }

  roguelikeOpenChest(tierId, count = 1, rng = Math.random) {
    const rl = this.state.roguelike;
    const avail = rl.chests?.[tierId] || 0;
    const n = Math.max(1, Math.min(10, Math.min(avail || 1, parseInt(count, 10) || 1)));
    const items = [];
    let tierName = "";
    let ovDust = 0;
    let ovFish = 0;
    for (let i = 0; i < n; i++) {
      const r = openTreasureChest(rl, tierId, rng);
      tierName = r.tier.name;
      items.push(r.item);
      ovDust += r.overflowDust || 0;
      ovFish += r.overflowFish || 0;
    }
    if (ovDust > 0) this.state.currencies.stardust = (this.state.currencies.stardust || 0) + ovDust;
    if (ovFish > 0) this.state.currencies.fish += ovFish;
    const best = [...items].sort((a, b) => (b.rarityIdx || 0) - (a.rarityIdx || 0))[0];
    this.save();
    const ovTxt = ovDust > 0 ? `（满包低阶自动折算 +${ovDust}🌟 +${ovFish}🐟）` : "";
    return {
      items,
      overflowDust: ovDust,
      message: `🎁 开启 ${n} 个「${tierName}」→ 最高获得 [${best.rarityName}] ${best.name} (iLv.${best.ilv})！${ovTxt}`,
      snapshot: this.snapshot(),
    };
  }

  roguelikeEquipHeroGear(heroId, gearUid) {
    const rl = this.state.roguelike;
    const hero = rl.heroes?.[heroId];
    if (!hero) throw Error("该职业尚未解锁");
    const gear = (rl.lootBag || []).find((g) => g.uid === gearUid);
    if (!gear) throw Error("背包中未找到该装备");
    const slot = normalizeSlot(gear.slot);
    gear.slot = slot;
    // Unequip from any other hero if already worn
    for (const h of Object.values(rl.heroes)) {
      if (h.gear?.[slot] === gearUid) h.gear[slot] = null;
    }
    hero.gear = { ...emptyHeroGear(), ...(hero.gear || {}) };
    hero.gear[slot] = gearUid;
    const tpl = HERO_CLASSES.find((x) => x.id === heroId);
    this.save();
    return { message: `⚔️ ${tpl?.name || heroId} 穿戴了 [${gear.rarityName}] ${gear.name}！`, snapshot: this.snapshot() };
  }

  roguelikeUnequipHeroGear(gearUid) {
    const rl = this.state.roguelike;
    let removed = false;
    for (const h of Object.values(rl.heroes || {})) {
      for (const [slot, uid] of Object.entries(h.gear || {})) {
        if (uid === gearUid) {
          h.gear[slot] = null;
          removed = true;
        }
      }
    }
    if (!removed) throw Error("该装备当前未被穿戴");
    this.save();
    return { message: "🔓 已卸下该装备至背包", snapshot: this.snapshot() };
  }

  roguelikeAutoEquipSquad() {
    const rl = this.state.roguelike;
    let total = 0;
    for (const hid of rl.squadHeroIds || []) {
      const r = autoEquipHero(rl, hid);
      total += r.changed || 0;
    }
    this.save();
    return {
      message: total > 0 ? `⚡ 已为任务栏 3 人小队一键换上全身最强 ${total} 件装备！` : "⚡ 全队已穿戴当前最优 7 部位神装！",
      snapshot: this.snapshot(),
    };
  }

  roguelikeDismantleSingle(gearUid) {
    const rl = this.state.roguelike;
    const idx = (rl.lootBag || []).findIndex((g) => g.uid === gearUid);
    if (idx < 0) throw Error("未找到该装备");
    const g = rl.lootBag[idx];
    if (g.locked) throw Error("该装备已锁定，请先解锁再分解");
    for (const h of Object.values(rl.heroes || {})) {
      if (Object.values(h.gear || {}).includes(gearUid)) throw Error("该装备正在穿戴中，无法分解");
    }
    const rBonus = computeRuneBonuses(rl.runes);
    const rObj = EQUIP_RARITIES[g.rarityIdx || 0] || EQUIP_RARITIES[0];
    const dustGain = Math.round(rObj.dust * (1 + (rBonus.dustPct || 0) / 100) * (1 + (g.plus || 0) * 0.2));
    const fishGain = Math.round(rObj.dust * 1.5);
    rl.lootBag.splice(idx, 1);
    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + dustGain;
    this.state.currencies.fish += fishGain;
    this.save();
    return { message: `♻️ 分解 [${g.rarityName}] ${g.name}：+${dustGain}🌟星尘 +${fishGain}🐟小鱼干`, snapshot: this.snapshot() };
  }

  roguelikeEnhanceGear(gearUid) {
    const res = enhanceHeroGear(this, gearUid);
    this.save();
    return { ...res, snapshot: this.snapshot() };
  }

  roguelikeReforgeGear(gearUid, rng = Math.random) {
    const res = reforgeHeroGear(this, gearUid, rng);
    this.save();
    return { ...res, snapshot: this.snapshot() };
  }

  roguelikeToggleLockGear(gearUid) {
    const g = (this.state.roguelike.lootBag || []).find((x) => x.uid === gearUid);
    if (!g) throw Error("未找到该装备");
    g.locked = !g.locked;
    this.save();
    return { message: g.locked ? `🔒 已锁定 [${g.rarityName}] ${g.name}（防误分解）` : `🔓 已解锁 [${g.rarityName}] ${g.name}`, snapshot: this.snapshot() };
  }

  roguelikeAutoEquip(heroId) {
    const res = autoEquipHero(this.state.roguelike, heroId);
    this.save();
    return { ...res, snapshot: this.snapshot() };
  }

  roguelikeDismantleLow(maxRarityIdx = 2) {
    const rl = this.state.roguelike;
    const equipped = new Set();
    for (const h of Object.values(rl.heroes || {})) {
      for (const uid of Object.values(h.gear || {})) {
        if (uid) equipped.add(uid);
      }
    }
    const rBonus = computeRuneBonuses(rl.runes);
    const dustMult = 1 + (rBonus.dustPct || 0) / 100;
    const rarityOrder = EQUIP_RARITIES.map((r) => r.id);
    const keep = [];
    let count = 0;
    let dustGain = 0;
    let fishGain = 0;
    for (const g of rl.lootBag || []) {
      const rIdx = rarityOrder.indexOf(g.rarity || g.rarityId);
      if (!equipped.has(g.uid) && !g.locked && rIdx >= 0 && rIdx <= maxRarityIdx) {
        const rObj = EQUIP_RARITIES[rIdx];
        count++;
        dustGain += Math.round(rObj.dust * dustMult);
        fishGain += Math.round(rObj.dust * 1.5);
      } else {
        keep.push(g);
      }
    }
    if (count === 0) throw Error("没有可分解的未穿戴且未锁定低阶装备");
    rl.lootBag = keep;
    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + dustGain;
    this.state.currencies.fish += fishGain;
    this.save();
    return { message: `♻️ 一键分解 ${count} 件低阶装备：+${dustGain}🌟星尘 +${fishGain}🐟小鱼干`, snapshot: this.snapshot() };
  }

  roguelikeSetHeroSquad(heroIds) {
    const rl = this.state.roguelike;
    if (!Array.isArray(heroIds) || !heroIds.length) throw Error("请至少选择 1 名猫猫英雄出战");
    const valid = [...new Set(heroIds)].filter((id) => rl.heroes?.[id]).slice(0, 3);
    if (!valid.length) throw Error("未找到已解锁的猫猫英雄");
    rl.squadHeroIds = valid;
    this.save();
    return { message: `⚔️ 已更新任务栏出战阵容（${valid.length}/3 职业）`, snapshot: this.snapshot() };
  }

  roguelikeSelectMap(mapId, playMode = "stage") {
    return this.roguelikeSelectStage(this.state.roguelike.chapter || 1, this.state.roguelike.stage || 1, playMode === "endless" ? "endless" : "stage");
  }

  roguelikePickRelic(relicId) {
    const rl = this.state.roguelike;
    if (!Array.isArray(rl.pendingChoice) || !rl.pendingChoice.includes(relicId)) {
      throw Error("当前没有可选的该赛博遗物");
    }
    const rel = ROGUE_RELICS.find((x) => x.id === relicId);
    rl.relics = [...(rl.relics || []), relicId].slice(0, 12);
    rl.pendingChoice = null;
    this.save();
    return { message: `⚡ 获得赛博遗物【${rel.icon}${rel.name}】：${rel.desc}`, snapshot: this.snapshot() };
  }

  roguelikeSetSquad(catIds) {
    return this.roguelikeSetHeroSquad(catIds);
  }

  roguelikeUpgradeRune(runeId, count = 1) {
    const rune = RUNE_TREE.find((r) => r.id === runeId);
    if (!rune) throw Error("符文节点不存在");
    const rl = this.state.roguelike;
    if (!isRuneUnlocked(rl.runes, runeId)) {
      const reqNames = (rune.requires || []).map((id) => RUNE_TREE.find((x) => x.id === id)?.name || id).join(" 与 ");
      throw Error(`需先点亮前置节点「${reqNames}」才能激活【${rune.name}】`);
    }
    const n = Math.max(1, Math.min(rune.maxLv, parseInt(count, 10) || 1));
    let upgraded = 0;
    for (let i = 0; i < n; i++) {
      const lv = rl.runes[runeId] || 0;
      if (lv >= rune.maxLv) break;
      const cost = runeCost(rune, lv);
      if ((rl.chips || 0) < cost) {
        if (upgraded === 0) throw Error(`赛博芯片不足（需要 ${cost} 🧩）`);
        break;
      }
      rl.chips -= cost;
      rl.runes[runeId] = lv + 1;
      upgraded++;
    }
    if (upgraded === 0) throw Error(`「${rune.name}」已满级 Lv.${rune.maxLv}`);
    this.save();
    return { message: `✨ 「${rune.name}」连升 ${upgraded} 级 → Lv.${rl.runes[runeId]}/${rune.maxLv}！`, snapshot: this.snapshot() };
  }

  roguelikeApplyRecommendedBuild(buildKey) {
    const ORDERS = {
      crit: { name: "推关暴击流", order: ["rune_atk", "rune_crit", "rune_spd", "rune_cdmg", "rune_boss", "key_tyrant", "cap_orbital", "rune_hp", "rune_def", "rune_ult"] },
      loot: { name: "挂机刷箱流", order: ["rune_chest", "rune_ilv", "rune_dust", "rune_upgrade", "rune_affix", "key_hunter", "cap_celestial", "rune_atk", "rune_fish"] },
      econ: { name: "灵驭经济流", order: ["rune_fish", "rune_chip", "rune_offline", "rune_oc_pow", "rune_oc_dur", "key_resonance", "cap_singularity", "rune_gem", "rune_atk"] },
    };
    const spec = ORDERS[buildKey];
    if (!spec) throw Error("未知推荐流派");
    this.roguelikeResetRunes();
    const rl = this.state.roguelike;
    // First unlock 1 level along the priority chain, then invest remaining chips evenly
    for (const id of spec.order) {
      const r = RUNE_TREE.find((x) => x.id === id);
      if (!r || !isRuneUnlocked(rl.runes, id)) continue;
      const c = runeCost(r, rl.runes[id] || 0);
      if (rl.chips >= c) { rl.chips -= c; rl.runes[id] = (rl.runes[id] || 0) + 1; }
    }
    let spent = true;
    while (spent) {
      spent = false;
      for (const id of spec.order) {
        const r = RUNE_TREE.find((x) => x.id === id);
        if (!r || !isRuneUnlocked(rl.runes, id)) continue;
        const lv = rl.runes[id] || 0;
        if (lv >= r.maxLv) continue;
        const c = runeCost(r, lv);
        if (rl.chips >= c) { rl.chips -= c; rl.runes[id] = lv + 1; spent = true; }
      }
    }
    this.save();
    return { message: `🌟 已一键套用官方【${spec.name}】星图加点！`, snapshot: this.snapshot() };
  }

  roguelikeToggleSpeed() {
    const rl = this.state.roguelike;
    rl.battleSpeed = rl.battleSpeed === 2 ? 1 : 2;
    this.save();
    return { message: rl.battleSpeed === 2 ? "⏩ 已开启 2× 疾速挂机模式！" : "▶️ 已恢复 1× 标准战斗节奏", snapshot: this.snapshot() };
  }

  roguelikeResetRunes() {
    const rl = this.state.roguelike;
    let refund = 0;
    for (const r of RUNE_TREE) {
      const lv = rl.runes[r.id] || 0;
      const start = r.id === "rune_origin" ? 1 : 0;
      for (let i = start; i < lv; i++) refund += runeCost(r, i);
    }
    rl.runes = { rune_origin: 1 };
    rl.chips = (rl.chips || 0) + refund;
    this.save();
    return { message: `♻️ 星图免费洗点成功！已全额返还 ${refund} 🧩 赛博芯片`, snapshot: this.snapshot() };
  }

  roguelikeSavePreset(slot) {
    const rl = this.state.roguelike;
    if (!["A", "B", "C"].includes(slot)) throw Error("无效构筑方案");
    rl.runePresets = rl.runePresets || {};
    const curName = rl.runePresets[slot]?.name || `方案${slot}`;
    rl.runePresets[slot] = { name: curName, runes: { ...(rl.runes || { rune_origin: 1 }) } };
    this.save();
    return { message: `💾 已将当前星图保存至【方案 ${slot} · ${curName}】`, snapshot: this.snapshot() };
  }

  roguelikeLoadPreset(slot) {
    const rl = this.state.roguelike;
    const preset = rl.runePresets?.[slot];
    if (!preset || !preset.runes) throw Error(`方案 ${slot} 尚未保存过星图配置`);
    // Refund current runes first
    let totalPool = rl.chips || 0;
    for (const r of RUNE_TREE) {
      const lv = rl.runes[r.id] || 0;
      const start = r.id === "rune_origin" ? 1 : 0;
      for (let i = start; i < lv; i++) totalPool += runeCost(r, i);
    }
    // Allocate target preset greedily within totalPool
    const nextRunes = { rune_origin: 1 };
    for (const r of RUNE_TREE) {
      const targetLv = Math.min(r.maxLv, preset.runes[r.id] || 0);
      const start = r.id === "rune_origin" ? 1 : 0;
      for (let i = start; i < targetLv; i++) {
        const c = runeCost(r, i);
        if (totalPool >= c) {
          totalPool -= c;
          nextRunes[r.id] = i + 1;
        }
      }
    }
    rl.runes = nextRunes;
    rl.chips = totalPool;
    this.save();
    return { message: `⚡ 已一键切换至星图构筑【方案 ${slot} · ${preset.name}】！`, snapshot: this.snapshot() };
  }

  roguelikeClaimAchievement(achId) {
    const rl = this.state.roguelike;
    const ach = RL_ACHIEVEMENTS.find((a) => a.id === achId);
    if (!ach) throw Error("成就不存在");
    rl.achievementsClaimed = rl.achievementsClaimed || {};
    if (rl.achievementsClaimed[achId]) throw Error("该成就奖励已领取");
    if (!ach.check(rl)) throw Error(`尚未达成「${ach.name}」条件`);
    rl.achievementsClaimed[achId] = true;
    this.state.currencies.gem += ach.gem;
    rl.chips = (rl.chips || 0) + ach.chips;
    this.save();
    return { message: `🏆 领取成就【${ach.name}】：+${ach.gem}💎 +${ach.chips}🧩！`, snapshot: this.snapshot() };
  }

  roguelikeToggleSound() {
    const rl = this.state.roguelike;
    rl.soundEnabled = rl.soundEnabled === false;
    this.save();
    return { message: rl.soundEnabled ? "🔊 赛博战斗音效已开启" : "🔇 赛博战斗音效已静音", snapshot: this.snapshot() };
  }

  roguelikeToggleBgm() {
    const rl = this.state.roguelike;
    rl.bgmEnabled = rl.bgmEnabled === false;
    this.save();
    return { message: rl.bgmEnabled ? "🎵 赛博猫域背景音乐已开启" : "🔇 背景音乐已关闭", snapshot: this.snapshot() };
  }

  roguelikeTriggerMiniOverclock() {
    const rl = this.state.roguelike;
    const rBonus = computeRuneBonuses(rl.runes);
    if (rBonus.aoeLightning > 0) {
      rl.overclockUntil = Math.max(Date.now() + 3000, rl.overclockUntil || 0);
      this.save();
    }
    return this.snapshot();
  }

  roguelikeResetRun() {
    const rl = this.state.roguelike;
    const prog = Math.max(rl.maxStageIdx || 1, rl.endlessWave || 1);
    const bonusChips = Math.max(12, Math.floor(prog * 3.5));
    rl.chips = (rl.chips || 0) + bonusChips;
    rl.endlessWave = 1;
    rl.relics = [];
    rl.pendingChoice = null;
    this.save();
    return { message: `🔄 已结算转生奖励 +${bonusChips} 🧩 赛博芯片（已解锁关卡与装备永久保留）！`, snapshot: this.snapshot() };
  }

  roguelikeClaimOffline(now = Date.now()) {
    const rl = this.state.roguelike;
    const mins = Math.min(720, Math.floor((now - (rl.lastOfflineAt || now)) / 60000));
    if (mins < 2) throw Error("离线不足 2 分钟，再挂一会儿来收菜吧~");
    const rBonus = computeRuneBonuses(rl.runes);
    const eff = 1 + (rBonus.offlinePct || 0) / 100;
    const prog = Math.max(1, rl.maxStageIdx || 1);
    const wavesEst = Math.max(1, Math.floor(mins * 0.45 * eff));
    const fish = Math.round(wavesEst * (20 + prog * 3.2));
    const chips = Math.round(wavesEst * (5 + prog * 0.65));
    const dust = Math.round(wavesEst * 3.5);
    this.state.currencies.fish += fish;
    this.state.currencies.stardust = (this.state.currencies.stardust || 0) + dust;
    rl.chips = (rl.chips || 0) + chips;
    rl.lastOfflineAt = now;
    this.save();
    return { message: `🌙 领取 ${mins} 分钟离线挂机收益：+${fish}🐟 +${chips}🧩 +${dust}🌟`, snapshot: this.snapshot() };
  }

  roguelikeSetOverlayMode(mode) {
    this.state.roguelike.overlayMode = mode === "single" ? "single" : "taskbar";
    this.save();
    return this.snapshot();
  }

  snapshot() {
    this.ensureDailyReset();
    const cats = Object.values(this.state.cats).map((c) => {
      const tpl = CAT_BY_ID[c.id];
      const stats = this.computeCatStats(c.id);
      return {
        ...c,
        ascension: c.ascension || 0,
        maxLv: (ASCENSION_GATES[c.ascension || 0] || ASCENSION_GATES[0]).maxLv,
        ascGate: ASCENSION_GATES[c.ascension || 0] || ASCENSION_GATES[0],
        name: tpl.name,
        rarity: tpl.rarity,
        element: tpl.element,
        portrait: tpl.portrait,
        fur: tpl.fur, belly: tpl.belly, ear: tpl.ear, eye: tpl.eye, collar: tpl.collar,
        skill: tpl.skill, ult: tpl.ult, passive: tpl.passive,
        expNext: expForNextLevel(c.lv),
        stats,
      };
    });
    const activeCat = cats.find((c) => c.id === this.state.activeCatId) || cats[0];
    const now = Date.now();
    const activeJobs = this.state.jobs.map((j) => ({
      ...j,
      job: JOB_BY_ID[j.jobId],
      catName: this.state.cats[j.catId]?.nickname || j.catId,
      remainingSec: Math.max(0, Math.ceil((j.endAt - now) / 1000)),
      done: now >= j.endAt,
    }));
    const gears = this.state.gears.map((g) => ({
      ...g,
      template: GEAR_BY_ID[g.templateId],
      stats: this.gearStats(g),
      equippedBy: Object.values(this.state.cats).find((c) => Object.values(c.gear || {}).includes(g.uid))?.id || null,
    }));
    const quests = DAILY_QUESTS.map((q) => ({
      ...q,
      progress: Math.min(q.target, this.state.progress.questProg[q.id] || 0),
      claimed: !!this.state.progress.questClaimed[q.id],
    }));

    return {
      desktopVisible: this.state.desktopVisible !== false,
      trainerLv: this.state.trainerLv || 1,
      trainerExp: this.state.trainerExp || 0,
      trainerExpNext: trainerExpForNext(this.state.trainerLv || 1),
      activeCatId: activeCat?.id,
      activeCat,
      cats,
      currencies: this.state.currencies,
      pity: this.state.pity,
      inventory: this.state.inventory,
      gears,
      activeJobs,
      progress: this.state.progress,
      dailyLimits: DAILY_LIMITS,
      voiceJobBonusPct: this.voiceJobBonusPct(),
      milestones: VOICE_MILESTONES.map((m) => ({
        ...m,
        unlocked: (this.state.progress.totalVoiceCount || 0) >= m.count,
        claimed: !!this.state.progress.milestonesClaimed?.[m.count],
      })),
      checkedInToday: this.state.progress.lastCheckInDate === todayKey(),
      synergies: SYNERGIES.map((s) => ({ ...s, unlocked: this.activeSynergies().some((a) => a.id === s.id) })),
      quests,
      battle: this.activeBattle,
      roguelike: {
        ...this.state.roguelike,
        squad: computeSquadStats(this),
        chapters: CHAPTERS,
        chestTiers: CHEST_TIERS,
        equipRarities: EQUIP_RARITIES,
        gearSlots: GEAR_SLOTS,
        heroList: HERO_CLASSES.map((tpl) => {
          const inst = this.state.roguelike.heroes?.[tpl.id] || null;
          const activeCatPower = this.computeCatStats(this.state.activeCatId)?.power || 300;
          const sanctuaryBoost = 1 + Math.min(2.5, activeCatPower / 2500);
          return {
            ...tpl,
            unlocked: !!inst,
            inSquad: (this.state.roguelike.squadHeroIds || []).includes(tpl.id),
            lv: inst?.lv || 1,
            exp: inst?.exp || 0,
            expNext: heroExpNext(inst?.lv || 1),
            gear: { ...emptyHeroGear(), ...(inst?.gear || {}) },
            stats: inst ? computeHeroStats(this.state.roguelike, tpl.id, sanctuaryBoost) : { ...tpl.base, power: Math.round(tpl.base.hp * 0.25 + tpl.base.atk * 5 + tpl.base.def * 3) },
          };
        }),
        lootBag: (this.state.roguelike.lootBag || []).map((g) => ({ ...g, score: gearScore(g) })),
        runeBonuses: computeRuneBonuses(this.state.roguelike.runes),
        pendingRelicObjs: (this.state.roguelike.pendingChoice || []).map((id) => ROGUE_RELICS.find((r) => r.id === id)).filter(Boolean),
        relicObjs: (this.state.roguelike.relics || []).map((id) => ROGUE_RELICS.find((r) => r.id === id)).filter(Boolean),
        runeNodes: RUNE_TREE.map((r) => ({
          ...r,
          lv: this.state.roguelike.runes?.[r.id] || 0,
          unlocked: isRuneUnlocked(this.state.roguelike.runes, r.id),
          nextCost: runeCost(r, this.state.roguelike.runes?.[r.id] || 0),
        })),
        achievements: RL_ACHIEVEMENTS.map((a) => ({
          id: a.id, name: a.name, desc: a.desc, gem: a.gem, chips: a.chips,
          unlocked: a.check(this.state.roguelike),
          claimed: !!this.state.roguelike.achievementsClaimed?.[a.id],
        })),
      },
      catalog: {
        elements: ELEMENTS,
        rarities: RARITIES,
        evolutions: EVOLUTIONS,
        ascensionGates: ASCENSION_GATES,
        checkInRewards: CHECKIN_REWARDS,
        activityChests: ACTIVITY_CHESTS,
        stardustShop: STARDUST_SHOP,
        cats: CAT_CATALOG,
        shop: SHOP_ITEMS,
        jobs: JOBS,
        chapters: STORY_CHAPTERS,
        dailyDungeons: DAILY_DUNGEONS,
        worldBosses: WORLD_BOSSES,
      },
    };
  }
}

module.exports = {
  CatSanctuary,
  parsePetVoiceCommand,
  expForNextLevel,
};
