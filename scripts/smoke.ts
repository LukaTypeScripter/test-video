// End-to-end smoke test: create, generate (twice, to prove reuse), render, validate and QA a Short.
//   npm run smoke -- [--seconds 3] [--preset standard]
// 3 seconds is the Step 2 gate's smoke length; QA flags it as shorter than a real Short, on purpose.
// It rebuilds shorts/S0000-smoke from scratch each run. That Short is a test and is never published.
import { REPO_ROOT } from "./lib/env.ts";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { RenderPreset } from "./lib/jobs.ts";
import { runShortQa } from "./lib/qa-runner.ts";
import { renderShort } from "./lib/render-pipeline.ts";
import { createShort, generateShort, loadShort, SHORTS_DIR } from "./lib/shorts.ts";

const { values } = parseArgs({
  options: {
    seconds: { type: "string", default: "3" },
    preset: { type: "string", default: "standard" },
  },
});
const seconds = Number(values.seconds);
const preset = RenderPreset.parse(values.preset);

const SMOKE_DIR = path.join(SHORTS_DIR, "S0000-smoke");
const started = Date.now();
const step = (message: string): void => {
  console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s] ${message}`);
};
const fail = (message: string): never => {
  throw new Error(`SMOKE FAILED: ${message}`);
};

if (path.dirname(SMOKE_DIR) !== SHORTS_DIR) fail("smoke folder is outside shorts/");
fs.rmSync(SMOKE_DIR, { recursive: true, force: true });

const paths = createShort({
  id: "S0000",
  slug: "smoke",
  workingTitle: "Foundation smoke test",
  generator: { type: "orbit-grid", rings: 8, perRing: 12, maxRadius: 2.2 },
  seed: 1,
  seconds,
  fps: 30,
  variationNote: "Foundation smoke test only. Never published.",
});
step(`created ${path.relative(REPO_ROOT, paths.shortFile)}`);

const first = await generateShort(paths);
if (first.reused) fail("a fresh Short reused an old result");
step(
  `generated ${first.result.motion.frames} frames × ${first.result.motion.objects} objects, ` +
    `${first.result.eventCount} sound events, loop closure ${first.result.loopClosureError.toExponential(2)}`,
);
const second = await generateShort(paths);
if (!second.reused) fail("an unchanged Short was generated again instead of reused");
step("second generate reused the cached result");

const job = await renderShort(paths.dir, preset, { echoProgress: true });
if (job.status !== "completed" || !job.outputPath) fail(`render ${job.status}: ${job.error}`);
const renderMs = job.timings.render ?? 0;
step(
  `rendered ${path.relative(REPO_ROOT, job.outputPath ?? "")} ` +
    `(${(renderMs / job.progress.totalFrames).toFixed(1)} ms per frame, timings ${JSON.stringify(job.timings)})`,
);

const report = await runShortQa(paths, loadShort(paths), job.outputPath ?? "");
for (const check of report.checks) {
  console.log(`         ${check.status.toUpperCase().padEnd(4)}  ${check.group.padEnd(9)}  ${check.id.padEnd(20)}  ${check.message}`);
}
step(`QA verdict: ${report.verdict} (${report.summary.pass} pass, ${report.summary.warn} warn, ${report.summary.fail} fail)`);
if (report.verdict === "fail") fail("QA found failures");
step("SMOKE PASSED. Watch the render before calling the foundation done.");
