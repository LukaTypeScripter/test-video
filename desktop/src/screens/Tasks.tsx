import { FolderOpen, Square, X } from "lucide-react";
import { TaskBadge } from "../components/Badge.tsx";
import { LogView } from "../components/LogView.tsx";
import { useApp } from "../lib/app.ts";
import { formatDuration, formatWhen } from "../lib/format.ts";
import { api, type TaskInfo } from "../lib/ipc.ts";
import { canStop, taskPhase } from "../lib/progress.ts";
import { taskStore, useTaskLog, useTasks } from "../lib/store.ts";
import { useNow } from "../lib/useNow.ts";

function elapsed(task: TaskInfo, now: number): string {
  if (!task.startedAt) return "—";
  return formatDuration((task.finishedAt ?? now) - task.startedAt);
}

function TaskDetail({ task }: { task: TaskInfo }) {
  const { navigate } = useApp();
  const log = useTaskLog(task.id);
  const now = useNow(1000);
  const phase = taskPhase(task, taskStore.lastLine(task));
  const live = task.status === "running" || task.status === "queued";

  return (
    <section className="task-detail">
      <div className="task-detail-head">
        <div>
          <h2>{task.title}</h2>
          <p className="mono small muted">{task.command}</p>
        </div>
        <div className="head-actions">
          {task.folder && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate({ name: "short", folder: task.folder ?? "", tab: "review" })}>
              <FolderOpen size={14} /> Open Short
            </button>
          )}
          {canStop(task) && (
            <button type="button" className="btn btn-sm" onClick={() => void api.cancelTask(task.id)}>
              {task.status === "queued" ? (
                <>
                  <X size={14} /> Remove from queue
                </>
              ) : task.cancelRequested ? (
                <>
                  <Square size={13} /> Stop now
                </>
              ) : (
                <>
                  <X size={14} /> Cancel
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <div className="task-facts">
        <TaskBadge task={task} />
        <span>{phase.label}</span>
        {phase.fraction !== null && live && (
          <span className="bar bar-inline" role="progressbar" aria-valuenow={Math.round(phase.fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={phase.label}>
            <span style={{ width: `${phase.fraction * 100}%` }} />
          </span>
        )}
        <span className="spacer" />
        <span className="mono small">{elapsed(task, now)}</span>
        {task.exitCode !== null && <span className="mono small muted">exit {task.exitCode}</span>}
      </div>
      {live && !canStop(task) && (
        <p className="muted small">An upload can't be stopped once it has started: YouTube may already have the video. It finishes on its own.</p>
      )}
      {task.cancelRequested && task.status === "running" && (
        <p className="muted small">Asked the script to stop cleanly. If it has not stopped in 20 seconds the app ends it; Stop now ends it at once.</p>
      )}
      {task.error && <div className="callout callout-danger">{task.error}</div>}
      <LogView lines={log} empty={task.status === "queued" ? "Waiting in the queue." : "No output yet."} className="log-fill" />
    </section>
  );
}

export function Tasks({ selected }: { selected: number | null }) {
  const { navigate } = useApp();
  const tasks = useTasks();
  const now = useNow(1000);
  const current = tasks.find((t) => t.id === selected) ?? tasks.find((t) => t.status === "running") ?? tasks[0] ?? null;

  return (
    <div className="screen screen-split">
      <header className="screen-head">
        <div>
          <h1>Tasks</h1>
          <p className="screen-sub">Renders, QA and generator runs go one at a time, in order. Checks run at once.</p>
        </div>
      </header>
      {tasks.length === 0 ? (
        <div className="empty empty-quiet">
          <p>Nothing has run since the app opened. Work you start (a render, QA, a new Short) shows here with its live output.</p>
        </div>
      ) : (
        <div className="split">
          <div className="task-list" role="listbox" aria-label="Tasks">
            {tasks.map((task) => (
              <button
                key={task.id}
                type="button"
                role="option"
                aria-selected={current?.id === task.id}
                className={current?.id === task.id ? "task-item is-on" : "task-item"}
                onClick={() => navigate({ name: "tasks", taskId: task.id })}
              >
                <span className="task-item-top">
                  <span className="task-item-title">{task.title}</span>
                  <TaskBadge task={task} />
                </span>
                <span className="task-item-meta">
                  <span>{task.status === "queued" ? "waiting" : elapsed(task, now)}</span>
                  <span>{formatWhen(task.queuedAt)}</span>
                </span>
              </button>
            ))}
          </div>
          {current && <TaskDetail key={current.id} task={current} />}
        </div>
      )}
    </div>
  );
}
