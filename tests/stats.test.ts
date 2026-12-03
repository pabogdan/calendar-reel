import { expect, test } from "vitest";
import { flagEmoji } from "../src/shared/flags";
import type { Resolved } from "../src/shared/resolve";
import { closingText, yearStats, type YearStats } from "../src/shared/stats";
import { config, ev } from "./helpers";

const resolved = (events: ReturnType<typeof ev>[]): Resolved => ({
  events: events.map((event) => ({ event, items: [], feature: false, reviewed: false, days: {}, named: "no", covers: {} })),
  warnings: [],
});

const none: YearStats = { events: 0, byKind: {}, festivalDays: 0, daysAbroad: 0, trips: 0, countries: [], photos: 0, videos: 0 };

test("the year's counts: events, festival days, days abroad and trips up to `until`", () => {
  const r = resolved([ev("2026-02-01", "A"), ev("2026-06-18", "Fest", { kind: "festival", until: "2026-06-21" }), ev("2026-12-20", "Later")]);
  const trips = [
    { from: "2026-03-02", to: "2026-03-05", kind: "work" as const },
    { from: "2026-12-10", to: "2026-12-20", kind: "fun" as const },
  ];
  expect(yearStats(r, trips, config({ until: "2026-12-12" }))).toMatchObject({ events: 2, festivalDays: 4, daysAbroad: 7, trips: 2 });
});

test("events are counted by kind too", () => {
  const r = resolved([ev("2026-02-01", "A"), ev("2026-02-08", "B"), ev("2026-03-01", "C", { kind: "comedy" }), ev("2026-04-01", "D", { kind: "other" })]);
  expect(yearStats(r, [], config()).byKind).toEqual({ concert: 2, comedy: 1, other: 1 });
});

test("countries come from the trips' labels, each once, in the order first visited", () => {
  const trips = [
    { from: "2026-02-09", to: "2026-02-20", label: "Chile, Peru and the Bahamas", kind: "fun" as const },
    { from: "2026-04-06", to: "2026-04-10", label: "Norway", kind: "work" as const },
    { from: "2026-09-14", to: "2026-09-18", label: "Norway", kind: "fun" as const },
  ];
  expect(yearStats(resolved([]), trips, config()).countries).toEqual(["CL", "PE", "BS", "NO"]);
});

test("photos and videos of the year are counted, and the month with the most events is the busiest", () => {
  const r = resolved([ev("2026-02-01", "A"), ev("2026-08-02", "B"), ev("2026-08-09", "C"), ev("2026-12-20", "Later")]);
  const media = [
    { type: "photo" as const, day: "2026-02-01" },
    { type: "photo" as const, day: "2026-08-02" },
    { type: "video" as const, day: "2026-08-02" },
    { type: "video" as const, day: "2026-12-20" },
  ];
  expect(yearStats(r, [], config({ until: "2026-12-12" }), media)).toMatchObject({ photos: 2, videos: 1, busiestMonth: "August" });
  expect(yearStats(resolved([ev("2026-02-01", "A")]), [], config()).busiestMonth).toBeUndefined();
});

test("the closing text leaves out parts that are zero", () => {
  expect(closingText({ ...none, events: 12, daysAbroad: 9, trips: 1 }, config())).toBe("2026 · 12 events · 9 days abroad · 1 trip");
  expect(closingText({ ...none, events: 1, festivalDays: 3 }, config())).toBe("2026 · 1 event · 3 festival days");
});

test("the closing text names the kinds it knows, the countries with their flags, the footage and the busiest month", () => {
  const stats: YearStats = {
    events: 30, byKind: { concert: 20, comedy: 1, other: 9 }, festivalDays: 8, daysAbroad: 40, trips: 9,
    countries: ["NO", "CL"], photos: 2315, videos: 412, busiestMonth: "August",
  };
  expect(closingText(stats, config()).split(" · ")).toEqual([
    "2026", "30 events", "20 concerts", "1 comedy show", "8 festival days", "40 days abroad", "2 countries",
    `${flagEmoji("NO")}${flagEmoji("CL")}`, "9 trips", "2,315 photos", "412 videos", "busiest: August",
  ]);
});

test("a closing text in the config wins", () => {
  expect(closingText({ ...none, events: 1 }, config({ closing: "What a year" }))).toBe("What a year");
});

test("a kind is not named on its own when every event was of that kind", () => {
  expect(closingText({ ...none, events: 3, byKind: { concert: 3 } }, config())).toBe("2026 · 3 events");
});

test("trips made into events are not counted as events: the trips and countries already count them", () => {
  const r = resolved([ev("2026-02-01", "A"), ev("2026-03-01", "Road trip", { kind: "trip", until: "2026-03-05" })]);
  expect(yearStats(r, [], config())).toMatchObject({ events: 1, byKind: { concert: 1 } });
});
