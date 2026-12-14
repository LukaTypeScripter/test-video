import type { RenderJob } from "@engine/domain/render-job.ts";
import { FileText, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { JobBadge } from "../../components/Badge.tsx";
import { TextView } from "../../components/LogView.tsx";
import { useSubmit } from "../../lib/app.ts";
import { formatDateTime, formatDuration } from "../../lib/format.ts";
import { api, errorText, type TaskInfo } from "../../lib/ipc.ts";
import type { ShortView } from "../../lib/shorts.ts";

const STAGES = ["browser", "bundle", "select", "render", "validate"];

function outputName(job: RenderJob): string {
  return job.outputPath?.split(/[\\/]/).at(-1) ?? "—";
}

function JobLog({ folder, job }: { folder: string; job: RenderJob }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setText(null);
    setError(null);
    api.readText(folder, `output/jobs/${job.jobId}.log`).then(
      (t) => live && setText(t),
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [folder, job.jobId, job.status]);
  if (error) return <div className="callout callout-danger">{error}</div>;
  return <TextView text={text ?? "Reading the log…"} className="log-tall" />;
}

export function RendersTab({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const [open, setOpen] = useState<string | null>(null);
  const rendering = working.some((t) => t.kind === "render");
  const job = view.jobs.find((j) => j.jobId === open) ?? null;

  if (view.jobs.length === 0) {
    return (
      <div className="empty empty-quiet">
        <p>Every render leaves a job record in output/jobs/: its settings, stages, timings and log. None yet.</p>
      </div>
    );
  }

  return (
    <div className="renders">
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Job</th>
              <th>Preset</th>
              <th>Status</th>
              <th>Output</th>
              <th className="num">Resolution</th>
              <th className="num">Took</th>
              <th>Started</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {view.jobs.map((j) => {
              const retryable = j.status === "failed" || j.status === "cancelled";
              return (
                <tr key={j.jobId} className={open === j.jobId ? "is-selected" : undefined}>
                  <td className="mono">{j.jobId}</td>
                  <td>{j.preset}</td>
                  <td>
                    <JobBadge status={j.status} />
                  </td>
                  <td className="mono">{j.status === "completed" ? outputName(j) : j.error ? <span className="danger-text">{j.error}</span> : j.stage}</td>
                  <td className="num mono">
                    {j.settings.width}×{j.settings.height}
                  </td>
                  <td className="num mono">{j.elapsedMs !== null ? formatDuration(j.elapsedMs) : "—"}</td>
                  <td className="muted">{formatDateTime(Date.parse(j.createdAt))}</td>
                  <td className="cell-actions">
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(open === j.jobId ? null : j.jobId)} aria-expanded={open === j.jobId}>
                      <FileText size={14} /> Log
                    </button>
                    {retryable && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={rendering}
                        title="Render again with exactly the same settings and input"
                        onClick={() => void submit({ kind: "render", folder: view.folder, preset: j.preset, retry: j.jobId })}
                      >
                        <RotateCcw size={14} /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {job && (
        <section className="panel">
          <div className="panel-head">
            <h2 className="mono">{job.jobId}</h2>
            <span className="muted small">
              crf {job.settings.crf} · x264 {job.settings.x264Preset} · {job.settings.concurrency} workers · gl {job.settings.gl}
            </span>
          </div>
          {Object.keys(job.timings).length > 0 && (
            <dl className="facts facts-row">
              {STAGES.filter((s) => job.timings[s] !== undefined).map((stage) => (
                <div key={stage}>
                  <dt>{stage}</dt>
                  <dd className="mono">{formatDuration(job.timings[stage] ?? 0)}</dd>
                </div>
              ))}
            </dl>
          )}
          <JobLog folder={view.folder} job={job} />
        </section>
      )}
    </div>
  );
}
