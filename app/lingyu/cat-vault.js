// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
// Authenticated AES-256-GCM + HMAC-SHA256 Anti-Tamper Vault & Signed Gift Code System.

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const VAULT_MAGIC = "LYCAT2";
// Machine-bound derived key + app pepper so raw save files cannot be hand-edited or copied across machines
function deriveVaultKey(saltHex = "") {
  const fp = `${os.hostname()}|${os.userInfo().username}|${process.platform}|lingyu-sanctuary-v2-seal`;
  return crypto.scryptSync(fp, saltHex || "lingyu-cat-pepper-2026", 32);
}

function sealState(stateObj) {
  const iv = crypto.randomBytes(12);
  const salt = crypto.randomBytes(8).toString("hex");
  const key = deriveVaultKey(salt);
  const payload = JSON.stringify({
    v: 2,
    ts: Date.now(),
    nonce: crypto.randomBytes(6).toString("hex"),
    data: stateObj,
  });
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const body = `${VAULT_MAGIC}.${salt}.${iv.toString("base64")}.${tag.toString("base64")}.${enc.toString("base64")}`;
  const mac = crypto.createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${mac}`;
}

function openState(rawText) {
  if (typeof rawText !== "string" || !rawText.startsWith(VAULT_MAGIC + ".")) {
    return { ok: false, reason: "invalid_format" };
  }
  const parts = rawText.trim().split(".");
  if (parts.length !== 6) return { ok: false, reason: "corrupted_parts" };
  const [magic, salt, ivB64, tagB64, encB64, mac] = parts;
  if (magic !== VAULT_MAGIC) return { ok: false, reason: "bad_magic" };
  try {
    const key = deriveVaultKey(salt);
    const body = `${magic}.${salt}.${ivB64}.${tagB64}.${encB64}`;
    const expectedMac = crypto.createHmac("sha256", key).update(body).digest("base64url");
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expectedMac))) {
      return { ok: false, reason: "tampered_hmac" };
    }
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(encB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain);
    if (!parsed || typeof parsed.data !== "object") {
      return { ok: false, reason: "bad_payload" };
    }
    // Clock rewind anti-cheat guard (allow up to 5 min drift)
    if (parsed.ts && Date.now() < parsed.ts - 5 * 60 * 1000) {
      return { ok: false, reason: "clock_rewind" };
    }
    return { ok: true, data: parsed.data, ts: parsed.ts };
  } catch {
    return { ok: false, reason: "tampered_gcm" };
  }
}

function writeVault(filePath, stateObj) {
  if (!filePath) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const sealed = sealState(stateObj);
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, sealed, { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function readVault(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return { ok: false, reason: "missing" };
  const raw = fs.readFileSync(filePath, "utf8");
  return openState(raw);
}

// Built-in official event gift codes + HMAC-signed dynamic codes from Desktop Master Console
const BUILTIN_GIFT_CODES = {
  LINGYU666: { name: "灵驭开服庆典礼包", fish: 600, gem: 240, tickets: 2, cores: 2, stardust: 60 },
  CAT2026:   { name: "灵猫纪元见面礼",   fish: 888, gem: 320, tickets: 3, cores: 3, stardust: 80 },
  VIPMEOW:   { name: "粉丝群专属星穹礼", fish: 500, gem: 500, tickets: 5, cores: 4, stardust: 120 },
};

const GIFT_SIGN_SECRET = "lingyu-official-gift-signer-v2-alpwdx";

function signGiftCode({ fish = 0, gem = 0, tickets = 0, cores = 0, stardust = 0, id = "" }) {
  const tag = String(id || Math.random().toString(36).slice(2, 6)).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const payload = `${tag}:${fish}:${gem}:${tickets}:${cores}:${stardust}`;
  const b64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", GIFT_SIGN_SECRET).update(b64).digest("base64url").slice(0, 8).toUpperCase();
  return `LY-${b64}-${sig}`;
}

function verifyGiftCode(rawCode) {
  const clean = String(rawCode || "").trim();
  const upper = clean.toUpperCase();
  if (Object.hasOwn(BUILTIN_GIFT_CODES, upper)) {
    return { ok: true, id: upper, ...BUILTIN_GIFT_CODES[upper] };
  }
  const m = /^LY-([A-Za-z0-9_-]+)-([A-Za-z0-9_-]{8})$/.exec(clean);
  if (!m) return { ok: false, error: "礼包码格式无效" };
  const [, b64, sig] = m;
  const expected = crypto.createHmac("sha256", GIFT_SIGN_SECRET).update(b64).digest("base64url").slice(0, 8).toUpperCase();
  if (sig.toUpperCase() !== expected) return { ok: false, error: "礼包码校验失败（非官方签发）" };
  try {
    const decoded = Buffer.from(b64, "base64url").toString("utf8");
    const [tag, fish, gem, tickets, cores, stardust] = decoded.split(":");
    return {
      ok: true,
      id: `LY-${tag}`,
      name: "作者专属签发礼包",
      fish: Math.min(50000, Math.max(0, parseInt(fish, 10) || 0)),
      gem: Math.min(20000, Math.max(0, parseInt(gem, 10) || 0)),
      tickets: Math.min(50, Math.max(0, parseInt(tickets, 10) || 0)),
      cores: Math.min(50, Math.max(0, parseInt(cores, 10) || 0)),
      stardust: Math.min(5000, Math.max(0, parseInt(stardust, 10) || 0)),
    };
  } catch {
    return { ok: false, error: "礼包码解析失败" };
  }
}

module.exports = {
  sealState,
  openState,
  writeVault,
  readVault,
  signGiftCode,
  verifyGiftCode,
  BUILTIN_GIFT_CODES,
};
