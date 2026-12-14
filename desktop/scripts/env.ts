// Keeps the desktop app's Rust and Node caches, temp files and build output on drive E, like the
// engine's scripts/lib/env.ts. Cargo's crate cache would otherwise grow under %USERPROFILE%\.cargo on C.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DESKTOP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPO_ROOT = path.resolve(DESKTOP_DIR, "..");
export const TAURI_DIR = path.join(DESKTOP_DIR, "src-tauri");
const CACHE_DIR = path.join(REPO_ROOT, ".cache");

const overrides: Record<string, string> = {
  CARGO_HOME: path.join(CACHE_DIR, "cargo"),
  TEMP: path.join(CACHE_DIR, "tmp"),
  TMP: path.join(CACHE_DIR, "tmp"),
};
for (const dir of new Set(Object.values(overrides))) fs.mkdirSync(dir, { recursive: true });

export function buildEnv(): NodeJS.ProcessEnv {
  return { ...process.env, ...overrides };
}
