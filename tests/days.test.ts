import { expect, test } from "vitest";
import { coverForDay, itemsForDay } from "../src/shared/days";
import type { ResolvedEvent } from "../src/shared/resolve";
import { ev } from "./helpers";

const fest = ev("2026-06-17", "Fest", { until: "2026-06-19" });
const dayOf = (id: string) => ({ a: "2026-06-17", b: "2026-06-18" })[id];
const r = (days: ResolvedEvent["days"] = {}, over: Partial<ResolvedEvent> = {}): ResolvedEvent =>
  ({ event: fest, items: [{ media: "a" }, { media: "b" }], feature: false, reviewed: true, days, named: "no", covers: {}, ...over });

test("a day with its own list plays exactly that list, even an empty one", () => {
  expect(itemsForDay(r({ "2026-06-18": [{ media: "a" }] }), "2026-06-18", dayOf)).toEqual([{ media: "a" }]);
  expect(itemsForDay(r({ "2026-06-18": [] }), "2026-06-18", dayOf)).toEqual([]);
});

test("a day without a list plays what was filmed that day, else all of the event's footage", () => {
  expect(itemsForDay(r(), "2026-06-18", dayOf)).toEqual([{ media: "b" }]);
  expect(itemsForDay(r(), "2026-06-19", dayOf)).toEqual([{ media: "a" }, { media: "b" }]);
});

const isPhoto = (id: string) => id !== "v";

test("each day of a festival shows its own picture in the grid", () => {
  const ev = r({ "2026-06-19": [{ media: "v" }, { media: "c" }] }, { cover: "a" });
  expect(coverForDay(ev, "2026-06-17", dayOf, isPhoto)).toBe("a");          // the event's cover, played that day
  expect(coverForDay(ev, "2026-06-18", dayOf, isPhoto)).toBe("b");          // that day's first photo
  expect(coverForDay(ev, "2026-06-19", dayOf, isPhoto)).toBe("c");          // a photo before a video
  expect(coverForDay({ ...ev, covers: { "2026-06-18": "a" } }, "2026-06-18", dayOf, isPhoto)).toBe("a");   // chosen for that day
});

test("a one-day event shows its cover", () => {
  expect(coverForDay(r({}, { event: ev0, cover: "b" }), ev0.date, dayOf, isPhoto)).toBe("b");
});
const ev0 = ev("2026-06-17", "One night");

test("a trip's day without footage of its own plays nothing and has no picture, rather than another place's", () => {
  const trip = r({}, { event: { ...fest, kind: "trip" }, cover: "a" });
  expect(itemsForDay(trip, "2026-06-19", dayOf)).toEqual([]);
  expect(coverForDay(trip, "2026-06-19", dayOf, isPhoto)).toBeUndefined();
  expect(itemsForDay(trip, "2026-06-18", dayOf)).toEqual([{ media: "b" }]);   // a day with footage still plays its own
});
