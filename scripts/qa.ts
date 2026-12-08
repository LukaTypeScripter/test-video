// Full QA on a Short's render:  npm run qa -- shorts/S0001-orbit-sync [--render output/final-v002.mp4]
// Without --render it checks the newest final, or the preview when there is no final yet.
import "./lib/env.ts";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { runShortQa } from "./lib/qa-runner.ts";
import { loadShort, shortPaths, type ShortPaths } from "./lib/shorts.ts";

function latestRender(paths: ShortPaths): string {
  const finals = fs.existsSync(paths.outputDir)
    ? fs.readdirSync(paths.outputDir).filter((name) => /^final-v\d{3}\.mp4$/.test(name)).sort()
    : [];
  const newest = finals.at(-1);
  if (newest) return path.join(paths.outputDir, newest);
  const preview = path.join(paths.previewsDir, "preview.mp4");
  if (fs.existsSync(preview)) return preview;
  throw new Error(`No render found in ${paths.outputDir} or ${paths.previewsDir}`);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { render: { type: "string" } } });
const item = positionals[0];
if (!item) throw new Error("usage: npm run qa -- <short folder> [--render <file>]");
const paths = shortPaths(item);
const renderPath = values.render ? path.resolve(paths.dir, values.render) : latestRender(paths);

const report = await runShortQa(paths, loadShort(paths), renderPath);
for (const check of report.checks) {
  console.log(`${check.status.toUpperCase().padEnd(4)}  ${check.group.padEnd(9)}  ${check.id.padEnd(20)}  ${check.message}`);
}
const reportName = path.basename(renderPath, path.extname(renderPath));
console.log(`\nVerdict: ${report.verdict}. Report: ${path.join(paths.qaDir, `${reportName}.qa.md`)}`);
if (report.verdict === "fail") process.exitCode = 1;
