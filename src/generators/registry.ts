import type React from "react";
import type { GeneratorResult } from "../domain/contracts/generator.ts";
import type { Motion } from "../lib/motion.ts";
import { EscapeRingsScene } from "./escape-rings/EscapeRingsScene.tsx";
import { OrbitGridScene } from "./orbit-grid/OrbitGridScene.tsx";
import { SortingMachineScene } from "./sorting-machine/SortingMachineScene.tsx";

export interface GeneratorSceneProps {
  result: GeneratorResult;
  motion: Motion;
  /** Whole-frame values such as camera zoom: one object per frame. */
  scene: Motion;
}

type GeneratorType = GeneratorResult["generator"]["type"];

/** One renderer per generator type. Adding a generator to the contract makes this map incomplete until it is added here. */
export const GENERATOR_SCENES: Record<GeneratorType, React.FC<GeneratorSceneProps>> = {
  "orbit-grid": OrbitGridScene,
  "sorting-machine": SortingMachineScene,
  "escape-rings": EscapeRingsScene,
};
