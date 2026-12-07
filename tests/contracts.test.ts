import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { REPO_ROOT } from "../scripts/lib/env.ts";
import { GeneratorJob, MediaQaJob } from "../src/domain/contracts/index.ts";

// The same fixtures are validated by the generated Pydantic models in engine/tests/test_contracts.py.
const FIXTURES = path.join(REPO_ROOT, "contracts", "fixtures");
const SCHEMAS: Record<string, z.ZodType> = {
  "generator-job": GeneratorJob,
  "media-qa-job": MediaQaJob,
};

const fixtures = fs.readdirSync(FIXTURES).filter((name) => name.endsWith(".json"));

describe("contract fixtures", () => {
  it("covers every document with at least one valid and one invalid fixture", () => {
    for (const doc of Object.keys(SCHEMAS)) {
      expect(fixtures.some((f) => f === `${doc}.valid.json`)).toBe(true);
      expect(fixtures.some((f) => f.startsWith(`${doc}.invalid-`))).toBe(true);
    }
  });

  for (const name of fixtures) {
    const match = /^(.+?)\.(valid|invalid-[a-z-]+)\.json$/.exec(name);
    it(`${name} is ${match?.[2]?.startsWith("invalid") ? "rejected" : "accepted"}`, () => {
      expect(match).not.toBeNull();
      const schema = SCHEMAS[match?.[1] ?? ""];
      expect(schema).toBeDefined();
      const data: unknown = JSON.parse(fs.readFileSync(path.join(FIXTURES, name), "utf8"));
      const parsed = schema?.safeParse(data);
      expect(parsed?.success).toBe(match?.[2] === "valid");
    });
  }
});
