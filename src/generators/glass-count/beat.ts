/** The question's pulse, about every 0.7 s at 30 fps. */
const BEAT_FRAMES = 21;

/** The pulse's 0..1 value at a frame. A whole number of beats fits the Short, so the loop seam does not jump. */
export function titleBeat(frame: number, durationInFrames: number): number {
  const period = durationInFrames / Math.max(1, Math.round(durationInFrames / BEAT_FRAMES));
  return Math.sin((Math.PI * frame) / period) ** 2;
}
