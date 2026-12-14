import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { TextView } from "../../components/LogView.tsx";
import { useSubmit } from "../../lib/app.ts";
import { formatDateTime } from "../../lib/format.ts";
import { api, errorText, type TaskInfo } from "../../lib/ipc.ts";
import { GENERATOR_NAMES, type ShortView } from "../../lib/shorts.ts";

function EngineLog({ folder }: { folder: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.readText(folder, "generated/engine.log").then(
      (t) => live && setText(t),
      (e: unknown) => live && setText(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [folder]);
  return <TextView text={text ?? "Reading…"} className="log-tall" />;
}

const PARAM_LABELS: Record<string, string> = {
  states: "States",
  legs: "Legs",
  rings: "Rings",
  perRing: "Per ring",
  maxRadius: "Radius",
  count: "Chips",
  algorithm: "Algorithm",
};

function paramRows(spec: NonNullable<ShortView["short"]>["generator"]): [string, string][] {
  return Object.entries(spec)
    .filter(([key]) => key !== "type")
    .map(([key, value]) => [PARAM_LABELS[key] ?? key, Array.isArray(value) ? value.join(", ") : String(value)]);
}

export function DetailsTab({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const [confirmForce, setConfirmForce] = useState(false);
  const { short, result } = view;
  if (!short) return <p className="muted">short.json has to be fixed first.</p>;
  const generating = working.some((t) => t.kind === "generate" || t.kind === "make-short");

  return (
    <div className="details">
      <section className="panel">
        <div className="panel-head">
          <h2>Short</h2>
          <span className="muted small mono">short.json</span>
        </div>
        <dl className="facts facts-wide">
          <div>
            <dt>Generator</dt>
            <dd>{GENERATOR_NAMES[short.generator.type]}</dd>
          </div>
          {paramRows(short.generator).map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd className="mono">{value}</dd>
            </div>
          ))}
          <div>
            <dt>Sound</dt>
            <dd>{short.sound ? `${short.sound.key.tonic} ${short.sound.key.scale.replace("-", " ")} · ${short.sound.material} · reverb ${short.sound.reverb}` : "Engine default"}</dd>
          </div>
          <div>
            <dt>Frames</dt>
            <dd className="mono">
              {short.durationInFrames} at {short.fps} fps · {short.width}×{short.height}
            </dd>
          </div>
          <div>
            <dt>Seed</dt>
            <dd className="mono">{short.seed}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{short.status}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{formatDateTime(Date.parse(short.createdAt))}</dd>
          </div>
          <div>
            <dt>Changed</dt>
            <dd>{formatDateTime(Date.parse(short.updatedAt))}</dd>
          </div>
        </dl>
        <p className="note">
          <span className="field-label">Variation note</span>
          {short.variationNote || <span className="muted">None</span>}
        </p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Generated</h2>
          <span className="muted small mono">generated/result.json</span>
        </div>
        {result ? (
          <dl className="facts facts-wide">
            <div>
              <dt>Engine</dt>
              <dd className="mono">{result.engineVersion}</dd>
            </div>
            <div>
              <dt>Sound events</dt>
              <dd className="mono">{result.eventCount}</dd>
            </div>
            <div>
              <dt>Loudness</dt>
              <dd className="mono">
                {result.audio.integratedLufs === null
                  ? "Silent"
                  : `${result.audio.integratedLufs.toFixed(1)} LUFS · peak ${result.audio.truePeakDbtp?.toFixed(1) ?? "—"} dBTP`}
              </dd>
            </div>
            <div>
              <dt>Limiter</dt>
              <dd className="mono">{result.audio.limiterReductionDb.toFixed(1)} dB</dd>
            </div>
            <div>
              <dt>Loop seam</dt>
              <dd className="mono">{result.loopClosureError === 0 ? "0, closes exactly" : result.loopClosureError.toExponential(1)}</dd>
            </div>
            <div>
              <dt>Config</dt>
              <dd className="mono">{result.configHash.slice(0, 12)}</dd>
            </div>
          </dl>
        ) : (
          <p className="muted small">Not generated yet.</p>
        )}
        {result && result.warnings.length > 0 && (
          <ul className="problems problems-warn">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        <div className="button-row">
          <button type="button" className="btn btn-sm" disabled={generating} onClick={() => void submit({ kind: "regenerate", folder: view.folder, force: false })}>
            <RotateCcw size={14} /> Generate again
          </button>
          {!confirmForce ? (
            <button type="button" className="btn btn-sm btn-ghost" disabled={generating} onClick={() => setConfirmForce(true)}>
              Force…
            </button>
          ) : (
            <span className="inline-confirm">
              Run the generator from scratch, even where the engine would reuse its last result?
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setConfirmForce(false);
                  void submit({ kind: "regenerate", folder: view.folder, force: true });
                }}
              >
                Force
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmForce(false)}>
                Cancel
              </button>
            </span>
          )}
        </div>
      </section>

      {view.hasEngineLog && (
        <section className="panel panel-span">
          <div className="panel-head">
            <h2>Engine log</h2>
            <span className="muted small mono">generated/engine.log</span>
          </div>
          <EngineLog folder={view.folder} />
        </section>
      )}
    </div>
  );
}
