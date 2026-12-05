/** Scans the media folders, reads each new file once, makes its proxies, and keeps media.json up to date. */
import { existsSync, rmSync, statSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative } from "node:path";
import { z } from "zod";
import { pastedDay } from "../server/pasted";
import { nightDate } from "../shared/dates";
import { Config, MediaItem, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { copyFile, idOf, inspectFile, OtherYear, SUPPORTED, timeOf, type Inspected } from "./importFile";
import { clearlyOtherYear } from "./time";
import { walkMedia } from "./walk";

/** `otherYear`: files taken in another year than the reel's, read once and remembered in elsewhere.json, never copied. */
export type IngestReport = { added: number; kept: number; otherYear: number; skipped: { path: string; reason: string }[] };
/** `extraFolders`: read as well as the config's folders; files there named `<day>-<hash>.<ext>` belong to that day. */
export type IngestOptions = {
  concurrency?: number; log?: (line: string) => void; signal?: AbortSignal; extraFolders?: string[];
  /** Called as files are found ("looking"), as new ones are checked for their year ("checking"), and as the reel's year is copied ("copying"). */
  onProgress?: (p: IngestStep) => void;
};
/**
 * `done` of `total`: files checked, or files copied. While copying, `workDone` of `work` weighs each file by how long it
 * takes (a video by its seconds), so the time left can be worked out from it.
 */
export type IngestStep = {
  phase: "looking" | "checking" | "copying"; found: number; done: number; total: number; added: number; otherYear: number;
  work?: number; workDone?: number;
};
/** While looking through the folders, progress is told this often (in files found). */
const TELL_EVERY = 200;
const SAVE_EVERY = 5;
/**
 * How long each file's copying takes, roughly: a photo is decoded once for its two copies, a video gives one frame for its
 * thumbnail (its playable copies are made when first needed), so both count about the same.
 */
const workOf = (_f: Inspected) => 1;

/** A kept item with its capture time worked out again, in case the time zone or trips changed. */
function refreshed(m: MediaItem, config: Config, trips: Trip[]): MediaItem {
  return m.raw && m.timeSource !== "assigned" ? { ...m, ...timeOf(m.path, m.raw, config, trips) } : m;
}

/** Runs `job` on every entry, `width` at a time, until done or `signal` aborts. */
async function each<T>(list: T[], width: number, signal: AbortSignal | undefined, job: (t: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < list.length && !signal?.aborted) await job(list[next++]);
  };
  await Promise.all(Array.from({ length: width }, worker));
}

export async function runIngest(ws: Workspace, opts: IngestOptions = {}): Promise<IngestReport> {
  const log = opts.log ?? (() => {});
  const width = opts.concurrency ?? 3;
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
      if (++found % TELL_EVERY === 0) {
        opts.onProgress?.({ phase: "looking", found, done: 0, total: todo.length, added: 0, otherYear: report.otherYear });
      }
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
  const skip = (path: string, err: unknown) => {
    const reason = (err as Error).message.split("\n")[0];
    report.skipped.push({ path, reason });
    log(`skipped ${path}: ${reason}`);
  };

  // 1. Checking: each new file's year, from its name when that plainly says another year, else from a quick read of its
  //    metadata. Nothing is copied yet, so files from other years cost a moment each.
  let checked = 0;
  let sinceSave = 0;
  const ours: Inspected[] = [];
  const tellChecking = () =>
    opts.onProgress?.({ phase: "checking", found, done: checked, total: todo.length, added: 0, otherYear: report.otherYear });
  const otherYear = (id: string, year: number) => {
    elsewhere[id] = year;
    report.otherYear++;
    if (++sinceSave >= 100) (writeJsonAtomic(ws, "elsewhere.json", elsewhere), (sinceSave = 0));
  };
  tellChecking();
  await each(todo, width, opts.signal, async (job) => {
    try {
      const named = job.assign ? undefined : clearlyOtherYear(basename(job.path), config.year);
      if (named !== undefined) return otherYear(job.id, named);
      ours.push(await inspectFile(job.path, job.id, job.mtime, config, trips, job.assign));
    } catch (err) {
      if (err instanceof OtherYear) otherYear(job.id, err.year);
      else skip(job.path, err);
    } finally {
      checked++;
      tellChecking();
    }
  });
  writeJsonAtomic(ws, "elsewhere.json", elsewhere);

  // 2. Copying, for the reel's year only: thumbnails and photo copies. A video's playable copies wait until first needed.
  const queue = ours;
  const work = queue.reduce((sum, f) => sum + workOf(f), 0);
  let copied = 0;
  let workDone = 0;
  const tellCopying = () =>
    opts.onProgress?.({ phase: "copying", found, done: copied, total: queue.length, added: report.added, otherYear: report.otherYear, work, workDone });
  sinceSave = 0;
  tellCopying();
  await each(queue, width, opts.signal, async (f) => {
    try {
      items.push(await copyFile(f, proxies));
      report.added++;
      if (++sinceSave >= SAVE_EVERY) (save(), (sinceSave = 0));
      log(`added ${f.path}`);
    } catch (err) {
      rmSync(join(proxies, f.id), { recursive: true, force: true });
      skip(f.path, err);
    } finally {
      copied++;
      workDone += workOf(f);
      tellCopying();
    }
  });
  save();
  return report;
}
