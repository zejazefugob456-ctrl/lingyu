const { contextBridge, ipcRenderer: ipc } = require("electron");
contextBridge.exposeInMainWorld("sky", {
  on: (name, fn) => {
    if (["ui", "mark", "clear"].includes(name))
      ipc.on(name, (_, ...args) => fn(...args));
  },
  send: (name, ...args) => {
    if (
      [
        "resize",
        "stop",
        "hide",
        "result",
        "audio",
        "command",
        "next",
        "warm",
      ].includes(name)
    )
      ipc.send(name, ...args);
  },
  invoke: (name, ...args) => {
    if (
      [
        "voice",
        "settings",
        "set",
        "connect",
        "models",
        "permissions",
        "testAccess",
        "shortcut",
        "startAtLogin",
        "checkUpdates",
        "restartUpdate",
        "openLink",
        "openSetup",
        "memoryStats",
        "memoryClear",
        "dock",
        "voiceprintEnroll",
        "voiceprintClear",
        "skillList",
        "skillRun",
        "skillExport",
        "skillImport",
        "skillDelete",
        "personaSet",
        "timersCancel",
        "watcherStop",
        "openPet",
      ].includes(name)
    )
      return ipc.invoke(name, ...args);
  },
});
