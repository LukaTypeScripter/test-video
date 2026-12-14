// Cancelling a script from the program that started it.
//
// Ctrl+C reaches a script only through a console. A program that starts scripts without one (the
// desktop app, on Windows) sets INVISIBLE_LAYER_CANCEL_STDIN=1 and writes the line "cancel" to the
// script's stdin instead. The script then behaves as if Ctrl+C was pressed: its SIGINT handler runs
// (the render pipeline marks its job cancelled and stops Remotion), or, when it has none, it exits
// with code 130 like any interrupted program. Imported by env.ts, so every script supports it.

export const CANCEL_ENV = "INVISIBLE_LAYER_CANCEL_STDIN";

type Input = NodeJS.ReadableStream & { unref?: () => void };

/** Turns a "cancel" line on the input into SIGINT. Never keeps the script running by itself. */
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
  if (process.listenerCount("SIGINT") > 0) {
    process.emit("SIGINT", "SIGINT");
  } else {
    process.exit(130);
  }
}

if (process.env[CANCEL_ENV] === "1") listenForParentCancel();
