import { z } from "zod";
import { Dimension, Fps, PositiveInt, SchemaVersion } from "./contracts/common.ts";
import { GeneratorSpec, SoundDesign } from "./contracts/generator.ts";

export const ShortStatus = z.enum(["draft", "generated", "previewed", "rendered", "approved"]);

/** Recorded only by the creator. Scripts never write approvals. */
export const Approval = z.strictObject({
  gate: z.literal("final"),
  renderFile: z.string().min(1),
  approvedBy: z.literal("creator"),
  at: z.string(),
  note: z.string(),
});

/** Real numbers copied from YouTube Studio. Never estimated. */
export const PerformanceEntry = z.strictObject({
  recordedAt: z.string(),
  source: z.literal("youtube-studio"),
  daysSincePublish: z.int().min(0),
  views: z.int().min(0),
  averageViewDurationSeconds: z.number().min(0),
  averagePercentageViewed: z.number().min(0),
  likes: z.int().min(0),
  subscribersGained: z.int(),
});

export const ShortFile = z.strictObject({
  schemaVersion: SchemaVersion,
  id: z.string().regex(/^S\d{4}$/),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  workingTitle: z.string().min(1),
  generator: GeneratorSpec,
  /** Key, material and room. Shorts made before sound design existed get defaults from their seed. */
  sound: SoundDesign.optional(),
  seed: z.int().min(0).max(4294967295),
  fps: Fps,
  durationInFrames: PositiveInt,
  width: Dimension,
  height: Dimension,
  /** How this Short differs from earlier ones in concept, generator or treatment (spec §26.2). */
  variationNote: z.string(),
  status: ShortStatus,
  approvals: z.array(Approval),
  performance: z.array(PerformanceEntry),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ShortFile = z.infer<typeof ShortFile>;
export type ShortStatus = z.infer<typeof ShortStatus>;

/** Shorts are 15–45 seconds (spec §26.2). Shorter test items are allowed but flagged by QA. */
export const SHORT_SECONDS = { min: 15, max: 45 } as const;
