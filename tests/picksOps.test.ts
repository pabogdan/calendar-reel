import { expect, test } from "vitest";
import { addBedFolder, addEvent, addItem, followNames, hideMedia, removeBedFolder, removeEvent, shuffleBed, toggleDive, toggleNameKind, moveItem, setCover, setDiveTrim, setFeature, setItems, setNames, setOpening, setTrim, toggleItem, rename } from "../src/shared/picksOps";
import type { ResolvedEvent } from "../src/shared/resolve";
import { EMPTY_PICKS, type Picks } from "../src/shared/schema";
import { ev } from "./helpers";

const e = ev("2026-03-13", "Alpha");
const suggested: ResolvedEvent = { event: e, items: [{ media: "p1" }, { media: "v1" }], cover: "p1", feature: true, reviewed: false, days: {}, named: "auto", covers: {} };
const reviewed = (p: Picks): ResolvedEvent => ({ event: e, ...p.events[e.id], feature: !!p.events[e.id].feature, reviewed: true, days: p.events[e.id].days ?? {}, named: "own", covers: {} });

test("the first edit of an unreviewed event keeps its other suggestions", () => {
  const p = toggleItem(EMPTY_PICKS, suggested, "v1");
  expect(p.events[e.id]).toEqual({ items: [{ media: "p1" }], cover: "p1" });
  expect(EMPTY_PICKS.events).toEqual({});                    // inputs are not changed
});

test("toggling adds an item that is not there yet", () => {
  const p = toggleItem(EMPTY_PICKS, suggested, "x9");
  expect(p.events[e.id].items.map((i) => i.media)).toEqual(["p1", "v1", "x9"]);
});

test("items can be reordered", () => {
  const p = toggleItem(EMPTY_PICKS, suggested, "x9");
  expect(moveItem(p, e.id, 2, 0).events[e.id].items.map((i) => i.media)).toEqual(["x9", "p1", "v1"]);
});

test("a trim is clamped to the clip and lasts at least half a second", () => {
  const p = toggleItem(EMPTY_PICKS, suggested, "x9");
  expect(setTrim(p, e.id, "v1", 4.8, 9, 5).events[e.id].items[1]).toEqual({ media: "v1", in: 4.5, out: 5 });
  expect(setTrim(p, e.id, "v1", -2, 3, 5).events[e.id].items[1]).toEqual({ media: "v1", in: 0, out: 3 });
});

test("cover and feature are stored on the event", () => {
  let p = setCover(EMPTY_PICKS, suggested, "v1");
  p = setFeature(p, reviewed(p), true);
  expect(p.events[e.id]).toMatchObject({ cover: "v1", feature: true, items: [{ media: "p1" }, { media: "v1" }] });
});

test("hiding removes the media everywhere, including the opening", () => {
  let p = toggleItem(EMPTY_PICKS, suggested, "x9");
  p = setOpening(p, { media: "v1" });
  p = hideMedia(p, "v1");
  expect(p.hidden).toEqual(["v1"]);
  expect(p.events[e.id].items.map((i) => i.media)).toEqual(["p1", "x9"]);
  expect(p.opening).toBeUndefined();
});

test("an event made from unmatched footage is added once", () => {
  const extra = ev("2026-08-12", "Night out");
  expect(addEvent(addEvent(EMPTY_PICKS, extra), extra).added).toEqual([extra]);
});

const day = { day: "2026-06-18", plays: [{ media: "a" }, { media: "b" }] };

test("the first edit to a day copies what it plays, then changes it", () => {
  const p = toggleItem(EMPTY_PICKS, suggested, "c", day);
  expect(p.events[e.id].days).toEqual({ "2026-06-18": [{ media: "a" }, { media: "b" }, { media: "c" }] });
  expect(p.events[e.id].items).toEqual([{ media: "p1" }, { media: "v1" }]);
});

test("moving and trimming act on the chosen day only", () => {
  let p = toggleItem(EMPTY_PICKS, suggested, "c", day);
  p = moveItem(p, e.id, 2, 0, day);
  expect(p.events[e.id].days!["2026-06-18"].map((i) => i.media)).toEqual(["c", "a", "b"]);
  p = setTrim(p, e.id, "a", 1, 2, 5, day);
  expect(p.events[e.id].days!["2026-06-18"][1]).toEqual({ media: "a", in: 1, out: 2 });
  expect(p.events[e.id].items).toEqual([{ media: "p1" }, { media: "v1" }]);
});

test("a day edit on an untouched day starts from what that day plays", () => {
  const p = moveItem(toggleItem(EMPTY_PICKS, suggested, "x9"), e.id, 1, 0, day);
  expect(p.events[e.id].days!["2026-06-18"].map((i) => i.media)).toEqual(["b", "a"]);
});

test("hiding a clip takes it out of every day's list too", () => {
  const p = hideMedia(toggleItem(EMPTY_PICKS, suggested, "c", day), "a");
  expect(p.events[e.id].days!["2026-06-18"].map((i) => i.media)).toEqual(["b", "c"]);
});

test("adding a clip that is already in the list leaves the list as it is", () => {
  const p = addItem(EMPTY_PICKS, suggested, "c", day);
  expect(addItem(p, suggested, "c", day).events[e.id].days!["2026-06-18"].map((i) => i.media)).toEqual(["a", "b", "c"]);
  expect(addItem(EMPTY_PICKS, suggested, "v1").events[e.id].items.map((i) => i.media)).toEqual(["p1", "v1"]);
});

test("following the kinds again removes only the event's own tick", () => {
  const p = setFeature(EMPTY_PICKS, suggested, false);
  expect(followNames(p, suggested).events[e.id]).toEqual({ items: [{ media: "p1" }, { media: "v1" }], cover: "p1" });
});

test("names can be set to kinds and cleared again", () => {
  const p = setNames(EMPTY_PICKS, { kinds: ["concert"] });
  expect(p.names).toEqual({ kinds: ["concert"] });
  expect("names" in setNames(p, undefined)).toBe(false);
});

test("quick edits to names and bed folders build on each other instead of undoing each other", () => {
  let p = toggleNameKind(EMPTY_PICKS, "concert", ["comedy", "concert", "festival"]);
  p = toggleNameKind(p, "festival", ["comedy", "concert", "festival"]);
  expect(p.names).toEqual({ kinds: ["concert", "festival"] });
  expect(toggleNameKind({ ...EMPTY_PICKS, names: { kinds: "all" } }, "comedy", ["comedy", "concert"]).names).toEqual({ kinds: ["concert"] });
  p = addBedFolder(addBedFolder(p, "/a"), "/b");
  p = shuffleBed(p, 42);
  expect(p.bed).toEqual({ folders: ["/a", "/b"], seed: 42, reach: "week" });
  expect(removeBedFolder(removeBedFolder(p, "/a"), "/b").bed).toEqual({ folders: [], seed: 42, reach: "week" });
});

test("with a day, Cover chooses that day's picture and leaves the event's cover alone", () => {
  const p = setCover(EMPTY_PICKS, suggested, "b", "2026-06-18");
  expect(p.events[e.id].covers).toEqual({ "2026-06-18": "b" });
  expect(p.events[e.id].cover).toBe("p1");
});

test("a clip is dived into once: the button adds it with its trim, and again takes it out", () => {
  let p = toggleDive(EMPTY_PICKS, { media: "v1", in: 1, out: 4 });
  p = toggleDive(p, { media: "v2" });
  expect(p.dives).toEqual([{ media: "v1", in: 1, out: 4 }, { media: "v2" }]);
  p = toggleDive(p, { media: "v1" });
  expect(p.dives).toEqual([{ media: "v2" }]);
  expect(toggleDive(p, { media: "v2" })).not.toHaveProperty("dives");
});

test("trimming a clip that is dived into trims the dive too; hiding it ends the dive", () => {
  let p = toggleDive(EMPTY_PICKS, { media: "v1" });
  p = setDiveTrim(p, "v1", 2, 5);
  expect(p.dives).toEqual([{ media: "v1", in: 2, out: 5 }]);
  expect(setDiveTrim(p, "v9", 0, 1)).toBe(p);
  expect(hideMedia(p, "v1")).not.toHaveProperty("dives");
});

test("a trip becomes one event over its days in the reel's year, named by its label", async () => {
  const { tripEvent } = await import("../src/shared/picksOps");
  expect(tripEvent({ from: "2026-02-09", to: "2026-02-20", label: "Chile, Peru and the Bahamas", kind: "fun" }, 2026)).toEqual({
    id: "2026-02-09-chile-peru-and-the-bahamas", date: "2026-02-09", until: "2026-02-20", name: "Chile, Peru and the Bahamas", kind: "trip",
  });
  expect(tripEvent({ from: "2025-12-28", to: "2026-01-03", label: "Norway", kind: "fun" }, 2026)).toMatchObject({ date: "2026-01-01", until: "2026-01-03" });
  expect(tripEvent({ from: "2026-07-01", to: "2026-07-01", kind: "fun" }, 2026)).toEqual({ id: "2026-07-01-trip", date: "2026-07-01", name: "Trip", kind: "trip" });
});

test("a whole list is put in place at once, trims kept, and the old one can be put back the same way", () => {
  const cleared = setItems(EMPTY_PICKS, suggested, []);
  expect(cleared.events[e.id].items).toEqual([]);
  expect(cleared.events[e.id].cover).toBe("p1");   // reviewed from the suggestion: the cover stays chosen
  const back = setItems(cleared, reviewed(cleared), [{ media: "v1", in: 1, out: 3 }, { media: "p1" }]);
  expect(back.events[e.id].items).toEqual([{ media: "v1", in: 1, out: 3 }, { media: "p1" }]);
});

test("a festival day's whole list is replaced without touching the other days", () => {
  const p = setItems(EMPTY_PICKS, suggested, [{ media: "a" }], day);
  expect(p.events[e.id].days?.["2026-06-18"]).toEqual([{ media: "a" }]);
  expect(p.events[e.id].items).toEqual(suggested.items);
});

test("an event made in the picker is taken away with its picks; one from events.json is not", () => {
  const trip = { id: "t", date: "2026-01-17", until: "2026-02-01", name: "Trip", kind: "trip" };
  const made = { ...addEvent(EMPTY_PICKS, trip), events: { t: { items: [{ media: "a" }] } } };
  const gone = removeEvent(made, "t");
  expect(gone.added).toEqual([]);
  expect(gone.events.t).toBeUndefined();
  expect(removeEvent(made, e.id)).toBe(made);
});

test("renaming an unreviewed event keeps its suggestions", () => {
  expect(rename(EMPTY_PICKS, suggested, "  New  ", "Alpha").events[e.id]).toEqual({ items: [{ media: "p1" }, { media: "v1" }], cover: "p1", name: "New" });
});

test("an empty name or the original one brings the original back", () => {
  const p = rename(EMPTY_PICKS, suggested, "New", "Alpha");
  expect(rename(p, reviewed(p), " ", "Alpha").events[e.id]).not.toHaveProperty("name");
  expect(rename(p, reviewed(p), "Alpha", "Alpha").events[e.id]).not.toHaveProperty("name");
});
