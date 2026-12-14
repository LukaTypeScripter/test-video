// Runs cargo in src-tauri with the caches on drive E:  npm run cargo -- test | clippy | build
import { spawn } from "node:child_process";
import { buildEnv, TAURI_DIR } from "./env.ts";

const child = spawn("cargo", process.argv.slice(2), { cwd: TAURI_DIR, env: buildEnv(), stdio: "inherit" });
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
