import { describe, expect, it } from "vitest";
import { colors } from "../src/brand/tokens.ts";
import {
  CENTER_FROM_TOP,
  cameraPosition,
  chipColor,
  FOV_DEGREES,
  frameStack,
  HEIGHT_SHARE,
  WIDTH_SHARE,
} from "../src/generators/sorting-machine/layout.ts";

const tanHalf = Math.tan((FOV_DEGREES * Math.PI) / 360);

describe("sorting machine framing", () => {
  it("fits a 64-chip stack to the height share of a 9:16 frame and keeps the longest chip inside the width share", () => {
    const longest = 0.62 * 64;
    const framing = frameStack(64, longest, 1080, 1920);
    const visibleHeight = 2 * framing.distance * tanHalf;
    expect(64 / visibleHeight).toBeLessThanOrEqual(HEIGHT_SHARE + 1e-9);
    expect(longest / (visibleHeight * (1080 / 1920))).toBeLessThanOrEqual(WIDTH_SHARE + 1e-9);
    // The stack's centre sits above the middle of the frame, clear of the Shorts title area.
    expect(-framing.targetY / visibleHeight).toBeCloseTo(0.5 - CENTER_FROM_TOP, 9);
  });

  it("backs off for wide stacks instead of cropping them", () => {
    const narrow = frameStack(32, 10, 1080, 1920);
    const wide = frameStack(32, 60, 1080, 1920);
    expect(wide.distance).toBeGreaterThan(narrow.distance);
  });

  it("moves the camera in with zoom and sways it with yaw", () => {
    const framing = frameStack(64, 40, 1080, 1920);
    const far = cameraPosition(framing, 1, 0);
    const near = cameraPosition(framing, 1.07, 0);
    const dist = ([x, y, z]: number[]) => Math.hypot(x ?? 0, (y ?? 0) - framing.targetY, z ?? 0);
    expect(dist(near)).toBeCloseTo(dist(far) / 1.07, 6);
    expect(cameraPosition(framing, 1, 1)[0]).toBeGreaterThan(far[0]);
    expect(cameraPosition(framing, 1, -1)[0]).toBeLessThan(far[0]);
  });
});

describe("chip colours", () => {
  it("run from brand blue to white", () => {
    expect(chipColor(0).toLowerCase()).toBe(colors.electricBlue.toLowerCase());
    expect(chipColor(1).toLowerCase()).toBe(colors.white.toLowerCase());
    expect(chipColor(0.55).toLowerCase()).toBe(colors.cyan.toLowerCase());
    expect(chipColor(-1)).toBe(chipColor(0));
    expect(chipColor(2)).toBe(chipColor(1));
  });

  it("get lighter as the value rises", () => {
    const luminance = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    };
    const values = Array.from({ length: 21 }, (_, i) => chipColor(i / 20)).map(luminance);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual((values[i - 1] ?? 0) - 1e-9);
  });
});
