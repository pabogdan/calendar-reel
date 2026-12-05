/**
 * Disk space for a render. Remotion keeps its bundle, browser profiles and extracted frames and sound in the system's
 * temporary folder; when that drive fills up mid-render, the errors it gives (a frame request timing out, "No such file
 * or directory", the compositor killed) do not say why.
 */
import { rmSync, statfsSync } from "node:fs";
import { parse } from "node:path";

/** Free space a render needs before it starts. */
export const MIN_FREE_BYTES = 2 * 1024 ** 3;

const GB = 1024 ** 3;

/** What to tell the owner when `free` bytes on `dir`'s drive is too little for a render; undefined when it is enough. */
export function spaceProblem(free: number, dir: string): string | undefined {
  if (free >= MIN_FREE_BYTES) return undefined;
  const drive = parse(dir).root || dir;
  return `Only ${(free / GB).toFixed(1)} GB free on ${drive}, where the render keeps its temporary files. ` +
    `Free at least ${MIN_FREE_BYTES / GB} GB and render again.`;
}

/** Throws spaceProblem's message for `dir`'s drive. */
export function checkSpace(dir: string): void {
  const { bavail, bsize } = statfsSync(dir);
  const problem = spaceProblem(bavail * bsize, dir);
  if (problem) throw new Error(problem);
}

/** Bundles the reel, renders with it, and deletes the bundle (about 40 MB) however the render ends. */
export async function withBundle<T>(bundle: () => Promise<string>, use: (serveUrl: string) => Promise<T>): Promise<T> {
  const serveUrl = await bundle();
  try {
    return await use(serveUrl);
  } finally {
    rmSync(serveUrl, { recursive: true, force: true });
  }
}
