const childProcess = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { existsSync, readFileSync } = require("node:fs");
const { homedir, cpus } = require("node:os");
const { createServer } = require("node:net");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { wave } = require("./speech");

// scripts/whisper.js builds these files for the installer.
const model = "ggml-large-v3-turbo-q5_0.bin";
const modelDigest =
  "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898";
function programs(platform) {
  return platform === "win32"
    ? ["whisper-server.exe", "whisper-server-compat.exe"]
    : ["whisper-server"];
}
const files = (platform) => [...programs(platform), model, "LICENSE"];
const illegalInstruction = 0xc000001d;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Runs a packaged server for as long as Opensky is open. It starts on first
// use, and a later request restarts it if it has stopped.
class PackagedServer {
  constructor(
    dir,
    {
      platform = process.platform,
      list = programs(platform),
      spawn = childProcess.spawn,
      request = fetch,
      timeout = 60000,
    } = {},
  ) {
    Object.assign(this, { dir, platform, spawn, request, timeout });
    this.programs = list;
  }
  // The folder it runs in.
  folder() {
    return this.dir;
  }
  // Resolves to the address of a server that has already proved it works.
  start() {
    if (this.closed) return Promise.reject(Error("Opensky is closing."));
    if (this.url) return Promise.resolve(this.url);
    this.starting ??= this.launch().finally(() => (this.starting = null));
    return this.starting;
  }
  async launch() {
    let failure;
    for (let attempt = 0; attempt < 3 && !this.closed; attempt++) {
      try {
        return await this.open(this.programs[0]);
      } catch (error) {
        failure = error;
        // It already had a full minute. Don't keep someone waiting for three.
        if (error.name === "TimeoutError") break;
        // This PC can't run the faster build. Stay on the compatible one.
        if (error.code === illegalInstruction && this.programs.length > 1)
          this.programs = this.programs.slice(1);
      }
    }
    throw failure ?? Error("Opensky is closing.");
  }
  async open(program) {
    const port = await freePort();
    if (this.closed) throw Error("Opensky is closing.");
    // Web pages can send requests to a local port, so the path is a secret.
    const path = "/" + randomBytes(16).toString("hex");
    const url = "http://127.0.0.1:" + port + path;
    const _svDir = existsSync(join(this.dir, "..", "sensevoice", "sensevoice_server.py")) ? join(this.dir, "..", "sensevoice") : join(__dirname, "..", "resources", "sensevoice");
    const _svScript = join(_svDir, "sensevoice_server.py");
    const _macSvDataDir = this.platform === "darwin" ? join(homedir(), "Library", "Application Support", "Lingyu", "sensevoice") : "";
    const _svModelDir = (_macSvDataDir && existsSync(join(_macSvDataDir, "model.int8.onnx"))) ? _macSvDataDir : _svDir;
    const _svModel = join(_svModelDir, "model.int8.onnx");
    const _useSv = (this.platform === "win32" || this.platform === "darwin") && existsSync(_svScript) && existsSync(_svModel);
    let _pinnedPy = "";
    try {
      const pFile = (_macSvDataDir && existsSync(join(_macSvDataDir, "python_path.txt")))
        ? join(_macSvDataDir, "python_path.txt")
        : join(_svDir, "python_path.txt");
      if (existsSync(pFile)) _pinnedPy = readFileSync(pFile, "utf8").trim();
    } catch {}
    const _macVenvPy = this.platform === "darwin" ? join(homedir(), "Library", "Application Support", "Lingyu", "venv", "bin", "python3") : "";
    const _bundledPy = this.platform === "win32"
      ? join(_svDir, "..", "python", "python.exe")
      : join(_svDir, "..", "python", "bin", "python3");
    const _pyCandidates = (this.platform === "win32"
      ? [
          process.env.LINGYU_PYTHON,
          _bundledPy,
          _pinnedPy,
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Python", "Python312", "python.exe"),
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Python", "Python311", "python.exe"),
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Python", "Python313", "python.exe"),
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Python", "Python310", "python.exe"),
          "C:\\Python312\\python.exe",
          "C:\\Python311\\python.exe",
          "C:\\Program Files\\Python312\\python.exe",
          "C:\\Program Files\\Python311\\python.exe",
        ]
      : [
          process.env.LINGYU_PYTHON,
          _pinnedPy,
          _macVenvPy,
          _bundledPy,
          "/opt/homebrew/bin/python3",
          "/usr/local/bin/python3",
          "/Library/Frameworks/Python.framework/Versions/Current/bin/python3",
          "/usr/bin/python3",
        ]
    ).filter(Boolean);
    const _pyExe = _pyCandidates.find((p) => existsSync(p));
    const _threads = String(Math.min(4, Math.max(2, Math.floor((cpus()?.length || 4) / 2))));
    const _cmd = _useSv ? (_pyExe || (this.platform === "win32" ? "python" : "python3")) : join(this.dir, program);
    const _argv = _useSv
      ? [_svScript, "--host", "127.0.0.1", "--port", String(port), "--request-path", path, "--model-dir", _svModelDir, "--threads", _threads, "--language", "auto"]
      : this.args(port, path);
    const child = this.spawn(_cmd, _argv, {
      cwd: _useSv ? _svModelDir : this.folder(),
      windowsHide: true,
      // The server exits when this pipe closes, even if Opensky crashes.
      stdio: ["pipe", "ignore", "ignore"],
    });
    this.child = child;
    const controller = new AbortController();
    const exited = new Promise((_, reject) => {
      const end = (error) => {
        if (this.child === child) this.child = this.url = null;
        reject(error);
        controller.abort();
      };
      child.once("error", end);
      child.once("exit", (code) =>
        end(
          Object.assign(Error(program + " exited with " + code + "."), {
            code,
          }),
        ),
      );
    });
    exited.catch(() => {});
    child.stdin?.on("error", () => {});
    try {
      await Promise.race([exited, this.check(url, controller.signal)]);
    } catch (error) {
      // A crash can break the connection before its exit code arrives. Wait a
      // moment for the code, since it decides which build to try next.
      let cause = error;
      if (this.child === child && error.name !== "TimeoutError")
        await Promise.race([
          exited.catch((exit) => (cause = exit)),
          delay(500, undefined, { signal: controller.signal }).catch(() => {}),
        ]);
      controller.abort();
      child.kill();
      if (this.child === child) this.child = null;
      throw cause;
    }
    if (this.child !== child) throw Error("The server stopped.");
    return (this.url = url);
  }
  async check(url, stopped) {
    const signal = AbortSignal.any([
      stopped,
      AbortSignal.timeout(this.timeout),
    ]);
    const options = { redirect: "error", signal };
    for (;;) {
      const res = await this.request(url + "/health", options).catch(() => {});
      signal.throwIfAborted();
      if (res?.ok && (await res.json().catch(() => {}))?.status === "ok") break;
      await delay(50, undefined, { signal }).catch(() =>
        signal.throwIfAborted(),
      );
    }
    await this.warm(url, options);
  }
  close() {
    this.closed = true;
    this.url = null;
    this.child?.stdin?.end();
    this.child?.kill();
    this.child = null;
  }
}

class WhisperServer extends PackagedServer {
  available() {
    if (this.platform === "win32" || this.platform === "darwin") {
      const svDir = existsSync(join(this.dir, "..", "sensevoice", "sensevoice_server.py"))
        ? join(this.dir, "..", "sensevoice")
        : join(__dirname, "..", "resources", "sensevoice");
      const macSvDataDir = this.platform === "darwin"
        ? join(homedir(), "Library", "Application Support", "Lingyu", "sensevoice")
        : "";
      const hasModel =
        existsSync(join(svDir, "model.int8.onnx")) ||
        (macSvDataDir && existsSync(join(macSvDataDir, "model.int8.onnx")));
      if (existsSync(join(svDir, "sensevoice_server.py")) && hasModel) {
        return true;
      }
    }
    return files(this.platform).every((name) =>
      existsSync(join(this.dir, name)),
    );
  }
  args(port, path) {
    // Use a relative model path. The server can't open one that contains
    // characters outside the Windows code page, like some account names.
    return [
      ["--host", "127.0.0.1", "--port", String(port)],
      ["--request-path", path, "--model", model],
      ["--threads", "16", "--best-of", "1", "--no-timestamps"],
    ].flat();
  }
  async warm(url, options) {
    // Transcribe silence once. This loads the graphics code on a Mac and finds
    // an unsupported processor on Windows before anyone speaks.
    const form = new FormData();
    const silence = wave(Buffer.alloc(32000), 16000).split(",")[1];
    form.append(
      "file",
      new Blob([Buffer.from(silence, "base64")], { type: "audio/wav" }),
      "silence.wav",
    );
    form.append("response_format", "json");
    const res = await this.request(url + "/inference", {
      ...options,
      method: "POST",
      body: form,
    });
    if (!res.ok) throw Error("Whisper returned " + res.status + ".");
    await res.arrayBuffer();
  }
}
module.exports = {
  PackagedServer,
  WhisperServer,
  files,
  programs,
  model,
  modelDigest,
};
