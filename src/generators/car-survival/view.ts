import type { CarSurvivalLayout } from "../../domain/contracts/generator.ts";

/** World units to pixels: the bays fill the frame's width, with a camera zoom and shake about their middle. */
export interface View {
  scale: number;
  zoom: number;
  focusX: number;
  focusY: number;
  shakeX: number;
  shakeY: number;
}

export function toPx(v: View, x: number, y: number): [number, number] {
  const s = v.scale * v.zoom;
  return [v.focusX * v.scale + (x - v.focusX + v.shakeX) * s, v.focusY * v.scale + (y - v.focusY + v.shakeY) * s];
}

export function viewFor(layout: CarSurvivalLayout, width: number, zoom: number, shake: number, frame: number): View {
  const cells = layout.bays.map((b) => b.cell);
  const left = Math.min(...cells.map((c) => c.left));
  const right = Math.max(...cells.map((c) => c.right));
  const top = Math.min(...cells.map((c) => c.top));
  const bottom = Math.max(...cells.map((c) => c.bottom));
  const amount = 0.1 * shake;
  return {
    scale: width / layout.worldWidth,
    zoom,
    focusX: (left + right) / 2,
    focusY: (top + bottom) / 2,
    shakeX: amount * Math.sin(frame * 2.7),
    shakeY: amount * Math.cos(frame * 3.4),
  };
}
