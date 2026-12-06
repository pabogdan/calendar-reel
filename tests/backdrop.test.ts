import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { countFrames, framesDirOf, loopFrames, makeBackdrop, makeBackdropFrames, makePattern } from "../src/backdrop/make";
import { hilbertPoint, painter } from "../src/backdrop/pattern";
import { probe } from "../src/ingest/probe";
import { backdropClipArgs, backdropFramesArgs, patternArgs } from "../src/ingest/ffmpegArgs";
import { createApp } from "../src/server/app";
import { loadState, reelData } from "../src/server/state";
import { chooseBackdrop, removeBackdrop, setBackdropLook } from "../src/shared/picksOps";
import { EMPTY_PICKS, Picks } from "../src/shared/schema";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const TINY = { width: 40, height: 72, fps: 10 };

test("the Hilbert curve visits every cell once, each step to a neighbouring cell", () => {
  const n = 16;
  const seen = new Set<string>();
  let last: [number, number] | undefined;
  for (let d = 0; d < n * n; d++) {
    const [x, y] = hilbertPoint(n, d);
    seen.add(`${x},${y}`);
    if (last) expect(Math.abs(x - last[0]) + Math.abs(y - last[1])).toBe(1);
    last = [x, y];
  }
  expect(seen.size).toBe(n * n);
});

describe.each(["swirl", "hilbert"] as const)("the %s pattern", (style) => {
  const draw = (t: number, seed = 3) => {
    const out = new Uint8Array(32 * 48 * 3);
    painter(style, seed)(out, 32, 48, t);
    return out;
  };
  const maxDiff = (a: Uint8Array, b: Uint8Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

  test("ends its loop where it began, so it repeats without a jump", () => {
    expect(maxDiff(draw(0), draw(1))).toBeLessThanOrEqual(1);
  });

  test("moves during the loop, and a new seed makes another picture", () => {
    expect(maxDiff(draw(0), draw(0.5))).toBeGreaterThan(40);
    expect(maxDiff(draw(0, 3), draw(0, 4))).toBeGreaterThan(40);
  });

  test("is colourful, not grey", () => {
    const p = draw(0.25);
    let spread = 0;
    for (let i = 0; i < p.length; i += 3) spread = Math.max(spread, Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]));
    expect(spread).toBeGreaterThan(150);
  });
});

test("a pattern is piped in small and raw, scaled up to the reel's size and blurred", () => {
  const args = patternArgs("out.mp4", { width: 216, height: 384 }, { width: 1080, height: 1920 }, 30, 9);
  expect(args.slice(args.indexOf("-f"), args.indexOf("-i") + 2)).toEqual(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "216x384", "-r", "30", "-i", "-"]);
  expect(args[args.indexOf("-vf") + 1]).toBe("scale=1080:1920:flags=bicubic,gblur=sigma=9");
  expect(args.at(-1)).toBe("out.mp4");
});

test("an own clip's loop fills the frame and crossfades its end into its start", () => {
  const args = backdropClipArgs("in.mov", "out.mp4", { width: 1080, height: 1920, fps: 30 }, 12, 1);
  expect(args.slice(args.indexOf("-t"), args.indexOf("-t") + 4)).toEqual(["-t", "12", "-i", "in.mov"]);
  const graph = args[args.indexOf("-filter_complex") + 1];
  expect(graph).toContain("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920");
  expect(graph).toContain("[a]trim=start=1,");
  expect(graph).toContain("[b]trim=end=1,");
  expect(graph).toContain("xfade=transition=fade:duration=1:offset=10[v]");
  expect(backdropClipArgs("in.mov", "out.mp4", { width: 1080, height: 1920, fps: 30 }, 12, 1, true).join(" ")).toContain("tonemap");
});

test("a background loop becomes one JPEG per reel frame, so the render shows pictures rather than seeking in a video", () => {
  expect(backdropFramesArgs("loop.mp4", "dir/%04d.jpg", 300)).toEqual(
    ["-y", "-v", "error", "-i", "loop.mp4", "-frames:v", "300", "-q:v", "2", "-start_number", "1", "dir/%04d.jpg"]);
  expect(framesDirOf("swirl-5-1080x1920.mp4")).toBe("swirl-5-1080x1920.frames");
  expect(loopFrames(10, 30)).toBe(300);
  expect(loopFrames(9.99, 30)).toBe(299);   // whole frames only: none past the end of the file
});

describe("background video picks", () => {
  const made = { file: "swirl-5-1080x1920.mp4", duration: 10 };

  test("a new video keeps the strength and stills setting of the last one", () => {
    const first = setBackdropLook(chooseBackdrop(EMPTY_PICKS, made, { style: "swirl", seed: 5 }), { strength: 0.7, bed: true });
    const next = chooseBackdrop(first, { file: "hilbert-6-1080x1920.mp4", duration: 10 }, { style: "hilbert", seed: 6 });
    expect(next.backdrop).toEqual({ file: "hilbert-6-1080x1920.mp4", duration: 10, from: { style: "hilbert", seed: 6 }, strength: 0.7, bed: true });
  });

  test("starts at medium strength with the stills off, and goes back to plain dark when removed", () => {
    const picks = chooseBackdrop(EMPTY_PICKS, made, { style: "swirl", seed: 5 });
    expect(picks.backdrop).toMatchObject({ strength: 0.45, bed: false });
    expect(removeBackdrop(picks)).toEqual(EMPTY_PICKS);
    expect(setBackdropLook(EMPTY_PICKS, { strength: 1 })).toEqual(EMPTY_PICKS);
  });

  test("its file must be a name in the backdrops folder, never a path", () => {
    const with_ = (file: string) => Picks.safeParse({ ...EMPTY_PICKS, backdrop: { ...made, file, from: { clip: "C:/x.mp4" } } }).success;
    expect(with_("clip-abc-1080x1920.mp4")).toBe(true);
    expect(with_("../reel.config.json")).toBe(false);
    expect(with_("sub/clip.mp4")).toBe(false);
  });
});

describe("the reel's data", () => {
  const root = mkdtempSync(join(tmpdir(), "reel-backdrop-data-"));
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), "[]");
  const picks = chooseBackdrop(EMPTY_PICKS, { file: "swirl-5-1080x1920.mp4", duration: 10 }, { style: "swirl", seed: 5 });
  const state = loadState({ root }, "2026-12-01", picks);

  test("names the background video by its URL, with its loop, strength and whether the stills are over it", () => {
    expect(reelData(state, "http://127.0.0.1:5170").backdrop).toEqual({
      url: "http://127.0.0.1:5170/backdrop/swirl-5-1080x1920.mp4", duration: 10, strength: 0.45, bed: false,
    });
  });

  test("leaves it out when its file is gone, so the render never waits on a missing video", () => {
    expect(reelData(state, "http://127.0.0.1:5170", new Map(), () => false).backdrop).toBeUndefined();
  });

  test("names its frames as pictures once they are made", () => {
    expect(reelData(state, "http://127.0.0.1:5170", new Map(), () => true, () => 300).backdrop).toEqual({
      url: "http://127.0.0.1:5170/backdrop/swirl-5-1080x1920.mp4", duration: 10, strength: 0.45, bed: false,
      frames: { url: "http://127.0.0.1:5170/backdrop/swirl-5-1080x1920.frames/", count: 300 },
    });
  });
});

describe.skipIf(!hasFfmpeg)("making background videos", () => {
  const dir = mkdtempSync(join(tmpdir(), "reel-backdrops-"));

  test("a pattern becomes a video the reel's size and length, made once for the same seed", async () => {
    const made = await makeBackdrop(dir, { style: "hilbert", seed: 2 }, TINY);
    expect(made.file).toBe("hilbert-2-40x72.mp4");
    const p = await probe(join(dir, made.file));
    expect([p.width, p.height]).toEqual([40, 72]);
    expect(p.duration).toBeCloseTo(10, 0);
    const mtime = statSync(join(dir, made.file)).mtimeMs;
    expect(await makeBackdrop(dir, { style: "hilbert", seed: 2 }, TINY)).toEqual(made);
    expect(statSync(join(dir, made.file)).mtimeMs).toBe(mtime);
  }, 60_000);

  test("an own clip becomes a loop of its first seconds, its end crossfaded into its start", async () => {
    const source = join(dir, "own.mp4");
    await makePattern("swirl", 1, source, { width: 64, height: 36, fps: 10 }, 4);
    const made = await makeBackdrop(dir, { clip: source }, TINY);
    expect(made.file).toMatch(/^clip-[0-9a-f]{12}-40x72\.mp4$/);
    expect(made.duration).toBe(3);   // 4 seconds, the last one faded into the first
    const p = await probe(join(dir, made.file));
    expect([p.width, p.height]).toEqual([40, 72]);
    expect(p.duration).toBeCloseTo(3, 0);
    expect((await makeBackdrop(dir, { clip: source }, TINY)).file).toBe(made.file);
  }, 60_000);

  test("its frames are made once, one picture per frame of the loop", async () => {
    const made = await makeBackdrop(dir, { style: "swirl", seed: 3 }, TINY);
    expect(await makeBackdropFrames(dir, made, TINY.fps)).toBe(100);
    const frames = join(dir, framesDirOf(made.file));
    expect(readdirSync(frames).sort()).toEqual(Array.from({ length: 100 }, (_, i) => `${String(i + 1).padStart(4, "0")}.jpg`));
    const mtime = statSync(join(frames, "0001.jpg")).mtimeMs;
    expect(await makeBackdropFrames(dir, made, TINY.fps)).toBe(100);
    expect(statSync(join(frames, "0001.jpg")).mtimeMs).toBe(mtime);
    expect(countFrames(dir, made.file)).toBe(100);
    expect(countFrames(dir, "nothing-40x72.mp4")).toBeUndefined();
  }, 60_000);

  test("a file that is not a video is refused", async () => {
    const text = join(dir, "notes.txt");
    writeFileSync(text, "hello");
    await expect(makeBackdrop(dir, { clip: text }, TINY)).rejects.toThrow(/not a video/);
    await expect(makeBackdrop(dir, { clip: join(dir, "missing.mp4") }, TINY)).rejects.toThrow(/not found/);
  });
});

describe.skipIf(!hasFfmpeg)("the server's background video", () => {
  test("makes a pattern at the reel's size, serves it, and refuses anything else", async () => {
    const root = mkdtempSync(join(tmpdir(), "reel-backdrop-server-"));
    writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026, output: TINY }));
    mkdirSync(join(root, "proxies"));
    const server = createApp({ root }, { publicUrl: "http://127.0.0.1:0", today: "2026-12-01" }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (body: unknown) => fetch(`${base}/api/backdrop`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    try {
      const res = await post({ style: "swirl", seed: 8 });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ file: "swirl-8-40x72.mp4", duration: 10, from: { style: "swirl", seed: 8 } });
      expect(existsSync(join(root, "backdrops", "swirl-8-40x72.mp4"))).toBe(true);
      const video = await fetch(`${base}/backdrop/swirl-8-40x72.mp4`);
      expect(video.status).toBe(200);
      expect(Number(video.headers.get("content-length"))).toBeGreaterThan(1000);
      expect((await fetch(`${base}/backdrop/nothing.mp4`)).status).toBe(404);
      // Before a render, the chosen video's frames are made and served as pictures.
      writeFileSync(join(root, "picks.json"), JSON.stringify(chooseBackdrop(EMPTY_PICKS, { file: "swirl-8-40x72.mp4", duration: 10 }, { style: "swirl", seed: 8 })));
      expect((await fetch(`${base}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
      const frame = await fetch(`${base}/backdrop/swirl-8-40x72.frames/0100.jpg`);
      expect(frame.status).toBe(200);
      expect(frame.headers.get("content-type")).toBe("image/jpeg");
      expect((await (await fetch(`${base}/api/reel`)).json()).backdrop.frames).toEqual({ url: "http://127.0.0.1:0/backdrop/swirl-8-40x72.frames/", count: 100 });
      expect((await fetch(`${base}/backdrop/swirl-8-40x72.frames/0101.jpg`)).status).toBe(404);
      expect((await fetch(`${base}/backdrop/swirl-8-40x72.frames/..%2F..%2Freel.config.json`)).status).toBe(404);
      expect((await fetch(`${base}/backdrop/..%2Fproxies/0001.jpg`)).status).toBe(404);
      expect((await fetch(`${base}/backdrop/..%2Freel.config.json`)).status).toBe(404);
      expect((await post({ style: "plaid", seed: 1 })).status).toBe(400);
      const missing = await post({ clip: join(root, "nope.mp4") });
      expect(missing.status).toBe(400);
      expect((await missing.json()).error).toMatch(/was not found/);
    } finally {
      server.close();
    }
  }, 60_000);
});
