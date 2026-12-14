// npm run doctor: checks every tool the engine needs and the free space on C and E.
import { CACHE_DIR, ENGINE_DIR, REPO_ROOT } from "./lib/env.ts";
import fs from "node:fs";
import { run } from "./lib/proc.ts";
import { uvRun } from "./lib/python.ts";
import { loadTools } from "./lib/tools.ts";

/** Stop adding large files when a drive would drop below this. */
const MIN_FREE_GB = 20;

/** Compares every installed distribution with its pinned version in uv.lock. */
const LOCK_CHECK = `
import re, sys, tomllib
from importlib import metadata
from pathlib import Path
norm = lambda n: re.sub(r"[-_.]+", "-", n).lower()
lock = tomllib.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
have = {norm(d.metadata["Name"]): d.version for d in metadata.distributions()}
bad = []
for p in lock["package"]:
    if "editable" in p.get("source", {}):
        continue
    got = have.get(norm(p["name"]))
    if got != p["version"]:
        bad.append(f"{p['name']} {got or 'missing'} (locked {p['version']})")
print(f"{len(lock['package'])} locked packages, {len(bad)} mismatched" + (": " + ", ".join(bad) if bad else ""))
sys.exit(1 if bad else 0)
`;

interface Row {
  item: string;
  ok: boolean;
  value: string;
}

const rows: Row[] = [];
const add = (item: string, ok: boolean, value: string): void => {
  rows.push({ item, ok, value });
};

const nodeMajor = Number(process.versions.node.split(".")[0]);
add("node", nodeMajor >= 24, process.versions.node);

let tools: ReturnType<typeof loadTools> | null = null;
try {
  tools = loadTools();
  add("tools.json", true, "found");
} catch (error) {
  add("tools.json", false, error instanceof Error ? error.message : String(error));
}

const firstLine = (text: string): string => text.split(/\r?\n/)[0]?.trim() ?? "";

if (tools) {
  for (const [name, binary, args] of [
    ["ffmpeg", tools.ffmpeg, ["-hide_banner", "-version"]],
    ["ffprobe", tools.ffprobe, ["-hide_banner", "-version"]],
    ["uv", tools.uv, ["--version"]],
  ] as const) {
    const result = await run(binary, args);
    add(name, result.code === 0, firstLine(result.stdout) || firstLine(result.stderr));
  }
  const python = await uvRun(["python", "-c", "import sys, numpy, scipy, pydantic; print(sys.version.split()[0], 'numpy', numpy.__version__, 'scipy', scipy.__version__, 'pydantic', pydantic.VERSION)"], { cwd: ENGINE_DIR });
  add("python + packages", python.code === 0, firstLine(python.stdout) || firstLine(python.stderr));
  const engine = await uvRun(["python", "-m", "invisible_engine", "version"], { cwd: ENGINE_DIR });
  add("invisible_engine", engine.code === 0, firstLine(engine.stdout) || firstLine(engine.stderr));
  const locked = await uvRun(["python", "-c", LOCK_CHECK, `${ENGINE_DIR}/uv.lock`], { cwd: ENGINE_DIR });
  add("packages match uv.lock", locked.code === 0, firstLine(locked.stdout) || firstLine(locked.stderr));
}

const remotion = JSON.parse(fs.readFileSync(`${REPO_ROOT}/node_modules/remotion/package.json`, "utf8")) as { version: string };
add("remotion", true, remotion.version);

for (const drive of ["C:/", "E:/"]) {
  const stats = fs.statfsSync(drive);
  const freeGb = (stats.bavail * stats.bsize) / 1024 ** 3;
  add(`free space ${drive}`, freeGb >= MIN_FREE_GB, `${freeGb.toFixed(1)} GB (minimum ${MIN_FREE_GB})`);
}
add("cache folder", CACHE_DIR.toUpperCase().startsWith("E:"), CACHE_DIR);

const width = Math.max(...rows.map((r) => r.item.length));
for (const row of rows) console.log(`${row.ok ? "ok  " : "FAIL"}  ${row.item.padEnd(width)}  ${row.value}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(failed === 0 ? "\nAll checks passed." : `\n${failed} check(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
