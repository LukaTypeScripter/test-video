import type { RaceLeg, StatesRaceLayout } from "../../domain/contracts/generator.ts";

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
  /** The world point the zoom is centred on, and where it sits on the frame. */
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

export function camera(layout: StatesRaceLayout, width: number, zoom: number, shake: number, frame: number): Camera {
  const leg = layout.legs[0] as RaceLeg;
  const b = bounds(leg);
  const amplitude = 0.09 * shake;
  return {
    scale: width / layout.worldWidth,
    zoom,
    focusX: (b.left + b.right) / 2,
    focusY: (b.top + b.finish) / 2 + 0.15 * (b.finish - b.top),
    shakeX: amplitude * Math.sin(frame * 2.7),
    shakeY: amplitude * Math.cos(frame * 3.4),
  };
}

export function toPixel(c: Camera, x: number, y: number): [number, number] {
  const s = c.scale * c.zoom;
  return [c.focusX * c.scale + (x - c.focusX + c.shakeX) * s, c.focusY * c.scale + (y - c.focusY + c.shakeY) * s];
}

/** The frames each peg was struck on, per leg: for the flash. */
export function pegHits(leg: RaceLeg): Map<number, number[]> {
  const hits = new Map<number, number[]>();
  leg.pegHitFrames.forEach((frame, i) => {
    const peg = leg.pegHitPegs[i] as number;
    const list = hits.get(peg) ?? [];
    list.push(frame);
    hits.set(peg, list);
  });
  return hits;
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
