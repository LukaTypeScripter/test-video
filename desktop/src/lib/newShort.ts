// The New Short form: its fields, its checks (the engine's own contracts), and the make-short
// options it becomes. Mirrors scripts/make-short.ts; the engine checks everything again.
import {
  CAR_TYPES,
  CarSurvivalParams,
  type CarType,
  EscapeRingsParams,
  GeneratorSpec,
  GlassCountParams,
  NOTE_NAMES,
  OrbitGridParams,
  SoundDesign,
  SortingMachineParams,
  StatesRaceParams,
} from "@engine/domain/contracts/generator.ts";
import { defaultSound, SHORT_SECONDS, VARIATION_NOTE_MIN } from "@engine/domain/short.ts";

export type GeneratorType = GeneratorSpec["type"];

/** Newest format first. */
export const GENERATOR_TYPES: readonly GeneratorType[] = ["car-survival", "glass-count", "states-race", "escape-rings", "sorting-machine", "orbit-grid"];

const description = (schema: { meta(): { description?: string | undefined } | undefined }): string => schema.meta()?.description ?? "";

/** Each generator's description, from its contract. */
export const GENERATOR_DESCRIPTIONS: Record<GeneratorType, string> = {
  "states-race": description(StatesRaceParams),
  "glass-count": description(GlassCountParams),
  "car-survival": description(CarSurvivalParams),
  "escape-rings": description(EscapeRingsParams),
  "sorting-machine": description(SortingMachineParams),
  "orbit-grid": description(OrbitGridParams),
};

export const SORT_COUNTS = [16, 32, 64, 128] as const;
export const FPS_CHOICES = [24, 30, 60] as const;
export const TONICS = NOTE_NAMES;
export const SCALES = ["major-pentatonic", "minor-pentatonic"] as const;
export const MATERIALS = ["glass", "wood", "metal"] as const;
export const CARS = CAR_TYPES;
export const CAR_NAMES: Record<CarType, string> = {
  hatchback: "Hatchback",
  sedan: "Sedan",
  sports: "Sports car",
  pickup: "Pickup",
  suv: "SUV",
  minivan: "Minivan",
};
export const DEFAULT_CARS: readonly CarType[] = ["pickup", "sports", "minivan", "hatchback"];
const MAX_FRAMES = 216_000;

export interface NewShortForm {
  id: string;
  title: string;
  slug: string;
  /** Once the creator edits the slug it stops following the title. */
  slugTouched: boolean;
  note: string;
  generator: GeneratorType;
  orbitRings: number;
  orbitPerRing: number;
  orbitRadius: number;
  sortCount: number;
  escapeRings: number;
  /** Roster order. */
  states: string[];
  legs: number;
  /** Bay order. */
  cars: CarType[];
  seconds: number;
  fps: number;
  seed: number;
  customSound: boolean;
  sound: SoundDesign;
}

/** The next free id after the highest one in use: S0006 → S0007. */
export function nextShortId(folders: readonly string[]): string {
  const highest = folders.reduce((max, folder) => {
    const n = Number(/^S(\d{4})-/.exec(folder)?.[1] ?? -1);
    return Math.max(max, n);
  }, 0);
  return `S${String(highest + 1).padStart(4, "0")}`;
}

/** "Which Southern state wins?" → "which-southern-state-wins". */
export function slugify(title: string): string {
  const words = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let slug = "";
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > 40) break;
    slug = next;
  }
  return slug;
}

export function defaultForm(folders: readonly string[], seed: number): NewShortForm {
  return {
    id: nextShortId(folders),
    title: "",
    slug: "",
    slugTouched: false,
    note: "",
    generator: "states-race",
    orbitRings: 8,
    orbitPerRing: 12,
    orbitRadius: 2.2,
    sortCount: 64,
    escapeRings: 8,
    states: [],
    legs: 3,
    cars: [...DEFAULT_CARS],
    seconds: 30,
    fps: 30,
    seed,
    customSound: false,
    sound: defaultSound(seed),
  };
}

/** The generator spec the form describes, before checking. */
export function generatorDraft(form: NewShortForm): unknown {
  switch (form.generator) {
    case "orbit-grid":
      return { type: "orbit-grid", rings: form.orbitRings, perRing: form.orbitPerRing, maxRadius: form.orbitRadius };
    case "sorting-machine":
      return { type: "sorting-machine", algorithm: "bitonic", count: form.sortCount };
    case "escape-rings":
      return { type: "escape-rings", rings: form.escapeRings };
    case "states-race":
      return { type: "states-race", states: form.states, legs: form.legs };
    case "glass-count":
      return { type: "glass-count", states: dropOrder(form.states, form.seed) };
    case "car-survival":
      return { type: "car-survival", cars: form.cars };
  }
}

/** The order the marbles drop in: the chosen states shuffled by the seed, the same for the same seed. */
export function dropOrder(states: readonly string[], seed: number): string[] {
  const order = [...states];
  let h = (seed >>> 0) ^ 0x9e3779b9;
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  };
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  return order;
}

export type FormField = "id" | "title" | "slug" | "note" | "seconds" | "fps" | "seed" | "sound" | "params";

export interface FormCheck {
  errors: Partial<Record<FormField, string>>;
  /** Accepted, but QA or the channel's rules will flag it. */
  warnings: Partial<Record<FormField, string>>;
  spec: GeneratorSpec | null;
  /** The sound the Short gets: the seed's default unless the creator chose one. */
  sound: SoundDesign;
}

export function checkForm(form: NewShortForm, takenIds: ReadonlySet<string>): FormCheck {
  const errors: FormCheck["errors"] = {};
  const warnings: FormCheck["warnings"] = {};

  if (!/^S\d{4}$/.test(form.id)) errors.id = "An id is S and four digits, like S0007";
  else if (takenIds.has(form.id)) errors.id = `${form.id} is already used`;
  if (form.title.trim() === "") errors.title = "Give the Short a working title";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)) errors.slug = "Lowercase words joined by dashes";
  const note = form.note.trim();
  if (note.length < VARIATION_NOTE_MIN) {
    errors.note = `Say how this Short differs from earlier ones (${note.length} of at least ${VARIATION_NOTE_MIN} characters)`;
  }

  if (!Number.isInteger(form.fps) || form.fps < 1 || form.fps > 120) errors.fps = "1 to 120 frames a second";
  const frames = Math.round(form.seconds * form.fps);
  if (!Number.isFinite(form.seconds) || form.seconds <= 0 || frames < 1) errors.seconds = "Longer than zero";
  else if (frames > MAX_FRAMES) errors.seconds = "Too long for the engine";
  else if (form.seconds < SHORT_SECONDS.min || form.seconds > SHORT_SECONDS.max) {
    warnings.seconds = `Shorts are ${SHORT_SECONDS.min}–${SHORT_SECONDS.max} s; QA will flag this length`;
  }
  if (!Number.isInteger(form.seed) || form.seed < 0 || form.seed > 4294967295) errors.seed = "A whole number from 0";

  const parsed = GeneratorSpec.safeParse(generatorDraft(form));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    errors.params = `${typeof field === "string" ? `${field}: ` : ""}${issue?.message ?? "Check the generator settings"}`;
  }

  let sound = defaultSound(form.seed);
  if (form.customSound) {
    const custom = SoundDesign.safeParse(form.sound);
    if (custom.success) sound = custom.data;
    else errors.sound = custom.error.issues[0]?.message ?? "Check the sound";
  }

  return { errors, warnings, spec: parsed.success ? parsed.data : null, sound };
}

/** make-short's options for a checked form, as (name, value) pairs. */
export function makeShortFlags(form: NewShortForm, spec: GeneratorSpec): [string, string][] {
  const flags: [string, string][] = [
    ["id", form.id],
    ["slug", form.slug],
    ["title", form.title.trim()],
    ["generator", spec.type],
  ];
  switch (spec.type) {
    case "orbit-grid":
      flags.push(["rings", String(spec.rings)], ["per-ring", String(spec.perRing)], ["radius", String(spec.maxRadius)]);
      break;
    case "sorting-machine":
      flags.push(["count", String(spec.count)], ["algorithm", spec.algorithm]);
      break;
    case "escape-rings":
      flags.push(["rings", String(spec.rings)]);
      break;
    case "states-race":
      flags.push(["states", spec.states.join(",")], ["legs", String(spec.legs)]);
      break;
    case "glass-count":
      flags.push(["states", spec.states.join(",")]);
      break;
    case "car-survival":
      flags.push(["cars", spec.cars.join(",")]);
      break;
  }
  flags.push(["seconds", String(form.seconds)], ["fps", String(form.fps)], ["seed", String(form.seed)], ["note", form.note.trim()]);
  if (form.customSound) {
    flags.push(
      ["key", form.sound.key.tonic],
      ["scale", form.sound.key.scale],
      ["material", form.sound.material],
      ["reverb", String(form.sound.reverb)],
    );
  }
  return flags;
}

/** How many finalists each leg leaves, as the race narrows: 8 → 4 → 2 → 1. */
export function legHint(states: number, legs: number): string {
  if (states < 2) return "Pick at least two states";
  return `${states} states race ${legs} ${legs === 1 ? "leg" : "legs"}`;
}
