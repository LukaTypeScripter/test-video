import type React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts } from "../../brand/tokens.ts";
import type { GlassCountLayout, RaceEntrant } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import { GOLD } from "../states-race/geometry.ts";
import { FlagDisc, type Flags } from "../states-race/Overlays.tsx";
import { titleBeat } from "./beat.ts";

const HOT = "#FF6A54";
const CYAN = "#00D6C9";
const POP_FRAMES = 8;


const Label: React.FC<{ children: React.ReactNode; size: number; color?: string; weight?: number; spacing?: string; mono?: boolean }> = ({
  children,
  size,
  color = colors.white,
  weight = 700,
  spacing = "0.06em",
  mono = false,
}) => (
  <div
    style={{
      fontFamily: mono ? fonts.mono : fonts.headline,
      fontWeight: weight,
      fontSize: size,
      letterSpacing: spacing,
      color,
      lineHeight: 1.05,
      fontVariantNumeric: "tabular-nums",
    }}
  >
    {children}
  </div>
);

/** The question, on screen the whole time. */
const Title: React.FC<{ scene: Motion; unit: number; height: number }> = ({ scene, unit, height }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const shown = channelValue(scene, frame, "title");
  const beat = titleBeat(frame, durationInFrames);
  return (
    <div
      style={{
        marginTop: 0.014 * height,
        textAlign: "center",
        padding: `${0.014 * unit}px ${0.04 * unit}px`,
        borderRadius: 0.03 * unit,
        background: "rgba(8, 13, 23, 0.72)",
        border: `${0.004 * unit}px solid rgba(255, 209, 102, 0.6)`,
        boxShadow: "0 0 60px rgba(255, 209, 102, 0.25)",
        opacity: shown,
        transform: `scale(${1 + 0.025 * beat})`,
      }}
    >
      <Label size={0.064 * unit} spacing="0.01em">
        HOW MANY MARBLES
      </Label>
      <Label size={0.064 * unit} spacing="0.01em">
        UNTIL THE GLASS <span style={{ color: GOLD }}>BREAKS?</span>
      </Label>
      <div style={{ height: 0.008 * unit }} />
      <Label size={0.034 * unit} color={GOLD} weight={600} spacing="0.14em">
        COMMENT YOUR GUESS
      </Label>
    </div>
  );
};

function barColor(strength: number): string {
  if (strength > 0.5) return CYAN;
  if (strength > 0.2) return GOLD;
  return HOT;
}

/** The marbles landed so far, and what is left of the glass. */
const Gauges: React.FC<{ layout: GlassCountLayout; scene: Motion; unit: number }> = ({ layout, scene, unit }) => {
  const frame = useCurrentFrame();
  const count = Math.round(channelValue(scene, frame, "count"));
  const strength = channelValue(scene, frame, "strength");
  const broken = frame >= layout.breakFrame && frame < layout.mendFrame;
  let since = POP_FRAMES;
  for (let k = 0; k < POP_FRAMES; k++) {
    if (Math.round(channelValue(scene, frame - k, "count")) > Math.round(channelValue(scene, frame - k - 1, "count"))) {
      since = k;
      break;
    }
  }
  const pop = since < POP_FRAMES ? 1 - since / POP_FRAMES : 0;
  const percent = Math.ceil(strength * 100);
  const color = broken ? HOT : barColor(strength);
  const barWidth = 0.62 * unit;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 0.016 * unit, gap: 0.012 * unit }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 0.025 * unit }}>
        <Label size={0.034 * unit} color={colors.muted} weight={600} spacing="0.16em">
          MARBLES
        </Label>
        <div style={{ transform: `scale(${1 + 0.22 * pop})`, transformOrigin: "50% 70%" }}>
          <Label size={0.095 * unit} mono weight={600} spacing="0" color={pop > 0.3 ? GOLD : colors.white}>
            {count}
          </Label>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 0.02 * unit }}>
        <Label size={0.03 * unit} color={colors.muted} weight={600} spacing="0.16em">
          GLASS
        </Label>
        <div
          style={{
            position: "relative",
            width: barWidth,
            height: 0.03 * unit,
            borderRadius: 0.015 * unit,
            background: "rgba(255, 255, 255, 0.08)",
            boxShadow: `inset 0 0 0 ${0.002 * unit}px rgba(255, 255, 255, 0.18)`,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: barWidth * strength,
              background: color,
              boxShadow: `0 0 ${0.03 * unit}px ${color}`,
            }}
          />
        </div>
        <div style={{ width: 0.13 * unit, textAlign: "right" }}>
          <Label size={0.036 * unit} mono weight={600} spacing="0" color={color}>
            {broken ? "0%" : `${percent}%`}
          </Label>
        </div>
      </div>
    </div>
  );
};

/** The answer: how many it took, and who broke it. */
const Reveal: React.FC<{ layout: GlassCountLayout; scene: Motion; flags: Flags; unit: number; height: number }> = ({ layout, scene, flags, unit, height }) => {
  const frame = useCurrentFrame();
  const shown = channelValue(scene, frame, "reveal");
  if (shown <= 0.001) return null;
  const breaker = layout.entrants[layout.breaker] as RaceEntrant;
  const age = frame - layout.revealFrame;
  const punch = age >= 0 && age < 10 ? 1 + 0.12 * (1 - age / 10) : 1;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: 0.33 * height, opacity: shown }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 0.014 * unit,
          padding: `${0.03 * unit}px ${0.06 * unit}px`,
          borderRadius: 0.04 * unit,
          background: "rgba(8, 13, 23, 0.82)",
          border: `${0.005 * unit}px solid ${GOLD}`,
          boxShadow: `0 0 90px rgba(255, 209, 102, 0.35)`,
          transform: `scale(${(0.9 + 0.1 * shown) * punch})`,
        }}
      >
        <Label size={0.05 * unit} spacing="0.08em">
          IT BROKE ON MARBLE
        </Label>
        <Label size={0.22 * unit} mono weight={600} spacing="0" color={GOLD}>
          {layout.breakCount}
        </Label>
        <div style={{ display: "flex", alignItems: "center", gap: 0.025 * unit }}>
          <FlagDisc entrant={breaker} flags={flags} size={0.1 * unit} />
          <Label size={0.05 * unit} spacing="0.04em">
            {breaker.name.toUpperCase()} DID IT
          </Label>
        </div>
        <div style={{ height: 0.006 * unit }} />
        <Label size={0.036 * unit} color={GOLD} weight={600} spacing="0.14em">
          DID YOU GUESS RIGHT?
        </Label>
      </div>
    </AbsoluteFill>
  );
};

export const GlassOverlays: React.FC<{ layout: GlassCountLayout; scene: Motion; flags: Flags }> = ({ layout, scene, flags }) => {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center" }}>
        <Title scene={scene} unit={unit} height={height} />
        <Gauges layout={layout} scene={scene} unit={unit} />
      </AbsoluteFill>
      <Reveal layout={layout} scene={scene} flags={flags} unit={unit} height={height} />
    </AbsoluteFill>
  );
};
