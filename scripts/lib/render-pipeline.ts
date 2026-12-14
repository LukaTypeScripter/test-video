import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, makeCancelSignal, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { GeneratorResult } from "../../src/domain/contracts/generator.ts";
import { GeneratorResult as GeneratorResultSchema } from "../../src/domain/contracts/generator.ts";
import { CACHE_DIR, REPO_ROOT } from "./env.ts";
import { SERVED_FOLDERS, startFileServer } from "./file-server.ts";
import { JobRecord, newJobId, type RenderJob, type RenderPreset } from "./jobs.ts";
import { onParentCancel } from "./parent-cancel.ts";
import { readJson } from "./json-file.ts";
import { runMediaQa } from "./qa-runner.ts";
import { setShortStatus, shortPaths, type ShortPaths } from "./shorts.ts";

const COMPOSITION_ID = "SatisfyingShort";
const ENTRY_POINT = path.join(REPO_ROOT, "src", "index.ts");
const GL = "angle" as const;
/**
 * How long a page may wait for data (delayRender) before the render fails. Remotion's default is
 * 30 s; on the production machine a 2.3 MB motion file once took longer than that to arrive.
 */
const LOAD_TIMEOUT_MS = 180_000;
/** How often render progress is saved to the job record. */
const PROGRESS_SAVE_MS = 2_000;

const PRESETS = {
  preview: { scale: 0.5, crf: 28, x264Preset: "veryfast" },
  standard: { scale: 1, crf: 18, x264Preset: "medium" },
  high: { scale: 1, crf: 14, x264Preset: "slow" },
} as const satisfies Record<RenderPreset, { scale: number; crf: number; x264Preset: string }>;

export interface RenderOptions {
  concurrency?: number;
  /** Render only these frames (inclusive). For benchmarks and smoke tests. */
  frameRange?: [number, number];
  /** Write the validated file here instead of the standard location. */
  outputPath?: string;
  retryOf?: string;
  echoProgress?: boolean;
}

function nextFinalPath(paths: ShortPaths): string {
  fs.mkdirSync(paths.outputDir, { recursive: true });
  const versions = fs
    .readdirSync(paths.outputDir)
    .map((name) => /^final-v(\d{3})\.mp4$/.exec(name)?.[1])
    .filter((v): v is string => v !== undefined)
    .map(Number);
  const next = (versions.length > 0 ? Math.max(...versions) : 0) + 1;
  return path.join(paths.outputDir, `final-v${String(next).padStart(3, "0")}.mp4`);
}

function defaultOutputPath(paths: ShortPaths, preset: RenderPreset): string {
  if (preset === "preview") {
    fs.mkdirSync(paths.previewsDir, { recursive: true });
    return path.join(paths.previewsDir, "preview.mp4");
  }
  return nextFinalPath(paths);
}

let cachedServeUrl: string | null = null;

async function getServeUrl(onBundling?: () => void): Promise<string> {
  if (cachedServeUrl) return cachedServeUrl;
  onBundling?.();
  cachedServeUrl = await bundle({
    entryPoint: ENTRY_POINT,
    enableCaching: true,
    // One fixed folder, replaced on each run, instead of a new temp folder per render.
    outDir: path.join(CACHE_DIR, "remotion-bundle"),
    onProgress: () => undefined,
  });
  return cachedServeUrl;
}

/** Renders a Short to MP4, validates it, and only then gives it its final name. Never overwrites a final. */
export async function renderShort(itemDir: string, preset: RenderPreset, options: RenderOptions = {}): Promise<RenderJob> {
  const paths = shortPaths(itemDir);
  const result: GeneratorResult = readJson(paths.resultFile, GeneratorResultSchema);
  const settings = PRESETS[preset];
  const concurrency = options.concurrency ?? Math.max(1, Math.floor(os.availableParallelism() / 2));
  const [first, last] = options.frameRange ?? [0, result.durationInFrames - 1];
  const totalFrames = last - first + 1;
  const jobId = newJobId();
  fs.mkdirSync(paths.jobsDir, { recursive: true });

  const record = new JobRecord(path.join(paths.jobsDir, `${jobId}.json`), {
    jobId,
    item: path.relative(REPO_ROOT, paths.dir).split(path.sep).join("/"),
    composition: COMPOSITION_ID,
    preset,
    settings: {
      scale: settings.scale,
      crf: settings.crf,
      x264Preset: settings.x264Preset,
      concurrency,
      gl: GL,
      width: Math.round(result.width * settings.scale),
      height: Math.round(result.height * settings.scale),
      fps: result.fps,
      durationInFrames: totalFrames,
    },
    input: { resultFile: path.relative(paths.dir, paths.resultFile).split(path.sep).join("/"), showSafeArea: false },
    status: "queued",
    stage: "queued",
    progress: { renderedFrames: 0, encodedFrames: 0, totalFrames, fraction: 0 },
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    elapsedMs: null,
    timings: {},
    tempPath: path.join(paths.jobsDir, `${jobId}.partial.mp4`),
    outputPath: null,
    logFile: path.join(paths.jobsDir, `${jobId}.log`),
    error: null,
    retryOf: options.retryOf ?? null,
  });

  const started = Date.now();
  const { cancel, cancelSignal } = makeCancelSignal();
  let cancelled = false;
  // Ctrl+C (SIGINT) or the desktop app's cancel. On Ctrl+C, Remotion's own SIGINT listener exits
  // the process right after this one runs, so the outcome is written before anything else.
  const onCancel = (): void => {
    if (cancelled) return;
    cancelled = true;
    record.log("cancel requested");
    record.updateNow({
      status: "cancelled",
      stage: "cancelled",
      error: "Cancelled by the creator",
      finishedAt: new Date().toISOString(),
      elapsedMs: Date.now() - started,
    });
    cancel();
  };
  process.once("SIGINT", onCancel);
  const stopListening = onParentCancel(onCancel);
  // Browser, bundle and composition do not take the cancel signal: stop between them.
  const stopIfCancelled = (): void => {
    if (cancelled) throw new Error("Cancelled by the creator");
  };
  const server = await startFileServer(REPO_ROOT, SERVED_FOLDERS);
  let mark = Date.now();
  const lap = (stage: string): void => {
    const now = Date.now();
    record.update({ timings: { ...record.value.timings, [stage]: now - mark } });
    mark = now;
  };

  try {
    record.update({ status: "preparing", stage: "browser", startedAt: new Date().toISOString() });
    await ensureBrowser();
    lap("browser");
    stopIfCancelled();
    const serveUrl = await getServeUrl(() => record.update({ stage: "bundling" }));
    lap("bundle");
    stopIfCancelled();
    const inputProps = { resultUrl: server.urlFor(paths.resultFile), showSafeArea: false, result: null };
    record.log(`resultUrl ${inputProps.resultUrl}`);

    record.update({ stage: "selecting composition" });
    const composition = await selectComposition({
      serveUrl,
      id: COMPOSITION_ID,
      inputProps,
      chromiumOptions: { gl: GL },
      timeoutInMilliseconds: LOAD_TIMEOUT_MS,
      logLevel: "warn",
    });
    lap("select");
    stopIfCancelled();

    record.update({ status: "rendering", stage: "rendering frames" });
    let lastWrite = 0;
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: "h264",
      audioCodec: "aac",
      // Limited-range BT.709 with matching tags, the HD standard. Remotion 4's "default" leaves the
      // range unset, and frames captured as JPEG then come out as full-range yuvj420p.
      colorSpace: "bt709",
      crf: settings.crf,
      x264Preset: settings.x264Preset,
      scale: settings.scale,
      concurrency,
      frameRange: [first, last],
      chromiumOptions: { gl: GL },
      timeoutInMilliseconds: LOAD_TIMEOUT_MS,
      outputLocation: record.value.tempPath,
      overwrite: true,
      cancelSignal,
      logLevel: "warn",
      onProgress: ({ renderedFrames, encodedFrames, progress, stitchStage }) => {
        const now = Date.now();
        if (now - lastWrite < PROGRESS_SAVE_MS && progress < 1) return;
        lastWrite = now;
        record.update({
          stage: stitchStage === "muxing" ? "muxing audio" : "rendering and encoding",
          progress: { renderedFrames, encodedFrames, totalFrames, fraction: Number(progress.toFixed(4)) },
        });
        if (options.echoProgress) {
          process.stdout.write(`\r  ${renderedFrames}/${totalFrames} rendered, ${encodedFrames} encoded (${Math.round(progress * 100)}%)   `);
        }
      },
    });
    if (options.echoProgress) process.stdout.write("\n");
    lap("render");

    record.update({ status: "finalizing", stage: "validating output" });
    const probe = await runMediaQa({
      paths,
      renderPath: record.value.tempPath,
      mode: "probe",
      jobId: `${jobId}-probe`,
      expected: {
        width: record.value.settings.width,
        height: record.value.settings.height,
        fps: result.fps,
        durationInFrames: totalFrames,
        loop: false,
        hasAudio: true,
      },
      generatedAudioPath: null,
      reportName: `${jobId}.probe`,
    });
    lap("validate");
    const failures = probe.checks.filter((check) => check.status === "fail");
    if (failures.length > 0) {
      throw new Error(`Output validation failed: ${failures.map((f) => `${f.id}: ${f.message}`).join("; ")}`);
    }

    const finalPath = options.outputPath ?? defaultOutputPath(paths, preset);
    if (preset !== "preview" && fs.existsSync(finalPath)) throw new Error(`Refusing to overwrite ${finalPath}`);
    fs.mkdirSync(path.dirname(finalPath), { recursive: true });
    fs.renameSync(record.value.tempPath, finalPath);
    record.update({
      status: "completed",
      stage: "done",
      outputPath: finalPath,
      finishedAt: new Date().toISOString(),
      elapsedMs: Date.now() - started,
      progress: { ...record.value.progress, fraction: 1 },
    });
    if (!options.frameRange) setShortStatus(paths, preset === "preview" ? "previewed" : "rendered");
    return record.value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    record.log(`error: ${message}`);
    record.update({
      status: cancelled ? "cancelled" : "failed",
      stage: cancelled ? "cancelled" : "failed",
      error: message,
      finishedAt: new Date().toISOString(),
      elapsedMs: Date.now() - started,
    });
    return record.value;
  } finally {
    process.off("SIGINT", onCancel);
    stopListening();
    await server.close();
    await record.flush(); // the record is written in the background; it must be on disk on return
  }
}

export interface StillOptions {
  /** 1 renders at the Short's full size. */
  scale?: number;
  /** Draws the approximate Shorts interface on top, to check what it covers. */
  safeArea?: boolean;
}

/** Renders single frames of a Short as PNG files in previews/stills/, for checking the look and for thumbnails. */
export async function renderStills(itemDir: string, frames: number[], options: StillOptions = {}): Promise<string[]> {
  const paths = shortPaths(itemDir);
  const result: GeneratorResult = readJson(paths.resultFile, GeneratorResultSchema);
  for (const frame of frames) {
    if (!Number.isInteger(frame) || frame < 0 || frame >= result.durationInFrames) {
      throw new Error(`Frame ${frame} is outside 0-${result.durationInFrames - 1}`);
    }
  }
  await ensureBrowser();
  const serveUrl = await getServeUrl();
  const server = await startFileServer(REPO_ROOT, SERVED_FOLDERS);
  try {
    const inputProps = { resultUrl: server.urlFor(paths.resultFile), showSafeArea: options.safeArea ?? false, result: null };
    const composition = await selectComposition({
      serveUrl,
      id: COMPOSITION_ID,
      inputProps,
      chromiumOptions: { gl: GL },
      timeoutInMilliseconds: LOAD_TIMEOUT_MS,
      logLevel: "warn",
    });
    const dir = path.join(paths.previewsDir, "stills");
    fs.mkdirSync(dir, { recursive: true });
    const written: string[] = [];
    for (const frame of frames) {
      const name = `frame-${String(frame).padStart(5, "0")}${options.safeArea ? "-safe" : ""}.png`;
      const output = path.join(dir, name);
      await renderStill({
        serveUrl,
        composition,
        inputProps,
        frame,
        output,
        imageFormat: "png",
        scale: options.scale ?? 0.5,
        overwrite: true,
        chromiumOptions: { gl: GL },
        timeoutInMilliseconds: LOAD_TIMEOUT_MS,
        logLevel: "warn",
      });
      written.push(output);
    }
    return written;
  } finally {
    await server.close();
  }
}

/** YouTube refuses thumbnails over 2 MB. */
export const COVER_MAX_BYTES = 2 * 1024 * 1024;

export interface Cover {
  frame: number;
  headline: string;
  headlineTop: number;
}

/**
 * Renders the YouTube cover of a Short: the chosen frame with the hook headline, full size, as
 * output/cover.jpg. Quality steps down until the file fits YouTube's 2 MB limit.
 */
export async function renderCover(itemDir: string, cover: Cover): Promise<{ file: string; bytes: number; quality: number }> {
  const paths = shortPaths(itemDir);
  const result: GeneratorResult = readJson(paths.resultFile, GeneratorResultSchema);
  if (!Number.isInteger(cover.frame) || cover.frame < 0 || cover.frame >= result.durationInFrames) {
    throw new Error(`Cover frame ${cover.frame} is outside 0-${result.durationInFrames - 1}`);
  }
  await ensureBrowser();
  const serveUrl = await getServeUrl();
  const server = await startFileServer(REPO_ROOT, SERVED_FOLDERS);
  try {
    const inputProps = {
      resultUrl: server.urlFor(paths.resultFile),
      showSafeArea: false,
      result: null,
      headline: cover.headline,
      headlineTop: cover.headlineTop,
    };
    const composition = await selectComposition({
      serveUrl,
      id: "ShortCover",
      inputProps,
      chromiumOptions: { gl: GL },
      timeoutInMilliseconds: LOAD_TIMEOUT_MS,
      logLevel: "warn",
    });
    fs.mkdirSync(paths.outputDir, { recursive: true });
    const file = path.join(paths.outputDir, "cover.jpg");
    for (const quality of [92, 85, 75, 65]) {
      await renderStill({
        serveUrl,
        composition,
        inputProps,
        frame: cover.frame,
        output: file,
        imageFormat: "jpeg",
        jpegQuality: quality,
        scale: 1,
        overwrite: true,
        chromiumOptions: { gl: GL },
        timeoutInMilliseconds: LOAD_TIMEOUT_MS,
        logLevel: "warn",
      });
      const bytes = fs.statSync(file).size;
      if (bytes <= COVER_MAX_BYTES) return { file, bytes, quality };
    }
    throw new Error(`The cover stays over ${COVER_MAX_BYTES} bytes even at quality 65`);
  } finally {
    await server.close();
  }
}
