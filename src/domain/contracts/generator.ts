import { z } from "zod";
import { Dimension, FileName, Fps, Id, PositiveInt, SchemaVersion, Sha256 } from "./common.ts";

// ---------------------------------------------------------------------------
// Generator parameters: one schema per generator, joined in a discriminated union.
// ---------------------------------------------------------------------------

export const OrbitGridParams = z
  .strictObject({
    type: z.literal("orbit-grid"),
    rings: z.int().min(1).max(64),
    perRing: z.int().min(1).max(2000),
    maxRadius: z.number().positive().max(10),
  })
  .meta({
    id: "OrbitGridParams",
    description:
      "Foundation smoke generator. Rings of objects whose turns per loop form a harmonic series, " +
      "so every ring's lead object lines up again at the loop point.",
  });

export const GeneratorSpec = z
  .discriminatedUnion("type", [OrbitGridParams])
  .meta({ id: "GeneratorSpec", description: "Which generator to run, with its parameters." });

export const AudioSettings = z
  .strictObject({
    sampleRate: z.int().min(8000).max(192000),
    peakDbfs: z.number().min(-24).max(0),
  })
  .meta({ id: "AudioSettings" });

/** Written by TypeScript, read by Python. */
export const GeneratorJob = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    generator: GeneratorSpec,
    seed: z.int().min(0).max(4294967295),
    fps: Fps,
    durationInFrames: PositiveInt.max(216000),
    width: Dimension,
    height: Dimension,
    loop: z.boolean(),
    audio: AudioSettings,
    outputDir: z.string().min(1).describe("Absolute folder the engine writes its files into."),
  })
  .meta({ id: "GeneratorJob", description: "A request to run one generator." });

// ---------------------------------------------------------------------------
// Generator output, written by Python and read by TypeScript and the composition.
// ---------------------------------------------------------------------------

export const MotionManifest = z
  .strictObject({
    file: FileName,
    dtype: z.literal("float32"),
    byteOrder: z.literal("little"),
    frames: PositiveInt,
    objects: PositiveInt,
    channels: z.array(z.string().min(1)).min(1),
  })
  .meta({
    id: "MotionManifest",
    description: "Baked per-frame data, laid out as [frames][objects][channels].",
  });

export const SoundEventKind = z
  .enum(["click", "tick", "chime"])
  .meta({ id: "SoundEventKind" });

export const SoundEvent = z
  .strictObject({
    frame: z.int().min(0),
    kind: SoundEventKind,
    value: z.number().min(0).max(1).describe("Maps to pitch."),
    gain: z.number().min(0).max(1),
    pan: z.number().min(-1).max(1),
  })
  .meta({ id: "SoundEvent" });

export const EventsFile = z
  .strictObject({
    schemaVersion: SchemaVersion,
    events: z.array(SoundEvent),
  })
  .meta({ id: "EventsFile" });

export const AudioInfo = z
  .strictObject({
    file: FileName,
    sampleRate: z.int().min(8000).max(192000),
    channels: z.int().min(1).max(2),
    samples: PositiveInt,
    peakDbfs: z.number().min(-120).max(0),
  })
  .meta({ id: "AudioInfo" });

export const GeneratorResult = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    engineVersion: z.string().min(1),
    configHash: Sha256,
    generator: GeneratorSpec,
    fps: Fps,
    durationInFrames: PositiveInt,
    width: Dimension,
    height: Dimension,
    loop: z.boolean(),
    motion: MotionManifest,
    eventsFile: FileName,
    eventCount: z.int().min(0),
    audio: AudioInfo,
    loopClosureError: z.number().min(0),
    warnings: z.array(z.string()),
  })
  .meta({ id: "GeneratorResult", description: "What a generator produced." });

export type GeneratorSpec = z.infer<typeof GeneratorSpec>;
export type GeneratorJob = z.infer<typeof GeneratorJob>;
export type GeneratorResult = z.infer<typeof GeneratorResult>;
export type MotionManifest = z.infer<typeof MotionManifest>;
export type SoundEvent = z.infer<typeof SoundEvent>;
