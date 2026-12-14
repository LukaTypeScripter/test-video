import { describe, expect, it } from "vitest";
import { type RaceLeg, StatesRaceLayout } from "../src/domain/contracts/generator.ts";
import {
  bounds,
  camera,
  courseHits,
  doorSwing,
  doorWarn,
  flashAt,
  glassAt,
  hash01,
  leaderCallAt,
  legAt,
  pegHits,
  resultsLegAt,
  rosterAt,
  sparksAt,
  toFrame,
  toPixel,
} from "../src/generators/states-race/geometry.ts";

// The engine's portrait box for 1080x1920: 9 world units wide, course from 4% to 83% of the width.
// The course shows in the band from 13% to 77% of the height and is 1.55 bands tall: the camera
// scrolls down it, and at its lowest the finish line sits at the band's bottom.
const W = 9;
const H = (9 * 1920) / 1080;
const LEFT = 0.04 * W;
const RIGHT = 0.83 * W;
const VIEW_TOP = 0.13 * H;
const VIEW_BOTTOM = 0.77 * H;
const TOP = VIEW_TOP;
const FINISH = TOP + 1.55 * (VIEW_BOTTOM - VIEW_TOP);
const MAX_SCROLL = FINISH - VIEW_BOTTOM;
const MAX_ZOOM = 1.05; // the push-in near each finish

function leg(index: number, entrants: number[], order: number[], eliminated: number[], frames: [number, number, number, number]): RaceLeg {
  const [startFrame, gateFrame, endFrame, nextFrame] = frames;
  return {
    index,
    startFrame,
    gateFrame,
    endFrame,
    nextFrame,
    advance: order.length,
    entrants,
    order,
    eliminated,
    timeUp: false,
    finishY: FINISH,
    gate: [{ ax: LEFT, ay: TOP + 1, bx: RIGHT, by: TOP + 1, radius: 0.06 }],
    segments: [
      { ax: LEFT, ay: TOP, bx: LEFT, by: FINISH, radius: 0.06 },
      { ax: RIGHT, ay: TOP, bx: RIGHT, by: FINISH, radius: 0.06 },
      { ax: LEFT, ay: TOP, bx: RIGHT, by: TOP, radius: 0.06 },
    ],
    pegs: [
      { x: 3, y: 6, radius: 0.075 },
      { x: 5, y: 6, radius: 0.075 },
    ],
    spinners: [],
    pegHitFrames: [100, 104, 130],
    pegHitPegs: [0, 1, 0],
    bumpers: [{ x: 4, y: 9, radius: 0.18 }],
    bumperHitFrames: [120],
    bumperHitBumpers: [0],
    glass: [
      { ax: LEFT, ay: 12, bx: RIGHT, by: 12, radius: 0.08, hp: 3 },
      { ax: LEFT, ay: 10, bx: 2, by: 10.5, radius: 0.08, hp: 2 },
    ],
    glassHitFrames: [140, 150, 160],
    glassHitBlocks: [0, 0, 1],
    glassBreakFrames: [index === 0 ? 170 : -1, -1],
    doors: [{ ax: 2, ay: 6, bx: 3, by: 6.2, radius: 0.06, period: 2, open: 0.8, phase: 0.5 }],
    doorDropFrames: index === 0 ? [130, 131] : [],
    doorDropDoors: index === 0 ? [0, 0] : [],
    sparkFrames: [120, 120, 140],
    sparkX: [4, 4.1, 3],
    sparkY: [9, 9.1, 12],
    sparkPower: [0.8, 0.5, 0.8],
    leaderFrames: index === 0 ? [80, 200] : [],
    leaderEntrants: index === 0 ? [1, 2] : [],
  };
}

// four states, two legs: FL and TX advance from leg 1, TX wins the final (ids index the entrants)
const layout: StatesRaceLayout = StatesRaceLayout.parse({
  schemaVersion: "1.0",
  worldWidth: W,
  worldHeight: H,
  viewTop: VIEW_TOP,
  viewBottom: VIEW_BOTTOM,
  ballRadius: 0.28,
  entrants: [
    { code: "TX", name: "Texas", color: "#E0533A", dark: "#7A2414" },
    { code: "CA", name: "California", color: "#3AA0E0", dark: "#14507A" },
    { code: "FL", name: "Florida", color: "#5AE03A", dark: "#247A14" },
    { code: "NY", name: "New York", color: "#C03AE0", dark: "#5E147A" },
  ],
  legs: [leg(0, [0, 1, 2, 3], [2, 0], [3, 1], [0, 60, 300, 330]), leg(1, [2, 0], [0], [2], [330, 370, 600, 600])],
  winner: 0,
  standings: [0, 2, 3, 1],
  winFrame: 600,
  resetFrame: 700,
});

describe("states-race layout", () => {
  it("keeps the course clear of the Shorts buttons and caption, even fully zoomed in", () => {
    const b = bounds(layout.legs[0] as RaceLeg);
    const atTop = camera(layout, 1080, MAX_ZOOM, 0, 0, 0);
    const atFinish = camera(layout, 1080, MAX_ZOOM, 0, 0, MAX_SCROLL);
    const [left, top] = toPixel(atTop, b.left - 0.06, b.top);
    const [right] = toPixel(atTop, b.right + 0.06, b.top);
    const [, finish] = toPixel(atFinish, b.left, b.finish + 0.16);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(0.87 * 1080);
    expect(finish).toBeLessThanOrEqual(0.8 * 1920);
    expect(top).toBeGreaterThan(0.105 * 1920); // below the roster
  });

  it("maps the world straight to pixels when there is no zoom or shake, and scrolls the course up", () => {
    const cam = camera(layout, 1080, 1, 0, 0);
    expect(toPixel(cam, 0, 0)).toEqual([0, 0]);
    const [x, y] = toPixel(cam, W, H);
    expect(x).toBeCloseTo(1080);
    expect(y).toBeCloseTo(1920);
    const scrolled = camera(layout, 1080, 1, 0, 0, MAX_SCROLL);
    expect(toPixel(scrolled, 0, FINISH)[1]).toBeCloseTo(VIEW_BOTTOM * (1080 / W));
    // the stage is fixed to the frame: zoom and shake leave it alone, the scroll does not
    const zoomed = camera(layout, 1080, MAX_ZOOM, 1, 7, 2);
    expect(toFrame(zoomed, 4, 2 + 5)).toEqual([4 * 120, 5 * 120]);
  });

  it("keeps the results card on the leg that just ended, over the next course", () => {
    expect(resultsLegAt(layout, 310)).toBe(0);
    expect(resultsLegAt(layout, 340)).toBe(0); // the next course is drawing in
    expect(legAt(layout, 340)).toBe(1);
  });

  it("cracks glass with each hit and shatters it at its break frame", () => {
    const first = layout.legs[0] as RaceLeg;
    const hits = courseHits(first);
    expect(glassAt(first, hits, 0, 139)).toEqual({ cracks: 0, brokenFor: -1 });
    expect(glassAt(first, hits, 0, 155)).toEqual({ cracks: 2, brokenFor: -1 });
    expect(glassAt(first, hits, 0, 175)).toEqual({ cracks: 2, brokenFor: 5 });
    expect(glassAt(first, hits, 1, 400)).toEqual({ cracks: 1, brokenFor: -1 });
    expect(hits.bumpers.get(0)).toEqual([120]);
  });

  it("swings trapdoors open on the leg clock, warns before, and pairs drops with doors", () => {
    const first = layout.legs[0] as RaceLeg;
    const door = first.doors[0] as RaceLeg["doors"][number];
    // open while (clock + 0.5) mod 2 < 0.8: from clock 1.5 to 2.3, then 3.5 to 4.3
    expect(doorSwing(door, 1.0)).toBe(0);
    expect(doorSwing(door, 1.56)).toBeCloseTo(0.5, 5);
    expect(doorSwing(door, 1.9)).toBe(1);
    expect(doorSwing(door, 2.24)).toBeCloseTo(0.5, 5);
    expect(doorSwing(door, 2.35)).toBe(0);
    expect(doorSwing(door, 3.9)).toBe(1); // the next opening
    expect(doorSwing(door, -0.1)).toBe(1); // before the gate: the cycle runs backwards too (−0.5 to 0.3)
    expect(doorWarn(door, 1.0)).toBe(0); // 0.5 s to go
    expect(doorWarn(door, 1.3)).toBeCloseTo(0.5, 5);
    expect(doorWarn(door, 1.9)).toBe(0); // open, not warning
    expect(courseHits(first).doors.get(0)).toEqual([130, 131]);
  });

  it("calls the newest lead change for a moment", () => {
    const first = layout.legs[0] as RaceLeg;
    expect(leaderCallAt(first, 79, 36)).toBeNull();
    expect(leaderCallAt(first, 90, 36)).toEqual({ entrant: 1, age: 10 });
    expect(leaderCallAt(first, 116, 36)).toBeNull();
    expect(leaderCallAt(first, 210, 36)).toEqual({ entrant: 2, age: 10 });
  });

  it("keeps each spark alive for its life only", () => {
    const first = layout.legs[0] as RaceLeg;
    expect(sparksAt(first, 119, 12)).toEqual([]);
    expect(sparksAt(first, 125, 12).map((s) => s.index)).toEqual([0, 1]);
    expect(sparksAt(first, 145, 12)).toEqual([{ index: 2, age: 5 }]);
  });

  it("finds the leg on screen from its frames", () => {
    expect(legAt(layout, 0)).toBe(0);
    expect(legAt(layout, 329)).toBe(0);
    expect(legAt(layout, 330)).toBe(1);
    expect(legAt(layout, 690)).toBe(1);
  });

  it("flashes a peg on its strike and fades it after", () => {
    const hits = pegHits(layout.legs[0] as RaceLeg);
    expect(hits.get(0)).toEqual([100, 130]);
    expect(flashAt(hits.get(0), 99)).toBe(0);
    expect(flashAt(hits.get(0), 100)).toBe(1);
    expect(flashAt(hits.get(0), 104)).toBeCloseTo(Math.exp(-1));
    expect(flashAt(hits.get(0), 130)).toBe(1);
    expect(flashAt(hits.get(1), 500)).toBe(0);
  });

  it("crosses out each state once its leg ends and clears the roster for the loop", () => {
    const none = [0, 0, 0, 0];
    expect(rosterAt(layout, 10, none).map((r) => r.status)).toEqual(["waiting", "waiting", "waiting", "waiting"]);
    expect(rosterAt(layout, 200, [2, 0, 1, 0]).map((r) => r.status)).toEqual(["advanced", "racing", "advanced", "racing"]);
    expect(rosterAt(layout, 200, [2, 0, 1, 0])[0]?.place).toBe(2);
    expect(rosterAt(layout, 400, none).map((r) => r.status)).toEqual(["racing", "out", "racing", "out"]);
    expect(rosterAt(layout, 610, none).map((r) => r.status)).toEqual(["advanced", "out", "out", "out"]);
    expect(rosterAt(layout, 610, none)[0]?.place).toBe(1);
    expect(rosterAt(layout, 700, none).map((r) => r.status)).toEqual(["waiting", "waiting", "waiting", "waiting"]);
  });

  it("gives the same scatter on every render", () => {
    expect(hash01(3, 7, 1)).toBe(hash01(3, 7, 1));
    expect(hash01(3, 7, 1)).not.toBe(hash01(3, 8, 1));
    for (let i = 0; i < 50; i++) {
      const v = hash01(i, i * 3, 2);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
