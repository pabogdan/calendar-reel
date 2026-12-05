/** npm run ingest: read new media in the workspace's folders and make proxies. */
import { existsSync } from "node:fs";
import { pastedDir } from "../server/pasted";
import { describe, type IngestProgress } from "../shared/ingestProgress";
import { findWorkspace, writeJsonAtomic } from "../shared/workspace";
import { runIngest, type IngestStep } from "./run";

/** The picker reads this file to show the import's progress. */
const PROGRESS_FILE = "ingest-progress.json";
const WRITE_EVERY_MS = 1000;
const PRINT_EVERY_MS = 5000;

const ws = findWorkspace(process.cwd());
console.log(`Ingesting into ${ws.root}`);
// Ctrl+C once: finish the files in progress, save, and stop. Twice: stop at once.
const stop = new AbortController();
process.on("SIGINT", () => {
  if (stop.signal.aborted) process.exit(130);
  console.log("Stopping after the files in progress (Ctrl+C again to stop at once)...");
  stop.abort();
});

const startedAt = new Date().toISOString();
let phaseSince: string | undefined;
let last: IngestStep = { phase: "looking", found: 0, done: 0, total: 0, added: 0, otherYear: 0 };
let written = 0;
let printed = 0;
const progress = (phase: IngestProgress["phase"]): IngestProgress =>
  ({
    ...last, phase, startedAt, ...(phaseSince ? { phaseSince } : {}),
    ...(phase === "finished" || phase === "stopped" ? { stoppedIn: last.phase } : {}), updatedAt: new Date().toISOString(),
  });
const write = (p: IngestProgress) => {
  try {
    writeJsonAtomic(ws, PROGRESS_FILE, p);
  } catch {
    // The picker only misses an update; the import goes on.
  }
};
write(progress("looking"));

const pasted = pastedDir(process.cwd(), ws);
const report = await runIngest(ws, {
  signal: stop.signal,
  extraFolders: existsSync(pasted) ? [pasted] : [],
  log: (line) => {
    if (line.startsWith("skipped")) console.log(line);
  },
  onProgress: (step) => {
    const changed = step.phase !== last.phase;
    if (changed) phaseSince = new Date().toISOString();
    last = step;
    const now = Date.now();
    if (changed || now - written >= WRITE_EVERY_MS) (written = now), write(progress(step.phase));
    if (changed || now - printed >= PRINT_EVERY_MS) (printed = now), console.log(describe(progress(step.phase), now));
  },
});
write(progress(stop.signal.aborted ? "stopped" : "finished"));
console.log(`Added ${report.added}, kept ${report.kept}, skipped ${report.skipped.length}; ${report.otherYear} from other years left out.`);
for (const s of report.skipped.filter((s) => s.reason !== "unsupported type")) console.log(`  ${s.path}: ${s.reason}`);
const unsupported = report.skipped.filter((s) => s.reason === "unsupported type").length;
if (unsupported) console.log(`  ${unsupported} files of other types (RAW, text, ...) were ignored.`);
