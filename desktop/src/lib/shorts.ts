// A Short as the studio shows it: the engine's files checked against the engine's own contracts,
// and the workflow state (spec §26.4) derived from them. Nothing here is stored; every state comes
// from a file the engine wrote.
import { GeneratorResult, type GeneratorSpec } from "@engine/domain/contracts/generator.ts";
import { QaReport } from "@engine/domain/qa.ts";
import { RenderJob } from "@engine/domain/render-job.ts";
import { ShortFile } from "@engine/domain/short.ts";
import { approvedRender, UploadMetadata, uploadProblems } from "@engine/domain/upload.ts";
import type { z } from "zod";
import type { FileRef, RawRender, RawShort, TaskInfo } from "./ipc.ts";

export interface RenderView extends FileRef {
  kind: "preview" | "final";
  version: number | null;
  /** "final-v002" or "preview". */
  name: string;
  qa: QaReport | null;
  qaProblem: string | null;
}

export interface ShortView {
  folder: string;
  dir: string;
  short: ShortFile | null;
  /** Files that are missing or do not match their contract. */
  problems: string[];
  result: GeneratorResult | null;
  upload: UploadMetadata | null;
  /** upload.json as written, even when it does not match the contract (the form starts from it). */
  uploadRaw: unknown;
  uploadProblem: string | null;
  /** Finals newest first, then the preview. */
  renders: RenderView[];
  latestFinal: RenderView | null;
  preview: RenderView | null;
  stills: FileRef[];
  cover: FileRef | null;
  jobs: RenderJob[];
  hasEngineLog: boolean;
}

function problemText(file: string, error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${file} does not match its contract (${where}${issue?.message ?? "invalid"})`;
}

function check<T>(schema: z.ZodType<T>, value: unknown, file: string, problems: string[]): T | null {
  if (value === null || value === undefined) return null;
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  problems.push(problemText(file, parsed.error));
  return null;
}

function renderView(raw: RawRender, problems: string[]): RenderView {
  const name = raw.rel.split("/").at(-1)?.replace(/\.mp4$/, "") ?? raw.rel;
  const local: string[] = [];
  const qa = check(QaReport, raw.qa, `qa/${name}.qa.json`, local);
  const qaProblem = raw.qaError ?? local[0] ?? null;
  if (qaProblem) problems.push(qaProblem);
  return {
    rel: raw.rel,
    path: raw.path,
    sizeBytes: raw.sizeBytes,
    modifiedMs: raw.modifiedMs,
    kind: raw.kind,
    version: raw.version,
    name,
    qa,
    qaProblem,
  };
}

export function toView(raw: RawShort): ShortView {
  const problems: string[] = [];
  if (raw.shortError) problems.push(raw.shortError);
  const short = check(ShortFile, raw.short, "short.json", problems);
  if (raw.resultError) problems.push(raw.resultError);
  const result = check(GeneratorResult, raw.result, "generated/result.json", problems);
  const uploadIssues: string[] = [];
  const upload = check(UploadMetadata, raw.upload, "upload.json", uploadIssues);
  const renders = raw.renders.map((r) => renderView(r, problems));
  const jobs = raw.jobs.flatMap((job) => {
    const parsed = RenderJob.safeParse(job);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    folder: raw.folder,
    dir: raw.dir,
    short,
    problems,
    result,
    upload,
    uploadRaw: raw.upload,
    uploadProblem: raw.uploadError ?? uploadIssues[0] ?? null,
    renders,
    latestFinal: renders.find((r) => r.kind === "final") ?? null,
    preview: renders.find((r) => r.kind === "preview") ?? null,
    stills: raw.stills,
    cover: raw.cover,
    jobs,
    hasEngineLog: raw.hasEngineLog,
  };
}

export const GENERATOR_NAMES: Record<GeneratorSpec["type"], string> = {
  "orbit-grid": "Orbit grid",
  "sorting-machine": "Sorting machine",
  "escape-rings": "Escape rings",
  "states-race": "States race",
  "glass-count": "Glass count",
  "car-survival": "Car survival",
};

/** "8 states · 3 legs": the parameters that tell two Shorts of one generator apart. */
export function generatorSummary(spec: GeneratorSpec): string {
  switch (spec.type) {
    case "orbit-grid":
      return `${spec.rings} rings · ${spec.perRing} per ring`;
    case "sorting-machine":
      return `${spec.count} chips · ${spec.algorithm}`;
    case "escape-rings":
      return `${spec.rings} rings`;
    case "states-race":
      return `${spec.states.length} states · ${spec.legs} ${spec.legs === 1 ? "leg" : "legs"}`;
    case "glass-count":
      return `${spec.states.length} marbles`;
    case "car-survival":
      return `${spec.cars.length} cars`;
  }
}

// ---------------------------------------------------------------------------
// The station line: the Shorts workflow, each station's state read from the files.
// ---------------------------------------------------------------------------

export type StationId = "generated" | "preview" | "final" | "qa" | "approved" | "uploaded";
export type StationState = "done" | "warn" | "fail" | "todo" | "running";

export interface Station {
  id: StationId;
  label: string;
  state: StationState;
  detail: string;
}

/** The render preset a render task runs, from its command line (null for a retry). */
export function taskPreset(task: Pick<TaskInfo, "command">): string | null {
  return /--preset=(\w+)/.exec(task.command)?.[1] ?? null;
}

/** Which station an unfinished task is working on. A retry renders with its failed job's preset. */
export function stationOfTask(task: Pick<TaskInfo, "kind" | "command">, jobs: readonly RenderJob[] = []): StationId | null {
  switch (task.kind) {
    case "make-short":
    case "generate":
      return "generated";
    case "render":
      return (taskPreset(task) ?? retriedPreset(task, jobs)) === "preview" ? "preview" : "final";
    case "qa":
      return "qa";
    case "approve":
      return "approved";
    case "youtube-upload":
      return "uploaded";
    default:
      return null;
  }
}

function retriedPreset(task: Pick<TaskInfo, "command">, jobs: readonly RenderJob[]): string | null {
  const jobId = /--retry=(\S+)/.exec(task.command)?.[1];
  return jobs.find((job) => job.jobId === jobId)?.preset ?? null;
}

function qaStation(final: RenderView | null): Pick<Station, "state" | "detail"> {
  if (!final) return { state: "todo", detail: "Needs a final" };
  if (!final.qa) return { state: "todo", detail: `${final.name} not checked` };
  const { pass, warn, fail } = final.qa.summary;
  const total = pass + warn + fail;
  if (final.qa.verdict === "fail") return { state: "fail", detail: `${fail} of ${total} failed` };
  if (final.qa.verdict === "pass-with-warnings") return { state: "warn", detail: `${warn} ${warn === 1 ? "warning" : "warnings"}` };
  return { state: "done", detail: `${pass} of ${total} passed` };
}

export function stations(view: ShortView, active: readonly Pick<TaskInfo, "kind" | "command">[] = []): Station[] {
  const { short, result, preview, latestFinal } = view;
  const approved = short ? approvedRender(short) : null;
  const list: Station[] = [
    {
      id: "generated",
      label: "Generated",
      ...(result
        ? result.warnings.length > 0
          ? { state: "warn" as const, detail: `${result.warnings.length} engine ${result.warnings.length === 1 ? "warning" : "warnings"}` }
          : { state: "done" as const, detail: `${result.eventCount} sound events` }
        : { state: "todo" as const, detail: "Not generated" }),
    },
    {
      id: "preview",
      label: "Preview",
      ...(preview ? { state: "done" as const, detail: "preview.mp4" } : { state: "todo" as const, detail: "No preview" }),
    },
    {
      id: "final",
      label: "Final",
      ...(latestFinal ? { state: "done" as const, detail: latestFinal.name } : { state: "todo" as const, detail: "No final" }),
    },
    { id: "qa", label: "QA", ...qaStation(latestFinal) },
    {
      id: "approved",
      label: "Approved",
      ...(!approved
        ? { state: "todo" as const, detail: "Not approved" }
        : latestFinal && approved !== latestFinal.rel
          ? { state: "warn" as const, detail: `${approved.split("/").at(-1)?.replace(".mp4", "")}, not the newest` }
          : { state: "done" as const, detail: approved.split("/").at(-1)?.replace(".mp4", "") ?? approved }),
    },
    {
      id: "uploaded",
      label: "Uploaded",
      ...(short?.youtube ? { state: "done" as const, detail: short.youtube.videoId } : { state: "todo" as const, detail: "Not uploaded" }),
    },
  ];
  const working = new Set(active.map((task) => stationOfTask(task, view.jobs)).filter((s): s is StationId => s !== null));
  return list.map((station) => (working.has(station.id) ? { ...station, state: "running", detail: "Working…" } : station));
}

// ---------------------------------------------------------------------------
// What to do next, from what is actually missing.
// ---------------------------------------------------------------------------

export type NextActionKind = "fix" | "generate" | "render-preview" | "render-final" | "qa" | "review" | "publish" | "done";

export interface NextAction {
  kind: NextActionKind;
  text: string;
}

export function nextAction(view: ShortView): NextAction {
  const { short, result, preview, latestFinal } = view;
  if (!short) return { kind: "fix", text: view.problems[0] ?? "short.json is missing" };
  if (!result) return { kind: "generate", text: "Generate the motion and sound" };
  if (!preview && !latestFinal) return { kind: "render-preview", text: "Render a preview to review" };
  if (!latestFinal) return { kind: "render-final", text: "Render the final at 1080×1920" };
  if (!latestFinal.qa) return { kind: "qa", text: `Run QA on ${latestFinal.name}` };
  if (latestFinal.qa.verdict === "fail") return { kind: "review", text: `${latestFinal.name} failed QA: fix it and render again` };
  if (short.youtube) return { kind: "done", text: `On YouTube as ${short.youtube.videoId}` };
  if (approvedRender(short) !== latestFinal.rel) return { kind: "review", text: `Watch ${latestFinal.name} and approve it` };
  return { kind: "publish", text: "Check the upload details and upload as Private" };
}

// ---------------------------------------------------------------------------
// The library's groups.
// ---------------------------------------------------------------------------

export type LibraryGroup = "all" | "in-progress" | "review" | "approved" | "uploaded";

export function groupOf(view: ShortView): Exclude<LibraryGroup, "all"> {
  const short = view.short;
  if (short?.youtube) return "uploaded";
  if (short && view.latestFinal && approvedRender(short) === view.latestFinal.rel) return "approved";
  if (view.latestFinal?.qa && view.latestFinal.qa.verdict !== "fail") return "review";
  return "in-progress";
}

export const GROUP_LABELS: Record<LibraryGroup, string> = {
  all: "All",
  "in-progress": "In progress",
  review: "Ready for review",
  approved: "Approved",
  uploaded: "On YouTube",
};

// ---------------------------------------------------------------------------
// Publishing: the uploader's own gate, run on the files as they are now.
// ---------------------------------------------------------------------------

/** Everything that stops an upload, as `npm run youtube -- check` would list it. */
export function publishProblems(view: ShortView): string[] {
  if (!view.short) return ["short.json is missing or invalid"];
  if (!view.upload) {
    return [view.uploadProblem ?? "There is no upload.json yet: fill in the title, description and tags"];
  }
  const render = approvedRender(view.short);
  const approved = render ? view.renders.find((r) => r.rel === render) : undefined;
  const problems = uploadProblems({
    short: view.short,
    metadata: view.upload,
    qa: approved?.qa ?? null,
    renderSize: approved ? approved.sizeBytes : null,
  });
  if (view.upload.cover && !view.cover) {
    problems.push("upload.json asks for a cover that is not rendered yet");
  }
  return problems;
}
