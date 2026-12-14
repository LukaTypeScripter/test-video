import type { RaceDoor, RaceLeg, StatesRaceLayout } from "../../domain/contracts/generator.ts";

/** One neon colour per leg, so every leg's course looks new. */
export const LEG_COLORS = ["#00D6C9", "#FF4FD8", "#FFB547", "#7CFF6B", "#6FA8FF", "#FF7A6B"] as const;
export const GOLD = "#FFD166";

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba([r, g, b]: Rgb, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(alpha, 0), 1).toFixed(3)})`;
}

/** Mixes a colour toward white (amount > 0) or black (amount < 0). */
export function shade([r, g, b]: Rgb, amount: number): Rgb {
  const target = amount > 0 ? 255 : 0;
  const k = Math.abs(amount);
  return [r + (target - r) * k, g + (target - g) * k, b + (target - b) * k].map(Math.round) as Rgb;
}

export function legColor(index: number): string {
  return LEG_COLORS[index % LEG_COLORS.length] as string;
}

/** A repeatable value in [0, 1) for (a, b, salt): the same in every render. */
export function hash01(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface Camera {
  /** Pixels per world unit before the zoom. */
  scale: number;
  zoom: number;
  /** How far down the course the camera has scrolled, in world units. */
  scroll: number;
  /** The frame point the zoom is centred on, in world units at scroll 0. */
  focusX: number;
  focusY: number;
  shakeX: number;
  shakeY: number;
}

export interface CourseBounds {
  left: number;
  right: number;
  top: number;
  finish: number;
}

/** The course's walls and finish line, read from its segments. */
export function bounds(leg: RaceLeg): CourseBounds {
  const xs = leg.segments.flatMap((s) => [s.ax, s.bx]);
  const ys = leg.segments.flatMap((s) => [s.ay, s.by]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), finish: leg.finishY };
}

/**
 * The camera for one frame. The course is taller than the frame: `scroll` moves it up through the
 * view band (viewTop to viewBottom), and the push-in zooms about a point low in that band.
 */
export function camera(layout: StatesRaceLayout, width: number, zoom: number, shake: number, frame: number, scroll = 0): Camera {
  const b = bounds(layout.legs[0] as RaceLeg);
  const amplitude = 0.09 * shake;
  return {
    scale: width / layout.worldWidth,
    zoom,
    scroll,
    focusX: (b.left + b.right) / 2,
    focusY: layout.viewTop + 0.65 * (layout.viewBottom - layout.viewTop),
    shakeX: amplitude * Math.sin(frame * 2.7),
    shakeY: amplitude * Math.cos(frame * 3.4),
  };
}

/** A course point (world units) to pixels on the frame. */
export function toPixel(c: Camera, x: number, y: number): [number, number] {
  const s = c.scale * c.zoom;
  return [c.focusX * c.scale + (x - c.focusX + c.shakeX) * s, c.focusY * c.scale + (y - c.scroll - c.focusY + c.shakeY) * s];
}

/** A course point to pixels without the zoom or shake: for what is fixed to the frame, like the stage. */
export function toFrame(c: Camera, x: number, y: number): [number, number] {
  return [x * c.scale, (y - c.scroll) * c.scale];
}

/** Event frames grouped by what they happened to: frames[i] pairs with ids[i]. */
export function framesBy(frames: number[], ids: number[]): Map<number, number[]> {
  const hits = new Map<number, number[]>();
  frames.forEach((frame, i) => {
    const id = ids[i] as number;
    const list = hits.get(id) ?? [];
    list.push(frame);
    hits.set(id, list);
  });
  return hits;
}

/** The frames each peg was struck on, per leg: for the flash. */
export function pegHits(leg: RaceLeg): Map<number, number[]> {
  return framesBy(leg.pegHitFrames, leg.pegHitPegs);
}

export interface CourseHits {
  pegs: Map<number, number[]>;
  bumpers: Map<number, number[]>;
  glass: Map<number, number[]>;
  /** When a marble dropped through each trapdoor. */
  doors: Map<number, number[]>;
}

export function courseHits(leg: RaceLeg): CourseHits {
  return {
    pegs: pegHits(leg),
    bumpers: framesBy(leg.bumperHitFrames, leg.bumperHitBumpers),
    glass: framesBy(leg.glassHitFrames, leg.glassHitBlocks),
    doors: framesBy(leg.doorDropFrames, leg.doorDropDoors),
  };
}

/** Seconds a trapdoor takes to swing open or shut. */
export const DOOR_SWING_S = 0.12;

/** Where a trapdoor is in its cycle at a leg-clock time: seconds since it last started opening. */
function doorCycle(door: RaceDoor, clock: number): number {
  return (((clock + door.phase) % door.period) + door.period) % door.period;
}

/** How far a trapdoor hangs open at a leg-clock time: 0 shut, 1 fully open. Open on the same clock as the physics. */
export function doorSwing(door: RaceDoor, clock: number): number {
  const u = doorCycle(door, clock);
  if (u >= door.open) return 0;
  return Math.min(1, u / DOOR_SWING_S, (door.open - u) / DOOR_SWING_S);
}

/** 0 to 1 over the moment before a trapdoor opens, so viewers see it coming. */
export function doorWarn(door: RaceDoor, clock: number, lead = 0.4): number {
  const u = doorCycle(door, clock);
  if (u < door.open) return 0;
  const until = door.period - u;
  return until < lead ? 1 - until / lead : 0;
}

export interface GlassState {
  /** How many cracking hits it has taken by this frame. */
  cracks: number;
  /** Frames since it shattered, or -1 while it holds. */
  brokenFor: number;
}

export function glassAt(leg: RaceLeg, hits: CourseHits, bar: number, frame: number): GlassState {
  const cracks = (hits.glass.get(bar) ?? []).filter((f) => f <= frame).length;
  const at = leg.glassBreakFrames[bar] ?? -1;
  return { cracks, brokenFor: at >= 0 && frame >= at ? frame - at : -1 };
}

/** The newest lead change at or before `frame`, within `life` frames: for the callout. */
export function leaderCallAt(leg: RaceLeg, frame: number, life: number): { entrant: number; age: number } | null {
  let best = -1;
  for (let i = 0; i < leg.leaderFrames.length; i++) {
    const age = frame - (leg.leaderFrames[i] as number);
    if (age >= 0 && age < life && (best < 0 || age < frame - (leg.leaderFrames[best] as number))) best = i;
  }
  return best < 0 ? null : { entrant: leg.leaderEntrants[best] as number, age: frame - (leg.leaderFrames[best] as number) };
}

/** The sparks alive on `frame`: indexes into the leg's spark arrays, with their age in frames. */
export function sparksAt(leg: RaceLeg, frame: number, life: number): { index: number; age: number }[] {
  const out: { index: number; age: number }[] = [];
  leg.sparkFrames.forEach((f, i) => {
    const age = frame - f;
    if (age >= 0 && age < life) out.push({ index: i, age });
  });
  return out;
}

/** How bright a peg is from its latest strike at or before `frame`: 1 on the strike, fading. */
export function flashAt(frames: number[] | undefined, frame: number, tauFrames = 4): number {
  if (!frames) return 0;
  let latest = -Infinity;
  for (const f of frames) {
    if (f <= frame && f > latest) latest = f;
  }
  const age = frame - latest;
  return age < 6 * tauFrames ? Math.exp(-age / tauFrames) : 0;
}

/** The leg whose results card is up at `frame`: the latest one that has ended (the card stays over the next course a moment). */
export function resultsLegAt(layout: StatesRaceLayout, frame: number): number {
  let k = 0;
  layout.legs.forEach((leg, i) => {
    if (frame >= leg.endFrame) k = i;
  });
  return k;
}

/** The leg on screen at `frame`: the last one whose course has appeared. */
export function legAt(layout: StatesRaceLayout, frame: number): number {
  let k = 0;
  layout.legs.forEach((leg, i) => {
    if (frame >= leg.startFrame) k = i;
  });
  return k;
}

export type RosterStatus = "racing" | "advanced" | "out" | "waiting";

/** Each entrant's roster status at `frame`, with its place this leg when it advanced. */
export function rosterAt(layout: StatesRaceLayout, frame: number, places: number[]): { status: RosterStatus; place: number }[] {
  const resetting = frame >= layout.resetFrame;
  const current = legAt(layout, frame);
  return layout.entrants.map((_, e) => {
    if (resetting) return { status: "waiting", place: 0 };
    if (e === layout.winner && frame >= layout.winFrame) return { status: "advanced", place: 1 };
    for (let k = 0; k <= current; k++) {
      const leg = layout.legs[k] as RaceLeg;
      if (leg.eliminated.includes(e) && frame >= leg.endFrame) return { status: "out", place: 0 };
    }
    const place = places[e] ?? 0;
    if (place > 0) return { status: "advanced", place };
    return { status: frame < (layout.legs[0] as RaceLeg).gateFrame ? "waiting" : "racing", place: 0 };
  });
}
