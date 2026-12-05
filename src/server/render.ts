/** Renders the reel with Remotion. The composition fetches its data from the running server. */
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, selectComposition } from "@remotion/renderer";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RenderFn } from "./app";
import { checkSpace, withBundle } from "./space";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ENTRY = join(REPO, "src", "reel", "index.ts");

export const renderReel: RenderFn = async ({ dataUrl, outFile, onProgress, signal }) => {
  checkSpace(tmpdir());
  return withBundle(() => bundle({ entryPoint: ENTRY }), async (serveUrl) => {
    signal?.throwIfAborted();
    const inputProps = { dataUrl };
    const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
    signal?.throwIfAborted();
    // Cancelling stops Remotion's browsers and encoder at once.
    const { cancelSignal, cancel } = makeCancelSignal();
    signal?.addEventListener("abort", () => cancel(), { once: true });
    await renderMedia({
      cancelSignal,
      composition,
      serveUrl,
      codec: "h264",
      muted: false,   // the opening's and dives' own sound (see src/shared/sound.ts)
      outputLocation: outFile,
      inputProps,
      onProgress: ({ progress }) => onProgress(progress),
    });
    return outFile;
  });
};
