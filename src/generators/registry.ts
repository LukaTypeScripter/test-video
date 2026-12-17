import type React from "react";
import type { GeneratorResult } from "../domain/contracts/generator.ts";
import type { Motion } from "../lib/motion.ts";
import { CarSurvivalScene } from "./car-survival/CarSurvivalScene.tsx";
import { EscapeRingsScene } from "./escape-rings/EscapeRingsScene.tsx";
import { GlassCountScene } from "./glass-count/GlassCountScene.tsx";
import { OrbitGridScene } from "./orbit-grid/OrbitGridScene.tsx";
import { SortingMachineScene } from "./sorting-machine/SortingMachineScene.tsx";
import { StatesRaceScene } from "./states-race/StatesRaceScene.tsx";

export interface GeneratorSceneProps {
  result: GeneratorResult;
  motion: Motion;
  /** Whole-frame values such as camera zoom: one object per frame. */
  scene: Motion;
  /** The generator's layout.json, unchecked; null when it wrote none. Each scene parses its own. */
  layout: unknown;
}

type GeneratorType = GeneratorResult["generator"]["type"];

/** One renderer per generator type. Adding a generator to the contract makes this map incomplete until it is added here. */
export const GENERATOR_SCENES: Record<GeneratorType, React.FC<GeneratorSceneProps>> = {
  "orbit-grid": OrbitGridScene,
  "sorting-machine": SortingMachineScene,
  "escape-rings": EscapeRingsScene,
  "states-race": StatesRaceScene,
  "glass-count": GlassCountScene,
  "car-survival": CarSurvivalScene,
};
