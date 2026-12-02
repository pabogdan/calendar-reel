/** Files under a media folder, leaving out folders marked with a .reelignore file and folders named to skip. */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Put an (empty) file with this name in a folder to keep it and everything under it out of the reel. */
export const IGNORE_FILE = ".reelignore";

const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** `skip`: folders never read, such as the workspace itself (its copies and renders are not footage). */
export function* walkMedia(dir: string, skip: string[] = []): Generator<string> {
  const skipped = new Set(skip.map(norm));
  function* walk(d: string): Generator<string> {
    if (skipped.has(norm(d)) || existsSync(join(d, IGNORE_FILE))) return;
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) yield* walk(path);
      else if (entry.isFile() && entry.name !== IGNORE_FILE) yield path;
    }
  }
  yield* walk(dir);
}
