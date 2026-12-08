import { colors } from "../../brand/tokens.ts";

/** World units across the frame's width. The outer ring (radius 4.3) stays clear of the Shorts buttons on the right. */
export const WORLD_WIDTH = 11.8;
/** The rings' centre, as a share of the frame's height from the top. */
export const CENTER_FROM_TOP = 0.535;
/** The counter's top, as a share of the frame's height. */
export const HUD_TOP = 0.055;
export const RING_WIDTH = 0.075;
export const SHARDS = 18;
export const SHARD_SPEED = 2.6; // world units per second, outward
export const SHARD_GRAVITY = 7.0;
export const SHATTER_SECONDS = 1.4; // matches the engine's SHATTER_S
export const TRAIL_FRAMES = 9;

export interface View {
  /** Pixels per world unit, before the camera's zoom. */
  scale: number;
  cx: number;
  cy: number;
}

export function view(width: number, height: number): View {
  return { scale: width / WORLD_WIDTH, cx: width / 2, cy: CENTER_FROM_TOP * height };
}

/** World (y up, origin at the rings' centre) to canvas pixels (y down), with the camera's zoom about the centre. */
export function toPixel(v: View, zoom: number, x: number, y: number): [number, number] {
  const s = v.scale * zoom;
  return [v.cx + x * s, v.cy - y * s];
}

const STOPS: [number, string][] = [
  [0, colors.electricBlue],
  [0.55, colors.cyan],
  [1, colors.iceBlue],
];

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The ring's colour, inner rings blue through cyan to ice-blue outside, as [r, g, b]. */
export function ringRgb(index: number, count: number): [number, number, number] {
  const u = count <= 1 ? 0 : Math.min(Math.max(index / (count - 1), 0), 1);
  for (let i = 1; i < STOPS.length; i++) {
    const [u1, c1] = STOPS[i] as [number, string];
    if (u <= u1 || i === STOPS.length - 1) {
      const [u0, c0] = STOPS[i - 1] as [number, string];
      const k = u1 === u0 ? 0 : (u - u0) / (u1 - u0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return [0, 1, 2].map((j) => Math.round((a[j] as number) + ((b[j] as number) - (a[j] as number)) * k)) as [number, number, number];
    }
  }
  return hexToRgb(colors.iceBlue);
}

/** A repeatable value in [0, 1) for shard `k` of ring `ring`: the same every render. */
export function hash01(ring: number, k: number, salt: number): number {
  let h = (ring * 374761393 + k * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface Shard {
  /** The piece of the ring it was: an arc of the ring's circle, world angles in radians. */
  start: number;
  sweep: number;
  /** The piece's middle on the ring, which it turns about. */
  pivotX: number;
  pivotY: number;
  /** How far it has moved since the break, in world units. */
  dx: number;
  dy: number;
  /** How far it has turned since the break, in radians. */
  spin: number;
  alpha: number;
}

/**
 * Shard `k` of a ring of `radius`, `age` seconds after it broke with its gap at `gapAngle`.
 * The pieces cover the ring outside its gap, then fly outward and fall, turning and fading.
 */
export function shard(ring: number, k: number, radius: number, gapAngle: number, gap: number, age: number): Shard {
  const sweep = (2 * Math.PI - gap) / SHARDS;
  const middle = gapAngle + gap / 2 + (k + 0.5) * sweep;
  const travel = SHARD_SPEED * (0.6 + 0.8 * hash01(ring, k, 1)) * age;
  const t = Math.min(Math.max(age / SHATTER_SECONDS, 0), 1);
  return {
    start: middle - 0.4 * sweep,
    sweep: 0.8 * sweep, // small gaps between the pieces
    pivotX: Math.cos(middle) * radius,
    pivotY: Math.sin(middle) * radius,
    dx: Math.cos(middle) * travel,
    dy: Math.sin(middle) * travel - 0.5 * SHARD_GRAVITY * age * age,
    spin: (hash01(ring, k, 2) - 0.5) * 6 * age,
    alpha: (1 - t) * (1 - t),
  };
}
