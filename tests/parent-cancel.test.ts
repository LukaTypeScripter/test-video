import { spawn } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { CANCEL_ENV } from "../scripts/lib/parent-cancel.ts";

// Starting Node took up to 15 s on the production machine during slow periods.
const SLOW_START_MS = 90_000;

const moduleUrl = pathToFileURL(path.resolve(import.meta.dirname, "..", "scripts", "lib", "parent-cancel.ts")).href;

interface Outcome {
  code: number | null;
  stdout: string;
}

/**
 * Runs a module-mode script that imports parent-cancel, keeps its stdin open, and writes "cancel"
 * once the script prints "ready" (when sendCancel is set).
 */
function runScript(body: string, options: { cancelEnv: boolean; sendCancel: boolean }): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (options.cancelEnv) env[CANCEL_ENV] = "1";
    else delete env[CANCEL_ENV];
    const child = spawn(process.execPath, ["--input-type=module", "-e", `import ${JSON.stringify(moduleUrl)};\n${body}`], {
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let sent = false;
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      if (options.sendCancel && !sent && stdout.includes("ready")) {
        sent = true;
        child.stdin.write("cancel\n");
      }
    });
    child.on("error", reject);
    child.on("close", (code) => {
      child.stdin.destroy();
      resolve({ code, stdout });
    });
  });
}

describe("cancelling a script from its parent", () => {
  it(
    "runs the script's cancel handler and lets it finish cleanly",
    async () => {
      const outcome = await runScript(
        `const { onParentCancel } = await import(${JSON.stringify(moduleUrl)});
         const timer = setInterval(() => {}, 1000);
         onParentCancel(() => { console.log("cancelled cleanly"); clearInterval(timer); process.exitCode = 3; });
         console.log("ready");`,
        { cancelEnv: true, sendCancel: true },
      );
      expect(outcome.stdout).toContain("cancelled cleanly");
      expect(outcome.code).toBe(3);
    },
    SLOW_START_MS,
  );

  it(
    "does not raise SIGINT, whose listeners (Remotion's) may exit at once",
    async () => {
      const outcome = await runScript(
        `process.once("SIGINT", () => { console.log("sigint"); process.exit(3); });
         setInterval(() => {}, 1000);
         console.log("ready");`,
        { cancelEnv: true, sendCancel: true },
      );
      expect(outcome.stdout).not.toContain("sigint");
      expect(outcome.code).toBe(130);
    },
    SLOW_START_MS,
  );

  it(
    "exits with 130 when the script has no cancel handler",
    async () => {
      const outcome = await runScript(`setInterval(() => {}, 1000); console.log("ready");`, { cancelEnv: true, sendCancel: true });
      expect(outcome.code).toBe(130);
    },
    SLOW_START_MS,
  );

  it(
    "lets a script finish on its own while stdin stays open",
    async () => {
      const outcome = await runScript(`setTimeout(() => console.log("finished"), 200);`, { cancelEnv: true, sendCancel: false });
      expect(outcome.stdout).toContain("finished");
      expect(outcome.code).toBe(0);
    },
    SLOW_START_MS,
  );

  it(
    "ignores stdin when the parent did not ask for it",
    async () => {
      const outcome = await runScript(`console.log("ready"); setTimeout(() => console.log("finished"), 1500);`, {
        cancelEnv: false,
        sendCancel: true,
      });
      expect(outcome.stdout).toContain("finished");
      expect(outcome.code).toBe(0);
    },
    SLOW_START_MS,
  );
});
