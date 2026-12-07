import type React from "react";
import type { GeneratorResult } from "../domain/contracts/generator.ts";
import type { Motion } from "../lib/motion.ts";
import { OrbitGridScene } from "./orbit-grid/OrbitGridScene.tsx";

export interface GeneratorSceneProps {
  result: GeneratorResult;
  motion: Motion;
}

type GeneratorType = GeneratorResult["generator"]["type"];

/** One renderer per generator type. Adding a generator to the contract makes this map incomplete until it is added here. */
export const GENERATOR_SCENES: Record<GeneratorType, React.FC<GeneratorSceneProps>> = {
  "orbit-grid": OrbitGridScene,
};
