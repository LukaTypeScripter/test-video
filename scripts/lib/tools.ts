import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { REPO_ROOT } from "./env.ts";

const ToolsFile = z.strictObject({
  ffmpeg: z.string().min(1),
  ffprobe: z.string().min(1),
  uv: z.string().min(1),
});
export type Tools = z.infer<typeof ToolsFile>;

export const TOOLS_FILE = path.join(REPO_ROOT, "tools.json");

/** Reads tool paths from tools.json (written by scripts/setup/install-tools.ps1). */
export function loadTools(): Tools {
  if (!fs.existsSync(TOOLS_FILE)) {
    throw new Error(
      `tools.json not found. Run: powershell -ExecutionPolicy Bypass -File scripts\\setup\\install-tools.ps1`,
    );
  }
  const tools = ToolsFile.parse(JSON.parse(fs.readFileSync(TOOLS_FILE, "utf8")));
  for (const [name, toolPath] of Object.entries(tools)) {
    if (!fs.existsSync(toolPath)) {
      throw new Error(`${name} not found at ${toolPath}. Re-run scripts\\setup\\install-tools.ps1.`);
    }
  }
  return tools;
}
