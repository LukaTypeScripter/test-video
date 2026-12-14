// Render single frames of a Short as PNGs in <short>/previews/stills/:
//   npm run still -- shorts/S0002-sort-64 --frames 0,300,520 [--scale 1] [--safe-area]
// Seconds work too: --at 1.5,10,17.2
import "./lib/env.ts";
import { parseArgs } from "node:util";
import { renderStills } from "./lib/render-pipeline.ts";
import { loadShort, shortPaths } from "./lib/shorts.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    frames: { type: "string" },
    at: { type: "string" },
    scale: { type: "string", default: "0.5" },
    "safe-area": { type: "boolean", default: false },
  },
});

const item = positionals[0];
if (!item || (!values.frames && !values.at)) {
  throw new Error("usage: npm run still -- <short folder> --frames 0,120 | --at 1.5,10 [--scale 1] [--safe-area]");
}
const list = (text: string): number[] => text.split(",").map((part) => Number(part.trim()));
const short = loadShort(shortPaths(item));
const frames = values.frames ? list(values.frames) : list(values.at ?? "").map((s) => Math.round(s * short.fps));

const started = Date.now();
const files = await renderStills(item, frames, { scale: Number(values.scale), safeArea: values["safe-area"] });
console.log(`${files.length} still(s) in ${((Date.now() - started) / 1000).toFixed(1)} s:\n  ${files.join("\n  ")}`);
