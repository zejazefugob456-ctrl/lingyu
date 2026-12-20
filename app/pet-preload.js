// SPDX-License-Identifier: GPL-3.0-only
const { contextBridge, ipcRenderer: ipc } = require("electron");

const ALLOWED_INVOKE = [
  "pet:state",
  "pet:selectCat",
  "pet:care",
  "pet:buyItem",
  "pet:pullGacha",
  "pet:equipGear",
  "pet:enhanceGear",
  "pet:startJob",
  "pet:claimJobs",
  "pet:startBattle",
  "pet:battleAction",
  "pet:claimQuest",
  "pet:ascendCat",
  "pet:claimCheckIn",
  "pet:claimActivity",
  "pet:buyStardust",
  "pet:redeemCode",
  "pet:claimMilestone",
  "pet:rlWaveClear",
  "pet:rlSelectMap",
  "pet:rlSelectStage",
  "pet:rlToggleAuto",
  "pet:rlOpenChest",
  "pet:rlEquipHeroGear",
  "pet:rlUnequipHeroGear",
  "pet:rlEnhanceGear",
  "pet:rlReforgeGear",
  "pet:rlToggleLockGear",
  "pet:rlAutoEquip",
  "pet:rlAutoEquipSquad",
  "pet:rlDismantleSingle",
  "pet:rlDismantleLow",
  "pet:rlSetHeroSquad",
  "pet:rlPickRelic",
  "pet:rlSetSquad",
  "pet:rlUpgradeRune",
  "pet:rlResetRunes",
  "pet:rlSavePreset",
  "pet:rlLoadPreset",
  "pet:rlApplyBuild",
  "pet:rlToggleSpeed",
  "pet:rlClaimAchievement",
  "pet:rlToggleSound",
  "pet:rlToggleBgm",
  "pet:rlMiniOverclock",
  "pet:rlResetRun",
  "pet:rlClaimOffline",
  "pet:rlSetMode",
  "pet:toggleDesktop",
  "pet:openSanctuary",
  "pet:closeSanctuary",
  "pet:openRunes",
  "pet:closeRunes",
];

contextBridge.exposeInMainWorld("pet", {
  invoke: (ch, ...args) => {
    if (ALLOWED_INVOKE.includes(ch)) return ipc.invoke(ch, ...args);
  },
  send: (ch, ...args) => {
    if (["pet:dragMove"].includes(ch)) ipc.send(ch, ...args);
  },
  on: (ch, fn) => {
    if (["pet:update", "pet:cheer", "pet:tab"].includes(ch)) {
      ipc.on(ch, (_, ...args) => fn(...args));
    }
  },
});
