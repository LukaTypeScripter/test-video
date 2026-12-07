import fs from "node:fs";
import path from "node:path";
import { ENGINE_DIR } from "./env.ts";
import { run, type RunOptions, type RunResult } from "./proc.ts";
import { loadTools } from "./tools.ts";

const VENV_PYTHON =
  process.platform === "win32"
    ? path.join(ENGINE_DIR, ".venv", "Scripts", "python.exe")
    : path.join(ENGINE_DIR, ".venv", "bin", "python");

/**
 * Runs a command inside the engine's Python environment.
 * --no-sync: installing is the job of `npm run setup:engine` (uv's downloader stalls on this machine),
 * and `npm run doctor` checks that the installed versions match uv.lock exactly.
 */
export function uvRun(args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
  const { uv } = loadTools();
  return run(uv, ["run", "--project", ENGINE_DIR, "--frozen", "--no-sync", "--no-progress", ...args], options);
}

/**
 * Runs `python -m invisible_engine <command> --config <file>` with the environment's own Python.
 * Skipping `uv run` saves about 8 s per call on the production machine (measured 2026-12-07:
 * 78–86 s through uv, 69–77 s direct, for the same import); setup and checks still use uv.
 */
export async function runEngine(command: string, configFile: string, logFile: string): Promise<void> {
  if (!fs.existsSync(VENV_PYTHON)) {
    throw new Error(`No engine environment at ${VENV_PYTHON}. Run: npm run setup:engine`);
  }
  const result = await run(VENV_PYTHON, ["-m", "invisible_engine", command, "--config", configFile], {
    logFile,
  });
  if (result.code !== 0) {
    const tail = result.stderr.trim().split("\n").slice(-8).join("\n");
    throw new Error(`Python engine '${command}' failed (exit ${result.code}). See ${logFile}\n${tail}`);
  }
}
