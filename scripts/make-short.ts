// Create and generate a Short:
//   npm run make-short -- --id S0001 --slug orbit-sync --title "Orbit sync" \
//     --rings 8 --per-ring 12 --radius 2.2 --seconds 20 --seed 7 --note "How it differs from earlier Shorts"
//   npm run make-short -- --generator sorting-machine --count 64 --id S0002 --slug sort-64 --title "64 chips sort themselves"
//   npm run make-short -- --generator escape-rings --rings 8 --id S0003 --slug escape-8 --title "Can it escape 8 rings?"
//   npm run make-short -- --generator states-race --states TX,CA,FL,NY,OH,AZ --legs 3 --seconds 36 \
//     --id S0004 --slug states-6 --title "Which state wins?"
//   npm run make-short -- --generator glass-count --states TX,CA,FL,... --seconds 60 \
//     --id S0007 --slug glass-50 --title "How many marbles until the glass breaks?"
//   npm run make-short -- --generator car-survival --cars pickup,sports,minivan,hatchback --seconds 60 \
//     --id S0008 --slug cars-4 --title "Which car survives?" --material metal
// Sound (each optional; the default is glass, reverb 0.3, a major pentatonic key picked from the seed):
//     --key D --scale minor-pentatonic --material wood --reverb 0.2
// Regenerate an existing Short (reuses the result when nothing changed):
//   npm run make-short -- shorts/S0001-orbit-sync [--force]
import { REPO_ROOT } from "./lib/env.ts";
import path from "node:path";
import { parseArgs } from "node:util";
import { type GeneratorSpec, GeneratorSpec as GeneratorSpecSchema, SoundDesign } from "../src/domain/contracts/generator.ts";
import { createShort, defaultSound, generateShort, shortPaths } from "./lib/shorts.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    id: { type: "string" },
    slug: { type: "string" },
    title: { type: "string" },
    generator: { type: "string", default: "orbit-grid" },
    count: { type: "string", default: "64" },
    algorithm: { type: "string", default: "bitonic" },
    rings: { type: "string", default: "8" },
    states: { type: "string" },
    cars: { type: "string" },
    legs: { type: "string", default: "3" },
    "per-ring": { type: "string", default: "12" },
    radius: { type: "string", default: "2.2" },
    seconds: { type: "string", default: "20" },
    fps: { type: "string", default: "30" },
    seed: { type: "string", default: "1" },
    note: { type: "string", default: "" },
    key: { type: "string" },
    scale: { type: "string" },
    material: { type: "string" },
    reverb: { type: "string" },
    force: { type: "boolean", default: false },
  },
});

const toNumber = (name: string, value: string | undefined): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`--${name} must be a number, got ${value}`);
  return parsed;
};

const soundOptions = ["key", "scale", "material", "reverb"] as const;
if (positionals[0] && soundOptions.some((name) => values[name] !== undefined)) {
  throw new Error("--key, --scale, --material and --reverb apply to new Shorts; edit short.json to change one");
}

/** The default sound for the seed, with any sound options given on the command line. */
function chosenSound(seed: number): SoundDesign {
  const base = defaultSound(seed);
  return SoundDesign.parse({
    key: { tonic: values.key ?? base.key.tonic, scale: values.scale ?? base.key.scale },
    material: values.material ?? base.material,
    reverb: values.reverb === undefined ? base.reverb : toNumber("reverb", values.reverb),
  });
}

/** The generator's parameters from the command line; the contract rejects anything out of range. */
function chosenGenerator(): GeneratorSpec {
  if (values.generator === "sorting-machine") {
    return GeneratorSpecSchema.parse({ type: "sorting-machine", algorithm: values.algorithm, count: toNumber("count", values.count) });
  }
  if (values.generator === "states-race") {
    if (!values.states) throw new Error("--states needs the racing states, e.g. TX,CA,FL,NY");
    const states = values.states.split(",").map((code) => code.trim().toUpperCase());
    return GeneratorSpecSchema.parse({ type: "states-race", states, legs: toNumber("legs", values.legs) });
  }
  if (values.generator === "glass-count") {
    if (!values.states) throw new Error("--states needs the marbles in drop order, e.g. TX,CA,FL,NY,...");
    const states = values.states.split(",").map((code) => code.trim().toUpperCase());
    return GeneratorSpecSchema.parse({ type: "glass-count", states });
  }
  if (values.generator === "car-survival") {
    if (!values.cars) throw new Error("--cars needs two to four kinds, e.g. pickup,sports,minivan,hatchback");
    const cars = values.cars.split(",").map((kind) => kind.trim().toLowerCase());
    return GeneratorSpecSchema.parse({ type: "car-survival", cars });
  }
  if (values.generator === "escape-rings") {
    return GeneratorSpecSchema.parse({ type: "escape-rings", rings: toNumber("rings", values.rings) });
  }
  return GeneratorSpecSchema.parse({
    type: values.generator,
    rings: toNumber("rings", values.rings),
    perRing: toNumber("per-ring", values["per-ring"]),
    maxRadius: toNumber("radius", values.radius),
  });
}

const paths = positionals[0]
  ? shortPaths(positionals[0])
  : (() => {
      if (!values.id || !values.slug || !values.title) {
        throw new Error("New Shorts need --id, --slug and --title (or pass an existing Short folder)");
      }
      const seed = toNumber("seed", values.seed);
      return createShort({
        id: values.id,
        slug: values.slug,
        workingTitle: values.title,
        generator: chosenGenerator(),
        sound: chosenSound(seed),
        seed,
        seconds: toNumber("seconds", values.seconds),
        fps: toNumber("fps", values.fps),
        variationNote: values.note,
      });
    })();

const started = Date.now();
const { result, reused } = await generateShort(paths, { force: values.force });
const where = path.relative(REPO_ROOT, paths.dir);
console.log(
  `${where}: ${reused ? "reused the existing result" : `generated in ${((Date.now() - started) / 1000).toFixed(1)} s`}\n` +
    `  ${result.durationInFrames} frames at ${result.fps} fps, ${result.motion.objects} objects, ` +
    `${result.eventCount} sound events, loop closure error ${result.loopClosureError.toExponential(2)}\n` +
    `  sound: ${result.audio.integratedLufs?.toFixed(1) ?? "silent"} LUFS, true peak ` +
    `${result.audio.truePeakDbtp?.toFixed(1) ?? "-"} dBTP, limiter cut up to ${result.audio.limiterReductionDb.toFixed(1)} dB` +
    (result.warnings.length > 0 ? `\n  warnings: ${result.warnings.join("; ")}` : ""),
);
