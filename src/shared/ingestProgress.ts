/**
 * How far `npm run ingest` is, written by it to ingest-progress.json in the workspace and read by the picker: it first
 * looks through the folders, then checks each new file's year, then copies the files from the reel's year.
 */
import { z } from "zod";

export const IngestProgress = z.object({
  phase: z.enum(["looking", "checking", "copying", "finished", "stopped"]),
  /** Photos and videos found in the folders so far. */
  found: z.number(),
  /** New files checked, or (while copying) files copied, of `total`. */
  done: z.number(),
  total: z.number(),
  added: z.number(),
  otherYear: z.number(),
  /** While copying: how much copying there is in all and how much is done, a video counted by its seconds. */
  work: z.number().optional(),
  workDone: z.number().optional(),
  startedAt: z.string(),
  /** When the current phase began, for the time left. */
  phaseSince: z.string().optional(),
  /** The phase that was under way when the run finished or stopped. */
  stoppedIn: z.enum(["looking", "checking", "copying"]).optional(),
  updatedAt: z.string(),
});
export type IngestProgress = z.infer<typeof IngestProgress>;

/** A run that has said nothing for this long while not finished has died (closed window, crash, sleep). */
export const STALE_MS = 60_000;

export const running = (p: IngestProgress) => p.phase === "looking" || p.phase === "checking" || p.phase === "copying";

export const isStale = (p: IngestProgress, now: number) => running(p) && now - Date.parse(p.updatedAt) > STALE_MS;

/** How far through the current phase, from 0 to 1: copying goes by seconds of video, checking by files. */
export function fraction(p: IngestProgress): number {
  if (p.phase === "copying" && p.work) return Math.min(1, (p.workDone ?? 0) / p.work);
  return p.total ? Math.min(1, p.done / p.total) : 0;
}

/** About how long the current phase has left, from its pace so far; undefined until there is a pace to go by. */
export function timeLeft(p: IngestProgress, now: number): string | undefined {
  if ((p.phase !== "checking" && p.phase !== "copying") || !p.phaseSince || p.done < 5 || p.done >= p.total) return undefined;
  const part = fraction(p);
  if (part <= 0) return undefined;
  const seconds = ((1 - part) * (now - Date.parse(p.phaseSince))) / part / 1000;
  const then = p.phase === "checking" ? ", then copying" : "";
  if (seconds < 90) return `about a minute left${then}`;
  if (seconds < 90 * 60) return `about ${Math.round(seconds / 60)} min left${then}`;
  return `about ${(seconds / 3600).toFixed(1)} h left${then}`;
}

const n = (x: number) => x.toLocaleString("en-US");

/** Where a run is, in a few words: "checking 120 of 4,000 new files". */
export function whereAt(p: Pick<IngestProgress, "done" | "total" | "found">, phase: IngestProgress["stoppedIn"]): string {
  if (phase === "copying") return `copying ${n(p.done)} of ${n(p.total)} files from this year`;
  if (phase === "checking") return `checking ${n(p.done)} of ${n(p.total)} new files`;
  return `looking through the folders (${n(p.found)} found)`;
}

/** One line for the terminal or the picker. */
export function describe(p: IngestProgress, now: number): string {
  const counts = `${n(p.added)} added, ${n(p.otherYear)} from other years`;
  if (p.phase === "looking") return `Looking through the folders: ${n(p.found)} photos and videos so far`;
  if (p.phase === "finished") return `Import finished: ${counts}`;
  if (p.phase === "stopped") return `Import stopped while ${whereAt(p, p.stoppedIn)}: ${counts}`;
  const left = timeLeft(p, now);
  const what = p.phase === "checking" ? "Checking the year of" : "Copying";
  const files = p.phase === "checking" ? "new files" : "files from this year";
  return `${what} ${n(p.done)} of ${n(p.total)} ${files} (${Math.floor(fraction(p) * 100)}%): ${counts}${left ? ` · ${left}` : ""}`;
}
