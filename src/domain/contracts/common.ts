import { z } from "zod";

/** Major.minor version of every contract document. Python refuses an unknown major version. */
export const SCHEMA_VERSION = "1.0";

export const SchemaVersion = z
  .string()
  .regex(/^1\.\d+$/)
  .describe("Contract version, major.minor. Readers refuse an unknown major version.");

export const Id = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
  .describe("Identifier made of letters, digits, dot, dash and underscore.");

export const FileName = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
  .describe("A file name inside the job's output folder. No directories.");

export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const PositiveInt = z.int().min(1);
export const Fps = z.int().min(1).max(120);
export const Dimension = z.int().min(16).max(8192);
