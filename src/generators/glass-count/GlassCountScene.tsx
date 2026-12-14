import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors } from "../../brand/tokens.ts";
import { GlassCountLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import { useFlags } from "../states-race/flags.ts";
import { hash01, hexToRgb, type Rgb, rgba } from "../states-race/geometry.ts";
import { type BallLook, drawMarble, neon } from "../states-race/StatesRaceScene.tsx";
import { GlassOverlays } from "./Overlays.tsx";

const CHANNELS = ["x", "y", "roll", "scale", "state", "glow"] as const;
const SCENE_CHANNELS = ["count", "strength", "title", "reveal", "flash", "shake", "zoom", "slow", "pane", "spout"] as const;
const BREAKER = 2;
/** Slow motion's speed, as the generator runs it: shards fall at the marbles' pace. */
const SLOW = 0.28;
const GRAVITY = 14;
const SHARDS = 34;
const CRACK_FLASH_FRAMES = 8;

const CYAN: Rgb = [0, 214, 201];
const ICE: Rgb = [157, 235, 255];
const HOT: Rgb = [255, 106, 84];
const GOLD_RGB: Rgb = [255, 209, 102];

function checkChannels(motion: Motion, scene: Motion): void {
  for (const name of CHANNELS) {
    if (motion.channelIndex[name] === undefined) throw new Error(`glass-count motion needs channel "${name}"`);
  }
  for (const name of SCENE_CHANNELS) {
    if (scene.channelIndex[name] === undefined) throw new Error(`glass-count scene needs channel "${name}"`);
  }
}

function mix(a: Rgb, b: Rgb, k: number): Rgb {
  const t = Math.min(Math.max(k, 0), 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

interface View {
  scale: number;
  zoom: number;
  focusX: number;
  focusY: number;
  shakeX: number;
  shakeY: number;
}

function toPx(v: View, x: number, y: number): [number, number] {
  const s = v.scale * v.zoom;
  return [v.focusX * v.scale + (x - v.focusX + v.shakeX) * s, v.focusY * v.scale + (y - v.focusY + v.shakeY) * s];
}

/** The glass's stress colour: calm ice while it is strong, hot as it gives. */
function stressColor(strength: number): Rgb {
  return strength > 0.5 ? mix(CYAN, ICE, (1 - strength) * 2) : mix(ICE, HOT, (0.5 - strength) * 2);
}

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number, v: View, tint: Rgb): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0B1426");
  sky.addColorStop(0.55, colors.midnight);
  sky.addColorStop(1, "#04070D");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = rgba(tint, 0.05);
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
  const glow = ctx.createRadialGradient(width / 2, height * 0.5, 0, width / 2, height * 0.5, height * 0.6);
  glow.addColorStop(0, rgba(tint, 0.1));
  glow.addColorStop(1, rgba(tint, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
}

/** The rail across the top and the carriage that lets the marbles go. */
function drawDropper(ctx: CanvasRenderingContext2D, layout: GlassCountLayout, v: View, spout: number, busy: number): void {
  const s = v.scale * v.zoom;
  const left = layout.walls[0];
  const right = layout.walls[1];
  if (!left || !right) return;
  const railY = layout.spoutY - 1.45 * layout.ballRadius;
  const [ax, ay] = toPx(v, left.ax, railY);
  const [bx] = toPx(v, right.ax, railY);
  neon(
    ctx,
    () => {
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, ay);
    },
    CYAN,
    0.05 * s,
    0.7,
  );
  const [cx, cy] = toPx(v, spout, railY);
  const w = 1.35 * layout.ballRadius * s;
  const h = 0.55 * layout.ballRadius * s;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#0E1B2E";
  ctx.beginPath();
  ctx.roundRect(cx - w, cy - h, 2 * w, 2 * h, h);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  neon(
    ctx,
    () => {
      ctx.roundRect(cx - w, cy - h, 2 * w, 2 * h, h);
    },
    mix(CYAN, GOLD_RGB, busy),
    0.045 * s,
    0.9,
    busy,
  );
}

function drawWalls(ctx: CanvasRenderingContext2D, layout: GlassCountLayout, v: View, tint: Rgb): void {
  const s = v.scale * v.zoom;
  for (const wall of layout.walls) {
    const [ax, ay] = toPx(v, wall.ax, wall.ay);
    const [bx, by] = toPx(v, wall.bx, wall.by);
    neon(
      ctx,
      () => {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      },
      tint,
      2 * wall.radius * s * 0.6,
      0.9,
    );
  }
}

interface Crack {
  frame: number;
  x: number;
  power: number;
  index: number;
}

/** One crack: fractures running out along the pane from where the hit landed. */
function drawCrack(ctx: CanvasRenderingContext2D, v: View, crack: Crack, paneY: number, half: number, left: number, right: number, age: number): void {
  const s = v.scale * v.zoom;
  const grow = Math.min(1, (age + 1) / 3);
  const arms = 2 + Math.round(4 * Math.min(1, crack.power * 8));
  const reach = (0.25 + 2.2 * Math.sqrt(Math.min(crack.power, 0.5))) * grow;
  ctx.lineCap = "round";
  for (let a = 0; a < arms; a++) {
    const dir = a % 2 === 0 ? 1 : -1;
    let x = crack.x;
    let y = paneY + (hash01(crack.index, a, 3) - 0.5) * half;
    const steps = 5;
    ctx.beginPath();
    let [px, py] = toPx(v, x, y);
    ctx.moveTo(px, py);
    for (let k = 1; k <= steps; k++) {
      x += (dir * reach * (0.6 + 0.8 * hash01(crack.index, a * 10 + k, 4))) / steps;
      y += (hash01(crack.index, a * 10 + k, 5) - 0.5) * 0.9 * half;
      y = Math.min(Math.max(y, paneY - 0.9 * half), paneY + 0.9 * half);
      x = Math.min(Math.max(x, left), right);
      [px, py] = toPx(v, x, y);
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = rgba([235, 250, 255], 0.55);
    ctx.lineWidth = Math.max(1, 0.012 * s);
    ctx.stroke();
  }
  // the chip where it hit
  const [hx, hy] = toPx(v, crack.x, paneY - 0.6 * half);
  ctx.fillStyle = rgba([235, 250, 255], 0.5);
  ctx.beginPath();
  ctx.arc(hx, hy, (0.03 + 0.08 * Math.min(crack.power * 8, 1)) * s, 0, 2 * Math.PI);
  ctx.fill();
  if (age < CRACK_FLASH_FRAMES) {
    ctx.globalCompositeOperation = "lighter";
    const k = 1 - age / CRACK_FLASH_FRAMES;
    const flash = ctx.createRadialGradient(hx, hy, 0, hx, hy, (0.5 + 1.2 * Math.min(crack.power * 8, 1)) * s);
    flash.addColorStop(0, rgba([255, 255, 255], 0.6 * k));
    flash.addColorStop(1, rgba([255, 255, 255], 0));
    ctx.fillStyle = flash;
    ctx.fillRect(hx - 2 * s, hy - 2 * s, 4 * s, 4 * s);
    ctx.globalCompositeOperation = "source-over";
  }
}

/** The glass floor: a thick, clear slab, lit along its top, cracked where marbles hit it. */
function drawPane(
  ctx: CanvasRenderingContext2D,
  layout: GlassCountLayout,
  v: View,
  frame: number,
  strength: number,
  shown: number,
  cracks: Crack[],
  mending: boolean,
): void {
  if (shown <= 0.001) return;
  const s = v.scale * v.zoom;
  const p = layout.pane;
  const half = p.radius;
  const mid = (p.ax + p.bx) / 2;
  // mending draws in from the middle out
  const reach = mending ? shown : 1;
  const left = mid - (mid - p.ax) * reach;
  const right = mid + (p.bx - mid) * reach;
  const [lx, ty] = toPx(v, left, p.ay - half);
  const [rx, by] = toPx(v, right, p.ay + half);
  const tint = stressColor(strength);
  // under strain the glass hums: a flicker in the last fifth of its strength
  const strain = strength < 0.2 && !mending ? 0.5 + 0.5 * Math.sin(frame * 1.7) : 0;
  ctx.globalCompositeOperation = "source-over";
  const body = ctx.createLinearGradient(0, ty, 0, by);
  body.addColorStop(0, rgba(mix(tint, [255, 255, 255], 0.5), 0.42 * shown));
  body.addColorStop(0.5, rgba(tint, 0.16 * shown));
  body.addColorStop(1, rgba(tint, 0.3 * shown));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(lx, ty, rx - lx, by - ty, 0.06 * s);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  // glints across the slab
  for (let k = 0; k < 5; k++) {
    const gx = left + (right - left) * ((k + 0.5) / 5 + 0.04 * Math.sin(k * 7.1));
    const [x0, y0] = toPx(v, gx - 0.12, p.ay + half * 0.8);
    const [x1, y1] = toPx(v, gx + 0.12, p.ay - half * 0.8);
    ctx.strokeStyle = rgba([255, 255, 255], 0.16 * shown);
    ctx.lineWidth = 0.05 * s;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  neon(
    ctx,
    () => {
      ctx.moveTo(lx, ty);
      ctx.lineTo(rx, ty);
    },
    tint,
    0.04 * s,
    shown * (0.85 + 0.15 * strain),
    0.4 + 0.6 * strain,
  );
  neon(
    ctx,
    () => {
      ctx.moveTo(lx, by);
      ctx.lineTo(rx, by);
    },
    tint,
    0.025 * s,
    0.5 * shown,
  );
  if (!mending) {
    // the glass frosts as it weakens
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = rgba([235, 250, 255], 0.14 * (1 - strength));
    ctx.fillRect(lx, ty, rx - lx, by - ty);
    for (const crack of cracks) {
      if (crack.frame > frame) break;
      drawCrack(ctx, v, crack, p.ay, half, p.ax + 0.05, p.bx - 0.05, frame - crack.frame);
    }
    ctx.globalCompositeOperation = "lighter";
  } else if (shown < 1) {
    // the mending edge: two sparks running out to the walls
    for (const x of [left, right]) {
      const [sx, sy] = toPx(v, x, p.ay);
      const spark = ctx.createRadialGradient(sx, sy, 0, sx, sy, 0.28 * s);
      spark.addColorStop(0, rgba([255, 255, 255], 0.9));
      spark.addColorStop(1, rgba(CYAN, 0));
      ctx.fillStyle = spark;
      ctx.fillRect(sx - s, sy - s, 2 * s, 2 * s);
    }
  }
}

/** The pane's pieces after it breaks, on the shared slow-motion clock: thrown down and out, spinning. */
function drawShards(ctx: CanvasRenderingContext2D, layout: GlassCountLayout, v: View, clock: number, origin: number, tint: Rgb, height: number): void {
  const s = v.scale * v.zoom;
  const p = layout.pane;
  const fade = Math.max(0, 1 - clock / 2.2);
  if (fade <= 0) return;
  ctx.globalCompositeOperation = "source-over";
  for (let k = 0; k < SHARDS; k++) {
    const along = (k + hash01(k, 1, 21)) / SHARDS;
    const x0 = p.ax + (p.bx - p.ax) * along;
    const y0 = p.ay + (hash01(k, 2, 21) - 0.5) * p.radius;
    const away = x0 - origin;
    const vx = 1.6 * Math.sign(away) * Math.min(Math.abs(away), 2.5) * (0.4 + 0.6 * hash01(k, 3, 21)) + 1.2 * (hash01(k, 4, 21) - 0.5);
    const vy = 1.5 * hash01(k, 5, 21) - 1.8 * Math.exp(-Math.abs(away));
    const [px, py] = toPx(v, x0 + vx * clock, y0 + vy * clock + 0.5 * GRAVITY * clock * clock);
    if (py > height + 0.5 * s) continue;
    const size = (0.12 + 0.16 * hash01(k, 6, 21)) * s;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(hash01(k, 7, 21) * 6 + clock * 8 * (hash01(k, 8, 21) - 0.5));
    ctx.beginPath();
    ctx.moveTo(-size, -0.4 * size);
    ctx.lineTo(0.9 * size, -0.25 * size);
    ctx.lineTo(0.3 * size, 0.5 * size);
    ctx.lineTo(-0.5 * size, 0.35 * size);
    ctx.closePath();
    ctx.fillStyle = rgba(mix(tint, [255, 255, 255], 0.3), 0.3 * fade);
    ctx.fill();
    ctx.strokeStyle = rgba([255, 255, 255], 0.9 * fade);
    ctx.lineWidth = Math.max(1, 0.02 * s);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalCompositeOperation = "lighter";
}

/** Seconds of shard flight since the break, slowed with the slow motion. */
function shardClock(scene: Motion, breakFrame: number, frame: number, fps: number): number {
  let t = 0;
  for (let f = breakFrame; f < frame; f++) t += (1 - (1 - SLOW) * channelValue(scene, f, "slow")) / fps;
  return t;
}

const Jar: React.FC<{ layout: GlassCountLayout; motion: Motion; scene: Motion; flags: Map<string, HTMLImageElement> }> = ({
  layout,
  motion,
  scene,
  flags,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const looks = useMemo<BallLook[]>(
    () => layout.entrants.map((e) => ({ body: hexToRgb(e.color), dark: hexToRgb(e.dark), code: e.code, flag: flags.get(e.code) ?? null })),
    [layout, flags],
  );
  const cracks = useMemo<Crack[]>(
    () =>
      layout.impactFrames
        .map((f, index) => ({ frame: f, x: layout.impactX[index] ?? 0, power: layout.impactPower[index] ?? 0, index }))
        .sort((a, b) => a.frame - b.frame),
    [layout],
  );

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for the glass count");
    const value = (name: string) => channelValue(scene, frame, name);
    const strength = value("strength");
    const slow = value("slow");
    const shake = 0.12 * value("shake");
    const view: View = {
      scale: width / layout.worldWidth,
      zoom: value("zoom"),
      focusX: (layout.pane.ax + layout.pane.bx) / 2,
      focusY: layout.spoutY - 1.45 * layout.ballRadius,
      shakeX: shake * Math.sin(frame * 2.7),
      shakeY: shake * Math.cos(frame * 3.4),
    };
    const s = view.scale * view.zoom;
    const broken = frame >= layout.breakFrame && frame < layout.mendFrame;
    const tint = broken ? HOT : stressColor(strength);
    ctx.globalCompositeOperation = "source-over";
    drawBackground(ctx, width, height, view, mix(CYAN, tint, 0.6));
    ctx.globalCompositeOperation = "lighter";

    // the dropper lights up while a marble waits in it
    let busy = 0;
    for (let e = 0; e < layout.entrants.length; e++) {
      const dropAt = layout.dropFrames[e] ?? -1;
      if (dropAt >= 0 && frame <= dropAt && frame >= dropAt - 0.25 * fps) busy = 1;
    }
    drawDropper(ctx, layout, view, value("spout"), busy);
    drawWalls(ctx, layout, view, mix(CYAN, tint, 0.35));
    const mending = frame >= layout.mendFrame;
    drawPane(ctx, layout, view, frame, strength, value("pane"), cracks, mending);
    if (broken) {
      const breaker = layout.impactX[layout.impactX.length - 1] ?? (layout.pane.ax + layout.pane.bx) / 2;
      drawShards(ctx, layout, view, shardClock(scene, layout.breakFrame, frame, fps), breaker, ICE, height);
    }

    // marbles, the one that breaks it drawn last and ringed in gold
    const r = layout.ballRadius;
    const order = layout.entrants.map((_, e) => e).sort((a, b) => (a === layout.breaker ? 1 : b === layout.breaker ? -1 : a - b));
    for (const e of order) {
      const scale = channelValue(motion, frame, "scale", e);
      if (scale <= 0.01) continue;
      const [x, y] = toPx(view, channelValue(motion, frame, "x", e), channelValue(motion, frame, "y", e));
      const radius = r * scale * s;
      const look = looks[e] as BallLook;
      drawMarble(ctx, look, x, y, radius, channelValue(motion, frame, "roll", e), channelValue(motion, frame, "glow", e), 0);
      if (channelValue(motion, frame, "state", e) === BREAKER && slow > 0.02) {
        ctx.globalCompositeOperation = "lighter";
        neon(
          ctx,
          () => {
            ctx.arc(x, y, 1.22 * radius, 0, 2 * Math.PI);
          },
          GOLD_RGB,
          0.05 * s,
          slow,
          slow,
        );
      }
    }
    ctx.globalCompositeOperation = "source-over";

    // below the glass the frame falls away to dark, so the Shorts caption stays readable
    const [, paneBottom] = toPx(view, 0, layout.pane.ay + layout.pane.radius);
    const fade = ctx.createLinearGradient(0, paneBottom + 0.02 * height, 0, paneBottom + 0.12 * height);
    fade.addColorStop(0, "rgba(6, 10, 18, 0)");
    fade.addColorStop(1, "rgba(6, 10, 18, 0.8)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, paneBottom + 0.02 * height, width, height);

    // slow motion closes in at the edges
    if (slow > 0.01) {
      const vignette = ctx.createRadialGradient(width / 2, height * 0.5, height * 0.25, width / 2, height * 0.5, height * 0.75);
      vignette.addColorStop(0, "rgba(4, 7, 13, 0)");
      vignette.addColorStop(1, rgba([4, 7, 13], 0.65 * slow));
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    }
    const reveal = value("reveal");
    if (reveal > 0.001) {
      ctx.fillStyle = rgba([8, 13, 23], 0.55 * reveal);
      ctx.fillRect(0, 0, width, height);
    }
    const flash = value("flash");
    if (flash > 0.01) {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba([255, 255, 255], 0.3 * flash);
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = "source-over";
  }, [frame, width, height, fps, layout, motion, scene, looks, cracks]);

  return <canvas ref={canvasRef} width={width} height={height} style={{ position: "absolute", inset: 0 }} />;
};

export const GlassCountScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene, layout }) => {
  const fontsReady = useBrandFonts();
  if (result.generator.type !== "glass-count") throw new Error(`GlassCountScene cannot draw a ${result.generator.type} result`);
  checkChannels(motion, scene);
  const parsed = useMemo(() => {
    const check = GlassCountLayout.safeParse(layout);
    if (!check.success) throw new Error(`The glass count needs its layout.json: ${check.error.message}`);
    return check.data;
  }, [layout]);
  const flags = useFlags(parsed.entrants.map((e) => e.code));
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      {fontsReady && flags ? (
        <>
          <Jar layout={parsed} motion={motion} scene={scene} flags={flags} />
          <GlassOverlays layout={parsed} scene={scene} flags={flags} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
