import { z } from "zod";
import { Dimension, Fps, PositiveInt, SchemaVersion } from "./contracts/common.ts";
import { GeneratorSpec, NOTE_NAMES, SoundDesign } from "./contracts/generator.ts";

export const ShortStatus = z.enum(["draft", "generated", "previewed", "rendered", "approved", "uploaded"]);

/** Recorded only on the creator's word (npm run approve). Generation, rendering and uploading never write approvals. */
export const Approval = z.strictObject({
  gate: z.literal("final"),
  renderFile: z.string().min(1),
  approvedBy: z.literal("creator"),
  at: z.string(),
  note: z.string(),
});

/** Real numbers from YouTube Studio or the YouTube Analytics API. Never estimated. */
export const PerformanceEntry = z.strictObject({
  recordedAt: z.string(),
  source: z.enum(["youtube-studio", "youtube-analytics-api"]),
  daysSincePublish: z.int().min(0),
  views: z.int().min(0),
  averageViewDurationSeconds: z.number().min(0),
  averagePercentageViewed: z.number().min(0),
  likes: z.int().min(0),
  subscribersGained: z.int(),
});

/**
 * The Short's video on YouTube. Uploads by the tools are always Private: only the creator makes a
 * video public. A video the creator uploaded by hand is linked with uploadedBy "creator".
 */
export const YouTubeUpload = z.strictObject({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  uploadedBy: z.enum(["api", "creator"]),
  uploadedAt: z.string(),
  renderFile: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  title: z.string().min(1),
  /** Whether YouTube accepted the cover image; null when none was sent. */
  thumbnail: z.enum(["set", "refused"]).nullable(),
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
  youtube: YouTubeUpload.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ShortFile = z.infer<typeof ShortFile>;
export type ShortStatus = z.infer<typeof ShortStatus>;
export type Approval = z.infer<typeof Approval>;
export type PerformanceEntry = z.infer<typeof PerformanceEntry>;
export type YouTubeUpload = z.infer<typeof YouTubeUpload>;

/**
 * Shorts are 15–60 seconds. Spec §26.2 said 15–45; the creator raised it to 60 on 2026-12-14 for the
 * number-guess Shorts, whose hits run 60–80 s. Shorter test items are allowed but flagged by QA.
 */
export const SHORT_SECONDS = { min: 15, max: 60 } as const;

/** QA passes a variation note of at least this many characters (spec §26.2). */
export const VARIATION_NOTE_MIN = 20;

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
