import { describe, expect, it } from "vitest";
import type { OutputLine, TaskInfo } from "../src/lib/ipc.ts";
import { canStop, lastOutLine, mergeLog, newerTask, parseRenderProgress, pushLine, taskPhase } from "../src/lib/progress.ts";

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

describe("task updates", () => {
  it("does not let a late update reopen a finished task", () => {
    const done = task({ status: "cancelled", exitCode: 1 });
    const late = task({ status: "running", cancelRequested: true });
    expect(newerTask(done, late)).toBe(done);
    expect(newerTask(late, done)).toBe(done);
    expect(newerTask(undefined, late)).toBe(late);
  });

  it("leaves a running upload to finish", () => {
    expect(canStop(task({ kind: "youtube-upload", status: "running" }))).toBe(false);
    expect(canStop(task({ kind: "youtube-upload", status: "queued" }))).toBe(true);
    expect(canStop(task({ status: "running" }))).toBe(true);
    expect(canStop(task({ status: "succeeded" }))).toBe(false);
  });
});

describe("joining a fetched log with streamed lines", () => {
  const out = (text: string) => line(text, false, false);
  it("does not repeat lines the fetched copy already holds", () => {
    expect(mergeLog([out("a"), out("b"), out("c")], [out("b"), out("c"), out("d")]).map((l) => l.text)).toEqual(["a", "b", "c", "d"]);
  });
  it("appends lines that came after the copy was taken", () => {
    expect(mergeLog([out("a")], [out("b")]).map((l) => l.text)).toEqual(["a", "b"]);
    expect(mergeLog([], [out("b")]).map((l) => l.text)).toEqual(["b"]);
    expect(mergeLog([out("a")], []).map((l) => l.text)).toEqual(["a"]);
  });
});
