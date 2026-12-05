import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { prepareDemoWorkspace } from "../examples/demo/make-media";
import { probe } from "../src/ingest/probe";
import { makeVideoCopies } from "../src/ingest/importFile";
import { runIngest } from "../src/ingest/run";
import { MediaItem } from "../src/shared/schema";

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0;

describe.skipIf(!hasFfmpeg)("ingest on the demo media", () => {
  const ws = { root: mkdtempSync(join(tmpdir(), "reel-ingest-")) };
  let files = 0;

  beforeAll(async () => {
    files = await prepareDemoWorkspace(ws.root);
    writeFileSync(join(ws.root, "media", "notes.txt"), "not media");
  }, 120_000);

  const saved = () => MediaItem.array().parse(JSON.parse(readFileSync(join(ws.root, "media.json"), "utf8")));

  test("an interrupted run leaves a valid media.json and the next run finishes the job", async () => {
    const stop = new AbortController();
    let done = 0;
    const first = await runIngest(ws, { signal: stop.signal, log: (line) => { if (line.startsWith("added") && ++done === 5) stop.abort(); } });
    expect(first.added).toBeGreaterThanOrEqual(5);
    expect(first.added).toBeLessThan(files);
    expect(saved()).toHaveLength(first.added);

    const second = await runIngest(ws, {});
    expect(second.kept).toBe(first.added);
    expect(first.added + second.added).toBe(files);
  }, 180_000);

  test("every demo file has a thumbnail on disk", () => {
    const items = saved();
    expect(items).toHaveLength(files);
    for (const item of items) expect(existsSync(join(ws.root, "proxies", item.files.thumb))).toBe(true);
    for (const v of items.filter((i) => i.type === "video")) {
      expect(v.files.small && v.files.large).toBeTruthy();
      expect(v.duration).toBeGreaterThan(0);
      expect(v.codec).toBe("h264");
      // Only the thumbnail is made now; the playable copies when first needed (see makeVideoCopies).
      expect(existsSync(join(ws.root, "proxies", v.files.small!))).toBe(false);
      expect(existsSync(join(ws.root, "proxies", v.files.large!))).toBe(false);
    }
  });

  test("a rotated clip is reported upright, and both its copies, made later from one read, are upright", async () => {
    const rotated = saved().find((i) => i.path.includes("rotated"))!;
    expect(rotated.timeSource).toBe("video-meta");
    expect(rotated.height).toBeGreaterThan(rotated.width);
    await makeVideoCopies(rotated, join(ws.root, "proxies"));
    const small = await probe(join(ws.root, "proxies", rotated.files.small!));
    const large = await probe(join(ws.root, "proxies", rotated.files.large!));
    expect(small.height).toBeGreaterThan(small.width);
    expect(large.height).toBe(720);
    expect(small.height).toBe(240);
  }, 60_000);

  test("a portrait photo stored sideways with EXIF orientation 6 is proxied upright, turned once", async () => {
    const portrait = saved().find((i) => i.path.includes("portrait"))!;
    expect(portrait.height).toBeGreaterThan(portrait.width);
    const large = await probe(join(ws.root, "proxies", portrait.files.large!));
    expect(large.height).toBeGreaterThan(large.width);
  });

  test("a folder with a comma and accented letters is read", () => {
    expect(saved().some((i) => i.folder === "Live, Ünïcode")).toBe(true);
  });

  test("an unsupported file is listed as skipped, not fatal; a further run does no work", async () => {
    const again = await runIngest(ws, {});
    expect(again.added).toBe(0);
    expect(again.kept).toBe(files);
    expect(again.skipped).toEqual([{ path: join(ws.root, "media", "notes.txt"), reason: "unsupported type" }]);
  });

  const config = () => JSON.parse(readFileSync(join(ws.root, "reel.config.json"), "utf8"));
  const setConfig = (c: object) => writeFileSync(join(ws.root, "reel.config.json"), JSON.stringify(c));

  test("a media folder that is missing (unplugged disk) keeps its items", async () => {
    const media = join(ws.root, "media");
    renameSync(media, join(ws.root, "media-away"));
    try {
      const r = await runIngest(ws, {});
      expect(r.kept).toBe(files);
      expect(saved()).toHaveLength(files);
      expect(r.skipped.some((s) => s.reason === "folder not found")).toBe(true);
    } finally {
      renameSync(join(ws.root, "media-away"), media);
    }
  });

  test("kept items follow a changed time zone without being read again", async () => {
    const original = config();
    setConfig({ ...original, timezone: "Asia/Tokyo" });
    try {
      await runIngest(ws, {});
      const video = saved().find((i) => i.type === "video" && i.timeSource === "video-meta")!;
      expect(video.takenAt).toMatch(/\+09:00$/);
    } finally {
      setConfig(original);
      await runIngest(ws, {});
    }
  });

  test("rebuilding media.json reuses the proxies already made", async () => {
    const video = saved().find((i) => i.type === "video")!;
    const thumb = join(ws.root, "proxies", video.files.thumb);
    const before = statSync(thumb).mtimeMs;
    rmSync(join(ws.root, "media.json"));
    const r = await runIngest(ws, {});
    expect(r.added).toBe(files);
    expect(statSync(thumb).mtimeMs).toBe(before);
  }, 120_000);

  test("progress is saved at least every 5 files, before they are reported", async () => {
    rmSync(join(ws.root, "media.json"));
    const seen: number[] = [];
    let done = 0;
    await runIngest(ws, { log: (line) => { if (line.startsWith("added") && ++done % 5 === 0) seen.push(saved().length); } });
    expect(seen.length).toBeGreaterThan(0);
    seen.forEach((n, i) => expect(n).toBeGreaterThanOrEqual((i + 1) * 5));
  }, 120_000);

  test("a file that disappeared is dropped from media.json", async () => {
    const gone = saved().find((i) => i.type === "photo")!;
    rmSync(gone.path);
    await runIngest(ws, {});
    expect(saved().some((i) => i.id === gone.id)).toBe(false);
  });
});
