import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runIngest } from "../src/ingest/run";
import { createApp } from "../src/server/app";
import { pastedDir } from "../src/server/pasted";
import { nightDate } from "../src/shared/dates";
import { MediaItem } from "../src/shared/schema";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test.skipIf(process.platform !== "win32")("the pasted folder is the same however the repo and workspace paths are spelled", () => {
  const real = mkdtempSync(join(tmpdir(), "reel-Spelling-"));
  expect(pastedDir(real.toUpperCase(), { root: real.toLowerCase() })).toBe(pastedDir(real, { root: real }));
});

test("each workspace gets its own pasted folder under the repo", () => {
  const a = pastedDir("/repo", { root: "/work/one" });
  const b = pastedDir("/repo", { root: "/work/two" });
  expect(a).not.toBe(b);
  for (const d of [a, b]) expect(d).toMatch(/[\\/]repo[\\/]pasted[\\/][0-9a-f]{12}$/);
});

describe.skipIf(!hasFfmpeg)("pasting and dropping onto a square", () => {
  const root = mkdtempSync(join(tmpdir(), "reel-upload-"));
  const pasted = join(root, "pasted-here");
  const images: Buffer[] = [];
  let base = "";
  let close = () => {};

  beforeAll(async () => {
    writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
    writeFileSync(join(root, "events.json"), JSON.stringify([{ date: "2026-03-13", until: "2026-03-14", name: "Alpha", kind: "festival" }]));
    for (const colour of ["red", "blue"]) {
      const file = join(root, `${colour}.png`);
      spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=32x32`, "-frames:v", "1", file]);
      images.push(readFileSync(file));
    }
    const srv = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01", pastedDir: pasted }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    close = () => srv.close();
  }, 60_000);
  afterAll(() => close());

  const upload = (body: Buffer | string, q: { event?: string; day?: string; name?: string }, type = "application/octet-stream") =>
    fetch(`${base}/api/upload?${new URLSearchParams(q as Record<string, string>)}`, { method: "POST", headers: { "content-type": type }, body: body as unknown as BodyInit });
  const alpha = { event: "2026-03-13-alpha", day: "2026-03-14", name: "image.png" };
  const files = () => (existsSync(pasted) ? readdirSync(pasted) : []);
  const saved = () => MediaItem.array().parse(JSON.parse(readFileSync(join(root, "media.json"), "utf8")));

  test("a pasted image is stored, imported on the square's day and listed in media.json", async () => {
    const res = await upload(images[0], alpha);
    expect(res.status).toBe(200);
    const { media } = (await res.json()) as { media: MediaItem };
    expect(media.timeSource).toBe("assigned");
    expect(nightDate(media.takenAt, 6)).toBe("2026-03-14");
    expect(files().filter((f) => f.startsWith("2026-03-14-"))).toHaveLength(1);
    expect(saved().map((m) => m.id)).toContain(media.id);
    const state = await (await fetch(`${base}/api/state`)).json();
    expect(state.media.map((m: MediaItem) => m.id)).toContain(media.id);
  });

  test("the same image pasted twice on one day is one item; on another day it is a second", async () => {
    const first = (await (await upload(images[1], alpha)).json()).media.id;
    const again = (await (await upload(images[1], alpha)).json()).media.id;
    const otherDay = (await (await upload(images[1], { ...alpha, day: "2026-03-13" })).json()).media.id;
    expect(again).toBe(first);
    expect(otherDay).not.toBe(first);
  });

  test("uploads must be sent as octet-stream", async () => {
    expect((await upload(images[0], alpha, "text/plain")).status).toBe(415);
  });

  test("bad uploads are refused and leave nothing behind", async () => {
    const before = files().sort();
    const wrongType = await upload("hello", { ...alpha, name: "notes.txt" });
    expect(wrongType.status).toBe(400);
    expect((await wrongType.json()).error).toMatch(/Photos and videos only/);
    expect((await upload(Buffer.alloc(0), alpha)).status).toBe(400);
    expect((await upload(images[0], { ...alpha, event: "2026-01-01-nothing" })).status).toBe(404);
    expect((await upload(images[0], { ...alpha, day: "2026-03-20" })).status).toBe(400);
    const escape = await upload(images[0], { ...alpha, day: "2026-03-13/../../escape" });
    expect(escape.status).toBe(400);
    expect((await escape.json()).error).toMatch(/is not a date/);
    expect((await upload("not really a png", { ...alpha, name: "broken.png" })).status).toBe(400);
    expect(files().sort()).toEqual(before);
  });

  test("a pasted item keeps its day through a re-import", async () => {
    const before = saved().filter((m) => m.timeSource === "assigned");
    await runIngest({ root }, { extraFolders: [pasted] });
    const after = saved().filter((m) => m.timeSource === "assigned");
    expect(after.map((m) => [m.id, m.takenAt]).sort()).toEqual(before.map((m) => [m.id, m.takenAt]).sort());
  }, 60_000);

  test("a pasted file missing from media.json is imported again on the day in its name", async () => {
    writeFileSync(join(root, "media.json"), "[]");
    await runIngest({ root }, { extraFolders: [pasted] });
    const days = saved().map((m) => [m.timeSource, nightDate(m.takenAt, 6)].join(" ")).sort();
    expect(days).toEqual(["assigned 2026-03-13", "assigned 2026-03-14", "assigned 2026-03-14"]);
  }, 60_000);
});
