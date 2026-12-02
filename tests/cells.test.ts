import { expect, test } from "vitest";
import { buildCells } from "../src/shared/cells";
import type { Resolved } from "../src/shared/resolve";
import { config, ev } from "./helpers";

const resolved = (events: ReturnType<typeof ev>[]): Resolved => ({
  events: events.map((event) => ({ event, items: [], feature: false, reviewed: false, days: {}, named: "no", covers: {} })),
  warnings: [],
});

test("one cell per day; 31 December 2026 is in row 52", () => {
  const cells = buildCells(2026, resolved([]), [], config(), "2026-12-01");
  expect(cells).toHaveLength(365);
  expect(cells.at(-1)).toMatchObject({ date: "2026-12-31", row: 52, col: 3 });
});

test("a day with two events lists both and takes the first one's colour", () => {
  const a = ev("2026-05-09", "Band", { kind: "festival" });
  const b = ev("2026-05-09", "Club", { kind: "comedy" });
  const cell = buildCells(2026, resolved([a, b]), [], config(), "2026-12-01").find((c) => c.date === "2026-05-09")!;
  expect(cell.eventIds).toEqual([a.id, b.id]);
  expect(cell.color).toBe("#d95926");
});

test("a festival colours every day it runs", () => {
  const f = ev("2026-06-18", "Fest", { kind: "festival", until: "2026-06-21" });
  const cells = buildCells(2026, resolved([f]), [], config(), "2026-12-01");
  expect(cells.filter((c) => c.eventIds.includes(f.id)).map((c) => c.date)).toEqual(["2026-06-18", "2026-06-19", "2026-06-20", "2026-06-21"]);
});

test("an unknown kind gets the colour for other", () => {
  const cell = buildCells(2026, resolved([ev("2026-02-02", "X", { kind: "ballet" })]), [], config(), "2026-12-01").find((c) => c.date === "2026-02-02")!;
  expect(cell.color).toBe("#c98500");
});

test("trip days carry the trip's kind and key; today is marked once", () => {
  const cells = buildCells(2026, resolved([]), [{ from: "2026-03-02", to: "2026-03-04", kind: "work" }], config(), "2026-12-01");
  expect(cells.filter((c) => c.trip?.kind === "work")).toHaveLength(3);
  expect(cells.filter((c) => c.today).map((c) => c.date)).toEqual(["2026-12-01"]);
});
