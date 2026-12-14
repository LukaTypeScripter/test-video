import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors, fonts } from "../../brand/tokens.ts";
import { type RaceDoor, type RaceGlass, type RaceLeg, StatesRaceLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import {
  bounds,
  type Camera,
  type CourseHits,
  camera,
  courseHits,
  doorSwing,
  doorWarn,
  flashAt,
  GOLD,
  glassAt,
  hash01,
  hexToRgb,
  leaderCallAt,
  legAt,
  legColor,
  type Rgb,
  rgba,
  shade,
  sparksAt,
  toFrame,
  toPixel,
} from "./geometry.ts";
import { flagCrop, useFlags } from "./flags.ts";
import { Overlays } from "./Overlays.tsx";

const CHANNELS = ["x", "y", "roll", "scale", "state", "glow", "place", "rank"] as const;
const SCENE_CHANNELS = ["leg", "build", "gate", "clock", "qualified", "title", "results", "banner", "zoom", "flash", "shake", "cam"] as const;
const RACING = 0;
const DANGER_RGB: Rgb = [255, 90, 110];
const OUT = 2;
const GONE = 3;
const TRAIL_FRAMES = 6;
const BURST_FRAMES = 36;
const SHARDS = 14;
const CONFETTI = 90;

function checkChannels(motion: Motion, scene: Motion): void {
  for (const name of CHANNELS) {
    if (motion.channelIndex[name] === undefined) throw new Error(`states-race motion needs channel "${name}"`);
  }
  for (const name of SCENE_CHANNELS) {
    if (scene.channelIndex[name] === undefined) throw new Error(`states-race scene needs channel "${name}"`);
  }
}

/** A stroke drawn wide and faint, then narrow and bright, added together: a neon tube. */
export function neon(ctx: CanvasRenderingContext2D, path: () => void, rgb: Rgb, width: number, alpha: number, hot = 0): void {
  const layers: [number, number][] = [
    [width * 6, 0.07],
    [width * 2.6, 0.22],
    [width, 0.95],
  ];
  for (const [w, a] of layers) {
    ctx.beginPath();
    path();
    ctx.lineWidth = w;
    ctx.strokeStyle = rgba(rgb, a * alpha);
    ctx.stroke();
  }
  ctx.beginPath();
  path();
  ctx.lineWidth = width * 0.4;
  ctx.strokeStyle = rgba([255, 255, 255], (0.35 + 0.6 * hot) * alpha);
  ctx.stroke();
}

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number, cam: Camera, tint: Rgb): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0B1426");
  sky.addColorStop(0.55, colors.midnight);
  sky.addColorStop(1, "#04070D");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // a faint world grid that moves with the camera
  ctx.strokeStyle = rgba(tint, 0.05);
  ctx.lineWidth = 1;
  const step = cam.scale * cam.zoom * 0.5;
  const [ox, oy] = toPixel(cam, 0, 0);
  for (let x = ((ox % step) + step) % step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = ((oy % step) + step) % step; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  const glow = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, height * 0.6);
  glow.addColorStop(0, rgba(tint, 0.1));
  glow.addColorStop(1, rgba(tint, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
}

function drawCourse(
  ctx: CanvasRenderingContext2D,
  leg: RaceLeg,
  hits: CourseHits,
  cam: Camera,
  frame: number,
  build: number,
  gate: number,
  clock: number,
  finishFlash: number,
  fps: number,
): void {
  if (build <= 0.001) return;
  const rgb = hexToRgb(legColor(leg.index));
  const s = cam.scale * cam.zoom;
  const ease = build * build * (3 - 2 * build);
  ctx.lineCap = "round";
  // walls and ramps draw themselves in from their first end
  for (const seg of leg.segments) {
    const [ax, ay] = toPixel(cam, seg.ax, seg.ay);
    const [bx, by] = toPixel(cam, seg.ax + (seg.bx - seg.ax) * ease, seg.ay + (seg.by - seg.ay) * ease);
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      rgb,
      2 * seg.radius * s,
      ease,
    );
  }
  // pegs, flashing white when struck
  leg.pegs.forEach((peg, i) => {
    const flash = flashAt(hits.pegs.get(i), frame);
    const [px, py] = toPixel(cam, peg.x, peg.y);
    const r = peg.radius * s * ease;
    const halo = ctx.createRadialGradient(px, py, 0, px, py, r * (3.5 + 3 * flash));
    halo.addColorStop(0, rgba(rgb, 0.55 + 0.45 * flash));
    halo.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, r * (3.5 + 3 * flash), 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = rgba(shade(rgb, 0.6 + 0.4 * flash), ease);
    ctx.beginPath();
    ctx.arc(px, py, r * (1 + 0.35 * flash), 0, 2 * Math.PI);
    ctx.fill();
    if (flash > 0.05) {
      ctx.strokeStyle = rgba([255, 255, 255], 0.6 * flash);
      ctx.lineWidth = 0.25 * r;
      ctx.beginPath();
      ctx.arc(px, py, r * (1.5 + 4 * (1 - flash)), 0, 2 * Math.PI);
      ctx.stroke();
    }
  });
  // spinners turn with the leg clock
  for (const sp of leg.spinners) {
    const angle = sp.phase + sp.omega * clock;
    const ux = Math.cos(angle) * sp.half;
    const uy = Math.sin(angle) * sp.half;
    const [ax, ay] = toPixel(cam, sp.x - ux, sp.y - uy);
    const [bx, by] = toPixel(cam, sp.x + ux, sp.y + uy);
    const spin = shade(rgb, 0.25);
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      spin,
      2 * sp.radius * s,
      ease,
      0.3,
    );
    const [hx, hy] = toPixel(cam, sp.x, sp.y);
    ctx.fillStyle = rgba([255, 255, 255], 0.9 * ease);
    ctx.beginPath();
    ctx.arc(hx, hy, sp.radius * s * 1.3, 0, 2 * Math.PI);
    ctx.fill();
  }
  drawBumpers(ctx, leg, hits, cam, frame, ease);
  drawGlass(ctx, leg, hits, cam, frame, ease, fps);
  drawDoors(ctx, leg, hits, cam, frame, clock, ease);
  // the gate: two doors that slide into the walls
  const b = bounds(leg);
  if (gate > 0.001) {
    for (const g of leg.gate) {
      const mid = (g.ax + g.bx) / 2;
      const amber: Rgb = [255, 181, 71];
      for (const [from, to] of [
        [g.ax, g.ax + (mid - g.ax) * gate],
        [g.bx - (g.bx - mid) * gate, g.bx],
      ] as const) {
        const [ax, ay] = toPixel(cam, from, g.ay);
        const [bx, by] = toPixel(cam, to, g.by);
        neon(
          ctx,
          () => {
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
          },
          amber,
          2.4 * g.radius * s,
          ease * Math.min(1, gate * 3),
          0.4,
        );
      }
    }
  }
  // the finish line: a chequered band across the course
  const band = 0.16;
  const cells = Math.max(8, Math.round((b.right - b.left) / band));
  const cell = (b.right - b.left) / cells;
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < cells; i++) {
    for (let row = 0; row < 2; row++) {
      const dark = (i + row) % 2 === 0;
      const [x0, y0] = toPixel(cam, b.left + i * cell, b.finish + row * band * 0.5);
      const [x1, y1] = toPixel(cam, b.left + (i + 1) * cell, b.finish + (row + 1) * band * 0.5);
      ctx.fillStyle = dark ? rgba([12, 16, 26], 0.9 * ease) : rgba([245, 247, 255], (0.82 + 0.18 * finishFlash) * ease);
      ctx.fillRect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);
    }
  }
  ctx.globalCompositeOperation = "lighter";
  if (finishFlash > 0.02) {
    const [x0, y0] = toPixel(cam, b.left, b.finish + band / 2);
    const [x1] = toPixel(cam, b.right, b.finish);
    const flare = ctx.createLinearGradient(0, y0 - 60, 0, y0 + 60);
    flare.addColorStop(0, rgba([255, 255, 255], 0));
    flare.addColorStop(0.5, rgba(shade(rgb, 0.5), 0.55 * finishFlash));
    flare.addColorStop(1, rgba([255, 255, 255], 0));
    ctx.fillStyle = flare;
    ctx.fillRect(x0, y0 - 60, x1 - x0, 120);
  }
}

// hot orange with dark hazard stripes: it reads as a trapdoor on every leg colour, the gold final included
const DOOR_AMBER: Rgb = [255, 96, 48];

/** One trapdoor's flap at its swing: from the hinge, turned toward hanging straight down. */
function doorTip(door: RaceDoor, swing: number, ease: number): [number, number] {
  const length = Math.hypot(door.bx - door.ax, door.by - door.ay) * ease;
  const shut = Math.atan2(door.by - door.ay, door.bx - door.ax);
  const angle = shut + (Math.PI / 2 - shut) * 0.9 * swing;
  return [door.ax + Math.cos(angle) * length, door.ay + Math.sin(angle) * length];
}

/** Trapdoors: amber flaps in the ramps. One blinks just before it opens, swings down, and flares when a marble drops through. */
function drawDoors(ctx: CanvasRenderingContext2D, leg: RaceLeg, hits: CourseHits, cam: Camera, frame: number, clock: number, ease: number): void {
  const s = cam.scale * cam.zoom;
  leg.doors.forEach((door: RaceDoor, i) => {
    const swing = doorSwing(door, clock);
    // the blink runs on the leg clock, which carries on across the loop seam
    const warn = doorWarn(door, clock) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 7 * clock));
    const flash = flashAt(hits.doors.get(i), frame, 5);
    const [ax, ay] = toPixel(cam, door.ax, door.ay);
    const [tx, ty] = doorTip(door, swing, ease);
    const [bx, by] = toPixel(cam, tx, ty);
    if (swing > 0.02) {
      // the hole it leaves in the ramp
      const [gx, gy] = toPixel(cam, door.bx, door.by);
      ctx.strokeStyle = rgba(DOOR_AMBER, 0.35 * swing * ease);
      ctx.lineWidth = 0.5 * door.radius * s;
      ctx.setLineDash([0.18 * s * door.radius * 4, 0.12 * s * door.radius * 4]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      shade(DOOR_AMBER, 0.55 * Math.max(flash, warn)),
      2.3 * door.radius * s * (1 + 0.5 * flash),
      ease,
      0.25 + 0.75 * Math.max(flash, warn),
    );
    const stripe = 2.6 * door.radius * s;
    ctx.save();
    ctx.lineCap = "butt";
    ctx.globalCompositeOperation = "source-over";
    ctx.setLineDash([stripe, stripe]);
    ctx.strokeStyle = rgba([12, 14, 22], 0.8 * ease * (1 - 0.6 * flash));
    ctx.lineWidth = 1.7 * door.radius * s;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
    // the hinge pin
    ctx.fillStyle = rgba([255, 255, 255], 0.9 * ease);
    ctx.beginPath();
    ctx.arc(ax, ay, 1.5 * door.radius * s, 0, 2 * Math.PI);
    ctx.fill();
  });
}

/** Round bumpers: a neon ring round a bright core that swells and throws a shock ring when it kicks. */
function drawBumpers(ctx: CanvasRenderingContext2D, leg: RaceLeg, hits: CourseHits, cam: Camera, frame: number, ease: number): void {
  const rgb = shade(hexToRgb(legColor(leg.index + 1)), 0.15);
  const s = cam.scale * cam.zoom;
  leg.bumpers.forEach((b, i) => {
    const kick = flashAt(hits.bumpers.get(i), frame, 5);
    const breath = 0.5 + 0.5 * Math.sin((2 * Math.PI * frame) / 30 + 1.3 * i); // a 30-frame period divides every loop
    const [px, py] = toPixel(cam, b.x, b.y);
    const r = b.radius * s * ease * (1 + 0.22 * kick + 0.06 * breath);
    const halo = ctx.createRadialGradient(px, py, 0.6 * r, px, py, r * (2.4 + 1.5 * kick + 0.6 * breath));
    halo.addColorStop(0, rgba(rgb, 0.35 + 0.2 * breath + 0.4 * kick));
    halo.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, r * (2.4 + 1.5 * kick + 0.6 * breath), 0, 2 * Math.PI);
    ctx.fill();
    neon(ctx, () => ctx.arc(px, py, 0.82 * r, 0, 2 * Math.PI), rgb, 0.2 * r, ease, kick);
    const core = ctx.createRadialGradient(px - 0.25 * r, py - 0.3 * r, 0, px, py, 0.62 * r);
    core.addColorStop(0, rgba([255, 255, 255], (0.75 + 0.25 * kick) * ease));
    core.addColorStop(1, rgba(shade(rgb, 0.3), 0.55 * ease));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(px, py, 0.62 * r, 0, 2 * Math.PI);
    ctx.fill();
    if (kick > 0.04) {
      ctx.strokeStyle = rgba([255, 255, 255], 0.7 * kick);
      ctx.lineWidth = 0.12 * r;
      ctx.beginPath();
      ctx.arc(px, py, r * (1.1 + 2.2 * (1 - kick)), 0, 2 * Math.PI);
      ctx.stroke();
    }
  });
}

/** A capsule's outline as a path: for filling and clipping glass. */
function capsulePath(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, r: number): void {
  const angle = Math.atan2(by - ay, bx - ax);
  ctx.beginPath();
  ctx.arc(ax, ay, r, angle + Math.PI / 2, angle + (3 * Math.PI) / 2);
  ctx.arc(bx, by, r, angle - Math.PI / 2, angle + Math.PI / 2);
  ctx.closePath();
}

/** Glass bars: pale and see-through, cracking where they are hit, then bursting into falling shards. */
function drawGlass(ctx: CanvasRenderingContext2D, leg: RaceLeg, hits: CourseHits, cam: Camera, frame: number, ease: number, fps: number): void {
  const s = cam.scale * cam.zoom;
  const ice: Rgb = [178, 232, 255];
  leg.glass.forEach((g, i) => {
    const { cracks, brokenFor } = glassAt(leg, hits, i, frame);
    const [ax, ay] = toPixel(cam, g.ax, g.ay);
    const [bx, by] = toPixel(cam, g.bx, g.by);
    const r = g.radius * s;
    if (brokenFor >= 0) {
      drawShards(ctx, g, i, cam, brokenFor, fps);
      return;
    }
    const ring = flashAt(hits.glass.get(i), frame, 3);
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      [120, 200, 255],
      1.6 * r,
      0.55 * ease,
      ring,
    );
    ctx.globalCompositeOperation = "source-over";
    capsulePath(ctx, ax, ay, bx, by, r);
    const body = ctx.createLinearGradient(ax, ay - r, ax, ay + r);
    body.addColorStop(0, rgba([235, 250, 255], (0.6 + 0.3 * ring) * ease));
    body.addColorStop(0.5, rgba(ice, (0.38 + 0.3 * ring) * ease));
    body.addColorStop(1, rgba([120, 190, 240], (0.5 + 0.3 * ring) * ease));
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = rgba([226, 246, 255], (0.7 + 0.3 * ring) * ease);
    ctx.lineWidth = Math.max(1.5, 0.16 * r);
    ctx.stroke();
    // a sheen along the top edge
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    ctx.strokeStyle = rgba([255, 255, 255], 0.55 * ease);
    ctx.lineWidth = Math.max(1, 0.12 * r);
    ctx.beginPath();
    ctx.moveTo(ax - 0.45 * r * nx + 0.2 * (bx - ax), ay - 0.45 * r * ny + 0.2 * (by - ay));
    ctx.lineTo(ax - 0.45 * r * nx + 0.75 * (bx - ax), ay - 0.45 * r * ny + 0.75 * (by - ay));
    ctx.stroke();
    // cracks: a jagged star at each hit, more of them the more it has taken
    if (cracks > 0) {
      ctx.save();
      capsulePath(ctx, ax, ay, bx, by, r);
      ctx.clip();
      ctx.strokeStyle = rgba([255, 255, 255], 0.85 * ease);
      ctx.lineWidth = Math.max(1, 0.1 * r);
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      for (let c = 0; c < Math.min(cracks, 10); c++) {
        const along = len * (0.08 + 0.84 * hash01(i, c, 7));
        const cx = ax + ux * along;
        const cy = ay + uy * along;
        for (let ray = 0; ray < 4; ray++) {
          const a = (ray / 4) * 2 * Math.PI + hash01(i, c * 4 + ray, 8) * 1.2;
          const reach = r * (1.2 + 2.4 * hash01(i, c * 4 + ray, 9));
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          const kink = 0.5 + 0.3 * (hash01(i, c * 4 + ray, 10) - 0.5);
          ctx.lineTo(cx + Math.cos(a + 0.3) * reach * kink, cy + Math.sin(a + 0.3) * reach * kink);
          ctx.lineTo(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.globalCompositeOperation = "lighter";
  });
}

const SHARD_LIFE = 42;

/** A glass bar's shards, `age` frames after it shattered: thrown out, spinning, falling, fading. */
function drawShards(ctx: CanvasRenderingContext2D, g: RaceGlass, bar: number, cam: Camera, age: number, fps: number): void {
  if (age >= SHARD_LIFE) return;
  const s = cam.scale * cam.zoom;
  const len = Math.hypot(g.bx - g.ax, g.by - g.ay);
  const count = Math.min(30, Math.max(8, Math.round(len / 0.1)));
  const t = age / fps;
  const life = 1 - age / SHARD_LIFE;
  ctx.globalCompositeOperation = "source-over";
  for (let k = 0; k < count; k++) {
    const along = (k + hash01(bar, k, 11)) / count;
    const x0 = g.ax + (g.bx - g.ax) * along;
    const y0 = g.ay + (g.by - g.ay) * along;
    const vx = 3.2 * (hash01(bar, k, 12) - 0.5);
    const vy = -2.2 * hash01(bar, k, 13);
    const [px, py] = toPixel(cam, x0 + vx * t, y0 + vy * t + 0.5 * 11 * t * t);
    const size = (0.05 + 0.08 * hash01(bar, k, 14)) * s;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(hash01(bar, k, 15) * 6 + t * 9 * (hash01(bar, k, 16) - 0.5));
    ctx.beginPath();
    ctx.moveTo(-size, -0.5 * size);
    ctx.lineTo(size, -0.2 * size);
    ctx.lineTo(-0.2 * size, 0.8 * size);
    ctx.closePath();
    ctx.fillStyle = rgba([196, 238, 255], 0.55 * life);
    ctx.fill();
    ctx.strokeStyle = rgba([255, 255, 255], 0.9 * life);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  if (age < 8) {
    // the burst of light where it broke
    const [ax, ay] = toPixel(cam, g.ax, g.ay);
    const [bx, by] = toPixel(cam, g.bx, g.by);
    ctx.globalCompositeOperation = "lighter";
    const k = 1 - age / 8;
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      [200, 240, 255],
      g.radius * s * (2 + 4 * (1 - k)),
      k,
      k,
    );
  }
  ctx.globalCompositeOperation = "lighter";
}

const SPARK_LIFE = 12;

/** Sparks and an impact ring at every hard hit. */
function drawSparks(ctx: CanvasRenderingContext2D, leg: RaceLeg, cam: Camera, frame: number, tint: Rgb): void {
  const s = cam.scale * cam.zoom;
  ctx.lineCap = "round";
  for (const { index, age } of sparksAt(leg, frame, SPARK_LIFE)) {
    const power = leg.sparkPower[index] as number;
    const [px, py] = toPixel(cam, leg.sparkX[index] as number, leg.sparkY[index] as number);
    const u = age / SPARK_LIFE;
    const fade = (1 - u) * power;
    const reach = (0.18 + 0.3 * power) * s * Math.sqrt(u + 0.08);
    for (let k = 0; k < 7; k++) {
      const a = (2 * Math.PI * k) / 7 + hash01(index, k, 17) * 0.8;
      const far = reach * (0.7 + 0.6 * hash01(index, k, 18));
      ctx.strokeStyle = rgba([255, 236, 170], 0.95 * fade);
      ctx.lineWidth = Math.max(1, 0.025 * s * (1 - u));
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * far * 0.45, py + Math.sin(a) * far * 0.45);
      ctx.lineTo(px + Math.cos(a) * far, py + Math.sin(a) * far);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(shade(tint, 0.5), 0.6 * fade);
    ctx.lineWidth = Math.max(1, 0.03 * s * (1 - u));
    ctx.beginPath();
    ctx.arc(px, py, (0.06 + 0.32 * u) * s * (0.6 + 0.4 * power), 0, 2 * Math.PI);
    ctx.stroke();
  }
}

/** A gold crown over the marble in front. */
function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, frame: number): void {
  const gold = hexToRgb(GOLD);
  const w = 1.4 * radius;
  const h = 0.78 * radius;
  const base = y - 1.08 * radius - 0.06 * radius * Math.sin(frame * 0.25);
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(x, base - h / 2, 0, x, base - h / 2, 1.2 * w);
  glow.addColorStop(0, rgba(gold, 0.45));
  glow.addColorStop(1, rgba(gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - 1.2 * w, base - h / 2 - 1.2 * w, 2.4 * w, 2.4 * w);
  ctx.globalCompositeOperation = "source-over";
  ctx.beginPath();
  ctx.moveTo(x - w / 2, base);
  ctx.lineTo(x - w / 2, base - 0.55 * h);
  ctx.lineTo(x - w / 2 + 0.12 * w, base - h);
  ctx.lineTo(x - 0.17 * w, base - 0.45 * h);
  ctx.lineTo(x, base - 1.12 * h);
  ctx.lineTo(x + 0.17 * w, base - 0.45 * h);
  ctx.lineTo(x + w / 2 - 0.12 * w, base - h);
  ctx.lineTo(x + w / 2, base - 0.55 * h);
  ctx.lineTo(x + w / 2, base);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, base - h, 0, base);
  fill.addColorStop(0, "#FFF1B8");
  fill.addColorStop(1, GOLD);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "#8A5A00";
  ctx.lineWidth = Math.max(1.5, 0.06 * radius);
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = "#FF4F7B";
  ctx.beginPath();
  ctx.arc(x, base - 0.3 * h, 0.09 * w, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
}

const CALL_FRAMES = 36;

/** "NEW LEADER" on a tag over the marble that just took the lead, popping in and fading. */
function drawLeaderTag(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, age: number, minX: number, maxX: number): void {
  const pop = Math.min(1, age / 4);
  const out = Math.max(0, (age - (CALL_FRAMES - 8)) / 8);
  const alpha = pop * (1 - out);
  if (alpha <= 0.01) return;
  const size = Math.max(30, 0.9 * radius);
  ctx.globalCompositeOperation = "source-over";
  ctx.font = `700 ${Math.round(size)}px "${fonts.headline}"`;
  const label = "NEW LEADER";
  const w = ctx.measureText(label).width + 1.4 * size;
  const h = 1.55 * size;
  const cx = Math.min(Math.max(x, minX + w / 2), maxX - w / 2);
  const cy = y - 2.45 * radius - 0.5 * h - (1 - pop) * 0.4 * h;
  const k = 0.75 + 0.25 * pop + 0.12 * Math.sin(Math.PI * pop);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.globalAlpha = alpha;
  ctx.shadowColor = "rgba(255, 209, 102, 0.7)";
  ctx.shadowBlur = 0.8 * size;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = "rgba(8, 13, 23, 0.88)";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, 0.12 * size);
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 0.06 * size);
  ctx.restore();
  ctx.globalCompositeOperation = "lighter";
}

/** A pulsing red ring on a marble outside the places that advance. */
function drawDanger(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, frame: number): void {
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = rgba(DANGER_RGB, 0.55 + 0.3 * Math.sin(frame * 0.45));
  ctx.lineWidth = Math.max(2, 0.13 * radius);
  ctx.beginPath();
  ctx.arc(x, y, 1.22 * radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.globalCompositeOperation = "lighter";
}

export interface BallLook {
  body: Rgb;
  dark: Rgb;
  code: string;
  flag: HTMLImageElement | null;
}

/** A glossy marble wrapped in its state's flag, turning as it rolls, lit from the top left. */
export function drawMarble(
  ctx: CanvasRenderingContext2D,
  look: BallLook,
  x: number,
  y: number,
  radius: number,
  roll: number,
  glow: number,
  knocked: number,
): void {
  if (radius < 0.5) return;
  ctx.globalCompositeOperation = "source-over";
  // contact shadow
  const shadow = ctx.createRadialGradient(x + 0.18 * radius, y + 0.32 * radius, 0, x + 0.18 * radius, y + 0.32 * radius, 1.3 * radius);
  shadow.addColorStop(0, "rgba(0, 0, 0, 0.45)");
  shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(x, y, 1.3 * radius, 0, 2 * Math.PI);
  ctx.fill();
  // the flag, clipped to the marble and turning with it
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.clip();
  ctx.fillStyle = rgba(look.body, 1);
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  ctx.translate(x, y);
  ctx.rotate(roll);
  if (look.flag) {
    const [sx, sy, sw, sh] = flagCrop(look.flag.naturalWidth, look.flag.naturalHeight);
    ctx.drawImage(look.flag, sx, sy, sw, sh, -radius, -radius, 2 * radius, 2 * radius);
  } else {
    ctx.font = `700 ${Math.round(0.8 * radius)}px "${fonts.headline}"`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(look.code, 0, 0.04 * radius);
  }
  ctx.restore();
  if (knocked > 0) {
    ctx.fillStyle = rgba([60, 64, 76], 0.7 * knocked);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  // sphere shading: lit top left, falling to a dark rim
  const sphere = ctx.createRadialGradient(x - 0.35 * radius, y - 0.4 * radius, 0.1 * radius, x, y, 1.02 * radius);
  sphere.addColorStop(0, "rgba(255, 255, 255, 0.18)");
  sphere.addColorStop(0.5, "rgba(0, 0, 0, 0)");
  sphere.addColorStop(0.85, "rgba(0, 0, 0, 0.28)");
  sphere.addColorStop(1, rgba(shade(look.dark, -0.4), 0.85));
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
  // gloss: a soft highlight and a thin rim of reflected light
  const gloss = ctx.createRadialGradient(x - 0.36 * radius, y - 0.46 * radius, 0, x - 0.36 * radius, y - 0.46 * radius, 0.48 * radius);
  gloss.addColorStop(0, "rgba(255, 255, 255, 0.8)");
  gloss.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = gloss;
  ctx.beginPath();
  ctx.arc(x - 0.36 * radius, y - 0.46 * radius, 0.48 * radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
  ctx.lineWidth = Math.max(1, 0.05 * radius);
  ctx.beginPath();
  ctx.arc(x, y, 0.93 * radius, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
  ctx.strokeStyle = rgba(shade(look.dark, -0.5), 0.9);
  ctx.lineWidth = Math.max(1, 0.06 * radius);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.stroke();
  if (glow > 0.03) {
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = rgba([255, 255, 255], 0.75 * Math.min(glow, 1));
    ctx.lineWidth = 0.14 * radius;
    ctx.beginPath();
    ctx.arc(x, y, 1.08 * radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  if (knocked > 0.02) {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = rgba([255, 80, 100], knocked);
    ctx.lineWidth = 0.2 * radius;
    ctx.lineCap = "round";
    const k = 0.5 * radius;
    ctx.beginPath();
    ctx.moveTo(x - k, y - k);
    ctx.lineTo(x + k, y + k);
    ctx.moveTo(x + k, y - k);
    ctx.lineTo(x - k, y + k);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "lighter";
}

function mixRgb(a: Rgb, b: Rgb, k: number): Rgb {
  return [0, 1, 2].map((i) => Math.round((a[i] as number) + ((b[i] as number) - (a[i] as number)) * k)) as Rgb;
}

/** The burst after a knockout: shards of the marble's colour flying out and falling. */
function drawBurst(ctx: CanvasRenderingContext2D, look: BallLook, cam: Camera, entrant: number, x: number, y: number, age: number, r: number): void {
  const s = cam.scale * cam.zoom;
  const t = age / 30;
  const life = 1 - age / BURST_FRAMES;
  for (let k = 0; k < SHARDS; k++) {
    const angle = (2 * Math.PI * k) / SHARDS + (hash01(entrant, k, 1) - 0.5) * 0.6;
    const speed = 2.5 + 3 * hash01(entrant, k, 2);
    const px = x + Math.cos(angle) * speed * t;
    const py = y + Math.sin(angle) * speed * t + 4.5 * t * t;
    const [sx, sy] = toPixel(cam, px, py);
    const size = r * s * (0.18 + 0.2 * hash01(entrant, k, 3)) * life;
    ctx.fillStyle = rgba(shade(look.body, 0.3), life);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(age * 0.3 * (hash01(entrant, k, 4) - 0.5));
    ctx.fillRect(-size, -size * 0.6, 2 * size, 1.2 * size);
    ctx.restore();
  }
  const ring = ctx.createRadialGradient(...toPixel(cam, x, y), 0, ...toPixel(cam, x, y), r * s * (1.5 + 3 * (1 - life)));
  ring.addColorStop(0, rgba([255, 120, 130], 0.35 * life));
  ring.addColorStop(1, rgba([255, 120, 130], 0));
  ctx.fillStyle = ring;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function drawConfetti(ctx: CanvasRenderingContext2D, width: number, height: number, age: number, palette: Rgb[]): void {
  ctx.globalCompositeOperation = "source-over";
  const t = age / 30;
  for (let i = 0; i < CONFETTI; i++) {
    const fall = 0.25 + 0.35 * hash01(i, 0, 5);
    const x = width * hash01(i, 1, 5) + 40 * Math.sin(t * 3 + 10 * hash01(i, 2, 5));
    const y = -40 + height * (fall * t + 0.15 * hash01(i, 3, 5) - 0.15);
    if (y < -40 || y > height + 40) continue;
    const color = palette[i % palette.length] as Rgb;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (2 + 4 * hash01(i, 4, 5)));
    ctx.fillStyle = rgba(color, 0.95);
    ctx.fillRect(-9, -5, 18, 10 * Math.abs(Math.cos(t * 5 + i)));
    ctx.restore();
  }
  ctx.globalCompositeOperation = "lighter";
}

function drawRays(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, frame: number, alpha: number): void {
  const gold = hexToRgb(GOLD);
  const rays = 14;
  for (let i = 0; i < rays; i++) {
    const a = frame * 0.012 + (2 * Math.PI * i) / rays;
    const grad = ctx.createRadialGradient(x, y, radius * 0.6, x, y, radius * 3.6);
    grad.addColorStop(0, rgba(gold, 0.28 * alpha));
    grad.addColorStop(1, rgba(gold, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius * 3.6, a - 0.09, a + 0.09);
    ctx.closePath();
    ctx.fill();
  }
}

const Race: React.FC<{ layout: StatesRaceLayout; motion: Motion; scene: Motion; flags: Map<string, HTMLImageElement> }> = ({
  layout,
  motion,
  scene,
  flags,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const looks = useMemo<BallLook[]>(
    () => layout.entrants.map((e) => ({ body: hexToRgb(e.color), dark: hexToRgb(e.dark), code: e.code, flag: flags.get(e.code) ?? null })),
    [layout, flags],
  );
  const hits = useMemo(() => layout.legs.map(courseHits), [layout]);

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for the race");
    const value = (name: string) => channelValue(scene, frame, name);
    const legIndex = Math.round(value("leg"));
    const leg = layout.legs[legIndex] as RaceLeg;
    const cam = camera(layout, width, value("zoom"), value("shake"), frame, value("cam"));
    const tint = hexToRgb(legColor(legIndex));
    ctx.globalCompositeOperation = "source-over";
    drawBackground(ctx, width, height, cam, tint);
    ctx.globalCompositeOperation = "lighter";
    // the line flares as each place is taken
    let finishFlash = 0;
    for (let k = 1; k <= 10; k++) {
      if (channelValue(scene, frame - k + 1, "qualified") > channelValue(scene, frame - k, "qualified")) {
        finishFlash = Math.max(finishFlash, Math.exp(-(k - 1) / 3));
      }
    }
    const legHits = hits[legIndex] ?? courseHits(leg);
    // the first course drawing back in for the loop is the one the video opens on: fresh glass, no hits yet
    const courseFrame = legIndex === 0 && frame >= layout.resetFrame ? frame - durationInFrames : frame;
    drawCourse(ctx, leg, legHits, cam, courseFrame, value("build"), value("gate"), value("clock"), finishFlash, fps);
    drawSparks(ctx, leg, cam, courseFrame, tint);
    // the course fades out under its view band, so the Shorts caption area stays calm
    const fadeTop = layout.viewBottom * cam.scale + 0.02 * height;
    const fade = ctx.createLinearGradient(0, fadeTop, 0, fadeTop + 0.08 * height);
    fade.addColorStop(0, "rgba(6, 10, 18, 0)");
    fade.addColorStop(1, "rgba(6, 10, 18, 0.78)");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = fade;
    ctx.fillRect(0, fadeTop, width, height - fadeTop);
    ctx.globalCompositeOperation = "lighter";

    const banner = value("banner");
    if (banner > 0.001) {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = rgba([8, 13, 23], 0.62 * banner);
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
    }
    const s = cam.scale * cam.zoom;
    const r = layout.ballRadius;
    const raceLeg = layout.legs[legAt(layout, frame)] as RaceLeg;
    const call = frame < raceLeg.endFrame ? leaderCallAt(raceLeg, frame, CALL_FRAMES) : null;
    const course = bounds(leg);
    const order = layout.entrants.map((_, e) => e).sort((a, b) => (a === layout.winner ? 1 : b === layout.winner ? -1 : a - b));
    for (const e of order) {
      const look = looks[e] as BallLook;
      const state = channelValue(motion, frame, "state", e);
      const scale = channelValue(motion, frame, "scale", e);
      if (state === GONE || scale <= 0.001) {
        // a knockout burst, if this marble was knocked out a moment ago
        for (let k = 1; k <= BURST_FRAMES; k++) {
          const past = frame - k;
          if (past < 0) break;
          if (channelValue(motion, past, "state", e) === OUT) {
            drawBurst(ctx, look, cam, e, channelValue(motion, past, "x", e), channelValue(motion, past, "y", e), k, r);
            break;
          }
          if (channelValue(motion, past, "state", e) !== GONE) break;
        }
        continue;
      }
      const x = channelValue(motion, frame, "x", e);
      const y = channelValue(motion, frame, "y", e);
      let roll = channelValue(motion, frame, "roll", e);
      let hop = 0;
      const clock = value("clock");
      if (state === RACING && clock < 0 && Math.round(channelValue(motion, frame, "rank", e)) === 0) {
        // eager at the gate: little hops, settling just before it opens (the clock runs on across the loop seam)
        const settle = Math.min(1, -clock / 0.35);
        const phase = 2 * Math.PI * (1.7 * clock + hash01(e, 0, 21));
        hop = settle * 0.55 * r * Math.max(0, Math.sin(phase)) ** 2;
        roll += settle * 0.25 * Math.sin(phase + 0.8);
      }
      // a short streak behind fast marbles
      if (state === 0 && scale > 0.9 && clock >= 0) {
        let px = x;
        let py = y;
        for (let k = 1; k <= TRAIL_FRAMES; k++) {
          const past = frame - k;
          if (past < 0 || channelValue(motion, past, "state", e) !== 0 || channelValue(motion, past, "scale", e) < 0.9) break;
          const qx = channelValue(motion, past, "x", e);
          const qy = channelValue(motion, past, "y", e);
          if (Math.hypot(qx - px, qy - py) > 2) break;
          const [ax, ay] = toPixel(cam, px, py);
          const [bx, by] = toPixel(cam, qx, qy);
          ctx.strokeStyle = rgba(look.body, 0.28 * (1 - k / (TRAIL_FRAMES + 1)));
          ctx.lineWidth = 2 * r * s * (1 - k / (TRAIL_FRAMES + 2));
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          px = qx;
          py = qy;
        }
      }
      const onStage = e === layout.winner && scale > 1.5;
      let px: number;
      let py: number;
      if (onStage) {
        // the stage is fixed to the frame, not the course: no zoom, no shake
        [px, py] = toFrame(cam, x, y);
        drawRays(ctx, px, py, r * cam.scale * scale, frame, Math.min(1, (scale - 1.5) / 1.5));
      } else {
        [px, py] = toPixel(cam, x, y - hop);
      }
      const radius = r * (onStage ? cam.scale : s) * scale;
      const knocked = state === OUT ? 1 : 0;
      const rank = Math.round(channelValue(motion, frame, "rank", e));
      const racing = state === RACING && scale > 0.9 && rank > 0;
      const top = layout.viewTop * cam.scale;
      if (racing && py < top - 0.5 * radius) {
        // above the view: a small marker on the band's top edge, so no state is lost
        const my = top + 0.9 * radius;
        ctx.globalAlpha = 0.85;
        drawMarble(ctx, look, px, my, 0.6 * radius, 0, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.beginPath();
        ctx.moveTo(px, my - 1.05 * radius);
        ctx.lineTo(px - 0.3 * radius, my - 0.72 * radius);
        ctx.lineTo(px + 0.3 * radius, my - 0.72 * radius);
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        continue;
      }
      if (racing && rank > leg.advance) drawDanger(ctx, px, py, radius, frame);
      drawMarble(ctx, look, px, py, radius, roll, channelValue(motion, frame, "glow", e), knocked);
      if (racing && rank === 1) drawCrown(ctx, px, py, radius, frame);
      if (racing && call?.entrant === e) {
        drawLeaderTag(ctx, px, py, radius, call.age, toPixel(cam, course.left, 0)[0], toPixel(cam, course.right, 0)[0]);
      }
    }
    if (frame >= layout.winFrame && frame < layout.resetFrame) {
      drawConfetti(ctx, width, height, frame - layout.winFrame, [hexToRgb(GOLD), ...looks.map((l) => l.body)]);
    }
    // a white flash on knockouts and the win
    const flash = value("flash");
    if (flash > 0.01) {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba([255, 255, 255], 0.25 * flash);
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = "source-over";
  }, [frame, width, height, fps, durationInFrames, layout, motion, scene, looks, hits]);

  return <canvas ref={canvasRef} width={width} height={height} style={{ position: "absolute", inset: 0 }} />;
};

export const StatesRaceScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene, layout }) => {
  const fontsReady = useBrandFonts();
  if (result.generator.type !== "states-race") throw new Error(`StatesRaceScene cannot draw a ${result.generator.type} result`);
  checkChannels(motion, scene);
  const parsed = useMemo(() => {
    const check = StatesRaceLayout.safeParse(layout);
    if (!check.success) throw new Error(`The states race needs its layout.json: ${check.error.message}`);
    return check.data;
  }, [layout]);
  const flags = useFlags(parsed.entrants.map((e) => e.code));
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      {fontsReady && flags ? (
        <>
          <Race layout={parsed} motion={motion} scene={scene} flags={flags} />
          <Overlays layout={parsed} motion={motion} scene={scene} flags={flags} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
