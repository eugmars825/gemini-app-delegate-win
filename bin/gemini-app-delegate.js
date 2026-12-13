#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const realScript = fs.realpathSync(__filename);
const pkgRoot = path.resolve(path.dirname(realScript), "..");
const srcDir = path.join(pkgRoot, "src");

const env = Object.assign({}, process.env);
env.PYTHONPATH = env.PYTHONPATH ? `${srcDir}${path.delimiter}${env.PYTHONPATH}` : srcDir;

const candidates = [];
if (env.GEMINI_APP_DELEGATE_PYTHON) {
  candidates.push([env.GEMINI_APP_DELEGATE_PYTHON, []]);
}
if (process.platform === "win32") {
  candidates.push(["python", []], ["py", ["-3"]], ["python3", []]);
} else {
  candidates.push(["python3", []], ["python", []]);
}

let chosen = null;
for (const [cmd, prefix] of candidates) {
  const probe = spawnSync(cmd, [...prefix, "--version"], { stdio: "ignore", env });
  if (probe.status === 0) {
    chosen = [cmd, prefix];
    break;
  }
}

if (!chosen) {
  process.stderr.write(
    "gemini-app-delegate: Python 3.9+ was not found on PATH (set GEMINI_APP_DELEGATE_PYTHON).\n"
  );
  process.exit(1);
}

const [pyCmd, pyPrefix] = chosen;
const res = spawnSync(
  pyCmd,
  [...pyPrefix, "-m", "gemini_app_delegate.cli", ...process.argv.slice(2)],
  { stdio: "inherit", env }
);

if (res.error) {
  process.stderr.write(`gemini-app-delegate: failed to launch ${pyCmd}: ${res.error.message}\n`);
  process.exit(1);
}
if (typeof res.status === "number") {
  process.exit(res.status);
}
process.exit(1);
