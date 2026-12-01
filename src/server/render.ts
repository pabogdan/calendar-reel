/** Renders the reel with Remotion. The composition fetches its data from the running server. */
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RenderFn } from "./app";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ENTRY = join(REPO, "src", "reel", "index.ts");

export const renderReel: RenderFn = async ({ dataUrl, outFile, onProgress }) => {
  const serveUrl = await bundle({ entryPoint: ENTRY });
  const inputProps = { dataUrl };
  const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    muted: true,
    outputLocation: outFile,
    inputProps,
    onProgress: ({ progress }) => onProgress(progress),
  });
  return outFile;
};
