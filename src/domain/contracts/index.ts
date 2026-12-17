import { CarSurvivalLayout, EventsFile, GeneratorJob, GeneratorResult, GlassCountLayout, StatesRaceLayout } from "./generator.ts";
import { MediaQaJob, MediaQaResult } from "./media-qa.ts";

export * from "./common.ts";
export * from "./generator.ts";
export * from "./media-qa.ts";

/**
 * Top-level documents exchanged with the Python engine. Each one becomes a JSON Schema definition
 * and a generated Pydantic model. Schemas they reference are exported too, under their own ids.
 */
export const CONTRACT_DOCUMENTS = {
  GeneratorJob,
  GeneratorResult,
  EventsFile,
  StatesRaceLayout,
  GlassCountLayout,
  CarSurvivalLayout,
  MediaQaJob,
  MediaQaResult,
} as const;
