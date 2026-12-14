// npm run py -- check        ruff lint, ruff format check, mypy, pytest
// npm run py -- <command...> runs any command in the engine's Python environment
import { ENGINE_DIR } from "./lib/env.ts";
import { uvRun } from "./lib/python.ts";

const args = process.argv.slice(2);
const CHECK_STEPS: readonly (readonly string[])[] = [
  ["ruff", "check", "src", "tests"],
  ["ruff", "format", "--check", "src", "tests"],
  ["mypy"],
  ["pytest"],
];

if (args.length === 0) {
  console.error("usage: npm run py -- check | <command...>");
  process.exitCode = 2;
} else if (args[0] === "check") {
  for (const step of CHECK_STEPS) {
    console.log(`\n> ${step.join(" ")}`);
    const result = await uvRun(step, { cwd: ENGINE_DIR, echo: true });
    if (result.code !== 0) {
      console.error(`\nFAILED: ${step.join(" ")} (exit ${result.code})`);
      process.exitCode = result.code;
      break;
    }
  }
} else {
  const result = await uvRun(args, { cwd: ENGINE_DIR, echo: true });
  process.exitCode = result.code;
}
