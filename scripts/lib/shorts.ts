import fs from "node:fs";
import path from "node:path";
import { SCHEMA_VERSION } from "../../src/domain/contracts/common.ts";
import {
  GeneratorJob,
  GeneratorResult,
  type GeneratorSpec,
  NOTE_NAMES,
  type SoundDesign,
} from "../../src/domain/contracts/generator.ts";
import { ShortFile, type ShortStatus } from "../../src/domain/short.ts";
import { ENGINE_DIR, REPO_ROOT } from "./env.ts";
import { readJson, writeJsonAtomic } from "./json-file.ts";
import { runEngine } from "./python.ts";

export const SHORTS_DIR = path.join(REPO_ROOT, "shorts");
export const SHORT_WIDTH = 1080;
export const SHORT_HEIGHT = 1920;
/**
 * -14 LUFS is the level YouTube plays music at. The -1.5 dBTP ceiling leaves room for the AAC
 * encoder, which can push peaks up by about half a decibel (QA warns above -0.5).
 */
const AUDIO = { sampleRate: 48000, loudnessLufs: -14, truePeakDbtp: -1.5 } as const;

/**
 * The sound a Short gets when none is chosen: glass in a major pentatonic key picked from the seed.
 * Stepping by fifths makes neighbouring seeds land in distant keys, so a run of Shorts varies.
 */
export function defaultSound(seed: number): SoundDesign {
  return {
    key: { tonic: NOTE_NAMES[(seed * 7) % 12] ?? "C", scale: "major-pentatonic" },
    material: "glass",
    reverb: 0.3,
  };
}

export interface ShortPaths {
  dir: string;
  shortFile: string;
  generatedDir: string;
  jobFile: string;
  resultFile: string;
  engineLog: string;
  previewsDir: string;
  outputDir: string;
  jobsDir: string;
  qaDir: string;
}

export function shortPaths(dir: string): ShortPaths {
  const abs = path.resolve(REPO_ROOT, dir);
  const generatedDir = path.join(abs, "generated");
  const outputDir = path.join(abs, "output");
  return {
    dir: abs,
    shortFile: path.join(abs, "short.json"),
    generatedDir,
    jobFile: path.join(generatedDir, "job.json"),
    resultFile: path.join(generatedDir, "result.json"),
    engineLog: path.join(generatedDir, "engine.log"),
    previewsDir: path.join(abs, "previews"),
    outputDir,
    jobsDir: path.join(outputDir, "jobs"),
    qaDir: path.join(abs, "qa"),
  };
}

export interface NewShort {
  id: string;
  slug: string;
  workingTitle: string;
  generator: GeneratorSpec;
  /** Defaults to defaultSound(seed). */
  sound?: SoundDesign;
  seed: number;
  seconds: number;
  fps: number;
  variationNote: string;
}

/** Creates <baseDir>/<id>-<slug>/short.json (baseDir defaults to shorts/). Refuses to overwrite an existing Short. */
export function createShort(spec: NewShort, baseDir: string = SHORTS_DIR): ShortPaths {
  const paths = shortPaths(path.join(baseDir, `${spec.id}-${spec.slug}`));
  if (fs.existsSync(paths.shortFile)) throw new Error(`${paths.shortFile} already exists`);
  const now = new Date().toISOString();
  const short = ShortFile.parse({
    schemaVersion: SCHEMA_VERSION,
    id: spec.id,
    slug: spec.slug,
    workingTitle: spec.workingTitle,
    generator: spec.generator,
    sound: spec.sound ?? defaultSound(spec.seed),
    seed: spec.seed,
    fps: spec.fps,
    durationInFrames: Math.round(spec.seconds * spec.fps),
    width: SHORT_WIDTH,
    height: SHORT_HEIGHT,
    variationNote: spec.variationNote,
    status: "draft",
    approvals: [],
    performance: [],
    createdAt: now,
    updatedAt: now,
  });
  writeJsonAtomic(paths.shortFile, short);
  return paths;
}

export function loadShort(paths: ShortPaths): ShortFile {
  return readJson(paths.shortFile, ShortFile);
}

export function setShortStatus(paths: ShortPaths, status: ShortStatus): void {
  const short = loadShort(paths);
  writeJsonAtomic(paths.shortFile, { ...short, status, updatedAt: new Date().toISOString() });
}

function engineVersion(): string {
  const init = fs.readFileSync(path.join(ENGINE_DIR, "src", "invisible_engine", "__init__.py"), "utf8");
  const match = /ENGINE_VERSION\s*=\s*"([^"]+)"/.exec(init);
  if (!match?.[1]) throw new Error("ENGINE_VERSION not found in the engine package");
  return match[1];
}

function sameJob(a: GeneratorJob, b: GeneratorJob): boolean {
  const strip = ({ jobId: _j, outputDir: _o, ...rest }: GeneratorJob) => JSON.stringify(rest);
  return strip(a) === strip(b);
}

/** Checks that every file a result names exists with the declared size. */
export function verifyResultFiles(paths: ShortPaths, result: GeneratorResult): void {
  for (const manifest of [result.motion, result.scene]) {
    const file = path.join(paths.generatedDir, manifest.file);
    const expectedBytes = manifest.frames * manifest.objects * manifest.channels.length * 4;
    const actual = fs.existsSync(file) ? fs.statSync(file).size : -1;
    if (actual !== expectedBytes) throw new Error(`${file} is ${actual} bytes, expected ${expectedBytes}`);
  }
  for (const file of [result.eventsFile, result.audio.file]) {
    if (!fs.existsSync(path.join(paths.generatedDir, file))) throw new Error(`Missing generated file ${file}`);
  }
}

export interface GenerateOutcome {
  result: GeneratorResult;
  reused: boolean;
}

/** Runs the Short's generator, or reuses the previous result when the job and engine version are unchanged. */
export async function generateShort(paths: ShortPaths, options: { force?: boolean } = {}): Promise<GenerateOutcome> {
  const short = loadShort(paths);
  const job = GeneratorJob.parse({
    schemaVersion: SCHEMA_VERSION,
    jobId: `${short.id}-gen`,
    generator: short.generator,
    seed: short.seed,
    fps: short.fps,
    durationInFrames: short.durationInFrames,
    width: short.width,
    height: short.height,
    loop: true,
    audio: { ...AUDIO, design: short.sound ?? defaultSound(short.seed) },
    outputDir: paths.generatedDir,
  });

  if (!options.force && fs.existsSync(paths.jobFile) && fs.existsSync(paths.resultFile)) {
    const previousJob = GeneratorJob.safeParse(JSON.parse(fs.readFileSync(paths.jobFile, "utf8")));
    const previousResult = GeneratorResult.safeParse(JSON.parse(fs.readFileSync(paths.resultFile, "utf8")));
    if (
      previousJob.success &&
      previousResult.success &&
      sameJob(previousJob.data, job) &&
      previousResult.data.engineVersion === engineVersion()
    ) {
      verifyResultFiles(paths, previousResult.data);
      return { result: previousResult.data, reused: true };
    }
  }

  fs.mkdirSync(paths.generatedDir, { recursive: true });
  fs.rmSync(paths.resultFile, { force: true });
  writeJsonAtomic(paths.jobFile, job);
  await runEngine("generate", paths.jobFile, paths.engineLog);
  const result = readJson(paths.resultFile, GeneratorResult);
  if (result.jobId !== job.jobId) throw new Error(`result.json belongs to job ${result.jobId}, expected ${job.jobId}`);
  verifyResultFiles(paths, result);
  setShortStatus(paths, "generated");
  return { result, reused: false };
}
