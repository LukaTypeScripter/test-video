import { ENGINE_DIR } from "./env.ts";
import { run, type RunOptions, type RunResult } from "./proc.ts";
import { loadTools } from "./tools.ts";

/**
 * Runs a command inside the engine's Python environment.
 * --no-sync: installing is the job of `npm run setup:engine` (uv's downloader stalls on this machine),
 * and `npm run doctor` checks that the installed versions match uv.lock exactly.
 */
export function uvRun(args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
  const { uv } = loadTools();
  return run(uv, ["run", "--project", ENGINE_DIR, "--frozen", "--no-sync", "--no-progress", ...args], options);
}

/** Runs `python -m invisible_engine <command> --config <file>`. */
export async function runEngine(command: string, configFile: string, logFile: string): Promise<void> {
  const result = await uvRun(["python", "-m", "invisible_engine", command, "--config", configFile], {
    logFile,
  });
  if (result.code !== 0) {
    const tail = result.stderr.trim().split("\n").slice(-8).join("\n");
    throw new Error(`Python engine '${command}' failed (exit ${result.code}). See ${logFile}\n${tail}`);
  }
}
