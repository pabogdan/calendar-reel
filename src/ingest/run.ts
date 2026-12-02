/** Scans the media folders, reads each new file once, makes its proxies, and keeps media.json up to date. */
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative } from "node:path";
import { z } from "zod";
import { pastedDay } from "../server/pasted";
import { Config, MediaItem, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { idOf, importFile, SUPPORTED, timeOf } from "./importFile";

export type IngestReport = { added: number; kept: number; skipped: { path: string; reason: string }[] };
/** `extraFolders`: read as well as the config's folders; files there named `<day>-<hash>.<ext>` belong to that day. */
export type IngestOptions = { concurrency?: number; log?: (line: string) => void; signal?: AbortSignal; extraFolders?: string[] };

const SAVE_EVERY = 5;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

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
  const report: IngestReport = { added: 0, kept: 0, skipped: [] };
  const items: MediaItem[] = [];
  const todo: { path: string; id: string; mtime: Date; assign?: string }[] = [];
  const extra = new Set(opts.extraFolders ?? []);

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
    for (const path of walk(folder)) {
      if (!SUPPORTED.has(extname(path).toLowerCase())) {
        report.skipped.push({ path, reason: "unsupported type" });
        continue;
      }
      const st = statSync(path);
      const id = idOf(path, st.size, st.mtimeMs);
      const known = previous.get(id);
      if (known && existsSync(join(proxies, known.files.thumb))) {
        items.push(refreshed(known, config, trips));
        report.kept++;
      } else todo.push({ path, id, mtime: st.mtime, assign: extra.has(folder) ? pastedDay(basename(path)) : undefined });
    }
  }

  const save = () =>
    writeJsonAtomic(ws, "media.json", [...items].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)));
  let sinceSave = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length && !opts.signal?.aborted) {
      const job = todo[next++];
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
        const reason = /\.heic$/i.test(job.path)
          ? "HEIC not readable by this ffmpeg; export it as JPEG"
          : (err as Error).message.split("\n")[0];
        report.skipped.push({ path: job.path, reason });
        log(`skipped ${job.path}: ${reason}`);
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 3 }, worker));
  save();
  return report;
}
