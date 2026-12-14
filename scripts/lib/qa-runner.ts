import fs from "node:fs";
import path from "node:path";
import { SCHEMA_VERSION } from "../../src/domain/contracts/common.ts";
import {
  MediaQaJob,
  MediaQaResult,
  type MediaThresholds,
  type QaCheck,
} from "../../src/domain/contracts/media-qa.ts";
import { QaReport, reportToMarkdown, summarize, verdict } from "../../src/domain/qa.ts";
import { SHORT_SECONDS, type ShortFile, VARIATION_NOTE_MIN } from "../../src/domain/short.ts";
import { REPO_ROOT } from "./env.ts";
import { JobRecord } from "./jobs.ts";
import { readJson, writeJsonAtomic } from "./json-file.ts";
import { runEngine } from "./python.ts";
import type { ShortPaths } from "./shorts.ts";
import { loadTools } from "./tools.ts";

/** Starting thresholds for satisfying Shorts. Tune them against real renders. */
export const SHORT_THRESHOLDS: MediaThresholds = {
  loudnessTargetLufs: -14,
  loudnessToleranceLu: 3,
  maxSilenceSeconds: 2,
  maxFreezeSeconds: 1,
  clippingWarnDbfs: -0.5,
};

export interface MediaQaRequest {
  paths: ShortPaths;
  renderPath: string;
  mode: "probe" | "full";
  jobId: string;
  expected: MediaQaJob["expected"];
  generatedAudioPath: string | null;
  /** Base name for the job, result and log files. */
  reportName: string;
}

/** Runs the Python media checks on a rendered file. Probe results go next to render jobs; full results go to qa/work. */
export async function runMediaQa(request: MediaQaRequest): Promise<MediaQaResult> {
  const tools = loadTools();
  const workDir = request.mode === "probe" ? request.paths.jobsDir : path.join(request.paths.qaDir, "work");
  const jobFile = path.join(workDir, `${request.reportName}.media-job.json`);
  const outputPath = path.join(workDir, `${request.reportName}.media.json`);
  const job = MediaQaJob.parse({
    schemaVersion: SCHEMA_VERSION,
    jobId: request.jobId,
    mode: request.mode,
    renderPath: request.renderPath,
    generatedAudioPath: request.generatedAudioPath,
    expected: request.expected,
    thresholds: SHORT_THRESHOLDS,
    ffmpegPath: tools.ffmpeg,
    ffprobePath: tools.ffprobe,
    outputPath,
  });
  fs.rmSync(outputPath, { force: true });
  writeJsonAtomic(jobFile, job);
  await runEngine("qa", jobFile, path.join(workDir, `${request.reportName}.media.log`));
  const result = readJson(outputPath, MediaQaResult);
  if (result.jobId !== job.jobId) throw new Error(`QA result belongs to ${result.jobId}, expected ${job.jobId}`);
  return result;
}

/** Checks that need the Short's own record rather than the media file. */
export function shortRecordChecks(short: ShortFile): QaCheck[] {
  const seconds = short.durationInFrames / short.fps;
  const note = short.variationNote.trim();
  return [
    {
      id: "duration-range",
      group: "editorial",
      status: seconds >= SHORT_SECONDS.min && seconds <= SHORT_SECONDS.max ? "pass" : "warn",
      message:
        seconds >= SHORT_SECONDS.min && seconds <= SHORT_SECONDS.max
          ? `${seconds.toFixed(1)} s is inside the ${SHORT_SECONDS.min}–${SHORT_SECONDS.max} s Shorts range`
          : `${seconds.toFixed(1)} s is outside the ${SHORT_SECONDS.min}–${SHORT_SECONDS.max} s Shorts range (acceptable only for tests)`,
      details: { seconds },
    },
    {
      id: "variation-note",
      group: "variation",
      status: note.length >= VARIATION_NOTE_MIN ? "pass" : "warn",
      message:
        note.length >= VARIATION_NOTE_MIN
          ? "Variation note says how this Short differs from earlier ones"
          : "Add a variation note: how does this Short differ in concept, generator or treatment?",
      details: { characters: note.length },
    },
  ];
}

/** The size a render was made at, from its completed job record (previews are smaller than the Short). */
function renderedSize(paths: ShortPaths, short: ShortFile, renderPath: string): { width: number; height: number } {
  if (fs.existsSync(paths.jobsDir)) {
    const target = path.resolve(renderPath);
    const jobs = fs
      .readdirSync(paths.jobsDir)
      .filter((name) => /^R[\w-]+\.json$/.test(name))
      .map((name) => JobRecord.load(path.join(paths.jobsDir, name)))
      .filter((job) => job.status === "completed" && job.outputPath && path.resolve(job.outputPath) === target)
      .sort((a, b) => (a.finishedAt ?? "").localeCompare(b.finishedAt ?? ""));
    const latest = jobs.at(-1);
    if (latest) return { width: latest.settings.width, height: latest.settings.height };
  }
  return { width: short.width, height: short.height };
}

/** Runs full QA on a render and writes qa/<render>.qa.json and .md. */
export async function runShortQa(paths: ShortPaths, short: ShortFile, renderPath: string): Promise<QaReport> {
  const renderName = path.basename(renderPath, path.extname(renderPath));
  const generatedAudio = path.join(paths.generatedDir, "audio.wav");
  const size = renderedSize(paths, short, renderPath);
  const media = await runMediaQa({
    paths,
    renderPath,
    mode: "full",
    jobId: `${short.id}-qa-${renderName}`,
    expected: {
      width: size.width,
      height: size.height,
      fps: short.fps,
      durationInFrames: short.durationInFrames,
      loop: true,
      hasAudio: true,
    },
    generatedAudioPath: fs.existsSync(generatedAudio) ? generatedAudio : null,
    reportName: renderName,
  });

  const checks = [...media.checks, ...shortRecordChecks(short)];
  const summary = summarize(checks);
  const report = QaReport.parse({
    schemaVersion: SCHEMA_VERSION,
    item: path.relative(REPO_ROOT, paths.dir).split(path.sep).join("/"),
    render: path.relative(paths.dir, renderPath).split(path.sep).join("/"),
    createdAt: new Date().toISOString(),
    verdict: verdict(summary),
    summary,
    file: media.file,
    tools: media.tools,
    checks,
    overrides: [],
  });
  writeJsonAtomic(path.join(paths.qaDir, `${renderName}.qa.json`), report);
  fs.writeFileSync(path.join(paths.qaDir, `${renderName}.qa.md`), reportToMarkdown(report), "utf8");
  return report;
}
