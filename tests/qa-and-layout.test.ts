import { describe, expect, it } from "vitest";
import { QaReport, reportToMarkdown, summarize, verdict, type QaCheckT } from "../src/domain/qa.ts";
import { cameraDistance, FIT_MARGIN, ringWidthShare } from "../src/generators/orbit-grid/layout.ts";

const check = (id: string, status: QaCheckT["status"]): QaCheckT => ({
  id,
  group: "technical",
  status,
  message: `${id} | ${status}`,
  details: {},
});

describe("QA verdicts", () => {
  it("fails on any failure, warns on any warning, otherwise passes", () => {
    expect(verdict(summarize([check("a", "pass"), check("b", "pass")]))).toBe("pass");
    expect(verdict(summarize([check("a", "pass"), check("b", "warn")]))).toBe("pass-with-warnings");
    expect(verdict(summarize([check("a", "warn"), check("b", "fail")]))).toBe("fail");
  });

  it("renders a Markdown table and escapes pipes", () => {
    const checks = [check("a", "pass"), check("b", "fail")];
    const summary = summarize(checks);
    const report = QaReport.parse({
      schemaVersion: "1.0",
      item: "shorts/S0001-x",
      render: "output/final-v001.mp4",
      createdAt: "2026-12-07T00:00:00Z",
      verdict: verdict(summary),
      summary,
      file: null,
      tools: { ffmpeg: "9.1" },
      checks,
      overrides: [],
    });
    const markdown = reportToMarkdown(report);
    expect(markdown).toContain("Verdict: **fail** (1 pass, 0 warn, 1 fail)");
    expect(markdown).toContain("| FAIL | technical | b | b \\| fail |");
  });

  it("only lets the creator override, with a reason", () => {
    const base = { schemaVersion: "1.0", item: "i", render: "r", createdAt: "t", verdict: "pass", summary: { pass: 0, warn: 0, fail: 0 }, file: null, tools: {}, checks: [] };
    expect(QaReport.safeParse({ ...base, overrides: [{ checkId: "loudness", reason: "Quiet on purpose for a calm loop", by: "creator", at: "t" }] }).success).toBe(true);
    expect(QaReport.safeParse({ ...base, overrides: [{ checkId: "loudness", reason: "ok", by: "creator", at: "t" }] }).success).toBe(false);
    expect(QaReport.safeParse({ ...base, overrides: [{ checkId: "loudness", reason: "Script decided this is fine", by: "script", at: "t" }] }).success).toBe(false);
  });
});

describe("orbit-grid layout", () => {
  it("fits the outer ring to the same share of a portrait frame for any radius", () => {
    const tan = Math.tan((20 * Math.PI) / 180);
    for (const radius of [0.5, 2.2, 10]) {
      const distance = cameraDistance(radius, 1080, 1920);
      const halfWidthAtRings = distance * tan * (1080 / 1920);
      expect(radius / halfWidthAtRings).toBeCloseTo(1 / FIT_MARGIN, 10);
    }
  });

  it("keeps the rings inside the frame and off the right-side buttons", () => {
    const share = ringWidthShare(1080, 1920);
    const rightEdge = 0.5 + share / 2;
    expect(rightEdge).toBeLessThanOrEqual(0.871);
  });
});
