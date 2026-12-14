import { Camera, Film, FolderOpen } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { QaBadge } from "../../components/Badge.tsx";
import { type PlayerHandle, VideoReview } from "../../components/VideoReview.tsx";
import { useSubmit } from "../../lib/app.ts";
import { formatBytes, formatTimecode, formatWhen } from "../../lib/format.ts";
import { api, fileUrl, type FileRef, type TaskInfo } from "../../lib/ipc.ts";
import type { RenderView, ShortView } from "../../lib/shorts.ts";

function stillFrame(still: FileRef): number | null {
  const match = /frame-(\d+)\.png$/.exec(still.rel);
  return match ? Number(match[1]) : null;
}

function RenderPicker({ renders, selected, onSelect }: { renders: RenderView[]; selected: string | null; onSelect: (rel: string) => void }) {
  return (
    <div className="render-list" role="listbox" aria-label="Renders">
      {renders.map((r) => (
        <button
          key={r.rel}
          type="button"
          role="option"
          aria-selected={selected === r.rel}
          className={selected === r.rel ? "render-item is-on" : "render-item"}
          onClick={() => onSelect(r.rel)}
        >
          <span className="render-name">{r.name}</span>
          <QaBadge qa={r.qa} />
          <span className="render-meta">
            {r.kind === "preview" ? "540×960 preview" : "1080×1920"} · {formatBytes(r.sizeBytes)} · {formatWhen(r.modifiedMs)}
          </span>
        </button>
      ))}
    </div>
  );
}

export function ReviewTab({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const player = useRef<PlayerHandle>(null);
  const frameRef = useRef(0);
  const [selected, setSelected] = useState<string | null>(null);
  const { short } = view;

  const render = view.renders.find((r) => r.rel === selected) ?? view.latestFinal ?? view.preview ?? null;
  const onFrameChange = useCallback((f: number) => {
    frameRef.current = f;
  }, []);

  if (!short) return <p className="muted">short.json has to be fixed before this Short can be reviewed.</p>;

  const rendering = working.some((t) => t.kind === "render");
  const stilling = working.some((t) => t.kind === "still");
  const generated = view.result !== null;
  const stills = [...view.stills].sort((a, b) => (stillFrame(a) ?? 0) - (stillFrame(b) ?? 0));

  return (
    <div className="review">
      <div className="review-player">
        <VideoReview
          ref={player}
          src={render ? fileUrl(render) : null}
          fps={short.fps}
          frames={short.durationInFrames}
          label={render?.name ?? "no render"}
          onFrameChange={onFrameChange}
        />
      </div>

      <div className="review-side">
        <section className="panel">
          <div className="panel-head">
            <h2>Renders</h2>
            {render && (
              <button type="button" className="icon-btn" onClick={() => void api.reveal(view.folder, render.rel)} aria-label={`Show ${render.name} in Explorer`} title="Show in Explorer">
                <FolderOpen size={15} />
              </button>
            )}
          </div>
          {view.renders.length > 0 ? (
            <RenderPicker renders={view.renders} selected={render?.rel ?? null} onSelect={setSelected} />
          ) : (
            <p className="muted small">{generated ? "Nothing rendered yet." : "Generate the Short first: the render plays its motion and sound."}</p>
          )}
          <div className="button-row">
            <button type="button" className="btn btn-sm" disabled={!generated || rendering} onClick={() => void submit({ kind: "render", folder: view.folder, preset: "preview", retry: null })}>
              <Film size={15} /> Preview
            </button>
            <button type="button" className="btn btn-sm" disabled={!generated || rendering} onClick={() => void submit({ kind: "render", folder: view.folder, preset: "standard", retry: null })}>
              <Film size={15} /> Final
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={!generated || rendering}
              title="Higher quality encode; takes longer"
              onClick={() => void submit({ kind: "render", folder: view.folder, preset: "high", retry: null })}
            >
              Final, high
            </button>
          </div>
          {rendering && <p className="muted small">A render is queued or running; follow it in the rail.</p>}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Stills</h2>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!generated || stilling}
              onClick={() => void submit({ kind: "still", folder: view.folder, frames: [frameRef.current], scale: 1, safeArea: false })}
              title="Render the frame under the playhead as a full-size PNG"
            >
              <Camera size={15} /> Still at playhead
            </button>
          </div>
          {stills.length === 0 ? (
            <p className="muted small">Stills render single frames as PNGs, for checking detail and choosing a cover.</p>
          ) : (
            <div className="stills">
              {stills.map((still) => {
                const frame = stillFrame(still);
                return (
                  <button
                    key={still.rel}
                    type="button"
                    className="still"
                    onClick={() => frame !== null && player.current?.seek(frame)}
                    title={frame !== null ? `Show frame ${frame} in the player` : still.rel}
                  >
                    <img src={fileUrl(still)} alt={frame !== null ? `Frame ${frame}` : still.rel} loading="lazy" />
                    <span className="mono">{frame !== null ? formatTimecode(frame, short.fps) : still.rel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
