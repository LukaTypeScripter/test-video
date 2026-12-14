import type { QaCheckT as QaCheck } from "@engine/domain/qa.ts";
import { AlertTriangle, Check, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { QaBadge } from "../../components/Badge.tsx";
import { useSubmit } from "../../lib/app.ts";
import { formatBytes, formatDateTime } from "../../lib/format.ts";
import type { TaskInfo } from "../../lib/ipc.ts";
import type { ShortView } from "../../lib/shorts.ts";

const GROUP_ORDER: QaCheck["group"][] = ["technical", "picture", "audio", "loop", "variation", "editorial"];
const GROUP_NAMES: Record<QaCheck["group"], string> = {
  technical: "Technical",
  picture: "Picture",
  audio: "Audio",
  loop: "Loop",
  variation: "Variation",
  editorial: "Editorial",
};

function StatusMark({ status }: { status: QaCheck["status"] }) {
  if (status === "pass") return <Check size={14} strokeWidth={2.75} className="mark mark-pass" aria-label="passed" />;
  if (status === "warn") return <AlertTriangle size={14} strokeWidth={2.5} className="mark mark-warn" aria-label="warning" />;
  return <X size={14} strokeWidth={2.75} className="mark mark-fail" aria-label="failed" />;
}

export function QaTab({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const [selected, setSelected] = useState<string | null>(null);
  const render = view.renders.find((r) => r.rel === selected) ?? view.latestFinal ?? view.preview ?? null;
  const running = working.some((t) => t.kind === "qa");
  const [onlyProblems, setOnlyProblems] = useState(false);

  if (view.renders.length === 0) {
    return (
      <div className="empty empty-quiet">
        <p>QA checks a rendered file: container, picture, audio loudness, the loop seam, and the editorial rules. Render a final first.</p>
      </div>
    );
  }

  const qa = render?.qa ?? null;
  const checks = qa ? qa.checks.filter((c) => !onlyProblems || c.status !== "pass") : [];

  return (
    <div className="qa">
      <div className="toolbar">
        <label className="field-inline">
          <span>Render</span>
          <select className="select select-sm" value={render?.rel ?? ""} onChange={(e) => setSelected(e.target.value)}>
            {view.renders.map((r) => (
              <option key={r.rel} value={r.rel}>
                {r.name}
                {r.qa ? ` · ${r.qa.verdict}` : " · not checked"}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-sm" disabled={!render || running} onClick={() => render && void submit({ kind: "qa", folder: view.folder, render: render.rel })}>
          <ShieldCheck size={15} /> {qa ? "Run QA again" : "Run QA"}
        </button>
        {running && <span className="muted small">QA is queued or running.</span>}
        <span className="spacer" />
        {qa && (
          <label className="check">
            <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            Only warnings and failures
          </label>
        )}
      </div>

      {render?.qaProblem && <div className="callout callout-danger">{render.qaProblem}</div>}

      {!qa && !render?.qaProblem && <p className="muted">{render?.name} has not been checked yet.</p>}

      {qa && (
        <>
          <div className="qa-summary">
            <QaBadge qa={qa} />
            <span className="qa-counts">
              <span className="mono">{qa.summary.pass}</span> passed · <span className="mono">{qa.summary.warn}</span> warnings · <span className="mono">{qa.summary.fail}</span> failed
            </span>
            <span className="muted small">Checked {formatDateTime(Date.parse(qa.createdAt))}</span>
          </div>
          {qa.file && (
            <dl className="facts">
              <div>
                <dt>Picture</dt>
                <dd className="mono">
                  {qa.file.videoCodec} · {qa.file.width}×{qa.file.height} · {qa.file.fps} fps · {qa.file.frames} frames
                </dd>
              </div>
              <div>
                <dt>Audio</dt>
                <dd className="mono">{qa.file.audioCodec ? `${qa.file.audioCodec} · ${qa.file.audioSampleRate} Hz · ${qa.file.audioChannels} ch` : "none"}</dd>
              </div>
              <div>
                <dt>Length</dt>
                <dd className="mono">{qa.file.durationSeconds.toFixed(2)} s</dd>
              </div>
              <div>
                <dt>File</dt>
                <dd className="mono">{formatBytes(qa.file.sizeBytes)}</dd>
              </div>
            </dl>
          )}
          {GROUP_ORDER.map((group) => {
            const rows = checks.filter((c) => c.group === group);
            if (rows.length === 0) return null;
            return (
              <section key={group} className="qa-group">
                <h3>{GROUP_NAMES[group]}</h3>
                <table className="table table-checks">
                  <tbody>
                    {rows.map((check) => (
                      <tr key={check.id} className={`check-${check.status}`}>
                        <td className="cell-mark">
                          <StatusMark status={check.status} />
                        </td>
                        <td className="cell-check">
                          <span className="mono">{check.id}</span>
                        </td>
                        <td>{check.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
          {onlyProblems && checks.length === 0 && <p className="muted">Every check passed.</p>}
          {qa.overrides.length > 0 && (
            <section className="qa-group">
              <h3>Overrides</h3>
              <ul className="plain">
                {qa.overrides.map((o) => (
                  <li key={o.checkId}>
                    <span className="mono">{o.checkId}</span>: {o.reason} <span className="muted small">({o.by}, {formatDateTime(Date.parse(o.at))})</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
