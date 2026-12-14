import { describe, expect, it } from "vitest";
import { guideOpacity, shockwave } from "../src/generators/orbit-grid/payoff.ts";
import { channelValue, createMotion } from "../src/lib/motion.ts";

describe("orbit-grid payoff", () => {
  it("hides the shockwave outside its run and grows it outward while it fades", () => {
    expect(shockwave(0, 2)).toEqual({ radius: 0, opacity: 0 });
    expect(shockwave(1, 2)).toEqual({ radius: 0, opacity: 0 });
    const early = shockwave(0.1, 2);
    const late = shockwave(0.8, 2);
    expect(late.radius).toBeGreaterThan(early.radius);
    expect(late.opacity).toBeLessThan(early.opacity);
    expect(late.radius).toBeLessThanOrEqual(2 * 1.3);
  });

  it("brightens the ring guides with the flash, within bounds", () => {
    expect(guideOpacity(0)).toBeCloseTo(0.55);
    expect(guideOpacity(1)).toBeCloseTo(1);
    expect(guideOpacity(5)).toBeCloseTo(1);
  });
});

describe("channelValue", () => {
  const manifest = {
    file: "scene.bin",
    dtype: "float32",
    byteOrder: "little",
    frames: 3,
    objects: 1,
    channels: ["zoom", "flash"],
  } as const;
  const scene = createMotion(new Float32Array([1, 0, 1.5, 1, 1.25, 0.5]), { ...manifest, channels: [...manifest.channels] });

  it("reads a channel by name and clamps the frame to the baked range", () => {
    expect(channelValue(scene, 1, "zoom")).toBe(1.5);
    expect(channelValue(scene, 2, "flash")).toBe(0.5);
    expect(channelValue(scene, 99, "zoom")).toBe(1.25);
    expect(channelValue(scene, -4, "flash")).toBe(0);
  });

  it("names a missing channel", () => {
    expect(() => channelValue(scene, 0, "wave")).toThrow(/wave/);
  });
});
