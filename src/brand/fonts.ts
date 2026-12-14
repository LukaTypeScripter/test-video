// The brand fonts, bundled from local files (@fontsource, SIL Open Font License 1.1): renders never
// fetch fonts from the network. Only the weights and the Latin subset the overlays use are loaded.
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-700.css";
import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import { fonts } from "./tokens.ts";

const FACES = [`500 64px "${fonts.mono}"`, `600 64px "${fonts.mono}"`, `500 64px "${fonts.headline}"`, `700 64px "${fonts.headline}"`];

/**
 * Holds the frame until the brand fonts have loaded, so no frame is drawn in a fallback font.
 * Returns whether they are ready: a canvas must wait for it, as it does not redraw on its own.
 */
export function useBrandFonts(): boolean {
  const [handle] = useState(() => delayRender("Loading brand fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(FACES.map((face) => document.fonts.load(face)))
      .then((loaded) => {
        const missing = FACES.filter((_, i) => (loaded[i] ?? []).length === 0);
        if (missing.length > 0) throw new Error(`Brand fonts did not load: ${missing.join(", ")}`);
        setReady(true);
        continueRender(handle);
      })
      .catch((error: unknown) => cancelRender(error instanceof Error ? error : new Error(String(error))));
  }, [handle]);
  return ready;
}
