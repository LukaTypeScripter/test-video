// Measures render cost on this machine (spec Step 2.18). Results go to bench/results-<time>.json.
//   npm run bench -- [--seconds 2]
// Each case renders a short orbit-grid clip; ms per frame counts rendering and encoding only,
// not browser start, bundling or validation.
import { REPO_ROOT } from "./lib/env.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { writeJsonAtomic } from "./lib/json-file.ts";
import type { RenderPreset } from "./lib/jobs.ts";
import { run } from "./lib/proc.ts";
import { renderShort } from "./lib/render-pipeline.ts";
import { createShort, generateShort } from "./lib/shorts.ts";
import { loadTools } from "./lib/tools.ts";

/**
 * How long a trivial program (`ffprobe -version`) takes to start, as a reading of the machine's state.
 * On the production machine this ranged from well under a second to tens of seconds, and render
 * speed varied by about 30x with it; results taken in a slow period must be read with that in mind.
 */
async function processStartMs(): Promise<number> {
  const started = Date.now();
  await run(loadTools().ffprobe, ["-version"]);
  return Date.now() - started;
}

const BENCH_DIR = path.join(REPO_ROOT, "bench");
const { values } = parseArgs({ options: { seconds: { type: "string", default: "2" } } });
const seconds = Number(values.seconds);

interface Case {
  name: string;
  rings: number;
  perRing: number;
  fps: number;
  preset: RenderPreset;
}

const CASES: Case[] = [
  { name: "100-540p", rings: 4, perRing: 25, fps: 30, preset: "preview" },
  { name: "100-1080p", rings: 4, perRing: 25, fps: 30, preset: "standard" },
  { name: "1000-540p", rings: 10, perRing: 100, fps: 30, preset: "preview" },
  { name: "1000-1080p", rings: 10, perRing: 100, fps: 30, preset: "standard" },
  { name: "1000-1080p-60fps", rings: 10, perRing: 100, fps: 60, preset: "standard" },
  { name: "10000-540p", rings: 20, perRing: 500, fps: 30, preset: "preview" },
  { name: "10000-1080p", rings: 20, perRing: 500, fps: 30, preset: "standard" },
];

function folderBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .reduce((sum, entry) => sum + fs.statSync(path.join(entry.parentPath, entry.name)).size, 0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const runDir = path.join(BENCH_DIR, stamp);
const resultsFile = path.join(BENCH_DIR, `results-${stamp}.json`);
const rows: Record<string, unknown>[] = [];

/** Saved after every case, so a run that stops part-way keeps what it measured. */
function saveResults(): void {
  writeJsonAtomic(resultsFile, {
    createdAt: new Date().toISOString(),
    machine: {
      cpus: os.cpus()[0]?.model ?? "unknown",
      threads: os.availableParallelism(),
      memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    },
    clipSeconds: seconds,
    complete: rows.length === CASES.length,
    rows,
  });
}

for (const [index, c] of CASES.entries()) {
  const startMsBefore = await processStartMs();
  try {
    rows.push({ ...(await runCase(index, c)), processStartMsBefore: startMsBefore });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rows.push({ case: c.name, status: "error", error: message, processStartMsBefore: startMsBefore });
    console.log(`${c.name}: error: ${message.split("\n")[0]}`);
  }
  saveResults();
}

async function runCase(index: number, c: Case): Promise<Record<string, unknown>> {
  const paths = createShort(
    {
      id: `S9${String(index).padStart(3, "0")}`,
      slug: `bench-${c.name.toLowerCase()}`,
      workingTitle: `Benchmark ${c.name}`,
      generator: { type: "orbit-grid", rings: c.rings, perRing: c.perRing, maxRadius: 2.2 },
      seed: 1,
      seconds,
      fps: c.fps,
      variationNote: "Benchmark clip, not a Short.",
    },
    runDir,
  );
  const genStart = Date.now();
  const { result } = await generateShort(paths);
  const generateMs = Date.now() - genStart;
  const job = await renderShort(paths.dir, c.preset, { echoProgress: true });
  const frames = job.progress.totalFrames;
  const renderMs = job.timings.render ?? 0;
  const outputBytes = job.outputPath && fs.existsSync(job.outputPath) ? fs.statSync(job.outputPath).size : 0;
  const row = {
    case: c.name,
    objects: result.motion.objects,
    size: `${job.settings.width}x${job.settings.height}`,
    fps: c.fps,
    frames,
    status: job.status,
    generateMs,
    renderMs,
    msPerFrame: frames > 0 ? Number((renderMs / frames).toFixed(1)) : null,
    secondsPerVideoSecond: Number((renderMs / 1000 / seconds).toFixed(2)),
    concurrency: job.settings.concurrency,
    timings: job.timings,
    generatedBytes: folderBytes(paths.generatedDir),
    outputBytes,
    error: job.error,
  };
  console.log(`${c.name}: ${job.status}, ${row.msPerFrame} ms/frame, ${row.secondsPerVideoSecond} s per video second`);
  return row;
}

const kb = (bytes: unknown): string => (typeof bytes === "number" ? `${(bytes / 1024).toFixed(0)} KB` : "-");
console.log(
  "\n| Case | Status | Objects | Size | fps | ms/frame | s per video s | generated | output | process start |\n" +
    "|---|---|---|---|---|---|---|---|---|---|",
);
for (const r of rows) {
  console.log(
    `| ${r.case} | ${r.status} | ${r.objects ?? "-"} | ${r.size ?? "-"} | ${r.fps ?? "-"} | ` +
      `${r.msPerFrame ?? "-"} | ${r.secondsPerVideoSecond ?? "-"} | ${kb(r.generatedBytes)} | ${kb(r.outputBytes)} | ` +
      `${r.processStartMsBefore} ms |`,
  );
}
console.log(`\nSaved bench/results-${stamp}.json`);
