import type { RenderJob } from "@engine/domain/render-job.ts";
import { describe, expect, it } from "vitest";
import { stationOfTask, groupOf, nextAction, publishProblems, stations, toView } from "../src/lib/shorts.ts";
import { qaReport, raw, render, result, shortFile, UPLOAD } from "./fixtures.ts";

const states = (view: ReturnType<typeof toView>, active: Parameters<typeof stations>[1] = []) =>
  Object.fromEntries(stations(view, active).map((s) => [s.id, s.state]));

const approval = (renderFile: string) => ({
  gate: "final",
  renderFile,
  approvedBy: "creator",
  at: "2026-12-14T09:00:00.000Z",
  note: "Creator, 2026-12-14: 'upload it'",
});

describe("a Short's workflow state, from its files", () => {
  it("starts with nothing done", () => {
    const view = toView(raw());
    expect(view.problems).toEqual([]);
    expect(Object.values(states(view))).toEqual(["todo", "todo", "todo", "todo", "todo", "todo"]);
    expect(nextAction(view).kind).toBe("generate");
    expect(groupOf(view)).toBe("in-progress");
  });

  it("asks for a final once a preview exists, then for QA", () => {
    const previewed = toView(raw({ result: result(), renders: [render("previews/preview.mp4")] }));
    expect(states(previewed)).toMatchObject({ generated: "done", preview: "done", final: "todo" });
    expect(nextAction(previewed).kind).toBe("render-final");

    const rendered = toView(raw({ result: result(), renders: [render("output/final-v001.mp4"), render("previews/preview.mp4")] }));
    expect(rendered.latestFinal?.name).toBe("final-v001");
    expect(nextAction(rendered)).toEqual({ kind: "qa", text: "Run QA on final-v001" });
  });

  it("reads QA verdicts of the newest final", () => {
    const withQa = (verdict: "pass" | "pass-with-warnings" | "fail") =>
      toView(
        raw({
          result: result(),
          renders: [render("output/final-v002.mp4", qaReport("output/final-v002.mp4", verdict)), render("output/final-v001.mp4", qaReport("output/final-v001.mp4", "pass"))],
        }),
      );
    const passed = stations(withQa("pass")).find((s) => s.id === "qa");
    expect(passed).toMatchObject({ state: "done", detail: "21 of 21 passed" });
    expect(stations(withQa("pass-with-warnings")).find((s) => s.id === "qa")).toMatchObject({ state: "warn", detail: "2 warnings" });
    expect(stations(withQa("fail")).find((s) => s.id === "qa")).toMatchObject({ state: "fail", detail: "3 of 21 failed" });
    expect(nextAction(withQa("fail")).text).toBe("final-v002 failed QA: fix it and render again");
    expect(nextAction(withQa("pass")).text).toBe("Watch final-v002 and approve it");
    expect(groupOf(withQa("pass"))).toBe("review");
    expect(groupOf(withQa("fail"))).toBe("in-progress");
  });

  it("flags an approval of an older render", () => {
    const view = toView(
      raw({
        short: shortFile({ status: "approved", approvals: [approval("output/final-v001.mp4")] }),
        result: result(),
        renders: [render("output/final-v002.mp4", qaReport("output/final-v002.mp4", "pass")), render("output/final-v001.mp4")],
      }),
    );
    expect(stations(view).find((s) => s.id === "approved")).toMatchObject({ state: "warn", detail: "final-v001, not the newest" });
    expect(nextAction(view).kind).toBe("review");
    expect(groupOf(view)).toBe("review");
  });

  it("is ready to publish once the newest final is approved, and lists the uploader's gates", () => {
    const approved = (upload: unknown) =>
      toView(
        raw({
          short: shortFile({ status: "approved", approvals: [approval("output/final-v001.mp4")] }),
          result: result(),
          upload,
          renders: [render("output/final-v001.mp4", qaReport("output/final-v001.mp4", "pass"))],
        }),
      );
    const ready = approved(UPLOAD);
    expect(groupOf(ready)).toBe("approved");
    expect(nextAction(ready).kind).toBe("publish");
    expect(publishProblems(ready)).toEqual([]);

    const { madeForKids: _unset, ...noKidsAnswer } = UPLOAD;
    expect(publishProblems(approved(noKidsAnswer)).join(" ")).toContain('"madeForKids" is not set');
    expect(publishProblems(approved({ ...UPLOAD, description: "Generated from code, for fun." })).join(" ")).toContain("made by code or AI");
    expect(publishProblems(approved(null))[0]).toContain("no upload.json yet");
    expect(publishProblems(approved({ ...UPLOAD, title: "a <b>" }))[0]).toContain("upload.json does not match its contract");
  });

  it("refuses an upload when the approved file changed after QA", () => {
    const view = toView(
      raw({
        short: shortFile({ status: "approved", approvals: [approval("output/final-v001.mp4")] }),
        result: result(),
        upload: UPLOAD,
        renders: [render("output/final-v001.mp4", qaReport("output/final-v001.mp4", "pass", 2048), 4096)],
      }),
    );
    expect(publishProblems(view).join(" ")).toContain("changed after QA");
  });

  it("shows an uploaded Short as on YouTube", () => {
    const view = toView(
      raw({
        short: shortFile({
          status: "uploaded",
          approvals: [approval("output/final-v001.mp4")],
          youtube: {
            videoId: "dwA7MPR2zCE",
            uploadedBy: "api",
            uploadedAt: "2026-12-14T07:27:25.723Z",
            renderFile: "output/final-v001.mp4",
            sha256: "9".repeat(64),
            title: "T",
            thumbnail: null,
          },
        }),
        result: result(),
        renders: [render("output/final-v001.mp4", qaReport("output/final-v001.mp4", "pass"))],
      }),
    );
    expect(groupOf(view)).toBe("uploaded");
    expect(stations(view).find((s) => s.id === "uploaded")).toMatchObject({ state: "done", detail: "dwA7MPR2zCE" });
    expect(nextAction(view)).toEqual({ kind: "done", text: "On YouTube as dwA7MPR2zCE" });
  });

  it("marks the station a running task works on", () => {
    const view = toView(raw({ result: result() }));
    expect(states(view, [{ kind: "render", command: "node scripts/render.ts shorts/S0007-west-8 --preset=preview" }]).preview).toBe("running");
    expect(states(view, [{ kind: "render", command: "node scripts/render.ts shorts/S0007-west-8 --preset=standard" }]).final).toBe("running");
    expect(states(view, [{ kind: "qa", command: "node scripts/qa.ts shorts/S0007-west-8" }]).qa).toBe("running");
  });

  it("reports files that break their contract instead of guessing", () => {
    const view = toView(raw({ short: { id: "S7" }, result: { fps: 30 }, renders: [render("output/final-v001.mp4", { verdict: "maybe" })] }));
    expect(view.short).toBeNull();
    expect(view.problems.map((p) => p.split(" ")[0])).toEqual(["short.json", "generated/result.json", "qa/final-v001.qa.json"]);
    expect(nextAction(view).kind).toBe("fix");
  });
});

describe("the station a task works on", () => {
  const renderTask = (command: string) => ({ kind: "render" as const, command });
  it("reads the preset, or the retried job's preset", () => {
    const jobs = [{ jobId: "R20261214-071708-yqrk", preset: "preview" }, { jobId: "R20261214-081708-abcd", preset: "final" }] as unknown as RenderJob[];
    expect(stationOfTask(renderTask("node scripts/render.ts shorts/S0001-a --preset=preview"))).toBe("preview");
    expect(stationOfTask(renderTask("node scripts/render.ts shorts/S0001-a --retry=R20261214-071708-yqrk"), jobs)).toBe("preview");
    expect(stationOfTask(renderTask("node scripts/render.ts shorts/S0001-a --retry=R20261214-081708-abcd"), jobs)).toBe("final");
  });
});
