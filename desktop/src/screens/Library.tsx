import { LayoutGrid, List, Plus, RefreshCw, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { QaBadge } from "../components/Badge.tsx";
import { StationLine } from "../components/StationLine.tsx";
import { useApp, useShorts } from "../lib/app.ts";
import { formatSeconds, formatWhen } from "../lib/format.ts";
import { fileUrl } from "../lib/ipc.ts";
import { GENERATOR_NAMES, generatorSummary, GROUP_LABELS, groupOf, type LibraryGroup, nextAction, type ShortView, stations } from "../lib/shorts.ts";
import { activeTasks, useTasks } from "../lib/store.ts";

type Sort = "newest" | "id" | "title";
type Layout = "grid" | "list";

const GROUPS: LibraryGroup[] = ["all", "in-progress", "review", "approved", "uploaded"];

function updatedMs(view: ShortView): number {
  return view.short ? Date.parse(view.short.updatedAt) : 0;
}

function matches(view: ShortView, query: string): boolean {
  if (!query) return true;
  const haystack = [view.folder, view.short?.workingTitle ?? "", view.short?.variationNote ?? "", view.short ? GENERATOR_NAMES[view.short.generator.type] : ""]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** The newest render's first frame, playing while hovered. */
function Poster({ view }: { view: ShortView }) {
  const render = view.latestFinal ?? view.preview;
  const video = useRef<HTMLVideoElement>(null);
  if (!render) {
    return (
      <div className="poster poster-empty">
        <span>{view.short ? "No render yet" : "Unreadable"}</span>
      </div>
    );
  }
  return (
    <div
      className="poster"
      onMouseEnter={() => void video.current?.play().catch(() => undefined)}
      onMouseLeave={() => {
        const el = video.current;
        if (el) {
          el.pause();
          el.currentTime = 0;
        }
      }}
    >
      <video ref={video} src={`${fileUrl(render)}#t=0.001`} muted loop playsInline preload="metadata" tabIndex={-1} />
    </div>
  );
}

function Card({ view, working }: { view: ShortView; working: Parameters<typeof stations>[1] }) {
  const { navigate } = useApp();
  const { short } = view;
  const open = () => navigate({ name: "short", folder: view.folder, tab: "review" });
  return (
    <button type="button" className="card" onClick={open}>
      <Poster view={view} />
      <div className="card-body">
        <div className="card-head">
          <span className="id">{short?.id ?? view.folder.slice(0, 5)}</span>
          {view.latestFinal && <QaBadge qa={view.latestFinal.qa} />}
        </div>
        <h3 className="card-title">{short?.workingTitle ?? view.folder}</h3>
        <p className="card-meta">
          {short ? `${GENERATOR_NAMES[short.generator.type]} · ${generatorSummary(short.generator)}` : (view.problems[0] ?? "short.json is missing")}
        </p>
        <StationLine stations={stations(view, working)} compact />
        <p className="card-next">{nextAction(view).text}</p>
      </div>
    </button>
  );
}

function Row({ view, working }: { view: ShortView; working: Parameters<typeof stations>[1] }) {
  const { navigate } = useApp();
  const { short } = view;
  const open = () => navigate({ name: "short", folder: view.folder, tab: "review" });
  return (
    <tr className="row-link" onClick={open}>
      <td>
        {/* The row opens on click; the button gives keyboard users the same door. */}
        <button
          type="button"
          className="link-cell"
          onClick={(e) => {
            e.stopPropagation();
            open();
          }}
        >
          <span className="id">{short?.id ?? "—"}</span>
        </button>
      </td>
      <td className="cell-title">
        <span>{short?.workingTitle ?? view.folder}</span>
        <span className="cell-sub">{short ? `${GENERATOR_NAMES[short.generator.type]} · ${generatorSummary(short.generator)}` : view.problems[0]}</span>
      </td>
      <td>
        <StationLine stations={stations(view, working)} compact />
      </td>
      <td className="num">{short ? formatSeconds(short.durationInFrames, short.fps) : "—"}</td>
      <td className="cell-next">{nextAction(view).text}</td>
      <td className="num muted">{short ? formatWhen(updatedMs(view)) : "—"}</td>
    </tr>
  );
}

export function Library() {
  const { navigate } = useApp();
  const { data, error, loading, reload } = useShorts();
  const tasks = useTasks();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<LibraryGroup>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [layout, setLayout] = useState<Layout>("grid");

  const active = activeTasks(tasks);
  const workingFor = (folder: string) => active.filter((t) => t.folder === folder);

  const counts = useMemo(() => {
    const result: Record<LibraryGroup, number> = { all: 0, "in-progress": 0, review: 0, approved: 0, uploaded: 0 };
    for (const view of data ?? []) {
      if (!matches(view, query)) continue;
      result.all++;
      result[groupOf(view)]++;
    }
    return result;
  }, [data, query]);

  const shown = useMemo(() => {
    const list = (data ?? []).filter((v) => matches(v, query) && (group === "all" || groupOf(v) === group));
    const byTitle = (v: ShortView) => v.short?.workingTitle ?? v.folder;
    return list.sort((a, b) => {
      if (sort === "id") return b.folder.localeCompare(a.folder);
      if (sort === "title") return byTitle(a).localeCompare(byTitle(b));
      return updatedMs(b) - updatedMs(a);
    });
  }, [data, query, group, sort]);

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1>Shorts</h1>
          <p className="screen-sub">{data ? `${data.length} in shorts/` : loading ? "Reading shorts/…" : ""}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="icon-btn" onClick={reload} aria-label="Read the folders again" title="Read the folders again">
            <RefreshCw size={16} className={loading ? "spin" : undefined} />
          </button>
          <button type="button" className="btn btn-primary" onClick={() => navigate({ name: "new" })}>
            <Plus size={16} /> New Short
          </button>
        </div>
      </header>

      <div className="toolbar">
        <label className="search">
          <Search size={15} aria-hidden="true" />
          <input type="search" placeholder="Search titles, ids, notes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search Shorts" />
        </label>
        <div className="segmented" role="tablist" aria-label="Filter by stage">
          {GROUPS.map((g) => (
            <button key={g} type="button" role="tab" aria-selected={group === g} className={group === g ? "is-on" : ""} onClick={() => setGroup(g)}>
              {GROUP_LABELS[g]} <span className="count">{counts[g]}</span>
            </button>
          ))}
        </div>
        <span className="spacer" />
        <select className="select select-sm" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="newest">Recently changed</option>
          <option value="id">Id, newest first</option>
          <option value="title">Title</option>
        </select>
        <div className="segmented segmented-icons" aria-label="Layout">
          <button type="button" aria-pressed={layout === "grid"} className={layout === "grid" ? "is-on" : ""} onClick={() => setLayout("grid")} aria-label="Posters" title="Posters">
            <LayoutGrid size={15} />
          </button>
          <button type="button" aria-pressed={layout === "list"} className={layout === "list" ? "is-on" : ""} onClick={() => setLayout("list")} aria-label="List" title="List">
            <List size={15} />
          </button>
        </div>
      </div>

      {error && <div className="callout callout-danger">The Shorts could not be read: {error}</div>}

      {data && data.length === 0 && (
        <div className="empty">
          <h2>No Shorts yet</h2>
          <p>Each Short is a folder in shorts/. Start one: pick a generator, set its parameters, and the engine writes the motion and sound.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate({ name: "new" })}>
            <Plus size={16} /> New Short
          </button>
        </div>
      )}

      {data && data.length > 0 && shown.length === 0 && (
        <div className="empty empty-quiet">
          <p>No Shorts match{query ? ` "${query}"` : ""} in {GROUP_LABELS[group].toLowerCase()}.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setQuery("");
              setGroup("all");
            }}
          >
            Show all
          </button>
        </div>
      )}

      {shown.length > 0 && layout === "grid" && (
        <div className="grid">
          {shown.map((view) => (
            <Card key={view.folder} view={view} working={workingFor(view.folder)} />
          ))}
        </div>
      )}

      {shown.length > 0 && layout === "list" && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Title</th>
                <th>Workflow</th>
                <th className="num">Length</th>
                <th>Next</th>
                <th className="num">Changed</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((view) => (
                <Row key={view.folder} view={view} working={workingFor(view.folder)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
