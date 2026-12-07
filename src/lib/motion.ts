import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import type { MotionManifest } from "../domain/contracts/generator.ts";

/** Read access to baked motion data laid out as [frames][objects][channels]. */
export interface Motion {
  readonly frames: number;
  readonly objects: number;
  readonly channels: number;
  readonly channelIndex: Readonly<Record<string, number>>;
  /** Index of the first channel value of `object` at `frame` in `data`. */
  offset(frame: number, object: number): number;
  readonly data: Float32Array;
}

function createMotion(data: Float32Array, manifest: MotionManifest): Motion {
  const channels = manifest.channels.length;
  const channelIndex: Record<string, number> = {};
  manifest.channels.forEach((name, i) => {
    channelIndex[name] = i;
  });
  return {
    frames: manifest.frames,
    objects: manifest.objects,
    channels,
    channelIndex,
    data,
    offset: (frame, object) => (frame * manifest.objects + object) * channels,
  };
}

/** Loads motion.bin once and holds the render until it is ready. */
export function useMotion(url: string, manifest: MotionManifest): Motion | null {
  const [handle] = useState(() => delayRender(`Loading motion data ${url}`));
  const [motion, setMotion] = useState<Motion | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then((buffer) => {
        const expected = manifest.frames * manifest.objects * manifest.channels.length;
        const data = new Float32Array(buffer);
        if (data.length !== expected) {
          throw new Error(`${url} holds ${data.length} values, expected ${expected}`);
        }
        if (!cancelled) {
          setMotion(createMotion(data, manifest));
          continueRender(handle);
        }
      })
      .catch((error: unknown) => cancelRender(error instanceof Error ? error : new Error(String(error))));
    return () => {
      cancelled = true;
    };
  }, [url, manifest, handle]);

  return motion;
}
