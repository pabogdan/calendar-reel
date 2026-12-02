/** Reads one photo or video, makes its proxies, and works out when it was taken. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DateTime } from "luxon";
import { Config, MediaItem, Trip } from "../shared/schema";
import { run } from "./exec";
import { imageArgs, posterArgs, thumbArgs, videoProxyArgs } from "./ffmpegArgs";
import { probe } from "./probe";
import { nightDate } from "../shared/dates";
import { resolveTakenAt } from "./time";

/** A file taken in another year than the reel's: it gets no copies. */
export class OtherYear extends Error {
  constructor(readonly year: number) {
    super(`taken in ${year}`);
  }
}

export const SUPPORTED = new Set([".jpg", ".jpeg", ".png", ".heic", ".mp4", ".mov", ".m4v"]);
const SIZES = { large: 720, small: 240, photo: 1920, thumb: 256, posters: 3 };

export const idOf = (path: string, size: number, mtimeMs: number) =>
  createHash("sha1").update(`${path}|${size}|${mtimeMs}`).digest("hex").slice(0, 16);

/**
 * With `assign` (a day), the item belongs to that day: it keeps its own time only when that is a real one (camera, video or
 * file name) inside the reel's year, and otherwise is placed at noon on `assign` with `timeSource: "assigned"`.
 */
export async function importFile(path: string, id: string, mtime: Date, config: Config, trips: Trip[], proxies: string, assign?: string): Promise<MediaItem> {
  const p = await probe(path);
  const raw = { exif: p.exif, videoCreationTime: p.videoCreationTime, mtime: mtime.toISOString() };
  const time = placed(timeOf(path, raw, config, trips), config, assign);
  const year = Number(nightDate(time.takenAt, config.nightEndsAt).slice(0, 4));
  if (year !== config.year) throw new OtherYear(year);   // read, but no copies made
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
    await make("large.mp4", videoProxyArgs(path, join(dir, "large.mp4"), SIZES.large, undefined, p.hdr));
    await make("small.mp4", videoProxyArgs(path, join(dir, "small.mp4"), SIZES.small, undefined, p.hdr));
    await make("thumb.jpg", thumbArgs(join(dir, "small.mp4"), join(dir, "thumb.jpg"), SIZES.thumb, 0, Math.min(1, duration / 2)));
    await make("poster-1.jpg", posterArgs(join(dir, "small.mp4"), join(dir, "poster-%d.jpg"), SIZES.posters, duration));
    Object.assign(files, { large: rel("large.mp4"), small: rel("small.mp4") });
    files.posters = readdirSync(dir).filter((f) => f.startsWith("poster-")).sort().map(rel);
  } else {
    await make("large.jpg", imageArgs(path, join(dir, "large.jpg"), SIZES.photo, p.rotation));
    await make("thumb.jpg", thumbArgs(path, join(dir, "thumb.jpg"), SIZES.thumb, p.rotation));
    files.large = rel("large.jpg");
  }
  return MediaItem.parse({
    id, path, folder: basename(dirname(path)), type: p.type, ...time, raw,
    width: p.width, height: p.height, rotation: p.rotation, duration: p.duration, ...(p.hdr ? { hdr: true } : {}), files,
  });
}

export function timeOf(path: string, raw: NonNullable<MediaItem["raw"]>, config: Config, trips: Trip[]) {
  return resolveTakenAt({ exif: raw.exif, videoCreationTime: raw.videoCreationTime, fileName: basename(path), fileMtime: new Date(raw.mtime) },
    config.timezone, trips);
}

const REAL = new Set<MediaItem["timeSource"]>(["exif", "video-meta", "filename"]);

function placed(own: Pick<MediaItem, "takenAt" | "timeSource">, config: Config, assign?: string): Pick<MediaItem, "takenAt" | "timeSource"> {
  if (!assign || (REAL.has(own.timeSource) && Number(own.takenAt.slice(0, 4)) === config.year)) return own;
  return { takenAt: DateTime.fromISO(`${assign}T12:00:00`, { zone: config.timezone }).toISO({ includeOffset: true })!, timeSource: "assigned" };
}
