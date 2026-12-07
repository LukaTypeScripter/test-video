// Settings for the Remotion CLI and Remotion Studio.
// Renders started by scripts/render.ts pass their options explicitly.
import { Config } from "@remotion/cli/config";

Config.setEntryPoint("src/index.ts");
Config.setVideoImageFormat("jpeg");
Config.setChromiumOpenGlRenderer("angle");
