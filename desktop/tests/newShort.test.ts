import { describe, expect, it } from "vitest";
import { ALL_STATES } from "../src/lib/states.ts";
import {
  checkForm,
  defaultForm,
  dropOrder,
  GENERATOR_DESCRIPTIONS,
  GENERATOR_TYPES,
  makeShortFlags,
  nextShortId,
  type NewShortForm,
  slugify,
} from "../src/lib/newShort.ts";

const folders = ["S0006-south-8-doors", "S0002-sort-64", "S0005-states-8-live"];

function form(overrides: Partial<NewShortForm> = {}): NewShortForm {
  return {
    ...defaultForm(folders, 4),
    title: "Which Western state wins?",
    slug: "west-8",
    note: "Western states, trapdoors on every course",
    states: ["CA", "WA", "OR", "NV"],
    legs: 2,
    ...overrides,
  };
}

describe("the New Short form", () => {
  it("proposes the next free id and a slug from the title", () => {
    expect(nextShortId(folders)).toBe("S0007");
    expect(nextShortId([])).toBe("S0001");
    expect(slugify("Which Southern state wins? 🏁")).toBe("which-southern-state-wins");
    expect(slugify("a".repeat(30) + " " + "b".repeat(30))).toBe("a".repeat(30));
  });

  it("reads each generator's description from its contract", () => {
    expect(GENERATOR_DESCRIPTIONS["states-race"]).toContain("elimination marble race");
    expect(Object.values(GENERATOR_DESCRIPTIONS).every((d) => d.length > 20)).toBe(true);
  });

  it("turns a valid form into make-short's options", () => {
    const f = form();
    const check = checkForm(f, new Set(["S0006"]));
    expect(check.errors).toEqual({});
    expect(check.sound).toEqual({ key: { tonic: "E", scale: "major-pentatonic" }, material: "glass", reverb: 0.3 });
    expect(makeShortFlags(f, check.spec!)).toEqual([
      ["id", "S0007"],
      ["slug", "west-8"],
      ["title", "Which Western state wins?"],
      ["generator", "states-race"],
      ["states", "CA,WA,OR,NV"],
      ["legs", "2"],
      ["seconds", "30"],
      ["fps", "30"],
      ["seed", "4"],
      ["note", "Western states, trapdoors on every course"],
    ]);
  });

  it("maps each generator's settings to make-short's option names", () => {
    const flagsFor = (overrides: Partial<NewShortForm>) => {
      const f = form(overrides);
      return makeShortFlags(f, checkForm(f, new Set()).spec!).slice(3, -4);
    };
    expect(flagsFor({ generator: "orbit-grid" })).toEqual([["generator", "orbit-grid"], ["rings", "8"], ["per-ring", "12"], ["radius", "2.2"]]);
    expect(flagsFor({ generator: "sorting-machine", sortCount: 128 })).toEqual([["generator", "sorting-machine"], ["count", "128"], ["algorithm", "bitonic"]]);
    expect(flagsFor({ generator: "escape-rings", escapeRings: 6 })).toEqual([["generator", "escape-rings"], ["rings", "6"]]);
  });

  it("adds a chosen sound", () => {
    const f = form({ customSound: true, sound: { key: { tonic: "D", scale: "minor-pentatonic" }, material: "wood", reverb: 0.2 } });
    expect(makeShortFlags(f, checkForm(f, new Set()).spec!).slice(-4)).toEqual([
      ["key", "D"],
      ["scale", "minor-pentatonic"],
      ["material", "wood"],
      ["reverb", "0.2"],
    ]);
  });

  it("explains what stops a Short from being created", () => {
    const errors = (overrides: Partial<NewShortForm>) => checkForm(form(overrides), new Set(["S0006", "S0007"])).errors;
    expect(errors({}).id).toBe("S0007 is already used");
    expect(errors({ id: "S08" }).id).toContain("four digits");
    expect(errors({ note: "new race" }).note).toContain("8 of at least 20");
    expect(errors({ slug: "West 8" }).slug).toBeDefined();
    expect(errors({ states: ["CA"] }).params).toContain("states");
    expect(errors({ generator: "sorting-machine", sortCount: 50 }).params).toContain("count");
    expect(errors({ generator: "escape-rings", escapeRings: 12 }).params).toContain("rings");
    expect(errors({ customSound: true, sound: { key: { tonic: "E", scale: "major-pentatonic" }, material: "glass", reverb: 2 } }).sound).toBeDefined();
  });

  it("warns, without refusing, about lengths outside the Shorts range", () => {
    const check = checkForm(form({ id: "S0008", seconds: 10 }), new Set());
    expect(check.errors).toEqual({});
    expect(check.warnings.seconds).toContain("15–60 s");
    expect(checkForm(form({ id: "S0008", seconds: 60 }), new Set()).warnings).toEqual({});
  });

  it("drops the glass count's marbles in an order the seed shuffles", () => {
    const all = [...ALL_STATES];
    const order = dropOrder(all, 7);
    expect([...order].sort()).toEqual([...all].sort());
    expect(order).not.toEqual(all);
    expect(dropOrder(all, 7)).toEqual(order);
    expect(dropOrder(all, 8)).not.toEqual(order);
  });

  it("needs at least 20 states for the glass count and passes them in drop order", () => {
    const few = checkForm(form({ id: "S0008", generator: "glass-count", seconds: 60 }), new Set());
    expect(few.errors.params).toMatch(/^states: /);
    const full = form({ id: "S0008", generator: "glass-count", states: [...ALL_STATES], seconds: 60, seed: 3 });
    const check = checkForm(full, new Set());
    expect(check.errors).toEqual({});
    if (!check.spec) throw new Error("expected a spec");
    const flags = new Map(makeShortFlags(full, check.spec));
    expect(flags.get("generator")).toBe("glass-count");
    expect(flags.get("states")).toBe(dropOrder(ALL_STATES, 3).join(","));
    expect(flags.has("legs")).toBe(false);
  });

  it("offers car survival first and passes the cars in bay order", () => {
    expect(GENERATOR_TYPES[0]).toBe("car-survival");
    const one = checkForm(form({ id: "S0008", generator: "car-survival", cars: ["pickup"], seconds: 60 }), new Set());
    expect(one.errors.params).toMatch(/^cars: /);
    const four = form({ id: "S0008", generator: "car-survival", cars: ["suv", "sedan", "minivan", "sports"], seconds: 60 });
    const check = checkForm(four, new Set());
    expect(check.errors).toEqual({});
    if (!check.spec) throw new Error("expected a spec");
    const flags = new Map(makeShortFlags(four, check.spec));
    expect(flags.get("generator")).toBe("car-survival");
    expect(flags.get("cars")).toBe("suv,sedan,minivan,sports");
    expect(flags.has("states")).toBe(false);
  });
});
