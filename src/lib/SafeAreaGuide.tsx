import type React from "react";
import { AbsoluteFill } from "remotion";
import { colors, fonts } from "../brand/tokens.ts";

/**
 * Approximate guide to where the Shorts player interface sits (title and buttons at the bottom,
 * action buttons on the right). For previews only: the composition never draws it in a render.
 */
export const SafeAreaGuide: React.FC = () => {
  const zone: React.CSSProperties = {
    position: "absolute",
    background: "rgba(255, 101, 122, 0.18)",
    border: `2px dashed ${colors.danger}`,
  };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ ...zone, left: 0, right: 0, bottom: 0, height: "20%" }} />
      <div style={{ ...zone, right: 0, top: "45%", bottom: "20%", width: "13%" }} />
      <div
        style={{
          position: "absolute",
          top: 24,
          left: 24,
          color: colors.danger,
          fontFamily: fonts.mono,
          fontSize: 28,
        }}
      >
        SAFE-AREA GUIDE (preview only, approximate)
      </div>
    </AbsoluteFill>
  );
};
