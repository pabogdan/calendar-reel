import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { importInstagram } from "../src/instagram/run";
import { MediaItem } from "../src/shared/schema";
import { ts, writeExport, type FakeItem } from "./instagram-fixture";

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0;

/** A one-second portrait clip, or a still, so ingest has something real to read. */
function makeFile(path: string) {
  const video = path.endsWith(".mp4");
  const args = video
    ? ["-f", "lavfi", "-i", "testsrc=size=180x320:rate=10:duration=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"]
    : ["-f", "lavfi", "-i", "testsrc=size=180x320", "-frames:v", "1"];
  const r = spawnSync("ffmpeg", ["-y", "-v", "error", ...args, path]);
  if (r.status !== 0) throw new Error(r.stderr.toString());
}

const AWAY = { lat: 64.14, lon: -21.94 };
const HOME = { lat: 45.76, lon: 4.84 };
const stories: FakeItem[] = [
  { uri: "media/stories/202603/1.mp4", at: ts("2026-03-01T20:00:00Z"), title: "Gig night", reach: 40, gps: HOME },
  { uri: "media/stories/202603/2.mp4", at: ts("2026-03-01T21:00:00Z"), reach: 400, gps: HOME },
  { uri: "media/stories/202605/3.jpg", at: ts("2026-05-10T12:00:00Z"), title: "Away", gps: AWAY },
  { uri: "media/stories/202605/4.mp4", at: ts("2026-05-11T12:00:00Z"), reach: 90, gps: AWAY },
  { uri: "media/stories/202512/5.mp4", at: ts("2025-12-01T12:00:00Z"), reach: 9999, gps: HOME },
];

const read = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));

describe.skipIf(!hasFfmpeg)("importing a download into a new workspace", () => {
  const download = mkdtempSync(join(tmpdir(), "reel-igdl-"));
  writeExport(download, { stories }, { nested: true, files: (path) => makeFile(path) });
  const ws = { root: mkdtempSync(join(tmpdir(), "reel-igws-")) };
  const lines: string[] = [];
  let first: Awaited<ReturnType<typeof importInstagram>>;

  test("writes a config, events, trips, footage and picks", async () => {
    first = await importInstagram(download, ws, { year: 2026, timezone: "Europe/Amsterdam", log: (l) => lines.push(l) });
    expect(read(ws.root, "reel.config.json")).toEqual({ media: [join(ws.root, "instagram")], timezone: "Europe/Amsterdam", year: 2026 });
    expect(readdirSync(join(ws.root, "instagram")).sort()).toEqual([
      "IG_story_20260301T200000Z_1.mp4", "IG_story_20260301T210000Z_2.mp4",
      "IG_story_20260510T120000Z_3.jpg", "IG_story_20260511T120000Z_4.mp4",
    ]);
    expect(read(ws.root, "events.json").map((e: { date: string; name: string }) => [e.date, e.name])).toEqual([
      ["2026-03-01", "Gig night"], ["2026-05-10", "Away"], ["2026-05-11", "Story"],
    ]);
    expect(read(ws.root, "trips.json")).toEqual([{ from: "2026-05-10", to: "2026-05-11", kind: "other" }]);
    const media = MediaItem.array().parse(read(ws.root, "media.json"));
    expect(media).toHaveLength(4);
    expect(media.every((m) => m.timeSource === "filename")).toBe(true);
    const picks = read(ws.root, "picks.json");
    const idOf = (name: string) => media.find((m) => m.path.endsWith(name))!.id;
    expect(picks.opening).toEqual({ media: idOf("_2.mp4") });
    expect(picks.dives).toEqual([{ media: idOf("_4.mp4") }]);
    expect(first).toMatchObject({ copied: 4, events: 3, trips: 1 });
    expect(lines.join("\n")).toMatch(/64\.1.*-21\.9/);
  }, 120_000);

  test("a second run copies nothing again and keeps what the person changed", async () => {
    const events = [{ date: "2026-03-01", name: "Renamed", kind: "concert" }];
    writeFileSync(join(ws.root, "events.json"), JSON.stringify(events));
    writeFileSync(join(ws.root, "trips.json"), JSON.stringify([{ from: "2026-05-10", to: "2026-05-11", kind: "fun", label: "Somewhere" }]));
    const picks = { events: {}, hidden: [], added: [], opening: { media: "x" }, dives: [{ media: "y" }] };
    writeFileSync(join(ws.root, "picks.json"), JSON.stringify(picks));
    const again = await importInstagram(download, ws, { year: 2026, timezone: "Europe/Amsterdam" });
    expect(again).toMatchObject({ copied: 0, events: 0, trips: 0 });
    expect(read(ws.root, "events.json")).toEqual(events);
    expect(read(ws.root, "picks.json")).toEqual(picks);
  }, 60_000);

  test("adds nights no event covers to events kept by the person, when asked", async () => {
    const added = await importInstagram(download, ws, { year: 2026, timezone: "Europe/Amsterdam", moments: true });
    expect(added.events).toBe(2);
    expect(read(ws.root, "events.json").map((e: { name: string }) => e.name)).toEqual(["Renamed", "Away", "Story"]);
  }, 60_000);

  test("adds its folder to an existing config's media folders once", async () => {
    const other = { root: mkdtempSync(join(tmpdir(), "reel-igws-")) };
    writeFileSync(join(other.root, "reel.config.json"), JSON.stringify({ media: ["/photos"], timezone: "Europe/Amsterdam", year: 2026 }));
    writeFileSync(join(other.root, "events.json"), "[]");
    await importInstagram(download, other, {});
    await importInstagram(download, other, {});
    expect(read(other.root, "reel.config.json").media).toEqual(["/photos", join(other.root, "instagram")]);
    expect(existsSync(join(other.root, "trips.json"))).toBe(true);
  }, 120_000);
});
