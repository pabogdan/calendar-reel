/** Commands for the tools we start, run through node itself: no shell, so arguments arrive exactly as given on every OS. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

function binOf(pkg: string, name: string): string {
  const manifest = require.resolve(`${pkg}/package.json`);
  const { bin } = JSON.parse(readFileSync(manifest, "utf8")) as { bin: string | Record<string, string> };
  return join(dirname(manifest), typeof bin === "string" ? bin : bin[name]);
}

/** Remotion Studio on the reel. Its data URL comes from the composition's default props (port 5170). */
export function studioCommand(entry: string): [string, string[]] {
  return [process.execPath, [binOf("@remotion/cli", "remotion"), "studio", entry]];
}

export function viteBuildCommand(): [string, string[]] {
  return [process.execPath, [binOf("vite", "vite"), "build"]];
}

/** Whether the built picker (`built`, its index.html) is missing or older than any file under `sources`. */
export function pickerStale(built: string, sources: string[]): boolean {
  if (!existsSync(built)) return true;
  const at = statSync(built).mtimeMs;
  const newer = (dir: string): boolean => readdirSync(dir, { withFileTypes: true }).some((e) =>
    e.isDirectory() ? newer(join(dir, e.name)) : statSync(join(dir, e.name)).mtimeMs > at);
  return sources.some((dir) => existsSync(dir) && newer(dir));
}
