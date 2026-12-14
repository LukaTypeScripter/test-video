import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

// The 50 state flags, 640 px wide PNGs from flagcdn.com (Flagpedia), kept in public/flags so
// renders never fetch from the network.

export function flagUrl(code: string): string {
  return staticFile(`flags/us-${code.toLowerCase()}.png`);
}

/** Loads and decodes each state's flag once, holding the render until all are ready. */
export function useFlags(codes: readonly string[]): Map<string, HTMLImageElement> | null {
  const key = codes.join(",");
  const [handle] = useState(() => delayRender(`Loading flags ${key}`));
  const [flags, setFlags] = useState<Map<string, HTMLImageElement> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const list = key.split(",");
    Promise.all(
      list.map(async (code) => {
        const image = new Image();
        image.src = flagUrl(code);
        await image.decode().catch(() => {
          throw new Error(`Could not load the flag for ${code} from ${image.src}`);
        });
        return [code, image] as const;
      }),
    )
      .then((loaded) => {
        if (cancelled) return;
        setFlags(new Map(loaded));
        continueRender(handle);
      })
      .catch((error: unknown) => cancelRender(error instanceof Error ? error : new Error(String(error))));
    return () => {
      cancelled = true;
    };
  }, [key, handle]);

  return flags;
}

/** At most this much wider than tall is squeezed into the round marble; the rest is cropped. */
const MAX_SQUEEZE = 1.3;

/**
 * The part of the flag to draw into the marble's square, [sx, sy, sw, sh]: nearly the whole flag,
 * squeezed a little, so hoist emblems such as Texas's star stay on the marble.
 */
export function flagCrop(width: number, height: number): [number, number, number, number] {
  const sw = Math.min(width, height * MAX_SQUEEZE);
  const sh = Math.min(height, width * MAX_SQUEEZE);
  return [(width - sw) / 2, (height - sh) / 2, sw, sh];
}
