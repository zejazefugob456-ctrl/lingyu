// Updates are permanently disabled to preserve custom optimizations.
function findUpdate() { return null; }
function installsItself() { return false; }
function verifyManifest() {}
class Updates {
  constructor(opts = {}) {
    this.opts = opts;
    this.ready = false;
    this.offer = null;
    this.getting = null;
  }
  installs() { return false; }
  install() {}
  accept() {}
  dismiss() {}
  skip() {}
  clear() {}
  reset() {}
  schedule() {}
  close() {}
  shouldTell() { return false; }
  propose() {}
  later() {}
  page() { return null; }
  async latest() { return null; }
  async confirm() { return false; }
  async check(manual = false) {
    if (manual && typeof this.opts.notice === "function") {
      this.opts.notice({ title: "已锁定当前版本", text: "灵驭自动更新已永久关闭，以保护您的专属优化。", right: { label: "确定", act: "dismiss" } });
    }
    return null;
  }
  async restart() {}
  async failure() {}
  report() {}
  async download() {}
}
module.exports = { findUpdate, installsItself, verifyManifest, Updates };
