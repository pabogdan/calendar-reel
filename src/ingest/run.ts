/** Scans the media folders, reads each new file once, makes its proxies, and keeps media.json up to date. */
import { existsSync, rmSync, statSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative } from "node:path";
import { z } from "zod";
import { pastedDay } from "../server/pasted";
import { nightDate } from "../shared/dates";
import { Config, MediaItem, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { idOf, importFile, OtherYear, SUPPORTED, timeOf } from "./importFile";
import { walkMedia } from "./walk";

/** `otherYear`: files taken in another year than the reel's, read once and remembered in elsewhere.json, never copied. */
export type IngestReport = { added: number; kept: number; otherYear: number; skipped: { path: string; reason: string }[] };
/** `extraFolders`: read as well as the config's folders; files there named `<day>-<hash>.<ext>` belong to that day. */
export type IngestOptions = {
  concurrency?: number; log?: (line: string) => void; signal?: AbortSignal; extraFolders?: string[];
  /** Called as files are found ("looking") and as new ones are read ("reading": `done` of `total`). */
  onProgress?: (p: IngestStep) => void;
};
export type IngestStep = { phase: "looking" | "reading"; found: number; done: number; total: number; added: number; otherYear: number };
/** While looking through the folders, progress is told this often (in files found). */
const TELL_EVERY = 200;

const SAVE_EVERY = 5;

/** A kept item with its capture time worked out again, in case the time zone or trips changed. */
function refreshed(m: MediaItem, config: Config, trips: Trip[]): MediaItem {
  return m.raw && m.timeSource !== "assigned" ? { ...m, ...timeOf(m.path, m.raw, config, trips) } : m;
}

export async function runIngest(ws: Workspace, opts: IngestOptions = {}): Promise<IngestReport> {
  const log = opts.log ?? (() => {});
  const config = readJson(ws, "reel.config.json", Config);
  const trips = readJson(ws, "trips.json", z.array(Trip), []);
  const previous = new Map(readJson(ws, "media.json", z.array(MediaItem), []).map((m) => [m.id, m]));
  const proxies = join(ws.root, "proxies");
  const report: IngestReport = { added: 0, kept: 0, otherYear: 0, skipped: [] };
  // Files from other years, by id (path, size, date): read once, then passed over while the reel's year is not theirs.
  const elsewhere = readJson(ws, "elsewhere.json", z.record(z.number()), {});
  const items: MediaItem[] = [];
  const todo: { path: string; id: string; mtime: Date; assign?: string }[] = [];
  const extra = new Set(opts.extraFolders ?? []);
  let found = 0;
  let done = 0;
  const tell = (phase: IngestStep["phase"]) =>
    opts.onProgress?.({ phase, found, done, total: todo.length, added: report.added, otherYear: report.otherYear });

  for (const folder of [...config.media, ...extra]) {
    if (!existsSync(folder)) {
      // An unplugged disk or a renamed drive: keep what was read before, so nothing is made again when it is back.
      const inside = (path: string) => { const rel = relative(folder, path); return !!rel && !rel.startsWith("..") && !isAbsolute(rel); };
      for (const m of previous.values()) {
        if (inside(m.path)) {
          items.push(refreshed(m, config, trips));
          report.kept++;
        }
      }
      report.skipped.push({ path: folder, reason: "folder not found" });
      continue;
    }
    for (const path of walkMedia(folder, [ws.root])) {
      if (!SUPPORTED.has(extname(path).toLowerCase())) {
        report.skipped.push({ path, reason: "unsupported type" });
        continue;
      }
      if (++found % TELL_EVERY === 0) tell("looking");
      const st = statSync(path);
      const id = idOf(path, st.size, st.mtimeMs);
      const known = previous.get(id);
      if (!known && elsewhere[id] !== undefined && elsewhere[id] !== config.year) {
        report.otherYear++;
        continue;
      }
      if (known && existsSync(join(proxies, known.files.thumb))) {
        const item = refreshed(known, config, trips);
        const year = Number(nightDate(item.takenAt, config.nightEndsAt).slice(0, 4));
        if (item.timeSource !== "assigned" && year !== config.year) {
          // Copied by a run made before only the reel's year was copied: left out, as if read just now. Its copies stay on
          // disk and are used again if the reel's year ever becomes theirs.
          elsewhere[id] = year;
          report.otherYear++;
          continue;
        }
        items.push(item);
        report.kept++;
      } else todo.push({ path, id, mtime: st.mtime, assign: extra.has(folder) ? pastedDay(basename(path)) : undefined });
    }
  }

  const save = () => {
    writeJsonAtomic(ws, "media.json", [...items].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)));
    writeJsonAtomic(ws, "elsewhere.json", elsewhere);
  };
  let sinceSave = 0;
  let next = 0;
  tell("reading");
  const worker = async () => {
    while (next < todo.length && !opts.signal?.aborted) {
      const job = todo[next++];
      try {
        await read(job);
      } finally {
        done++;
        tell("reading");
      }
    }
  };
  const read = async (job: (typeof todo)[number]) => {
    try {
      items.push(await importFile(job.path, job.id, job.mtime, config, trips, proxies, job.assign));
      report.added++;
      if (++sinceSave >= SAVE_EVERY) {
        save();
        sinceSave = 0;
      }
      log(`added ${job.path}`);
    } catch (err) {
      rmSync(join(proxies, job.id), { recursive: true, force: true });
      if (err instanceof OtherYear) {
        elsewhere[job.id] = err.year;
        report.otherYear++;
        if (++sinceSave >= SAVE_EVERY * 20) (save(), (sinceSave = 0));
        return;
      }
      const reason = /\.heic$/i.test(job.path)
        ? "HEIC not readable by this ffmpeg; export it as JPEG"
        : (err as Error).message.split("\n")[0];
      report.skipped.push({ path: job.path, reason });
      log(`skipped ${job.path}: ${reason}`);
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 3 }, worker));
  save();
  return report;
}
