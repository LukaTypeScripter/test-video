// Runs the Tauri CLI with the caches on drive E:
//   npm run app          development window with hot reload
//   npm run app:build    release build and the Windows installer
//   npm run tauri -- <any tauri CLI arguments>
import { spawn } from "node:child_process";
import path from "node:path";
import { buildEnv, DESKTOP_DIR } from "./env.ts";

const cli = path.join(DESKTOP_DIR, "node_modules", "@tauri-apps", "cli", "tauri.js");
const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], { cwd: DESKTOP_DIR, env: buildEnv(), stdio: "inherit" });
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
