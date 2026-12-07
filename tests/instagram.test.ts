import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { clearlyOtherYear, resolveTakenAt } from "../src/ingest/time";
import { readExport } from "../src/instagram/read";
import { fillPicks, igFileName, suggestMoments, suggestTrips } from "../src/instagram/plan";
import { EMPTY_PICKS } from "../src/shared/schema";
import { config, ev, media } from "./helpers";
import { mangle, ts, writeExport, writeHtmlExport } from "./instagram-fixture";

const tmp = () => mkdtempSync(join(tmpdir(), "reel-ig-"));
const HOME = { lat: 45.76, lon: 4.84 };
const AWAY = { lat: 64.14, lon: -21.94 };

describe("file names with a UTC time", () => {
  const mtime = new Date("2030-01-01T00:00:00Z");

  test("are placed at that instant, shown in the home zone", () => {
    const r = resolveTakenAt({ fileName: "IG_story_20260903T193000Z_123.mp4", fileMtime: mtime }, "Europe/Amsterdam", []);
    expect(r).toEqual({ takenAt: "2026-09-03T21:30:00.000+02:00", timeSource: "filename" });
  });

  test("are shown in a trip's own zone during that trip", () => {
    const trips = [{ from: "2026-09-01", to: "2026-09-06", kind: "fun" as const, timezone: "Asia/Seoul" }];
    const r = resolveTakenAt({ fileName: "IG_story_20260903T193000Z_123.mp4", fileMtime: mtime }, "Europe/Amsterdam", trips);
    expect(r.takenAt).toBe("2026-09-04T04:30:00.000+09:00");
  });

  test("say plainly when they are from another year, so the file is passed over unread", () => {
    expect(clearlyOtherYear("IG_story_20250506T193000Z_1.mp4", 2026)).toBe(2025);
    expect(clearlyOtherYear("IG_story_20260506T193000Z_1.mp4", 2026)).toBeUndefined();
  });
});

describe("reading a download", () => {
  test("gives every story, reel and post item with its time, caption, reach and place", () => {
    const dir = tmp();
    writeExport(dir, {
      stories: [
        { uri: "media/stories/202609/1.mp4", at: ts("2026-09-03T19:30:00Z"), title: "Café night 🎸", reach: 80, gps: AWAY },
        { uri: "media/stories/202609/2.heic", at: ts("2026-09-03T20:00:00Z") },
      ],
      reels: [{ uri: "media/reels/202609/3.mp4", at: ts("2026-09-10T10:00:00Z"), title: "A reel", reach: 900 }],
      posts: [{ title: "Two pictures", at: ts("2026-10-01T10:00:00Z"), media: [
        { uri: "media/posts/4.jpg", at: ts("2026-10-01T10:00:00Z") },
        { uri: "media/posts/5.jpg", at: ts("2026-10-01T10:00:00Z") },
      ] }],
    });
    const items = readExport(dir);
    expect(items.map((i) => [i.kind, i.uri, i.video])).toEqual([
      ["story", "media/stories/202609/1.mp4", true],
      ["story", "media/stories/202609/2.heic", false],
      ["reel", "media/reels/202609/3.mp4", true],
      ["post", "media/posts/4.jpg", false],
      ["post", "media/posts/5.jpg", false],
    ]);
    expect(items[0]).toMatchObject({ at: ts("2026-09-03T19:30:00Z"), caption: "Café night 🎸", reach: 80, gps: AWAY });
    expect(items[1].caption).toBeUndefined();
    expect(items[2].reach).toBe(900);
    expect(items[3].caption).toBe("Two pictures");
    expect(items[0].path).toBe(join(dir, "media", "stories", "202609", "1.mp4"));
  });

  test("finds the download inside the folder it was unpacked into", () => {
    const dir = tmp();
    writeExport(dir, { stories: [{ uri: "media/stories/202609/1.mp4", at: ts("2026-09-03T19:30:00Z") }] }, { nested: true });
    expect(readExport(dir)).toHaveLength(1);
  });

  test("leaves out items whose file is not in the download", () => {
    const dir = tmp();
    const base = writeExport(dir, { stories: [{ uri: "media/stories/202609/1.mp4", at: 1 }, { uri: "media/stories/202609/2.mp4", at: 2 }] });
    writeFileSync(join(base, "your_instagram_activity", "media", "stories.json"), JSON.stringify({ ig_stories: [
      { uri: "media/stories/202609/1.mp4", creation_timestamp: 1 }, { uri: "media/stories/202609/9.mp4", creation_timestamp: 3 },
    ] }));
    expect(readExport(dir).map((i) => i.uri)).toEqual(["media/stories/202609/1.mp4"]);
  });

  test("says to ask for the JSON format when given the HTML one", () => {
    const dir = tmp();
    writeHtmlExport(dir);
    expect(() => readExport(dir)).toThrow(/JSON/);
  });

  test("says what it looked for when the folder is not a download at all", () => {
    expect(() => readExport(tmp())).toThrow(/your_instagram_activity/);
  });

  test("undoes Instagram's mangled text", () => {
    expect(mangle("Ærøskøbing café")).not.toBe("Ærøskøbing café");
    const dir = tmp();
    writeExport(dir, { stories: [{ uri: "media/stories/202601/1.jpg", at: 1, title: "Ærøskøbing café ❤️" }] });
    expect(readExport(dir)[0].caption).toBe("Ærøskøbing café ❤️");
  });
});

const item = (over: Partial<ReturnType<typeof readExport>[number]> & { at: number }) => ({
  kind: "story" as const, uri: `media/stories/x/${over.at}.mp4`, path: `/dl/${over.at}.mp4`, video: true, ...over,
});

describe("planning", () => {
  test("names each file by kind, UTC time and its own name", () => {
    expect(igFileName(item({ at: ts("2026-09-03T19:30:05Z"), uri: "media/stories/202609/987.mp4" }))).toBe("IG_story_20260903T193005Z_987.mp4");
    expect(igFileName(item({ kind: "post", at: ts("2026-01-02T03:04:05Z"), uri: "media/posts/55.heic" }))).toBe("IG_post_20260102T030405Z_55.heic");
  });

  test("suggests one event per night with stories that no event covers, named from a caption", () => {
    const items = [
      item({ at: ts("2026-03-01T20:00:00Z"), caption: "Gig with @someband\nsecond line" }),
      item({ at: ts("2026-03-01T23:30:00Z") }), // 00:30 in Amsterdam: still the night of 1 March
      item({ at: ts("2026-03-05T12:00:00Z") }),
      item({ at: ts("2026-03-09T12:00:00Z"), caption: "Covered already" }),
      item({ at: ts("2025-12-31T12:00:00Z"), caption: "Last year" }),
      item({ kind: "post", at: ts("2026-03-20T12:00:00Z"), caption: "A post is not a night out" }),
    ];
    const events = [ev("2026-03-09", "Known show")];
    const moments = suggestMoments(items, config(), [], events);
    expect(moments).toEqual([
      { id: "2026-03-01-gig-with-someband", date: "2026-03-01", name: "Gig with @someband", kind: "story" },
      { id: "2026-03-05-story", date: "2026-03-05", name: "Story", kind: "story" },
    ]);
  });

  test("names a night after its most-reached captioned story, cut short at a word", () => {
    const items = [
      item({ at: ts("2026-03-01T18:00:00Z"), caption: "Quiet one", reach: 10 }),
      item({ at: ts("2026-03-01T19:00:00Z"), caption: "A very long caption that goes on well past forty characters", reach: 50 }),
    ];
    expect(suggestMoments(items, config(), [], [])[0].name).toBe("A very long caption that goes on well…");
  });

  test("does not name a night after a caption of only tags", () => {
    const night = (caption: string, reach: number) => item({ at: ts("2026-03-01T19:00:00Z"), caption, reach });
    expect(suggestMoments([night("@someone @another", 90), night("Rooftop", 10)], config(), [], [])[0].name).toBe("Rooftop");
    expect(suggestMoments([night("@someone #tbt\nsecond line", 90)], config(), [], [])[0].name).toBe("Story");
  });

  test("suggests trips from places far from home, split where home shows up in between", () => {
    const at = (d: string, gps: { lat: number; lon: number }) => item({ at: ts(`${d}T12:00:00Z`), gps });
    const items = [
      at("2026-02-01", HOME), at("2026-02-02", HOME), at("2026-02-20", HOME),
      at("2026-02-10", AWAY), at("2026-02-12", AWAY), at("2026-02-14", AWAY),
      at("2026-02-15", HOME),
      at("2026-02-17", AWAY),
    ];
    const trips = suggestTrips(items, config());
    expect(trips.map((t) => t.trip)).toEqual([
      { from: "2026-02-10", to: "2026-02-14", kind: "other" },
      { from: "2026-02-17", to: "2026-02-17", kind: "other" },
    ]);
    expect(trips[0].near.lat).toBeCloseTo(AWAY.lat, 1);
  });

  test("splits a trip where it jumps far, from one country straight to another", () => {
    const at = (d: string, gps: { lat: number; lon: number }) => item({ at: ts(`${d}T12:00:00Z`), gps });
    const elsewhere = { lat: 40.42, lon: -3.7 };
    const near = { lat: 64.5, lon: -21.0 };
    const items = [at("2026-02-01", HOME), at("2026-02-02", HOME), at("2026-02-10", AWAY), at("2026-02-11", near), at("2026-02-13", elsewhere)];
    expect(suggestTrips(items, config()).map((t) => [t.trip.from, t.trip.to])).toEqual([["2026-02-10", "2026-02-11"], ["2026-02-13", "2026-02-13"]]);
  });

  test("gives story nights a colour of their own", () => {
    const { kinds } = config();
    expect(kinds.story).toMatch(/^#/);
    expect(kinds.story).not.toBe(kinds.other);
  });

  test("suggests no trips without places", () => {
    expect(suggestTrips([item({ at: 1 })], config())).toEqual([]);
  });

  describe("the opening and dives", () => {
    const events = [ev("2026-04-01", "One"), ev("2026-05-01", "Two"), ev("2026-06-01", "Three")];
    const ig = (name: string, reach: number) => [name, item({ at: 0, reach })] as const;
    const clips = [
      media("2026-04-01T21:00:00+02:00", { id: "a", type: "video", path: "/ws/instagram/IG_a.mp4", duration: 10 }),
      media("2026-04-01T22:00:00+02:00", { id: "b", type: "video", path: "/ws/instagram/IG_b.mp4", duration: 10 }),
      media("2026-05-01T21:00:00+02:00", { id: "c", type: "video", path: "/ws/instagram/IG_c.mp4", duration: 10 }),
      media("2026-06-01T21:00:00+02:00", { id: "d", type: "video", path: "/ws/instagram/IG_d.mp4", duration: 10 }),
      media("2026-06-01T21:30:00+02:00", { id: "p", type: "photo", path: "/ws/instagram/IG_p.jpg" }),
      media("2026-07-01T21:00:00+02:00", { id: "e", type: "video", path: "/ws/instagram/IG_e.mp4", duration: 10 }),
      media("2026-06-01T20:00:00+02:00", { id: "own", type: "video", path: "/photos/own.mp4", duration: 60 }),
    ];
    const byName = new Map([ig("IG_a.mp4", 50), ig("IG_b.mp4", 500), ig("IG_c.mp4", 40), ig("IG_d.mp4", 300), ig("IG_p.jpg", 9999), ig("IG_e.mp4", 8000)]);

    test("open on the most-reached clip and dive into the next ones, one per event, in date order", () => {
      const picks = fillPicks(EMPTY_PICKS, events, clips, byName, config());
      expect(picks.opening).toEqual({ media: "b" });
      expect(picks.dives).toEqual([{ media: "c" }, { media: "d" }]);
    });

    test("keep an opening and dives already chosen", () => {
      const own = { ...EMPTY_PICKS, opening: { media: "own" }, dives: [{ media: "a" }] };
      expect(fillPicks(own, events, clips, byName, config())).toEqual(own);
    });

    test("open on a night none of the chosen dives is from", () => {
      const sameClip = fillPicks({ ...EMPTY_PICKS, dives: [{ media: "b" }] }, events, clips, byName, config());
      const sameNight = fillPicks({ ...EMPTY_PICKS, dives: [{ media: "a" }] }, events, clips, byName, config());
      expect(sameClip.opening).toEqual({ media: "d" });
      expect(sameNight.opening).toEqual({ media: "d" });
    });
  });
});
