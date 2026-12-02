import { expect, test } from "vitest";
import { candidatesFor, nearby } from "../src/picker/candidates";
import { ev, media } from "./helpers";

const fest = ev("2026-06-18", "Fest", { until: "2026-06-20" });
const before = media("2026-06-17T21:00:00+02:00");
const during = media("2026-06-19T15:00:00+02:00");
const lastNight = media("2026-06-21T02:00:00+02:00");
const after = media("2026-06-22T12:00:00+02:00");
const all = [after, during, before, lastNight];

test("candidates are the footage from the event's nights, in time order", () => {
  expect(candidatesFor(fest, all, 6, false).map((m) => m.id)).toEqual([during.id, lastNight.id]);
});

const weekBefore = media("2026-06-11T21:00:00+02:00");
const eightBefore = media("2026-06-10T21:00:00+02:00");

test("widening adds a week either side", () => {
  expect(candidatesFor(fest, [...all, weekBefore, eightBefore], 6, true).map((m) => m.id))
    .toEqual([weekBefore.id, before.id, during.id, lastNight.id, after.id]);
});

test("a chosen day shows that night's footage only", () => {
  expect(candidatesFor(fest, all, 6, false, "2026-06-17").map((m) => m.id)).toEqual([before.id]);
  expect(candidatesFor(fest, all, 6, true, "2026-06-20").map((m) => m.id)).toEqual([lastNight.id]);
});

test("around a day: the footage within a week either side, nearest night first", () => {
  expect(nearby("2026-06-18", [...all, weekBefore, eightBefore], 6).map((m) => m.id))
    .toEqual([before.id, during.id, lastNight.id, after.id, weekBefore.id]);
});
