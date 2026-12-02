/** What a media file is: type, upright size, rotation, length, and the raw times it carries. */
import exifr from "exifr";
import { run } from "./exec";
import type { TimeInput } from "./time";

export type Probe = {
  type: "photo" | "video";
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  duration?: number;
  exif?: TimeInput["exif"];
  videoCreationTime?: string;
  /** HDR video (PQ or HLG), which needs tone mapping to look right as an ordinary copy. */
  hdr: boolean;
};

const VIDEO = /\.(mp4|mov|m4v)$/i;
const ORIENTATION: Record<number, Probe["rotation"]> = { 3: 180, 6: 90, 8: 270 };

const norm = (deg: number) => ((((Math.round(deg / 90) * 90) % 360) + 360) % 360) as Probe["rotation"];

type FfStream = {
  codec_type?: string; width?: number; height?: number; color_transfer?: string;
  tags?: Record<string, string>; side_data_list?: { rotation?: number }[];
};
const HDR_TRANSFER = new Set(["smpte2084", "arib-std-b67"]);

export async function probe(path: string): Promise<Probe> {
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
    const raw = (await exifr.parse(path, { pick: ["DateTimeOriginal", "OffsetTimeOriginal", "Orientation"], reviveValues: false, translateValues: false }).catch(() => undefined)) as
      | { DateTimeOriginal?: string; OffsetTimeOriginal?: string; Orientation?: number }
      | undefined;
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
  };
}
