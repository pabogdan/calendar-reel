import { expect, test } from "vitest";
import { itemsForDay } from "../src/shared/days";
import type { ResolvedEvent } from "../src/shared/resolve";
import { ev } from "./helpers";

const fest = ev("2026-06-17", "Fest", { until: "2026-06-19" });
const dayOf = (id: string) => ({ a: "2026-06-17", b: "2026-06-18" })[id];
const r = (days: ResolvedEvent["days"] = {}): ResolvedEvent =>
  ({ event: fest, items: [{ media: "a" }, { media: "b" }], feature: false, reviewed: true, days, named: "no" });

test("a day with its own list plays exactly that list, even an empty one", () => {
  expect(itemsForDay(r({ "2026-06-18": [{ media: "a" }] }), "2026-06-18", dayOf)).toEqual([{ media: "a" }]);
  expect(itemsForDay(r({ "2026-06-18": [] }), "2026-06-18", dayOf)).toEqual([]);
});

test("a day without a list plays what was filmed that day, else all of the event's footage", () => {
  expect(itemsForDay(r(), "2026-06-18", dayOf)).toEqual([{ media: "b" }]);
  expect(itemsForDay(r(), "2026-06-19", dayOf)).toEqual([{ media: "a" }, { media: "b" }]);
});
