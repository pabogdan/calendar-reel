/**
 * How far `npm run ingest` is, written by it to ingest-progress.json in the workspace and read by the picker: it first
 * looks through the folders, then reads the files it has not seen before.
 */
import { z } from "zod";

export const IngestProgress = z.object({
  phase: z.enum(["looking", "reading", "finished", "stopped"]),
  /** Photos and videos found in the folders so far. */
  found: z.number(),
  /** New files read, of `total` to read. */
  done: z.number(),
  total: z.number(),
  added: z.number(),
  otherYear: z.number(),
  startedAt: z.string(),
  /** When reading began, for the time left. */
  readingSince: z.string().optional(),
  updatedAt: z.string(),
});
export type IngestProgress = z.infer<typeof IngestProgress>;

/** A run that has said nothing for this long while not finished has died (closed window, crash, sleep). */
export const STALE_MS = 60_000;

export const isStale = (p: IngestProgress, now: number) =>
  (p.phase === "looking" || p.phase === "reading") && now - Date.parse(p.updatedAt) > STALE_MS;

/** About how long reading has left, from its pace so far; undefined until there is a pace to go by. */
export function timeLeft(p: IngestProgress, now: number): string | undefined {
  if (p.phase !== "reading" || !p.readingSince || p.done < 5 || p.done >= p.total) return undefined;
  const spent = now - Date.parse(p.readingSince);
  const seconds = ((p.total - p.done) * spent) / p.done / 1000;
  if (seconds < 90) return "about a minute left";
  if (seconds < 90 * 60) return `about ${Math.round(seconds / 60)} min left`;
  return `about ${(seconds / 3600).toFixed(1)} h left`;
}

/** One line for the terminal or the picker. */
export function describe(p: IngestProgress, now: number): string {
  const n = (x: number) => x.toLocaleString("en-US");
  if (p.phase === "looking") return `Looking through the folders: ${n(p.found)} photos and videos so far`;
  const counts = `${n(p.added)} added, ${n(p.otherYear)} from other years`;
  if (p.phase === "finished") return `Import finished: ${counts}`;
  if (p.phase === "stopped") return `Import stopped at ${n(p.done)} of ${n(p.total)} new files: ${counts}`;
  const left = timeLeft(p, now);
  return `Reading ${n(p.done)} of ${n(p.total)} new files (${p.total ? Math.floor((p.done / p.total) * 100) : 0}%): ${counts}${left ? ` · ${left}` : ""}`;
}
