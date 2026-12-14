import { Clapperboard, ListChecks, Plus, Stethoscope, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppContext, type AppContextValue, type Notice, type Route } from "./lib/app.ts";
import { formatDuration } from "./lib/format.ts";
import { api, type EngineStatus, errorText, onCloseRequested, type TaskInfo } from "./lib/ipc.ts";
import { canStop, taskPhase } from "./lib/progress.ts";
import { activeTasks, taskStore, useTasks } from "./lib/store.ts";
import { useNow } from "./lib/useNow.ts";
import { Library } from "./screens/Library.tsx";
import { NewShort } from "./screens/NewShort.tsx";
import { ShortScreen } from "./screens/ShortScreen.tsx";
import { System } from "./screens/System.tsx";
import { Tasks } from "./screens/Tasks.tsx";

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--midnight)" />
      <circle cx="32" cy="33" r="18" fill="none" stroke="var(--electric-blue)" strokeWidth="5.5" />
      <rect x="27.25" y="24.75" width="9.5" height="16.75" rx="1.5" fill="none" stroke="var(--ice-blue)" strokeWidth="2.6" />
      <circle cx="32" cy="15" r="6" fill="var(--cyan)" stroke="var(--midnight)" strokeWidth="1.8" />
    </svg>
  );
}

/** The work in progress, in the rail: what runs now, how far it is, and a way to stop it. */
function NowRunning({ tasks, onOpen }: { tasks: TaskInfo[]; onOpen: (id: number) => void }) {
  const now = useNow(1000);
  const active = activeTasks(tasks);
  const running = active.find((t) => t.status === "running" && t.kind !== "youtube-check" && t.kind !== "doctor") ?? active[0];
  if (!running) {
    return (
      <div className="now now-idle">
        <span className="now-dot" aria-hidden="true" />
        Engine idle
      </div>
    );
  }
  const phase = taskPhase(running, taskStore.lastLine(running));
  const waiting = active.length - 1;
  return (
    <div className="now">
      <button type="button" className="now-main" onClick={() => onOpen(running.id)}>
        <span className="now-title">{running.title}</span>
        <span className="now-phase">{phase.label}</span>
        <span
          className={phase.fraction === null ? "bar bar-indeterminate" : "bar"}
          role="progressbar"
          aria-label={phase.label}
          {...(phase.fraction === null ? {} : { "aria-valuenow": Math.round(phase.fraction * 100), "aria-valuemin": 0, "aria-valuemax": 100 })}
        >
          <span style={{ width: phase.fraction === null ? undefined : `${phase.fraction * 100}%` }} />
        </span>
        <span className="now-meta">
          {running.startedAt ? formatDuration(now - running.startedAt) : "waiting"}
          {waiting > 0 && ` · ${waiting} more waiting`}
        </span>
      </button>
      {running.status === "running" && canStop(running) && (
        <button type="button" className="btn btn-sm btn-ghost now-cancel" onClick={() => void api.cancelTask(running.id)}>
          {running.cancelRequested ? "Stop now" : "Cancel"}
        </button>
      )}
    </div>
  );
}

function NavItem({ active, icon, label, badge, onClick }: { active: boolean; icon: React.ReactNode; label: string; badge?: number; onClick: () => void }) {
  return (
    <button type="button" className={active ? "nav-item is-active" : "nav-item"} aria-current={active ? "page" : undefined} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {badge ? <span className="nav-badge">{badge}</span> : null}
    </button>
  );
}

function QuitDialog({ count, uploading, onClose }: { count: number; uploading: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [quitting, setQuitting] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} aria-labelledby="quit-title">
      <h2 id="quit-title">Work is still running</h2>
      <p>
        {count === 1 ? "One task is" : `${count} tasks are`} running or waiting. Quitting cancels them: a render stops and its job record is
        marked cancelled, and no final file is written.
      </p>
      {uploading && (
        <p className="callout callout-warning">
          An upload to YouTube is running. Quitting stops it partway: YouTube may keep the video without short.json recording it, and
          uploading again would make a second copy. Wait for the upload to finish if you can.
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={() => dialog.current?.close()} autoFocus>
          Keep working
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={quitting}
          onClick={() => {
            setQuitting(true);
            void api.quitApp();
          }}
        >
          {quitting ? "Stopping…" : uploading ? "Quit anyway" : "Cancel them and quit"}
        </button>
      </div>
    </dialog>
  );
}

export function App() {
  const [route, setRoute] = useState<Route>({ name: "library" });
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [quitCount, setQuitCount] = useState<number | null>(null);
  const tasks = useTasks();
  const nextNotice = useRef(0);

  useEffect(() => {
    taskStore.start();
    api.engineStatus().then(setEngine, (e: unknown) =>
      setEngine({ ok: false, problem: errorText(e), root: null, shortsDir: null, flagsDir: null, node: null, nodeVersion: null, rootOverride: null }),
    );
    const unlisten = onCloseRequested((count) => setQuitCount(count));
    return () => void unlisten.then((stop) => stop());
  }, []);

  const notify = useCallback((tone: Notice["tone"], text: string) => {
    const id = ++nextNotice.current;
    setNotices((list) => [...list.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setNotices((list) => list.filter((n) => n.id !== id)), tone === "error" ? 9000 : 5000);
  }, []);

  const navigate = useCallback((next: Route) => {
    setRoute(next);
    document.querySelector(".main")?.scrollTo({ top: 0 });
  }, []);

  const context = useMemo<AppContextValue>(() => ({ route, navigate, engine, notify }), [route, navigate, engine, notify]);
  const activeCount = activeTasks(tasks).length;

  let screen: React.ReactNode;
  if (engine && !engine.ok) {
    screen = <System />;
  } else {
    switch (route.name) {
      case "library":
        screen = <Library />;
        break;
      case "short":
        screen = <ShortScreen key={route.folder} folder={route.folder} tab={route.tab} />;
        break;
      case "new":
        screen = <NewShort />;
        break;
      case "tasks":
        screen = <Tasks selected={route.taskId} />;
        break;
      case "system":
        screen = <System />;
        break;
    }
  }

  return (
    <AppContext.Provider value={context}>
      <div className="app">
        <nav className="rail" aria-label="Studio">
          <div className="brand">
            <BrandMark />
            <div>
              <div className="brand-name">INVISIBLE LAYER</div>
              <div className="brand-sub">Studio</div>
            </div>
          </div>
          <div className="nav">
            <NavItem active={route.name === "library" || route.name === "short"} icon={<Clapperboard size={17} />} label="Shorts" onClick={() => navigate({ name: "library" })} />
            <NavItem active={route.name === "new"} icon={<Plus size={17} />} label="New Short" onClick={() => navigate({ name: "new" })} />
            <NavItem active={route.name === "tasks"} icon={<ListChecks size={17} />} label="Tasks" badge={activeCount} onClick={() => navigate({ name: "tasks", taskId: null })} />
            <NavItem active={route.name === "system"} icon={<Stethoscope size={17} />} label="System" onClick={() => navigate({ name: "system" })} />
          </div>
          <div className="rail-foot">
            <NowRunning tasks={tasks} onOpen={(id) => navigate({ name: "tasks", taskId: id })} />
          </div>
        </nav>
        <main className="main">{screen}</main>
      </div>
      <div className="notices" aria-live="polite">
        {notices.map((notice) => (
          <div key={notice.id} className={`notice notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
            <span>{notice.text}</span>
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setNotices((list) => list.filter((n) => n.id !== notice.id))}>
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      {quitCount !== null && (
        <QuitDialog
          count={quitCount}
          uploading={tasks.some((t) => t.kind === "youtube-upload" && t.status === "running")}
          onClose={() => setQuitCount(null)}
        />
      )}
    </AppContext.Provider>
  );
}
