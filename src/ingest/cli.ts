/** npm run ingest: read new media in the workspace's folders and make proxies. */
import { existsSync } from "node:fs";
import { pastedDir } from "../server/pasted";
import { findWorkspace } from "../shared/workspace";
import { runIngest } from "./run";

const ws = findWorkspace(process.cwd());
console.log(`Ingesting into ${ws.root}`);
let n = 0;
// Ctrl+C once: finish the files in progress, save, and stop. Twice: stop at once.
const stop = new AbortController();
process.on("SIGINT", () => {
  if (stop.signal.aborted) process.exit(130);
  console.log("Stopping after the files in progress (Ctrl+C again to stop at once)...");
  stop.abort();
});
const pasted = pastedDir(process.cwd(), ws);
const report = await runIngest(ws, {
  signal: stop.signal,
  extraFolders: existsSync(pasted) ? [pasted] : [],
  log: (line) => {
    if (line.startsWith("skipped")) console.log(line);
    else if (++n % 10 === 0) console.log(`${n} files done`);
  },
});
console.log(`Added ${report.added}, kept ${report.kept}, skipped ${report.skipped.length}; ${report.otherYear} from other years left out.`);
for (const s of report.skipped.filter((s) => s.reason !== "unsupported type")) console.log(`  ${s.path}: ${s.reason}`);
const unsupported = report.skipped.filter((s) => s.reason === "unsupported type").length;
if (unsupported) console.log(`  ${unsupported} files of other types (RAW, text, ...) were ignored.`);
