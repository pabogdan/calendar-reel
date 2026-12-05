import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { run } from "../src/ingest/exec";
import { videoProxyArgs } from "../src/ingest/ffmpegArgs";
import type { Storyboard } from "../src/shared/storyboard";
import { clipVolume } from "../src/shared/sound";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const cam = {} as Storyboard["shots"][number]["keys"][number]["camera"];
const key = (frame: number) => ({ frame, camera: cam });
// 30 fps: a 2 s opening, a 2.5 s pull-back, a fly-over, a dive (36 frames down, held to 108, 36 frames up), a fade.
const sb = {
  fps: 30, totalFrames: 500, rows: 53, captions: [],
  shots: [
    { type: "opening", start: 0, frames: 60, keys: [key(0), key(60)] },
    { type: "pullback", start: 60, frames: 75, keys: [key(0), key(75)] },
    { type: "flyover", start: 135, frames: 100, keys: [key(0), key(100)] },
    { type: "dive", start: 235, frames: 144, keys: [key(0), key(36), key(108), key(144)], clip: { media: "m1", date: "2026-03-13", eventId: "e" } },
    { type: "flyover", start: 379, frames: 91, keys: [key(0), key(91)] },
    { type: "fade", start: 470, frames: 30, keys: [key(0), key(30)] },
  ],
} as unknown as Storyboard;

test("the opening is heard at once, after a click-free start, and fades out as the camera pulls back", () => {
  expect(clipVolume(sb, 0)).toBeGreaterThan(0);
  expect(clipVolume(sb, 0)).toBeLessThan(1);
  expect(clipVolume(sb, 10)).toBe(1);
  expect(clipVolume(sb, 59)).toBe(1);
  expect(clipVolume(sb, 97)).toBeCloseTo(0.5, 1);
  expect(clipVolume(sb, 134)).toBeLessThan(0.01);
});

test("the fly-over is silent; a dive rises as the camera goes down, is full while there, and falls as it climbs out", () => {
  expect(clipVolume(sb, 200)).toBe(0);
  expect(clipVolume(sb, 235)).toBe(0);
  expect(clipVolume(sb, 235 + 18)).toBeCloseTo(0.5, 1);
  expect(clipVolume(sb, 235 + 36)).toBe(1);
  expect(clipVolume(sb, 235 + 108)).toBe(1);
  expect(clipVolume(sb, 235 + 126)).toBeCloseTo(0.5, 1);
  expect(clipVolume(sb, 400)).toBe(0);
  expect(clipVolume(sb, 9999)).toBe(0);
});

test("a full-size copy keeps the clip's first sound track, evened out, unless asked to be silent", () => {
  const withSound = videoProxyArgs("in.mov", "out.mp4", 1920, { start: 1, end: 4 }, false, true);
  expect(withSound).not.toContain("-an");
  expect(withSound.join(" ")).toContain("-map 0:v:0 -map 0:a:0? -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 48000 -ac 2 -c:a aac");
  expect(videoProxyArgs("in.mov", "out.mp4", 1920)).toContain("-an");
});

describe.skipIf(!hasFfmpeg)("full-size copies with sound", () => {
  const dir = mkdtempSync(join(tmpdir(), "reel-sound-"));
  const streams = async (file: string) =>
    (await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,sample_rate", "-of", "csv=p=0", file])).trim().split(/\r?\n/);

  test("a clip with sound keeps it, as 48 kHz audio, over just its window", async () => {
    const clip = join(dir, "loud.mp4");
    await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", clip]);
    const out = join(dir, "loud-hq.mp4");
    await run("ffmpeg", videoProxyArgs(clip, out, 640, { start: 1, end: 4 }, false, true));
    expect(await streams(out)).toEqual(["video", "audio,48000"]);
    const length = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out])).trim());
    expect(length).toBeCloseTo(3, 0);
  });

  test("a clip without sound still gets its copy, silent", async () => {
    const clip = join(dir, "quiet.mp4");
    await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
    const out = join(dir, "quiet-hq.mp4");
    await run("ffmpeg", videoProxyArgs(clip, out, 640, undefined, false, true));
    expect(await streams(out)).toEqual(["video"]);
  });
});
