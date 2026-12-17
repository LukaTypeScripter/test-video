import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors } from "../../brand/tokens.ts";
import { type CarBay, CarSurvivalLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import { hash01, hexToRgb, type Rgb, rgba } from "../states-race/geometry.ts";
import { neon } from "../states-race/StatesRaceScene.tsx";
import { CarOverlays } from "./Overlays.tsx";
import { toPx, type View, viewFor } from "./view.ts";

const CHANNELS = ["x", "y", "roll", "scale", "state", "glow"] as const;
const SCENE_CHANNELS = [
  "count",
  "title",
  "reveal",
  "flash",
  "shake",
  "zoom",
  "slow",
  "rebuild",
  "stage",
  "spout",
  "health",
  "out",
  "win",
  "glass0",
  "glass1",
] as const;
/** Slow motion's speed, as the generator runs it: shards fall at the balls' pace. */
const SLOW = 0.3;
const GRAVITY = 14;
const SHARDS = 16;
const LOAD_FRAMES = 6;

const CYAN: Rgb = [0, 214, 201];
const ICE: Rgb = [157, 235, 255];
const HOT: Rgb = [255, 90, 84];
const GOLD_RGB: Rgb = [255, 209, 102];

function checkChannels(motion: Motion, scene: Motion): void {
  for (const name of CHANNELS) {
    if (motion.channelIndex[name] === undefined) throw new Error(`car-survival motion needs channel "${name}"`);
  }
  for (const name of SCENE_CHANNELS) {
    if (scene.channelIndex[name] === undefined) throw new Error(`car-survival scene needs channel "${name}"`);
  }
}

function mix(a: Rgb, b: Rgb, k: number): Rgb {
  const t = Math.min(Math.max(k, 0), 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

type Point = [number, number];

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number, v: View): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0B1426");
  sky.addColorStop(0.55, colors.midnight);
  sky.addColorStop(1, "#04070D");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = rgba(CYAN, 0.045);
  ctx.lineWidth = 1;
  const step = v.scale * v.zoom * 0.5;
  const [ox, oy] = toPx(v, 0, 0);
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
}

/** A smooth closed path through points, through the middles of each pair of neighbours. */
function smoothRing(ctx: CanvasRenderingContext2D, pts: Point[]): void {
  const n = pts.length;
  if (n < 3) return;
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1] as Point, pts[0] as Point);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i] as Point;
    const m = mid(p, pts[(i + 1) % n] as Point);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

function polyline(ctx: CanvasRenderingContext2D, pts: Point[]): void {
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function centroid(pts: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / Math.max(pts.length, 1), y / Math.max(pts.length, 1)];
}

/** The bay: a lit frame, the grate it stands on, the rail and the carriage that lets the balls go. */
function drawBay(
  ctx: CanvasRenderingContext2D,
  bay: CarBay,
  v: View,
  tint: Rgb,
  glow: number,
  spout: number,
  loaded: number,
  ballRadius: number,
): void {
  const s = v.scale * v.zoom;
  const c = bay.cell;
  const [lx, ty] = toPx(v, c.left, c.top);
  const [rx, by] = toPx(v, c.right, c.bottom);
  ctx.globalCompositeOperation = "source-over";
  const fill = ctx.createLinearGradient(0, ty, 0, by);
  fill.addColorStop(0, rgba(tint, 0.05));
  fill.addColorStop(1, rgba(tint, 0.1));
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(lx, ty, rx - lx, by - ty, 0.12 * s);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  neon(
    ctx,
    () => {
      ctx.roundRect(lx, ty, rx - lx, by - ty, 0.12 * s);
    },
    tint,
    0.03 * s,
    0.55 + 0.45 * glow,
    glow,
  );
  // the grate
  const [, fy] = toPx(v, 0, bay.floorY);
  neon(
    ctx,
    () => {
      ctx.moveTo(lx + 0.08 * s, fy);
      ctx.lineTo(rx - 0.08 * s, fy);
    },
    tint,
    0.035 * s,
    0.8,
  );
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = rgba(tint, 0.18);
  ctx.lineWidth = Math.max(1, 0.012 * s);
  for (let x = lx + 0.2 * s; x < rx - 0.1 * s; x += 0.16 * s) {
    ctx.beginPath();
    ctx.moveTo(x, fy + 0.04 * s);
    ctx.lineTo(x - 0.06 * s, fy + 0.2 * s);
    ctx.stroke();
  }
  // rail and carriage
  const middle = (c.left + c.right) / 2;
  const [ax, ry] = toPx(v, c.left + 0.25, bay.railY);
  const [bx] = toPx(v, c.right - 0.25, bay.railY);
  ctx.globalCompositeOperation = "lighter";
  neon(
    ctx,
    () => {
      ctx.moveTo(ax, ry);
      ctx.lineTo(bx, ry);
    },
    CYAN,
    0.025 * s,
    0.6,
  );
  const [cx] = toPx(v, middle + spout, bay.railY);
  const w = 0.2 * s;
  const h = 0.08 * s;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#0E1B2E";
  ctx.beginPath();
  ctx.roundRect(cx - w, ry - h, 2 * w, 2 * h, h);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  neon(
    ctx,
    () => {
      ctx.roundRect(cx - w, ry - h, 2 * w, 2 * h, h);
    },
    mix(CYAN, GOLD_RGB, loaded),
    0.025 * s,
    0.9,
    loaded,
  );
  if (loaded > 0) {
    ctx.globalCompositeOperation = "source-over";
    drawBall(ctx, cx, ry + h + ballRadius * s * loaded, ballRadius * s * loaded, 0);
  }
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, roll: number): void {
  if (r <= 0.5) return;
  const body = ctx.createRadialGradient(x - 0.35 * r, y - 0.4 * r, 0.05 * r, x, y, r);
  body.addColorStop(0, "#FFFFFF");
  body.addColorStop(0.18, "#D8E0EA");
  body.addColorStop(0.55, "#8592A6");
  body.addColorStop(1, "#2A3342");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
  // a faint band that turns as it rolls
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = Math.max(1, 0.12 * r);
  ctx.beginPath();
  ctx.arc(x, y, 0.62 * r, roll, roll + 1.2);
  ctx.stroke();
}

function drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, flat: number, s: number, out: boolean): void {
  const squash = 1 - flat;
  ctx.fillStyle = "#0D1117";
  ctx.beginPath();
  ctx.ellipse(x, y + r * (1 - squash) * 0.35, r * (1 + 0.35 * flat), r * (0.75 + 0.25 * squash), 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1, 0.012 * s);
  ctx.stroke();
  const rim = ctx.createRadialGradient(x - 0.2 * r, y - 0.2 * r, 0, x, y, 0.6 * r);
  rim.addColorStop(0, out ? "#6C7686" : "#E6EDF6");
  rim.addColorStop(1, out ? "#2E3540" : "#6F7C90");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, 0.58 * r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = "#2B3340";
  ctx.lineWidth = Math.max(1, 0.1 * r);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * 2 * Math.PI + 0.3;
    ctx.beginPath();
    ctx.moveTo(x + 0.15 * r * Math.cos(a), y + 0.15 * r * Math.sin(a));
    ctx.lineTo(x + 0.52 * r * Math.cos(a), y + 0.52 * r * Math.sin(a));
    ctx.stroke();
  }
}

interface CarState {
  health: number;
  out: boolean;
  win: number;
  glass: number[];
}

/** One car, drawn from where its points are this frame. */
function drawCar(ctx: CanvasRenderingContext2D, bay: CarBay, motion: Motion, frame: number, v: View, state: CarState): void {
  const s = v.scale * v.zoom;
  const at = (i: number): Point => toPx(v, channelValue(motion, frame, "x", i), channelValue(motion, frame, "y", i));
  const body = hexToRgb(bay.color);
  const dark = hexToRgb(bay.dark);
  const outline = bay.outline.map(at);
  const [, floorPx] = toPx(v, 0, bay.floorY);
  ctx.globalCompositeOperation = "source-over";

  // shadow
  const xs = outline.map((p) => p[0]);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const shadow = ctx.createRadialGradient((left + right) / 2, floorPx, 0, (left + right) / 2, floorPx, (right - left) * 0.6);
  shadow.addColorStop(0, "rgba(0, 0, 0, 0.55)");
  shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse((left + right) / 2, floorPx, (right - left) * 0.6, 0.1 * s, 0, 0, 2 * Math.PI);
  ctx.fill();

  // wheels behind the body
  for (const wheel of bay.wheels) {
    const [wx, wy] = at(wheel.node);
    const size = channelValue(motion, frame, "scale", wheel.node);
    drawWheel(ctx, wx, wy, wheel.radius * s, Math.min(Math.max((1 - size) / 0.28, 0), 1), s, state.out);
  }

  // the body: the car's colour, darker low down and as it takes damage
  const wear = 1 - state.health;
  const top = mix(body, dark, 0.15 + 0.35 * wear + (state.out ? 0.3 : 0));
  const low = mix(dark, [8, 12, 20], 0.25 + (state.out ? 0.3 : 0));
  const ys = outline.map((p) => p[1]);
  const paint = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  paint.addColorStop(0, rgba(mix(top, [255, 255, 255], 0.18), 1));
  paint.addColorStop(0.45, rgba(top, 1));
  paint.addColorStop(1, rgba(low, 1));
  ctx.fillStyle = paint;
  ctx.beginPath();
  smoothRing(ctx, outline);
  ctx.fill();

  // windows
  bay.windows.forEach((ring, w) => {
    const pts = ring.map(at);
    const whole = (state.glass[w] ?? 1) > 0.5;
    ctx.beginPath();
    polyline(ctx, pts);
    ctx.closePath();
    if (whole) {
      const [cx, cy] = centroid(pts);
      const glass = ctx.createLinearGradient(cx - 0.4 * s, cy - 0.3 * s, cx + 0.4 * s, cy + 0.3 * s);
      glass.addColorStop(0, rgba(mix(ICE, [255, 255, 255], 0.4), 0.75));
      glass.addColorStop(0.5, rgba(ICE, 0.42));
      glass.addColorStop(1, rgba([40, 80, 120], 0.6));
      ctx.fillStyle = glass;
      ctx.fill();
      // cracks spread as the frame bends
      if (wear > 0.35) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = rgba([255, 255, 255], Math.min((wear - 0.35) * 1.6, 0.7));
        ctx.lineWidth = Math.max(1, 0.01 * s);
        for (let a = 0; a < 7; a++) {
          const angle = hash01(w, a, 41) * 2 * Math.PI;
          const reach = (0.15 + 0.4 * hash01(w, a, 42)) * s * Math.min((wear - 0.35) * 2.5, 1);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + reach * Math.cos(angle), cy + reach * Math.sin(angle));
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      ctx.fillStyle = "#070B12";
      ctx.fill();
      // what is left in the frame
      ctx.fillStyle = rgba(ICE, 0.3);
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k] as Point;
        const b = pts[(k + 1) % pts.length] as Point;
        const [cx, cy] = centroid(pts);
        const t = 0.25 + 0.2 * hash01(w, k, 43);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(a[0] + (cx - a[0]) * t, a[1] + (cy - a[1]) * t);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.strokeStyle = rgba(mix(dark, [6, 9, 15], 0.5), 1);
    ctx.lineWidth = 0.045 * s;
    ctx.lineJoin = "round";
    ctx.beginPath();
    polyline(ctx, pts);
    ctx.closePath();
    ctx.stroke();
  });

  // the middle pillar, the beltline and the doors
  ctx.strokeStyle = rgba(mix(dark, [6, 9, 15], 0.5), 1);
  ctx.lineWidth = 0.07 * s;
  ctx.beginPath();
  polyline(ctx, bay.bPillar.map(at));
  ctx.stroke();
  ctx.strokeStyle = rgba(mix(top, [255, 255, 255], 0.45), 0.5);
  ctx.lineWidth = Math.max(1, 0.02 * s);
  ctx.beginPath();
  polyline(ctx, bay.belt.map(at));
  ctx.stroke();
  ctx.strokeStyle = rgba(dark, 0.9);
  ctx.lineWidth = Math.max(1, 0.018 * s);
  for (const door of bay.doors) {
    ctx.beginPath();
    polyline(ctx, door.map(at));
    ctx.stroke();
  }

  // the skin's edge
  ctx.strokeStyle = rgba(mix(dark, [6, 9, 15], 0.4), 1);
  ctx.lineWidth = 0.03 * s;
  ctx.beginPath();
  smoothRing(ctx, outline);
  ctx.stroke();

  // lights, out once the car is
  ctx.globalCompositeOperation = "lighter";
  const lamps: [number[], Rgb][] = [
    [bay.frontLight, [255, 244, 214]],
    [bay.rearLight, [255, 60, 60]],
  ];
  for (const [nodes, rgb] of lamps) {
    const [lx, ly] = centroid(nodes.map(at));
    const on = state.out ? 0.12 : 1;
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, 0.28 * s);
    g.addColorStop(0, rgba(rgb, 0.9 * on));
    g.addColorStop(0.25, rgba(rgb, 0.35 * on));
    g.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(lx - 0.3 * s, ly - 0.3 * s, 0.6 * s, 0.6 * s);
  }
  if (state.win > 0.01) {
    const [cx, cy] = centroid(outline);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, (right - left) * 0.75);
    g.addColorStop(0, rgba(GOLD_RGB, 0.22 * state.win));
    g.addColorStop(1, rgba(GOLD_RGB, 0));
    ctx.fillStyle = g;
    ctx.fillRect(cx - s * 3, cy - s * 3, s * 6, s * 6);
  }
  ctx.globalCompositeOperation = "source-over";
}

/** A window's pieces after it bursts, on the shared slow-motion clock. */
function drawShards(ctx: CanvasRenderingContext2D, v: View, origin: Point, clock: number, salt: number, floorY: number): void {
  const s = v.scale * v.zoom;
  const fade = Math.max(0, 1 - clock / 1.6);
  if (fade <= 0) return;
  for (let k = 0; k < SHARDS; k++) {
    const vx = 2.4 * (hash01(k, salt, 51) - 0.5);
    const vy = -1.5 * hash01(k, salt, 52);
    let y = origin[1] + vy * clock + 0.5 * GRAVITY * clock * clock;
    y = Math.min(y, floorY - 0.03);
    const [px, py] = toPx(v, origin[0] + vx * clock, y);
    const size = (0.04 + 0.06 * hash01(k, salt, 53)) * s;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(hash01(k, salt, 54) * 6 + clock * 9 * (hash01(k, salt, 55) - 0.5));
    ctx.beginPath();
    ctx.moveTo(-size, -0.4 * size);
    ctx.lineTo(0.9 * size, -0.2 * size);
    ctx.lineTo(0.2 * size, 0.6 * size);
    ctx.closePath();
    ctx.fillStyle = rgba(ICE, 0.45 * fade);
    ctx.fill();
    ctx.strokeStyle = rgba([255, 255, 255], 0.9 * fade);
    ctx.lineWidth = Math.max(1, 0.01 * s);
    ctx.stroke();
    ctx.restore();
  }
}

function shardClock(scene: Motion, from: number, frame: number, fps: number): number {
  let t = 0;
  for (let f = from; f < frame; f++) t += (1 - (1 - SLOW) * channelValue(scene, f, "slow")) / fps;
  return t;
}

const Bays: React.FC<{ layout: CarSurvivalLayout; motion: Motion; scene: Motion }> = ({ layout, motion, scene }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for car survival");
    const value = (name: string, bay = 0) => channelValue(scene, frame, name, bay);
    const view = viewFor(layout, width, value("zoom"), value("shake"), frame);
    const s = view.scale * view.zoom;
    ctx.globalCompositeOperation = "source-over";
    drawBackground(ctx, width, height, view);

    const stage = Math.round(value("stage"));
    const ballRadius = layout.baseBallRadius * [1, 1.3, 1.65, 2.2][Math.min(stage, 3)]!;
    let loaded = 0;
    for (const f of layout.dropFrames) {
      if (frame >= f - LOAD_FRAMES && frame < f && frame < layout.rebuildFrame) loaded = (frame - (f - LOAD_FRAMES)) / LOAD_FRAMES;
    }
    const rewinding = frame >= layout.rebuildFrame;

    layout.bays.forEach((bay, k) => {
      const out = value("out", k) > 0.5;
      const win = value("win", k);
      const tint = win > 0.01 ? mix(CYAN, GOLD_RGB, win) : out ? HOT : CYAN;
      drawBay(ctx, bay, view, tint, Math.max(win, out ? 0.2 : 0), value("spout"), out || win > 0.01 ? 0 : loaded, ballRadius);
      drawCar(ctx, bay, motion, frame, view, {
        health: value("health", k),
        out,
        win,
        glass: [value("glass0", k), value("glass1", k)],
      });
      if (!rewinding) {
        bay.windowBreakFrames.forEach((f, w) => {
          if (f < 0 || frame < f || frame > f + 2 * fps) return;
          const ring = bay.windows[w] ?? [];
          const pts: Point[] = ring.map((i) => [channelValue(motion, f, "x", i), channelValue(motion, f, "y", i)]);
          drawShards(ctx, view, centroid(pts), shardClock(scene, f, frame, fps), k * 7 + w, bay.floorY);
        });
      }
      for (let i = bay.slotStart; i < bay.slotStart + bay.slotCount; i++) {
        if (channelValue(motion, frame, "state", i) < 0.5) continue;
        const scale = channelValue(motion, frame, "scale", i);
        const [x, y] = toPx(view, channelValue(motion, frame, "x", i), channelValue(motion, frame, "y", i));
        drawBall(ctx, x, y, layout.baseBallRadius * scale * s, channelValue(motion, frame, "roll", i));
      }
      if (out) {
        const c = bay.cell;
        const [lx, ty] = toPx(view, c.left, c.top);
        const [rx, by] = toPx(view, c.right, c.bottom);
        ctx.fillStyle = "rgba(20, 4, 8, 0.38)";
        ctx.beginPath();
        ctx.roundRect(lx, ty, rx - lx, by - ty, 0.12 * s);
        ctx.fill();
      }
    });

    // below the bays the frame falls away to dark, so the Shorts caption stays readable
    const bottom = Math.max(...layout.bays.map((b) => b.cell.bottom));
    const [, edge] = toPx(view, 0, bottom);
    const fade = ctx.createLinearGradient(0, edge + 0.01 * height, 0, edge + 0.1 * height);
    fade.addColorStop(0, "rgba(6, 10, 18, 0)");
    fade.addColorStop(1, "rgba(6, 10, 18, 0.85)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, edge, width, height);

    const slow = value("slow");
    if (slow > 0.01) {
      const vignette = ctx.createRadialGradient(width / 2, height * 0.5, height * 0.25, width / 2, height * 0.5, height * 0.75);
      vignette.addColorStop(0, "rgba(4, 7, 13, 0)");
      vignette.addColorStop(1, rgba([4, 7, 13], 0.6 * slow));
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    }
    const reveal = value("reveal");
    if (reveal > 0.001) {
      ctx.fillStyle = rgba([8, 13, 23], 0.5 * reveal);
      ctx.fillRect(0, 0, width, height);
    }
    const flash = value("flash");
    if (flash > 0.01) {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba([255, 255, 255], 0.28 * flash);
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
    }
  }, [frame, width, height, fps, layout, motion, scene]);

  return <canvas ref={canvasRef} width={width} height={height} style={{ position: "absolute", inset: 0 }} />;
};

export const CarSurvivalScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene, layout }) => {
  const fontsReady = useBrandFonts();
  if (result.generator.type !== "car-survival") throw new Error(`CarSurvivalScene cannot draw a ${result.generator.type} result`);
  checkChannels(motion, scene);
  const parsed = useMemo(() => {
    const check = CarSurvivalLayout.safeParse(layout);
    if (!check.success) throw new Error(`Car survival needs its layout.json: ${check.error.message}`);
    return check.data;
  }, [layout]);
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      {fontsReady ? (
        <>
          <Bays layout={parsed} motion={motion} scene={scene} />
          <CarOverlays layout={parsed} scene={scene} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
