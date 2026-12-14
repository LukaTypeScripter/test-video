// The app's only door to the engine: typed calls to the Rust commands in src-tauri/src/commands.rs.
// Rust passes the engine's JSON through untouched; lib/shorts.ts checks it against the contracts.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface FileRef {
  /** Relative to the Short's folder, as the engine records it: "output/final-v001.mp4". */
  rel: string;
  path: string;
  sizeBytes: number;
  modifiedMs: number;
}

export interface RawRender extends FileRef {
  kind: "preview" | "final";
  version: number | null;
  qa: unknown;
  qaError: string | null;
}

export interface RawShort {
  folder: string;
  dir: string;
  short: unknown;
  shortError: string | null;
  result: unknown;
  resultError: string | null;
  upload: unknown;
  uploadError: string | null;
  renders: RawRender[];
  stills: FileRef[];
  cover: FileRef | null;
  jobs: unknown[];
  hasEngineLog: boolean;
}

export interface EngineStatus {
  ok: boolean;
  root: string | null;
  shortsDir: string | null;
  flagsDir: string | null;
  node: string | null;
  nodeVersion: string | null;
  problem: string | null;
  rootOverride: string | null;
}

export type TaskKind =
  | "make-short"
  | "generate"
  | "render"
  | "qa"
  | "still"
  | "approve"
  | "youtube-check"
  | "youtube-cover"
  | "youtube-upload"
  | "doctor";

export type TaskStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface TaskInfo {
  id: number;
  kind: TaskKind;
  title: string;
  folder: string | null;
  command: string;
  status: TaskStatus;
  queuedAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  exitCode: number | null;
  cancelRequested: boolean;
  forceStopped: boolean;
  error: string | null;
  lastLine: string | null;
}

export interface OutputLine {
  id: number;
  stream: "out" | "err";
  text: string;
  /** Replaces the previous line when that line is live. */
  replace: boolean;
  /** A progress line that the next line may replace. */
  live: boolean;
}

export type RenderPresetName = "preview" | "standard" | "high";

export type TaskSpec =
  | { kind: "make-short"; flags: [string, string][] }
  | { kind: "regenerate"; folder: string; force: boolean }
  | { kind: "render"; folder: string; preset: RenderPresetName; retry: string | null }
  | { kind: "qa"; folder: string; render: string | null }
  | { kind: "still"; folder: string; frames: number[]; scale: number; safeArea: boolean }
  | { kind: "approve"; folder: string; render: string; note: string }
  | { kind: "youtube-check" | "youtube-cover" | "youtube-upload"; folder: string }
  | { kind: "doctor" };

export const api = {
  engineStatus: () => invoke<EngineStatus>("engine_status"),
  listShorts: () => invoke<RawShort[]>("list_shorts"),
  getShort: (folder: string) => invoke<RawShort>("get_short", { folder }),
  readText: (folder: string, rel: string) => invoke<string>("read_text", { folder, rel }),
  writeUpload: (folder: string, metadata: unknown) => invoke<void>("write_upload", { folder, metadata }),
  submitTask: (spec: TaskSpec) => invoke<TaskInfo>("submit_task", { spec }),
  cancelTask: (id: number) => invoke<void>("cancel_task", { id }),
  listTasks: () => invoke<TaskInfo[]>("list_tasks"),
  taskLog: (id: number) => invoke<OutputLine[]>("task_log", { id }),
  reveal: (folder: string, rel?: string) => invoke<void>("reveal", { folder, rel: rel ?? null }),
  openYoutube: (videoId: string, studio: boolean) => invoke<void>("open_youtube", { videoId, studio }),
  quitApp: () => invoke<void>("quit_app"),
};

export const onTaskUpdate = (handler: (task: TaskInfo) => void): Promise<UnlistenFn> =>
  listen<TaskInfo>("task-update", (event) => handler(event.payload));

export const onTaskOutput = (handler: (line: OutputLine) => void): Promise<UnlistenFn> =>
  listen<OutputLine>("task-output", (event) => handler(event.payload));

export const onCloseRequested = (handler: (active: number) => void): Promise<UnlistenFn> =>
  listen<number>("close-requested", (event) => handler(event.payload));

/** A Short's file as a URL the window can load; the modified time keeps a re-render from showing a stale copy. */
export function fileUrl(file: FileRef): string {
  return `${convertFileSrc(file.path)}?v=${file.modifiedMs}`;
}

export function flagUrl(flagsDir: string, code: string): string {
  return convertFileSrc(`${flagsDir}\\us-${code.toLowerCase()}.png`);
}

/** The message of a rejected command or a thrown error. */
export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}
