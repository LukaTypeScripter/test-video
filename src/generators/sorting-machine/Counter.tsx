import type React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors, fonts } from "../../brand/tokens.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import { COUNTER_TOP } from "./layout.ts";

/**
 * The swap counter above the stack: it climbs with every swap that lands, says SORTED through the
 * payoff, and spins back to 0 while the chips scatter, so the loop restarts at 0.
 */
export const Counter: React.FC<{ scene: Motion; count: number; algorithm: string }> = ({ scene, count, algorithm }) => {
  useBrandFonts();
  const frame = useCurrentFrame();
  const { height } = useVideoConfig();
  const value = Math.max(0, Math.round(channelValue(scene, frame, "counter")));
  const solved = channelValue(scene, frame, "solved");
  const flash = channelValue(scene, frame, "flash");
  const label: React.CSSProperties = {
    position: "absolute",
    left: 0,
    right: 0,
    fontFamily: fonts.headline,
    fontWeight: 500,
    fontSize: 0.026 * height,
    letterSpacing: "0.32em",
    textIndent: "0.32em", // keeps letter-spaced text centred
  };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", top: `${COUNTER_TOP * 100}%`, left: 0, right: 0, textAlign: "center" }}>
        <div style={{ position: "relative", height: 0.034 * height }}>
          <div style={{ ...label, color: colors.muted, opacity: 1 - solved }}>SWAPS</div>
          <div style={{ ...label, color: colors.cyan, opacity: solved, textShadow: `0 0 ${0.012 * height}px ${colors.cyan}` }}>
            SORTED
          </div>
        </div>
        <div
          style={{
            fontFamily: fonts.mono,
            fontWeight: 600,
            fontSize: 0.075 * height,
            lineHeight: 1.05,
            color: colors.white,
            fontVariantNumeric: "tabular-nums",
            textShadow: `0 0 ${(0.008 + 0.02 * flash) * height}px rgba(0, 214, 201, ${0.45 + 0.5 * flash})`,
          }}
        >
          {value}
        </div>
        <div
          style={{
            fontFamily: fonts.mono,
            fontWeight: 500,
            fontSize: 0.017 * height,
            letterSpacing: "0.12em",
            color: colors.muted,
            opacity: 0.8,
          }}
        >
          {count} CHIPS · {algorithm.toUpperCase()} SORT
        </div>
      </div>
    </AbsoluteFill>
  );
};
