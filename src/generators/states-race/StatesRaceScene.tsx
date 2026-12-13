import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useBrandFonts } from "../../brand/fonts.ts";
import { colors, fonts } from "../../brand/tokens.ts";
import { type RaceLeg, StatesRaceLayout } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import {
  bounds,
  type Camera,
  camera,
  flashAt,
  GOLD,
  hash01,
  hexToRgb,
  legColor,
  pegHits,
  type Rgb,
  rgba,
  shade,
  toPixel,
} from "./geometry.ts";
import { flagCrop, useFlags } from "./flags.ts";
import { Overlays } from "./Overlays.tsx";

const CHANNELS = ["x", "y", "roll", "scale", "state", "glow", "place"] as const;
const SCENE_CHANNELS = ["leg", "build", "gate", "clock", "qualified", "title", "results", "banner", "zoom", "flash", "shake"] as const;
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
function neon(ctx: CanvasRenderingContext2D, path: () => void, rgb: Rgb, width: number, alpha: number, hot = 0): void {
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
  hits: Map<number, number[]>,
  cam: Camera,
  frame: number,
  build: number,
  gate: number,
  clock: number,
  finishFlash: number,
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
    const flash = flashAt(hits.get(i), frame);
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

interface BallLook {
  body: Rgb;
  dark: Rgb;
  code: string;
  flag: HTMLImageElement | null;
}

/** A glossy marble wrapped in its state's flag, turning as it rolls, lit from the top left. */
function drawMarble(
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
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const looks = useMemo<BallLook[]>(
    () => layout.entrants.map((e) => ({ body: hexToRgb(e.color), dark: hexToRgb(e.dark), code: e.code, flag: flags.get(e.code) ?? null })),
    [layout, flags],
  );
  const hits = useMemo(() => layout.legs.map(pegHits), [layout]);

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for the race");
    const value = (name: string) => channelValue(scene, frame, name);
    const legIndex = Math.round(value("leg"));
    const leg = layout.legs[legIndex] as RaceLeg;
    const cam = camera(layout, width, value("zoom"), value("shake"), frame);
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
    drawCourse(ctx, leg, hits[legIndex] ?? new Map(), cam, frame, value("build"), value("gate"), value("clock"), finishFlash);

    const banner = value("banner");
    if (banner > 0.001) {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = rgba([8, 13, 23], 0.62 * banner);
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
    }
    const s = cam.scale * cam.zoom;
    const r = layout.ballRadius;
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
      // a short streak behind fast marbles
      if (state === 0 && scale > 0.9) {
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
        px = x * cam.scale;
        py = y * cam.scale;
        drawRays(ctx, px, py, r * cam.scale * scale, frame, Math.min(1, (scale - 1.5) / 1.5));
      } else {
        [px, py] = toPixel(cam, x, y);
      }
      const radius = r * (onStage ? cam.scale : s) * scale;
      const knocked = state === OUT ? 1 : 0;
      drawMarble(ctx, look, px, py, radius, channelValue(motion, frame, "roll", e), channelValue(motion, frame, "glow", e), knocked);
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
  }, [frame, width, height, layout, motion, scene, looks, hits]);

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
