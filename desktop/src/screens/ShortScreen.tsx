import { ArrowLeft, FolderOpen, RefreshCw } from "lucide-react";
import { StationLine } from "../components/StationLine.tsx";
import { type ShortTab, useApp, useShort, useSubmit } from "../lib/app.ts";
import { api, type TaskInfo } from "../lib/ipc.ts";
import { GENERATOR_NAMES, generatorSummary, nextAction, type NextAction, type ShortView, stations } from "../lib/shorts.ts";
import { activeTasks, useTaskLog, useTasks } from "../lib/store.ts";
import { LogView } from "../components/LogView.tsx";
import { DetailsTab } from "./short/DetailsTab.tsx";
import { PublishTab } from "./short/PublishTab.tsx";
import { QaTab } from "./short/QaTab.tsx";
import { RendersTab } from "./short/RendersTab.tsx";
import { ReviewTab } from "./short/ReviewTab.tsx";

const TABS: { id: ShortTab; label: string }[] = [
  { id: "review", label: "Review" },
  { id: "qa", label: "QA" },
  { id: "renders", label: "Renders" },
  { id: "publish", label: "Publish" },
  { id: "details", label: "Details" },
];

/** The one button that moves this Short forward, from what its files say is missing. */
function NextStep({ view, action, busy, tab }: { view: ShortView; action: NextAction; busy: boolean; tab: ShortTab }) {
  const { navigate } = useApp();
  const submit = useSubmit();
  const folder = view.folder;
  const buttons: Partial<Record<NextAction["kind"], { label: string; run: () => void }>> = {
    generate: { label: "Generate", run: () => void submit({ kind: "regenerate", folder, force: false }) },
    "render-preview": { label: "Render preview", run: () => void submit({ kind: "render", folder, preset: "preview", retry: null }) },
    "render-final": { label: "Render final", run: () => void submit({ kind: "render", folder, preset: "standard", retry: null }) },
    qa: { label: "Run QA", run: () => void submit({ kind: "qa", folder, render: view.latestFinal?.rel ?? null }) },
    // A failed render sends the creator to its QA report; a checked one to the approval on Publish.
    review:
      view.latestFinal?.qa?.verdict === "fail"
        ? { label: "Open QA", run: () => navigate({ name: "short", folder, tab: "qa" }) }
        : { label: "Approve…", run: () => navigate({ name: "short", folder, tab: "publish" }) },
    publish: { label: "Open Publish", run: () => navigate({ name: "short", folder, tab: "publish" }) },
  };
  const videoId = view.short?.youtube?.videoId;
  if (action.kind === "done" && videoId) buttons.done = { label: "Open in Studio", run: () => void api.openYoutube(videoId, true) };
  // No button that would only open the tab already open.
  const opensCurrent = (action.kind === "publish" || (action.kind === "review" && view.latestFinal?.qa?.verdict !== "fail")) && tab === "publish";
  const button = opensCurrent ? undefined : buttons[action.kind];
  return (
    <div className={`next next-${action.kind}`}>
      <span className="next-text">{action.text}</span>
      {button && (
        <button type="button" className="btn btn-primary btn-sm" onClick={button.run} disabled={busy && (action.kind === "generate" || action.kind.startsWith("render") || action.kind === "qa")}>
          {button.label}
        </button>
      )}
    </div>
  );
}

/** A Short that make-short is still creating: its folder appears when the generator starts. */
function Creating({ task }: { task: TaskInfo }) {
  const log = useTaskLog(task.id);
  return (
    <div className="creating">
      <h1>{task.folder}</h1>
      <p className="muted">{task.status === "queued" ? "Waiting for the engine to finish its current task." : "Running the generator: motion first, then the sound."}</p>
      <LogView lines={log} empty="Starting…" className="log-tall" />
    </div>
  );
}

export function ShortScreen({ folder, tab }: { folder: string; tab: ShortTab }) {
  const { navigate } = useApp();
  const { data: view, error, loading, reload } = useShort(folder);
  const tasks = useTasks();
  const working: TaskInfo[] = activeTasks(tasks).filter((t) => t.folder === folder);
  const queueBusy = working.some((t) => t.kind !== "youtube-check");

  if (!view) {
    const creating = working.find((t) => t.kind === "make-short");
    return (
      <div className="screen">
        <button type="button" className="back" onClick={() => navigate({ name: "library" })}>
          <ArrowLeft size={15} /> Shorts
        </button>
        {creating ? <Creating task={creating} /> : error ? <div className="callout callout-danger">{error}</div> : <p className="muted">{loading ? "Reading the Short…" : ""}</p>}
      </div>
    );
  }

  const { short } = view;
  const action = nextAction(view);

  return (
    <div className="screen screen-short">
      <header className="short-head">
        <button type="button" className="back" onClick={() => navigate({ name: "library" })}>
          <ArrowLeft size={15} /> Shorts
        </button>
        <div className="short-title-row">
          <div className="short-title">
            <h1>
              <span className="id id-lg">{short?.id ?? folder}</span> {short?.workingTitle ?? folder}
            </h1>
            {short && (
              <p className="short-meta">
                <span>{GENERATOR_NAMES[short.generator.type]}</span>
                <span>{generatorSummary(short.generator)}</span>
                <span className="mono">
                  {(short.durationInFrames / short.fps).toFixed(1)} s · {short.fps} fps · seed {short.seed}
                </span>
                <span className="mono">{folder}</span>
              </p>
            )}
          </div>
          <div className="head-actions">
            <button type="button" className="icon-btn" onClick={reload} aria-label="Read the files again" title="Read the files again">
              <RefreshCw size={16} className={loading ? "spin" : undefined} />
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void api.reveal(folder)}>
              <FolderOpen size={15} /> Folder
            </button>
          </div>
        </div>
        {view.problems.length > 0 && (
          <div className="callout callout-danger">
            {view.problems.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )}
        <div className="workflow">
          <StationLine stations={stations(view, working)} />
          <NextStep view={view} action={action} busy={queueBusy} tab={tab} />
        </div>
        <div className="tabs" role="tablist" aria-label={`${short?.id ?? folder} sections`}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "tab is-on" : "tab"}
              onClick={() => navigate({ name: "short", folder, tab: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <section className="tab-panel" role="tabpanel">
        {tab === "review" && <ReviewTab view={view} working={working} />}
        {tab === "qa" && <QaTab view={view} working={working} />}
        {tab === "renders" && <RendersTab view={view} working={working} />}
        {tab === "publish" && <PublishTab view={view} working={working} onSaved={reload} />}
        {tab === "details" && <DetailsTab view={view} working={working} />}
      </section>
    </div>
  );
}
