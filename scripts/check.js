#!/usr/bin/env node
const { readdirSync } = require("node:fs");
const { join, extname } = require("node:path");
const { spawnSync } = require("node:child_process");

const root = join(__dirname, "..", "app");
let checked = 0;
let failed = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (extname(entry.name) === ".js") {
      checked++;
      const res = spawnSync(process.execPath, ["--check", full], {
        encoding: "utf8",
      });
      if (res.status !== 0) {
        failed++;
        console.error("FAIL:", full, "\n", res.stderr);
      }
    }
  }
}

walk(root);
console.log(`Checked ${checked} JS files, ${failed} errors.`);
if (failed > 0) process.exit(1);
