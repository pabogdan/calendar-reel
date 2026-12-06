/**
 * Background videos for the reel, kept in the workspace's backdrops folder: a built-in pattern drawn here, or the owner's
 * own clip made into a seamless loop. Either way the reel gets one H.264 file of its own size that loops cleanly.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { once } from "node:events";
import { dirname, join } from "node:path";
import { run } from "../ingest/exec";
import { backdropClipArgs, backdropFramesArgs, patternArgs } from "../ingest/ffmpegArgs";
import { probe } from "../ingest/probe";
import type { BackdropSource } from "../shared/schema";
import { painter, type Style } from "./pattern";

export type Size = { width: number; height: number; fps: number };

/** A pattern's loop, in seconds. */
export const LOOP_SECONDS = 10;
/** Patterns are drawn at a fifth of the reel's size: scaling them up and blurring is the smudge, and it is 25 times less work. */
const SHRINK = 5;
/** How much each pattern is blurred, in pixels of a 1080-wide reel. The curve keeps its line; the swirl melts. */
const BLUR: Record<Style, number> = { swirl: 9, hilbert: 4 };
/** An own clip is cut to this many seconds: enough for a background, and the copy stays quick. */
export const MAX_CLIP_SECONDS = 30;

const even = (n: number) => Math.max(2, 2 * Math.round(n / 2));
const tmpOf = (file: string) => file.replace(/\.mp4$/, ".tmp.mp4");

export const patternFile = (style: Style, seed: number, size: Size) => `${style}-${seed}-${size.width}x${size.height}.mp4`;

/** The file name for an own clip: the same clip at the same size is made once. */
export function clipFile(path: string, size: Size): string {
  const st = statSync(path);
  const hash = createHash("sha1").update(`${path}|${st.size}|${st.mtimeMs}`).digest("hex").slice(0, 12);
  return `clip-${hash}-${size.width}x${size.height}.mp4`;
}

/** Draws the pattern frame by frame into ffmpeg, yielding between frames so the server keeps answering. Returns its length. */
export async function makePattern(style: Style, seed: number, output: string, size: Size, seconds = LOOP_SECONDS): Promise<number> {
  const low = { width: even(size.width / SHRINK), height: even(size.height / SHRINK) };
  const frames = Math.max(1, Math.round(seconds * size.fps));
  const paint = painter(style, seed);
  const tmp = tmpOf(output);
  mkdirSync(dirname(output), { recursive: true });
  const child = spawn("ffmpeg", patternArgs(tmp, low, size, size.fps, (BLUR[style] * size.width) / 1080), {
    windowsHide: true, stdio: ["pipe", "ignore", "pipe"],
  });
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  child.stdin.on("error", () => {});   // ffmpeg stopped: its exit code says why
  const closed = new Promise<number | null>((resolve, reject) => (child.on("error", reject), child.on("close", resolve)));
  const failed = (code: number | null) => new Error(`ffmpeg failed: ${err.trim().split("\n").at(-1) || `exit ${code}`}`);
  const picture = new Uint8Array(low.width * low.height * 3);
  try {
    for (let k = 0; k < frames; k++) {
      paint(picture, low.width, low.height, k / frames);
      if (!child.stdin.write(Buffer.from(picture))) {
        await Promise.race([once(child.stdin, "drain"), closed.then((code) => Promise.reject(failed(code)))]);
      } else {
        await new Promise((r) => setImmediate(r));
      }
    }
    child.stdin.end();
    const code = await closed;
    if (code !== 0) throw failed(code);
    renameSync(tmp, output);
  } catch (e) {
    child.kill();
    rmSync(tmp, { force: true });
    throw e;
  }
  return frames / size.fps;
}

/** The owner's clip as a loop the reel's size: up to its first 30 seconds, end crossfaded into start. Returns its length. */
export async function makeClipLoop(input: string, output: string, size: Size): Promise<number> {
  const p = await probe(input).catch(() => undefined);
  if (!p || p.type !== "video" || !p.duration) throw new Error("That is not a video ffmpeg can read (.mp4, .mov or .m4v)");
  const seconds = Math.min(p.duration, MAX_CLIP_SECONDS);
  if (seconds < 1) throw new Error("That video is shorter than a second");
  const fade = Math.min(1, seconds / 4);
  const tmp = tmpOf(output);
  mkdirSync(dirname(output), { recursive: true });
  try {
    await run("ffmpeg", backdropClipArgs(input, tmp, size, seconds, fade, p.hdr));
    renameSync(tmp, output);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  return Number((seconds - fade).toFixed(3));
}

export type MadeBackdrop = { file: string; duration: number };

/** Whole frames in a loop of `duration` seconds: a frame past the end of the file would show nothing. */
export const loopFrames = (duration: number, fps: number) => Math.max(1, Math.floor(duration * fps + 1e-6));

/** The folder beside a background video holding its frames as pictures. */
export const framesDirOf = (file: string) => file.replace(/\.mp4$/, ".frames");

/** How many frames of `file` are made as pictures in `dir`; undefined until they are. */
export function countFrames(dir: string, file: string): number | undefined {
  const frames = join(dir, framesDirOf(file));
  return existsSync(frames) ? readdirSync(frames).filter((f) => /^\d{4}\.jpg$/.test(f)).length || undefined : undefined;
}

/**
 * The loop's frames as numbered pictures, made once. The render shows the picture for each frame instead of decoding the
 * video: a full-size video seeked by several browser tabs at once is the heaviest thing Remotion's frame extractor does,
 * and it failed there now and then ("No frame found at position"). Returns how many frames there are.
 */
export async function makeBackdropFrames(dir: string, made: MadeBackdrop, fps: number): Promise<number> {
  const have = countFrames(dir, made.file);
  if (have) return have;
  const frames = join(dir, framesDirOf(made.file));
  const tmp = `${frames}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    await run("ffmpeg", backdropFramesArgs(join(dir, made.file), join(tmp, "%04d.jpg"), loopFrames(made.duration, fps)));
    renameSync(tmp, frames);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  return countFrames(dir, made.file)!;
}

/** Makes the background video in `dir`, or finds the one made before for the same source and size. */
export async function makeBackdrop(dir: string, from: BackdropSource, size: Size): Promise<MadeBackdrop> {
  if ("style" in from) {
    const file = patternFile(from.style, from.seed, size);
    const out = join(dir, file);
    const duration = existsSync(out) ? Math.round(LOOP_SECONDS * size.fps) / size.fps : await makePattern(from.style, from.seed, out, size);
    return { file, duration };
  }
  if (!existsSync(from.clip)) throw new Error(`${from.clip} was not found`);
  const file = clipFile(from.clip, size);
  const out = join(dir, file);
  if (existsSync(out)) {
    const made = await probe(out).catch(() => undefined);
    if (made?.duration) return { file, duration: made.duration };
  }
  return { file, duration: await makeClipLoop(from.clip, out, size) };
}
