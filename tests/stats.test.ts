import { expect, test } from "vitest";
import type { Resolved } from "../src/shared/resolve";
import { closingText, yearStats } from "../src/shared/stats";
import { config, ev } from "./helpers";

const resolved = (events: ReturnType<typeof ev>[]): Resolved => ({
  events: events.map((event) => ({ event, items: [], feature: false, reviewed: false, days: {}, named: "no", covers: {} })),
  warnings: [],
});

test("the year's counts: events, festival days, days abroad and trips up to `until`", () => {
  const r = resolved([ev("2026-02-01", "A"), ev("2026-06-18", "Fest", { kind: "festival", until: "2026-06-21" }), ev("2026-12-20", "Later")]);
  const trips = [
    { from: "2026-03-02", to: "2026-03-05", kind: "work" as const },
    { from: "2026-12-10", to: "2026-12-20", kind: "fun" as const },
  ];
  expect(yearStats(r, trips, config({ until: "2026-12-12" }))).toEqual({ events: 2, festivalDays: 4, daysAbroad: 7, trips: 2 });
});

test("the closing text leaves out parts that are zero", () => {
  expect(closingText({ events: 12, festivalDays: 0, daysAbroad: 9, trips: 1 }, config())).toBe("2026 · 12 events · 9 days abroad");
  expect(closingText({ events: 1, festivalDays: 3, daysAbroad: 0, trips: 0 }, config())).toBe("2026 · 1 event · 3 festival days");
});

test("a closing text in the config wins", () => {
  expect(closingText({ events: 1, festivalDays: 0, daysAbroad: 0, trips: 0 }, config({ closing: "What a year" }))).toBe("What a year");
});
