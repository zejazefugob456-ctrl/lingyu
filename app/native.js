// Bind once. No shell or helper process on the input path.
const ffi = require("koffi");
const {
  windowsTyping,
  windowsClick,
  waitForApprovalRelease,
  waitForEnterRelease,
} = require("./input-guard");
const { normalizeShortcut } = require("./commands");
const mac = process.platform === "darwin";
const keys = {
  enter: [36, 13],
  tab: [48, 9],
  space: [49, 32],
  escape: [53, 27],
  backspace: [51, 8],
  delete: [117, 46],
  left: [123, 37],
  right: [124, 39],
  down: [125, 40],
  up: [126, 38],
  home: [115, 36],
  end: [119, 35],
  pageup: [116, 33],
  pagedown: [121, 34],
  primary: [55, 17],
  ctrl: [59, 17],
  shift: [56, 16],
  alt: [58, 18],
  meta: [55, 91],
  "-": [27, 189],
  "=": [24, 187],
  ",": [43, 188],
  ".": [47, 190],
  "/": [44, 191],
  "[": [33, 219],
  "]": [30, 221],
  f1:[122,112], f2:[120,113], f3:[99,114], f4:[118,115], f5:[96,116], f6:[97,117], f7:[98,118], f8:[100,119], f9:[101,120], f10:[109,121], f11:[103,122], f12:[111,123],
};
[
  0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32,
  9, 13, 7, 16, 6,
].forEach((code, i) => (keys[String.fromCharCode(97 + i)] = [code, 65 + i]));
[29, 18, 19, 20, 21, 23, 22, 26, 28, 25].forEach(
  (code, i) => (keys[i] = [code, 48 + i]),
);

function quartz() {
  const lib = ffi.load(
    "/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices",
  );
  const point = ffi.struct("SkyPoint", { x: "double", y: "double" });
  const mouse = lib.func("CGEventCreateMouseEvent", "void *", [
    "void *",
    "int",
    point,
    "int",
  ]);
  const wheel = lib.func(
    "void *CGEventCreateScrollWheelEvent(void *, int, uint32_t, ...)",
  );
  const keyboard = lib.func(
    "void *CGEventCreateKeyboardEvent(void *, uint16_t, bool)",
  );
  const unicode = lib.func(
    "void CGEventKeyboardSetUnicodeString(void *, unsigned long, const void *)",
  );
  const flags = lib.func("void CGEventSetFlags(void *, uint64_t)");
  const field = lib.func(
    "void CGEventSetIntegerValueField(void *, int, int64_t)",
  );
  const post = lib.func("void CGEventPost(int, void *)");
  const release = lib.func("void CFRelease(void *)");
  const idle = lib.func(
    "double CGEventSourceSecondsSinceLastEventType(int, uint32_t)",
  );
  const held = lib.func("bool CGEventSourceButtonState(int, uint32_t)");
  const emit = (e) => {
    post(0, e);
    release(e);
  };
  return {
    typing: () => idle(1, 10) < 0.032,
    pressing: () => [0, 1, 2].some((button) => held(1, button)),
    move: (p) => emit(mouse(null, 5, p, 0)),
    async click(p, button, count = 1, holdMs = 0) {
      const right = button === "right";
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      if (holdMs > 0) {
        emit(mouse(null, 5, p, 0));
        await pause(95);
      }
      const pressTime = holdMs > 0 ? Math.min(3000, Math.max(40, Math.round(holdMs))) : 0;
      for (let i = 1; i <= count; i++) {
        const down = mouse(null, right ? 3 : 1, p, +right);
        field(down, 1, i);
        emit(down);
        if (pressTime > 0) await pause(pressTime);
        const up = mouse(null, right ? 4 : 2, p, +right);
        field(up, 1, i);
        emit(up);
      }
    },
    scroll: (dy) => emit(wheel(null, 0, 1, "int", -dy)),
    key(code, down, mask) {
      const e = keyboard(null, code, down);
      flags(e, mask);
      emit(e);
    },
    type(value) {
      for (const chunk of value.match(/.{1,12}/gsu) || []) {
        for (const down of [true, false]) {
          const e = keyboard(null, 0, down);
          flags(e, 0);
          unicode(e, chunk.length, Buffer.from(chunk, "utf16le"));
          emit(e);
        }
      }
    },
  };
}
function windows() {
  const lib = ffi.load("user32.dll");
  const move = lib.func("int SetCursorPos(int, int)");
  const mouse = lib.func(
    "void mouse_event(uint32_t, uint32_t, uint32_t, uint32_t, uintptr_t)",
  );
  const send = lib.func("uint32_t SendInput(uint32_t, const void *, int)");
  const mapVk = lib.func("uint32_t MapVirtualKeyW(uint32_t, uint32_t)");
  const active = lib.func("void *GetForegroundWindow()");
  const focus = lib.func("int SetForegroundWindow(void *)");
  const showWin = lib.func("int ShowWindow(void *, int)");
  const showWinAsync = lib.func("int ShowWindowAsync(void *, int)");
  const isIconic = lib.func("int IsIconic(void *)");
  const isVisible = lib.func("int IsWindowVisible(void *)");
  const getWinText = lib.func("int GetWindowTextW(void *, void *, int)");
  const getClsName = lib.func("int GetClassNameW(void *, void *, int)");
  const getWinLong = lib.func("int32_t GetWindowLongW(void *, int)");
  const getWinRect = lib.func("int GetWindowRect(void *, void *)");
  const getTopWin = lib.func("void *GetTopWindow(void *)");
  const getNextWin = lib.func("void *GetWindow(void *, uint32_t)");
  const bringTop = lib.func("int BringWindowToTop(void *)");
  const getWinTid = lib.func("uint32_t GetWindowThreadProcessId(void *, void *)");
  const attachTid = lib.func("int AttachThreadInput(uint32_t, uint32_t, int)");
  const held = lib.func("int16_t GetAsyncKeyState(int)");
  const metric = lib.func("int GetSystemMetrics(int)");
  const clip = lib.func("int ClipCursor(const void *)");
  const affinity = lib.func(
    "int GetWindowDisplayAffinity(void *, _Out_ uint32_t *)",
  );
  const device = lib.func(
    "int EnumDisplayDevicesW(const void *, uint32_t, void *, uint32_t)",
  );
  const gdi = ffi.load("gdi32.dll");
  const adv = ffi.load("advapi32.dll");
  const k32 = ffi.load("kernel32.dll");
  let dwmAttr = null;
  try { dwmAttr = ffi.load("dwmapi.dll").func("int32_t DwmGetWindowAttribute(void *, uint32_t, void *, uint32_t)"); } catch {}
  const getDC = lib.func("void *GetDC(void *)");
  const relDC = lib.func("int ReleaseDC(void *, void *)");
  const createCDC = gdi.func("void *CreateCompatibleDC(void *)");
  const delDC = gdi.func("int DeleteDC(void *)");
  const createCBmp = gdi.func("void *CreateCompatibleBitmap(void *, int, int)");
  const selObj = gdi.func("void *SelectObject(void *, void *)");
  const delObj = gdi.func("int DeleteObject(void *)");
  const setStretch = gdi.func("int SetStretchBltMode(void *, int)");
  const setBrushOrg = gdi.func("int SetBrushOrgEx(void *, int, int, void *)");
  const stretchBlt = gdi.func("int StretchBlt(void *, int, int, int, int, void *, int, int, int, int, uint32_t)");
  const getDIBits = gdi.func("int GetDIBits(void *, void *, uint32_t, uint32_t, _Out_ uint8_t *, const void *, uint32_t)");
  const curProc = k32.func("void *GetCurrentProcess()");
  const curTidFn = k32.func("uint32_t GetCurrentThreadId()");
  const openProc = k32.func("void *OpenProcess(uint32_t, int, uint32_t)");
  const queryProcName = k32.func("int QueryFullProcessImageNameW(void *, uint32_t, void *, void *)");
  const setWinPos = lib.func("int SetWindowPos(void *, intptr_t, int, int, int, int, uint32_t)");
  const winFromPt = lib.func("void *WindowFromPoint(int64_t)");
  const getAncestor = lib.func("void *GetAncestor(void *, uint32_t)");
  const openTok = adv.func("int OpenProcessToken(void *, uint32_t, _Out_ void **)");
  const getTokInfo = adv.func("int GetTokenInformation(void *, int, _Out_ uint32_t *, uint32_t, _Out_ uint32_t *)");
  const closeH = k32.func("int CloseHandle(void *)");
  // Page Up through the arrows and Delete share scan codes with the keypad.
  // Without the extended flag, Num Lock makes Windows release Shift around them.
  const extended = new Set([33, 34, 35, 36, 37, 38, 39, 40, 46]);
  function key(code, down, unicode = false) {
    const b = Buffer.alloc(40);
    b.writeUInt32LE(1);
    if (unicode) {
      b.writeUInt16LE(code, 10);
    } else {
      b.writeUInt16LE(code, 8);
      b.writeUInt16LE(mapVk(code, 0) & 0xff, 10);
    }
    b.writeUInt32LE(
      (unicode ? 4 : extended.has(code) ? 1 : 0) | (down ? 0 : 2),
      12,
    );
    if (!send(1, b, 40)) throw Error("Windows blocked input to this window.");
  }
  const _badCls = new Set([
    "Windows.UI.Core.CoreWindow", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
    "Progman", "WorkerW", "XamlWindow", "Xaml_WindowedPopupClass",
    "NotifyIconOverflowWindow", "TaskListThumbnailWnd", "MultitaskingViewFrame",
    "ForegroundStaging", "ApplicationManager_DesktopShellWindow",
    "EdgeUiInputTopWndClass", "NativeHWNDHost", "Windows.UI.Input.InputSite.WindowClass",
    "ThumbnailDeviceHelperWnd", "Qt51514QWindowToolSaveBits",
  ]);
  const _badTitleRe = /的跳转列表|跳转列表|Jump List|^开始$|^Start$|^搜索$|^Search$|^新通知$|^Windows 输入体验$|^Windows Text Input|^Windows Shell Experience|^Program Manager$|^灵驭$|^Task Switching$|^任务切换$|^Cortana$|^NVIDIA GeForce Overlay$|^file:\/\/|^hexin_UserEnum$|^Default IME$|^MSCTFIME UI$/i;
  const _txtBuf = Buffer.alloc(512);
  const _clsBuf = Buffer.alloc(256);
  const _rectBuf = Buffer.alloc(16);
  const _cloakBuf = Buffer.alloc(4);
  const _pidBuf = Buffer.alloc(4);
  const _imgBuf = Buffer.alloc(1024);
  const _imgLenBuf = Buffer.alloc(4);
  function bringToFront(hwnd) {
    try {
      const fg = active();
      const myTid = curTidFn();
      const fgTid = fg ? getWinTid(fg, null) : 0;
      const tgtTid = getWinTid(hwnd, null);
      const attFg = fgTid && fgTid !== myTid ? attachTid(myTid, fgTid, 1) : 0;
      const attTgt = tgtTid && tgtTid !== myTid && tgtTid !== fgTid ? attachTid(myTid, tgtTid, 1) : 0;
      try {
        if (isIconic(hwnd)) {
          showWin(hwnd, 9);
          if (isIconic(hwnd)) showWinAsync(hwnd, 9);
        } else {
          showWin(hwnd, 5);
        }
        // Topmost pulse bypasses Windows 11 ForegroundLockTimeout without leaving window stuck on top
        setWinPos(hwnd, -1, 0, 0, 0, 0, 0x0003); // HWND_TOPMOST | SWP_NOSIZE | SWP_NOMOVE
        setWinPos(hwnd, -2, 0, 0, 0, 0, 0x0003); // HWND_NOTOPMOST | SWP_NOSIZE | SWP_NOMOVE
        bringTop(hwnd);
        focus(hwnd);
        if (isIconic(hwnd)) showWinAsync(hwnd, 9);
      } finally {
        if (attTgt) attachTid(myTid, tgtTid, 0);
        if (attFg) attachTid(myTid, fgTid, 0);
      }
      return true;
    } catch { return false; }
  }
  function getWindowExeLower(hwnd) {
    _pidBuf.writeUInt32LE(0, 0);
    getWinTid(hwnd, _pidBuf);
    const pid = _pidBuf.readUInt32LE(0);
    if (!pid) return "";
    const h = openProc(0x1000, 0, pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (!h) return "";
    try {
      _imgLenBuf.writeUInt32LE(512, 0);
      if (!queryProcName(h, 0, _imgBuf, _imgLenBuf)) return "";
      const len = _imgLenBuf.readUInt32LE(0);
      if (!len) return "";
      return _imgBuf.toString("utf16le", 0, len * 2).toLowerCase();
    } finally {
      closeH(h);
    }
  }
  function readRealWindowTitle(hwnd) {
    if (!isVisible(hwnd)) return "";
    const ex = getWinLong(hwnd, -20); // GWL_EXSTYLE
    if ((ex & 0x00000080) || (ex & 0x08000000)) return ""; // WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
    if (dwmAttr) {
      _cloakBuf.writeUInt32LE(0, 0);
      if (dwmAttr(hwnd, 14, _cloakBuf, 4) === 0 && _cloakBuf.readUInt32LE(0) !== 0) return "";
    }
    const cn = getClsName(hwnd, _clsBuf, 128);
    if (cn > 0) {
      const cls = _clsBuf.toString("utf16le", 0, cn * 2).trim();
      if (_badCls.has(cls)) return "";
    }
    if (!isIconic(hwnd)) {
      if (getWinRect(hwnd, _rectBuf)) {
        const w = _rectBuf.readInt32LE(8) - _rectBuf.readInt32LE(0);
        const h = _rectBuf.readInt32LE(12) - _rectBuf.readInt32LE(4);
        if (w < 120 || h < 80) return "";
      }
    }
    const n = getWinText(hwnd, _txtBuf, 256);
    if (n <= 0) return "";
    const title = _txtBuf.toString("utf16le", 0, n * 2).trim();
    if (!title || _badTitleRe.test(title)) return "";
    return title;
  }
  return {
    active,
    activeTitle() {
      try {
        const hwnd = active();
        if (!hwnd) return "";
        const n = getWinText(hwnd, _txtBuf, 256);
        const title = n > 0 ? _txtBuf.toString("utf16le", 0, n * 2).trim() : "";
        if (title) return title;
        // QQ 2D Billiards (桌Q角色版) runs as a borderless blank-title #32770 window under PocketRPG.exe!
        const exe = getWindowExeLower(hwnd);
        if (exe.endsWith("\\pocketrpg.exe")) return "QQ 2D桌球(PocketRPG)";
        return "";
      } catch {
        return "";
      }
    },
    focus,
    focusWindow(query) {
      if (typeof query !== "string") return null;
      const q = query.trim().toLowerCase().replace(/^(?:任务栏[上里]?的?|最小化了?的?|下面的?|底部的?|后台的?|刚才的?|那个|这个)+/g, "").replace(/(?:小?图标|窗口|标签|栏|软件|应用|程序|一下|吧)+$/g, "").trim();
      if (q.length < 2) return null;
      const ignore = new Set(["桌面", "下载", "文档", "图片", "视频", "房间", "桌位", "设置", "菜单", "背包", "地图", "商城", "全屏", "新标签页", "标签页", "这个", "那个", "链接", "网址", "网页", "文件", "主页", "首页"]);
      if (ignore.has(q)) return null;
      const wantBrowser = /chrome|edge|firefox|浏览器/.test(q);
      let best = null; // { hwnd, title, score }
      let hwnd = getTopWin(null);
      let guard = 0;
      while (hwnd && ++guard < 2000) {
        try {
          const title = readRealWindowTitle(hwnd);
          if (title) {
            const isBrowserTab = / - (?:Google Chrome|Microsoft Edge)$| — Mozilla Firefox$/i.test(title);
            if (!wantBrowser && isBrowserTab) { hwnd = getNextWin(hwnd, 2); continue; }
            const tl = title.toLowerCase();
            let score = 0;
                if (tl === q) score = 4;
                else if (tl.startsWith(q)) score = 3;
                else if (tl.includes(q)) score = 2;
                else if (isIconic(hwnd) && q.length >= 3 && /^[\u4e00-\u9fff]+$/.test(q)) {
                  // 1-char ASR homophone fallback for minimized windows (e.g. 逗地主 -> 欢乐斗地主)
                  const tail = q.slice(1);
                  const head = q.slice(0, -1);
                  if (tl.includes(tail) || tl.includes(head)) score = 1;
                }
                if (score > 0) {
              if (!best || score > best.score || (score === best.score && title.length < best.title.length)) {
                best = { hwnd, title, score };
              }
            }
          }
        } catch {}
        hwnd = getNextWin(hwnd, 2);
      }
      if (!best) return null;
      bringToFront(best.hwnd);
      return { title: best.title };
    },
    focusByExe(exePathOrName) {
      if (typeof exePathOrName !== "string" || !exePathOrName.trim()) return null;
      const base = exePathOrName.trim().replace(/^.*[\\/]/, "").toLowerCase();
      if (!base.endsWith(".exe")) return null;
      let best = null; // { hwnd, area }
      let hwnd = getTopWin(null);
      let guard = 0;
      while (hwnd && ++guard < 2000) {
        try {
          if (isVisible(hwnd)) {
            const ex = getWinLong(hwnd, -20);
            if (!((ex & 0x00000080) || (ex & 0x08000000))) {
              let cloaked = false;
              if (dwmAttr) {
                _cloakBuf.writeUInt32LE(0, 0);
                if (dwmAttr(hwnd, 14, _cloakBuf, 4) === 0 && _cloakBuf.readUInt32LE(0) !== 0) cloaked = true;
              }
              if (!cloaked) {
                let area = 0;
                const iconic = !!isIconic(hwnd);
                if (iconic) {
                  area = 100000;
                } else if (getWinRect(hwnd, _rectBuf)) {
                  const w = _rectBuf.readInt32LE(8) - _rectBuf.readInt32LE(0);
                  const h = _rectBuf.readInt32LE(12) - _rectBuf.readInt32LE(4);
                  if (w >= 160 && h >= 100) area = w * h;
                }
                if (area > 0) {
                  const img = getWindowExeLower(hwnd);
                  if (img && (img.endsWith("\\" + base) || img === base)) {
                    if (!best || area > best.area) best = { hwnd, area };
                  }
                }
              }
            }
          }
        } catch {}
        hwnd = getNextWin(hwnd, 2);
      }
      if (!best) return null;
      return bringToFront(best.hwnd) ? { exe: base } : null;
    },
    listMinimizedWindows() {
      const buf = Buffer.alloc(512);
      const out = [];
      const seen = new Set();
      let hwnd = getTopWin(null);
      let guard = 0;
      while (hwnd && ++guard < 2000) {
        try {
          if (isIconic(hwnd)) {
            const title = readRealWindowTitle(hwnd);
            if (title && !seen.has(title)) {
              seen.add(title);
              out.push(title);
            }
          }
        } catch {}
        hwnd = getNextWin(hwnd, 2);
      }
      return out;
    },
    isElevated() {
      const tok = [null];
      if (!openTok(curProc(), 8, tok) || !tok[0]) return false;
      try {
        const val = [0], ret = [0];
        return !!getTokInfo(tok[0], 20, val, 4, ret) && val[0] !== 0;
      } finally { closeH(tok[0]); }
    },
    capture(maxDim = 1280) {
      const sw = metric(0), sh = metric(1);
      if (!sw || !sh) throw Error("Opensky couldn’t see the screen.");
      let dw = sw, dh = sh;
      if (maxDim > 0 && Math.max(sw, sh) > maxDim) {
        if (sw >= sh) { dw = maxDim; dh = Math.max(1, Math.round((sh * maxDim) / sw)); }
        else { dh = maxDim; dw = Math.max(1, Math.round((sw * maxDim) / sh)); }
      }
      const sdc = getDC(null);
      if (!sdc) throw Error("Opensky couldn’t see the screen.");
      try {
        if (!this._gdi || this._gdi.dw !== dw || this._gdi.dh !== dh) {
          if (this._gdi) {
            try { selObj(this._gdi.mdc, this._gdi.old); delObj(this._gdi.bmp); delDC(this._gdi.mdc); } catch {}
          }
          const mdc = createCDC(sdc);
          const bmp = createCBmp(sdc, dw, dh);
          const old = selObj(mdc, bmp);
          const bi = Buffer.alloc(40);
          bi.writeUInt32LE(40, 0);
          bi.writeInt32LE(dw, 4);
          bi.writeInt32LE(-dh, 8);
          bi.writeUInt16LE(1, 12);
          bi.writeUInt16LE(32, 14);
          this._gdi = { dw, dh, mdc, bmp, old, bi, bitmap: Buffer.allocUnsafe(dw * dh * 4) };
        }
        const { mdc, bmp, bi, bitmap } = this._gdi;
        // HALFTONE(4) + SetBrushOrgEx(0,0) keeps thin 1px button borders and small CJK text razor-sharp on 4K downscales
        setStretch(mdc, 4);
        setBrushOrg(mdc, 0, 0, null);
        if (!stretchBlt(mdc, 0, 0, dw, dh, sdc, 0, 0, sw, sh, 0x00CC0020))
          throw Error("Opensky couldn’t see the screen.");
        if (!getDIBits(mdc, bmp, 0, dh, bitmap, bi, 0))
          throw Error("Opensky couldn’t see the screen.");
        return { width: dw, height: dh, bitmap };
      } finally {
        relDC(null, sdc);
      }
    },
    typing: () => windowsTyping(held),
    pressing: () => [1, 2, 4].some((button) => held(button) < 0),
    enterHeld: () => held(13) < 0,
    // The number Windows gives the main display, or null if that's unclear.
    // Chromium numbers the screens it captures in the same order.
    primaryScreen() {
      const main = [];
      for (let i = 0; i < 64; i++) {
        const info = Buffer.alloc(840); // DISPLAY_DEVICEW
        info.writeUInt32LE(info.length);
        if (!device(null, i, info, 0)) break;
        // Switched on (1) and main (4).
        if ((info.readUInt32LE(324) & 5) === 5) main.push(i);
      }
      return main.length === 1 ? main[0] : null;
    },
    // Did Windows agree to leave this window out of pictures of the screen?
    leftOut(handle) {
      const value = [0];
      return (
        !!affinity(ffi.decode(handle, "void *"), value) && value[0] === 0x11
      );
    },
    waitForApprovalRelease: (options) => waitForApprovalRelease(held, options),
    waitForEnterRelease: (options) => waitForEnterRelease(held, options),
    move: (p) => {
      if (!move(p.x, p.y)) throw Error("Windows could not move the pointer.");
    },
    // Keep the pointer on one spot for a moment. A click goes wherever it is
    // when the app gets to it, and a hand on the mouse would move that.
    pin({ x, y }) {
      const area = Buffer.alloc(16);
      [x, y, x + 1, y + 1].forEach((v, i) => area.writeInt32LE(v, i * 4));
      clip(area);
    },
    unpin: () => clip(null),
    // The click also carries its own position. Optional holdMs performs zero-drift
    // stationary press-and-hold (e.g., QQ 2D Billiards power-bar charge & release).
    async click(p, button, count = 1, holdMs = 0) {
      const flag = button === "right" ? 8 : 2;
      const [left, top, width, height] = [76, 77, 78, 79].map((i) => metric(i));
      // Official Win32 exact virtual-desktop coordinate mapping (zero 1-2px drift on small buttons)
      const ax = Math.max(0, Math.min(65535, Math.round(((p.x - left) * 65535) / Math.max(1, width - 1))));
      const ay = Math.max(0, Math.min(65535, Math.round(((p.y - top) * 65535) / Math.max(1, height - 1))));
      const emitMouse = (f, abs = false) => {
        const b = Buffer.alloc(40);
        if (abs) {
          b.writeInt32LE(ax, 8);
          b.writeInt32LE(ay, 12);
          b.writeUInt32LE(f | 0xc001, 20); // MOUSEEVENTF_MOVE | ABSOLUTE | VIRTUALDESK
        } else {
          b.writeUInt32LE(f, 20);
        }
        if (send(1, b, 40) !== 1) throw Error("Windows blocked input to this window.");
      };
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      // Activate unfocused top-level window under target point (skipping shell/popups) so
      // the click triggers the button directly instead of being swallowed by WM_MOUSEACTIVATE.
      try {
        const packedPt = (BigInt(p.y) << 32n) | BigInt(p.x >>> 0);
        const under = winFromPt(packedPt);
        const root = under ? getAncestor(under, 2) : null; // GA_ROOT
        if (root && root !== active()) {
          const ex = getWinLong(root, -20);
          if (!((ex & 0x00000080) || (ex & 0x08000000))) {
            const cn = getClsName(root, _clsBuf, 128);
            const cls = cn > 0 ? _clsBuf.toString("utf16le", 0, cn * 2).trim() : "";
            if (!_badCls.has(cls) && cls !== "#32768") {
              focus(root);
              await pause(12);
            }
          }
        }
      } catch {}
      move(p.x, p.y);
      emitMouse(0x0001, true); // MOUSEEVENTF_MOVE at exact absolute virtual desktop position
      await pause(holdMs > 0 ? 95 : 5); // Wait 95ms before power-bar charge so game locks aim guideline cleanly
      const pressTime = holdMs > 0 ? Math.min(3000, Math.max(40, Math.round(holdMs))) : 10;
      for (let i = 0; i < count; i++) {
        emitMouse(flag, false);
        await pause(pressTime);
        emitMouse(flag * 2, false);
        if (i + 1 < count) await pause(28);
      }
    },
    mouseDown(p, button = "left") {
      const flag = button === "right" ? 8 : 2;
      if (p) move(p.x, p.y);
      const b = Buffer.alloc(40);
      b.writeUInt32LE(flag, 20);
      if (send(1, b, 40) !== 1) throw Error("Windows blocked input to this window.");
    },
    mouseUp(button = "left") {
      const flag = button === "right" ? 16 : 4;
      const b = Buffer.alloc(40);
      b.writeUInt32LE(flag, 20);
      send(1, b, 40);
    },
    async drag(from, to, steps = 12) {
      const [left, top, width, height] = [76, 77, 78, 79].map((i) => metric(i));
      const toAbs = (pt) => [
        Math.max(0, Math.min(65535, Math.round(((pt.x - left) * 65535) / Math.max(1, width - 1)))),
        Math.max(0, Math.min(65535, Math.round(((pt.y - top) * 65535) / Math.max(1, height - 1)))),
      ];
      const emitAt = (pt, f) => {
        const [ax, ay] = toAbs(pt);
        const b = Buffer.alloc(40);
        b.writeInt32LE(ax, 8);
        b.writeInt32LE(ay, 12);
        b.writeUInt32LE(f | 0xc001, 20);
        if (send(1, b, 40) !== 1) throw Error("Windows blocked input to this window.");
      };
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      move(from.x, from.y);
      emitAt(from, 0x0001);
      await pause(8);
      emitAt(from, 0x0002); // MOUSEEVENTF_LEFTDOWN
      await pause(12);
      const n = Math.max(4, Math.min(24, steps | 0));
      for (let i = 1; i <= n; i++) {
        // Smoothstep ease-in-out trajectory: silky human-like acceleration & zero-overshoot settle
        const rawT = i / n;
        const ease = rawT * rawT * (3 - 2 * rawT);
        const pt = {
          x: Math.round(from.x + (to.x - from.x) * ease),
          y: Math.round(from.y + (to.y - from.y) * ease),
        };
        move(pt.x, pt.y);
        emitAt(pt, 0x0001);
        await pause(7);
      }
      await pause(12);
      emitAt(to, 0x0004); // MOUSEEVENTF_LEFTUP
    },
    scroll: (dy) => mouse(2048, 0, 0, -dy >>> 0, 0),
    key: (code, down) => key(code, down),
    type(value) {
      for (let i = 0; i < value.length; i++)
        for (const down of [true, false]) key(value.charCodeAt(i), down, true);
    },
  };
}
const driver = mac ? quartz() : windows();
driver.press = async (value) => {
  const chord = normalizeShortcut(value).split("+");
  const modifiers = {
    primary: 1 << 20,
    meta: 1 << 20,
    shift: 1 << 17,
    ctrl: 1 << 18,
    alt: 1 << 19,
  };
  if (
    chord.length > 5 ||
    chord.some(
      (k, i) =>
        !Object.hasOwn(keys, k) ||
        (i < chord.length - 1 && !Object.hasOwn(modifiers, k)),
    )
  )
    throw Error("Unsupported shortcut");
  let mask = 0;
  const held = [];
  try {
    for (const k of chord) {
      mask |= modifiers[k] || 0;
      driver.key(keys[k][mac ? 0 : 1], true, mask);
      held.unshift(k);
    }
    if (!mac) await new Promise((r) => setTimeout(r, 22));
  } finally {
    for (const k of held) {
      mask &= ~(modifiers[k] || 0);
      driver.key(keys[k][mac ? 0 : 1], false, mask);
    }
  }
};
module.exports = driver;
