import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";

/** Reads a JSON file and validates it. The error names the file. */
export function readJson<T extends z.ZodType>(file: string, schema: T): z.infer<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Could not read ${file}: ${(error as Error).message}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${file} does not match its contract:\n${parsed.error.message}`);
  }
  return parsed.data;
}

/** Writes JSON atomically: a temporary file in the same folder, then a rename. */
export function writeJsonAtomic(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  fs.renameSync(temp, file);
}

/** writeJsonAtomic without blocking the event loop. The caller keeps writes to one file in sequence. */
export async function writeJsonAtomicAsync(file: string, data: unknown): Promise<void> {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(temp, text, "utf8");
  await fs.promises.rename(temp, file);
}
