import type React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors, fonts } from "../../brand/tokens.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import { HUD_TOP, ringRgb } from "./layout.ts";

/**
 * The counter above the rings: bounces climb with every hit, a row of pips fills as rings break,
 * ESCAPED shows through the payoff, and everything spins back to 0 while the rings redraw.
 */
export const Hud: React.FC<{ scene: Motion; rings: number }> = ({ scene, rings }) => {
  useBrandFonts();
  const frame = useCurrentFrame();
  const { height } = useVideoConfig();
  const bounces = Math.max(0, Math.round(channelValue(scene, frame, "bounces")));
  const escapes = channelValue(scene, frame, "escapes");
  const escaped = channelValue(scene, frame, "escaped");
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
  const pip = 0.012 * height;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", top: `${HUD_TOP * 100}%`, left: 0, right: 0, textAlign: "center" }}>
        <div style={{ position: "relative", height: 0.034 * height }}>
          <div style={{ ...label, color: colors.muted, opacity: 1 - escaped }}>BOUNCES</div>
          <div style={{ ...label, color: colors.cyan, opacity: escaped, textShadow: `0 0 ${0.012 * height}px ${colors.cyan}` }}>
            ESCAPED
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
          {bounces}
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 0.6 * pip, marginTop: 0.4 * pip }}>
          {Array.from({ length: rings }, (_, i) => {
            const fill = Math.min(Math.max(escapes - i, 0), 1);
            const [r, g, b] = ringRgb(i, rings);
            return (
              <div
                key={i}
                style={{
                  width: pip,
                  height: pip,
                  borderRadius: "50%",
                  boxSizing: "border-box",
                  border: `${0.12 * pip}px solid rgba(${r}, ${g}, ${b}, ${0.45 + 0.55 * fill})`,
                  background: `rgba(${r}, ${g}, ${b}, ${fill})`,
                  boxShadow: fill > 0.01 ? `0 0 ${0.8 * pip}px rgba(${r}, ${g}, ${b}, ${0.8 * fill})` : "none",
                }}
              />
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
