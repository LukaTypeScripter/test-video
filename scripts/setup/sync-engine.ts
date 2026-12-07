// Installs the engine's locked Python environment without uv's own downloader.
//   npm run setup:engine
// On this machine uv's HTTP downloads stall while curl works (see PROJECT_STATE.md), so:
//   1. fetch_wheels.py downloads every locked wheel with curl and checks its SHA-256 against uv.lock;
//   2. uv exports the locked requirements (with hashes) and installs them with --no-index;
//   3. the project itself is installed in editable mode from the same wheel folder.
// The versions are exactly the ones in uv.lock; only the downloader differs.
import { CACHE_DIR, ENGINE_DIR, REPO_ROOT } from "../lib/env.ts";
import fs from "node:fs";
import path from "node:path";
import { run } from "../lib/proc.ts";
import { loadTools } from "../lib/tools.ts";

const WHEELS_DIR = path.join(CACHE_DIR, "wheels");
const REQUIREMENTS = path.join(CACHE_DIR, "engine-requirements.txt");
const LOG = path.join(CACHE_DIR, "setup-engine.log");
const PYTHON_VERSION = fs.readFileSync(path.join(ENGINE_DIR, ".python-version"), "utf8").trim();
const UV_BUILD_VERSION = "0.13.13";

const { uv } = loadTools();

async function step(title: string, command: string, args: readonly string[]): Promise<void> {
  console.log(`\n> ${title}`);
  const result = await run(command, args, { cwd: REPO_ROOT, logFile: LOG, echo: true });
  if (result.code !== 0) throw new Error(`${title} failed (exit ${result.code}). See ${LOG}`);
}

const pythonDir = path.join(CACHE_DIR, "uv-python", `cpython-${PYTHON_VERSION}-windows-x86_64-none`);
const python = path.join(pythonDir, "python.exe");
if (!fs.existsSync(python)) {
  await step("install managed Python", uv, ["python", "install", PYTHON_VERSION]);
}
const curl = process.env.CURL ?? "curl";

await step("download locked wheels with curl", python, [
  "-I",
  path.join(REPO_ROOT, "scripts", "setup", "fetch_wheels.py"),
  path.join(ENGINE_DIR, "uv.lock"),
  WHEELS_DIR,
  curl,
  UV_BUILD_VERSION,
]);
await step("export locked requirements", uv, [
  "export", "--project", ENGINE_DIR, "--frozen", "--all-groups", "--no-emit-project",
  "--format", "requirements-txt", "--output-file", REQUIREMENTS, "--no-progress", "--quiet",
]);
if (!fs.existsSync(path.join(ENGINE_DIR, ".venv", "pyvenv.cfg"))) {
  await step("create .venv", uv, ["venv", "--python", PYTHON_VERSION, path.join(ENGINE_DIR, ".venv")]);
}
const venvPython = path.join(ENGINE_DIR, ".venv", "Scripts", "python.exe");
await step("install locked packages offline", uv, [
  "pip", "install", "--python", venvPython, "--no-index", "--find-links", WHEELS_DIR,
  "--require-hashes", "-r", REQUIREMENTS, "--no-progress",
]);
await step("install the engine in editable mode", uv, [
  "pip", "install", "--python", venvPython, "--no-index", "--find-links", WHEELS_DIR,
  "--no-deps", "--editable", ENGINE_DIR, "--no-progress",
]);
console.log("\nEngine environment installed. Check it with: npm run doctor");
