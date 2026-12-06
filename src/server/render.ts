/** Renders the reel with Remotion. The composition fetches its data from the running server. */
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RenderFn, StillFn } from "./app";
import type { ReelProps } from "../reel/Reel";
import { checkSpace, withBundle } from "./space";
import { renderSpeed, withGpuFallback } from "./speed";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ENTRY = join(REPO, "src", "reel", "index.ts");

/** Whether the config lets the render draw on the graphics card (the composition's props carry the reel's data). */
const gpuOf = (props: Record<string, unknown>) => (props as ReelProps).data?.config.gpu !== false;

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
    await withGpuFallback(gpuOf(composition.props), (gpu, started) => renderMedia({
      cancelSignal,
      composition,
      serveUrl,
      codec: "h264",
      muted: false,   // the opening's and dives' own sound (see src/shared/sound.ts)
      outputLocation: outFile,
      inputProps,
      ...renderSpeed(gpu),
      onProgress: ({ progress, renderedFrames }) => (renderedFrames > 0 && started(), onProgress(progress)),
    }), signal);
    return outFile;
  });
};

/**
 * Previews are asked for again and again while the owner tries things, so their bundle is made once per server and
 * deleted when the server stops. (The reel's code does not change while the server runs.)
 */
let stillBundle: Promise<string> | undefined;

export const renderReelStill: StillFn = async ({ dataUrl, frame, outFile }) => {
  checkSpace(tmpdir());
  if (!stillBundle) {
    stillBundle = bundle({ entryPoint: ENTRY });
    stillBundle.then((dir) => {
      const remove = () => rmSync(dir, { recursive: true, force: true });
      process.once("exit", remove);
      // Ctrl+C ends the server without "exit" unless the signal is handled.
      for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => (remove(), process.exit(130)));
    }, () => (stillBundle = undefined));
  }
  const serveUrl = await stillBundle;
  const inputProps = { dataUrl };
  const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
  await withGpuFallback(gpuOf(composition.props), (gpu) => renderStill({ composition, serveUrl, inputProps, output: outFile,
    imageFormat: "png", frame: frame === "last" ? composition.durationInFrames - 1 : frame, ...renderSpeed(gpu) }));
};
