/** ffmpeg argument lists. Always arrays, so paths with spaces, commas or accents are never split by a shell. */

const longSide = (n: number) => `scale='if(gte(iw,ih),${n},-2)':'if(gte(iw,ih),-2,${n})'`;

/** Photos are turned upright explicitly from their EXIF orientation; `-noautorotate` stops builds that also do it from turning them twice. */
function upright(rotation: number): string[] {
  return rotation === 90 ? ["transpose=1"] : rotation === 270 ? ["transpose=2"] : rotation === 180 ? ["hflip,vflip"] : [];
}

/**
 * HDR video (most phone clips: 10-bit, BT.2020, PQ or HLG) mapped to normal colour. Copied as it is, it looks washed out
 * and grey; this keeps its colour and brings highlights into range.
 */
const TONEMAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

/**
 * H.264 (with the clip's sound when `sound`, else without), long side `side` px; ffmpeg's default autorotation turns phone clips upright. `window` copies only
 * that part; `hdr` tone-maps an HDR clip to normal colour, after scaling it down: the colour work on a 4K picture costs
 * about as much again as everything else.
 */
export function videoProxyArgs(input: string, output: string, side: number, window?: { start: number; end: number }, hdr = false, sound = false): string[] {
  const part = window ? ["-ss", String(window.start), "-to", String(window.end)] : [];
  return ["-y", "-v", "error", ...part, "-i", input, ...(sound ? SOUND : ["-an"]), "-vf", hdr ? `${longSide(side)},${TONEMAP}` : longSide(side), ...H264, output];
}

/**
 * A clip's own sound, for the ones that fill the screen: its first sound track if it has one, evened out to the same
 * loudness as every other clip's (phone clips at concerts are far louder than ones in a quiet room), as stereo AAC.
 * loudnorm works at a high sample rate inside, so the rate is set back.
 */
const SOUND = ["-map", "0:v:0", "-map", "0:a:0?", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "160k"];

/** Kept for players and the reel: H.264 without audio, in the pixel format every browser plays, ready to start streaming. */
const h264 = (crf: number) => ["-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
const H264 = h264(23);
const square = (size: number) => `scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`;

/**
 * A photo's large copy (long side `side`) and its square thumbnail, from one read of the original: decoding a big JPEG
 * is most of the work, so it is done once. The filter's input is left unnamed so that ffmpeg picks the whole picture: an
 * iPhone HEIC is a grid of tiles, which ffmpeg (7.1 and newer) puts together only for its default choice.
 */
export function photoArgs(input: string, large: string, thumb: string, side: number, thumbSize = 256, rotation = 0): string[] {
  const chain = [...upright(rotation), longSide(side)].join(",");
  return ["-y", "-v", "error", "-noautorotate", "-i", input, "-filter_complex", `${chain},split=2[l][t0];[t0]${square(thumbSize)}[t]`,
    "-map", "[l]", "-frames:v", "1", "-q:v", "3", large, "-map", "[t]", "-frames:v", "1", "-q:v", "4", thumb];
}

/**
 * A video's square thumbnail from one frame `at` seconds in, read straight from the original: the seek comes before the
 * input, so only that part of the file is read. ffmpeg turns phone clips upright itself.
 */
export function videoThumbArgs(input: string, output: string, size = 256, at = 0, hdr = false): string[] {
  return ["-y", "-v", "error", "-ss", String(at), "-i", input, "-vf", hdr ? `${square(size)},${TONEMAP}` : square(size),
    "-frames:v", "1", "-q:v", "4", output];
}

/**
 * A video's two everyday copies from one read of the original: `large` (long side `largeSide`, for the picker's player)
 * and `small` (for the reel's squares), made from the large picture. Decoding the original is most of the work.
 */
export function videoCopiesArgs(input: string, small: string, large: string, smallSide: number, largeSide: number, hdr = false): string[] {
  const first = hdr ? `${longSide(largeSide)},${TONEMAP}` : longSide(largeSide);
  return ["-y", "-v", "error", "-i", input, "-filter_complex", `[0:v]${first},split=2[l][s0];[s0]${longSide(smallSide)}[s]`,
    "-map", "[l]", ...H264, large, "-map", "[s]", ...H264, small];
}

const fill = (width: number, height: number) => `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
const secs = (n: number) => String(Number(n.toFixed(3)));

/**
 * A built-in background pattern: frames piped in raw (RGB) at `low` size, scaled up to the reel's size and blurred, which
 * is what smudges it. Gradients band at the usual quality, so a little more is kept.
 */
export function patternArgs(output: string, low: { width: number; height: number }, size: { width: number; height: number }, fps: number, blur: number): string[] {
  return ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${low.width}x${low.height}`, "-r", String(fps), "-i", "-",
    "-vf", `scale=${size.width}:${size.height}:flags=bicubic,gblur=sigma=${secs(blur)}`, ...h264(19), output];
}

/**
 * The owner's clip as a background loop: its first `seconds`, filling the reel's frame, with its last `fade` seconds
 * crossfaded into its start. The loop is `seconds - fade` long and ends where it begins, so it repeats without a jump.
 */
export function backdropClipArgs(input: string, output: string, size: { width: number; height: number; fps: number }, seconds: number, fade: number, hdr = false): string[] {
  const picture = hdr ? `${fill(size.width, size.height)},${TONEMAP}` : `${fill(size.width, size.height)},format=yuv420p`;
  const graph = [
    `[0:v]${picture},fps=${size.fps},split[a][b]`,
    `[a]trim=start=${secs(fade)},setpts=PTS-STARTPTS[late]`,
    `[b]trim=end=${secs(fade)},setpts=PTS-STARTPTS[early]`,
    `[late][early]xfade=transition=fade:duration=${secs(fade)}:offset=${secs(seconds - 2 * fade)}[v]`,
  ].join(";");
  return ["-y", "-v", "error", "-t", secs(seconds), "-i", input, "-an", "-filter_complex", graph, "-map", "[v]", ...H264, output];
}

/** A background loop's first `frames` frames as numbered JPEGs (`output` a pattern such as dir/%04d.jpg, from 0001). */
export function backdropFramesArgs(input: string, output: string, frames: number): string[] {
  return ["-y", "-v", "error", "-i", input, "-frames:v", String(frames), "-q:v", "2", "-start_number", "1", output];
}

/** A square crop from the middle; for videos taken from about a second in. */
export function thumbArgs(input: string, output: string, size = 256, rotation = 0, at?: number): string[] {
  const seek = at === undefined ? [] : ["-ss", String(at)];
  const vf = [...upright(rotation), `scale=${size}:${size}:force_original_aspect_ratio=increase`, `crop=${size}:${size}`];
  return ["-y", "-v", "error", ...seek, "-noautorotate", "-i", input, "-vf", vf.join(","), "-frames:v", "1", "-q:v", "4", output];
}
