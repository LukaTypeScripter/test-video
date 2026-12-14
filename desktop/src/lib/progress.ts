// Truthful progress for running tasks, read from what the scripts print. Spec §11.3: no fake
// percentages; when a script reports no numbers, the stage is shown instead.
import type { OutputLine, TaskInfo } from "./ipc.ts";

export interface RenderProgress {
  rendered: number;
  encoded: number;
  total: number;
  /** 0–1. */
  fraction: number;
}

/** The render's counter: "  450/900 rendered, 430 encoded (49%)". */
export function parseRenderProgress(line: string): RenderProgress | null {
  const match = /(\d+)\/(\d+) rendered, (\d+) encoded \((\d+)%\)/.exec(line);
  if (!match) return null;
  const [, rendered, total, encoded, percent] = match.map(Number) as [number, number, number, number, number];
  return { rendered, total, encoded, fraction: Math.min(1, percent / 100) };
}

export interface TaskPhase {
  label: string;
  /** null when the script reports no measurable progress. */
  fraction: number | null;
}

export function taskPhase(task: TaskInfo, lastLine: string | null): TaskPhase {
  if (task.status === "queued") return { label: "Waiting in the queue", fraction: null };
  if (task.status !== "running") return { label: statusLabel(task), fraction: null };
  if (task.cancelRequested) return { label: task.forceStopped ? "Stopping…" : "Cancelling…", fraction: null };
  if (task.kind === "render") {
    const progress = lastLine ? parseRenderProgress(lastLine) : null;
    if (!progress) return { label: "Preparing: browser, bundle, composition", fraction: null };
    if (progress.fraction >= 1) return { label: "Validating the output", fraction: 1 };
    return { label: `Rendering ${progress.rendered} of ${progress.total} frames`, fraction: progress.fraction };
  }
  const labels: Partial<Record<TaskInfo["kind"], string>> = {
    "make-short": "Running the generator",
    generate: "Running the generator",
    qa: "Checking the render",
    still: "Rendering stills",
    approve: "Recording the approval",
    "youtube-check": "Checking the upload gates",
    "youtube-cover": "Rendering the cover",
    "youtube-upload": "Uploading to YouTube",
    doctor: "Checking tools",
  };
  return { label: labels[task.kind] ?? "Running", fraction: null };
}

export function statusLabel(task: Pick<TaskInfo, "status" | "forceStopped">): string {
  switch (task.status) {
    case "queued":
      return "Queued";
    case "running":
      return "Running";
    case "succeeded":
      return "Done";
    case "failed":
      return "Failed";
    case "cancelled":
      return task.forceStopped ? "Stopped" : "Cancelled";
  }
}

/** Adds a streamed line to a log the way the Rust side keeps it (src-tauri/src/tasks.rs push_line). */
export function pushLine(log: OutputLine[], line: OutputLine): void {
  const last = log.at(-1);
  if (line.replace && last && last.live && last.stream === line.stream) {
    log[log.length - 1] = line;
  } else {
    log.push(line);
  }
}

/** The newest non-empty line on stdout: where a render's counter is. */
/** A finished task never runs again (a retry is a new task), so a late update cannot reopen it. */
export function newerTask(before: TaskInfo | undefined, incoming: TaskInfo): TaskInfo {
  return before && isFinished(before) && !isFinished(incoming) ? before : incoming;
}

export function isFinished(task: Pick<TaskInfo, "status">): boolean {
  return task.status !== "queued" && task.status !== "running";
}

/** A running upload is left to finish: stopped, it could leave a video on YouTube with no record. */
export function canStop(task: Pick<TaskInfo, "kind" | "status">): boolean {
  return task.status === "queued" || (task.status === "running" && task.kind !== "youtube-upload");
}

/**
 * The Rust side's copy of a log, joined with the lines that streamed in while it was fetched. The
 * copy may already hold the first of those lines; they are not repeated.
 */
export function mergeLog(fetched: readonly OutputLine[], streamed: readonly OutputLine[]): OutputLine[] {
  const same = (a: OutputLine, b: OutputLine): boolean => a.stream === b.stream && a.text === b.text;
  let overlap = Math.min(fetched.length, streamed.length);
  while (overlap > 0 && !streamed.slice(0, overlap).every((line, i) => same(line, fetched[fetched.length - overlap + i] as OutputLine))) overlap--;
  return [...fetched, ...streamed.slice(overlap)];
}

export function lastOutLine(log: readonly OutputLine[]): string | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const line = log[i];
    if (line && line.stream === "out" && line.text.trim() !== "") return line.text;
  }
  return null;
}
