import { z } from "zod";
import type { QaReport } from "./qa.ts";
import type { ShortFile } from "./short.ts";

// YouTube's limits on video metadata (YouTube Data API, videos resource).
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX_BYTES = 5000;
export const TAGS_MAX_CHARS = 500;

const noAngleBrackets = (text: string) => !/[<>]/.test(text);

/** How YouTube counts tags: each tag's length, plus quotes around tags with spaces, plus commas between. */
export function tagsLength(tags: readonly string[]): number {
  return tags.reduce((sum, tag) => sum + tag.length + (tag.includes(" ") ? 2 : 0), 0) + Math.max(tags.length - 1, 0);
}

/** The cover image: a frame of the Short with a hook headline over it. */
export const CoverSpec = z.strictObject({
  frame: z.int().min(0),
  headline: z.string().min(1).max(24).describe("Short and readable at thumbnail size."),
  /** Where the headline sits, as a share of the height from the top: clear of the counter and the action. */
  headlineTop: z.number().min(0.05).max(0.8),
});

/** What a Short is uploaded with: the creator reads it before approving. Stored as upload.json next to short.json. */
export const UploadMetadata = z.strictObject({
  title: z
    .string()
    .min(1)
    .max(TITLE_MAX)
    .refine(noAngleBrackets, "YouTube does not allow < or > in titles"),
  description: z
    .string()
    .refine((text) => new TextEncoder().encode(text).length <= DESCRIPTION_MAX_BYTES, `at most ${DESCRIPTION_MAX_BYTES} bytes`)
    .refine(noAngleBrackets, "YouTube does not allow < or > in descriptions"),
  tags: z
    .array(z.string().min(1))
    .refine((tags) => tagsLength(tags) <= TAGS_MAX_CHARS, `tags must total at most ${TAGS_MAX_CHARS} characters`),
  /** 28 is Science & Technology, 24 Entertainment. */
  categoryId: z.string().regex(/^\d+$/),
  /** The creator's legal decision (COPPA). Uploads refuse until it is set. */
  madeForKids: z.boolean().optional(),
  cover: CoverSpec.optional(),
});
export type UploadMetadata = z.infer<typeof UploadMetadata>;
export type CoverSpec = z.infer<typeof CoverSpec>;

/** The video resource sent to YouTube. Always Private: only the creator makes a video public. */
export function videoResource(meta: UploadMetadata) {
  if (meta.madeForKids === undefined) throw new Error("madeForKids is the creator's decision and is not set");
  return {
    snippet: {
      title: meta.title,
      description: meta.description,
      tags: meta.tags,
      categoryId: meta.categoryId,
      defaultLanguage: "en",
    },
    status: {
      privacyStatus: "private" as const,
      selfDeclaredMadeForKids: meta.madeForKids,
      embeddable: true,
      license: "youtube" as const,
    },
  };
}

export interface UploadCheck {
  short: ShortFile;
  metadata: UploadMetadata;
  /** The QA report for the approved render, or null if there is none. */
  qa: QaReport | null;
  /** The approved render's size in bytes, or null if the file is missing. */
  renderSize: number | null;
}

/** The render the creator approved most recently, as a path relative to the Short's folder. */
export function approvedRender(short: ShortFile): string | null {
  const finals = short.approvals.filter((a) => a.gate === "final");
  return finals.at(-1)?.renderFile ?? null;
}

/** Everything that stops an upload; empty when it may go ahead. */
export function uploadProblems({ short, metadata, qa, renderSize }: UploadCheck): string[] {
  const problems: string[] = [];
  const render = approvedRender(short);
  if (short.youtube) problems.push(`Already uploaded as ${short.youtube.videoId} on ${short.youtube.uploadedAt}`);
  if (!render) {
    problems.push("The creator has not approved a render yet (npm run approve, on the creator's word)");
  } else {
    if (renderSize === null) problems.push(`The approved render ${render} is missing`);
    if (!qa) {
      problems.push(`No QA report for ${render}: run npm run qa`);
    } else {
      if (qa.render !== render) problems.push(`The QA report is for ${qa.render}, not the approved ${render}`);
      if (qa.verdict === "fail") problems.push(`${render} failed QA`);
      if (renderSize !== null && qa.file && qa.file.sizeBytes !== renderSize) {
        problems.push(`${render} changed after QA (${qa.file.sizeBytes} bytes then, ${renderSize} now): run QA again`);
      }
    }
  }
  if (metadata.madeForKids === undefined) {
    problems.push('upload.json: "madeForKids" is not set. It is the creator\'s legal decision (true or false)');
  }
  for (const words of machineMentions(metadata)) {
    problems.push(`upload.json says the video is made by code or AI ("${words}"): the creator never wants that said`);
  }
  return problems;
}

/**
 * The creator's rule (2026-12-14): a title or description never says the video was generated from
 * code, by a program or by AI. Matches the wordings that say so.
 */
const MADE_BY_MACHINE = /\b(generated|made|created|rendered|produced)\s+(from|with|by|in)\s+(code|a program|software|AI|an AI)\b|\bcode[- ]generated\b|\bAI[- ]generated\b/i;

/** What in the title or description says the video was made by code or AI; empty when nothing does. */
export function machineMentions(meta: Pick<UploadMetadata, "title" | "description">): string[] {
  return [meta.title, meta.description].flatMap((text) => {
    const found = MADE_BY_MACHINE.exec(text);
    return found ? [found[0]] : [];
  });
}

/** The 11-character video id from an id or any YouTube link (watch, shorts, youtu.be, Studio). */
export function videoIdFrom(text: string): string | null {
  const trimmed = text.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = /(?:[?&]v=|\/shorts\/|youtu\.be\/|\/video\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(trimmed);
  return match?.[1] ?? null;
}
