// Keeps every temporary file, cache and Python install on drive E.
// Import this module FIRST in every script, so later modules see the redirected temp folder.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./parent-cancel.ts";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const CACHE_DIR = path.join(REPO_ROOT, ".cache");
export const TMP_DIR = path.join(CACHE_DIR, "tmp");
export const ENGINE_DIR = path.join(REPO_ROOT, "engine");

const UV_CACHE_DIR = path.join(CACHE_DIR, "uv");
const UV_PYTHON_INSTALL_DIR = path.join(CACHE_DIR, "uv-python");

for (const dir of [TMP_DIR, UV_CACHE_DIR, UV_PYTHON_INSTALL_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Environment overrides applied to this process and to every child process. */
export const ENV_OVERRIDES: Readonly<Record<string, string>> = {
  TEMP: TMP_DIR,
  TMP: TMP_DIR,
  UV_CACHE_DIR,
  UV_PYTHON_INSTALL_DIR,
  UV_PYTHON_PREFERENCE: "only-managed",
  PYTHONUTF8: "1",
};

Object.assign(process.env, ENV_OVERRIDES);

export function childEnv(): NodeJS.ProcessEnv {
  return { ...process.env, ...ENV_OVERRIDES };
}
