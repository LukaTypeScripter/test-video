import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { US_STATE_CODES } from "../src/domain/contracts/generator.ts";
import { flagCrop } from "../src/generators/states-race/flags.ts";

const FLAGS = path.join(import.meta.dirname, "..", "public", "flags");
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe("states-race flags", () => {
  it("has a PNG flag for every state, so renders never fetch one", () => {
    for (const code of US_STATE_CODES) {
      const file = path.join(FLAGS, `us-${code.toLowerCase()}.png`);
      expect(fs.existsSync(file), file).toBe(true);
      const bytes = fs.readFileSync(file);
      expect(bytes.subarray(0, 8).equals(PNG), file).toBe(true);
      expect(bytes.readUInt32BE(16)).toBe(640); // width, from the PNG header
    }
    expect(fs.readdirSync(FLAGS)).toHaveLength(US_STATE_CODES.length);
  });

  it("keeps a 3:2 flag whole but for a slim crop, squeezing the rest into the marble", () => {
    const [sx, sy, sw, sh] = flagCrop(640, 427);
    expect(sy).toBe(0);
    expect(sh).toBe(427);
    expect(sw / sh).toBeCloseTo(1.3);
    expect(sx).toBeCloseTo((640 - sw) / 2);
    expect(sx / 640).toBeLessThan(0.1); // Texas's star sits 16% in from the hoist: kept
  });

  it("leaves near-square flags uncropped", () => {
    expect(flagCrop(640, 562)).toEqual([0, 0, 640, 562]);
  });
});
