// How the sorting machine is framed and coloured, as pure functions. The engine decides where the
// chips are; this decides how they are seen.

import { colors } from "../../brand/tokens.ts";

export const FOV_DEGREES = 30;
/** Chip cross-section, in slot units (slots are 1 apart). The engine lifts swapping chips 1.3 toward or away from the camera, so chips under 1 deep pass each other cleanly. */
export const CHIP_THICKNESS = 0.72;
export const CHIP_DEPTH = 0.8;
/** The stack's height as a share of the frame's height, and the longest chip's as a share of its width. */
export const HEIGHT_SHARE = 0.52;
export const WIDTH_SHARE = 0.62;
/**
 * Where the stack's centre sits, as a share of the frame's height from the top: a little below the
 * middle, under the counter, and clear of the Shorts title and channel name at the bottom.
 */
export const CENTER_FROM_TOP = 0.49;
/** Top of the counter, as a share of the frame's height: below the Shorts player's top icons. */
export const COUNTER_TOP = 0.05;
/** The camera looks from the right and from above; the engine's yaw channel (-1 to 1) sways it. */
export const BASE_YAW_DEGREES = 10;
export const YAW_SWAY_DEGREES = 3;
export const PITCH_DEGREES = 5;

export interface Framing {
  distance: number;
  /** Where the camera looks, in world units; the stack's centre is at the origin. */
  targetY: number;
}

/** Camera distance and aim that fit a stack `count` slots tall with chips up to `longest` long. */
export function frameStack(count: number, longest: number, width: number, height: number): Framing {
  const tanHalf = Math.tan((FOV_DEGREES * Math.PI) / 360);
  const aspect = width / height;
  const byHeight = count / (HEIGHT_SHARE * 2 * tanHalf);
  const byWidth = longest / (WIDTH_SHARE * 2 * tanHalf * aspect);
  const distance = Math.max(byHeight, byWidth);
  const visibleHeight = 2 * distance * tanHalf;
  return { distance, targetY: -(0.5 - CENTER_FROM_TOP) * visibleHeight };
}

/** Camera position for the frame's zoom and yaw channels. */
export function cameraPosition(framing: Framing, zoom: number, yaw: number): [number, number, number] {
  const a = ((BASE_YAW_DEGREES + YAW_SWAY_DEGREES * yaw) * Math.PI) / 180;
  const p = (PITCH_DEGREES * Math.PI) / 180;
  const d = framing.distance / zoom;
  return [d * Math.sin(a) * Math.cos(p), framing.targetY + d * Math.sin(p), d * Math.cos(a) * Math.cos(p)];
}

const STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, colors.electricBlue],
  [0.55, colors.cyan],
  [0.85, colors.iceBlue],
  [1, colors.white],
];

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** A chip's colour for its value in [0, 1], from brand blue through cyan to white, as sRGB hex. */
export function chipColor(value: number): string {
  const v = Math.min(Math.max(value, 0), 1);
  let i = 0;
  while (i < STOPS.length - 2 && v > (STOPS[i + 1]?.[0] ?? 1)) i++;
  const [v0, c0] = STOPS[i] ?? STOPS[0]!;
  const [v1, c1] = STOPS[i + 1] ?? STOPS[STOPS.length - 1]!;
  const t = v1 > v0 ? (v - v0) / (v1 - v0) : 0;
  const a = hexToRgb(c0);
  const b = hexToRgb(c1);
  const mix = a.map((channel, k) => Math.round(channel + ((b[k] ?? channel) - channel) * t));
  return `#${mix.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
