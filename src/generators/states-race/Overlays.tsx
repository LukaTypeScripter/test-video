import type React from "react";
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts } from "../../brand/tokens.ts";
import type { RaceEntrant, RaceLeg, StatesRaceLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import { flagCrop, flagUrl } from "./flags.ts";
import { GOLD, legAt, legColor, resultsLegAt, rosterAt, type RosterStatus } from "./geometry.ts";

export type Flags = Map<string, HTMLImageElement>;

/** A state's flag in a round frame, cropped and squeezed the same way as on its marble. */
export const FlagDisc: React.FC<{ entrant: RaceEntrant; flags: Flags; size: number; grey?: boolean }> = ({ entrant, flags, size, grey = false }) => {
  const image = flags.get(entrant.code);
  const w = image?.naturalWidth ?? 3;
  const h = image?.naturalHeight ?? 2;
  const [sx, sy, sw, sh] = flagCrop(w, h);
  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        background: entrant.color,
        filter: grey ? "grayscale(1) brightness(0.7)" : "none",
        boxShadow: `inset 0 0 0 ${Math.max(1, 0.05 * size)}px ${entrant.dark}`,
      }}
    >
      <Img
        src={flagUrl(entrant.code)}
        style={{
          position: "absolute",
          left: (-sx * size) / sw,
          top: (-sy * size) / sh,
          width: (w * size) / sw,
          height: (h * size) / sh,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: "radial-gradient(circle at 32% 26%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 30%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.45) 100%)",
          boxShadow: `inset 0 0 0 ${Math.max(1, 0.04 * size)}px rgba(0,0,0,0.5)`,
        }}
      />
    </div>
  );
};

const DANGER = "#FF5A6E";

const Chip: React.FC<{ entrant: RaceEntrant; flags: Flags; size: number; status: RosterStatus; place: number }> = ({
  entrant,
  flags,
  size,
  status,
  place,
}) => {
  const out = status === "out";
  const advanced = status === "advanced";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.06 * size, opacity: out ? 0.45 : 1 }}>
      <div
        style={{
          position: "relative",
          width: size,
          height: size,
          borderRadius: "50%",
          boxShadow: advanced ? `0 0 0 ${0.08 * size}px ${GOLD}, 0 0 ${0.5 * size}px ${GOLD}` : `0 ${0.05 * size}px ${0.15 * size}px #0008`,
        }}
      >
        <FlagDisc entrant={entrant} flags={flags} size={size} grey={out} />
        {out ? (
          <div
            style={{
              position: "absolute",
              left: -0.1 * size,
              right: -0.1 * size,
              top: size / 2 - 0.05 * size,
              height: 0.1 * size,
              background: DANGER,
              transform: "rotate(-35deg)",
              borderRadius: 0.05 * size,
            }}
          />
        ) : null}
        {advanced ? (
          <div
            style={{
              position: "absolute",
              right: -0.18 * size,
              top: -0.18 * size,
              width: 0.5 * size,
              height: 0.5 * size,
              borderRadius: "50%",
              background: GOLD,
              color: colors.midnight,
              fontFamily: fonts.mono,
              fontWeight: 600,
              fontSize: 0.3 * size,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {place}
          </div>
        ) : null}
      </div>
      <div
        style={{
          fontFamily: fonts.headline,
          fontWeight: 700,
          fontSize: 0.3 * size,
          letterSpacing: "0.06em",
          color: out ? colors.muted : colors.white,
          textDecoration: out ? "line-through" : "none",
          textDecorationColor: DANGER,
          lineHeight: 1,
        }}
      >
        {entrant.code}
      </div>
    </div>
  );
};

const Label: React.FC<{ children: React.ReactNode; size: number; color?: string; weight?: number; spacing?: string }> = ({
  children,
  size,
  color = colors.white,
  weight = 700,
  spacing = "0.06em",
}) => (
  <div style={{ fontFamily: fonts.headline, fontWeight: weight, fontSize: size, letterSpacing: spacing, color, lineHeight: 1.05 }}>{children}</div>
);

/** Above the course: the leg, how many advance, and every state's standing. */
const Hud: React.FC<{ layout: StatesRaceLayout; motion: Motion; scene: Motion; flags: Flags }> = ({ layout, motion, scene, flags }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const k = legAt(layout, frame);
  const leg = layout.legs[k] as RaceLeg;
  const last = k === layout.legs.length - 1;
  const title = channelValue(scene, frame, "title");
  const qualified = Math.round(channelValue(scene, frame, "qualified"));
  const places = layout.entrants.map((_, e) => Math.round(channelValue(motion, frame, "place", e)));
  const roster = rosterAt(layout, frame, places);
  const chip = Math.min(0.062 * unit, (0.9 * width) / Math.min(layout.entrants.length, 12) - 0.02 * unit);
  const accent = legColor(Math.round(channelValue(scene, frame, "leg")));
  const hudAlpha = 1 - title;
  return (
    <div style={{ position: "absolute", top: 0.02 * height, left: 0.05 * width, right: 0.05 * width, opacity: hudAlpha }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", height: 0.045 * unit }}>
        <Label size={0.042 * unit} color={accent}>
          {last ? "FINAL" : `LEG ${k + 1} OF ${layout.legs.length}`}
        </Label>
        <div style={{ display: "flex", gap: 0.015 * unit, alignItems: "baseline" }}>
          <Label size={0.03 * unit} color={colors.muted} weight={500}>
            {last ? "FIRST ACROSS WINS" : `TOP ${leg.advance} ADVANCE`}
          </Label>
          {last ? null : (
            <Label size={0.045 * unit}>
              {qualified}/{leg.advance}
            </Label>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 0.022 * unit,
          marginTop: 0.015 * unit,
        }}
      >
        {layout.entrants.map((entrant, e) => {
          const item = roster[e] as { status: RosterStatus; place: number };
          return <Chip key={entrant.code} entrant={entrant} flags={flags} size={chip} status={item.status} place={item.place} />;
        })}
      </div>
    </div>
  );
};

/** The opening question, at the top over the start of the race (the race starts at once): the hook, and the ask to comment. */
const Title: React.FC<{ scene: Motion }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const title = channelValue(scene, frame, "title");
  if (title <= 0.001) return null;
  // a heartbeat on the race clock, which runs on across the loop seam
  const beat = Math.sin(2 * Math.PI * 1.4 * channelValue(scene, frame, "clock")) ** 2;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: 0.016 * height, opacity: title }}>
      <div
        style={{
          textAlign: "center",
          padding: `${0.016 * unit}px ${0.045 * unit}px`,
          borderRadius: 0.03 * unit,
          background: "rgba(8, 13, 23, 0.72)",
          border: `${0.004 * unit}px solid rgba(255, 209, 102, 0.6)`,
          boxShadow: "0 0 60px rgba(255, 209, 102, 0.25)",
          transform: `scale(${(0.92 + 0.08 * title) * (1 + 0.035 * beat)})`,
        }}
      >
        <Label size={0.075 * unit} spacing="0.01em">
          WHICH STATE <span style={{ color: GOLD }}>WINS?</span>
        </Label>
        <div style={{ height: 0.008 * unit }} />
        <Label size={0.036 * unit} color={GOLD} weight={600} spacing="0.14em">
          COMMENT YOUR PICK
        </Label>
      </div>
    </AbsoluteFill>
  );
};

/** Between legs: who advanced and who is out. */
const Results: React.FC<{ layout: StatesRaceLayout; scene: Motion; flags: Flags }> = ({ layout, scene, flags }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const shown = channelValue(scene, frame, "results");
  if (shown <= 0.001) return null;
  const leg = layout.legs[resultsLegAt(layout, frame)] as RaceLeg;
  const row = (ids: number[], color: string) => (
    <div style={{ display: "flex", gap: 0.03 * unit, justifyContent: "center", flexWrap: "wrap", marginTop: 0.012 * unit }}>
      {ids.map((e) => {
        const entrant = layout.entrants[e] as RaceEntrant;
        return (
          <div key={e} style={{ display: "flex", alignItems: "center", gap: 0.01 * unit }}>
            <FlagDisc entrant={entrant} flags={flags} size={0.05 * unit} />
            <Label size={0.045 * unit} color={color}>
              {entrant.code}
            </Label>
          </div>
        );
      })}
    </div>
  );
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: 0.42 * height, opacity: shown }}>
      <div
        style={{
          minWidth: 0.6 * width,
          textAlign: "center",
          padding: `${0.03 * unit}px ${0.04 * unit}px`,
          borderRadius: 0.03 * unit,
          background: "rgba(8, 13, 23, 0.82)",
          border: `${0.004 * unit}px solid ${legColor(leg.index)}`,
          transform: `translateY(${(1 - shown) * 0.04 * height}px)`,
        }}
      >
        <Label size={0.036 * unit} color={legColor(leg.index)} spacing="0.16em">
          LEG {leg.index + 1} RESULTS
        </Label>
        <div style={{ height: 0.02 * unit }} />
        <Label size={0.03 * unit} color={colors.success} weight={500} spacing="0.14em">
          ADVANCE
        </Label>
        {row(leg.order, colors.white)}
        <div style={{ height: 0.02 * unit }} />
        <Label size={0.03 * unit} color={DANGER} weight={500} spacing="0.14em">
          KNOCKED OUT
        </Label>
        {row(leg.eliminated, DANGER)}
      </div>
    </AbsoluteFill>
  );
};

/** The payoff: the winner's name over the stage, and everyone's final place. */
const Winner: React.FC<{ layout: StatesRaceLayout; scene: Motion }> = ({ layout, scene }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const shown = channelValue(scene, frame, "banner");
  if (shown <= 0.001) return null;
  const winner = layout.entrants[layout.winner] as RaceEntrant;
  const name = winner.name.toUpperCase();
  const nameSize = Math.min(0.13 * unit, (0.9 * width) / (0.62 * name.length));
  const rest = layout.standings.slice(1, 10);
  return (
    <AbsoluteFill style={{ opacity: shown }}>
      <div style={{ position: "absolute", top: 0.2 * height, left: 0, right: 0, textAlign: "center", transform: `scale(${0.9 + 0.1 * shown})` }}>
        <Label size={0.045 * unit} color={GOLD} spacing="0.3em">
          WINNER
        </Label>
        <div style={{ textShadow: `0 0 ${0.04 * unit}px ${winner.color}` }}>
          <Label size={nameSize} spacing="0.01em">
            {name}
          </Label>
        </div>
      </div>
      <div style={{ position: "absolute", top: 0.56 * height, left: 0.12 * width, right: 0.12 * width }}>
        <Label size={0.03 * unit} color={colors.muted} weight={500} spacing="0.2em">
          FINAL STANDINGS
        </Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 0.05 * unit, rowGap: 0.008 * unit, marginTop: 0.015 * unit }}>
          {rest.map((e, i) => {
            const entrant = layout.entrants[e] as RaceEntrant;
            return (
              <div key={entrant.code} style={{ display: "flex", gap: 0.02 * unit, alignItems: "baseline" }}>
                <Label size={0.036 * unit} color={colors.muted} weight={500}>
                  {i + 2}.
                </Label>
                <Label size={0.036 * unit}>{entrant.name}</Label>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", top: 0.73 * height, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div
          style={{
            padding: `${0.014 * unit}px ${0.04 * unit}px`,
            borderRadius: 0.05 * unit,
            background: GOLD,
            transform: `scale(${1 + 0.04 * Math.sin(frame * 0.3)})`,
          }}
        >
          <Label size={0.04 * unit} color={colors.midnight} spacing="0.08em">
            COMMENT YOUR STATE
          </Label>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Overlays: React.FC<{ layout: StatesRaceLayout; motion: Motion; scene: Motion; flags: Flags }> = ({
  layout,
  motion,
  scene,
  flags,
}) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <Hud layout={layout} motion={motion} scene={scene} flags={flags} />
    <Title scene={scene} />
    <Results layout={layout} scene={scene} flags={flags} />
    <Winner layout={layout} scene={scene} />
  </AbsoluteFill>
);
