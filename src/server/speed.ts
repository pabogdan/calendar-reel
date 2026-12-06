/**
 * How a render runs fast. Chrome draws the 3D calendar on the graphics card (ANGLE) instead of the processor, and
 * Remotion's frame extractor decodes the squares' clips on four threads instead of two: together about twice as fast,
 * with the same picture. `gpu: false` in the config draws on the processor, for a machine whose graphics card fails.
 */
export function renderSpeed(gpu: boolean) {
  return { chromiumOptions: gpu ? { gl: "angle" as const } : {}, offthreadVideoThreads: 4 };
}

/**
 * Runs `attempt` with the GPU, and once more on the processor if it fails before its first frame (a graphics card Chrome
 * cannot use fails at once). `started`: call when the first frame is made; a failure after that is not the GPU's.
 */
export async function withGpuFallback<T>(gpu: boolean, attempt: (gpu: boolean, started: () => void) => Promise<T>,
  signal?: AbortSignal): Promise<T> {
  let began = false;
  try {
    return await attempt(gpu, () => (began = true));
  } catch (e) {
    if (!gpu || began || signal?.aborted) throw e;
    return attempt(false, () => {});
  }
}
