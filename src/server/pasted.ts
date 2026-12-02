/** Where photos pasted or dropped onto squares are kept: a gitignored folder in the repo, one subfolder per workspace. */
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import type { Workspace } from "../shared/workspace";

export function pastedDir(repoRoot: string, ws: Workspace): string {
  return join(repoRoot, "pasted", createHash("sha1").update(resolve(ws.root)).digest("hex").slice(0, 12));
}

/** Pasted files are named `<day>-<hash><ext>`; the day is the square they were added to. */
export function pastedDay(fileName: string): string | undefined {
  return /^(\d{4}-\d{2}-\d{2})-[0-9a-f]+\.\w+$/.exec(fileName)?.[1];
}
