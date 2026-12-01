import { expect, test } from "vitest";
import { candidatesFor } from "../src/picker/candidates";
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

test("widening adds a day either side", () => {
  expect(candidatesFor(fest, all, 6, true).map((m) => m.id)).toEqual([before.id, during.id, lastNight.id]);
});
