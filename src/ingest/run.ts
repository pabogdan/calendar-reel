/** Scans the media folders, reads each new file once, makes its proxies, and keeps media.json up to date. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative } from "node:path";
import { z } from "zod";
import { Config, MediaItem, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { run } from "./exec";
import { imageArgs, posterArgs, thumbArgs, videoProxyArgs } from "./ffmpegArgs";
import { probe } from "./probe";
import { resolveTakenAt } from "./time";

export type IngestReport = { added: number; kept: number; skipped: { path: string; reason: string }[] };
export type IngestOptions = { concurrency?: number; log?: (line: string) => void; signal?: AbortSignal };

const SUPPORTED = new Set([".jpg", ".jpeg", ".png", ".heic", ".mp4", ".mov", ".m4v"]);
const SAVE_EVERY = 20;
const SIZES = { large: 720, small: 240, photo: 1920, thumb: 256, posters: 3 };

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

const idOf = (path: string, size: number, mtimeMs: number) =>
  createHash("sha1").update(`${path}|${size}|${mtimeMs}`).digest("hex").slice(0, 16);

async function makeItem(path: string, id: string, mtime: Date, config: Config, trips: Trip[], proxies: string): Promise<MediaItem> {
  const p = await probe(path);
  const dir = join(proxies, id);
  mkdirSync(dir, { recursive: true });
  const rel = (name: string) => `${id}/${name}`;
  const files: MediaItem["files"] = { thumb: rel("thumb.jpg"), posters: [] };
  // Proxies already on disk (from an earlier run) are reused: only what is missing is made.
  const make = async (name: string, args: string[]) => {
    if (!existsSync(join(dir, name))) await run("ffmpeg", args);
  };
  if (p.type === "video") {
    const duration = p.duration ?? 1;
    await make("large.mp4", videoProxyArgs(path, join(dir, "large.mp4"), SIZES.large));
    await make("small.mp4", videoProxyArgs(path, join(dir, "small.mp4"), SIZES.small));
    await make("thumb.jpg", thumbArgs(join(dir, "small.mp4"), join(dir, "thumb.jpg"), SIZES.thumb, 0, Math.min(1, duration / 2)));
    await make("poster-1.jpg", posterArgs(join(dir, "small.mp4"), join(dir, "poster-%d.jpg"), SIZES.posters, duration));
    Object.assign(files, { large: rel("large.mp4"), small: rel("small.mp4") });
    files.posters = readdirSync(dir).filter((f) => f.startsWith("poster-")).sort().map(rel);
  } else {
    await make("large.jpg", imageArgs(path, join(dir, "large.jpg"), SIZES.photo, p.rotation));
    await make("thumb.jpg", thumbArgs(path, join(dir, "thumb.jpg"), SIZES.thumb, p.rotation));
    files.large = rel("large.jpg");
  }
  const raw = { exif: p.exif, videoCreationTime: p.videoCreationTime, mtime: mtime.toISOString() };
  return MediaItem.parse({
    id, path, folder: basename(dirname(path)), type: p.type, ...timeOf(path, raw, config, trips), raw,
    width: p.width, height: p.height, rotation: p.rotation, duration: p.duration, files,
  });
}

function timeOf(path: string, raw: NonNullable<MediaItem["raw"]>, config: Config, trips: Trip[]) {
  return resolveTakenAt({ exif: raw.exif, videoCreationTime: raw.videoCreationTime, fileName: basename(path), fileMtime: new Date(raw.mtime) },
    config.timezone, trips);
}

/** A kept item with its capture time worked out again, in case the time zone or trips changed. */
function refreshed(m: MediaItem, config: Config, trips: Trip[]): MediaItem {
  return m.raw ? { ...m, ...timeOf(m.path, m.raw, config, trips) } : m;
}

export async function runIngest(ws: Workspace, opts: IngestOptions = {}): Promise<IngestReport> {
  const log = opts.log ?? (() => {});
  const config = readJson(ws, "reel.config.json", Config);
  const trips = readJson(ws, "trips.json", z.array(Trip), []);
  const previous = new Map(readJson(ws, "media.json", z.array(MediaItem), []).map((m) => [m.id, m]));
  const proxies = join(ws.root, "proxies");
  const report: IngestReport = { added: 0, kept: 0, skipped: [] };
  const items: MediaItem[] = [];
  const todo: { path: string; id: string; mtime: Date }[] = [];

  for (const folder of config.media) {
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
      } else todo.push({ path, id, mtime: st.mtime });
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
        items.push(await makeItem(job.path, job.id, job.mtime, config, trips, proxies));
        report.added++;
        log(`added ${job.path}`);
        if (++sinceSave >= SAVE_EVERY) {
          save();
          sinceSave = 0;
        }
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
