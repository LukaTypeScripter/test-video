import { GeneratorResult } from "../domain/contracts/generator.ts";

/** Fetches a generator's result.json and validates it against the contract. */
export async function loadResult(url: string, signal?: AbortSignal): Promise<GeneratorResult> {
  if (!url) {
    throw new Error(
      "No resultUrl. Start Remotion Studio with `npm run studio -- shorts/<id>-<slug>` so props point at a generated Short.",
    );
  }
  const response = await fetch(url, signal ? { signal } : {});
  if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
  const parsed = GeneratorResult.safeParse(await response.json());
  if (!parsed.success) throw new Error(`${url} does not match the GeneratorResult contract: ${parsed.error.message}`);
  return parsed.data;
}

/** Resolves a file named in result.json relative to the result's own URL. */
export function siblingUrl(resultUrl: string, fileName: string): string {
  return new URL(fileName, resultUrl).toString();
}
