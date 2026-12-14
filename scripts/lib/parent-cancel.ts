// Cancelling a script from the program that started it.
//
// Ctrl+C reaches a script only through a console. A program that starts scripts without one (the
// desktop app, on Windows) sets INVISIBLE_LAYER_CANCEL_STDIN=1 and writes the line "cancel" to the
// script's stdin instead. Code that can stop cleanly registers with onParentCancel (the render
// pipeline cancels Remotion and records the job as cancelled); a script with no such handler exits
// with code 130 like any interrupted program. Imported by env.ts, so every script supports it.
//
// The request is deliberately not turned into SIGINT: Remotion's browser runner has its own SIGINT
// listener that exits the process at once (2026-12-14), before the pipeline can record anything.

export const CANCEL_ENV = "INVISIBLE_LAYER_CANCEL_STDIN";

type Input = NodeJS.ReadableStream & { unref?: () => void };

const handlers = new Set<() => void>();

/** Runs `handler` when the parent program asks this script to stop. Returns a function that removes it. */
export function onParentCancel(handler: () => void): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/** Acts on a "cancel" line on the input. Never keeps the script running by itself. */
export function listenForParentCancel(input: Input = process.stdin): void {
  let pending = "";
  input.setEncoding("utf8");
  input.on("data", (chunk: string | Buffer) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    if (lines.some((line) => line.trim() === "cancel")) requestCancel();
  });
  // A parent that goes away closes the pipe; that alone is not a request to cancel.
  input.on("error", () => {});
  input.unref?.();
}

function requestCancel(): void {
  if (handlers.size === 0) process.exit(130);
  for (const handler of [...handlers]) handler();
}

if (process.env[CANCEL_ENV] === "1") listenForParentCancel();
