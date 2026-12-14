import type React from "react";
import { AbsoluteFill } from "remotion";
import { SHORTS_UI_ZONES } from "../brand/safe-area.ts";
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
      {SHORTS_UI_ZONES.map((z) => (
        <div
          key={z.name}
          style={{ ...zone, left: `${z.left * 100}%`, right: `${z.right * 100}%`, top: `${z.top * 100}%`, bottom: `${z.bottom * 100}%` }}
        />
      ))}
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
