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
  expect(r.opening).toEqual({ media: longer.id, eventId: a.id, date: a.date });
});

test("an opening clip removed from its event's squares still belongs to that event's night", () => {
  const afterMidnight = media("2026-03-14T00:30:00+01:00", { type: "video", duration: 5 });
  const r = setup([a], [photoA, afterMidnight], { opening: { media: afterMidnight.id }, events: { [a.id]: { items: [{ media: photoA.id }] } } });
  expect(r.opening).toEqual({ media: afterMidnight.id, eventId: a.id, date: a.date });
});

test("an opening clip from a day without an event is replaced by the default, with a warning", () => {
  const stray = media("2026-08-01T20:00:00+02:00", { type: "video", duration: 9 });
  const r = setup([a], [photoA, videoA, stray], { opening: { media: stray.id } });
  expect(r.opening).toEqual({ media: videoA.id, eventId: a.id, date: a.date });
  expect(r.warnings.some((w) => w.includes(stray.id))).toBe(true);
});

test("events after `until` and in other years are left out; added events join in date order", () => {
  const late = ev("2026-12-20", "Late");
  const old = ev("2025-12-20", "Old");
  const added = ev("2026-02-01", "Added");
  const r = setup([a, late, old], [], { added: [added] }, { until: "2026-12-01" });
  expect(r.events.map((e) => e.event.name)).toEqual(["Added", "Alpha"]);
});

const fest = ev("2026-06-17", "Fest", { until: "2026-06-19" });
const festA = media("2026-06-17T20:00:00+02:00");
const festB = media("2026-06-18T20:00:00+02:00");

test("old picks without days resolve exactly as before", () => {
  const r = setup([a], [photoA, videoA], { events: { [a.id]: { items: [{ media: videoA.id }], cover: photoA.id, feature: true } } });
  expect(r.events[0]).toEqual({ event: a, items: [{ media: videoA.id }], cover: photoA.id, feature: true, reviewed: true, days: {}, named: "own", covers: {} });
});

test("a day list keeps only usable media and only dates inside the event", () => {
  const r = setup([fest], [festA, festB], {
    events: { [fest.id]: { items: [{ media: festA.id }], days: { "2026-06-18": [{ media: festB.id }, { media: "gone" }], "2026-06-25": [{ media: festA.id }] } } },
  });
  expect(r.events[0].days).toEqual({ "2026-06-18": [{ media: festB.id }] });
  expect(r.warnings.filter((w) => w.includes("gone"))).toHaveLength(1);
  expect(r.warnings.filter((w) => w.includes("2026-06-25"))).toHaveLength(1);
});

test("the opening found in a day list carries that day; one in the main list carries the event's first day", () => {
  const inDay = setup([fest], [festA, festB], {
    events: { [fest.id]: { items: [{ media: festA.id }], days: { "2026-06-18": [{ media: festB.id }] } } },
    opening: { media: festB.id },
  });
  expect(inDay.opening).toMatchObject({ media: festB.id, eventId: fest.id, date: "2026-06-18" });
  const inItems = setup([fest], [festA, festB], { events: { [fest.id]: { items: [{ media: festA.id }] } }, opening: { media: festA.id } });
  expect(inItems.opening).toMatchObject({ media: festA.id, date: "2026-06-17" });
});

const show = ev("2026-05-02", "Show", { kind: "comedy" });
const gig = ev("2026-05-09", "Gig");   // a concert
const photoShow = media("2026-05-02T20:00:00+02:00");
const photoGig = media("2026-05-09T20:00:00+02:00");
const named = (picks: Partial<Picks>) => setup([show, gig], [photoShow, photoGig], picks).events.map((e) => [e.event.name, e.feature, e.named]);

test("with names set to concerts, concerts are named and others are not", () => {
  expect(named({ names: { kinds: ["concert"] } })).toEqual([["Show", false, "no"], ["Gig", true, "kind"]]);
});

test("an event's own tick wins over the kind rule both ways", () => {
  expect(named({ names: { kinds: ["concert"] }, events: { [show.id]: { items: [], feature: true }, [gig.id]: { items: [], feature: false } } }))
    .toEqual([["Show", true, "own"], ["Gig", false, "own"]]);
});

test("with names set, nothing is named automatically", () => {
  expect(named({ names: { kinds: ["festival"] } })).toEqual([["Show", false, "no"], ["Gig", false, "no"]]);
});

test("without names, the events with the most footage are still named automatically", () => {
  expect(named({})).toEqual([["Show", true, "auto"], ["Gig", true, "auto"]]);
});

test("unticking an automatically named event takes its name away and leaves the others named", () => {
  expect(named({ events: { [show.id]: { items: [{ media: photoShow.id }], feature: false } } })).toEqual([["Show", false, "own"], ["Gig", true, "auto"]]);
});

test("a name chosen in the picker replaces the event's own, keeping its id", () => {
  expect(setup([a], [photoA], { events: { [a.id]: { items: [], name: "Renamed" } } }).events[0].event).toEqual({ ...a, name: "Renamed" });
});

test("names for all kinds names every event", () => {
  expect(named({ names: { kinds: "all" } }).map(([, f, n]) => [f, n])).toEqual([[true, "kind"], [true, "kind"]]);
});

test("an opening clip in the main list starts from the day it was filmed, where its square plays it", () => {
  const r = setup([fest], [festA, festB], { events: { [fest.id]: { items: [{ media: festA.id }, { media: festB.id }] } }, opening: { media: festB.id } });
  expect(r.opening).toMatchObject({ media: festB.id, date: "2026-06-18" });
});

test("a festival day's chosen cover is kept only when usable and on one of its days", () => {
  const r = setup([fest], [festA, festB], {
    events: { [fest.id]: { items: [{ media: festA.id }], covers: { "2026-06-18": festB.id, "2026-06-19": "gone", "2026-07-01": festA.id } } },
  });
  expect(r.events[0].covers).toEqual({ "2026-06-18": festB.id });
});
