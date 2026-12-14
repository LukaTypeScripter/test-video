// The Publish tab's form: upload.json as editable fields, checked by the engine's UploadMetadata
// contract, and the approval note in the shape the approve script records.
import { DESCRIPTION_MAX_BYTES, machineMentions, TAGS_MAX_CHARS, tagsLength, TITLE_MAX, UploadMetadata } from "@engine/domain/upload.ts";

export interface UploadForm {
  title: string;
  description: string;
  /** Comma-separated, as typed. */
  tags: string;
  categoryId: string;
  /** "" until the creator decides. */
  madeForKids: "" | "yes" | "no";
  coverOn: boolean;
  coverFrame: number;
  coverHeadline: string;
  coverTop: number;
}

export const CATEGORIES: { id: string; name: string }[] = [
  { id: "24", name: "Entertainment" },
  { id: "28", name: "Science & Technology" },
  { id: "27", name: "Education" },
  { id: "22", name: "People & Blogs" },
];

const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);

/** The form from upload.json as written, even when it breaks the contract, so nothing typed is lost. */
export function formFrom(raw: unknown, fallbackTitle: string, frames: number): UploadForm {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cover = r.cover && typeof r.cover === "object" ? (r.cover as Record<string, unknown>) : null;
  return {
    title: text(r.title, fallbackTitle),
    description: text(r.description),
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string").join(", ") : "",
    categoryId: text(r.categoryId, "24"),
    madeForKids: r.madeForKids === true ? "yes" : r.madeForKids === false ? "no" : "",
    coverOn: cover !== null,
    coverFrame: typeof cover?.frame === "number" ? cover.frame : Math.round(frames * 0.55),
    coverHeadline: text(cover?.headline),
    coverTop: typeof cover?.headlineTop === "number" ? cover.headlineTop : 0.18,
  };
}

export function splitTags(tags: string): string[] {
  return tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** The object the form would save, before checking. */
export function draftOf(form: UploadForm): Record<string, unknown> {
  return {
    title: form.title.trim(),
    description: form.description,
    tags: splitTags(form.tags),
    categoryId: form.categoryId,
    ...(form.madeForKids === "" ? {} : { madeForKids: form.madeForKids === "yes" }),
    ...(form.coverOn ? { cover: { frame: form.coverFrame, headline: form.coverHeadline.trim(), headlineTop: form.coverTop } } : {}),
  };
}

export interface UploadFormCheck {
  metadata: UploadMetadata | null;
  /** The contract's complaints, by field. */
  errors: Partial<Record<"title" | "description" | "tags" | "categoryId" | "cover", string>>;
  /** Words that say the video was made by code or AI: the creator never wants that said. */
  mentions: string[];
  counts: { title: number; descriptionBytes: number; tags: number };
  limits: { title: number; descriptionBytes: number; tags: number };
}

export function checkUploadForm(form: UploadForm, frames: number): UploadFormCheck {
  const draft = draftOf(form);
  const parsed = UploadMetadata.safeParse(draft);
  const errors: UploadFormCheck["errors"] = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "title" || field === "description" || field === "tags" || field === "categoryId" || field === "cover") {
        errors[field] ??= field === "cover" && issue.path[1] ? `${String(issue.path[1])}: ${issue.message}` : issue.message;
      }
    }
  }
  if (form.coverOn && (form.coverFrame < 0 || form.coverFrame >= frames)) errors.cover ??= `The frame must be between 0 and ${frames - 1}`;
  const tags = splitTags(form.tags);
  return {
    metadata: parsed.success && !errors.cover ? parsed.data : null,
    errors,
    mentions: machineMentions({ title: form.title, description: form.description }),
    counts: { title: form.title.trim().length, descriptionBytes: new TextEncoder().encode(form.description).length, tags: tagsLength(tags) },
    limits: { title: TITLE_MAX, descriptionBytes: DESCRIPTION_MAX_BYTES, tags: TAGS_MAX_CHARS },
  };
}

/** The approval note as the approve script records it: who, when, where, and the creator's words. */
export function approvalNote(words: string, date: Date): string {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  return `Creator, ${day}, in the desktop app: "${words.trim().replaceAll('"', "'")}"`;
}

/** The creator's own words must say something, even just "ok". */
export const APPROVAL_WORDS_MIN = 2;
