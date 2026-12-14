import { z } from "zod";
import { Dimension, Fps, Id, PositiveInt, SchemaVersion } from "./common.ts";

export const QaStatus = z.enum(["pass", "warn", "fail"]).meta({ id: "QaStatus" });

export const QaGroup = z
  .enum(["technical", "picture", "audio", "loop", "variation", "editorial"])
  .meta({ id: "QaGroup" });

export const QaCheck = z
  .strictObject({
    id: z.string().min(1),
    group: QaGroup,
    status: QaStatus,
    message: z.string(),
    details: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  })
  .meta({ id: "QaCheck" });

export const MediaExpectations = z
  .strictObject({
    width: Dimension,
    height: Dimension,
    fps: Fps,
    durationInFrames: PositiveInt,
    loop: z.boolean(),
    hasAudio: z.boolean(),
  })
  .meta({ id: "MediaExpectations" });

export const MediaThresholds = z
  .strictObject({
    loudnessTargetLufs: z.number().min(-40).max(0),
    loudnessToleranceLu: z.number().min(0).max(20),
    maxSilenceSeconds: z.number().positive(),
    maxFreezeSeconds: z.number().positive(),
    clippingWarnDbfs: z.number().max(0),
  })
  .meta({ id: "MediaThresholds" });

/** Written by TypeScript, read by Python. */
export const MediaQaJob = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    mode: z.enum(["probe", "full"]).describe("probe: technical checks only. full: every media check."),
    renderPath: z.string().min(1),
    generatedAudioPath: z.string().min(1).nullable(),
    expected: MediaExpectations,
    thresholds: MediaThresholds,
    ffmpegPath: z.string().min(1),
    ffprobePath: z.string().min(1),
    outputPath: z.string().min(1),
  })
  .meta({ id: "MediaQaJob" });

export const FileMetadata = z
  .strictObject({
    container: z.string(),
    videoCodec: z.string(),
    width: z.int(),
    height: z.int(),
    fps: z.number(),
    frames: z.int(),
    durationSeconds: z.number(),
    audioCodec: z.string().nullable(),
    audioSampleRate: z.int().nullable(),
    audioChannels: z.int().nullable(),
    audioDurationSeconds: z.number().nullable(),
    sizeBytes: z.int(),
  })
  .meta({ id: "FileMetadata" });

/** Written by Python, read by TypeScript. */
export const MediaQaResult = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    renderPath: z.string(),
    checkedAt: z.string().describe("ISO 8601 timestamp."),
    tools: z.record(z.string(), z.string()),
    file: FileMetadata.nullable(),
    checks: z.array(QaCheck),
  })
  .meta({ id: "MediaQaResult" });

export type QaCheck = z.infer<typeof QaCheck>;
export type QaStatus = z.infer<typeof QaStatus>;
export type MediaQaJob = z.infer<typeof MediaQaJob>;
export type MediaQaResult = z.infer<typeof MediaQaResult>;
export type MediaThresholds = z.infer<typeof MediaThresholds>;
