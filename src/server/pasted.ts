/** Where photos pasted or dropped onto squares are kept: a gitignored folder in the repo, one subfolder per workspace. */
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Workspace } from "../shared/workspace";

/** One spelling per folder (drive letter and case as on disk), so every process gives a pasted file the same path and id. */
const canonical = (path: string) => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};

export function pastedDir(repoRoot: string, ws: Workspace): string {
  return join(canonical(repoRoot), "pasted", createHash("sha1").update(canonical(ws.root)).digest("hex").slice(0, 12));
}

/** Pasted files are named `<day>-<hash><ext>`; the day is the square they were added to. */
export function pastedDay(fileName: string): string | undefined {
  return /^(\d{4}-\d{2}-\d{2})-[0-9a-f]+\.\w+$/.exec(fileName)?.[1];
}
