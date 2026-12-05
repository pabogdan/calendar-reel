import { expect, test } from "vitest";
import { BED, bedFootage, bedTiles, weekFootage } from "../src/shared/bed";
import { addDays } from "../src/shared/dates";
import { buildCells } from "../src/shared/cells";
import { config } from "./helpers";

const cells = buildCells(2026, { events: [], warnings: [] }, [], config(), "2026-12-01");
const days = ["2026-02-11", "2026-04-22", "2026-06-10", "2026-08-19", "2026-10-07"];
const table = weekFootage(Object.fromEntries(days.map((day, i) => [`m${i}`, { day }])), cells);
const yFocus = (53 - 20) * 112;

test("with no footage there is no bed", () => {
  expect(bedTiles(20, 53, weekFootage({}, cells), 772)).toEqual([]);
});

test("a tile shows footage from around its own week", () => {
  const t = weekFootage({ a: { day: "2026-03-04" }, b: { day: "2026-09-02" } }, cells);
  expect(t[9][0]).toBe("a");    // the week of 2 March
  expect(t[35][0]).toBe("b");   // the week of 31 August
});

test("with footage on a single day, every tile still shows it", () => {
  const tiles = bedTiles(20, 53, weekFootage({ only: { day: "2026-06-10" } }, cells), 772);
  expect(tiles.length).toBeGreaterThan(50);
  expect(new Set(tiles.map((t) => t.media))).toEqual(new Set(["only"]));
});

test("the bed is at full strength under the camera, about half far ahead, and gone at the end of its reach", () => {
  const tiles = bedTiles(20, 53, table, 772);
  const at = (d: number) =>
    tiles.filter((t) => t.key.endsWith(":0")).sort((p, q) => Math.abs(yFocus - p.top - d) - Math.abs(yFocus - q.top - d))[0];
  expect(at(0).opacity).toBeCloseTo(1, 1);
  expect(at(0.8 * BED.ahead).opacity).toBeGreaterThan(0.4);
  expect(at(0.8 * BED.ahead).opacity).toBeLessThan(0.6);
  expect(Math.min(...tiles.map((t) => t.top))).toBeGreaterThan(yFocus - BED.ahead - BED.tile);
});

test("tiles fade towards both rims, and the bed curves around an axis under the calendar", () => {
  const k = Math.round(yFocus / BED.tile); // the tile row at the focus
  const row = bedTiles(20, 53, table, 772).filter((t) => t.key.startsWith(`${k}:`));
  const op = (a: number) => row.find((t) => t.key === `${k}:${a}`)?.opacity ?? 0;
  expect(op(0)).toBeGreaterThan(op(3));
  expect(op(3)).toBeGreaterThan(op(4));
  expect(op(-3)).toBeCloseTo(op(3), 6);
  expect(row.find((t) => t.key === `${k}:0`)!.transform).toContain(`translateZ(${BED.radius - BED.depth}px)`);
});

const spread = Array.from({ length: 30 }, (_, i) => ({ id: `y${i}`, day: addDays("2026-01-03", i * 12) }));
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

test("bed footage comes from the footage nearest in date to each week", () => {
  const table = bedFootage(spread, cells, 7);
  for (const row of [0, 20, 45]) {
    const mid = cells.filter((c) => c.row === row).reduce((n, c) => n + dayNum(c.date), 0) / cells.filter((c) => c.row === row).length;
    const nearest = [...spread].sort((a, b) => Math.abs(dayNum(a.day) - mid) - Math.abs(dayNum(b.day) - mid)).slice(0, 24).map((p) => p.id);
    expect(table[row]).toHaveLength(12);
    for (const id of table[row]) expect(nearest).toContain(id);
  }
});

test("the same seed gives the same bed; another seed changes it", () => {
  expect(bedFootage(spread, cells, 7)).toEqual(bedFootage(spread, cells, 7));
  expect(bedFootage(spread, cells, 8)).not.toEqual(bedFootage(spread, cells, 7));
});

test("undated footage only fills weeks with nothing dated near", () => {
  const june = Array.from({ length: 30 }, (_, i) => ({ id: `j${i}`, day: addDays("2026-06-01", i) }));
  const undated = Array.from({ length: 5 }, (_, i) => ({ id: `u${i}` }));
  const juneRow = cells.find((c) => c.date === "2026-06-15")!.row;
  expect(bedFootage([...june, ...undated], cells, 1)[juneRow].some((id) => id.startsWith("u"))).toBe(false);
  expect(new Set(bedFootage(undated, cells, 1)[juneRow])).toEqual(new Set(undated.map((u) => u.id)));
});

const dayOf = (id: string, pool: { id: string; day?: string }[]) => pool.find((p) => p.id === id)!.day;

test("a burst of shots from one day fills no week: a week takes two from a day before more from any day", () => {
  const burst = Array.from({ length: 200 }, (_, i) => ({ id: `b${i}`, day: "2026-05-10" }));
  const others = Array.from({ length: 40 }, (_, i) => ({ id: `o${i}`, day: addDays("2026-04-01", i * 2) }));
  const pool = [...burst, ...others];
  const row = cells.find((c) => c.date === "2026-05-10")!.row;
  const week = bedFootage(pool, cells, 3)[row];
  expect(week).toHaveLength(12);
  expect(week.filter((id) => id.startsWith("b")).length).toBeLessThanOrEqual(2);
  // With nothing else, a week still fills up from the one day.
  expect(bedFootage(burst, cells, 3)[row]).toHaveLength(12);
});

test("weeks near the same busy day show different shots of it", () => {
  const burst = Array.from({ length: 200 }, (_, i) => ({ id: `b${i}`, day: "2026-05-10" }));
  const table = bedFootage(burst, cells, 3);
  const row = cells.find((c) => c.date === "2026-05-10")!.row;
  expect(new Set([...table[row], ...table[row + 1], ...table[row + 2]]).size).toBeGreaterThan(24);
});

test("a wider reach draws each week's stills from further away, from more days", () => {
  const daily = Array.from({ length: 365 }, (_, i) => ({ id: `d${i}`, day: addDays("2026-01-01", i) }));
  const row = cells.find((c) => c.date === "2026-06-15")!.row;
  const spanOf = (reach: "week" | "season" | "year") => {
    const days = bedFootage(daily, cells, 5, reach)[row].map((id) => dayNum(dayOf(id, daily)!));
    return Math.max(...days) - Math.min(...days);
  };
  expect(spanOf("week")).toBeLessThanOrEqual(24);
  expect(spanOf("season")).toBeGreaterThan(24);
  expect(spanOf("season")).toBeLessThanOrEqual(84 + 7);
  expect(spanOf("year")).toBeGreaterThan(84 + 7);
});
