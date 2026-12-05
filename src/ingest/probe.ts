/** What a media file is: type, upright size, rotation, length, and the raw times it carries. */
import exifr from "exifr";
import { extname } from "node:path";
import { run } from "./exec";
import type { TimeInput } from "./time";

export type Probe = {
  type: "photo" | "video";
  width: number;
  height: number;
  /** How far to turn the decoded picture to stand it upright: 0 for HEIC, which ffmpeg turns itself. */
  rotation: 0 | 90 | 180 | 270;
  duration?: number;
  exif?: TimeInput["exif"];
  videoCreationTime?: string;
  /** HDR video (PQ or HLG), which needs tone mapping to look right as an ordinary copy. */
  hdr: boolean;
  /** The picture's codec, such as h264 or hevc. */
  codec?: string;
};

const VIDEO = /\.(mp4|mov|m4v)$/i;
const ORIENTATION: Record<number, Probe["rotation"]> = { 3: 180, 6: 90, 8: 270 };

const norm = (deg: number) => ((((Math.round(deg / 90) * 90) % 360) + 360) % 360) as Probe["rotation"];

type FfStream = {
  codec_type?: string; codec_name?: string; width?: number; height?: number; color_transfer?: string;
  tags?: Record<string, string>; side_data_list?: { rotation?: number }[];
};
const HDR_TRANSFER = new Set(["smpte2084", "arib-std-b67"]);
const HEIF = new Set([".heic", ".heif"]);

/**
 * exifr gives up on a HEIC whose header lists more than about nine brands, as recent iPhones' photos do, and then has no
 * capture time for them. Its check is the same with a longer header allowed.
 */
for (const [, Parser] of (exifr as unknown as { fileParsers: Map<string, { type: string; canHandle: unknown }> }).fileParsers) {
  if (Parser.type !== "heic" && Parser.type !== "avif") continue;
  Parser.canHandle = function (this: { type: string }, file: { getUint16(o: number): number; getString(o: number, n: number): string }, firstTwoBytes: number) {
    if (firstTwoBytes !== 0) return false;
    const ftypLength = file.getUint16(2);
    if (ftypLength > 256) return false;
    const brands: string[] = [];
    for (let offset = 16; offset + 4 <= ftypLength; offset += 4) brands.push(file.getString(offset, 4));
    return brands.includes(this.type);
  };
}

type Size = { width?: number; height?: number };
type FfGroup = { type?: string; components?: Size[] };
export const HEIC_NEEDS = "HEIC needs ffmpeg 7.1 or newer (see the README); the one on PATH cannot read it";

/**
 * A HEIC's whole picture: the largest tile grid (an iPhone photo is a grid of 512 px tiles; smaller grids are its gain
 * map and the like), or for a HEIC without tiles its largest picture. Tile grids need ffprobe 7.1 or newer.
 */
async function heifSize(path: string): Promise<{ width: number; height: number }> {
  let info: { streams?: (FfStream & Size)[]; stream_groups?: FfGroup[] };
  try {
    info = JSON.parse(await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_stream_groups", path]));
  } catch (err) {
    throw new Error(/show_stream_groups|Unrecognized option/i.test((err as Error).message) ? HEIC_NEEDS : (err as Error).message);
  }
  const grids = (info.stream_groups ?? []).filter((g) => g.type === "Tile Grid").flatMap((g) => g.components ?? []);
  const sizes = (grids.length ? grids : info.streams ?? []).filter((c): c is { width: number; height: number } => !!c.width && !!c.height);
  if (!sizes.length) throw new Error("no picture found");
  return sizes.sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

export async function probe(path: string): Promise<Probe> {
  if (HEIF.has(extname(path).toLowerCase())) return probeHeif(path);
  const info = JSON.parse(await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", path])) as {
    streams: FfStream[];
    format: { duration?: string; tags?: Record<string, string> };
  };
  const stream = info.streams.find((s) => s.codec_type === "video");
  if (!stream?.width || !stream.height) throw new Error("no picture found");
  const video = VIDEO.test(path);
  let rotation: Probe["rotation"] = 0;
  let exif: Probe["exif"];
  if (video) {
    const side = stream.side_data_list?.find((d) => d.rotation !== undefined)?.rotation;
    rotation = side !== undefined ? norm(-side) : norm(Number(stream.tags?.rotate ?? 0));
  } else {
    const raw = await photoExif(path);
    rotation = ORIENTATION[raw?.Orientation ?? 1] ?? 0;
    if (raw?.DateTimeOriginal) exif = { DateTimeOriginal: raw.DateTimeOriginal, OffsetTimeOriginal: raw.OffsetTimeOriginal };
  }
  const turned = rotation === 90 || rotation === 270;
  return {
    type: video ? "video" : "photo",
    width: turned ? stream.height : stream.width,
    height: turned ? stream.width : stream.height,
    rotation,
    duration: video ? Number(info.format.duration) || undefined : undefined,
    exif,
    videoCreationTime: video ? info.format.tags?.creation_time ?? stream.tags?.creation_time : undefined,
    hdr: video && HDR_TRANSFER.has(stream.color_transfer ?? ""),
    codec: video ? stream.codec_name : undefined,
  };
}

type PhotoExif = { DateTimeOriginal?: string; OffsetTimeOriginal?: string; Orientation?: number };
const photoExif = (path: string) =>
  exifr.parse(path, { pick: ["DateTimeOriginal", "OffsetTimeOriginal", "Orientation"], reviveValues: false, translateValues: false })
    .catch(() => undefined) as Promise<PhotoExif | undefined>;

/**
 * A HEIC photo. ffmpeg puts its tiles together already turned upright (by the file's own rotation, which matches its EXIF
 * Orientation), so the size is given upright and the rotation as 0.
 */
async function probeHeif(path: string): Promise<Probe> {
  const [size, raw] = await Promise.all([heifSize(path), photoExif(path)]);
  const turned = ORIENTATION[raw?.Orientation ?? 1] === 90 || ORIENTATION[raw?.Orientation ?? 1] === 270;
  return {
    type: "photo",
    width: turned ? size.height : size.width,
    height: turned ? size.width : size.height,
    rotation: 0,
    exif: raw?.DateTimeOriginal ? { DateTimeOriginal: raw.DateTimeOriginal, OffsetTimeOriginal: raw.OffsetTimeOriginal } : undefined,
    hdr: false,
  };
}
