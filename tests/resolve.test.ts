import { expect, test } from "vitest";
import { matchMedia } from "../src/shared/match";
import { resolvePicks } from "../src/shared/resolve";
import { EMPTY_PICKS, type Event, type MediaItem, type Picks } from "../src/shared/schema";
import { config, ev, media } from "./helpers";

function setup(events: Event[], items: MediaItem[], picks: Partial<Picks> = {}, over = {}) {
  const c = config(over);
  return resolvePicks(events, items, { ...EMPTY_PICKS, ...picks }, matchMedia(events, items, c), c);
}

const a = ev("2026-03-13", "Alpha");
const b = ev("2026-04-10", "Bravo");
const photoA = media("2026-03-13T20:00:00+01:00");
const videoA = media("2026-03-13T21:00:00+01:00", { type: "video", duration: 12 });
const photoB = media("2026-04-10T20:00:00+02:00");

test("an unreviewed event gets its matched footage, with the first photo as cover", () => {
  const r = setup([a], [videoA, photoA]);
  expect(r.events[0]).toMatchObject({ reviewed: false, cover: photoA.id, items: [{ media: photoA.id }, { media: videoA.id }] });
});

test("a reviewed event uses exactly its picked items", () => {
  const r = setup([a], [photoA, videoA], { events: { [a.id]: { items: [{ media: videoA.id, in: 2, out: 4 }] } } });
  expect(r.events[0]).toMatchObject({ reviewed: true, items: [{ media: videoA.id, in: 2, out: 4 }] });
});

test("picks naming deleted media or removed events resolve with warnings instead of failing", () => {
  const r = setup([a], [photoA], {
    events: { [a.id]: { items: [{ media: "gone" }, { media: photoA.id }] }, "2026-01-01-removed": { items: [] } },
    opening: { media: "gone-too" },
  });
  expect(r.events[0].items).toEqual([{ media: photoA.id }]);
  expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  expect(r.opening).toBeUndefined();
});

test("hidden media is gone from suggestions, reviewed picks and the opening", () => {
  const r = setup([a], [photoA, videoA], {
    hidden: [videoA.id],
    opening: { media: videoA.id },
  });
  expect(r.events[0].items.map((i) => i.media)).toEqual([photoA.id]);
  expect(r.opening).toBeUndefined();
  const reviewed = setup([a], [photoA, videoA], { hidden: [videoA.id], events: { [a.id]: { items: [{ media: videoA.id }] } } });
  expect(reviewed.events[0].items).toEqual([]);
});

test("with no explicit features the events with the most footage are featured, at most eight", () => {
  const events = Array.from({ length: 10 }, (_, i) => ev(`2026-0${1 + (i % 9)}-1${i % 10}`, `E${i}`));
  const items = events.flatMap((e, i) => Array.from({ length: i + 1 }, () => media(`${e.date}T20:00:00+01:00`)));
  const r = setup(events, items);
  const featured = r.events.filter((e) => e.feature).map((e) => e.event.name);
  expect(featured).toHaveLength(8);
  expect(featured).not.toContain("E0");
  expect(featured).not.toContain("E1");
});

test("one explicit feature switches automatic featuring off", () => {
  const r = setup([a, b], [photoA, videoA, photoB], { events: { [b.id]: { items: [{ media: photoB.id }], feature: true } } });
  expect(r.events.map((e) => e.feature)).toEqual([false, true]);
});

test("the default opening is the longest video among featured events", () => {
  const longer = media("2026-03-13T22:00:00+01:00", { type: "video", duration: 30 });
  const r = setup([a], [photoA, videoA, longer]);
  expect(r.opening).toEqual({ media: longer.id, eventId: a.id });
});

test("an opening clip removed from its event's squares still belongs to that event's night", () => {
  const afterMidnight = media("2026-03-14T00:30:00+01:00", { type: "video", duration: 5 });
  const r = setup([a], [photoA, afterMidnight], { opening: { media: afterMidnight.id }, events: { [a.id]: { items: [{ media: photoA.id }] } } });
  expect(r.opening).toEqual({ media: afterMidnight.id, eventId: a.id });
});

test("an opening clip from a day without an event is replaced by the default, with a warning", () => {
  const stray = media("2026-08-01T20:00:00+02:00", { type: "video", duration: 9 });
  const r = setup([a], [photoA, videoA, stray], { opening: { media: stray.id } });
  expect(r.opening).toEqual({ media: videoA.id, eventId: a.id });
  expect(r.warnings.some((w) => w.includes(stray.id))).toBe(true);
});

test("events after `until` and in other years are left out; added events join in date order", () => {
  const late = ev("2026-12-20", "Late");
  const old = ev("2025-12-20", "Old");
  const added = ev("2026-02-01", "Added");
  const r = setup([a, late, old], [], { added: [added] }, { until: "2026-12-01" });
  expect(r.events.map((e) => e.event.name)).toEqual(["Added", "Alpha"]);
});
