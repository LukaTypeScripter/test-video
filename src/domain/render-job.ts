import { z } from "zod";

// Render job records (output/jobs/<jobId>.json), written by the render pipeline. Pure, so the
// desktop app can read them too.

export const RenderStatus = z.enum(["queued", "preparing", "rendering", "finalizing", "completed", "failed", "cancelled"]);
export const RenderPreset = z.enum(["preview", "standard", "high"]);
export type RenderPreset = z.infer<typeof RenderPreset>;
export type RenderStatus = z.infer<typeof RenderStatus>;

export const RenderJob = z.strictObject({
  jobId: z.string(),
  item: z.string(),
  composition: z.string(),
  preset: RenderPreset,
  settings: z.strictObject({
    scale: z.number(),
    crf: z.int(),
    x264Preset: z.string(),
    concurrency: z.int(),
    gl: z.string(),
    width: z.int(),
    height: z.int(),
    fps: z.int(),
    durationInFrames: z.int(),
  }),
  /** Snapshot of the composition input, so a retry renders exactly the same thing. */
  input: z.strictObject({ resultFile: z.string(), showSafeArea: z.boolean() }),
  status: RenderStatus,
  stage: z.string(),
  progress: z.strictObject({ renderedFrames: z.int(), encodedFrames: z.int(), totalFrames: z.int(), fraction: z.number() }),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  elapsedMs: z.int().nullable(),
  /** Milliseconds per stage: browser, bundle, select, render, validate. */
  timings: z.record(z.string(), z.int()),
  tempPath: z.string(),
  outputPath: z.string().nullable(),
  logFile: z.string(),
  error: z.string().nullable(),
  retryOf: z.string().nullable(),
});
export type RenderJob = z.infer<typeof RenderJob>;
