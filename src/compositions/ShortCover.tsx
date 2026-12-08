import type React from "react";
import { AbsoluteFill, type CalculateMetadataFunction, useVideoConfig } from "remotion";
import { useBrandFonts } from "../brand/fonts.ts";
import { colors, fonts } from "../brand/tokens.ts";
import { loadResult } from "../lib/result.ts";
import { Scene, type SatisfyingShortProps } from "./SatisfyingShort.tsx";

export type ShortCoverProps = SatisfyingShortProps & {
  /** The hook, in a few words. */
  headline: string;
  /** Where it sits, as a share of the height from the top. */
  headlineTop: number;
};

export const calculateCoverMetadata: CalculateMetadataFunction<ShortCoverProps> = async ({ props, abortSignal }) => {
  const result = await loadResult(props.resultUrl, abortSignal);
  return {
    durationInFrames: result.durationInFrames,
    fps: result.fps,
    width: result.width,
    height: result.height,
    props: { ...props, result },
  };
};

const Headline: React.FC<{ text: string; top: number }> = ({ text, top }) => {
  useBrandFonts();
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          top: `${top * 100}%`,
          left: 0.05 * width,
          right: 0.05 * width,
          textAlign: "center",
          fontFamily: fonts.headline,
          fontWeight: 500,
          fontSize: 0.056 * height,
          lineHeight: 1.05,
          letterSpacing: "0.01em",
          color: colors.white,
          textShadow: `0 0 ${0.018 * height}px rgba(0, 214, 201, 0.9), 0 ${0.003 * height}px ${0.01 * height}px rgba(0, 0, 0, 0.95)`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

/** A cover image for YouTube: a frame of the Short with a hook headline over it. */
export const ShortCover: React.FC<ShortCoverProps> = ({ resultUrl, result, headline, headlineTop }) => {
  if (!result) throw new Error("ShortCover needs a result; calculateMetadata provides it.");
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      <Scene result={result} resultUrl={resultUrl} />
      <Headline text={headline} top={headlineTop} />
    </AbsoluteFill>
  );
};
