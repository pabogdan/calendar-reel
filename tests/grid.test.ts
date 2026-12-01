import { expect, test } from "vitest";
import { cellOf, rowsInYear } from "../src/shared/grid";

test("1 January 2026 is a Thursday in the first row", () => {
  expect(cellOf("2026-01-01", 2026)).toEqual({ row: 0, col: 3 });
});

test("the first Monday starts the second row", () => {
  expect(cellOf("2026-01-05", 2026)).toEqual({ row: 1, col: 0 });
});

test("31 December 2026 is in row 52", () => {
  expect(cellOf("2026-12-31", 2026)).toEqual({ row: 52, col: 3 });
  expect(rowsInYear(2026)).toBe(53);
});

test("a year starting on Monday needs one row less", () => {
  expect(cellOf("2024-01-01", 2024)).toEqual({ row: 0, col: 0 });
  expect(rowsInYear(2024)).toBe(53);   // leap year, ends on Tuesday of week 53
  expect(rowsInYear(2029)).toBe(53);   // Monday start, 365 days, ends Monday
  expect(rowsInYear(2018)).toBe(53);
});
