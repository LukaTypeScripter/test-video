import type { QaReport } from "@engine/domain/qa.ts";
import type { RenderJob } from "@engine/domain/render-job.ts";
import type { ReactNode } from "react";
import type { TaskInfo } from "../lib/ipc.ts";
import { statusLabel } from "../lib/progress.ts";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function QaBadge({ qa }: { qa: QaReport | null }) {
  if (!qa) return <Badge tone="neutral">Not checked</Badge>;
  if (qa.verdict === "pass") return <Badge tone="success">QA passed</Badge>;
  if (qa.verdict === "pass-with-warnings") return <Badge tone="warning">QA warnings</Badge>;
  return <Badge tone="danger">QA failed</Badge>;
}

const TASK_TONES: Record<TaskInfo["status"], Tone> = {
  queued: "neutral",
  running: "info",
  succeeded: "success",
  failed: "danger",
  cancelled: "neutral",
};

export function TaskBadge({ task }: { task: Pick<TaskInfo, "status" | "forceStopped"> }) {
  return <Badge tone={TASK_TONES[task.status]}>{statusLabel(task)}</Badge>;
}

const JOB_TONES: Record<RenderJob["status"], Tone> = {
  queued: "neutral",
  preparing: "info",
  rendering: "info",
  finalizing: "info",
  completed: "success",
  failed: "danger",
  cancelled: "neutral",
};

export function JobBadge({ status }: { status: RenderJob["status"] }) {
  return <Badge tone={JOB_TONES[status]}>{status[0]?.toUpperCase() + status.slice(1)}</Badge>;
}
