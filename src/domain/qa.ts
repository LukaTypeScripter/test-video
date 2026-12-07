import { z } from "zod";
import { FileMetadata, QaCheck, type QaStatus } from "./contracts/media-qa.ts";

export const QaOverride = z.strictObject({
  checkId: z.string(),
  reason: z.string().min(10),
  by: z.literal("creator"),
  at: z.string(),
});

export const QaReport = z.strictObject({
  schemaVersion: z.string(),
  item: z.string(),
  render: z.string(),
  createdAt: z.string(),
  verdict: z.enum(["pass", "pass-with-warnings", "fail"]),
  summary: z.strictObject({ pass: z.int(), warn: z.int(), fail: z.int() }),
  file: FileMetadata.nullable(),
  tools: z.record(z.string(), z.string()),
  checks: z.array(QaCheck),
  /** Warnings the creator accepted, each with a recorded reason. Failures cannot be overridden. */
  overrides: z.array(QaOverride),
});
export type QaReport = z.infer<typeof QaReport>;
export type QaCheckT = z.infer<typeof QaCheck>;

export function summarize(checks: readonly QaCheckT[]): QaReport["summary"] {
  const count = (status: QaStatus) => checks.filter((c) => c.status === status).length;
  return { pass: count("pass"), warn: count("warn"), fail: count("fail") };
}

export function verdict(summary: QaReport["summary"]): QaReport["verdict"] {
  if (summary.fail > 0) return "fail";
  return summary.warn > 0 ? "pass-with-warnings" : "pass";
}

export function reportToMarkdown(report: QaReport): string {
  const icon = { pass: "PASS", warn: "WARN", fail: "FAIL" } as const;
  const lines = [
    `# QA report: ${report.item}`,
    "",
    `- Render: \`${report.render}\``,
    `- Checked: ${report.createdAt}`,
    `- Verdict: **${report.verdict}** (${report.summary.pass} pass, ${report.summary.warn} warn, ${report.summary.fail} fail)`,
  ];
  if (report.file) {
    const f = report.file;
    lines.push(
      `- File: ${f.width}×${f.height}, ${f.fps} fps, ${f.frames} frames, ${f.durationSeconds.toFixed(3)} s, ` +
        `${f.videoCodec}${f.audioCodec ? ` + ${f.audioCodec} ${f.audioSampleRate} Hz ${f.audioChannels} ch` : ", no audio"}, ` +
        `${(f.sizeBytes / 1_048_576).toFixed(2)} MB`,
    );
  }
  lines.push(`- Tools: ${Object.entries(report.tools).map(([k, v]) => `${k} ${v}`).join("; ")}`, "", "| Status | Group | Check | Result |", "|---|---|---|---|");
  for (const check of report.checks) {
    lines.push(`| ${icon[check.status]} | ${check.group} | ${check.id} | ${check.message.replace(/\|/g, "\\|")} |`);
  }
  if (report.overrides.length > 0) {
    lines.push("", "## Overrides", "");
    for (const o of report.overrides) lines.push(`- ${o.checkId}: ${o.reason} (${o.by}, ${o.at})`);
  }
  return `${lines.join("\n")}\n`;
}
