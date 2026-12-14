import { AlertTriangle, Check, X } from "lucide-react";
import type { Station, StationState } from "../lib/shorts.ts";

const STATE_TEXT: Record<StationState, string> = {
  done: "done",
  warn: "needs a look",
  fail: "failed",
  todo: "not yet",
  running: "in progress",
};

function Mark({ state }: { state: StationState }) {
  if (state === "done") return <Check size={11} strokeWidth={3} />;
  if (state === "warn") return <AlertTriangle size={10} strokeWidth={2.75} />;
  if (state === "fail") return <X size={11} strokeWidth={3} />;
  return null;
}

/**
 * The Short's workflow as a line of stations: generated, preview, final, QA, approved, uploaded.
 * Each station's state comes from the engine's files; the segment into a station is lit once that
 * station is done.
 */
export function StationLine({ stations, compact = false }: { stations: Station[]; compact?: boolean }) {
  return (
    <ol className={compact ? "stations stations-compact" : "stations"} aria-label="Workflow">
      {stations.map((station) => (
        <li key={station.id} className={`station is-${station.state}`} title={compact ? `${station.label}: ${station.detail}` : undefined}>
          <span className="station-node" aria-hidden="true">
            {!compact && <Mark state={station.state} />}
          </span>
          {compact ? (
            <span className="sr-only">
              {station.label}: {STATE_TEXT[station.state]}, {station.detail}
            </span>
          ) : (
            <>
              <span className="station-label">{station.label}</span>
              <span className="station-detail">{station.detail}</span>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}
