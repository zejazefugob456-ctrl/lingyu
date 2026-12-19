// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Zero-dependency MCP (Model Context Protocol) JSON-RPC 2.0 Stdio Bridge.
// Loads user-configured MCP servers from <userData>/mcp.json and allows listing/calling tools.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const MCP_LIST_RE = /^(?:查看|列出|显示)\s*mcp\s*(?:工具|服务|服务器)?$/i;
const MCP_CALL_RE = /^(?:调用工具|运行工具|执行工具|mcp)\s+([a-zA-Z0-9_.-]+)(?:\s+(.+))?$/i;

function parseMcpCommand(text) {
  const clean = String(text || "").trim().replace(/[。！!.?？]+$/, "");
  if (MCP_LIST_RE.test(clean)) return { kind: "list" };
  const m = MCP_CALL_RE.exec(clean);
  if (!m) return null;
  let args = {};
  if (m[2]) {
    const raw = m[2].trim();
    if (raw.startsWith("{")) {
      try { args = JSON.parse(raw); } catch { args = { input: raw }; }
    } else {
      args = { input: raw };
    }
  }
  return { kind: "call", tool: m[1].trim(), args };
}

class McpStdioClient {
  constructor(name, config) {
    this.name = name;
    this.config = config;
    this.proc = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buf = "";
    this.tools = [];
  }

  async connect(timeoutMs = 8000) {
    if (this.proc) return this.tools;
    const { command, args = [], env = {} } = this.config;
    if (!command || typeof command !== "string") {
      throw Error(`MCP server "${this.name}" missing command.`);
    }
    this.proc = spawn(command, Array.isArray(args) ? args : [], {
      stdio: ["pipe", "pipe", "ignore"],
      env: { ...process.env, ...env },
      windowsHide: true,
    });
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk) => this._onData(chunk));
    this.proc.on("exit", () => this.close());

    await this.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "Lingyu", version: "1.9.0" },
    }, timeoutMs);
    this._notify("notifications/initialized", {});
    const res = await this.request("tools/list", {}, timeoutMs);
    this.tools = Array.isArray(res?.tools) ? res.tools : [];
    return this.tools;
  }

  _onData(chunk) {
    this.buf += chunk;
    let nl;
    while ((nl = this.buf.indexOf("\n")) !== -1) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve, reject, timer } = this.pending.get(msg.id);
          clearTimeout(timer);
          this.pending.delete(msg.id);
          if (msg.error) reject(Error(msg.error.message || "MCP error"));
          else resolve(msg.result);
        }
      } catch {}
    }
  }

  _notify(method, params) {
    if (!this.proc?.stdin?.writable) return;
    this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  request(method, params, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (!this.proc?.stdin?.writable) return reject(Error("MCP server not connected."));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error(`MCP timeout (${method})`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  async callTool(toolName, args = {}, timeoutMs = 20000) {
    await this.connect();
    return this.request("tools/call", { name: toolName, arguments: args }, timeoutMs);
  }

  close() {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(Error("MCP server closed."));
    }
    this.pending.clear();
    if (this.proc) {
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
  }
}

class McpBridge {
  constructor(configPath) {
    this.configPath = configPath;
    this.clients = new Map();
    this.serverConfigs = {};
    this.loadConfig();
  }

  loadConfig() {
    try {
      if (this.configPath && fs.existsSync(this.configPath)) {
        const data = JSON.parse(fs.readFileSync(this.configPath, "utf8"));
        this.serverConfigs = data?.mcpServers && typeof data.mcpServers === "object"
          ? data.mcpServers
          : {};
      }
    } catch {
      this.serverConfigs = {};
    }
  }

  configuredServers() {
    this.loadConfig();
    return Object.keys(this.serverConfigs);
  }

  async listTools() {
    this.loadConfig();
    const out = [];
    for (const [name, cfg] of Object.entries(this.serverConfigs)) {
      if (cfg?.disabled) continue;
      let client = this.clients.get(name);
      if (!client) {
        client = new McpStdioClient(name, cfg);
        this.clients.set(name, client);
      }
      try {
        const tools = await client.connect();
        for (const t of tools) {
          out.push({ server: name, name: t.name, description: t.description || "" });
        }
      } catch {}
    }
    return out;
  }

  async callTool(toolName, args = {}) {
    const tools = await this.listTools();
    const match = tools.find((t) => t.name === toolName || `${t.server}.${t.name}` === toolName);
    if (!match) throw Error(`未找到 MCP 工具「${toolName}」`);
    const client = this.clients.get(match.server);
    const res = await client.callTool(match.name, args);
    const texts = (res?.content || [])
      .filter((c) => c?.type === "text" && c.text)
      .map((c) => c.text);
    return texts.join("\n") || "MCP 工具执行完成。";
  }

  closeAll() {
    for (const c of this.clients.values()) c.close();
    this.clients.clear();
  }
}

module.exports = {
  parseMcpCommand,
  McpStdioClient,
  McpBridge,
};
