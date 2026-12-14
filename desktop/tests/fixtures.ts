// Contract-valid engine files for tests, built small and changed per case.
import type { RawRender, RawShort } from "../src/lib/ipc.ts";

export function shortFile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "1.0",
    id: "S0007",
    slug: "west-8",
    workingTitle: "Which Western state wins?",
    generator: { type: "states-race", states: ["CA", "WA", "OR", "NV"], legs: 2 },
    sound: { key: { tonic: "E", scale: "major-pentatonic" }, material: "glass", reverb: 0.3 },
    seed: 4,
    fps: 30,
    durationInFrames: 900,
    width: 1080,
    height: 1920,
    variationNote: "Western states, trapdoors on every course",
    status: "draft",
    approvals: [],
    performance: [],
    createdAt: "2026-12-14T07:13:13.451Z",
    updatedAt: "2026-12-14T07:13:13.451Z",
    ...overrides,
  };
}

export function result(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const manifest = (file: string, objects: number) => ({
    file,
    dtype: "float32",
    byteOrder: "little",
    frames: 900,
    objects,
    channels: ["x", "y"],
  });
  return {
    schemaVersion: "1.0",
    jobId: "S0007-gen",
    engineVersion: "0.6.0",
    configHash: "a".repeat(64),
    generator: { type: "states-race", states: ["CA", "WA", "OR", "NV"], legs: 2 },
    fps: 30,
    durationInFrames: 900,
    width: 1080,
    height: 1920,
    loop: true,
    motion: manifest("motion.bin", 4),
    scene: manifest("scene.bin", 1),
    eventsFile: "events.json",
    eventCount: 312,
    audio: {
      file: "audio.wav",
      sampleRate: 48000,
      channels: 2,
      samples: 1440000,
      peakDbfs: -1.6,
      integratedLufs: -14,
      truePeakDbtp: -1.5,
      limiterReductionDb: 3,
    },
    loopClosureError: 0,
    warnings: [],
    layoutFile: "layout.json",
    ...overrides,
  };
}

export function qaReport(render: string, verdict: "pass" | "pass-with-warnings" | "fail", sizeBytes = 2048): Record<string, unknown> {
  const summary = verdict === "pass" ? { pass: 21, warn: 0, fail: 0 } : verdict === "fail" ? { pass: 18, warn: 0, fail: 3 } : { pass: 19, warn: 2, fail: 0 };
  return {
    schemaVersion: "1.0",
    item: "shorts/S0007-west-8",
    render,
    createdAt: "2026-12-14T08:00:00.000Z",
    verdict,
    summary,
    file: {
      container: "mov,mp4",
      videoCodec: "h264",
      width: 1080,
      height: 1920,
      fps: 30,
      frames: 900,
      durationSeconds: 30,
      audioCodec: "aac",
      audioSampleRate: 48000,
      audioChannels: 2,
      audioDurationSeconds: 30,
      sizeBytes,
    },
    tools: { ffmpeg: "9.1" },
    checks: [{ id: "container", group: "technical", status: "pass", message: "MP4 container", details: {} }],
    overrides: [],
  };
}

export function render(rel: string, qa: unknown = null, sizeBytes = 2048): RawRender {
  const version = /final-v(\d{3})\.mp4$/.exec(rel)?.[1];
  return {
    rel,
    path: `E:\\engine-editor\\shorts\\S0007-west-8\\${rel.replaceAll("/", "\\")}`,
    sizeBytes,
    modifiedMs: 1_765_000_000_000,
    kind: rel.startsWith("output/") ? "final" : "preview",
    version: version ? Number(version) : null,
    qa,
    qaError: null,
  };
}

export function raw(overrides: Partial<RawShort> = {}): RawShort {
  return {
    folder: "S0007-west-8",
    dir: "E:\\engine-editor\\shorts\\S0007-west-8",
    short: shortFile(),
    shortError: null,
    result: null,
    resultError: null,
    upload: null,
    uploadError: null,
    renders: [],
    stills: [],
    cover: null,
    jobs: [],
    hasEngineLog: false,
    ...overrides,
  };
}

export const UPLOAD = {
  title: "Which Western State Wins? Marble Race 🏁",
  description: "4 Western states race down a course of trapdoors.",
  tags: ["marble race", "states"],
  categoryId: "24",
  madeForKids: false,
};
