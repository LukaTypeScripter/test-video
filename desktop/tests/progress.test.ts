import { describe, expect, it } from "vitest";
import type { OutputLine, TaskInfo } from "../src/lib/ipc.ts";
import { lastOutLine, parseRenderProgress, pushLine, taskPhase } from "../src/lib/progress.ts";

const task = (overrides: Partial<TaskInfo> = {}): TaskInfo => ({
  id: 1,
  kind: "render",
  title: "Render S0007-west-8 · standard",
  folder: "S0007-west-8",
  command: "node scripts/render.ts shorts/S0007-west-8 --preset=standard",
  status: "running",
  queuedAt: 0,
  startedAt: 0,
  finishedAt: null,
  exitCode: null,
  cancelRequested: false,
  forceStopped: false,
  error: null,
  lastLine: null,
  ...overrides,
});

const line = (text: string, replace: boolean, live: boolean, stream: "out" | "err" = "out"): OutputLine => ({ id: 1, stream, text, replace, live });

describe("render progress", () => {
  it("reads the render's frame counter", () => {
    expect(parseRenderProgress("  450/900 rendered, 430 encoded (49%)")).toEqual({ rendered: 450, total: 900, encoded: 430, fraction: 0.49 });
    expect(parseRenderProgress("bundling")).toBeNull();
  });

  it("names the phase truthfully", () => {
    expect(taskPhase(task(), null)).toEqual({ label: "Preparing: browser, bundle, composition", fraction: null });
    expect(taskPhase(task(), "  450/900 rendered, 430 encoded (49%)")).toEqual({ label: "Rendering 450 of 900 frames", fraction: 0.49 });
    expect(taskPhase(task(), "  900/900 rendered, 900 encoded (100%)").label).toBe("Validating the output");
    expect(taskPhase(task({ kind: "qa" }), null)).toEqual({ label: "Checking the render", fraction: null });
    expect(taskPhase(task({ status: "queued" }), null).label).toBe("Waiting in the queue");
    expect(taskPhase(task({ cancelRequested: true }), null).label).toBe("Cancelling…");
  });
});

describe("streamed logs", () => {
  it("redraws a live progress line in place, as the Rust log does", () => {
    const log: OutputLine[] = [];
    for (const l of [
      line("start", false, false),
      line("  1/900 rendered", true, true),
      line("a warning", false, false, "err"),
      line("  450/900 rendered", true, true),
      line("  900/900 rendered", true, false),
      line("done", false, false),
    ]) {
      pushLine(log, l);
    }
    // The stderr line between two counter updates keeps the first update; later ones redraw in place.
    expect(log.map((l) => l.text)).toEqual(["start", "  1/900 rendered", "a warning", "  900/900 rendered", "done"]);
    expect(log.map((l) => l.live)).toEqual([false, true, false, false, false]);
    expect(lastOutLine(log)).toBe("done");
  });
});
