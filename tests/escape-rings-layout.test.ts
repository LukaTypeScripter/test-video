import { describe, expect, it } from "vitest";
import { colors } from "../src/brand/tokens.ts";
import { hash01, ringRgb, SHATTER_SECONDS, shard, toPixel, view, WORLD_WIDTH } from "../src/generators/escape-rings/layout.ts";

const OUTER_RADIUS = 4.3; // the engine's outermost ring

describe("escape-rings layout", () => {
  it("keeps the outer ring clear of the frame edges and the Shorts buttons on the right", () => {
    const v = view(1080, 1920);
    const [right] = toPixel(v, 1, OUTER_RADIUS + 0.075, 0);
    const [left] = toPixel(v, 1, -(OUTER_RADIUS + 0.075), 0);
    expect(right).toBeLessThanOrEqual(0.875 * 1080);
    expect(left).toBeGreaterThanOrEqual(0.125 * 1080);
    const [, bottom] = toPixel(v, 1.06, 0, -OUTER_RADIUS); // at the camera's closest
    expect(bottom).toBeLessThan(0.8 * 1920); // above the title and caption area
    expect(WORLD_WIDTH).toBeGreaterThan(2 * OUTER_RADIUS);
  });

  it("maps world y up to canvas y down, around the rings' centre", () => {
    const v = view(1080, 1920);
    const [cx, cy] = toPixel(v, 1, 0, 0);
    const [, up] = toPixel(v, 1, 0, 1);
    expect([cx, cy]).toEqual([540, v.cy]);
    expect(up).toBeLessThan(cy);
    const [zx] = toPixel(v, 2, 1, 0);
    expect(zx - cx).toBeCloseTo(2 * v.scale);
  });

  it("colours rings from electric blue inside to ice blue outside", () => {
    const hex = (rgb: number[]) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    expect(hex(ringRgb(0, 8))).toBe(colors.electricBlue.toUpperCase());
    expect(hex(ringRgb(7, 8))).toBe(colors.iceBlue.toUpperCase());
    expect(ringRgb(0, 1)).toEqual(ringRgb(0, 1));
  });

  it("scatters shards the same way every render, outward and falling, faded by the end", () => {
    expect(hash01(3, 5, 1)).toBe(hash01(3, 5, 1));
    expect(hash01(3, 5, 1)).not.toBe(hash01(3, 6, 1));
    const start = shard(2, 4, 3, 0.5, 0.7, 0);
    for (const value of [start.dx, start.dy, start.spin]) expect(value).toBeCloseTo(0);
    expect(start.alpha).toBe(1);
    const later = shard(2, 4, 3, 0.5, 0.7, 0.6);
    const outward = later.dx * start.pivotX + (later.dy + 0.5 * 7 * 0.36) * start.pivotY;
    expect(outward).toBeGreaterThan(0);
    expect(shard(2, 4, 3, 0.5, 0.7, SHATTER_SECONDS).alpha).toBe(0);
  });
});
