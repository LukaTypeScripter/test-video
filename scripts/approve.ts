// Records the creator's approval of a render, the gate before any upload. Run it only on the
// creator's word, and quote it in the note:
//   npm run approve -- shorts/S0003-escape-8 --note "Creator, 2026-12-08: 'upload it'" [--render output/final-v001.mp4]
// Without --render, the newest output/final-vNNN.mp4 is approved.
import "./lib/env.ts";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { QaReport } from "../src/domain/qa.ts";
import { ShortFile } from "../src/domain/short.ts";
import { readJson, writeJsonAtomic } from "./lib/json-file.ts";
import { loadShort, shortPaths } from "./lib/shorts.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { note: { type: "string" }, render: { type: "string" } },
});
const item = positionals[0];
if (!item || !values.note || values.note.trim().length < 10) {
  throw new Error('usage: npm run approve -- <short folder> --note "who approved, when, in their words" [--render output/final-v001.mp4]');
}
const paths = shortPaths(item);
const short = loadShort(paths);

function newestRender(): string {
  const names = fs.existsSync(paths.outputDir) ? fs.readdirSync(paths.outputDir) : [];
  const newest = names
    .map((name) => ({ name, version: Number(/^final-v(\d+)\.mp4$/.exec(name)?.[1] ?? Number.NaN) }))
    .filter((r) => Number.isFinite(r.version))
    .sort((a, b) => b.version - a.version)[0];
  if (!newest) throw new Error(`No final render in ${paths.outputDir}`);
  return `output/${newest.name}`;
}

const render = (values.render ?? newestRender()).split(path.sep).join("/");
if (!fs.existsSync(path.join(paths.dir, render))) throw new Error(`${render} does not exist in ${paths.dir}`);
const qaFile = path.join(paths.qaDir, `${path.basename(render, ".mp4")}.qa.json`);
if (!fs.existsSync(qaFile)) throw new Error(`${render} has no QA report: run npm run qa first`);
const qa = readJson(qaFile, QaReport);
if (qa.verdict === "fail") throw new Error(`${render} failed QA; a failed render cannot be approved`);

const approved = ShortFile.parse({
  ...short,
  status: short.status === "uploaded" ? "uploaded" : "approved",
  approvals: [
    ...short.approvals,
    { gate: "final", renderFile: render, approvedBy: "creator", at: new Date().toISOString(), note: values.note.trim() },
  ],
  updatedAt: new Date().toISOString(),
});
writeJsonAtomic(paths.shortFile, approved);
console.log(`${short.id}: ${render} approved (QA ${qa.verdict}). Note: ${values.note.trim()}`);
