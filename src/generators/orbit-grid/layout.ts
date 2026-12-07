export const FOV_DEGREES = 40;
/** Outer ring radius as a share of the frame's half-width (portrait) or half-height (landscape). 1 / 1.35 keeps the rings clear of the right-side Shorts buttons. */
export const FIT_MARGIN = 1.35;

/** Camera distance that fits the outer ring into the frame, whatever maxRadius is. */
export function cameraDistance(maxRadius: number, width: number, height: number): number {
  const halfFov = (FOV_DEGREES * Math.PI) / 360;
  return (maxRadius * FIT_MARGIN) / (Math.tan(halfFov) * Math.min(width / height, 1));
}

/** Share of the frame's width the outer ring spans when seen from cameraDistance. */
export function ringWidthShare(width: number, height: number): number {
  const aspect = width / height;
  return Math.min(aspect, 1) / (FIT_MARGIN * aspect);
}
