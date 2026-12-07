/**
 * npm run instagram -- <unpacked download folder> [--workspace <folder>] [--year 2026] [--timezone Europe/Amsterdam] [--moments]
 *
 * Makes or tops up a reel workspace from an Instagram data download (JSON format). Prints only counts and what is left
 * for the person to do; it never prints captions, messages or anything else from the download.
 */
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, type IngestProgress } from "../shared/ingestProgress";
import { findWorkspace, type Workspace } from "../shared/workspace";
import { importInstagram } from "./run";

const USAGE = "Usage: npm run instagram -- <unpacked download folder> [--workspace <folder>] [--year 2026] [--timezone Europe/Amsterdam] [--moments]";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const moments = args.includes("--moments");
if (moments) args.splice(args.indexOf("--moments"), 1);
const workspace = flag("workspace");
const year = flag("year");
const timezone = flag("timezone");
const download = args[0];
if (!download || args.length > 1) {
  console.error(USAGE);
  process.exit(2);
}

let ws: Workspace;
if (workspace) {
  ws = { root: resolve(workspace) };
  const local = join(process.cwd(), "reel.local.json");
  if (!existsSync(local) && !process.env.REEL_WORKSPACE) {
    writeFileSync(local, JSON.stringify({ workspace: ws.root }, null, 2) + "\n");
    console.log(`Wrote reel.local.json: this repo now uses ${ws.root}`);
  }
} else ws = findWorkspace(process.cwd());

console.log(`Importing ${resolve(download)} into ${ws.root}`);
let printed = 0;
const startedAt = new Date().toISOString();
try {
  const report = await importInstagram(resolve(download), ws, {
    year: year ? Number(year) : undefined,
    timezone,
    moments,
    log: (line) => { if (!line.startsWith("added")) console.log(line); },
    onProgress: (step) => {
      const now = Date.now();
      if (now - printed < 5000) return;
      printed = now;
      const p: IngestProgress = { ...step, startedAt, updatedAt: new Date(now).toISOString() };
      console.log(describe(p, now));
    },
  });
  const { ingest } = report;
  console.log(`Read ${ingest.added} new files, kept ${ingest.kept}, skipped ${ingest.skipped.length}.`);
  console.log(report.opening ? `Opening and ${report.dives} dives chosen from what reached the most people (where none were chosen before).` : "No clip on an event's night to open on.");
  console.log("Next: npm run picker");
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
