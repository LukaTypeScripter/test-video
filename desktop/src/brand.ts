// The engine's brand tokens (src/brand/tokens.ts, spec §2.3) are the single place to change brand
// colours and type; the stylesheet reads them as CSS variables set here.
import { colors, fonts } from "@engine/brand/tokens.ts";

const cssName = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export function applyBrand(root: HTMLElement = document.documentElement): void {
  for (const [key, value] of Object.entries(colors)) root.style.setProperty(`--${cssName(key)}`, value);
  root.style.setProperty("--font-headline", `"${fonts.headline}", "${fonts.body}", system-ui, sans-serif`);
  root.style.setProperty("--font-body", `"${fonts.body}", system-ui, sans-serif`);
  root.style.setProperty("--font-mono", `"${fonts.mono}", ui-monospace, Consolas, monospace`);
}
