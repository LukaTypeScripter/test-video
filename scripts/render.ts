// Render a Short:   npm run render -- shorts/S0001-orbit-sync --preset preview|standard|high [--concurrency 6]
// Retry a job:      npm run render -- shorts/S0001-orbit-sync --retry R20261207-120000-abcd
// Press Ctrl+C to cancel; the job record is marked cancelled and no final file is written.
import "./lib/env.ts";
import path from "node:path";
import { parseArgs } from "node:util";
import { JobRecord, RenderPreset } from "./lib/jobs.ts";
import { renderShort } from "./lib/render-pipeline.ts";
import { shortPaths } from "./lib/shorts.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    preset: { type: "string", default: "preview" },
    concurrency: { type: "string" },
    retry: { type: "string" },
  },
});

const item = positionals[0];
if (!item) throw new Error("usage: npm run render -- <short folder> [--preset preview|standard|high]");
const paths = shortPaths(item);

let preset = RenderPreset.parse(values.preset);
if (values.retry) {
  const previous = JobRecord.load(path.join(paths.jobsDir, `${values.retry}.json`));
  if (previous.status === "completed") throw new Error(`Job ${values.retry} completed; nothing to retry`);
  preset = previous.preset;
  console.log(`Retrying ${values.retry} (${previous.status}: ${previous.error ?? "no error recorded"})`);
}

const job = await renderShort(item, preset, {
  ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
  ...(values.retry ? { retryOf: values.retry } : {}),
  echoProgress: true,
});

const seconds = ((job.elapsedMs ?? 0) / 1000).toFixed(1);
if (job.status === "completed") {
  const renderMs = job.timings.render ?? 0;
  console.log(
    `${job.status} in ${seconds} s: ${job.outputPath}\n` +
      `  ${job.settings.width}×${job.settings.height}, ${job.progress.totalFrames} frames, ` +
      `${(renderMs / job.progress.totalFrames).toFixed(1)} ms per frame (render and encode), concurrency ${job.settings.concurrency}`,
  );
} else {
  console.error(`${job.status} after ${seconds} s: ${job.error}\n  record: ${path.join(paths.jobsDir, `${job.jobId}.json`)}`);
  process.exitCode = 1;
}
