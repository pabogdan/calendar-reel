/** Reads one photo or video, makes its proxies, and works out when it was taken. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DateTime } from "luxon";
import { Config, MediaItem, Trip } from "../shared/schema";
import { run } from "./exec";
import { photoArgs, videoCopiesArgs, videoThumbArgs } from "./ffmpegArgs";
import { probe, type Probe } from "./probe";
import { nightDate } from "../shared/dates";
import { resolveTakenAt } from "./time";

/** A file taken in another year than the reel's: it gets no copies. */
export class OtherYear extends Error {
  constructor(readonly year: number) {
    super(`taken in ${year}`);
  }
}

export const SUPPORTED = new Set([".jpg", ".jpeg", ".png", ".heic", ".mp4", ".mov", ".m4v"]);
/** The long sides of a video's copies, made when first needed (see makeVideoCopies): small for the reel, large for the picker. */
export const VIDEO_SIDES = { small: 240, large: 720 };
const SIZES = { photo: 1920, thumb: 256 };

export const idOf = (path: string, size: number, mtimeMs: number) =>
  createHash("sha1").update(`${path}|${size}|${mtimeMs}`).digest("hex").slice(0, 16);

/** What a first look at a file tells: its kind, size and capture time. Copies come after, from this. */
export type Inspected = { path: string; id: string; probe: Probe; raw: NonNullable<MediaItem["raw"]>; time: Pick<MediaItem, "takenAt" | "timeSource"> };

/**
 * Reads a file's kind and capture time, and throws OtherYear when it was taken in another year than the reel's. With
 * `assign` (a day), the item belongs to that day: it keeps its own time only when that is a real one (camera, video or
 * file name) inside the reel's year, and otherwise is placed at noon on `assign` with `timeSource: "assigned"`.
 */
export async function inspectFile(path: string, id: string, mtime: Date, config: Config, trips: Trip[], assign?: string): Promise<Inspected> {
  const p = await probe(path);
  const raw = { exif: p.exif, videoCreationTime: p.videoCreationTime, mtime: mtime.toISOString() };
  const time = placed(timeOf(path, raw, config, trips), config, assign);
  const year = Number(nightDate(time.takenAt, config.nightEndsAt).slice(0, 4));
  if (year !== config.year) throw new OtherYear(year);   // read, but no copies made
  return { path, id, probe: p, raw, time };
}

/**
 * Makes what the picker needs at once: a photo's large copy and thumbnail (from one read), a video's thumbnail (from one
 * frame). A video's small and large copies are named here but made only when first needed: see makeVideoCopies.
 */
export async function copyFile(f: Inspected, proxies: string): Promise<MediaItem> {
  const { path, id, probe: p } = f;
  const dir = join(proxies, id);
  mkdirSync(dir, { recursive: true });
  const rel = (name: string) => `${id}/${name}`;
  const files: MediaItem["files"] = { thumb: rel("thumb.jpg"), posters: [] };
  const missing = (...names: string[]) => names.some((name) => !existsSync(join(dir, name)));   // made by an earlier run: reused
  if (p.type === "video") {
    const at = Math.min(1, (p.duration ?? 1) / 2);
    if (missing("thumb.jpg")) await run("ffmpeg", videoThumbArgs(path, join(dir, "thumb.jpg"), SIZES.thumb, at, p.hdr));
    Object.assign(files, { large: rel("large.mp4"), small: rel("small.mp4") });
  } else {
    if (missing("large.jpg", "thumb.jpg")) await run("ffmpeg", photoArgs(path, join(dir, "large.jpg"), join(dir, "thumb.jpg"), SIZES.photo, SIZES.thumb, p.rotation));
    files.large = rel("large.jpg");
  }
  return MediaItem.parse({
    id, path, folder: basename(dirname(path)), type: p.type, ...f.time, raw: f.raw, width: p.width, height: p.height,
    rotation: p.rotation, duration: p.duration, ...(p.hdr ? { hdr: true } : {}), ...(p.codec ? { codec: p.codec } : {}), files,
  });
}

/**
 * A video's small and large copies, from one read of the original, written under temporary names and renamed when both
 * are complete. `hdr` is asked of the original for media read before it was noted. Throws when ffmpeg fails.
 */
export async function makeVideoCopies(item: MediaItem, proxies: string): Promise<void> {
  if (item.type !== "video" || !item.files.small || !item.files.large) return;
  const small = join(proxies, item.files.small);
  const large = join(proxies, item.files.large);
  if (existsSync(small) && existsSync(large)) return;
  const temp = (file: string) => file.replace(/\.mp4$/, ".tmp.mp4");
  mkdirSync(dirname(small), { recursive: true });
  const hdr = item.hdr ?? (await probe(item.path).then((p) => p.hdr, () => false));
  try {
    await run("ffmpeg", videoCopiesArgs(item.path, temp(small), temp(large), VIDEO_SIDES.small, VIDEO_SIDES.large, hdr));
    renameSync(temp(small), small);
    renameSync(temp(large), large);
  } finally {
    rmSync(temp(small), { force: true });
    rmSync(temp(large), { force: true });
  }
}

/** Both steps at once, for a single file (a paste or a drop in the picker). */
export async function importFile(path: string, id: string, mtime: Date, config: Config, trips: Trip[], proxies: string, assign?: string): Promise<MediaItem> {
  return copyFile(await inspectFile(path, id, mtime, config, trips, assign), proxies);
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
