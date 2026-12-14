import { useEffect, useRef } from "react";
import type { OutputLine } from "../lib/ipc.ts";

/** A script's output, following the newest line unless the creator has scrolled up to read. */
export function LogView({ lines, empty, className = "" }: { lines: readonly OutputLine[] | undefined; empty: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  return (
    <div
      ref={box}
      className={`log ${className}`}
      role="log"
      aria-live="off"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
    >
      {!lines || lines.length === 0 ? (
        <p className="log-empty">{empty}</p>
      ) : (
        lines.map((line, i) => (
          <div key={i} className={line.stream === "err" ? "log-line is-err" : "log-line"}>
            {line.text || " "}
          </div>
        ))
      )}
    </div>
  );
}

/** Plain text (a saved log or report file) in the same frame. */
export function TextView({ text, className = "" }: { text: string; className?: string }) {
  return (
    <pre className={`log log-text ${className}`} tabIndex={0}>
      {text}
    </pre>
  );
}
