/**
 * Stills for the footage bed: one image per photo or video in the owner's bed folders, listed in bed.json. Files already
 * imported reuse their thumbnail; others get a still of their own under proxies/bed-<id>/. Only new files are read, and
 * files the import found to be from another year are passed over.
 */
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative } from "node:path";
import { z } from "zod";
import { run } from "../ingest/exec";
import { thumbArgs } from "../ingest/ffmpegArgs";
import { idOf, SUPPORTED, timeOf } from "../ingest/importFile";
import { probe } from "../ingest/probe";
import { walkMedia } from "../ingest/walk";
import { nightDate } from "../shared/dates";
import { BedItem, Config, MediaItem, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";

export type BedScan = { items: BedItem[]; missing: string[] };

export const inside = (folder: string, path: string) => {
  const rel = relative(folder, path);
  return !!rel && !rel.startsWith("..") && !isAbsolute(rel);
};

/** The day footage belongs to, or none when the only time known is the file's own date (a copy's or download's). */
const dayOf = (m: Pick<MediaItem, "takenAt" | "timeSource">, config: Config) =>
  m.timeSource === "file-date" ? undefined : nightDate(m.takenAt, config.nightEndsAt);

/** How far a scan is: photos and videos looked at, of all those in the folders. */
export type BedProgress = { done: number; total: number };
/** Stills read so far are saved this often, so the picker's counts grow during a long scan. */
const SAVE_EVERY = 25;

export async function scanBed(ws: Workspace, folders: string[],
  opts: { signal?: AbortSignal; log?: (line: string) => void; onProgress?: (p: BedProgress) => void } = {}): Promise<BedScan> {
  const config = readJson(ws, "reel.config.json", Config);
  const trips = readJson(ws, "trips.json", z.array(Trip), []);
  const imported = new Map(readJson(ws, "media.json", z.array(MediaItem), []).map((m) => [m.path, m]));
  const previous = new Map(readJson(ws, "bed.json", z.array(BedItem), []).map((b) => [b.id, b]));
  // Files the import read and found to be from another year: the bed only shows the reel's year, so they need no still.
  const elsewhere = readJson(ws, "elsewhere.json", z.record(z.number()), {});
  const proxies = join(ws.root, "proxies");
  const items: BedItem[] = [];
  const missing: string[] = [];

  // Every photo and video is listed first, so progress has a total.
  const found = folders.map((folder) => ({
    folder,
    paths: existsSync(folder) ? [...walkMedia(folder, [ws.root])].filter((p) => SUPPORTED.has(extname(p).toLowerCase())) : undefined,
  }));
  const progress = { done: 0, total: found.reduce((n, f) => n + (f.paths?.length ?? 0), 0) };
  opts.onProgress?.({ ...progress });
  let made = 0;
  const saveSoFar = () => writeJsonAtomic(ws, "bed.json", [...new Map([...previous.values(), ...items].map((b) => [b.id, b])).values()]);

  for (const { folder, paths } of found) {
    if (!paths) {
      // An unplugged disk: keep the stills made before, so the bed does not empty and nothing is made again.
      missing.push(folder);
      items.push(...[...previous.values()].filter((b) => inside(folder, b.path)));
      continue;
    }
    for (const path of paths) {
      if (opts.signal?.aborted) break;
      progress.done++;
      opts.onProgress?.({ ...progress });
      const known = imported.get(path);
      if (known) {
        items.push({ id: known.id, path, folder: basename(dirname(path)), type: known.type, day: dayOf(known, config), thumb: known.files.thumb });
        continue;
      }
      const st = statSync(path);
      const id = idOf(path, st.size, st.mtimeMs);
      const before = previous.get(id);
      if (before && existsSync(join(proxies, before.thumb))) {
        items.push(before);
        continue;
      }
      if (elsewhere[id] !== undefined && elsewhere[id] !== config.year) continue;
      const dir = join(proxies, `bed-${id}`);
      try {
        const p = await probe(path);
        mkdirSync(dir, { recursive: true });
        const thumb = join(dir, "thumb.jpg");
        await run("ffmpeg", thumbArgs(path, thumb, 256, p.rotation, p.type === "video" ? Math.min(1, (p.duration ?? 2) / 2) : undefined));
        const raw = { exif: p.exif, videoCreationTime: p.videoCreationTime, mtime: st.mtime.toISOString() };
        const day = dayOf(timeOf(path, raw, config, trips), config);
        items.push({ id, path, folder: basename(dirname(path)), type: p.type, ...(day ? { day } : {}), thumb: `bed-${id}/thumb.jpg` });
        opts.log?.(`still ${path}`);
        if (++made % SAVE_EVERY === 0) saveSoFar();
      } catch (err) {
        rmSync(dir, { recursive: true, force: true });
        opts.log?.(`skipped ${path}: ${(err as Error).message.split("\n")[0]}`);
      }
    }
  }
  const unique = [...new Map(items.map((b) => [b.id, b])).values()];
  writeJsonAtomic(ws, "bed.json", unique);
  return { items: unique, missing };
}
