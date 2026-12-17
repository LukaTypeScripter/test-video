import type React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts } from "../../brand/tokens.ts";
import type { CarBay, CarSurvivalLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import { titleBeat } from "../glass-count/beat.ts";
import { GOLD } from "../states-race/geometry.ts";
import { toPx, viewFor } from "./view.ts";

const HOT = "#FF5A54";
const CYAN = "#00D6C9";
const POP_FRAMES = 8;
const STAMP_FRAMES = 9;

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
      whiteSpace: "nowrap",
    }}
  >
    {children}
  </div>
);

/** The question, on screen the whole time. */
const Title: React.FC<{ scene: Motion; unit: number; height: number }> = ({ scene, unit, height }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const beat = titleBeat(frame, durationInFrames);
  return (
    <div
      style={{
        marginTop: 0.014 * height,
        textAlign: "center",
        padding: `${0.014 * unit}px ${0.05 * unit}px`,
        borderRadius: 0.03 * unit,
        background: "rgba(8, 13, 23, 0.72)",
        border: `${0.004 * unit}px solid rgba(255, 209, 102, 0.6)`,
        boxShadow: "0 0 60px rgba(255, 209, 102, 0.25)",
        opacity: channelValue(scene, frame, "title"),
        transform: `scale(${1 + 0.025 * beat})`,
      }}
    >
      <Label size={0.075 * unit} spacing="0.01em">
        WHICH CAR <span style={{ color: GOLD }}>SURVIVES?</span>
      </Label>
      <div style={{ height: 0.008 * unit }} />
      <Label size={0.034 * unit} color={GOLD} weight={600} spacing="0.14em">
        COMMENT YOUR PICK
      </Label>
    </div>
  );
};

/** Balls dropped on every car so far, and how heavy they are now. */
const Gauges: React.FC<{ layout: CarSurvivalLayout; scene: Motion; unit: number }> = ({ layout, scene, unit }) => {
  const frame = useCurrentFrame();
  const count = Math.round(channelValue(scene, frame, "count"));
  const stage = Math.round(channelValue(scene, frame, "stage"));
  let since = POP_FRAMES;
  for (let k = 0; k < POP_FRAMES; k++) {
    if (Math.round(channelValue(scene, frame - k, "count")) > Math.round(channelValue(scene, frame - k - 1, "count"))) {
      since = k;
      break;
    }
  }
  const pop = since < POP_FRAMES ? 1 - since / POP_FRAMES : 0;
  const stageStart = layout.stageFrames[stage] ?? 0;
  const fresh = stage > 0 && frame - stageStart >= 0 && frame - stageStart < 24 ? 1 - (frame - stageStart) / 24 : 0;
  const name = layout.stageNames[stage] ?? layout.stageNames[0] ?? "";
  const hot = stage >= 3;
  const reveal = channelValue(scene, frame, "reveal");
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 0.04 * unit,
        marginTop: 0.016 * unit,
        opacity: 1 - reveal,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 0.022 * unit }}>
        <Label size={0.032 * unit} color={colors.muted} weight={600} spacing="0.16em">
          BALLS
        </Label>
        <div style={{ transform: `scale(${1 + 0.18 * pop})`, transformOrigin: "50% 70%", minWidth: 0.14 * unit }}>
          <Label size={0.085 * unit} mono weight={600} spacing="0" color={pop > 0.3 ? GOLD : colors.white}>
            {count}
          </Label>
        </div>
      </div>
      <div
        style={{
          padding: `${0.008 * unit}px ${0.022 * unit}px`,
          borderRadius: 0.02 * unit,
          border: `${0.003 * unit}px solid ${hot ? HOT : CYAN}`,
          background: hot ? "rgba(255, 90, 84, 0.16)" : "rgba(0, 214, 201, 0.1)",
          transform: `scale(${1 + 0.15 * fresh})`,
          boxShadow: `0 0 ${0.04 * unit * (0.3 + fresh)}px ${hot ? HOT : CYAN}`,
        }}
      >
        <Label size={0.03 * unit} color={hot ? HOT : CYAN} weight={700} spacing="0.12em">
          {name}
        </Label>
      </div>
    </div>
  );
};

function barColor(health: number): string {
  if (health > 0.5) return CYAN;
  if (health > 0.2) return GOLD;
  return HOT;
}

/** A bay's name plate and health, and its stamp once it is out. */
const BayPlate: React.FC<{ layout: CarSurvivalLayout; bay: CarBay; index: number; scene: Motion; unit: number }> = ({
  layout,
  bay,
  index,
  scene,
  unit,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const view = viewFor(layout, width, channelValue(scene, frame, "zoom"), 0, frame);
  const [lx, ty] = toPx(view, bay.cell.left, bay.cell.top);
  const [rx, by] = toPx(view, bay.cell.right, bay.cell.bottom);
  const health = channelValue(scene, frame, "health", index);
  const out = channelValue(scene, frame, "out", index) > 0.5;
  const win = channelValue(scene, frame, "win", index);
  const pad = 0.018 * unit;
  const barWidth = rx - lx - 2 * pad;
  const age = frame - bay.outFrame;
  const punch = out && age >= 0 && age < STAMP_FRAMES ? 1.5 - 0.5 * (age / STAMP_FRAMES) : 1;
  return (
    <>
      <div style={{ position: "absolute", left: lx + pad, top: ty + 0.012 * unit, width: barWidth }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <Label size={0.03 * unit} spacing="0.08em" color={out ? HOT : win > 0.01 ? GOLD : colors.white}>
            {bay.name}
          </Label>
          {out ? (
            <Label size={0.024 * unit} mono weight={600} spacing="0" color={HOT}>
              OUT · {bay.outCount}
            </Label>
          ) : null}
        </div>
        <div
          style={{
            marginTop: 0.006 * unit,
            position: "relative",
            width: barWidth,
            height: 0.013 * unit,
            borderRadius: 0.007 * unit,
            background: "rgba(255, 255, 255, 0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: barWidth * (out ? 0 : health),
              background: win > 0.01 ? GOLD : barColor(health),
              boxShadow: `0 0 ${0.02 * unit}px ${win > 0.01 ? GOLD : barColor(health)}`,
            }}
          />
        </div>
      </div>
      {out ? (
        <div
          style={{
            position: "absolute",
            left: lx,
            top: ty + 0.14 * (by - ty),
            width: rx - lx,
            height: 0.36 * (by - ty),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              transform: `rotate(-12deg) scale(${punch})`,
              padding: `${0.006 * unit}px ${0.024 * unit}px`,
              border: `${0.006 * unit}px solid ${HOT}`,
              borderRadius: 0.012 * unit,
              background: "rgba(20, 4, 8, 0.55)",
              boxShadow: `0 0 ${0.05 * unit}px rgba(255, 90, 84, 0.5)`,
            }}
          >
            <Label size={0.062 * unit} color={HOT} spacing="0.1em">
              CRUSHED
            </Label>
          </div>
        </div>
      ) : null}
      {win > 0.01 ? (
        <div
          style={{
            position: "absolute",
            left: lx,
            top: ty + 0.3 * (by - ty),
            width: rx - lx,
            display: "flex",
            justifyContent: "center",
            opacity: win,
          }}
        >
          <div
            style={{
              padding: `${0.006 * unit}px ${0.022 * unit}px`,
              borderRadius: 0.012 * unit,
              border: `${0.005 * unit}px solid ${GOLD}`,
              background: "rgba(8, 13, 23, 0.6)",
              boxShadow: "0 0 50px rgba(255, 209, 102, 0.45)",
            }}
          >
            <Label size={0.05 * unit} color={GOLD} spacing="0.1em">
              SURVIVOR
            </Label>
          </div>
        </div>
      ) : null}
    </>
  );
};

/** The answer: which car lasted, and how many balls it took. */
const Reveal: React.FC<{ layout: CarSurvivalLayout; scene: Motion; unit: number; height: number }> = ({ layout, scene, unit, height }) => {
  const frame = useCurrentFrame();
  const shown = channelValue(scene, frame, "reveal");
  if (shown <= 0.001) return null;
  const bay = layout.bays[layout.winner] as CarBay;
  const age = frame - layout.revealFrame;
  const punch = age >= 0 && age < 10 ? 1 + 0.12 * (1 - age / 10) : 1;
  // under the title, over the gauges it replaces: clear of every bay, the survivor's included
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: 0.108 * height, opacity: shown }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 0.008 * unit,
          padding: `${0.016 * unit}px ${0.06 * unit}px`,
          borderRadius: 0.035 * unit,
          background: "rgba(8, 13, 23, 0.9)",
          border: `${0.005 * unit}px solid ${GOLD}`,
          boxShadow: "0 0 90px rgba(255, 209, 102, 0.35)",
          transform: `scale(${(0.9 + 0.1 * shown) * punch})`,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 0.025 * unit }}>
          <Label size={0.034 * unit} color={colors.muted} spacing="0.18em">
            SURVIVOR
          </Label>
          <Label size={0.085 * unit} color={GOLD} spacing="0.02em">
            {bay.name}
          </Label>
        </div>
        <Label size={0.036 * unit} spacing="0.06em">
          LASTED <span style={{ fontFamily: fonts.mono, color: GOLD }}>{bay.outCount}</span> BALLS ·{" "}
          <span style={{ color: GOLD }}>DID YOU PICK IT?</span>
        </Label>
      </div>
    </AbsoluteFill>
  );
};

const Rebuild: React.FC<{ scene: Motion; unit: number; height: number }> = ({ scene, unit, height }) => {
  const frame = useCurrentFrame();
  const shown = channelValue(scene, frame, "rebuild");
  if (shown <= 0.001) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: 0.47 * height, opacity: shown }}>
      <div
        style={{
          padding: `${0.012 * unit}px ${0.04 * unit}px`,
          borderRadius: 0.03 * unit,
          border: `${0.004 * unit}px solid ${CYAN}`,
          background: "rgba(8, 13, 23, 0.75)",
          boxShadow: `0 0 50px rgba(0, 214, 201, 0.35)`,
        }}
      >
        <Label size={0.05 * unit} color={CYAN} spacing="0.16em">
          ⟲ REBUILDING
        </Label>
      </div>
    </AbsoluteFill>
  );
};

export const CarOverlays: React.FC<{ layout: CarSurvivalLayout; scene: Motion }> = ({ layout, scene }) => {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center" }}>
        <Title scene={scene} unit={unit} height={height} />
        <Gauges layout={layout} scene={scene} unit={unit} />
      </AbsoluteFill>
      {layout.bays.map((bay, k) => (
        <BayPlate key={bay.car} layout={layout} bay={bay} index={k} scene={scene} unit={unit} />
      ))}
      <Reveal layout={layout} scene={scene} unit={unit} height={height} />
      <Rebuild scene={scene} unit={unit} height={height} />
    </AbsoluteFill>
  );
};
