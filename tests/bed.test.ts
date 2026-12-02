import { expect, test } from "vitest";
import { BED, bedTiles, weekFootage } from "../src/shared/bed";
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
