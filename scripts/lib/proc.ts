import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { childEnv } from "./env.ts";

export interface RunOptions {
  cwd?: string;
  /** Appends stdout and stderr to this file. */
  logFile?: string;
  /** Also prints output to this process's console. */
  echo?: boolean;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell and collects its output. Never throws on a non-zero exit. */
export function run(command: string, args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (options.logFile) fs.mkdirSync(path.dirname(options.logFile), { recursive: true });
    const log = options.logFile ? fs.createWriteStream(options.logFile, { flags: "a" }) : null;
    const started = Date.now();
    log?.write(`\n[${new Date(started).toISOString()}] $ ${command} ${args.join(" ")}\n`);

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: childEnv(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdout += text;
      log?.write(text);
      if (options.echo) process.stdout.write(text);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      log?.write(text);
      if (options.echo) process.stderr.write(text);
    });
    child.on("error", (error) => {
      log?.end();
      reject(error);
    });
    child.on("close", (code) => {
      log?.write(`[exit ${code ?? -1} after ${((Date.now() - started) / 1000).toFixed(1)} s]\n`);
      log?.end();
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}
