/**
 * Approximate zones where the YouTube Shorts player draws its interface over a 9:16 video: the
 * title and caption at the bottom, the action buttons down the right. Shares of the frame, so the
 * composition's preview guide and the desktop app's review overlay draw the same zones.
 */
export interface SafeAreaZone {
  name: string;
  /** Each edge as a share of the frame's width (left, right) or height (top, bottom). */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const SHORTS_UI_ZONES: readonly SafeAreaZone[] = [
  { name: "title and caption", left: 0, right: 0, top: 0.8, bottom: 0 },
  { name: "action buttons", left: 0.87, right: 0, top: 0.45, bottom: 0.2 },
];
