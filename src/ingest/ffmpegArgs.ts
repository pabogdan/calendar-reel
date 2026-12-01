/** ffmpeg argument lists. Always arrays, so paths with spaces, commas or accents are never split by a shell. */

const longSide = (n: number) => `scale='if(gte(iw,ih),${n},-2)':'if(gte(iw,ih),-2,${n})'`;

/** Photos are turned upright explicitly from their EXIF orientation; `-noautorotate` stops builds that also do it from turning them twice. */
function upright(rotation: number): string[] {
  return rotation === 90 ? ["transpose=1"] : rotation === 270 ? ["transpose=2"] : rotation === 180 ? ["hflip,vflip"] : [];
}

/** H.264 without audio, long side `side` px; ffmpeg's default autorotation turns phone clips upright. `window` copies only that part. */
export function videoProxyArgs(input: string, output: string, side: number, window?: { start: number; end: number }): string[] {
  const part = window ? ["-ss", String(window.start), "-to", String(window.end)] : [];
  return ["-y", "-v", "error", ...part, "-i", input, "-an", "-vf", longSide(side),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output];
}

export function imageArgs(input: string, output: string, side: number, rotation = 0): string[] {
  return ["-y", "-v", "error", "-noautorotate", "-i", input, "-vf", [...upright(rotation), longSide(side)].join(","),
    "-frames:v", "1", "-q:v", "3", output];
}

/** A square crop from the middle; for videos taken from about a second in. */
export function thumbArgs(input: string, output: string, size = 256, rotation = 0, at?: number): string[] {
  const seek = at === undefined ? [] : ["-ss", String(at)];
  const vf = [...upright(rotation), `scale=${size}:${size}:force_original_aspect_ratio=increase`, `crop=${size}:${size}`];
  return ["-y", "-v", "error", ...seek, "-noautorotate", "-i", input, "-vf", vf.join(","), "-frames:v", "1", "-q:v", "4", output];
}

/** `count` square stills spread evenly over a clip of `duration` seconds. */
export function posterArgs(input: string, outputPattern: string, count: number, duration: number, size = 256): string[] {
  const rate = Number((count / Math.max(duration, 0.1)).toFixed(4));
  const vf = [`fps=${rate}`, `scale=${size}:${size}:force_original_aspect_ratio=increase`, `crop=${size}:${size}`];
  return ["-y", "-v", "error", "-i", input, "-vf", vf.join(","), "-frames:v", String(count), "-q:v", "4", outputPattern];
}
