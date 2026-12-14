import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { readJson, writeJsonAtomicAsync } from "./json-file.ts";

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

/**
 * A render job and its file. Updates apply in memory at once; the file is written in the
 * background, one write at a time, ending with the newest state. Call flush() before relying on
 * the file. On the production machine one write-and-rename took about 2.4 s (2026-12-08); done
 * synchronously on every progress tick, it held up the event loop that also serves the render's
 * media, and Remotion's audio download timed out twice in one render.
 */
export class JobRecord {
  readonly file: string;
  private job: RenderJob;
  private writing: Promise<void> | null = null;
  private pending = false;
  private failure: unknown = null;

  constructor(file: string, job: RenderJob) {
    this.file = file;
    this.job = RenderJob.parse(job);
    this.save();
  }

  static load(file: string): RenderJob {
    return readJson(file, RenderJob);
  }

  get value(): RenderJob {
    return this.job;
  }

  update(patch: Partial<RenderJob>): void {
    this.job = RenderJob.parse({ ...this.job, ...patch });
    this.save();
  }

  log(line: string): void {
    fs.mkdirSync(path.dirname(this.job.logFile), { recursive: true });
    fs.appendFileSync(this.job.logFile, `[${new Date().toISOString()}] ${line}\n`, "utf8");
  }

  /** Resolves once the file holds the newest state; rejects if the last write failed. */
  async flush(): Promise<void> {
    while (this.writing) await this.writing;
    if (this.failure !== null) {
      const failure = this.failure;
      this.failure = null;
      throw failure instanceof Error ? failure : new Error(String(failure));
    }
  }

  private save(): void {
    this.pending = true;
    this.writing ??= this.drain();
  }

  /** Writes until no update is pending. Never rejects: a failure waits for flush(). */
  private async drain(): Promise<void> {
    try {
      while (this.pending) {
        this.pending = false;
        await writeJsonAtomicAsync(this.file, this.job);
        this.failure = null;
      }
    } catch (error) {
      this.failure = error;
    } finally {
      this.writing = null;
    }
  }
}

export function newJobId(): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  return `R${stamp}-${Math.random().toString(36).slice(2, 6)}`;
}
