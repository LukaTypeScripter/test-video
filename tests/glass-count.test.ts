import { describe, expect, it } from "vitest";
import { titleBeat } from "../src/generators/glass-count/beat.ts";

describe("the glass count's question", () => {
  it("pulses a whole number of times, so the last frame leads into the first", () => {
    for (const frames of [450, 900, 1800, 1799, 1234]) {
      expect(titleBeat(0, frames)).toBe(0);
      expect(titleBeat(frames, frames)).toBeCloseTo(0, 9);
      const step = Math.abs(titleBeat(frames - 1, frames) - titleBeat(frames, frames));
      expect(step).toBeLessThan(0.05);
    }
  });

  it("pulses about every 0.7 s at 30 fps", () => {
    const peaks = Array.from({ length: 1800 }, (_, f) => titleBeat(f, 1800)).filter((v, f, all) => f > 0 && v > (all[f - 1] ?? 0) && v >= (all[f + 1] ?? 0)).length;
    expect(peaks).toBeGreaterThanOrEqual(84);
    expect(peaks).toBeLessThanOrEqual(87);
  });
});
