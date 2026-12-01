/** The private workspace folder: where it is, and reading and writing its JSON files. */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { z } from "zod";

export type Workspace = { root: string };

const LOCAL = "reel.local.json";

/** The workspace named by REEL_WORKSPACE, else by reel.local.json in the repo. */
export function findWorkspace(repoRoot: string): Workspace {
  if (process.env.REEL_WORKSPACE) return { root: resolve(process.env.REEL_WORKSPACE) };
  const file = join(repoRoot, LOCAL);
  if (!existsSync(file)) {
    throw new Error(`No workspace set. Create ${LOCAL} in ${repoRoot} with {"workspace": "<folder>"}, or set REEL_WORKSPACE.`);
  }
  const { workspace } = JSON.parse(readFileSync(file, "utf8")) as { workspace?: string };
  if (!workspace) throw new Error(`${LOCAL} has no "workspace" entry.`);
  return { root: resolve(repoRoot, workspace) };
}

export function readJson<S extends z.ZodTypeAny>(ws: Workspace, name: string, schema: S, fallback?: z.infer<S>): z.infer<S> {
  const file = join(ws.root, name);
  if (!existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${name} is missing from the workspace ${ws.root}`);
  }
  const parsed = schema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new Error(`${name} is not valid: ${parsed.error.message}`);
  return parsed.data;
}

/** Serialise first, then write a temporary file and rename it over the old one. */
export function writeJsonAtomic(ws: Workspace, name: string, value: unknown): void {
  const text = JSON.stringify(value, null, 2) + "\n";
  const file = join(ws.root, name);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text, "utf8");
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}
