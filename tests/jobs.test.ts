import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TMP_DIR } from "../scripts/lib/env.ts";
import { JobRecord, type RenderJob } from "../scripts/lib/jobs.ts";

// One write-and-rename took about 2.4 s on the production machine, so these tests allow time.
const SLOW_DISK_MS = 60_000;

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(TMP_DIR, "jobs-"));
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function job(totalFrames: number): RenderJob {
  return {
    jobId: "R20261208-000000-test",
    item: "shorts/S9999-test",
    composition: "SatisfyingShort",
    preset: "preview",
    settings: {
      scale: 0.5,
      crf: 28,
      x264Preset: "veryfast",
      concurrency: 1,
      gl: "angle",
      width: 540,
      height: 960,
      fps: 30,
      durationInFrames: totalFrames,
    },
    input: { resultFile: "generated/result.json", showSafeArea: false },
    status: "queued",
    stage: "queued",
    progress: { renderedFrames: 0, encodedFrames: 0, totalFrames, fraction: 0 },
    createdAt: "2026-12-08T00:00:00.000Z",
    startedAt: null,
    finishedAt: null,
    elapsedMs: null,
    timings: {},
    tempPath: path.join(dir, "partial.mp4"),
    outputPath: null,
    logFile: path.join(dir, "job.log"),
    error: null,
    retryOf: null,
  };
}

describe("job record", () => {
  it(
    "applies updates at once and has the newest state on disk after flush",
    async () => {
      const file = path.join(dir, "progress.json");
      const record = new JobRecord(file, job(50));
      for (let frame = 1; frame <= 50; frame++) {
        record.update({
          status: "rendering",
          progress: { renderedFrames: frame, encodedFrames: frame - 1, totalFrames: 50, fraction: frame / 50 },
        });
      }
      expect(record.value.progress.renderedFrames).toBe(50);

      await record.flush();
      expect(JobRecord.load(file)).toEqual(record.value);
      expect(fs.readdirSync(dir).filter((name) => name.startsWith("progress.json."))).toEqual([]);

      record.update({ status: "completed", stage: "done" });
      await record.flush();
      expect(JobRecord.load(file).status).toBe("completed");
    },
    SLOW_DISK_MS,
  );

  it(
    "writes an update before returning when the process may exit next, and keeps it last",
    async () => {
      const file = path.join(dir, "cancelled.json");
      const record = new JobRecord(file, job(30));
      record.update({ status: "rendering", progress: { renderedFrames: 12, encodedFrames: 10, totalFrames: 30, fraction: 0.4 } });
      // A background write of "rendering" may still be in flight here.
      record.updateNow({ status: "cancelled", stage: "cancelled", error: "Cancelled by the creator" });
      expect(JobRecord.load(file).status).toBe("cancelled");
      await record.flush();
      expect(JobRecord.load(file)).toEqual(record.value);
      expect(JobRecord.load(file).status).toBe("cancelled");
    },
    SLOW_DISK_MS,
  );

  it(
    "reports a failed write at flush instead of throwing from update",
    async () => {
      const file = path.join(dir, "taken-by-a-folder");
      fs.mkdirSync(file); // the rename over a folder fails
      const record = new JobRecord(file, job(10));
      expect(() => record.update({ stage: "still usable" })).not.toThrow();
      expect(record.value.stage).toBe("still usable");
      await expect(record.flush()).rejects.toThrow();
      await expect(record.flush()).resolves.toBeUndefined(); // reported once
    },
    SLOW_DISK_MS,
  );
});
