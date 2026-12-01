import { expect, test } from "vitest";
import { matchMedia } from "../src/shared/match";
import { config, ev, media } from "./helpers";

test("footage just after midnight belongs to the previous evening's event", () => {
  const show = ev("2026-03-13", "Late Show");
  const m = media("2026-03-14T00:30:00+01:00");
  expect(matchMedia([show], [m], config()).byEvent[show.id]).toEqual([m.id]);
});

test("a festival takes footage from every day it runs, including its last night", () => {
  const fest = ev("2026-07-02", "Field Fest", { until: "2026-07-05", kind: "festival" });
  const day = media("2026-07-03T15:00:00+02:00");
  const lastNight = media("2026-07-06T03:00:00+02:00");
  const after = media("2026-07-06T12:00:00+02:00");
  const r = matchMedia([fest], [day, lastNight, after], config());
  expect(r.byEvent[fest.id]).toEqual([day.id, lastNight.id]);
  expect(r.unmatched).toEqual([after.id]);
});

test("when two events share a day, the folder name decides", () => {
  const a = ev("2026-05-09", "Band A");
  const b = ev("2026-05-09", "Club Night");
  const m = media("2026-05-09T23:00:00+02:00", { folder: "Club Night pics" });
  const r = matchMedia([a, b], [m], config());
  expect(r.byEvent[b.id]).toEqual([m.id]);
  expect(r.byEvent[a.id] ?? []).toEqual([]);
});

test("without a folder hint the earliest-listed event wins", () => {
  const a = ev("2026-05-09", "Band A");
  const b = ev("2026-05-09", "Club Night");
  const m = media("2026-05-09T23:00:00+02:00", { folder: "Phone" });
  expect(matchMedia([a, b], [m], config()).byEvent[a.id]).toEqual([m.id]);
});

test("footage on a day without events is unmatched; footage from another year is left out", () => {
  const m = media("2026-09-01T20:00:00+02:00");
  const old = media("2025-09-01T20:00:00+02:00");
  const r = matchMedia([ev("2026-03-13", "X")], [m, old], config());
  expect(r.unmatched).toEqual([m.id]);
});

test("each event's footage is in time order", () => {
  const show = ev("2026-03-13", "Show");
  const late = media("2026-03-13T22:00:00+01:00");
  const early = media("2026-03-13T20:00:00+01:00");
  expect(matchMedia([show], [late, early], config()).byEvent[show.id]).toEqual([early.id, late.id]);
});
