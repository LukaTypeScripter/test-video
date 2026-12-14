import type React from "react";
import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { colors } from "../../brand/tokens.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import { Hud } from "./Hud.tsx";
import { CENTER_FROM_TOP, RING_WIDTH, ringRgb, SHARDS, shard, toPixel, TRAIL_FRAMES, type View, view } from "./layout.ts";

const CHANNELS = ["x", "y", "radius", "angle", "gap", "draw", "shatter", "glow"] as const;

function checkChannels(motion: Motion): void {
  for (const name of CHANNELS) {
    if (motion.channelIndex[name] === undefined) throw new Error(`escape-rings motion needs channel "${name}"`);
  }
}

function rgba([r, g, b]: [number, number, number], alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(alpha, 0), 1).toFixed(3)})`;
}

/** A stroke drawn three times, wide and faint to thin and bright, added together: a neon line. */
function neon(ctx: CanvasRenderingContext2D, path: () => void, rgb: [number, number, number], width: number, glow: number, alpha: number): void {
  const layers: [number, number][] = [
    [width * (5 + 4 * glow), 0.08 + 0.1 * glow],
    [width * 2.2, 0.28 + 0.2 * glow],
    [width, 0.95],
  ];
  for (const [w, a] of layers) {
    ctx.beginPath();
    path();
    ctx.lineWidth = w;
    ctx.strokeStyle = rgba(rgb, a * alpha);
    ctx.stroke();
  }
  // a white-hot core when struck
  if (glow > 0.05) {
    ctx.beginPath();
    path();
    ctx.lineWidth = width * 0.45;
    ctx.strokeStyle = rgba([245, 247, 255], Math.min(glow, 1) * 0.9 * alpha);
    ctx.stroke();
  }
}

function drawRings(ctx: CanvasRenderingContext2D, motion: Motion, frame: number, fps: number, v: View, zoom: number): void {
  const count = motion.objects - 1;
  const s = v.scale * zoom;
  const [cx, cy] = toPixel(v, zoom, 0, 0);
  for (let o = count; o >= 1; o--) {
    const rgb = ringRgb(o - 1, count);
    const radius = channelValue(motion, frame, "radius", o);
    const gap = channelValue(motion, frame, "gap", o);
    const draw = channelValue(motion, frame, "draw", o);
    const glow = channelValue(motion, frame, "glow", o);
    const angle = channelValue(motion, frame, "angle", o);
    if (draw > 0.001) {
      // World angles turn anticlockwise with y up; the canvas has y down, so angles flip sign.
      const from = angle + gap / 2;
      const sweep = (2 * Math.PI - gap) * draw;
      neon(ctx, () => ctx.arc(cx, cy, radius * s, -from, -(from + sweep), true), rgb, RING_WIDTH * s, glow, 1);
    }
    const age = channelValue(motion, frame, "shatter", o);
    if (age >= 0) {
      const brokeAt = channelValue(motion, Math.max(0, Math.round(frame - age * fps)), "angle", o);
      for (let k = 0; k < SHARDS; k++) {
        const piece = shard(o, k, radius, brokeAt, gap, age);
        const [px, py] = toPixel(v, zoom, piece.pivotX + piece.dx, piece.pivotY + piece.dy);
        const [ox, oy] = toPixel(v, zoom, piece.pivotX, piece.pivotY);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-piece.spin);
        ctx.translate(-ox, -oy);
        neon(ctx, () => ctx.arc(cx, cy, radius * s, -piece.start, -(piece.start + piece.sweep), true), rgb, RING_WIDTH * s, 0.6 * piece.alpha, piece.alpha);
        ctx.restore();
      }
    }
  }
}

function drawBall(ctx: CanvasRenderingContext2D, motion: Motion, frame: number, v: View, zoom: number): void {
  const s = v.scale * zoom;
  const radius = channelValue(motion, frame, "radius", 0);
  if (radius <= 0.001) return;
  const glow = channelValue(motion, frame, "glow", 0);
  // The trail: a streak through where the ball was over the last few frames, thinning and fading.
  const points: [number, number][] = [];
  for (let k = TRAIL_FRAMES; k >= 0; k--) {
    const past = frame - k;
    if (past < 0 || channelValue(motion, past, "radius", 0) <= 0.001) continue;
    points.push(toPixel(v, zoom, channelValue(motion, past, "x", 0), channelValue(motion, past, "y", 0)));
  }
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1] as [number, number];
    const [bx, by] = points[i] as [number, number];
    const fade = i / points.length;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineWidth = 2 * radius * s * (0.15 + 0.7 * fade);
    ctx.strokeStyle = rgba([0, 214, 201], 0.5 * fade * fade);
    ctx.stroke();
  }
  const [x, y] = toPixel(v, zoom, channelValue(motion, frame, "x", 0), channelValue(motion, frame, "y", 0));
  const halo = radius * s * (3.2 + 2.5 * glow);
  const gradient = ctx.createRadialGradient(x, y, radius * s * 0.6, x, y, halo);
  gradient.addColorStop(0, rgba([157, 235, 255], 0.55 + 0.35 * glow));
  gradient.addColorStop(1, rgba([0, 214, 201], 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, halo, 0, 2 * Math.PI);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, radius * s, 0, 2 * Math.PI);
  ctx.fillStyle = colors.white;
  ctx.fill();
}

const Rings: React.FC<{ motion: Motion; scene: Motion }> = ({ motion, scene }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for the rings");
    const v = view(width, height);
    const zoom = channelValue(scene, frame, "zoom");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = colors.midnight;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter"; // light adds up, like the glow of real neon
    ctx.lineCap = "round";
    drawRings(ctx, motion, frame, fps, v, zoom);
    drawBall(ctx, motion, frame, v, zoom);
    ctx.globalCompositeOperation = "source-over";
  }, [frame, width, height, fps, motion, scene]);
  return <canvas ref={canvasRef} width={width} height={height} style={{ position: "absolute", inset: 0 }} />;
};

/** A soft burst of light over the rings when one breaks; the last one flashes brightest. */
const Flash: React.FC<{ scene: Motion }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const flash = channelValue(scene, frame, "flash");
  if (flash <= 0.001) return null;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% ${CENTER_FROM_TOP * 100}%, ${colors.cyan} 0%, transparent 60%)`,
        opacity: 0.4 * flash,
        mixBlendMode: "screen",
        pointerEvents: "none",
      }}
    />
  );
};

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(ellipse 90% 70% at 50% ${CENTER_FROM_TOP * 100}%, transparent 55%, ${colors.midnight} 100%)`,
      opacity: 0.8,
      pointerEvents: "none",
    }}
  />
);

export const EscapeRingsScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene }) => {
  const params = result.generator;
  if (params.type !== "escape-rings") throw new Error(`EscapeRingsScene cannot draw a ${params.type} result`);
  checkChannels(motion);
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      <Rings motion={motion} scene={scene} />
      <Vignette />
      <Flash scene={scene} />
      <Hud scene={scene} rings={params.rings} />
    </AbsoluteFill>
  );
};
