import { spawnSync } from "node:child_process";
import { request as httpRequest } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../src/server/app";
import { loadState } from "../src/server/state";
import { media } from "./helpers";

const root = mkdtempSync(join(tmpdir(), "reel-server-"));
const ws = { root };
const inYear = media("2026-03-13T21:00:00+01:00", { type: "video", duration: 8, files: { large: "a/large.mp4", small: "a/small.mp4", thumb: "a/thumb.jpg", posters: ["a/poster-1.jpg"] } });
const lastYear = media("2025-03-13T21:00:00+01:00", { files: { thumb: "b/thumb.jpg", posters: [] } });

let base = "";
let release: () => void = () => {};
let close: () => void;

beforeAll(async () => {
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), JSON.stringify([{ date: "2026-03-13", name: "Alpha", kind: "concert" }]));
  writeFileSync(join(root, "media.json"), JSON.stringify([inYear, lastYear]));
  mkdirSync(join(root, "proxies", "a"), { recursive: true });
  writeFileSync(join(root, "proxies", "a", "small.mp4"), "0123456789abcdefghij");
  const app = createApp(ws, {
    publicUrl: "http://127.0.0.1:0",
    today: "2026-12-01",
    render: () => new Promise((resolve) => (release = () => resolve("done.mp4"))),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
afterAll(() => close());

test("state lists only this year's media, with matches and suggestions", async () => {
  const s = await (await fetch(`${base}/api/state`)).json();
  expect(s.media.map((m: { id: string }) => m.id)).toEqual([inYear.id]);
  expect(s.matched.byEvent["2026-03-13-alpha"]).toEqual([inYear.id]);
  expect(s.resolved.events[0].reviewed).toBe(false);
  expect(s.cells).toHaveLength(365);
});

test("without `until` the year runs up to today: later events are left out", async () => {
  const later = mkdtempSync(join(tmpdir(), "reel-until-"));
  writeFileSync(join(later, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(later, "events.json"), JSON.stringify([
    { date: "2026-11-20", name: "Past", kind: "concert" },
    { date: "2026-12-20", name: "Coming", kind: "concert" },
  ]));
  const s = loadState({ root: later }, "2026-12-01");
  expect(s.resolved.events.map((r) => r.event.name)).toEqual(["Past"]);
  expect(s.closing).toBe("2026 · 1 event");
  expect(loadState({ root: later }, "2027-01-15").resolved.events).toHaveLength(2);   // after the year: all of it
});

test("invalid picks are refused and the file is left alone", async () => {
  const res = await fetch(`${base}/api/picks`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ hidden: "nope" }) });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/hidden/);
  expect(() => readFileSync(join(root, "picks.json"))).toThrow();
});

test("valid picks are saved and change what resolves", async () => {
  const picks = { events: { "2026-03-13-alpha": { items: [], feature: true } }, hidden: [], added: [] };
  const res = await fetch(`${base}/api/picks`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(picks) });
  expect(res.status).toBe(200);
  expect((await res.json()).resolved.events[0]).toMatchObject({ reviewed: true, feature: true, items: [] });
  expect(JSON.parse(readFileSync(join(root, "picks.json"), "utf8")).events).toEqual(picks.events);
});

test("media is served by id with range requests and CORS", async () => {
  const res = await fetch(`${base}/media/${inYear.id}/small`, { headers: { Range: "bytes=0-9", Origin: "http://localhost:3000" } });
  expect(res.status).toBe(206);
  expect(await res.text()).toBe("0123456789");
  expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
});

test("other websites cannot read the state; local tools can read media and reel data", async () => {
  const evil = await fetch(`${base}/api/state`, { headers: { Origin: "https://evil.example" } });
  expect(evil.headers.get("access-control-allow-origin")).toBeNull();
  const studio = await fetch(`${base}/api/reel`, { headers: { Origin: "http://localhost:3000" } });
  expect(studio.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
  const media = await fetch(`${base}/media/${inYear.id}/small`, { headers: { Origin: "https://evil.example" } });
  expect(media.headers.get("access-control-allow-origin")).toBeNull();
});

test("requests for another host name (DNS rebinding) are refused", async () => {
  const { port } = new URL(base);
  const status = await new Promise<number>((resolve) => {
    httpRequest({ host: "127.0.0.1", port, path: "/api/state", headers: { Host: `evil.example:${port}` } }, (res) => resolve(res.statusCode!)).end();
  });
  expect(status).toBe(403);
});

test("serving media only looks up the media index, not the whole state", async () => {
  const quick = mkdtempSync(join(tmpdir(), "reel-quick-"));
  writeFileSync(join(quick, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(quick, "events.json"), "{ not json");
  writeFileSync(join(quick, "media.json"), JSON.stringify([inYear]));
  mkdirSync(join(quick, "proxies", "a"), { recursive: true });
  writeFileSync(join(quick, "proxies", "a", "small.mp4"), "x");
  const srv = createApp({ root: quick }, { publicUrl: "http://x" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  try {
    expect((await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/media/${inYear.id}/small`)).status).toBe(200);
  } finally {
    srv.close();
  }
});

test("unknown ids, unknown variants and path tricks are 404", async () => {
  expect((await fetch(`${base}/media/nope/small`)).status).toBe(404);
  expect((await fetch(`${base}/media/${inYear.id}/original`)).status).toBe(404);
  expect((await fetch(`${base}/media/..%2f..%2fpackage.json/large`)).status).toBe(404);
});

test("reel data uses absolute URLs by id and carries a storyboard", async () => {
  const r = await (await fetch(`${base}/api/reel`)).json();
  expect(r.media[inYear.id].small).toBe(`http://127.0.0.1:0/media/${inYear.id}/small`);
  expect(r.media[inYear.id].day).toBe("2026-03-13");
  expect(JSON.stringify(r)).not.toContain(inYear.path);
  expect(r.storyboard.totalFrames).toBe(1050);
  expect(r.closing).toBe("2026 · 1 event · 1 video");
});

test("footage hidden in the picker never reaches the reel, not even the footage bed", async () => {
  const file = join(root, "picks.json");
  const before = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  writeFileSync(file, JSON.stringify({ events: {}, hidden: [inYear.id], added: [] }));
  try {
    const r = await (await fetch(`${base}/api/reel`)).json();
    expect(r.media[inYear.id]).toBeUndefined();
  } finally {
    if (before === undefined) writeFileSync(file, JSON.stringify({ events: {}, hidden: [], added: [] }));
    else writeFileSync(file, before);
  }
});

test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)("the opening gets a full-size copy of its window, made ahead of the render, never half-written", async () => {
  const hqRoot = mkdtempSync(join(tmpdir(), "reel-hq-"));
  const clip = join(hqRoot, "clip.mp4");
  spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=8", "-pix_fmt", "yuv420p", clip]);
  const video = media("2026-03-13T21:00:00+01:00", { path: clip, type: "video", duration: 8, files: { small: "v/small.mp4", large: "v/large.mp4", thumb: "v/thumb.jpg", posters: [] } });
  writeFileSync(join(hqRoot, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(hqRoot, "events.json"), JSON.stringify([{ date: "2026-03-13", name: "Alpha", kind: "concert" }]));
  writeFileSync(join(hqRoot, "media.json"), JSON.stringify([video]));
  writeFileSync(join(hqRoot, "picks.json"), JSON.stringify({ opening: { media: video.id, in: 3, out: 5 }, events: {}, hidden: [], added: [] }));
  // what an interrupted earlier copy leaves behind
  mkdirSync(join(hqRoot, "proxies", video.id), { recursive: true });
  writeFileSync(join(hqRoot, "proxies", video.id, "hq-2.5-5.5.tmp.mp4"), "half a file");
  const srv = createApp({ root: hqRoot }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const before = await (await fetch(`${url}/api/reel`)).json();
    expect(before.media[video.id].hq).toBeUndefined();            // the reel data never waits for the copy
    expect((await (await fetch(`${url}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).hq).toBe(true);
    const after = await (await fetch(`${url}/api/reel`)).json();
    expect(after.media[video.id]).toMatchObject({ hq: `http://x/media/${video.id}/hq-2.5-5.5`, hqStart: 2.5 });
    expect(existsSync(join(hqRoot, "proxies", video.id, "hq-2.5-5.5.mp4"))).toBe(true);
    expect((await fetch(`${url}/media/${video.id}/hq-2.5-5.5`)).status).toBe(200);
    expect((await fetch(`${url}/media/${video.id}/hq-2.5-5.5.tmp`)).status).toBe(404);
  } finally {
    srv.close();
  }
}, 60_000);

test("reel data still loads when the opening's full-size copy cannot be made", async () => {
  const r = await (await fetch(`${base}/api/reel`)).json();
  expect(r.media[inYear.id].hq).toBeUndefined();
  expect(r.media[inYear.id].large).toBeDefined();
});

test("a render cannot be started by a plain form post from another site", async () => {
  expect((await fetch(`${base}/api/render`, { method: "POST", headers: { "content-type": "text/plain" }, body: "x" })).status).toBe(415);
});

test("only one render runs at a time", async () => {
  const post = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
  expect((await fetch(`${base}/api/render`, post)).status).toBe(202);
  expect((await fetch(`${base}/api/render`, post)).status).toBe(409);
  expect((await (await fetch(`${base}/api/render`)).json()).state).toBe("running");
  release();
  await new Promise((r) => setTimeout(r, 20));
  expect(await (await fetch(`${base}/api/render`)).json()).toMatchObject({ state: "done", output: "done.mp4" });
});

test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)("the opening's full-size copy of an HDR clip is tone-mapped, even for media read before HDR was noted", async () => {
  const hqRoot = mkdtempSync(join(tmpdir(), "reel-hq-hdr-"));
  const clip = join(hqRoot, "clip.mp4");
  const made = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=4", "-c:v", "libx265",
    "-pix_fmt", "yuv420p10le", "-vf", "setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc", "-x265-params", "log-level=none", clip]);
  if (made.status !== 0) return;
  const video = media("2026-03-13T21:00:00+01:00", { path: clip, type: "video", duration: 4, files: { small: "v/small.mp4", thumb: "v/thumb.jpg", posters: [] } });
  writeFileSync(join(hqRoot, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(hqRoot, "events.json"), JSON.stringify([{ date: "2026-03-13", name: "Alpha", kind: "concert" }]));
  writeFileSync(join(hqRoot, "media.json"), JSON.stringify([video]));
  writeFileSync(join(hqRoot, "picks.json"), JSON.stringify({ opening: { media: video.id, in: 1, out: 2 }, events: {}, hidden: [], added: [] }));
  const srv = createApp({ root: hqRoot }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  try {
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    expect((await (await fetch(`${url}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).hq).toBe(true);
    const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0",
      join(hqRoot, "proxies", video.id, "hq-0.5-2.5.mp4")], { encoding: "utf8" });
    expect(out.stdout.trim()).toBe("bt709");
  } finally {
    srv.close();
  }
}, 60_000);

test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)("an untrimmed opening clip gets a full-size copy of only the seconds the opening shows", async () => {
  const hqRoot = mkdtempSync(join(tmpdir(), "reel-hq-long-"));
  const clip = join(hqRoot, "clip.mp4");
  spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=20", "-pix_fmt", "yuv420p", clip]);
  const video = media("2026-03-13T21:00:00+01:00", { path: clip, type: "video", duration: 20, files: { small: "v/small.mp4", thumb: "v/thumb.jpg", posters: [] } });
  writeFileSync(join(hqRoot, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(hqRoot, "events.json"), JSON.stringify([{ date: "2026-03-13", name: "Alpha", kind: "concert" }]));
  writeFileSync(join(hqRoot, "media.json"), JSON.stringify([video]));
  writeFileSync(join(hqRoot, "picks.json"), JSON.stringify({ opening: { media: video.id }, events: {}, hidden: [], added: [] }));
  const srv = createApp({ root: hqRoot }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  try {
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    await fetch(`${url}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect((await (await fetch(`${url}/api/reel`)).json()).media[video.id].hq).toBe(`http://x/media/${video.id}/hq-0.0-5.0`);   // 2 s opening + 2.5 s pull-back + 0.5 s margin
  } finally {
    srv.close();
  }
}, 60_000);

test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)("the player gets an H.264 original as it is; any other clip waits for its copies, made in one go", async () => {
  const root = mkdtempSync(join(tmpdir(), "reel-copies-later-"));
  const h264 = join(root, "plain.mp4");
  const hevc = join(root, "phone.mov");
  spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=2", "-pix_fmt", "yuv420p", h264]);
  spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=2", "-c:v", "libx265", "-x265-params", "log-level=error", "-pix_fmt", "yuv420p", hevc]);
  const files = (dir: string) => ({ small: `${dir}/small.mp4`, large: `${dir}/large.mp4`, thumb: `${dir}/thumb.jpg`, posters: [] });
  const plain = media("2026-03-13T21:00:00+01:00", { path: h264, type: "video", duration: 2, codec: "h264", files: files("p") });
  const phone = media("2026-03-13T21:05:00+01:00", { path: hevc, type: "video", duration: 2, files: files("h") });   // codec not noted: asked of the file
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "media.json"), JSON.stringify([plain, phone]));
  const srv = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const url = (m: { id: string }, v: string) => `http://127.0.0.1:${(srv.address() as AddressInfo).port}/media/${m.id}/${v}`;
  try {
    const original = await fetch(url(plain, "large"));
    expect(original.status).toBe(200);
    expect(Number(original.headers.get("content-length"))).toBe(readFileSync(h264).length);
    expect(existsSync(join(root, "proxies", "p", "large.mp4"))).toBe(false);

    const copy = await fetch(url(phone, "large"));
    expect(copy.status).toBe(200);
    expect((await copy.arrayBuffer()).byteLength).toBe(readFileSync(join(root, "proxies", "h", "large.mp4")).length);
    expect(existsSync(join(root, "proxies", "h", "small.mp4"))).toBe(true);   // made in the same go

    expect((await fetch(url(plain, "small"))).status).toBe(200);              // the reel's square needs a copy even so
    expect(existsSync(join(root, "proxies", "p", "small.mp4"))).toBe(true);
  } finally {
    srv.close();
  }
}, 60_000);
