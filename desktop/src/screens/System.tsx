import { Check, Stethoscope, X } from "lucide-react";
import { useApp, useSubmit } from "../lib/app.ts";
import type { OutputLine } from "../lib/ipc.ts";
import { useTaskLog, useTasks } from "../lib/store.ts";
import { LogView } from "../components/LogView.tsx";
import { TaskBadge } from "../components/Badge.tsx";

interface DoctorRow {
  ok: boolean;
  item: string;
  value: string;
}

/** doctor.ts prints one row a check: "ok    node   v24.1.0" or "FAIL  ffmpeg  not found". */
export function doctorRows(lines: readonly OutputLine[]): DoctorRow[] {
  return lines.flatMap((line) => {
    const match = /^(ok|FAIL)\s{2,}(\S.*?)\s{2,}(.*)$/.exec(line.text);
    return match ? [{ ok: match[1] === "ok", item: match[2] ?? "", value: match[3] ?? "" }] : [];
  });
}

export function System() {
  const { engine } = useApp();
  const submit = useSubmit();
  const tasks = useTasks();
  const doctor = tasks.find((t) => t.kind === "doctor") ?? null;
  const log = useTaskLog(doctor?.id ?? null);
  const rows = doctorRows(log ?? []);
  const running = doctor?.status === "running" || doctor?.status === "queued";

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1>System</h1>
          <p className="screen-sub">The engine this app drives, and the tools it needs. Everything runs on this machine.</p>
        </div>
      </header>

      {engine && !engine.ok && (
        <div className="callout callout-danger">
          <p>
            <strong>The engine could not be found.</strong> {engine.problem}
          </p>
          <p className="small">
            Start the app with <span className="mono">INVISIBLE_LAYER_ENGINE</span> set to the engine's folder (the one with package.json and scripts/), and{" "}
            <span className="mono">INVISIBLE_LAYER_NODE</span> to node.exe if Node is not on PATH.
          </p>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Engine</h2>
        </div>
        <dl className="facts facts-wide">
          <div>
            <dt>Folder</dt>
            <dd className="mono">{engine?.root ?? "—"}</dd>
          </div>
          <div>
            <dt>Shorts</dt>
            <dd className="mono">{engine?.shortsDir ?? "—"}</dd>
          </div>
          <div>
            <dt>Node</dt>
            <dd className="mono">
              {engine?.node ?? "—"}
              {engine?.nodeVersion ? ` · ${engine.nodeVersion}` : ""}
            </dd>
          </div>
          <div>
            <dt>Chosen by</dt>
            <dd>{engine?.rootOverride ? "INVISIBLE_LAYER_ENGINE" : "The app's own location in the repository"}</dd>
          </div>
        </dl>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Tools</h2>
          <div className="head-actions">
            {doctor && <TaskBadge task={doctor} />}
            <button type="button" className="btn btn-sm" disabled={!engine?.ok || running} onClick={() => void submit({ kind: "doctor" })}>
              <Stethoscope size={15} /> {doctor ? "Check again" : "Check tools"}
            </button>
          </div>
        </div>
        {!doctor && <p className="muted small">Checks Node, the pinned tools (FFmpeg and the rest), Python and the engine package, Remotion, and free disk space, as npm run doctor does.</p>}
        {rows.length > 0 && (
          <table className="table table-checks">
            <tbody>
              {rows.map((row) => (
                <tr key={row.item} className={row.ok ? "check-pass" : "check-fail"}>
                  <td className="cell-mark">
                    {row.ok ? <Check size={14} strokeWidth={2.75} className="mark mark-pass" aria-label="ok" /> : <X size={14} strokeWidth={2.75} className="mark mark-fail" aria-label="failed" />}
                  </td>
                  <td className="cell-check">{row.item}</td>
                  <td className="mono small">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {doctor && rows.length === 0 && <LogView lines={log} empty={running ? "Checking…" : "No output."} className="log-short" />}
      </section>
    </div>
  );
}
