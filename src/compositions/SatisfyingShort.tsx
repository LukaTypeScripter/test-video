import type React from "react";
import { AbsoluteFill, type CalculateMetadataFunction, Html5Audio } from "remotion";
import { colors } from "../brand/tokens.ts";
import type { GeneratorResult } from "../domain/contracts/generator.ts";
import { GENERATOR_SCENES } from "../generators/registry.ts";
import { useLayoutData, useMotion } from "../lib/motion.ts";
import { loadResult, siblingUrl } from "../lib/result.ts";
import { SafeAreaGuide } from "../lib/SafeAreaGuide.tsx";

export type SatisfyingShortProps = {
  /** URL of the Short's generated/result.json, served by the local file server. */
  resultUrl: string;
  /** Draws the approximate Shorts interface guide. Never true in renders. */
  showSafeArea: boolean;
  /** Filled in by calculateMetadata from resultUrl. */
  result: GeneratorResult | null;
};

export const calculateShortMetadata: CalculateMetadataFunction<SatisfyingShortProps> = async ({
  props,
  abortSignal,
}) => {
  const result = await loadResult(props.resultUrl, abortSignal);
  return {
    durationInFrames: result.durationInFrames,
    fps: result.fps,
    width: result.width,
    height: result.height,
    props: { ...props, result },
  };
};

/** The generator's scene and its sound, as rendered into the Short. */
export const Scene: React.FC<{ result: GeneratorResult; resultUrl: string }> = ({ result, resultUrl }) => {
  const motion = useMotion(siblingUrl(resultUrl, result.motion.file), result.motion);
  const scene = useMotion(siblingUrl(resultUrl, result.scene.file), result.scene);
  const layout = useLayoutData(result.layoutFile ? siblingUrl(resultUrl, result.layoutFile) : null);
  const Generator = GENERATOR_SCENES[result.generator.type];
  return (
    <>
      {motion && scene && layout !== undefined ? <Generator result={result} motion={motion} scene={scene} layout={layout} /> : null}
      <Html5Audio src={siblingUrl(resultUrl, result.audio.file)} />
    </>
  );
};

export const SatisfyingShort: React.FC<SatisfyingShortProps> = ({ resultUrl, showSafeArea, result }) => {
  if (!result) throw new Error("SatisfyingShort needs a result; calculateMetadata provides it.");
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      <Scene result={result} resultUrl={resultUrl} />
      {showSafeArea ? <SafeAreaGuide /> : null}
    </AbsoluteFill>
  );
};
